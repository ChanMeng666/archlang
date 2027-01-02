#!/usr/bin/env node
/**
 * `npm run train` — land several reviewed PRs with ONE full CI run.
 *
 * Why: `main`'s required checks are strict, so PRs merge one at a time, each synced with `main`, each sync
 * re-running CI and re-read by the red team, then `main` runs the full suite again
 * (`archlang-lab/plans/ci-throughput-research.md`). GitHub's merge queue needs an organization-owned repo. A train
 * cuts `train/<UTC stamp>` from `origin/main`'s tip, merges each member PR's reviewed head into it and opens
 * one ordinary PR against `main` (the train PR). CI runs every leg on a `train/` PR, and the push run for
 * the train's merge commit skips its work when that PR run proved the identical tree (`scripts/ci-proven.mjs`).
 *
 *   npm run train -- <pr> [<pr>…] [--dry-run] [--json]     build (in the order given)
 *   npm run train -- --land <train pr> [--wait] [--json]   verify, merge, clean up (the coordinator only)
 *   npm run train -- --abandon <train pr> [--json]         carry withdrawals, then close it
 *
 * `train.yml` builds in two jobs, so that no member's code runs where the token is; the same build in three steps:
 *   merge-train.mjs <pr> [<pr>…] --hand-over <dir>         no token: build, then write the bundle and manifest
 *   merge-train.mjs <pr> [<pr>…] --from <dir> --ready <f>  other machine, runs no member's code: build again from
 *                                                          GitHub's facts, taking only the generated artifacts from
 *                                                          `<dir>`; the head must be the one handed over
 *   merge-train.mjs --open <f>                             the only step with the token: push it, open the train PR
 * `scripts/train-handover.mjs` holds what passes between them and why it is safe to read.
 *
 * A build, and a landing (before a `--wait` and again just before it merges), stop (exit 2) while `main` is
 * red (`scripts/main-red.mjs`), unless `--fixes-red-main` declares the train the fix. When that cannot be
 * read after bounded retries, both modes warn and continue, as on main.
 *
 * The three laws of `docs/agents/commands.md` § Merging a PR, as a train keeps them:
 *   1. A member boards at its pinned SHA: its head, approved by the newest `reviewed <full sha>` comment
 *      from the owner or a collaborator ({@link reviewOf}: the comment's FIRST line is exactly that, so a
 *      review asking for fixes, worded otherwise, never pins). A newer `withdrawn <full sha>` comment from
 *      the same people takes that approval back: the SHA neither boards nor lands at any tier, and a later
 *      head needs its own approval, a low-tier one too ({@link withdrawalRefusal}). A withdrawal of a member
 *      pin on the train requires a later review on the member PR. On a refused landing or abandonment,
 *      copy outstanding withdrawals to the affected members. A train-head or unidentifiable withdrawal
 *      holds all members. A rebuild without either step reads only member reviews. Otherwise a low-tier PR (`classify()` of
 *      `scripts/risk-tier.mjs` over what it changed since its merge base with `main`) needs none. The train
 *      merges exactly that SHA; at landing each member's head must still be it, its tier is recomputed,
 *      the pin must be in the train head, and the train PR merges with `--match-head-commit <train head>`.
 *   2. At build, each member's own CI workflow RUN on its pin must be `completed` and successful; at
 *      landing, the train PR's own run on the train head ({@link latestCiRun}: event `pull_request`, the
 *      train branch, the head SHA, the run's `pull_requests` naming the train PR; a run that names no PR
 *      is reported as that, never accepted: {@link unlinkedCiRun}), then every check-run on
 *      that SHA, read row by row (an empty list is "not yet", never "green"). A run that concluded
 *      `failure` passes only when `Benchmark (informational)` is its only failed job ({@link judgeRun}).
 *   3. The train head is a merged head: landing needs a `reviewed <train head>` comment on the train PR,
 *      except for a train of low-tier members only, or one member whose tree is the train head's, or one
 *      member when main brought only low-tier paths and the train tree differs from the member's only in
 *      low-tier paths ({@link law3}; the paths from git, read at build and again at landing, never from
 *      the record; any failure to read them asks for the review). The build prints each member's re-review focus: the `sync:main` focus with "the
 *      other side" = everything else in the train (main since the member's merge base, plus the others).
 *
 * Build: each PR must be open, target `main`, come from this repository, not be a draft or a `train/` PR,
 * have a pinned SHA and a green CI run on it; any refusal stops the build before anything is created
 * (exit 2). Then a worktree at `<primary>/.claude/worktrees/train-<stamp>` (next to the agents' worktrees,
 * with a `node_modules` junction to the primary's; with `TRAIN_NODE_MODULES=install`
 * a fresh `npm ci` of the base instead, so no link is made, and the install and `gen:all` run
 * without the credentials in {@link SECRET_ENV}; with `container`, which `train.yml` sets, `gen:all` and the guards run in a
 * container over a clone of its own, and the worktree gets no `node_modules`; neither on Windows), and per member `git merge --no-ff --no-commit <pinned>`
 * (a fresh merge commit even for one up-to-date member), conflicts resolved by `sync:main`'s rules with the
 * sides reversed ({@link resolveUnmerged} with `keep` 2: ours is the train, main plus the earlier members).
 * A hand conflict, or CHANGELOG lines the merge leaves outside `[Unreleased]`, aborts that merge and DROPS
 * the member, naming what it conflicted with (main, or an earlier member); the build goes on. The merge
 * message is GitHub's: `Merge pull request #<n> from <owner>/<branch>`, a blank line, the PR title.
 *
 * Generated artifacts, the invariant: the train TIP equals the generators' output. `npm run gen:all` runs
 * once, after the last merge, and what it changes is committed on top (`chore(train): regenerate …`). The
 * member merges in between may hold a textual merge of an artifact (a scripted conflict takes the train's
 * side); none of them is ever a branch tip, CI-tested, deployed or on `main`'s first-parent line. Once
 * per train, not per merge: each `gen:all` costs minutes, and only the tip is checked (`check:drift`).
 * The CHANGELOG verdict (`changelogVerdict` of `scripts/check-changelog-unreleased.mjs`) is taken per
 * merge (to name the member at fault) and again on the tip against the base, on the root changelog, as CI's
 * `changelog` job will, and on each package's own.
 *
 * Then the read-only guards run on the tip ({@link runGuards}, `scripts/early-tests.mjs`: the quick tests that
 * judge the tree by reading it, about a minute), before anything is pushed. Two members, each green alone, collide there first: a guard one
 * brings refuses what another wrote. A red one stops the build (exit 2), listing every line hit with the member that
 * wrote it, so the next train goes without that member (with `--fixes-red-main`, a failure that is all
 * `main`'s is only logged). Guards that cannot run are logged and never stop a train:
 * the train PR's full CI runs every one of them again.
 *
 * The train head is always a fresh commit, never the base or a member's head ({@link headIsFresh}, checked
 * before the push and again at landing): check-runs are matched to a SHA by name, so a head shared with a
 * member PR would show that PR's ordinary run (Node 18, Node 20, Windows green by skipping) as the train's.
 *
 * The train PR's body holds the record ({@link renderRecord}), first: base, head, members with their
 * pinned SHAs, dropped PRs with the reason. `--land` and `--abandon` read it, and `--land` re-derives every
 * member fact from GitHub and git instead of trusting it; no local state file. The focus is capped in the
 * body and posted whole as a comment when cut. `--dry-run` builds everything, pushes nothing, opens
 * nothing, removes its worktree.
 *
 * Land: refuse unless every check of {@link landVerdict} holds; `--wait` polls every 30 s, at most 90
 * minutes, while only CI (or law 3's comment, or GitHub's UNKNOWN merge state) is pending, printing a line
 * when what it waits for changes and otherwise one in {@link WAIT_REPORT_POLLS} polls, and re-reads a
 * BLOCKED merge state that lags green CI for a short bounded grace ({@link BLOCKED_POLL}). Before merging
 * it prints FT1's answer, `node scripts/ci-proven.mjs --run <that run>` (`proves: yes|no|unknown (…)`):
 * information, never a refusal. Then `gh pr merge --merge --match-head-commit <full sha>`, then the state
 * is re-read: nothing is cleaned up unless the train PR reads MERGED. A train PR that already reads MERGED
 * with the recorded head as its merge's second parent resumes at the cleanup. GitHub marks each member
 * merged on its own once its head is reachable from `main`; each is polled, bounded, and cleaned up by
 * {@link cleanupPlan}. Then the train branch (only at the recorded head) and the train's own worktree.
 *
 * {@link forbidden} is checked before every `git` and `gh` call. A `gh` read ({@link isGhRead}) that fails
 * on a transient error (HTTP 5xx, a network timeout) is retried, bounded ({@link READ_RETRY}); a write never is.
 * Exit codes: 0 done, 2 stopped for an agent, 1 error or a problem after the merge. Zero dependencies.
 */
import { spawnSync } from "node:child_process";
import {
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  realpathSync,
  rmSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, posix, resolve, win32 } from "node:path";
import { fileURLToPath } from "node:url";
import { guardFindings, MAX_FAILURES, runGuards } from "./early-tests.mjs";
import { FIXES_FLAG, judgeMain, mainRunsPath, redMessage } from "./main-red.mjs";
import { classify } from "./risk-tier.mjs";
import {
  ARTIFACTS_JSON,
  artifactSets,
  changedExports,
  changelogVerdicts,
  defaultRunGen,
  EXPORT_GLOBS,
  focusFiles,
  focusJson,
  goneFiles,
  importLinked,
  importReader,
  isChangelog,
  isRegenerated,
  law3Refusal,
  logText,
  reportLines,
  resolveUnmerged,
  scriptableSets,
  sideDiff,
  stageRegenerated,
  treeDiff,
} from "./sync-main.mjs";
import { applyPayload, isPlainPath } from "./sync-pr.mjs";
import {
  Refused,
  dockerBox,
  parseBoxReport,
  readHandover,
  stampOf,
  takeRegenerated,
  writeHandover,
} from "./train-handover.mjs";

export const TRAIN_PREFIX = "train/";
const MAIN = "main";
const REMOTE = "origin";
const SHA = /^[0-9a-f]{40}$/;
const TRAIN_BRANCH = /^train\/\d{8}-\d{6}$/;
const BEGIN = "<!-- train-record:begin -->";
const END = "<!-- train-record:end -->";
const EXEMPT_LABEL = "changelog-exempt";
const TIERS = ["low", "medium", "high"];
/** Who may post a `reviewed <sha>` that counts (a user-owned repository has no members). */
export const REVIEWERS = ["OWNER", "COLLABORATOR"];
/** Jobs and check-runs that never gate. */
export const INFORMATIONAL_CHECKS = ["Benchmark (informational)"];
/** A `mergeStateStatus` the train PR may merge from. BEHIND and DIRTY mean `main` moved: rebuild. */
export const MERGEABLE_STATES = ["CLEAN", "UNSTABLE", "HAS_HOOKS"];
export const WAIT = { intervalMs: 30_000, timeoutMs: 90 * 60_000 };
/** While `--wait` waits for the same thing, print one line in this many polls (every 5 minutes at 30 s). */
export const WAIT_REPORT_POLLS = 10;
/** A read that fails on a transient error is tried this often in all, waiting 2, 4, then 8 s between. */
export const READ_RETRY = { intervalMs: 2_000, attempts: 4 };
/** GitHub marks indirect merges asynchronously: poll each member this often, this many times. */
export const MEMBER_POLL = { intervalMs: 10_000, attempts: 18 };
/** GitHub computes `mergeStateStatus` lazily: an UNKNOWN is re-read this often, this many times. */
export const UNKNOWN_POLL = { intervalMs: 5_000, attempts: 3 };
/**
 * `TRAIN_NODE_MODULES` values: `link` (default: a junction to the primary's), `install` (`npm ci`) or `container`
 * (`npm ci` of the base in a clone, then the members' code in a container over it: `train-handover.mjs`).
 */
export const NODE_MODULES_MODES = ["link", "install", "container"];

/**
 * Credentials the train's own `git` and `gh` calls use (the environment holds them) and
 * that the code it runs for the train tree (`npm ci`'s install scripts, `gen:all`) must never see.
 */
export const SECRET_ENV =
  /^(?:GH_TOKEN|GITHUB_TOKEN|GH_ENTERPRISE_TOKEN|GIT_CONFIG_(?:COUNT|KEY_\d+|VALUE_\d+|PARAMETERS))$/;

/** Run `fn` with every {@link SECRET_ENV} variable removed from `process.env`, then put them back. */
export function withoutSecrets(fn) {
  const saved = Object.entries(process.env).filter(([k]) => SECRET_ENV.test(k));
  for (const [k] of saved) delete process.env[k];
  try {
    return fn();
  } finally {
    for (const [k, v] of saved) process.env[k] = v;
  }
}

/**
 * `npm ci` in the train's worktree (`TRAIN_NODE_MODULES=install`) or in the container's clone (`container`);
 * true on success. It runs at the base, before any member merges, so it installs main's dependencies (as the link mode shares the primary's).
 */
export function defaultInstall(cwd) {
  const r = spawnSync("npm", ["ci", "--no-audit", "--no-fund"], {
    cwd,
    stdio: ["ignore", 2, 2],
    shell: process.platform === "win32",
  });
  return r.status === 0;
}

/** Every `node_modules` directory at most `depth` levels below `dir`, never following a link. */
function nodeModulesBelow(dir, depth) {
  const found = [];
  const walk = (d, left) => {
    let entries;
    try {
      entries = readdirSync(d);
    } catch {
      return;
    }
    for (const name of entries) {
      if (name === ".git") continue;
      const p = join(d, name);
      const st = lstatSync(p, { throwIfNoEntry: false });
      if (!st?.isDirectory() || st.isSymbolicLink()) continue;
      if (name === "node_modules") found.push(p);
      else if (left > 1) walk(p, left - 1);
    }
  };
  walk(dir, depth);
  return found;
}
/** GitHub's BLOCKED lags the last check by seconds: under `--wait`, with CI green, re-read it this often. */
export const BLOCKED_POLL = { intervalMs: 10_000, attempts: 6 };
/** Bound each CLI invocation, including writes. The main check has its own tighter deadline. */
const GH_TIMEOUT_MS = 60_000;
const MAIN_RED_TIMEOUT_MS = 5_000;
/** The refusal for a merge state outside MERGEABLE_STATES; {@link onlyBlocked} matches its BLOCKED text. */
const stateRefusal = (state) => `the train PR's mergeStateStatus is ${state}`;
const BLOCKED_REFUSAL = stateRefusal("BLOCKED");
/** The longest focus text the body carries; a longer one is cut there and posted whole as a comment. */
export const FOCUS_CAP = 20_000;
const COMMENT_CAP = 60_000;
export const OTHER_SIDE = "the rest of the train";

