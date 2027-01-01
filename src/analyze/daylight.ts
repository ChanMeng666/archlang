/**
 * What lights a room besides a `window` in its walls (card RM9.528): a glazed door to the outside, and
 * a window in the roof over it. Read by the daylight rules (`W_BEDROOM_NO_WINDOW`,
 * `W_HABITABLE_NO_WINDOW`, `W_ROOM_NOT_EQUATOR_FACING`), by `suggest`, and through `storey-light.ts` by the
 * intent check and the taste layer, so they agree.
 *
 * It also says which windows look into another room indoors, by the same judgement as a glazed door.
 *
 * Pure and deterministic. Charge the active step meter for each glazed door credited to a room, and for each
 * floor a window looks onto.
 */

import type { RDoor, ResolvedPlan, RRoofWindow, RRoom, RWindow } from "../ir.js";
import { chargeSteps } from "../expr.js";
import { overlapIndex } from "../geometry/grid-index.js";
import { frontage, fronts } from "./frontage.js";
import { connectorConnection, EXTERIOR_NODE, isOnHost, JAMB_PROBE_INSET_MM } from "./connectors.js";
import { isOpenAirForDaylight } from "./room-kind-checks.js";
import { pointInRoomBox, type RoomBox, roomBox } from "./rooms.js";

/** A storey's glazed doors to the outside by the room each lights, and the roof windows by the room each lights. */
export interface OtherLight {
  glazedDoors: ReadonlyMap<string, readonly RDoor[]>;
  roofLit: RoofLit;
  /** The windows that look into another room indoors, each with the rooms it therefore brings no daylight. */
  indoorWindows: ReadonlyMap<RWindow, ReadonlySet<string>>;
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

/**
 * The storey's {@link OtherLight}. A `glazed_sliding` door lights every room a window in its place would
 * serve ({@link fronts}), as long as daylight reaches the other side of its wall: part of a room
 * read as open to the sky is there (a terrace, not a winter garden, which has a roof), or no indoor room is,
 * or more of its clear span is left empty than a partition between two rooms takes up. One between
 * two rooms indoors lights neither, and a window there does not either (RM9.936). A window in no wall has
 * no other side to read and counts. A partition can face a courtyard drawn as a gap. The gap admits light
 * without becoming an entrance. A door that stands on a stair's landing, or on no wall, keeps the access
 * graph's `"probe"` reading, taken without the ground surfaces. No curved wall takes one
 * (`E_DOOR_KIND_CURVED`). `roofLit` is this storey's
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
  // Which rooms does daylight reach through the pane `e`: those with the other side of the wall, from there, daylit.
  const reached = (e: RDoor | RWindow, [minus, plus]: readonly [Side, Side]): ((id: string) => boolean) => {
    const span = e.width - 2 * Math.min(JAMB_PROBE_INSET_MM, e.width / 4);
    const daylit = (side: Side) => {
      let indoor = 0;
      for (const [id, mm] of side) {
        if (outdoors(id)) return true;
        indoor += mm;
      }
      return indoor === 0 || span - indoor > tol;
    };
    const [overMinus, overPlus] = [daylit(minus), daylit(plus)];
    return (id) => (minus.has(id) && overPlus) || (plus.has(id) && overMinus);
  };
  const indoorWindows = new Map<RWindow, Set<string>>();
  for (const e of ir.elements) {
    if (e.kind === "window") {
      const sides = frontage(e, roomRects, tol);
      if (sides[0].size === 0 || sides[1].size === 0) continue;
      chargeSteps(sides[0].size + sides[1].size);
      // A room drawn on past its own wall lies on both sides, and is not another room.
      const faces = (id: string) =>
        sides.some((side, i) => side.has(id) && [...sides[1 - i]!.keys()].some((k) => k !== id));
      const lights = reached(e, sides);
      const dark = [...sides[0].keys(), ...sides[1].keys()].filter((id) => faces(id) && !lights(id));
      if (dark.length > 0) indoorWindows.set(e, new Set(dark));
      continue;
    }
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
    const sides = frontage(e, roomRects, tol);
    const lights = reached(e, sides);
    for (const id of roomRects.keys()) if (fronts(e, id, roomRects, tol) && lights(id)) credit(id, e);
  }
  return { glazedDoors, roofLit, indoorWindows };
}

/** Does {@link OtherLight} light room `id`: a glazed door of its own, or a window in the roof over it? */
export const litOtherwise = (light: OtherLight, id: string): boolean =>
  light.glazedDoors.has(id) || light.roofLit.has(id);

/** Does window `w`, one that serves room `id`, bring it daylight: does it not look into another room indoors? */
export const windowLights = (light: OtherLight, w: RWindow, id: string): boolean =>
  !light.indoorWindows.get(w)?.has(id);

/** What a room no window lights lacks: `plain`, or, where a window `into` another room indoors is its own, that. */
export const windowLacked = (into: RWindow | undefined, plain: string): string =>
  into ? `no window to the outside (\`${into.id}\` looks into another room)` : plain;
