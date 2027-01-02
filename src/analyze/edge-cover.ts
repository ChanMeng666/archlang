/**
 * How much of a room edge the walls back: the runs one edge's walls cover ({@link edgeWallCover}) and the
 * widest gap round an arc-edged ring ({@link largestPerimeterGapEdges}). Apart from `analyze.ts` because the
 * playground's compiler chunk takes whole files (`src/compile-path.ts`) and of the drawings
 * only an accessible one measures either, for its caption (`src/describe/caption.ts`), which that chunk leaves out
 * (card RM9.598).
 */

import type { Point } from "../ast.js";
import type { WallSegment } from "../geometry.js";
import { type Arc, arcAngleOffset, arcTangentAt } from "../geometry/arc.js";
import { type EdgeLoop, pointKey } from "../geometry/band.js";
import { collinearOverlapLength, cross3, VERTEX_EPS } from "../geometry/polygon.js";
import { mergedLength } from "../geometry/rect.js";
import { wallReach } from "./rooms.js";
import { MITER_LIMIT } from "../scene.js";

/**
 * How {@link edgeWallCover} decides that a wall stands on an edge by its BODY, not its
 * centreline: the segment is parallel to the edge and its body (centreline ± half its
 * thickness, widened by `slack` on each side) meets the strip `halfGap` either side of the
 * edge's line (the gap between two rooms drawn to a wall's faces; 0 when they share a line).
 */
export interface WallBodyTest {
  halfGap: number;
  slack: number;
  /** In the shared-room rule only, count the faces at the ends separately from partitions. */
  endCover?: EndCover;
  /** Parallel walls that can turn into a gap, including at either end of the shared edge. */
  returns?: ReturnWall[];
}

/** True when the interval trims an end rather than splitting the run. */
type EndCover = (lo: number, hi: number) => boolean;
type ReturnWall = [wall: Run, start: number, end: number];
type CoverBasis = "wall" | "centreline";
/** A deliberately open span can back its own edge, but has no solid body crossing another. */
export type PerimeterSegment = WallSegment & {
  openRun?: true;
  /** The point before `a` when the same straight wall, or another standing one, runs on in line there. */
  before?: Point;
  /** The point past `b` when another standing wall runs on in line there. */
  after?: Point;
};
type Run = Pick<PerimeterSegment, "a" | "b" | "thickness" | "arc" | "openRun" | "before" | "after">;

/** A collinear vertex within one authored wall is not a pair of free caps. */
export function continuingFrom(s: WallSegment, previous: WallSegment): Point | undefined {
  if (s.arc || previous.arc || previous.b !== s.a || cross3(previous.a, s.a, s.b) !== 0) return;
  const dot = (s.a.x - previous.a.x) * (s.b.x - s.a.x) + (s.a.y - previous.a.y) * (s.b.y - s.a.y);
  return dot > 0 ? previous.a : undefined;
}

/**
 * A wet-room edge can meet either the usual centreline tolerance or the wall itself.
 * For a curve, reserve any centre offset from the half-thickness so a displaced
 * drum cannot claim its far side by radius alone.
 * A caption that says "to wall centrelines" needs the original line test throughout.
 */
export function perimeterReach(thickness: number, tol: number, basis: CoverBasis = "wall", offset = 0): number {
  return basis === "centreline" ? tol : wallReach(thickness, tol, offset);
}

/**
 * The part of a straight edge in a wall's annular sector. In edge coordinates the
 * two circles cut out concentric intervals. Subtract the inner one and clip to
 * the two radial ends. A major arc excludes the open wedge between its ends.
 */
