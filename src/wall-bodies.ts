/**
 * The walls that stand in a straight host's run and that `junctionSpans` (`./opening-junctions.ts`) does not
 * read (RM9.704), for the lint rules and the edits that place an opening:
 *
 *  - a wall that stops short of the host's face by less than half its own thickness. The square cap of such an
 *    end reaches the host, so it is kept (`./geometry/free-ends.ts`) and the wall is drawn against the host;
 *  - a curved wall that passes the host part-way along itself, with neither end there.
 *
 * `junctionSpans` is also what a relational opening is refused by, and that refusal stays as it was: a plan
 * that compiled still compiles, and `lint` reports the wall instead.
 *
 * A curve is read as the same curve with a vertex where it crosses the host's centreline is: by its tangent
 * there ({@link TANGENT_SLACK_MM}), and by its own two faces where a tangent would be far out. The same
 * replaces a tangent reading at a vertex a curve runs on over.
 *
 * A curve that only touches the host, its centreline never crossing the host's at 5 degrees or more, lies along it
 * and is not read, as no parallel wall is: a drum drawn tangent to a straight wall is cut with it, each by an
 * opening of its own. So a bow that reaches into the host short of its centreline is not found (a known limit).
 *
 * Straight hosts only, as `junctionSpans` measures a curved one at its two ends. Kept off the compile path: no
 * drawing reads it. The caller charges for the scan.
 */

import { difference, distanceBetween, pointAt } from "./algebra/coordinates.js";
import type { Point } from "./ast.js";
import { segmentLength, type WallSegment } from "./geometry.js";
import { type Arc, arcTangentAt } from "./geometry/arc.js";
import { cross2, dot2 } from "./geometry/intersect.js";
import { maxOf, minOf } from "./many.js";
import { type JunctionSpan, JUNCTION_EPS, MEET_TOL_MM, PARALLEL_SIN, sameSeg, unitOf } from "./opening-junctions.js";

/** How far a tangent's reading of a curve's face may be out and still be used (mm): a quarter of the least nib a
 *  jamb needs. Within it a curve reads the same with a vertex at the crossing as without one. */
const TANGENT_SLACK_MM = 25;

type End = "a" | "b";
const ENDS = ["a", "b"] as const;

/** A segment {@link wallBodySpans} has to ask about. */
export interface WallBody {
  s: WallSegment;
  /** The ends drawn with a square cap. */
  cap: Record<End, boolean>;
  /** The ends another curve of the same wall carries on from, without a turn. */
  on: Record<End, boolean>;
}

/** What {@link wallBodySpans} reads for these, at its most: a count for the caller's charge. A wall end away from
 *  the host is a few comparisons, and a curve's two faces are met with both of the host's. */
export const bodyReads = (bodies: readonly WallBody[]): number => bodies.reduce((n, { s }) => n + (s.arc ? 40 : 4), 0);

/** The clear depth a door or doorway keeps in front of each wall face (mm): `doorwayLandingMm`'s default, and what
 *  an off-wall edit looks for a column in (`src/wall-advice.ts`). */
export const DOORWAY_LANDING_MM = 300;

/** The direction a segment leaves by at one of its ends. */
function leaving(s: WallSegment, end: End): Point | null {
  const d = s.arc ? arcTangentAt(s.arc, s[end]) : unitOf(difference(s.b, s.a));
  return d && end === "a" ? pointAt(-d.x, -d.y) : d;
}

/**
 * The segments of `segs` that can stand in a run unread: the curves, and those with an end `capped` says is drawn
 * square. Two passes over `segs`, which hold each wall's segments in order. `skip` names walls nothing is built along.
 */
export function wallBodies(
  segs: readonly WallSegment[],
  skip: ReadonlySet<string>,
  capped: (wallId: string, which: "start" | "end") => boolean,
): WallBody[] {
  const walls = new Map<string, WallSegment[]>();
  for (const s of segs) {
    if (skip.has(s.wallId) || !(s.thickness > 0)) continue;
    const of = walls.get(s.wallId);
    if (of) of.push(s);
    else walls.set(s.wallId, [s]);
  }
  const out: WallBody[] = [];
  for (const [id, of] of walls) {
    const n = of.length;
    const ring = n > 1 && distanceBetween(of[0]!.a, of[n - 1]!.b) <= JUNCTION_EPS;
    for (const [i, s] of of.entries()) {
      const at = (end: End): { cap: boolean; on: boolean } => {
        const j = end === "a" ? i - 1 : i + 1;
        const next = of[ring ? (j + n) % n : j];
        if (!next) return { cap: capped(id, end === "a" ? "start" : "end"), on: false };
        const [u, v] = [leaving(s, end), leaving(next, end === "a" ? "b" : "a")];
        const on = !!s.arc && !!next.arc && !!u && !!v && dot2(u, v) < 0 && Math.abs(cross2(u, v)) < PARALLEL_SIN;
        return { cap: false, on };
      };
      const [a, b] = [at("a"), at("b")];
      if (s.arc || a.cap || b.cap) out.push({ s, cap: { a: a.cap, b: b.cap }, on: { a: a.on, b: b.on } });
    }
  }
  return out;
}

