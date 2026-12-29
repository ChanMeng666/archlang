/**
 * How far an axis-aligned rectangle (a furniture piece's footprint) intrudes into a wall segment's
 * solid band, straight or curved: {@link wallIntrusionDepth} (openings subtracted, for lint) and
 * {@link wallIntrusion} (openings ignored, for repair). The rectangle math they build on is
 * `./rect.ts`; a curve is measured by `./arc-band.ts`.
 *
 * Kept apart from `./rect.ts`: only the lint rules and `repair` ask this, and `compile()` and
 * `describe()` reach `./rect.ts`, so a bundle of the compile path that takes that file whole (the
 * playground's compiler chunk) takes none of this one, nor `./arc-band.ts`. Every helper is a pure
 * expression whose exact float behaviour lint warnings and repair pushes are byte-pinned on.
 * Metered callers pay for the opening scan only when the footprint reaches the wall, then
 * for the actual voids, sorted cuts and interval tests.
 */

import type { Point } from "../ast.js";
import { type Arc, arcAngleOffset, arcLength, jambHalf } from "./arc.js";
import { lineCircleParams, lineLineParams } from "./intersect.js";
import { polygonEdges, rectRing, VERTEX_EPS } from "./polygon.js";
import { arcBandIntrusion } from "./arc-band.js";
import { arcOpeningVoid } from "./arc-opening.js";
import type { Vec, WallSegment } from "../geometry.js";
import { add, mul, normal, sub, unit } from "../geometry.js";
import { type BBox, overlap1d } from "./rect.js";
import { maxOf, minOf } from "../many.js";

type Pay = (steps: number) => void;

/* ---------------------------------------------------------------------------
 * The wall's own frame — what makes the intrusion measurement angle-exact.
 *
 * Every "how far into this wall is that piece?" question used to be asked twice, once
 * for a horizontal wall and once for a vertical one, opening with
 * `if (horiz === vert) return 0`. That guard was a SILENT SKIP: it made
 * `W_FURNITURE_WALL_COLLISION` blind to every wall in the language that is not axis-
 * aligned, so a sofa drawn straight through a 45° wall linted clean. Worse, an ARC
 * carries its CHORD in `a`/`b`, so a curved wall whose chord happened to be axis-aligned
 * was measured against a line the wall is not on — flagging furniture near the chord and
 * missing the wall itself.
 *
 * So the question is asked once, in the segment's own coordinates: `d` along the run,
 * `n` across it. On an axis-aligned segment `d`/`n` are ±1 unit vectors, so every
 * projection below reduces to the exact expression the two hand-written branches used
 * (up to an exact negation) — which is why widening this moved no shipped byte.
 * ------------------------------------------------------------------------- */

/** A straight wall segment resolved into its own frame. */
interface SegFrame {
  /** Unit direction of travel, a→b. */
  d: Vec;
  /** Left normal of `d` — the across-wall axis. */
  n: Vec;
  /** The segment's centerline, as a coordinate on `n`. */
  c: number;
  /** The segment's run on `d` (its endpoints, ordered). */
  lo: number;
  hi: number;
}

/**
 * The frame of a STRAIGHT wall segment, or `null` when there is none to speak of.
 *
 * `null` for a degenerate (zero-length) segment and — deliberately — for a CURVED one:
 * an arc's across-wall direction turns along the run, so a single `n` would be a fiction,
 * and an arc's `a`/`b` are its CHORD (measuring which flags furniture near a straight
 * line the wall is not on, and misses the wall itself).
 *
 * A curve is not skipped any more, it is measured in the coordinates it actually has:
 * `wallIntrusionDepth` routes an arc segment to {@link arcBandIntrusion}, where the
 * across-wall axis is the RADIUS and the along-run axis is the ANGLE. See
 * `./arc-band.ts` for the derivation, and `test/furniture-lint.test.ts` for the pins in
 * both directions — a piece through the true band warns, one on the chord does not.
 */
function segmentFrame(s: { a: Point; b: Point; arc?: Arc }): SegFrame | null {
  if (s.arc) return null;
  const v = sub(s.b, s.a);
  if (v.x === 0 && v.y === 0) return null;
  const d = unit(v);
  const n = normal(d);
  const pa = s.a.x * d.x + s.a.y * d.y;
  const pb = s.b.x * d.x + s.b.y * d.y;
  return { d, n, c: s.a.x * n.x + s.a.y * n.y, lo: Math.min(pa, pb), hi: Math.max(pa, pb) };
}

