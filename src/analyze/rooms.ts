/**
 * Room geometry leaves of the analysis layer: a room's box and ring, its area, the
 * point-in-room and edge-touch tests, and the room-use predicates.
 *
 * Invariant: imports no value from `ir.ts`, `parser.ts` or `analyze.ts` (types only), so
 * the sheet and schedule modules can read these without a runtime import cycle
 * (`test/no-value-cycles.test.ts`). Pure and deterministic; charges the step meter: none.
 * `analyze.ts` re-exports everything here, so existing importers are untouched.
 */

import type { Point, UseKind } from "../ast.js";
import type { BBox } from "../geometry/rect.js";
import { pointInRect } from "../geometry/rect.js";
import { pointInPolygon, pointOnPolygonEdge, rectRing } from "../geometry/polygon.js";
import { classifyLabelUses } from "../vocabulary.js";

/** Default mm tolerance for edge-touch / point-on-edge tests (≈ one partition wall). */
export const DEFAULT_TOL = 200;

/** Axis-aligned rectangle of a sized element. */
export function rectOf(e: { at: Point; size: { w: number; h: number } }): BBox {
  return { x: e.at.x, y: e.at.y, w: e.size.w, h: e.size.h };
}

/**
 * A room's extent for the analysis layer: its bounding box, plus the floor RING when
 * the room is polygonal. Carrying the ring on the box — rather than threading a
 * second map through a dozen signatures — is what keeps a rectangular plan's behaviour
 * (and its bytes) untouched: `poly` is simply absent, and every `x/y/w/h` reader is
 * unchanged. The shape-aware helpers below (`roomsAdjacent`, `pointOnRoomEdge`,
 * `pointInRoomBox`) check `poly` first and fall back to the historical rect arithmetic.
 */
export type RoomBox = BBox & { poly?: Point[] };

/** The {@link RoomBox} of a resolved room — bbox for a rect, bbox + ring for a polygon. */
export function roomBox(r: { at: Point; size: { w: number; h: number }; poly?: Point[] }): RoomBox {
  const box: RoomBox = { x: r.at.x, y: r.at.y, w: r.size.w, h: r.size.h };
  if (r.poly) box.poly = r.poly;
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
 * The room that holds most of `pieces` (rectangles that together are one shape: a void's cells, a
 * shaft's footprint), or `undefined` when no room holds any. Each piece votes its area for every
 * room whose floor holds its centre, and the largest total wins. Nothing in the count reads an
 * order (CRF2): a centre on a party line is on both floors and votes for both, a room's votes are
 * added smallest first, so the total is the same whichever piece a frame lists first, and of two
 * rooms with equal totals the one whose id sorts first wins, wherever each is written.
 * `describe()`'s `voids[].room` and `W_FURNITURE_ON_VOID`'s room are both this.
 */
export function roomHoldingMost<R extends { id: string }>(
  pieces: readonly BBox[],
  rooms: readonly R[],
  boxOf: (room: R) => RoomBox | undefined,
): R | undefined {
  const votes = new Map<string, number[]>();
  for (const p of pieces) {
    const c = { x: p.x + p.w / 2, y: p.y + p.h / 2 };
    for (const r of rooms) {
      const b = boxOf(r);
      if (b === undefined || !pointInRoomBox(c, b)) continue;
      const cast = votes.get(r.id);
      if (cast) cast.push(p.w * p.h);
      else votes.set(r.id, [p.w * p.h]);
    }
  }
  let best: R | undefined;
  let bestTotal = 0;
  for (const r of rooms) {
    const cast = votes.get(r.id);
    if (!cast) continue;
    let total = 0;
    for (const a of cast.sort((x, y) => x - y)) total += a;
    if (total > bestTotal || (total === bestTotal && best !== undefined && r.id < best.id)) {
      best = r;
      bestTotal = total;
    }
  }
  return best;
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

/**
 * The function(s) a room is classified as. Explicit `uses …` are authored intent
 * and win; otherwise we fall back to a conservative keyword match on the label (or
 * id). Returns a set (a studio is `living kitchen`).
 *
 * The keyword match is the shared closed vocabulary in `src/vocabulary.ts`
 * ({@link classifyLabelUses}) — the token-bounded, data-driven form of the label
 * regexes that used to live here, and the only label classifier: it emits every kind
 * it has a row for, `living` and `dining` included. Behaviour on the committed corpus
 * is pinned by `test/vocabulary-equivalence.test.ts`.
 */
export function roomUses(room: { label?: string; id: string; uses?: UseKind[] }): Set<UseKind> {
  if (room.uses && room.uses.length > 0) return new Set(room.uses);
  return new Set(classifyLabelUses(room.label ?? room.id).uses);
}

/** Does the room read as a bedroom? */
export const isBedroom = (room: { label?: string; id: string; uses?: UseKind[] }): boolean =>
  roomUses(room).has("bedroom");
/** Uses that make a room one people pass through or live in by design, whatever else it is used for. */
export const PUBLIC_USES: ReadonlySet<UseKind> = new Set<UseKind>([
  "living",
  "dining",
  "kitchen",
  "hall",
  "circulation",
  "entry",
]);

/** A bedroom with no {@link PUBLIC_USES} use beside it: the room a route to a bathroom may not cross. A
 *  studio's `uses living bedroom` is where its front door opens, so it is none (card RM9.528). */
export const isPrivateBedroom = (room: { label?: string; id: string; uses?: UseKind[] }): boolean => {
  const uses = [...roomUses(room)];
  return uses.includes("bedroom") && !uses.some((u) => PUBLIC_USES.has(u));
};

/** Does the room read as a wet room (full bath or WC)? */
export const isWetRoom = (room: { label?: string; id: string; uses?: UseKind[] }): boolean => {
  const u = roomUses(room);
  return u.has("bath") || u.has("wc");
};
/** Does the room read as a kitchen? */
export const isKitchen = (room: { label?: string; id: string; uses?: UseKind[] }): boolean =>
  roomUses(room).has("kitchen");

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

/**
 * The one or two spaces a door connects: room ids, and/or the literal `"exterior"`
 * when the door sits on an outer wall with open space on one side. This is the
 * adjacency-via-doors edge that both {@link import("../describe-full.js").describe} (for its
 * `between` field) and the connectivity lint rules build their room graph from.
 */
export function doorConnections(
  d: { at: Point; host: { category: string } | null },
  roomRects: Map<string, RoomBox>,
  tol: number,
): string[] {
  const touching = roomsAtPoint(d.at, roomRects, tol);
  const onExterior = d.host?.category === "exterior";
  return touching.length >= 2 ? touching.slice(0, 2) : onExterior ? ["exterior", ...touching] : touching;
}
