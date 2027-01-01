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
import { segmentsOfWall, type WallSegment } from "../geometry.js";
import { frontage, roomsOfWindow } from "./connector-facts.js";
import {
  connectorConnection,
  connectorFaces,
  EXTERIOR_NODE,
  type FaceReading,
  isOnHost,
  JAMB_PROBE_INSET_MM,
} from "./connectors.js";
import { isOpenAirForDaylight } from "./room-kind-checks.js";
import { charge } from "./ring-charge.js";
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

/** The floors on one side of a glazed door, with the length (mm) of its clear span each one takes. */
type Side = ReadonlyMap<string, number>;

/** One face of a door's wall, as {@link Side}. */
const faceSide = (f: FaceReading): Side => new Map(f.cover.map(({ id, mm }) => [id, mm]));

/**
 * The storey's {@link OtherLight}. A `glazed_sliding` door lights every room a window in its place would
 * serve (`roomsOfWindow`), as long as daylight reaches the other side of its wall: part of a room
 * read as open to the sky is there (a terrace, not a winter garden, which has a roof), or no indoor room is,
 * or more of its clear span is left empty than a partition between two rooms takes up. One between
 * two rooms indoors lights neither. A partition can face a courtyard drawn as a gap. The gap admits light
 * without becoming an entrance. A door that stands on a stair's landing, or on no wall, keeps the access
 * graph's `"probe"` reading, taken without the ground surfaces. `roofLit` is this storey's
 * {@link roofLitRooms}; without it the plan is one storey and its own roof windows are read.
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
  let segs: WallSegment[] | undefined;
  for (const e of ir.elements) {
    if (e.kind !== "door" || e.doorKind !== "glazed_sliding") continue;
    if (!e.host || e._foot || !isOnHost(e)) {
      const { between, ambiguous } = connectorConnection(e, roomRects, tol);
      if (ambiguous || between.length !== 2) continue;
      for (const [i, id] of between.entries()) {
        const other = between[1 - i]!;
        if (roomRects.has(id) && (other === EXTERIOR_NODE || outdoors(other))) credit(id, e);
      }
      continue;
    }
    const { ids, edge } = roomsOfWindow(e, roomRects, tol, () => (segs ??= ir.walls.flatMap((w) => segmentsOfWall(w))));
    if (ids.length === 0) continue;
    const sides = edge
      ? frontage(e, roomRects, tol)
      : connectorFaces(e, roomRects, charge, tol)!.map((f) => faceSide(f));
    const span = e.width - 2 * Math.min(JAMB_PROBE_INSET_MM, e.width / 4);
    const daylit = (side: Side) => {
      let indoor = 0;
      for (const [id, mm] of side) {
        if (outdoors(id)) return true;
        indoor += mm;
      }
      return indoor === 0 || span - indoor > tol;
    };
    for (const id of ids) {
      // A bay serves the room through the chord, which neither face holds. Its light comes from the convex side.
      const near = sides.flatMap((side, i) => (side.has(id) ? [i] : []));
      const from = near.length > 0 ? near : [e.host.arc!.sweep > 0 ? 1 : 0];
      if (from.some((i) => daylit(sides[1 - i]!))) credit(id, e);
    }
  }
  return { glazedDoors, roofLit };
}

/** Does {@link OtherLight} light room `id`: a glazed door of its own, or a window in the roof over it? */
export const litOtherwise = (light: OtherLight, id: string): boolean =>
  light.glazedDoors.has(id) || light.roofLit.has(id);
