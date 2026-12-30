/**
 * What measures a plan's keeps but the site's (the core's `KEEP_MEASURES`), behind a door of its own (card
 * RM9.627): the compiler door's `compile` takes it as an argument and carries none of it. The main page's
 * callers, the compile job among them, import this statically, so the chunk loads with the compiler. The embed
 * page imports it dynamically, for a source with a keep, measured opening, table, outdoor layer or import (keep-measures-page.ts).
 * Read from the build entry itself (`archlang/keep-measures-path`, vite.config.js).
 */
export { OPENING_FAILED } from "./opening-reader.js";
export { EDIT_ADVICE, KEEP_MEASURES, SHEET_RENDERERS } from "archlang/keep-measures-path";
