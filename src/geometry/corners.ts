/**
 * **Two-end corners**: where exactly two straight wall ends meet, each end's face is the one a bent
 * wall would have there, so two separate walls draw, and measure, the corner of one (ADR 0027 §1). And
 * the one junction of three ends with a rule of its own ({@link threeEnds}; ADR 0027, "Three ends on a point").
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
 * folded back on each other, a curved end, a junction of three or more but the one below.
 * So does a run voided by an `open between` clause, whose junction `freeCrossingCuts` (`../wall-lowering.ts`) settles.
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
 * ## Three ends on a point
 *
 * Two ends in line and a third square to them, with nothing else on the point. Of the two in line the
 * thicker stops flush on the point, where the thinner one carries the line on, and the third stops on the
 * thinner one's far face at the furthest. Any other three ends, and four or more, keep their square caps. So
 * does the whole junction when taking a cap off would part it from another wall, when an opening reaches the
 * point, or when one of the three is no longer than what the caps cover.
 *
 * Step meter: the box index that asks whether anything else stands on a corner's point, and those that
 * ask what stands by the caps a junction of three gives up (`costedOverlapIndex`), at `RING_READS_PER_STEP`
 * reads a step, charged before they are made. Each is built only from `CELL_FILL_READS` corners on (or
 * junctions of three that change); below that the question, like pairing the ends, is
 * linear in the walls and charges nothing.
 */

import { distanceBetween, pointAt, translated } from "../algebra/coordinates.js";
import type { Point } from "../ast.js";
import { chargeSteps } from "../expr.js";
import {
  type BoundaryWall,
  distPointToWallSegment,
  segBox,
  segmentRectangle,
  segmentsOfWall,
  type WallSegment,
} from "../geometry.js";
import { maxOf } from "../many.js";
import { MODEL_RANGE_MM } from "../num-format.js";
import { MITER_LIMIT } from "../scene.js";
import { type BandWall, PointInterner, SNAP_MM, type WallEndFace, type WallEnds } from "./band.js";
import { CELL_FILL_READS, costedOverlapIndex, type GridBox } from "./grid-index.js";
import type { RWall } from "../ir/types.js";
import { cross2, dot2, meetLines, perp, sub2, unit2, type Vec2 } from "./intersect.js";
import { convexMeet, polygonBounds, RING_READS_PER_STEP } from "./polygon.js";

/** What a corner needs of a wall: its band's inputs, and whether an `open between` clause voids it. */
export type CornerWall = BandWall &
  Pick<BoundaryWall, "_derived"> & {
    status?: string;
    _step?: RWall["_step"];
    _measured?: true;
    openings?: readonly CornerOpening[];
  };

/** A door, window or opening as a junction of three reads it: its middle, on its wall's line, and its width. */
export interface CornerOpening {
  at: Point;
  width: number;
}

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
  seg: WallSegment;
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
    take({ wall, which, at, dir, half, length: distanceBetween(at, from), seg: which === "end" ? last : first, bend });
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
    ...(via && { via: forward ? via : [...via].reverse() }),
  };
};

/** The two ends' faces at a corner, `undefined` for an end that keeps its square cap. */
type CornerFaces = [WallEndFace | undefined, WallEndFace | undefined];

/** An end's square face `reach` past the point it meets the others on. */
const squareAt = (e: End, reach: number, at = e.at): WallEndFace => {
  const tip = translated(at, e.dir, reach);
  return faceOf(e, translated(tip, perp(e.dir), e.half), translated(tip, perp(e.dir), -e.half));
};

/** What an end gives up of its square cap, from `reach` past the point to the cap's own face. */
interface Cut {
  end: End;
  reach: number;
}

/**
 * The caps three ends give up where two run in line and the third stands square to them: none when that is
 * not what they do, when nothing stands proud, or when one of them is too short for what it meets.
 */
