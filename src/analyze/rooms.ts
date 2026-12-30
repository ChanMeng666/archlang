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
import { pointInPolygon, pointOnPolygonEdge, rectRing } from "../geometry/polygon.js";

/** Default mm tolerance for edge-touch / point-on-edge tests (≈ one partition wall). */
export const DEFAULT_TOL = 200;

/**
 * A room's extent for the analysis layer: its bounding box, plus the floor RING when
 * the room is polygonal. Carrying the ring on the box — rather than threading a
 * second map through a dozen signatures — is what keeps a rectangular plan's behaviour
 * (and its bytes) untouched: `poly` is simply absent, and every `x/y/w/h` reader is
 * unchanged. The shape-aware helpers below (`roomsAdjacent`, `pointOnRoomEdge`,
 * `pointInRoomBox`) check `poly` first and fall back to the historical rect arithmetic.
 */
export type RoomBox = BBox & { poly?: Point[]; edges?: RoomShape["edges"] };

/** The {@link RoomBox} of a resolved room. For a curved room, also keep the exact boundary for face contact. */
export function roomBox(r: RoomShape & { poly?: Point[] }): RoomBox {
  const box: RoomBox = { x: r.at.x, y: r.at.y, w: r.size.w, h: r.size.h };
  if (r.poly) box.poly = r.poly;
  // A face can be tangent to the true arc between two vertices of the floor ring.
  if (r.circle || r.edges) box.edges = roomEdges(r);
  return box;
}

/**
 * The room's floor as a ring: its polygon, or its rectangle's four corners. Takes a
 * {@link RoomBox} (`x`/`y`/`w`/`h` plus `poly`). The room-ring seam's `roomRing`
 * (`src/geometry/room-ring.ts`) is the same ring read off a room's own shape fields
 * (`at`/`size`/`poly`); the two names are distinct exports of distinct modules, and
 * agree on every room (`roomBox(r)` carries the same `poly` and the same box).
 */
export const roomRing = (b: RoomBox): Point[] => b.poly ?? rectRing(b);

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
  const onLeftRight =
    (Math.abs(p.x - r.x) <= tol || Math.abs(p.x - (r.x + r.w)) <= tol) && p.y >= r.y - tol && p.y <= r.y + r.h + tol;
  const onTopBottom =
    (Math.abs(p.y - r.y) <= tol || Math.abs(p.y - (r.y + r.h)) <= tol) && p.x >= r.x - tol && p.x <= r.x + r.w + tol;
  return onLeftRight || onTopBottom;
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
  // Imperial literals round separately to whole mm: 21in gives a 533 mm wall,
  // but 10.5in puts the floor at 267. Only fill missing contacts on the exact
  // rounded faces of an odd-mm wall. Never search sideways past a jamb.
  const { a, b, arc, thickness = 0 } = d.host ?? {};
  const half = thickness / 2;
  if (touching.length < 2 && !arc && a && b && half > tol && half % 1 === 0.5) {
    const horizontal = a.y === b.y;
    const along = horizontal ? "x" : "y";
    const cross = horizontal ? "y" : "x";
    const mid = d.at[cross];
    const station = d.at[along];
    if (
      a[cross] === mid &&
      b[cross] === mid &&
      station > Math.min(a[along], b[along]) &&
      station < Math.max(a[along], b[along])
    ) {
      const found: string[] = [];
      let side = 0;
      for (const [id, r] of roomRects) {
        if (r.poly || station <= r[along] || station >= r[along] + (horizontal ? r.w : r.h)) continue;
        const lo = r[cross];
        const hi = lo + (horizontal ? r.h : r.w);
        const known = id === touching[0];
        const plus = known ? lo <= mid + half && hi > mid + half : lo === mid + half + 0.5;
        const minus = known ? hi >= mid - half && lo < mid - half : hi === mid - half - 0.5;
        if (plus === minus) continue;
        const sign = plus ? 1 : -1;
        if (side === sign || found.length === 2) {
          found.length = 0;
          break;
        }
        side = sign;
        found.push(id);
      }
      if (!touching.length || found.includes(touching[0]!)) touching = found;
    }
  }
  return touching.length >= 2 ? touching.slice(0, 2) : onExterior ? [EXTERIOR_NODE, ...touching] : touching;
}
