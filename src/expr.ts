/**
 * Arithmetic expressions: a small Pratt parser + a pure evaluator.
 *
 * Expressions appear anywhere a number does (coordinates, sizes, widths,
 * thickness, offsets). They are parsed into an {@link Expr} AST and evaluated
 * during `resolve` against an {@link Env} of `let`/parameter bindings.
 *
 * It also owns the evaluation step meter (`MAX_EVAL_STEPS`, `chargeSteps`, `withStepMeter`) that
 * bounds every compile: one step per node evaluated, per binding copied, per item compared and per
 * character a string builds, each charged before the allocation it pays for.
 *
 * `ir.ts` stops the resolution at the crossing with one `E_STEP_LIMIT`.
 */

import type { Token, TokenType } from "./lexer.js";
import { describeToken as describe, lex } from "./lexer.js";
import { TOKEN_TEXT } from "./grammar/tokens.js";
import type { Diagnostic, Span } from "./diagnostics.js";
import { decimalOp, writtenDecimal } from "./decimal-reading.js";
import { type Dim, DIM_COUNT, DIM_LENGTH, dimProduct, dimSum, mayBe } from "./dimension.js";

/** Binary operators, by category (arithmetic, comparison, equality, logical). */
export type BinOp = "+" | "-" | "*" | "/" | "%" | "<" | ">" | "<=" | ">=" | "==" | "!=" | "&&" | "||";

export type Expr =
  /** `unit`: the literal was written with a unit (`4m`, `300mm`, `12ft`), so it is a length
   *  ({@link Dim}, AF10 step 2). Absent on a bare number, which may be anything. */
  | { t: "num"; value: number; unit?: true }
  | { t: "bool"; value: boolean }
  /** String template: literal segments interleaved with interpolated exprs. A
   *  plain string is a single literal part. */
  | { t: "str"; parts: (string | Expr)[]; span?: Span }
  | { t: "arr"; items: Expr[]; span?: Span }
  | { t: "ref"; name: string; span?: Span }
  | { t: "unary"; op: "-" | "+" | "!"; e: Expr; span?: Span }
  | { t: "bin"; op: BinOp; l: Expr; r: Expr; span?: Span }
  /** Half-open integer range `lo..hi` → `[lo, lo+1, …, hi-1]`. */
  | { t: "range"; lo: Expr; hi: Expr; span?: Span }
  /** `base[idx]` array indexing. */
  | { t: "index"; base: Expr; idx: Expr; span?: Span }
  /** `callee(args)` — user functions / built-ins. */
  | { t: "call"; callee: string; args: Expr[]; span?: Span }
  /** A function literal from `let f(params) = body`; evaluates to an `fn` Value
   *  closing over the defining scope. */
  | { t: "fnlit"; params: string[]; body: Expr; span?: Span }
  /** `if cond { then } else { else }` as an expression. */
  | { t: "if"; cond: Expr; then: Expr; else: Expr; span?: Span };

/**
 * A runtime value of the expression language. The language is pure and
 * expand-time: every value is computed during `resolve`, never at runtime.
 * Numbers stay unitless millimetres (no Length/Ratio/Angle — one unit).
 */
export type Value =
  /** `sq`/`sqOf`: set only on the value a binding times itself makes (`W*W`, AF10 step 2), on
   *  the one object that product allocates anyway: the binding's name and the value it read. A
   *  `let`, a parameter, a reference and a function's return carry the object unchanged; any
   *  other arithmetic makes a new one without them. Read by {@link squaredName} only.
   *
   *  `d`: the dimension the number is proven to have ({@link Dim}, `src/dimension.ts`), set on
   *  the same object and carried the same way; absent when nothing is proven. */
  | { t: "num"; v: number; sq?: string; sqOf?: Value; d?: Dim }
  | { t: "bool"; v: boolean }
  | { t: "str"; v: string }
  | { t: "arr"; v: Value[]; poisoned?: true }
  /** A user value-function captures its defining scope and source. Null names the entry file. */
  | { t: "fn"; params: string[]; body: Expr; closure: Env; file: string | null }
  /** A built-in function, dispatched by name through the frozen builtins map. */
  | { t: "builtin"; name: string };

export type Env = Map<string, Value>;

// Before RM9.635 each distinct alias absent from the defining scope enlarged the closure
// copied by every subsequent call. Keep that exact charge, including at MAX_EVAL_STEPS,
// without making the alias visible to the function. The charged let owns the set entry.
const aliasSlots = new WeakMap<Value, Set<string>>();

export function noteAliasSlot(fn: Extract<Value, { t: "fn" }>, name: string): void {
  if (fn.closure.has(name)) return;
  const slots = aliasSlots.get(fn);
  if (slots) slots.add(name);
  else aliasSlots.set(fn, new Set([name]));
}

/**
 * Where a name an {@link Env} does NOT bind is looked up before it is reported unknown: an
 * imported component's body falls back to its own module's plan-level `let`s (`ir.ts`,
 * `moduleFallback`). Held beside the map, never in it, so every name the env binds — a
 * parameter, a local, a root plan `let`, a built-in — wins, and a lookup that succeeds
 * without it evaluates, copies and charges exactly what it did before it existed: only a
 * lookup that would otherwise be `E_UNKNOWN_REF` / `E_UNKNOWN_FN` ever consults it.
 */
export type EnvFallback = ((name: string) => Value | undefined) & {
  /** The same answer WITHOUT running the module: undefined until some lookup has run it. For
   *  {@link squaredName}, which must never be the first to look into a module. */
  peek?: (name: string) => Value | undefined;
};
const fallbacks = new WeakMap<Env, EnvFallback>();

/** Give `env` a {@link EnvFallback} (an env snapshot of a scope that has one). */
export function setEnvFallback(env: Env, fallback: EnvFallback): void {
  fallbacks.set(env, fallback);
}

/** `env`'s binding of `name`, else its fallback's, else undefined. */
function lookup(env: Env, name: string): Value | undefined {
  return env.get(name) ?? fallbacks.get(env)?.(name);
}

/**
 * The binding `e` multiplies by itself, when the length `e` is one (`W_AREA_AS_LENGTH`, AF10 step
 * 2): `e` is `X*X` with `X` bound to a number, or a name bound to a value such a product made
 * (its `sq`) whose `X` is, here, still the binding it read (its `sqOf`). So a name the square was
 * made under but that means something else here, a function's parameter at its call site
 * (`let S = sq(W)`) or an outer `W` a component's parameter `W` shadows, is never named: the
 * square is not reported. Nor is a binding PROVEN to be no length (a ratio, an area): that is the
 * dimension check's to judge, by what the product is proven to be. A bare number, a length and
 * what counts (a loop's `i`, which may be millimetres) are named, as before.
 * Reads `env` only, never evaluates, charges nothing: a map read, a read of a module fallback
 * the element's own evaluation of `e` already ran (it found `e`'s name there), or a peek at a
 * module's bindings that runs nothing (`EnvFallback.peek`).
 */
export function squaredName(e: Expr, env: Env): string | undefined {
  let name: string;
  let x: Value | undefined;
  if (e.t === "bin") {
    if (e.op !== "*" || e.l.t !== "ref" || e.r.t !== "ref" || e.l.name !== e.r.name) return undefined;
    name = e.l.name;
    x = lookup(env, name);
    if (x === POISON) return undefined;
  } else {
    if (e.t !== "ref") return undefined;
    const v = lookup(env, e.name);
    if (v === undefined || v.t !== "num" || v.sq === undefined) return undefined;
    name = v.sq;
    // The squared name is read as the length reads it: the env first, so an own binding (a
    // parameter, a root `let`) that shadows a module's name is the one compared; else the module's,
    // by a peek that never runs a module nobody read (a square made in a body from a module name,
    // `let A = W*W` in an imported component, has already read it).
    x = env.get(name) ?? fallbacks.get(env)?.peek?.(name);
    if (x !== v.sqOf) return undefined;
  }
  return x !== undefined && x.t === "num" && x !== BUDGET_SUBSTITUTE && (x.d === undefined || mayBe(x.d, 1))
    ? name
    : undefined;
}

/** The source span of an expression, when it carries one (for diagnostics). */
export function exprSpan(e: Expr): Span | undefined {
  return "span" in e ? e.span : undefined;
}

// Numeric and boolean literals have no public span. A unary or index node
// exposes just its operator. Keep the full operand beside the tree for E_TYPE.
const operandSpans = new WeakMap<Expr, Span>();
function operand(e: Expr, first: Token, last = first): Expr {
  operandSpans.set(e, { start: first.start, end: last.end });
  return e;
}

/** Prefer the operand, falling back to the enclosing operation for a synthetic node. */
export function typeSpan(e: Expr | undefined, enclosing?: Span): Span | undefined {
  return e && (operandSpans.get(e) ?? exprSpan(e) ?? enclosing);
}

/** Human-readable type name for diagnostics. */
export function typeName(v: Value): string {
  return VALUE_TYPES[v.t];
}

const VALUE_TYPES = {
  num: "number",
  bool: "boolean",
  str: "string",
  arr: "array",
  fn: "function",
  builtin: "function",
};

/** The one diagnostic for a number that left the finite range (overflow to ±Infinity or a
 *  NaN). The number domain is CLOSED: every producer substitutes 0 beside this diagnostic, so
 *  no non-finite value ever reaches geometry, an index or a printed label. */
export function nonFinite(onError: (d: Diagnostic) => void, span?: Span, what = "Number"): void {
  onError({
    severity: "error",
    message: `${what} is not finite (the result overflows the number range)`,
    code: "E_NON_FINITE",
    span,
  });
}

