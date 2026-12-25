/**
 * `exprToSource(e)` — render an {@link Expr} back to canonical ArchLang source
 * text (single-line, precedence-correct parenthesisation).
 *
 * Extracted so it has exactly one home: the source formatter (`format.ts`) and
 * the fix producers (`fix-producers.ts`) both re-emit expressions and must agree
 * byte-for-byte. Dependency-light on purpose (only `num-format`) so importing it
 * from an element's `resolve` introduces no parser/registry import cycle.
 */

import type { Expr } from "./expr.js";
import { fmt6, fmtLiteral, fmtSource } from "./num-format.js";

/**
 * The printer every numeric literal goes through, here and in `statement-print.ts`.
 * `fmtSource` (3 dp on the 0.001 mm lattice) for the fix producers, `repair` and every other
 * tool that prints values it COMPUTED, whose last digits are float noise; `arch fmt` switches it
 * to the lossless `fmtLiteral` for the length of one synchronous `format()` call
 * ({@link withLosslessLiterals}), since every number it prints is one the author wrote (M.8).
 * One binding, swapped and restored in a `finally`, so the printers keep their one shape and no
 * caller outside `format()` ever sees the lossless printer.
 */
let literalPrinter: (n: number) => string = fmtSource;

/** A numeric literal as source text, through the printer in force (see {@link literalPrinter}). */
export const numLiteral = (n: number): string => literalPrinter(n);

/**
 * Run `f` with every literal that {@link fmtSource} would round printed to six decimals: a ratio's
 * lattice (`keep site coverage`, `keep site far`). Under the lossless printer nothing changes.
 */
export function withRatioLiterals<T>(f: () => T): T {
  if (literalPrinter !== fmtSource) return f();
  literalPrinter = (n) => {
    const t = fmtSource(n);
    return Number(t) === n ? t : fmt6(n);
  };
  try {
    return f();
  } finally {
    literalPrinter = fmtSource;
  }
}

/** Run `f` with every numeric literal printed losslessly (`fmtLiteral`); `arch fmt`'s one entry. */
export function withLosslessLiterals<T>(f: () => T): T {
  const prev = literalPrinter;
  literalPrinter = fmtLiteral;
  try {
    return f();
  } finally {
    literalPrinter = prev;
  }
}

const BIN_PREC: Record<string, number> = {
  "||": 1,
  "&&": 2,
  "==": 3,
  "!=": 3,
  "<": 4,
  ">": 4,
  "<=": 4,
  ">=": 4,
  "+": 6,
  "-": 6,
  "*": 7,
  "/": 7,
  "%": 7,
};
const RANGE_PREC = 5;

/** Binding strength of an expression (atoms/calls bind tightest). */
function precOf(e: Expr): number {
  if (e.t === "bin") return BIN_PREC[e.op]!;
  if (e.t === "range") return RANGE_PREC;
  return 99;
}

/** Render a child, wrapping in parens when its precedence is below `min`. */
function child(e: Expr, min: number): string {
  const s = exprToSource(e);
  return precOf(e) < min ? `(${s})` : s;
}

