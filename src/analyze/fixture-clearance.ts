/**
 * Where a fixture stands to its walls and the space in front of it, for `lint()`.
 * Apart because the playground's compiler chunk takes whole files (`src/compile-path.ts`), and no compile reads this.
 */
import type { UseKind } from "../ast.js";
import type { Point } from "../ast.js";
import { distPointToWallSegment, segmentsOfWall, type WallLike, type WallSegment } from "../geometry.js";
import type { BBox } from "../geometry/rect.js";
import type { Arc } from "../geometry/arc.js";
import { VERTEX_EPS } from "../geometry/polygon.js";
import { backEdgeForRotate, RECT_EDGES } from "../fixture-orientation.js";
import { wallBackedEdges } from "../fixture-backing.js";
import { isWetRoom } from "./room-uses.js";

/**
 * The wet rooms `W_BATH_VIA_BEDROOM` names on one storey: reachable (`reachAll`), but not
 * without passing through a bedroom (`reachNoBed`) — and only when NO wet room on the
 * storey is reachable without one. The fault is a storey whose whole bathroom provision
 * sits behind a bedroom (`isPrivateBedroom`: a studio is none); an en-suite beside a bathroom or WC off circulation is the
 * conventional case and is not named. A WC counts as that other room because
 * {@link isWetRoom} is the one wet-room classification there is (`bath` or `wc`).
 *
 * The one definition `lint` and `suggestTopology` share, so they cannot disagree.
 */
export function wetRoomsOnlyViaBedroom(
  rooms: ReadonlyArray<{ label?: string; id: string; uses?: UseKind[] }>,
  reachAll: ReadonlySet<string>,
  reachNoBed: ReadonlySet<string>,
): ReadonlySet<string> {
  const wet = rooms.filter(isWetRoom);
  if (wet.some((r) => reachNoBed.has(r.id))) return new Set();
  return new Set(wet.filter((r) => reachAll.has(r.id)).map((r) => r.id));
}

/**
 * The activity-clearance rectangle directly in front of a fixture — the space a
 * person needs to use it. "Front" is the face opposite the symbol's back, derived
 * from its quarter-turn `rotate` (0 = back north → front south, 90 → front west, …).
 * Used by the clearance lint; returns a zero-area rect when `clearance` is 0.
 */
export function frontClearanceRect(
  f: { at: Point; size: { w: number; h: number }; rotate?: number },
  clearance: number,
): BBox {
  const { x, y } = f.at;
  const { w, h } = f.size;
  const rot = (((f.rotate ?? 0) % 360) + 360) % 360;
  switch (rot) {
    case 90:
      return { x: x - clearance, y, w: clearance, h }; // front west
    case 180:
      return { x, y: y - clearance, w, h: clearance }; // front north
    case 270:
      return { x: x + w, y, w: clearance, h }; // front east
    default:
      return { x, y: y + h, w, h: clearance }; // rot 0 → front south
  }
}

/**
 * Is any edge of `rect` backed by a wall over at least half its length (within
 * `tol` of a collinear wall centerline)? Distinguishes a fixture placed against a
 * wall from one floating in the middle of a room. `tol` should comfortably exceed a
 * wall's half-thickness (a fixture's back sits at the wall *face*, half a thickness
 * off the centerline) plus a small installation setback.
 *
 * The boolean summary of {@link wallBackedEdges} (same per-edge test, same order) —
 * kept as the entry point every existing caller already uses. Ask
 * {@link wallBackedEdges} / `backingWallForRoomEdge` instead when you need to
 * know *which* edge is backed (which way a fixture should face).
 *
 * No edge of a rectangle runs along a curve, so {@link wallBackedEdges} reads no curved wall. With
 * `rotate`, a piece also stands against one when both corners of its back are within `tol` of the
 * face of one curve, and the middle of its back within `2 * tol`: in a small round room both corners of
 * a wide piece in the middle of the floor are near the wall, and its back is not. That says only THAT it
 * stands there: which way it should face is still derived from straight walls alone.
 *
 * `pay` is asked for the comparisons of the curves near the back with each other, before they are made.
 * Refused, they are not, and the answer is true: a piece nobody judged is not reported or moved.
 */
export function isAgainstWall(
  rect: BBox,
  walls: WallLike[],
  tol: number,
  // Callers looping over many fixtures hoist the segment list once and pass it in.
  segs: readonly WallSegment[] = walls.flatMap((w) => segmentsOfWall(w)),
  rotate?: number,
  pay: (reads: number) => boolean = () => true,
): boolean {
  const backing = wallBackedEdges(rect, walls, tol, segs);
  if (RECT_EDGES.some((e) => backing[e] !== null)) return true;
  if (rotate === undefined) return false;
  const [p, q] = backCorners(rect, rotate);
  const middle = { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 };
  // Which of the three each curve has beside it: 1 and 2 the corners, 4 the middle.
  const close: Array<{ arc: Arc; has: number }> = [];
  let any = 0;
  for (const s of segs) {
    if (!s.arc) continue;
    const near = (at: Point, by: number): boolean => distPointToWallSegment(at, s) - s.thickness / 2 <= by + VERTEX_EPS;
    const has = (near(p, tol) ? 1 : 0) | (near(q, tol) ? 2 : 0) | (near(middle, 2 * tol) ? 4 : 0);
    if (has === 7) return true;
    if (has > 0) close.push({ arc: s.arc, has });
    any |= has;
  }
  if (any !== 7) return false;
  // The pieces a round wall is written in are one curve.
  if (!pay(close.length ** 2)) return true;
  return close.some((c) => close.reduce((has, d) => (sameCircle(c.arc, d.arc) ? has | d.has : has), 0) === 7);
}

/** Do two arcs lie on one circle? Each works its centre out from its own ends, and ends written in whole
 *  millimetres put it a millimetre or so off. */
const sameCircle = (a: Arc, b: Arc): boolean =>
  Math.abs(a.r - b.r) <= 1 && Math.hypot(a.center.x - b.center.x, a.center.y - b.center.y) <= 5;

/** The two corners of the edge a piece's back is on, at this quarter-turn. */
function backCorners({ x, y, w, h }: BBox, rotate: number): [Point, Point] {
  const [l, r, t, b] = [x, x + w, y, y + h];
  switch (backEdgeForRotate(rotate)) {
    case "top":
      return [
        { x: l, y: t },
        { x: r, y: t },
      ];
    case "right":
      return [
        { x: r, y: t },
        { x: r, y: b },
      ];
    case "bottom":
      return [
        { x: l, y: b },
        { x: r, y: b },
      ];
    case "left":
      return [
        { x: l, y: t },
        { x: l, y: b },
      ];
  }
}
