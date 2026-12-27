#!/usr/bin/env node
/**
 * A guard that has just reached `main` is run at once on every open PR, merged with `main` (card RM9.518).
 *
 * Why: a scan of the source that lands while other PRs are open is never run on them. Each is green on its own
 * CI and goes red on the train, one train at a time. `.github/workflows/new-guards.yml` runs this on a push to
 * `main` that changes a test file; without a new or changed read-only guard (`readOnlyGuards` of
 * `scripts/early-tests.mjs`) it ends after reading the diff.
 *
 *   node scripts/new-guards.mjs list --before <sha> [--sha <sha>]
 *     The guards that `before..sha` (default HEAD) adds or changes; also `guards=` in $GITHUB_OUTPUT. No install needed.
 *   node scripts/new-guards.mjs scan --before <sha> [--sha <sha>] [--out <file>]
 *     Those guards run on `sha`, then on each open PR into `main`
 *     from this repository. One already red on `main` is left out: that is `main`'s to fix. Each PR is merged with
 *     `sha` in a temporary worktree; a file that conflicts is taken from `main` and named, not judged. It runs the
 *     PRs' code, so its token can only read; it is not in the
 *     tests' environment, but code there could still find it. The results go to `--out` as JSON,
 *     and `judged=true` to $GITHUB_OUTPUT when a PR got a verdict.
 *   node scripts/new-guards.mjs post <file>
 *     Post or update hits even with conflicts, listing the files left unjudged. Mark a previous report as passing
 *     only when all its guards pass again without conflicts.
 *     Runs none of the PRs' code, and trusts nothing the file says that it can check.
 * It reports and decides nothing: no PR is closed and no check is set. Zero dependencies. Exit codes: 0, or 2.
 */