/** Escape a literal string segment back to ArchLang source form. */
export function escapeStr(s: string): string {
  return s
    .replace(/\\/g, "\\\\")
    .replace(/"/g, '\\"')
    .replace(/\n/g, "\\n")
    .replace(/\{/g, "\\{")
    .replace(/\}/g, "\\}");
}

/** A string template `"…{expr}…"` rebuilt from its parts. */
function strStr(parts: (string | Expr)[]): string {
  let out = '"';
  for (const p of parts) out += typeof p === "string" ? escapeStr(p) : `{${exprToSource(p)}}`;
  return out + '"';
}

/** Render an expression to canonical single-line source text. */
export function exprToSource(e: Expr): string {
  switch (e.t) {
    case "num":
      return numLiteral(e.value);
    case "bool":
      return e.value ? "true" : "false";
    case "ref":
      return e.name;
    case "str":
      return strStr(e.parts);
    case "arr":
      return `[${e.items.map(exprToSource).join(", ")}]`;
    case "unary":
      return `${e.op}${child(e.e, 99)}`;
    case "bin":
      return `${child(e.l, BIN_PREC[e.op]!)} ${e.op} ${child(e.r, BIN_PREC[e.op]! + 1)}`;
    case "range":
      return `${child(e.lo, RANGE_PREC)}..${child(e.hi, RANGE_PREC + 1)}`;
    case "index":
      return `${child(e.base, 99)}[${exprToSource(e.idx)}]`;
    case "call":
      return `${e.callee}(${e.args.map(exprToSource).join(", ")})`;
    case "fnlit":
      return `(${e.params.join(", ")}) = ${exprToSource(e.body)}`;
    case "if":
      return `if ${exprToSource(e.cond)} { ${exprToSource(e.then)} } else { ${exprToSource(e.else)} }`;
  }
}

/** Words `parseAttachPos` can read as a position's own word when they come first: `center` always,
 *  `axis` before a number or a name other than `width`, `corner` before a dotted name. */
const POSITION_WORDS: ReadonlySet<string> = new Set(["center", "axis", "corner"]);

/** Is the first token {@link exprToSource} prints for `e` one of {@link POSITION_WORDS}? */
function startsWithPositionWord(e: Expr): boolean {
  let x = e;
  for (;;) {
    if (x.t === "ref") return POSITION_WORDS.has(x.name);
    if (x.t === "call") return POSITION_WORDS.has(x.callee);
    // A left operand printed in parentheses is none of these: it starts with `(`.
    if (x.t === "bin" && precOf(x.l) >= BIN_PREC[x.op]!) x = x.l;
    else if (x.t === "range" && precOf(x.lo) >= RANGE_PREC) x = x.lo;
    else if (x.t === "index" && precOf(x.base) >= 99) x = x.base;
    else return false;
  }
}

/** Does a `%` stand outside every bracket of `e` as {@link exprToSource} prints it? Down the
 *  operators only (anything else that holds an expression prints it in brackets), and the parser
 *  caps how deep those nest, a flat `a + b + …` included. */
function hasOpenModulo(e: Expr): boolean {
  if (e.t === "bin") {
    const p = BIN_PREC[e.op]!;
    return e.op === "%" || (precOf(e.l) >= p && hasOpenModulo(e.l)) || (precOf(e.r) > p && hasOpenModulo(e.r));
  }
  if (e.t === "range")
    return (precOf(e.lo) >= RANGE_PREC && hasOpenModulo(e.lo)) || (precOf(e.hi) > RANGE_PREC && hasOpenModulo(e.hi));
  return false;
}

/**
 * An expression as the position after an opening's `at` (RM9.563), in parentheses as a whole where
 * its bare text could be read as something else. A bare `%` there is the percent suffix, never the
 * operator, and a leading `center` is the position's word. A leading `axis` or `corner` is one only
 * before certain tokens ({@link POSITION_WORDS}), but takes the parentheses always: what follows is
 * the caller's to print. `fmt` so adds them to `at axis * 2`, which read back without. Every other
 * expression prints as {@link exprToSource} does.
 */
export function positionToSource(e: Expr): string {
  const s = exprToSource(e);
  return hasOpenModulo(e) || startsWithPositionWord(e) ? `(${s})` : s;
}

/** Does the text {@link exprToSource} prints for `e` end with a name, which a `(` after it would
 *  turn into a call? */
export function endsWithName(e: Expr): boolean {
  let x = e;
  for (;;) {
    if (x.t === "ref") return true;
    // An operand printed in parentheses ends with `)`.
    if (x.t === "bin" && precOf(x.r) > BIN_PREC[x.op]!) x = x.r;
    else if (x.t === "range" && precOf(x.hi) > RANGE_PREC) x = x.hi;
    else if (x.t === "unary" && precOf(x.e) >= 99) x = x.e;
    else return false;
  }
}
