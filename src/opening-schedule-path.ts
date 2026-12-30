/**
 * A build entry, not a package export: `OPENING_SCHEDULE`, what draws and measures
 * `schedule openings` (`src/opening-schedule.ts`).
 *
 * `compile()` hands it to the pipeline itself. The playground's `compileDrawing` takes it as
 * an argument and imports none of it, so the compiler chunk and the first use do not carry
 * the tags. The page loads this entry once a source writes `schedule openings`.
 *
 * `dist/opening-schedule-path.js` holds no code and is left out of the npm tarball.
 */
export { OPENING_SCHEDULE } from "./opening-schedule.js";
