/**
 * What measures a plan's keeps but the site's (the core's `KEEP_MEASURES`), behind a door of its own (card
 * RM9.627): the compiler door's `compile` takes it as an argument and carries none of it. The main page's
 * render loads it for a source that needs it (tools-page.ts) and compiles with drawing-tools.ts until then, while edit
 * mode and the 3D preview import it statically. The embed page imports it dynamically, for a source with a keep, measured opening, table, outdoor layer or import (keep-measures-page.ts).
 * Read from the build entry itself (`archlang/keep-measures-path`, vite.config.js).
 */
import { EDIT_ADVICE, KEEP_MEASURES, SHEET_RENDERERS, onFittedSheet } from "archlang/keep-measures-path";

export { EDIT_ADVICE, KEEP_MEASURES, SHEET_RENDERERS, onFittedSheet };

/** This module's own URL: the compile worker imports the chunk from it. */
export const TOOLS_URL = import.meta.url;
/** Where drawing-tools.ts reads them, on the page and in the worker, whoever loaded the chunk. */
export const TOOLS_KEY = "__archlangTools";
(globalThis as Record<string, unknown>)[TOOLS_KEY] = { EDIT_ADVICE, KEEP_MEASURES, SHEET_RENDERERS, url: TOOLS_URL };
