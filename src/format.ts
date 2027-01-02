/**
 * `arch fmt` — a deterministic, comment-preserving source formatter.
 *
 * `format(source)` parses to the AST (which now carries comment trivia and a
 * `bodyStart` offset, see T5.1), lowers each statement / expression to the Doc
 * IR ({@link import("./doc.js")}), weaves the captured comments back in by source
 * position, and prints at an 80-column target. It is pure text→text and never
 * throws: on a parse error it returns the source unchanged, so it can never
 * corrupt broken input ({@link formatChecked} says so). Every number literal is
 * printed losslessly, so the text compiles to the same values. Re-running it is a
 * fixpoint (`format(format(x)) === format(x)`).
 *
 * Repair splices only the edited furniture tokens into the original source.
 * Its step meter charges the source length, each indexed fixture
 * and each edit before allocating it, plus the cost of ordering the edits.
 */

import type {
  AxesNode,
  ComponentDef,
  FurnitureNode,
  FurnitureSections,
  ImportNode,
  KeepNode,
  PlanNode,
  SheetTextNode,
  SiteNode,
  SiteNodeWithoutStreet,
  StairNode,
  Statement,
  StripNode,
  TitleNode,
  WallNode,
} from "./ast.js";
import { eachStatement, statementExprs } from "./cursor-walk.js";
import { chargeSteps, exprSpan, withStepMeter } from "./expr.js";
import { refSpanOf } from "./id-spans.js";
import { TITLE_FIELD_KEY } from "./ast.js";
import { expectationsOf } from "./expectation-prefixes.js";
import { KEEP_GRADES, TITLE_FIELDS } from "./grammar/tokens.js";
import { keepGradeOf } from "./keep.js";
import { BOM, type Comment, lex, type Token } from "./lexer.js";
import { parse } from "./parser.js";
import { isNumericThemeKey, type Theme } from "./theme.js";
import { styleKeyFor } from "./theme-style-key.js";
import { concat, type Doc, hardline, indent, join, printDoc } from "./doc.js";
import { type Diagnostic, sourceLineBreak, sourceReprint } from "./diagnostics.js";
// Preserve literal operands. Repair rounds computed coordinates in the cloned tree.
import { escapeStr, exprToSource as exprStr, numLiteral as numStr } from "./expr-source.js";
// The leaf (non-block) statement kinds print through the one shared printer an
// element's own fix producers also lower onto — see `statement-print.ts`'s header.
import { ptStr } from "./statement-print-placed.js";
import {
  sectionedDoc,
  sectionsHeadStr,
  sectionStr,
  stairHeadStr,
  stairPieceStr,
  statementText,
  stripHeadStr,
  stripRoomStr,
  wallHeadStr,
  wallPointStrs,
} from "./statement-print.js";
import { siteBlock } from "./site-block.js";
import { pushAll } from "./many.js";

const PRINT_WIDTH = 80;

/**
 * `s` as an ArchLang string literal, written by the language's own escaper (`escapeStr`, as
 * `finish` writes one). Never `JSON.stringify`: the lexer knows only the `\n`, `\"` and `\\`
 * escapes and reads any other escaped character literally, so JSON's `\t`, `\r` and `\uXXXX`
 * would read back as different text. The printer (`src/doc.ts`) strips trailing blanks only
 * before an LF, which a literal never holds raw, so the literal reads back as exactly `s`.
 */
const quote = (s: string): string => `"${escapeStr(s)}"`;

/** A non-numeric theme/style value: a string (all the parser stores) through {@link quote}. */
const quoteValue = (v: unknown): string => (typeof v === "string" ? quote(v) : JSON.stringify(v));

/** Most spans only locate a value. A few also record that syntax occurred:
 * a rejected arc or duplicate, an explicit north, a scale without paper or
 * an unknown theme base. Compare those flags without comparing coordinates. */
const PRESENCE = new Set(["arcSpan", "dupSpan", "northSpan", "scaleSpan", "themeBaseSpan"]);

/** Compare nested statements and settings by field, independent of clause
 * order. A changed operand can flip a condition even below the drawing lattice. */
function sameTree(a: unknown, b: unknown, repairing: boolean): boolean {
  if (a === b) return true;
  if (!a || !b || typeof a !== "object" || typeof b !== "object") return false;
  if (Array.isArray(a))
    return Array.isArray(b) && a.length === b.length && a.every((v, i) => sameTree(v, b[i], repairing));
  if (Array.isArray(b)) return false;
  const x = a as Record<string, unknown>;
  const y = b as Record<string, unknown>;
  // A coordinate written into the cloned tree by repair can be negative.
  // The parser reads its sign as a unary operator on a positive literal.
  if (repairing && x.t === "num" && typeof x.value === "number" && x.value < 0 && y.t === "unary" && y.op === "-")
    return sameTree({ t: "num", value: -x.value }, y.e, repairing);
  if (x.kind !== y.kind || x.t !== y.t) return false;
  if (x.kind === "keep" && keepGradeOf(a as KeepNode) !== keepGradeOf(b as KeepNode)) return false;
  if (x.kind === "place" && (x.rotate ?? 0) !== (y.rotate ?? 0)) return false;
  const content = (key: string): boolean =>
    key !== "span" &&
    key !== "line" &&
    key !== "col" &&
    (!key.endsWith("Span") || PRESENCE.has(key)) &&
    !(key === "unit" && x.t === "num") &&
    !(key === "rotate" && x.kind === "place") &&
    !(key === "grade" && x.kind === "keep");
  for (const k of Object.keys(x)) {
    if (!content(k)) continue;
    if (PRESENCE.has(k) ? (x[k] !== undefined) !== (y[k] !== undefined) : !sameTree(x[k], y[k], repairing))
      return false;
  }
  for (const k of Object.keys(y)) if (content(k) && y[k] !== undefined && !Object.hasOwn(x, k)) return false;
  return true;
}

/** Keep all plan fields by default, including future settings. Exclude trivia,
 * header offsets and the count of imperial spellings (fmt writes mm). An
 * empty theme block contributes no overrides and may disappear altogether. */
function contentOf({ comments, bodyStart, imperial, components, theme, ...plan }: PlanNode) {
  return { ...plan, theme: theme ?? {}, components: [...components.values()] };
}

// The effective settings on the tree omit overwritten values and unknown
// attributes. A canonical reprint that loses their warnings must retry with
// the written settings, even when it reads back to the same tree.
const warningCodes = (ds: readonly Diagnostic[]) => ds.map((d) => d.code).sort();

/** Internal round-trip check shared by fmt and repair. */
export function readsBack(
  original: PlanNode,
  text: string,
  repairing = false,
  warnings?: readonly Diagnostic[],
): boolean {
  const { plan, diagnostics } = parse(text);
  return (
    !!plan &&
    !diagnostics.some((d) => d.severity === "error") &&
    (!warnings || sameTree(warningCodes(warnings), warningCodes(diagnostics), false)) &&
    sameTree(contentOf(original), contentOf(plan), repairing)
  );
}

/** A repair edits literal coordinates, an inset or a quarter-turn. Copy every
 * gap between their tokens verbatim, including comments and line endings.
 * Converting a room placement to `at` moves `in room` to the statement end. */
