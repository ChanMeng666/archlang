/**
 * What lights a room besides a `window` in its walls (card RM9.528): a glazed door to the outside, and
 * a window in the roof over it. Read by the daylight rules (`W_BEDROOM_NO_WINDOW`,
 * `W_HABITABLE_NO_WINDOW`, `W_ROOM_NOT_EQUATOR_FACING`), by `suggest`, and through `storey-light.ts` by the
 * intent check and the taste layer, so they agree.
 *
 * Pure and deterministic. Charge the active step meter for each glazed door credited to a room.
 */

import type { RDoor, ResolvedPlan, RRoofWindow, RRoom } from "../ir.js";
import { difference, innerProduct, pointAt } from "../algebra/coordinates.js";
import type { Point } from "../ast.js";
import { chargeSteps } from "../expr.js";
import { normal, segmentDirAt, segmentsOfWall, type WallSegment } from "../geometry.js";
import { overlapIndex } from "../geometry/grid-index.js";
import { VERTEX_EPS } from "../geometry/polygon.js";
import { frontage, fronts } from "./frontage.js";
import { connectorConnection, EXTERIOR_NODE, isOnHost, JAMB_PROBE_INSET_MM } from "./connectors.js";
import { isOpenAirForDaylight } from "./room-kind-checks.js";
import { pointInRoomBox, type RoomBox, roomBox, roomRing } from "./rooms.js";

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

/** The widest air (mm) between a glazed door's wall and the wall facing it that is a cavity, not a court. */
const CAVITY_MM = 300;

/** The storey's standing straight walls near a glazed door, by its bounds. */
function standingWalls(ir: ResolvedPlan): (door: RDoor) => WallSegment[] {
  const segs = ir.walls
    .filter((w) => w.status !== "demolish")
    .flatMap((w) => {
      chargeSteps(w.points.length);
      return segmentsOfWall(w).filter((s) => !s.arc);
    });
  const near = overlapIndex(
    segs.map(({ a, b, thickness: t }) => ({
      minX: Math.min(a.x, b.x) - t,
      minY: Math.min(a.y, b.y) - t,
      maxX: Math.max(a.x, b.x) + t,
      maxY: Math.max(a.y, b.y) + t,
    })),
  );
  return ({ at, width, host }) => {
    const r = width / 2 + host!.thickness / 2 + CAVITY_MM;
    const hits = near({ minX: at.x - r, minY: at.y - r, maxX: at.x + r, maxY: at.y + r });
    chargeSteps(hits.length);
    return hits.map((i) => segs[i]!);
  };
}

/**
 * The length (mm) of a glazed door's clear span, on one side (`way` is -1 or 1 along the wall's normal), that looks
 * across a cavity at a wall with an indoor room behind it. The wall runs within 60° of the door's own, at most
 * {@link CAVITY_MM} of air away, and the room starts within as much of its centreline: what lies beyond is read
 * off that wall as off the door's ({@link frontage}). A stretch with one of the rooms in `beside` next to the
 * door is left out: that room's floor is counted already, and a wall standing inside it hides nothing.
 */
