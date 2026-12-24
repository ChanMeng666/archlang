/**
 * The steps analysis outside a resolution spends under meters of its own: room adjacency in
 * `describe()` (`meteredAdjacency`, `src/describe/adjacency.ts`) runs under a fresh step meter per
 * storey and reports what that meter counted here, as `lint()`'s `W_BOUNDARY_NO_WALL` does. The
 * room-label relocation is noted here too, in steps (`labelSteps`, `src/draw-meter.ts`): what
 * `lint()`'s own drawing counted, to its cap (`meteredScene`, `src/scene-memo.ts`), and what a
 * `compile()` drew (`src/pipeline.ts`; card RM9.152). {@link countAnalysisSteps} adds them up for a
 * caller that must know what a `describe()` costs, as `reroll()` charges each proof
 * (`src/reroll.ts`). The tally is dynamically scoped like a step meter, set only while
 * {@link countAnalysisSteps} runs, so nothing is counted otherwise and no output ever reads it.
 * Counts, never time.
 */

import { MAX_EVAL_STEPS, withStepMeter } from "./expr.js";

/**
 * One opt-in analysis over a whole plan. A storey starts where the previous
 * storey finished. After a refusal, omit the rest without re-entering the
 * reader or counting the remaining allowance a second time.
 */
export function analysisMeter(used = 0) {
  let stopped = false;
  return <T>(read: () => T): { value: T } | { omitted: "budget" } => {
    if (stopped) return { omitted: "budget" };
    const run = withStepMeter(used, read);
    noteAnalysisSteps(Math.min(MAX_EVAL_STEPS, run.used) - used);
    if ("signal" in run) {
      stopped = true;
      return { omitted: "budget" };
    }
    used = run.used;
    return { value: run.value };
  };
}

let tally: { steps: number; limit?: number } | undefined;

/** Unwinds {@link countAnalysisWithin}'s `fn` once its tally is past the limit; caught there, by
 *  identity of the tally, so no caller ever sees it. */
class AnalysisLimitSignal {
  constructor(readonly tally: object) {}
}

/** Add `steps` a metered analysis spent to the running tally, if one is open. */
export function noteAnalysisSteps(steps: number): void {
  if (!tally) return;
  tally.steps += steps;
  if (tally.limit !== undefined && tally.steps > tally.limit) throw new AnalysisLimitSignal(tally);
}

/** Run `fn`, and count the analysis steps noted while it ran (an enclosing tally counts them too). */
export function countAnalysisSteps<T>(fn: () => T): { value: T; steps: number } {
  const outer = tally;
  const t = { steps: 0 };
  tally = t;
  try {
    return { value: fn(), steps: t.steps };
  } finally {
    tally = outer;
    if (outer) outer.steps += t.steps;
  }
}

/**
 * {@link countAnalysisSteps}, stopped at the first note that takes the count past `limit`:
 * `stopped` then, with the steps noted so far, that note's included. A metered analysis notes when
 * it ends, so what runs past the limit is at most the one that crossed it (a storey's, itself under
 * the evaluator's budget) and the unmetered work before it. An outer limit is not read while `fn`
 * runs: the one caller, `reroll()`'s baseline, nests none.
 */
export function countAnalysisWithin<T>(
  limit: number,
  fn: () => T,
): { value: T; steps: number; stopped: false } | { steps: number; stopped: true } {
  const outer = tally;
  const t = { steps: 0, limit };
  tally = t;
  try {
    return { value: fn(), steps: t.steps, stopped: false };
  } catch (e) {
    if (e instanceof AnalysisLimitSignal && e.tally === t) return { steps: t.steps, stopped: true };
    throw e;
  } finally {
    tally = outer;
    if (outer) outer.steps += t.steps;
  }
}
