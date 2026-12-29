/**
 * `exprToSource(e)` — render an {@link Expr} back to canonical ArchLang source
 * text (single-line, precedence-correct parenthesisation).
 *
 * The source formatter and fixes share precedence and literal handling.
 * Rewrites can retain the spelling of operands that are already in the file.
 */

import { type Expr, numberSpelling } from "./expr.js";
import { plainDigits } from "./num-format.js";

// An operand is source, even in a fix, a proposed loop or a quoted position.
// Only the producer of a new computed value knows its rounding rule.
export const numLiteral = plainDigits;

// A rewrite also keeps the exact spelling of each retained operand. The
// formatter, diagnostics and JSON continue to use canonical decimal text.
let verbatim = false;
export function withOriginalLiterals<T>(print: () => T): T {
  const prev = verbatim;
  verbatim = true;
  try {
    return print();
  } finally {
    verbatim = prev;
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
      return (verbatim ? numberSpelling(e) : undefined) ?? numLiteral(e.value);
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
