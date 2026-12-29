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
import type { Diagnostic } from "./diagnostics.js";
import type { Expr, Value } from "./expr.js";
import { acceptsArity, asNum, asStr, hasLength, setBuiltinDispatch, typeName, typeSpan, variadic } from "./expr.js";
import { type Dim, DIM_COUNT, dimSqrt, dimSum } from "./dimension.js";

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

/** Keep the declaration order for spelling ties. Only these Math methods are callable. */
const numeric = ["min", "max", "abs", "sqrt", "floor", "ceil", "round"] as const;
export const BUILTIN_NAMES: readonly string[] = [...numeric, "len", "str"];

/** Validate the call once, against the same arity used to suggest its name. */
function dispatch(
  name: string,
  args: Value[],
  onError: (d: Diagnostic) => void,
  call: Extract<Expr, { t: "call" }>,
): Value {
  const { span } = call;
  const fail = (code: string, message: string, at = span): Value => {
    onError({ severity: "error", message, code, span: at });
    return num(0);
  };
  if (!BUILTIN_NAMES.includes(name)) return fail("E_UNKNOWN_FN", `Unknown built-in "${name}"`);
  if (!acceptsArity(name, args.length)) {
    const message = variadic(name)
      ? `"${name}" needs at least 1 argument`
      : `"${name}" expects 1 argument(s) but got ${args.length}`;
    return fail("E_ARITY", message);
  }
  const first = args[0]!;
  if (name === "str") return { t: "str", v: asStr(first) };
  if (name === "len") {
    if (hasLength(first)) return num(first.v.length, DIM_COUNT);
    return fail("E_TYPE", `"len" expects an array or string but got ${typeName(first)}`, typeSpan(call.args[0], span));
  }
  const fn = Math[name as (typeof numeric)[number]];
  if (variadic(name)) {
    // A loop keeps even calls above the engine's argument limit safe.
    let m = name === "min" ? Infinity : -Infinity;
    for (let i = 0; i < args.length; i++) m = fn(m, asNum(args[i]!, onError, call.args[i], span));
    return num(m, dimOfAll(args));
  }
  const x = asNum(first, onError, call.args[0], span);
  if (name !== "sqrt") return num(fn(x), dimOf(first));
  if (x < 0) return fail("E_DOMAIN", '"sqrt" of a negative number');
  return num(writtenDecimal(fn(x)), dimSqrt(dimOf(first)));
}

/** Hand the dispatch to the evaluator. Idempotent and deterministic (it stores the same
 *  module-level function every time); called before any `builtin` Value is created. */
export function registerBuiltins(): void {
  setBuiltinDispatch(dispatch);
}
