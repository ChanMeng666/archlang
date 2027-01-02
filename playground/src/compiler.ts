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
 * catalogue's fix column it prints.
 * No playground module imports the other one (playground/test/core-files.test.ts), and the embed,
 * the one page that shows the card, draws it on a broken plan with `renderErrorSvg`, which that
 * plan loads (error-card.ts). It is read from the build entry itself (`archlang/compile-path`,
 * vite.config.js), since `dist/index.js` does not export it. `describe()` is not one either (card
 * RM9.285): the embed never runs it, so it has its own door (describe-core.ts) and chunk, and no
 * module on the embed path may import that door.
 *
 * The main page supplies KEEP_MEASURES, SHEET_RENDERERS and EDIT_ADVICE (drawing-tools.ts), so its
 * results are the ones `compile()` gives, or none until the chunk behind them is in. The embed supplies the measures and the sheet renderers once a
 * source that needs them has loaded them (keep-measures-page.ts). It only displays messages and
 * catalogued remedies, so it passes no edit advice. playground/test/keep-measures.test.ts checks every call.
 */
export {
  compileDrawing as compile,
  lex,
  unreadKeeps,
  makeVirtualWorld,
  remodelJoints,
  THEMES,
} from "archlang/compile-path";
