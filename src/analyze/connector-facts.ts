/**
 * What a connector or window does for the rooms beside it, for `lint()` and `describe()`.
 * Apart because the playground's compiler chunk takes whole files (`src/compile-path.ts`), and no compile reads this.
 * Charges the step meter for the floor and edge reads of a window's or door's room.
 */
import { pointAt, translated } from "../algebra/coordinates.js";
import type { Point } from "../ast.js";
import { distPointToWallSegment, type WallSegment } from "../geometry.js";
import { charge } from "./ring-charge.js";
import { chargeSteps } from "../expr.js";
import type { RoomBox } from "./rooms.js";
import { pointInRoomBox, pointOnRoomEdge } from "./rooms.js";
import { connectorFaces, type FaceReading, openingReach, roomOfFace, thickHost } from "./connectors.js";
import { fronts, type HostedPoint, openingContact, type Pane } from "./frontage.js";
import { around, boundsOfRoom, nearby, roomCandidates } from "./room-index.js";

export { openingContact };

/** Do the open segments p1–p2 and q1–q2 cross (a proper crossing, not a touch)? */
function segmentsCross(p1: Point, p2: Point, q1: Point, q2: Point): boolean {
  const d1 = (q2.x - q1.x) * (p1.y - q1.y) - (q2.y - q1.y) * (p1.x - q1.x);
  const d2 = (q2.x - q1.x) * (p2.y - q1.y) - (q2.y - q1.y) * (p2.x - q1.x);
  const d3 = (p2.x - p1.x) * (q1.y - p1.y) - (p2.y - p1.y) * (q1.x - p1.x);
  const d4 = (p2.x - p1.x) * (q2.y - p1.y) - (p2.y - p1.y) * (q2.x - p1.x);
  return ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0));
}

/**
 * The room a window on an ARC wall edge serves, from the shape — or `null` (plan-soundness
 * PS0.12). Asked only for a window whose point no room's edge touches: one that a room edge
 * touches keeps the first such room, as every window always has.
 *
 * 1. **The faces.** At the window centre and just inside its jambs, follow the arc's
 *    normal on both sides ({@link connectorFaces}). On a thick host read 1 mm past the
 *    faces first. Only when both centre probes miss, try one full wall thickness from
 *    the centreline, the ordinary distance on thinner walls. A floor tracing the arc
 *    may leave a small gap behind the face. Only a window can use this second reading.
 *    A shared boundary goes to the room covering more of the span. Break ties, and a choice
 *    between the two faces, by id, never by the order the rooms are written in.
 * 2. **The bay.** A room drawn to the arc's CHORD leaves the bay between chord and curve on
 *    no room's floor, so neither probe lands anywhere. Then the probe is carried on along the
 *    concave normal (towards the arc's centre) to where it crosses the chord, and one wall
 *    thickness past it. The first room by id whose floor holds that point and whose edge holds the crossing serves the window (the bay opens into it there), provided
 *    no other wall runs between the window and the probe: a wall standing on the chord at the
 *    crossing, or crossing the way in, closes the bay off, and the window then serves no
 *    room. The window's CENTRE decides, as it does on a straight wall: a bay whose chord two
 *    rooms share goes to the room in front of the window's centre.
 *
 * `null` when neither step names a room. A room's bounding box only filters candidates in the
 * face probes. The floor shape decides which room the window serves.
 * Charge the active ring meter before each pass, including a second face reading.
 */
