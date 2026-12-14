/**
 * Where other walls meet a host wall's run: the measure `W_OPENING_AT_JUNCTION` reports with
 * (`src/lint/rules/openings.ts`) and a relational opening is refused by (`E_OPENING_NIB`,
 * ADR 0028 §5), so the warning and the refusal can never measure two different things.
 * Moved here verbatim from the lint rule; pure, no lint context.
 */

import type { Point } from "./ast.js";
import { segmentLength, type WallSegment } from "./geometry.js";
import { arcTangentAt } from "./geometry/arc.js";

/** Below this turn two runs are parallel (the same 5 degrees `W_DOOR_NEAR_CORNER` uses). */
export const PARALLEL_SIN = Math.sin((5 * Math.PI) / 180);
/** How far past a face a meeting wall's centreline may stop and still count as meeting it. */
export const MEET_TOL_MM = 1;
/** A jamb this close to a meeting wall's face is flush with it (whole-millimetre geometry). */
export const FLUSH_MM = 0.5;
/** Float dust on whole-millimetre geometry. */
export const JUNCTION_EPS = 1e-6;

/**
 * The nib a jamb needs to a meeting wall's face: `max(minJunctionNibMm, host thickness ×
 * junctionNibThicknessRatio)`. These are the lint ruleset's DEFAULTS (`DEFAULT_RULESET`
 * reads them from here) and the values a relational opening is refused by (`E_OPENING_NIB`,
 * ADR 0028 §5): `compile()` reads no lint profile, so a profile that changes the lint's
 * numbers does not change the refusal.
 */
export const JUNCTION_NIB_DEFAULTS = Object.freeze({ minJunctionNibMm: 100, junctionNibThicknessRatio: 0.5 });

export const requiredOpeningNib = (thickness: number): number =>
  Math.max(JUNCTION_NIB_DEFAULTS.minJunctionNibMm, thickness * JUNCTION_NIB_DEFAULTS.junctionNibThicknessRatio);

/** A meeting wall's footprint on a host run, in the host's along-run coordinates. */
export interface JunctionSpan {
  lo: number;
  hi: number;
  wall: WallSegment;
  /** Present on an open boundary {@link standingJunctionSpans} keeps. Nothing is built along it,
   *  so a diagnostic names it as a boundary, not a wall. `freeEnd` when no wall stands at that
   *  end of the host either: the host just stops there. */
  boundary?: { freeEnd: boolean };
}

const dot = (a: Point, b: Point): number => a.x * b.x + a.y * b.y;
const cross = (a: Point, b: Point): number => a.x * b.y - a.y * b.x;
const sub = (a: Point, b: Point): Point => ({ x: a.x - b.x, y: a.y - b.y });
const unitOf = (v: Point): Point | null => {
  const l = Math.hypot(v.x, v.y);
  return l > 0 ? { x: v.x / l, y: v.y / l } : null;
};

/** One segment of one wall: the same wall id and segment index. */
export const sameSeg = (p: WallSegment, q: WallSegment): boolean => p.wallId === q.wallId && p.index === q.index;

/** A straight stand-in for a wall segment near one point: the segment itself, or for an arc
 *  the tangent ray from whichever end lies within the host's body. */
function straightOf(s: WallSegment, host: WallSegment, n: Point): Array<{ a: Point; d: Point; len: number }> {
  if (!s.arc) {
    const d = unitOf(sub(s.b, s.a));
    return d ? [{ a: s.a, d, len: Math.hypot(s.b.x - s.a.x, s.b.y - s.a.y) }] : [];
  }
  const out: Array<{ a: Point; d: Point; len: number }> = [];
  for (const end of ["a", "b"] as const) {
    const e = s[end];
    const f = dot(sub(e, host.a), n);
    if (Math.abs(f) > host.thickness / 2 + MEET_TOL_MM) continue;
    const t = arcTangentAt(s.arc, e);
    const d = end === "a" ? t : { x: -t.x, y: -t.y };
    out.push({ a: e, d, len: 2 * Math.max(host.thickness, s.thickness) });
  }
  return out;
}

/**
 * Every other wall segment's footprint on `host`'s run: where its body meets the host's face
 * lines, as an along-run interval.
 *
 * Straight host: a wall meets a face when its centreline reaches that face line (a stem
 * ending on the host's centreline reaches the near face only; a crossing wall reaches both;
 * the host's own next run at a corner reaches the inner face). Its footprint on that face runs
 * between the crossings of its two face lines, so an angled wall's footprint is exact at the
 * face. Per wall, the hull over the faces it meets.
 *
 * Curved host: only the two ENDS are measured — a wall meeting the curve's end leaves its
 * centreline at the run's end and its face `t / (2 sin θ)` short of it, at the centreline
 * radius (the datum `W_DOOR_NEAR_CORNER` uses on a curve). A wall meeting a curve part-way
 * along is not measured.
 */