function behindCavity(
  door: RDoor,
  way: -1 | 1,
  span: number,
  walls: readonly WallSegment[],
  beside: Side,
  rooms: Map<string, RoomBox>,
  tol: number,
  outdoors: (id: string) => boolean,
): number {
  const host = door.host!;
  const t = segmentDirAt(host, door.at);
  const out = normal(t);
  const local = (p: Point): Point => {
    const d = difference(p, door.at);
    return pointAt(innerProduct(d, t), way * innerProduct(d, out));
  };
  const facing = walls.flatMap((seg) => {
    const [a, b] = [local(seg.a), local(seg.b)];
    const du = b.x - a.x;
    const cos = Math.abs(du) / Math.hypot(du, b.y - a.y);
    if (!(cos >= 0.5)) return [];
    const m = (b.y - a.y) / du;
    let lo = Math.max(-span / 2, Math.min(a.x, b.x));
    let hi = Math.min(span / 2, Math.max(a.x, b.x));
    // Its centreline runs beyond the door's own, and its near face within a cavity of the door's face.
    const far = host.thickness / 2 + CAVITY_MM + seg.thickness / 2 / cos + VERTEX_EPS;
    if (m === 0) return a.y > VERTEX_EPS && a.y <= far && hi - lo > VERTEX_EPS ? [{ seg, a, m, cos, lo, hi }] : [];
    const [p, q] = [a.x + (VERTEX_EPS - a.y) / m, a.x + (far - a.y) / m];
    lo = Math.max(lo, Math.min(p, q));
    hi = Math.min(hi, Math.max(p, q));
    return hi - lo > VERTEX_EPS ? [{ seg, a, m, cos, lo, hi }] : [];
  });
  if (facing.length === 0) return 0;
  // Between two cuts the same walls face the door, and the same rooms in `beside` are next to it.
  const corners = [...beside.keys()].flatMap((id) => {
    const ring = roomRing(rooms.get(id)!);
    chargeSteps(ring.length);
    return ring.map((p) => local(p).x).filter((u) => Math.abs(u) < span / 2);
  });
  const cuts = [...new Set([...facing.flatMap((f) => [f.lo, f.hi]), ...corners])].sort((a, b) => a - b);
  // `frontage` leaves the jambs of its pane out; give them back.
  const along = (wall: NonNullable<RDoor["host"]>, at: Point, clear: number, reach: number) =>
    frontage({ at, host: wall, width: clear + 2 * Math.min(JAMB_PROBE_INSET_MM, clear / 2) }, rooms, reach);
  let total = 0;
  for (let i = 1; i < cuts.length; i++) {
    const [lo, hi] = [cuts[i - 1]!, cuts[i]!];
    const u = (lo + hi) / 2;
    if (hi - lo <= VERTEX_EPS) continue;
    chargeSteps(facing.length);
    if (beside.size > 0) {
      const next = along(host, pointAt(door.at.x + t.x * u, door.at.y + t.y * u), hi - lo, tol)[way > 0 ? 1 : 0];
      if ([...next.values()].some((mm) => mm > (hi - lo) / 2)) continue;
    }
    let most = 0;
    for (const { seg, a, m, cos } of facing.filter((f) => f.lo < u && f.hi > u)) {
      const v = way * (a.y + m * (u - a.x));
      const at = pointAt(door.at.x + t.x * u + out.x * v, door.at.y + t.y * u + out.y * v);
      const clear = (hi - lo) / cos;
      const read = along(seg, at, clear, Math.max(tol, CAVITY_MM));
      const beyond = way * innerProduct(normal(segmentDirAt(seg, at)), out) > 0 ? 1 : 0;
      let mm = 0;
      for (const [id, n] of read[beyond]) if (!outdoors(id)) mm += n;
      most = Math.max(most, Math.min(mm, clear) * cos);
    }
    total += most;
  }
  return total;
}

/** The floors on one side of a glazed door, with the length (mm) of its clear span each one takes. */
type Side = ReadonlyMap<string, number>;

/**
 * The storey's {@link OtherLight}. A `glazed_sliding` door lights every room a window in its place would
 * serve ({@link fronts}), as long as daylight reaches the other side of its wall: part of a room
 * read as open to the sky is there (a terrace, not a winter garden, which has a roof), or no indoor room is,
 * or more of its clear span is left empty than a partition between two rooms takes up. A stretch facing a
 * wall across a narrow cavity, with an indoor room behind it, is not empty ({@link behindCavity}). One between
 * two rooms indoors lights neither. A partition can face a courtyard drawn as a gap. The gap admits light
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
  let wallsNear: ReturnType<typeof standingWalls> | undefined;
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
    const sides = frontage(e, roomRects, tol);
    const span = e.width - 2 * Math.min(JAMB_PROBE_INSET_MM, e.width / 4);
    const daylit = (i: 0 | 1) => {
      const side: Side = sides[i];
      let indoor = 0;
      for (const [id, mm] of side) {
        if (outdoors(id)) return true;
        indoor += mm;
      }
      if (indoor > 0 && span - indoor <= tol) return false;
      wallsNear ??= standingWalls(ir);
      const walls = wallsNear(e);
      const hidden = behindCavity(e, i === 0 ? -1 : 1, span, walls, side, roomRects, tol, outdoors);
      return indoor + hidden === 0 || span - indoor - hidden > tol;
    };
    // Each side is read once, and only when a room there asks.
    const lit: [boolean?, boolean?] = [];
    const looksOut = (i: 0 | 1): boolean => {
      lit[i] ??= daylit(i === 0 ? 1 : 0);
      return lit[i];
    };
    for (const id of roomRects.keys())
      if (fronts(e, id, roomRects, tol) && ([0, 1] as const).some((i) => sides[i].has(id) && looksOut(i)))
        credit(id, e);
  }
  return { glazedDoors, roofLit };
}

/** Does {@link OtherLight} light room `id`: a glazed door of its own, or a window in the roof over it? */
export const litOtherwise = (light: OtherLight, id: string): boolean =>
  light.glazedDoors.has(id) || light.roofLit.has(id);