/** The string or number an expression spells out; `undefined` for one that must be evaluated. */
export const literalOf = (e: Expr): string | number | undefined =>
  e.t === "num" ? e.value : e.t === "str" && e.parts.every((p) => typeof p === "string") ? e.parts.join("") : undefined;

/** What an evaluation refused by the stack budget yields: the number 0, but a distinct object so
 *  a consumer that wanted another type (an `if` condition, an indexed array, a `for` iterable)
 *  stays silent instead of adding a spurious type error beside the budget's own diagnostic. */
export const BUDGET_SUBSTITUTE: Value = { t: "num", v: 0 };

/**
 * The error value (TypeScript's error type, AF3): what an expression evaluates to once its own
 * evaluation has been diagnosed (an unknown name or function, a type mismatch, a division by
 * zero, a bad index, a refused datum, a non-finite result). It reads as the number 0, but it is a
 * distinct object and it PROPAGATES: an operator, an `if`, an index or a built-in fed one yields
 * it again without a diagnostic of its own, so the one report of the root cause is the only one.
 * The resolver drops an element that reads it (`ir.ts`), with every follow-on diagnostic of that
 * element, rather than drawing it from a garbage 0. Only a plan that already has an error ever
 * holds one.
 */
export const POISON: Value = { t: "num", v: 0 };

// Equality can stop at a length or first-item mismatch. Remember failed descendants
// as each literal is evaluated, without walking shared arrays or losing usable siblings.
const containsError = (v: Value) => v === POISON || (v.t === "arr" && v.poisoned);

/** A value `asBool` refuses (the error value included): the truth it stood for is unknown. */
const notBool = (v: Value): boolean => v.t !== "bool" && v !== BUDGET_SUBSTITUTE;

function typeMismatch(expected: "number" | "boolean", v: Value, span?: Span): Diagnostic {
  return { severity: "error", message: `Expected a ${expected} but got ${typeName(v)}`, code: "E_TYPE", span };
}

/** Coerce a Value to a number, diagnosing a mismatch and yielding 0. A non-finite number
 *  is refused here too (defence in depth: producers already yield 0 beside their own
 *  `E_NON_FINITE`, so this fires only for a value that bypassed them). */
export function asNum(v: Value, onError: (d: Diagnostic) => void, e?: Expr, span?: Span): number {
  if (v.t === "num") {
    if (Number.isFinite(v.v)) return v.v;
    nonFinite(onError, typeSpan(e, span));
    return 0;
  }
  onError(typeMismatch("number", v, typeSpan(e, span)));
  return 0;
}

/** Coerce a Value to a boolean, diagnosing a mismatch and yielding false. */
export function asBool(v: Value, onError: (d: Diagnostic) => void, e?: Expr, span?: Span): boolean {
  if (v.t === "bool") return v.v;
  // The stack budget's stand-in is not the user's mistake: it was already diagnosed.
  if (v === BUDGET_SUBSTITUTE || v === POISON) return false;
  onError(typeMismatch("boolean", v, typeSpan(e, span)));
  return false;
}

/** Coerce a Value to a string for interpolation/labels. Numbers/bools stringify
 *  deterministically; arrays render as `[a, b]`. Never errors. */
export function asStr(v: Value): string {
  // Printing an array builds a new string: its length is measured and charged to the step
  // budget (`MAX_EVAL_STEPS`) BEFORE it is built, so an array of large strings cannot
  // allocate past the budget (1,100 references to a 1 Mi-character string threw
  // `RangeError: Invalid string length`). A string, number or boolean allocates nothing
  // new of any size.
  if (v.t !== "arr") return printScalar(v);
  chargeSteps(printedLength(v.v));
  return printValue(v.v);
}

/** Only scalars reach this point, including references inside an interpolated array. */
function printScalar(v: Exclude<Value, { t: "arr" }>): string {
  // Scaling by 1000 can turn even a safe integer into a fraction on the way back.
  if (v.t === "num") return Number.isInteger(v.v) ? plainDigits(v.v) : fmt3(v.v);
  if (v.t === "str") return v.v;
  return v.t === "bool" ? String(v.v) : "<function>";
}

/**
 * The string {@link asStr} returns, with no charge (the caller has charged its length):
 * `[a, b]`, recursively. Walked with an explicit stack, never the JS one: an array nested
 * 10,000 deep (`a = [a, 2]` in a loop) overflowed the call stack and threw `RangeError:
 * Maximum call stack size exceeded` out of `compile()`. Depth costs nothing here but its
 * items, which {@link printedLength} has already charged.
 */
function printValue(items: Value[]): string {
  const out: string[] = ["["];
  const stack: { items: Value[]; i: number }[] = [{ items, i: 0 }];
  while (stack.length > 0) {
    const top = stack[stack.length - 1]!;
    if (top.i >= top.items.length) {
      out.push("]");
      stack.pop();
      continue;
    }
    if (top.i > 0) out.push(", ");
    const x = top.items[top.i++]!;
    if (x.t === "arr") {
      out.push("[");
      stack.push({ items: x.v, i: 0 });
    } else out.push(printScalar(x));
  }
  return out.join("");
}

/**
 * The length {@link printValue} will return, measured without building it, with the same
 * explicit stack. Each array item walked is a step, so an array nested in itself many times
 * over (whose printed form doubles per level) is stopped by the walk before any length is
 * summed.
 */
function printedLength(values: Value[]): number {
  let n = 0;
  const stack: Value[][] = [values];
  while (stack.length > 0) {
    const items = stack.pop()!;
    chargeSteps(items.length);
    n += 2 * Math.max(1, items.length); // brackets plus a two-character separator between items
    for (const x of items) {
      if (x.t === "arr") stack.push(x.v);
      else n += printScalar(x).length;
    }
  }
  return n;
}

/** Deterministic number → string (trim to 3 dp, non-finite → "0"). */
import { fmt3, outOfRangeDiagnostic, plainDigits } from "./num-format.js";

/** Minimal token-stream the expression parser needs (satisfied by ParseCtx). */
export interface ExprTokens {
  peek(o?: number): Token;
  next(): Token;
  fail(msg: string, t?: Token): never;
  /** {@link fail} with what the grammar would have read at `at.t` (AF4, `Diagnostic.expected`).
   *  Optional: without it, {@link failWith} falls back to `fail`. */
  failExpected?(msg: string, expected: readonly string[], at?: { t?: Token }): never;
  /** Told where each expression the parser reads stops, and whether `%` would have continued it
   *  (AF4: an error there lists the operators, {@link exprContinuations}). Optional. */
  exprEnd?(noModulo: boolean): void;
  /** Recovery hook: is `value` a keyword that begins a plan/body statement?
   *  Lets the atom parser refuse to swallow the next statement's keyword as a
   *  bare reference when a previous statement is incomplete. */
  isStatementStart?(value: string): boolean;
  /** Record a NON-fatal catalogued error and carry on (a literal the lexer replaced by 0
   *  inside a `"{…}"` interpolation). Absent, such an error falls back to {@link fail}. */
  report?(code: string, message: string, span: Span): void;
}

// Binary-operator precedence, lowest binds loosest. Range (`..`) sits between
// comparison and additive and is handled specially (it builds a `range` node).
const BIN_PREC = {
  or: 1,
  and: 2,
  eq: 3,
  ne: 3,
  lt: 4,
  gt: 4,
  le: 4,
  ge: 4,
  plus: 6,
  minus: 6,
  star: 7,
  slash: 7,
  percent: 7,
} satisfies Partial<Record<TokenType, number>>;
const RANGE_PREC = 5;

/**
 * How an expression is parsed in one particular slot.
 *
 * `noModulo` exists for the one slot where `%` is a SUFFIX rather than an operator:
 * an opening's `on <wall> at <pos>`, where `40%` means "40 per cent of the wall run".
 * The lexer emits `40%` as `number` + `percent`, so without this the shared Pratt
 * parser would read the suffix as a modulo and go looking for a right operand (in
 * `door on w1 at 40% width 900`, it finds the keyword `width` and takes it as a bare
 * reference). The rule the flag states is one line: **inside an attachment position,
 * `%` always terminates the expression.** Modulo is still reachable there inside
 * parentheses — a parenthesised sub-expression is parsed by a fresh {@link parseExpr}
 * with no options, and a `%` inside brackets cannot be the terminator anyway.
 */
export interface ParseExprOpts {
  /** Treat `%` as a terminator rather than the modulo operator (see above). */
  noModulo?: boolean;
}

/**
 * The deepest nesting the parser accepts, for statement blocks (`for`/`if`/`zone`/…) and for
 * expressions alike. Both are recursive descents (and the expander and evaluator recurse over
 * the result), and a few thousand levels overflow the JS stack — a `RangeError` thrown out of
 * `compile()`. This limit is ~6x below the lowest depth that overflowed when measured (about
 * 1,560 levels) and far above any real plan (a handful), so it refuses only pathological
 * input — with an `E_PARSE` diagnostic, never a throw. One limit serves blocks, parentheses and
 * tree height, so it also caps a flat chain `a + b + …` at 257 terms (a chain is
 * left-deep, one binary node per `+`, and the evaluator recurses down it); a longer sum is
 * written with `for` and an accumulator instead.
 */
export const MAX_NEST_DEPTH = 256;

/** Parser recursion depth of the expression being read (parens, arrays, calls, `if`,
 *  indexes, unary chains). Module state is safe: parsing is synchronous, and every increment
 *  is undone in a `finally`. */
let exprDepth = 0;
/** AST height of each built node. Parentheses build no node, so {@link exprDepth} bounds
 *  them; this bounds the height of the TREE (a flat `1+1+…+1` is left-deep), which is what
 *  the evaluator and every AST walker recurse over. */
