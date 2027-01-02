/**
 * Where other walls meet a host wall's run: the measure `W_OPENING_AT_JUNCTION` reports with
 * (`src/lint/rules/openings.ts`) and a relational opening is refused by (`E_OPENING_NIB`,
 * ADR 0028 §5), so a wall both read is measured one way. The lint rule and the positions a refusal
 * offers also read what `src/wall-bodies.ts` adds, which refuses nothing. Pure, no lint context.
 */

import { determinant, difference, distanceBetween, innerProduct, pointAt, translated } from "./algebra/coordinates.js";
import type { Point } from "./ast.js";
import { type BoundaryWall, isOpenBoundary, segmentLength, type WallSegment } from "./geometry.js";
import { type Arc, arcTangentAt } from "./geometry/arc.js";
import { maxOf, minOf, pushAll } from "./many.js";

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

export const requiredOpeningNib = (
  thickness: number,
  rules: { minJunctionNibMm: number; junctionNibThicknessRatio: number } = JUNCTION_NIB_DEFAULTS,
): number => Math.max(rules.minJunctionNibMm, thickness * rules.junctionNibThicknessRatio);

/** Nominal passage width below which a suggested door would trigger W_DOOR_CLEARANCE. */
export const MIN_DOOR_WIDTH_MM = 700;

/** The narrowest door leaf worth suggesting, and the narrowest open half of a bypass door (`sliding`): the 700 mm route
 *  `W_PATH_TOO_NARROW` asks for and the 60 mm a doorway's width loses to its frame, so the suggestion never raises
 *  that warning. The defaults, as above; a test holds it to `passableDoorWidthMm`. */
export const MIN_SUGGESTED_LEAF_MM = 760;

/** Is a suggested door wide enough? A person passes one leaf of a `double` door and one half of a bypass door, so each
 *  is held to what a route needs. A cased opening loses nothing to a frame: {@link MIN_DOOR_WIDTH_MM} is its least. */
export const doorWideEnough = (d: { width: number; doorKind?: string }): boolean =>
  activeLeafWidth(d) >= MIN_SUGGESTED_LEAF_MM;

/**
 * The width a person passes through: a `double` door's one active leaf, half its width (the
 * ADA 2010 Standards 404.2.3: "for a pair of doors, at least one of the active leaves" gives the
 * clear width), or the half a bypass door (`sliding`, `glazed_sliding`) leaves when its one moving
 * panel parks over the fixed one, else the whole width. A door that writes `leaf` gives one leaf's width itself. Read by `W_DOOR_CLEARANCE` and by every
 * connector's clear width (`connectorClearWidth`), so `W_PATH_TOO_NARROW` reads the leaf too.
 */
export const activeLeafWidth = (d: { width: number; doorKind?: string; leaf?: number }): number =>
  d.leaf ?? d.width / leavesAcross(d.doorKind);

/** How many leaves share a door's width, of which a person passes one: 2 for a `double` or bypass door.
 *  A `barn` or `pocket` door parks clear of the doorway (`slide both` too) and keeps its whole width. */
export const leavesAcross = (kind: string | undefined): 1 | 2 => (kind === "double" || isBypass(kind) ? 2 : 1);

/** Two panels on two tracks inside the doorway: one is fixed and the other slides over it. */
export const isBypass = (kind: string | undefined): boolean => kind === "sliding" || kind === "glazed_sliding";

/** The end clearance a pocket panel needs beyond its own width: `clearanceMm`, or `ratio` of the leaf where
 *  that is more (`W_POCKET_RUN`; the ruleset reads the length from here). */
export const POCKET_RUN_DEFAULTS = Object.freeze({ clearanceMm: 50, ratio: 0.05 });

/** The clear wall a pocket leaf `leaf` wide needs past its jamb. */
export const pocketRunNeed = (leaf: number, clearanceMm: number = POCKET_RUN_DEFAULTS.clearanceMm): number =>
  leaf + Math.max(clearanceMm, leaf * POCKET_RUN_DEFAULTS.ratio);