/** The interval a rect's four corners project onto the unit axis `u` — closed form:
 *  the extremes are the two corners the signs of `u` pick out. */
function rectSpan(r: BBox, u: Vec): [number, number] {
  const [x0, x1] = u.x >= 0 ? [r.x, r.x + r.w] : [r.x + r.w, r.x];
  const [y0, y1] = u.y >= 0 ? [r.y, r.y + r.h] : [r.y + r.h, r.y];
  return [x0 * u.x + y0 * u.y, x1 * u.x + y1 * u.y];
}

/**
 * How deep (mm) a furniture rectangle `fr` intrudes into a wall segment's solid band
 * **at any angle, straight or curved**, counting only the run that is *not* an opening
 * (a door or window voids the wall there). A piece flush against the wall face intrudes
 * ~0; one straddling the centerline intrudes by up to the wall thickness. Returns 0 for
 * a degenerate segment (see {@link segmentFrame}).
 *
 * A CURVED segment is measured in polar coordinates by {@link arcBandIntrusion} —
 * radius across, arc length along — because an arc has no single across-wall normal to
 * project onto. Both branches answer the same question and return the same units, so
 * the caller never learns which kind of edge it asked about.
 *
 * "Intrusion" is the across-wall overlap; it is only meaningful when the along-wall
 * overlap survives opening subtraction, so a counter under a window or a piece in a
 * doorway isn't read as passing through solid wall.
 *
 * Furniture is an AABB and its rotation is a quarter-turn (`E_FURN_ROTATE`), so `fr` is
 * both its bounding box and its true footprint. The wall solid is an oriented box, so
 * the two shapes genuinely overlap exactly when their projections meet on all FOUR
 * separating axes: the wall's `d` and `n`, and the plan's own x and y. The last two are
 * implied by the first two whenever the wall is axis-aligned (`d`/`n` *are* the plan
 * axes there), which is what keeps every orthogonal plan's verdict unchanged; on an
 * angled wall they are what stops a piece that crosses the wall's LINE somewhere and its
 * RUN somewhere else from reading as a collision.
 */
export function wallIntrusionDepth(
  fr: BBox,
  s: WallSegment,
  openings: Array<{ at: { x: number; y: number }; width: number; jambs?: import("./arc.js").JambForm }>,
  pay?: Pay,
): number {
  pay?.(1);
  if (s.arc) return arcIntrusionDepth(fr, s.arc, s.thickness, openings, pay);
  const f = segmentFrame(s);
  if (!f) return 0;
  const half = s.thickness / 2;
  const [fnLo, fnHi] = rectSpan(fr, f.n);
  const band = overlap1d(fnLo, fnHi, f.c - half, f.c + half); // across-wall (depth)
  if (band <= 0) return 0;
  const [fdLo, fdHi] = rectSpan(fr, f.d);
  const lo = Math.max(fdLo, f.lo);
  const hi = Math.min(fdHi, f.hi);
  if (hi - lo <= 1) return 0;
  if (!bandMeetsRectOnPlanAxes(fr, s, f, half)) return 0;
  // Subtract opening spans that lie on this segment's line, measured along the run.
  pay?.(openings.length);
  const voids: Array<[number, number]> = [];
  for (const o of openings) {
    if (Math.abs(o.at.x * f.n.x + o.at.y * f.n.y - f.c) > half + 1) continue;
    const along = o.at.x * f.d.x + o.at.y * f.d.y;
    voids.push([along - o.width / 2, along + o.width / 2]);
  }
  return solidRemains(lo, hi, voids, pay) ? band : 0;
}

/**
 * {@link wallIntrusionDepth} for a curved segment: the radial overlap with the annular
 * band, kept only where the arc length the piece covers still has solid left after the
 * openings hosted on that curve are subtracted.
 *
 * Radial jambs have a constant angular span. Parallel jambs are a strip of
 * constant width, so subtract it only over the actual rectangle/band overlap.
 */