function repairSplices(plan: PlanNode, source: string): string | undefined {
  const original = parse(source).plan!;
  const result = withStepMeter(0, () => {
    chargeSteps(source.length);
    const before = new Map<number, FurnitureNode>();
    eachStatement(original, (s) => {
      if (s.kind !== "furniture") return;
      chargeSteps(1);
      before.set(s.span!.start, s);
    });
    const comments = original.comments ?? [];
    const edits: (Range & { text: string })[] = [];
    function replace(span: Range, text: string): void {
      chargeSteps(1);
      edits.push({ start: span.start, end: span.end, text });
    }

    // Repair only writes signed literals. The parsed bounds keep the scan
    // within a single clause. The disjoint clause lengths are prepaid above.
    function numbers(span: Range, first: string | undefined, second?: string): void {
      let sign: Token | undefined;
      let index = 0;
      for (const token of tokensIn(span, comments, source)) {
        if (token.value === "-" || token.value === "+") sign = token;
        if (token.type !== "number") continue;
        const value = index++ === 0 ? first : second;
        if (value !== undefined) {
          // A sign can be the only separator in `rotate-270` or `inset-600`.
          if (sign) {
            const joined = sign.end === token.start && /[a-z]/.test(source[sign.start - 1]!);
            replace(sign, joined ? " " : "");
          }
          replace(token, value);
        }
        sign = undefined;
      }
    }

    eachStatement(plan, (s) => {
      if (s.kind !== "furniture") return;
      const old = before.get(s.span!.start)!;
      const span = refSpanOf(old, "placement");
      if (span && s.at && old.at) {
        const x = sameTree(s.at.x, old.at.x, true) ? undefined : exprStr(s.at.x);
        const y = sameTree(s.at.y, old.at.y, true) ? undefined : exprStr(s.at.y);
        if (x !== undefined || y !== undefined) numbers(span, x, y);
      } else if (span && s.place?.mode === "anchor" && old.place?.mode === "anchor") {
        const inset = s.place.inset;
        if (inset && !sameTree(inset, old.place.inset, true)) {
          if (old.place.inset) numbers(span, exprStr(inset));
          else replace({ start: span.end, end: span.end }, ` inset ${exprStr(inset)}`);
        }
      } else if (span && s.at && old.place) {
        // Keep the last token on its original line: a following `mirror`
        // is only a clause on that line. Retain comments between the words.
        const tokens = tokensIn(span, comments, source);
        let at = "at";
        for (let i = 1; i < tokens.length; i++) {
          const gap = source.slice(tokens[i - 1]!.end, tokens[i]!.start);
          if (/[^ \t]/.test(gap)) at += gap;
        }
        replace(span, (at === "at" ? "at " : at) + ptStr(s.at));
      }
      if (s.rotate && s.rotateSpan && !sameTree(s.rotate, old.rotate, true)) {
        if (old.rotate) numbers(s.rotateSpan, exprStr(s.rotate));
        else replace(s.rotateSpan, ` rotate ${exprStr(s.rotate)}`);
      }
      if (s.at && old.place) {
        // `in` before `size (...)` or `rotate (...)` would make those
        // clauses calls. Append it after any turn inserted at the same offset.
        const end = old.span!.end;
        replace({ start: end, end }, ` in ${s.room}`);
      }
    });
    // Components and the plan body have separate statement arrays.
    chargeSteps(edits.length * Math.ceil(Math.log2(1 + edits.length)));
    edits.sort((a, b) => a.start - b.start);
    let out = "";
    let at = 0;
    for (const edit of edits) {
      out += source.slice(at, edit.start) + edit.text;
      at = edit.end;
    }
    return out + source.slice(at);
  });
  return "value" in result && readsBack(plan, result.value, true) ? result.value : undefined;
}

/** Repair splices the original text. Format tries canonical order, then keeps settings
 * in place. Both candidates must parse back to the intended tree. */
export function checkedPlan(
  plan: PlanNode,
  source: string,
  mode: "fmt" | "repair",
  warnings?: readonly Diagnostic[],
): string | undefined {
  if (mode === "repair") return repairSplices(plan, source);
  // The printer reads gaps and retained source runs in LF. CR-only input can use
  // the same offsets throughout. Values and comment text still come from the AST.
  const printSource = sourceLineBreak(source) === "\r" ? source.replaceAll("\r", "\n") : source;
  // Once the diagnostic list is capped, settings beyond it can disappear
  // without changing any reported code. Start with the written settings.
  const capped = warnings?.some((d) => d.code === "W_DIAGNOSTIC_LIMIT");
  for (const inPlace of capped ? [true] : [false, true]) {
    const formatted = formatPlan(plan, printSource, inPlace);
    if (readsBack(plan, formatted, false, warnings)) return formatted;
  }
  return undefined;
}

/** The returned text and whether it was safe to format. */
export interface FormatResult {
  /** The canonical source, or the input verbatim when it was refused. */
  formatted: string;
  /** `false` when the source or its reprint was refused and nothing changed. */
  parsed: boolean;
  /** The input failed to parse, or the formatted text failed the read-back check. */
  refusal?: "parse" | "readback";
  /** The LF reprint was safe, but restoring CR would split a literal. */
  lineEndingConflict?: true;
  /** The diagnostics explaining refusal, or `[]` on success. */
  diagnostics: Diagnostic[];
}

/**
 * {@link format} that also says whether it refused (AF6): `arch fmt` reports `parsed: false` and
 * diagnostics instead of a silent verbatim copy. A reprint must parse back into the
 * same statements. If moving settings would join two neighbors, try once with settings
 * in place. Never report offsets from a rejected reprint against the original source.
 * The default reprint uses LF. Set `preserveLineEndings` to retain CR or CRLF
 * and to match mixed LF and CRLF lines on a best-effort basis.
 */
export function formatChecked(source: string): FormatResult;
/** Format with parse and readback diagnostics. Output uses LF by default.
 * Set `preserveLineEndings` to retain CR or CRLF and match mixed endings on a best-effort basis. */
export function formatChecked(source: string, options?: { preserveLineEndings?: boolean }): FormatResult;
export function formatChecked(source: string, options?: { preserveLineEndings?: boolean }): FormatResult {
  return formatWithReadback(source, options?.preserveLineEndings ? sourceReprint : undefined);
}

// The playground calls format() with LF output. Keep the mixed-ending matcher
// out of its bundle by passing it only from the opt-in entry above.
function formatWithReadback(source: string, restoreEndings?: typeof sourceReprint): FormatResult {
  const { plan, diagnostics } = parse(source);
  // Never reformat broken input — a parse error could mean we'd drop or mangle
  // something. Return it verbatim (idempotent: a clean file re-formats to itself).
  if (!plan || diagnostics.some((d) => d.severity === "error"))
    return { formatted: source, parsed: false, refusal: "parse", diagnostics: [...diagnostics] };
  // Every number `format()` prints is a literal the author wrote, so it prints losslessly:
  // the text reads back as the same double, never rounded to 0.001 mm (M.8).
  const printed = checkedPlan(plan, source, "fmt", diagnostics);
  const formatted = restoreEndings && printed !== undefined ? restoreEndings(source, printed) : printed;
  if (formatted !== undefined) return { formatted, parsed: true, diagnostics: [] };
  return {
    formatted: source,
    parsed: false,
    refusal: "readback",
    ...(printed !== undefined ? { lineEndingConflict: true } : {}),
    diagnostics: [
      {
        severity: "error",
        code: "E_PARSE",
        message: "Formatting would change how the plan is read. The source was left unchanged.",
      },
    ],
  };
}

