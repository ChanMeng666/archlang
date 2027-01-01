/**
 * The soil band of `wall … retaining left|right` (BW15.5; design
 * `docs/plans/product-roadmap/design/terrain-and-retaining.md` § 3.4): on the written side only, a band
 * one wall thickness wide along that face, from half a thickness to 1.5 thicknesses off the
 * centreline, one per wall edge (straight or arc). It draws as an `outdoor soil` does: the soil tint
 * with an outline, then the `soil` pattern over it, on that surface's CAD layer (`L-PLNT`), so the
 * label passes skip it like any ground. Its position and width come only from the wall and the side
 * the author wrote; nothing comes from terrain, and it has no legend row.
 *
 * Joins, where two edges meet at an angle (an arc's tangent there standing for its direction):
 * - on the INSIDE of the turn (the next edge heads into the written side), both bands stop on the
 *   points as far from the two edges: at half a thickness off both, and at 1.5 thicknesses off both
 *   (the mitre, between two straight edges), however sharp the corner. A band therefore never reaches
 *   past the point where its neighbour is the nearer edge, so it never lies on that neighbour's earth-
 *   free side. A straight band its two cuts close off short of the outer offset ends in a point; one
 *   closed off before the inner offset draws nothing. Where an arc's offsets do not meet at a corner
 *   (both of its bands), or a cut empties an arc band's outer offset (that band), the band is cut ray
 *   by ray instead (`byRays`): on each normal of its edge (radial on an arc), from half a thickness
 *   out to where a neighbouring edge is as near, at most 1.5 thicknesses. It too ends on the points
 *   as far from both edges, its outer edge coming down to the inner one where the corner allows no
 *   more, and draws nothing where no stretch of its edge keeps a ray. Its other end is cut the same
 *   way, so beside an outside mitre it ends square;
 * - on the OUTSIDE, two straight edges share the mitre within `MITER_LIMIT`, however short the edges;
 *   past it, or where an arc meets the corner, each end is cut square to its edge (radially on an
 *   arc), leaving the corner's notch open rather than reaching round it.
 * A free end is cut square. Where two edges meet tangent every cut is that same square one. A
 * `status demolish` wall holds no soil and draws no band (RM-D210); `describe()` still echoes its side.
 * A band cut ray by ray follows an arc by points close enough that no chord between them sags more
 * than a sixteenth of half a thickness; any other arc band's fill ring by the shared tessellation's,
 * or on a long, flat arc by enough that no chord sags more than half a thickness, up to 4096 chords
 * an arc; past that (radius over about 1.7 million thicknesses on a full circle) the fill may sag past
 * the centreline (RM9.115).
 *
 * Known limits (RM9.115, pinned in `test/retaining-band.test.ts`): a corner's cut reads only the two
 * edges that meet there, each as if it ran on past its far end. So past an edge shorter than the
 * band is wide the next edge is not read, and the band before it can reach onto that edge's earth-
 * free side; and a wall that crosses itself has no one earth side where it crosses, each edge's band
 * keeping to its own. Also pinned there (RM9.116): a band cut ray by ray draws only its first
 * unbroken run, however short, where the wall's own edges touch; where two edges' bodies overlap, its
 * points nearer their own edge can lie on the other's earth-free side; a turn into the earth just
 * short of a return closes both bands off (the mitre stands h·cot(φ/2) back), while an exact return
 * draws both, cut square; and an arc band's fill ring, by chords, can differ from its true-arc
 * outline by up to h.
 *
 * Its rays' distance tests are charged to the step meter (`src/expr.ts`), one step each, before each
 * is read, and so is each extra point of a long arc's fill ring (16 steps), at the wall: the range check every resolution runs reads a wall's bounds, so `describe()`
 * and `lint()` do this work too. A wall's bands are computed once (a pure memo, keyed by the wall
 * object) and charged once; every later read is free. Each resolution builds its own wall objects
 * and its range check reads them first, so the computation, and its charge, always falls in the
 * resolution that made the wall, and what a resolution spends never depends on an earlier compile.
 */