export interface Span {
  lo: number;
  hi: number;
}

/** The stretch of x a convex ring covers within `|y| <= h`, or null. */
function ringIn(ring: readonly Point[], h: number): Span | null {
  const xs: number[] = [];
  for (const [i, p] of ring.entries()) {
    const q = ring[(i + 1) % ring.length]!;
    if (Math.abs(p.y) <= h) xs.push(p.x);
    for (const c of [-h, h]) if (p.y < c !== q.y < c) xs.push(p.x + ((q.x - p.x) * (c - p.y)) / (q.y - p.y));
  }
  if (xs.length === 0) return null;
  const [lo, hi] = [minOf(xs), maxOf(xs)];
  return hi - lo > JUNCTION_EPS ? { lo, hi } : null;
}

/** One unbroken part of a curved wall within a host's faces. `ends`: the curve's own ends it reaches. */
interface Passage extends Span {
  ends: End[];
  from: number;
  to: number;
}

/** A curve in the host's own frame, x along it from its start and y across it from its centreline. */
interface Curve {
  x: number;
  y: number;
  r: number;
  start: number;
  sweep: number;
  half: number;
}

const TAU = 2 * Math.PI;

/** Every angle of `angles` and its turns that lies on the stretch `[from, to]`, at most two turns long. */
const turnsIn = (angles: readonly number[], from: number, to: number): number[] =>
  angles.flatMap((t) => [-2, -1, 0, 1, 2].map((k) => t + k * TAU)).filter((t) => t >= from - 1e-9 && t <= to + 1e-9);

/**
 * The parts of a curved wall's body within `|y| <= h`. A radius of the body at angle `t` runs from `r - half` to
 * `r + half`, so it reaches the strip where `sin t` is within two bounds: an angle range on each side of the
 * centre, joined over the top or the bottom where a bound passes 1.
 */
function passages(c: Curve, h: number): Passage[] {
  const [inner, outer] = [Math.max(0, c.r - c.half), c.r + c.half];
  const bound = (v: number, near: boolean): number => (near ? v / outer : inner > 0 ? v / inner : v * Infinity);
  const low = bound(-h - c.y, -h - c.y >= 0);
  const high = bound(h - c.y, h - c.y <= 0);
  if (low >= 1 || high <= -1) return [];
  const [p, q] = [Math.asin(Math.max(low, -1)), Math.asin(Math.min(high, 1))];
  const [A, B] = c.sweep > 0 ? [c.start, c.start + c.sweep] : [c.start + c.sweep, c.start];
  const ranges: Array<[number, number]> =
    low <= -1 && high >= 1
      ? [[A, B]]
      : high >= 1
        ? [[p, Math.PI - p]]
        : low <= -1
          ? [[-Math.PI - q, q]]
          : [
              [p, q],
              [Math.PI - q, Math.PI - p],
            ];
  const out: Passage[] = [];
  for (const [i, j] of ranges)
    for (const k of low <= -1 && high >= 1 ? [0] : [-2, -1, 0, 1, 2]) {
      const from = Math.max(A, i + k * TAU);
      const to = Math.min(B, j + k * TAU);
      if (to - from <= 1e-9) continue;
      const xs: number[] = [];
      const add = (t: number, r: number): void => {
        if (Math.abs(c.y + r * Math.sin(t)) <= h + JUNCTION_EPS) xs.push(c.x + r * Math.cos(t));
      };
      const lines = [-h - c.y, h - c.y];
      for (const t of [from, to]) {
        for (const r of [inner, outer, ...lines.map((v) => v / Math.sin(t))]) if (r >= inner && r <= outer) add(t, r);
      }
      for (const r of [inner, outer]) {
        const meet = lines.map((v) => v / r).filter((s) => Math.abs(s) <= 1);
        for (const t of turnsIn([0, Math.PI, ...meet.flatMap((s) => [Math.asin(s), Math.PI - Math.asin(s)])], from, to))
          add(t, r);
      }
      if (xs.length === 0) continue;
      const [lo, hi] = [minOf(xs), maxOf(xs)];
      if (hi - lo <= JUNCTION_EPS) continue;
      const [first, last]: [End, End] = c.sweep > 0 ? ["a", "b"] : ["b", "a"];
      out.push({ lo, hi, from, to, ends: [...(from === A ? [first] : []), ...(to === B ? [last] : [])] });
    }
  return out;
}

