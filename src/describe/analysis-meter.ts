/** A shared step budget for one of describe()'s opt-in facts. */
import { noteAnalysisSteps } from "../analysis-steps.js";
import { MAX_EVAL_STEPS, withStepMeter } from "../expr.js";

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