function threeEnds(ends: readonly End[]): Cut[] {
  const inLine = (a: End, b: End): boolean => dot2(a.dir, b.dir) < 0 && Math.abs(cross2(a.dir, b.dir)) < ANGLE_EPS;
  const third = ends.findIndex((_, i) => inLine(ends[(i + 1) % 3]!, ends[(i + 2) % 3]!));
  if (third < 0) return [];
  const square = ends[third]!;
  const [p, q] = ends.filter((e) => e !== square) as [End, End];
  if (Math.abs(dot2(square.dir, p.dir)) >= ANGLE_EPS) return [];
  const most = maxOf(ends.map((e) => e.half));
  if (ends.some((e) => e.length < most + e.half)) return [];
  const [thick, thin] = p.half > q.half ? [p, q] : [q, p];
  const cuts: Cut[] = [];
  if (thick.half > thin.half) cuts.push({ end: thick, reach: 0 });
  if (square.half > thin.half) cuts.push({ end: square, reach: thin.half });
  return cuts;
}

function cornerOf(a: End, b: End): CornerFaces | undefined {
  const turn = cross2(a.dir, b.dir);
  if (Math.abs(turn) < ANGLE_EPS) return; // in line, or folded back
  const side = (e: End, k: number, at = e.at): Point => translated(at, perp(e.dir), k * e.half);
  if (Math.abs(dot2(a.dir, b.dir)) < ANGLE_EPS) {
    if (a.half === b.half) return;
    return a.half > b.half ? [squareAt(a, b.half), undefined] : [undefined, squareAt(b, a.half)];
  }
  // The two walls arrive at one point, so the right of one is the left of the other.
  const m1 = meetLines(side(a, 1), a.dir, side(b, -1), b.dir);
  const m2 = meetLines(side(a, -1), a.dir, side(b, 1), b.dir);
  if (!m1 || !m2) return;
  const reach = Math.max(distanceBetween(m1, a.at), distanceBetween(m2, a.at));
  if (reach <= (MITER_LIMIT * (a.half + b.half)) / 2) {
    if (!inRange(m1) || !inRange(m2)) return;
    // Each corner may take half the segment, so two of them never cross over on one face, and it may
    // not reach past what the wall's own bend at the other end has left of that face.
    const fits = (e: End, right: Point, left: Point): boolean => {
      const r = -dot2(sub2(right, e.at), e.dir);
      const l = -dot2(sub2(left, e.at), e.dir);
      return Math.max(r, l) <= e.length / 2 && r + e.bend <= e.length && l - e.bend <= e.length;
    };
    if (!fits(a, m1, m2) || !fits(b, m2, m1)) return;
    return [faceOf(a, m1, m2), faceOf(b, m2, m1)];
  }
  // Bevelled. The outer side is the one the walls turn away from: the right of `a` when `b` arrives
  // from its left. The thicker wall takes the triangle between the two outer corners.
  const outer = turn > 0 ? 1 : -1;
  // Both faces are drawn through one point, the earlier wall's: the ends may differ by up to `SNAP_MM`.
  const c = a.at;
  const flush = (e: End, via?: Point[]): WallEndFace => faceOf(e, side(e, 1, c), side(e, -1, c), via);
  const wedge = (e: End, other: End, k: number): WallEndFace => {
    const tip = side(other, -k, c);
    return flush(e, k === 1 ? [tip, c] : [c, tip]);
  };
  return a.half >= b.half ? [wedge(a, b, outer), flush(b)] : [flush(a), wedge(b, a, -outer)];
}

/** Use the same non-degenerate runs for corner and cap contacts. */
export function cornerSegments(w: CornerWall): WallSegment[] {
  return segmentsOfWall({ ...w, id: "", category: "", points: [...w.points] }).filter((s) =>
    s.arc ? s.arc.sweep !== 0 && s.arc.r > 0 : s.a.x !== s.b.x || s.a.y !== s.b.y,
  );
}