export function junctionSpans(host: WallSegment, all: readonly WallSegment[]): JunctionSpan[] {
  const out: JunctionSpan[] = [];
  const len = segmentLength(host);
  if (host.arc) {
    const tol = Math.max(1, host.thickness / 2);
    for (const end of ["a", "b"] as const) {
      const p = host[end];
      const t = arcTangentAt(host.arc, p);
      for (const s of all) {
        if (sameSeg(s, host)) continue;
        for (const oe of ["a", "b"] as const) {
          if (Math.hypot(s[oe].x - p.x, s[oe].y - p.y) > tol) continue;
          const dir = s.arc ? arcTangentAt(s.arc, s[oe]) : unitOf(oe === "a" ? sub(s.b, s.a) : sub(s.a, s.b));
          if (!dir) continue;
          const sin = Math.abs(cross(t, dir));
          if (sin < PARALLEL_SIN) continue; // the wall carries on along the curve
          const half = s.thickness / (2 * sin);
          const at = end === "a" ? 0 : len;
          out.push({ lo: at - half, hi: at + half, wall: s });
        }
      }
    }
    return out;
  }
  const u = unitOf(sub(host.b, host.a));
  if (!u) return out;
  const n = { x: -u.y, y: u.x };
  const th = host.thickness;
  const f = (p: Point): number => dot(sub(p, host.a), n);
  const along = (p: Point): number => dot(sub(p, host.a), u);
  for (const s of all) {
    if (sameSeg(s, host)) continue;
    let lo = Infinity;
    let hi = -Infinity;
    for (const line of straightOf(s, host, n)) {
      const sin = cross(u, line.d); // = n · d
      if (Math.abs(sin) < PARALLEL_SIN) continue;
      const m = { x: -line.d.y, y: line.d.x };
      for (const c of [-th / 2, th / 2]) {
        const t = (c - f(line.a)) / sin;
        if (t < -MEET_TOL_MM || t > line.len + MEET_TOL_MM) continue; // does not reach this face
        for (const side of [-1, 1]) {
          const q = { x: line.a.x + (m.x * side * s.thickness) / 2, y: line.a.y + (m.y * side * s.thickness) / 2 };
          const tq = (c - f(q)) / sin;
          const x = along({ x: q.x + line.d.x * tq, y: q.y + line.d.y * tq });
          lo = Math.min(lo, x);
          hi = Math.max(hi, x);
        }
      }
    }
    if (!(hi >= lo)) continue;
    // It must touch the host's own body, ends included.
    if (lo > len + th / 2 + MEET_TOL_MM || hi < -th / 2 - MEET_TOL_MM) continue;
    out.push({ lo, hi, wall: s });
  }
  return out;
}

/**
 * The ids of the `open between` boundaries voided over their whole clear span: walls only in
 * the data, with nothing built along them for a jamb to meet. A `width` narrower than the span
 * leaves wall on the run, so that boundary is not one of these.
 */
export function openBoundaryIds(
  walls: ReadonlyArray<{ id: string; _derived?: { open?: { whole?: true } } }>,
): ReadonlySet<string> {
  return new Set(walls.filter((w) => w._derived?.open?.whole).map((w) => w.id));
}

/** Does a wall that stands carry on straight past this end of `host`? Straight hosts only. */
function carriedOn(host: WallSegment, end: "a" | "b", all: readonly WallSegment[], open: ReadonlySet<string>): boolean {
  if (host.arc) return false;
  const p = host[end];
  const u = unitOf(end === "a" ? sub(host.a, host.b) : sub(host.b, host.a));
  if (!u) return false;
  return all.some((s) => {
    if (s.arc || sameSeg(s, host) || open.has(s.wallId)) return false;
    if (Math.abs(cross(u, sub(s.a, p))) > MEET_TOL_MM || Math.abs(cross(u, sub(s.b, p))) > MEET_TOL_MM) return false;
    const [q, r] = [dot(sub(s.a, p), u), dot(sub(s.b, p), u)];
    return Math.min(q, r) <= MEET_TOL_MM && Math.max(q, r) > MEET_TOL_MM;
  });
}

/**
 * {@link junctionSpans} without the {@link openBoundaryIds} `open`, the walls that are not built:
 * what `E_OPENING_NIB` and the lint rules measure an opening against. A host passing such a
 * boundary, or stopping at one with a wall of its line carrying on beyond it (the ring of an
 * open-plan pair, a partition along two rooms open to each other), is unbroken there, so a jamb
 * has wall on both sides and needs no nib.
 *
 * A host that STOPS at an open boundary with nothing carrying on keeps the boundary as its
 * junction. Its run ends there in a free end, so without the boundary a jamb could stand beside a
 * sliver of wall joined to nothing: the free-standing pier issue #368 is about, and no other rule
 * would report it.
 */
