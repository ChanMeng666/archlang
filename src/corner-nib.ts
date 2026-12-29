/**
 * Whether a wall turns at the end of a run: the test `W_DOOR_NEAR_CORNER` reads (`src/lint/door-nib.ts`),
 * shared with `W_OPENING_AT_JUNCTION` and its move search so they defer to that rule by the same test,
 * never a restatement of it, and with the resolver's search for a place on a wall (`src/host-spot.ts`),
 * so it stands outside `src/lint/`, as `src/opening-junctions.ts` does.
 */

import { determinant, innerProduct, pointAt } from "./geometry/coordinates.js";
import type { Point } from "./ast.js";
import type { WallSegment } from "./geometry.js";
import { type Arc, arcTangentAt } from "./geometry/arc.js";

/**
 * Below this turn two runs are one straight wall. 5 degrees — at a wall's half-thickness
 * the mitre then moves the outer face by `h*tan(theta/2)`, i.e. 5.5 mm on a 250 mm wall,
 * which is nothing at page scale — and it comfortably absorbs the float residue in an
 * arc's tangent, so a curve that hands over to a straight run smoothly reads as smooth.
 */
const COLLINEAR_TURN_RAD = (5 * Math.PI) / 180;

/** Unit tangent at one end of a segment, pointing INTO it. Arc-aware. */
function tangentInto(seg: { a: Point; b: Point; arc?: Arc }, end: "a" | "b"): Point | null {
  if (seg.arc) {
    const t = arcTangentAt(seg.arc, seg.arc[end]);
    return end === "a" ? t : pointAt(-t.x, -t.y);
  }
  const vx = seg.b.x - seg.a.x;
  const vy = seg.b.y - seg.a.y;
  const l = Math.hypot(vx, vy);
  if (!(l > 0)) return null;
  const s = end === "a" ? 1 : -1;
  return pointAt((s * vx) / l, (s * vy) / l);
}

/** Unsigned angle (rad) between two unit vectors, via `atan2` so it stays exact near 0. */
const angleBetween = (u: Point, v: Point): number => Math.abs(Math.atan2(determinant(u, v), innerProduct(u, v)));

/**
 * Does the wall TURN at this end of `seg` — i.e. does its run stop here and set off in
 * another direction?
 *
 * True only when at least one other segment leaves the point and NONE leaves it straight
 * on. A run that carries straight through (a collinear vertex, a tangent arc/straight
 * hand-over, or a partition teeing into a wall that continues) is not a corner however
 * many other segments meet there — nothing is mitred, so nothing reads as a chamfer. A
 * free end with no neighbour at all is not a corner either.
 *
 * Two ends count as meeting when they are within half a wall thickness of each other:
 * that is close enough that the two solids overlap and the joinery draws one corner, so
 * the test matches what a reader sees rather than demanding byte-equal coordinates.
 *
 * `ownRun`, when `seg` stands for a whole straight run of several segments (`inLineRunOf`,
 * `src/lint/in-line-run.ts`), names the segments of that run: none of them leaves its end.
 * Without it, only the segment itself is passed over.
 */
export function isCorner(
  seg: WallSegment,
  end: "a" | "b",
  all: readonly WallSegment[],
  ownRun?: (s: WallSegment) => boolean,
): boolean {
  const into = tangentInto(seg, end);
  if (!into) return false;
  const p = seg[end];
  // The direction a run continuing straight on would leave `p` in.
  const straight = pointAt(-into.x, -into.y);
  const tol = Math.max(1, seg.thickness / 2);
  let turns = false;
  for (const s of all) {
    if (s.wallId === seg.wallId && s.index === seg.index) continue;
    if (ownRun?.(s)) continue;
    for (const oe of ["a", "b"] as const) {
      if (Math.hypot(s[oe].x - p.x, s[oe].y - p.y) > tol) continue;
      const away = tangentInto(s, oe);
      if (!away) continue;
      if (angleBetween(away, straight) <= COLLINEAR_TURN_RAD) return false; // the wall carries on
      turns = true;
    }
  }
  return turns;
}
