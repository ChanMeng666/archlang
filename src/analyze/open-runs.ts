/**
 * Which parts of a wall that comes out (`status demolish`) a wall that stays closes off, for
 * `openRunsOf` (`src/analyze.ts`, card RM9.543).
 *
 * The wall's run is read station by station: at a station, the line straight across the wall, one
 * thickness off its centreline either way, is the way through, and its two ends are the points
 * `connectorFaces` reads the rooms at. Where a standing wall's band stands on that line there is no
 * way through. One rule therefore answers a new wall on the old line, a new wall beside it, a wall
 * that meets it (the run ends at that wall's FACE, not at its centreline) and one drawn past it.
 *
 * Exact on lines and circles, with no sampling: the blocked set can only change at a corner of the
 * band, where the band's outline meets one of the two lines the way through ends on, or where a
 * station's line touches a curved face. Those stations are listed (too many is harmless) and the
 * middle of each piece between them is asked.
 *
 * A standing wall is read as far as it is drawn ({@link partsOf}): an end that keeps its square cap stands half a
 * thickness past its last point, and a corner or a bend runs on to its mitre (RM9.1005). One thing is read off the
 * points alone: a gap those parts would shut altogether stays as wide as it is written ({@link closedAcross}).
 *
 * Step meter (`MAX_EVAL_STEPS`, `src/expr.ts`): each solid of a standing wall read against a run is charged
 * {@link PAIR_STEPS} before it is read.
 */

import type { Point } from "../ast.js";
import { chargeSteps } from "../expr.js";
import { arcContainsRay, arcLength, arcParamAt, arcTangentAt } from "../geometry/arc.js";
import type { Arc } from "../geometry/arc.js";
import { type BandFaces, faceEnd, faceStart, pointKey, PointInterner, SNAP_MM, wallBand } from "../geometry/band.js";
import { circleCircle, lineCircleParams, lineLineParams } from "../geometry/intersect.js";
import { cross3 } from "../geometry/polygon.js";
import { isOpenBoundary, segmentLength, segmentPointAlong, wallFaceProbes } from "../geometry.js";
import type { WallSegment } from "../geometry.js";
import type { RWall } from "../ir.js";
import { pushAll } from "../many.js";
import { wallEndsOf } from "../ir/side-tables.js";

/** A stretch of a wall's run, mm from its first point along the wall itself. */
export type Stretch = [from: number, to: number];

/** What {@link closedStretches} reads of a wall segment. */
type Band = Pick<WallSegment, "a" | "b" | "arc" | "thickness">;

/** A convex part of a wall as drawn, by its corners in turn, either way round. */
export type Part = readonly Point[];

/** What {@link closedStretches} reads: a segment between its two square ends, or a part past them. */
export type Solid = Band | Part;

/** Is a solid a {@link Part}? */
const isPart = (s: Solid): s is Part => Array.isArray(s);

/** Less than this (mm) is a touch, not a wall in the way: far above float noise, far below any wall. */
const TOUCH_MM = 1e-3;

/** What reading one solid of a standing wall against one run is charged, in steps (`src/expr.ts`): measured at
 *  about 20 microseconds a pair, against 7 steps a microsecond. */
export const PAIR_STEPS = 140;

/** Stretches in order along the run, those that touch made one. */
function unionOf(closed: readonly Stretch[]): Stretch[] {
  const out: Stretch[] = [];
  for (const [from, to] of [...closed].sort((a, b) => a[0] - b[0] || a[1] - b[1])) {
    const last = out[out.length - 1];
    if (last && from - last[1] <= TOUCH_MM) last[1] = Math.max(last[1], to);
    else out.push([from, to]);
  }
  return out;
}

/** An outline curve, unbounded: a line (point and unit direction) or a circle. */
type Curve = { p: Point; d: Point } | { c: Point; r: number };

/** The point `s` mm along `d` from `p`. */
const along = (p: Point, d: Point, s: number): Point => ({ x: p.x + d.x * s, y: p.y + d.y * s });

const unitOf = (a: Point, b: Point): Point => {
  const l = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  return { x: (b.x - a.x) / l, y: (b.y - a.y) / l };
};

