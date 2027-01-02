/**
 * The global scope binds each name in BUILTIN_NAMES to a `builtin` value.
 * Its original name survives aliasing. Dispatch checks the arity and argument
 * types, reports errors and returns a safe default on failure.
 *
 * The dispatch is registered into the evaluator by {@link registerBuiltins}, called
 * where the `builtin` Values are created (`src/ir.ts`), so `expr.ts` needs no static
 * import of this module (avoids an import cycle) and loading this module has no effect.
 */

import { writtenDecimal } from "./decimal-reading.js";
import type { Diagnostic } from "./diagnostics.js";
import type { Expr, Value } from "./expr.js";
import {
  acceptsArity,
  asNum,
  asStr,
  chosen,
  hasLength,
  setBuiltinDispatch,
  typeName,
  typeSpan,
  variadic,
} from "./expr.js";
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
const unary = ["abs", "sqrt", "floor", "ceil", "round"] as const;
export const BUILTIN_NAMES: readonly string[] = ["min", "max", ...unary, "len", "str"];

/** Validate the call once, against the same arity used to suggest its name. */
function dispatch(
  name: string,
  args: Value[],
  onError: (d: Diagnostic) => void,
  call: Extract<Expr, { t: "call" }>,
): Value {
  const { span } = call;
  if (!acceptsArity(name, args.length)) {
    const message = variadic(name)
      ? `"${name}" needs at least 1 argument`
      : `"${name}" expects 1 argument(s) but got ${args.length}`;
    onError({ severity: "error", message, code: "E_ARITY", span });
    return num(0);
  }
  const first = args[0]!;
  if (name === "str") return { t: "str", v: asStr(first) };
  if (name === "len") {
    if (hasLength(first)) return num(chosen(first.v.length), DIM_COUNT);
    onError({
      severity: "error",
      message: `"len" expects an array or string but got ${typeName(first)}`,
      code: "E_TYPE",
      span: typeSpan(call.args[0], span),
    });
    return num(0);
  }
  if (variadic(name)) {
    const fold = Math[name];
    // A loop keeps even calls above the engine's argument limit safe.
    let m = name === "min" ? Infinity : -Infinity;
    for (let i = 0; i < args.length; i++) m = fold(m, asNum(args[i]!, onError, call.args[i], span));
    return num(m, dimOfAll(args));
  }
  const x = asNum(first, onError, call.args[0], span);
  if (name !== "sqrt") {
    const v = Math[name as (typeof unary)[number]](x);
    return num(name === "abs" ? v : chosen(v), dimOf(first));
  }
  if (x < 0) {
    onError({ severity: "error", message: '"sqrt" of a negative number', code: "E_DOMAIN", span });
    return num(0);
  }
  return num(writtenDecimal(Math.sqrt(x)), dimSqrt(dimOf(first)));
}

/** Hand the dispatch to the evaluator. Idempotent and deterministic (it stores the same
 *  module-level function every time); called before any `builtin` Value is created. */
export function registerBuiltins(): void {
  setBuiltinDispatch(dispatch);
}
