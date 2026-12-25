/**
 * The steps one `lint()` run may spend over every storey of a plan (card RM9.151).
 *
 * Each rule that counts its work in evaluator steps holds a storey to `MAX_EVAL_STEPS` of its own,
 * which bounds a run only by storeys × rules × that. A plan of several storeys therefore also carries
 * one total ({@link PlanSteps}, made by `buildingContexts`, `./storeys.ts`), which every such rule draws on
 * in the order the run asks: storeys lowest first, rules in `LINT_RULES` order. A single-storey plan has
 * no total and is held by the storey meters alone. Past the total a rule stops as it does past its
 * storey's meter (what it had found stands) and files the `plan-budget` skip, so the coverage report
 * names the checks and the storeys left unread. Counts, never time.
 *
 * Not drawn on: the caps kept in other units, each still a storey's own (`MAX_ANNOTATION_WORK`,
 * `MAX_STAIR_WORK`, the wall-face caps), and lint's own drawing, which has whole-plan caps
 * already (`src/draw-meter.ts`).
 */

import { MAX_EVAL_STEPS, type StepSite, withStepMeter } from "../expr.js";

/**
 * The most evaluator steps one `lint()` run's rules may spend over all the storeys of a plan.
 * Calibrated at ten times the unfurnished 24-storey reference tower of 200 flats per floor
 * (`test/drawing-budget.test.ts`), rounded up to thousands, and at least a storey's meter.
 * `test/lint-plan-budget.test.ts` checks that calibration and separately checks that the
 * furnished tower fits the same total.
 */
export const MAX_LINT_PLAN_STEPS = 16_041_000;

/** What is left of {@link MAX_LINT_PLAN_STEPS} in this run; shared by every storey's context. */
export interface PlanSteps {
  left: number;
}

/** Which count stopped a rule: the storey's own meter, or the whole plan's total. */
export type StepStop = "budget" | "plan-budget";

/**
 * Run `fn` under a storey meter starting at `used` steps, or nearer its limit when `plan` has less
 * left than the storey does. `plan` pays for the work that ran, never for the charge that crossed: a rule may
 * reserve millions of steps in one charge and be refused. The analysis tally, and `spent`, count a stopped run as
 * all it had left, as every rule did before the total, so what `reroll()` charges a proof does not move.
 * Nothing is noted here: the fixture checks' steps never were ({@link meterStorey} notes). `at` is where it stopped.
 * A charge neither count has room for is the storey's (`"budget"`), as in `storeyAllowance` (`./storey-allowance.ts`).
 */
export function drawStorey<T>(
  plan: PlanSteps | undefined,
  used: number,
  fn: () => T,
): { value: T; stop?: undefined; spent: number } | { stop: StepStop; spent: number; at: StepSite } {
  const start = plan ? Math.max(used, MAX_EVAL_STEPS - plan.left) : used;
  const run = withStepMeter(start, fn);
  const spent = Math.min(run.used, MAX_EVAL_STEPS) - start;
  if (plan) plan.left -= ("signal" in run ? run.signal.before : run.used) - start;
  if ("signal" in run) {
    const stop = run.used - start + used > MAX_EVAL_STEPS ? "budget" : "plan-budget";
    return { stop, spent, at: run.signal.at };
  }
  return { value: run.value, spent };
}
