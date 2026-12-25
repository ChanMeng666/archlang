#!/usr/bin/env node
/**
 * `sync:main` for a pull request, run by `.github/workflows/sync.yml` (its header: the REST call, the jobs
 * and why no code of the PR's can read a token). Always `main`'s copy; the merge itself, the conflicts it
 * resolves and its `law 3:` line are `scripts/sync-main.mjs`'s, unchanged.
 *
 *   node scripts/sync-pr.mjs check                     may this PR be synced now? (reads GitHub)
 *   node scripts/sync-pr.mjs prepare <dir> <payload>   trial merge; `npm ci` and `gen:all` in a container
 *   node scripts/sync-pr.mjs emit                      (inside that container) print the changed artifacts
 *   node scripts/sync-pr.mjs merge <dir> <payload>     the merge to push: git, and files read from the payload
 *   node scripts/sync-pr.mjs push <dir>                a plain push of that merge to the PR's branch
 *   node scripts/sync-pr.mjs report                    the PR comment that lists the hand conflicts
 *
 * Everything else comes from the environment: GITHUB_REPOSITORY, GITHUB_SHA (main's tip, the commit merged
 * in), PR, and from `check` on HEAD_SHA, BRANCH and EXEMPT. Step results go to GITHUB_OUTPUT.
 *
 * The payload is JSON, `{ files: { "<path>": "<base64>" | null } }` (null: deleted). It is the output of code
 * the PR controls, so {@link applyPayload} takes a path only when a committed
 * `.claude/hooks/generated-artifacts.json` (the PR head's or main's) names it, never under `.github/` and
 * never through a symlink. What it says about those files is for CI's drift check and the review, as on any push.
 * Exit codes: 0 done (`prepare`: also a hand conflict, with `state=conflict`), 1 refused or failed. Zero dependencies.
 */
import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import {
  appendFileSync,
  closeSync,
  existsSync,
  lstatSync,
  mkdirSync,
  openSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  ARTIFACTS_JSON,
  artifactSets,
  logText,
  parentsRefusal,
  stageRegenerated,
  main as syncMain,
} from "./sync-main.mjs";

