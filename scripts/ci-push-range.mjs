#!/usr/bin/env node
// May this push to `main` be classified by the paths it changed? Run by ci.yml's `changes` job on a
// push to `refs/heads/main` only. When it says `range=true`, the job runs the PR path's own
// `dorny/paths-filter` step over `before..sha`, and a push that changed only records then runs Node 22
// in full and skips the other legs (ci.yml header). Zero dependencies; reads the REST API.
//
// A usable range iff ALL hold, for the push from `before` to `sha`:
//   a. `before` is a full, non-zero SHA other than `sha` (a new branch or a missing field is not);
//   b. the push was not forced (the event's `forced` is the string "false");
//   c. `before` is a strict ancestor of `sha` (compare API: `ahead`, `behind_by` 0, merge base
//      `before`) and the comparison changed at least one file;
//   d. this workflow has at least one push run on `main` for `before`, and every one of them
//      completed with `success`. A records-only push changes no code, so its short run vouches only
//      for the records: the code it carries is the code the last full run tested. Without this, a docs push on
//      top of a red `before` would report green, close the main-red issue and deploy;
//   e. when `before`'s run is itself records-only, condition d holds for each push run behind it on the
//      first-parent line, back to the nearest full or proven one (the anchor), newest attempts (card TR26):
//      an anchor re-run to red stops every records run that leans on it. A commit with no push run is
//      inside a multi-commit push and is passed over. More than MAX_CHAIN commits: not usable, so the
//      push runs in full and is the next anchor.
// Anything else, including any API error, timeout or unexpected shape, is "not usable": the push then
// runs in full, exactly as before. It always exits 0.
//   node scripts/ci-push-range.mjs   (env: GITHUB_EVENT_NAME, GITHUB_REF, GITHUB_REPOSITORY, GITHUB_SHA,
//                                     GITHUB_TOKEN, PUSH_BEFORE, PUSH_FORCED; optional GITHUB_API_URL,
//                                     GITHUB_OUTPUT, GITHUB_STEP_SUMMARY)
//
// At the end of a records-only run, conditions d and e once more, failing CLOSED (`recheckMain` says why),
// and the walk must end at the anchor the start wrote to its `anchor` output, or at a newer full run.
//   node scripts/ci-push-range.mjs --recheck   (env: GITHUB_REPOSITORY, GITHUB_TOKEN, PUSH_BEFORE, PUSH_ANCHOR;
//                                     optional GITHUB_API_URL, GITHUB_STEP_SUMMARY) exit 0 green, 1 not
import { appendFileSync, realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { isAncestor, restGet } from "./ci-proven.mjs";

/** The most commits the walk back to the anchor reads, `before` included; each costs up to three requests. */
export const MAX_CHAIN = 20;

/**
 * The end-of-run read's whole time, retries included: with one last request (15 s) still in flight it ends inside
 * the step's two minutes (ci.yml), so the log says why it failed.
 */
export const RECHECK_MS = 95_000;

/** The job and the step of it that only a records-only push run runs (ci.yml; main-red.yml reads the same two). */
export const RECORDS_JOB = "Node 22";
export const RECORDS_STEP = "Is before's push run still green?";

const SHA = /^[0-9a-f]{40}$/;
const ZERO = "0".repeat(40);
const isObj = (v) => typeof v === "object" && v !== null && !Array.isArray(v);
const no = (reason) => ({ range: false, reason });
const message = (e) => (e instanceof Error ? e.message : String(e));
const repoOf = (r) => r?.full_name ?? (typeof r?.url === "string" ? r.url.replace(/^.*\/repos\//, "") : undefined);

/** Condition d, from a `workflows/ci.yml/runs?head_sha=<before>&event=push&branch=main` response. */
export function greenBefore(runsResponse, { repo, before }) {
  if (!isObj(runsResponse) || !Array.isArray(runsResponse.workflow_runs))
    return { ok: false, reason: "unexpected workflow-runs response" };
  const all = runsResponse.workflow_runs;
  if (runsResponse.total_count !== all.length) return { ok: false, reason: "workflow-runs list not on one page" };
  const mine = all.filter(
    (r) =>
      isObj(r) &&
      r.head_sha === before &&
      r.event === "push" &&
      r.head_branch === "main" &&
      repoOf(r.repository) === repo,
  );
  if (mine.length === 0)
    return { ok: false, none: all.length === 0, reason: `no push run of this workflow on main for ${before}` };
  const red = mine.find((r) => r.status !== "completed" || r.conclusion !== "success");
  if (red)
    return {
      ok: false,
      reason: `the push run ${red.id} for ${before} is ${red.status}/${red.conclusion} (attempt ${red.run_attempt ?? "?"})`,
      run: red,
    };
  return { ok: true, reason: `the push run for ${before} is green`, runs: mine };
}

/** Was this green push run records-only? `undefined` when its jobs do not say (`runs/{id}/jobs?filter=latest`). */
export function recordsOnly(jobsResponse) {
  if (!isObj(jobsResponse) || !Array.isArray(jobsResponse.jobs)) return undefined;
  if (jobsResponse.total_count !== jobsResponse.jobs.length) return undefined;
  const job = jobsResponse.jobs.find((j) => j?.name === RECORDS_JOB);
  const step = Array.isArray(job?.steps) ? job.steps.find((s) => s?.name === RECORDS_STEP) : undefined;
  return step?.conclusion === "success" ? true : step?.conclusion === "skipped" ? false : undefined;
}

/**
 * Conditions d and e: walk `main`'s first-parent line from `before` to the anchor, the nearest push run
 * that was full or proven. Every push run on the way must be green. `{ ok, reason, run?, sha?, anchor?, whole? }`:
 * `run` is set, with its commit in `sha`, when a run is read and not green; `anchor`, `<run id>:<run number>`, when
 * all are; `whole` when only a new start can settle it, as the answer itself lacks a run or its kind.
 */
export async function greenChain(get, { repo, before }) {
  let sha = before;
  for (let n = 0; n < MAX_CHAIN; n++) {
    const green = greenBefore(
      await get(`/repos/${repo}/actions/workflows/ci.yml/runs?head_sha=${sha}&event=push&branch=main&per_page=100`),
      { repo, before: sha },
    );
    if (!green.ok && (sha === before || !green.none)) return { ...green, whole: green.none !== undefined, sha };
    if (green.ok) {
      const kinds = [];
      for (const r of green.runs)
        kinds.push(recordsOnly(await get(`/repos/${repo}/actions/runs/${r.id}/jobs?filter=latest&per_page=100`)));
      if (kinds.includes(undefined))
        return { ok: false, reason: `cannot tell whether the push run for ${sha} was records-only`, whole: true, sha };
      if (kinds.includes(false)) {
        const full = green.runs.filter((_, i) => kinds[i] === false).sort((a, b) => b.run_number - a.run_number)[0];
        if (!Number.isSafeInteger(full.id) || !Number.isSafeInteger(full.run_number))
          return { ok: false, reason: `the push run for ${sha} has no id or number`, sha };
        return {
          ok: true,
          anchor: `${full.id}:${full.run_number}`,
          reason: sha === before ? green.reason : `${green.reason}, and so is every records run from it to ${before}`,
        };
      }
    }
    const commit = await get(`/repos/${repo}/git/commits/${sha}`);
    const parent = commit?.sha === sha ? commit.parents?.[0]?.sha : undefined;
    if (!SHA.test(parent ?? "")) return { ok: false, reason: `cannot read the first parent of ${sha}`, sha };
    sha = parent;
  }
  return { ok: false, reason: `no full run among the ${MAX_CHAIN} commits up to ${before}`, whole: true };
}

/**
 * The end-of-run re-read (`--recheck`), run by ci.yml's `Node 22` aggregator once a records-only
 * push run's work is done: conditions d and e again, over newest attempts (the list-runs
 * API returns each run as its latest attempt), so a re-run of `before`'s run or of the anchor, still in
 * progress or red, is not green. `anchor` is the start's: an older one now means that a run was deleted, or its
 * list came back empty, and the walk went past it. Only `run_number` orders pushes. Returns what `greenChain` does.
 */
export async function recheck(get, { repo, before, anchor }) {
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo ?? "") || !SHA.test(before ?? "") || before === ZERO)
    return { ok: false, reason: "missing or malformed run environment" };
  const [, id, number] = /^(\d+):(\d+)$/.exec(anchor ?? "") ?? [];
  if (id === undefined) return { ok: false, reason: "the start of this run named no anchor", whole: true };
  const green = await greenChain(get, { repo, before });
  if (!green.ok || green.anchor === anchor || Number(green.anchor.split(":")[1]) > Number(number)) return green;
  const reason = `the last full run is now ${green.anchor.split(":")[0]}, not ${id} as at the start`;
  return { ok: false, reason, whole: true };
}

/** A 5xx answer, a timeout of the whole request or of its connection, a reset connection, or a resolver that says "again". */
const transient = (e) =>
  (e?.status >= 500 && e.status < 600) ||
  e?.name === "TimeoutError" ||
  /TIMEDOUT|TIMEOUT|^(?:ECONNRESET|EAI_AGAIN)$/.test(e?.cause?.code ?? "");

/** `get`, tried twice more on a `transient` failure, like main-red.yml's `read`; `stopped()` ends the tries. */
const retrying = (get, wait, stopped) => async (path) => {
  for (let attempt = 1; ; attempt++) {
    if (stopped()) throw new Error("timed out");
    try {
      return await get(path);
    } catch (e) {
      if (attempt >= 3 || !transient(e)) throw e;
      await wait(attempt * 2000);
    }
  }
};

/**
 * `--recheck`: print the verdict and return the exit code, 0 only when `before`'s run and those behind it, back to the anchor, are still green.
 * The start (`main`) fails OPEN because doubt there still runs every leg; this read comes after the
 * platform legs were skipped on their word, so doubt can only fail CLOSED.
 */
export async function recheckMain(env, makeGet = restGet, timeoutMs = RECHECK_MS, wait = pause) {
  let verdict;
  let over = false;
  try {
    if (!env.GITHUB_TOKEN) verdict = { ok: false, reason: "no GITHUB_TOKEN" };
    else {
      const once = makeGet(env.GITHUB_API_URL || "https://api.github.com", env.GITHUB_TOKEN);
      const get = retrying(once, wait, () => over);
      const failed = (reason) => ({ ok: false, reason });
      verdict = await bounded(
        recheck(get, { repo: env.GITHUB_REPOSITORY, before: env.PUSH_BEFORE, anchor: env.PUSH_ANCHOR }),
        timeoutMs,
        failed,
      );
    }
  } catch (e) {
    verdict = { ok: false, reason: `error: ${message(e)}` };
  }
  over = true;
  const before = env.PUSH_BEFORE || "absent";
  let line;
  if (verdict.ok) line = `before (${before}) is still green at the end of this records-only run: ${verdict.reason}.`;
  else if (verdict.run)
    line =
      `::error::${verdict.sha === env.PUSH_BEFORE ? "before's push run" : "An earlier push run that before leans on,"} ${verdict.run.html_url ?? verdict.run.id} is no longer green ` +
      `(${verdict.reason}). This records-only run skipped Node 18, Node 20 and Windows on that run's word, ` +
      "so it fails; re-run it once that run is green again.";
  else if (verdict.whole)
    line =
      `::error::Cannot tell which full run before (${before}) leans on: ${verdict.reason}. ` +
      "Re-run the whole run (all jobs), not only this job: its start then decides again which legs to run.";
  else
    line =
      `::error::Cannot read the push run of before (${before}): ${verdict.reason}. ` +
      "Re-run this job when GitHub answers.";
  console.log(line);
  try {
    if (env.GITHUB_STEP_SUMMARY) appendFileSync(env.GITHUB_STEP_SUMMARY, `${line.replace(/^::error::/, "")}\n`);
  } catch (e) {
    console.log(`::warning::ci-push-range could not write its summary: ${message(e)}`);
  }
  return verdict.ok ? 0 : 1;
}

/**
 * The decision. `get(path)` returns the parsed JSON of a REST GET (it may throw); everything else is
 * pure. Returns `{ range, reason, anchor? }`.
 */
export async function pushRange(get, { repo, sha, before, forced }) {
  if (!SHA.test(sha ?? "") || !/^[\w.-]+\/[\w.-]+$/.test(repo ?? "")) return no("missing or malformed run environment");
  if (!SHA.test(before ?? "") || before === ZERO) return no(`no usable before (${before || "absent"})`);
  if (before === sha) return no("before is the pushed commit");
  if (forced !== "false") return no(`a forced push (forced: ${forced || "absent"})`);
  const compare = await get(`/repos/${repo}/compare/${before}...${sha}?per_page=1`);
  if (!isAncestor(compare, before)) return no("before is not an ancestor of the pushed commit");
  if (!Array.isArray(compare.files) || compare.files.length === 0) return no("the push changed no file");
  const green = await greenChain(get, { repo, before });
  if (!green.ok) return no(green.reason);
  return { range: true, anchor: green.anchor, reason: `${before}..${sha}; ${green.reason}` };
}

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** `promise`, or `fail("timed out")` after `ms`; a rejection is `fail` too ("not usable" by default). */
async function bounded(promise, ms, fail = no) {
  let timer;
  const deadline = new Promise((resolve) => {
    timer = setTimeout(() => resolve(fail("timed out")), ms);
  });
  try {
    return await Promise.race([promise.catch((e) => fail(`error: ${message(e)}`)), deadline]);
  } finally {
    clearTimeout(timer);
  }
}

/** Decide, print and write the step outputs (`range`, and `anchor` with a usable one); never throws. `makeGet` and `timeoutMs` are the test's seams. */
export async function main(env, makeGet = restGet, timeoutMs = 60_000) {
  let verdict;
  try {
    if (env.GITHUB_EVENT_NAME !== "push" || env.GITHUB_REF !== "refs/heads/main") verdict = no("not a push to main");
    else if (!env.GITHUB_TOKEN) verdict = no("no GITHUB_TOKEN");
    else {
      const get = makeGet(env.GITHUB_API_URL || "https://api.github.com", env.GITHUB_TOKEN);
      const args = {
        repo: env.GITHUB_REPOSITORY,
        sha: env.GITHUB_SHA,
        before: env.PUSH_BEFORE,
        forced: env.PUSH_FORCED,
      };
      verdict = await bounded(pushRange(get, args), timeoutMs);
    }
  } catch (e) {
    verdict = no(`error: ${message(e)}`);
  }
  const line = verdict.range
    ? `Push range usable (${verdict.reason}): its changed paths are classified as a PR's are.`
    : `Push range not usable (${verdict.reason}): every leg runs in full.`;
  console.log(line);
  try {
    if (env.GITHUB_STEP_SUMMARY) appendFileSync(env.GITHUB_STEP_SUMMARY, `${line}\n`);
    // Written last, once: a failure before this line leaves the outputs unset (not usable).
    if (env.GITHUB_OUTPUT)
      appendFileSync(env.GITHUB_OUTPUT, `range=${verdict.range}\n${verdict.range ? `anchor=${verdict.anchor}\n` : ""}`);
  } catch (e) {
    console.log(`::warning::ci-push-range could not write its output: ${message(e)}`);
  }
  return verdict;
}

// Compare real paths: started through a junction or symlink, argv[1] keeps the link path.
const isEntry = (() => {
  try {
    return realpathSync(fileURLToPath(import.meta.url)) === realpathSync(process.argv[1] ?? "");
  } catch {
    return false;
  }
})();
if (isEntry) {
  if (process.argv.includes("--recheck")) process.exitCode = await recheckMain(process.env);
  else await main(process.env);
}