import { execFileSync } from "node:child_process";
import {
  appendFileSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { restGet } from "./ci-proven.mjs";
import { guardReport, readOnlyGuards, runGuards, trackedFiles } from "./early-tests.mjs";
import { withoutSecrets } from "./merge-train.mjs";

export const MARKER = "<!-- archlang-new-guards -->";
/** Lines of one PR's report a comment holds. */
const MAX_LINES = 100;

/** The PRs to scan, of a `pulls?state=open` response: into `main`, from this repository, no train. */
export const scannable = (pulls, repo) =>
  pulls.filter(
    (p) => p?.base?.ref === "main" && p.head?.repo?.full_name === repo && !String(p.head?.ref).startsWith("train/"),
  );

/**
 * `pr`'s head merged onto `sha` as a commit in the object store, no ref moved: `{ commit, conflicts }`. A path that
 * conflicts holds `sha`'s own version (or is absent, when `sha` has none).
 */
export function mergedWith(root, sha, head) {
  const git = (args, opts = {}) =>
    execFileSync("git", args, { cwd: root, encoding: "utf8", stdio: ["pipe", "pipe", "ignore"], ...opts });
  let text;
  try {
    text = git(["merge-tree", "--write-tree", "--name-only", "--no-messages", "-z", sha, head]);
  } catch (e) {
    if (e.status !== 1) throw e;
    text = e.stdout;
  }
  let [tree, ...conflicts] = text.split("\0").filter(Boolean);
  conflicts = [...new Set(conflicts)];
  if (conflicts.length > 0) {
    const dir = mkdtempSync(join(tmpdir(), "new-guards-index-"));
    const env = { ...process.env, GIT_INDEX_FILE: join(dir, "index") };
    try {
      git(["read-tree", tree], { env });
      const rows = conflicts.map((path) => {
        const row = git(["ls-tree", "-z", sha, "--", path]).split("\0")[0];
        return row ? `${row}\0` : `0 ${"0".repeat(40)}\t${path}\0`;
      });
      git(["update-index", "-z", "--index-info"], { env, input: rows.join("") });
      tree = git(["write-tree"], { env }).trim();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }
  const ident = ["-c", "user.name=new-guards", "-c", "user.email=new-guards@localhost"];
  return {
    commit: git([...ident, "commit-tree", tree, "-p", sha, "-p", head, "-m", "merged for new-guards"]).trim(),
    conflicts,
  };
}

/** The read-only guards `before..sha` adds or changes, by path. */
export function newGuards(root, before, sha) {
  const changed = execFileSync(
    "git",
    ["diff", "--name-only", "--no-renames", "--diff-filter=AM", "-z", before, sha, "--", "test"],
    { cwd: root, encoding: "utf8" },
  ).split("\0");
  return readOnlyGuards(root, trackedFiles(root), undefined, { untimed: true })
    .map((g) => g.file)
    .filter((f) => changed.includes(f));
}

/**
 * Run `guards` on each PR (`[{ number, sha }]`, its commits fetched) merged with `sha`: one row per PR,
 * `{ number, head, conflicts, report }`, `report` empty for no hits outside conflicts, or `{ number, head, error }` when
 * they gave no verdict (a guard that could not load is none).
 */
export function scan(root, { sha, guards, prs, run = runGuards, log = () => {} }) {
  const rows = [];
  const dir = mkdtempSync(join(tmpdir(), "new-guards-"));
  const wt = join(dir, "merged");
  const git = (...args) => execFileSync("git", args, { cwd: root, stdio: "ignore" });
  git("worktree", "add", "-q", "--detach", wt, sha);
  try {
    const modules = join(root, "node_modules");
    if (existsSync(modules)) symlinkSync(modules, join(wt, "node_modules"), "junction");
    for (const pr of prs) {
      const row = { number: pr.number, head: pr.sha };
      try {
        const { commit, conflicts } = mergedWith(root, sha, pr.sha);
        execFileSync("git", ["checkout", "-q", "-f", "--detach", commit], { cwd: wt, stdio: "ignore" });
        const r = run(wt, guards);
        if (r.ran === 0) throw new Error(`the guards did not run: ${r.why}`);
        const report = guardReport(wt, r.failures, { base: sha, members: [{ number: pr.number, pinned: pr.sha }] });
        if (report.length === 0 && r.unloaded.length > 0)
          throw new Error(`could not judge: ${r.unloaded.map((u) => `${u.file} did not load`).join(", ")}`);
        rows.push({ ...row, conflicts, report });
      } catch (e) {
        rows.push({ ...row, error: e instanceof Error ? e.message.split("\n")[0] : String(e) });
      }
      const last = rows.at(-1);
      const clean = last.conflicts?.length ? "no hits outside conflicting files" : "passes";
      log(`#${pr.number}: ${last.error ?? (last.report.length > 0 ? `\n${last.report.join("\n")}` : clean)}`);
    }
  } finally {
    // Unlinked first: a removal must never reach the packages through the link.
    if (existsSync(join(wt, "node_modules"))) unlinkSync(join(wt, "node_modules"));
    git("worktree", "remove", "--force", wt);
    rmSync(dir, { recursive: true, force: true });
  }
  return rows;
}

/** One line of text a PR's code could have written, with nothing that ends a code span or block. */
const plain = (l, max) =>
  String(l)
    .slice(0, max)
    .replaceAll("`", "'")
    .replace(/[\r\n]/g, " ");

/** The comment once the guards it named pass. */
export const passBody = ({ head }, { sha, guards }) =>
  [
    MARKER,
    "**These guards pass on this PR merged with `main` now.** An earlier version of this comment listed what failed.",
    "",
    `Guards: ${guards.map((g) => `\`${g}\``).join(", ")}. Head \`${head}\`, \`main\` at \`${sha}\`.`,
  ].join("\n");