const heights = new WeakMap<object, number>();

const tooDeep = (ts: ExprTokens): never => ts.fail(`Expression is nested too deeply (limit ${MAX_NEST_DEPTH})`);

/** Register a freshly built node's height; refuse it once the tree gets too tall. */
function sealed<T extends Expr>(ts: ExprTokens, e: T, kids: readonly (Expr | undefined)[]): T {
  let h = 0;
  for (const k of kids) h = Math.max(h, (k && heights.get(k)) || 0);
  if (++h > MAX_NEST_DEPTH) tooDeep(ts);
  heights.set(e, h);
  return e;
}

/**
 * The binary expressions written in parentheses as a whole, `(a + b)`. Beside the tree and not in it, as
 * `heights` is, so no fact, digest or JSON of the tree changes. Only `fmt` reads it
 * (`src/statement-print.ts`), to keep a size's parentheses where the author wrote them (RM9.594).
 */
const bracketed = new WeakSet<Expr>();
/** Was `e` written in parentheses as a whole? False for a node no source wrote. */
export const wasBracketed = (e: Expr): boolean => bracketed.has(e);

/** Parse an expression (Pratt / precedence-climbing). */
export function parseExpr(ts: ExprTokens, opts?: ParseExprOpts): Expr {
  if (exprDepth >= MAX_NEST_DEPTH) tooDeep(ts);
  exprDepth++;
  try {
    const e = parseBin(ts, 1, opts);
    ts.exprEnd?.(opts?.noModulo === true);
    return e;
  } finally {
    exprDepth--;
  }
}

function parseBin(ts: ExprTokens, minPrec: number, opts?: ParseExprOpts): Expr {
  // Where this whole sub-expression begins, taken from the TOKEN stream rather than
  // from the parsed left operand. It used to be `spanOf(left)`, and a `num` (or `bool`)
  // atom carries no span at all — so every `bin`/`range` node whose left operand is a
  // literal was built with `span: undefined`, and every diagnostic the evaluator raises
  // from one (`E_DIV_ZERO`, `E_TYPE`, `E_INDEX`) came back UNLOCATABLE: a real code, a
  // real message, and nothing for an editor or `arch fix` to point at. `1200 / 0` in a
  // width had the same hole as one in an attachment position. Spanning from the first
  // token to the last also makes the span the WHOLE expression rather than just its
  // left half, which is what a reader expects a "Division by zero" to underline.
  const startTok = ts.peek();
  const spanTo = (): Span => ({ start: startTok.start, end: ts.peek(-1).end });
  let left = parseUnary(ts);
  for (;;) {
    const t = ts.peek();
    if (t.type === "dotdot") {
      if (RANGE_PREC < minPrec) break;
      ts.next();
      const right = parseBin(ts, RANGE_PREC + 1, opts);
      left = sealed(ts, { t: "range", lo: left, hi: right, span: spanTo() } as Expr, [left, right]);
      continue;
    }
    if (t.type === "percent" && opts?.noModulo) break;
    // The same token spellings guide both operand diagnostics and evaluation.
    const key = t.type as keyof typeof BIN_PREC;
    const prec = BIN_PREC[key];
    if (prec === undefined || prec < minPrec) break;
    ts.next();
    const right = parseBin(ts, prec + 1, opts);
    left = sealed(ts, { t: "bin", op: TOKEN_TEXT[key], l: left, r: right, span: spanTo() } as Expr, [left, right]);
  }
  return left;
}

function parseUnary(ts: ExprTokens): Expr {
  const t = ts.peek();
  if (t.type === "minus" || t.type === "plus" || t.type === "bang") {
    ts.next();
    const op = TOKEN_TEXT[t.type];
    if (exprDepth >= MAX_NEST_DEPTH) tooDeep(ts);
    exprDepth++;
    try {
      const e = parseUnary(ts);
      const unary = sealed(ts, { t: "unary", op, e, span: { start: t.start, end: t.end } } as Expr, [e]);
      return operand(unary, t, ts.peek(-1));
    } finally {
      exprDepth--;
    }
  }
  return parsePostfix(ts, t);
}

/** An atom followed by zero or more `[index]` postfixes. */
function parsePostfix(ts: ExprTokens, first: Token): Expr {
  let e = parseAtom(ts);
  for (;;) {
    const t = ts.peek();
    if (t.type !== "lbracket") break;
    ts.next();
    const idx = parseExpr(ts);
    const close = ts.peek();
    if (close.type !== "rbracket")
      failWith(ts, `Expected "]" but found ${describe(close)}`, close, [TOKEN_TEXT.rbracket]);
    ts.next();
    e = sealed(ts, { t: "index", base: e, idx, span: { start: t.start, end: close.end } } as Expr, [e, idx]);
    operand(e, first, close);
  }
  return e;
}

function eatType(ts: ExprTokens, type: TokenType): Token {
  const t = ts.peek();
  if (t.type !== type) failWith(ts, `Expected ${type} but found ${describe(t)}`, t, [TOKEN_TEXT[type]]);
  return ts.next();
}

// Preserve spelling for source edits without adding fields to the public AST.
// A generated literal has no entry. The common integer spelling needs none.
const spellings = new WeakMap<Expr, string>();
export const numberSpelling = (e: Expr): string | undefined => spellings.get(e);

export function numberAtom(value: number, text: string): Expr & { t: "num" } {
  const e: Expr = /[a-z]/.test(text) ? { t: "num", value, unit: true } : { t: "num", value };
  if (text !== String(value)) spellings.set(e, text);
  return e;
}

function parseAtom(ts: ExprTokens): Expr {
  const t = ts.peek();
  if (t.type === "number") {
    ts.next();
    return operand(numberAtom(t.num!, t.value), t);
  }
  if (t.type === "string") {
    ts.next();
    return parseTemplate(t, ts);
  }
  if (t.type === "lbracket") {
    ts.next();
    const items: Expr[] = [];
    while (ts.peek().type !== "rbracket" && ts.peek().type !== "eof") {
      items.push(parseExpr(ts));
      if (ts.peek().type === "comma") ts.next();
      else break;
    }
    const close = ts.peek();
    if (close.type !== "rbracket")
      failWith(ts, `Expected "]" or "," in array but found ${describe(close)}`, close, [
        TOKEN_TEXT.rbracket,
        TOKEN_TEXT.comma,
      ]);
    ts.next();
    return sealed(ts, { t: "arr", items, span: { start: t.start, end: close.end } } as Expr, items);
  }
  if (t.type === "ident") {
    if (isBooleanLiteral(t.value)) {
      ts.next();
      return operand({ t: "bool", value: t.value === "true" }, t);
    }
    if (t.value === "if") return parseIfExpr(ts);
    // A name immediately followed by "(" is a function/built-in call.
    if (ts.peek(1).type === "lparen") {
      ts.next(); // name
      ts.next(); // (
      const args: Expr[] = [];
      while (ts.peek().type !== "rparen" && ts.peek().type !== "eof") {
        args.push(parseExpr(ts));
        if (ts.peek().type === "comma") ts.next();
        else break;
      }
      const close = ts.peek();
      if (close.type !== "rparen")
        failWith(ts, `Expected ")" or "," in call but found ${describe(close)}`, close, [
          TOKEN_TEXT.rparen,
          TOKEN_TEXT.comma,
        ]);
      ts.next();
      return sealed(ts, { t: "call", callee: t.value, args, span: { start: t.start, end: close.end } } as Expr, args);
    }
    // Recovery guard: a statement-start keyword that begins a new line is almost
    // certainly the next statement (the current one is incomplete) — refuse to
    // swallow it as a bare reference so the parser can resynchronize on it. A
    // same-line keyword-named binding (`let grid = 5; … grid x grid`) still works.
    if (ts.isStatementStart?.(t.value)) {
      const prev = ts.peek(-1);
      if (!prev || prev.line < t.line) failWith(ts, `Expected a value but found "${t.value}"`, t, valueStart());
    }
    ts.next();
    return { t: "ref", name: t.value, span: { start: t.start, end: t.end } };
  }
  if (t.type === "lparen") {
    ts.next();
    const e = parseExpr(ts);
    const close = ts.peek();
    if (close.type !== "rparen") failWith(ts, `Expected ")" but found ${describe(close)}`, close, [TOKEN_TEXT.rparen]);
    ts.next();
    if (e.t === "bin") bracketed.add(e);
    return e;
  }
  return failWith(ts, `Expected a value but found ${describe(t)}`, t, valueStart());
}

/** {@link ExprTokens.failExpected} where the stream has it, else {@link ExprTokens.fail} (AF4). */
function failWith(ts: ExprTokens, msg: string, t: Token, expected: readonly string[]): never {
  return ts.failExpected ? ts.failExpected(msg, expected, { t }) : ts.fail(msg, t);
}

/**
 * The tokens that continue an expression that has stopped (AF4): an index `[`, every binary
 * operator of {@link BIN_PREC} (but `%` where it is a suffix, {@link ParseExprOpts.noModulo}) and
 * the range `..`, as `TOKEN_TEXT` writes them. A parse error just after an expression lists them.
 */
export function exprContinuations(modulo: boolean): string[] {
  const ops = (Object.keys(BIN_PREC) as TokenType[]).filter((k) => modulo || k !== "percent");
  return [TOKEN_TEXT.lbracket, ...ops.map((k) => TOKEN_TEXT[k]), TOKEN_TEXT.dotdot];
}

/** The tokens a value can start with (AF4): `parseAtom`'s, and `parseUnary`'s signs. */
const valueStart = (): string[] =>
  (["number", "string", "ident", "lparen", "lbracket", "minus", "plus", "bang"] as const).map((k) => TOKEN_TEXT[k]);

