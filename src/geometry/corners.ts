/**
 * **Two-end corners**: where exactly two straight wall ends meet, each end's face is the one a bent
 * wall would have there, so two separate walls draw, and measure, the corner of one (ADR 0027 §1).
 *
 * A band is built one wall at a time (`./band.ts`), and a wall on its own can only cap a free end
 * square. What the other wall makes of that end is worked out here once, over the whole set, and kept
 * beside the walls (`wallEndsOf`, `../ir/side-tables.ts`); `wallBand` reads it there, so every reader of
 * a band gets the same solid.
 *
 * ## Which ends
 *
 * Two ends within `SNAP_MM` of each other, both of open walls and both straight, with nothing else on
 * the point: no third end, no wall running through it, no bend of either wall. Everything else keeps
 * its square cap here (free ends and measured steps are settled in `./free-ends.ts`): a T, two walls in line (a thickness change) or
 * folded back on each other, a curved end, a junction of three or more. So does a run voided by an `open between` clause, whose
 * junction `freeCrossingCuts` (`../wall-lowering.ts`) settles.
 *
 * ## The corner
 *
 * The outer faces run on to meet each other and so do the inner ones, at `M` and `M'`, which lie
 * either side of the walls' own meeting point on one straight line through it. That line is the mitre
 * both ends stop on.
 *
 * - **At a right angle** the mitre's outline is also that of each wall capped at the thinner one's half
 *   thickness, so the thicker wall is capped there and stays a rectangle; the overlap keeps the owner the
 *   joinery gives it. Two equal walls are then what they always were, and carry nothing.
 * - **Past the mitre limit** (`MITER_LIMIT` × the mean of the two half thicknesses, one wall's own limit
 *   when they are equal) the corner is bevelled as `wallBand` bevels a bend: each wall ends flush on the
 *   point, and the triangle between the outer corners belongs to the thicker (the earlier on a tie).
 * - **A wall too short for its mitre** (the inner face would lose more than half the end segment, or
 *   more than the wall's own next bend leaves of it) leaves both ends capped: past that a face could
 *   turn inside out.
 *
 * Step meter: the box index that asks whether anything else stands on a corner's point
 * (`costedOverlapIndex`), at `RING_READS_PER_STEP` reads a step, charged before they are made. It is
 * built only from `CELL_FILL_READS` corners on; below that the question, like pairing the ends, is
 * linear in the walls and charges nothing.
 */

import { distanceBetween, translated } from "../algebra/coordinates.js";
import type { Point } from "../ast.js";
import { chargeSteps } from "../expr.js";
import { distPointToWallSegment, segBox, segmentsOfWall, type WallSegment } from "../geometry.js";
import { MODEL_RANGE_MM } from "../num-format.js";
import { MITER_LIMIT } from "../scene.js";
import { type BandWall, PointInterner, SNAP_MM, type WallEndFace, type WallEnds } from "./band.js";
import { CELL_FILL_READS, costedOverlapIndex, type GridBox } from "./grid-index.js";
import { cross2, dot2, meetLines, perp, sub2, unit2, type Vec2 } from "./intersect.js";
import { RING_READS_PER_STEP } from "./polygon.js";

/** What a corner needs of a wall: its band's inputs, and whether an `open between` clause voids it. */
export type CornerWall = BandWall & { _derived?: { open?: { whole?: true } } };

/** |sin| under which two ends run in line, and |cos| under which they are square. */
const ANGLE_EPS = 1e-9;

/** One straight end of an open wall. */
interface End {
  wall: number;
  which: "start" | "end";
  /** The end point, the unit direction arriving at it, half the thickness, the end segment's length. */
  at: Point;
  dir: Vec2;
  half: number;
  length: number;
  /** How far the wall's own bend at the segment's other end cuts back its right face (mm); the left
   *  face is cut back by the opposite. 0 where the wall has no straight bend there. */
  bend: number;
}