/** The comment for one PR. The report is text a PR's own code could have written: fenced, and capped. */
export function commentBody({ number, head, conflicts, report }, { sha, guards }) {
  const lines = report.map((l) => plain(l, 300));
  const more = lines.length - MAX_LINES;
  return [
    MARKER,
    `**A guard new to \`main\` fails on this PR merged with it.** Fix these before the PR boards a train; its own CI has not run the guard yet.`,
    "",
    `Guards: ${guards.map((g) => `\`${g}\``).join(", ")}. Head \`${head}\`, \`main\` at \`${sha}\`. A line marked #${number} is this PR's.`,
    "",
    "```text",
    ...lines.slice(0, MAX_LINES),
    ...(more > 0 ? [`… and ${more} more lines`] : []),
    "```",
    ...(conflicts.length > 0
      ? ["", `Not judged, as they conflict with \`main\`: ${conflicts.map((c) => `\`${plain(c, 200)}\``).join(", ")}.`]
      : []),
  ].join("\n");
}

const SHA = /^[0-9a-f]{40}$/;
const GUARD = /^(?:packages\/[\w-]+\/)?test\/[\w./-]+$/;
/** The `Guards:` line of a comment, as the names it holds. */
const guardsIn = (body) =>
  [...(/^Guards: (.*?)\. Head /m.exec(body)?.[1] ?? "").matchAll(/`([^`]+)`/g)].map((m) => m[1]);

/**
 * Post a scan's results: `api(method, path, body?)` is one REST call. A PR with a hit gets the comment; one that
 * passes gets its old comment edited if every named guard ran again without conflicts. A conflict blocks only
 * an all-clear because the guards saw main's copy of that file. The scan results come from a job
 * that ran the PRs' code, so each field is checked, and the PR must be open at the head that was judged. One PR
 * that cannot be told stops no other. Returns `{ done, failed }`, PR numbers.
 */
export async function post(api, repo, results) {
  const { sha, guards } = results;
  if (!SHA.test(sha) || !Array.isArray(guards) || !guards.every((g) => typeof g === "string" && GUARD.test(g)))
    throw new Error("the results name no commit or no guard");
  const done = [];
  const failed = [];
  for (const row of (results.rows ?? []).slice(0, 100)) {
    const { number, head, report } = row ?? {};
    if (!Number.isInteger(number) || !SHA.test(head) || !Array.isArray(report)) continue;
    const conflicts = (Array.isArray(row.conflicts) ? row.conflicts : []).slice(0, 20).map((c) => plain(c, 200));
    try {
      const pr = await api("GET", `/repos/${repo}/pulls/${number}`);
      if (pr.state !== "open" || pr.head?.sha !== head) continue;
      let mine;
      for (let page = 1; mine === undefined; page++) {
        const some = await api("GET", `/repos/${repo}/issues/${number}/comments?per_page=100&page=${page}`);
        mine = some.find((c) => c.user?.type === "Bot" && String(c.body).startsWith(MARKER));
        if (some.length < 100) break;
      }
      let body;
      if (report.length > 0) body = commentBody({ number, head, conflicts, report }, { sha, guards });
      else {
        if (conflicts.length > 0) continue;
        const named = mine ? guardsIn(String(mine.body)) : [];
        if (named.length === 0 || !named.every((g) => guards.includes(g))) continue;
        body = passBody({ head }, { sha, guards: named });
      }
      if (mine?.body === body) continue;
      if (mine) await api("PATCH", `/repos/${repo}/issues/comments/${mine.id}`, { body });
      else await api("POST", `/repos/${repo}/issues/${number}/comments`, { body });
      done.push(number);
    } catch (e) {
      console.error(`#${number}: ${e instanceof Error ? e.message : e}`);
      failed.push(number);
    }
  }
  return { done, failed };
}

