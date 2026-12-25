/**
 * What lights each room besides a `window`, for the readers outside `lint` (card RM9.569): the intent
 * check's window count and the taste criteria R7 and R12. The answer is `daylight.ts`'s own
 * ({@link roofLitRooms}, {@link otherLight}), asked over every storey as `lint` asks it, with the way
 * each glazed door looks, so none of them can call a room windowless that another calls lit. Kept off
 * the compile path, which reads only `daylight.ts`.
 *
 * Pure and deterministic; charges the step meter: none.
 */

import { type CompassLetter, planCenterOfRooms, toCompass, windowFacingPage } from "../site.js";
import { northQuarterTurns } from "../algebra/d4.js";
import type { RDoor, ResolvedPlan, RRoofWindow, RRoom } from "../ir.js";
import { otherLight, roofLitRooms } from "./daylight.js";
import { pointOnRoomEdge, roomBox } from "./rooms.js";

/** The glazing of one room that is no `window`: `facing` is the true compass way the door looks. */
export interface RoomLight {
  doors: readonly { el: RDoor; facing: CompassLetter }[];
  roof: readonly RRoofWindow[];
}

/** A storey's rooms lit by a glazed door or from the roof, by id; a room not in it has neither. */
export type StoreyLight = ReadonlyMap<string, RoomLight>;

/** One {@link StoreyLight} per storey of `irs` (lowest first), at the attribution tolerance `tol`. */
export function buildingLight(irs: readonly ResolvedPlan[], tol: number): StoreyLight[] {
  const roof = roofLitRooms(irs);
  return irs.map((ir, i) => {
    const out = new Map<string, RoomLight>();
    const rooms = ir.elements.filter((e): e is RRoom => e.kind === "room");
    const rects = new Map(rooms.map((r) => [r.id, roomBox(r)]));
    const light = otherLight(ir, rooms, rects, tol, roof.get(i) ?? new Map());
    if (light.glazedDoors.size + light.roofLit.size === 0) return out;
    const turns = northQuarterTurns(ir.north);
    const center = planCenterOfRooms(rects);
    for (const { id } of rooms) {
      const doors = light.glazedDoors.get(id) ?? [];
      const over = light.roofLit.get(id) ?? [];
      if (doors.length + over.length === 0) continue;
      const rect = rects.get(id)!;
      out.set(id, {
        // Asked as `W_ROOM_NOT_EQUATOR_FACING` asks it (`src/lint/rules/site.ts`).
        doors: doors.map((el) => ({
          el,
          facing: toCompass(
            windowFacingPage(el.at, pointOnRoomEdge(el.at, rect, tol) ? rect : null, el.host, center, rects),
            turns,
          ),
        })),
        roof: over,
      });
    }
    return out;
  });
}
