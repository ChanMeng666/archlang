/**
 * What measures a plan's keeps but the site's (the core's `KEEP_MEASURES`), behind a door of its own (card
 * RM9.627): the compiler door's `compile` takes it as an argument and carries none of it. The main page's
 * callers, the compile job among them, import this statically, so the chunk loads with the compiler. The embed
 * page imports it dynamically, for a source with a keep or a sheet table (keep-measures-page.ts).
 * Read from the build entry itself (`archlang/keep-measures-path`, vite.config.js).
 */
export { KEEP_MEASURES, sheetTableNodes } from "archlang/keep-measures-path";
