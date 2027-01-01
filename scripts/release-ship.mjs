#!/usr/bin/env node
/**
 * Take a reviewed release PR to "everything published" with no wait between the steps.
 *
 *   npm run release:ship -- <pr> --sha <reviewed head, 40 hex> --yes "<the owner's words>" [--out <dir>]
 *
 * Only for the coordinator, on the owner's standing yes (RM-D470, docs/agents/cloud.md § Releases):
 * the PR's body must hold the line `Owner's yes for <version>: "<the owner's words>"`, whole and for this
 * version, and `--yes` the same words. The words are the same for every release and public, so the line shows
 * the consent, not who runs this: a session that is not the coordinator stops here. It decides nothing the checklist asks a person
 * or an agent to judge; walk `.claude/commands/release-check.md` first. Then it:
 *   1. checks the PR (open, a `release/` branch of this repository into `main`, at that head, whose
 *      package.json version is newer than npm's, with a current `reviewed <sha>` comment by the owner) and that
 *      `main` is not red; waits for its checks; merges that exact head with a merge commit;
 *   2. waits for the merge commit's `ci.yml` push run and tags the commit the moment it is green;
 *   3. waits for `release.yml` and `publish-openvsx.yml` on the tag. A failed release stops here.
 *      A failed store run leaves the release incomplete but does not block the remaining steps.
 *   4. reads every channel back (npm, GitHub Release, MCP registry, Marketplace, Open VSX, jsDelivr),
 *      checks approval again before publishing the ClawHub skill, and downloads the OpenAI plugin ZIP.
 *      A withdrawal after tagging leaves the read-back and instructions available on a rerun too.
 * Every step first looks at whether it is already done, so after a failure run the same command again
 * (rerun failed jobs only while approval stands). It never re-tags, force-pushes or publishes to npm
 * itself. Exit 1 on the first refusal, or when a channel does not show the release or a step was left.
 */
