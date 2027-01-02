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
import { difference, innerProduct, pointAt } from "../algebra/coordinates.js";
import type { Point } from "../ast.js";
import { DOOR_HEAD } from "../datum.js";
import { chargeSteps } from "../expr.js";
import { normal, segmentDirAt, segmentsOfWall, type WallSegment } from "../geometry.js";
import { costedOverlapIndex, overlapIndex } from "../geometry/grid-index.js";
import { VERTEX_EPS } from "../geometry/polygon.js";
import { type FrontSpan, frontage, fronts, frontSpans } from "./frontage.js";
import { connectorConnection, EXTERIOR_NODE, isOnHost, JAMB_PROBE_INSET_MM, slopeSlack } from "./connectors.js";
import { openPorches } from "./open-porch.js";
import { charge } from "./ring-charge.js";
import { isOpenAirForDaylight } from "./room-kind-checks.js";
import { pointInRoomBox, type RoomBox, roomBox } from "./rooms.js";

/** A storey's glazed doors to the outside by the room each lights, and the roof windows by the room each lights. */
export interface OtherLight {
  glazedDoors: ReadonlyMap<string, readonly RDoor[]>;
  roofLit: RoofLit;
  /** The windows that look into another room indoors, each with the rooms it therefore brings no daylight. */
  indoorWindows: ReadonlyMap<RWindow, ReadonlySet<string>>;
  /** The windows and glazed doors of each room that look onto a room with an open side ({@link openPorches}). Light
   *  comes in there, and how deep it reaches is not worked out: such a room is not called dark for want of other light. */
  ontoPorch: ReadonlyMap<string, readonly (RWindow | RDoor)[]>;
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

/** A stretch of a door's clear span, mm along its wall from its centre. */
type Span = Pick<FrontSpan, "lo" | "hi">;

/** The storey's standing straight walls near a glazed door that reach its head, by their bounds. */
function standingWalls(ir: ResolvedPlan): (door: RDoor) => WallSegment[] {
  const found = ir.walls
    .filter((w) => w.status !== "demolish")
    .flatMap((w) => {
      chargeSteps(w.points.length);
      return segmentsOfWall(w)
        .filter((s) => !s.arc)
        .map((seg) => ({ seg, top: w.height }));
    });
  const near = costedOverlapIndex(
    found.map(({ seg: { a, b, thickness: t } }) => ({
      minX: Math.min(a.x, b.x) - t,
      minY: Math.min(a.y, b.y) - t,
      maxX: Math.max(a.x, b.x) + t,
      maxY: Math.max(a.y, b.y) + t,
    })),
    charge,
  );
  return ({ at, width, host, _head }) => {
    const r = width / 2 + host!.thickness / 2 + CAVITY_MM + 2;
    const head = Math.min(_head ?? DOOR_HEAD, ir.storeyHeight);
    return near({ minX: at.x - r, minY: at.y - r, maxX: at.x + r, maxY: at.y + r })
      .map((i) => found[i]!)
      .filter((f) => f.top >= head)
      .map((f) => f.seg);
  };
}

/**
 * The stretches of a glazed door's clear span, on one side (`way` is -1 or 1 along the wall's normal), that look
 * across a cavity at a wall with an indoor room behind it. The wall runs within 60° of the door's own, at most
 * {@link CAVITY_MM} of air away, and the room starts within as much of its far face: what lies beyond is read
 * off that wall as off the door's ({@link frontSpans}).
 */
function behindCavity(
  door: RDoor,
  way: -1 | 1,
  span: number,
  walls: readonly WallSegment[],
  rooms: Map<string, RoomBox>,
  tol: number,
  outdoors: (id: string) => boolean,
): Span[] {
  const host = door.host!;
  const t = segmentDirAt(host, door.at);
  const out = normal(t);
  const local = (p: Point): Point => {
    const d = difference(p, door.at);
    return pointAt(innerProduct(d, t), way * innerProduct(d, out));
  };
  return walls.flatMap((seg) => {
    const [a, b] = [local(seg.a), local(seg.b)];
    const du = b.x - a.x;
    const cos = Math.abs(du) / Math.hypot(du, b.y - a.y);
    if (!(cos >= 0.5)) return [];
    const m = (b.y - a.y) / du;
    let lo = Math.max(-span / 2, Math.min(a.x, b.x));
    let hi = Math.min(span / 2, Math.max(a.x, b.x));
    // Its centreline runs beyond the door's own, and its near face within a cavity of the door's face.
    const slack = Math.max(slopeSlack(host), slopeSlack(seg));
    const far = host.thickness / 2 + CAVITY_MM + seg.thickness / 2 / cos + slack + VERTEX_EPS;
    if (m === 0) {
      if (a.y <= VERTEX_EPS || a.y > far) return [];
    } else {
      const [p, q] = [a.x + (VERTEX_EPS - a.y) / m, a.x + (far - a.y) / m];
      lo = Math.max(lo, Math.min(p, q));
      hi = Math.min(hi, Math.max(p, q));
    }
    if (hi - lo <= VERTEX_EPS) return [];
    const u = (lo + hi) / 2;
    const v = way * (a.y + m * (u - a.x));
    const at = pointAt(door.at.x + t.x * u + out.x * v, door.at.y + t.y * u + out.y * v);
    // `frontSpans` leaves the jambs of its pane out; give them back.
    const clear = (hi - lo) / cos;
    const pane = { at, host: seg, width: clear + 2 * Math.min(JAMB_PROBE_INSET_MM, clear / 2) };
    // `frontSpans` reads 1 mm past its reach.
    const reach = Math.max(tol, CAVITY_MM + seg.thickness / 2 + slack + VERTEX_EPS - 1);
    const dir = segmentDirAt(seg, at);
    const beyond = way * innerProduct(normal(dir), out) > 0 ? 1 : 0;
    // Back onto the door's own line: a wall can be written either way along it.
    const scale = innerProduct(dir, t);
    return frontSpans(pane, rooms, reach)
      [beyond].filter((s) => !outdoors(s.id))
      .map((s) => {
        const [p, q] = [u + s.lo * scale, u + s.hi * scale];
        return { lo: Math.max(lo, Math.min(p, q)), hi: Math.min(hi, Math.max(p, q)) };
      });
  });
}

/** The length (mm) the spans cover together, each stretch once. */
function covered(spans: readonly Span[]): number {
  charge(spans.length * Math.ceil(Math.log2(spans.length + 1)));
  let total = 0;
  let end = -Infinity;
  for (const { lo, hi } of [...spans].sort((a, b) => a.lo - b.lo)) {
    total += Math.max(0, hi - Math.max(lo, end));
    end = Math.max(end, hi);
  }
  return total;
}

/** One side of an opening's wall: the rooms the opening fronts there and the clear millimetres of each. */
type Side = ReadonlyMap<string, number>;

/**
 * The storey's {@link OtherLight}. A `glazed_sliding` door lights every room a window in its place would
 * serve ({@link fronts}), as long as daylight reaches the other side of its wall: part of a room
 * read as open to the sky is there (a terrace, not a winter garden, which has a roof), or no indoor room is,
 * or more of its clear span is left empty than a partition between two rooms takes up. A stretch facing a
 * wall across a narrow cavity, with an indoor room behind it, is not empty ({@link behindCavity}). One between
 * two rooms indoors lights neither, and a window there does not either (RM9.936); the cavity is not read for
 * a window. A window in no wall has no other side to read and counts. A partition can face a courtyard drawn as a gap. The gap admits light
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
  const clearSpan = (e: RDoor | RWindow): number => e.width - 2 * Math.min(JAMB_PROBE_INSET_MM, e.width / 4);
  // Which rooms does daylight reach through the window `e`: those with the other side of the wall, from there, daylit.
  const reached = (e: RWindow, [minus, plus]: readonly [Side, Side]): ((id: string) => boolean) => {
    const span = clearSpan(e);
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
  const ontoPorch = new Map<string, (RWindow | RDoor)[]>();
  const seesPorch = (id: string, e: RWindow | RDoor) => {
    chargeSteps(1);
    const list = ontoPorch.get(id);
    if (list) list.push(e);
    else ontoPorch.set(id, [e]);
  };
  const openSided = openPorches(ir, rooms, tol, outdoors);
  // Rooms `ids` get no light from the sides they look at: is one of the rooms there open to the outside? A room
  // with an open side of its own stands in a plan whose walls are not all drawn, where a missing wall says nothing.
  const facePorch = (e: RWindow | RDoor, ids: Iterable<string>, [minus, plus]: readonly [Side, Side]) => {
    for (const id of ids) {
      const ahead = [...(minus.has(id) ? plus.keys() : []), ...(plus.has(id) ? minus.keys() : [])];
      if (ahead.some((k) => k !== id && openSided(k)) && !openSided(id)) seesPorch(id, e);
    }
  };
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
      if (dark.length > 0) {
        indoorWindows.set(e, new Set(dark));
        facePorch(e, dark, sides);
      }
      continue;
    }
    if (e.kind !== "door" || e.doorKind !== "glazed_sliding") continue;
    if (!e.host || e._foot || !isOnHost(e)) {
      const { between, ambiguous } = connectorConnection(e, roomRects, tol);
      if (ambiguous || between.length !== 2) continue;
      for (const [i, id] of between.entries()) {
        const other = between[1 - i]!;
        if (!roomRects.has(id)) continue;
        if (other === EXTERIOR_NODE || outdoors(other)) credit(id, e);
        else if (openSided(other) && !openSided(id)) seesPorch(id, e);
      }
      continue;
    }
    const sides = frontage(e, roomRects, tol);
    const span = clearSpan(e);
    const daylit = (i: 0 | 1) => {
      if ([...sides[i].keys()].some(outdoors)) return true;
      const beside = frontSpans(e, roomRects, tol)[i];
      const indoor = covered(beside);
      if (indoor > 0 && span - indoor <= tol) return false;
      wallsNear ??= standingWalls(ir);
      const hidden = behindCavity(e, i === 0 ? -1 : 1, span, wallsNear(e), roomRects, tol, outdoors);
      const dark = hidden.length > 0 ? covered([...beside, ...hidden]) : indoor;
      return dark === 0 || span - dark > tol;
    };
    // Each side is read once, and only when a room there asks.
    const lit: [boolean?, boolean?] = [];
    const looksOut = (i: 0 | 1): boolean => {
      lit[i] ??= daylit(i === 0 ? 1 : 0);
      return lit[i];
    };
    for (const id of roomRects.keys())
      if (fronts(e, id, roomRects, tol)) {
        if (([0, 1] as const).some((i) => sides[i].has(id) && looksOut(i))) credit(id, e);
        else facePorch(e, [id], sides);
      }
  }
  return { glazedDoors, roofLit, indoorWindows, ontoPorch };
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
