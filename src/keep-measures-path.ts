/**
 * A build entry, not a package export, as `src/site-keeps-path.ts` is: `KEEP_MEASURES`, what measures every
 * keep of a plan but `keep site …` (`src/keep-measure.ts`, card RM9.627).
 *
 * `compile()`, `describe()` and `lint()` hand it to the resolver themselves; the playground's `compileDrawing`
 * takes it as an argument and imports none of it. The playground's own page loads this entry's chunk
 * (`playground/src/keep-measures-core.ts`) for a plan that needs it, and compiles with stand-ins that stop rather
 * than answer until then (`playground/src/drawing-tools.ts`, card RM9.926). The embed page
 * (`embedPathBudget`, `playground/e2e/startup-chunks.baseline.json`) loads it for a source with a keep or
 * a sheet table, outdoor layer or import (`playground/src/keep-measures-page.ts`).
 *
 * `dist/keep-measures-path.js` holds no code and is left out of the npm tarball (`files` in package.json).
 */
// Every drawing of the playground's page needs the annotations among them: `src/scene-annotations.ts` has a file of its own.
export { SHEET_RENDERERS } from "./sheet-renderers.js";
// What publishes verified edits, for the editor alone. The embed takes the other two and never reads this one.
export { EDIT_ADVICE, onFittedSheet } from "./publish-fixes.js";
export { KEEP_MEASURES } from "./keep-measure.js";