async function cli(argv, env) {
  const [mode, ...rest] = argv;
  const opt = (name) => (rest.includes(name) ? rest[rest.indexOf(name) + 1] : undefined);
  const root = execFileSync("git", ["rev-parse", "--show-toplevel"], { encoding: "utf8" }).trim();
  const token = env.GITHUB_TOKEN || env.GH_TOKEN;
  const repo = env.GITHUB_REPOSITORY;
  const host = env.GITHUB_API_URL || "https://api.github.com";
  const git = (...args) => execFileSync("git", args, { cwd: root, encoding: "utf8" }).trim();
  const output = (line) => env.GITHUB_OUTPUT && appendFileSync(env.GITHUB_OUTPUT, `${line}\n`);
  if ((mode === "scan" || mode === "list") && opt("--before")) {
    const sha = git("rev-parse", "--verify", `${opt("--sha") ?? "HEAD"}^{commit}`);
    const before = git("rev-parse", "--verify", `${opt("--before")}^{commit}`);
    const results = { sha, guards: newGuards(root, before, sha), rows: [] };
    if (mode === "list") {
      console.log(results.guards.length > 0 ? results.guards.join("\n") : "No read-only guard is new here.");
      output(`guards=${results.guards.join(" ")}`);
      return 0;
    }
    if (results.guards.length > 0) {
      const onMain = withoutSecrets(() => runGuards(root, results.guards));
      if (onMain.ran === 0) throw new Error(`the guards did not run on main: ${onMain.why}`);
      const red = new Set([...onMain.failures, ...onMain.unloaded].map((f) => f.file));
      if (red.size > 0) console.log(`Red on main itself, left out: ${[...red].join(", ")}`);
      results.guards = results.guards.filter((g) => !red.has(g));
    }
    if (results.guards.length === 0) console.log("No read-only guard is new here: nothing to run on the open PRs.");
    else {
      console.log(`New or changed guards: ${results.guards.join(", ")}`);
      if (!token || !repo) throw new Error("no GITHUB_TOKEN or GITHUB_REPOSITORY");
      const open = await restGet(host, token)(`/repos/${repo}/pulls?state=open&base=main&per_page=100`);
      const prs = scannable(open, repo).map((p) => ({ number: p.number, sha: p.head.sha }));
      if (prs.length > 0) git("fetch", "-q", "origin", ...prs.map((p) => `refs/pull/${p.number}/head`));
      results.rows = withoutSecrets(() => scan(root, { sha, guards: results.guards, prs, log: console.log }));
    }
    output(`judged=${results.rows.some((r) => Array.isArray(r.report))}`);
    if (opt("--out")) writeFileSync(opt("--out"), JSON.stringify(results));
    return 0;
  }
  if (mode === "post" && rest[0]) {
    if (!token || !repo) throw new Error("no GITHUB_TOKEN or GITHUB_REPOSITORY");
    const api = async (method, path, body) => {
      const res = await fetch(`${host}${path}`, {
        method,
        headers: {
          accept: "application/vnd.github+json",
          authorization: `Bearer ${token}`,
          "user-agent": "archlang-new-guards",
        },
        body: body && JSON.stringify(body),
        signal: AbortSignal.timeout(15_000),
      });
      if (!res.ok) throw new Error(`${method} ${path}: HTTP ${res.status}`);
      return res.json();
    };
    const { done, failed } = await post(api, repo, JSON.parse(readFileSync(rest[0], "utf8")));
    console.log(done.length > 0 ? `Commented on ${done.map((n) => `#${n}`).join(", ")}.` : "Nothing to post.");
    if (failed.length > 0) console.error(`Could not comment on ${failed.map((n) => `#${n}`).join(", ")}.`);
    return failed.length > 0 ? 2 : 0;
  }
  console.error(
    "usage: node scripts/new-guards.mjs list|scan --before <sha> [--sha <sha>] [--out <file>] | post <file>",
  );
  return 2;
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
    process.exitCode = await cli(process.argv.slice(2), process.env);
  } catch (e) {
    console.error(`new-guards: ${e instanceof Error ? e.message : e}`);
    process.exitCode = 2;
  }
}
