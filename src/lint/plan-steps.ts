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

import { noteAnalysisSteps } from "../analysis-steps.js";
import { MAX_EVAL_STEPS, type StepSite, withStepMeter } from "../expr.js";
import { RING_READS_PER_STEP } from "../geometry/polygon.js";

/**
 * The most evaluator steps one `lint()` run's rules may spend over all the storeys of a plan.
 * Calibrated at ten times the unfurnished 24-storey reference tower of 200 flats per floor
 * (`test/drawing-budget.test.ts`), rounded up to thousands, and at least a storey's meter.
 * `test/lint-plan-budget.test.ts` checks that calibration and separately checks that the
 * furnished tower fits the same total.
 */
export const MAX_LINT_PLAN_STEPS = 15_547_000;

/** What is left of {@link MAX_LINT_PLAN_STEPS} in this run; shared by every storey's context. */
export interface PlanSteps {
  left: number;
}

/** Which count stopped a rule: the storey's own meter, or the whole plan's total. */
export type StepStop = "budget" | "plan-budget";

/** What {@link meterStorey} ran: the value when `fn` finished, else what stopped it, and the steps noted. */
export type StoreyRun<T> = { value: T; stop?: undefined; spent: number } | { stop: StepStop; spent: number };

/** {@link drawStorey}, its steps noted to the analysis tally. */
export function meterStorey<T>(plan: PlanSteps | undefined, used: number, fn: () => T): StoreyRun<T> {
  const run = drawStorey(plan, used, fn);
  noteAnalysisSteps(run.spent);
  return run.stop ? { stop: run.stop, spent: run.spent } : run;
}

/**
 * Run `fn` under a storey meter starting at `used` steps, or nearer its limit when `plan` has less
 * left than the storey does. `plan` pays for the work that ran, never for the charge that crossed: a rule may
 * reserve millions of steps in one charge and be refused. The analysis tally, and `spent`, count a stopped run as
 * all it had left, as every rule did before the total, so what `reroll()` charges a proof does not move.
 * Nothing is noted here: the fixture checks' steps never were ({@link meterStorey} notes). `at` is where it stopped.
 * A charge neither count has room for is the storey's (`"budget"`), as in {@link storeyAllowance}.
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

/** The steps one reported overlap costs: a diagnostic is made and kept, where a pair apart is one comparison. */
export const PAIR_WARNING_STEPS = 20;

/** The steps `reads` plain comparisons cost: 14 to a step, as the ring reads are charged. */
export const pairReads = (reads: number): number => Math.ceil(reads / RING_READS_PER_STEP);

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
