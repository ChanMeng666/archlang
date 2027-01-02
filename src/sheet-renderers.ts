/** The drawing functions an unannotated indoor plan without tables never calls. */
import { annotateSvg, accessibleSvg } from "./scene-annotations.js";
import { paintOrder } from "./backends/paint-order.js";
import { startGroundOrder } from "./backends/svg.js";
import { settleAnnotations } from "./annotation-settle.js";
import { SCENE_RENDERERS } from "./sheet-table-nodes.js";

export const SHEET_RENDERERS = {
  ...SCENE_RENDERERS,
  place: settleAnnotations,
  startGroundOrder,
  paintOrder,
  annotateSvg,
  accessibleSvg,
};
export type SheetRenderers = typeof SHEET_RENDERERS;
