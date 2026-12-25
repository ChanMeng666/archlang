/**
 * What lights a room besides a `window` in its walls (card RM9.528): a glazed door to the outside, and
 * a window in the roof over it. Read by the daylight rules (`W_BEDROOM_NO_WINDOW`,
 * `W_HABITABLE_NO_WINDOW`, `W_ROOM_NOT_EQUATOR_FACING`) and by `suggest`, so the four agree.
 *
 * Pure and deterministic; charges the step meter: none.
 */

import type { RDoor, ResolvedPlan, RRoofWindow, RRoom } from "../ir.js";
import { connectorConnection, EXTERIOR_NODE } from "./connectors.js";
import { isOpenAir, pointInRoomBox, type RoomBox } from "./rooms.js";

/** A storey's glazed doors to the outside by the room each lights, and its roof windows that stay. */
export interface OtherLight {
  glazedDoors: ReadonlyMap<string, readonly RDoor[]>;
  roofWindows: readonly RRoofWindow[];
}

/**
 * The storey's {@link OtherLight}. A `glazed_sliding` door lights the room on one face of its wall when
 * the other face is outside, or is a room read as open to the sky (a terrace): the same pane written as a
 * window counts there. One between two rooms indoors lights neither. Faces are the access graph's `"probe"`
 * reading, taken without the ground surfaces, so a door onto a pond still lets light in. A roof window
 * counts when it stands in a roof (a refused one has no footprint) and is not `status demolish`.
 */
export function otherLight(
  ir: ResolvedPlan,
  rooms: readonly RRoom[],
  roomRects: Map<string, RoomBox>,
  tol: number,
): OtherLight {
  const glazedDoors = new Map<string, RDoor[]>();
  const roofWindows: RRoofWindow[] = [];
  let openAir: Set<string> | undefined;
  for (const e of ir.elements) {
    if (e.kind === "roof_window" && e.status !== "demolish" && e.footprint?.length) roofWindows.push(e);
    if (e.kind !== "door" || e.doorKind !== "glazed_sliding") continue;
    const { between, ambiguous } = connectorConnection(e, roomRects, tol, "probe");
    if (ambiguous || between.length !== 2) continue;
    openAir ??= new Set(rooms.filter(isOpenAir).map((r) => r.id));
    for (const [id, other] of [between, [between[1]!, between[0]!]] as [string, string][]) {
      if (!roomRects.has(id) || (other !== EXTERIOR_NODE && !openAir.has(other))) continue;
      const list = glazedDoors.get(id);
      if (list) list.push(e);
      else glazedDoors.set(id, [e]);
    }
  }
  return { glazedDoors, roofWindows };
}

/** Does {@link OtherLight} light room `id`: a glazed door of its own, or a roof window centred over its floor? */
export function litOtherwise(light: OtherLight, id: string, box: RoomBox): boolean {
  return light.glazedDoors.has(id) || light.roofWindows.some((w) => pointInRoomBox(w.at, box));
}
