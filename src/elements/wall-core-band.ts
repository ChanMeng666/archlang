/**
 * The core band of `wall … load_bearing` (RM9.63, RM-D163): how the drawing shows the author's
 * annotation. It is an annotation only, never a structural check: nothing here reads what the wall
 * carries, and nothing reads the band back.
 *
 * Along the marked wall's centreline, where the wall stands (every opening cut through it leaves a
 * gap as wide as the opening), two bands are drawn over the wall's own fill:
 * - a casing {@link CASING_RATIO} of the thickness wide, in the paper colour, and
 * - a core {@link CORE_RATIO} of the thickness wide, in the wall pen.
 * Both are model-space fills, so they keep their share of the wall at every scale and never leave
 * its solid. The pair reads on each wall the plan can draw: on an existing wall's hatch (a dark core
 * in a clear channel), on a `status new` wall's solid fill (a light channel with a dark core) and
 * inside a `status demolish` wall's dashed outline (the core alone, the casing being paper on paper).
 *
 * Geometry: one piece per stretch of an edge between its ends and the openings on it. A straight
 * piece is a rectangle, carried half its width past an inner vertex of the polyline so a corner
 * fills (still inside the wall: half a band is under half a thickness); a free end and an opening's
 * jamb are cut square, on the wall's end and on the opening's width. An arc piece follows its edge
 * by the shared tessellation, with no carry. An opening stands on the edge its `seg` names, else on
 * the nearest one (the first of equals).
 *
 * The work is bounded by the drawing budget, which is checked before anything is drawn: a marked
 * wall's `drawCost` ({@link coreBandCost}) counts every point of every piece, and one unit per
 * {@link PAIRS_PER_UNIT} (edge, opening) pairs the band reads to find each opening's edge. So a
 * drawing within `MAX_DRAW_UNITS` reads at most `PAIRS_PER_UNIT` times that many pairs. Nothing here
 * runs during a resolution, so the step meter is not the bound.
 */

import type { Point } from "../ast.js";
import type { RWall } from "../ir.js";
import type { RenderCtx } from "../registry.js";
import type { SceneNode } from "../scene.js";
import { distPointToWallSegment, segmentsOfWall, type WallSegment } from "../geometry.js";
import { type Arc, arcLength, arcOffset, arcParamAt, arcSteps, arcTessellate } from "../geometry/arc.js";

/** The core's width, as a share of the wall's thickness. */
export const CORE_RATIO = 0.28;
/** The casing's width, as a share of the wall's thickness. */
export const CASING_RATIO = 0.6;

/**
 * The layer name the band's nodes carry. Not a CAD layer a DXF declares: the band is a drawing
 * convention of the SVG and the PDF, and a DXF never writes it (`src/export/dxf.ts`), so a marked
 * plan's default DXF is the unmarked plan's.
 */
export const CORE_BAND_LAYER = "A-WALL-LOAD-MARK";

/** Does the drawing show the wall's `load_bearing` annotation? */
export const drawsCoreBand = (w: Pick<RWall, "loadBearing" | "thickness">): boolean =>
  w.loadBearing === true && w.thickness > 0;

/** How many (edge, opening) pairs one drawing unit pays for: a pair is a distance test, far less than a primitive. */
export const PAIRS_PER_UNIT = 16;

/** The most pieces a marked wall draws: an edge's openings cut it into one more piece than there are. */
const pieceBound = (w: RWall, segs: number): number => segs + w.openings.length;

/**
 * An upper bound on what a marked wall's band draws (the drawing budget, `MAX_DRAW_UNITS`): its two
 * nodes, every point of both rings of every piece, and its (edge, opening) pairs at
 * {@link PAIRS_PER_UNIT} a unit; 0 for an unmarked wall.
 */
export function coreBandCost(w: RWall): number {
  if (!drawsCoreBand(w)) return 0;
  const segs = segmentsOfWall(w);
  let ring = 4;
  for (const g of segs) if (g.arc) ring = Math.max(ring, 2 * (arcSteps(g.arc) + 1));
  return 2 + 2 * ring * pieceBound(w, segs.length) + Math.ceil((segs.length * w.openings.length) / PAIRS_PER_UNIT);
}