function arcCover(
  covered: Array<[number, number]>,
  a: Point,
  b: Point,
  ux: number,
  uy: number,
  len: number,
  arc: Arc,
  half: number,
  openRun = false,
): void {
  const { center, r, sweep } = arc;
  const dx = center.x - a.x;
  const dy = center.y - a.y;
  const across = Math.abs(dx * uy - dy * ux);
  if (across >= r + half || sweep === 0) return;
  const mid = dx * ux + dy * uy;
  const span = (radius: number) => Math.sqrt((radius - across) * (radius + across));
  let outer = span(r + half);
  // An open arc backs the edge only where its tangent is within 45° of it.
  // There the radius projects no farther along the edge than across it.
  if (openRun) outer = Math.min(outer, across);
  const left = Math.max(0, mid - outer);
  const right = Math.min(len, mid + outer);
  if (right <= left) return;

  const major = Math.abs(sweep) > Math.PI;
  let lo = left;
  let hi = right;
  // A half-plane test along the edge is linear in the two endpoint values.
  const clip = (from: number, to: number) => {
    if (from < 0 && to >= 0) lo = Math.max(lo, (len * from) / (from - to));
    else if (from >= 0 && to < 0) hi = Math.min(hi, (len * from) / (from - to));
    else if (from < 0 || (major && from === 0 && to === 0)) hi = lo;
  };
  const radial = (p: Point, q: Point, sign: number) => {
    // The centre solve can put an axis-aligned radius a few ulps off its
    // line. If p is on the edge, check the other endpoint against the
    // circle centred exactly one radius along that line. No slack.
    if (cross3(a, b, p) === 0) {
      const d = (center.x - p.x) * ux + (center.y - p.y) * uy;
      if (Math.abs(d) === r && (q.x - p.x - d * ux) ** 2 + (q.y - p.y - d * uy) ** 2 === r * r) {
        if (major) hi = lo;
        return;
      }
    }
    clip(sign * cross3(center, p, a), sign * cross3(center, p, b));
  };
  const sign = sweep > 0 !== major ? 1 : -1;
  if (Math.abs(sweep) === Math.PI) {
    // Both radii are on the written diameter, even on a sloping chord.
    clip(-sign * cross3(arc.a, arc.b, a), -sign * cross3(arc.a, arc.b, b));
  } else {
    radial(arc.a, arc.b, sign);
    radial(arc.b, arc.a, -sign);
  }
  const add = (start: number, end: number) => {
    if (!major || hi <= lo) {
      const from = Math.max(start, major ? left : lo);
      const to = Math.min(end, major ? right : hi);
      if (to > from) covered.push([from, to]);
    } else {
      if (start < lo) covered.push([start, Math.min(end, lo)]);
      if (end > hi) covered.push([Math.max(start, hi), end]);
    }
  };
  // On the written chord, eliminate the centre distance before taking
  // the square root. Squaring a rounded centre can turn exactly 300 mm
  // into 300.0000000001 mm and change the warning.
  let inner = 0;
  if (r > half && cross3(a, b, arc.a) === 0 && cross3(a, b, arc.b) === 0) {
    const chord2 = (arc.b.x - arc.a.x) ** 2 + (arc.b.y - arc.a.y) ** 2;
    inner = Math.sqrt(Math.max(0, chord2 / 4 - half * (2 * r - half)));
  } else if (across < r - half) inner = span(r - half);
  if (inner === 0) add(left, right);
  else {
    if (left < mid - inner) add(left, Math.min(right, mid - inner));
    if (right > mid + inner) add(Math.max(left, mid + inner), right);
  }
}

/** Charge reads before indexing or visiting a joint. The second argument marks a cache miss. */
export type CornerMeter = (reads: number, building?: boolean) => void;

interface End {
  wall: Run;
  at: Point;
  into: Point;
  length: number;
}

type Ends = Map<string, End[]>;
const corners = new WeakMap<readonly Run[], Ends>();

/** One bucket per joint. Storing every end avoids privileging the first wall in source order. */
function cornerEnds(segs: readonly Run[], pay?: CornerMeter): Ends {
  const cached = corners.get(segs);
  if (cached) return cached;
  pay?.(2 * segs.length, true);
  const ends: Ends = new Map();
  for (const wall of segs) {
    // A passage backs its own span, but only standing walls form corners (ADR 0027).
    if (wall.openRun) continue;
    const dx = wall.b.x - wall.a.x;
    const dy = wall.b.y - wall.a.y;
    const length = Math.hypot(dx, dy);
    if (!length || !wall.thickness) continue;
    for (const at of [wall.a, wall.b]) {
      const dir = wall.arc ? arcTangentAt(wall.arc, at) : { x: dx / length, y: dy / length };
      const into = at === wall.a ? dir : { x: -dir.x, y: -dir.y };
      const key = pointKey(at);
      const bucket = ends.get(key) ?? [];
      bucket.push({ wall, at, into, length });
      ends.set(key, bucket);
    }
  }
  corners.set(segs, ends);
  return ends;
}

