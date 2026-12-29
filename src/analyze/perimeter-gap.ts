/**
 * How much of a room's perimeter has no wall on it, for a rectangle, a ring and a circle: what the
 * per-room rules read. Apart from `src/analyze.ts` (card RM9.500), which every compile loads.
 */

import type { Point } from "../ast.js";
import { segmentsOfWall, type WallLike, type WallSegment } from "../geometry.js";
import { mergedLength, type BBox } from "../geometry/rect.js";
import { effectiveVertices } from "../geometry/polygon.js";
import { arcAngleOffset, fullCircleArc } from "../geometry/arc.js";
import { type CornerMeter, edgeWallCover, perimeterReach } from "./edge-cover.js";

/**
 * How open a room's perimeter is (mm): the uncovered length of its WORST edge. For
 * each of the four axis-aligned edges, parallel straight walls within
 * {@link perimeterReach} and runs inside curved walls are clipped to the edge and merged. That edge's
 * `edgeLength − coveredLength` is its uncovered total — summed over every gap on the
 * edge, not the longest contiguous run. The largest per-edge total is returned.
 *
 * Openings (doors/windows) are not split out of wall centerlines — they live in
 * `RWall.openings` and are only subtracted at render time — so a wall carrying a
 * door still counts as fully enclosing. Only a genuine missing wall registers as a
 * gap (e.g. a partition that stops short, leaving a wet room open to a living space).
 * Oblique straight walls match no edge of a rectangle.
 */
export function largestPerimeterGap(
  rect: BBox,
  walls: WallLike[],
  tol: number,
  // Callers looping over many rooms hoist the segment list once and pass it in.
  segs: readonly WallSegment[] = walls.flatMap((w) => segmentsOfWall(w)),
  pay?: CornerMeter,
): number {
  const { x, y, w, h } = rect;
  const right = { x: x + w, y };
  const bottom = { x, y: y + h };
  const far = { x: right.x, y: bottom.y };
  const gap = (a: Point, b: Point) =>
    b.x - a.x + (b.y - a.y) - mergedLength(edgeWallCover(a, b, segs, tol, "axis", pay));
  return Math.max(0, gap(rect, right), gap(bottom, far), gap(rect, bottom), gap(right, far));
}

/**
 * {@link largestPerimeterGap} for an arbitrary room RING: the worst run of any edge —
 * at any angle — outside both parallel walls and the bodies of curved walls.
 * A trapezoid's sloping wall counts just as a square's side does.
 */
export function largestPerimeterGapRing(
  ring: readonly Point[],
  walls: WallLike[],
  tol: number,
  segs: readonly WallSegment[] = walls.flatMap((w) => segmentsOfWall(w)),
  pay?: CornerMeter,
): number {
  let worst = 0;
  // A vertex halfway across a missing wall must not turn a 500 mm gap into two 250 mm gaps.
  const corners = effectiveVertices(ring);
  for (let i = 0; i < corners.length; i++) {
    const a = corners[i]!;
    const b = corners[(i + 1) % corners.length]!;
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    if (len === 0) continue;
    const gap = len - mergedLength(edgeWallCover(a, b, segs, tol, "wall", pay));
    if (gap > worst) worst = gap;
  }
  return worst;
}

/**
 * {@link largestPerimeterGap} for a CIRCULAR room (`room circle`, centre `c`, radius
 * `r`): the length (mm) of its circumference NOT backed by a concentric arc wall —
 * measured by angle, never by the 48-gon tessellation, so the answer cannot move with
 * `ARC_STEP_DEG`. A straight facet crossing the wall body can have a different
 * covered length from the true circular arc.
 *
 * **What counts.** Only an `arc` wall segment whose centre is within `tol` of `c` and
 * whose radius is within {@link perimeterReach} of `r`. A concentric 420 mm wall
 * at `r + 210` backs the room at its inner face even with the usual 200 mm tolerance.
 *
 * Each admitted arc covers the angular interval between its two ENDPOINTS as seen from
 * the ROOM's centre `c` — never its own `|sweep|` hung off one endpoint — walked in the
 * reference direction (clockwise as drawn, from east — `fullCircleArc`): from `a` to `b`
 * for a clockwise arc, from `b` to `a` for a counter-clockwise one. So when the wall's
 * centre is off `c` by up to `tol`, two arcs that meet at a vertex still meet in angle
 * about `c` and the chain closes (the projection the rect/ring paths get from clipping a
 * parallel wall to the edge). `c` lies inside the arc's circle (the offset is ≤ `tol`,
 * far below any real radius), so the angle about `c` runs monotonically along the arc
 * and the interval is exactly the arc's footprint. Intervals wrap at 2π and are merged,
 * and the gap is `r × (2π − covered)` — ONE figure for the whole circumference (a
 * circle has no "worst edge"), which is also what the rect/ring versions' per-edge total
 * becomes when the whole perimeter is one edge.
 *
 * **Straight walls never count**, deliberately: a straight run touches a circle in at
 * most a point (a tangent) or crosses it, so it backs no finite length of the curve.
 * A circle room ringed by a FACETED polyline wall therefore reads as fully open
 * (`2πr`) — author the enclosure as `arc` edges (as every shipped circle room does).
 *
 * **Floats.** Each endpoint angle is `arcAngleOffset`'s one `Math.atan2` (two per arc),
 * taken about the ROOM's centre. `atan2` is not exactly rounded across engines, so the
 * result may differ in the last ulps between platforms; that is ~1e-12 mm on a real
 * radius, and the only consumer (`W_ROOM_NOT_ENCLOSED`) compares it to a whole-millimetre
 * threshold and prints `Math.round` of it. No other transcendental call is made.
 */
export function largestPerimeterGapCircle(c: Point, r: number, segs: readonly WallSegment[], tol: number): number {
  // The reference circle: `start` 0 (east), `sweep` +2π, so `arcAngleOffset(ref, p)` is
  // p's clockwise angle from east about `c`, in [0, 2π).
  const ref = fullCircleArc(c, r);
  const full = ref.sweep;
  const covered: Array<[number, number]> = [];
  for (const s of segs) {
    const arc = s.arc;
    if (!arc) continue;
    const offset = Math.hypot(arc.center.x - c.x, arc.center.y - c.y);
    if (offset > tol || Math.abs(arc.r - r) > perimeterReach(s.thickness, tol, "wall", offset)) continue;
    // Walk the arc clockwise: it starts at `a` when it runs clockwise, else at `b`.
    const cw = arc.sweep >= 0;
    const lo = arcAngleOffset(ref, cw ? arc.a : arc.b);
    const end = arcAngleOffset(ref, cw ? arc.b : arc.a);
    const hi = end < lo ? end + full : end;
    if (hi <= full) covered.push([lo, hi]);
    else covered.push([lo, full], [0, hi - full]);
  }
  return r * (full - mergedLength(covered));
}