/** Boxes asked what meets another: read through up to `CELL_FILL_READS` questions, else from an index, paid for. */
function boxReader(boxes: () => GridBox[], questions: number): (box: GridBox) => readonly number[] {
  const all = boxes();
  // A few corners read every box, which is less than an index costs to fill and at most a fixed number of
  // reads a box, so it is linear and free, as the pairing is; from there on the index answers, paid for.
  if (questions >= CELL_FILL_READS)
    return costedOverlapIndex(all, (reads) => chargeSteps(Math.ceil(reads / RING_READS_PER_STEP)));
  const every = all.map((_, i) => i);
  return () => every;
}

const boxOf = (ring: readonly Point[]): GridBox => {
  const b = polygonBounds(ring);
  return { minX: b.x, minY: b.y, maxX: b.x + b.w, maxY: b.y + b.h };
};
const around = (p: Point, r: number): GridBox => ({ minX: p.x - r, minY: p.y - r, maxX: p.x + r, maxY: p.y + r });

/** Three ends on one point, and the caps they give up. */
interface Three {
  ends: readonly End[];
  cuts: readonly Cut[];
}

/**
 * A ring round each segment as it is drawn, in the order of `segs.flat()`: with its cap, or out to the tip of the
 * bend or the corner it runs to. A curve's is the box round it, so a cap is kept too often beside one, never too seldom.
 */
function bodiesOf(segs: readonly WallSegment[][], faces: Array<WallEnds | undefined> | null): Point[][] {
  return segs.flatMap((run, wall) => {
    const cyclic = run.length > 1 && distanceBetween(run[0]!.a, run.at(-1)!.b) <= SNAP_MM;
    return run.map((s, i) => {
      const half = s.thickness / 2;
      if (s.arc) {
        const b = segBox(s);
        const [x, y, X, Y] = [b.minX - half, b.minY - half, b.maxX + half, b.maxY + half];
        return [pointAt(x, y), pointAt(X, y), pointAt(X, Y), pointAt(x, Y)];
      }
      const dir = unit2(sub2(s.b, s.a));
      const past = (next: WallSegment | undefined, face: WallEndFace | undefined, at: Point, k: 1 | -1): number => {
        if (next && !next.arc) {
          // A bend's tip stands h·tan(t/2) past it, and a bevelled one's no further than a cap.
          const open = 1 + dot2(dir, unit2(sub2(next.b, next.a)));
          return 2 > MITER_LIMIT * MITER_LIMIT * open ? half : half * Math.max(1, Math.sqrt((2 - open) / open));
        }
        const tips = face ? [face.plus, face.minus, ...(face.via ?? [])] : [];
        return maxOf([half, ...tips.map((p) => k * dot2(sub2(p, at), dir))]);
      };
      const ends = faces?.[wall];
      const before = past(run[i - 1] ?? (cyclic ? run.at(-1) : undefined), i === 0 ? ends?.start : undefined, s.a, -1);
      const after = past(
        run[i + 1] ?? (cyclic ? run[0] : undefined),
        i === run.length - 1 ? ends?.end : undefined,
        s.b,
        1,
      );
      return segmentRectangle(s.a, s.b, s.thickness, [before, after]);
    });
  });
}

/**
 * The junctions of three that can give their caps up. One keeps them all where an opening reaches its point,
 * and where a cap is all that joins it to another wall: one that touches what would go, and is not written to
 * the line of any of the three. `faces` are the two-end corners' (the other walls are read as drawn).
 */
