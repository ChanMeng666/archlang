/**
 * The compiler functions the view path calls (main.ts, and the compile job it runs in a worker,
 * compile-worker.ts), behind the one dynamic import that keeps the core out of the startup chunk.
 * Named, not `import("archlang")`: a dynamic import of the package itself keeps every export it
 * has, while named re-exports let the bundler drop the ones no chunk uses. Add a name here when
 * either needs one, and to `src/compile-path.ts` with it (playground/test/core-files.test.ts).
 * `lint` is not one (card EB.2): since only the editor asks for it, the compile job loads it from
 * its own door (lint-core.ts, card 3.19b) with the editor's first request.
 *
 * Its `compile` is the core's `compileDrawing` (cards 3.19, RM9.627): `compile()` without
 * `onError: "svg"`'s error card, so the compiler chunk carries neither the card's renderer nor the
 * catalogue's fix column it prints. For every call that does not ask for the card it is `compile()`;
 * no playground module imports the other one (playground/test/core-files.test.ts), and the embed,
 * the one page that shows the card, draws it on a broken plan with `renderErrorSvg`, which that
 * plan loads (error-card.ts). It is read from the build entry itself (`archlang/compile-path`,
 * vite.config.js), since `dist/index.js` does not export it. `describe()` is not one either (card
 * RM9.285): the embed never runs it, so it has its own door (describe-core.ts) and chunk, and no
 * module on the embed path may import that door.
 *
 * Nor does its `compile` carry what measures a plan's keeps (card RM9.627): that is its fifth argument,
 * `KEEP_MEASURES` (keep-measures-core.ts). Every caller on the main page hands it in, so its results are the
 * ones `compile()` gives; the embed hands it in once a source that writes a keep has loaded it
 * (keep-measures-page.ts). The last argument draws a sheet's tables and orders its ground layers. It comes from the same
 * chunk, also loaded for tables, outdoor layers and imports. playground/test/keep-measures.test.ts
 * holds the callers to both.
 */
export {
  compileDrawing as compile,
  lex,
  makeVirtualWorld,
  remodelJoints,
  THEMES,
} from "archlang/compile-path";
