/**
 * Is `main` red? One answer for the merge train (`scripts/merge-train.mjs`) and the PreToolUse hook
 * (`.claude/hooks/red-main-gate.mjs`): an agent's merge never lands on a red `main` unless it declares
 * itself the fix (`--fixes-red-main` for the train, the comment token `#fixes-red-main` for `gh pr merge`).
 *
 * Red: the newest COMPLETED push run of `ci.yml` on `main` (by run number) concluded `failure`. A run
 * still queued or in progress is passed over, so `main` stays red until the fix's own run completes
 * green. Any other conclusion is not red: `success` (a records-only push, or a proven push whose legs
 * skipped, concludes it too), `cancelled`, `skipped`. A red run under a newer completed one does not count.
 * Anything unreadable is `red: null`, and both callers then go on (fail open) with one warning line.
 */
import { spawnSync } from "node:child_process";

export const FIXES_FLAG = "--fixes-red-main";
export const FIXES_TOKEN = "#fixes-red-main";
/** The hard cap on the one `gh api` call the hook makes. */
export const GH_TIMEOUT_MS = 3000;

/** The REST path of `main`'s newest push runs of `ci.yml`, newest first. */
export const mainRunsPath = (repo) => `repos/${repo}/actions/workflows/ci.yml/runs?branch=main&event=push&per_page=10`;

/**
 * The verdict on a list-workflow-runs response: `{ red: true|false, run, running }` (`run`: the newest
 * completed run, `{ id, url, sha, conclusion }`; `running`: how many newer runs have not completed), or
 * `{ red: null, why }` when the response cannot tell.
 */
export function judgeMain(response) {
  const runs = response?.workflow_runs;
  if (!Array.isArray(runs)) return { red: null, why: "the response holds no workflow_runs list" };
  const numbered = runs.filter((r) => Number.isInteger(r?.run_number));
  const done = numbered.filter((r) => r.status === "completed").sort((a, b) => b.run_number - a.run_number);
  const top = done[0];
  if (!top) return { red: null, why: `no completed push run among the newest ${runs.length}` };
  const run = { id: top.id, url: top.html_url, sha: top.head_sha, conclusion: top.conclusion };
  const running = numbered.filter((r) => r.status !== "completed" && r.run_number > top.run_number).length;
  return { red: top.conclusion === "failure", run, running };
}

/** The refusal for a red verdict; `override` is how the caller declares the fix. */
export function redMessage(v, override) {
  const newer = v.running > 0 ? ` (${v.running} newer run(s) still running; wait for them)` : "";
  return (
    `main is red: the newest completed ci.yml push run ${v.run.id} on ${String(v.run.sha).slice(0, 12)} ` +
    `concluded failure, ${v.run.url}${newer}. Fix main first; a merge that IS the fix declares it with ${override}`
  );
}

/**
 * `judgeMain` over `gh api <mainRunsPath>`, bounded by `timeoutMs`. Never throws: no `gh`, no auth, a
 * rate limit, a timeout or output that is not JSON is `{ red: null, why }`. `spawn` replaces `spawnSync`
 * in tests.
 */
export function readMainState(repo, { cwd, timeoutMs = GH_TIMEOUT_MS, spawn = spawnSync } = {}) {
  let r;
  try {
    r = spawn("gh", ["api", mainRunsPath(repo)], {
      cwd,
      timeout: timeoutMs,
      encoding: "utf8",
      maxBuffer: 1 << 24,
      windowsHide: true,
    });
  } catch (e) {
    return { red: null, why: `gh: ${e?.message ?? e}` };
  }
  if (r?.error) {
    const why = r.error.code === "ETIMEDOUT" ? `gh gave no answer within ${timeoutMs} ms` : `gh: ${r.error.message}`;
    return { red: null, why };
  }
  if (r?.status !== 0) {
    const line =
      String(r?.stderr ?? "")
        .trim()
        .split(/\r?\n/)[0] ?? "";
    return { red: null, why: `gh exited ${r?.status}${line ? `: ${line.slice(0, 160)}` : ""}` };
  }
  try {
    return judgeMain(JSON.parse(String(r.stdout)));
  } catch {
    return { red: null, why: "gh printed no JSON" };
  }
}
