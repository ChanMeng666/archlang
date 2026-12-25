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
 * Step meter (`MAX_EVAL_STEPS`, `src/expr.ts`): each standing wall read against a run is charged
 * {@link PAIR_STEPS} before it is read.
 */

import type { Point } from "../ast.js";
import { chargeSteps } from "../expr.js";
import { arcContainsRay, arcLength, arcParamAt } from "../geometry/arc.js";
import type { Arc } from "../geometry/arc.js";
import { circleCircle, lineCircleParams, lineLineParams } from "../geometry/intersect.js";
import { segmentLength, segmentPointAlong, wallFaceProbes } from "../geometry.js";
import type { WallSegment } from "../geometry.js";

/** A stretch of a wall's run, mm from its first point along the wall itself. */
export type Stretch = [from: number, to: number];

/** What {@link closedStretches} reads of a wall segment. */
type Band = Pick<WallSegment, "a" | "b" | "arc" | "thickness">;

/** Less than this (mm) is a touch, not a wall in the way: far above float noise, far below any wall. */
const TOUCH_MM = 1e-3;

/** What reading one standing wall against one run is charged, in steps (`src/expr.ts`): measured at
 *  about 20 microseconds a pair, against 7 steps a microsecond. */
export const PAIR_STEPS = 140;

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

/**
 * The stretches of `run` that `walls` close off, in order along it and disjoint. `walls` are the
 * standing segments near the run; any farther than the run's thickness off its centreline closes
 * nothing.
 */
export function closedStretches(run: Band, walls: readonly Band[]): Stretch[] {
  const len = segmentLength(run);
  const reach = Math.max(run.thickness, 1);
  const lines = sidesOf(run, reach);
  const closed: Stretch[] = [];
  for (const w of walls) {
    chargeSteps(PAIR_STEPS);
    const sides = sidesOf(w, w.thickness / 2);
    const ends = endsOf(w);
    const at = [0, len];
    const add = (ps: readonly Point[]): void => {
      for (const p of ps) at.push(stationOn(run, p));
    };
    for (const e of ends) for (const s of sides) add(meet(e, s));
    for (const e of [...sides, ...ends]) for (const l of lines) add(meet(e, l));
    for (const s of sides) if ("c" in s) add(touches(run, s));
    at.sort((a, b) => a - b);
    for (let i = 0; i + 1 < at.length; i++) {
      const [from, to] = [at[i]!, at[i + 1]!];
      if (to - from <= TOUCH_MM) continue;
      const { plus, minus } = wallFaceProbes(run, segmentPointAlong(run, (from + to) / 2), reach);
      if (crossesBand(minus, plus, w)) closed.push([from, to]);
    }
  }
  closed.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const out: Stretch[] = [];
  for (const [from, to] of closed) {
    const last = out[out.length - 1];
    if (last && from - last[1] <= TOUCH_MM) last[1] = Math.max(last[1], to);
    else out.push([from, to]);
  }
  return out;
}