/** Format ArchLang source. A refused edit returns the input unchanged. */
export function format(source: string): string;
/** Ask for the full result through the same lazy entry as the playground's Format button. */
export function format(source: string, options: { checked: true }): FormatResult;
export function format(source: string, options?: { checked: true }): string | FormatResult {
  const result = formatWithReadback(source);
  return options?.checked ? result : result.formatted;
}

// ---- statements → Doc ----

const BLOCK_KINDS = new Set(["for", "if", "while", "level", "zone"]);

type Range = { start: number; end: number };

/** The first index in `sorted` whose `at` is past `offset`; its length when none is. */
function firstAfter<T>(sorted: readonly T[], at: (x: T) => number, offset: number): number {
  let lo = 0;
  for (let hi = sorted.length; lo < hi; ) {
    const mid = (lo + hi) >> 1;
    if (at(sorted[mid]!) > offset) hi = mid;
    else lo = mid + 1;
  }
  return lo;
}

function hasComment(span: Range, comments: readonly Comment[]): boolean {
  const c = comments[firstAfter(comments, (t) => t.span.start, span.start)];
  return c !== undefined && c.span.start < span.end;
}

/** The comments written inside `span`, found without reading the others. */
const commentsIn = (span: Range, comments: readonly Comment[]): Comment[] =>
  comments.slice(
    firstAfter(comments, (c) => c.span.start, span.start),
    firstAfter(comments, (c) => c.span.start, span.end - 1),
  );

/** A plan's tokens, by its comment list: `lex`'s own memo hashes the whole source on every read. */
const TOKENS = new WeakMap<readonly Comment[], readonly Token[]>();

function planTokens(comments: readonly Comment[], source: string): readonly Token[] {
  let tokens = TOKENS.get(comments);
  if (!tokens) {
    tokens = lex(source).tokens;
    TOKENS.set(comments, tokens);
  }
  return tokens;
}

/** The tokens of `source` inside `span`; `comments` is the plan's whole list. */
function tokensIn(span: Range, comments: readonly Comment[], source: string): Token[] {
  const tokens = planTokens(comments, source);
  return tokens.slice(
    firstAfter(tokens, (t) => t.start, span.start - 1),
    firstAfter(tokens, (t) => t.start, span.end - 1),
  );
}

/** The index of the `{` that the last `}` of `tokens` closes; -1 when there is none. */
function lastBlockOpen(tokens: readonly Token[]): number {
  let depth = 0;
  for (let i = tokens.length - 1; i >= 0; i--) {
    if (tokens[i]!.type === "rcurly") depth++;
    else if (tokens[i]!.type === "lcurly" && --depth === 0) return i;
  }
  return -1;
}

/**
 * A statement with its place in the source. `block` when the comments inside it are in its own
 * `doc`; any other comment inside it moves beside it, to the next line of the enclosing block.
 */
function slotsOf(s: Statement, comments: Comment[], source: string): Slot[] {
  const element = slotOf(s, comments, source);
  const prefixes = expectationsOf(s).map(({ span, code, reason }): Slot => {
    // Let the ordinary comment weaver keep trivia between prefix and element.
    // Move comments inside the prefix above it, ahead of any trailing comment.
    const inside = commentsIn(span, comments);
    const line = "expect " + code + " reason " + quote(reason);
    const doc = inside.length ? join(hardline, [...inside.map((c) => c.text), line]) : line;
    return { ...span, block: true, doc };
  });
  return [...prefixes, element];
}

function slotOf(s: Statement, comments: Comment[], source: string): Slot {
  // The parser retains only a marker for these rejected clauses, not all
  // their operands. Keep the complete statement, including internal comments.
  if (
    s.span &&
    ((s.kind === "fence" && s.arcSpan) || (s.kind === "furniture" && (s.clear?.dupSpan || s.seating?.dupSpan)))
  )
    return verbatim(s.span.start, s.span.end, source);
  const woven =
    s.kind === "wall"
      ? wallDoc(s, comments, source)
      : s.kind === "furniture" && s.sections
        ? sectionsDoc(s, s.sections, comments, source)
        : s.kind === "strip"
          ? stripDoc(s, comments, source)
          : BLOCK_KINDS.has(s.kind) || (s.kind === "stair" && s.pieces !== undefined)
            ? statementDoc(s, comments, source)
            : undefined;
  // A standalone comment can split an expression too. Check the parser's
  // spans before flattening a leaf. Blocks handle their own headers.
  const { start, end } = s.span!;
  if (woven === undefined && hasComment(s.span!, comments)) {
    if (s.kind === "let" || s.kind === "assign") return { ...verbatim(start, end, source), statement: s };
    for (const expr of statementExprs(s)) {
      const span = exprSpan(expr);
      if (span && hasComment(span, comments)) return { ...verbatim(start, end, source), statement: s };
    }
  }
  return { start, end, statement: s, block: woven !== undefined, doc: woven ?? statementDoc(s, comments, source) };
}

/** Build the `{ … }` Doc for a block body, weaving in its inner comments. */
function blockDoc(stmts: Statement[], span: Range, comments: Comment[], source: string, head?: string): Doc {
  return slotsDoc(
    stmts.flatMap((s) => slotsOf(s, comments, source)),
    span,
    comments,
    source,
    head,
  );
}

/** The `{ … }` Doc of `slots`, weaving in the comments inside `span`. */
function slotsDoc(slots: Slot[], span: Range, comments: Comment[], source: string, head?: string, open?: number): Doc {
  let prefix: Doc = head ?? "";
  // A comment before the opening brace belongs to the header. Look for
  // the matching brace only when a comment precedes the first item.
  if (head && hasComment({ start: span.start, end: slots[0]?.start ?? span.end }, comments)) {
    if (open === undefined) {
      const tokens = tokensIn(span, comments, source);
      open = tokens[lastBlockOpen(tokens)]?.start;
    }
    if (open !== undefined && hasComment({ start: span.start, end: open }, comments)) {
      prefix = verbatim(span.start, open, source, tokensIn({ start: span.start, end: open }, comments, source)).doc;
      span = { start: open, end: span.end };
    }
  }
  const lines = weaveSlots(slots, commentsIn(span, comments), source);
  return concat([
    prefix,
    lines.length ? concat(["{", indent(concat([hardline, join(hardline, lines)])), hardline, "}"]) : "{ }",
  ]);
}

/** A block `stair`: printed here rather than by the leaf printer so its comments stay inside it. */
function stairDoc(s: StairNode, comments: Comment[], source: string): Doc {
  const slots = s.pieces!.map((p) => ({ start: p.span.start, end: p.span.end, block: false, doc: stairPieceStr(p) }));
  return slotsDoc(slots, s.span!, comments, source, stairHeadStr(s) + " ");
}

/** A piece with a `sections` block, the comments beside its sections kept there. A comment anywhere else in it keeps
 *  the whole statement as written. */