export function standingJunctionSpans(
  host: WallSegment,
  all: readonly WallSegment[],
  open: ReadonlySet<string>,
): JunctionSpan[] {
  const spans = junctionSpans(host, all);
  if (open.size === 0) return spans;
  const len = segmentLength(host);
  const freeAt = { a: !carriedOn(host, "a", all, open), b: !carriedOn(host, "b", all, open) };
  const reaches = (j: JunctionSpan, at: number): boolean => j.lo <= at + JUNCTION_EPS && j.hi >= at - JUNCTION_EPS;
  const walled = (at: number): boolean => spans.some((j) => !open.has(j.wall.wallId) && reaches(j, at));
  return spans.flatMap((j) => {
    if (!open.has(j.wall.wallId)) return [j];
    const atA = freeAt.a && reaches(j, 0);
    const atB = freeAt.b && reaches(j, len);
    if (!atA && !atB) return [];
    const freeEnd = !host.arc && !(atA && walled(0)) && !(atB && walled(len));
    return [{ ...j, boundary: { freeEnd } }];
  });
}

/** The clause a diagnostic adds after naming a kept boundary at a host's free end. */
export const atFreeEnd = (j: JunctionSpan): string =>
  j.boundary?.freeEnd ? ", where this wall stops in a free end" : "";

/** The straight stretch of built wall a host segment is part of ({@link inLineRun}). */
export interface InLineRun {
  /** The host extended to the stretch's two ends, keeping the host's wall id and index. */
  run: WallSegment;
  /** Where `host.a` lies along `run`, so a run coordinate minus it is a host coordinate. */
  offset: number;
  /** Every segment on the stretch, the host first. */
  members: WallSegment[];
}

/**
 * The straight stretch of built wall `host` belongs to: the host, extended along its line over
 * every straight segment that lies on that line (both ends within {@link MEET_TOL_MM}) and
 * touches or overlaps the stretch so far: the host's own in-line vertices, and another wall
 * drawn on from where it stops. An opening's cut is a rectangle of the host's thickness, so it
 * cuts such a neighbour clean through only when the neighbour is no thicker: a thicker wall, an
 * open boundary (`open`, nothing built) and a wall with no body end the stretch, as do a turn,
 * a curve and a gap. A curved host is its own stretch. One pass over `all` and a sort of the
 * segments on the line; the caller charges `all.length` before it calls.
 */
export function inLineRun(host: WallSegment, all: readonly WallSegment[], open: ReadonlySet<string>): InLineRun {
  const alone: InLineRun = { run: host, offset: 0, members: [host] };
  const u = host.arc ? null : unitOf(sub(host.b, host.a));
  if (!u) return alone;
  const along = (p: Point): number => dot(sub(p, host.a), u);
  const onLine = (p: Point): boolean => Math.abs(cross(u, sub(p, host.a))) <= MEET_TOL_MM;
  type Piece = { s: WallSegment; lo: number; hi: number; pLo: Point; pHi: Point };
  const pieces: Piece[] = [];
  for (const s of all) {
    if (sameSeg(s, host) || s.arc || !onLine(s.a) || !onLine(s.b)) continue;
    if (
      s.wallId !== host.wallId &&
      (!(s.thickness > 0) || s.thickness > host.thickness + JUNCTION_EPS || open.has(s.wallId))
    )
      continue;
    const [qa, qb] = [along(s.a), along(s.b)];
    if (qa === qb) continue;
    pieces.push(qa < qb ? { s, lo: qa, hi: qb, pLo: s.a, pHi: s.b } : { s, lo: qb, hi: qa, pLo: s.b, pHi: s.a });
  }
  if (pieces.length === 0) return alone;
  let lo = 0;
  let hi = segmentLength(host);
  let pLo = host.a;
  let pHi = host.b;
  const members: WallSegment[] = [host];
  const taken = new Set<Piece>();
  // Grow both ways until nothing more touches: ascending for the far end, descending for the near.
  const up = [...pieces].sort((p, q) => p.lo - q.lo || p.hi - q.hi);
  for (const p of up) {
    if (p.lo > hi + MEET_TOL_MM) break;
    if (p.hi < lo - MEET_TOL_MM) continue;
    taken.add(p);
    if (p.hi > hi) [hi, pHi] = [p.hi, p.pHi];
  }
  const down = [...pieces].sort((p, q) => q.hi - p.hi || q.lo - p.lo);
  for (const p of down) {
    if (p.hi < lo - MEET_TOL_MM) break;
    if (p.lo > hi + MEET_TOL_MM) continue;
    taken.add(p);
    if (p.lo < lo) [lo, pLo] = [p.lo, p.pLo];
  }
  for (const p of pieces) if (taken.has(p)) members.push(p.s);
  if (members.length === 1) return alone;
  const run: WallSegment = { ...host, a: pLo, b: pHi };
  return { run, offset: pLo === host.a ? 0 : -lo, members };
}