import { determinant, difference, distanceBetween, innerProduct, pointAt } from "../algebra/coordinates.js";
import type { Point } from "../ast.js";
import type { RWall } from "../ir.js";
import type { RenderCtx } from "../registry.js";
import type { PathEdge, PathLoop, SceneNode } from "../scene.js";
import { MITER_LIMIT, weightWidth } from "../scene.js";
import { distPointToWallSegment, normal, segmentsOfWall, type WallSegment } from "../geometry.js";
import { type Arc, arcExtremes, arcOffset, arcPieces, arcPointAt, arcSteps, arcTangentAt } from "../geometry/arc.js";
import type { CompileWork } from "../compile-work.js";
import { chargeSteps, currentStepSite, elementSite, stepSite } from "../expr.js";
import { patternId } from "../hatches.js";
import { groundTintUnder, PLANTING_LAYER } from "./outdoor.js";

/** One edge's band: its ring (an arc's tessellated, for the pattern), its true outline on an arc, and
 *  the points its ink reaches (an arc's closed-form extremes). */
export interface SoilBand {
  ring: Point[];
  path?: PathLoop;
  extent: Point[];
}

const TAU = 2 * Math.PI;

/** A straight segment's unit direction, or undefined when it has no length. */
function dirOf(g: WallSegment): Point | undefined {
  const l = distanceBetween(g.b, g.a);
  return l > 0 ? pointAt((g.b.x - g.a.x) / l, (g.b.y - g.a.y) / l) : undefined;
}

/** The unit direction of travel where a segment starts (`end` false) or ends (`end` true). */
function tangentOf(g: WallSegment | undefined, end: boolean): Point | undefined {
  if (!g) return undefined;
  if (!g.arc) return dirOf(g);
  return g.arc.r > 0 ? arcTangentAt(g.arc, end ? g.arc.b : g.arc.a) : undefined;
}

/** A segment's offset curve, `k` mm onto the written side (`s` = +1 right): a line, or a circle. */
type Offset = { line: { p: Point; u: Point } } | { circle: { c: Point; r: number } };

/** The point of `pts` nearest `g`. */
function nearest(pts: Point[], g: Point): Point | undefined {
  let best: Point | undefined;
  let bd = Number.POSITIVE_INFINITY;
  for (const p of pts) {
    const d = distanceBetween(p, g);
    if (d < bd) {
      bd = d;
      best = p;
    }
  }
  return best;
}

/** Where two offset curves cross, the crossing nearest `g`; undefined where they do not. */
function meet(o1: Offset, o2: Offset, g: Point): Point | undefined {
  if ("line" in o1 && "line" in o2) return undefined;
  if ("circle" in o1 && "line" in o2) return meet(o2, o1, g);
  if ("line" in o1 && "circle" in o2) {
    const { p, u } = o1.line;
    const { c, r } = o2.circle;
    const fx = p.x - c.x;
    const fy = p.y - c.y;
    const b = fx * u.x + fy * u.y;
    const disc = b * b - (fx * fx + fy * fy - r * r);
    // A line that only grazes the circle meets it once; float noise must not lose that point.
    if (!(r > 0) || disc < -1e-9 * r * r) return undefined;
    const q = Math.sqrt(Math.max(0, disc));
    return nearest(
      [-b - q, -b + q].map((t) => pointAt(p.x + t * u.x, p.y + t * u.y)),
      g,
    );
  }
  if (!("circle" in o1 && "circle" in o2)) return undefined;
  const { c: c1, r: r1 } = o1.circle;
  const { c: c2, r: r2 } = o2.circle;
  const dx = c2.x - c1.x;
  const dy = c2.y - c1.y;
  const dd = Math.hypot(dx, dy);
  const tol = 1e-9 * (r1 + r2);
  if (!(r1 > 0) || !(r2 > 0) || !(dd > 0) || dd > r1 + r2 + tol || dd < Math.abs(r1 - r2) - tol) return undefined;
  const a = (r1 * r1 - r2 * r2 + dd * dd) / (2 * dd);
  const hh = Math.sqrt(Math.max(0, r1 * r1 - a * a));
  const mx = c1.x + (a * dx) / dd;
  const my = c1.y + (a * dy) / dd;
  return nearest(
    [pointAt(mx - (hh * dy) / dd, my + (hh * dx) / dd), pointAt(mx + (hh * dy) / dd, my - (hh * dx) / dd)],
    g,
  );
}

/** The arc `o` with its start (`a`) or end (`b`) moved to `p` on its circle, or undefined when that
 *  empties it. The move is read within half a turn of the old end. */