function sectionsDoc(s: FurnitureNode, block: FurnitureSections, comments: Comment[], source: string): Doc {
  const beside = commentsIn(block.span, comments).filter(
    (c) => !block.items.some((i) => c.span.start > i.span.start && c.span.start < i.span.end),
  );
  const open = tokensIn(block.span, comments, source).find((t) => t.start >= block.headSpan.end)!.start;
  if (beside.length < commentsIn(s.span!, comments).length || (beside[0]?.span.start ?? open) < open)
    return verbatim(s.span!.start, s.span!.end, source).doc;
  const { sections: _, ...own } = s;
  const slots = block.items.map((i) => ({ start: i.span.start, end: i.span.end, block: false, doc: sectionStr(i) }));
  return sectionedDoc(
    statementText(own),
    slotsDoc(slots, { start: open, end: block.span.end }, comments, source, sectionsHeadStr(block)),
  );
}

/** Weave a `strip` with comments or a blank between rooms, as for wall points. */
function stripDoc(s: StripNode, comments: Comment[], source: string): Doc | undefined {
  if (
    !hasComment(s.span!, comments) &&
    !s.rooms.some((r, i) => i > 0 && gapHasBlank(s.rooms[i - 1]!.span!.end, r.span!.start, source))
  )
    return undefined;
  const slots = s.rooms.map((r) => ({ start: r.span!.start, end: r.span!.end, block: false, doc: stripRoomStr(r) }));
  return slotsDoc(slots, s.span!, comments, source, stripHeadStr(s) + " ");
}

/**
 * A `wall` with comments or point groups separated by blanks, one point a line. A point has no
 * span, so the points are found again in the tokens: an `arc` clause by its own span, any other
 * `( … )` and the word `close`. Should that not find what the statement holds, the wall prints plain.
 */
function wallDoc(s: WallNode, comments: Comment[], source: string): Doc | undefined {
  if (s.relation) return undefined;
  const commented = hasComment(s.span!, comments);
  if (!commented && !gapHasBlank(s.span!.start, s.span!.end, source)) return undefined;
  const arcs = (s.arcs ?? []).flatMap((a) => (a?.span ? [a.span] : []));
  const tokens = tokensIn(s.span!, comments, source);
  const at: Range[] = [];
  let depth = 0;
  let k = 0;
  // The last block: a clause before the points may hold an `if` expression's.
  const open = lastBlockOpen(tokens);
  if (open < 0) return undefined;
  for (let i = open + 1; i < tokens.length; i++) {
    const t = tokens[i]!;
    while (k < arcs.length && t.start >= arcs[k]!.end) k++;
    if (k < arcs.length && t.start >= arcs[k]!.start) {
      if (t.start === arcs[k]!.start) at.push(arcs[k]!);
    } else if (t.type === "lparen") {
      if (depth++ === 0) at.push({ start: t.start, end: t.end });
    } else if (t.type === "rparen") {
      if (--depth === 0) at[at.length - 1]!.end = t.end;
    } else if (depth === 0 && t.type === "ident") at.push({ start: t.start, end: t.end });
  }
  // A blank in the header or within a point disappears on reprint.
  // Only gaps between entries can keep the multiline layout on pass two.
  if (!commented && !at.some((p, i) => i > 0 && gapHasBlank(at[i - 1]!.end, p.start, source))) return undefined;
  const docs = wallPointStrs(s);
  if (docs.length !== at.length) return undefined;
  const slots = docs.map((doc, i) => ({ ...at[i]!, block: false, doc }));
  return slotsDoc(slots, s.span!, comments, source, wallHeadStr(s) + " ", tokens[open]!.start);
}

/**
 * Where an `if`'s first block ends, just past its `}`: a comment before that is the first block's.
 * Read from the end, before the `else` of the second block: the condition may hold an `if`
 * expression with blocks of its own.
 */
function thenEnd(span: Range, comments: readonly Comment[], source: string): number {
  const tokens = tokensIn(span, comments, source);
  return tokens[lastBlockOpen(tokens) - 2]?.end ?? span.end;
}

function statementDoc(s: Statement, comments: Comment[], source: string): Doc {
  switch (s.kind) {
    case "for":
      return blockDoc(s.body, s.span!, comments, source, `for ${s.varName} in ${exprStr(s.iter)} `);
    case "while":
      return blockDoc(s.body, s.span!, comments, source, `while ${exprStr(s.cond)} `);
    case "if": {
      // Each block weaves its own comments (RM9.525); one beside the word `else` is the second's.
      const { start, end } = s.span!;
      const mid = s.else && commentsIn(s.span!, comments).length > 0 ? thenEnd(s.span!, comments, source) : end;
      const parts: Doc[] = [blockDoc(s.then, { start, end: mid }, comments, source, `if ${exprStr(s.cond)} `)];
      if (s.else) parts.push(" else ", blockDoc(s.else, { start: mid - 1, end }, comments, source));
      return concat(parts);
    }
    case "level":
      // `level <n> ["Name"] { … }` — a storey. Formatted like any other block so the
      // multi-storey shape survives `fmt` untouched (dropping it would silently merge two
      // floors into one drawing).
      return blockDoc(
        s.body,
        s.span!,
        comments,
        source,
        `level ${numStr(s.level)}${s.name !== undefined ? ` ${quote(s.name)}` : ""}` +
          `${s.height !== undefined ? ` height ${exprStr(s.height)}` : ""}` +
          `${s.slab !== undefined ? ` slab ${exprStr(s.slab)}` : ""}` +
          `${s.clear !== undefined ? ` clear ${exprStr(s.clear)}` : ""} `,
      );
    case "zone":
      // `zone <id> ["Label"] [fill "#rrggbb"] { … }` — a wing/department grouping. Formatted like any other
      // block: dropping the wrapper would silently erase the plan's declared grouping
      // (and, with `schedule rooms`, the table's group headings).
      return blockDoc(
        s.body,
        s.span!,
        comments,
        source,
        // The colour in the author's own spelling, upper or lower case.
        `zone ${s.id}${s.label !== undefined ? ` ${quote(s.label)}` : ""}` +
          `${s.fill !== undefined ? ` fill ${quote(s.fill)}` : ""} `,
      );
    case "error":
      // Re-emit the broken region verbatim — formatting must never corrupt it.
      return s.span ? source.slice(s.span.start, s.span.end) : "";
    case "stair":
      if (s.pieces) return stairDoc(s, comments, source);
      return statementText(s);
    default:
      // Every other (non-block) kind prints through the shared leaf printer.
      return statementText(s);
  }
}

// ---- plan-level constructs ----

function importDoc(imp: ImportNode): Doc {
  // Whole-file instantiation has no item list — the file IS the component.
  if (imp.wholeAs !== undefined) return `import ${quote(imp.spec)} as ${imp.wholeAs}`;
  const items = imp.star ? "*" : imp.items.map((it) => (it.alias ? `${it.name} as ${it.alias}` : it.name)).join(", ");
  return `import ${quote(imp.spec)}: ${items}`;
}

function componentDoc(def: ComponentDef, comments: Comment[], source: string): Doc {
  return blockDoc(def.body, def.span!, comments, source, `component ${def.name}(${def.params.join(", ")}) `);
}

/** One row of a block whose rows print in a fixed order, whatever order they were written in. */
interface Row {
  key: string;
  doc: Doc;
}