function arcIntrusionDepth(
  fr: BBox,
  arc: Arc,
  thickness: number,
  openings: Array<{ at: { x: number; y: number }; width: number; jambs?: import("./arc.js").JambForm }>,
  pay?: Pay,
): number {
  const hit = arcBandIntrusion(fr, arc, thickness);
  if (!hit) return 0;
  pay?.(openings.length);
  const voids: Array<[number, number]> = [];
  const parallel: Array<{ at: Point; width: number; lo: number; hi: number }> = [];
  for (const o of openings) {
    const v = arcOpeningVoid(arc, o.at, o.width, thickness, o.jambs, true);
    if (!v) continue;
    if (o.jambs !== "parallel") voids.push(v);
    else if (hit.runs.some(([lo, hi]) => v[0] < hi && v[1] > lo))
      parallel.push({ at: o.at, width: o.width, lo: v[0], hi: v[1] });
  }
  if (parallel.length === 0) {
    for (const [lo, hi] of hit.runs) {
      if (hi - lo > 1 && solidRemains(lo, hi, voids, pay)) return hit.depth;
    }
    return 0;
  }

  // On each ray a parallel cut covers a prefix of the band: its half-angle
  // shrinks as the radius grows. Only the farthest point of the rectangle
  // inside the band can therefore decide whether any solid remains there.
  const { center, r } = arc;
  const inner = r - thickness / 2;
  const outer = r + thickness / 2;
  const x = fr.x - center.x;
  const y = fr.y - center.y;
  const farRadius = (s: number): number => {
    const angle = arc.start + (Math.sign(arc.sweep) * s) / r;
    let near = inner;
    let far = outer;
    const clip = (lo: number, hi: number, dir: number) => {
      if (dir === 0) return lo <= 0 && hi >= 0;
      near = Math.max(near, (dir > 0 ? lo : hi) / dir);
      far = Math.min(far, (dir > 0 ? hi : lo) / dir);
      return far > near;
    };
    return clip(x, x + fr.w, Math.cos(angle)) && clip(y, y + fr.h, Math.sin(angle)) ? far : 0;
  };

  // The radial overlap starts or ends only at a corner or a crossing of
  // a rectangle edge with a wall face. Between these stations its far end
  // follows one rectangle edge or the outer circle.
  pay?.(4 + 2 + 4 + 2 * 2 * 4); // four edges, two ends, four corners and at most 16 circle crossings
  const edges = polygonEdges(rectRing(fr));
  const station = (p: Point) => arcAngleOffset(arc, p) * r;
  const length = arcLength(arc);
  const stops = [0, length];
  for (const [a, b] of edges) {
    stops.push(station(a));
    const d = sub(b, a);
    for (const radius of [inner, outer]) {
      for (const t of lineCircleParams(a, d, center, radius)) {
        if (t > 0 && t < 1) stops.push(station(add(a, mul(d, t))));
      }
    }
  }

  // Split only at exact boundary crossings. Project each opening separately
  // so even overlapping cuts take only a bounded number of events apiece.
  for (const opening of parallel) {
    const { at, width, lo, hi } = opening;
    pay?.(stops.length + 12);
    const u = (lo + hi) / 2;
    const half = jambHalf(arc, width, "parallel", outer) * r;
    const cuts = [...stops, lo, hi, u - half, u + half];
    const radial = unit(sub(at, center));
    const tangent = normal(radial);
    for (const offset of [-width / 2, width / 2]) {
      const jamb = add(center, mul(tangent, offset));
      for (const [a, b] of edges) {
        const d = sub(b, a);
        const t = lineLineParams(a, d, jamb, radial)?.s;
        if (t !== undefined && t > 0 && t < 1) cuts.push(station(add(a, mul(d, t))));
      }
    }
    pay?.(cuts.length * (2 + Math.ceil(Math.log2(cuts.length))));
    cuts.sort((a, b) => a - b);
    for (let i = 1; i < cuts.length; i++) {
      const a = cuts[i - 1]!;
      const b = cuts[i]!;
      if (a === b || a >= length || b <= 0) continue;
      const mid = (a + b) / 2;
      // The first pass also removes rays that miss the band. Subsequent
      // openings need only their widest possible span, at the inner face.
      if (opening !== parallel[0] && (mid < lo || mid > hi)) continue;
      const far = farRadius(mid);
      if (!far || (mid >= lo && mid <= hi && far * Math.sin(Math.abs(mid - u) / r) <= width / 2 + VERTEX_EPS))
        voids.push([a, b]);
    }
  }
  // Merge all masked spans before testing the 1 mm threshold. A corner
  // or a change of boundary must not split a continuous run of solid.
  pay?.(voids.length * (1 + Math.ceil(Math.log2(voids.length + 1))));
  voids.sort((a, b) => a[0] - b[0]);
  let from = 0;
  for (const [a, b] of voids) {
    if (Math.min(a, length) - from > 1) return hit.depth;
    from = Math.max(from, b);
  }
  return length - from > 1 ? hit.depth : 0;
}

