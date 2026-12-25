#!/usr/bin/env node
/**
 * What the merge train's two jobs (`.github/workflows/train.yml`) pass between them, and the container the
 * members' code runs in. `scripts/merge-train.mjs` calls it; its header says which job does what.
 *
 * THE BOX ({@link dockerBox}). In the build job the members' code (`gen:all`, the read-only guards) runs in a
 * container over a clone of its own: no network, no environment variable, no Docker socket, no runner
 * directory, no root and no capability. So it reads no token (not even the job's read-only one), and cannot
 * write main's Actions cache, which a run on `main` could. `npm ci` runs outside it, at the base, before any
 * member's commit is there: main's lockfile and main's code. The clone shares no file with the checkout
 * (`--no-hardlinks`), and nothing outside the container runs git or reads a file in it once the box has run.
 * Its stdout is a report ({@link parseBoxReport}), read as untrusted text.
 *
 * THE HAND-OVER ({@link writeHandover}): a directory of exactly two files, `train.bundle` (the train's own
 * commits, one ref) and `manifest.json`. The job that holds the token believes neither. It makes every merge
 * again from GitHub's facts with main's scripts; a train commit carries the time in the train's name
 * ({@link stampOf}), so the same merges give the same SHAs. From the bundle it takes one thing: the content of
 * the generated artifacts, as the one commit on top of those merges ({@link takeRegenerated}: paths a committed
 * `.claude/hooks/generated-artifacts.json` and the train head's own name, never under `.github/`, plain files, modes unchanged).
 *
 *   node scripts/train-handover.mjs report      (inside the container, after `gen:all`) the report on stdout
 *
 * Zero dependencies.
 */