/**
 * The lines of a block of `rows`, with the comments inside `span` beside the row they were written
 * beside (RM9.525): on the row's line when it ended that line, above it when it stood inside the row
 * or before it, else at the end. The
 * rows of one key print as one, so a second comment that ended such a line goes above. `starts` is
 * the key a token begins a written row of, if it does.
 */
function rowLines(
  rows: readonly Row[],
  starts: (tokens: readonly Token[], i: number) => string | undefined,
  span: Range,
  comments: readonly Comment[],
  source: string,
): Doc[] {
  const inside = commentsIn(span, comments);
  if (inside.length === 0) return rows.map((r) => r.doc);
  const written: Array<Range & { key: string }> = [];
  const tokens = tokensIn(span, comments, source);
  for (let i = tokens.findIndex((t) => t.type === "lcurly") + 1; i < tokens.length - 1; i++) {
    const { start, end } = tokens[i]!;
    const key = starts(tokens, i);
    if (key !== undefined) written.push({ key, start, end });
    else if (written.length > 0) written[written.length - 1]!.end = end;
  }
  const lead = new Map<string, string[]>();
  const trail = new Map<string, string>();
  const footer: string[] = [];
  let next = 0;
  for (const c of inside) {
    while (next < written.length && written[next]!.start < c.span.start) next++;
    const prev = written[next - 1];
    const row = prev && (prev.end > c.span.start || sameLine(prev.end, c.span.start, source)) ? prev : written[next];
    if (!row) footer.push(c.text);
    else if (row === prev && row.end <= c.span.start && !trail.has(row.key)) trail.set(row.key, c.text);
    else (lead.get(row.key) ?? lead.set(row.key, []).get(row.key)!).push(c.text);
  }
  const lines: Doc[] = [];
  for (const r of rows) {
    pushAll(lines, lead.get(r.key) ?? []);
    const t = trail.get(r.key);
    lines.push(t === undefined ? r.doc : concat([r.doc, "  ", t]));
  }
  pushAll(lines, footer);
  return lines;
}

function titleDoc(title: TitleNode, comments: readonly Comment[], source: string): Doc {
  const fields: Row[] = [];
  // Every field of `TITLE_FIELDS`, in its order, each quoted by the language's own escaper.
  for (const word of TITLE_FIELDS) {
    const v = title[TITLE_FIELD_KEY[word]];
    if (v === undefined) continue;
    fields.push({ key: word, doc: `${word} ${quote(v)}` });
  }
  const lines = rowLines(
    fields,
    (ts, i) => (ts[i]!.type === "ident" ? ts[i]!.value : undefined),
    title.span!,
    comments,
    source,
  );
  if (lines.length === 0) return "title { }";
  return concat(["title {", indent(concat([hardline, join(hardline, lines)])), hardline, "}"]);
}

/** `sheet text { … }`: one entry a line, in written order, with the comments between them. */
function sheetTextDoc(block: SheetTextNode, comments: readonly Comment[], source: string): Doc {
  const { start, end } = block.span;
  const slots = block.entries.map(
    (e): Slot => ({ start: e.span.start, end: e.span.end, block: false, doc: `${e.key} ${quote(e.value)}` }),
  );
  const inside = comments.filter((c) => c.span.start > start && c.span.start < end);
  const lines = weaveSlots(slots, inside, source);
  return concat(["sheet text {", indent(concat([hardline, join(hardline, lines)])), hardline, "}"]);
}

/** `axes { x at … y at … }` — one row per direction, only the rows that exist.
 *  Positions keep their authored expressions (`W`, `2*W`), never their values. */
function axesDoc(axes: AxesNode, comments: readonly Comment[], source: string): Doc {
  const rows: Row[] = [];
  if (axes.x.length) rows.push({ key: "x", doc: `x at ${axes.x.map(exprStr).join(", ")}` });
  if (axes.y.length) rows.push({ key: "y", doc: `y at ${axes.y.map(exprStr).join(", ")}` });
  const lines = rowLines(
    rows,
    (ts, i) => (ts[i]!.type === "ident" && ts[i + 1]?.value === "at" ? ts[i]!.value : undefined),
    axes.span!,
    comments,
    source,
  );
  if (lines.length === 0) return "axes { }";
  return concat(["axes {", indent(concat([hardline, join(hardline, lines)])), hardline, "}"]);
}

/** `site { street … hemisphere … }` — both fields always, on their own lines. A site with no
 *  `street` (RM-D144) prints its `hemisphere` only when it wrote one, which then has no default. */
function siteDoc(site: SiteNode | SiteNodeWithoutStreet): Doc {
  const rows: Doc[] =
    "street" in site
      ? [`street ${site.street}`, `hemisphere ${site.hemisphere}`]
      : site.hemisphere !== undefined
        ? [`hemisphere ${site.hemisphere}`]
        : [];
  // The lot line, when one was written, on its own row after the two orientation fields —
  // the order the parser reads them in, so `fmt` is a fixed point.
  if (site.boundary) rows.push(`boundary ${site.boundary.map(ptStr).join(" ")}`);
  // The constant ground level (BW11), last, as the parser reads it.
  if (site.ground !== undefined) rows.push(`ground ${numStr(site.ground)}`);
  // ±0's absolute elevation and its vertical datum (BW15.1), after it, in `SITE_FIELDS` order.
  if (site.datum !== undefined) rows.push(`datum ${numStr(site.datum.mm)} ${quote(site.datum.system)}`);
  // The terrain (BW15.2), last: one `tri` per line, its points in the order written.
  if (site.terrain) {
    const tris = site.terrain.tris.map(
      (t) => `tri ${t.pts.map((p) => `(${numStr(p.x)}, ${numStr(p.y)}, ${numStr(p.z)})`).join(" ")}`,
    );
    rows.push(concat(["terrain {", indent(concat([hardline, join(hardline, tris)])), hardline, "}"]));
  }
  return concat(["site {", indent(concat([hardline, join(hardline, rows)])), hardline, "}"]);
}

function themeDoc(plan: PlanNode): Doc | undefined {
  const entries = Object.entries(plan.theme ?? {});
  const base = plan.themeBase ? ` ${plan.themeBase}` : "";
  if (entries.length === 0) return base ? `theme${base}` : undefined;
  const lines = entries.map(([k, v]) => `${k}: ${isNumericThemeKey(k as never) ? numStr(v as number) : quoteValue(v)}`);
  return concat([`theme${base} {`, indent(concat([hardline, join(hardline, lines)])), hardline, "}"]);
}

/** `style <kind> { … }`.
 *
 *  The keys stored on `plan.styles` are CANONICAL Theme keys (`wallStroke`), but the
 *  grammar only accepts the FRIENDLY attribute the author wrote (`stroke`) — so every key
 *  is mapped back through `styleKeyFor` before printing. Printing the canonical key made
 *  `fmt` non-idempotent in the loudest possible way: the re-parse rejected each key with
 *  `W_UNKNOWN_STYLE_KEY` and `format(format(src))` emitted an EMPTY block, so a formatted
 *  file rendered with different colours than the file it was formatted from. A key with no
 *  friendly spelling for this kind falls back to the raw key — a wrong-looking key a reader
 *  can still see beats a silently deleted line. */
