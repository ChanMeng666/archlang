/**
 * The lexical fragments the generated grammars are written from (`scripts/gen-grammars.ts`, `scripts/gen-gbnf.ts`). Apart
 * because the playground's compiler chunk takes whole files (`src/compile-path.ts`), and the lexer reads none of them.
 */

/** All operators the lexer recognises (multi-char forms first when generating regex). */
export const OPERATORS = [
  "->",
  "==",
  "!=",
  "<=",
  ">=",
  "&&",
  "||",
  "..",
  "+",
  "-",
  "*",
  "/",
  "%",
  "=",
  ":",
  ",",
  "<",
  ">",
  "!",
  "[",
  "]",
] as const;

/** One numeric literal with its optional unit suffix (`scanNum` in `src/lexer.ts`): digits, an
 *  optional fraction, then `mm`|`cm`|`m`, `ft`, `in`, or the compound `<ft>ft<in>in`. */
export const NUM_LITERAL = "[0-9]+(?:\\.[0-9]+)?(?:mm|cm|m|ft(?:(?:[0-9]+(?:\\.[0-9]+)?|\\.[0-9]+)in)?|in)?";

/** Lexical-rule fragments shared by the editor grammars. */
export const RULES = {
  /** Identifier (also matches keywords; the parser/highlighter classifies). A
   *  dotted tail names an element inside a `place`d component instance
   *  (`west.perimeter`); it is legal in REFERENCE positions only — a declaration
   *  (`id=`, `let`, `as`) rejects it with `E_DOTTED_DECL`. */
  ident: "[A-Za-z_][A-Za-z0-9_]*(?:\\.[A-Za-z_][A-Za-z0-9_]*)*",
  /** Line comment to end of line. */
  comment: "#.*$",
  /** A number, optionally a literal dimension `WxH`. Either component may carry
   *  an optional unit suffix, folded to mm at lex time: metric `mm`|`cm`|`m`, or
   *  imperial `ft`|`in`|`<ft>ft<in>in` (exact 25.4 mm/in, rounded to whole mm). */
  dimension: `${NUM_LITERAL}x${NUM_LITERAL}`,
  number: NUM_LITERAL,
} as const;