// At a face almost parallel to the edge, k + cos*d can lose every
// significant digit. Use 1 - |cos| = sin² / (1 + |cos|).
function faceReach(k: number, d: number, cos: number, sin: number): number {
  return cos * d < 0 ? (k - Math.abs(d)) / sin + (Math.abs(d) * sin) / (1 + Math.abs(cos)) : (k + cos * d) / sin;
}

/**
 * An end written on the line, square to it, is read as at least this far past it (mm): a T-joint is
 * written with its end on the other wall's centreline. Square means that this much closes the whole thickness.
 */
const END_PAST_MM = 10;

/**
 * Cut a non-parallel wall by the edge line. In edge coordinates a wall
 * through (station, -d) meets the line between its two offset faces.
 * First clip to the square ends by projecting onto the wall direction
 * without normalising it. A square end written on the line counts
 * as {@link END_PAST_MM} past it, unless `joined` names that point (the joint is measured by
 * {@link joinedCover}). A sloping end covers the part of its section that is there.
 * Intentional open runs only back their own boundary.
 */
function crossingCover(
  covered: Array<[number, number]>,
  a: Point,
  b: Point,
  ux: number,
  uy: number,
  len: number,
  s: Run,
  turn: number,
  joined: ReadonlySet<string>,
  endCover?: EndCover,
): void {
  if (s.openRun || !s.thickness) return;
  const sx = s.b.x - s.a.x;
  const sy = s.b.y - s.a.y;
  const dx = s.a.x - a.x;
  const dy = s.a.y - a.y;
  let start = dx * sx + dy * sy;
  let end = (s.b.x - a.x) * sx + (s.b.y - a.y) * sy;
  const dot = (b.x - a.x) * sx + (b.y - a.y) * sy;
  let lo = 0;
  let hi = len;
  const sl = Math.hypot(sx, sy);
  // Reconstructing the shared line can displace a perpendicular cap by
  // float dust. These projections use the unnormalised wall direction.
  const eps = VERTEX_EPS * sl;
  const cos = dot / (len * sl);
  const sin = Math.abs(turn) / sl;
  const k = s.thickness / 2;
  if (k * Math.abs(cos) <= END_PAST_MM * sin) {
    // How far past the line each end is, along the wall. Only the nearer one can be the joint.
    const first = (sl * (dx * uy - dy * ux)) / turn;
    const last = sl - first;
    const past = Math.min(first, last);
    const at = first <= last ? s.a : s.b;
    if (past >= -VERTEX_EPS && past < END_PAST_MM && ((at === s.a ? s.before : s.after) || !joined.has(pointKey(at)))) {
      if (at === s.a) start -= (END_PAST_MM - past) * sl;
      else end += (END_PAST_MM - past) * sl;
    }
  }
  if (Math.abs(dot) <= eps) {
    if (start > eps || (start >= -eps && !s.before) || end < -eps || (end <= eps && !s.after)) return;
  } else {
    lo = Math.max(0, ((dot > 0 ? start : end) * len) / dot);
    hi = Math.min(len, ((dot > 0 ? end : start) * len) / dot);
    if (hi <= lo) return;
  }
  const station = dx * ux + dy * uy;
  const d = Math.sign(turn) * (dx * uy - dy * ux);
  lo = Math.max(lo, station - faceReach(k, -d, cos, sin));
  hi = Math.min(hi, station + faceReach(k, d, cos, sin));
  if (hi > lo && !endCover?.(lo, hi)) covered.push([lo, hi]);
}

/**
 * Slice the joined wall at the room edge's depth. Local x points past the
 * straight wall's end, y towards the other run. In that frame its direction
 * is (cos, sin), sin positive. Its outer face solves x sin - y cos = k.
 * The mitre tip is only the answer at y = -h. At a free end there is no join.
 */