/** A meeting wall's footprint on a host run, in the host's along-run coordinates. */
export interface JunctionSpan {
  lo: number;
  hi: number;
  wall: WallSegment;
  /** Present on an open boundary {@link standingJunctionSpans} keeps. Nothing is built along it,
   *  so a diagnostic names it as a boundary, not a wall. `freeEnd` when no wall stands at that
   *  end of the host either: the host just stops there. */
  boundary?: { freeEnd: boolean };
  /** On one of the two footprints of a curved wall that meets the host at both ends: the end of the
   *  curve this one stands at, so a reader asking which host corner it meets asks about this end only. */
  meets?: Point;
  /** On a footprint `wallBodySpans` (`src/wall-bodies.ts`) adds: which of its wall's it is, counted along the host. */
  foot?: number;
  /** The wall a jamb needs beside this one, where it is not the host's nib: none beside a column's.
   *  With one given, a cased opening's jamb may not stand flush with the span's end instead. */
  nib?: number;
}

export const unitOf = (v: Point): Point | null => {
  const l = Math.hypot(v.x, v.y);
  return l > 0 ? pointAt(v.x / l, v.y / l) : null;
};

/** One segment of one wall: the same wall id and segment index. */
export const sameSeg = (p: WallSegment, q: WallSegment): boolean => p.wallId === q.wallId && p.index === q.index;

/** A straight stand-in for a wall segment near one point: the segment itself, or for an arc
 *  the tangent ray from whichever end lies within the host's body. */
function straightOf(s: WallSegment, host: WallSegment, n: Point): Array<{ a: Point; d: Point; len: number }> {
  if (!s.arc) {
    const d = unitOf(difference(s.b, s.a));
    return d ? [{ a: s.a, d, len: distanceBetween(s.b, s.a) }] : [];
  }
  const out: Array<{ a: Point; d: Point; len: number }> = [];
  for (const end of ["a", "b"] as const) {
    const e = s[end];
    const f = innerProduct(difference(e, host.a), n);
    if (Math.abs(f) > host.thickness / 2 + MEET_TOL_MM) continue;
    const t = arcTangentAt(s.arc, e);
    const d = end === "a" ? t : pointAt(-t.x, -t.y);
    out.push({ a: e, d, len: 2 * Math.max(host.thickness, s.thickness) });
  }
  return out;
}

/**
 * Where a curve that meets the host at both ends stands clear of it in between: the along-run gap
 * between its two feet, or null when it never leaves the host's body there (a bow too shallow). It
 * leaves across the face it bows towards, and its inner side is the circle `r - thickness / 2`, so
 * the gap is that circle's chord on the face. A curve of up to half a turn bows away from its centre,
 * a longer one to the centre's own side.
 */
function clearBetween(
  s: WallSegment & { arc: Arc },
  halfHost: number,
  f: (p: Point) => number,
  along: (p: Point) => number,
): { lo: number; hi: number } | null {
  const { a, b, center, r, sweep } = s.arc;
  const fc = f(center);
  // With its ends level with the centre (half a turn), it bows the way it leaves `a`.
  const t = arcTangentAt(s.arc, a);
  const off = (f(a) + f(b)) / 2 - fc;
  const bow =
    Math.abs(off) > MEET_TOL_MM ? (Math.abs(sweep) > Math.PI ? -off : off) : f(pointAt(a.x + t.x, a.y + t.y)) - f(a);
  const d = (bow > 0 ? halfHost : -halfHost) - fc;
  const inner = r - s.thickness / 2;
  // The curve's inner side must pass the face, not only its line reach it.
  if (bow > 0 ? inner <= d : inner <= -d) return null;
  const half = Math.sqrt(Math.max(0, inner * inner - d * d));
  return { lo: along(center) - half, hi: along(center) + half };
}

