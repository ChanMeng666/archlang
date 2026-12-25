/**
 * Loaded before Vitest in each worker of a coverage run (`vitest.coverage.config.ts`, `--import …?factor=N`), to
 * relax the one limit Vitest 3 has no setting for (card RM9.591): the 60 s its worker waits for each reply of the
 * main process. A test that holds the event loop longer fails the whole run with `Timeout calling "onTaskUpdate"`
 * and no test's name (`test/helpers/event-loop.ts`); the nightly run 51765424164 had two of those on one shard.
 *
 * Vitest takes its own copy of `setTimeout` as it loads, so a timer of exactly 60 s set through that copy waits
 * `factor` times as long. `coverage-vitest.ts` puts the real function back before a test file loads.
 */
const factor = Number(new URL(import.meta.url).searchParams.get("factor"));
if (!(factor >= 1)) throw new Error("coverage-worker.mjs: load it with ?factor=<number, 1 or more>");

const REPLY_MS = 60_000;
const real = globalThis.setTimeout;
globalThis.setTimeout = new Proxy(real, {
  apply: (target, self, [fn, ms, ...rest]) =>
    Reflect.apply(target, self, [fn, ms === REPLY_MS ? ms * factor : ms, ...rest]),
});
globalThis[Symbol.for("archlang:real-set-timeout")] = real;
