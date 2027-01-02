/**
 * Two standing walls written end to end on one line are one wall to the enclosure rules
 * (`W_BOUNDARY_NO_WALL`, `W_ROOM_NOT_ENCLOSED`; card RM9.1015). A room edge through the joint, square to them,
 * only touches the end of each, as it does a wall that stops there; so each such end is given the point the other
 * wall runs on to (`PerimeterSegment.before`, `.after`), as a vertex within one wall has it.
 *
 * One line there is one centreline. A thick wall and a thinner one flush with it on one face are one line too, with a
 * step in its other face where the thick one ends (card RM9.1057). That end is a face of wall, parallel to a room edge
 * that passes close by it, so {@link stepFaces} gives it to the same two rules as one, within the distance each
 * lets any wall stand off an edge. Two walls flush on neither face are two walls.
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

const turned = (x: number, y: number): string =>
  `${Math.round(x * DIRECTION_DIGITS) + 0}|${Math.round(y * DIRECTION_DIGITS) + 0}`;

// `+ 0` makes a rounded -0 the 0 it equals.
const keyOf = (at: Point, x: number, y: number): string => `${pointKey(at)}|${turned(x, y)}`;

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

/** Two faces this close (mm) are flush: a length in feet is rounded to a whole millimetre, and half a thickness to half of one. */
const FLUSH_MM = 1;

const faces = new WeakSet<PerimeterSegment>();
/** Is this one of {@link stepFaces}, and no wall's own segment? */
export const isStepFace = (s: PerimeterSegment): boolean => faces.has(s);

/** What {@link stepFaces} reads of a wall segment: each of its four corners is kept once and looked for in nine places. */
const STEP_FACE_READS = 40;

const made = new WeakMap<readonly PerimeterSegment[], PerimeterSegment[]>();

/**
 * The step in each line of two walls of different thickness flush on one face: the end of the thicker one, face to
 * face, as a segment with no thickness of its own. `pay` is charged {@link STEP_FACE_READS} a wall, and only where
 * the walls are not all one thickness.
 */
export function stepFaces(segs: readonly PerimeterSegment[], pay: (reads: number) => void): PerimeterSegment[] {
  const known = made.get(segs);
  if (known) return known;
  const out: PerimeterSegment[] = [];
  const first = segs[0]?.thickness;
  if (segs.some((s) => s.thickness !== first)) {
    pay(STEP_FACE_READS * segs.length);
    // The thinnest wall that leaves each corner each way.
    const thinnest = new Map<string, number>();
    const near = (c: Point, dx: number, dy: number): string =>
      `${Math.floor(c.x / FLUSH_MM) + dx}|${Math.floor(c.y / FLUSH_MM) + dy}|`;
    const ends = segs.flatMap((s) =>
      endsOf(s).map(({ at, x, y }) => {
        const h = s.thickness / 2;
        const corners = [
          { x: at.x - y * h, y: at.y + x * h },
          { x: at.x + y * h, y: at.y - x * h },
        ] as const;
        return { s, x, y, corners };
      }),
    );
    for (const { s, x, y, corners } of ends)
      for (const c of corners) {
        const key = near(c, 0, 0) + turned(x, y);
        thinnest.set(key, Math.min(s.thickness, thinnest.get(key) ?? s.thickness));
      }
    for (const { s, x, y, corners } of ends) {
      const back = turned(-x, -y);
      const flush = corners.map((c) => {
        for (let dx = -1; dx <= 1; dx++)
          for (let dy = -1; dy <= 1; dy++)
            if ((thinnest.get(near(c, dx, dy) + back) ?? s.thickness) < s.thickness - FLUSH_MM) return true;
        return false;
      });
      // Both: two thin walls side by side leave no step to speak of.
      if (flush[0] === flush[1]) continue;
      const { category, wallId, index } = s;
      const face: PerimeterSegment = { a: corners[0], b: corners[1], thickness: 0, category, wallId, index };
      faces.add(face);
      out.push(face);
    }
  }
  made.set(segs, out);
  return out;
}
