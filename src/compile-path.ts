/**
 * A build entry, not a package export (card RM0.7f): the values the playground's compiler chunk
 * serves, `compileDrawing`, `lex`, `makeVirtualWorld` and `THEMES`
 * (`playground/src/compiler.ts`, the compile worker's and the page's door, and the embed page's
 * compile and `THEMES`), plus `remodelJoints` for the wall worker. Each comes directly from its
 * declaring module, without going through `index.ts`.
 *
 * tsup builds it beside `src/index.ts` (tsup.config.ts), and esbuild puts code in a chunk by the
 * set of entries that reach it. So the core modules this file reaches land in chunks it imports,
 * and the modules only the rest of the public surface reaches (`finish`, `repair`, `toDxf`,
 * `planToJson`, `validateIntent`, `completion`, `lint`, …) land in chunks of their own, which
 * `dist/index.js` also imports. The playground's `compiler` chunk group takes the chunks this
 * entry imports (playground/scripts/core-files.mjs), so the lazy chunks that use the rest (edit
 * mode, the header actions, takeoff, the 3D preview, the compile worker's `lint`) carry it, not the
 * path every first compile loads. `lint` is not named here (card EB.2): no compile, no embed and no
 * view-mode render runs it (the compile worker lints only for the editor), and its rules were a
 * fifth of the compiler chunk. Nor is `compile` itself (card 3.19): `compileDrawing` is
 * `compile()` without `onError: "svg"`'s error card, whose renderer and the catalogue's fix column
 * it prints were a sixteenth of the chunk, and the playground's door serves it as its `compile`
 * (no page of the playground but the embed asks for the card, and the embed draws it with
 * `renderErrorSvg`, which a broken plan loads). Nor is `describe()` (card RM9.285), which the embed
 * page never runs: it is `src/describe-path.ts`'s, and nothing `compile()` reaches may import
 * `src/describe.ts`, nor may this entry reach `src/describe/caption.ts`, the caption of both: a compile is
 * handed what writes it, which the playground takes from `describe()`'s chunk (RM9.510). The playground imports this file itself
 * (`archlang/compile-path`, vite.config.js), since `dist/index.js` does not export `compileDrawing`.
 * `dist/compile-path.js` holds no code and is left out of the npm tarball (`files` in
 * package.json). Nothing changes for a consumer of `dist/index.js`, which exports the same values
 * from the same code.
 *
 * The deprecated `view` axonometric is dropped the same way (card RM9.447): `compile()` hands its
 * drawer in, `compileDrawing` does not.
 *
 * Nor is what measures a plan's keeps (card RM9.627, `src/keep-measure.ts`): `compileDrawing` takes it as an
 * argument, and it is `src/keep-measures-path.ts`'s. Nothing this entry reaches may import it.
 *
 * Annotations, table rendering and outdoor ordering travel alongside the measures. The page and worker supply all three.
 * The embed loads them for tables and outdoor layers. The library passes them synchronously.
 * A read-only embed shows diagnostic messages and the error card, never edits. The main page
 * passes EDIT_ADVICE from the keep-measures entry for the verified suggestions an editor needs.
 *
 * What only a plan with a `roof` runs is reached from here, but the playground swaps the built file that holds it for
 * forwarders and loads it with the opening reader (`src/elements/roof-body.ts`, `openingFiles` in
 * `playground/scripts/core-files.mjs`).
 *
 * `lex` reads a keep off the words of a source, for the embed's notice that it was not checked
 * (`playground/src/keep-measures-page.ts`). A compile runs it, so it adds no code either.
 *
 * `makeVirtualWorld` (card SR8.2) is the public World seam's in-memory World, already exported by
 * `index.ts`: the playground builds one over the library modules it bundles, so a plan that
 * `import`s one of them compiles there (`playground/src/libs.ts`). It adds no code to `compile()`.
 */
export { compileDrawing } from "./compile-drawing.js";
export { lex } from "./lexer.js";
// The embed can still report unchecked keeps while its placement reader is missing.
export { unreadKeeps } from "./keep.js";
export { THEMES } from "./theme.js";
export { makeVirtualWorld } from "./world.js";
// Internal to the wall worker. The compiler already uses this in lowerWallSet.
export { remodelJoints } from "./wall-lowering.js";
