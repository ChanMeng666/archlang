/**
 * The one place that relaxes time limits for `npm run test:coverage` (card RM9.591). `vitest.coverage.config.ts`
 * loads it and nothing else does: an ordinary run (`vitest.config.ts`, PR CI) keeps every limit as written.
 *
 * Why: v8's instrumentation makes a test 2.5 to 10 times slower, and a limit written on a test (`}, 30_000)`)
 * is chosen for an ordinary run. No setting of Vitest scales a written limit; its `testTimeout` is only the
 * default for a test that has none. So under coverage the name `vitest` resolves to `coverage-vitest.ts`,
 * which hands out the same `it`, `describe` and hooks with each written limit multiplied by
 * {@link COVERAGE_TIMEOUT_FACTOR}. The bodies, the assertions and which tests run are untouched. The one limit that is
 * Vitest's own, its worker's 60 s wait for a reply, is multiplied alike by `coverage-worker.mjs`.
 *
 * The factor: on the nightly run 51765424164 (2026-12-25) the worst test used 1.8 times its limit. Four leaves every
 * test of that run under half of its relaxed limit. A test that hangs still fails, and the job has its own limit.
 */

/** What a written limit is multiplied by under coverage. */
export const COVERAGE_TIMEOUT_FACTOR = 4;

type Fn = (this: unknown, ...args: unknown[]) => unknown;

/** `{ timeout: ms }`, or a bare number, multiplied; anything else as it came. */
function scaledArg(arg: unknown, factor: number): unknown {
  if (typeof arg === "number") return arg * factor;
  if (arg !== null && typeof arg === "object" && !Array.isArray(arg)) {
    const { timeout } = arg as { timeout?: unknown };
    if (typeof timeout === "number") return { ...arg, timeout: timeout * factor };
  }
  return arg;
}

/** The members of `it` and `describe` that return a function to call with the name, the body and the limit. */
const MAKERS = new Set(["each", "for", "skipIf", "runIf", "extend"]);
/** The members that are again an `it` or a `describe`. */
const CHAIN = new Set(["concurrent", "sequential", "shuffle", "skip", "only", "todo", "fails"]);

/**
 * `it` or `describe` with every written limit multiplied: `it(name, fn, ms)`, `it(name, { timeout }, fn)`,
 * and the same through `.each(…)`, `.for(…)`, `.skipIf(…)`, `.runIf(…)`, `.extend(…)`, `.only`, `.skip` and the rest.
 * A member runs on the real function, never on the proxy, so what `.each` registers is multiplied once.
 */
export function scaleTestApi<T extends object>(api: T, factor: number): T {
  return new Proxy(api, {
    apply: (target, self, args: unknown[]) =>
      Reflect.apply(
        target as unknown as Fn,
        self,
        args.map((a, i) => (i === 0 ? a : scaledArg(a, factor))),
      ),
    get(target, key) {
      const member = Reflect.get(target, key, target) as unknown;
      if (typeof member !== "function" || typeof key !== "string") return member;
      if (CHAIN.has(key)) return scaleTestApi(member, factor);
      if (MAKERS.has(key))
        return (...args: unknown[]) => scaleTestApi(Reflect.apply(member as Fn, target, args) as object, factor);
      return member;
    },
  });
}

/** A hook (`beforeAll(fn, ms)`) with its written limit multiplied. */
export function scaleHook<F extends (...args: never[]) => unknown>(hook: F, factor: number): F {
  return ((fn: unknown, ms?: unknown) => (hook as unknown as Fn)(fn, scaledArg(ms, factor))) as unknown as F;
}

/** Gives the test files the real `setTimeout` again, once Vitest has loaded with the relaxed one (`coverage-worker.mjs`). */
export function restoreSetTimeout(): void {
  const real = (globalThis as unknown as Record<symbol, typeof setTimeout | undefined>)[
    Symbol.for("archlang:real-set-timeout")
  ];
  if (real === undefined) throw new Error("coverage-worker.mjs was not loaded: see vitest.coverage.config.ts");
  globalThis.setTimeout = real;
}
