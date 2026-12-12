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
 */

import type { Point } from "../ast.js";
import type { RWall } from "../ir.js";
import type { RenderCtx } from "../registry.js";
import type { PathEdge, PathLoop, SceneNode } from "../scene.js";
import { MITER_LIMIT, weightWidth } from "../scene.js";
import { distPointToWallSegment, normal, segmentsOfWall, type WallSegment } from "../geometry.js";
import { type Arc, arcExtremes, arcOffset, arcPieces, arcTangentAt, arcTessellate } from "../geometry/arc.js";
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
  const l = Math.hypot(g.b.x - g.a.x, g.b.y - g.a.y);
  return l > 0 ? { x: (g.b.x - g.a.x) / l, y: (g.b.y - g.a.y) / l } : undefined;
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
    const d = Math.hypot(p.x - g.x, p.y - g.y);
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
      [-b - q, -b + q].map((t) => ({ x: p.x + t * u.x, y: p.y + t * u.y })),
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
    [
      { x: mx - (hh * dy) / dd, y: my + (hh * dx) / dd },
      { x: mx + (hh * dy) / dd, y: my - (hh * dx) / dd },
    ],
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
  const den = u1.x * u2.y - u1.y * u2.x;
  if (den === 0) return undefined;
  const t = ((p2.x - p1.x) * u2.y - (p2.y - p1.y) * u2.x) / den;
  return { x: p1.x + t * u1.x, y: p1.y + t * u1.y };
}