/** The straight ends of `w`, none for a wall whose run closes on itself (its seam is mitred already). */
function straightEnds(w: CornerWall, wall: number, segs: readonly WallSegment[], take: (e: End) => void): void {
  const half = w.thickness / 2;
  if (!(half > 0) || w._derived?.open || segs.length === 0) return;
  const first = segs[0]!;
  const last = segs[segs.length - 1]!;
  if (distanceBetween(first.a, last.b) <= SNAP_MM) return;
  const add = (which: End["which"], at: Point, from: Point, before?: Point): void => {
    const run = sub2(at, from);
    const dir = unit2(run);
    // The mitre of a bend that turns by t stands h·tan(t/2) along the face on the inside of the turn.
    const into = before ? unit2(sub2(from, before)) : dir;
    // Past the mitre limit (`1 / cos(t/2)`) the bend is bevelled and cuts neither face back.
    const open = 1 + dot2(into, dir);
    const bend = 2 > MITER_LIMIT * MITER_LIMIT * open ? 0 : (half * cross2(into, dir)) / open;
    take({ wall, which, at, dir, half, length: distanceBetween(at, from), bend });
  };
  const second = segs[1];
  const lastButOne = segs[segs.length - 2];
  if (!first.arc) add("start", first.a, first.b, second && !second.arc ? second.b : undefined);
  if (!last.arc) add("end", last.b, last.a, lastButOne && !lastButOne.arc ? lastButOne.a : undefined);
}

/** Keep corner and free-end groups in wall order, using the caller's station key. */
export function collectEnd<T>(groups: Map<Point, T[]>, key: Point, end: T): void {
  const group = groups.get(key);
  if (group) group.push(end);
  else groups.set(key, [end]);
}

const inRange = (p: Point): boolean => Math.abs(p.x) <= MODEL_RANGE_MM && Math.abs(p.y) <= MODEL_RANGE_MM;

/** An end's face by the right and the left of its arrival, as the wall's own travel names the sides. */
const faceOf = (e: End, right: Point, left: Point, via?: readonly Point[]): WallEndFace => {
  // `via` is given right to left; a start's `+` side is the left of its arrival.
  const forward = e.which === "end";
  return {
    plus: forward ? right : left,
    minus: forward ? left : right,
    ...(via ? { via: forward ? via : [...via].reverse() } : {}),
  };
};

/** The two ends' faces at a corner, `undefined` for an end that keeps its square cap. */
function cornerOf(a: End, b: End): [WallEndFace | undefined, WallEndFace | undefined] {
  const none: [undefined, undefined] = [undefined, undefined];
  const turn = cross2(a.dir, b.dir);
  if (Math.abs(turn) < ANGLE_EPS) return none; // in line, or folded back
  const side = (e: End, k: 1 | -1, at = e.at): Point => translated(at, perp(e.dir), k * e.half);
  if (Math.abs(dot2(a.dir, b.dir)) < ANGLE_EPS) {
    if (a.half === b.half) return none;
    const capped = (e: End, reach: number): WallEndFace =>
      faceOf(e, translated(side(e, 1), e.dir, reach), translated(side(e, -1), e.dir, reach));
    return a.half > b.half ? [capped(a, b.half), undefined] : [undefined, capped(b, a.half)];
  }
  // The two walls arrive at one point, so the right of one is the left of the other.
  const m1 = meetLines(side(a, 1), a.dir, side(b, -1), b.dir);
  const m2 = meetLines(side(a, -1), a.dir, side(b, 1), b.dir);
  if (!m1 || !m2) return none;
  const reach = Math.max(distanceBetween(m1, a.at), distanceBetween(m2, a.at));
  if (reach <= (MITER_LIMIT * (a.half + b.half)) / 2) {
    if (!inRange(m1) || !inRange(m2)) return none;
    // Each corner may take half the segment, so two of them never cross over on one face, and it may
    // not reach past what the wall's own bend at the other end has left of that face.
    const fits = (e: End, right: Point, left: Point): boolean => {
      const r = -dot2(sub2(right, e.at), e.dir);
      const l = -dot2(sub2(left, e.at), e.dir);
      return Math.max(r, l) <= e.length / 2 && r + e.bend <= e.length && l - e.bend <= e.length;
    };
    if (!fits(a, m1, m2) || !fits(b, m2, m1)) return none;
    return [faceOf(a, m1, m2), faceOf(b, m2, m1)];
  }
  // Bevelled. The outer side is the one the walls turn away from: the right of `a` when `b` arrives
  // from its left. The thicker wall takes the triangle between the two outer corners.
  const outer = turn > 0 ? 1 : -1;
  // Both faces are drawn through one point, the earlier wall's: the ends may differ by up to `SNAP_MM`.
  const c = a.at;
  const flush = (e: End, via?: Point[]): WallEndFace => faceOf(e, side(e, 1, c), side(e, -1, c), via);
  const wedge = (e: End, k: 1 | -1, tip: Point): WallEndFace => flush(e, k === 1 ? [tip, c] : [c, tip]);
  const inA = side(a, outer, c);
  const inB = side(b, outer === 1 ? -1 : 1, c);
  return a.half >= b.half ? [wedge(a, outer, inB), flush(b)] : [flush(a), wedge(b, outer === 1 ? -1 : 1, inA)];
}

