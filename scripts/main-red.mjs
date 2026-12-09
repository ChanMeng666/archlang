/**
 * Is `main` red? One answer for the merge train (`scripts/merge-train.mjs`) and the PreToolUse hook
 * (`.claude/hooks/red-main-gate.mjs`): an agent's merge never lands on a red `main` unless it declares
 * itself the fix (`--fixes-red-main` for the train, the comment token `#fixes-red-main` for `gh pr merge`).
 *
 * Red: walking `main`'s push runs of `ci.yml` newest first (by run number), the first DECISIVE run is red.
 * A first attempt still queued or in progress is passed over, and so is a `cancelled` run, so `main` stays
 * red until the fix's own run completes green. A run being RE-RUN (not completed, `run_attempt` > 1) is
 * decisive and red: its earlier attempt ended and is being repeated. A completed run is decisive: red on
 * `failure`, `startup_failure` or `timed_out`; any other conclusion is green, `success` included (a
 * records-only push, or a proven push whose legs skipped). A red run under a newer decisive green does
 * not count, unless it was re-run after that green run was created and the re-run is red or still
 * running: then it decides. A records-only push run is green only while its `before`'s run is
 * (scripts/ci-push-range.mjs reads it at the start and again at the end), so a green records-only run
 * over a red full run can arise only from such a later re-run, and this rule reads it as red; it applies
 * to any green run because the list does not say which kind a run was. Anything unreadable is
 * `red: null`, and both callers then go on (fail open) with one warning.
 */
import { spawnSync } from "node:child_process";

export const FIXES_FLAG = "--fixes-red-main";
export const FIXES_TOKEN = "#fixes-red-main";
/** The hard cap on the one `gh api` call the hook makes. */
export const GH_TIMEOUT_MS = 3000;

/** The REST path of `main`'s newest push runs of `ci.yml`, newest first. */
export const mainRunsPath = (repo) => `repos/${repo}/actions/workflows/ci.yml/runs?branch=main&event=push&per_page=10`;

/** Red conclusions. `action_required`, `stale` and `neutral` are green: none records a failed check. */
const RED = new Set(["failure", "startup_failure", "timed_out"]);

/**
 * The verdict on a list-workflow-runs response: `{ red: true|false, run, running }` (`run`: the decisive
 * run, `{ id, url, sha, state, rerun }`; `running`: how many newer first attempts have not completed), or
 * `{ red: null, why }` when the response cannot tell.
 */
export function judgeMain(response) {
  const runs = response?.workflow_runs;
  if (!Array.isArray(runs)) return { red: null, why: "the response holds no workflow_runs list" };
  const newest = runs.filter((r) => Number.isInteger(r?.run_number)).sort((a, b) => b.run_number - a.run_number);
  let running = 0;
  for (const [i, r] of newest.entries()) {
    const rerun = r.status !== "completed" && Number(r.run_attempt) > 1;
    if (r.status !== "completed" && !rerun) running++;
    if ((r.status !== "completed" && !rerun) || r.conclusion === "cancelled") continue;
    const red = rerun || RED.has(r.conclusion);
    // A green run vouches for nothing re-run after it was created (header): the newest such older
    // run, red or still re-running, decides instead.
    const later = red ? undefined : newest.slice(i + 1).find((o) => reranRedAfter(o, r));
    const d = later ?? r;
    const dRerun = d.status !== "completed";
    const state = dRerun
      ? `is ${d.status} on attempt ${d.run_attempt}, a re-run`
      : `concluded ${d.conclusion}${later ? ` on attempt ${d.run_attempt}, a re-run started after run ${r.id}` : ""}`;
    const run = { id: d.id, url: d.html_url, sha: d.head_sha, state, rerun: dRerun };
    return { red: red || later !== undefined, run, running };
  }
  return { red: null, why: `no decisive push run among the newest ${runs.length}` };
}

/**
 * Whether the older run `o` was re-run (attempt > 1) after the newer green run `g` was created, and
 * that attempt is red or not completed. An unreadable time counts as after: it cannot be shown earlier.
 */
function reranRedAfter(o, g) {
  if (!(Number(o?.run_attempt) > 1)) return false;
  const notGreen = o.status !== "completed" || RED.has(o.conclusion);
  return notGreen && !(Date.parse(o.run_started_at) < Date.parse(g.created_at));
}

/** The refusal for a red verdict; `override` is how the caller declares the fix. */
export function redMessage(v, override) {
  const newer = v.running > 0 ? ` (${v.running} newer run(s) still running; wait for them)` : "";
  // A re-run's earlier attempt is not read (no second call), so it may have been green: say only what is known.
  if (v.run.rerun)
    return (
      `main's CI is being re-run: ci.yml push run ${v.run.id} on ${String(v.run.sha).slice(0, 12)} ${v.run.state}, ` +
      `${v.run.url}${newer}. Wait for it to finish; if this merge IS the fix, declare it with ${override}`
    );
  return (
    `main is red: ci.yml push run ${v.run.id} on ${String(v.run.sha).slice(0, 12)} ${v.run.state}, ` +
    `${v.run.url}${newer}. Fix main first; a merge that IS the fix declares it with ${override}`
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