/** `if cond { thenExpr } else { elseExpr }` as an expression (else required). */
function parseIfExpr(ts: ExprTokens): Expr {
  const kw = ts.next(); // "if"
  const cond = parseExpr(ts);
  eatType(ts, "lcurly");
  const then = parseExpr(ts);
  eatType(ts, "rcurly");
  const elseKw = ts.peek();
  if (!(elseKw.type === "ident" && elseKw.value === "else")) {
    failWith(ts, `Expected "else" in if-expression but found ${describe(elseKw)}`, elseKw, ["else"]);
  }
  ts.next();
  eatType(ts, "lcurly");
  const els = parseExpr(ts);
  const close = eatType(ts, "rcurly");
  return sealed(ts, { t: "if", cond, then, else: els, span: { start: kw.start, end: close.end } } as Expr, [
    cond,
    then,
    els,
  ]);
}

/** Parse a string's raw inner source into a template: literal segments split on
 *  unescaped `{…}` interpolations. Literal braces are `\{` / `\}`. */
function parseTemplate(token: Token, outer: ExprTokens): Expr {
  const raw = token.raw ?? "";
  const baseOffset = token.start + 1;
  const failAt = (message: string, start: number, end = start + 1) => outer.fail(message, { ...token, start, end });
  const parts: (string | Expr)[] = [];
  let lit = "";
  let i = 0;
  while (i < raw.length) {
    const c = raw[i];
    if (c === "\\") {
      const n = raw[i + 1] ?? "";
      lit += n === "n" ? "\n" : n;
      i += 2;
      continue;
    }
    if (c === "{") {
      let j = i + 1;
      let depth = 1;
      while (j < raw.length) {
        const d = raw[j];
        if (d === "{") depth++;
        else if (d === "}") {
          depth--;
          if (depth === 0) break;
        }
        j++;
      }
      if (depth !== 0) failAt('Unterminated "{" interpolation in string', baseOffset + i);
      if (lit) {
        parts.push(lit);
        lit = "";
      }
      const shift = baseOffset + i + 1;
      const lr = lex(raw.slice(i + 1, j), true);
      // A lexical error with its own code (`E_NON_FINITE`, the literal already replaced by 0)
      // is reported like it is outside a string, at its span in the original source; any other
      // lexical error is fatal for the string.
      let hard: (typeof lr.errors)[number] | undefined;
      for (const err of lr.errors) {
        const { code, message, span } = err;
        if (code === undefined || !outer.report) hard ??= err;
        else outer.report(code, message, { start: span.start + shift, end: span.end + shift });
      }
      // A string holding both a coded and an uncoded error reports both.
      if (hard) failAt(hard.message, shift + hard.span.start, shift + hard.span.end);
      const its = tokensOver(lr.tokens, shift, outer);
      const ex = parseExpr(its);
      const next = its.peek();
      if (next.type !== "eof") outer.fail(`Unexpected ${describe(next)} in interpolation`, next);
      parts.push(ex);
      i = j + 1;
      continue;
    }
    if (c === "}") failAt('Unexpected "}" in string (use \\} for a literal brace)', baseOffset + i);
    lit += c;
    i++;
  }
  if (lit || parts.length === 0) parts.push(lit);
  return sealed(
    outer,
    { t: "str", parts, span: { start: token.start, end: token.end } } as Expr,
    parts.map((p) => (typeof p === "string" ? undefined : p)),
  );
}

/** An {@link ExprTokens} over a fixed token array (for interpolation sub-parses),
 *  shifting spans back into the original source and delegating `fail` outward. */
function tokensOver(toks: Token[], shift: number, outer: ExprTokens): ExprTokens {
  let pos = 0;
  // A lexed token list always ends with EOF, so the clamped index is present.
  const shifted = (i: number): Token => {
    const t = toks[Math.min(i, toks.length - 1)]!;
    // The fragment ends just before the closing brace. Point a missing operand at that brace.
    return { ...t, start: t.start + shift, end: t.end + shift + (t.type === "eof" ? 1 : 0) };
  };
  return {
    peek: (o = 0) => shifted(pos + o),
    next: () => shifted(pos++),
    fail: (msg, t = shifted(pos)) => outer.fail(msg, t),
    failExpected: outer.failExpected,
    report: outer.report,
  };
}

const NUM0: Value = { t: "num", v: 0 };
/** Safety cap on the length of a generated range (deterministic guard). */
const MAX_RANGE = 100_000;
/** Safety cap on function-call nesting (guards against runaway recursion). */
const MAX_CALL_DEPTH = 512;
/**
 * The stack budget shared by the evaluator and the expander (`ir.ts` `expandScope`).
 *
 * Both recurse over user structure (expression trees and user calls; blocks and component
 * instances), and the two nest INSIDE each other — a component body is a stack of blocks, each
 * evaluating expressions — so a bound on either alone leaves their product free to overflow the
 * JS stack. One counter measures the whole stack in "units": a nested evaluation costs
 * {@link EVAL_UNITS}, a nested expansion frame {@link EXPAND_UNITS}. Crossing
 * {@link MAX_STACK_UNITS} is a diagnostic (reported once per crossing), never a throw.
 *
 * ## How the budget was decided
 *
 * Overflow capacity was MEASURED with the budget switched off, cold (a fresh process, Worker or
 * page per probe — the first compile after load is the worst case, frames being bigger before
 * the JIT optimises), by bisecting the size of the worst shapes: a recursive function whose body
 * wraps the recursive call in 3-250 nested `abs(` (call-heavy) or `1+(` (cheap) levels, and a
 * component recursion whose body holds 60-250 nested `if`/`for` blocks. Capacity is the deepest
 * counter value an accepted probe reached (an expansion frame counted as 1):
 *
 * | host (cold)                        | call-heavy eval | cheap eval | expansion frames |
 * | ---------------------------------- | --------------- | ---------- | ---------------- |
 * | Node main thread (dist/)           | 1,266           | 1,518      | 1,009            |
 * | Node worker_threads (default)      | 4,542           | 5,550      | 4,537            |
 * | Chromium Web Worker                | 510             | 738        | 505              |
 * | Firefox Web Worker                 | 1,714           | 1,518      | 1,261            |
 * | WebKit Web Worker                  | 11,346          | 12,450     | 8,317            |
 *
 * (The minimum of each column, lowest host first: Chromium's Worker stack is the binding one.
 * Evaluation and expansion capacities agree within a few percent, which is why a frame is 1
 * unit.) The rule: budget = floor(min capacity / 1.5) = floor(505 / 1.5) = 336, with
 * {@link EXPAND_RESERVE} (200) of it kept free for the expressions evaluated inside a frame. The
 * outcome therefore does not depend on the host, and every host keeps at least 1.5x headroom
 * over its own worst measured shape. The exact figures move with engine versions; the rule is
 * the thing to re-run (`MAX_CALL_DEPTH` and the parser's nesting limit are separate, structural
 * bounds).
 *
 * ## What it costs
 *
 * Accepted depths under the 336 budget: `n + sum(n - 1)` (3 nested evaluations per call) about
 * 110 calls; `f(n - 1)` in `if n < 1 { 0 } else { f(n - 1) }` (2 per call) about 165; a
 * component recursing through `k` nested blocks per level about 136 / (k + 1) levels (`k = 3`:
 * 34 levels; no blocks: all 64 allowed by `MAX_DEPTH`). Without the budget the call cap alone
 * accepted 512 and the component cap 64, but both overflow the stack on the shapes above, so
 * that acceptance was not real. Module state is safe: both walks are synchronous and every
 * increment is undone in a `finally`.
 */
export const EVAL_UNITS = 1;
export const EXPAND_UNITS = 1;
export const MAX_STACK_UNITS = 336;
/** Units an expansion frame leaves free for the expressions evaluated inside it, so a plan
 *  too deep to expand is refused by `E_RECURSION` rather than by a cascade of evaluation errors. */
export const EXPAND_RESERVE = 200;
let stackUse = 0;
let reported = { eval: false, expand: false };

/** Reserve `units` of the stack budget; false (nothing reserved) when it would be exceeded. */
export function enterStack(units: number, reserve = 0): boolean {
  if (stackUse + units + reserve > MAX_STACK_UNITS) return false;
  stackUse += units;
  return true;
}
/** Release what {@link enterStack} reserved. */
export function leaveStack(units: number): void {
  stackUse -= units;
  if (stackUse === 0) reported = { eval: false, expand: false };
}
/** True exactly once per crossing of the budget, per kind (the flag resets when the stack empties). */
export function resetOverflowReports(): void {
  reported = { eval: false, expand: false };
}
/** True when only the outermost expansion frame is active (so a statement of the plan body
 *  starts a fresh crossing, and each independent fault is reported on its own). */
export function atStackRoot(): boolean {
  return stackUse === EXPAND_UNITS;
}
export function firstOverflow(kind: "eval" | "expand"): boolean {
  if (reported[kind]) return false;
  reported[kind] = true;
  return true;
}

