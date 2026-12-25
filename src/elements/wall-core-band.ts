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
 * shape narrowed about its centreline: every point of it lies in that wall's fill, and `bounds()`
 * of the wall covers it. Its work is the joinery's, counted by the drawing meter as the walls' own
 * join is.
 */

import type { CompileWork } from "../compile-work.js";
import type { RWall } from "../ir.js";
import type { RenderCtx } from "../registry.js";
import type { SceneNode } from "../scene.js";
import { emitLoops } from "../geometry/joinery.js";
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
/** Is the node a core band's? What a backend that does not draw the band skips. */
export const isCoreBand = (n: Pick<SceneNode, "layerName">): boolean =>
  n.layerName === CORE_BAND_LAYER || n.layerName === DEMOLISHED_BAND_LAYER;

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
  // owns the junction keeps it, so a band stops with its own wall's fill.
  const jointed = remodelJoints(walls);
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
