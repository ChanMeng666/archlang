/** Hand-written lexer for ArchLang. Zero dependencies; tracks line/col. */

import { fnv1a } from "./hash.js";
import { imperialToMm } from "./num-format.js";
import { MAX_DIAGNOSTICS, sourceLineBreak } from "./diagnostics.js";

/** `E_NUMBER_EXPONENT`'s message: what was written and how to write it. */
export const EXPONENT_MESSAGE =
  "A number is written with an exponent (`1e3`), a form the language does not read: write the digits out (`1000`), or a product (`2 * 1000`)";

/** Every accepted imperial form (B5, D8): `E_IMPERIAL_FORM`'s message ends with it, and so does the
 *  hint of a refused `units ft` or `units in` (RM9.33). */
export const IMPERIAL_FORMS =
  "`12ft`, `6in` or `12ft6in` (feet before inches, decimals such as `0.5in` allowed; no `'` or `\"` marks and no fractions such as `1/2in`)";
export const IMPERIAL_MESSAGE = `Imperial length in an unsupported form: write ${IMPERIAL_FORMS}`;

export type TokenType =
  | "ident"
  | "number"
  | "string"
  | "dimension" // e.g. 4000x3000
  | "lparen"
  | "rparen"
  | "lcurly"
  | "rcurly"
  | "comma"
  | "equals"
  | "colon"
  | "arrow" // ->
  | "plus" // +
  | "minus" // - (binary or unary; arrow -> is separate)
  | "star" // *
  | "slash" // /
  | "percent" // %
  | "lbracket" // [
  | "rbracket" // ]
  | "lt" // <
  | "gt" // >
  | "le" // <=
  | "ge" // >=
  | "eq" // ==
  | "ne" // !=
  | "bang" // !
  | "and" // &&
  | "or" // ||
  | "dotdot" // .. (range)
  | "eof";

export interface Token {
  type: TokenType;
  value: string;
  /** For "number": the parsed value. For "dimension": w. */
  num?: number;
  /** For "dimension": h. */
  num2?: number;
  /** For "string": the exact source characters between the quotes (escapes
   *  intact), so the parser can find `{…}` interpolations. */
  raw?: string;
  line: number;
  col: number;
  /** Byte offset of the token's first character into the source. */
  start: number;
  /** Byte offset just past the token's last character. */
  end: number;
}

/** A token as a parse error names it, including the quotes on a string. */
export function describeToken(t: Token): string {
  if (t.type === "eof") return "end of input";
  if (t.type === "string") return `string ${JSON.stringify(t.value)}`;
  return `"${t.value}"`;
}

/** A piece of trivia: a line comment, kept so the formatter is non-destructive. */
export interface Comment {
  /** Byte span covering the comment including its leading `#` (excludes the newline). */
  span: { start: number; end: number };
  /** The comment text including the leading `#`. */
  text: string;
}

/** A lexical error. `code` is set only where the error has its own catalogued code
 *  (`E_NON_FINITE`, `E_IMPERIAL_FORM`, `E_NUMBER_EXPONENT`); the parser maps an absent one to `E_PARSE`. */
export interface LexError {
  message: string;
  span: { start: number; end: number };
  code?: string;
  /** Follow-up suggestions, rendered as `= help:` lines. */
  hints?: string[];
}

export interface LexResult {
  tokens: Token[];
  errors: LexError[];
  /** The source uses CR as its line break. Lets metered readers reuse the lexer's scan. */
  crOnly?: true;
  /** Line comments, in source order — trivia for the formatter / tooling. */
  comments: Comment[];
  /** How many accepted imperial literals (`12ft`, `6in`; each component of a `WxH`) the source
   *  holds, each rounded to a whole millimetre on its own; absent when none. The resolver bounds a
   *  near miss it may put down to that rounding by half a millimetre per literal (UF.13). */
  imperial?: number;
}

const isDigit = (c: string) => c >= "0" && c <= "9";
const isIdentStart = (c: string) => (c >= "a" && c <= "z") || (c >= "A" && c <= "Z") || c === "_";
const isIdentPart = (c: string) => isIdentStart(c) || isDigit(c);

