/**
 * Which rooms each of a storey's windows and glazed doors lights, read once per lint context under the
 * storey's step meter and the plan's total (`./plan-steps.ts`). Every rule that asks about a room's daylight, or
 * names a window by its room, reads this one answer. Its first `FREE_PAIR_STEPS` are not asked of the plan, so an
 * ordinary storey is read even after the storeys below spent the total, as it was before the reading was counted.
 * Past either count nothing of it stands: a room no window was found for could still have one. Like the fixture
 * checks' steps, these are not noted to the analysis tally.
 */
import { roomsOfWindow } from "../analyze/connector-facts.js";
import { frontage } from "../analyze/frontage.js";
import {
  type OtherLight,
  litOtherwise,
  otherLight,
  roofLitRooms,
  windowLacked,
  windowLights,
} from "../analyze/daylight.js";
import type { RRoom, RWindow } from "../ir.js";
import type { LintContext } from "./context.js";
import { drawStorey, type StepStop } from "./plan-steps.js";
import { FREE_PAIR_STEPS } from "./storey-allowance.js";

export interface WindowRooms {
  /** The rooms each window serves, in room order; a window is absent once `stop` is set. */
  served: ReadonlyMap<RWindow, readonly string[]>;
  /** The glazed doors (none once `stop` is set) and the roof windows, which cost no step. */
  other: OtherLight;
  /** The count that stopped the reading. */
  stop?: StepStop;
}

const READ = new WeakMap<LintContext["roomRects"], WindowRooms>();

export function windowRoomsOf(ctx: LintContext): WindowRooms {
  const known = READ.get(ctx.roomRects);
  if (known) return known;
  const { roomRects, rules, building } = ctx;
  const roofLit = building.roofLit ?? roofLitRooms([ctx.ir])[0]!;
  const plan = building.planSteps;
  const allowed = plan && { left: plan.left + FREE_PAIR_STEPS };
  const run = drawStorey(allowed, 0, (): WindowRooms => {
    const served = new Map(
      ctx.windows.map((w) => [w, roomsOfWindow(w, roomRects, rules.tolMm, () => ctx.wallSegs).ids]),
    );
    const other = otherLight(ctx.ir, ctx.rooms, roomRects, rules.tolMm, roofLit);
    // The way a door looks out is asked later, outside this meter: have its floors read here.
    for (const glass of [...other.glazedDoors.values(), ...other.ontoPorch.values()])
      for (const e of glass) frontage(e, roomRects, rules.tolMm);
    return { served, other };
  });
  if (plan && allowed) plan.left = Math.min(plan.left, allowed.left);
  const read = run.stop
    ? {
        served: new Map(),
        other: { glazedDoors: new Map(), roofLit, indoorWindows: new Map(), ontoPorch: new Map() },
        stop: run.stop,
      }
    : run.value;
  READ.set(roomRects, read);
  return read;
}

/** The windows that bring room `id` daylight: those that serve it and do not look into another room indoors. */
export function windowsLighting(ctx: LintContext, id: string): RWindow[] {
  const { served, other } = windowRoomsOf(ctx);
  return ctx.windows.filter((w) => served.get(w)?.includes(id) && windowLights(other, w, id));
}

/** What a room no window lights lacks: `plain`, or the window of its own that looks into another room. */
export const lackedWindow = (ctx: LintContext, id: string, plain: string): string =>
  windowLacked(
    ctx.windows.find((w) => windowRoomsOf(ctx).served.get(w)?.includes(id)),
    plain,
  );

/**
 * Does any window light the room? The one window-attribution fact the daylight rules read
 * (`W_BEDROOM_NO_WINDOW`, `W_HABITABLE_NO_WINDOW`), and the one `describe().windows[].room` is built from: a
 * window beside the room on its own wall, or on an arc edge that the shape attributes to it (PS0.12),
 * and not one that looks into another room indoors. A glazed door to the outside and a roof window over the room's floor count as one ({@link otherLight}). `undefined`
 * when the reading stopped first, or when the room's only glass looks onto a room with an open side
 * (`ontoPorch`). Both are filed to the coverage report: the room is then not judged. `codes` are
 * the warnings left unfinished, for a rule that raises others too.
 */
export function roomHasWindow(ctx: LintContext, r: RRoom, codes?: readonly string[]): boolean | undefined {
  const { other, stop } = windowRoomsOf(ctx);
  if (litOtherwise(other, r.id)) return true;
  if (stop) {
    ctx.skip(stop === "budget" ? "enclosure-budget" : stop, r, undefined, undefined, undefined, codes);
    return undefined;
  }
  if (windowsLighting(ctx, r.id).length > 0) return true;
  if (!other.ontoPorch.has(r.id)) return false;
  ctx.skip("window-onto-open-porch", r, undefined, undefined, undefined, codes);
  return undefined;
}
