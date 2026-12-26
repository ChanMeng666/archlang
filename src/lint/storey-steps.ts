/**
 * The step meters of the lint rules that count a storey's work in one run (`plan-steps.ts` holds the totals).
 * Apart because the playground takes whole files (`src/compile-path.ts`, `src/describe-path.ts`), and no first render reads this.
 */
import { noteAnalysisSteps } from "../analysis-steps.js";
import { RING_READS_PER_STEP } from "../geometry/polygon.js";
import { type PlanSteps, type StepStop, drawStorey } from "./plan-steps.js";
import type { StoreyAllowance } from "./storey-allowance.js";

/** What {@link meterStorey} ran: the value when `fn` finished, else what stopped it, and the steps noted. */
export type StoreyRun<T> = { value: T; stop?: undefined; spent: number } | { stop: StepStop; spent: number };

/** {@link drawStorey}, its steps noted to the analysis tally. */
export function meterStorey<T>(plan: PlanSteps | undefined, used: number, fn: () => T): StoreyRun<T> {
  const run = drawStorey(plan, used, fn);
  noteAnalysisSteps(run.spent);
  return run.stop ? { stop: run.stop, spent: run.spent } : run;
}

/**
 * Run `fn`, whose `pay` takes reads off `allowance` before the work they count (`RING_READS_PER_STEP` to a step;
 * a part of a step is carried to the next payment). The first payment refused ends `fn` there: the answer is then
 * which count refused it, else `undefined`. What `fn` had put where its caller sees it stands.
 */
export function payReads(allowance: StoreyAllowance, fn: (pay: (reads: number) => void) => void): StepStop | undefined {
  const refused = {};
  let owed = 0;
  try {
    fn((reads) => {
      owed += reads;
      const steps = Math.floor(owed / RING_READS_PER_STEP);
      if (steps === 0) return;
      if (!allowance.take(steps)) throw refused;
      owed -= steps * RING_READS_PER_STEP;
    });
    return undefined;
  } catch (e) {
    if (e !== refused) throw e;
    return allowance.stop;
  }
}
