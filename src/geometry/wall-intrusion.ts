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
import { type Arc, arcAngleOffset, arcLength, type JambForm, jambHalf } from "./arc.js";
import { lineCircleParams, lineLineParams } from "./intersect.js";
import {
  clipHalfPlane,
  outlineBoxes,
  polygonArea,
  polygonBounds,
  polygonEdges,
  pointInPolygon,
  rectRing,
  VERTEX_EPS,
} from "./polygon.js";
import { arcBandIntrusion } from "./arc-band.js";
import { arcOpeningVoid } from "./arc-opening.js";
import type { Vec, WallSegment } from "../geometry.js";
import { add, mul, normal, sub, unit } from "../geometry.js";
import { type BBox, overlap1d } from "./rect.js";
import { maxOf, minOf } from "../many.js";

type Pay = (steps: number) => void;
type Cut = { at: Point; width: number; jambs?: JambForm };

/**
 * An opening can straddle the end of the sweep, including the seam of a circle.
 * Measure on the supporting circle, then keep whichever copies meet this arc.
 * Leave the stations unclipped: their midpoint locates the parallel jambs.
 */
function cutsOnArc(arc: Arc, thickness: number) {
  const circle = { ...arc, sweep: Math.sign(arc.sweep) * 2 * Math.PI };
  const turn = arcLength(circle);
  const length = arcLength(arc);
  return ({ at, width, jambs }: Cut, keep: (lo: number, hi: number) => void): void => {
    const cut = arcOpeningVoid(circle, at, width, thickness, jambs, true);
    if (!cut) return;
    const [lo, hi] = cut;
    if (lo < length && hi > 0) keep(lo, hi);
    if (lo < 0 && lo + turn < length) keep(lo + turn, hi + turn);
    if (hi > turn) keep(lo - turn, hi - turn);
  };
}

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
export function wallIntrusionDepth(fr: BBox, s: WallSegment, openings: Cut[], pay?: Pay): number {
  pay?.(1);
  if (s.arc) return depthInArc(fr, s.arc, s.thickness, openings, pay);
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

/** Intrusion of an explicit footprint into a wall. A box rejection avoids clipping distant pieces. */
export function polygonWallIntrusionDepth(
  poly: readonly Point[],
  box: BBox,
  s: WallSegment,
  openings: Cut[],
  pay: Pay,
): number {
  const broad = wallIntrusionDepth(box, s, openings, pay);
  if (broad <= 0) return 0;
  if (s.arc) return polygonArcDepth(poly, s.arc, s.thickness, openings, pay);
  const f = segmentFrame(s)!;
  const dot = (p: Point, axis: Vec): number => p.x * axis.x + p.y * axis.y;
  const half = s.thickness / 2;
  pay(poly.length + openings.length);
  const footprint = poly.map((p) => ({ x: dot(p, f.d), y: dot(p, f.n) - f.c }));
  const extent = polygonBounds(footprint);
  const lo = Math.max(f.lo, extent.x);
  const hi = Math.min(f.hi, extent.x + extent.w);
  const intervals = openings.flatMap((o): Array<[number, number]> => {
    if (Math.abs(dot(o.at, f.n) - f.c) > half + 1) return [];
    const at = dot(o.at, f.d);
    return [[Math.max(lo, at - o.width / 2), Math.min(hi, at + o.width / 2)]];
  });
  pay(intervals.length * (1 + Math.ceil(Math.log2(intervals.length + 1))));
  intervals.sort(([a], [b]) => a - b);
  const depth = (start: number, end: number): number => {
    if (end - start <= 1) return 0;
    pay(4 * poly.length);
    let hit = clipHalfPlane(footprint, (p) => p.x - start);
    hit = clipHalfPlane(hit, (p) => end - p.x);
    hit = clipHalfPlane(hit, (p) => p.y + half);
    hit = clipHalfPlane(hit, (p) => half - p.y);
    if (polygonArea(hit) <= VERTEX_EPS) return 0;
    return deepestPart(hit, pay);
  };
  let deepest = 0;
  let from = lo;
  for (const [a, b] of intervals) {
    if (a >= b) continue;
    deepest = Math.max(deepest, depth(from, a));
    from = Math.max(from, b);
  }
  return Math.max(deepest, depth(from, hi));
}

/**
 * How deep a drawn L stands in a wall: the deeper of its `runs`, each clipped to the wall by itself and each paid
 * for first. One outline of the two would join a graze of either into a depth that neither has. Lint and `repair`
 * both ask this, `repair` with no `openings`, as it asks {@link wallIntrusion} of a rectangle.
 */
export function runsWallIntrusionDepth(runs: readonly BBox[], s: WallSegment, openings: Cut[], pay: Pay): number {
  let deepest = 0;
  for (const run of runs) deepest = Math.max(deepest, polygonWallIntrusionDepth(rectRing(run), run, s, openings, pay));
  return deepest;
}

/**
 * How far across the wall (`y`) the deepest solid part of `hit` reaches, of those that run more than
 * 1 mm along it (`x`). `hit` is an outline cut to the wall's band: two arms that enter the wall from
 * opposite faces come back as one ring joined along the cut, and the depth of each is its own, never
 * the distance from one to the other. Parts that meet over a stretch of a cut are one part.
 */
function deepestPart(hit: readonly Point[], pay: Pay): number {
  const whole = polygonBounds(hit);
  const all = outlineBoxes(hit, (steps) => {
    pay(steps);
    return true;
  });
  if (!all || all.length < 2) return whole.w > 1 ? whole.h : 0;
  // A stretch of 1 mm or less along the wall is not in it, as a rectangle that far in is not: it
  // neither counts nor joins the parts at its two sides.
  const boxes = all.filter((b) => b.w > 1);
  pay(boxes.length * boxes.length);
  // Each box starts as its own part; a pass joins those that share more than a point of a cut.
  const part = boxes.map((_, i) => i);
  const root = (i: number): number => {
    while (part[i] !== i) i = part[i] = part[part[i]!]!;
    return i;
  };
  for (let i = 0; i < boxes.length; i++)
    for (let j = i + 1; j < boxes.length; j++) {
      const [a, b] = [boxes[i]!, boxes[j]!];
      const meets = a.x <= b.x + b.w + VERTEX_EPS && b.x <= a.x + a.w + VERTEX_EPS;
      if (meets && Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > VERTEX_EPS) part[root(i)] = root(j);
    }
  const spans = new Map<number, { x0: number; x1: number; y0: number; y1: number }>();
  for (let i = 0; i < boxes.length; i++) {
    const b = boxes[i]!;
    const s = spans.get(root(i));
    if (!s) spans.set(root(i), { x0: b.x, x1: b.x + b.w, y0: b.y, y1: b.y + b.h });
    else {
      s.x0 = Math.min(s.x0, b.x);
      s.x1 = Math.max(s.x1, b.x + b.w);
      s.y0 = Math.min(s.y0, b.y);
      s.y1 = Math.max(s.y1, b.y + b.h);
    }
  }
  let deepest = 0;
  for (const s of spans.values()) deepest = Math.max(deepest, s.y1 - s.y0);
  return deepest;
}

/** Sample radial sections between vertex and wall-face events, where the ordering of edges is fixed. */
function polygonArcDepth(poly: readonly Point[], arc: Arc, thickness: number, openings: Cut[], pay: Pay): number {
  const { spans, inner, outer, length, station, radius } = arcIntrusionDepth(arc, thickness, openings, pay);
  const { center, r } = arc;
  pay(poly.length * (6 + spans.length));
  const edges = polygonEdges(poly);
  const stops = [0, length, ...spans.map((s) => s.end)];
  for (const [a, b] of edges) {
    const dir = sub(b, a);
    stops.push(station(a));
    // Both perpendiculars are possible extrema of an edge's distance along a ray.
    stops.push(station(add(center, normal(dir))), station(sub(center, normal(dir))));
    for (const face of [inner, outer]) {
      for (const t of lineCircleParams(a, dir, center, face))
        if (t > 0 && t < 1) stops.push(station(add(a, mul(dir, t))));
    }
    for (const { limit } of spans) {
      if (typeof limit === "number") continue;
      const t = lineLineParams(a, dir, limit.base, limit.dir)?.s;
      if (t !== undefined && t > 0 && t < 1) stops.push(station(add(a, mul(dir, t))));
    }
  }
  pay(stops.length * (1 + Math.ceil(Math.log2(stops.length))));
  stops.sort((a, b) => a - b);
  let deepest = 0;
  let j = 0;
  const startsInside = pointInPolygon(center.x, center.y, poly);
  let run = 0;
  let depth = 0;
  for (let i = 1; i < stops.length; i++) {
    const a = stops[i - 1]!;
    const b = stops[i]!;
    if (a >= length) break;
    if (b <= a) continue;
    while (a >= spans[j]!.end) j++;
    const limit = spans[j]!.limit;
    const mid = (a + b) / 2;
    pay(poly.length * (4 + Math.ceil(Math.log2(poly.length + 1))));
    const ray = (u: number): Vec => {
      const angle = arc.start + (Math.sign(arc.sweep) * u) / r;
      return { x: Math.cos(angle), y: Math.sin(angle) };
    };
    const dir = ray(mid);
    const hits = edges
      .flatMap(([p, q]) => {
        const d = sub(q, p);
        const hit = lineLineParams(center, dir, p, d);
        return hit && hit.s > 0 && hit.u >= 0 && hit.u < 1 ? [{ p, d, along: hit.s }] : [];
      })
      .sort((p, q) => p.along - q.along);
    let spanDepth = 0;
    for (let k = startsInside ? -1 : 0; k + 1 < hits.length; k += 2) {
      const enter = hits[k];
      const exit = hits[k + 1]!;
      if (Math.min(outer, exit.along) <= Math.max(inner, radius(mid, limit), enter?.along ?? 0)) continue;
      for (const u of [a, mid, b]) {
        const direction = ray(u);
        const near = enter ? (lineLineParams(center, direction, enter.p, enter.d)?.s ?? enter.along) : 0;
        const far = lineLineParams(center, direction, exit.p, exit.d)?.s ?? exit.along;
        spanDepth = Math.max(spanDepth, Math.min(outer, far) - Math.max(inner, radius(u, limit), near));
      }
    }
    if (spanDepth > VERTEX_EPS) {
      run += b - a;
      depth = Math.max(depth, spanDepth);
      if (run > 1) deepest = Math.max(deepest, depth);
    } else {
      run = 0;
      depth = 0;
    }
  }
  return deepest;
}

type Limit = number | { base: Point; dir: Vec; u: number; half: number };
type Span = { end: number; limit: Limit };

/**
 * Depth of the cut along each ray through the wall. Both fixture screening and
 * intrusion read the resulting solid, from radius(station, limit) to outer.
 * Furniture needs only the runs subtended by its footprint.
 */
export function arcIntrusionDepth(
  arc: Arc,
  thickness: number,
  openings: readonly Cut[],
  pay?: Pay,
  runs?: readonly [number, number][],
) {
  pay?.(openings.length);
  const voids: Array<[number, number]> = [];
  const parallel: Array<{ at: Point; width: number; lo: number; hi: number }> = [];
  const visit = cutsOnArc(arc, thickness);
  for (const o of openings) {
    visit(o, (lo, hi) => {
      if (runs && !runs.some(([a, b]) => lo < b && hi > a)) return;
      pay?.(1);
      if (o.jambs !== "parallel") voids.push([lo, hi]);
      else parallel.push({ at: o.at, width: o.width, lo, hi });
    });
  }
  const cuts = parallel.length + voids.length;

  // A parallel opening removes a prefix of each ray in the band. The
  // first solid radius follows the inner circle, a jamb line or the outer
  // circle (no solid). Overlapping openings take the larger such radius.
  const { center, r } = arc;
  const inner = r - thickness / 2;
  const outer = r + thickness / 2;
  const sign = Math.sign(arc.sweep);
  const station = (p: Point) => arcAngleOffset(arc, p) * r;
  const length = arcLength(arc);
  const radius = (s: number, limit: Limit) =>
    typeof limit === "number" ? limit : limit.half / Math.sin(Math.abs(s - limit.u) / r);

  // Merge sorted spans in pairs. Two active lines can trade places only
  // at their intersection. Coalescing equal spans also handles duplicates.
  function profile(first: number, count: number): Span[] {
    const spans: Span[] = [];
    const emit = (end: number, limit: Limit) => {
      end = Math.min(end, length);
      const last = spans.at(-1);
      if (end <= (last?.end ?? 0)) return;
      if (last?.limit === limit) last.end = end;
      else {
        pay?.(1);
        spans.push({ end, limit });
      }
    };
    if (count === 1) {
      const cut = parallel[first];
      if (cut) {
        const { at, width, lo, hi } = cut;
        const dir = unit(sub(at, center));
        const u = (lo + hi) / 2;
        const half = width / 2;
        const offset = mul(normal(dir), sign * half);
        const angle = jambHalf(arc, width, "parallel", outer) * r;
        emit(lo, inner);
        emit(u - angle, { base: sub(center, offset), dir, u, half });
        emit(u + angle, outer);
        emit(hi, { base: add(center, offset), dir, u, half });
      } else {
        const [lo, hi] = voids[first - parallel.length]!;
        emit(lo, inner);
        emit(hi, outer);
      }
      emit(length, inner);
      return spans;
    }
    const n = Math.floor(count / 2);
    const left = profile(first, n);
    const right = profile(first + n, count - n);
    pay?.(left.length + right.length);
    let start = 0;
    let i = 0;
    let j = 0;
    while (start < length) {
      const a = left[i]!;
      const b = right[j]!;
      const end = Math.min(a.end, b.end);
      const p = a.limit;
      const q = b.limit;
      const higher = (s: number) => (radius(s, p) > radius(s, q) ? p : q);
      if (typeof p !== "number" && typeof q !== "number") {
        const t = lineLineParams(p.base, p.dir, q.base, q.dir)?.s;
        if (t !== undefined && t > 0) {
          const cross = station(add(p.base, mul(p.dir, t)));
          if (cross > start && cross < end) {
            emit(cross, higher((start + cross) / 2));
            start = cross;
          }
        }
      }
      emit(end, higher((start + end) / 2));
      if (end === a.end) i++;
      if (end === b.end) j++;
      start = end;
    }
    return spans;
  }

  if (!cuts) pay?.(1);
  const spans: Span[] = cuts ? profile(0, cuts) : [{ end: length, limit: inner }];
  return { spans, cuts, inner, outer, length, station, radius };
}

/** The deepest continuous remainder in the rectangle, after all jambs are cut. */
function depthInArc(fr: BBox, arc: Arc, thickness: number, openings: Cut[], pay?: Pay): number {
  const hit = arcBandIntrusion(fr, arc, thickness);
  if (!hit) return 0;
  const { spans, cuts, inner, outer, length, station, radius } = arcIntrusionDepth(
    arc,
    thickness,
    openings,
    pay,
    hit.runs,
  );
  if (!cuts && hit.runs.length === 1) {
    const [lo, hi] = hit.runs[0]!;
    return hi - lo > 1 ? hit.depth : 0;
  }
  const { center, r } = arc;
  const sign = Math.sign(arc.sweep);
  // Split at every change of boundary and at the perpendiculars to the
  // box edges. Between stops both radii are monotone. The midpoint tells
  // whether there is solid and the two endpoints give its exact extrema.
  pay?.(4 + 1 + 4 + 4 + 16 + spans.length);
  const edges = polygonEdges(rectRing(fr));
  const stops = [0];
  for (const [a, b] of edges) {
    const d = sub(b, a);
    stops.push(station(a), station(add(center, unit(d))));
    for (const face of [inner, outer]) {
      for (const t of lineCircleParams(a, d, center, face)) {
        if (t > 0 && t < 1) stops.push(station(add(a, mul(d, t))));
      }
    }
  }
  for (const { end, limit } of spans) {
    stops.push(end);
    if (typeof limit === "number") continue;
    pay?.(4);
    for (const [a, b] of edges) {
      const d = sub(b, a);
      const t = lineLineParams(a, d, limit.base, limit.dir)?.s;
      if (t !== undefined && t > 0 && t < 1) stops.push(station(add(a, mul(d, t))));
    }
  }
  pay?.(stops.length * (4 + Math.ceil(Math.log2(stops.length))));
  stops.sort((a, b) => a - b);
  const x = fr.x - center.x;
  const y = fr.y - center.y;
  let low = outer;
  let high = inner;
  const sample = (s: number, limit: Limit, record: boolean) => {
    const angle = arc.start + (sign * s) / r;
    let near = Math.max(inner, radius(s, limit));
    let far = outer;
    const clip = (lo: number, hi: number, dir: number) => {
      if (Math.abs(dir) < 1e-15) return lo <= 0 && hi >= 0;
      near = Math.max(near, (dir > 0 ? lo : hi) / dir);
      far = Math.min(far, (dir > 0 ? hi : lo) / dir);
      return true;
    };
    if (!clip(x, x + fr.w, Math.cos(angle)) || !clip(y, y + fr.h, Math.sin(angle))) return false;
    if (record) {
      low = Math.min(low, near);
      high = Math.max(high, far);
    }
    return far - near > VERTEX_EPS;
  };

  // Keep the 1 mm gate on continuous runs, never on individual cells.
  // Each solid run owns its extrema. A near edge on one side of a doorway
  // and a far edge on the other do not make a single deeper intrusion.
  let deepest = 0;
  let from = 0;
  const finish = (end: number) => {
    if (end - from > 1) deepest = Math.max(deepest, high - low);
    low = outer;
    high = inner;
  };
  let j = 0;
  for (let i = 1; i < stops.length; i++) {
    const a = stops[i - 1]!;
    const b = stops[i]!;
    if (a >= length) break;
    if (a === b) continue;
    if (a === spans[j]!.end) j++;
    const limit = spans[j]!.limit;
    if (sample((a + b) / 2, limit, false)) {
      sample(a, limit, true);
      sample(b, limit, true);
    } else {
      finish(a);
      from = b;
    }
  }
  finish(length);
  return deepest;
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