/** The two curves `off` mm either side of a segment's centreline. */
function sidesOf(s: Band, off: number): Curve[] {
  if (s.arc) return [s.arc.r + off, s.arc.r - off].filter((r) => r > 0).map((r) => ({ c: s.arc!.center, r }));
  const d = unitOf(s.a, s.b);
  const n = { x: -d.y, y: d.x };
  return [along(s.a, n, off), along(s.a, n, -off)].map((p) => ({ p, d }));
}

/** The lines a segment's two ends are cut on, square to its run. */
function endsOf(s: Band): Curve[] {
  const arc = s.arc;
  if (arc) return [arc.a, arc.b].map((p) => ({ p, d: unitOf(arc.center, p) }));
  const d = unitOf(s.a, s.b);
  return [s.a, s.b].map((p) => ({ p, d: { x: -d.y, y: d.x } }));
}

function meet(u: Curve, v: Curve): Point[] {
  if ("p" in u) {
    if ("c" in v) return lineCircleParams(u.p, u.d, v.c, v.r).map((s) => along(u.p, u.d, s));
    const m = lineLineParams(u.p, u.d, v.p, v.d);
    return m ? [along(u.p, u.d, m.s)] : [];
  }
  return "p" in v ? meet(v, u) : circleCircle(u.c, u.r, v.c, v.r);
}

/** Where a line square to `run` touches the circle: the stations at which a curved face starts or ends. */
function touches(run: Band, { c, r }: { c: Point; r: number }): Point[] {
  if (!run.arc) {
    const d = unitOf(run.a, run.b);
    return [along(c, d, r), along(c, d, -r)];
  }
  // From the run's centre, the two tangents to the circle.
  const o = run.arc.center;
  const dist = Math.hypot(c.x - o.x, c.y - o.y);
  if (dist <= r) return [];
  return circleCircle(c, r, { x: (o.x + c.x) / 2, y: (o.y + c.y) / 2 }, dist / 2);
}

/** Does the way from `p` to `q` pass through the part, by more than a touch? */
function crossesPart(p: Point, q: Point, part: Part): boolean {
  const way = Math.sign(part.reduce((sum, v, i) => sum + cross3(part[0]!, v, part[(i + 1) % part.length]!), 0));
  let [from, to] = [0, Math.hypot(q.x - p.x, q.y - p.y)];
  const d = unitOf(p, q);
  for (let i = 0; i < part.length; i++) {
    const [a, b] = [part[i]!, part[(i + 1) % part.length]!];
    if (Math.hypot(b.x - a.x, b.y - a.y) <= TOUCH_MM) continue;
    const e = unitOf(a, b);
    // How far inside this edge the way starts, and how much further in it is per mm along it.
    const depth = way * (e.x * (p.y - a.y) - e.y * (p.x - a.x)) - TOUCH_MM;
    const gain = way * (e.x * d.y - e.y * d.x);
    if (Math.abs(gain) <= 1e-12) {
      if (depth <= 0) return false;
    } else if (gain > 0) from = Math.max(from, -depth / gain);
    else to = Math.min(to, -depth / gain);
  }
  return to - from > TOUCH_MM;
}

/** Does the way from `p` to `q` cross the wall's band, by more than a touch? */
function crossesBand(p: Point, q: Point, wall: Band): boolean {
  const h = wall.thickness / 2 - TOUCH_MM;
  if (h <= 0) return false;
  const len = Math.hypot(q.x - p.x, q.y - p.y);
  const d = unitOf(p, q);
  // The band is cut into the way at these distances; between two of them it is all wall or none.
  const cuts = [0, len];
  for (const e of [...sidesOf(wall, h), ...endsOf(wall)])
    for (const m of meet({ p, d }, e)) {
      const s = (m.x - p.x) * d.x + (m.y - p.y) * d.y;
      if (s > 0 && s < len) cuts.push(s);
    }
  cuts.sort((a, b) => a - b);
  for (let i = 0; i + 1 < cuts.length; i++) {
    if (cuts[i + 1]! - cuts[i]! <= TOUCH_MM) continue;
    if (inBand(along(p, d, (cuts[i]! + cuts[i + 1]!) / 2), wall, h)) return true;
  }
  return false;
}

