/**
 * Two standing walls written end to end on one line are one wall to the enclosure rules
 * (`W_BOUNDARY_NO_WALL`, `W_ROOM_NOT_ENCLOSED`; card RM9.1015). A room edge through the joint, square to them,
 * only touches the end of each, as it does a wall that stops there; so each such end is given the point the other
 * wall runs on to (`PerimeterSegment.before`, `.after`), as a vertex within one wall has it.
 *
 * One line is one centreline: a thick wall and a thin one that share only a face are two walls here.
 *
 * Linear in the walls: an end asks for the one that leaves its point the opposite way by key, never the others.
 */

import type { Point } from "../ast.js";
import type { PerimeterSegment } from "../analyze/edge-cover.js";
import { pointKey } from "../geometry/band.js";

/** Two ends leave one point on one line when their unit directions agree to this. */
const DIRECTION_DIGITS = 1e9;

/** The ends of a straight wall segment, each with the other one and the unit direction from it to that one. */
function endsOf(s: PerimeterSegment): { which: "before" | "after"; at: Point; far: Point; x: number; y: number }[] {
  const length = Math.hypot(s.b.x - s.a.x, s.b.y - s.a.y);
  if (s.arc || s.openRun || !(s.thickness > 0) || !(length > 0)) return [];
  const x = (s.b.x - s.a.x) / length;
  const y = (s.b.y - s.a.y) / length;
  return [
    { which: "before", at: s.a, far: s.b, x, y },
    { which: "after", at: s.b, far: s.a, x: -x, y: -y },
  ];
}

// `+ 0` makes a rounded -0 the 0 it equals.
const keyOf = (at: Point, x: number, y: number): string =>
  `${pointKey(at)}|${Math.round(x * DIRECTION_DIGITS) + 0}|${Math.round(y * DIRECTION_DIGITS) + 0}`;

/** `segs`, each with the point another one runs on to past either of its ends, where it has none of its own wall. */
export function runningOn(segs: readonly PerimeterSegment[]): PerimeterSegment[] {
  // The longest wall that leaves a point a given way, by its far end.
  const leaving = new Map<string, { far: Point; length: number }>();
  const ends = segs.map(endsOf);
  for (const of of ends)
    for (const { at, far, x, y } of of) {
      const key = keyOf(at, x, y);
      const length = Math.hypot(far.x - at.x, far.y - at.y);
      if (!(length <= (leaving.get(key)?.length ?? 0))) leaving.set(key, { far, length });
    }
  return segs.map((s, i) => {
    let { before, after } = s;
    for (const { which, at, x, y } of ends[i]!) {
      const far = leaving.get(keyOf(at, -x, -y))?.far;
      if (which === "before") before ??= far;
      else after ??= far;
    }
    if (before === s.before && after === s.after) return s;
    // Written out, not spread, for one plain shape on every engine (`wallSegs`, `./context.ts`). `endsOf` gives a
    // curve and an open run no end, so there is no `arc` or `openRun` here to lose.
    const { a, b, thickness, category, wallId, index } = s;
    return {
      a,
      b,
      thickness,
      category,
      wallId,
      index,
      ...(s.arcWall ? { arcWall: true as const } : {}),
      ...(before ? { before } : {}),
      ...(after ? { after } : {}),
    };
  });
}