function joinedCover(
  covered: Array<[number, number]> | EndCover,
  ends: Ends,
  wall: Run,
  at: Point,
  a: Point,
  ux: number,
  uy: number,
  station: number,
  dir: number,
  len: number,
  pay?: CornerMeter,
): void {
  if (wall.openRun) return;
  if (dir > 0 ? station >= len : station <= 0) return;
  const bucket = ends.get(pointKey(at));
  if (!bucket || bucket.length < 2) return;
  pay?.(bucket.length);
  const h = wall.thickness / 2;
  const x = ux * dir;
  const y = uy * dir;
  const depth = (a.y - at.y) * x - (a.x - at.x) * y;
  for (const end of bucket) {
    if (end.wall === wall) continue;
    const turn = x * end.into.y - y * end.into.x;
    const sin = Math.abs(turn);
    if (sin <= 1e-9) continue;
    const cos = x * end.into.x + y * end.into.y;
    const d = Math.sign(turn) * depth;
    const k = end.wall.thickness / 2;
    const limit = (MITER_LIMIT * (h + k)) / 2;
    let lo = 0;
    let hi: number;
    const arc = end.wall.arc;
    if (arc) {
      // arcCover already counts the annular sector. Only add the joint
      // behind its radial end. Take the circle root on the joint's side.
      const dx = arc.center.x - end.at.x;
      const dy = arc.center.y - end.at.y;
      const cx = dx * x + dy * y;
      const cy = Math.sign(turn) * (dy * x - dx * y);
      const r = arc.r - Math.sign(cx) * k;
      const face = (offset: number) => cx - Math.sign(cx) * Math.sqrt(r * r - (offset - cy) ** 2);
      // As in band.joinAt, bevel if the two faces cannot meet within
      // the mitre limit. The bevel runs from (0,-h) to (k sin,-k cos).
      if (r > 0 && Math.hypot(face(-h), h) <= limit) hi = face(d);
      else if (d <= -k * cos && h > k * cos) hi = (k * sin * (d + h)) / (h - k * cos);
      else continue;
      if (cos > 0) hi = Math.min(hi, (-sin * d) / cos);
      else if (cos < 0) lo = Math.max(lo, (-sin * d) / cos);
      else if (d > 0) continue;
    } else {
      hi = faceReach(k, d, cos, sin);
      // A short return can end before this slice, or start beyond a
      // gap when the two thicknesses differ. Clip to its finite body.
      if (cos > 0) {
        lo = Math.max(0, (cos * d - k) / sin);
        hi = Math.min(hi, (end.length - sin * d) / cos);
      } else if (cos < 0) lo = Math.max(0, (end.length - sin * d) / cos);
      else if (sin * d > end.length) continue;
      // Beyond the mitre limit the outer faces are joined by a bevel
      // from (0,-h) to (k sin,-k cos).
      if (d < -k * cos && Math.hypot((k - cos * h) / sin, h) > limit)
        hi = Math.min(hi, (k * sin * (d + h)) / (h - k * cos));
    }
    if (!(hi > lo)) continue;
    const from = Math.max(0, station + (dir > 0 ? lo : -hi));
    const to = Math.min(len, station + (dir > 0 ? hi : -lo));
    if (!(to > from)) continue;
    if (typeof covered === "function") covered(from, to);
    else covered.push([from, to]);
  }
}

/** Only a run with an opening needs its curved faces and joined returns.
 * Keep at most one widened span per parallel wall, even at a many-way joint.
 * The caller prepaid the segments and possible returns. */