/**
 * The evaluation-step budget: ONE deterministic counter across a whole resolution (every
 * storey, component instance, import, function call and loop iteration), so a plan that
 * creates nothing can still not run without bound. `E_ELEMENT_LIMIT` bounds what a plan
 * creates, `E_WHILE_LIMIT` one loop and the stack budget nesting; nested loops, recursion
 * that branches and string doubling multiply inside all three.
 *
 * ## The unit
 *
 * One step is one unit of evaluator work whose cost is bounded by a constant, charged where
 * the work is done, so the time to reach the budget is bounded whatever shape spends it:
 *
 * - an expression node evaluated (every {@link evalExpr} entry, which is every call too);
 * - a statement executed and a `for`/`while` iteration started (`ir.ts` `expandScope`);
 * - a value produced or walked: a range item, a character a string template appends, an
 *   array item `str()`/interpolation prints or `==` compares, a character two strings of
 *   one length compare;
 * - a binding copied: a scope snapshot (`ir.ts` `Scope.flatten`) and a call's closure copy
 *   cost one step per binding, because both copy the whole visible environment;
 * - a cell of a "did you mean" hint's edit distance, and a diagnostic raised during
 *   evaluation ({@link DIAGNOSTIC_STEPS}).
 *
 * Whatever builds a string is charged BEFORE it builds it (`asStr` measures an array's printed
 * length first; a template charges each part before appending it), so no surface can allocate
 * a string past the budget. The walks over a value (`printedLength`, `printValue`, `valueEq`)
 * use an explicit stack, so an array nested 100,000 deep costs its items, never the JS stack.
 *
 * Counting nodes alone was not enough: a statement in a scope with many bindings, a closure
 * copy per call and a doubling string cost work proportional to a size, and each would
 * otherwise spend seconds on a handful of steps (the doubling string threw
 * `RangeError: Invalid string length` out of `compile()`).
 *
 * ## The bound
 *
 * {@link MAX_EVAL_STEPS} was set by measurement (`test/step-budget.test.ts` pins both
 * margins). Over the corpus (examples with `lib`, test fixtures, the recovery corpus, eval
 * goldens, faults and fidelity plans, every `arch` fence of the docs) the median plan spends
 * 80 steps and the largest that compiles 5,294 (`hillside-villa`): the bound is 944 times
 * that. The catalogue's demonstrations of the other caps spend more by construction (a `while` at its
 * 10,000 iterations 260,090, a range at its 100,000 items 200,078) and still reach their own
 * cap first, 19 times under it. The bound is not set
 * higher because time to reach it is linear in it: on Node 24 M.2's nested loops reach it in
 * about 1 s cold (a loop iteration is about 2 µs and 14 steps), three nested capped `while`s
 * in 0.7 s, recursion that branches in 0.3 s.
 *
 * Past it the resolution stops (`E_STEP_LIMIT`, reported once, at the statement that
 * crossed it). The crossing unwinds with an internal signal ({@link StepLimitSignal}) that
 * `ir.ts` catches inside the resolution and turns into the diagnostic; it never leaves
 * `resolve()`. Every evaluator frame it unwinds releases its stack units in `finally`.
 */
export const MAX_EVAL_STEPS = 5_000_000;

/**
 * What one diagnostic raised during evaluation costs: a retained object with its formatted
 * message and spans, a few hundred bytes. Charged where the resolver records it, so a
 * runaway loop that raises one per iteration is held to tens of thousands of reports, not
 * hundreds of thousands (an unknown name in M.2's nested loops raised 326,000 in 4.5 s).
 */
export const DIAGNOSTIC_STEPS = 64;

/** Where the statement being executed was written, for the {@link StepLimitSignal}'s report. */
export interface StepSite {
  span?: Span;
  /** The imported file the span is measured in (absent = the compiled source). */
  file?: string;
  /** Opaque provenance the resolver re-stamps the report with (the `place` frame). */
  frame?: unknown;
}

/** The meter of the resolution in progress, or null outside one (then nothing is counted).
 *  The site is held field by field so marking a statement allocates nothing. */
interface StepMeter {
  used: number;
  limit: number;
  /** What {@link tryChargeAdvice} has spent of `used`. */
  advice: number;
  span: Span | undefined;
  file: string | undefined;
  frame: unknown;
}
let meter: StepMeter | null = null;

/** Thrown when a resolution spends past its step budget; caught by the resolution itself. */
export class StepLimitSignal {
  /** `before`: the meter's count before the charge that crossed, whose work did not run. */
  constructor(
    readonly at: StepSite,
    readonly before = 0,
  ) {}
}

/** An optional measurement may omit its figure before doing work it cannot afford. */
export function tryChargeSteps(n: number): boolean {
  if (!meter) return true;
  if (n > meter.limit - meter.used) return false;
  meter.used += n;
  return true;
}

/**
 * The part of the step budget the advice on a refused element may use in one plan, its storeys together
 * (a `paper` plan's geometry probes, whose reports are not the plan's, count apart): finding a
 * place that works reads every wall, and a plan with hundreds of refusals would otherwise spend the
 * whole budget on hints and lose the refusals themselves to `E_STEP_LIMIT` (RM9.564).
 */
const ADVICE_STEPS = MAX_EVAL_STEPS / 20;

/** {@link tryChargeSteps} for a hint or a fix: also refused past {@link ADVICE_STEPS}. */
export function tryChargeAdvice(n: number): boolean {
  if (!meter) return true;
  if (n > ADVICE_STEPS - meter.advice || !tryChargeSteps(n)) return false;
  meter.advice += n;
  return true;
}

/** Charge `n` steps to the active meter; past its limit, unwind with a {@link StepLimitSignal}. */
export function chargeSteps(n: number): void {
  if (meter === null) return;
  meter.used += n;
  if (meter.used > meter.limit)
    throw new StepLimitSignal({ span: meter.span, file: meter.file, frame: meter.frame }, meter.used - n);
}

/**
 * The walls that stand (B3a): a `status demolish` wall encloses nothing and hosts nothing, so a
 * resolver reading walls reads these. The same array when nothing is demolished; otherwise a copy,
 * charged to the step meter before it is allocated.
 */
export function standingWalls<W extends { status?: string }>(walls: readonly W[]): readonly W[] {
  if (!walls.some((w) => w.status === "demolish")) return walls;
  chargeSteps(walls.length);
  return walls.filter((w) => w.status !== "demolish");
}

/** The statement now executing, or undefined outside a resolution. */
export function currentStepSite(): StepSite | undefined {
  return meter === null ? undefined : { span: meter.span, file: meter.file, frame: meter.frame };
}

/** Record the statement now executing (the site a crossing is reported at). */
export function stepSite(span: Span | undefined, file?: string, frame?: unknown): void {
  if (meter !== null) {
    meter.span = span;
    meter.file = file;
    meter.frame = frame;
  }
}

/** The `place` frame each instance element was expanded in, set by the resolver on the element in
 *  every frame it is read in: its component-coordinate original, each ancestor's `descendantView`
 *  copy (RM9.122 (2)) and its copy in plan coordinates. The walls a `walls from rooms` derives are
 *  not recorded: they never hold soil, so nothing reads them under {@link elementSite}. */
export const elementFrames = new WeakMap<object, unknown>();

/** Record an element as the site: a crossing while testing it names its instance (RM9.116). */
export function elementSite(el: { span?: Span; _file?: string }): void {
  stepSite(el.span, el._file, elementFrames.get(el));
}

/**
 * Run `fn` with a fresh meter starting at `used` steps (what earlier storeys of the same
 * resolution spent, and `advice` of them on hints and fixes), restoring whatever meter was active before. Returns the steps used in
 * total, those of them spent on advice where any were, and the signal when the budget was crossed.
 */
export function withStepMeter<T>(
  used: number,
  fn: () => T,
  advice = 0,
): ({ value: T } | { signal: StepLimitSignal }) & { used: number; advice?: number } {
  const outer = meter;
  const m: StepMeter = { used, limit: MAX_EVAL_STEPS, advice, span: undefined, file: undefined, frame: undefined };
  meter = m;
  const spent = () => ({ used: m.used, ...(m.advice > 0 ? { advice: m.advice } : {}) });
  try {
    return { value: fn(), ...spent() };
  } catch (e) {
    if (e instanceof StepLimitSignal) return { signal: e, ...spent() };
    throw e;
  } finally {
    meter = outer;
  }
}

/**
 * Run `fn` as it runs on its own, whatever meter is active, and restore that meter after. For a whole
 * `compile()` inside other metered work: its resolution opens its own meter, and its drawing, which
 * makes a few of the same charges, is bounded by the drawing budget and must not spend the caller's.
 */
export function withoutStepMeter<T>(fn: () => T): T {
  const outer = meter;
  meter = null;
  try {
    return fn();
  } finally {
    meter = outer;
  }
}

/**
 * The room-edge datum reader (ADR 0028 §2), installed by the resolver for the phase it is
 * in: before rooms are placed it refuses every datum, after a group's datum table is frozen
 * it reads that table. It is consulted only for a dotted name the environment does not bind
 * (no binding can be dotted), so a plan that reads no datum never reaches it. It returns
 * `undefined` for a name whose last segment is no datum word, which then stays the
 * `E_UNKNOWN_REF` it always was. Outside a resolution no reader is installed.
 */
export type DatumReader = (name: string, span: Span | undefined, onError: (d: Diagnostic) => void) => Value | undefined;
let datumReader: DatumReader | undefined;
/** The reader a user function's BODY is evaluated under, by the function's name: a body has
 *  no room of its own, so it refuses every datum (its arguments are evaluated before, at the
 *  call site, under the caller's reader). Inherited by nested {@link withDatumReader} calls
 *  that do not name one. */
let bodyReader: ((fn: string) => DatumReader) | undefined;

/**
 * Run `fn` with `reader` as the datum reader (and, when given, `inBody` as the reader of a
 * function body), restoring the previous ones after.
 */
export function withDatumReader<T>(
  reader: DatumReader | undefined,
  fn: () => T,
  inBody?: (fn: string) => DatumReader,
): T {
  const outer = datumReader;
  const outerBody = bodyReader;
  datumReader = reader;
  if (inBody !== undefined) bodyReader = inBody;
  try {
    return fn();
  } finally {
    datumReader = outer;
    bodyReader = outerBody;
  }
}