// ---- pure cores --------------------------------------------------------------------------------

/** `train/<YYYYMMDD-HHMMSS>` of a Date, in UTC. */
export function trainBranch(date) {
  const p = (n, w = 2) => String(n).padStart(w, "0");
  const d = date;
  return `${TRAIN_PREFIX}${p(d.getUTCFullYear(), 4)}${p(d.getUTCMonth() + 1)}${p(d.getUTCDate())}-${p(d.getUTCHours())}${p(d.getUTCMinutes())}${p(d.getUTCSeconds())}`;
}

export const isTrainBranch = (name) => typeof name === "string" && TRAIN_BRANCH.test(name);

/**
 * A git question whose every revision is a full SHA, and that reads only objects: no ref, index, worktree or
 * attribute. Its answer cannot change, so one run of this script asks it once (a process is slow on Windows).
 * A diff with content is not one: `.gitattributes` of the checkout can change what it prints.
 */
const SETTLED = new RegExp(
  [
    "show SHA:.+",
    "cat-file -e SHA\\^\\{commit\\}",
    "merge-base (?:--all |--is-ancestor )?SHA SHA",
    "rev-parse -q --verify SHA\\^\\{commit\\}\\^\\{tree\\}",
    "diff --name-only --no-renames SHA SHA -z",
    "diff-tree -r -z --name-only --no-renames SHA SHA",
  ]
    .map((form) => `^${form.replaceAll("SHA", "[0-9a-f]{40}")}$`)
    .join("|"),
  "s",
);

/** The train's own worktree: `<primary>/.claude/worktrees/train-<stamp>`; the only one the script removes. */
export const trainWorktree = (primary, branch) => join(primary, ".claude", "worktrees", branch.replace("/", "-"));

/** `refs/heads/main`, `heads/main`, `+main` … all name `main`. */
const namesMain = (ref) => {
  let r = ref.startsWith("+") ? ref.slice(1) : ref;
  if (r.startsWith("refs/")) r = r.slice("refs/".length);
  if (r.startsWith("heads/")) r = r.slice("heads/".length);
  return r === MAIN;
};

/**
 * Why a `git` or `gh` invocation is refused, or null. Checked before every call the script makes, so a
 * code path that builds a forbidden command fails loudly instead of running it. Refused: a push whose
 * destination is `main` (any spelling), a force push (`--force*`, a short-flag bundle holding `f`, a
 * `+refspec`), a bulk push (`--mirror`, `--all`, `--prune`, `--tags`); `gh --admin` and `--auto`
 * anywhere; `gh pr merge` other than a plain `--merge` (squash, rebase, `-d`/`--delete-branch`); `gh api`
 * other than a GET (`-X`/`--method`, or a field or input flag, which makes it a POST).
 */
export function forbidden(cmd, args) {
  if (cmd === "git" && args[0] === "push") {
    for (const a of args.slice(1)) {
      if (a.startsWith("--")) {
        if (a.startsWith("--force") || ["--mirror", "--all", "--prune", "--tags"].includes(a))
          return `force or bulk push (${a})`;
        continue;
      }
      if (a.startsWith("-")) {
        if (a.includes("f")) return `force push (${a})`;
        continue;
      }
      if (a.startsWith("+")) return `force push (${a})`;
      const dst = a.includes(":") ? a.slice(a.lastIndexOf(":") + 1) : a;
      if (namesMain(dst)) return `push naming ${MAIN} (${a})`;
    }
  }
  if (cmd === "gh") {
    for (const a of args) if (a === "--admin" || a === "--auto") return `gh ${a}`;
    if (args[0] === "pr" && args[1] === "merge") {
      for (const a of args.slice(2))
        if (["--squash", "-s", "--rebase", "-r", "--delete-branch", "-d"].includes(a)) return `gh pr merge ${a}`;
      if (!args.includes("--merge")) return "gh pr merge without --merge";
    }
    if (args[0] === "api") {
      for (let i = 1; i < args.length; i++) {
        const a = args[i];
        if (a === "-X" || a === "--method") {
          if ((args[i + 1] ?? "").toUpperCase() !== "GET") return `gh api ${a} ${args[i + 1]}`;
        } else if (/^(-X|--method=)/.test(a) && a.replace(/^(-X|--method=)/, "").toUpperCase() !== "GET") {
          return `gh api ${a}`;
        } else if (/^-[fF]|^--(?:(?:raw-)?field|input)(?:=|$)/.test(a)) {
          return `gh api ${a} (not a GET)`;
        }
      }
    }
  }
  return null;
}

/** Whether a `gh` call only reads; anything unlisted counts as a write (`gh api`: {@link forbidden} allows a GET only). */
export const isGhRead = (args) =>
  args[0] === "api" ||
  (args[0] === "repo" && args[1] === "view") ||
  (args[0] === "pr" && (args[1] === "view" || args[1] === "list"));

const TRANSIENT_GH =
  /\bETIMEDOUT\b|\bHTTP 5\d\d\b|\bstatus code:? 5\d\d\b|\btimeout\b|\btimed out\b|context deadline exceeded|connection (?:reset|closed|aborted)|\b(?:ECONNRESET|EPIPE|EOF)\b|broken pipe|error connecting to|Something went wrong while executing your query/i;

/** Whether `gh`'s stderr names an error a repeated read may not meet: a 5xx, a timeout, a dropped connection. */
export const isTransientGh = (stderr) => TRANSIENT_GH.test(String(stderr ?? ""));

const FIRST_LINE_REVIEW = /^reviewed ([0-9a-f]{40})[ \t]*$/;
/**
 * A trusted comment starting with "withdrawn" holds every SHA it names, including short
 * forms and lists spanning multiple lines. An unreadable withdrawal still holds (hex null).
 */
const WITHDRAWN_LINE = /^[\s`]*withdrawn/i;
const FIRST_PIN = /^[\s`]*withdrawn[\s`:]+[0-9a-f]{7,40}(?![0-9a-z])/i;
const WITHDRAWN_SHA = /(?<![0-9a-z])[0-9a-f]{7,40}(?![0-9a-z])/gi;

const isNewer = (a, b) => a.at > b.at || (a.at === b.at && a.i > b.i);

/** Trusted comments. An edit can turn an older comment into a withdrawal after approval. */
const reviewerComments = (comments) =>
  (Array.isArray(comments) ? comments : []).flatMap((c, i) =>
    REVIEWERS.includes(c?.authorAssociation) && typeof c?.body === "string"
      ? [
          {
            at: Date.parse(c.createdAt ?? "") || 0,
            i,
            body: c.body.replace(/\r\n?/g, "\n"),
            edited: c.includesCreatedEdit || c.lastEditedAt,
          },
        ]
      : [],
  );

/** Every approval, `{ at, i, sha }`: the first line is exactly `reviewed <40-hex>`. */
const approvalsOf = (comments) =>
  reviewerComments(comments).flatMap(({ at, i, body }) => {
    const m = FIRST_LINE_REVIEW.exec(body.split("\n")[0]);
    return m ? [{ at, i, sha: m[1] }] : [];
  });

/** A withdrawal of unknown edit time cannot be superseded by creation time. */
const withdrawalsOf = (comments, { trainPins = false } = {}) =>
  reviewerComments(comments).flatMap(({ at, i, body, edited }) => {
    const line = body.trimStart().split("\n", 1)[0].trim();
    if (!WITHDRAWN_LINE.test(line)) return [];
    const pins = body.match(WITHDRAWN_SHA) ?? [];
    // On this PR preserve the original hold for an unclear first line, even if the
    // explanation mentions a previously approved SHA. Train members can be listed below it.
    if (!pins.length || (!trainPins && !FIRST_PIN.test(line))) pins.push(null);
    return pins.map((hex) => ({
      at: edited ? Infinity : at,
      i,
      hex: hex?.toLowerCase() ?? null,
      line,
    }));
  });

/** The release requires the owner. A member pin always belongs on its own PR, even when held on the train. */
function reapproval(sha, { kind = "member", pr, edited, source }) {
  const who = kind === "release" ? "the owner" : "the owner or a collaborator";
  const where = pr ? `${kind} PR #${pr}` : `this ${kind} PR`;
  const review = `After re-review, ${who} must post a new comment on ${where} with first line \`reviewed ${sha}\` and the reviewing model on line two`;
  if (!edited) return review;
  return (
    `${review}. A new approval alone cannot clear an edited withdrawal. ` +
    `For each such hold on ${source ?? where}, once all its findings are resolved, have its author prefix the comment with \`Resolved: \`, preserving the reason`
  );
}

/**
 * Why the withdrawals among `comments` keep `sha` from merging, or null; `what` names it in the answer.
 *   1. The newest comment about `sha` is a withdrawal. One that fits neither `sha` nor any approved SHA (not
 *      readable, or mistyped) counts as being about `sha`: only a newer `reviewed <sha>` answers it.
 *   2. Another SHA's approval was withdrawn and not given again. The content may live on in `sha` (a sync),
 *      so `sha` needs its own approval, whatever its tier.
 */
export function withdrawalRefusal(comments, sha, what, { kind = "member", pr } = {}) {
  const approvals = approvalsOf(comments);
  const quote = (w) => `\`${w.line.replaceAll("`", "").slice(0, 80)}\``;
  const standing = withdrawalsOf(comments).filter(
    (w) => !approvals.some((a) => isNewer(a, w) && (a.sha === sha || (w.hex !== null && a.sha.startsWith(w.hex)))),
  );
  const fits = (w, s) => w.hex !== null && s.startsWith(w.hex);
  const unrecognized = (w) => !approvals.some((a) => fits(w, a.sha));
  // A new approval of this head is enough for a hold on a different, known pin.
  const answer = () =>
    reapproval(sha, { kind, pr, edited: standing.some((w) => w.at === Infinity && (fits(w, sha) || unrecognized(w))) });
  const own = standing.find((w) => fits(w, sha));
  if (own) return `${what} was withdrawn (${quote(own)}). ${answer()}`;
  const unread = standing.find(unrecognized);
  if (unread)
    return `${what} is held by a withdrawal that names no commit approved here (${quote(unread)}). ${answer()}`;
  const newest = approvals.reduce((best, a) => (!best || isNewer(a, best) ? a : best), null);
  if (standing.length > 0 && newest?.sha !== sha)
    return `${what} needs its own approval, at any tier: an earlier commit was withdrawn (${quote(standing[0])}). ${answer()}`;
  return null;
}

/**
 * The SHA the newest approving comment names, or null: among comments by the owner or a collaborator,
 * those whose FIRST line is exactly `reviewed <40-hex>` (trailing blanks allowed; further lines may
 * follow), the newest by `createdAt` (array order breaks ties). It means "approved to merge at this SHA";
 * `reviewed <sha>: needs fixes` on the first line is not one. Null too when that newest approval was
 * withdrawn ({@link withdrawalRefusal}): an older approval, of another SHA, never comes back into force.
 */
export function reviewOf(comments) {
  const sha = approvalsOf(comments).reduce((best, a) => (!best || isNewer(a, best) ? a : best), null)?.sha ?? null;
  return sha !== null && withdrawalRefusal(comments, sha, "it") === null ? sha : null;
}

/** Whether the newest approving comment names `sha`. */
export const approvedAt = (comments, sha) => SHA.test(sha ?? "") && reviewOf(comments) === sha;

/**
 * The newest `pull_request` run of the workflow for `sha` on `branch` of `repo` whose `pull_requests`
 * names PR `pr` with base `main` (the run belongs to that PR), or null.
 */
export function latestCiRun(runsResponse, { sha, branch, repo, pr }) {
  return newestRun(
    runsResponse,
    { sha, branch, repo },
    (r) => Array.isArray(r.pull_requests) && r.pull_requests.some((p) => p?.number === pr && p?.base?.ref === MAIN),
  );
}

/**
 * The newest `pull_request` run for `sha` on `branch` of `repo` that names no PR at all (GitHub leaves
 * `pull_requests` empty at times), or null. Such a run cannot be told to be this PR's, so it never counts as
 * its CI; {@link judgeRun} names it instead of saying there is no run.
 */
export function unlinkedCiRun(runsResponse, { sha, branch, repo }) {
  return newestRun(runsResponse, { sha, branch, repo }, (r) => (r.pull_requests ?? []).length === 0);
}

function newestRun(runsResponse, { sha, branch, repo }, linked) {
  const runs = Array.isArray(runsResponse?.workflow_runs) ? runsResponse.workflow_runs : [];
  const mine = runs.filter(
    (r) =>
      Number.isInteger(r?.id) &&
      r.head_sha === sha &&
      r.event === "pull_request" &&
      r.head_branch === branch &&
      r.head_repository?.full_name === repo &&
      linked(r),
  );
  return mine.sort((a, b) => b.id - a.id)[0] ?? null;
}

/**
 * A CI run's verdict: `{ pending }` while there is none or it runs, `{ failed }` once it has not passed,
 * `{ ok, note }` when it passed. A run that concluded `failure` passes when its only failed jobs (the
 * latest attempt's, from `jobsResponse`) are informational; `note` then says so (a proof needs a
 * successful run, so `main`'s push run will run in full). `unlinked` ({@link unlinkedCiRun}) only words the
 * pending item when there is no run: it is never accepted.
 */
