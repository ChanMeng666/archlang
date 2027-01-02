/**
 * The step count of a whole resolution, read from the side tables. Apart from `./side-table-reads.ts`
 * because the playground's first edit loads it with the trials of spelling fixes, and none of those readers.
 */
import { stackedStepsOfIr, stepsOf } from "./side-tables.js";
import type { PlanResolution } from "./types.js";

/** The evaluation steps a whole resolution spent (every storey). Internal: for the
 *  callers that share one budget between resolutions, and the tests that pin it; not part of the public surface. */
export function evaluationSteps(res: Pick<PlanResolution, "ir" | "levels">): number {
  const top = res.levels.length > 0 ? res.levels[res.levels.length - 1]!.ir : res.ir;
  let used = stepsOf(top).used;
  // A storey left unevaluated above a crossing carries no count; the crossing storey's does.
  for (const l of res.levels) used = Math.max(used, stepsOf(l.ir).used);
  // The landings and the plan's `stacked` keeps are measured after the last storey, on the same counter.
  const first = res.levels[0]?.ir;
  if (first) used = Math.max(used, stackedStepsOfIr.get(first) ?? 0);
  return used;
}