function styleDoc(kind: string, st: Record<string, unknown>): Doc {
  const lines = Object.entries(st).map(([k, v]) => {
    const friendly = styleKeyFor(kind, k as keyof Theme) ?? k;
    return `${friendly}: ${isNumericThemeKey(k as never) ? numStr(v as number) : quoteValue(v)}`;
  });
  return concat([`style ${kind} {`, indent(concat([hardline, join(hardline, lines)])), hardline, "}"]);
}

// ---- comment weaving ----

interface Slot {
  start: number;
  end: number;
  block: boolean;
  statement?: Statement;
  doc: Doc;
}

/** A raw slot owns its comments. Like printed Docs it uses LF internally. */
function verbatim(start: number, end: number, source: string, tokens?: readonly Token[]): Slot {
  const lines = source.slice(start, end).split("\n");
  // The lexer drops every CR before LF. Strip interleaved trailing blanks
  // too, since the Doc printer would otherwise expose another CR on pass two.
  for (let i = 0; i < lines.length - 1; i++) {
    const line = lines[i]!;
    let n = line.length;
    while (line[n - 1] === "\r" || line[n - 1] === " " || line[n - 1] === "\t") n--;
    lines[i] = line.slice(0, n);
  }
  if (tokens) {
    // Every retained header or setting starts on its first token. Count
    // only real braces so strings and comments cannot change indentation.
    const firstLine = tokens[0]!.line;
    let depth = 0;
    let cursor = 0;
    for (let i = 0; i < lines.length; i++) {
      const line = firstLine + i;
      const first = tokens[cursor];
      const closes = first?.line === line && first.type === "rcurly";
      lines[i] = "  ".repeat(closes ? depth - 1 : depth) + lines[i]!.trimStart();
      while (tokens[cursor]?.line === line) {
        const token = tokens[cursor++]!;
        if (token.type === "lcurly") depth++;
        if (token.type === "rcurly") depth--;
      }
    }
  }
  const doc = tokens ? join(hardline, lines) : lines.join("\n");
  return { start, end, block: true, doc };
}

const sameLine = (a: number, b: number, src: string): boolean =>
  !src.slice(Math.min(a, b), Math.max(a, b)).includes("\n");
// A blank line in the gap — tolerant of CRLF (`\r\n\r\n`) as well as LF.
const gapHasBlank = (a: number, b: number, src: string): boolean => b > a && /\r?\n[ \t]*\r?\n/.test(src.slice(a, b));

/** Is there code on this line before the comment? */
function inline(c: Comment, source: string): boolean {
  let at = c.span.start;
  while (source[at - 1] === " " || source[at - 1] === "\t") at--;
  return at > 0 && source[at - 1] !== "\n";
}

/**
 * Interleave `comments` with `slots` (in source order), returning the body's
 * lines as Docs (with `""` entries for blank lines). A comment on the same line
 * as the slot before it is a trailing comment; otherwise it leads the next slot.
 * Comments inside a nested block slot are left to that block's own recursion.
 */
function weaveSlots(slots: Slot[], comments: Comment[], source: string): Doc[] {
  const leading = new Map<number, Comment[]>();
  const trailing = new Map<number, Comment[]>();
  const footer: Comment[] = [];
  let next = 0;
  const add = (m: Map<number, Comment[]>, i: number, c: Comment): void => {
    (m.get(i) ?? m.set(i, []).get(i)!).push(c);
  };

  for (const c of comments) {
    // The slots are in source order and never overlap, and neither do the comments.
    while (next < slots.length && slots[next]!.start <= c.span.start) {
      const slot = slots[next]!;
      // Leaf printers return one string without token offsets. A point or
      // an inline comment needs its original tokens. Decide for the entire
      // leaf before placing even its first standalone comment.
      if (!slot.block && c.span.start < slot.end) {
        if (!slot.statement || commentsIn(slot, comments).some((t) => inline(t, source)))
          slots[next] = { ...slot, ...verbatim(slot.start, slot.end, source) };
      }
      next++;
    }
    const before = slots[next - 1];
    if (before && c.span.start < before.end) {
      if (before.block) continue; // handled by recursion or retained text
      // A standalone comment between clauses still splits the following gap.
    } else if (before && !trailing.has(next - 1) && sameLine(before.end, c.span.start, source)) {
      add(trailing, next - 1, c);
      continue;
    }
    if (next < slots.length) add(leading, next, c);
    else footer.push(c);
  }

  const lines: Doc[] = [];
  // Each standalone comment splits the gap before the next statement (or the
  // end of the body). A blank on either side survives once, even across a
  // setting that has moved to the header.
  const standalone = (group: Comment[], prev?: Slot, following?: Slot): void => {
    let end = prev?.end;
    for (const c of group) {
      if (end !== undefined && gapHasBlank(end, c.span.start, source)) lines.push("");
      lines.push(c.text);
      end = c.span.end;
    }
    if (end !== undefined && following && gapHasBlank(end, following.start, source)) lines.push("");
  };
  slots.forEach((s, i) => {
    standalone(leading.get(i) ?? [], slots[i - 1], s);
    // Hoisting a setting can leave a grade-named call or assignment right after a keep.
    // The parser takes a trailing grade first, so make the default explicit at that boundary.
    let doc = s.doc;
    const keep = s.statement;
    const following = slots[i + 1]?.statement;
    if (
      keep?.kind === "keep" &&
      !keep.grade &&
      (following?.kind === "instance" || following?.kind === "assign") &&
      (KEEP_GRADES as readonly string[]).includes(following.name)
    ) {
      doc = concat([doc, " ", keepGradeOf(keep)]);
    }
    const tr = trailing.get(i) ?? [];
    lines.push(tr.length ? concat([doc, "  ", tr.map((t) => t.text).join("  ")]) : doc);
  });
  standalone(footer, slots.at(-1));
  return lines;
}

// ---- plan assembly ----

function northStr(n: PlanNode["north"]): string {
  return typeof n === "object" ? numStr(n.deg) : n;
}

/** Settings occupy the gaps between the plan's span-bearing statements.
 * Scan the tokens once. A readback retry can keep whole runs in place
 * even for overwritten writes that have no remaining AST node. */
function settingRuns(slots: Slot[], plan: PlanNode, source: string): Token[][] {
  const tokens = tokensIn({ start: plan.bodyStart!, end: source.length }, plan.comments!, source);
  const runs: Token[][] = [];
  let i = 0;
  const gapBefore = (limit: number): void => {
    const first = i;
    while (i < tokens.length && tokens[i]!.start < limit) i++;
    if (first < i) runs.push(tokens.slice(first, i));
  };
  for (const slot of slots) {
    gapBefore(slot.start);
    while (i < tokens.length && tokens[i]!.start < slot.end) i++;
  }
  gapBefore(tokens.at(-1)!.start);
  return runs;
}

type Rows = Map<string, Doc | undefined>;

/** Match each written setting to its canonical row before hoisting.
 * Only an interior comment needs the setting's own tokens. A merged or
 * overwritten setting without a unique row can still use the in-place path. */