import { execFile, spawnSync } from "node:child_process";
import { lstatSync, mkdirSync, mkdtempSync, realpathSync, renameSync, rmdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { redMessage, readMainState } from "./main-red.mjs";
import { approvedAt, withdrawalRefusal } from "./merge-train.mjs";

const REPO = "ChanMeng666/archlang";
const SHA = /^[0-9a-f]{40}$/;
/** The packages a release publishes, by folder. */
export const PACKAGES = [
  ".",
  "packages/font-cjk",
  "packages/mcp",
  "packages/web-component",
  "packages/archlang-3d",
  "packages/markdown",
];

/** `{ pr, sha, yes, out }` from the command line, or a throw that says what is missing. */
export function parseArgs(argv) {
  const flag = (name) => {
    const i = argv.indexOf(name);
    return i < 0 ? undefined : argv[i + 1];
  };
  const pr = Number(argv[0]);
  const sha = flag("--sha") ?? "";
  const yes = (flag("--yes") ?? "").trim();
  if (!Number.isInteger(pr) || pr <= 0) throw new Error("name the release PR's number first");
  if (!SHA.test(sha)) throw new Error("--sha takes the full 40-character reviewed head");
  if (yes === "") throw new Error("--yes takes the owner's words, as the PR body quotes them");
  return { pr, sha, yes, out: flag("--out") };
}

/** The owner's words in the body's line for this version (`Owner's yes for 1.76.0: "…"`), or undefined. */
export function ownersYes(body, version) {
  for (const line of (body ?? "").split(/\r?\n/)) {
    const m = /^Owner's yes for (\d+\.\d+\.\d+): ["“「](.+)["”」]$/.exec(line.trim());
    if (m && m[1] === version) return m[2].trim();
  }
  return undefined;
}

/** REST supplies updated_at, while the train treats an edited withdrawal as
 * newer than any creation time. A collaborator may hold a release but cannot
 * supply the owner's approval or cancel a hold by approving it. */
function reviewRefusal(comments, sha, pr) {
  const decisions = comments
    .filter((c) => c.author_association === "OWNER" || !/^reviewed /.test(c.body ?? ""))
    .map((c) => ({
      authorAssociation: c.author_association,
      createdAt: c.created_at,
      includesCreatedEdit: !!c.updated_at && c.updated_at !== c.created_at,
      body: c.body,
    }));
  const hold = withdrawalRefusal(decisions, sha, "the release head", { kind: "release", pr });
  if (hold) return { message: hold, withdrawn: true };
  // Check the exact owner line with the train's own parser. Withdrawals
  // above already considered the entire thread, including other heads.
  const approved = decisions.some((c) => c.authorAssociation === "OWNER" && approvedAt([c], sha));
  return approved ? null : { message: `no owner comment starts with "reviewed ${sha}"`, withdrawn: false };
}

function recheckReview(pr, sha, io) {
  const refusal = reviewRefusal(commentsOf(pr, io), sha, pr);
  if (refusal) throw new Error(`PR #${pr} may not ship: ${refusal.message}`);
}

/** Why this PR may not ship, one line each; empty when it may. `pr` is a REST pull, `comments` its issue comments. */
export function prRefusals(pr, comments, args) {
  return checkPr(pr, comments, args).why;
}

function checkPr(pr, comments, { sha, yes, pr: number }) {
  const why = [];
  if (!pr.merged && pr.state !== "open") why.push("the PR is closed without a merge");
  if (pr.draft) why.push("the PR is a draft");
  if (pr.base?.ref !== "main") why.push("its base is not main");
  if (pr.head?.repo?.full_name !== REPO) why.push("its branch is not in this repository");
  if (!/^release\/v?\d+\.\d+\.\d+$/.test(pr.head?.ref ?? "")) why.push("its branch is not release/<version>");
  if (pr.head?.sha !== sha) why.push(`its head is ${pr.head?.sha}, not the reviewed ${sha}`);
  const version = /(\d+\.\d+\.\d+)$/.exec(pr.head?.ref ?? "")?.[1];
  if (version && ownersYes(pr.body, version) !== yes)
    why.push(`its body has no line \`Owner's yes for ${version}: "<the owner's words, as given to --yes>"\``);
  const refusal = reviewRefusal(comments, sha, number ?? pr.number);
  if (refusal) why.push(refusal.message);
  return { why, hold: refusal?.withdrawn ? refusal.message : null };
}

/** The verdict on workflow runs of one commit: the newest run of `path`, as `green`, `red` or `waiting`. */
export function runState(runs, path) {
  const run = runs.filter((r) => r.path === `.github/workflows/${path}`).sort((a, b) => b.id - a.id)[0];
  if (run?.status !== "completed") return { state: "waiting", run };
  return { state: run.conclusion === "success" ? "green" : "red", run };
}

/** Is x.y.z `a` later than `b`? */
export function later(a, b) {
  const [x, y] = [a, b].map((v) => v.split(".").map(Number));
  return (x[0] - y[0] || x[1] - y[1] || x[2] - y[2]) > 0;
}

const started = Date.now();
const say = (text) => console.log(`[${String(Math.round((Date.now() - started) / 1000)).padStart(4)}s] ${text}`);

const maxBuffer = 64 * 1024 * 1024;

function gh(args, input) {
  const r = spawnSync("gh", args, { encoding: "utf8", input, maxBuffer });
  if (r.status !== 0) throw new Error(`gh ${args.slice(0, 3).join(" ")}: ${(r.stderr || r.stdout || "").trim()}`);
  return r.stdout;
}

/** execFile's message includes the command and its private -D path. Keep the summary on one line. */
function downloadProblem(error, dir) {
  const stderr = String(error.stderr ?? "")
    .replaceAll(dir, "<download>")
    .trim()
    .replaceAll(/\s+/g, " ");
  if (stderr) return stderr;
  if (error.code === "ERR_CHILD_PROCESS_STDIO_MAXBUFFER") return "download output exceeded the buffer limit";
  if (error.signal) return "download terminated by signal";
  return "download failed";
}

/** Let the extractor close its files before cleanup, even on Ctrl-C or termination by a timeout. */
async function downloadZip(id, dir, io) {
  const args = ["run", "download", String(id), "-R", REPO, "-n", "openai-plugin", "-D", dir];
  if (!io.startDownload) return io.gh(args);
  const signals = io.signals ?? process;
  let task;
  let interrupted = false;
  const stop = () => {
    interrupted = true;
    task.child.kill();
  };
  try {
    task = io.startDownload(args);
    signals.on("SIGINT", stop);
    signals.on("SIGTERM", stop);
    await task;
  } catch (error) {
    if (!interrupted) throw new Error(`gh run download ${id}: ${downloadProblem(error, dir)}`);
  } finally {
    signals.off("SIGINT", stop);
    signals.off("SIGTERM", stop);
  }
  if (interrupted) throw new Error("ZIP download interrupted");
}

/** What the steps reach outside this file; a test passes its own. */
const IO = {
  gh,
  startDownload: (args) => promisify(execFile)("gh", args, { maxBuffer }),
  waitRun,
  channels,
  verify,
  clawhub,
  stageSkill,
  openaiZip,
  report: (line) => console.log(line),
  error: (line) => console.error(line),
  sleep: (ms, signal) => sleep(ms, undefined, { signal }),
  npmLatest: async () => (await npmDoc("@chanmeng666/archlang"))["dist-tags"].latest,
  mainState: () => readMainState(REPO, { timeoutMs: 20_000 }),
};
const api = (path, io = IO) => JSON.parse(io.gh(["api", path]));
const fileAt = (path, ref, io = IO) =>
  io.gh(["api", "-H", "Accept: application/vnd.github.raw", `repos/${REPO}/contents/${path}?ref=${ref}`]);
const runsOf = (sha, io = IO) => api(`repos/${REPO}/actions/runs?head_sha=${sha}&per_page=100`, io).workflow_runs;

function commentsOf(pr, io) {
  const all = [];
  for (let page = 1; ; page++) {
    const got = api(`repos/${REPO}/issues/${pr}/comments?per_page=100&page=${page}`, io);
    all.push(...got);
    if (got.length < 100) return all;
  }
}

/** Keep the failure separate from advice that depends on a current approval. */
function retryable(problem, advice) {
  return Object.assign(new Error(problem + advice), { problem });
}

/** Call `probe` until it returns something, every `everyS` seconds for at most `minutes`. A probe that throws ends it. */
async function until(what, probe, { everyS = 10, minutes = 60, io = IO, timeout } = {}) {
  const end = Date.now() + minutes * 60_000;
  for (;;) {
    io.signal?.throwIfAborted();
    const got = await probe();
    if (got) return got;
    if (Date.now() > end) {
      const message = `${what}: still waiting after ${minutes} minutes`;
      throw timeout ? timeout(message) : retryable(message, "; run the same command again");
    }
    await io.sleep(everyS * 1000, io.signal);
  }
}

/** One read that must not end the whole wait: a network error counts as "not yet". */
const tolerant = (probe) => async () => {
  try {
    return await probe();
  } catch (e) {
    say(`(read failed, trying again: ${e.message.split("\n")[0]})`);
    return undefined;
  }
};

export async function waitRun(sha, path, minutes, io = IO) {
  let last;
  const done = await until(
    path,
    tolerant(() => {
      const v = runState(runsOf(sha, io), path);
      last = v.run ?? last;
      return v.state === "waiting" ? undefined : v;
    }),
    {
      minutes,
      io,
      timeout: (message) => {
        const problem = last
          ? message + (last.html_url ? ` at ${last.html_url}` : "")
          : `${message}. No run seen. Check why ${path} did not start`;
        return retryable(problem, ". Then run the same command again.");
      },
    },
  );
  if (done.state === "red")
    throw retryable(
      `${path} failed: ${done.run.html_url}`,
      `\n  gh run rerun ${done.run.id} --failed\n  Then run the same release:ship command.`,
    );
  say(`${path} is green: ${last.html_url}`);
}

export async function merge({ pr, sha, yes }, io = IO) {
  const pull = api(`repos/${REPO}/pulls/${pr}`, io);
  const { why, hold } = checkPr(pull, commentsOf(pr, io), { pr, sha, yes });
  // A withdrawal alone may leave read-only work on an already tagged merge.
  // No other refusal qualifies. The exact tag must point to this merge commit.
  const refused = () => new Error(`PR #${pr} may not ship:\n  - ${why.join("\n  - ")}`);
  const canResume = why.length === 1 && hold && pull.merged === true && SHA.test(pull.merge_commit_sha);
  if (why.length > 0 && !canResume) throw refused();
  const version = JSON.parse(fileAt("package.json", sha, io)).version;
  if (!pull.head.ref.endsWith(version)) throw new Error(`branch ${pull.head.ref} but package.json says ${version}`);
  if (hold && tagCommit(tagName(version), io) !== pull.merge_commit_sha) throw refused();
  const onNpm = await io.npmLatest();
  if (later(onNpm, version)) throw new Error(`npm already has the later ${onNpm}; ${version} is not released any more`);
  if (pull.merged) {
    say(`#${pr} is already merged as ${pull.merge_commit_sha}`);
    if (hold) return { version, commit: pull.merge_commit_sha, hold };
    return { version, commit: pull.merge_commit_sha };
  }
  if (!later(version, onNpm)) throw new Error(`${version} is not later than npm's ${onNpm}`);
  say(`#${pr} is release ${version} at ${sha}; waiting for its checks`);
  let blocked = 0;
  await until(
    "the PR's checks",
    async () => {
      const read = await tolerant(() => [api(`repos/${REPO}/pulls/${pr}`, io), runsOf(sha, io)])();
      if (!read) return undefined;
      const [now, runs] = read;
      if (now.head.sha !== sha) throw new Error(`the PR's head moved to ${now.head.sha}: it needs a new review`);
      if (now.state !== "open") throw new Error("the PR was closed or merged meanwhile; run the same command again");
      if (now.mergeable_state === "behind" || now.mergeable_state === "dirty")
        throw new Error(`the PR is ${now.mergeable_state}: main moved. Merge main into it, then review the new head`);
      const { state, run } = runState(runs, "ci.yml");
      if (state === "red") throw new Error(`the PR's CI failed: ${run.html_url}`);
      // `unstable`: every required check is green and an informational one is not (as the train merges).
      if (state !== "green") return false;
      if (["clean", "unstable", "has_hooks"].includes(now.mergeable_state)) return true;
      // CI is green and GitHub still refuses: another required check (CodeQL) is running or has failed.
      if (blocked++ === 0) say(`CI is green; GitHub says "${now.mergeable_state}": another required check is open`);
      if (blocked > 80)
        throw new Error(
          `still "${now.mergeable_state}" 20 minutes after CI: gh api repos/${REPO}/commits/${sha}/check-runs?per_page=100 names the check`,
        );
      return false;
    },
    { everyS: 15, io },
  );
  const main = io.mainState();
  if (main.red !== false)
    throw new Error(
      main.red ? redMessage(main, "a fix PR, not a release") : `cannot tell whether main is red: ${main.why}`,
    );
  // Approval can be withdrawn while CI runs, even if the head never moves.
  recheckReview(pr, sha, io);
  const body = JSON.stringify({ sha, merge_method: "merge" });
  const done = JSON.parse(io.gh(["api", "-X", "PUT", `repos/${REPO}/pulls/${pr}/merge`, "--input", "-"], body));
  say(`merged as ${done.sha}`);
  return { version, commit: done.sha };
}

/** The commit a tag names (an annotated tag is followed), or undefined when there is no such tag. */
function tagCommit(tag, io) {
  const ref = api(`repos/${REPO}/git/matching-refs/tags/${tag}`, io).find((r) => r.ref === `refs/tags/${tag}`);
  if (!ref) return undefined;
  return ref.object.type === "tag" ? api(`repos/${REPO}/git/tags/${ref.object.sha}`, io).object.sha : ref.object.sha;
}

export function tagRelease(tag, commit, io, { pr, sha }) {
  const at = tagCommit(tag, io);
  if (at !== undefined && at !== commit) throw new Error(`${tag} already exists at ${at}, not ${commit}`);
  if (at === undefined) {
    // The merge commit has its own CI wait. The review names the PR head.
    recheckReview(pr, sha, io);
    const body = JSON.stringify({ ref: `refs/tags/${tag}`, sha: commit });
    io.gh(["api", "-X", "POST", `repos/${REPO}/git/refs`, "--input", "-"], body);
  }
  say(`${tag} ${at === undefined ? "created" : "is already"} at ${commit}`);
}

const get = (url, init) => fetch(url, { ...init, signal: AbortSignal.timeout(30_000) });
async function npmDoc(name) {
  const r = await get(`https://registry.npmjs.org/${encodeURIComponent(name)}`);
  if (!r.ok) throw new Error(`npm answered ${r.status} for ${name}`);
  return r.json();
}

/** `clawhub` from PATH (a `.cmd` on Windows, hence the shell; every argument is ours). */
function clawhub(args) {
  return spawnSync(["clawhub", ...args].join(" "), { encoding: "utf8", shell: true, timeout: 120_000 });
}

function stageSkill(tag) {
  const dir = join(mkdtempSync(join(tmpdir(), "archlang-skill-")), "archlang");
  mkdirSync(dir);
  writeFileSync(join(dir, "SKILL.md"), fileAt("skills/archlang/SKILL.md", tag));
  return dir;
}

const SKILL_HELD = {
  ok: false,
  note: "ClawHub publication skipped. Re-run after approval to check or publish the skill.",
};

/** Read ClawHub even on a held resume. Stage the tag's file before the final review read. */
function prepareSkill(tag, version, hold, io) {
  if (io.clawhub(["--help"]).status !== 0)
    return { ok: false, note: "ClawHub: no `clawhub` here; npm i -g clawhub, then run this command again" };
  if (io.clawhub(["whoami"]).status !== 0)
    return { ok: false, note: "ClawHub: not logged in; `clawhub login` is the owner's, then run this command again" };
  if (`${io.clawhub(["inspect", "archlang"]).stdout}`.includes(version))
    return { ok: true, note: `ClawHub: ${version} is live` };
  if (hold) return SKILL_HELD;
  try {
    return { dir: io.stageSkill(tag) };
  } catch (error) {
    return { ok: false, note: `ClawHub: could not stage the skill from ${tag} (${error.message})` };
  }
}

function publishSkill(dir, version, io) {
  const r = io.clawhub([
    "skill",
    "publish",
    `"${dir}"`,
    "--slug",
    "archlang",
    "--name",
    "ArchLang",
    "--version",
    version,
  ]);
  const said = (r.stderr || r.stdout || "").trim().split("\n").pop();
  // A second run while ClawHub still scans the first upload: the version is there but not shown yet.
  if (r.status === 0 || /already (exists|published)/i.test(said))
    return { ok: true, note: `ClawHub: ${version} submitted; it shows after their scan (clawhub inspect archlang)` };
  return { ok: false, note: `ClawHub: publish failed: ${said}` };
}

const MARKETPLACE = "VS Code Marketplace";
const OPEN_VSX = "Open VSX";

/** Each channel's read-back: `[name, async () => true when it shows the release]`. */
function channels(tag, version) {
  const manifest = (dir) => JSON.parse(fileAt(dir === "." ? "package.json" : `${dir}/package.json`, tag));
  const ext = manifest("editors/vscode").version;
  const shim = JSON.parse(fileAt("packages/mcp/server.json", tag));
  const gallery = "https://marketplace.visualstudio.com/_apis/public/gallery/publishers/ChanMeng/vsextensions/archlang";
  return [
    ...PACKAGES.map(manifest).map((m) => [
      `npm ${m.name}@${m.version}`,
      async () => m.version in (await npmDoc(m.name)).versions,
    ]),
    [
      `GitHub Release ${tag} with its .mcpb`,
      async () => api(`repos/${REPO}/releases/tags/${tag}`).assets.some((a) => a.name.endsWith(".mcpb")),
    ],
    [
      `MCP registry ${shim.version}`,
      async () => {
        const r = await get(
          `https://registry.modelcontextprotocol.io/v0.1/servers/${encodeURIComponent(shim.name)}/versions/latest`,
        );
        const { server } = await r.json();
        return (
          server.version === shim.version &&
          server.description === shim.description &&
          server.remotes?.[0]?.url === shim.remotes?.[0]?.url
        );
      },
    ],
    [`${MARKETPLACE} ${ext}`, async () => (await get(`${gallery}/${ext}/vspackage`)).ok],
    [`${OPEN_VSX} ${ext}`, async () => (await get(`https://open-vsx.org/api/ChanMeng/archlang/${ext}`)).ok],
    [
      `jsDelivr ${version}`,
      async () => (await get(`https://cdn.jsdelivr.net/npm/@chanmeng666/archlang@${version}/+esm`)).ok,
    ],
  ];
}

export async function verify(tag, version, advise = say, missing, io = IO) {
  const shown = await Promise.all(
    io.channels(tag, version).map(async ([name, probe]) => {
      const ok = await until(name, async () => probe().catch(() => false), { minutes: 10, io }).catch(() => false);
      say(`${ok ? "ok     " : "MISSING"} ${name}`);
      if (!ok) missing?.(name);
      return ok;
    }),
  );
  if (!shown[PACKAGES.length])
    advise("no .mcpb: release.yml stays green without it; rerun its `attach-mcpb` job (gh run rerun --job <id>)");
  return shown.every(Boolean);
}

/** The OpenAI plugin ZIP `release.yml` built from the tag; the portal upload is browser work. */
export async function openaiZip(commit, version, out, io = IO) {
  let scratch;
  let createdOut = false;
  let result;
  try {
    const { run } = runState(runsOf(commit, io), "release.yml");
    if (!run) throw new Error("no release.yml run found");
    // gh extracts exclusively. Stage on the destination volume so a single rename replaces the last good ZIP.
    if (out !== undefined) createdOut = mkdirSync(out, { recursive: true }) !== undefined;
    scratch = mkdtempSync(join(out ?? tmpdir(), "archlang-openai-"));
    await downloadZip(run.id, scratch, io);
    const name = `archlang-plugin-${version}.zip`;
    const downloaded = join(scratch, name);
    if (!lstatSync(downloaded).isFile()) throw new Error(`${name} is not a file`);
    const zip = out === undefined ? downloaded : resolve(out, name);
    // Without --out, the reported file lives in the download directory until the portal upload.
    if (out === undefined) scratch = undefined;
    else renameSync(downloaded, zip);
    result = { ok: true, note: `OpenAI ZIP ready at ${zip} (docs/integrations.md § OpenAI plugin directory)` };
  } catch (e) {
    const how = `build it from ${tagName(version)}: npm run build:openai-plugin`;
    const status = out === undefined ? "no ZIP" : "no new ZIP in --out";
    result = { ok: false, note: `OpenAI: ${status} (${e.message}); ${how}` };
  } finally {
    if (scratch) {
      try {
        rmSync(scratch, { recursive: true, force: true, maxRetries: 3 });
      } catch (error) {
        result.note += `. Could not clean up ${scratch} (${error.message})`;
      }
    }
    if (createdOut && !result.ok) {
      // Only remove the empty output folder. Another writer may have added a file during extraction.
      try {
        rmdirSync(out);
      } catch (error) {
        if (!["ENOENT", "ENOTEMPTY", "EEXIST"].includes(error.code))
          result.note += `. Could not clean up ${out} (${error.message})`;
      }
    }
  }
  return result;
}
const tagName = (version) => `v${version}`;

/** A comment read after tagging may fail. Keep the hold and finish the read-only steps. */
function reviewHold({ pr, sha }, io) {
  try {
    return reviewRefusal(commentsOf(pr, io), sha, pr)?.message;
  } catch {
    return `Could not verify approval of ${sha} on release PR #${pr}`;
  }
}

function workflowFailure(errors, hold) {
  if (!hold) return new Error(errors.map((e) => e.message).join("\n"));
  const why = errors.map((e) => e.problem ?? e.message);
  return new Error(`Review hold after tagging: ${hold}. Leave failed jobs stopped.\n${why.join("\n")}`);
}

export async function main(argv, io = IO) {
  const args = parseArgs(argv);
  const { version, commit, hold } = await merge(args, io);
  const tag = tagName(version);
  try {
    await io.waitRun(commit, "ci.yml", 40);
  } catch (error) {
    if (hold) throw workflowFailure([error], hold);
    throw error;
  }
  if (!hold) tagRelease(tag, commit, io, args);
  // Both runs start on the tag. A release failure stops local polling only.
  const storePoll = new AbortController();
  let storeError;
  try {
    await Promise.all([
      io.waitRun(commit, "release.yml", 60),
      io.waitRun(commit, "publish-openvsx.yml", 30, { ...io, signal: storePoll.signal }).catch((error) => {
        // throwIfAborted throws the reason itself. Timers wrap it as the AbortError's cause.
        const { aborted, reason } = storePoll.signal;
        if (aborted && (error === reason || error.cause === reason)) return;
        storeError = error;
        io.report(error.problem ?? error.message);
      }),
    ]);
  } catch (error) {
    storePoll.abort();
    throw workflowFailure(storeError ? [error, storeError] : [error], hold ?? reviewHold(args, io));
  }
  let retry;
  const missing = [];
  const all = await io.verify(
    tag,
    version,
    (advice) => {
      retry = advice;
    },
    (name) => missing.push(name),
    io,
  );
  // The tag has already started the registry workflows. Only the separate
  // ClawHub publication can still be stopped. A held resume stays read-only.
  let skill = prepareSkill(tag, version, hold, io);
  const beforePublish = hold ?? reviewHold(args, io);
  if (skill.dir) skill = beforePublish ? SKILL_HELD : publishSkill(skill.dir, version, io);
  const zip = await io.openaiZip(commit, version, args.out, io);
  // Approval can change during ClawHub publication or the ZIP download.
  const blocked = beforePublish ?? reviewHold(args, io);
  if (retry && !blocked) io.report(retry);
  const upload = blocked
    ? ". Do not upload until approval is restored."
    : zip.ok
      ? ". Upload the ZIP in the portal."
      : "";
  const notes = [skill, { ...zip, note: zip.note + upload }];
  if (storeError) {
    // The workflow covers both stores. Only read-back tells us which version is missing where.
    if (missing.length) notes.push({ ok: false, note: `Missing: ${missing.join(", ")}` });
    const detail = blocked
      ? `${storeError.problem ?? "publish-openvsx.yml failed"}. Leave failed jobs stopped.`
      : storeError.message;
    const storeMissing = missing.some((name) => name.startsWith(MARKETPLACE) || name.startsWith(OPEN_VSX));
    const live = all || (missing.length > 0 && !storeMissing);
    const status = live ? "Both stores already serve the new version. " : "";
    notes.push({ ok: false, note: `Extension stores (${MARKETPLACE} and ${OPEN_VSX}): ${status}${detail}` });
  }
  io.report(`\n${tag}: https://github.com/${REPO}/releases/tag/${tag}\n${notes.map((n) => `- ${n.note}`).join("\n")}`);
  io.report(
    "- Then: read inside the published .vsix, and draw https://archlang.uk/arch-plan-demo.html after the Deploy run.",
  );
  if (blocked) {
    io.report(`- Review hold after tagging: ${blocked}. The tag and its registry workflows are unaffected.`);
    const status = beforePublish ? "No new ClawHub publication was made. " : "";
    throw new Error(`${tag} already exists. ${status}See the review hold and ClawHub result above.`);
  }
  if (!all || notes.some((n) => !n.ok)) throw new Error("a channel or step above is not done");
}

// Compare real paths: started through a junction or symlink, argv[1] keeps the link path.
const isEntry = (() => {
  try {
    return realpathSync(fileURLToPath(import.meta.url)) === realpathSync(process.argv[1] ?? "");
  } catch {
    return false;
  }
})();

export async function cli(argv, io = IO) {
  try {
    await main(argv, io);
    return 0;
  } catch (e) {
    io.error(`release-ship: ${e.message}`);
    return 1;
  }
}

if (isEntry) process.exitCode = await cli(process.argv.slice(2));