export function sharedEndFaces(
  a: Point,
  b: Point,
  straight: readonly Run[],
  curves: readonly Run[],
  returns: readonly ReturnWall[],
  trim: EndCover,
  pay: CornerMeter,
): Array<[number, number]> {
  const widened: Array<[number, number]> = [];
  const len = Math.hypot(b.x - a.x, b.y - a.y);
  const ux = (b.x - a.x) / len;
  const uy = (b.y - a.y) / len;
  for (const s of curves) {
    if (!s.arc || s.openRun) continue;
    const intervals: Array<[number, number]> = [];
    arcCover(intervals, a, b, ux, uy, len, s.arc, s.thickness / 2);
    for (const [lo, hi] of intervals) trim(lo, hi);
  }
  if (!returns.length) return widened;
  if (curves.length) pay(straight.length + curves.length);
  const ends = cornerEnds(curves.length ? straight.concat(curves) : straight, pay);
  for (const [s, t1, t2] of returns) {
    const dir = t1 < t2 ? 1 : -1;
    const left = Math.min(t1, t2);
    const right = Math.max(t1, t2);
    let lo = left;
    let hi = right;
    const extend = (from: number, to: number): boolean => {
      if (trim(from, to)) return true;
      // A detached slice across an offset edge cannot extend this wall.
      if (from > right + VERTEX_EPS || to < left - VERTEX_EPS) return false;
      lo = Math.min(lo, from);
      hi = Math.max(hi, to);
      return true;
    };
    joinedCover(extend, ends, s, s.a, a, ux, uy, t1, -dir, len, pay);
    joinedCover(extend, ends, s, s.b, a, ux, uy, t2, dir, len, pay);
    if (lo < left || hi > right) widened.push([lo, hi]);
  }
  return widened;
}

/**
 * The runs of a straight edge `a`→`b` backed by walls, clipped to the edge,
 * as intervals in mm from `a` (unmerged, crossing walls last). Wet rooms and captions use
 * {@link perimeterReach} for parallel walls. Wet rooms also count crossings.
 * A {@link WallBodyTest} instead measures the strip between
 * two rooms for `W_BOUNDARY_NO_WALL` and related checks, independently of `tol`.
 */
export function edgeWallCover(
  a: Point,
  b: Point,
  segs: readonly Run[],
  tol: number,
  test: WallBodyTest | CoverBasis | "axis" = "wall",
  pay?: CornerMeter,
): Array<[number, number]> {
  const len = Math.hypot(b.x - a.x, b.y - a.y);
  if (len === 0) return [];
  const ux = (b.x - a.x) / len;
  const uy = (b.y - a.y) / len;
  const covered: Array<[number, number]> = [];
  const wet = test === "wall" || test === "axis";
  const endCover = typeof test === "object" ? test.endCover : undefined;
  let joins: Ends | undefined;
  const crossing: Array<[wall: Run, turn: number]> = [];
  pay?.(segs.length);
  for (const s of segs) {
    if (s.arc) {
      if (wet) arcCover(covered, a, b, ux, uy, len, s.arc, s.thickness / 2, s.openRun);
      continue;
    }
    const sx = s.b.x - s.a.x;
    const sy = s.b.y - s.a.y;
    const turn = ux * sy - uy * sx;
    const across = Math.abs((s.a.x - a.x) * -uy + (s.a.y - a.y) * ux);
    if (test === "centreline") {
      if (collinearOverlapLength(a, b, s.a, s.b, tol) <= 0) continue;
    } else if (test === "axis") {
      // Retain the rectangle rule's absolute parallel test and midpoint.
      if (Math.abs(turn) >= 1e-6) {
        crossing.push([s, turn]);
        continue;
      }
      const fixed = ux ? a.y : a.x;
      const mid = ux ? (s.a.y + s.b.y) / 2 : (s.a.x + s.b.x) / 2;
      if (Math.abs(mid - fixed) > perimeterReach(s.thickness, tol)) continue;
    } else {
      const sl = Math.hypot(sx, sy);
      if (sl < VERTEX_EPS) continue;
      if (Math.abs(turn) / sl > 1e-9) {
        // A common line needs exactly the wet-room slice. Widening it to
        // a strip by even an epsilon changes rounding at a sloping face.
        if (test === "wall" || (test.halfGap === 0 && endCover)) crossing.push([s, turn]);
        continue;
      }
      if (test === "wall") {
        if (len < VERTEX_EPS || across > perimeterReach(s.thickness, tol)) continue;
      } else if (across - s.thickness / 2 - test.slack > test.halfGap) continue;
    }
    const t1 = (s.a.x - a.x) * ux + (s.a.y - a.y) * uy;
    const t2 = (s.b.x - a.x) * ux + (s.b.y - a.y) * uy;
    if (
      typeof test === "object" &&
      test.returns &&
      across <= s.thickness / 2 &&
      (Math.min(t1, t2) > 0 || Math.max(t1, t2) < len)
    )
      test.returns.push([s, t1, t2]);
    if (wet && across <= perimeterReach(s.thickness, tol) && (Math.min(t1, t2) > 0 || Math.max(t1, t2) < len)) {
      joins ??= cornerEnds(segs, pay);
      const dir = t1 < t2 ? 1 : -1;
      joinedCover(covered, joins, s, s.a, a, ux, uy, t1, -dir, len, pay);
      joinedCover(covered, joins, s, s.b, a, ux, uy, t2, dir, len, pay);
    }
    const lo = Math.max(0, Math.min(t1, t2));
    const hi = Math.min(len, Math.max(t1, t2));
    if (hi > lo) covered.push([lo, hi]);
  }
  if (!crossing.length) return covered;
  // In the shared-room rule a wall that turns off the run keeps its drawing endpoint at the joint:
  // `sharedEndFaces` measures that turn, but for a demolished run, which has no joint.
  const joined = new Set<string>();
  if (typeof test === "object")
    for (const [s] of test.returns ?? []) if (!s.openRun) joined.add(pointKey(s.a)).add(pointKey(s.b));
  for (const [s, turn] of crossing) crossingCover(covered, a, b, ux, uy, len, s, turn, joined, endCover);
  return covered;
}

