/**
 * What measures a plan's keeps but the site's (the core's `KEEP_MEASURES`), behind a door of its own (card
 * RM9.627): the compiler door's `compile` takes it as an argument and carries none of it. The main page's
 * callers, the compile job among them, import this statically, so the chunk loads with the compiler. The embed
 * page imports it dynamically, for a source that writes a keep (keep-measures-page.ts).
 * Read from the build entry itself (`archlang/keep-measures-path`, vite.config.js).
 */
export { EDIT_ADVICE, KEEP_MEASURES } from "archlang/keep-measures-path";
