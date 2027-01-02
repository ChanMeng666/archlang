/**
 * What lights each room, for the readers outside `lint` (card RM9.569): the intent check's window count
 * and the taste criteria R7 and R12. A window serves the rooms `windowServesRoom` says (where
 * `describe().windows[].room` names the main one alone); the rest is `daylight.ts`'s own
 * answer ({@link roofLitRooms}, {@link otherLight}). All is asked over every storey as `lint` asks it,
 * with the way each piece looks from each room, so none of them can call a room windowless that another
 * calls lit, whatever order the rooms are written in. Kept off the compile path.
 *
 * Pure and deterministic, and charged to a step meter: the caller's, or one of its own for each storey.
 */

import { type CompassLetter, openingFacing, planCenterOfRooms, toCompass } from "../site.js";
import { northQuarterTurns } from "../algebra/d4.js";
import { segmentsOfWall, type WallSegment } from "../geometry.js";
import type { RDoor, ResolvedPlan, RRoofWindow, RRoom, RWindow } from "../ir.js";
import { roomsOfWindow } from "./connector-facts.js";
import { otherLight, roofLitRooms } from "./daylight.js";
import { roomBox } from "./rooms.js";
import { drawStorey, MAX_LINT_PLAN_STEPS, type StepStop } from "../lint/plan-steps.js";

/** One window or glazed door and a room it lights; `facing` is the true compass way it looks from there. */
export interface Outlook {
  room: string;
  facing: CompassLetter;
}

/** The glazing of one room that is no `window`. */
export interface RoomLight {
  doors: readonly { el: RDoor; facing: CompassLetter }[];
  roof: readonly RRoofWindow[];
}

export interface StoreyLight {
  /** The storey's windows in source order, each with every room it serves, in room order, and with those of
   *  them it brings no daylight (`dark`), since it looks from there into another room indoors. */
  windows: readonly { el: RWindow; rooms: readonly Outlook[]; dark: ReadonlySet<string> }[];
  /** The rooms lit by a glazed door or from the roof, by id; a room not in it has neither. */
  other: ReadonlyMap<string, RoomLight>;
  /** The ways each room looks onto a room with an open side (`OtherLight.ontoPorch`): not known to be dark there. */
  ontoPorch: ReadonlyMap<string, readonly CompassLetter[]>;
  /** The count that stopped the reading: the windows are then left out, and `other` has the roof's alone. */
  stop?: StepStop;
}

const NONE: ReadonlySet<string> = new Set();

type RoofLit = ReturnType<typeof roofLitRooms>[number];

function readStorey(ir: ResolvedPlan, roof: RoofLit, tol: number): StoreyLight {
  const rooms = ir.elements.filter((e): e is RRoom => e.kind === "room");
  const rects = new Map(rooms.map((r) => [r.id, roomBox(r)]));
  const turns = northQuarterTurns(ir.north);
  const center = planCenterOfRooms(rects);
  // Asked as `W_ROOM_NOT_EQUATOR_FACING` asks it (`src/lint/rules/site.ts`): a window on an arc edge the
  // room's own edge does not touch is asked with no room box.
  const facing = (w: RWindow | RDoor, id: string, onEdge: boolean): CompassLetter =>
    toCompass(openingFacing(w, onEdge ? rects.get(id)! : null, center, rects, tol), turns);

  const light = otherLight(ir, rooms, rects, tol, roof);
  let segs: WallSegment[] | undefined;
  const windows = ir.elements
    .filter((e): e is RWindow => e.kind === "window")
    .map((el) => {
      // `windowServesRoom` asked of every room at once.
      const { ids, edge } = roomsOfWindow(el, rects, tol, () => (segs ??= ir.walls.flatMap((w) => segmentsOfWall(w))));
      return {
        el,
        rooms: ids.map((room) => ({ room, facing: facing(el, room, edge) })),
        dark: light.indoorWindows.get(el) ?? NONE,
      };
    });

  const other = new Map<string, RoomLight>();
  for (const { id } of rooms) {
    const doors = light.glazedDoors.get(id) ?? [];
    const over = light.roofLit.get(id) ?? [];
    if (doors.length + over.length === 0) continue;
    other.set(id, {
      doors: doors.map((el) => ({ el, facing: facing(el, id, true) })),
      roof: over,
    });
  }
  const ontoPorch = new Map([...light.ontoPorch].map(([id, glass]) => [id, glass.map((e) => facing(e, id, true))]));
  return { windows, other, ontoPorch };
}

/** One {@link StoreyLight} per storey of `irs` (lowest first), at the attribution tolerance `tol`, each
 *  storey's windows charged to the meter its caller has open. */
export function buildingLight(irs: readonly ResolvedPlan[], tol: number): StoreyLight[] {
  const roof = roofLitRooms(irs);
  return irs.map((ir, i) => readStorey(ir, roof[i]!, tol));
}

/**
 * {@link buildingLight} for a caller with no meter open. Each storey is read under a step meter of its own, and
 * two storeys or more draw on one total (`src/lint/plan-steps.ts`): a storey past either count has `stop`.
 */
export function meteredBuildingLight(irs: readonly ResolvedPlan[], tol: number): StoreyLight[] {
  const roofs = roofLitRooms(irs);
  const plan = irs.length > 1 ? { left: MAX_LINT_PLAN_STEPS } : undefined;
  return irs.map((ir, i) => {
    const roof = roofs[i]!;
    const run = drawStorey(plan, 0, () => readStorey(ir, roof, tol));
    if (!run.stop) return run.value;
    const other = new Map([...roof].map(([id, over]) => [id, { doors: [], roof: over }]));
    return { windows: [], other, ontoPorch: new Map(), stop: run.stop };
  });
}