/** Built-in dispatch is injected by {@link setBuiltinDispatch}: `registerBuiltins()` (builtins.ts)
 *  calls it from `ir.ts` before the builtin scope is built, which avoids a static import cycle.
 *  Until set, built-in calls are unknown. */
let builtinDispatch:
  | ((name: string, args: Value[], onError: (d: Diagnostic) => void, call: Extract<Expr, { t: "call" }>) => Value)
  | null = null;
export function setBuiltinDispatch(fn: typeof builtinDispatch): void {
  builtinDispatch = fn;
}

/** A function body supplies its defining file (null for the entry file). Everywhere else
 *  the reporter inherits the statement's file. Keep the original sink for nested calls. */
export type EvalReport = ((d: Diagnostic, bodyFile?: string | null) => void) & { sink?: EvalReport };

/** An unconstrained value can itself be a function, e.g. a function argument or alias. */
type ValueHint = "value" | "num" | "arr" | "bool" | ((v: Value) => boolean);
type HintTarget = ValueHint | "fn" | "assign";

/** The same argument checks serve dispatch and spelling suggestions. */
export const hasLength = (v: Value) => v.t === "arr" || v.t === "str";
export const variadic = (name: string): name is "min" | "max" => name === "min" || name === "max";
export const acceptsArity = (name: string, count: number) => (variadic(name) ? count > 0 : count === 1);

/** Evaluate an expression to a {@link Value}. Errors (unknown ref, type
 *  mismatch, division by zero, bad index, arity, recursion) emit a diagnostic
 *  and yield a safe default so resolution can continue and report everything.
 *  `depth` bounds function-call nesting; callers pass 0. */
export function evalExpr(e: Expr, env: Env, onError: EvalReport, depth = 0, want: ValueHint = "value"): Value {
  // One step per node evaluated (see `MAX_EVAL_STEPS`), taken before any stack unit.
  chargeSteps(1);
  // See `MAX_STACK_UNITS`: nested evaluation shares one stack budget with expansion.
  if (!enterStack(EVAL_UNITS)) {
    if (firstOverflow("eval")) {
      onError({
        severity: "error",
        message: "Evaluation nested too deeply (the recursion or nesting exhausts the evaluator's stack budget)",
        code: "E_CALL_DEPTH",
        span: exprSpan(e),
      });
    }
    return BUDGET_SUBSTITUTE; // error value: E_CALL_DEPTH
  }
  try {
    switch (e.t) {
      case "num":
        writtenDecimal(e.value);
        return e.unit ? { t: "num", v: e.value, d: DIM_LENGTH } : { t: "num", v: e.value };
      case "bool":
        return { t: "bool", v: e.value };
      case "str": {
        let s = "";
        let bad = false;
        for (const p of e.parts) {
          // A character appended is a step, charged BEFORE the append: a template can double
          // a string per iteration. An array's printed form is charged by `asStr` before it
          // is built; a string, number or boolean part exists already, so only the append
          // is new work.
          if (typeof p === "string") {
            chargeSteps(p.length);
            s += p;
            continue;
          }
          const v = evalExpr(p, env, onError, depth);
          if (v === POISON) bad = true;
          const part = asStr(v);
          if (v.t !== "arr") chargeSteps(part.length);
          s += part;
        }
        return bad ? POISON : { t: "str", v: s }; // error value: passed on
      }
      case "arr": {
        const array: Value = { t: "arr", v: [] };
        for (const it of e.items) {
          const item = evalExpr(it, env, onError, depth);
          if (item === BUDGET_SUBSTITUTE || containsError(item)) array.poisoned = true;
          array.v.push(item);
        }
        return array;
      }
      case "fnlit":
        return { t: "fn", params: e.params, body: e.body, closure: env, file: null };
      case "ref": {
        const v = lookup(env, e.name);
        if (v === undefined) {
          // A dotted name no binding can spell (`E_DOTTED_DECL`) may be a room-edge datum
          // (`hall.top`, ADR 0028 §2): the resolver's reader answers it, or declines it
          // (`undefined`) when its last segment is no datum word.
          if (datumReader !== undefined && e.name.includes(".")) {
            const d = datumReader(e.name, e.span, onError);
            if (d !== undefined) return d;
          }
          onError({
            severity: "error",
            message: `Unknown name "${e.name}"`,
            code: "E_UNKNOWN_REF",
            span: e.span,
            hints: nameHints(e.name, env, want),
          });
          return POISON; // error value: E_UNKNOWN_REF
        }
        return v;
      }
      case "unary": {
        const x = evalExpr(e.e, env, onError, depth, e.op === "!" ? "bool" : "num");
        if (x === POISON) return POISON; // error value: passed on
        if (e.op === "!") {
          const b = asBool(x, onError, e.e, e.span);
          return notBool(x) ? POISON : { t: "bool", v: !b }; // error value: E_TYPE
        }
        const v = asNum(x, onError, e.e, e.span);
        if (x.t !== "num") return POISON; // error value: E_TYPE
        return x.d === undefined
          ? { t: "num", v: e.op === "-" ? -v : v }
          : { t: "num", v: e.op === "-" ? -v : v, d: x.d };
      }
      case "bin":
        return evalBin(e, env, onError, depth);
      case "range": {
        const lv = evalExpr(e.lo, env, onError, depth, "num");
        const lo = asNum(lv, onError, e.lo, e.span);
        const hv = evalExpr(e.hi, env, onError, depth, "num");
        const hi = asNum(hv, onError, e.hi, e.span);
        // error value: E_TYPE, passed on
        if (lv === POISON || hv === POISON || lv.t !== "num" || hv.t !== "num") return POISON;
        const items: Value[] = [];
        let n = 0;
        // Fractional bounds depend on rounding after each step, including the last one.
        for (let v = lo; chosen(v < hi); v += 1) {
          chargeSteps(1);
          if (n++ >= MAX_RANGE) {
            onError({
              severity: "error",
              message: `Range too large (limit ${MAX_RANGE})`,
              code: "E_RANGE_LIMIT",
              span: e.span,
            });
            break;
          }
          // Outside this interval the next integer cannot be represented. Adding one
          // can round back to v OR jump straight to hi, skipping the last item.
          if (v < -(2 ** 53) || v >= 2 ** 53) {
            onError(outOfRangeDiagnostic("Range cannot advance by one beyond ±2^53", e.span));
            return POISON; // error value: E_OUT_OF_RANGE
          }
          items.push({ t: "num", v, d: DIM_COUNT });
        }
        return { t: "arr", v: items };
      }
      case "index": {
        const base = evalExpr(e.base, env, onError, depth, "arr");
        const iv = evalExpr(e.idx, env, onError, depth, "num");
        const i = asNum(iv, onError, e.idx, e.span);
        if (base === BUDGET_SUBSTITUTE) return NUM0;
        if (base === POISON || iv === POISON || iv.t !== "num") return POISON; // error value: E_TYPE, passed on
        if (base.t !== "arr") {
          onError({
            severity: "error",
            message: `Cannot index a ${typeName(base)} (only arrays)`,
            code: "E_TYPE",
            span: typeSpan(e.base, e.span),
          });
          return POISON; // error value: E_TYPE
        }
        const k = chosen(Math.trunc(i));
        // Written as the negation of "in range" so a NaN index (every comparison false) is
        // diagnosed as E_INDEX rather than reaching `base.v[NaN]`.
        if (!(k >= 0 && k < base.v.length)) {
          onError({
            severity: "error",
            message: `Index ${k} out of range for array of length ${base.v.length}`,
            code: "E_INDEX",
            span: e.span,
          });
          return POISON; // error value: E_INDEX
        }
        return base.v[k]!;
      }
      case "if": {
        const cv = evalExpr(e.cond, env, onError, depth, "bool");
        // An error-valued condition chooses no branch: either would be a guess.
        if (cv === POISON) return POISON; // error value: passed on
        const c = asBool(cv, onError, e.cond, e.span);
        return notBool(cv) ? POISON : evalExpr(c ? e.then : e.else, env, onError, depth, want); // error value: E_TYPE
      }
      case "call":
        return evalCall(e, env, onError, depth, want);
    }
  } finally {
    leaveStack(EVAL_UNITS);
  }
}

