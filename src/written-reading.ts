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
import { type Choices, MAX_EVAL_STEPS, StepLimitSignal, withChoices } from "./expr.js";
import type { link } from "./import.js";
import { evaluationSteps } from "./ir/evaluation-steps.js";
import type { PlanResolution } from "./ir.js";
import type { parse } from "./parser.js";
import type { Registry } from "./registry.js";
import type { World } from "./world.js";
import { answerWritten, comparable, isError, type WrittenRooms } from "./written-faces.js";

/** The plan as drawn and up to four more resolutions: exact, half way, with the choices, and with the answer. */
const RESOLUTIONS = 5;

/** What the plan was resolved by. Handed in, `parse` and `link` too, so that this file loads apart from them. */
interface By {
  registry: Registry;
  world: World;
  resolve: (ast: PlanNode, registry: Registry, world: World) => PlanResolution;
  parse: typeof parse;
  link: typeof link;
  /** Whether the registry holds more than the core's own, whose code may throw. */
  plugins: boolean;
}

interface Reading {
  rooms?: WrittenRooms;
  /** The steps every resolution and comparison spent; noted again each time the answer is read. */
  steps: number;
  /** The plan resolved with the answer, for a compile. */
  placed?: PlanResolution;
}
const readings = new WeakMap<PlanResolution["ir"], Reading>();

/** The rooms of `drawn`, which `plan` (linked) resolved to, that the written lengths put on a wall's face. */
export function writtenRoomsOf(source: string, plan: PlanNode, drawn: PlanResolution, by: By): Reading {
  const { registry, world } = by;
  const before = readings.get(drawn.ir);
  if (before) {
    noteAnalysisSteps(before.steps);
    return before;
  }
  const reading: Reading = { steps: 0 };
  // All of them together stay within the budget of one: a plan that cannot pay for them is read as drawn.
  if (evaluationSteps(drawn) * RESOLUTIONS > MAX_EVAL_STEPS) return reading;
  const note = (steps: number): void => {
    reading.steps += steps;
    noteAnalysisSteps(steps);
  };
  const run = (ast: PlanNode, w: World): PlanResolution | null => {
    const res = by.resolve(ast, registry, w);
    note(evaluationSteps(res));
    return comparable(res) ? res : null;
  };
  const choices: Choices = { log: [], at: 0, replay: false, lost: false };
  const twinOf = (kind: "exact" | "half-rounded"): Twin | null => {
    const { text, world: modules, origin } = readingOf(source, world, kind);
    try {
      const { plan: ast, diagnostics } = by.parse(text, registry);
      const linked = ast && !diagnostics.some(isError) ? by.link(ast, modules, registry, by.parse) : null;
      if (!linked || linked.diagnostics.some(isError)) return null;
      const res = kind === "exact" ? withChoices(choices, () => run(linked.plan, modules)) : run(linked.plan, modules);
      return res && { res, origin };
    } catch (e) {
      // A plugin that took the drawn lengths may throw at the written ones: the drawn reading stands.
      if (!by.plugins || e instanceof StepLimitSignal) throw e;
      return null;
    }
  };
  const chosenAs = (): PlanResolution | null => {
    const replay: Choices = { ...choices, replay: true };
    const res = withChoices(replay, () => run(plan, worldOver(world)));
    return replay.lost ? null : res;
  };
  const rooms = writtenRooms(drawn, twinOf, chosenAs, note);
  if (rooms) reading.rooms = rooms;
  readings.set(drawn.ir, reading);
  return reading;
}

/** `plan` resolved anew with the answer. A world of its own is a stage key of its own, so nobody shares it. */
export const resolvedOn = (rooms: WrittenRooms, plan: PlanNode, by: By): PlanResolution =>
  by.resolve(plan, by.registry, answerWritten(worldOver(by.world), rooms));

/** `plan` resolved with what it asked of its written lengths, or `drawn` (`asksReading`, `src/written-faces.ts`). */
export function onWrittenFaces(source: string, plan: PlanNode, drawn: PlanResolution, by: By): PlanResolution {
  const reading = writtenRoomsOf(source, plan, drawn, by);
  if (!reading.rooms) return drawn;
  if (!reading.placed) {
    reading.placed = resolvedOn(reading.rooms, plan, by);
    const steps = evaluationSteps(reading.placed);
    reading.steps += steps;
    noteAnalysisSteps(steps);
    // What reads the finished plan is handed this resolution, and need not compare again.
    readings.set(reading.placed.ir, reading);
  }
  return reading.placed;
}
