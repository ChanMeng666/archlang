/**
 * A build entry, not a package export (card EB.2), the second of the playground's four (the first
 * is `src/compile-path.ts`, the third `src/actions-path.ts`, the fourth `src/lint-path.ts`): the core
 * values the header actions read after a first use's render, for a prompt they copy
 * (`diagnosticToJson`, which carries the catalogue's fix column). Until card RM9.447 the actions
 * imported them statically, which put them on the first use's path; now they
 * reach them through the lazy door `playground/src/fix-text.ts`, and a first use loads nothing from
 * the core beyond the compiler and `describe()` chunks. It is imported from its declaring module,
 * never through `index.ts`. What the actions run only on a press (`finish`, `repair`, `format`, `toDxf`, `renderAscii`) is `src/actions-path.ts`'s (card
 * 3.18); the compile job's `lint`, which only the editor asks for, is `src/lint-path.ts`'s (card
 * 3.19b: the job loads it with the first request from the editor, not with the first use).
 *
 * esbuild puts code in a chunk by the set of entries that reach it, so as an entry of its own this
 * file splits the core's lazy code: what it reaches (beyond `compile-path.ts`'s chunks) in
 * chunks it imports, and what only the rest of `dist/index.js` reaches (edit mode's `completion`,
 * `suggestTopology` and `applyFixes`, the intent panel's `validateIntent`, takeoff's `takeoffCsv`,
 * the 3D preview's `planToJson`, …) in chunks of their own. The door then loads only the first
 * (the playground's `fix-text` chunk), and neither is on the first use's path (`firstUsePathBudget`,
 * `playground/e2e/startup-chunks.baseline.json`); the lazy chunks that need the rest load it.
 * `dist/first-use-path.js` itself holds no code and is left out of the npm tarball (`files` in
 * package.json). Nothing changes for a consumer of `dist/index.js`, which exports the same values
 * from the same code.
 */
export { diagnosticToJson } from "./diagnostic-json.js";