function trimArc(o: Arc, p: Point, end: boolean): Arc | undefined {
  const dir = o.sweep >= 0 ? 1 : -1;
  const mag = Math.abs(o.sweep);
  const th = Math.atan2(p.y - o.center.y, p.x - o.center.x);
  const wrap = (x: number): number => x - TAU * Math.round(x / TAU);
  if (end) {
    const off = mag + wrap(dir * (th - o.start) - mag);
    return off > 0 && off <= mag ? { ...o, b: p, sweep: dir * off } : undefined;
  }
  const off = wrap(dir * (th - o.start));
  return off >= 0 && off < mag ? { ...o, a: p, start: th, sweep: dir * (mag - off) } : undefined;
}

/** Where two lines cross (`p1 + t·u1`, `p2 + t·u2`), or undefined when they are parallel. */
function lineCross(p1: Point, u1: Point, p2: Point, u2: Point): Point | undefined {
  const den = determinant(u1, u2);
  if (den === 0) return undefined;
  const t = ((p2.x - p1.x) * u2.y - (p2.y - p1.y) * u2.x) / den;
  return pointAt(p1.x + t * u1.x, p1.y + t * u1.y);
}

/** Each wall's bands and the distance tests they took. */
const BANDS = new WeakMap<RWall, [SoilBand[], number]>();

/** Does a wall hold soil: marked `retaining`, and not `status demolish` (RM-D210)? */
export const holdsSoil = (w: RWall): boolean => w.retaining !== undefined && w.status !== "demolish";

/** Every band a wall's `retaining` side draws, in edge order; none without the marker. `work` counts
 *  the tests of the wall's one computation. */
export function soilBands(w: RWall, work?: CompileWork): SoilBand[] {
  if (!holdsSoil(w) || !(w.thickness > 0)) return [];
  let m = BANDS.get(w);
  if (!m) {
    const site = currentStepSite();
    elementSite(w);
    m = bandsOf(w, w.retaining === "right" ? 1 : -1);
    stepSite(site?.span, site?.file, site?.frame);
    BANDS.set(w, m);
  }
  if (work) work.soilBandTests += m[1];
  return m[0];
}

