/**
 * How much of a room edge the walls back: the runs one edge's walls cover ({@link edgeWallCover}) and the
 * widest gap round an arc-edged ring ({@link largestPerimeterGapEdges}). Apart from `analyze.ts` because the
 * playground's compiler chunk takes whole files (`src/compile-path.ts`) and of the drawings
 * only an accessible one measures either, for its caption (`src/describe/caption.ts`), which that chunk leaves out
 * (card RM9.598).
 */

import type { Point } from "../ast.js";
import type { WallSegment } from "../geometry.js";
import { arcAngleOffset } from "../geometry/arc.js";
import type { EdgeLoop } from "../geometry/band.js";
import { collinearOverlapLength, VERTEX_EPS } from "../geometry/polygon.js";
import { mergedLength } from "../geometry/rect.js";

/**
 * How {@link edgeWallCover} decides that a wall stands on an edge by its BODY, not its
 * centreline: the segment is parallel to the edge and its body (centreline ± half its
 * thickness, widened by `slack` on each side) meets the strip `halfGap` either side of the
 * edge's line (the gap between two rooms drawn to a wall's faces; 0 when they share a line).
 */
export interface WallBodyTest {
  halfGap: number;
  slack: number;
}

/**
 * The runs of the edge `a`→`b` that a wall backs: every segment of `segs` parallel to the edge
 * with its line within `tol` ({@link collinearOverlapLength}), clipped to the edge, as
 * intervals in mm from `a` (unmerged, in `segs` order). The measure behind
 * `largestPerimeterGapRing` (`analyze/perimeter-gap.ts`) for one edge, byte for byte. With `body`
 * ({@link WallBodyTest}, `W_BOUNDARY_NO_WALL`'s reading of the run two rooms share) a segment
 * counts by its body instead, and `tol` is not read; that caller passes only straight
 * segments, since an arc's chord is not a wall.
 */
export function edgeWallCover(
  a: Point,
  b: Point,
  segs: readonly Pick<WallSegment, "a" | "b" | "thickness">[],
  tol: number,
  body?: WallBodyTest,
): Array<[number, number]> {
  const len = Math.hypot(b.x - a.x, b.y - a.y);
  if (len === 0) return [];
  const ux = (b.x - a.x) / len;
  const uy = (b.y - a.y) / len;
  const covered: Array<[number, number]> = [];
  for (const s of segs) {
    if (body) {
      const sx = s.b.x - s.a.x;
      const sy = s.b.y - s.a.y;
      const sl = Math.hypot(sx, sy);
      if (sl < VERTEX_EPS || Math.abs(ux * sy - uy * sx) / sl > 1e-9) continue;
      const across = Math.abs((s.a.x - a.x) * -uy + (s.a.y - a.y) * ux);
      if (across - s.thickness / 2 - body.slack > body.halfGap) continue;
    } else if (collinearOverlapLength(a, b, s.a, s.b, tol) <= 0) continue;
    const t1 = (s.a.x - a.x) * ux + (s.a.y - a.y) * uy;
    const t2 = (s.b.x - a.x) * ux + (s.b.y - a.y) * uy;
    const lo = Math.max(0, Math.min(t1, t2));
    const hi = Math.min(len, Math.max(t1, t2));
    if (hi > lo) covered.push([lo, hi]);
  }
  return covered;
}

/**
 * `largestPerimeterGapRing` (`analyze/perimeter-gap.ts`) for an arc-edged room ring (card ARC2), on its EXACT `edges`:
 * a straight edge is measured as the ring path measures it (byte for byte, `edgeWallCover`), and
 * an arc edge as `largestPerimeterGapCircle` measures a circle, by angle against the arc
 * walls concentric with it (centre and radius within `tol`), never by its tessellation's facets,
 * which no wall centreline is parallel to. An admitted wall arc covers the angles between its two
 * endpoints along the room's arc (from the room arc's start, in its direction; either way round,
 * since a wall may run against the ring), clipped to the room arc's sweep; the edge's gap is
 * `r × (|sweep| − covered)`. The worst edge is the answer, as on any ring.
 */
export function largestPerimeterGapEdges(edges: EdgeLoop, segs: readonly WallSegment[], tol: number): number {
  let worst = 0;
  for (const e of edges) {
    let gap: number;
    if (e.t === "line") {
      const len = Math.hypot(e.b.x - e.a.x, e.b.y - e.a.y);
      if (len === 0) continue;
      gap = len - mergedLength(edgeWallCover(e.a, e.b, segs, tol));
    } else {
      const arc = e.arc;
      const mag = Math.abs(arc.sweep);
      const covered: Array<[number, number]> = [];
      for (const s of segs) {
        const w = s.arc;
        if (!w) continue;
        if (Math.hypot(w.center.x - arc.center.x, w.center.y - arc.center.y) > tol) continue;
        if (Math.abs(w.r - arc.r) > tol) continue;
        // Walk the wall arc in the room arc's direction: from `a` when they turn alike, else from `b`.
        const alike = w.sweep >= 0 === arc.sweep >= 0;
        const lo = arcAngleOffset(arc, alike ? w.a : w.b);
        const len = Math.abs(w.sweep);
        // The interval, and its copy one turn back (a start just short of a full turn is near 0).
        for (const start of [lo, lo - 2 * Math.PI]) {
          const a = Math.max(0, start);
          const b = Math.min(mag, start + len);
          if (b > a) covered.push([a, b]);
        }
      }
      gap = arc.r * (mag - mergedLength(covered));
    }
    if (gap > worst) worst = gap;
  }
  return worst;
}