export function judgeRun(run, jobsResponse, what, unlinked = null) {
  if (!run && unlinked)
    return {
      pending:
        `${what}: CI run ${unlinked.id} (${unlinked.conclusion ?? unlinked.status}) names no pull request ` +
        "(GitHub returned its `pull_requests` empty), so it cannot be told to be this PR's",
    };
  if (!run) return { pending: `${what}: no CI run yet` };
  if (run.status !== "completed") return { pending: `${what}: CI run ${run.id} is ${run.status}` };
  if (run.conclusion === "success") return { ok: true, note: null };
  const failed = (why) => ({ failed: `${what}: CI run ${run.id} concluded ${run.conclusion}${why}` });
  if (run.conclusion !== "failure") return failed("");
  const jobs = jobsResponse?.jobs;
  if (!Array.isArray(jobs) || jobs.length === 0) return failed(" (its jobs could not be read)");
  if (jobsResponse.total_count !== jobs.length) return failed(" (its jobs are not on one page)");
  const bad = jobs.filter(
    (j) => j?.status !== "completed" || !["success", "skipped", "neutral"].includes(j.conclusion),
  );
  const names = bad.map((j) => String(j?.name));
  if (names.length > 0 && names.every((n) => INFORMATIONAL_CHECKS.includes(n)))
    return {
      ok: true,
      note:
        `${what}: CI run ${run.id} concluded failure only because ${names.join(", ")} failed; accepted, ` +
        "but main's push run will run in full (a proof needs a successful run)",
    };
  return failed(` (failed: ${names.join(", ") || "no job named"})`);
}

const ownerRepo = (pr) => `${pr?.headRepositoryOwner?.login ?? ""}/${pr?.headRepository?.name ?? ""}`;

/** Why a PR's own shape keeps it off a train (open, base `main`, same repository, no draft, no `train/`). */
export function shapeReasons(pr, repo) {
  const reasons = [];
  if (pr?.state !== "OPEN") reasons.push(`not open (${pr?.state})`);
  if (pr?.isDraft) reasons.push("a draft");
  if (pr?.baseRefName !== MAIN) reasons.push(`targets ${pr?.baseRefName}, not ${MAIN}`);
  if (pr?.isCrossRepository || ownerRepo(pr).toLowerCase() !== String(repo).toLowerCase())
    reasons.push("a fork PR (a train merges same-repository branches only)");
  if (typeof pr?.headRefName !== "string" || pr.headRefName.startsWith(TRAIN_PREFIX))
    reasons.push("a train PR (its head branch starts `train/`)");
  return reasons;
}

/**
 * Whether a PR may board, from its `gh pr view` JSON, its tier, its own CI run on its head and that run's
 * jobs. Returns `{ ok, pinned, reasons, note }`; `pinned` is the SHA the train merges (law 1).
 */
export function memberVerdict({ pr, repo, tier, run, jobs, unlinked = null }) {
  const reasons = shapeReasons(pr, repo);
  const head = pr?.headRefOid;
  if (!SHA.test(head ?? "")) reasons.push("no head SHA");
  if (!Array.isArray(pr?.comments)) reasons.push("cannot read member withdrawals");
  let pinned = null;
  if (!TIERS.includes(tier)) reasons.push("its risk tier could not be read");
  else if (SHA.test(head ?? "")) {
    const withdrawn = withdrawalRefusal(pr.comments, head, "its head", { pr: pr.number });
    if (withdrawn) reasons.push(withdrawn);
    else if (tier === "low" || approvedAt(pr.comments, head)) pinned = head;
    else reasons.push(`its newest approval is not \`reviewed ${head}\` (tier ${tier}; law 1)`);
  }
  let note = null;
  if (pinned) {
    const s = judgeRun(run, jobs, "its own CI on the pin", unlinked);
    if (s.pending || s.failed) reasons.push(s.pending ?? s.failed);
    else note = s.note;
  }
  return { ok: reasons.length === 0, pinned: reasons.length === 0 ? pinned : null, reasons, note };
}

/**
 * Why a train head is unfit, or null. It must be a fresh commit: never the base and never a member's head.
 * GitHub matches check-runs to a SHA by name, so a train head that is also a member PR's head shows that
 * PR's ordinary run (Node 18, Node 20 and Windows green by skipping) on the train PR as well.
 */
export function headIsFresh({ head, base, members }) {
  if (head === base) return `the train head ${head} is the base: nothing was merged`;
  const same = members.find((m) => m.pinned === head);
  return same ? `the train head ${head} is also member #${same.number}'s head: it must be a fresh merge commit` : null;
}

/**
 * Law 3: whether landing needs `reviewed <train head>`. Not for a train of low-tier members only (a low
 * PR merged directly needs no review either), nor for one member whose tree is the train head's, nor for
 * one member when main brought only low-tier paths and the train tree differs from the member's only in
 * low-tier paths ({@link law3Refusal}: if main brought no non-low path, the correct merge's non-low content
 * is exactly the pin's, so the second proves the merge right; either alone proves nothing). `brought`
 * ({@link sideDiff}, pin and train base) and `changed` ({@link treeDiff}, pin to train head) are read from
 * git by the script itself, `{ paths }` or `{ error }`; anything else asks for the review.
 */
export function law3({ members, headTree, memberTree, changed, brought }) {
  if (members.length > 0 && members.every((m) => m.tier === "low"))
    return { required: false, why: "every member is low tier" };
  if (members.length === 1 && SHA.test(headTree ?? "") && headTree === memberTree)
    return { required: false, why: "one member, and the train tree is its reviewed tree" };
  if (members.length !== 1)
    return { required: true, why: `${members.length} members merged together: the train head is a new merged head` };
  const no = law3Refusal({ changed, brought, side: MAIN });
  if (no === null && changed.paths.length > 0)
    return {
      required: false,
      why: `one member, main brought only low-tier paths, and the train tree differs from its reviewed tree only in low-tier paths (${changed.paths.length})`,
    };
  return { required: true, why: `one member, but ${no ?? "no path is listed, yet the trees differ"}` };
}

/**
 * What a dropped PR conflicted with: `main` when main changed a conflicting file since the PR's merge base,
 * and every earlier member whose own changes touch one. `mainFiles` and `earlier` (`[{ number, files }]`)
 * are file lists; returns `["main", 12, …]`, `["main"]` when nothing else matches.
 */
export function conflictedWith(files, mainFiles, earlier) {
  const set = new Set(files);
  const out = [];
  if (mainFiles.some((f) => set.has(f))) out.push("main");
  for (const k of earlier) if (k.files.some((f) => set.has(f))) out.push(k.number);
  return out.length > 0 ? out : ["main"];
}

/** What a dropped PR needs before it can land: `sync:main` against main, or to wait for a member. */
export function dropRemedy(withList, number) {
  const members = (withList ?? []).filter((w) => w !== "main");
  const parts = [];
  if (members.length > 0) parts.push(`land after ${members.map((k) => `#${k}`).join(", ")}, then`);
  parts.push(
    `run \`gh api -X POST repos/ChanMeng666/archlang/actions/workflows/sync.yml/dispatches -f ref=main -f 'inputs[pr]=${number}'\` or \`npm run sync:main -- --push\`, then follow its \`law 3:\` line`,
  );
  return parts.join(" ");
}

const escapeChars = (s, table) => Array.from(String(s), (c) => table[c] ?? c).join("");
/** Keep a PR title or path on one line without applying Actions log escapes to Markdown. */
const bodyLine = (s) => escapeChars(s, { "\r": "\\r", "\n": "\\n" });
/** Prose that cannot open an HTML comment (a record marker) in the body. */
export const htmlText = (s) => escapeChars(s, { "<": "&lt;", ">": "&gt;", "&": "&amp;" });
/** JSON whose strings cannot hold a record marker. */
const markerSafeJson = (v) => escapeChars(JSON.stringify(v, null, 2), { "<": "\\u003c", ">": "\\u003e" });

/** The machine-readable block of the train PR's body. */
export function renderRecord(rec) {
  return [BEGIN, "```json", markerSafeJson(rec), "```", END].join("\n");
}

const isInt = (n) => Number.isInteger(n) && n > 0;
const isStrings = (xs) => Array.isArray(xs) && xs.every((x) => typeof x === "string");

/** The record from a train PR's body; throws an Error saying what is wrong. */
export function parseRecord(body) {
  const text = String(body ?? "").replace(/\r\n/g, "\n");
  const i = text.indexOf(BEGIN);
  if (i < 0) throw new Error("no train record in the PR body");
  if (text.indexOf(BEGIN, i + 1) >= 0) throw new Error("more than one train record in the PR body");
  const j = text.indexOf(END, i);
  if (j < 0) throw new Error("the train record is not closed");
  const inner = text.slice(i + BEGIN.length, j).trim();
  if (!inner.startsWith("```json\n") || !inner.endsWith("\n```"))
    throw new Error("the train record is not a json fence");
  let rec;
  try {
    rec = JSON.parse(inner.slice("```json\n".length, -"\n```".length));
  } catch (e) {
    throw new Error(`the train record is not JSON: ${e.message}`);
  }
  const bad = (what) => {
    throw new Error(`the train record is malformed: ${what}`);
  };
  if (rec?.v !== 1) bad("version");
  if (typeof rec.repo !== "string" || !/^[\w.-]+\/[\w.-]+$/.test(rec.repo)) bad("repo");
  if (!isTrainBranch(rec.branch)) bad("branch");
  if (!SHA.test(rec.base ?? "") || !SHA.test(rec.head ?? "")) bad("base or head");
  if (typeof rec.exempt !== "boolean") bad("exempt");
  if (rec.stray !== undefined && !isStrings(rec.stray)) bad("stray");
  if (!Array.isArray(rec.members) || rec.members.length === 0) bad("members");
  for (const m of rec.members) {
    if (!isInt(m?.number) || typeof m.branch !== "string" || m.branch === "" || m.branch.startsWith(TRAIN_PREFIX))
      bad("a member's number or branch");
    if (namesMain(m.branch)) bad("a member's branch");
    if (!SHA.test(m.pinned ?? "")) bad(`member #${m.number}'s pinned SHA`);
    if (!TIERS.includes(m.tier)) bad(`member #${m.number}'s tier`);
    if (typeof m.title !== "string") bad(`member #${m.number}'s title`);
  }
  if (new Set(rec.members.map((m) => m.number)).size !== rec.members.length) bad("a member listed twice");
  if (!Array.isArray(rec.dropped)) bad("dropped");
  for (const d of rec.dropped) {
    if (!isInt(d?.number) || typeof d.reason !== "string" || !isStrings(d.files)) bad("dropped");
    if (d.with !== undefined && !(Array.isArray(d.with) && d.with.every((w) => w === "main" || isInt(w))))
      bad("dropped");
  }
  return { ...rec, stray: rec.stray ?? [] };
}

/** `train: #a #b #c`. */
export const trainTitle = (members) => `train: ${members.map((m) => `#${m.number}`).join(" ")}`;

// Drift keeps hand-written regions and can execute generated sources before checking them.
// Include future src modules too, even when the artifact list calls them wholly generated.
const generatedSource = (path) => path.startsWith("src/") && path.endsWith(".ts");
export const partialLines = (partial) =>
  partial.map((p) => {
    const reason = generatedSource(p)
      ? "drift can execute this source"
      : "its generator keeps what is outside its markers";
    return `not covered by drift: read its whole diff: ${p} (${reason})`;
  });

/**
 * The train PR's body: three lines, the record, the human list, law 3, then the focus (escaped, cut at
 * {@link FOCUS_CAP}). Returns `{ body, cut }`; `cut` says the full focus belongs in a comment.
 */
export function renderBody({ rec, law, focusText, partial = [], cap = FOCUS_CAP }) {
  const lines = [
    "Merge train built by `scripts/merge-train.mjs`: one full CI run lands every member below, each merged at its",
    "pinned (reviewed) head. The coordinator lands it by dispatching `train.yml` with",
    "`mode=land` and `prs=<this PR>` (or `npm run train -- --land <this PR> --wait` where GraphQL works).",
    "",
    renderRecord(rec),
    "",
    "Members, in merge order:",
    ...rec.members.map(
      (m) => `- #${m.number} ${htmlText(m.title)} (\`${htmlText(m.branch)}\`, pinned \`${m.pinned}\`, ${m.tier})`,
    ),
  ];
  if (rec.dropped.length > 0) {
    lines.push("", "Dropped:");
    for (const d of rec.dropped) {
      const files = d.files.length > 0 ? `: ${d.files.map((f) => `\`${htmlText(bodyLine(f))}\``).join(", ")}` : "";
      const withText = d.with
        ? ` (conflicts with ${d.with.map((w) => (w === "main" ? "main" : `#${w}`)).join(", ")})`
        : "";
      lines.push(`- #${d.number} ${htmlText(d.reason)}${files}${withText}; needs: ${dropRemedy(d.with, d.number)}`);
    }
  }
  lines.push(
    "",
    `Base \`${rec.base}\`, head \`${rec.head}\`.`,
    law.required
      ? `Law 3: ${law.why}; the red team reads this head, then posts \`reviewed ${rec.head}\` here.`
      : `Law 3: ${law.why}; no new review is needed to land.`,
  );
  if (partial.length > 0) lines.push("", ...partialLines(partial).map((l) => htmlText(bodyLine(l))));
  const cut = Boolean(focusText) && focusText.length > cap;
  if (focusText) {
    const shown = cut ? `${focusText.slice(0, cap)}\n… (cut here; the full focus is in a comment below)` : focusText;
    lines.push(
      "",
      "<details><summary>Re-review focus</summary>",
      "",
      "<pre>",
      htmlText(shown),
      "</pre>",
      "",
      "</details>",
    );
  }
  lines.push("");
  return { body: lines.join("\n"), cut };
}

/** Latest trusted withdrawal of each prefix. Unknown order cannot establish a later review. */
function trainWithdrawals(comments, rec) {
  const times = new Map();
  for (const { hex, at } of withdrawalsOf(comments, { trainPins: true }))
    times.set(hex, Math.max(times.get(hex) ?? 0, at || Infinity));
  // A short prefix can hold several pins. Anything left over, including a train-head
  // prefix or an unreadable withdrawal, must survive a rebuild on every member.
  const unassigned = new Set(times.keys());
  const pins = new Map();
  if (times.size) {
    for (const { pinned } of rec.members) {
      let last = 0;
      for (let length = 7; length <= pinned.length; length++) {
        const prefix = pinned.slice(0, length);
        if (!times.has(prefix)) continue;
        if (!rec.head.startsWith(prefix)) unassigned.delete(prefix);
        last = Math.max(last, times.get(prefix));
      }
      pins.set(pinned, last);
    }
  }
  let all = 0;
  for (const hex of unassigned) all = Math.max(all, times.get(hex));
  return (pin) => Math.max(all, pins.get(pin) ?? 0);
}