function evalCall(
  e: Extract<Expr, { t: "call" }>,
  env: Env,
  onError: EvalReport,
  depth: number,
  want: ValueHint,
): Value {
  // A loop, not `.map`: each nested call would otherwise cost two extra stack frames, and
  // the stack is what bounds nested evaluation (see `MAX_EVAL_NEST`).
  // Read a direct binding for its argument types (including aliases and shadows).
  // A module fallback can run code, so leave that lookup until after the arguments.
  const bound = env.get(e.callee);
  const argHint = bound?.t !== "builtin" || bound.name === "str" ? "value" : bound.name === "len" ? hasLength : "num";
  const args: Value[] = [];
  let numeric = true;
  for (const a of e.args) {
    const v = evalExpr(a, env, onError, depth, argHint);
    if (v.t !== "num") numeric = false;
    args.push(v);
  }
  const callee = bound ?? lookup(env, e.callee);
  if (callee?.t === "fn") {
    if (args.length !== callee.params.length) {
      onError({
        severity: "error",
        message: `Function "${e.callee}" expects ${callee.params.length} argument(s) but got ${args.length}`,
        code: "E_ARITY",
        span: e.span,
      });
    }
    if (depth >= MAX_CALL_DEPTH) {
      onError({
        severity: "error",
        message: `Call stack too deep (limit ${MAX_CALL_DEPTH}) calling "${e.callee}"`,
        code: "E_CALL_DEPTH",
        span: e.span,
      });
      return POISON; // error value: E_CALL_DEPTH
    }
    // The closure is copied per call: a binding copied is a step (see `MAX_EVAL_STEPS`).
    chargeSteps(callee.closure.size + (aliasSlots.get(callee)?.size ?? 0));
    const callEnv: Env = new Map(callee.closure);
    // A function written in an imported component's body keeps the body's fallback.
    const fallback = fallbacks.get(callee.closure);
    if (fallback) fallbacks.set(callEnv, fallback);
    // A parameter the call did not pass (its `E_ARITY` above) is the error value.
    callee.params.forEach((p, i) => {
      callEnv.set(p, args[i] ?? POISON); // error value: E_ARITY
    });
    // Only the body switches files. Go straight to the sink so a recursive call neither
    // builds a chain of reporters nor lets an outer function replace the innermost file.
    const sink = onError.sink ?? onError;
    const bodyError = (d: Diagnostic) => sink(d, callee.file);
    bodyError.sink = sink;
    // The arguments above were evaluated under the caller's datum reader; the body reads no
    // datum (it would bind room names at the call site), so it runs under the body reader.
    const outer = datumReader;
    if (outer && bodyReader) datumReader = bodyReader(e.callee);
    try {
      return evalExpr(callee.body, callEnv, bodyError, depth + 1, want);
    } finally {
      datumReader = outer;
    }
  }
  if (callee?.t === "builtin" && builtinDispatch) {
    // A built-in fed the error value, or one that raises an ERROR about its own arguments,
    // yields it. Only an error: the error value is held only by a plan that already fails.
    for (const a of args) if (a === POISON) return POISON; // error value: passed on
    let raised = false;
    const r = builtinDispatch(
      callee.name,
      args,
      (d) => {
        if (d.severity === "error") raised = true;
        onError(d);
      },
      e,
    );
    return raised ? POISON : r; // error value: E_ARITY, E_DOMAIN, E_TYPE (src/builtins.ts)
  }
  if (callee === POISON) return POISON; // error value: passed on
  const known = callee && callee !== BUDGET_SUBSTITUTE;
  onError({
    severity: "error",
    message: known ? `"${e.callee}" is not a function (got ${typeName(callee)})` : `Unknown function "${e.callee}"`,
    code: "E_UNKNOWN_FN",
    span: e.span,
    // Check each candidate in constant time. In particular, aliases of min/max
    // must not each walk the argument list again.
    hints: nameHints(e.callee, env, (v) => {
      if (v.t === "fn") return v.params.length === args.length;
      if (v.t !== "builtin" || !acceptsArity(v.name, args.length)) return false;
      if (want !== "value" && want !== (v.name === "str" ? hasLength : "num")) return false;
      // An earlier error leaves the argument type unknown. Preserve the independent spelling fix.
      return v.name === "len" ? args[0] === POISON || hasLength(args[0]!) : v.name === "str" || numeric;
    }),
  });
  return POISON; // error value: E_UNKNOWN_FN
}

/**
 * Every choice an evaluation makes of its numbers, in order: what a comparison says, where a rounding
 * lands, how many items a range has. Replayed, another evaluation of the same source takes the same
 * ones, so what it yields differs by its lengths alone (`src/written-reading.ts`, RM9.945).
 */
export interface Choices {
  log: (number | boolean)[];
  at: number;
  replay: boolean;
  /** The replay came to a choice the log does not hold: the two evaluations are not one path. */
  lost: boolean;
}
let choices: Choices | undefined;

export function withChoices<T>(c: Choices, fn: () => T): T {
  const outer = choices;
  choices = c;
  try {
    return fn();
  } finally {
    choices = outer;
  }
}

/** `v`, or the choice made in its place. Each is part of an evaluation the step meter has counted. */
export function chosen<T extends number | boolean>(v: T): T {
  const c = choices;
  if (!c) return v;
  if (!c.replay) {
    c.log.push(v);
    return v;
  }
  const was = c.log[c.at++];
  if (typeof was === typeof v) return was as T;
  c.lost = true;
  return v;
}

/** Structural equality across Value kinds (cross-type compares unequal;
 *  functions compare by identity). Walked with an explicit stack in the order the
 *  recursive form visited (each array's items left to right, stopping at the first
 *  difference), so a deeply nested array cannot overflow the JS stack. */
function valueEq(a0: Value, b0: Value): boolean {
  const stack: [Value, Value][] = [[a0, b0]];
  while (stack.length > 0) {
    const [a, b] = stack.pop()!;
    if (a.t !== b.t) return false;
    if (a.t === "arr" && b.t === "arr") {
      if (a.v.length !== b.v.length) return false;
      // An item compared is a step (`MAX_EVAL_STEPS`).
      chargeSteps(a.v.length);
      for (let i = a.v.length - 1; i >= 0; i--) stack.push([a.v[i]!, b.v[i]!]);
      continue;
    }
    if (a.t === "fn" || a.t === "builtin") {
      if (a !== b) return false;
      continue;
    }
    // Two strings of one length compare character by character: a character is a step.
    if (a.t === "str" && b.t === "str" && a.v.length === b.v.length) chargeSteps(a.v.length);
    // num/bool/str compare by primitive value.
    if ((a as { v: unknown }).v !== (b as { v: unknown }).v) return false;
  }
  return true;
}

/** An arithmetic result as a number Value; a non-finite one is diagnosed at the operation's
 *  span and becomes 0. `d`: its proven dimension. `sq`/`sqOf`: the result is the binding `sq`,
 *  read as `sqOf`, times itself. One object either way, as before. */
function finiteNum(
  v: number,
  e: Extract<Expr, { t: "bin" }>,
  onError: (d: Diagnostic) => void,
  d?: Dim,
  sq?: string,
  sqOf?: Value,
): Value {
  if (Number.isFinite(v)) {
    const out: Value = sq === undefined ? { t: "num", v } : { t: "num", v, sq, sqOf: sqOf! };
    if (d !== undefined) out.d = d;
    return out;
  }
  nonFinite(onError, e.span, `"${e.op}"`);
  return POISON; // error value: E_NON_FINITE
}

function evalBin(e: Extract<Expr, { t: "bin" }>, env: Env, onError: (d: Diagnostic) => void, depth: number): Value {
  const op = e.op;
  // Logical operators short-circuit (so the RHS isn't evaluated needlessly).
  // An error-valued operand makes the result the error value (`POISON`), with no report of
  // its own; both operands are still evaluated as before, so each root cause is reported.
  if (op === "&&" || op === "||") {
    const lv = evalExpr(e.l, env, onError, depth, "bool");
    const l = asBool(lv, onError, e.l, e.span);
    if (op === "&&" && !l) return notBool(lv) ? POISON : { t: "bool", v: false }; // error value: E_TYPE
    if (op === "||" && l) return { t: "bool", v: true };
    const rv = evalExpr(e.r, env, onError, depth, "bool");
    const r = asBool(rv, onError, e.r, e.span);
    return notBool(lv) || notBool(rv) ? POISON : { t: "bool", v: r }; // error value: E_TYPE
  }
  // Equality works on any matching Value kind.
  if (op === "==" || op === "!=") {
    const lv = evalExpr(e.l, env, onError, depth);
    const rv = evalExpr(e.r, env, onError, depth);
    if (containsError(lv) || containsError(rv)) return POISON; // error value: passed on
    const eq = chosen(valueEq(lv, rv));
    return { t: "bool", v: op === "==" ? eq : !eq };
  }
  // Remaining operators are numeric (comparisons and arithmetic).
  const lv = evalExpr(e.l, env, onError, depth, "num");
  const l = asNum(lv, onError, e.l, e.span);
  const rv = evalExpr(e.r, env, onError, depth, "num");
  const r = asNum(rv, onError, e.r, e.span);
  // error value: E_TYPE, passed on
  if (lv === POISON || rv === POISON || lv.t !== "num" || rv.t !== "num") return POISON;
  switch (op) {
    case "<":
      return { t: "bool", v: chosen(l < r) };
    case ">":
      return { t: "bool", v: chosen(l > r) };
    case "<=":
      return { t: "bool", v: chosen(l <= r) };
    case ">=":
      return { t: "bool", v: chosen(l >= r) };
    case "+":
      return finiteNum(decimalOp(op, l, r, l + r), e, onError, dimSum(lv.d, rv.d));
    case "-":
      return finiteNum(decimalOp(op, l, r, l - r), e, onError, dimSum(lv.d, rv.d));
    case "*":
      // A binding times itself (`W*W`) says so on the value it makes, so a length that reads it
      // can report the square (`W_AREA_AS_LENGTH`, AF10 step 2): two more fields on the one object the
      // product allocates in any case, so it costs no step and every step count stays as it was.
      if (e.l.t === "ref" && e.r.t === "ref" && e.l.name === e.r.name)
        return finiteNum(decimalOp(op, l, r, l * r), e, onError, dimProduct(lv.d, rv.d, 1), e.l.name, lv);
      return finiteNum(decimalOp(op, l, r, l * r), e, onError, dimProduct(lv.d, rv.d, 1));
    case "/":
    case "%": {
      if (r === 0) {
        onError({
          severity: "error",
          message: `${op === "/" ? "Division" : "Modulo"} by zero`,
          code: "E_DIV_ZERO",
          span: e.span,
        });
        return POISON; // error value: E_DIV_ZERO
      }
      // A remainder is its whole quotient's choice: where that differs, it is as far off.
      const whole = op === "%" ? Math.trunc(l / r) : 0;
      const taken = op === "%" ? chosen(whole) : whole;
      const exact = decimalOp(op, l, r, op === "/" ? l / r : l % r);
      return finiteNum(
        taken === whole ? exact : exact + (whole - taken) * r,
        e,
        onError,
        op === "/" ? dimProduct(lv.d, rv.d, -1) : dimSum(lv.d, rv.d),
      );
    }
    default:
      return NUM0; // unreachable: logical/equality ops returned above
  }
}

