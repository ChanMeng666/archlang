/**
 * What the main page's compile is handed, in one door (card RM9.822): what measures keeps and draws tables
 * (keep-measures-core.ts, which the embed page loads alone) and what checks an edit, which no embed offers. The page
 * loads this chunk for a source that needs any of them (tools-page.ts) and compiles with drawing-tools.ts until then, while
 * edit mode and the 3D preview import it statically. Its own chunk, `edit-advice`, imports the other.
 */
import { EDIT_ADVICE, onFittedSheet } from "archlang/edit-advice-path";
import { KEEP_MEASURES, SHEET_RENDERERS } from "./keep-measures-core.js";

export { EDIT_ADVICE, KEEP_MEASURES, SHEET_RENDERERS, onFittedSheet };

/** This module's own URL: the compile worker imports the chunk from it. */
export const TOOLS_URL = import.meta.url;
/** Where drawing-tools.ts reads them, on the page and in the worker, whoever loaded the chunk. */
export const TOOLS_KEY = "__archlangTools";
(globalThis as Record<string, unknown>)[TOOLS_KEY] = { EDIT_ADVICE, KEEP_MEASURES, SHEET_RENDERERS, url: TOOLS_URL };