function bandsOf(w: RWall, s: number): [SoilBand[], number] {
  let tests = 0;
  const h = w.thickness / 2;
  const segs = segmentsOfWall(w);
  const n = segs.length;
  const closed = w.closed && w.points.length > 2;
  // +1 where an arc's written side is away from its centre (`src/geometry/band.ts`'s sign rule).
  const dOf = (c: Arc): number => (c.sweep >= 0 ? -1 : 1) * s;
  const offsetOf = (g: WallSegment, k: number): Offset | undefined => {
    if (g.arc) {
      return { circle: { c: g.arc.center, r: g.arc.r + dOf(g.arc) * k } };
    }
    const u = dirOf(g);
    if (!u) return undefined;
    const nn = normal(u);
    return { line: { p: pointAt(g.a.x + nn.x * s * k, g.a.y + nn.y * s * k), u } };
  };
  // The cut at vertex v (the start of segment v): its points at offsets h and 3h, or undefined for a
  // square cut. `null`: an inside corner whose offsets do not meet, whose two bands `byRays` cuts.
  const joint = (v: number): { ph: Point; p3: Point } | undefined | null => {
    const p = v > 0 ? segs[v - 1] : closed ? segs[n - 1] : undefined;
    const q = v < n ? segs[v] : closed ? segs[0] : undefined;
    const d1 = tangentOf(p, true);
    const d2 = tangentOf(q, false);
    if (!d1 || !d2) return undefined;
    const c = 1 + d1.x * d2.x + d1.y * d2.y;
    if (!(c > 0)) return undefined;
    const n1 = normal(d1);
    const n2 = normal(d2);
    const m = pointAt((n1.x + n2.x) / c, (n1.y + n2.y) / c);
    const vtx = q!.a;
    const at = (k: number): Point => pointAt(vtx.x + m.x * s * k, vtx.y + m.y * s * k);
    const inside = s * innerProduct(n1, d2) > 0;
    if (!p!.arc && !q!.arc) {
      // Two straight edges: the mitre, on the inside always, on the outside within the limit.
      return inside || Math.hypot(m.x, m.y) <= MITER_LIMIT ? { ph: at(h), p3: at(3 * h) } : undefined;
    }
    if (!inside) return undefined;
    const meetAt = (k: number): Point | undefined => {
      const o1 = offsetOf(p!, k);
      const o2 = offsetOf(q!, k);
      return o1 && o2 ? meet(o1, o2, at(k)) : undefined;
    };
    const ph = meetAt(h);
    const p3 = meetAt(3 * h);
    return ph && p3 ? { ph, p3 } : null;
  };
  // Segment i's band cut ray by ray: on each normal (radial on an arc), from h out to the level where
  // a neighbouring edge is as near, at most 3h (never past an arc's centre). A distance moves no
  // faster than the ray, so each ray keeps one interval, found by 24 halvings (to 2h/2^24, far below
  // what any page prints; every point kept is on the safe side). The rays: the edge's ends, on an arc
  // enough that a chord at 3h sags at most h/16, and the middle of any span w whose end rays at 3h
  // stand within w/2 + h/8 of a neighbour (a farther pair leaves the whole span uncut), down to spans
  // of h/2, at most 4096 rays. Where a point lies on a neighbour's earth-free side, or nearest its
  // far end, the cut stands h/16 back: a chord h/2 long across the curve there sags less than that.
  // The first unbroken run of rays that keep an interval draws, its ends found on the offset h and
  // its outer edge's meeting with 3h found too, so the band ends on the points as far from both.
  const out: SoilBand[] = [];
  // An arc band's fill ring: the shared tessellation's points, or, on a long flat arc, enough that no
  // chord sags more than h (r·φ²/8 ≤ h), so the fill does not pass its wall's centreline (RM9.115), up
  // to 4096 chords; where that cap binds (r/t above about 1.7 million on a full circle) it may. Each
  // chord past the shared count is charged 16 steps before it is made, so the step meter holds a
  // resolution to 312,500 of them (5,000,000 / 16); the wall's `drawCost` counts every ring point, so
  // a drawing is refused sooner, at `MAX_DRAW_UNITS` (300,000).
  const tess = (o: Arc): Point[] => {
    const k = Math.max(arcSteps(o), Math.min(4096, Math.ceil(Math.abs(o.sweep) * Math.sqrt(o.r / (8 * h)))));
    chargeSteps(16 * (k - arcSteps(o)));
    return Array.from({ length: k + 1 }, (_, j) => arcPointAt(o, j / k));
  };
  const byRays = (i: number): void => {
    const g = segs[i]!;
    const a = g.arc;
    const u = dirOf(g);
    if (!a && !u) return;
    const d = a ? dOf(a) : 0;
    const nbs = [
      i > 0 ? segs[i - 1] : closed ? segs[n - 1] : undefined,
      i < n - 1 ? segs[i + 1] : closed ? segs[0] : undefined,
    ];
    const top = a && d < 0 ? Math.min(3 * h, a.r) : 3 * h;
    const at = (t: number, k: number): Point => {
      if (a) {
        const th = a.start + a.sweep * t;
        const r = a.r + d * k;
        return pointAt(a.center.x + r * Math.cos(th), a.center.y + r * Math.sin(th));
      }
      const nn = normal(u!);
      return pointAt(g.a.x + (g.b.x - g.a.x) * t + nn.x * s * k, g.a.y + (g.b.y - g.a.y) * t + nn.y * s * k);
    };
    // How much farther than `k` the point of ray t at level k stands from its nearer neighbour.
    const gap = (t: number, k: number): number => {
      const p = at(t, k);
      let m = 1 / 0;
      nbs.forEach((q, e) => {
        if (!q) return;
        chargeSteps(1);
        tests++;
        const dn = distPointToWallSegment(p, q);
        const far = (v: Point): boolean => distanceBetween(p, v) - dn < 1e-6;
        // + on the neighbour's earth side.
        const side = q.arc
          ? dOf(q.arc) * (distanceBetween(p, q.arc.center) - q.arc.r)
          : s * ((q.b.x - q.a.x) * (p.y - q.a.y) - (q.b.y - q.a.y) * (p.x - q.a.x));
        m = Math.min(m, dn - k - (!far(e ? q.a : q.b) && (far(e ? q.b : q.a) || !(side > 0)) ? h / 16 : -1e-6));
      });
      return m;
    };
    const ok = (t: number, k: number): boolean => gap(t, k) >= 0;
    // `f` holds at `lo` and not at `hi`: where it stops holding, to 2^-24 of the span.
    const half = (lo: number, hi: number, f: (x: number) => boolean): number => {
      for (let j = 0; j < 24; j++) {
        const m = (lo + hi) / 2;
        if (f(m)) lo = m;
        else hi = m;
      }
      return lo;
    };
    const len = a ? Math.abs(a.sweep) * (a.r + 3 * h) : distanceBetween(g.b, g.a);
    const T = [0];
    const S = new Set([0]);
    // Pending right endpoints and depths, left half first. A span starts
    // at the last completed station. Binary64 cannot bisect [0,1] beyond
    // the subnormal scale (2^-1074). Keep the endpoint when rounding
    // leaves no interior station, even if the wall is thinner still.
    const spans: number[] = [];
    // Stations: on an arc, chords enough that one at 3h sags at most h/16 (r·φ²/8, φ² = h/2r).
    const n0 = a ? Math.min(4096, Math.ceil(Math.abs(a.sweep) * Math.sqrt((2 * (a.r + 3 * h)) / h))) : 1;
    for (let j = 0; j < n0; j++) {
      spans.push((j + 1) / n0, 0);
      while (spans.length) {
        const depth = spans.pop()!;
        const t1 = spans.pop()!;
        const t0 = T[T.length - 1]!;
        const mid = (t0 + t1) / 2;
        const w = (t1 - t0) * len;
        if (
          w > h / 2 &&
          T.length < 4096 &&
          depth < 1075 &&
          mid > t0 &&
          mid < t1 &&
          Math.min(gap(t0, top), gap(t1, top)) < w / 2 + h / 8
        )
          spans.push(t1, depth + 1, mid, depth + 1);
        else T.push(t1);
      }
      S.add(T.length - 1);
    }
    const N = T.length - 1;
    const K = T.map((t) => (ok(t, top) ? top : ok(t, h) ? half(h, top, (k) => ok(t, k)) : -1));
    const i0 = K.findIndex((k) => k >= h);
    let i1 = i0;
    while (K[i1 + 1]! >= h) i1++;
    if (!(i1 > i0)) return;
    // The outer edge as (t, level) pairs, a station's, an end's or a meeting with 3h kept, so the full
    // width runs up to where the cut starts; between, a pair is kept only where the chord past it
    // would pass above some ray's level (by over 1e-6 mm, its rounding) or more than h/16 below one, so the outline bends only where
    // the cut does (RM9.918). The inner edge, on the offset h, needs only the stations and the ends.
    const inner = [at(i0 ? half(T[i0]!, T[i0 - 1]!, (t) => ok(t, h)) : 0, h)];
    const O: [number, number, boolean][] = [];
    for (let j = i0; j <= i1; j++) {
      const [t, t0] = [T[j]!, T[j - 1]!];
      if (j > i0 && (K[j] === top) !== (K[j - 1] === top))
        O.push([K[j] === top ? half(t, t0, (v) => ok(v, top)) : half(t0, t, (v) => ok(v, top)), top, true]);
      O.push([t, K[j]!, S.has(j)]);
      if (S.has(j) && j > i0 && j < i1) inner.push(at(t, h));
    }
    inner.push(at(i1 < N ? half(T[i1]!, T[i1 + 1]!, (t) => ok(t, h)) : 1, h));
    const outer: Point[] = [];
    for (let p = 0, q = 0; p < O.length; p = q) {
      const sl = (r: number): number => (O[r]![1] - O[p]![1]) / (O[r]![0] - O[p]![0]);
      let lo = 1 / 0;
      let hi = -lo;
      for (q = p + 1; q < O.length - 1 && !O[q]![2]; q++) {
        lo = Math.min(lo, sl(q) + 1e-6 / (O[q]![0] - O[p]![0]));
        hi = Math.max(hi, sl(q) - h / 16 / (O[q]![0] - O[p]![0]));
        if (!(sl(q + 1) <= lo && sl(q + 1) >= hi)) break;
      }
      outer.unshift(at(O[p]![0], O[p]![1]));
    }
    const ring = [...inner, ...outer];
    out.push({ ring, extent: ring });
  };
  for (let i = 0; i < n; i++) {
    const g = segs[i]!;
    const ca = joint(i);
    const cb = joint(i + 1);
    if (ca === null || cb === null) {
      byRays(i);
      continue;
    }
    if (g.arc) {
      const d = dOf(g.arc);
      if (!(g.arc.r + d * h > 0)) continue;
      // Each offset arc runs radially to its ends, or from and to a corner's cut points.
      const cut = (o: Arc, outer: boolean): Arc | undefined => {
        let t: Arc | undefined = o;
        if (ca && t) t = trimArc(t, outer ? ca.p3 : ca.ph, false);
        if (cb && t) t = trimArc(t, outer ? cb.p3 : cb.ph, true);
        return t;
      };
      const inner = cut(arcOffset(g.arc, d * h), false);
      // Past the centre the band stops at it.
      const outerRaw = arcOffset(g.arc, Math.max(d * 3 * h, -g.arc.r));
      const outer = outerRaw.r > 0 ? cut(outerRaw, true) : ca || cb ? undefined : outerRaw;
      // A cut that empties the outer offset but not the inner closes the band off, as on a straight edge.
      if (!outer && inner) byRays(i);
      if (!inner || !outer) continue;
      const pi = arcPieces(inner);
      const po = outer.r > 0 ? arcPieces(outer) : [];
      const start = pi[0]!.start;
      const edges: PathEdge[] = pi.map(
        (p): PathEdge => ({ t: "arc", to: p.end, center: p.center, r: p.r, sweep: p.sweep }),
      );
      edges.push({ t: "line", to: po.at(-1)?.end ?? outer.b });
      for (const p of po.reverse())
        edges.push({ t: "arc", to: p.start, center: p.center, r: p.r, sweep: p.sweep ? 0 : 1 });
      edges.push({ t: "line", to: start });
      out.push({
        ring: [...tess(inner), ...tess(outer).reverse()],
        path: { start, edges },
        extent: [...arcExtremes(inner), ...arcExtremes(outer)],
      });
      continue;
    }
    const u = dirOf(g);
    if (!u) continue;
    const nn = normal(u);
    const sq = (p: Point, k: number): Point => pointAt(p.x + nn.x * s * k, p.y + nn.y * s * k);
    const ah = ca ? ca.ph : sq(g.a, h);
    const a3 = ca ? ca.p3 : sq(g.a, 3 * h);
    const bh = cb ? cb.ph : sq(g.b, h);
    const b3 = cb ? cb.p3 : sq(g.b, 3 * h);
    // How far along the edge the band runs at each offset: its two cuts close it off where that
    // reaches 0, in a point when only the outer offset is closed off.
    const run = (p: Point, q: Point): number => (q.x - p.x) * u.x + (q.y - p.y) * u.y;
    if (!(run(ah, bh) > 0)) continue;
    let ring = [ah, bh, b3, a3];
    if (run(a3, b3) < 0) {
      const apex = lineCross(ah, difference(a3, ah), bh, difference(b3, bh));
      if (!apex) continue;
      ring = [ah, bh, apex];
    }
    out.push({ ring, extent: ring });
  }
  return [out, tests];
}

/** A wall's soil band as drawn: per edge, the tinted outline, then the `soil` pattern over it. */
export function soilBandNodes(w: RWall, ctx: RenderCtx, work?: CompileWork): SceneNode[] {
  const { theme, sizes } = ctx;
  const paint = {
    fill: groundTintUnder(theme, "soil") ?? theme.paving,
    stroke: theme.outdoorStroke,
    width: weightWidth("extraThin", sizes),
  };
  return soilBands(w, work).flatMap((b): SceneNode[] => [
    {
      layer: "floor",
      layerName: PLANTING_LAYER,
      prim: b.path ? { t: "path", loops: [b.path] } : { t: "polygon", pts: b.ring },
      lineWeight: "extraThin",
      paint: { ...paint },
    },
    {
      layer: "floor",
      layerName: PLANTING_LAYER,
      prim: { t: "hatch", region: [b.ring], material: "soil", scale: 1, angle: 0 },
      paint: { fill: `url(#${patternId("soil")})`, fillRule: "nonzero" },
    },
  ]);
}
