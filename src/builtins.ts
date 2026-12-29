/**
 * Built-in functions: a frozen, pure map injected into the global scope as
 * `builtin` Values. Each is total — bad arity / types emit a diagnostic and
 * return a safe default, never throw — and deterministic (no I/O, no clock).
 *
 * The dispatch is registered into the evaluator by {@link registerBuiltins}, called
 * where the `builtin` Values are created (`src/ir.ts`), so `expr.ts` needs no static
 * import of this module (avoids an import cycle) and loading this module has no effect.
 */

import { writtenDecimal } from "./decimal-reading.js";
import type { Diagnostic, Span } from "./diagnostics.js";
import type { Value } from "./expr.js";
import { asStr, nonFinite, setBuiltinDispatch, typeName } from "./expr.js";
import { type Dim, DIM_COUNT, dimSqrt, dimSum } from "./dimension.js";

type OnError = (d: Diagnostic, index?: number) => void;
type BuiltinFn = (args: Value[], onError: OnError, span?: Span) => Value;

/** A number result, carrying its proven dimension when it has one (`src/dimension.ts`). */
const num = (v: number, d?: Dim): Value => (d === undefined ? { t: "num", v } : { t: "num", v, d });
/** The proven dimension of an argument. */
const dimOf = (v: Value | undefined): Dim | undefined => (v?.t === "num" ? v.d : undefined);
/**
 * The one dimension every argument of `min`/`max` shares ({@link dimSum}); a fold, no allocation.
 * The proven arguments are joined first and the unproven ones after, so the order they are written
 * in never changes the verdict (`max(W/D, W, 100)` and `max(W/D, 100, W)` are both mixed).
 */
function dimOfAll(a: Value[]): Dim | undefined {
  let d: Dim | undefined;
  let bare = false;
  for (const v of a) {
    const k = dimOf(v);
    if (k === undefined) bare = true;
    else d = d === undefined ? k : dimSum(d, k);
  }
  return bare ? dimSum(d, undefined) : d;
}

/** Coerce one argument to a number, diagnosing a mismatch and yielding 0. */
function n(v: Value | undefined, onError: OnError, span?: Span, index?: number): number {
  if (v && v.t === "num") {
    if (Number.isFinite(v.v)) return v.v;
    nonFinite(onError, span);
    return 0;
  }
  onError(
    {
      severity: "error",
      message: `Expected a number but got ${v ? typeName(v) : "nothing"}`,
      code: "E_TYPE",
      span,
    },
    index,
  );
  return 0;
}

/** Enforce an exact arity; returns true when satisfied. */
function arity(name: string, args: Value[], want: number, onError: OnError, span?: Span): boolean {
  if (args.length === want) return true;
  onError({
    severity: "error",
    message: `"${name}" expects ${want} argument(s) but got ${args.length}`,
    code: "E_ARITY",
    span,
  });
  return false;
}

/** The frozen built-in map. Module-private and never mutated. */
const BUILTINS: ReadonlyMap<string, BuiltinFn> = new Map<string, BuiltinFn>([
  [
    "min",
    (a, e, s) => {
      if (a.length === 0) {
        e({ severity: "error", message: `"min" needs at least 1 argument`, code: "E_ARITY", span: s });
        return num(0);
      }
      // A loop, not `Math.min(...args)`: spreading up to MAX_RANGE (100,000) arguments
      // overflows the argument limit of some engines (JavaScriptCore caps at 65,536).
      let m = Infinity;
      for (let i = 0; i < a.length; i++) m = Math.min(m, n(a[i], e, s, i));
      return num(m, dimOfAll(a));
    },
  ],
  [
    "max",
    (a, e, s) => {
      if (a.length === 0) {
        e({ severity: "error", message: `"max" needs at least 1 argument`, code: "E_ARITY", span: s });
        return num(0);
      }
      let m = -Infinity;
      for (let i = 0; i < a.length; i++) m = Math.max(m, n(a[i], e, s, i));
      return num(m, dimOfAll(a));
    },
  ],
  ["abs", (a, e, s) => (arity("abs", a, 1, e, s) ? num(Math.abs(n(a[0], e, s)), dimOf(a[0])) : num(0))],
  [
    "sqrt",
    (a, e, s) => {
      if (!arity("sqrt", a, 1, e, s)) return num(0);
      const x = n(a[0], e, s);
      if (x < 0) {
        e({ severity: "error", message: `"sqrt" of a negative number`, code: "E_DOMAIN", span: s });
        return num(0);
      }
      return num(writtenDecimal(Math.sqrt(x)), dimSqrt(dimOf(a[0])));
    },
  ],
  ["floor", (a, e, s) => (arity("floor", a, 1, e, s) ? num(Math.floor(n(a[0], e, s)), dimOf(a[0])) : num(0))],
  ["ceil", (a, e, s) => (arity("ceil", a, 1, e, s) ? num(Math.ceil(n(a[0], e, s)), dimOf(a[0])) : num(0))],
  ["round", (a, e, s) => (arity("round", a, 1, e, s) ? num(Math.round(n(a[0], e, s)), dimOf(a[0])) : num(0))],
  [
    "len",
    (a, e, s) => {
      if (!arity("len", a, 1, e, s)) return num(0);
      const v = a[0]!;
      if (v.t === "arr") return num(v.v.length, DIM_COUNT);
      if (v.t === "str") return num(v.v.length, DIM_COUNT);
      e({
        severity: "error",
        message: `"len" expects an array or string but got ${typeName(v)}`,
        code: "E_TYPE",
        span: s,
      });
      return num(0);
    },
  ],
  ["str", (a, e, s) => (arity("str", a, 1, e, s) ? { t: "str", v: asStr(a[0]!) } : { t: "str", v: "" })],
]);

/** Names injected into the global scope as `builtin` Values (shadowable by user
 *  `let`s, since they live in a parent scope above the plan's globals). */
export const BUILTIN_NAMES: readonly string[] = [...BUILTINS.keys()];

/** Dispatch a built-in call by name. */
function dispatch(name: string, args: Value[], onError: OnError, span?: Span): Value {
  const fn = BUILTINS.get(name);
  if (!fn) {
    onError({ severity: "error", message: `Unknown built-in "${name}"`, code: "E_UNKNOWN_FN", span });
    return num(0);
  }
  return fn(args, onError, span);
}

/** Hand the dispatch to the evaluator. Idempotent and deterministic (it stores the same
 *  module-level function every time); called before any `builtin` Value is created. */
export function registerBuiltins(): void {
  setBuiltinDispatch(dispatch);
}