/** Use the same non-degenerate runs for corner and cap contacts. */
export function cornerSegments(w: CornerWall): WallSegment[] {
  return segmentsOfWall({ ...w, id: "", category: "", points: [...w.points] }).filter((s) =>
    s.arc ? s.arc.sweep !== 0 && s.arc.r > 0 : s.a.x !== s.b.x || s.a.y !== s.b.y,
  );
}

/**
 * Each wall's end faces, by index into `walls`, or `undefined` for a wall that keeps both its square
 * caps; `null` when every wall does. The set is the walls that stand together: a corner is read off
 * them alone.
 */
export function wallCorners(
  walls: readonly CornerWall[],
  segs = walls.map(cornerSegments),
): Array<WallEnds | undefined> | null {
  const intern = new PointInterner();
  const groups = new Map<Point, End[]>();
  const take = (e: End) => collectEnd(groups, intern.get(e.at), e);
  walls.forEach((w, i) => straightEnds(w, i, segs[i]!, take));
  // Only pairs on a point qualify. Keep the first wall's point for the bevel.
  const found: { a: End; b: End; faces: ReturnType<typeof cornerOf> }[] = [];
  for (const pair of groups.values()) {
    if (pair.length !== 2) continue;
    const a = pair[0]!;
    const b = pair[1]!;
    if (a.wall === b.wall) continue;
    const faces = cornerOf(a, b);
    if (faces[0] || faces[1]) found.push({ a, b, faces });
  }
  if (found.length === 0) return null;

  const all = segs.flat();
  // The segments that may stand on a corner's point. A few corners read every segment, which is less
  // than an index costs to fill and at most a fixed number of reads a segment, so it is linear and
  // free, as the pairing is; from there on the index answers, paid for.
  let segsAt: (box: GridBox) => readonly number[];
  if (found.length < CELL_FILL_READS) {
    const every = all.map((_, i) => i);
    segsAt = () => every;
  } else {
    segsAt = costedOverlapIndex(all.map(segBox), (reads) => chargeSteps(Math.ceil(reads / RING_READS_PER_STEP)));
  }
  let out: Array<WallEnds | undefined> | null = null;
  for (const { a, b, faces } of found) {
    const box = { minX: a.at.x - SNAP_MM, minY: a.at.y - SNAP_MM, maxX: a.at.x + SNAP_MM, maxY: a.at.y + SNAP_MM };
    // The two end segments, and nothing else, may stand on the point.
    if (segsAt(box).filter((i) => distPointToWallSegment(a.at, all[i]!) <= SNAP_MM).length !== 2) continue;
    for (const [e, face] of [
      [a, faces[0]],
      [b, faces[1]],
    ] as const) {
      if (!face) continue;
      out ??= walls.map(() => undefined);
      out[e.wall] = { ...out[e.wall], [e.which]: face };
    }
  }
  return out;
}