const SHA = /^[0-9a-f]{40}$/;
const REPO = /^[\w.-]+\/[\w.-]+$/;
const BRANCH = /^(?!.*(?:\.\.|\/\/|@\{))[A-Za-z0-9][\w./+=@-]*$/;
export const PAYLOAD_CAP = 64 * 1024 * 1024;

/** `node:22-bookworm`, pinned: it has git, which some generators call. */
export const IMAGE =
  "docker.io/library/node:22-bookworm@sha256:9e8b1147e80ab337b0f2f41bfac690fea276ca07260da6131096cee403152d63";

/** What the container runs: a private copy of the merged tree; only `emit`'s output reaches stdout. */
export const CONTAINER_SCRIPT = [
  "set -euo pipefail",
  "exec 3>&1 1>&2",
  'mkdir -p "$HOME"',
  "cp -a /src /tmp/tree",
  "cd /tmp/tree",
  "npm ci --no-audit --no-fund",
  "npm run gen:all",
  "node /sync/sync-pr.mjs emit >&3",
].join("\n");

/**
 * The container's command line. The PR's code gets the merged tree and main's `scripts/`, both read-only,
 * and nothing else of the host: no environment variable, no Docker socket, no runner directory, no
 * capability, no root.
 */
export function dockerArgs({ tree, scripts, user }) {
  return [
    "run",
    "--rm",
    "--cap-drop=ALL",
    "--security-opt=no-new-privileges",
    "--pids-limit=2048",
    `--user=${user}`,
    "--env=HOME=/tmp/home",
    `--volume=${tree}:/src:ro`,
    `--volume=${scripts}:/sync:ro`,
    IMAGE,
    "bash",
    "-c",
    CONTAINER_SCRIPT,
  ];
}

/**
 * Why a PR may not be synced now, as a list (empty: it may). `pr` is REST's `pulls/<n>`, `openHeads` the
 * head branches of every open PR, `trainRuns` train.yml's newest runs, `mainTip` main's tip now, `mainSha`
 * the commit this run is for, `expectHead` the head an earlier job read.
 */
export function syncRefusals({ pr, repo, openHeads, trainRuns, mainTip, mainSha, expectHead = null }) {
  const why = [];
  const branch = pr?.head?.ref;
  if (pr?.state !== "open") why.push(`not open (${pr?.state})`);
  if (pr?.base?.ref !== "main") why.push(`targets ${pr?.base?.ref}, not main`);
  if (String(pr?.head?.repo?.full_name ?? "").toLowerCase() !== repo.toLowerCase())
    why.push("a fork's branch (same-repository branches only)");
  if (typeof branch !== "string" || !BRANCH.test(branch)) why.push("a branch name this script does not accept");
  else if (branch === "main" || /^(?:train|release)\//.test(branch)) why.push(`the branch ${branch} is never synced`);
  if (!SHA.test(pr?.head?.sha ?? "")) why.push("no head SHA");
  else if (expectHead !== null && pr.head.sha !== expectHead)
    why.push(`its head moved from ${expectHead} to ${pr.head.sha}: dispatch again`);
  const trains = openHeads.filter((h) => h.startsWith("train/"));
  if (trains.length > 0) why.push(`a merge train is open (${trains.join(", ")})`);
  const running = trainRuns.filter((r) => r?.status !== "completed");
  if (running.length > 0) why.push(`train.yml is running or queued (run ${running.map((r) => r?.id).join(", ")})`);
  if (mainTip !== mainSha) why.push(`this run is for main at ${mainSha}, but main is now ${mainTip}: dispatch again`);
  return why;
}

/** Whether `path` is a plain repository path outside `.git` and `.github`. */
export const isPlainPath = (path) =>
  path !== "" &&
  !/[\\\0]/.test(path) &&
  path
    .split("/")
    .every((s, i) => s !== "" && s !== "." && s !== ".." && !/^\.git$/i.test(s) && !(i === 0 && /^\.github$/i.test(s)));

/**
 * Write the payload's files under `root`; `allowed` is the set of artifact paths. Everything is checked
 * before anything is written, and any doubt throws.
 */
export function applyPayload(root, text, allowed) {
  const files = JSON.parse(text)?.files;
  if (files === null || typeof files !== "object" || Array.isArray(files))
    throw new Error("the payload has no `files`");
  const entries = Object.entries(files);
  for (const [path, body] of entries) {
    if (!isPlainPath(path) || !allowed.has(path))
      throw new Error(`the payload names a file that is not a generated artifact: ${JSON.stringify(path)}`);
    if (body !== null && typeof body !== "string") throw new Error(`the payload's ${path} is not text`);
    const parts = path.split("/");
    for (let i = 1; i <= parts.length; i++) {
      const st = lstatSync(join(root, ...parts.slice(0, i)), { throwIfNoEntry: false });
      if (st && !(i === parts.length ? st.isFile() : st.isDirectory()))
        throw new Error(`${parts.slice(0, i).join("/")} is not a plain ${i === parts.length ? "file" : "directory"}`);
    }
  }
  for (const [path, body] of entries) {
    const abs = join(root, path);
    if (body === null) rmSync(abs, { force: true });
    else {
      mkdirSync(dirname(abs), { recursive: true });
      writeFileSync(abs, Buffer.from(body, "base64"));
    }
  }
  return entries.map(([path]) => path).sort();
}

/** The hand-conflict comment. Names come from the PR: anything unusual in one is replaced, inside a code block. */
export function conflictComment({ files, branch, head, mainSha, runUrl }) {
  const plain = (s) => s.replace(/[^\w ./@+=,:'()[\]-]/g, "?");
  return [
    "**Sync with `main` stopped: these files need a hand merge.** Nothing was pushed.",
    "",
    "```text",
    ...files.map(plain),
    "```",
    "",
    `Merging \`main\` at ${mainSha} into \`${plain(branch)}\` at ${head}. In a checkout of the branch, run`,
    "`npm run sync:main -- --push`, resolve and stage the files, then run `npm run sync:main -- --continue`.",
    "The root and package changelogs both require additions under `[Unreleased]`. Only for deliberate history",
    "edits on a PR labelled `changelog-exempt`, start with `npm run sync:main -- --push --changelog-exempt`.",
    "",
    `[sync.yml run](${runUrl})`,
  ].join("\n");
}

/** Only the log is escaped. The JSON step output carries the original names to the report job. */
export const conflictLog = (files) => files.map((file) => `  ${logText(file)}`);

function spawn(cmd, args, opts = {}) {
  const r = spawnSync(cmd, args, { encoding: "utf8", maxBuffer: 1 << 28, ...opts });
  if (r.error) throw r.error;
  if (r.status !== 0) throw new Error(`${cmd} ${args[0]} exited ${r.status}: ${(r.stderr ?? "").trim()}`);
  return r.stdout;
}
const gitIn = (dir) => {
  const git = (...args) => spawn("git", args, { cwd: dir }).trim();
  const names = (...args) =>
    spawn("git", [...args, "-z"], { cwd: dir })
      .split("\0")
      .filter(Boolean);
  const show = (spec) => {
    const r = spawnSync("git", ["show", spec], { cwd: dir, encoding: "utf8", maxBuffer: 1 << 28 });
    return r.status === 0 ? r.stdout : null;
  };
  return { git, names, show };
};
/** The artifact paths the two commits being merged name (never the working tree's list). */
const committedArtifacts = ({ show }) =>
  artifactSets([show(`HEAD:${ARTIFACTS_JSON}`), show(`MERGE_HEAD:${ARTIFACTS_JSON}`)]);

/** A fresh clone of `url` in `dir`, on `branch` at exactly `head`. */
export function cloneAt({ url, dir, branch, head }) {
  if (existsSync(dir)) throw new Error(`${dir} exists`);
  spawn("git", ["clone", "-q", "--no-checkout", url, dir]);
  const { git } = gitIn(dir);
  git("config", "user.name", "github-actions[bot]");
  git("config", "user.email", "41898282+github-actions[bot]@users.noreply.github.com");
  git("checkout", "-q", "-B", branch, head);
}

/**
 * `sync:main` in `dir`, whose `gen:all` step is `regenerate(dir)` followed by the payload file it left.
 * Returns `{ state, conflicts, head }`, `state` being `up-to-date`, `ready` (a merge commit is on top) or
 * `conflict` (a hand conflict, or changelog lines a release moved out of `[Unreleased]`). Throws otherwise.
 */
export function syncTree({ dir, payload, mainSha, head, exempt, regenerate = () => {}, out, err }) {
  const io = gitIn(dir);
  const code = syncMain(exempt ? ["--changelog-exempt"] : [], {
    cwd: dir,
    out,
    err,
    runGen: () => {
      const merging = [io.git("rev-parse", "HEAD"), io.git("rev-parse", "MERGE_HEAD")];
      if (merging[0] !== head || merging[1] !== mainSha)
        throw new Error(`merging ${merging.join(" and ")}, not ${head} and ${mainSha}: main moved, dispatch again`);
      regenerate(dir);
      if (lstatSync(payload).size > PAYLOAD_CAP) throw new Error("the payload is too large");
      const written = applyPayload(dir, readFileSync(payload, "utf8"), committedArtifacts(io).artifacts);
      err(`sync-pr: ${written.length} regenerated files taken from the container`);
      return true;
    },
  });
  if (code === 2) {
    const unmerged = [...new Set(io.names("diff", "--name-only", "--no-renames", "--diff-filter=U"))].sort();
    // Nothing unmerged: sync:main stopped at the changelog rule and has printed the lines.
    const conflicts =
      unmerged.length > 0
        ? unmerged
        : ["CHANGELOG.md, or a package's: lines outside [Unreleased] (named in the log of the run)"];
    return { state: "conflict", conflicts, head };
  }
  if (code !== 0) throw new Error("sync:main failed (above); nothing was pushed");
  const tip = io.git("rev-parse", "HEAD");
  return { state: tip === head ? "up-to-date" : "ready", conflicts: [], head: tip };
}

/** A plain push also accepts a deleted branch or one reset to an ancestor. Check its exact tip first. */
export function pushMerge({ dir, branch, head, mainSha }) {
  const { git } = gitIn(dir);
  const tip = git("rev-parse", "HEAD");
  const refusal = parentsRefusal(git("rev-list", "--parents", "-n", "1", tip), {
    head: tip,
    oldHead: head,
    measured: mainSha,
  });
  if (refusal) throw new Error(refusal);
  const ref = `refs/heads/${branch}`;
  if (git("ls-remote", "--refs", "origin", ref) !== `${head}\t${ref}`)
    throw new Error(`${branch} moved or disappeared before the push, dispatch again`);
  git("push", "-q", "origin", `${tip}:${ref}`);
  return tip;
}

/** Run `docker` with `args`; its stdout goes to `file`, a new one, and its messages to the job's log. The exit status. */
export function containerStdout(args, file) {
  const fd = openSync(file, "wx");
  // The container writes to the job's log: keep the runner from reading workflow commands in it.
  const quiet = randomUUID();
  process.stderr.write(`::stop-commands::${quiet}\n`);
  try {
    const r = spawnSync("docker", args, { stdio: ["ignore", fd, 2] });
    if (r.error) throw r.error;
    return r.status;
  } finally {
    closeSync(fd);
    process.stderr.write(`\n::${quiet}::\n`);
  }
}

/** Run the PR's `npm ci` and `gen:all` in the container; its stdout, a new file, is the payload. */
function regenerateInContainer(tree, payload) {
  const user = `${process.getuid()}:${process.getgid()}`;
  const scripts = dirname(fileURLToPath(import.meta.url));
  const status = containerStdout(dockerArgs({ tree, scripts, user }), payload);
  if (status !== 0) throw new Error(`npm ci or gen:all failed on the merged tree (container exit ${status})`);
}

/** Inside the container, in the merged tree after `gen:all`: the payload on stdout. */
function emit() {
  const root = process.cwd();
  const io = gitIn(root);
  const { regenerated, stray } = stageRegenerated(io, committedArtifacts(io), new Set());
  if (stray.length > 0)
    console.error(`gen:all also changed files that are not artifacts (left out): ${logText(stray.join(", "))}`);
  const files = {};
  for (const f of regenerated)
    files[f] = existsSync(join(root, f)) ? readFileSync(join(root, f)).toString("base64") : null;
  writeFileSync(1, JSON.stringify({ files }));
}

const gh = (...args) => spawn("gh", ["api", ...args]);
const ghJson = (path) => JSON.parse(gh(path));

function env(name, shape) {
  const v = process.env[name] ?? "";
  if (!shape.test(v)) throw new Error(`${name} is missing or malformed: ${JSON.stringify(v)}`);
  return v;
}
const output = (pairs) => {
  const lines = Object.entries(pairs).map(([k, v]) => `${k}=${v}\n`);
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, lines.join(""));
};

/** Read GitHub and refuse, or return the PR. With HEAD_SHA set, its head must still be that commit. */
function check() {
  const repo = env("GITHUB_REPOSITORY", REPO);
  const n = env("PR", /^[1-9]\d*$/);
  const openHeads = [];
  for (let page = 1; ; page++) {
    const prs = ghJson(`repos/${repo}/pulls?state=open&per_page=100&page=${page}`);
    openHeads.push(...prs.map((p) => p.head.ref));
    if (prs.length < 100) break;
  }
  const pr = ghJson(`repos/${repo}/pulls/${n}`);
  const why = syncRefusals({
    pr,
    repo,
    openHeads,
    trainRuns: ghJson(`repos/${repo}/actions/workflows/train.yml/runs?per_page=30`).workflow_runs,
    mainTip: ghJson(`repos/${repo}/git/ref/heads/main`).object.sha,
    mainSha: env("GITHUB_SHA", SHA),
    expectHead: process.env.HEAD_SHA ? env("HEAD_SHA", SHA) : null,
  });
  if (why.length > 0) {
    console.error(`sync-pr: refusing to sync #${n}:`);
    for (const reason of why) console.error(`  ${logText(reason)}`);
    process.exit(1);
  }
  const exempt = (pr.labels ?? []).some((l) => l.name === "changelog-exempt");
  console.log(`#${n}: ${pr.head.ref} at ${pr.head.sha} may be synced`);
  output({ branch: pr.head.ref, head: pr.head.sha, exempt });
  return pr;
}

function run([mode, dir, payload]) {
  if (mode === "check") return check();
  if (mode === "emit") return emit();
  const repo = env("GITHUB_REPOSITORY", REPO);
  const mainSha = env("GITHUB_SHA", SHA);
  const head = env("HEAD_SHA", SHA);
  const branch = env("BRANCH", BRANCH);
  if (mode === "report") {
    const files = JSON.parse(process.env.CONFLICTS ?? "");
    const runUrl = `https://github.com/${repo}/actions/runs/${env("GITHUB_RUN_ID", /^\d+$/)}`;
    const body = conflictComment({ files, branch, head, mainSha, runUrl });
    gh("-X", "POST", `repos/${repo}/issues/${env("PR", /^[1-9]\d*$/)}/comments`, "-f", `body=${body}`);
    for (const line of body.split("\n")) console.log(logText(line));
    return;
  }
  if (mode === "push" && dir) {
    if (check().head.ref !== branch) throw new Error("the PR branch changed, dispatch again");
    const tip = pushMerge({ dir, branch, head, mainSha });
    console.log(
      `pushed ${tip} to ${branch} (was ${head}). A \`reviewed ${head}\` no longer holds: read the law 3 line.`,
    );
    return;
  }
  if ((mode !== "prepare" && mode !== "merge") || !dir || !payload) throw new Error("usage: see the file's header");
  cloneAt({ url: `https://github.com/${repo}`, dir, branch, head });
  const trial = mode === "prepare";
  const result = syncTree({
    dir,
    payload,
    mainSha,
    head,
    exempt: process.env.EXEMPT === "true",
    regenerate: trial ? (tree) => regenerateInContainer(tree, payload) : undefined,
    // The trial's commit is thrown away, so its SHA and the re-pin naming it are not printed.
    out: (l) => trial || console.log(l),
    err: (l) => console.error(l),
  });
  console.log(`sync-pr ${mode}: ${result.state}`);
  for (const line of conflictLog(result.conflicts)) console.log(line);
  if (!trial && result.state !== "ready")
    throw new Error("the merge did not repeat the trial's result; nothing was pushed");
  output({ state: result.state, conflicts: JSON.stringify(result.conflicts) });
}

const isEntry = (() => {
  try {
    return realpathSync(fileURLToPath(import.meta.url)) === realpathSync(process.argv[1] ?? "");
  } catch {
    return false;
  }
})();
if (isEntry) {
  try {
    run(process.argv.slice(2));
  } catch (e) {
    console.error(`sync-pr: ${logText(e.message)}`);
    process.exit(1);
  }
}
