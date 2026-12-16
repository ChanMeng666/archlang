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

let tally: { steps: number } | undefined;

/** Add `steps` a metered analysis spent to the running tally, if one is open. */
export function noteAnalysisSteps(steps: number): void {
  if (tally) tally.steps += steps;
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
