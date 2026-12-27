/**
 * A build entry, not a package export (card RM9.285), the fifth of the playground's five (after
 * `src/compile-path.ts`, `src/first-use-path.ts`, `src/actions-path.ts` and `src/lint-path.ts`):
 * `describe()` and `describeLevel`, which every render of the playground's own page runs
 * (`playground/src/describe-core.ts`, the door the page, the compile job, the header actions and the
 * 3D preview import) and the embed page never does. Each is imported from its declaring module, never
 * through `index.ts`.
 *
 * As an entry of its own it gives `describe()`'s code chunks apart from what `compile()` reaches
 * (`src/compile-path.ts`), so the embed page, which only draws, loads none of it (`embedPathBudget`,
 * `playground/e2e/startup-chunks.baseline.json`). The page loads it once a plan is
 * drawn, so `compilerPathBudget` and `firstUsePathBudget`, what loads before that, do not count it.
 *
 * `compileWithWalks` is the compile the page's Paths layer runs (`src/compile-walks.ts`): it draws the walks
 * `describe()` measures, so its drawer sits beside them and off the embed page's path.
 *
 * `playgroundCaptions()` supplies the spoken caption and dimension labels for the accessibility switch.
 * The embed page has no such switch and loads none of these words.
 *
 * `describeWithoutClearHeights` is `describe()` without the readers of its opt-in `symmetry`, `syntax`,
 * `depends`, `clearances`, `quantities`, `stairs`, `headroom`, `woflv`, `walls`, `provenance` and `egress` facts and net floor rings, which no page of the playground asks for; the door serves
 * it as its `describe`. `dist/describe-path.js` itself holds no code and is left out of the npm
 * tarball (`files` in package.json). Nothing changes for a consumer of `dist/index.js`, which exports
 * the same values from the same code.
 */
export { closedGroundNote } from "../site-shared/closed-ground-note.js";
export { compileWithWalks, playgroundCaptions } from "./compile-walks.js";
export { describeLevel, describeWithoutClearHeights } from "./describe.js";