const reapproved = (comments, pin, last) => approvalsOf(comments).some((a) => a.sha === pin && a.at > last);

/**
 * Every refusal and every pending item before landing, from what was read. `f` holds `rec`, the train
 * PR's view (`train`), `mainSha`, the members' views by number (`members`), what was re-derived per member
 * (`derived[n]`: `{ tier, contained }`, the tier from `classify()` and whether the pin is in the train
 * head), `ciRun` and its `jobs` (`unlinked`: {@link unlinkedCiRun}, when there is no `ciRun`), the check-runs response (`checks`) and, for law 3, the trees (`headTree`,
 * `memberTree`), git's {@link treeDiff} between them (`changed`) and what main brought (`brought`). Refusals carry a `kind`: `review` (law 3) is the only one a `--wait` waits through.
 */
export function landVerdict(f) {
  const { rec, train } = f;
  const refusals = [];
  const pending = [];
  const notes = [];
  const refuse = (kind, msg) => refusals.push({ kind, msg });
  if (train?.state !== "OPEN") refuse("state", `the train PR is ${train?.state}, not OPEN`);
  if (train?.isCrossRepository) refuse("state", "the train PR comes from a fork");
  if (train?.headRefName !== rec.branch)
    refuse("state", `the train PR's branch is ${train?.headRefName}, not ${rec.branch}`);
  if (train?.baseRefName !== MAIN) refuse("state", `the train PR targets ${train?.baseRefName}, not ${MAIN}`);
  if (train?.headRefOid !== rec.head)
    refuse("moved", `the train head is ${train?.headRefOid}, not the recorded ${rec.head}: abandon and rebuild`);
  const stale = headIsFresh(rec);
  if (stale) refuse("state", `${stale}; abandon and rebuild`);
  if (f.mainSha !== rec.base) refuse("moved", `${MAIN} is at ${f.mainSha}, not the train's base ${rec.base}: rebuild`);
  else if (["BEHIND", "DIRTY"].includes(train?.mergeStateStatus))
    refuse("moved", `the train PR is ${train.mergeStateStatus}: rebuild`);
  // A train review approves only its own head. Keep member withdrawals separate so such a review
  // can never erase them. Timestamps across PRs can tie or be missing: neither proves a later pin.
  if (!Array.isArray(train?.comments)) refuse("member", "cannot read withdrawals on the train");
  const onTrain = trainWithdrawals(train?.comments, rec);
  const tiered = [];
  for (const m of rec.members) {
    const v = f.members?.[m.number];
    const d = f.derived?.[m.number];
    const who = `member #${m.number}`;
    tiered.push({ ...m, tier: d?.tier ?? m.tier });
    if (v?.state !== "OPEN") {
      refuse("member", `${who} is ${v?.state}, not OPEN: abandon and rebuild`);
      continue;
    }
    if (v.headRefName !== m.branch)
      refuse("member", `${who}'s branch is ${v.headRefName}, not the recorded ${m.branch}`);
    for (const r of shapeReasons(v, rec.repo).filter((x) => !x.startsWith("not open")))
      refuse("member", `${who} is ${r}`);
    if (v.headRefOid !== m.pinned)
      refuse("member", `${who}'s head is ${v.headRefOid}, not its pinned ${m.pinned}: abandon and rebuild`);
    if (!Array.isArray(v.comments)) refuse("member", `cannot read withdrawals on ${who}`);
    const last = onTrain(m.pinned);
    if (last && !reapproved(v.comments, m.pinned, last)) {
      const help = reapproval(m.pinned, {
        pr: m.number,
        edited: last === Infinity,
        source: train.number ? `train PR #${train.number}` : "the train PR",
      });
      refuse("member", `${who}'s pin was withdrawn on the train. ${help}`);
    }
    const withdrawn = withdrawalRefusal(v.comments, m.pinned, `${who}'s pin`, { pr: m.number });
    if (!TIERS.includes(d?.tier)) refuse("member", `${who}'s tier could not be recomputed`);
    else if (d.tier !== m.tier) refuse("member", `${who} is tier ${d.tier} now, not the recorded ${m.tier}: rebuild`);
    else if (withdrawn) refuse("member", withdrawn);
    else if (d.tier !== "low" && !approvedAt(v.comments, m.pinned))
      refuse("member", `${who}'s newest approval is not \`reviewed ${m.pinned}\` (law 1)`);
    if (d?.contained !== true) refuse("member", `${who}'s pinned ${m.pinned} is not in the train head`);
  }
  const law = law3({
    members: tiered,
    headTree: f.headTree,
    memberTree: f.memberTree,
    changed: f.changed,
    brought: f.brought,
  });
  const withdrawn = withdrawalRefusal(train?.comments, rec.head, "the train head", {
    kind: "train",
    pr: train?.number,
  });
  if (withdrawn) refuse("review", withdrawn);
  else if (law.required && !approvedAt(train?.comments, rec.head))
    refuse("review", `law 3: the train PR's newest approval is not \`reviewed ${rec.head}\` (${law.why})`);
  const s = judgeRun(f.ciRun, f.jobs, "the train head", f.unlinked);
  if (s.pending) pending.push(s.pending);
  if (s.failed) refuse("ci", `${s.failed}: read the failing job; abandon and rebuild without the culprit`);
  if (s.note) notes.push(s.note);
  const checks = f.checks;
  if (!checks || !Array.isArray(checks.check_runs) || checks.check_runs.length === 0) {
    pending.push("no check-runs on the train head yet");
  } else if (checks.total_count !== checks.check_runs.length) {
    refuse("ci", "the check-runs list is not on one page");
  } else {
    for (const c of checks.check_runs) {
      if (INFORMATIONAL_CHECKS.includes(c?.name)) continue;
      if (c?.status !== "completed") pending.push(`check "${c?.name}" is ${c?.status}`);
      else if (!["success", "skipped", "neutral"].includes(c.conclusion))
        refuse("ci", `check "${c.name}" concluded ${c.conclusion}`);
    }
  }
  if (train?.mergeStateStatus === "UNKNOWN") pending.push("mergeStateStatus is UNKNOWN (GitHub is computing it)");
  else if (refusals.length === 0 && pending.length === 0 && !MERGEABLE_STATES.includes(train?.mergeStateStatus))
    refuse("state", stateRefusal(train?.mergeStateStatus));
  return { ok: refusals.length === 0 && pending.length === 0, refusals, pending, notes, law };
}

/** Whether a `--wait` keeps polling: something is pending and nothing but law 3 is refused. */
export const keepWaiting = (v) => v.pending.length > 0 && v.refusals.every((r) => r.kind === "review");

const PENDING_CHECK = /^check "(.*)" is \S+$/;

/**
 * What a `--wait` line says of the pending items: every other item whole, the unfinished checks as a count
 * and the first three names. `key` changes when something other than the set of unfinished checks does.
 */
export function waitSummary(pending) {
  const names = pending.map((p) => PENDING_CHECK.exec(p)?.[1]).filter((n) => n !== undefined);
  const items = pending.filter((p) => !PENDING_CHECK.test(p));
  const key = JSON.stringify([...items, names.length > 0]);
  if (names.length > 0) {
    const shown = names.slice(0, 3).join(", ");
    items.push(
      `${names.length} check${names.length === 1 ? "" : "s"} not finished (${shown}${names.length > 3 ? ", …" : ""})`,
    );
  }
  return { key, text: items.join("; ") };
}

/** Whether the only thing in the way is a BLOCKED merge state, everything else (CI included) having passed. */
export const onlyBlocked = (v) =>
  v.pending.length === 0 && v.refusals.length === 1 && v.refusals[0].msg === BLOCKED_REFUSAL;

/** Whether the only thing in the way is GitHub's UNKNOWN merge state (re-read briefly even without --wait). */
export const onlyUnknown = (v) =>
  v.refusals.length === 0 &&
  v.pending.length > 0 &&
  v.pending.every((p) => p.startsWith("mergeStateStatus is UNKNOWN"));

/**
 * What landing does to each member, in order, after the merge: `{ number, deleteBranch, comment, note }`.
 * Nothing at all unless the train PR reads MERGED; a member GitHub has not marked MERGED is left untouched;
 * its branch goes only while it still points at the pinned SHA and no open PR uses it as base or head.
 * A member already commented on (`commented`) is not commented on again, so a resumed cleanup is idempotent.
 */
