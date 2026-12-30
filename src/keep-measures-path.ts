/**
 * A build entry, not a package export, as `src/site-keeps-path.ts` is: `KEEP_MEASURES`, what measures every
 * keep of a plan but `keep site …` (`src/keep-measure.ts`, card RM9.627).
 *
 * `compile()`, `describe()` and `lint()` hand it to the resolver themselves; the playground's `compileDrawing`
 * takes it as an argument and imports none of it. The playground's own page loads this entry's chunk with its
 * first compile and hands it in at every call (`playground/src/keep-measures-core.ts`). The embed page
 * (`embedPathBudget`, `playground/e2e/startup-chunks.baseline.json`) loads it for a source with a keep or
 * a sheet table (`playground/src/keep-measures-page.ts`).
 *
 * `dist/keep-measures-path.js` holds no code and is left out of the npm tarball (`files` in package.json).
 */
// The same page and worker always load the table renderer. An embed requests it only on demand.
export { sheetTableNodes } from "./sheet-table-nodes.js";
export { KEEP_MEASURES } from "./keep-measure.js";
