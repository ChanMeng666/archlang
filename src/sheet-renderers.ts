/** The sheet and site drawing functions an indoor plan without tables never calls. */
import { startGroundOrder } from "./backends/svg.js";
import { sheetTableNodes } from "./sheet-table-nodes.js";

export const SHEET_RENDERERS = { sheetTableNodes, startGroundOrder };
export type SheetRenderers = typeof SHEET_RENDERERS;