/** Where the curve crosses the host's centreline between two angles. */
function axisAngles(c: Curve, from: number, to: number): number[] {
  const s = -c.y / c.r;
  return Math.abs(s) < 1 ? turnsIn([Math.asin(s), Math.PI - Math.asin(s)], from, to) : [];
}

/** What a tangent where the curve crosses the host's centreline reads for the passage's two faces. */
function byTangent(c: Curve, h: number, p: Passage): Span | null {
  const s = -c.y / c.r;
  const sin = Math.sqrt(Math.max(0, 1 - s * s));
  if (sin < PARALLEL_SIN) return null;
  const xs = axisAngles(c, p.from, p.to).map((t) => c.x + c.r * Math.cos(t));
  if (xs.length === 0) return null;
  const reach = (h * Math.abs(s) + c.half) / sin;
  return { lo: minOf(xs) - reach, hi: maxOf(xs) + reach };
}

const nearer = (tangent: number, own: number): number => (Math.abs(tangent - own) <= TANGENT_SLACK_MM ? tangent : own);

/**
 * `spans` (what `junctionSpans` reads on `host`) with the footprint of every one of `bodies` it leaves out added
 * at the end, in the same coordinates. At most {@link bodyReads} reads and one a span, which the caller charges. Returns `spans` itself when there is nothing to add.
 */
export function wallBodySpans(host: WallSegment, bodies: readonly WallBody[], spans: JunctionSpan[]): JunctionSpan[] {
  const u = host.arc ? null : unitOf(difference(host.b, host.a));
  if (!u || bodies.length === 0) return spans;
  const len = segmentLength(host);
  const h = host.thickness / 2;
  const here = (p: Point): Point => {
    const d = difference(p, host.a);
    return pointAt(dot2(d, u), cross2(u, d));
  };
  const read = new Map<string, JunctionSpan[]>();
  const key = (s: WallSegment): string => `${s.wallId}#${s.index}`;
  for (const j of spans) {
    const of = read.get(key(j.wall));
    if (of) of.push(j);
    else read.set(key(j.wall), [j]);
  }
  const gone = new Set<JunctionSpan>();
  const found: JunctionSpan[] = [];
  for (const { s, cap, on } of bodies) {
    if (sameSeg(s, host)) continue;
    const had = read.get(key(s)) ?? [];
    const half = s.thickness / 2;
    const mine: Array<Span & { meets: Point }> = [];
    const ends = { a: here(s.a), b: here(s.b) };
    const stands = (end: End): boolean => Math.abs(ends[end].y) <= h + MEET_TOL_MM;
    // Does the centreline, a curve's by its tangent, run from this end to a face of the host? Then `junctionSpans`
    // is the reading, by its faces there. It may have given no footprint: where that lies past this segment of the host.
    // Then the wall stands on the next segment, or leaves by a slant over the host's own end, which nothing reads.
    const reads = (end: End): boolean => {
      const way = leaving(s, end);
      if (!way || (s.arc && !stands(end))) return false;
      const sin = cross2(u, way);
      const on = s.arc ? 2 * Math.max(host.thickness, s.thickness) : segmentLength(s);
      return (
        Math.abs(sin) >= PARALLEL_SIN &&
        [-h, h].some((c) => {
          const t = (ends[end].y - c) / sin;
          return t >= -MEET_TOL_MM && t <= on + MEET_TOL_MM;
        })
      );
    };
    for (const end of ENDS) {
      const p = ends[end];
      if (!cap[end] || Math.abs(p.y) > h + 2 * half + MEET_TOL_MM || reads(end)) continue;
      const way = leaving(s, end);
      if (!way) continue;
      const d = pointAt(dot2(way, u), cross2(u, way));
      if (Math.abs(d.y) < PARALLEL_SIN) continue;
      const back = s.arc ? 0 : Math.min(segmentLength(s), s.thickness);
      const at = (t: number, side: number): Point => pointAt(p.x + d.x * t - d.y * side, p.y + d.y * t + d.x * side);
      const span = ringIn([at(-back, -half), at(half, -half), at(half, half), at(-back, half)], h + MEET_TOL_MM);
      if (span) mine.push({ ...span, meets: s[end] });
    }
    if (s.arc) {
      const c = curveIn(s.arc, here, u, half);
      const crossings = axisAngles(c, c.start + Math.min(0, c.sweep), c.start + Math.max(0, c.sweep));
      const bowed = crossings.length === 2 && Math.abs(crossings[0]! - crossings[1]!) < Math.PI;
      for (const p of Math.abs(c.y) > h + c.r + half ? [] : passages(c, h)) {
        const inside = p.ends.filter(stands);
        // One that does not cross the centreline lies along the host, as a parallel wall does.
        const t = byTangent(c, h, p);
        if (!t) continue;
        let span: Span = p;
        if (inside.length === 0) {
          span = { lo: nearer(t.lo, p.lo), hi: nearer(t.hi, p.hi) };
          // Between two crossings the curve bends in over the host past its tangents, as `clearBetween` has it.
          if (bowed && p.hi < c.x) span.hi = Math.max(span.hi, p.hi);
          if (bowed && p.lo > c.x) span.lo = Math.min(span.lo, p.lo);
        } else {
          // An end that stands on the host is read by its tangent already. Only where the curve runs on over
          // that vertex is a tangent far from it worth replacing.
          const [end] = inside;
          if (!end || inside.some((e) => !on[e]) || (s.wallId === host.wallId && adjoins(s, host))) continue;
          if (inside.length === 1) {
            const x = ends[end].x;
            const foot = had.find((j) => !j.meets || distanceBetween(j.meets, s[end]) <= JUNCTION_EPS);
            // One footprint over both of the curve's ends is no reading of this one alone.
            if (foot && !foot.meets && stands(end === "a" ? "b" : "a")) continue;
            if (!foot && reads(end)) continue;
            const left = x - p.lo > p.hi - x;
            if (foot && Math.abs(left ? foot.lo - p.lo : foot.hi - p.hi) <= TANGENT_SLACK_MM) continue;
            if (foot) gone.add(foot);
          } else if (had.length === 0 && reads(end)) continue;
          else for (const j of had) gone.add(j);
        }
        const mid = (span.lo + span.hi) / 2;
        mine.push({ ...span, meets: pointAt(host.a.x + u.x * mid, host.a.y + u.y * mid) });
      }
    }
    // A cap and the curve behind it can both reach the host: one wall, one footprint.
    mine.sort((p, q) => p.lo - q.lo);
    const merged: typeof mine = [];
    for (const m of mine) {
      const last = merged.at(-1);
      if (last && m.lo <= last.hi) last.hi = Math.max(last.hi, m.hi);
      else merged.push({ ...m });
    }
    for (const [foot, { lo, hi, meets }] of merged.entries())
      if (lo <= len + h + MEET_TOL_MM && hi >= -h - MEET_TOL_MM) found.push({ lo, hi, wall: s, meets, foot });
  }
  if (found.length === 0 && gone.size === 0) return spans;
  return [...spans.filter((j) => !gone.has(j)), ...found];
}