/** Is the point within `h` of the segment's centreline, between its two square ends? */
function inBand(p: Point, s: Band, h: number): boolean {
  if (s.arc)
    return Math.abs(Math.hypot(p.x - s.arc.center.x, p.y - s.arc.center.y) - s.arc.r) < h && arcContainsRay(s.arc, p);
  const d = unitOf(s.a, s.b);
  const x = p.x - s.a.x;
  const y = p.y - s.a.y;
  const t = x * d.x + y * d.y;
  return Math.abs(y * d.x - x * d.y) < h && t > 0 && t < Math.hypot(s.b.x - s.a.x, s.b.y - s.a.y);
}

/** How far along the run `p` stands, held to its two ends. */
export function stationOn(run: { a: Point; b: Point; arc?: Arc }, p: Point): number {
  if (run.arc) return arcParamAt(run.arc, p) * arcLength(run.arc);
  const d = unitOf(run.a, run.b);
  return Math.min(segmentLength(run), Math.max(0, (p.x - run.a.x) * d.x + (p.y - run.a.y) * d.y));
}

/** The corners of a part, and the lines its edges stand on. */
const edgesOf = (part: Part): Curve[] => part.map((p, i) => ({ p, d: unitOf(p, part[(i + 1) % part.length]!) }));

const between = (p: Point, q: Point): number => Math.hypot(p.x - q.x, p.y - q.y);

/**
 * What a standing wall is drawn with (`wallBand`, `src/geometry/band.ts`) past the square ends of its segments: a
 * cap, the run to a corner's or a bend's mitre, and what fills a bevel. None where every end stops on its own point.
 * The curved side of a mitre on an arc is read on its chord.
 */
export function partsOf(w: RWall): Part[] {
  const faces: BandFaces = {};
  // A run an `open between` clause voids is read on its points alone.
  if (!isOpenBoundary(w)) wallBand(w, new PointInterner(), faces);
  const { segs, plus, minus } = faces;
  if (!segs || !plus || !minus) return [];
  const out: Part[] = [];
  const last = segs.length - 1;
  const cyclic = last > 0 && pointKey(segs[last]!.b) === pointKey(segs[0]!.a);
  const ends = cyclic ? undefined : wallEndsOf(w);
  // Each end of each segment: the way out of it, and its two faces' last points.
  const tipOf = (i: number, which: "a" | "b") => {
    const s = segs[i]!;
    const d = s.arc ? arcTangentAt(s.arc, s[which]) : unitOf(s.a, s.b);
    const out = which === "a" ? { x: -d.x, y: -d.y } : d;
    const at = which === "a" ? faceStart : faceEnd;
    return { at: s[which], out, sides: [at(plus[i]!), at(minus[i]!)] as const };
  };
  segs.forEach((s, i) => {
    for (const which of ["a", "b"] as const) {
      const { at, out: d, sides } = tipOf(i, which);
      const h = s.thickness / 2;
      const end = which === "a" ? i === 0 && !cyclic && "start" : i === last && !cyclic && "end";
      // `wallBand` gives a straight face with its cap on, and a curve's without.
      if (s.arc && end && !ends?.[end]) out.push([sides[0], along(sides[0], d, h), along(sides[1], d, h), sides[1]]);
      const feet = sides.map((tip): Point => {
        if (!s.arc) return along(tip, d, -((tip.x - at.x) * d.x + (tip.y - at.y) * d.y));
        const c = s.arc.center;
        return along(c, { x: at.x - c.x, y: at.y - c.y }, between(tip, c) / s.arc.r);
      });
      const beyond = sides.map(
        (tip, k) => between(tip, feet[k]!) > TOUCH_MM && (tip.x - at.x) * d.x + (tip.y - at.y) * d.y > 0,
      );
      if (beyond[0] && beyond[1]) out.push([feet[0]!, sides[0], sides[1], feet[1]!]);
      else for (const k of [0, 1] as const) if (beyond[k]) out.push([at, feet[k]!, sides[k]]);
    }
    const next = i < last ? i + 1 : cyclic ? 0 : -1;
    if (next < 0) return;
    // A bend past the mitre limit is filled, on its outside, between the two runs' faces.
    const [here, there] = [tipOf(i, "b"), tipOf(next, "a")];
    for (const k of [0, 1] as const) {
      const [a, b] = [here.sides[k], there.sides[k]];
      const way = { x: here.out.x + there.out.x, y: here.out.y + there.out.y };
      const outside = (a.x + b.x - 2 * s.b.x) * way.x + (a.y + b.y - 2 * s.b.y) * way.y > 0;
      if (outside && between(a, b) > TOUCH_MM) out.push([s.b, a, b]);
    }
  });
  // A bevelled corner's triangle: its path passes the end's own point, which the half with nothing beyond it ends on.
  for (const [end, at] of [
    [ends?.start, segs[0]!.a],
    [ends?.end, segs[last]!.b],
  ] as const) {
    if (!end?.via) continue;
    const path = [end.plus, ...end.via, end.minus];
    const on = path.findIndex((p) => between(p, at) <= SNAP_MM);
    out.push(on === 1 ? path.slice(1) : on === path.length - 2 ? path.slice(0, -1) : path);
  }
  return out;
}

