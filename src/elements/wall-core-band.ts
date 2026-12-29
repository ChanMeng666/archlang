/**
 * The core band of `wall … load_bearing` (RM9.63, RM-D163): how the drawing shows the author's
 * annotation. It is an annotation only, never a structural check: nothing here reads what the wall
 * carries, and nothing reads the band back.
 *
 * Along each annotated wall's centreline two bands are drawn over the wall's own fill:
 * - a casing {@link CASING_RATIO} of the thickness wide, in the paper colour, and
 * - a core {@link CORE_RATIO} of the thickness wide, in the wall pen.
 * A demolished wall draws the core alone, on a layer of its own under every wall.
 *
 * The geometry is the walls' own (`joinCounted`, `src/wall-lowering.ts`): the same walls the face is
 * drawn from, new and existing ones jointed as the faces are, laid narrower by the same band and
 * arc code and cut by the same cuts, every wall's openings included. An end keeps the wall's own
 * end face, whatever wall it meets there, drawn in toward the end's point by the band's share of
 * the thickness; an end the wall caps square, the band caps square. So the band is the wall's own
 * shape narrowed about its centreline: every point of it lies in the fill of a wall, and
 * `bounds()` of the walls covers it. Its work is the joinery's, counted by the drawing meter as the walls' own
 * join is.
 */

import { distanceBetween, pointAt } from "../geometry/coordinates.js";
import type { Point } from "../ast.js";
import type { CompileWork } from "../compile-work.js";
import type { RWall } from "../ir.js";
import type { RenderCtx } from "../registry.js";
import type { SceneNode } from "../scene.js";
import { type BandWall, type CutOpening, edgeStart, openingCut, PointInterner } from "../geometry/band.js";
import { emitLoops } from "../geometry/joinery.js";
import { distPointToSegment } from "../geometry/polygon.js";
import { joinCounted, remodelJoints } from "../wall-lowering.js";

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
/** The layer of a demolished wall's core, apart so the SVG can paint it under the walls. */
export const DEMOLISHED_BAND_LAYER = `${CORE_BAND_LAYER}-DEMO`;
/**
 * The band of the annotated walls among `walls`, which is one set as the drawing lowers it: the
 * standing walls (casing then core, on the `wallFace` pass, over every wall fill), or with
 * `demolished` the demolished ones (the core alone on `wallFill`, for the caller to put ahead of
 * every wall). No node where no annotated wall is left standing.
 */
export function coreBandNodes(
  walls: readonly RWall[],
  ctx: RenderCtx,
  work?: CompileWork,
  demolished = false,
): SceneNode[] {
  if (!walls.some((w) => w.loadBearing)) return [];
  // As the faces are joined (`lowerWallSet`): where a new wall meets an existing one, the wall that
  // owns the junction keeps it, so a band stops with its own wall's fill. Where both are annotated
  // the two bands are one mark, which runs on through the joint as between two walls of one status
  // (RM9.594); cut there, the casing would leave a blank across the line. An end that meets an unannotated
  // wall of the other status too is cut, or the band would run into that one's fill.
  const jointed = remodelJoints(walls, (w, v) => w.loadBearing === true && v.loadBearing === true);
  const band = (ratio: number, fill: string): SceneNode[] => {
    const loops = joinCounted(
      jointed,
      [""],
      undefined,
      work,
      () => "",
      (w) => (w.loadBearing ? w.thickness * ratio : 0),
    )?.result.fills[0]?.loops;
    return loops?.length
      ? [
          {
            layer: demolished ? "wallFill" : "wallFace",
            layerName: demolished ? DEMOLISHED_BAND_LAYER : CORE_BAND_LAYER,
            prim: emitLoops(loops),
            paint: { fill, fillRule: "nonzero" },
          },
        ]
      : [];
  };
  return [...(demolished ? [] : band(CASING_RATIO, ctx.theme.bg)), ...band(CORE_RATIO, ctx.theme.wallStroke)];
}

/** What {@link drawsCoreBand} reads of a wall. */
type MarkedWall = BandWall & { loadBearing?: true; status?: string; openings?: readonly CutOpening[] };