/**
 * Where thicker walls stand against both faces of a straight `run`, so that a pocket panel cannot slide on past
 * them: one wall across it, or two that end on it from either side. One that only ends on it leaves the
 * run's own wall unbroken behind it. `spans` is what stands in the run, read once and sorted.
 */
export function thickAcross(run: WallSegment, spans: readonly JunctionSpan[]): Span[] {
  const u = unitOf(difference(run.b, run.a));
  if (!u || run.arc) return [];
  const h = run.thickness / 2 + MEET_TOL_MM;
  const off = (p: Point): number => cross2(u, difference(p, run.a));
  const marks = spans.flatMap(({ lo, hi, wall, boundary }) => {
    if (boundary || wall.thickness <= run.thickness + JUNCTION_EPS) return [];
    let sides = [off(wall.a), off(wall.b)];
    if (wall.arc) {
      // A curve stands where its ends on the run lead. With neither here, it passes through.
      const { arc } = wall;
      const ways = ENDS.flatMap((end) => {
        const t = dot2(difference(wall[end], run.a), u);
        if (Math.abs(off(wall[end])) > h || t < lo - h || t > hi + h) return [];
        const way = cross2(u, arcTangentAt(arc, wall[end]));
        return [end === "a" ? way : -way];
      });
      sides = (ways.length > 0 ? ways : [-1, 1]).map((way) => way * Infinity);
    }
    return [-1, 1].flatMap((side, i) =>
      sides.some((v) => v * side > h)
        ? [
            { at: lo, by: 1, i },
            { at: hi, by: -1, i },
          ]
        : [],
    );
  });
  const out: Span[] = [];
  const open = [0, 0];
  let lo = 0;
  for (const { at, by, i } of marks.sort((p, q) => p.at - q.at || p.by - q.by)) {
    const was = open[0]! > 0 && open[1]! > 0;
    open[i]! += by;
    const is = open[0]! > 0 && open[1]! > 0;
    if (is && !was) lo = at;
    if (was && !is) out.push({ lo, hi: at });
  }
  return out;
}

const adjoins = (s: WallSegment, t: WallSegment): boolean =>
  ENDS.some((p) => ENDS.some((q) => distanceBetween(s[p], t[q]) <= JUNCTION_EPS));

/** `arc` in the host's frame, a turn of the page, so angles keep their sense. */
function curveIn(arc: Arc, here: (p: Point) => Point, u: Point, half: number): Curve {
  const c = here(arc.center);
  return { x: c.x, y: c.y, r: arc.r, start: arc.start - Math.atan2(u.y, u.x), sweep: arc.sweep, half };
}
