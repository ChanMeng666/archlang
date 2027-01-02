/**
 * Room geometry leaves of the analysis layer: a room's box and ring, its area, the
 * point-in-room and edge-touch tests, and the room-use predicates.
 *
 * Invariant: imports no value from `ir.ts`, `parser.ts` or `analyze.ts` (types only), so
 * the sheet and schedule modules can read these without a runtime import cycle
 * (`test/no-value-cycles.test.ts`). Pure and deterministic; charges the step meter: none.
 * `analyze.ts` re-exports everything here, so existing importers are untouched.
 */

import type { Point } from "../ast.js";
import type { WallSegment } from "../geometry.js";
import { roomEdges, type RoomShape } from "../geometry/room-ring.js";
import type { BBox } from "../geometry/rect.js";
import { pointInRect } from "../geometry/rect.js";
import { pointInPolygon, pointOnPolygonEdge, rectRing, VERTEX_EPS } from "../geometry/polygon.js";

/** Default mm tolerance for edge-touch / point-on-edge tests (fixed: it follows no wall's thickness). */
export const DEFAULT_TOL = 200;

/**
 * Perpendicular reach from a centreline to a room edge. Imperial lengths round
 * independently to mm (21in = 533, 10.5in = 267). Only a half ending in .5
 * needs the extra half millimetre. Keep fractional metric walls exact. A
 * displaced arc spends part of that reach on the distance between centres.
 */
export function wallReach(thickness: number, tol: number, offset = 0): number {
  const half = thickness / 2;
  const face = half > tol && half % 1 === 0.5 ? half + 0.5 : half;
  return Math.max(tol, face - offset + VERTEX_EPS);
}

/**
 * A room's extent for the analysis layer: its bounding box, plus the floor RING when
 * the room is polygonal. Carrying the ring on the box — rather than threading a
 * second map through a dozen signatures — is what keeps a rectangular plan's behaviour
 * (and its bytes) untouched: `poly` is simply absent, and every `x/y/w/h` reader is
 * unchanged. The shape-aware helpers below (`roomsAdjacent`, `pointOnRoomEdge`,
 * `pointInRoomBox`) check `poly` first and fall back to the historical rect arithmetic.
 */
export type RoomBox = BBox & { poly?: Point[]; edges?: RoomShape["edges"] };

type FloorShape = RoomShape & { poly?: Point[] };

/** The {@link RoomBox} of a resolved room, on the wall faces its written lengths meet
 * (`RRoom._contact`). For a curved room, also keep the exact boundary for face contact. */
export function roomBox(r: FloorShape & { _contact?: FloorShape }): RoomBox {
  r = r._contact ?? r;
  const box: RoomBox = { x: r.at.x, y: r.at.y, w: r.size.w, h: r.size.h };
  if (r.poly) box.poly = r.poly;
  // A face can be tangent to the true arc between two vertices of the floor ring.
  if (r.circle || r.edges) box.edges = roomEdges(r);
  return box;
}

/** The box of a room as it is drawn. What two rooms share is one line there, where their faces on a
 * wall that runs beside part of it step (`src/analyze/written-contacts.ts`). */
export const drawnRoomBox = ({ at, size, poly, circle, edges }: FloorShape): RoomBox =>
  roomBox({ at, size, poly, circle, edges });

/**
 * The room's floor as a ring: its polygon, or its rectangle's four corners. Takes a
 * {@link RoomBox} (`x`/`y`/`w`/`h` plus `poly`). The room-ring seam's `roomRing`
 * (`src/geometry/room-ring.ts`) is the same ring read off a room's own shape fields
 * (`at`/`size`/`poly`); the two names are distinct exports of distinct modules, and
 * agree on every room (`roomBox(r)` carries the same `poly` and the same box).
 */
export const roomRing = (b: RoomBox): Point[] => b.poly ?? rectRing(b);

/** Exact boundary for shared runs and connector face probes. */
export const floorEdges = (box: RoomBox) => box.edges ?? roomEdges({ at: box, size: box, poly: box.poly });

/** A room's exact floor area in mm² (`src/geometry/room-ring.ts`, the room-ring seam). */
export { roomAreaMm2 } from "../geometry/room-ring.js";

/** Is the point inside the room's floor (closed bounds — the boundary counts)? */
export function pointInRoomBox(p: Point, b: RoomBox): boolean {
  return b.poly ? pointInPolygon(p.x, p.y, b.poly) : pointInRect(p.x, p.y, b);
}

/**
 * How far (mm) a fixture's footprint may hang outside the room it declares before the
 * `in <room>` reads as wrong.
 *
 * A room's outline is drawn on wall CENTRELINES, so a piece pushed against a room edge
 * legitimately shares the wall band with whatever is on the other side: 100 mm is half
 * the 200 mm shell every shipped example draws, which is the deepest such overlap an
 * honest placement produces. Well above grid-snap noise, and far below "this piece is
 * standing in the next room".
 */
export const ROOM_CONTAINMENT_SLACK_MM = 100;

/** Does point `p` lie on the perimeter of a room (within tolerance)? A polygon room
 *  is measured against its own edges; a rectangle keeps the historical test. This is
 *  what attributes a door/window to the room(s) it opens onto, so a door on a polygon
 *  room's wall connects that room exactly as it would a rectangular one. */
export function pointOnRoomEdge(p: Point, r: RoomBox, tol: number): boolean {
  if (r.poly) return pointOnPolygonEdge(p, r.poly, tol);
  const side = (x: number, lo: number, w: number, y: number, top: number, h: number) =>
    (Math.abs(x - lo) <= tol || Math.abs(x - (lo + w)) <= tol) && y >= top - tol && y <= top + h + tol;
  return side(p.x, r.x, r.w, p.y, r.y, r.h) || side(p.y, r.y, r.h, p.x, r.x, r.w);
}

/**
 * Ids of the rooms whose perimeter point `p` sits on (within tolerance). Iterates
 * `roomRects` in insertion order so callers get a stable, element-ordered list:
 * ≤2 ids for a door on a shared partition, 1 for a window on an exterior wall.
 */
export function roomsAtPoint(p: Point, roomRects: Map<string, RoomBox>, tol: number): string[] {
  const out: string[] = [];
  for (const [id, rect] of roomRects) {
    if (pointOnRoomEdge(p, rect, tol)) out.push(id);
  }
  return out;
}

/** Outside is always first. No authored, numbered or instance-qualified room id contains a #. */
export const EXTERIOR_NODE = "#exterior";

/**
 * The one or two spaces a door connects: room ids, and/or {@link EXTERIOR_NODE}
 * when the door sits on an outer wall with open space on one side. This is the
 * adjacency-via-doors edge that both {@link import("../describe-full.js").describe} (for its
 * `between` field) and the connectivity lint rules build their room graph from.
 */
export function doorConnections(
  d: { at: Point; host: ({ category: string } & Partial<WallSegment>) | null },
  roomRects: Map<string, RoomBox>,
  tol: number,
  touching = roomsAtPoint(d.at, roomRects, tol),
): string[] {
  const onExterior = d.host?.category === "exterior";
  return touching.length >= 2 ? touching.slice(0, 2) : onExterior ? [EXTERIOR_NODE, ...touching] : touching;
}
