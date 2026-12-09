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
//      for the records: the code it carries is the code `before`'s green run tested (full, proven,
//      or itself records-only over a `before` that was green while it ran). Without this, a docs push on top of a red
//      `before` would report green, close the main-red issue and deploy. Only the direct `before`'s
//      run is read, never the chain of records runs behind it back to the last full run.
// Anything else, including any API error, timeout or unexpected shape, is "not usable": the push then
// runs in full, exactly as before. It always exits 0.
//   node scripts/ci-push-range.mjs   (env: GITHUB_EVENT_NAME, GITHUB_REF, GITHUB_REPOSITORY, GITHUB_SHA,
//                                     GITHUB_TOKEN, PUSH_BEFORE, PUSH_FORCED; optional GITHUB_API_URL,
//                                     GITHUB_OUTPUT, GITHUB_STEP_SUMMARY)
//
// At the end of a records-only run, condition d once more, failing CLOSED (`recheckMain` says why).
// It reads the direct `before`'s run only: a full run re-run to red after a records run leaned on it
// is seen by that re-run's own red result and by nightly's `full-matrix`, not by later records runs.
//   node scripts/ci-push-range.mjs --recheck   (env: GITHUB_REPOSITORY, GITHUB_TOKEN, PUSH_BEFORE;
//                                     optional GITHUB_API_URL, GITHUB_STEP_SUMMARY) exit 0 green, 1 not
import { appendFileSync, realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { isAncestor, restGet } from "./ci-proven.mjs";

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
  if (mine.length === 0) return { ok: false, reason: `no push run of this workflow on main for ${before}` };
  const red = mine.find((r) => r.status !== "completed" || r.conclusion !== "success");
  if (red)
    return {
      ok: false,
      reason: `the push run ${red.id} for ${before} is ${red.status}/${red.conclusion} (attempt ${red.run_attempt ?? "?"})`,
      run: red,
    };
  return { ok: true, reason: `the push run for ${before} is green` };
}

/**
 * The end-of-run re-read (`--recheck`), run by ci.yml's `Node 22` aggregator once a records-only
 * push run's work is done: condition d again, over the newest attempt of the direct `before`'s run
 * (the list-runs API returns each run as its latest attempt), so a re-run of that run, still in
 * progress or red, is not green. Runs further back are not read. Returns `{ ok, reason, run? }`; `run` is set when a run is read
 * and not green.
 */
export async function recheck(get, { repo, before }) {
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo ?? "") || !SHA.test(before ?? "") || before === ZERO)
    return { ok: false, reason: "missing or malformed run environment" };
  return greenBefore(
    await get(`/repos/${repo}/actions/workflows/ci.yml/runs?head_sha=${before}&event=push&branch=main&per_page=100`),
    { repo, before },
  );
}

/**
 * `--recheck`: print the verdict and return the exit code, 0 only when `before`'s run is still green.
 * The start (`main`) fails OPEN because doubt there still runs every leg; this read comes after the
 * platform legs were skipped on `before`'s word, so doubt can only fail CLOSED.
 */
export async function recheckMain(env, makeGet = restGet, timeoutMs = 60_000) {
  let verdict;
  try {
    if (!env.GITHUB_TOKEN) verdict = { ok: false, reason: "no GITHUB_TOKEN" };
    else {
      const get = makeGet(env.GITHUB_API_URL || "https://api.github.com", env.GITHUB_TOKEN);
      const failed = (reason) => ({ ok: false, reason });
      verdict = await bounded(
        recheck(get, { repo: env.GITHUB_REPOSITORY, before: env.PUSH_BEFORE }),
        timeoutMs,
        failed,
      );
    }
  } catch (e) {
    verdict = { ok: false, reason: `error: ${message(e)}` };
  }
  const before = env.PUSH_BEFORE || "absent";
  let line;
  if (verdict.ok) line = `before (${before}) is still green at the end of this records-only run: ${verdict.reason}.`;
  else if (verdict.run)
    line =
      `::error::before's push run ${verdict.run.html_url ?? verdict.run.id} is no longer green ` +
      `(${verdict.reason}). This records-only run skipped Node 18, Node 20 and Windows on that run's word, ` +
      "so it fails; re-run it once that run is green again.";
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
 * pure. Returns `{ range, reason }`.
 */
export async function pushRange(get, { repo, sha, before, forced }) {
  if (!SHA.test(sha ?? "") || !/^[\w.-]+\/[\w.-]+$/.test(repo ?? "")) return no("missing or malformed run environment");
  if (!SHA.test(before ?? "") || before === ZERO) return no(`no usable before (${before || "absent"})`);
  if (before === sha) return no("before is the pushed commit");
  if (forced !== "false") return no(`a forced push (forced: ${forced || "absent"})`);
  const compare = await get(`/repos/${repo}/compare/${before}...${sha}?per_page=1`);
  if (!isAncestor(compare, before)) return no("before is not an ancestor of the pushed commit");
  if (!Array.isArray(compare.files) || compare.files.length === 0) return no("the push changed no file");
  const green = greenBefore(
    await get(`/repos/${repo}/actions/workflows/ci.yml/runs?head_sha=${before}&event=push&branch=main&per_page=100`),
    { repo, before },
  );
  if (!green.ok) return no(green.reason);
  return { range: true, reason: `${before}..${sha}; ${green.reason}` };
}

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

/** Decide, print and write the step output; never throws. `makeGet` and `timeoutMs` are the test's seams. */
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
    // Written last, once: a failure before this line leaves the output unset (not usable).
    if (env.GITHUB_OUTPUT) appendFileSync(env.GITHUB_OUTPUT, `range=${verdict.range}\n`);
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
