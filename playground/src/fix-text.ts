/**
 * `diagnosticToJson`, with the catalogue's fix column it attaches (`src/error-catalog-fixes.ts`,
 * about 23 KB gzip): what the prompt of Copy for LLM, and of a chat link's copy, says for a plan
 * with diagnostics. actions.ts reaches it through one dynamic import of this door (card RM9.447), so
 * no first render waits for it (`firstUsePathBudget`, `playground/e2e/startup-chunks.baseline.json`):
 * it loads once the drawing is on screen and the browser is idle, so the buttons work offline after
 * that, and under Save-Data or on 2g when one of them is pointed at, focused or pressed. Named, not
 * `import("archlang")`, as `compiler.ts` is. Add a name here and to `src/first-use-path.ts` together
 * (playground/test/core-files.test.ts).
 */
export { diagnosticToJson } from "archlang";
