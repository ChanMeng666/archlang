#!/usr/bin/env node
// Did the tagged commit's own push run of ci.yml test it with every leg? Run by scripts/release-guard.sh
// (step 6). A records-only push run reports every required check green while it skips Node 18, Node 20,
// Windows, the builds, the E2E legs and the 3D package, so a green check list alone does not say the
// commit was tested everywhere. Zero dependencies; reads the REST API.
//
// Accepted iff the newest push run of ci.yml on `main` for the tagged commit completed `success` and
// EITHER (full) its latest attempt holds every job of FULL_RUN_JOBS, each concluded `success` with no
// "nothing to run on this leg" step, the PR-only jobs (PR_ONLY_JOBS) concluded `skipped`; OR (proven)
// scripts/ci-proven.mjs's own `prove()` holds for the commit: a train or release PR's full run tested its tree.
// The facts read are the run's job and step conclusions, which the runner sets: a records-only run
// fails (full) on its skipped platform shards and its leaves' "Record-only change" steps.
//   node scripts/release-ci-run.mjs   (env: GITHUB_REPOSITORY, GITHUB_SHA, GH_TOKEN or GITHUB_TOKEN;
//                                      optional GITHUB_API_URL)  exit 0 accepted, 1 refused or unreadable
import { realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { FULL_RUN_JOBS, mergeShape, NOTHING_TO_RUN_STEPS, prove, restGet } from "./ci-proven.mjs";

/** Jobs of FULL_RUN_JOBS a push run skips by design: the CHANGELOG check reads a PR's diff (ci.yml). */
export const PR_ONLY_JOBS = ["CHANGELOG under [Unreleased]"];

const SHA = /^[0-9a-f]{40}$/;
const isObj = (v) => typeof v === "object" && v !== null && !Array.isArray(v);
const message = (e) => (e instanceof Error ? e.message : String(e));
const repoOf = (r) => r?.full_name ?? (typeof r?.url === "string" ? r.url.replace(/^.*\/repos\//, "") : undefined);

/**
 * `{ ok, reason }` from a `runs/{id}/jobs?filter=latest` response of a push run: did it run every leg?
 * Each entry is that job's latest execution, so a job re-run after a flake counts by its re-run.
 */
export function fullPushRun(jobsResponse) {
  if (!isObj(jobsResponse) || !Array.isArray(jobsResponse.jobs))
    return { ok: false, reason: "unexpected jobs response" };
  const { jobs } = jobsResponse;
  if (jobsResponse.total_count !== jobs.length) return { ok: false, reason: "jobs list not on one page" };
  const byName = new Map(jobs.filter((j) => isObj(j) && typeof j.name === "string").map((j) => [j.name, j]));
  for (const name of FULL_RUN_JOBS) {
    const job = byName.get(name);
    if (!job) return { ok: false, reason: `job "${name}" is missing` };
    const want = PR_ONLY_JOBS.includes(name) ? "skipped" : "success";
    if (job.status !== "completed" || job.conclusion !== want)
      return { ok: false, reason: `job "${name}" concluded ${job.conclusion} (a full push run: ${want})` };
    if (want === "skipped") continue;
    if (!Array.isArray(job.steps)) return { ok: false, reason: `job "${name}" lists no steps` };
    const marker = job.steps.find((s) => NOTHING_TO_RUN_STEPS.includes(s?.name) && s?.conclusion !== "skipped");
    if (marker) return { ok: false, reason: `job "${name}" ran "${marker.name}": its work was skipped` };
  }
  return { ok: true, reason: "every leg ran" };
}

/**
 * The decision for the tagged commit `sha`: `{ ok, reason }`. `get(path)` returns the parsed JSON of a
 * REST GET (it may throw); `proveFn` is ci-proven's `prove`, a seam for the test.
 */
export async function tagRun(get, { repo, sha }, proveFn = prove) {
  if (!SHA.test(sha ?? "") || !/^[\w.-]+\/[\w.-]+$/.test(repo ?? ""))
    return { ok: false, reason: "missing or malformed environment" };
  const runs = await get(
    `/repos/${repo}/actions/workflows/ci.yml/runs?head_sha=${sha}&event=push&branch=main&per_page=100`,
  );
  if (!isObj(runs) || !Array.isArray(runs.workflow_runs))
    return { ok: false, reason: "unexpected workflow-runs response" };
  // The newest run must be on this page, or an older green one could stand in for it.
  if (runs.total_count !== runs.workflow_runs.length)
    return { ok: false, reason: "workflow-runs list not on one page" };
  const mine = runs.workflow_runs
    .filter(
      (r) =>
        isObj(r) &&
        r.head_sha === sha &&
        r.event === "push" &&
        r.head_branch === "main" &&
        repoOf(r.repository) === repo,
    )
    .sort((a, b) => b.id - a.id);
  const run = mine[0];
  if (!run) return { ok: false, reason: `no push run of ci.yml on main for ${sha}` };
  const at = run.html_url ?? `run ${run.id}`;
  if (run.status !== "completed" || run.conclusion !== "success")
    return { ok: false, reason: `its newest push run ${at} is ${run.status}/${run.conclusion}` };
  const full = fullPushRun(await get(`/repos/${repo}/actions/runs/${run.id}/jobs?filter=latest&per_page=100`));
  if (full.ok) return { ok: true, reason: `push run ${at}: ${full.reason}` };
  // Not full: accepted only if the push run was a proven one. `before` is the commit's first parent,
  // which is what a proven push's `before` must be (ci-proven condition a).
  const shape = mergeShape(await get(`/repos/${repo}/git/commits/${sha}`), sha);
  const proof = shape.ok
    ? await proveFn(get, { repo, sha, runId: run.id, before: shape.p1 })
    : { proven: false, reason: shape.reason };
  if (proof.proven) return { ok: true, reason: `push run ${at} is proven by ${proof.proof}` };
  return {
    ok: false,
    reason: `push run ${at} did not run every leg (${full.reason}) and is not proven (${proof.reason})`,
  };
}

/** Decide and print; never throws. Returns the exit code. */
export async function main(env, makeGet = restGet) {
  let v;
  try {
    const token = env.GH_TOKEN || env.GITHUB_TOKEN;
    if (!token) v = { ok: false, reason: "no GH_TOKEN or GITHUB_TOKEN" };
    else
      v = await tagRun(makeGet(env.GITHUB_API_URL || "https://api.github.com", token), {
        repo: env.GITHUB_REPOSITORY,
        sha: env.GITHUB_SHA,
      });
  } catch (e) {
    v = { ok: false, reason: `error: ${message(e)}` };
  }
  if (v.ok) console.log(`release guard: ${v.reason}.`);
  else
    console.log(
      `::error::release guard: the tagged commit's CI push run is not a full or proven run: ${v.reason}. ` +
        "Tag a commit whose push run ran every leg (a records-only push run skips the platform legs).",
    );
  return v.ok ? 0 : 1;
}

// Compare real paths: started through a junction or symlink, argv[1] keeps the link path.
const isEntry = (() => {
  try {
    return realpathSync(fileURLToPath(import.meta.url)) === realpathSync(process.argv[1] ?? "");
  } catch {
    return false;
  }
})();
if (isEntry) process.exitCode = await main(process.env);