/**
 * The plan-axis half of the separating-axis test: do `fr` and the segment's solid band
 * (its four `a`/`b` ± `n`·half corners — the run UN-extended, exactly the region the
 * `d`/`n` tests describe) overlap on x and on y?
 *
 * A no-op for an axis-aligned wall, where these two intervals are the very ones the
 * caller has already tested.
 */
function bandMeetsRectOnPlanAxes(fr: BBox, s: { a: Point; b: Point }, f: SegFrame, half: number): boolean {
  const ox = f.n.x * half;
  const oy = f.n.y * half;
  const xs = [s.a.x + ox, s.a.x - ox, s.b.x + ox, s.b.x - ox];
  const ys = [s.a.y + oy, s.a.y - oy, s.b.y + oy, s.b.y - oy];
  return (
    overlap1d(fr.x, fr.x + fr.w, minOf(xs), maxOf(xs)) > 0 && overlap1d(fr.y, fr.y + fr.h, minOf(ys), maxOf(ys)) > 0
  );
}

/** Is any > 1 mm of the interval [lo,hi] left uncovered by the `voids` intervals? */
function solidRemains(lo: number, hi: number, voids: Array<[number, number]>, pay?: Pay): boolean {
  pay?.(voids.length);
  let cuts = [lo, hi];
  for (const [a, b] of voids) {
    cuts.push(Math.max(lo, Math.min(hi, a)), Math.max(lo, Math.min(hi, b)));
  }
  pay?.(cuts.length);
  cuts = [...new Set(cuts)];
  pay?.(cuts.length * (1 + Math.ceil(Math.log2(cuts.length))));
  cuts.sort((p, q) => p - q);
  for (let i = 0; i < cuts.length - 1; i++) {
    const mid = (cuts[i]! + cuts[i + 1]!) / 2;
    const len = cuts[i + 1]! - cuts[i]!;
    if (len <= 1) continue;
    const inVoid = voids.some(([a, b]) => {
      pay?.(1);
      return mid > a && mid < b;
    });
    if (!inVoid) return true;
  }
  return false;
}

/**
 * The across-wall intrusion of `fr` into one wall segment (null if there is none), at any
 * angle and on a curve. Deliberately DISTINCT semantics from
 * {@link wallIntrusionDepth}: this one **ignores openings** (the repair corrector
 * moves a piece out of the wall band whether or not a door voids part of it) —
 * do not merge the two.
 *
 * An ORTHOGONAL wall reports the plan `axis` the push runs along plus the wall's
 * centerline on it, which is everything `repair` needs to compute a closed-form move.
 * An ANGLED one — and a CURVED one, whose clearing move is along a radius — reports
 * `axis: null`: the push is neither plan axis and lands off-grid, so `repair` declines
 * and REPORTS the piece instead of inventing a diagonal push
 * (`test/repair-coverage.test.ts` pins that every piece lint flags gets a change entry or
 * an `unresolved` entry — never nothing, which is why the curved branch exists here at
 * all rather than leaving `repair` silent on a collision `lint` now raises).
 */
export type WallIntrusion = { depth: number } & ({ axis: "x" | "y"; center: number } | { axis: null });

export function wallIntrusion(fr: BBox, s: { a: Point; b: Point; thickness: number; arc?: Arc }): WallIntrusion | null {
  if (s.arc) {
    const hit = arcBandIntrusion(fr, s.arc, s.thickness);
    return hit?.runs.some(([lo, hi]) => hi - lo > 1) ? { depth: hit.depth, axis: null } : null;
  }
  const f = segmentFrame(s);
  if (!f) return null;
  const h2 = s.thickness / 2;
  const [fnLo, fnHi] = rectSpan(fr, f.n);
  const band = overlap1d(fnLo, fnHi, f.c - h2, f.c + h2);
  const [fdLo, fdHi] = rectSpan(fr, f.d);
  const lo = Math.max(fdLo, f.lo);
  const hi = Math.min(fdHi, f.hi);
  if (band <= 0 || hi - lo <= 1) return null;
  if (!bandMeetsRectOnPlanAxes(fr, s, f, h2)) return null;
  if (s.a.y === s.b.y) return { depth: band, axis: "y", center: s.a.y };
  if (s.a.x === s.b.x) return { depth: band, axis: "x", center: s.a.x };
  return { depth: band, axis: null };
}