import { spawn, spawnSync } from "node:child_process";
import {
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { MAX_FAILURES, runGuards } from "./early-tests.mjs";
import { ARTIFACTS_JSON, artifactSets, nulPaths } from "./sync-main.mjs";
import { containerStdout, isPlainPath, PAYLOAD_CAP } from "./sync-pr.mjs";

/** The hand-over is not what this job may push: `merge-train.mjs` stops for an agent (exit 2). */
export class Refused extends Error {
  constructor(why) {
    super(`the hand-over is refused: ${why}`);
  }
}

const SHA = /^[0-9a-f]{40}$/;
const BUNDLE = "train.bundle";
const MANIFEST = "manifest.json";
const MANIFEST_CAP = 1024 * 1024;

// ---- the box ------------------------------------------------------------------------------------

/**
 * `node:22-trixie`, pinned. Not `sync-pr.mjs`'s bookworm image: a read-only guard needs git 2.42 or later, and
 * the packages `npm ci` leaves were installed on the runner, whose C library is newer than bookworm's.
 */
export const IMAGE =
  "docker.io/library/node:22-trixie@sha256:797b650165d4bcb42a5b09cf1322cd75269a46d9aa4c7dcfae4442f30b0380ea";

/** What the container runs, in its clone at `/box/tree`; only `report`'s output reaches stdout. */
export const BOX_SCRIPT = [
  "set -euo pipefail",
  "exec 3>&1 1>&2",
  'mkdir -p "$HOME"',
  "cd /box/tree",
  "npm run gen:all",
  "node /main/scripts/train-handover.mjs report >&3",
].join("\n");

/**
 * The container's command line: the clone, writable, and main's `scripts/` with the hook they import, read-only;
 * nothing else of the host. `main` is the checkout that runs this script.
 */
export function boxArgs({ box, main, user }) {
  return [
    "run",
    "--rm",
    "--network=none",
    "--cap-drop=ALL",
    "--security-opt=no-new-privileges",
    "--pids-limit=2048",
    `--user=${user}`,
    "--env=HOME=/tmp/home",
    `--volume=${box}:/box`,
    `--volume=${join(main, "scripts")}:/main/scripts:ro`,
    `--volume=${join(main, ".claude", "hooks")}:/main/.claude/hooks:ro`,
    IMAGE,
    "bash",
    "-c",
    BOX_SCRIPT,
  ];
}

const text = (v, cap) => String(v ?? "").slice(0, cap);

/**
 * The container's report, `{ files, stray, guards }`: `files` as {@link applyPayload} of `sync-pr.mjs` takes
 * them, less those outside `allowed`, which are named in `stray`; `guards` as `runGuards` returns it, its text
 * cut and its files plain paths. Anything else throws.
 */
export function parseBoxReport(json, allowed) {
  const r = JSON.parse(json);
  const bad = (what) => {
    throw new Error(`the container's report is malformed: ${what}`);
  };
  if (r?.files === null || typeof r?.files !== "object" || Array.isArray(r.files)) bad("files");
  const files = {};
  const stray = [];
  for (const [path, body] of Object.entries(r.files)) {
    if (allowed.has(path)) files[path] = body;
    else stray.push(text(path, 300));
  }
  const g = r.guards;
  if (!Number.isInteger(g?.ran) || g.ran < 0 || !Array.isArray(g.failures) || !Array.isArray(g.unloaded)) bad("guards");
  for (const f of [...g.failures, ...g.unloaded])
    if (typeof f?.file !== "string" || !isPlainPath(f.file)) bad("a guard's file");
  return {
    files,
    stray: stray.sort(),
    guards: {
      ran: g.ran,
      failures: g.failures.map((f) => ({
        file: f.file,
        test: text(f.test, 500),
        message: text(f.message, 20_000),
        diff: text(f.diff, 200_000),
      })),
      unloaded: g.unloaded.slice(0, 100).map((u) => ({ file: u.file, message: text(u.message, 500) })),
      ...(g.why === undefined ? {} : { why: text(g.why, 500) }),
    },
  };
}

const gitAt =
  (dir) =>
  (...args) => {
    const r = spawnSync("git", args, { cwd: dir, encoding: "utf8", maxBuffer: 1 << 28 });
    if (r.error) throw r.error;
    if (r.status !== 0) throw new Error(`git ${args[0]} exited ${r.status}: ${r.stderr.trim()}`);
    return r.stdout.trim();
  };

/**
 * The clone the container works in, at `base`: `{ tree }`. `--no-hardlinks`: the container may write the
 * clone's files, and a hard link would let it write the checkout's objects.
 */
export function cloneForBox({ primary, box, base }) {
  const tree = join(box, "tree");
  gitAt(primary)("clone", "-q", "--no-hardlinks", "--no-checkout", primary, tree);
  const git = gitAt(tree);
  git("config", "user.name", "train-box");
  git("config", "user.email", "train-box@example.invalid");
  git("update-ref", "refs/remotes/origin/main", base);
  git("checkout", "-q", "--detach", base);
  return tree;
}

/** The default box of `merge-train.mjs` (`TRAIN_NODE_MODULES=container`): `{ prepare, run, remove }`. */
export function dockerBox() {
  const box = mkdtempSync(join(tmpdir(), "train-box-"));
  // The report is written outside the box, where the container cannot reach it.
  const out = mkdtempSync(join(tmpdir(), "train-box-report-"));
  // Pulled while the members are read and `npm ci` runs; `docker run` waits for it, or pulls it itself.
  spawn("docker", ["pull", "-q", IMAGE], { stdio: "ignore" }).on("error", () => {});
  let from;
  let tree;
  return {
    /** Clone at the base, then `install(tree)`: main's dependencies, before a member's commit is there. */
    prepare({ primary, base, install }) {
      from = primary;
      tree = cloneForBox({ primary, box, base });
      return install(tree);
    },
    /** `gen:all` and the guards on the train's branch as it is in the checkout; the report's text. */
    run({ branch }) {
      const git = gitAt(tree);
      git("fetch", "-q", from, `refs/heads/${branch}`);
      git("checkout", "-q", "-B", branch, "FETCH_HEAD");
      const report = join(out, "report.json");
      const user = `${process.getuid()}:${process.getgid()}`;
      const main = dirname(dirname(fileURLToPath(import.meta.url)));
      const status = containerStdout(boxArgs({ box, main, user }), report);
      if (status !== 0) throw new Error(`gen:all or its report failed on the train tip (container exit ${status})`);
      if (lstatSync(report).size > PAYLOAD_CAP) throw new Error("the container's report is too large");
      return readFileSync(report, "utf8");
    },
    remove() {
      for (const d of [box, out]) rmSync(d, { recursive: true, force: true, maxRetries: 3 });
    },
  };
}

/** Inside the container, in the tree after `gen:all`: commit what it changed, run the guards, report both. */
function report() {
  const root = process.cwd();
  const git = gitAt(root);
  const changed = [
    ...nulPaths(git("diff", "--name-only", "--no-renames", "-z")),
    ...nulPaths(git("ls-files", "-o", "--exclude-standard", "-z")),
  ];
  const files = {};
  for (const f of changed) files[f] = existsSync(join(root, f)) ? readFileSync(join(root, f)).toString("base64") : null;
  if (changed.length > 0) {
    git("add", "-A");
    git("commit", "-q", "--no-verify", "-m", "regenerated");
  }
  let guards;
  try {
    guards = runGuards(root);
  } catch (e) {
    guards = { ran: 0, failures: [], unloaded: [], why: e.message };
  }
  // More failures than are reported are still counted.
  guards.failures = guards.failures.map((f, i) => (i < MAX_FAILURES ? f : { file: f.file, test: f.test }));
  writeFileSync(1, JSON.stringify({ files, guards }));
}

// ---- the hand-over ------------------------------------------------------------------------------

/** The time in a train branch's name (`train/<YYYYMMDD-HHMMSS>`, UTC), as git takes a date; null if it is none. */
export function stampOf(branch) {
  const m = /^train\/(\d{4})(\d\d)(\d\d)-(\d\d)(\d\d)(\d\d)$/.exec(branch ?? "");
  if (!m) return null;
  const [y, mo, d, h, mi, s] = m.slice(1).map(Number);
  const t = new Date(Date.UTC(y, mo - 1, d, h, mi, s));
  const same =
    t.getUTCFullYear() === y &&
    t.getUTCMonth() === mo - 1 &&
    t.getUTCDate() === d &&
    t.getUTCHours() === h &&
    t.getUTCMinutes() === mi &&
    t.getUTCSeconds() === s;
  return same ? `@${t.getTime() / 1000} +0000` : null;
}

/** Write the two files into `dir`, which must not exist. The bundle leaves out what the other job fetches itself. */
export function writeHandover({ git, dir, repo, branch, base, head, members }) {
  mkdirSync(dir);
  const pins = members.map((m) => m.pinned);
  git("bundle", "create", "-q", join(resolve(dir), BUNDLE), `refs/heads/${branch}`, "--not", base, ...pins);
  const manifest = {
    v: 1,
    repo,
    branch,
    base,
    head,
    members: members.map(({ number, pinned }) => ({ number, pinned })),
  };
  writeFileSync(join(dir, MANIFEST), JSON.stringify(manifest, null, 2));
}

const keysAre = (v, keys) =>
  v !== null &&
  typeof v === "object" &&
  !Array.isArray(v) &&
  JSON.stringify(Object.keys(v).sort()) === JSON.stringify([...keys].sort());

/** The manifest of a hand-over at `dir`, `{ branch, base, head, members, bundle }`; anything unexpected throws. */
export function readHandover(dir, repo) {
  const bad = (what) => {
    throw new Refused(what);
  };
  const names = readdirSync(dir).sort();
  if (JSON.stringify(names) !== JSON.stringify([MANIFEST, BUNDLE]))
    bad(`it holds ${JSON.stringify(names).slice(0, 300)}, not ${MANIFEST} and ${BUNDLE}`);
  for (const [name, cap] of [
    [MANIFEST, MANIFEST_CAP],
    [BUNDLE, PAYLOAD_CAP],
  ]) {
    const st = lstatSync(join(dir, name));
    if (!st.isFile()) bad(`${name} is not a plain file`);
    if (st.size > cap) bad(`${name} is too large`);
  }
  let m;
  try {
    m = JSON.parse(readFileSync(join(dir, MANIFEST), "utf8"));
  } catch {
    bad("the manifest is not JSON");
  }
  if (!keysAre(m, ["v", "repo", "branch", "base", "head", "members"]) || m.v !== 1) bad("the manifest's shape");
  if (m.repo !== repo) bad("the manifest is another repository's");
  if (typeof m.branch !== "string" || stampOf(m.branch) === null) bad("the manifest's branch");
  if (!SHA.test(m.base) || !SHA.test(m.head)) bad("the manifest's base or head");
  if (!Array.isArray(m.members) || m.members.length === 0) bad("the manifest's members");
  for (const k of m.members)
    if (!keysAre(k, ["number", "pinned"]) || !Number.isInteger(k.number) || k.number <= 0 || !SHA.test(k.pinned))
      bad("a member in the manifest");
  return { branch: m.branch, base: m.base, head: m.head, members: m.members, bundle: resolve(dir, BUNDLE) };
}

/**
 * Take the regenerated artifacts from the bundle into the index and worktree of `t`, whose HEAD holds the
 * merges just made here; returns their paths. Refused unless the bundle's one ref is the manifest's head, that
 * head is HEAD itself or one commit whose only parent is HEAD, and each path it changes is in `allowed` and in
 * the list of that head itself (what the train PR's drift check will cover), a plain path outside `.github/`, and a plain file whose mode did not change (100644 for a new one).
 */
export function takeRegenerated(t, { manifest, allowed }) {
  const { git, gitRaw } = t;
  const no = (why) => {
    throw new Refused(why);
  };
  const { bundle, branch, head } = manifest;
  if (git("bundle", "list-heads", bundle) !== `${head} refs/heads/${branch}`)
    no("its bundle does not hold exactly the train's branch at the manifest's head");
  const tip = git("rev-parse", "HEAD");
  const ref = `refs/train-handover/${branch}`;
  git(
    "-c",
    "fetch.fsckObjects=true",
    "fetch",
    "-q",
    "--no-tags",
    "--no-write-fetch-head",
    bundle,
    `refs/heads/${branch}:${ref}`,
  );
  if (git("rev-parse", ref) !== head) no("its bundle gave another commit");
  git("update-ref", "-d", ref);
  if (head === tip) return [];
  const [, ...parents] = git("rev-list", "--parents", "-n", "1", head).split(" ");
  if (parents.length !== 1 || parents[0] !== tip)
    no(
      `under its last commit are not the merges made here from GitHub's facts (parents ${parents.join(" ")}, here ${tip}): ` +
        "a member, its title, a label or main changed since, or the build job was tampered with; dispatch again",
    );
  const raw = nulPaths(gitRaw(["diff-tree", "-r", "-z", "--raw", "--no-renames", tip, head]).stdout.toString("utf8"));
  if (raw.length === 0 || raw.length % 2 !== 0) no("its last commit changes nothing");
  const covered = artifactSets([t.showText(`${head}:${ARTIFACTS_JSON}`)]).artifacts;
  const paths = [];
  for (let i = 0; i < raw.length; i += 2) {
    const [from, to, , , status] = raw[i].slice(1).split(" ");
    const path = raw[i + 1];
    if (!isPlainPath(path) || !allowed.has(path))
      no(`its last commit changes a file that is not a generated artifact: ${JSON.stringify(path)}`);
    if (!covered.has(path))
      no(`its last commit changes ${path}, which its own ${ARTIFACTS_JSON} no longer lists: no drift check covers it`);
    const fine = status === "A" ? to === "100644" : /^100(?:644|755)$/.test(from) && (status === "D" || to === from);
    if (!fine) no(`its last commit makes ${path} something else than the plain file it was (${raw[i]})`);
    paths.push(path);
  }
  git("read-tree", "-m", "-u", tip, head);
  return paths.sort();
}

const isEntry = (() => {
  try {
    return realpathSync(fileURLToPath(import.meta.url)) === realpathSync(process.argv[1] ?? "");
  } catch {
    return false;
  }
})();
if (isEntry) {
  if (process.argv[2] === "report") report();
  else {
    console.error("usage: node scripts/train-handover.mjs report (merge-train.mjs calls the rest)");
    process.exitCode = 1;
  }
}