/**
 * Fold an optional metric unit suffix into millimetres by shifting the decimal
 * point of the raw digit string `shift` places to the right (×10^shift) —
 * cm→1, m→3, mm→0. Done on the string, never by float multiply, so
 * `3.333m` is exactly `3333` and `0.0005m` is exactly `0.5` (mm). parseFloat is
 * applied to the shifted string by the caller.
 */
function shiftDecimalLeft(raw: string, shift: number): string {
  if (shift === 0) return raw;
  const dot = raw.indexOf(".");
  const intPart = dot === -1 ? raw : raw.slice(0, dot);
  let fracPart = dot === -1 ? "" : raw.slice(dot + 1);
  while (fracPart.length < shift) fracPart += "0";
  const newInt = intPart + fracPart.slice(0, shift);
  const newFrac = fracPart.slice(shift);
  return newFrac.length > 0 ? `${newInt}.${newFrac}` : newInt;
}

/**
 * U+FEFF, the byte-order mark an editor may save at the start of a UTF-8 file. A whole source
 * that opens with it lexes as if it were absent, so a plan saved with one
 * compiles to the same drawing, `describe()` and `lint()` as without it. Every offset stays an
 * offset into the caller's own string, so each span after the mark is one more than without it, and
 * a fix spliced in by span keeps the mark in place. A U+FEFF anywhere else is still an unexpected
 * character, and so is one opening a fragment (a `{…}` interpolation, read with `fragment`).
 */
export const BOM = "\uFEFF";

// Stage memo: lexing is a pure function of the source text (and whether it is a fragment). Keyed by
// content hash (verified against the stored source on hit). Speeds re-lex on reparse.
const lexCache = new Map<string, { src: string; out: LexResult }>();
const LEX_CACHE_MAX = 32;

/** Lex a whole source; `fragment` reads a piece of one (a `{…}` interpolation), where a leading {@link BOM} is no mark. */
export function lex(src: string, fragment = false): LexResult {
  const key = fragment ? `${fnv1a(src)}|fragment` : fnv1a(src);
  const hit = lexCache.get(key);
  if (hit && hit.src === src) return hit.out;
  const out = lexImpl(src, fragment);
  if (lexCache.size >= LEX_CACHE_MAX) {
    const oldest = lexCache.keys().next().value;
    if (oldest !== undefined) lexCache.delete(oldest);
  }
  lexCache.set(key, { src, out });
  return out;
}

/** {@link lex} without the stage memo, for a probe of many throwaway sources (`parseUnmemoised`). */
export function lexUnmemoised(src: string): LexResult {
  return lexImpl(src);
}

/** Clear the lex stage memo (called by `clearCache`). */
export function clearLexCache(): void {
  lexCache.clear();
}