function attachSettings(
  runs: Token[][],
  plan: PlanNode,
  source: string,
  comments: Comment[],
  settings: Rows,
  sections: Rows,
  fileNotes: Map<number, Doc[]>,
): Comment[] | undefined {
  const tokens = planTokens(plan.comments!, source);
  const words = new Set([...settings.keys(), ...sections.keys()].map((key) => key.split(" ", 1)[0]));
  const taken = new Set<Comment>();
  const seen = new Set<string>();
  let note = 0;
  for (const run of runs) {
    let header = false;
    let position = 0;
    let i = 0;
    while (i < run.length) {
      const first = i;
      const { start, value: word } = run[i++]!;
      // A height expression may itself mention any setting. A theme
      // name or style kind is a value even if it spells a keyword.
      if (word === "height" && plan.heightSpan?.start === start) {
        const end = (plan.clearSpan ?? plan.heightSpan).end;
        while (i < run.length && run[i]!.start < end) i++;
      } else {
        if ((word === "theme" || word === "style") && run[i]?.type === "ident") i++;
        let depth = 0;
        while (i < run.length) {
          const token = run[i]!;
          if (!depth && token.type === "ident" && words.has(token.value)) break;
          if (token.type === "lcurly") depth++;
          if (token.type === "rcurly") depth--;
          i++;
        }
      }
      const last = run[i - 1]!;
      const end = last.end;
      const arg = run[first + 1]?.value;
      let key = word;
      if (word === "schedule" || word === "style" || (word === "theme" && arg === "from")) key += " " + arg;
      if (word === "show") key += " " + last.value;
      if (word === "notes") {
        key += " " + note;
        note += i - first - 1;
      }
      const rows = settings.has(key) ? settings : sections;
      if (!rows.has(key) || seen.has(key)) return undefined;
      seen.add(key);
      const at = firstAfter(comments, (c) => c.span.start, start);
      let after = at;
      while (after < comments.length && comments[after]!.span.start < end) taken.add(comments[after++]!);
      const tail = comments[after];
      let next = end;
      while (source[next] === " " || source[next] === "\t") next++;
      const trailing = tail?.span.start === next;
      const leading: Doc[] = [];
      // Keep the contiguous group immediately above this setting.
      // Stop at the previous token even when that was a body statement.
      const previous = run[first - 1] ?? tokens[firstAfter(tokens, (t) => t.end, start) - 1]!;
      let before = start;
      let j = at;
      while (j > 0) {
        const c = comments[j - 1]!;
        if (c.span.start < previous.end || inline(c, source) || gapHasBlank(c.span.end, before, source)) break;
        leading.push(c.text);
        taken.add(c);
        before = c.span.start;
        j--;
      }
      // Detached notes in the opening run stay at the same position
      // between rows, independently of the order of the settings. Later
      // detached notes stay between statements for weaveSlots.
      if (!first) header = previous.end === plan.bodyStart;
      if (header && j && comments[j - 1]!.span.start > previous.end) {
        const from = firstAfter(comments, (c) => c.span.start, previous.end);
        const detached = comments.slice(from, j).filter((c) => !taken.has(c));
        if (detached.length) {
          const gap = fileNotes.get(position) ?? [];
          if (position && !gap.length && gapHasBlank(previous.end, detached[0]!.span.start, source)) gap.push("");
          for (const c of detached) taken.add(c);
          pushAll(gap, weaveSlots([], detached, source));
          gap.push("");
          fileNotes.set(position, gap);
        }
      }
      // Count the rows formatPlan will visit. Plain notes expand to
      // one row per string. Notes with comments are joined below.
      if (!leading.length && at === after && !trailing) {
        if (rows.get(key)) position += word === "notes" ? i - first - 1 : 1;
        continue;
      }
      position++;
      let doc = rows.get(key);
      if (at !== after) {
        doc = verbatim(start, end, source, run.slice(first, i)).doc;
        if (word === "notes") for (let j = 1; j < i - first - 1; j++) rows.delete("notes " + (note - j));
      } else {
        // Preserve the final token of a short form when a comment follows it.
        if (word === "grid" && !doc) doc = "grid 0";
        if (word === "paper" && i - first === 2 && trailing) doc = "paper " + last.value;
        if (word === "dims" && i - first === 2 && trailing) doc = "dims auto";
        if (word === "notes" && i - first > 2) {
          const notes: Doc[] = [doc!];
          for (let j = note - (i - first - 2); j < note; j++) {
            notes.push(rows.get("notes " + j)!);
            rows.delete("notes " + j);
          }
          doc = join(hardline, notes);
        }
      }
      if (!doc) return undefined;
      if (leading.length) doc = join(hardline, [...leading.reverse(), doc]);
      if (trailing) {
        taken.add(tail);
        doc = concat([doc, "  ", tail.text]);
      }
      rows.set(key, doc);
    }
  }
  // Only after all runs do we know whether units was written. Leave
  // file notes at position zero ahead of implicit units. Shift later
  // gaps from the end so adjacent positions never overwrite each other.
  if (!seen.has("units")) {
    for (const [position, gap] of [...fileNotes].reverse()) {
      if (position === 0) continue;
      fileNotes.delete(position);
      fileNotes.set(position + 1, gap);
    }
  }
  return comments.filter((c) => !taken.has(c));
}