/** The stretches `[from, to]` (mm along the edge) of a `length` left by the `cuts`, in order. */
function standing(length: number, cuts: Array<[number, number]>): Array<[number, number]> {
  cuts.sort((p, q) => p[0] - q[0]);
  const out: Array<[number, number]> = [];
  let from = 0;
  for (const [a, b] of cuts) {
    if (a > from) out.push([from, Math.min(a, length)]);
    if (b > from) from = b;
    if (from >= length) break;
  }
  if (from < length) out.push([from, length]);
  return out;
}

/** The part of `arc` from `from` to `to` mm along it. */
function arcPart(arc: Arc, from: number, to: number): Arc {
  const len = arcLength(arc);
  const at = (d: number): Point =>
    d <= 0
      ? arc.a
      : d >= len
        ? arc.b
        : {
            x: arc.center.x + arc.r * Math.cos(arc.start + (arc.sweep * d) / len),
            y: arc.center.y + arc.r * Math.sin(arc.start + (arc.sweep * d) / len),
          };
  return {
    center: arc.center,
    r: arc.r,
    a: at(from),
    b: at(to),
    sweep: (arc.sweep * (to - from)) / len,
    start: arc.start + (arc.sweep * from) / len,
  };
}

/** The rings of a band `width` wide along the standing stretches of every edge of `w`. */
function ringsOf(w: RWall, segs: WallSegment[], cuts: Array<Array<[number, number]>>, width: number): Point[][] {
  const half = width / 2;
  const closed = w.closed && w.points.length > 2;
  const rings: Point[][] = [];
  segs.forEach((g, i) => {
    if (g.arc) {
      const arc = g.arc;
      if (!(arc.r > half)) return;
      for (const [from, to] of standing(arcLength(arc), cuts[i]!)) {
        const part = arcPart(arc, from, to);
        rings.push([...arcTessellate(arcOffset(part, half)), ...arcTessellate(arcOffset(part, -half)).reverse()]);
      }
      return;
    }
    const dx = g.b.x - g.a.x;
    const dy = g.b.y - g.a.y;
    const length = Math.hypot(dx, dy);
    if (!(length > 0)) return;
    const u = { x: dx / length, y: dy / length };
    const pieces = standing(length, cuts[i]!);
    pieces.forEach(([from, to]) => {
      // Carried half a width past a vertex shared with another edge, so a corner fills.
      const s = from === 0 && (i > 0 || closed) ? -half : from;
      const e = to === length && (i < segs.length - 1 || closed) ? length + half : to;
      const p = (d: number, side: number): Point => ({
        x: g.a.x + u.x * d - u.y * half * side,
        y: g.a.y + u.y * d + u.x * half * side,
      });
      rings.push([p(s, 1), p(e, 1), p(e, -1), p(s, -1)]);
    });
  });
  return rings;
}

/**
 * The two nodes a marked wall's band draws, casing then core, on the `wallFace` pass (over every
 * wall fill); none for an unmarked wall or one with nowhere left standing (both rings are made of
 * the same stretches, so there are two nodes or none). `ctx` is the walls' (their styled pen).
 */
export function coreBandNodes(w: RWall, ctx: RenderCtx): SceneNode[] {
  if (!drawsCoreBand(w)) return [];
  const segs = segmentsOfWall(w);
  const cuts: Array<Array<[number, number]>> = segs.map(() => []);
  for (const o of w.openings) {
    let k = o.seg !== undefined && o.seg < segs.length ? o.seg : -1;
    if (k < 0) {
      let best = Number.POSITIVE_INFINITY;
      segs.forEach((g, i) => {
        const d = distPointToWallSegment(o.at, g);
        if (d < best) {
          best = d;
          k = i;
        }
      });
    }
    const g = segs[k];
    if (!g) continue;
    const along = g.arc
      ? arcParamAt(g.arc, o.at) * arcLength(g.arc)
      : ((o.at.x - g.a.x) * (g.b.x - g.a.x) + (o.at.y - g.a.y) * (g.b.y - g.a.y)) /
        (Math.hypot(g.b.x - g.a.x, g.b.y - g.a.y) || 1);
    cuts[k]!.push([along - o.width / 2, along + o.width / 2]);
  }
  const node = (width: number, fill: string): SceneNode[] => {
    const loops = ringsOf(w, segs, cuts, width);
    return loops.length > 0
      ? [
          {
            layer: "wallFace",
            layerName: CORE_BAND_LAYER,
            prim: { t: "region", loops },
            paint: { fill },
          },
        ]
      : [];
  };
  return [...node(w.thickness * CASING_RATIO, ctx.theme.bg), ...node(w.thickness * CORE_RATIO, ctx.theme.wallStroke)];
}