export function lexImpl(src: string, fragment = false): LexResult {
  // An interpolation may have no LF even in an LF file. Only whole sources
  // establish CR-only line endings. Fragments retain the original LF rules.
  const newline = fragment ? "\n" : sourceLineBreak(src);
  const tokens: Token[] = [];
  const errors: LexError[] = [];
  const comments: Comment[] = [];
  // At most one past the cap is kept, so `parse` knows to say the rest were not collected
  // (`capDiagnostics`, `E_DIAGNOSTIC_LIMIT`); lexing itself goes on to the end.
  const report = (e: LexError): void => {
    if (errors.length <= MAX_DIAGNOSTICS) errors.push(e);
  };
  // A whole source's leading byte-order mark is no character of the program: the cursor starts past
  // it, and `col` does not count it (an editor shows none), so tokens' `line`/`col` match the plain source.
  let i = !fragment && src.startsWith(BOM) ? BOM.length : 0;
  let line = 1;
  let col = 1;

  const peek = (o = 0) => src[i + o] ?? "";
  const advance = () => {
    const c = src[i++];
    if (c === newline) {
      line++;
      col = 1;
    } else {
      col++;
    }
    return c;
  };
  const push = (
    type: TokenType,
    value: string,
    startLine: number,
    startCol: number,
    startIdx: number,
    extra?: Partial<Token>,
  ) => tokens.push({ type, value, line: startLine, col: startCol, ...extra, start: startIdx, end: i });

  // The char after a metric unit suffix must not continue an identifier, EXCEPT
  // an `x` that begins the dimension separator (`3mx4`) — so `3meters` stays a
  // number plus the ident `meters`, while `3m` folds and `3mx4` still splits.
  const unitBoundaryOk = (len: number) => {
    const after = peek(len);
    if (!isIdentPart(after)) return true;
    return after === "x" && (isDigit(peek(len + 1)) || (peek(len + 1) === "." && isDigit(peek(len + 2))));
  };
  // Consume a trailing metric unit suffix (mm|cm|m, longest first) that sits
  // immediately after the digits (no whitespace) and return its decimal shift;
  // null if none applies. Advances past the suffix on a match.
  const scanUnitSuffix = (): number | null => {
    let shift = -1;
    let len = 0;
    if (peek(0) === "m" && peek(1) === "m" && unitBoundaryOk(2)) {
      shift = 0;
      len = 2;
    } else if (peek(0) === "c" && peek(1) === "m" && unitBoundaryOk(2)) {
      shift = 1;
      len = 2;
    } else if (peek(0) === "m" && unitBoundaryOk(1)) {
      shift = 3;
      len = 1;
    }
    if (len === 0) return null;
    for (let k = 0; k < len; k++) advance();
    return shift;
  };
  // The raw digits of one unsigned decimal (`12`, `0.5`, `.5`) at the cursor; "" if none.
  const scanDigits = (): string => {
    let raw = "";
    while (isDigit(peek())) raw += advance();
    // A "." is a decimal point only when a digit follows; ".." is the range op.
    if (peek() === "." && isDigit(peek(1))) {
      raw += advance();
      while (isDigit(peek())) raw += advance();
    }
    return raw;
  };
  const startsDecimal = (o: number) => isDigit(peek(o)) || (peek(o) === "." && isDigit(peek(o + 1)));
  // The rest of a glued word (digits, letters, decimal points), stopping at a dimension's `x`
  // (`12ft6x10ft` keeps its second component).
  const swallowWord = (): void => {
    while ((isIdentPart(peek()) && !(peek() === "x" && startsDecimal(1))) || (peek() === "." && isDigit(peek(1)))) {
      advance();
    }
  };
  // An exponent glued to a number's digits: `e` or `E`, an optional sign, then a digit. Advances
  // past the `e`, the sign and the digits on a match, so `1e-3` is taken as one word.
  const startsExponent = (): boolean => {
    if (peek() !== "e" && peek() !== "E") return false;
    const signed = peek(1) === "+" || peek(1) === "-";
    if (!isDigit(peek(signed ? 2 : 1))) return false;
    advance();
    if (signed) advance();
    while (isDigit(peek())) advance();
    return true;
  };
  // Refuse a malformed imperial literal as ONE diagnostic, never a cascade of stray tokens.
  const refuseImperial = (from: number, swallow = true): void => {
    if (swallow) swallowWord();
    report({ message: IMPERIAL_MESSAGE, span: { start: from, end: i }, code: "E_IMPERIAL_FORM" });
  };
  // After the digits: an imperial suffix (`ft`, `in`, `<ft>ft<in>in`, B5 / D8) folded to whole mm
  // through `imperialToMm`, or a refused imperial shape (`12'6"`, `12'`, `6"`, `12ft6`, `6in12ft`).
  // Returns null when no imperial suffix applies (the metric path then runs), else the value and
  // whether the literal was refused (its value is then 0, like `E_NON_FINITE`'s).
  const scanImperial = (raw: string, from: number): { value: number; refused: boolean } | null => {
    if (peek() === "'" || peek() === '"') {
      // The quote glyphs: `"` opens a string and `'` is no token, so a feet-inch mark is refused.
      if (peek() === "'") {
        advance();
        scanDigits();
      }
      if (peek() === '"') advance();
      refuseImperial(from, false);
      return { value: 0, refused: true };
    }
    if (peek(0) === "f" && peek(1) === "t") {
      if (startsDecimal(2)) {
        advance();
        advance();
        const inches = scanDigits();
        if (peek(0) === "i" && peek(1) === "n" && unitBoundaryOk(2)) {
          advance();
          advance();
          return { value: imperialToMm(raw, inches), refused: false };
        }
        refuseImperial(from); // `12ft6`, `12ft6m`, `12ft6inch`
        return { value: 0, refused: true };
      }
      if (!unitBoundaryOk(2)) return null; // `12fts`: the number 12, then an identifier
      advance();
      advance();
      return { value: imperialToMm(raw, ""), refused: false };
    }
    if (peek(0) === "i" && peek(1) === "n") {
      if (startsDecimal(2)) {
        refuseImperial(from); // `6in12ft`: inches lead, feet never follow
        return { value: 0, refused: true };
      }
      if (!unitBoundaryOk(2)) return null; // `6inch`: the number 6, then an identifier
      advance();
      advance();
      return { value: imperialToMm("", raw), refused: false };
    }
    return null;
  };
  // Scan one numeric literal (digits, optional `.frac`, optional unit suffix)
  // starting at the cursor and fold any suffix into a millimetre value.
  // `imperial` is set when the literal carried an imperial suffix or shape.
  let imperial = false;
  let imperialCount = 0;
  const scanNum = (): number => {
    const from = i;
    const raw = scanDigits();
    // `1e30`, `2E-3`: the digits, `e` and the exponent are ONE literal (PS0.27), and the language
    // has no exponent form, so it is refused whole. It used to split into the number before the
    // `e` and a name after it, which read `at 1e30` as the value 1 and a stray word.
    if (startsExponent()) {
      swallowWord();
      report({ message: EXPONENT_MESSAGE, span: { start: from, end: i }, code: "E_NUMBER_EXPONENT" });
      return 0;
    }
    const imp = scanImperial(raw, from);
    if (imp) imperial = true;
    if (imp && !imp.refused) imperialCount++;
    if (imp?.refused) return 0;
    const shift = imp ? null : scanUnitSuffix();
    const value = imp ? imp.value : parseFloat(shift === null ? raw : shiftDecimalLeft(raw, shift));
    // A literal too large for a double (after the unit shift) parses to Infinity; diagnose it
    // and substitute 0 so no non-finite number ever enters the expression language.
    if (!Number.isFinite(value)) {
      report({
        message: "Number literal is too large (it does not fit a finite number)",
        span: { start: from, end: i },
        code: "E_NON_FINITE",
      });
      return 0;
    }
    return value;
  };

  while (i < src.length) {
    const c = peek();
    const startLine = line;
    const startCol = col;
    const startIdx = i;

    // Whitespace
    if (c === " " || c === "\t" || c === "\r" || c === "\n") {
      advance();
      continue;
    }

    // Comment to end of line — captured as trivia (not a token). Exclude every
    // trailing CR so CRLF (or CR CR LF) sources leave no stray `\r` in the
    // comment text: `fmt` would print it, then drop it on the next pass.
    if (c === "#") {
      while (i < src.length && peek() !== newline) advance();
      let end = i;
      while (src[end - 1] === "\r") end--;
      comments.push({ span: { start: startIdx, end }, text: src.slice(startIdx, end) });
      continue;
    }

    // String literal with \" and \\ escapes. `raw` keeps the exact inner source
    // (escapes intact) so the parser can split out `{…}` interpolations.
    if (c === '"') {
      advance();
      const rawStart = i;
      let value = "";
      while (i < src.length) {
        const ch = peek();
        if (ch === "\\") {
          advance();
          if (i === src.length) break;
          const esc = advance();
          value += esc === "n" ? "\n" : esc;
          continue;
        }
        if (ch === '"') break; // closing quote — don't consume yet
        if (ch === newline) break; // strings don't span lines
        value += advance();
      }
      const raw = src.slice(rawStart, i);
      let terminated = false;
      if (peek() === '"') {
        advance();
        terminated = true;
      }
      if (!terminated) {
        report({ message: "Unterminated string literal", span: { start: startIdx, end: i } });
      }
      push("string", value, startLine, startCol, startIdx, { raw });
      continue;
    }

    // Punctuation & operators
    if (c === "(") {
      advance();
      push("lparen", "(", startLine, startCol, startIdx);
      continue;
    }
    if (c === ")") {
      advance();
      push("rparen", ")", startLine, startCol, startIdx);
      continue;
    }
    if (c === "{") {
      advance();
      push("lcurly", "{", startLine, startCol, startIdx);
      continue;
    }
    if (c === "}") {
      advance();
      push("rcurly", "}", startLine, startCol, startIdx);
      continue;
    }
    if (c === ",") {
      advance();
      push("comma", ",", startLine, startCol, startIdx);
      continue;
    }
    if (c === ":") {
      advance();
      push("colon", ":", startLine, startCol, startIdx);
      continue;
    }
    if (c === "[") {
      advance();
      push("lbracket", "[", startLine, startCol, startIdx);
      continue;
    }
    if (c === "]") {
      advance();
      push("rbracket", "]", startLine, startCol, startIdx);
      continue;
    }
    if (c === "-" && peek(1) === ">") {
      advance();
      advance();
      push("arrow", "->", startLine, startCol, startIdx);
      continue;
    }

    // Comparison / equality / logical operators (multi-char forms first).
    if (c === "=" && peek(1) === "=") {
      advance();
      advance();
      push("eq", "==", startLine, startCol, startIdx);
      continue;
    }
    if (c === "=") {
      advance();
      push("equals", "=", startLine, startCol, startIdx);
      continue;
    }
    if (c === "!" && peek(1) === "=") {
      advance();
      advance();
      push("ne", "!=", startLine, startCol, startIdx);
      continue;
    }
    if (c === "!") {
      advance();
      push("bang", "!", startLine, startCol, startIdx);
      continue;
    }
    if (c === "<" && peek(1) === "=") {
      advance();
      advance();
      push("le", "<=", startLine, startCol, startIdx);
      continue;
    }
    if (c === "<") {
      advance();
      push("lt", "<", startLine, startCol, startIdx);
      continue;
    }
    if (c === ">" && peek(1) === "=") {
      advance();
      advance();
      push("ge", ">=", startLine, startCol, startIdx);
      continue;
    }
    if (c === ">") {
      advance();
      push("gt", ">", startLine, startCol, startIdx);
      continue;
    }
    if (c === "&" && peek(1) === "&") {
      advance();
      advance();
      push("and", "&&", startLine, startCol, startIdx);
      continue;
    }
    if (c === "|" && peek(1) === "|") {
      advance();
      advance();
      push("or", "||", startLine, startCol, startIdx);
      continue;
    }
    if (c === "." && peek(1) === ".") {
      advance();
      advance();
      push("dotdot", "..", startLine, startCol, startIdx);
      continue;
    }

    // Arithmetic operators (unary minus is handled by the expression parser).
    if (c === "+") {
      advance();
      push("plus", "+", startLine, startCol, startIdx);
      continue;
    }
    if (c === "-") {
      advance();
      push("minus", "-", startLine, startCol, startIdx);
      continue;
    }
    if (c === "*") {
      advance();
      push("star", "*", startLine, startCol, startIdx);
      continue;
    }
    if (c === "/") {
      advance();
      push("slash", "/", startLine, startCol, startIdx);
      continue;
    }
    if (c === "%") {
      advance();
      push("percent", "%", startLine, startCol, startIdx);
      continue;
    }

    // Number (optionally part of a literal dimension WxH). Numbers are
    // non-negative; negation is a unary operator in expressions.
    if (isDigit(c) || (c === "." && isDigit(peek(1)))) {
      imperial = false;
      const errorsBefore = errors.length;
      let first = scanNum();
      let from = startIdx;
      let fromLine = startLine;
      let fromCol = startCol;
      // A glued fraction `1/2in` (`<number>/<imperial>` with no space) is an inch fraction, not a
      // division: refused as one literal. A spaced `1 / 2in` stays a division.
      const slash = tokens[tokens.length - 1];
      const numer = tokens[tokens.length - 2];
      if (
        imperial &&
        slash?.type === "slash" &&
        slash.end === startIdx &&
        (numer?.type === "number" || numer?.type === "dimension") &&
        numer.end === slash.start &&
        /(?:^|x)[0-9.]+$/.test(numer.value)
      ) {
        errors.length = errorsBefore; // the fraction is ONE refusal, whatever its tail did
        // In 1mx1/2in the numerator is already the height of a single WxH token.
        refuseImperial(numer.start + numer.value.lastIndexOf("x") + 1);
        tokens.length -= 2;
        if (numer.type === "dimension") {
          push("dimension", src.slice(numer.start, i), numer.line, numer.col, numer.start, {
            num: numer.num!,
            num2: 0,
          });
          continue;
        }
        first = 0;
        from = numer.start;
        fromLine = numer.line;
        fromCol = numer.col;
      }
      // Dimension: <num>x<num> (each component may carry its own unit suffix).
      if (peek() === "x" && (isDigit(peek(1)) || (peek(1) === "." && isDigit(peek(2))))) {
        advance(); // consume 'x'
        const second = scanNum();
        push("dimension", src.slice(from, i), fromLine, fromCol, from, { num: first, num2: second });
        continue;
      }
      push("number", src.slice(from, i), fromLine, fromCol, from, { num: first });
      continue;
    }

    // Identifier / keyword
    if (isIdentStart(c)) {
      // Compound relational keywords `right-of` / `left-of` lex as a single
      // ident so the hyphen is not mistaken for subtraction (these are the only
      // hyphenated words in the grammar; everything else keeps `a-b` as `a - b`).
      // Matched only as whole words: `right-of` followed by a non-ident char.
      let j = i;
      while (j < src.length && isIdentPart(src[j]!)) j++;
      const word = src.slice(i, j);
      if ((word === "right" || word === "left") && src[j] === "-") {
        let k = j + 1;
        while (k < src.length && isIdentPart(src[k]!)) k++;
        if (src.slice(j + 1, k) === "of" && !isIdentPart(src[k] ?? "")) {
          while (i < k) advance();
          push("ident", `${word}-of`, startLine, startCol, startIdx);
          continue;
        }
      }
      // Corner-anchor keywords `top-left` / `top-right` / `bottom-left` /
      // `bottom-right` lex as a single ident (same rule as `right-of`), so the
      // hyphen is not mistaken for subtraction in `furniture … anchor top-left`.
      if ((word === "top" || word === "bottom") && src[j] === "-") {
        let k = j + 1;
        while (k < src.length && isIdentPart(src[k]!)) k++;
        const tail = src.slice(j + 1, k);
        if ((tail === "left" || tail === "right") && !isIdentPart(src[k] ?? "")) {
          while (i < k) advance();
          push("ident", `${word}-${tail}`, startLine, startCol, startIdx);
          continue;
        }
      }
      let value = "";
      while (i < src.length && isIdentPart(peek())) value += advance();
      // A DOTTED tail (`west.perimeter`) lexes as one ident — the namespaced name of
      // an element inside a `place`d component instance. Only a dot followed by an
      // identifier START continues the word, so `1..5` (the range operator) and a
      // stray trailing `.` are untouched. Reference positions accept it; declaration
      // positions reject it (`E_DOTTED_DECL`) — see `parser.ts`.
      while (peek() === "." && isIdentStart(peek(1))) {
        value += advance(); // "."
        while (i < src.length && isIdentPart(peek())) value += advance();
      }
      // `axis.3` is one word too, though `.3` would lex as a number: an `x` axis's label is
      // digits. `axis` beside a number with no space between them was never a legal expression.
      if (value === "axis" && peek() === "." && isDigit(peek(1))) {
        value += advance(); // "."
        while (isDigit(peek())) value += advance();
      }
      push("ident", value, startLine, startCol, startIdx);
      continue;
    }

    // Unknown character
    const unexpected: LexError = {
      message: `Unexpected character ${JSON.stringify(c)}`,
      span: { start: startIdx, end: startIdx + 1 },
    };
    // A `;` that ends its line (only blanks, a `#` comment or EOF follow) is the habit of
    // terminating a statement; say so. A `;` mid-line gets no hint.
    if (c === ";" && (newline === "\r" ? /^[ \t]*(#|\r|$)/ : /^[ \t]*(#|\r?\n|$)/).test(src.slice(startIdx + 1))) {
      unexpected.hints = ["statements end at the line break; delete the `;`"];
    }
    report(unexpected);
    advance();
  }

  push("eof", "", line, col, i);
  return {
    tokens,
    errors,
    comments,
    ...(newline === "\r" ? { crOnly: true } : {}),
    ...(imperialCount > 0 ? { imperial: imperialCount } : {}),
  };
}