function clearThrees(
  threes: Three[],
  walls: readonly CornerWall[],
  segs: readonly WallSegment[][],
  faces: Array<WallEnds | undefined> | null,
  openings: readonly CornerOpening[],
): Three[] {
  if (threes.length === 0) return threes;
  const all = segs.flat();
  const bodies = bodiesOf(segs, faces);
  const near = boxReader(() => bodies.map(boxOf), threes.length);
  const cut = openings.length > 0 ? openings : walls.flatMap((w) => w.openings ?? []);
  const opened = boxReader(() => cut.map((o) => around(o.at, o.width / 2 + SNAP_MM)), threes.length);
  return threes.filter(({ ends, cuts }) => {
    const at = ends[0]!.at;
    const own = ends.map((e) => e.seg);
    const onLine = (p: Point): boolean => own.some((s) => distPointToWallSegment(p, s) <= SNAP_MM);
    // One in a wall of the three, as far as that wall runs on straight: a point written along its line ends nothing.
    const along = (p: Point): boolean =>
      ends.some(
        (e) =>
          Math.abs(cross2(sub2(p, at), e.dir)) <= SNAP_MM &&
          segs[e.wall]!.some((s) => distPointToWallSegment(p, s) <= SNAP_MM),
      );
    const reaches = ({ at: p, width }: CornerOpening): boolean =>
      distanceBetween(p, at) <= width / 2 + SNAP_MM && (onLine(p) || along(p));
    if (opened(around(at, SNAP_MM)).some((i) => reaches(cut[i]!))) return false;
    return cuts.every(({ end, reach }) => {
      // What would go, grown by the joinery's snap on every side but the one that stays.
      const wide = { ...end, half: end.half + SNAP_MM };
      const from = squareAt(wide, reach);
      const to = squareAt(wide, end.half + SNAP_MM);
      const ring = [from.plus, to.plus, to.minus, from.minus];
      return near(boxOf(ring)).every((i) => {
        const s = all[i]!;
        return own.includes(s) || onLine(s.a) || onLine(s.b) || !convexMeet(ring, bodies[i]!);
      });
    });
  });
}

/**
 * Each wall's end faces, by index into `walls`, or `undefined` for a wall that keeps both its square
 * caps; `null` when every wall does. The set is the walls that stand together: a corner is read off
 * them alone. `openings` are the set's doors, windows and openings where its walls do not hold them yet.
 */
export function wallCorners(
  walls: readonly CornerWall[],
  segs = walls.map(cornerSegments),
  openings: readonly CornerOpening[] = [],
): Array<WallEnds | undefined> | null {
  const intern = new PointInterner();
  const groups = new Map<Point, End[]>();
  const take = (e: End) => collectEnd(groups, intern.get(e.at), e);
  walls.forEach((w, i) => {
    straightEnds(w, i, segs[i]!, take);
  });
  // Only pairs and threes on a point qualify. Keep the first wall's point for the bevel.
  const found: { ends: End[]; faces?: CornerFaces; cuts?: Cut[] }[] = [];
  for (const ends of groups.values()) {
    if (new Set(ends.map((e) => e.wall)).size !== ends.length) continue;
    if (ends.length === 2) {
      const faces = cornerOf(ends[0]!, ends[1]!);
      if (faces) found.push({ ends, faces });
    } else if (ends.length === 3) {
      // Demolition supplies no floor, and a measured step is a joint of its own.
      if (ends.some((e) => walls[e.wall]!.status === "demolish" || walls[e.wall]!._step?.[e.which])) continue;
      const cuts = threeEnds(ends);
      if (cuts.length > 0) found.push({ ends, cuts });
    }
  }
  if (found.length === 0) return null;

  const all = segs.flat();
  const segsAt = boxReader(() => all.map(segBox), found.length);
  const threes: Three[] = [];
  let out: Array<WallEnds | undefined> | null = null;
  const stop = (e: End, face: WallEndFace | undefined): void => {
    if (!face) return;
    out ??= walls.map(() => undefined);
    out[e.wall] = { ...out[e.wall], [e.which]: face };
  };
  for (const { ends, faces, cuts } of found) {
    const at = ends[0]!.at;
    // The end segments, and nothing else, may stand on the point.
    if (
      segsAt(around(at, SNAP_MM)).filter((i) => distPointToWallSegment(at, all[i]!) <= SNAP_MM).length !== ends.length
    )
      continue;
    if (faces) for (const [i, face] of faces.entries()) stop(ends[i]!, face);
    if (cuts) threes.push({ ends, cuts });
  }
  for (const { ends, cuts } of clearThrees(threes, walls, segs, out, openings))
    for (const { end, reach } of cuts) {
      const face = squareAt(end, reach, ends[0]!.at);
      // Flush on the point and met there: no free end, and nothing is read past it.
      stop(end, reach === 0 ? { ...face, free: false } : face);
    }
  return out;
}
