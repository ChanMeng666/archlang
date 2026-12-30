/**
 * A build entry, not a package export, the sixth of the playground's (after `src/compile-path.ts`,
 * `src/first-use-path.ts`, `src/actions-path.ts`, `src/lint-path.ts` and `src/describe-path.ts`):
 * `siteKeepReader`, which checks site keeps (ADR 0038), terrain (RM9.662), measured wall faces and roof window joins (RM9.749).
 *
 * `compile()` and `describe()` hand the reader to the resolver themselves; the playground's
 * `compileWithoutErrorCard` and `describeWithoutClearHeights` take it as an argument and import
 * none of it, so a page that draws a plan with no site keep, terrain, face or roof window loads no lot geometry
 * (`embedPathBudget`, `compilerPathBudget`, `firstUsePathBudget`,
 * `playground/e2e/startup-chunks.baseline.json`). The playground loads this entry's chunk the
 * first time a source writes `keep site`, `terrain`, `face` or `roof_window` (`playground/src/site-keeps-core.ts`) and hands the reader
 * in from then on; until it has, or if the load fails, each such keep is reported as not checked,
 * never as holding (`evaluateSiteKeeps`, `src/keep.ts`).
 *
 * `dist/site-keeps-path.js` holds no code and is left out of the npm tarball (`files` in
 * package.json). Nothing changes for a consumer of `dist/index.js`.
 */
export { siteKeepReader } from "./keep-site.js";
