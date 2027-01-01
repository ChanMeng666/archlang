/**
 * What lights a room besides a `window` in its walls (card RM9.528): a glazed door to the outside, and
 * a window in the roof over it. Read by the daylight rules (`W_BEDROOM_NO_WINDOW`,
 * `W_HABITABLE_NO_WINDOW`, `W_ROOM_NOT_EQUATOR_FACING`), by `suggest`, and through `storey-light.ts` by the
 * intent check and the taste layer, so they agree.
 *
 * Pure and deterministic. Charge the active step meter for each glazed door credited to a room.
 */

import type { RDoor, ResolvedPlan, RRoofWindow, RRoom } from "../ir.js";
import { chargeSteps } from "../expr.js";
import { overlapIndex } from "../geometry/grid-index.js";
import { openingContact } from "./connector-facts.js";
import { connectorConnection, connectorFaces, EXTERIOR_NODE, isOnHost } from "./connectors.js";
import { isOpenAirForDaylight } from "./room-kind-checks.js";
import { pointInRoomBox, type RoomBox, roomBox } from "./rooms.js";

/** A storey's glazed doors to the outside by the room each lights, and the roof windows by the room each lights. */
export interface OtherLight {
  glazedDoors: ReadonlyMap<string, readonly RDoor[]>;
  roofLit: RoofLit;
}

/** The roof windows that light each room of one storey, in source order; only the rooms they light. */
export type RoofLit = ReadonlyMap<string, readonly RRoofWindow[]>;

const NO_ROOMS: RoofLit = new Map();

/**
 * The rooms the building's roof windows light: one {@link RoofLit} per storey of `irs` (lowest first). A roof may be written storeys below the loft under it, so a window lights the HIGHEST
 * storey with a room over whose floor its centre stands, among those whose floor lies below its middle: a
 * room above the roof is not lit through it, and one under a lit room is not either. A window counts when
 * it stands in a roof (a refused one has no footprint) and is not `status demolish`; two rooms that share
 * the edge its centre is on both count.
 */
export function roofLitRooms(irs: readonly ResolvedPlan[]): RoofLit[] {
  const windows = irs.flatMap((ir) =>
    ir.elements
      .filter((e): e is RRoofWindow => e.kind === "roof_window" && e.status !== "demolish" && !!e.footprint?.length)
      .map((w) => ({ w, z: ir.elevation + (w.sill + w.head) / 2 })),
  );
  if (windows.length === 0) return irs.map(() => NO_ROOMS);
  const floors = irs.map((ir) => {
    const rooms = ir.elements.filter((e): e is RRoom => e.kind === "room").map((r) => ({ id: r.id, box: roomBox(r) }));
    const near = overlapIndex(
      rooms.map(({ box }) => ({ minX: box.x, minY: box.y, maxX: box.x + box.w, maxY: box.y + box.h })),
    );
    return { rooms, near, lit: new Map<string, RRoofWindow[]>() };
  });
  for (const { w, z } of windows) {
    const { at } = w;
    for (let i = irs.length - 1; i >= 0; i--) {
      if (irs[i]!.elevation >= z) continue;
      const { rooms, near, lit } = floors[i]!;
      const under = near({ minX: at.x, minY: at.y, maxX: at.x, maxY: at.y }).filter((k) =>
        pointInRoomBox(at, rooms[k]!.box),
      );
      if (under.length === 0) continue;
      for (const k of under) {
        const { id } = rooms[k]!;
        const list = lit.get(id);
        if (list) list.push(w);
        else lit.set(id, [w]);
      }
      break;
    }
  }
  return floors.map((f) => f.lit);
}

/**
 * The storey's {@link OtherLight}. A `glazed_sliding` door lights the room on one face of its wall when
 * the other face is outside, or is a room read as open to the sky (a terrace, not a winter garden, which
 * has a roof): the same pane written as a window counts there. One between two rooms indoors lights
 * neither. A partition can face a courtyard drawn as a gap. The gap admits light without
 * becoming an entrance. Faces are the access graph's `"probe"` reading, taken without the ground surfaces, so a door
 * onto a pond still lets light in. `roofLit` is this storey's {@link roofLitRooms}; without it the plan
 * is one storey and its own roof windows are read.
 */
export function otherLight(
  ir: ResolvedPlan,
  rooms: readonly RRoom[],
  roomRects: Map<string, RoomBox>,
  tol: number,
  roofLit: RoofLit = roofLitRooms([ir])[0]!,
): OtherLight {
  const glazedDoors = new Map<string, RDoor[]>();
  const credit = (id: string, door: RDoor) => {
    chargeSteps(1);
    const list = glazedDoors.get(id);
    if (list) list.push(door);
    else glazedDoors.set(id, [door]);
  };
  let openAir: Set<string> | undefined;
  const outdoors = (id: string) => {
    openAir ??= new Set(rooms.filter(isOpenAirForDaylight).map((r) => r.id));
    return openAir.has(id);
  };
  for (const e of ir.elements) {
    if (e.kind !== "door" || e.doorKind !== "glazed_sliding") continue;
    const faces =
      e.host?.category === "partition" && isOnHost(e) ? connectorFaces(e, roomRects, undefined, tol)! : undefined;
    const exposed = faces?.find((face, i) => {
      const other = faces[1 - i]!;
      if (!other.holders.length && !other.cover.length) return true;
      // A drawn court can occupy the opposite face. Check every room
      // across the clear span before sharing its light between rooms.
      return face.cover.length === 2 && other.holders.every(outdoors) && other.cover.every(({ id }) => outdoors(id));
    });
    // With a clear view on one side, the span can cross two floors on the
    // other. Passage can be ambiguous on a thick wall. For light, test each
    // of those floors for the same contact a window would need.
    if (exposed?.cover.length === 2) {
      for (const { id } of exposed.cover) {
        if (openingContact(e, roomRects.get(id)!, roomRects, tol)) credit(id, e);
      }
      continue;
    }
    const { between, ambiguous } = connectorConnection(e, roomRects, tol, "probe", undefined, faces);
    if (ambiguous) continue;
    if (exposed && between.length === 1) {
      credit(between[0]!, e);
      continue;
    }
    if (between.length !== 2) continue;
    for (const [i, id] of between.entries()) {
      if (!roomRects.has(id)) continue;
      const other = between[1 - i]!;
      if (other !== EXTERIOR_NODE && !outdoors(other)) continue;
      credit(id, e);
    }
  }
  return { glazedDoors, roofLit };
}

/** Does {@link OtherLight} light room `id`: a glazed door of its own, or a window in the roof over it? */
export const litOtherwise = (light: OtherLight, id: string): boolean =>
  light.glazedDoors.has(id) || light.roofLit.has(id);
