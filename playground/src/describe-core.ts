/**
 * `describe()` and `describeLevel`, behind a door of their own (card RM9.285): the compile job
 * (compile-worker.ts), the page (main.ts), the header actions and the 3D preview read them, and the
 * embed page, which draws and never describes, loads none of their code. Named re-exports, as
 * `compiler.ts`'s are and for its reason. Add a name here and to `src/describe-path.ts` together
 * (playground/test/core-files.test.ts).
 *
 * Its `describe` is the core's `describeWithoutClearHeights`: `describe()` without the readers of the
 * opt-in `symmetry`, `depends`, `clearances`, `stairs`, `headroom`, `woflv` and `provenance` facts and net floor rings, which no page asks for (its option
 * type refuses them). Read from the build entry itself (`archlang/describe-path`, vite.config.js),
 * since `dist/index.js` does not export it.
 */
export { describeLevel, describeWithoutClearHeights as describe } from "archlang/describe-path";
