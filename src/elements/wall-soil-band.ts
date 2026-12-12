/**
 * The soil band of `wall … retaining left|right` (BW15.5; design
 * `docs/plans/product-roadmap/design/terrain-and-retaining.md` § 3.4): on the written side only, a band
 * one wall thickness wide along that face, from half a thickness to 1.5 thicknesses off the
 * centreline, one per wall edge (straight or arc). It draws as an `outdoor soil` does: the soil tint
 * with an outline, then the `soil` pattern over it, on that surface's CAD layer (`L-PLNT`), so the
 * label passes skip it like any ground. Its position and width come only from the wall and the side
 * the author wrote; nothing comes from terrain, and it has no legend row.
 *
 * Joins: two straight edges share their vertex's mitre when it stays short (within `MITER_LIMIT`, and
 * moving neither end past half its edge); every other end (a free end, or one meeting an arc) is cut
 * square to its edge, radially on an arc, which is the mitre itself where the two edges meet tangent.
 */

import type { Point } from "../ast.js";
import type { RWall } from "../ir.js";
import type { RenderCtx } from "../registry.js";
import type { PathEdge, PathLoop, SceneNode } from "../scene.js";
import { MITER_LIMIT, weightWidth } from "../scene.js";
import { normal, segmentsOfWall, type WallSegment } from "../geometry.js";
import { arcExtremes, arcOffset, arcPieces, arcTessellate } from "../geometry/arc.js";
import { patternId } from "../hatches.js";
import { groundTintUnder, PLANTING_LAYER } from "./outdoor.js";

/** One edge's band: its ring (an arc's tessellated, for the pattern), its true outline on an arc, and
 *  the points its ink reaches (an arc's closed-form extremes). */
export interface SoilBand {
  ring: Point[];
  path?: PathLoop;
  extent: Point[];
}

/** A straight segment's unit direction, or undefined when it has no length. */
function dirOf(g: WallSegment | undefined): Point | undefined {
  if (!g || g.arc) return undefined;
  const l = Math.hypot(g.b.x - g.a.x, g.b.y - g.a.y);
  return l > 0 ? { x: (g.b.x - g.a.x) / l, y: (g.b.y - g.a.y) / l } : undefined;
}

/** Every band a wall's `retaining` side draws, in edge order; none without the marker. */
export function soilBands(w: RWall): SoilBand[] {
  if (w.retaining === undefined || !(w.thickness > 0)) return [];
  const s = w.retaining === "right" ? 1 : -1;
  const h = w.thickness / 2;
  const segs = segmentsOfWall(w);
  const n = segs.length;
  const closed = w.closed && w.points.length > 2;
  const len = (g: WallSegment): number => Math.hypot(g.b.x - g.a.x, g.b.y - g.a.y);
  // The vector m at vertex v (the start of segment v) such that offset k lies at V + s·k·m: the
  // shared mitre, or undefined for a square cut.
  const joint = (v: number): Point | undefined => {
    const p = v > 0 ? segs[v - 1] : closed ? segs[n - 1] : undefined;
    const q = v < n ? segs[v] : closed ? segs[0] : undefined;
    const d1 = dirOf(p);
    const d2 = dirOf(q);
    if (!d1 || !d2) return undefined;
    const c = 1 + d1.x * d2.x + d1.y * d2.y;
    if (!(c > 0)) return undefined;
    const n1 = normal(d1);
    const n2 = normal(d2);
    const m = { x: (n1.x + n2.x) / c, y: (n1.y + n2.y) / c };
    const f = Math.hypot(m.x, m.y);
    const shift = 3 * h * Math.sqrt(Math.max(0, f * f - 1));
    return f <= MITER_LIMIT && 2 * shift <= Math.min(len(p!), len(q!)) ? m : undefined;
  };
  const out: SoilBand[] = [];
  for (let i = 0; i < n; i++) {
    const g = segs[i]!;
    if (g.arc) {
      // `d` is +1 where the written side is away from the centre (`src/geometry/band.ts`'s sign rule).
      const d = (g.arc.sweep >= 0 ? -1 : 1) * s;
      if (!(g.arc.r + d * h > 0)) continue;
      const inner = arcOffset(g.arc, d * h);
      // Past the centre the band stops at it.
      const outer = arcOffset(g.arc, Math.max(d * 3 * h, -g.arc.r));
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
    const ma = joint(i) ?? nn;
    const mb = joint(i + 1) ?? nn;
    const at = (p: Point, m: Point, k: number): Point => ({ x: p.x + m.x * s * k, y: p.y + m.y * s * k });
    const ring = [at(g.a, ma, h), at(g.b, mb, h), at(g.b, mb, 3 * h), at(g.a, ma, 3 * h)];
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