export function cleanupPlan({ merged, members }) {
  return members.map((m) => {
    const comment = !m.commented;
    const keep = (note, c = comment) => ({ number: m.number, deleteBranch: false, comment: c, note });
    if (!merged) return keep("the train PR did not merge: untouched", false);
    if (m.state !== "MERGED") return keep(`GitHub reads it ${m.state}, not MERGED: untouched, check it by hand`, false);
    if (m.remoteTip === null) return keep("its branch is already gone");
    if (m.remoteTip !== m.pinned) return keep(`its branch moved to ${m.remoteTip} after the pin: branch kept`);
    if (m.dependents.length > 0)
      return keep(`its branch is the base of open PR ${m.dependents.map((n) => `#${n}`).join(", ")}: branch kept`);
    if ((m.heads ?? []).length > 0)
      return keep(`its branch is the head of open PR ${m.heads.map((n) => `#${n}`).join(", ")}: branch kept`);
    return { number: m.number, deleteBranch: true, comment, note: null };
  });
}

/** The comment a landing leaves on each member, only once the merge SHA is known (a resume compares it whole). */
export const landedComment = (trainPr, mergeSha) => `landed by train #${trainPr} (${mergeSha})`;
/** Whether `comments` hold exactly that comment: one that only starts like it, or names another merge, does not count. */
export const hasLandedComment = (comments, trainPr, mergeSha) =>
  (comments ?? []).some((c) => String(c?.body ?? "").trim() === landedComment(trainPr, mergeSha));

/** The flags; an unknown one throws. */
export function parseArgs(argv) {
  const args = { mode: "build", prs: [], pr: null, wait: false, dryRun: false, json: false, fixesRedMain: false };
  const paths = { "--hand-over": "handOver", "--from": "from", "--ready": "ready", "--open": "open" };
  const num = (s) => {
    const m = /^#?(\d+)$/.exec(s ?? "");
    if (!m || Number(m[1]) <= 0) throw new Error(`not a PR number: ${s}`);
    return Number(m[1]);
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--land" || a === "--abandon") {
      if (args.mode !== "build") throw new Error("--land and --abandon take one train PR, once");
      args.mode = a.slice(2);
      args.pr = num(argv[++i]);
    } else if (Object.hasOwn(paths, a)) {
      const value = argv[++i];
      if (!value || value.startsWith("-")) throw new Error(`${a} takes a path`);
      if (args[paths[a]] !== undefined) throw new Error(`${a} is given twice`);
      args[paths[a]] = value;
    } else if (a === "--wait") args.wait = true;
    else if (a === FIXES_FLAG) args.fixesRedMain = true;
    else if (a === "--dry-run") args.dryRun = true;
    else if (a === "--json") args.json = true;
    else if (a.startsWith("-")) throw new Error(`unknown argument ${a}`);
    else args.prs.push(num(a));
  }
  if (args.open !== undefined) {
    if (argv.some((a) => a !== "--open" && a !== args.open && a !== "--json"))
      throw new Error("--open takes the checked train alone");
    args.mode = "open";
    return args;
  }
  if ((args.from === undefined) !== (args.ready === undefined)) throw new Error("--from and --ready go together");
  if (args.handOver !== undefined && args.from !== undefined) throw new Error("--hand-over and --from are two jobs");
  if (args.dryRun && (args.handOver ?? args.from) !== undefined)
    throw new Error("--dry-run hands nothing over and checks nothing handed over");
  if (args.mode !== "build" && (args.handOver ?? args.from) !== undefined)
    throw new Error("--hand-over and --from go with a build");
  if (args.mode === "build") {
    if (args.prs.length === 0) throw new Error("name the PRs to board: npm run train -- <pr> [<pr>…]");
    if (new Set(args.prs).size !== args.prs.length) throw new Error("a PR is named twice");
    if (args.wait) throw new Error("--wait goes with --land");
  } else {
    if (args.prs.length > 0) throw new Error(`--${args.mode} takes the train PR only`);
    if (args.dryRun) throw new Error("--dry-run goes with a build");
    if (args.mode === "abandon" && args.wait) throw new Error("--wait goes with --land");
    if (args.mode === "abandon" && args.fixesRedMain) throw new Error(`${FIXES_FLAG} goes with a build or --land`);
  }
  return args;
}

// ---- I/O ----------------------------------------------------------------------------------------

class Stop extends Error {
  constructor(code, lines) {
    super(lines.join("\n"));
    this.code = code;
    this.lines = lines;
  }
}

const split0 = (s) => s.split("\0").filter(Boolean);
const sleepSync = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
/** Windows reports both DOS and extended-length paths for the same junction. */
export const samePath = (a, b, platform = process.platform) => {
  const norm = (p) => {
    if (platform !== "win32") return posix.resolve(p);
    const path = win32.resolve(p).toLowerCase();
    if (path.startsWith("\\\\?\\unc\\")) return "\\\\" + path.slice(8);
    return /^\\\\\?\\[a-z]:\\/.test(path) ? path.slice(4) : path;
  };
  return norm(a) === norm(b);
};

/**
 * The script. `opts`: `cwd` (any checkout of the repository), `out`/`err` (print a line), `gh(args, cwd, timeout)`
 * (returns `{ status, stdout, stderr }`; default the `gh` CLI), `runGen(root)` (default `npm run gen:all`),
 * `guards(root)` (default {@link runGuards}), `install(root)` (default `npm ci`, only with `TRAIN_NODE_MODULES=install` or `container`), `env` (default `process.env`),
 * `box` (default {@link dockerBox}, only with `TRAIN_NODE_MODULES=container`),
 * `proof(runId, repo)` (default FT1's `ci-proven.mjs --run`), `now()`, `sleep(ms)`, `wait`, `memberPoll`,
 * `unknownPoll`, `blockedPoll` and `readRetry` (the poll and retry bounds). `reread(facts, again)` answers
 * a poll of a landing (default `again()`: every fact from GitHub and git), so a test of the waiting need not read git each time. Returns the exit code.
 */
export function main(argv, opts = {}) {
  const write = opts.out ?? ((l) => process.stdout.write(`${l}\n`));
  const warn = opts.err ?? ((l) => process.stderr.write(`${l}\n`));
  const out = (l) => write(args.json ? l : logText(l));
  const err = (l) => warn(logText(l));
  const log = (l) => err(`train: ${l}`);
  const runGen = opts.runGen ?? defaultRunGen;
  const guards = opts.guards ?? ((root) => runGuards(root));
  const install = opts.install ?? defaultInstall;
  const env = opts.env ?? process.env;
  const now = opts.now ?? (() => new Date());
  const sleep = opts.sleep ?? sleepSync;
  const waitBounds = opts.wait ?? WAIT;
  const memberPoll = opts.memberPoll ?? MEMBER_POLL;
  const unknownPoll = opts.unknownPoll ?? UNKNOWN_POLL;
  const blockedPoll = opts.blockedPoll ?? BLOCKED_POLL;
  const readRetry = opts.readRetry ?? READ_RETRY;
  let args;
  try {
    args = parseArgs(argv);
  } catch (e) {
    err(`train: ${e.message}`);
    return 1;
  }
  const nodeModules = env.TRAIN_NODE_MODULES || "link";
  if (!NODE_MODULES_MODES.includes(nodeModules)) {
    err(`train: TRAIN_NODE_MODULES must be one of ${NODE_MODULES_MODES.join(", ")} (got ${nodeModules})`);
    return 1;
  }
  if (nodeModules !== "link" && process.platform === "win32") {
    err(`train: TRAIN_NODE_MODULES=${nodeModules} is for Linux and macOS (train.yml); on Windows leave it unset`);
    return 1;
  }

  const run = (cmd, cmdArgs, { cwd, ok = [0], env: extra } = {}) => {
    const no = forbidden(cmd, cmdArgs);
    if (no) throw new Error(`refusing to run ${cmd} ${cmdArgs.join(" ")}: ${no}`);
    const r = spawnSync(cmd, cmdArgs, { cwd, maxBuffer: 1 << 28, ...(extra && { env: { ...process.env, ...extra } }) });
    if (r.error) throw new Error(`${cmd} ${cmdArgs.join(" ")}: ${r.error.message}`);
    if (ok !== "any" && !ok.includes(r.status)) {
      throw new Error(`${cmd} ${cmdArgs.join(" ")} exited ${r.status}: ${r.stderr.toString().trim()}`);
    }
    return r;
  };
  const cwd0 = opts.cwd ?? process.cwd();
  /** The answers to {@link SETTLED} questions, over every checkout of the one repository. */
  const settled = new Map();
  /** git helpers bound to one checkout. */
  const tools = (root) => {
    const gitRaw = (gitArgs, o = {}) => {
      const key = gitArgs.join(" ");
      if (!SETTLED.test(key)) return run("git", gitArgs, { cwd: root, ...o });
      // Only an answer is kept: a miss (a commit not fetched yet) is asked again.
      const r = settled.get(key) ?? run("git", gitArgs, { cwd: root, ...o });
      if (r.status === 0) settled.set(key, r);
      return r;
    };
    const git = (...gitArgs) => gitRaw(gitArgs).stdout.toString().trim();
    const gitOk = (...gitArgs) => gitRaw(gitArgs, { ok: [0, 1] }).status === 0;
    const show = (spec) => {
      const r = gitRaw(["show", spec], { ok: [0, 128] });
      return r.status === 0 ? r.stdout : null;
    };
    const showText = (spec) => show(spec)?.toString("utf8") ?? null;
    const names = (...gitArgs) => split0(git(...gitArgs, "-z"));
    return { root, run, gitRaw, git, gitOk, show, showText, names };
  };
  const ghRun =
    opts.gh ??
    ((ghArgs, cwd, timeout) => {
      const r = spawnSync("gh", ghArgs, { cwd, maxBuffer: 1 << 28, timeout, killSignal: "SIGKILL" });
      if (r.error?.code === "ETIMEDOUT") return { status: 1, stdout: "", stderr: `timed out after ${timeout} ms` };
      if (r.error) throw new Error(`gh ${ghArgs.join(" ")}: ${r.error.message}`);
      return r;
    });
  let here;
  const gh = (ghArgs, { ok = [0], timeout = GH_TIMEOUT_MS, readAttempts = readRetry.attempts } = {}) => {
    const no = forbidden("gh", ghArgs);
    if (no) throw new Error(`refusing to run gh ${ghArgs.join(" ")}: ${no}`);
    const attempts = isGhRead(ghArgs) ? readAttempts : 1;
    let r = ghRun(ghArgs, here.root, timeout);
    for (let i = 1; i < attempts && r.status !== 0 && isTransientGh(r.stderr); i++) {
      const ms = readRetry.intervalMs * 2 ** (i - 1);
      log(`gh ${ghArgs.join(" ")}: ${String(r.stderr).trim()}; read again in ${ms / 1000} s (${i} of ${attempts - 1})`);
      sleep(ms);
      r = ghRun(ghArgs, here.root, timeout);
    }
    const status = r.status;
    if (ok !== "any" && !ok.includes(status))
      throw new Error(`gh ${ghArgs.join(" ")} exited ${status}: ${String(r.stderr ?? "").trim()}`);
    return { status, stdout: String(r.stdout ?? ""), stderr: String(r.stderr ?? "") };
  };
  const ghJson = (ghArgs, o) => {
    const text = gh(ghArgs, o).stdout;
    try {
      return JSON.parse(text);
    } catch {
      throw new Error(`gh ${ghArgs.join(" ")}: not JSON: ${text.slice(0, 200)}`);
    }
  };
  // What a build reads: nothing a read-only token may not see.
  const BUILD_FIELDS =
    "number,state,isDraft,baseRefName,headRefName,headRefOid,headRepository,headRepositoryOwner,isCrossRepository,title,url,labels,comments";
  const PR_FIELDS = `${BUILD_FIELDS},mergeStateStatus`;
  const viewPr = (n, fields = PR_FIELDS) => ghJson(["pr", "view", String(n), "--json", fields]);
  const ciRuns = (repo, sha) =>
    ghJson(["api", `repos/${repo}/actions/workflows/ci.yml/runs?head_sha=${sha}&event=pull_request&per_page=100`]);
  const runJobs = (repo, id) => ghJson(["api", `repos/${repo}/actions/runs/${id}/jobs?filter=latest&per_page=100`]);
  /**
   * The run for a PR's SHA and, when it concluded `failure`, its jobs (to tell a Benchmark-only failure);
   * without one, the run that names no PR (`unlinked`), if any.
   */
  const ciRunOf = (repo, { sha, branch, pr }) => {
    const all = v0(() => ciRuns(repo, sha));
    const r = latestCiRun(all, { sha, branch, repo, pr });
    const jobs = r?.status === "completed" && r.conclusion === "failure" ? v0(() => runJobs(repo, r.id)) : null;
    return { run: r, jobs, unlinked: r ? null : unlinkedCiRun(all, { sha, branch, repo }) };
  };
  const remoteTip = (branch) => {
    const line = here.git("ls-remote", REMOTE, `refs/heads/${branch}`);
    const sha = line.split(/\s+/)[0] ?? "";
    return SHA.test(sha) ? sha : null;
  };
  /**
   * Stop (exit 2) while `main` is red ({@link judgeMain}), unless `--fixes-red-main` declares this the fix.
   * A slow or inconclusive reply gets the same bounded retry budget as a transient error.
   * Preserve the shared main policy when no decisive answer is available.
   */
  const redMainGate = (repo) => {
    let v;
    for (let attempt = 1; ; attempt++) {
      try {
        // Own the retry budget here, including successful responses without a decisive run.
        v = judgeMain(ghJson(["api", mainRunsPath(repo)], { timeout: MAIN_RED_TIMEOUT_MS, readAttempts: 1 }));
      } catch (e) {
        v = { red: null, why: e.message };
        if (e.code !== "ETIMEDOUT" && !isTransientGh(e.message) && !e.message.includes("not JSON")) break;
      }
      if (v.red !== null || attempt >= readRetry.attempts) break;
      const ms = readRetry.intervalMs * 2 ** (attempt - 1);
      log(`main status unavailable, reading again in ${ms / 1000} s`);
      sleep(ms);
    }
    if (v.red === null) {
      log(`could not tell whether ${MAIN} is red (${v.why}); going on`);
    } else if (!v.red) log(`${MAIN}'s push run ${v.run.id} ${v.run.state}`);
    else if (args.fixesRedMain) log(`${redMessage(v, FIXES_FLAG)}: going on, as ${FIXES_FLAG} declares`);
    else throw new Stop(2, [redMessage(v, `\`${FIXES_FLAG}\``)]);
    return v.run ?? null;
  };
  const deleteRemoteBranch = (branch) => here.git("push", "-q", REMOTE, "--delete", `refs/heads/${branch}`);
  const tierOf = (base, sha) => {
    const mb = here.git("merge-base", base, sha);
    return classify(here.names("diff", "--name-only", "--no-renames", mb, sha)).tier;
  };
  /** The primary checkout: the parent of the shared git dir. It is one place for the whole run: asked once. */
  let primaryDir;
  const primaryRoot = () =>
    (primaryDir ??= dirname(here.git("rev-parse", "--path-format=absolute", "--git-common-dir")));
  /**
   * Remove the train's own worktree (`trainWorktree`) and its local branch, nothing else: the worktree
   * git lists at exactly that path, on that branch. Refused (reported, left, false) when the tree has
   * changes beyond `stray` (what `gen:all` left there), unless `ours` (a build cleaning up after itself).
   * The `node_modules` junction is unlinked first; removal is refused while any other link sits in it.
   */
  const removeTrainWorktree = (branch, { stray = [], ours = false } = {}) => {
    const primary = primaryRoot();
    const wt = trainWorktree(primary, branch);
    const blocks = here.git("worktree", "list", "--porcelain").replace(/\r\n/g, "\n").split("\n\n");
    const block = blocks
      .map((b) => b.split("\n"))
      .find((ls) => {
        const p = ls.find((l) => l.startsWith("worktree "))?.slice("worktree ".length);
        return p !== undefined && samePath(p, wt);
      });
    if (!block) {
      if (isTrainBranch(branch) && here.gitOk("rev-parse", "-q", "--verify", `refs/heads/${branch}`))
        here.git("branch", "-q", "-D", branch);
      return { removed: false, ok: true, wt: null };
    }
    if (!block.includes(`branch refs/heads/${branch}`)) {
      log(`left ${wt} in place: it is not on ${branch}`);
      return { removed: false, ok: false, wt };
    }
    // A directory-only gitignore entry misses a POSIX symlink. Remove only our own link before
    // asking git about untracked files. Never unlink a replacement, or follow it into its target.
    const nm = join(wt, "node_modules");
    if (lstatSync(nm, { throwIfNoEntry: false })?.isSymbolicLink()) {
      if (!samePath(resolve(wt, readlinkSync(nm)), join(primary, "node_modules"))) {
        log(`left ${wt} in place: its node_modules link points elsewhere`);
        return { removed: false, ok: false, wt };
      }
      unlinkSync(nm);
    }
    if (!ours) {
      const changed = split0(tools(wt).git("status", "--porcelain", "--untracked-files=all", "-z")).map((l) =>
        l.slice(3),
      );
      const extra = changed.filter((p) => !stray.includes(p));
      if (extra.length > 0) {
        log(`left ${wt} in place: it has changes beyond the build's own (${extra.join(", ")}); remove it by hand`);
        return { removed: false, ok: false, wt };
      }
    }
    // The worktree's own install (never on Windows): the root's and each workspace's node_modules.
    // rmSync unlinks the links npm made inside them and never follows one.
    if (nodeModules === "install")
      for (const d of nodeModulesBelow(wt, 3)) rmSync(d, { recursive: true, force: true, maxRetries: 3 });
    const links = linksBelow(wt, 4);
    if (links.length > 0) {
      log(`left ${wt} in place: it holds links (${links.join(", ")}); unlink them, then remove it`);
      return { removed: false, ok: false, wt };
    }
    here.git("worktree", "remove", "--force", wt);
    if (isTrainBranch(branch) && here.gitOk("rev-parse", "-q", "--verify", `refs/heads/${branch}`))
      here.git("branch", "-q", "-D", branch);
    return { removed: true, ok: true, wt };
  };

  try {
    here = tools(cwd0);
    here = tools(here.git("rev-parse", "--show-toplevel"));
    const repo = ghJson(["repo", "view", "--json", "nameWithOwner"]).nameWithOwner;
    if (typeof repo !== "string" || !repo.includes("/")) throw new Error("gh repo view gave no nameWithOwner");
    if (args.mode === "build") return build(repo);
    if (args.mode === "open") return open();
    if (args.mode === "land") return land(repo);
    return abandon(repo);
  } catch (e) {
    if (e instanceof Stop) {
      for (const l of e.lines) err(`train: ${l}`);
      return e.code;
    }
    if (e instanceof Refused) {
      err(`train: ${e.message}; nothing was pushed`);
      return 2;
    }
    err(`train: error: ${e.message}`);
    return 1;
  }

  // ---- build ----
  function build(repo) {
    log(`fetching ${REMOTE} ${MAIN}`);
    here.git("fetch", "-q", REMOTE, MAIN);
    const base = here.git("rev-parse", `refs/remotes/${REMOTE}/${MAIN}`);
    // Checking a hand-over: read as untrusted, and never what this build decides from. It is compared with it.
    const handed = args.from === undefined ? null : readHandover(args.from, repo);
    if (handed && handed.base !== base)
      throw new Stop(2, [`${MAIN} moved from ${handed.base} to ${base} since the build; dispatch again`]);
    const mainRun = redMainGate(repo);
    // Made here, so its image is pulled while the members are read.
    const box = nodeModules === "container" && !handed ? (opts.box ?? dockerBox()) : null;
    try {
      return buildOn(repo, { base, handed, mainRun, box });
    } finally {
      try {
        box?.remove();
      } catch (e) {
        log(`could not remove the container's clone: ${e.message}`);
      }
    }
  }

  function buildOn(repo, { base, handed, mainRun, box }) {
    // 1. Preconditions, every PR, before anything is created.
    const candidates = [];
    const refusals = [];
    for (const n of args.prs) {
      let pr;
      try {
        pr = viewPr(n, BUILD_FIELDS);
      } catch (e) {
        refusals.push(`#${n}: cannot read it: ${e.message}`);
        continue;
      }
      let tier = null;
      let ci = { run: null, jobs: null, unlinked: null };
      const head = pr?.headRefOid;
      if (SHA.test(head ?? "")) {
        const f = here.gitRaw(["fetch", "-q", REMOTE, `refs/pull/${n}/head`], { ok: "any" });
        if (f.status !== 0 || !here.gitOk("cat-file", "-e", `${head}^{commit}`)) {
          refusals.push(`#${n}: cannot fetch its head ${head}`);
          continue;
        }
        tier = tierOf(base, head);
        ci = ciRunOf(repo, { sha: head, branch: pr.headRefName, pr: n });
      }
      const v = memberVerdict({ pr, repo, tier, ...ci });
      if (!v.ok) refusals.push(`#${n}: ${v.reasons.join("; ")}`);
      else {
        if (v.note) log(`#${n}: ${v.note}`);
        candidates.push({
          number: n,
          branch: pr.headRefName,
          owner: pr.headRepositoryOwner.login,
          pinned: v.pinned,
          tier,
          title: pr.title,
          exempt: (pr.labels ?? []).some((l) => l?.name === EXEMPT_LABEL),
        });
      }
    }
    if (refusals.length > 0)
      throw new Stop(2, ["refusing to build; nothing was created:", ...refusals.map((r) => `  ${r}`)]);

    // 2. The worktree.
    const branch = handed?.branch ?? trainBranch(now());
    // Every train commit carries the time in the train's name, so the same merges are the same commits.
    const stamp = stampOf(branch);
    const dated = { env: { GIT_AUTHOR_DATE: stamp, GIT_COMMITTER_DATE: stamp } };
    const primary = primaryRoot();
    const wt = trainWorktree(primary, branch);
    if (existsSync(wt)) throw new Error(`${wt} exists already`);
    mkdirSync(dirname(wt), { recursive: true });
    log(`creating ${branch} at ${base} in ${wt}`);
    here.git("worktree", "add", "-q", "-b", branch, wt, base);
    const t = tools(wt);
    let pushed = false;
    try {
      if (nodeModules === "install") {
        log(`npm ci in ${wt}`);
        if (!withoutSecrets(() => install(wt))) throw new Error("npm ci failed in the train worktree");
      } else if (box) {
        log("npm ci of the base, in the container's clone");
        if (!withoutSecrets(() => box.prepare({ primary, base, install })))
          throw new Error("npm ci failed in the container's clone");
      } else if (!handed) {
        const nmTarget = join(primary, "node_modules");
        if (existsSync(nmTarget)) symlinkSync(nmTarget, join(wt, "node_modules"), "junction");
      }
      // 3. The merges.
      const members = [];
      const dropped = [];
      const own = new Map();
      for (const c of candidates) {
        const mb = t.git("merge-base", c.pinned, base);
        const files = t.names("diff", "--name-only", "--no-renames", mb, c.pinned);
        if (t.gitOk("merge-base", "--is-ancestor", c.pinned, "HEAD")) {
          log(`#${c.number}: ${c.pinned} is already in the train (an earlier member contains it)`);
          own.set(c.number, { mb, files });
          members.push({ ...c, scripted: [], contained: true });
          continue;
        }
        const trainJson = t.showText(`HEAD:${ARTIFACTS_JSON}`);
        const memberJson = t.showText(`${c.pinned}:${ARTIFACTS_JSON}`);
        log(`merging #${c.number} (${c.branch} at ${c.pinned})`);
        const m = t.gitRaw(["merge", "--no-ff", "--no-commit", c.pinned], { ok: [0, 1] });
        if (!t.gitOk("rev-parse", "-q", "--verify", "MERGE_HEAD"))
          throw new Error(`git merge did not start: ${m.stderr.toString().trim() || m.stdout.toString().trim()}`);
        const paths = t.names("diff", "--name-only", "--no-renames", "--diff-filter=U");
        const { scripted, hand } = resolveUnmerged(t, paths, scriptableSets(trainJson, memberJson), 2);
        if (hand.length > 0) {
          t.git("merge", "--abort");
          const withList = conflictedWith(
            hand,
            t.names("diff", "--name-only", "--no-renames", mb, base),
            members.map((k) => ({ number: k.number, files: own.get(k.number).files })),
          );
          log(`#${c.number}: dropped, hand conflicts in ${hand.join(", ")}; needs: ${dropRemedy(withList, c.number)}`);
          dropped.push({
            number: c.number,
            reason: "hand conflicts with the train",
            files: [...hand].sort(),
            with: withList,
          });
          continue;
        }
        const cl = changelogVerdicts(t, ["--cached", "HEAD"], { exempt: c.exempt });
        if (cl.bad.length > 0) {
          t.git("merge", "--abort");
          for (const l of cl.out) log(`#${c.number}: ${l}`);
          dropped.push({
            number: c.number,
            reason: cl.reason,
            files: cl.bad,
            with: ["main"],
          });
          continue;
        }
        for (const f of scripted)
          log(
            `#${c.number}: resolved ${f} (${isChangelog(f) ? "union of both sides" : "the train's side, regenerated below"})`,
          );
        t.gitRaw(
          ["commit", "-q", "-m", `Merge pull request #${c.number} from ${c.owner}/${c.branch}`, "-m", c.title],
          dated,
        );
        own.set(c.number, { mb, files });
        members.push({ ...c, scripted, contained: false });
      }
      if (members.length === 0)
        throw new Stop(2, [
          "nothing boarded: every PR was dropped",
          ...dropped.map(
            (d) => `  #${d.number}: ${d.reason}: ${d.files.join(", ")}; needs: ${dropRemedy(d.with, d.number)}`,
          ),
        ]);

      // 4. Regenerate once, on the tip. What counts as an artifact is what a committed list says (the base's, a
      // member's or the tip's), never the list `gen:all` just wrote: its output does not name its own bounds.
      const sets = artifactSets(
        [base, ...members.map((m) => m.pinned), "HEAD"].map((c) => t.showText(`${c}:${ARTIFACTS_JSON}`)),
      );
      let regenerated;
      let stray = [];
      let boxGuards = null;
      if (handed) {
        log("the generated artifacts, from the hand-over");
        // Git itself rejects a broken header (list-heads) or a truncated pack (fetch).
        // Only classify commands that read this bundle as input refusals.
        const git = (...argv) => {
          if (!argv.includes(handed.bundle)) return t.git(...argv);
          try {
            return t.git(...argv);
          } catch (e) {
            throw new Refused(`cannot read the bundle: ${e.message}`);
          }
        };
        regenerated = takeRegenerated({ ...t, git }, { manifest: handed, allowed: sets.artifacts });
      } else {
        const untrackedBefore = new Set(t.names("ls-files", "-o", "--exclude-standard"));
        log(`npm run gen:all (on the train tip${box ? ", in a container, then the read-only guards" : ""})`);
        if (box) {
          const report = parseBoxReport(
            withoutSecrets(() => box.run({ branch, wt })),
            sets.artifacts,
          );
          boxGuards = report.guards;
          applyPayload(wt, JSON.stringify({ files: report.files }), sets.artifacts);
          ({ regenerated } = stageRegenerated(t, sets, untrackedBefore));
          if (report.stray.length > 0)
            log(`gen:all also changed files no committed list names (left out): ${report.stray.join(", ")}`);
        } else {
          const generated = nodeModules === "install" ? withoutSecrets(() => runGen(wt)) : runGen(wt);
          if (!generated) throw new Error("npm run gen:all failed on the train tip");
          ({ regenerated, stray } = stageRegenerated(t, sets, untrackedBefore));
          if (stray.length > 0)
            log(
              `gen:all also changed files that are not generated artifacts (left out of the train): ${stray.join(", ")}`,
            );
        }
      }
      if (regenerated.length > 0) {
        log(`regenerated: ${regenerated.join(", ")}`);
        t.gitRaw(
          [
            "commit",
            "-q",
            "-m",
            "chore(train): regenerate the generated artifacts",
            "-m",
            "`npm run gen:all` on the train tip; the member merges above hold git's textual merge of these files.",
          ],
          dated,
        );
      }

      // Match takeRegenerated's intersection even on --dry-run. Read the final commit, since
      // gen:all can itself regenerate the list. The hand-over job still checks it independently.
      const finalSets = artifactSets([t.showText(`HEAD:${ARTIFACTS_JSON}`)]);
      for (const path of regenerated) {
        if (!isPlainPath(path) || !sets.artifacts.has(path))
          throw new Refused(`its last commit changes a file that is not a generated artifact: ${JSON.stringify(path)}`);
        if (!finalSets.artifacts.has(path))
          throw new Refused(
            `its last commit changes ${path}, which its own ${ARTIFACTS_JSON} no longer lists: no drift check covers it`,
          );
      }

      // 5. The CHANGELOG verdict on the tip against the base: CI's changelog job's rule, on each package's changelog too.
      const exempt = members.some((m) => m.exempt);
      const cl = changelogVerdicts(t, [base, "HEAD"], { exempt });
      if (cl.bad.length > 0)
        throw new Stop(2, [...cl.out, "the train tip fails the CHANGELOG rule; nothing was pushed"]);
      for (const l of cl.out) log(l);
      const head = t.git("rev-parse", "HEAD");
      // Every boarded member got its own --no-ff merge commit, so the head is fresh unless every member was
      // already contained; checked anyway, before anything is pushed.
      const stale = headIsFresh({ head, base, members });
      if (stale) throw new Stop(2, [`${stale}; nothing was pushed`]);
      if (handed) {
        // The SHA covers every parent, tree, message, author and date: nothing else can be in the train.
        const pins = (ms) => ms.map((m) => `#${m.number} at ${m.pinned}`).join(", ");
        if (pins(members) !== pins(handed.members))
          throw new Stop(2, [
            `the hand-over holds ${pins(handed.members)}, this build ${pins(members)}; dispatch again`,
          ]);
        if (head !== handed.head)
          throw new Stop(2, [`the hand-over's head is ${handed.head}, this build's is ${head}; nothing was pushed`]);
        log(`the hand-over is this build: ${head}`);
      }
      // The read-only guards, before the push: the members' code, so without the credentials, as `gen:all`.
      // A hand-over's ran in the job that built it, and CI runs them again.
      log(`the read-only guards, on the train tip${boxGuards ? " (in the container)" : ""}`);
      let g;
      try {
        if (handed) g = { ran: 0, failures: [], unloaded: [], why: "no member's code runs in this job" };
        else g = boxGuards ?? withoutSecrets(() => guards(wt));
      } catch (e) {
        g = { ran: 0, failures: [], unloaded: [], why: e.message };
      }
      if (g.failures.length > 0) {
        let found;
        try {
          found = guardFindings(wt, g.failures.slice(0, MAX_FAILURES), { base, members });
        } catch (e) {
          log(`could not tell whose lines these are: ${e.message}`);
          found = g.failures
            .slice(0, MAX_FAILURES)
            .map((f) => ({ lines: [`${f.file} > ${f.test}`, `  ${String(f.message).slice(0, 2_000)}`], mains: false }));
        }
        const mains = args.fixesRedMain ? found.filter((f) => f.mains) : [];
        for (const f of mains) log(`red on main already, going on, as ${FIXES_FLAG} declares: ${f.lines.join("\n")}`);
        const rest = found.filter((f) => !mains.includes(f));
        const more = Math.max(0, g.failures.length - MAX_FAILURES);
        if (rest.length + more > 0)
          throw new Stop(2, [
            `${rest.length + more} read-only guard test(s) fail on the train tip; nothing was pushed:`,
            ...rest.flatMap((f) => f.lines).map((l) => `  ${l}`),
            ...(more > 0 ? [`  … and ${more} more, not read`] : []),
            "build again without the member that has the lines, or once it is fixed (main's lines need a fix of their own)",
          ]);
      }
      for (const u of g.unloaded) log(`guard ${u.file} could not load here (${u.message}); CI judges it`);
      const ok = g.failures.length > 0 ? `ran, red only on ${MAIN}'s own lines` : "passed";
      log(g.ran > 0 ? `${g.ran} read-only guards ${ok}` : `no read-only guard ran (${g.why}); CI runs them`);
      // Spelled as `treeDiff` asks it, so that its two questions below are answered already.
      const treeOf = (c) => t.git("rev-parse", "-q", "--verify", `${c}^{commit}^{tree}`);
      const law = law3({
        members,
        headTree: treeOf(head),
        memberTree: members.length === 1 ? treeOf(members[0].pinned) : null,
        changed: members.length === 1 ? treeDiff(t.gitRaw, members[0].pinned, head) : null,
        brought: members.length === 1 ? sideDiff(t.gitRaw, members[0].pinned, base) : null,
      });

      // 6. The re-review focus: per member, the other side is everything else in the train.
      const gone = goneFiles(
        wt,
        [...own.values()].flatMap(({ mb, files }) => [
          ...t.names("diff", "--name-only", "--no-renames", mb, base),
          ...files,
        ]),
      );
      const importsOf = importReader(wt, gone);
      // Nothing below writes, so each diff, and the tip's list, is read once for all the members.
      const exportDiffs = new Map();
      const exportsDiff = (from, to) => {
        const key = `${from} ${to}`;
        if (!exportDiffs.has(key))
          exportDiffs.set(
            key,
            t
              .gitRaw(["diff", "--no-color", "--no-ext-diff", "--no-renames", "-U0", from, to, "--", ...EXPORT_GLOBS])
              .stdout.toString("utf8"),
          );
        return exportDiffs.get(key);
      };
      const tipJson = t.showText(`HEAD:${ARTIFACTS_JSON}`);
      const focus = {};
      for (const m of members) {
        const { mb, files: prFiles } = own.get(m.number);
        const others = members.filter((k) => k.number !== m.number);
        const otherFiles = [
          ...t.names("diff", "--name-only", "--no-renames", mb, base),
          ...others.flatMap((k) => own.get(k.number).files),
        ];
        const diffs = [exportsDiff(mb, base), ...others.map((k) => exportsDiff(own.get(k.number).mb, k.pinned))].join(
          "\n",
        );
        const fsets = artifactSets([tipJson, t.showText(`${m.pinned}:${ARTIFACTS_JSON}`)]);
        const ex = changedExports(diffs, (file) => isRegenerated(file, fsets));
        focus[m.number] = {
          scripted: m.scripted,
          ...focusFiles({ prFiles, mainFiles: otherFiles, hand: [], sets: fsets }),
          importLinked: importLinked({ prFiles, mainFiles: otherFiles, importsOf, sets: fsets, gone }),
          changedExports: ex.declarations,
          changedExportBodies: ex.bodies,
        };
      }
      // By every list, the tip's too: none of them can take a file off this one.
      const partial = regenerated.filter((p) => sets.partial.has(p) || finalSets.partial.has(p) || generatedSource(p));
      const focusLines = partialLines(partial);
      for (const m of members)
        focusLines.push(
          `#${m.number} ${m.title}`,
          ...reportLines({ head, scripted: m.scripted, focus: focus[m.number], other: OTHER_SIDE }).map(
            (l) => `  ${l}`,
          ),
        );
      const focusText = focusLines.map(bodyLine).join("\n");

      const rec = {
        v: 1,
        repo,
        branch,
        base,
        head,
        exempt,
        stray,
        members: members.map((m) => ({
          number: m.number,
          branch: m.branch,
          pinned: m.pinned,
          tier: m.tier,
          title: m.title,
        })),
        dropped,
      };
      const { body, cut } = renderBody({ rec, law, focusText, partial });
      const report = { trainPr: null, url: null, dryRun: args.dryRun, rec, regenerated, partial, law, mainRun, focus };

      // 7. Push and open the train PR (not with --dry-run, nor in the jobs without the token).
      if (args.dryRun) {
        log("--dry-run: nothing pushed, no PR opened; removing the worktree");
        removeTrainWorktree(branch, { ours: true });
        print(report, body, focusLines);
        return 0;
      }
      if (args.handOver !== undefined) {
        writeHandover({ git: t.git, dir: args.handOver, repo, branch, base, head, members });
        log(`handed over in ${args.handOver}: nothing pushed, no PR opened; removing the worktree`);
        removeTrainWorktree(branch, { ours: true });
        report.state = `built: ${branch} (not pushed; the next job checks it and pushes)`;
        print(report, body, focusLines);
        return 0;
      }
      const title = trainTitle(members);
      let comment = null;
      if (cut) {
        const full = focusText.length > COMMENT_CAP ? `${focusText.slice(0, COMMENT_CAP)}\n… (cut)` : focusText;
        comment = `Re-review focus (whole):\n\n<pre>\n${htmlText(full)}\n</pre>\n`;
      }
      const checked = { branch, base, head, title, exempt, body, comment };
      if (handed) {
        writeFileSync(args.ready, JSON.stringify(checked), { flag: "wx" });
        report.state = `checked: ${branch} (not pushed; the next step pushes)`;
        print(report, body, focusLines);
        return 0;
      }
      const opened = pushAndOpen(checked, {
        onPushed: () => {
          pushed = true;
        },
        where: `the worktree stays at ${wt}`,
      });
      report.trainPr = opened.number;
      report.url = opened.url;
      print(report, body, focusLines);
      return 0;
    } catch (e) {
      if (!pushed) {
        try {
          if (t.gitOk("rev-parse", "-q", "--verify", "MERGE_HEAD")) t.git("merge", "--abort");
          removeTrainWorktree(branch, { ours: true });
        } catch (cleanupError) {
          log(`could not remove the worktree ${wt}: ${cleanupError.message}`);
        }
      }
      throw e;
    }
  }

  // A write may have reached GitHub even if the client timed out. Never send it twice.
  function confirmWrite(read, confirmed, help = "Check GitHub before retrying.") {
    try {
      let value = read();
      for (let i = 1; i < 4 && !confirmed(value); i++) {
        sleep(memberPoll.intervalMs);
        value = read();
      }
      return value;
    } catch (error) {
      throw new Stop(1, [`could not confirm the write: ${error.message}`, help]);
    }
  }

  /** Push the train's branch and open its PR; returns `{ number, url }`. */
  function pushAndOpen({ branch, head, title, exempt, body, comment }, { onPushed = () => {}, where = null } = {}) {
    log(`pushing ${branch}`);
    here.git("push", "-q", REMOTE, `refs/heads/${branch}:refs/heads/${branch}`);
    onPushed();
    const bodyDir = mkdtempSync(join(tmpdir(), "merge-train-"));
    try {
      const bodyFile = join(bodyDir, "body.md");
      writeFileSync(bodyFile, body);
      const ghArgs = ["pr", "create", "--base", MAIN, "--head", branch, "--title", title, "--body-file", bodyFile];
      if (exempt) ghArgs.push("--label", EXEMPT_LABEL);
      const created = gh(ghArgs, { ok: "any" });
      let num = /\/pull\/(\d+)/.exec(created.stdout)?.[1];
      if (created.status !== 0 && isTransientGh(created.stderr)) {
        const found = confirmWrite(() => {
          const prs = ghJson([
            "pr",
            "list",
            "--head",
            branch,
            "--base",
            MAIN,
            "--state",
            "open",
            "--json",
            "number,url,state,baseRefName,headRefName,headRefOid,isCrossRepository,body",
          ]);
          const pr = prs.length === 1 ? prs[0] : null;
          return pr?.state === "OPEN" &&
            pr.isCrossRepository === false &&
            pr.baseRefName === MAIN &&
            pr.headRefName === branch &&
            pr.headRefOid === head &&
            isInt(pr.number) &&
            typeof pr.url === "string" &&
            pr.url.endsWith(`/pull/${pr.number}`) &&
            pr.body?.replaceAll("\r\n", "\n").trimEnd() === body.trimEnd()
            ? pr
            : null;
        }, Boolean);
        if (found) {
          num = String(found.number);
          created.stdout = found.url;
          created.status = 0;
          log(`confirmed the train PR #${num} after an inconclusive create`);
        } else {
          throw new Stop(1, [
            `pushed ${branch} (${head}) but could not confirm the train PR (${created.stderr.trim()}). Check GitHub before retrying. The branch was kept.`,
          ]);
        }
      }
      if (created.status !== 0 || !num)
        throw new Stop(1, [
          "the train PR's body:",
          ...body.split("\n").map((l) => `  ${l}`),
          `pushed ${branch} (${head}) but the train PR was not created: ${created.stderr.trim()}`,
          `open it by hand with the body above, or, before any new run, delete the branch: git push ${REMOTE} --delete refs/heads/${branch}`,
          ...(where ? [where] : []),
        ]);
      if (comment !== null) {
        writeFileSync(bodyFile, comment);
        const c = gh(["pr", "comment", num, "--body-file", bodyFile], { ok: "any" });
        if (c.status !== 0) log(`could not post the full focus as a comment: ${c.stderr.trim()}`);
      }
      return { number: Number(num), url: created.stdout.trim() };
    } finally {
      rmSync(bodyDir, { recursive: true, force: true, maxRetries: 3 });
    }
  }

  /** `--open <file>`: push the train `--from … --ready <file>` checked in this checkout, and open its PR. */
  function open() {
    const checked = JSON.parse(readFileSync(args.open, "utf8"));
    const { branch, base, head } = checked;
    if (!isTrainBranch(branch) || !SHA.test(head ?? "") || here.git("rev-parse", `refs/heads/${branch}`) !== head)
      throw new Error(`${args.open} does not name a train checked in this checkout`);
    const kept = `the local branch and its worktree stay at ${trainWorktree(primaryRoot(), branch)}`;
    const tip = remoteTip(MAIN);
    if (tip !== base)
      throw new Stop(2, [`${MAIN} moved from ${base} to ${tip}; nothing was pushed; dispatch again`, kept]);
    if (remoteTip(branch) !== null) throw new Stop(2, [`${branch} is on ${REMOTE} already; nothing was pushed`, kept]);
    const { number, url } = pushAndOpen(checked);
    out(args.json ? JSON.stringify({ trainPr: number, url, branch, base, head }) : `train PR #${number}: ${url}`);
    return 0;
  }

  /**
   * The `proves: yes|no (<reason>)` line of `node scripts/ci-proven.mjs --run <id>` (FT1), from this
   * checkout's copy; `proves: unknown (…)` when the script is absent or fails. `opts.proof(runId, repo)`
   * replaces the call in tests (returns `{ status, stdout, stderr }`).
   */
  function readProof(runId, repo) {
    const script = join(here.root, "scripts", "ci-proven.mjs");
    let r;
    if (opts.proof) r = opts.proof(runId, repo);
    else if (!existsSync(script))
      return "proves: unknown (scripts/ci-proven.mjs is not in this checkout: FT1 not merged)";
    else
      r = spawnSync(process.execPath, [script, "--run", String(runId), "--repo", repo], {
        cwd: here.root,
        timeout: 120_000,
      });
    const line = String(r?.stdout ?? "")
      .split(/\r?\n/)
      .find((l) => l.startsWith("proves: "));
    return (
      line ??
      `proves: unknown (ci-proven exited ${r?.status}: ${String(r?.stderr ?? "")
        .trim()
        .slice(0, 200)})`
    );
  }

  /** `fn()`, or null when it throws (a missing CI-runs response is "no run", which refuses). */
  function v0(fn) {
    try {
      return fn();
    } catch (e) {
      log(e.message);
      return null;
    }
  }

  function print(report, body, focusLines) {
    const { rec } = report;
    if (args.json) {
      out(
        JSON.stringify({
          trainPr: report.trainPr,
          url: report.url,
          dryRun: report.dryRun,
          branch: rec.branch,
          base: rec.base,
          head: rec.head,
          members: rec.members,
          dropped: rec.dropped.map((d) => ({ ...d, needs: dropRemedy(d.with, d.number) })),
          regenerated: report.regenerated,
          notCoveredByDrift: report.partial,
          law3: report.law,
          mainRun: report.mainRun,
          focus: Object.fromEntries(Object.entries(report.focus).map(([n, f]) => [n, focusJson(f)])),
        }),
      );
      return;
    }
    out(
      report.state ??
        (report.dryRun ? `dry run: ${rec.branch} (not pushed)` : `train PR #${report.trainPr}: ${report.url}`),
    );
    out(`base: ${rec.base}`);
    out(`head: ${rec.head}`);
    out(`members: ${rec.members.map((m) => `#${m.number} (${m.pinned})`).join(", ")}`);
    if (rec.dropped.length === 0) out("dropped: none");
    for (const d of rec.dropped)
      out(`dropped: #${d.number} (${d.reason}: ${d.files.join(", ")}); needs: ${dropRemedy(d.with, d.number)}`);
    if (report.regenerated.length > 0) out(`regenerated: ${report.regenerated.join(", ")}`);
    out(
      `law 3: ${report.law.required ? `post \`reviewed ${rec.head}\` after the red team reads the head` : "no new review needed"} (${report.law.why})`,
    );
    out("re-review focus:");
    for (const l of focusLines) out(`  ${l}`);
    if (report.dryRun) {
      out("body:");
      for (const l of body.split("\n")) out(`  ${l}`);
    }
  }

  // ---- land ----
  // Use the member's existing withdrawal protocol so a subsequent build needs no local history.
  // Copy only a trusted withdrawal for a recorded member, never arbitrary train comment text.
  function carryWithdrawals(repo, train, rec) {
    if (!Array.isArray(train?.comments)) throw new Stop(2, ["cannot read train withdrawals"]);
    const lastFor = trainWithdrawals(train.comments, rec);
    for (const m of rec.members) {
      const last = lastFor(m.pinned);
      if (!last) continue;
      if (
        train.isCrossRepository !== false ||
        train.headRefName !== rec.branch ||
        rec.repo.toLowerCase() !== repo.toLowerCase()
      )
        throw new Stop(2, ["cannot verify the train for copying withdrawals"]);
      const review = reapproval(m.pinned, { pr: m.number, edited: last === Infinity, source: `train PR #${args.pr}` });
      const help = `Verify #${m.number} and its pin. Post \`withdrawn ${m.pinned}\` if missing before retrying. ${review}.`;
      let pr;
      try {
        pr = viewPr(m.number, BUILD_FIELDS);
      } catch (error) {
        throw new Stop(1, [error.message, help]);
      }
      if (
        pr?.number !== m.number ||
        pr.isCrossRepository !== false ||
        pr.headRefName !== m.branch ||
        ownerRepo(pr).toLowerCase() !== repo.toLowerCase() ||
        !Array.isArray(pr.comments)
      )
        throw new Stop(2, [`cannot verify member #${m.number} for copying withdrawals`, help]);
      if (reapproved(pr.comments, m.pinned, last)) continue;
      const body = `withdrawn ${m.pinned}\n\nCarried from train #${args.pr}.`;
      // A previous refusal may already have posted it. A later withdrawal after a re-review
      // must still win, even if the same text is already in the thread.
      const held = (comments) => {
        let newest;
        for (const a of approvalsOf(comments)) if (a.sha === m.pinned && (!newest || isNewer(a, newest))) newest = a;
        return withdrawalsOf(comments).some((w) => w.hex === m.pinned && (!newest || !isNewer(newest, w)));
      };
      if (held(pr.comments)) continue;
      const copy = gh(["pr", "comment", String(m.number), "--body", body], { ok: "any" });
      if (copy.status !== 0)
        throw new Stop(1, [`could not copy the withdrawal to #${m.number}: ${copy.stderr.trim()}`, help]);
      const confirmed = confirmWrite(
        () => {
          const { comments } = viewPr(m.number, "comments");
          return held(comments) || reapproved(comments, m.pinned, last);
        },
        Boolean,
        help,
      );
      if (!confirmed) throw new Stop(1, [`could not confirm the withdrawal on #${m.number}`, help]);
      log(`carried the withdrawal of ${m.pinned} to #${m.number}`);
    }
  }

  function land(repo) {
    const n = args.pr;
    const TRAIN_FIELDS = `${PR_FIELDS},body,mergeCommit`;
    const MEMBER_FIELDS =
      "number,state,isDraft,baseRefName,headRefName,headRefOid,headRepository,headRepositoryOwner,isCrossRepository,comments";
    const recordOf = (train) => {
      let rec;
      try {
        rec = parseRecord(train.body);
      } catch (e) {
        throw new Stop(2, [`#${n}: ${e.message}`]);
      }
      if (rec.repo.toLowerCase() !== repo.toLowerCase())
        throw new Stop(2, [`#${n}: the record names ${rec.repo}, not ${repo}`]);
      return rec;
    };
    const parentsOf = (sha) => ghJson(["api", `repos/${repo}/git/commits/${sha}`])?.parents?.map((p) => p.sha) ?? [];

    // Resumable: a train PR already merged at the recorded head goes straight to the cleanup.
    const first = viewPr(n, TRAIN_FIELDS);
    if (first?.state === "MERGED") {
      const rec = recordOf(first);
      const mergeSha = first.mergeCommit?.oid ?? "";
      const parents = SHA.test(mergeSha) ? parentsOf(mergeSha) : [];
      if (parents[1] !== rec.head)
        throw new Stop(2, [`#${n} is merged, but not at the recorded head ${rec.head}: nothing to resume`]);
      log(`#${n} is already merged as ${mergeSha}: resuming the cleanup`);
      return cleanup(rec, mergeSha, parents, "proves: unknown (resumed after the merge)");
    }

    const read = (train) => {
      const rec = recordOf(train);
      here.git("fetch", "-q", REMOTE, MAIN);
      const fetched = here.gitRaw(["fetch", "-q", REMOTE, `refs/heads/${rec.branch}`], { ok: "any" }).status === 0;
      const haveHead = fetched && here.gitOk("cat-file", "-e", `${rec.head}^{commit}`);
      const members = {};
      const derived = {};
      for (const m of rec.members) {
        members[m.number] = viewPr(m.number, MEMBER_FIELDS);
        let tier = null;
        let contained = false;
        if (haveHead && here.gitOk("cat-file", "-e", `${m.pinned}^{commit}`)) {
          contained = here.gitOk("merge-base", "--is-ancestor", m.pinned, rec.head);
          tier = tierOf(rec.base, m.pinned);
        }
        derived[m.number] = { tier, contained };
      }
      const one = rec.members.length === 1;
      const treeOf = (sha) => ghJson(["api", `repos/${repo}/git/commits/${sha}`])?.tree?.sha ?? null;
      const ci = ciRunOf(repo, { sha: rec.head, branch: rec.branch, pr: n });
      return {
        rec,
        train,
        members,
        derived,
        mainSha: remoteTip(MAIN),
        ciRun: ci.run,
        jobs: ci.jobs,
        unlinked: ci.unlinked,
        checks: v0(() => ghJson(["api", `repos/${repo}/commits/${rec.head}/check-runs?per_page=100`])),
        headTree: one ? treeOf(rec.head) : null,
        memberTree: one ? treeOf(rec.members[0].pinned) : null,
        changed: !one
          ? null
          : haveHead
            ? treeDiff(here.gitRaw, rec.members[0].pinned, rec.head)
            : { error: `the train head ${rec.head} could not be fetched` },
        brought: one ? sideDiff(here.gitRaw, rec.members[0].pinned, rec.base) : null,
      };
    };
    // A red main refuses before a --wait, not after it; it is read again just before the merge.
    // A main refusal can pre-empt the member verdict, or follow minutes of waiting.
    const checkMain = () => {
      try {
        redMainGate(repo);
      } catch (error) {
        const latest = viewPr(n, TRAIN_FIELDS);
        carryWithdrawals(repo, latest, recordOf(latest));
        throw error;
      }
    };
    if (args.wait) checkMain();
    let facts = read(first);
    let v = landVerdict(facts);
    const deadline = now().getTime() + waitBounds.timeoutMs;
    let unknownTries = 0;
    let blockedTries = 0;
    let reported = { key: null, polls: 0 };
    for (;;) {
      if (args.wait && keepWaiting(v) && now().getTime() < deadline) {
        const { key, text } = waitSummary(v.pending);
        if (key !== reported.key || reported.polls >= WAIT_REPORT_POLLS) {
          log(`waiting (read every ${Math.round(waitBounds.intervalMs / 1000)} s): ${text}`);
          reported = { key, polls: 0 };
        }
        reported.polls++;
        sleep(waitBounds.intervalMs);
      } else if (onlyUnknown(v) && unknownTries < unknownPoll.attempts) {
        unknownTries++;
        sleep(unknownPoll.intervalMs);
      } else if (args.wait && onlyBlocked(v) && blockedTries < blockedPoll.attempts) {
        blockedTries++;
        log(`CI is green but the merge state is BLOCKED: re-reading in ${Math.round(blockedPoll.intervalMs / 1000)} s`);
        sleep(blockedPoll.intervalMs);
      } else break;
      const again = () => read(viewPr(n, TRAIN_FIELDS));
      facts = opts.reread ? opts.reread(facts, again) : again();
      v = landVerdict(facts);
    }
    const { rec } = facts;
    const refuseUnless = (verdict, train) => {
      if (verdict.ok) return;
      carryWithdrawals(repo, train, rec);
      const lines = [
        `not landing #${n}:`,
        ...verdict.refusals.map((r) => `  ${r.msg}`),
        ...verdict.pending.map((p) => `  pending: ${p}`),
      ];
      if (verdict.refusals.length === 0)
        lines.push(args.wait ? "  (the wait timed out)" : "  re-run with --wait to wait for CI");
      throw new Stop(2, lines);
    };
    refuseUnless(v, facts.train);
    for (const note of v.notes) log(note);
    checkMain();

    // Information, never a refusal: will the push run for this merge be proven by the train's run (FT1's
    // `scripts/ci-proven.mjs --run`)? A "no" means `main` runs every leg itself.
    const proof = readProof(facts.ciRun.id, repo);
    log(`main push proof (ci-proven --run ${facts.ciRun.id}): ${proof}`);

    // The reads above take minutes at worst: read every PR's state, head and comments again, the train's last,
    // so that a pin withdrawn meanwhile still stops the merge.
    const members = Object.fromEntries(rec.members.map((x) => [x.number, viewPr(x.number, MEMBER_FIELDS)]));
    const { state, headRefOid, comments } = viewPr(n, "state,headRefOid,comments");
    const latest = { ...facts.train, state, headRefOid, comments };
    refuseUnless(landVerdict({ ...facts, members, train: latest }), latest);

    // The merge, pinned to the recorded head. Then read the state: cleanup is decided only from it.
    log(`merging #${n} at ${rec.head}`);
    const m = gh(["pr", "merge", String(n), "--merge", "--match-head-commit", rec.head], { ok: "any" });
    const readState = () => viewPr(n, "state,mergeCommit");
    const after =
      m.status === 0 || isTransientGh(m.stderr) ? confirmWrite(readState, (pr) => pr?.state === "MERGED") : readState();
    if (after?.state !== "MERGED") {
      throw new Stop(1, [
        isTransientGh(m.stderr)
          ? `could not confirm a merge of #${n} (${m.stderr.trim()}). It reads ${after?.state}. Check GitHub before retrying.`
          : `#${n} did not merge (gh exited ${m.status}: ${m.stderr.trim()}); it reads ${after?.state}.`,
        "nothing was cleaned up: no branch deleted, no comment posted, the worktree kept",
      ]);
    }
    const mergeSha = after.mergeCommit?.oid ?? "";
    log(`#${n} merged as ${mergeSha}`);
    let parents = [];
    try {
      parents = parentsOf(mergeSha);
    } catch (e) {
      log(`could not read the merge commit: ${e.message}`);
    }
    return cleanup(rec, mergeSha, parents, proof);
  }

  /** After the train PR reads MERGED: the members, the train branch, the worktree. Idempotent. */
  function cleanup(rec, mergeSha, parents, proof) {
    const n = args.pr;
    const problems = [];
    if (parents[0] !== rec.base || parents[1] !== rec.head)
      problems.push(
        `THE MERGE COMMIT ${mergeSha} HAS PARENTS ${parents.join(" ") || "(unread)"}, NOT ${rec.base} ${rec.head}`,
      );
    // Members: GitHub marks each merged once its head is reachable from main, asynchronously.
    let views = {};
    for (let attempt = 0; attempt < memberPoll.attempts; attempt++) {
      views = Object.fromEntries(rec.members.map((mm) => [mm.number, viewPr(mm.number, "number,state,comments")]));
      if (Object.values(views).every((v) => v?.state === "MERGED")) break;
      if (attempt + 1 < memberPoll.attempts) sleep(memberPoll.intervalMs);
    }
    const openList = (flag, branch) =>
      (ghJson(["pr", "list", flag, branch, "--state", "open", "--json", "number"]) ?? []).map((p) => p.number);
    const plan = cleanupPlan({
      merged: true,
      members: rec.members.map((mm) => {
        const v = views[mm.number];
        const merged = v?.state === "MERGED";
        return {
          number: mm.number,
          pinned: mm.pinned,
          state: v?.state,
          commented: hasLandedComment(v?.comments, n, mergeSha),
          remoteTip: merged ? remoteTip(mm.branch) : null,
          dependents: merged ? openList("--base", mm.branch) : [],
          heads: merged ? openList("--head", mm.branch) : [],
        };
      }),
    });
    const results = [];
    for (const step of plan) {
      const mm = rec.members.find((x) => x.number === step.number);
      const r = {
        number: step.number,
        state: views[step.number]?.state,
        branchDeleted: false,
        commented: false,
        note: step.note,
      };
      if (step.deleteBranch) {
        deleteRemoteBranch(mm.branch);
        r.branchDeleted = true;
      }
      if (step.comment && !SHA.test(mergeSha))
        r.note = [r.note, "no comment: the merge SHA is unread"].filter(Boolean).join("; ");
      else if (step.comment) {
        gh(["pr", "comment", String(step.number), "--body", landedComment(n, mergeSha)]);
        r.commented = true;
      }
      results.push(r);
    }
    // The train branch (only at the recorded head) and the train's own worktree.
    const trainTip = remoteTip(rec.branch);
    if (trainTip === rec.head) deleteRemoteBranch(rec.branch);
    else if (trainTip !== null) log(`${rec.branch} moved to ${trainTip}: kept`);
    const wt = removeTrainWorktree(rec.branch, { stray: rec.stray });
    if (!wt.ok) problems.push(`the train worktree ${wt.wt} was left in place`);
    const unmerged = results.filter((r) => r.state !== "MERGED");
    for (const r of unmerged)
      problems.push(`MEMBER #${r.number} IS NOT MARKED MERGED (${r.state}); it was left untouched`);
    if (args.json) out(JSON.stringify({ trainPr: n, merged: true, mergeSha, proof, members: results, problems }));
    else {
      out(`landed train #${n} as ${mergeSha}`);
      out(`  main push proof: ${proof}`);
      for (const r of results)
        out(
          `  #${r.number}: ${r.state}${r.branchDeleted ? ", branch deleted" : ""}${r.commented ? ", commented" : ""}${r.note ? ` (${r.note})` : ""}`,
        );
    }
    for (const p of problems) err(`train: ${p}`);
    return problems.length > 0 ? 1 : 0;
  }

  // ---- abandon ----
  function abandon(repo) {
    const n = args.pr;
    const train = viewPr(n, "number,state,headRefName,isCrossRepository,headRefOid,body,comments");
    if (!isTrainBranch(train?.headRefName) || train.isCrossRepository)
      throw new Stop(2, [`#${n} is not a train PR of ${repo} (branch ${train?.headRefName})`]);
    if (train.state === "MERGED") throw new Stop(2, [`#${n} is merged; nothing to abandon`]);
    let record = null;
    let recordedHead = null;
    let stray = [];
    try {
      const rec = parseRecord(train.body);
      if (rec.branch === train.headRefName) {
        record = rec;
        recordedHead = rec.head;
        stray = rec.stray;
      }
    } catch (e) {
      log(`#${n}: ${e.message}; its branch is left in place`);
    }
    const save = (comments) => {
      if (!Array.isArray(comments)) throw new Stop(2, ["cannot read train withdrawals; nothing deleted"]);
      if (record) carryWithdrawals(repo, { ...train, comments }, record);
      else if (withdrawalsOf(comments).length)
        throw new Stop(2, [
          "cannot identify the train's withdrawals; restore the train record and retry before rebuilding",
        ]);
    };
    save(train.comments);
    if (train.state === "OPEN") {
      gh([
        "pr",
        "close",
        String(n),
        "--comment",
        "Abandoned with `npm run train -- --abandon` after checking member withdrawals.",
      ]);
      const after = viewPr(n, "state,comments");
      if (after?.state !== "CLOSED") throw new Stop(1, [`#${n} reads ${after?.state} after closing; nothing deleted`]);
      // Include any withdrawal posted while the close was in flight, before removing the branch.
      save(after.comments);
    }
    const branch = train.headRefName;
    const problems = [];
    const tip = remoteTip(branch);
    let deleted = false;
    if (tip !== null && recordedHead !== null && tip === recordedHead) {
      deleteRemoteBranch(branch);
      deleted = true;
    } else if (tip !== null)
      problems.push(`${branch} is at ${tip}, not the recorded head ${recordedHead}: left in place`);
    const wt = removeTrainWorktree(branch, { stray });
    if (!wt.ok) problems.push(`the train worktree ${wt.wt} was left in place`);
    if (args.json) out(JSON.stringify({ trainPr: n, closed: true, branchDeleted: deleted, worktree: wt.wt, problems }));
    else
      out(
        `abandoned train #${n}: closed, ${deleted ? `${branch} deleted` : tip === null ? `${branch} already gone` : `${branch} kept`}${wt.removed ? `, worktree ${wt.wt} removed` : ""}`,
      );
    for (const p of problems) err(`train: ${p}`);
    return problems.length > 0 ? 1 : 0;
  }
}

/** The links (junctions, symlinks) at most `depth` levels below `dir`, never following one; `.git` skipped. */
function linksBelow(dir, depth) {
  const found = [];
  const walk = (d, left) => {
    let entries;
    try {
      entries = readdirSync(d);
    } catch {
      return;
    }
    for (const name of entries) {
      if (name === ".git") continue;
      const p = join(d, name);
      // lstat, not the dirent type: on Windows a junction must read as a link, never as a directory.
      const st = lstatSync(p, { throwIfNoEntry: false });
      if (!st) continue;
      if (st.isSymbolicLink()) found.push(p);
      else if (st.isDirectory() && left > 1) walk(p, left - 1);
    }
  };
  walk(dir, depth);
  return found;
}

const isEntry = (() => {
  try {
    return realpathSync(fileURLToPath(import.meta.url)) === realpathSync(process.argv[1] ?? "");
  } catch {
    return false;
  }
})();
if (isEntry) process.exit(main(process.argv.slice(2)));
