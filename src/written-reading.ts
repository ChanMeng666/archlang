/**
 * A plan written in feet and inches, resolved again where its rounded lengths mislead (RM9.839, RM9.945):
 * `src/analyze/written-contacts.ts` compares the readings, and this runs them. `compile()` and every
 * analysis come through here, so what is drawn and what is described read one answer.
 *
 * Only a plan with an imperial literal runs any of it: the playground loads this file and `written-contacts.ts` with
 * the opening reader, and puts forwarders in their place (`src/opening-measure.ts`,
 * `playground/src/opening-reader.ts`). So export only functions, and call none of them for another plan.
 */
import type { PlanNode } from "./ast.js";
import { noteAnalysisSteps } from "./analysis-steps.js";
import { type Twin, readingOf, worldOver, writtenRooms } from "./analyze/written-contacts.js";
import { type Choices, MAX_EVAL_STEPS, StepLimitSignal, withChoices, withStepMeter } from "./expr.js";
import { evaluationSteps, withoutSteps } from "./ir/evaluation-steps.js";
import type { PlanResolution } from "./ir.js";
import type { World } from "./world.js";
import { answerWritten, comparable, isError, startingAt, type WrittenRooms } from "./written-faces.js";
import type { ResolvedBy } from "./written-resolve.js";

interface Reading {
  rooms?: WrittenRooms;
  /** The steps every resolution and comparison spent; noted again each time the answer is read. */
  steps: number;
  /** Where the one budget stood once the answer was known, the plan as drawn and {@link steps} in it. */
  spent: number;
  /** The plan resolved with the answer, for a compile. */
  placed?: PlanResolution;
  /** It is read as drawn after all, which these steps of {@link resolvedOn} told. */
  refused?: number;
}
const readings = new WeakMap<PlanResolution["ir"], Reading>();

/** `fn`, or null where a plugin that took the drawn lengths throws at others: the drawn reading stands. */
function unlessItThrows<T>(by: ResolvedBy, fn: () => T | null): T | null {
  try {
    return fn();
  } catch (e) {
    if (!by.plugins || e instanceof StepLimitSignal) throw e;
    return null;
  }
}

/**
 * The rooms of `drawn`, which `plan` (linked) resolved to, that the written lengths put on a wall's face.
 * Every resolution and comparison counts on from the steps of `drawn`, on the one budget a plan has; what
 * that cannot pay for is not read, and the plan stays as drawn.
 */
export function writtenRoomsOf(source: string, plan: PlanNode, drawn: PlanResolution, by: ResolvedBy): Reading {
  const { registry, world } = by;
  const before = readings.get(drawn.ir);
  if (before) {
    noteAnalysisSteps(before.steps);
    return before;
  }
  const reading: Reading = { steps: 0, spent: evaluationSteps(drawn) };
  const spentTo = (total: number): void => {
    const steps = Math.min(total, MAX_EVAL_STEPS) - reading.spent;
    reading.steps += steps;
    reading.spent += steps;
    noteAnalysisSteps(steps);
  };
  const run = (ast: PlanNode, w: World): PlanResolution | null => {
    const res = by.resolve(ast, registry, startingAt(w, reading.spent));
    spentTo(evaluationSteps(res));
    return comparable(res) ? res : null;
  };
  const choices: Choices = { log: [], at: 0, replay: false, lost: false };
  const twinOf = (kind: "exact" | "half-rounded"): Twin | null =>
    unlessItThrows(by, () => {
      const { text, world: modules, origin } = readingOf(source, world, kind);
      const { plan: ast, diagnostics } = by.parse(text, registry);
      const linked = ast && !diagnostics.some(isError) ? by.link(ast, modules, registry, by.parse) : null;
      if (!linked || linked.diagnostics.some(isError)) return null;
      const res = kind === "exact" ? withChoices(choices, () => run(linked.plan, modules)) : run(linked.plan, modules);
      return res && { res, origin };
    });
  const chosenAs = (): PlanResolution | null => {
    const replay: Choices = { ...choices, replay: true };
    const res = unlessItThrows(by, () => withChoices(replay, () => run(plan, worldOver(world))));
    // A choice it did not come to is as telling as one the exact reading never made.
    return replay.lost || replay.at < replay.log.length ? null : res;
  };
  const metered = <T>(compare: () => T): T | null => {
    const got = withStepMeter(reading.spent, compare);
    spentTo(got.used);
    return "value" in got ? got.value : null;
  };
  const rooms = writtenRooms(drawn, twinOf, chosenAs, metered);
  if (rooms) reading.rooms = rooms;
  readings.set(drawn.ir, reading);
  return reading;
}

/**
 * `plan` resolved anew with the answer, or null for one that is read as drawn: there is none, or the budget
 * does not hold this resolution twice, for the drawing and for an analysis of it, which so agree. A world of
 * its own is a stage key of its own, so nobody shares it.
 */
export function resolvedOn(reading: Reading, plan: PlanNode, by: ResolvedBy): PlanResolution | null {
  const { rooms, spent, refused } = reading;
  if (!rooms) return null;
  let own = refused ?? 0;
  if (refused === undefined) {
    const world = startingAt(answerWritten(worldOver(by.world), rooms), spent);
    const res = unlessItThrows(by, () => by.resolve(plan, by.registry, world));
    if (res) own = evaluationSteps(res) - spent;
    if (res && spent + 2 * own <= MAX_EVAL_STEPS) {
      noteAnalysisSteps(own);
      return withoutSteps(res, spent);
    }
    own = Math.min(own, MAX_EVAL_STEPS - spent);
    reading.refused = own;
  }
  noteAnalysisSteps(own);
  return null;
}

/** `plan` resolved with what it asked of its written lengths, or `drawn` (`asksReading`, `src/written-faces.ts`). */
export function onWrittenFaces(source: string, plan: PlanNode, drawn: PlanResolution, by: ResolvedBy): PlanResolution {
  const reading = writtenRoomsOf(source, plan, drawn, by);
  if (reading.placed) {
    noteAnalysisSteps(evaluationSteps(reading.placed));
    return reading.placed;
  }
  const placed = resolvedOn(reading, plan, by);
  if (!placed) return drawn;
  reading.placed = placed;
  // What reads the finished plan is handed this resolution, and need not compare again.
  readings.set(placed.ir, reading);
  return placed;
}
