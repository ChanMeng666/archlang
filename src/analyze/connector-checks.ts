/**
 * What a door's leaf, landing or window does to the rooms beside it, for `lint()`.
 * Apart because the playground's compiler and describe chunks take whole files (`src/compile-path.ts`, `src/describe-path.ts`), and neither reads this.
 */
import type { Point } from "../ast.js";
import { wallFaceProbes, type WallSegment } from "../geometry.js";
import { DEFAULT_TOL, type RoomBox } from "./rooms.js";
import { charge } from "./ring-charge.js";
import {
  pathLengthInRoom,
  faceArc,
  arcLengthInRoom,
  alongHost,
  faceProbe,
  connectorFaces,
  connectorConnection,
  isOnHost,
  thickHost,
} from "./connectors.js";
import type { AccessConnector } from "./connectors.js";
import { arcWindowRoom, openingContact, roomsAtOpening } from "./connector-facts.js";
import { perimeterReach } from "./edge-cover.js";

export { activeLeafWidth } from "../opening-junctions.js";

/** An opening blocks a site at the host's face. Extra reach is across a straight wall only,
 * so a thick perpendicular return cannot reserve a stretch along the adjoining side. */
export function openingOnEdge(
  c: Pick<AccessConnector, "at" | "host">,
  horizontal: boolean,
  fixed: number,
  tol: number,
): boolean {
  const axis = horizontal ? "y" : "x";
  if (Math.abs(c.at[axis] - fixed) <= tol) return true;
  const h = c.host;
  if (!h || h.arc || h.thickness / 2 <= tol || Math.abs(h.a[axis] - h.b[axis]) >= 1e-6) return false;
  const reach = perimeterReach(h.thickness, tol);
  return Math.abs(c.at[axis] - fixed) <= reach && Math.abs(h.a[axis] - fixed) <= reach && isOnHost(c);
}

/**
 * The length (mm) of `box`'s floor along one face of a connector's host, between the run
 * offsets `from` and `to` (mm from `at`): the probe path {@link connectorFaces} measures a
 * face's `cover` over, cut to a sub-range of it. `W_CONNECTOR_AMBIGUOUS` uses it to take a
 * meeting wall's body out of a straddled room's cover.
 */
export function faceLengthInRoom(
  host: NonNullable<AccessConnector["host"]>,
  at: Point,
  from: number,
  to: number,
  side: "minus" | "plus",
  box: RoomBox,
  tol: number,
): number {
  const { dist, arc } = faceProbe({ host, at }, tol);
  if (arc) return arcLengthInRoom(faceArc(arc, at, from, to, side, dist), box);
  const path = [from, (from + to) / 2, to].map((s) => wallFaceProbes(host, alongHost(host, at, s), dist)[side]);
  return pathLengthInRoom(path, box);
}

/**
 * The doorway's face on one side of its host wall, half the host's thickness from the
 * centreline: `[jamb, centre, jamb]`, the jambs at the ends of the connector's width along
 * the host run (on the arc itself for a curved host). The same three stations
 * {@link connectorFaces} probes, set on the face rather than past it; a distance from the
 * doorway into a room is measured from this path.
 */
export function connectorFacePath(
  c: Pick<AccessConnector, "at"> & { host: NonNullable<AccessConnector["host"]>; width: number },
  side: "minus" | "plus",
): [Point, Point, Point] {
  const d = c.host.thickness / 2;
  const half = c.width / 2;
  return [
    wallFaceProbes(c.host, alongHost(c.host, c.at, -half), d)[side],
    wallFaceProbes(c.host, c.at, d)[side],
    wallFaceProbes(c.host, alongHost(c.host, c.at, half), d)[side],
  ];
}

/** Keep the nearest floor on each side. Only search across a gap
 * for a hint when the sample just past that face was empty. */
