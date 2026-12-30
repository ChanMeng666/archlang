/** The drawing functions an unannotated indoor plan without tables never calls. */
import { annotateScene, annotateSvg, accessibleSvg } from "./scene-annotations.js";
import { startGroundOrder } from "./backends/svg.js";
import { openingTagNodes, openingRows, sceneLegend, sheetTableNodes } from "./sheet-table-nodes.js";

export const SHEET_RENDERERS = {
  sceneLegend,
  openingRows,
  openingTagNodes,
  sheetTableNodes,
  startGroundOrder,
  annotateScene,
  annotateSvg,
  accessibleSvg,
};
export type SheetRenderers = typeof SHEET_RENDERERS;
