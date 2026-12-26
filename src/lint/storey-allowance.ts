/**
 * A storey's steps for a rule that adds the cost of a piece of work up before it starts it (`./plan-steps.ts` holds the totals).
 * Apart because the playground's compiler chunk takes whole files (`src/compile-path.ts`), and no drawing reads this.
 */
import { MAX_EVAL_STEPS } from "../expr.js";
import type { PlanSteps, StepStop } from "./plan-steps.js";

/** A storey's allowance for a rule that adds a piece of work's cost up before it starts it. */
export interface StoreyAllowance {
  /** Take `units` off the storey's allowance and the plan's total; false, taking nothing, when either is short. */
  take(units: number): boolean;
  /** Which counts refused a piece so far. */
  readonly refused: ReadonlySet<StepStop>;
  /** Which count refused the last piece it refused. */
  readonly stop?: StepStop;
}

export function storeyAllowance(plan: PlanSteps | undefined): StoreyAllowance {
  let left = MAX_EVAL_STEPS;
  const refused = new Set<StepStop>();
  let stop: StepStop | undefined;
  return {
    refused,
    get stop() {
      return stop;
    },
    take(units) {
      if (units > left) stop = "budget";
      else if (plan && units > plan.left) stop = "plan-budget";
      else {
        left -= units;
        if (plan) plan.left -= units;
        return true;
      }
      refused.add(stop);
      return false;
    },
  };
}

/**
 * The steps a rule that compares a storey's furniture pair by pair, or piece by wall, spends before
 * {@link pairAllowance} asks the storey or the plan for any. So the pairs of an ordinary storey are
 * judged even after the storeys below spent the plan's total, as they were before those pairs were counted.
 */
export const FREE_PAIR_STEPS = 1000;

/**
 * {@link storeyAllowance} for the pair-by-pair loops of the furniture rules (card RM9.470), past the first
 * `free` steps ({@link FREE_PAIR_STEPS}). A rule stops at the first refusal, keeps what it found and files
 * `furniture-budget`, or `plan-budget` when the plan's total was short. `past` is the allowance the rest is
 * taken from: a rule that already holds one of the storey passes it, so the two share one storey's steps.
 */
export function pairAllowance(
  plan: PlanSteps | undefined,
  free = FREE_PAIR_STEPS,
  past: StoreyAllowance = storeyAllowance(plan),
): StoreyAllowance {
  return {
    refused: past.refused,
    get stop() {
      return past.stop;
    },
    take(units) {
      const own = Math.min(free, units);
      if (units > own && !past.take(units - own)) return false;
      free -= own;
      return true;
    },
  };
}