function hintFaces(
  c: Pick<AccessConnector, "at" | "host"> & { width?: number },
  rooms: Map<string, RoomBox>,
  tol: number,
) {
  // Only the centre holders matter here. Do not measure the clear span.
  const centre = { at: c.at, host: c.host };
  const near = connectorFaces(centre, rooms, charge, tol)!;
  if (thickHost(c, tol) && (!near[0].holders.length || !near[1].holders.length)) {
    const far = connectorFaces(centre, rooms, charge, "beyond")!;
    if (!near[0].holders.length) near[0] = far[0];
    if (!near[1].holders.length) near[1] = far[1];
  }
  return near;
}

/**
 * Does connector `c` open from room `id` onto no floor at all: on its host, the face probe on
 * one side of the host lands on room `id`'s floor and the other on no room's floor
 * ({@link connectorFaces})? Only then is "there is no floor behind it" a fact; a connector
 * whose far face holds a room it does not touch (beyond a thick wall's face)
 * joins nothing for another reason. `W_ROOM_UNREACHABLE` reads it.
 */
export function opensOntoNoFloor(
  c: Pick<AccessConnector, "at" | "host"> & { width?: number },
  id: string,
  roomRects: Map<string, RoomBox>,
  tol = DEFAULT_TOL,
): boolean {
  if (!isOnHost(c)) return false;
  const [a, b] = hintFaces(c, roomRects, tol);
  return (a.holders.length === 0 && b.holders.includes(id)) || (b.holders.length === 0 && a.holders.includes(id));
}

/**
 * The two rooms connector `c` stands between, on its straight host, while they are drawn too far from it to be
 * joined: beyond both the wall face and the edge tolerance from its point on the wall's line (`settleOnLine`).
 * `null` for any other connector: one whose wall has no floor behind it
 * ({@link opensOntoNoFloor}), one off its wall, one within reach of both rooms, and one where three rooms meet, there
 * or across from it (`W_CONNECTOR_AMBIGUOUS`). `W_ROOM_UNREACHABLE` and `W_ROOM_DISCONNECTED` read it (RM9.141).
 */
export function missedRooms(
  c: Pick<AccessConnector, "at" | "host" | "_foot"> & { width?: number },
  roomRects: Map<string, RoomBox>,
  tol: number,
): [string, string] | null {
  const { host } = c;
  if (!host || host.arc || c._foot || !isOnHost(c)) return null;
  // Look for the room the author drew beyond reach. Only connectorConnection
  // below decides whether this opening actually joins it.
  const faces = hintFaces(c, roomRects, tol);
  // Where two rooms meet on a face, either could be meant.
  if (faces.some((f) => f.holders.length !== 1)) return null;
  const [a, b] = [faces[0].holders[0]!, faces[1].holders[0]!];
  if (a === b) return null;
  const { reached: touching } = roomsAtOpening(c, roomRects, tol);
  if (touching.includes(a) && touching.includes(b)) return null;
  const { between, ambiguous } = connectorConnection(c, roomRects, tol);
  return ambiguous || (between.includes(a) && between.includes(b)) ? null : [a, b];
}

/**
 * Does window `w` serve room `id`: on that room's perimeter (every room it touches, so a
 * window on a shared straight wall serves both, as the daylight rules always read it), or,
 * on an arc edge no room touches, attributed to it by {@link arcWindowRoom}? The lint side of
 * `describe().windows[].room`, which is the first room the window's point touches
 * ({@link roomsAtOpening}) or else that same {@link arcWindowRoom} answer.
 */
export function windowServesRoom(
  w: { at: Point; width: number; host: WallSegment | null },
  id: string,
  roomRects: Map<string, RoomBox>,
  tol: number,
  segs: readonly WallSegment[] = [],
): boolean {
  const box = roomRects.get(id);
  if (!box) return false;
  if (openingContact(w, box, roomRects, tol)) return true;
  if (!w.host?.arc || roomsAtOpening(w, roomRects, tol).reached.length > 0) return false;
  return arcWindowRoom({ at: w.at, width: w.width, host: w.host }, roomRects, tol, segs) === id;
}
