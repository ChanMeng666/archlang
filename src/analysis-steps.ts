/**
 * The steps analysis outside a resolution spends under meters of its own: room adjacency in
 * `describe()` (`meteredAdjacency`, `src/describe/adjacency.ts`) runs under a fresh step meter per
 * storey and reports what that meter counted here, as `lint()`'s `W_BOUNDARY_NO_WALL` does. The
 * room-label relocation is noted here too, in steps (`labelSteps`, `src/draw-meter.ts`): what
 * `lint()`'s own drawing counted, to its cap (`meteredScene`, `src/scene-memo.ts`), and what a
 * `compile()` drew (`src/pipeline.ts`; card RM9.152). {@link countAnalysisSteps} adds them up for a
 * caller that must know what a `describe()` costs, as `reroll()` charges each proof
 * (`src/reroll.ts`). The tally is dynamically scoped like a step meter, set only while
 * {@link countAnalysisSteps} or {@link countAnalysisWithin} runs.
 * Counts, never time.
 */

import { analysis } from "./analysis-tally.js";

/** Add a metered analysis to the current tally, if one is open. */
export function noteAnalysisSteps(steps: number): void {
  analysis.current?.note(steps);
}

/** Unwind only the scope that opened this tally. */
class AnalysisLimitSignal {
  constructor(readonly tally: object) {}
}

function start(limit?: number) {
  const t = {
    steps: 0,
    note(steps: number) {
      t.steps += steps;
      if (limit !== undefined && t.steps > limit) throw new AnalysisLimitSignal(t);
    },
  };
  analysis.current = t;
  return t;
}

/** Run `fn`, and count the analysis steps noted while it ran (an enclosing tally counts them too). */
export function countAnalysisSteps<T>(fn: () => T): { value: T; steps: number } {
  const outer = analysis.current;
  const t = start();
  try {
    return { value: fn(), steps: t.steps };
  } finally {
    analysis.current = outer;
    if (outer) outer.steps += t.steps;
  }
}

/**
 * {@link countAnalysisSteps}, stopped at the first note that takes the count past `limit`:
 * `stopped` then, with the steps noted so far, that note's included. A metered analysis notes when
 * it ends, so what runs past the limit is at most the one that crossed it (a storey's, itself under
 * the evaluator's budget) and the unmetered work before it. An outer limit is not read while `fn`
 * runs. The enclosing tally receives the steps on exit, including on interruption.
 */
export function countAnalysisWithin<T>(
  limit: number,
  fn: () => T,
): { value: T; steps: number; stopped: false } | { steps: number; stopped: true } {
  const outer = analysis.current;
  const t = start(limit);
  try {
    return { value: fn(), steps: t.steps, stopped: false };
  } catch (e) {
    if (e instanceof AnalysisLimitSignal && e.tally === t) return { steps: t.steps, stopped: true };
    throw e;
  } finally {
    analysis.current = outer;
    if (outer) outer.steps += t.steps;
  }
}