/** The reads {@link drawsCoreBand} may take: past it the band is taken for drawn. */
const MAX_COVER_READS = 1_000_000;

/**
 * Does a storey draw a core band? The answer `coreBandNodes` gives by drawing it, read off the walls
 * alone for whoever counts the legend's rows before the drawing (the sheet fit). It is false where
 * there is no annotated wall, and where each one is a straight run lying whole inside one opening's
 * cut (RM9.594), its own or another wall's, and meets no wall at an angle: the cut then takes the band
 * away with the wall. An oblique corner with a thicker wall can reach far past the end. Any other shape is
 * taken for drawn, so the count is never under the rows drawn.
 */
export function drawsCoreBand(walls: readonly MarkedWall[]): boolean {
  const marked = walls.filter((w) => w.loadBearing && w.thickness > 0);
  if (marked.length === 0) return false;
  let openings = 0;
  let reads = 0;
  let points = 0;
  for (const w of walls) {
    const n = w.openings?.length ?? 0;
    openings += n;
    reads += n * w.points.length;
    points += w.points.length;
  }
  if (openings === 0 || reads + (openings + points) * marked.length > MAX_COVER_READS) return true;
  if (marked.some((w) => w.points.length !== 2 || w.closed || w.arcs)) return true;
  const cuts = new Map<boolean, Point[][]>([false, true].map((d) => [d, cutCorners(walls, d)]));
  return marked.some((w) => {
    const [a, b] = w.points as [Point, Point];
    const len = distanceBetween(b, a);
    if (!(len > 0) || walls.some((v) => v !== w && meetsAtAngle(w, v))) return true;
    // Past both ends by the thickness: a square cap lies within.
    const ux = ((b.x - a.x) / len) * w.thickness;
    const uy = ((b.y - a.y) / len) * w.thickness;
    const h = CASING_RATIO / 2;
    const corners = [a, b].flatMap((p, end) => {
      const x = p.x + (end === 0 ? -ux : ux);
      const y = p.y + (end === 0 ? -uy : uy);
      return [pointAt(x - uy * h, y + ux * h), pointAt(x + uy * h, y - ux * h)];
    });
    return !cuts.get(isDemolished(w))!.some((ring) => corners.every((p) => insideConvex(ring, p)));
  });
}

/** Does the wall `v` pass an end of the straight wall `w`, near enough for the two to join, on another line? One with
 *  an arc is taken to. */
function meetsAtAngle(w: MarkedWall, v: MarkedWall): boolean {
  const [a, b] = w.points as [Point, Point];
  const reach = (w.thickness + v.thickness) / 2;
  const n = v.points.length;
  for (let i = 0; i < (v.closed ? n : n - 1); i++) {
    const [c, d] = [v.points[i]!, v.points[(i + 1) % n]!];
    if (distPointToSegment(a, c, d) > reach && distPointToSegment(b, c, d) > reach) continue;
    const cross = (b.x - a.x) * (d.y - c.y) - (b.y - a.y) * (d.x - c.x);
    if (v.arcs || Math.abs(cross) > 1e-9 * distanceBetween(b, a) * distanceBetween(d, c)) return true;
  }
  return false;
}

const isDemolished = (w: MarkedWall): boolean => w.status === "demolish";

/** The corners of the straight cuts of the standing walls' openings, or of the demolished ones': the two are drawn
 *  apart, and neither cuts the other. */
function cutCorners(walls: readonly MarkedWall[], demolished: boolean): Point[][] {
  const intern = new PointInterner();
  return walls
    .filter((w) => isDemolished(w) === demolished && !w.arcs)
    .flatMap((w) => (w.openings ?? []).map((op) => (openingCut(w, op, intern) ?? []).map(edgeStart)))
    .filter((ring) => ring.length > 2);
}

/** Is `p` in the convex `ring`, its edge included, whichever way it turns? */
function insideConvex(ring: readonly Point[], p: Point): boolean {
  let left = false;
  let right = false;
  for (const [i, a] of ring.entries()) {
    const b = ring[(i + 1) % ring.length]!;
    const side = (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
    left ||= side > 0;
    right ||= side < 0;
  }
  return !(left && right);
}