/**
 * Every other wall segment's footprint on `host`'s run: where its body meets the host's face
 * lines, as an along-run interval.
 *
 * Straight host: a wall meets a face when its centreline reaches that face line (a stem
 * ending on the host's centreline reaches the near face only; a crossing wall reaches both;
 * the host's own next run at a corner reaches the inner face). Its footprint on that face runs
 * between the crossings of its two face lines, so an angled wall's footprint is exact at the
 * face. Per wall, the hull over the faces it meets. A curved wall that meets the host at BOTH ends
 * has two such footprints, one at each end: between them it is away from the host, and an opening
 * there passes no wall. Only a bow so shallow that it never leaves the host's body keeps one hull.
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
          const dir = s.arc
            ? arcTangentAt(s.arc, s[oe])
            : unitOf(oe === "a" ? difference(s.b, s.a) : difference(s.a, s.b));
          if (!dir) continue;
          const sin = Math.abs(determinant(t, dir));
          if (sin < PARALLEL_SIN) continue; // the wall carries on along the curve
          const half = s.thickness / (2 * sin);
          const at = end === "a" ? 0 : len;
          out.push({ lo: at - half, hi: at + half, wall: s });
        }
      }
    }
    return out;
  }
  const u = unitOf(difference(host.b, host.a));
  if (!u) return out;
  const n = pointAt(-u.y, u.x);
  const th = host.thickness;
  const f = (p: Point): number => innerProduct(difference(p, host.a), n);
  const along = (p: Point): number => innerProduct(difference(p, host.a), u);
  for (const s of all) {
    if (sameSeg(s, host)) continue;
    const feet: Array<{ lo: number; hi: number; meets: Point }> = [];
    for (const line of straightOf(s, host, n)) {
      const sin = determinant(u, line.d); // = n · d
      if (Math.abs(sin) < PARALLEL_SIN) continue;
      const m = pointAt(-line.d.y, line.d.x);
      let lo = Infinity;
      let hi = -Infinity;
      for (const c of [-th / 2, th / 2]) {
        const t = (c - f(line.a)) / sin;
        if (t < -MEET_TOL_MM || t > line.len + MEET_TOL_MM) continue; // does not reach this face
        for (const side of [-1, 1]) {
          const q = pointAt(line.a.x + (m.x * side * s.thickness) / 2, line.a.y + (m.y * side * s.thickness) / 2);
          const tq = (c - f(q)) / sin;
          const x = along(translated(q, line.d, tq));
          lo = Math.min(lo, x);
          hi = Math.max(hi, x);
        }
      }
      if (hi >= lo) feet.push({ lo, hi, meets: line.a });
    }
    if (feet.length === 0) continue;
    let spans: JunctionSpan[] = [{ lo: minOf(feet.map((x) => x.lo)), hi: maxOf(feet.map((x) => x.hi)), wall: s }];
    const [p, q] = feet.sort((x, y) => x.lo - y.lo);
    const gap = p && q && s.arc ? clearBetween({ ...s, arc: s.arc }, th / 2, f, along) : null;
    if (p && q && gap) {
      // The curve bends in over the host past its tangents, so each foot runs on to the gap itself.
      const [hi, lo] = [Math.max(p.hi, gap.lo), Math.min(q.lo, gap.hi)];
      if (hi < lo)
        spans = [
          { ...p, hi, wall: s },
          { ...q, lo, wall: s },
        ];
    }
    // Each must touch the host's own body, ends included.
    const onHost = (j: JunctionSpan): boolean => j.lo <= len + th / 2 + MEET_TOL_MM && j.hi >= -th / 2 - MEET_TOL_MM;
    pushAll(out, spans.filter(onHost));
  }
  return out;
}

/**
 * The ids of the `open between` boundaries voided over their whole clear span: walls only in
 * the data, with nothing built along them for a jamb to meet. A `width` narrower than the span
 * leaves wall on the run, so that boundary is not one of these.
 */
export function openBoundaryIds(walls: readonly BoundaryWall[]): ReadonlySet<string> {
  return new Set(walls.filter(isOpenBoundary).map((w) => w.id));
}

/** Does a wall that stands carry on straight past this end of `host`? Straight hosts only. */
function carriedOn(host: WallSegment, end: "a" | "b", all: readonly WallSegment[], open: ReadonlySet<string>): boolean {
  if (host.arc) return false;
  const p = host[end];
  const u = unitOf(end === "a" ? difference(host.a, host.b) : difference(host.b, host.a));
  if (!u) return false;
  return all.some((s) => {
    if (s.arc || sameSeg(s, host) || open.has(s.wallId)) return false;
    if (
      Math.abs(determinant(u, difference(s.a, p))) > MEET_TOL_MM ||
      Math.abs(determinant(u, difference(s.b, p))) > MEET_TOL_MM
    )
      return false;
    const [q, r] = [innerProduct(difference(s.a, p), u), innerProduct(difference(s.b, p), u)];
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
