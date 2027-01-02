/**
 * What measures a plan's keeps but the site's (the core's `KEEP_MEASURES`), behind a door of its own (card
 * RM9.627): the compiler door's `compile` takes it as an argument and carries none of it. The main page loads it
 * with what checks an edit (tools-core.ts). The embed page, which offers no edit, imports this door alone,
 * dynamically, for a source with a keep, measured opening, table, outdoor layer or import (keep-measures-page.ts).
 * Read from the build entry itself (`archlang/keep-measures-path`, vite.config.js).
 */
export { KEEP_MEASURES, SHEET_RENDERERS } from "archlang/keep-measures-path";