export function arcWindowRoom(
  w: { at: Point; width: number; host: WallSegment },
  roomRects: Map<string, RoomBox>,
  tol: number,
  segs: readonly WallSegment[],
  pay: (reads: number) => void = charge,
): string | null {
  const host = w.host;
  const arc = host.arc;
  if (!arc) return null;
  let [minus, plus] = connectorFaces(w, roomRects, pay, tol)!;
  if (!minus.holders.length && !plus.holders.length && thickHost(w, tol)) {
    [minus, plus] = connectorFaces(w, roomRects, pay, "beyond")!;
  }
  // On a shared centre each comparison can look up two spans in the cover list.
  for (const face of [minus, plus]) {
    const n = face.holders.length;
    if (n) pay(n + 2 * (n - 1) * face.cover.length);
  }
  const [a, b] = [minus, plus].map((f: FaceReading) => roomOfFace({ ...f, holders: [...f.holders].sort() }));
  if (a !== undefined || b !== undefined) return firstId(a, b)!;
  // The bay: along the concave normal from the window centre to the chord a–b.
  const ux0 = arc.center.x - w.at.x;
  const uy0 = arc.center.y - w.at.y;
  const ul = Math.hypot(ux0, uy0);
  if (ul === 0) return null;
  const u = pointAt(ux0 / ul, uy0 / ul);
  const cx = arc.b.x - arc.a.x;
  const cy = arc.b.y - arc.a.y;
  const den = u.x * cy - u.y * cx;
  if (den === 0) return null; // the normal runs along the chord
  const t = ((arc.a.x - w.at.x) * cy - (arc.a.y - w.at.y) * cx) / den;
  const s = ((arc.a.x - w.at.x) * u.y - (arc.a.y - w.at.y) * u.x) / den;
  if (!(t > 0) || s < 0 || s > 1) return null; // the chord is not ahead of the window
  const crossing = translated(w.at, u, t);
  const reach = t + Math.max(host.thickness, 1);
  const probe = translated(w.at, u, reach);
  // No other wall between the window and the probe: crossing it, or standing on the chord.
  pay(segs.length);
  for (const g of segs) {
    if (g.wallId === host.wallId && g.index === host.index) continue;
    if (distPointToWallSegment(crossing, g) <= g.thickness / 2) return null;
    if (!g.arc && segmentsCross(w.at, probe, g.a, g.b)) return null;
  }
  pay(roomRects.size);
  let found: string | undefined;
  for (const [id, box] of roomRects) {
    pay(2 * (box.poly?.length ?? 4));
    if (pointInRoomBox(probe, box) && pointOnRoomEdge(crossing, box, tol)) found = firstId(found, id);
  }
  return found ?? null;
}

const firstId = (a: string | undefined, b: string | undefined) =>
  a === undefined || (b !== undefined && b < a) ? b : a;

/**
 * A centre can reach a wall face beyond the ordinary edge tolerance. Use the
 * same envelope for the opening search and for both first-floor probes, with
 * one millimetre of slack at closed boundaries. Only openingContact decides.
 */
export function onPerimeter<T extends { el: HostedPoint }>(links: T[], rooms: Map<string, RoomBox>, tol: number) {
  const ranges = links.map(({ el }) => around(el.at, Math.max(0, openingReach(el, tol)) + 1));
  const near = nearby(ranges);
  let floors: ReturnType<typeof roomCandidates> | undefined;
  return (box: RoomBox) => {
    const hits: { link: T; at: Point }[] = [];
    for (const i of near(boundsOfRoom(box))) {
      const link = links[i]!;
      const at = openingContact(link.el, box, rooms, tol, () => {
        floors ??= roomCandidates(rooms);
        return floors(ranges[i]!);
      });
      if (at) hits.push({ link, at });
    }
    return hits;
  };
}

/** The two openingFloors probes have no pay callback. Include the room scan
 * and firstFloor's point and edge reads, including at the exact threshold. */
export function chargeFloorProbes(thickness: number, tol: number, rooms: number, corners: number) {
  if (thickness >= 2 * tol) chargeSteps(2 * (rooms + 3 * corners));
}

/** The original edge contacts and the rooms reached at a wall face, both in source order. */
export function roomsAtOpening(c: HostedPoint, rooms: Map<string, RoomBox>, tol: number) {
  const touching: string[] = [];
  const reached: string[] = [];
  for (const [id, box] of rooms) {
    const p = openingContact(c, box, rooms, tol);
    if (p === c.at) touching.push(id);
    if (p) reached.push(id);
  }
  return { touching, reached };
}

/** Every room a window serves, in room order: the rooms it {@link fronts}, or else the one the shape of an
 *  arc gives it ({@link arcWindowRoom}). `segs` is read only for the latter. */
export function roomsOfWindow(
  w: Pane & { host: WallSegment | null },
  rooms: Map<string, RoomBox>,
  tol: number,
  segs: () => readonly WallSegment[],
  pay?: (reads: number) => void,
): { ids: string[]; edge: boolean } {
  const ids = [...rooms.keys()].filter((id) => fronts(w, id, rooms, tol));
  if (ids.length > 0 || !w.host?.arc) return { ids, edge: true };
  const id = arcWindowRoom({ at: w.at, width: w.width, host: w.host }, rooms, tol, segs(), pay);
  return { ids: id === null ? [] : [id], edge: false };
}
