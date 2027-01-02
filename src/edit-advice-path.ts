/**
 * A build entry, not a package export, as `src/keep-measures-path.ts` is: `EDIT_ADVICE`, what checks an edit before
 * the playground's page offers it (card RM9.822). An entry of its own because the embed page, which offers no edit,
 * loads the keeps' measures: beside them it would download this too. The page's own door to both is
 * `playground/src/tools-core.ts`.
 *
 * `dist/edit-advice-path.js` holds no code and is left out of the npm tarball (`files` in package.json).
 */
export { EDIT_ADVICE, onFittedSheet } from "./publish-fixes.js";
