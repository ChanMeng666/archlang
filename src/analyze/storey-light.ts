/**
 * What lights each room, for the readers outside `lint` (card RM9.569): the intent check's window count
 * and the taste criteria R7 and R12. A window serves the rooms `windowServesRoom` says (every room it
 * touches, where `describe().windows[].room` names the first alone); the rest is `daylight.ts`'s own
 * answer ({@link roofLitRooms}, {@link otherLight}). All is asked over every storey as `lint` asks it,
 * with the way each piece looks from each room, so none of them can call a room windowless that another
 * calls lit, whatever order the rooms are written in. Kept off the compile path.
 *
 * Pure and deterministic. Glazed door credits use the active step meter through otherLight.
 */

import { type CompassLetter, openingFacing, planCenterOfRooms, toCompass } from "../site.js";
import { northQuarterTurns } from "../algebra/d4.js";
import { segmentsOfWall, type WallSegment } from "../geometry.js";
import type { RDoor, ResolvedPlan, RRoofWindow, RRoom, RWindow } from "../ir.js";
import { arcWindowRoom, roomsAtOpening } from "./connector-facts.js";
import { otherLight, roofLitRooms } from "./daylight.js";
import { roomBox } from "./rooms.js";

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
  /** The storey's windows in source order, each with every room it serves, in room order. One with `indoor`
   *  stands between two rooms indoors and lights neither. */
  windows: readonly { el: RWindow; rooms: readonly Outlook[]; indoor: boolean }[];
  /** The rooms lit by a glazed door or from the roof, by id; a room not in it has neither. */
  other: ReadonlyMap<string, RoomLight>;
}

/** One {@link StoreyLight} per storey of `irs` (lowest first), at the attribution tolerance `tol`. */
export function buildingLight(irs: readonly ResolvedPlan[], tol: number): StoreyLight[] {
  const roof = roofLitRooms(irs);
  return irs.map((ir, i) => {
    const rooms = ir.elements.filter((e): e is RRoom => e.kind === "room");
    const rects = new Map(rooms.map((r) => [r.id, roomBox(r)]));
    const turns = northQuarterTurns(ir.north);
    const center = planCenterOfRooms(rects);
    // Asked as `W_ROOM_NOT_EQUATOR_FACING` asks it (`src/lint/rules/site.ts`): a window on an arc edge the
    // room's own edge does not touch is asked with no room box.
    const facing = (w: RWindow | RDoor, id: string, onEdge: boolean): CompassLetter =>
      toCompass(openingFacing(w, onEdge ? rects.get(id)! : null, center, rects, tol), turns);

    const light = otherLight(ir, rooms, rects, tol, roof[i]!);
    let segs: WallSegment[] | undefined;
    const windows = ir.elements
      .filter((e): e is RWindow => e.kind === "window")
      .map((el) => {
        // `windowServesRoom` asked of every room at once: the rooms whose edge the window is on, or,
        // on an arc edge no room touches, the one the shape gives it.
        const indoor = light.indoorWindows.has(el);
        const { reached: touching } = roomsAtOpening(el, rects, tol);
        if (touching.length > 0 || !el.host?.arc)
          return { el, rooms: touching.map((room) => ({ room, facing: facing(el, room, true) })), indoor };
        segs ??= ir.walls.flatMap((w) => segmentsOfWall(w));
        const room = arcWindowRoom({ at: el.at, width: el.width, host: el.host }, rects, tol, segs);
        return { el, rooms: room === null ? [] : [{ room, facing: facing(el, room, false) }], indoor };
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
    return { windows, other };
  });
}
