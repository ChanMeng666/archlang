/**
 * What a door's leaf, landing or window does to the rooms beside it, for `lint()`.
 * Apart because the playground's compiler and describe chunks take whole files (`src/compile-path.ts`, `src/describe-path.ts`), and neither reads this.
 */
import type { Point } from "../ast.js";
import { wallFaceProbes, type WallSegment } from "../geometry.js";
import type { RoomBox } from "./rooms.js";
import { pointOnRoomEdge, roomsAtPoint } from "./rooms.js";
import { pathLengthInRoom, alongHost, connectorFaces, connectorConnection, isOnHost } from "./connectors.js";
import type { AccessConnector } from "./connectors.js";
import { arcWindowRoom } from "./connector-facts.js";

/**
 * The width a person passes through: a `double` door's one active leaf, half its width (the
 * ADA 2010 Standards 404.2.3: "for a pair of doors, at least one of the active leaves" gives the
 * clear width), or the half a `glazed_sliding` door's one moving panel leaves when it parks over
 * the fixed one, else the whole width. Read by `W_DOOR_CLEARANCE` and by every connector's clear
 * width (`connectorClearWidth`), so `W_PATH_TOO_NARROW` reads the leaf too.
 */
export function activeLeafWidth(d: { width: number; doorKind?: string }): number {
  return d.doorKind === "double" || d.doorKind === "glazed_sliding" ? d.width / 2 : d.width;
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
): number {
  const dist = Math.max(host.thickness, 1);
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

/**
 * Does connector `c` open from room `id` onto no floor at all: on its host, the face probe on
 * one side of the host lands on room `id`'s floor and the other on no room's floor
 * ({@link connectorFaces})? Only then is "there is no floor behind it" a fact; a connector
 * whose far face holds a room it does not touch (behind a thick wall drawn to its faces)
 * joins nothing for another reason. `W_ROOM_UNREACHABLE` reads it.
 */
export function opensOntoNoFloor(
  c: Pick<AccessConnector, "at" | "host"> & { width?: number },
  id: string,
  roomRects: Map<string, RoomBox>,
): boolean {
  const faces = connectorFaces(c, roomRects);
  if (faces === null || !isOnHost(c)) return false;
  const [a, b] = faces;
  return (a.holders.length === 0 && b.holders.includes(id)) || (b.holders.length === 0 && a.holders.includes(id));
}

/**
 * The two rooms connector `c` stands between, on its straight host, while they are drawn too far from it to be
 * joined: farther than `tol` from its point, which is on the wall's line (`settleOnLine`), as in a wall more than
 * twice that thick drawn between its faces. `null` for any other connector: one whose wall has no floor behind it
 * ({@link opensOntoNoFloor}), one off its wall, one within `tol` of both rooms, and one where three rooms meet, there
 * or across from it (`W_CONNECTOR_AMBIGUOUS`). `W_ROOM_UNREACHABLE` and `W_ROOM_DISCONNECTED` read it (RM9.141).
 */
export function missedRooms(
  c: Pick<AccessConnector, "at" | "host" | "_foot"> & { width?: number },
  roomRects: Map<string, RoomBox>,
  tol: number,
): [string, string] | null {
  const { host } = c;
  if (!host || host.arc || c._foot || !isOnHost(c)) return null;
  const faces = connectorFaces(c, roomRects)!;
  // Where two rooms meet on a face, either could be meant.
  if (faces.some((f) => f.holders.length !== 1)) return null;
  const [a, b] = [faces[0].holders[0]!, faces[1].holders[0]!];
  if (a === b) return null;
  const touching = roomsAtPoint(c.at, roomRects, tol);
  if (touching.includes(a) && touching.includes(b)) return null;
  const { between, ambiguous } = connectorConnection(c, roomRects, tol);
  return ambiguous || (between.includes(a) && between.includes(b)) ? null : [a, b];
}

/**
 * Does window `w` serve room `id`: on that room's perimeter (every room it touches, so a
 * window on a shared straight wall serves both, as the daylight rules always read it), or,
 * on an arc edge no room touches, attributed to it by {@link arcWindowRoom}? The lint side of
 * `describe().windows[].room`, which is the first room the window's point touches
 * ({@link roomsAtPoint}) or else that same {@link arcWindowRoom} answer.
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
  if (pointOnRoomEdge(w.at, box, tol)) return true;
  if (!w.host?.arc || roomsAtPoint(w.at, roomRects, tol).length > 0) return false;
  return arcWindowRoom({ at: w.at, width: w.width, host: w.host }, roomRects, tol, segs) === id;
}