export function formatPlan(plan: PlanNode, source: string, inPlace = false): string {
  const comments = plan.comments ?? [];

  // Header settings, in canonical order (no spans → emitted at the top).
  const settings: Rows = new Map();
  settings.set("units", "units mm");
  settings.set("grid", plan.grid !== 0 ? `grid ${numStr(plan.grid)}` : undefined);
  // `paper` precedes `scale`: it is what makes the scale operative (src/sheet.ts), so
  // it reads as the sheet declaration the scale hangs off. Orientation is always
  // emitted — the default is a real choice a reader should not have to remember.
  if (plan.paper) settings.set("paper", `paper ${plan.paper.size} ${plan.paper.orientation}`);
  const hide = plan.hide;
  const hidden = (mark: keyof NonNullable<typeof hide>): string => (hide?.[mark] ? " hidden" : "");
  if (plan.scale) settings.set("scale", `scale ${plan.scale}${hidden("scale")}`);
  else if (hide?.scale) settings.set("scale", "scale hidden");
  // The plan-level storey height reads as a rider on the sheet settings — it is
  // the drawing's other dimension — so it sits after `scale` and before `north`. Emitted
  // only when authored: a plan with no `height` must format back to a plan with no
  // `height`, or every existing file gains a line on its first `arch fmt`.
  //
  // This HOISTS `height h` above the `let h = …` that defines it, since the settings block
  // is printed before the span-ordered body — and that re-parses correctly, which is worth
  // saying rather than leaving a reader to worry. Plan-level settings are not evaluated
  // where they are written: `resolveImpl` expands the whole scope first and evaluates
  // `ast.height` against `globalScope.flatten()`, exactly as it already does for the `axes`
  // block and the `site` lot line. A plan-level `let` is therefore in scope regardless of
  // source order, before and after formatting alike.
  if (plan.height !== undefined)
    settings.set(
      "height",
      `height ${exprStr(plan.height)}${plan.clear !== undefined ? ` clear ${exprStr(plan.clear)}` : ""}`,
    );
  // `datum level <n>` (BW11) rides on the storey height: both are the building's vertical frame.
  if (plan.datum) settings.set("datum", `datum level ${numStr(plan.datum.level)}`);
  // A source that writes no `north` keeps writing none (RM1.2d): printing the default would answer,
  // unasked, the question the drafting lint's north hint puts to the author. A plan built rather than
  // parsed has no span to tell by, so it prints its `north` as it always did; only the parser records
  // where a header's `{` ended (`bodyStart`), which is never 0.
  if (plan.northSpan || !plan.bodyStart || plan.north !== "up")
    settings.set("north", `north ${northStr(plan.north)}${hidden("north")}`);
  // `site` reads as a rider on the north declaration — it is the other half of "which way
  // does this building point" — so it sits immediately after it. `hemisphere` is always
  // emitted, like `paper`'s orientation: the default is a real choice a reader should not
  // have to remember.
  const site = siteBlock(plan);
  if (site) settings.set("site", siteDoc(site));
  if (plan.autoDims) settings.set("dims", `dims auto ${plan.autoDims}`);
  if (plan.schedule) settings.set("schedule rooms", `schedule ${plan.schedule}${plan.scheduleNet ? " net" : ""}`);
  if (plan.openingSchedule)
    settings.set("schedule openings", plan.openingScheduleSizes ? "schedule openings sizes" : "schedule openings");
  if (plan.outdoorSchedule) settings.set("schedule outdoor", "schedule outdoor");
  if (plan.fixtureSchedule) settings.set("schedule fixtures", "schedule fixtures");
  if (plan.legend) settings.set("legend", plan.legendAll ? "legend all" : "legend");
  // One line per shown route kind, in the order first written (RM9.79).
  for (const k of plan.showRoutes ?? []) settings.set("show " + k, `show route ${k}`);
  if (hide?.title) settings.set("title", "title hidden");
  // One `notes` line per note, in source order — repeated statements append, so this is a
  // fixed point whether the author wrote one statement or several.
  for (const [index, n] of (plan.notes ?? []).entries()) settings.set("notes " + index, `notes ${quote(n)}`);
  if (plan.accTitle !== undefined) settings.set("accTitle", `accTitle ${quote(plan.accTitle)}`);
  if (plan.accDescr !== undefined) settings.set("accDescr", `accDescr ${quote(plan.accDescr)}`);

  // Theme + per-element styles (hoisted under the settings).
  const sections: Rows = new Map();
  if (plan.themeFrom !== undefined) sections.set("theme from", `theme from ${quote(plan.themeFrom)}`);
  const theme = themeDoc(plan);
  sections.set("theme", theme);
  for (const [kind, st] of Object.entries(plan.styles ?? {}))
    sections.set("style " + kind, styleDoc(kind, st as Record<string, unknown>));

  // Everything that carries a span — imports, components, body, title — emitted
  // in true source order, with comments and blank lines woven in.
  const slots: Slot[] = [];
  for (const imp of plan.imports)
    slots.push({ start: imp.span!.start, end: imp.span!.end, block: false, doc: importDoc(imp) });
  for (const def of plan.components.values())
    slots.push({ start: def.span!.start, end: def.span!.end, block: true, doc: componentDoc(def, comments, source) });
  for (const s of plan.body) pushAll(slots, slotsOf(s, comments, source));
  if (!inPlace && plan.title?.span)
    slots.push({
      start: plan.title.span.start,
      end: plan.title.span.end,
      block: true,
      doc: titleDoc(plan.title, comments, source),
    });
  if (!inPlace && plan.axes?.span)
    slots.push({
      start: plan.axes.span.start,
      end: plan.axes.span.end,
      block: true,
      doc: axesDoc(plan.axes, comments, source),
    });
  if (!inPlace && plan.sheetText) {
    const { start, end } = plan.sheetText.span;
    slots.push({ start, end, block: true, doc: sheetTextDoc(plan.sheetText, comments, source) });
  }
  slots.sort((a, b) => a.start - b.start);

  const bodyStart = plan.bodyStart ?? 0;
  // A successful parse ends in the closing brace and EOF. A brace in
  // comment text cannot be the boundary between body and file footer.
  const bodyEnd = bodyStart && comments.length ? planTokens(comments, source).at(-2)!.end : source.length;
  const bodyComments = comments.filter((c) => c.span.start >= bodyStart && c.span.start < bodyEnd);
  // No setting (even implicit units) may get between the brace and
  // a comment written on that same line.
  const first = bodyComments[0];
  const opening =
    first && sameLine(bodyStart, first.span.start, source) && source.slice(bodyStart, first.span.start).trim() === ""
      ? bodyComments.shift()
      : undefined;
  const fileNotes = new Map<number, Doc[]>();
  let remaining: Comment[] | undefined = bodyComments;
  if (inPlace || (bodyStart && bodyComments.length)) {
    const runs = settingRuns(slots, plan, source);
    remaining = inPlace ? undefined : attachSettings(runs, plan, source, bodyComments, settings, sections, fileNotes);
    if (!remaining) {
      for (const run of runs) slots.push(verbatim(run[0]!.start, run.at(-1)!.end, source, run));
      slots.sort((a, b) => a.start - b.start);
    }
  }
  const itemLines = weaveSlots(slots, remaining ?? bodyComments, source);
  const bodyParts: Doc[] = [];
  if (remaining) {
    let position = 0;
    for (const rows of [settings, sections]) {
      for (const row of rows.values()) {
        if (!row) continue;
        const gap = fileNotes.get(position++);
        if (gap) pushAll(bodyParts, gap);
        else if (rows === sections) bodyParts.push("");
        bodyParts.push(row);
      }
    }
    // The last written setting (grid 0 or an empty theme) may have
    // no printed row. Its detached notes then lead the ordinary body.
    const lastGap = fileNotes.get(position);
    if (lastGap) {
      if (lastGap[0] !== "") bodyParts.push("");
      pushAll(bodyParts, lastGap.slice(0, -1));
    }
  }
  if (itemLines.length) {
    if (bodyParts.length) bodyParts.push("");
    pushAll(bodyParts, itemLines);
  }

  // File-header comments (before the opening `{`) sit above `plan`.
  const head: Doc[] = [];
  let prevEnd: number | undefined;
  for (const c of comments) {
    if (c.span.start >= bodyStart) break;
    if (prevEnd !== undefined && gapHasBlank(prevEnd, c.span.start, source)) head.push(hardline);
    head.push(c.text, hardline);
    prevEnd = c.span.end;
  }
  if (prevEnd !== undefined && plan.headerSpan && gapHasBlank(prevEnd, plan.headerSpan.start, source))
    head.push(hardline);
  head.push(`plan ${quote(plan.name)} {`);
  if (opening) head.push("  ", opening.text);
  head.push(indent(concat([hardline, join(hardline, bodyParts)])));
  const close = { start: bodyEnd - 1, end: bodyEnd, block: true, doc: "}" };
  const footer = comments.filter((c) => c.span.start >= bodyEnd);
  head.push(hardline, join(hardline, weaveSlots([close], footer, source)), hardline);
  // A byte-order mark the source opens with is kept where it was (the lexer skips it, `BOM` in
  // `src/lexer.ts`), so a reprint neither drops it from a file nor adds one.
  return (source.startsWith(BOM) ? BOM : "") + printDoc(concat(head), PRINT_WIDTH);
}