/** Every band a wall's `retaining` side draws, in edge order; none without the marker. */
export function soilBands(w: RWall): SoilBand[] {
  if (w.retaining === undefined || w.status === "demolish" || !(w.thickness > 0)) return [];
  const s = w.retaining === "right" ? 1 : -1;
  const h = w.thickness / 2;
  const segs = segmentsOfWall(w);
  const n = segs.length;
  const closed = w.closed && w.points.length > 2;
  const offsetOf = (g: WallSegment, k: number): Offset | undefined => {
    if (g.arc) {
      const d = (g.arc.sweep >= 0 ? -1 : 1) * s;
      return { circle: { c: g.arc.center, r: g.arc.r + d * k } };
    }
    const u = dirOf(g);
    if (!u) return undefined;
    const nn = normal(u);
    return { line: { p: { x: g.a.x + nn.x * s * k, y: g.a.y + nn.y * s * k }, u } };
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
    const m = { x: (n1.x + n2.x) / c, y: (n1.y + n2.y) / c };
    const vtx = q!.a;
    const at = (k: number): Point => ({ x: vtx.x + m.x * s * k, y: vtx.y + m.y * s * k });
    const inside = s * (n1.x * d2.x + n1.y * d2.y) > 0;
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
  // Segment i's band cut ray by ray: on each of its normals (radials on an arc), from h out to the
  // level where a neighbouring edge is as near, at most 3h (and never past an arc's centre). A
  // distance moves no faster than the ray, so each ray keeps one interval, found by halving. Of the
  // rays that keep one, the longest unbroken run draws, its ends found on the offset h and its outer
  // edge's meeting with 3h found too, so the band ends on the points as far from both edges. Where a
  // neighbour's FAR end is the nearer point, the cut stands h/16 back: the rays are h/2 apart (up to
  // 4096 of them), and a chord across the curve round a point sags less than that into its side.
  const byRays = (i: number): SoilBand | undefined => {
    const g = segs[i]!;
    const a = g.arc;
    const u = dirOf(g);
    if (!a && !u) return undefined;
    const d = a ? (a.sweep >= 0 ? -1 : 1) * s : 0;
    const nbs = [
      i > 0 ? segs[i - 1] : closed ? segs[n - 1] : undefined,
      i < n - 1 ? segs[i + 1] : closed ? segs[0] : undefined,
    ];
    const top = a && d < 0 ? Math.min(3 * h, a.r) : 3 * h;
    const at = (t: number, k: number): Point => {
      if (a) {
        const th = a.start + a.sweep * t;
        const r = a.r + d * k;
        return { x: a.center.x + r * Math.cos(th), y: a.center.y + r * Math.sin(th) };
      }
      const nn = normal(u!);
      return { x: g.a.x + (g.b.x - g.a.x) * t + nn.x * s * k, y: g.a.y + (g.b.y - g.a.y) * t + nn.y * s * k };
    };
    const ok = (t: number, k: number): boolean => {
      const p = at(t, k);
      return nbs.every((q, e) => {
        if (!q) return true;
        const dn = distPointToWallSegment(p, q);
        const f = e ? q.b : q.a;
        return dn >= k + (Math.hypot(p.x - f.x, p.y - f.y) - dn > 1e-6 ? -1e-6 : h / 16);
      });
    };
    // `f` holds at `lo` and not at `hi`: the last point where it holds, to float precision.
    const half = (lo: number, hi: number, f: (x: number) => boolean): number => {
      for (let j = 0; j < 52; j++) {
        const m = (lo + hi) / 2;
        if (f(m)) lo = m;
        else hi = m;
      }
      return lo;
    };
    const len = a ? Math.abs(a.sweep) * (a.r + 3 * h) : Math.hypot(g.b.x - g.a.x, g.b.y - g.a.y);
    const N = Math.max(8, Math.min(4096, Math.ceil((2 * len) / h)));
    const K: number[] = [];
    for (let j = 0; j <= N; j++) {
      const t = j / N;
      K.push(ok(t, top) ? top : ok(t, h) ? half(h, top, (k) => ok(t, k)) : -1);
    }
    let [i0, i1, from] = [0, -1, -1];
    for (let j = 0; j <= N + 1; j++) {
      if (j <= N && K[j]! >= h) {
        if (from < 0) from = j;
      } else if (from >= 0) {
        if (j - 1 - from > i1 - i0) [i0, i1] = [from, j - 1];
        from = -1;
      }
    }
    if (!(i1 > i0)) return undefined;
    // Vertices only where the outline bends: a straight band's inner edge is one line, and where
    // the band is whole its outer edge is too (an arc's, every 7.5° as `arcTessellate` steps).
    const m = a ? Math.max(1, Math.floor((N * Math.PI) / 24 / Math.abs(a.sweep))) : N + 1;
    const inner: Point[] = [];
    const outer: Point[] = [];
    if (i0 > 0)
      inner.push(
        at(
          half(i0 / N, (i0 - 1) / N, (t) => ok(t, h)),
          h,
        ),
      );
    for (let j = i0; j <= i1; j++) {
      const t = j / N;
      const end = j === i0 || j === i1 || j % m === 0;
      if (j > i0 && (K[j] === top) !== (K[j - 1] === top))
        outer.unshift(
          at(K[j] === top ? half(t, t - 1 / N, (v) => ok(v, top)) : half(t - 1 / N, t, (v) => ok(v, top)), top),
        );
      if (end) inner.push(at(t, h));
      if (end || K[j - 1] !== top || K[j] !== top || K[j + 1] !== top) outer.unshift(at(t, K[j]!));
    }
    if (i1 < N)
      inner.push(
        at(
          half(i1 / N, (i1 + 1) / N, (t) => ok(t, h)),
          h,
        ),
      );
    const ring = [...inner, ...outer];
    return { ring, extent: ring };
  };
  const out: SoilBand[] = [];
  const push = (b: SoilBand | undefined): void => {
    if (b) out.push(b);
  };
  for (let i = 0; i < n; i++) {
    const g = segs[i]!;
    const ca = joint(i);
    const cb = joint(i + 1);
    if (ca === null || cb === null) {
      push(byRays(i));
      continue;
    }
    if (g.arc) {
      // `d` is +1 where the written side is away from the centre (`src/geometry/band.ts`'s sign rule).
      const d = (g.arc.sweep >= 0 ? -1 : 1) * s;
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
      if (!outer && inner) push(byRays(i));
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
        ring: [...arcTessellate(inner), ...arcTessellate(outer).reverse()],
        path: { start, edges },
        extent: [...arcExtremes(inner), ...arcExtremes(outer)],
      });
      continue;
    }
    const u = dirOf(g);
    if (!u) continue;
    const nn = normal(u);
    const sq = (p: Point, k: number): Point => ({ x: p.x + nn.x * s * k, y: p.y + nn.y * s * k });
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
      const apex = lineCross(ah, { x: a3.x - ah.x, y: a3.y - ah.y }, bh, { x: b3.x - bh.x, y: b3.y - bh.y });
      if (!apex) continue;
      ring = [ah, bh, apex];
    }
    out.push({ ring, extent: ring });
  }
  return out;
}

/** A wall's soil band as drawn: per edge, the tinted outline, then the `soil` pattern over it. */
export function soilBandNodes(w: RWall, ctx: RenderCtx): SceneNode[] {
  const { theme, sizes } = ctx;
  const paint = {
    fill: groundTintUnder(theme, "soil") ?? theme.paving,
    stroke: theme.outdoorStroke,
    width: weightWidth("extraThin", sizes),
  };
  return soilBands(w).flatMap((b): SceneNode[] => [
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