/** Literal lookup precedes name lookup, including in a recovered declaration. */
export const isBooleanLiteral = (name: string): boolean => name === "true" || name === "false";

/** Format a name suggestion only when a candidate fits the site. */
export function nameHints(name: string, candidates: string[] | Env, want?: HintTarget): string[] | undefined {
  // Arrays here hold component names. Other callers of closest can suggest room IDs like "true".
  if (Array.isArray(candidates)) {
    chargeSteps(candidates.length);
    candidates = candidates.filter((c) => !isBooleanLiteral(c));
  }
  const hint = closest(name, candidates, want);
  return hint ? [`did you mean "${hint}"?`] : undefined;
}

const closeLimit = (name: string): number => Math.max(2, Math.floor(name.length / 3)) + 1;

/** Nearest candidate within a small edit distance, for "did you mean" hints. Never a {@link numbered} neighbour,
 *  nor one of several things of a series written without its number. */
export function closest(name: string, candidates: string[] | Env, want: HintTarget = "fn"): string | null {
  const word = nearest(name, candidates, closeLimit(name), want)?.word;
  if (word === undefined) return null;
  return severalNumbered(name, Array.isArray(candidates) ? candidates : candidates.keys()).includes(word) ? null : word;
}

/**
 * The did-you-mean word for a misspelt one from a closed set (AF2), after TypeScript's
 * `getSpellingSuggestion`: a candidate is at most `max(2, ⌊0.34·|name|⌋)` letters longer or
 * shorter, under `⌊0.4·|name|⌋ + 1` added or dropped letters ({@link indelDistance}: a changed
 * letter is two, as in TypeScript; another case is none), and one under 3 letters only in
 * another case (two-letter words are all close). A {@link numbered} neighbour is never one. `tie` is a second
 * candidate exactly as near. A name in the set is spelled right, so it gets
 * none. Ties keep the first candidate in the set's own order. `unique` says no other candidate
 * is at or under the limit, the one case a fix may be `machine-applicable`. `exclude` is a
 * candidate never offered (a room is no reference of its own). Charged per candidate and per
 * edit-distance cell, as {@link closest} is; with `budget`, a search that would spend more steps
 * than it holds is not made (null), and what is spent comes off it.
 */
export function spelling(
  name: string,
  candidates: readonly string[],
  exclude?: string,
  budget?: { steps: number },
): { word: string; unique: boolean; tie?: string } | null {
  if (!pay(budget, candidates.length) || candidates.includes(name)) return null;
  const near = [...new Set(candidates)].filter(
    (c) =>
      c !== exclude &&
      Math.abs(c.length - name.length) <= Math.max(2, Math.floor(name.length * 0.34)) &&
      (c.length >= 3 || c.toLowerCase() === name.toLowerCase()),
  );
  return nearest(name, near, Math.floor(name.length * 0.4) + 1, undefined, budget);
}

/** The name less its numbers, and its numbers. */
const unnumbered = (s: string): string => s.toLowerCase().replace(/[_-]?\d+/g, "");
const numbersOf = (s: string): string => (s.match(/\d+/g) ?? []).join(" ");

/**
 * Is `c` another thing of the series the written `name` belongs to: the same name but for its numbers, with other
 * numbers or none? `r_bed1` and `r_bed` are for `r_bed2`. A name written with no number has no series here.
 */
export const numbered = (name: string, c: string): boolean =>
  /\d/.test(name) && numbersOf(name) !== numbersOf(c) && unnumbered(name) === unnumbered(c);

/** The numbered names of the series written without its number, where there are two or more (`hall1`, `hall2` for `hall`). */
export function severalNumbered(name: string, names: Iterable<string>): string[] {
  if (/\d/.test(name)) return [];
  const all = [...names].filter((c) => /\d/.test(c) && unnumbered(c) === name.toLowerCase());
  return all.length > 1 ? all : [];
}

/** Why no name is offered for `name`, which names nothing: `why` says what was found instead. */
export const notOffered = (name: string, why: string): string =>
  `"${name}" may have been deleted or renamed: ${why}, so none is offered. Write it back, or name what took its place`;
/** {@link notOffered}'s reason where two names are as near as each other, and where one is only like it. */
export const asNear = (a: string, b: string): string => `"${a}" and "${b}" are as near to it as each other`;
export const onlyLike = (a: string): string => `"${a}" is like it in spelling but may be another element`;

/**
 * The hint for a room or other id that names nothing (RM9.952). It asks whether a name was meant only where
 * that name is the one nearest, is within two fifths of the letters (one letter in a short name), is not a
 * {@link numbered} neighbour, is not `taken` (a name the statement holds already) and is not `unfit`, which says
 * why the statement would refuse it. Where a name is found that fails this, the thing meant may have been deleted
 * or renamed, and the hint says so without a name to paste. Charged as {@link closest} is, twice where it
 * offers nothing.
 */
export function idHint(
  name: string,
  candidates: readonly string[],
  ask: (word: string) => string,
  taken: (c: string) => boolean = () => false,
  unfit: (c: string) => string | undefined = () => undefined,
): string | undefined {
  let least = Math.max(1, Math.floor(name.length * 0.4)) + 1;
  let near: string[] = [];
  for (const c of candidates) {
    chargeSteps((name.length + 1) * (c.length + 1));
    if (numbered(name, c) || taken(c)) continue;
    const d = indelDistance(name.toLowerCase(), c.toLowerCase());
    if (d < least) near = [];
    else if (d > least || near.length === 0) continue;
    least = d;
    if (near.length < 2) near.push(c);
  }
  if (near.length === 1) {
    const series = severalNumbered(name, candidates);
    if (series.includes(near[0]!)) near = series;
  }
  if (near.length === 1) {
    const why = unfit(near[0]!);
    return why === undefined ? ask(near[0]!) : notOffered(name, `"${near[0]}" is like it in spelling but ${why}`);
  }
  // The error itself echoes a longer name.
  if (name.length > 64) return undefined;
  if (near.length) return notOffered(name, asNear(near[0]!, near[1]!));
  const other = nearest(name, [...candidates], closeLimit(name), "fn", undefined, true);
  return other ? notOffered(name, onlyLike(other.word)) : undefined;
}

/** Charge the optional hint budget and the evaluator together. */
function pay(budget: { steps: number } | undefined, n: number) {
  if (budget && budget.steps < n) return false;
  chargeSteps(n);
  if (budget) budget.steps -= n;
  return true;
}

/** Both rules keep the first closest candidate strictly below the limit. A tie at
 *  the limit also disqualifies an automatic fix under the closed-set rule. */
function nearest(
  name: string,
  candidates: string[] | Env,
  limit: number,
  want?: HintTarget,
  budget?: { steps: number },
  series = false,
) {
  // Charge even the names ruled out by type, before allocating a distance row.
  const names = () => (Array.isArray(candidates) ? candidates : candidates.keys());
  let columns = 0;
  for (const c of names()) columns += c.length + 1;
  const cells = columns * (name.length + 1);
  if (!pay(budget, cells)) return null;
  let best: string | null = null;
  let bestDist = limit;
  let within = 0;
  let tie: string | undefined;
  for (const c of names()) {
    if (!series && numbered(name, c)) continue;
    if (!Array.isArray(candidates)) {
      const v = candidates.get(c)!;
      if (c === name || isBooleanLiteral(c) || v === POISON || v === BUDGET_SUBSTITUTE) continue;
      const kind = v.t === "builtin" ? "fn" : v.t;
      if (typeof want === "function") {
        if (!want(v)) continue;
      } else if (want === "assign" ? kind === "fn" : want !== "value" && kind !== want) continue;
    }
    const d = want ? editDistance(name, c, 1) : indelDistance(name.toLowerCase(), c.toLowerCase());
    if (d <= limit) within++;
    if (d < bestDist) {
      bestDist = d;
      best = c;
      tie = undefined;
    } else if (d === bestDist && best !== null) tie ??= c;
  }
  if (best === null) return null;
  tie ??= severalNumbered(name, names()).includes(best)
    ? severalNumbered(name, names()).find((c) => c !== best)
    : undefined;
  return { word: best, unique: within === 1, ...(tie !== undefined ? { tie } : {}) };
}

/** The steps the current resolution has spent (0 outside one): a search that must stay within a
 *  share of the whole run's budget reads it (AF2). */
export function currentSteps(): number {
  return meter?.used ?? 0;
}

/** A substitution costs a deletion and insertion, equivalent to a.length + b.length - 2 * LCS. */
export function indelDistance(a: string, b: string): number {
  return editDistance(a, b, 2);
}

/** One row of Levenshtein distance, with either spelling rule's substitution cost. */
function editDistance(a: string, b: string, substitution: 1 | 2): number {
  const m = a.length;
  const n = b.length;
  const dp = Array.from({ length: m + 1 }, (_, i) => i);
  for (let j = 1; j <= n; j++) {
    let prev = dp[0]!;
    dp[0] = j;
    for (let i = 1; i <= m; i++) {
      const tmp = dp[i]!;
      dp[i] = Math.min(dp[i]! + 1, dp[i - 1]! + 1, prev + (a[i - 1] === b[j - 1] ? 0 : substitution));
      prev = tmp;
    }
  }
  return dp[m]!;
}