/** Does any standing segment, or any part it is drawn with past its ends, stand across some of the run? */
export const standsAcross = (run: Band, segs: readonly Band[], parts: readonly Part[]): boolean =>
  closedStretches(run, segs).length > 0 || closedStretches(run, parts).length > 0;

/**
 * {@link closedStretches} of the standing segments near a run and of the {@link partsOf} near it. A gap between the
 * segments that the parts would leave less than `sliver` mm of anywhere is kept as written, on purpose: its author
 * wrote an opening there, and to report none, because two thick ends are drawn over it, would hide that. So
 * `describe()` can give a width where the drawing shows solid wall. Only the width of a way through is read so;
 * whether something stands between two of them is {@link standsAcross}.
 */
export function closedAcross(run: Band, segs: readonly Band[], parts: readonly Part[], sliver: number): Stretch[] {
  const written = closedStretches(run, segs);
  if (parts.length === 0) return written;
  const drawn = unionOf([...written, ...closedStretches(run, parts)]);
  // Both lists are in order and disjoint, and every written stretch lies in one drawn.
  const out: Stretch[] = [];
  let k = 0;
  let from = 0;
  for (const [lo, hi] of [...written, [segmentLength(run), Infinity] as Stretch]) {
    const inGap: Stretch[] = [];
    let open = from;
    let widest = 0;
    while (k < drawn.length && drawn[k]![1] <= from) k++;
    for (let j = k; j < drawn.length && drawn[j]![0] < lo; j++) {
      const [a, b] = [Math.max(from, drawn[j]![0]), Math.min(lo, drawn[j]![1])];
      widest = Math.max(widest, a - open);
      open = b;
      if (b > a) inGap.push([a, b]);
    }
    if (Math.max(widest, lo - open) >= sliver) pushAll(out, inGap);
    if (hi < Infinity) out.push([lo, hi]);
    from = hi;
  }
  return unionOf(out);
}

/**
 * The stretches of `run` that `walls` close off, in order along it and disjoint. `walls` are the
 * standing solids near the run; any farther than the run's thickness off its centreline closes
 * nothing.
 */
export function closedStretches(run: Band, walls: readonly Solid[]): Stretch[] {
  const len = segmentLength(run);
  const reach = Math.max(run.thickness, 1);
  const lines = sidesOf(run, reach);
  const closed: Stretch[] = [];
  for (const w of walls) {
    chargeSteps(PAIR_STEPS);
    const at = [0, len];
    const add = (ps: readonly Point[]): void => {
      for (const p of ps) at.push(stationOn(run, p));
    };
    if (isPart(w)) {
      add(w);
      for (const e of edgesOf(w)) for (const l of lines) add(meet(e, l));
    } else {
      const sides = sidesOf(w, w.thickness / 2);
      const ends = endsOf(w);
      for (const e of ends) for (const s of sides) add(meet(e, s));
      for (const e of [...sides, ...ends]) for (const l of lines) add(meet(e, l));
      for (const s of sides) if ("c" in s) add(touches(run, s));
    }
    at.sort((a, b) => a - b);
    for (let i = 0; i + 1 < at.length; i++) {
      const [from, to] = [at[i]!, at[i + 1]!];
      if (to - from <= TOUCH_MM) continue;
      const { plus, minus } = wallFaceProbes(run, segmentPointAlong(run, (from + to) / 2), reach);
      if (isPart(w) ? crossesPart(minus, plus, w) : crossesBand(minus, plus, w)) closed.push([from, to]);
    }
  }
  return unionOf(closed);
}