/**
 * `largestPerimeterGapRing` (`analyze/perimeter-gap.ts`) for an arc-edged room ring (card ARC2), on its EXACT `edges`:
 * a straight edge is measured as the ring path measures it (byte for byte, `edgeWallCover`), and
 * an arc edge as `largestPerimeterGapCircle` measures a circle, by angle against the arc
 * walls concentric with it (centre within `tol`, radius within {@link perimeterReach}).
 * An admitted wall arc covers the angles between its two
 * endpoints along the room's arc (from the room arc's start, in its direction; either way round,
 * since a wall may run against the ring), clipped to the room arc's sweep; the edge's gap is
 * `r × (|sweep| − covered)`. The worst edge is the answer, as on any ring.
 */
export function largestPerimeterGapEdges(
  edges: EdgeLoop,
  segs: readonly WallSegment[],
  tol: number,
  basis: CoverBasis = "wall",
  pay?: CornerMeter,
): number {
  let worst = 0;
  // Start on a curve so a straight run across the ring's closing vertex stays together.
  // The caption passes a single edge at a time.
  const first =
    edges.length > 1
      ? Math.max(
          0,
          edges.findIndex((e) => e.t === "arc"),
        )
      : 0;
  for (let i = 0; i < edges.length; i++) {
    const e = edges[(first + i) % edges.length]!;
    let gap: number;
    if (e.t === "line") {
      // As in effectiveVertices for straight polygons, skip straight-through vertices.
      let end = e.b;
      while (i + 1 < edges.length) {
        const next = edges[(first + i + 1) % edges.length]!;
        if (next.t !== "line" || Math.abs(cross3(e.a, end, next.b)) >= VERTEX_EPS) break;
        end = next.b;
        i++;
      }
      const len = Math.hypot(end.x - e.a.x, end.y - e.a.y);
      if (len === 0) continue;
      gap = len - mergedLength(edgeWallCover(e.a, end, segs, tol, basis, pay));
    } else {
      const arc = e.arc;
      const mag = Math.abs(arc.sweep);
      const covered: Array<[number, number]> = [];
      for (const s of segs) {
        const w = s.arc;
        if (!w) continue;
        const offset = Math.hypot(w.center.x - arc.center.x, w.center.y - arc.center.y);
        if (offset > tol || Math.abs(w.r - arc.r) > perimeterReach(s.thickness, tol, basis, offset)) continue;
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
