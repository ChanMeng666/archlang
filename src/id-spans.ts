/**
 * The byte span of an element statement's `id=<name>` name, and of the one word a did-you-mean
 * fix rewrites (AF2), kept beside the AST. A leaf: the parser records spans here and the resolver
 * reads them, so reading one never loads the parser. Kept here for the same reason: the clause a call on a
 * roof's line may have been meant as ({@link roofClauseOf}).
 *
 * Also the reference index of element ids (RM9.53): the span of each reference a statement holds
 * as a bare word, and the sink the resolver's lookup sites note into while the language service
 * collects ({@link collectIdScopes}). Step meter: charges nothing. Outside a collection a note is
 * one comparison and allocates nothing; inside one it is a push per lookup the resolver already
 * charged, and no `compile()` collects.
 */

import type { FixEdit, Span } from "./diagnostics.js";

// Parentheses and unary signs can touch the keyword. Replacing the expression
// with digits then needs a separator, even though its span excludes the word.
const ADJACENT_NUMBERS = new WeakSet<Span>();

/** Remember the token boundary without putting parser metadata in the AST. */
export function numericSpan(keyword: Span, value: Span): Span {
  if (keyword.end === value.start) ADJACENT_NUMBERS.add(value);
  return value;
}

/** Replace a number or dimension, keeping the keyword a separate token. */
export function numericEdit(span: Span, text: string): FixEdit {
  return { span, newText: ADJACENT_NUMBERS.has(span) ? ` ${text}` : text };
}

/**
 * The byte span of each element statement's `id=<name>` NAME, kept beside the AST rather than
 * in it, so the AST (and every projection of it, `arch ast --json` included) is unchanged. Read
 * by a diagnostic that is about the id itself (`E_WALL_ID_RESERVED`).
 */
const ID_SPANS = new WeakMap<object, Span>();

/** The span of a parsed element's authored `id=` name, when it has one. */
export function idSpanOf(node: object): Span | undefined {
  return ID_SPANS.get(node);
}

/** Record the span of a parsed element's authored `id=` name. */
export function recordIdSpan(node: object, span: Span): void {
  ID_SPANS.set(node, span);
}

/**
 * The source range a fix rewrites or a diagnostic highlights, kept beside the AST.
 * Keys include a furniture node for its kind, a room relation for its reference id,
 * a point for a room or window position, polygon vertex or arc endpoint, and the
 * expression for a door or window width or a circular room radius.
 */
const WORD_SPANS = new WeakMap<object, Span>();

/** The span of the word recorded for `key`, when the parser recorded one. */
export function wordSpanOf(key: object): Span | undefined {
  return WORD_SPANS.get(key);
}

/** Record the span of the word a fix for `key` would rewrite. */
export function recordWordSpan(key: object, span: Span): void {
  WORD_SPANS.set(key, span);
}

/**
 * The clause a component call on a roof's line may have been meant as (`eaves (2400)`), written as one:
 * `eaves 2400` (`W_ROOF_WORD_PLACED`, card RM9.136). Keyed by the call's node.
 */
const ROOF_CLAUSES = new WeakMap<object, string>();

/** The clause recorded for a call, when the parser recorded one. */
export function roofClauseOf(call: object): string | undefined {
  return ROOF_CLAUSES.get(call);
}

/** Record the clause a call may have been meant as. */
export function recordRoofClause(call: object, clause: string): void {
  ROOF_CLAUSES.set(call, clause);
}

// ---- the reference index of room and wall ids (RM9.53) --------------------------------

/**
 * The byte span of a reference a statement holds as a bare string (`swing into <room>`,
 * `in <room>`, the `wall <id>` clause, `dim radius <wall>`), keyed by the object that holds it
 * and the field's name. Beside the AST, as the other spans here are.
 */
const REF_SPANS = new WeakMap<object, Record<string, Span>>();

/** The reference spans of the statement being parsed, until {@link commitRefSpans} gives them its node. */
let pending: Record<string, Span> | undefined;

/** The statement being parsed wrote the reference its `field` holds at `at` (a token). */
export function pendRefSpan(field: string, at: Span): void {
  pending ??= {};
  pending[field] = { start: at.start, end: at.end };
}

/** A statement starts parsing: set aside the spans of the one around it, to hand back at its end. */
export function takeRefSpans(): Record<string, Span> | undefined {
  const outer = pending;
  pending = undefined;
  return outer;
}

// An opening's offsets belong to the module that declared it, even when
// the diagnostic is raised through an import. Keep that string off the AST.
const openingSources = new WeakMap<object, string>();
export const openingSource = (node: object): string | undefined => openingSources.get(node);

/** The statement parsed to `node`: it holds the spans read since {@link takeRefSpans}. */
export function commitRefSpans(node: object, outer: Record<string, Span> | undefined, source: string): void {
  if (pending?.atClause) openingSources.set(node, source);
  if (pending) REF_SPANS.set(node, pending);
  pending = outer;
}

/** The span recorded for the reference `holder[field]` names, when the parser recorded one. */
export function refSpanOf(holder: object, field: string): Span | undefined {
  return REF_SPANS.get(holder)?.[field];
}

/** A declared `id=` name one resolution group can see, as the group names it (`west.main`). */
export interface IdDecl {
  /** The statement's kind (`room`, `wall`, `door`, …). */
  kind: string;
  /** The span of the authored name; absent for an id the compiler assigned. */
  span?: Span;
  /** The file the span is measured in, when the statement came in through an `import`. */
  file?: string;
  /** The name as written at {@link span}: the id without its instance prefix. */
  local: string;
}

/** One successful lookup of an element by id: the name looked up, and the bytes that wrote it. */
export interface IdUse {
  /** The kind the lookup reads (`swing into` a room, `on` a wall); `""` when it reads any element. */
  kind: "room" | "wall" | "";
  ref: string;
  /** The reference as written; it may hold more than the id (`hall.top`, `facing hall`). Absent
   *  when the lookup site knows no span: a rename of what it names is then refused. */
  span?: Span;
  file?: string;
}

/** What one resolution group declared and looked up: the root plan's or a `place`d instance's. */
export interface IdScope {
  decls: ReadonlyMap<string, IdDecl>;
  uses: IdUse[];
}

let scopes: IdScope[] | undefined;
/** Where each statement of the open file that expansion reached begins, one set for each plan
 *  expanded (each storey is one); see {@link noteReached}. */
let reached: Set<number>[] | undefined;
let fileNow: (() => string | undefined) | undefined;

/**
 * Run `fn` and collect the id lookups its resolutions make, one {@link IdScope} per group in the
 * order they resolved. Only the language service asks; `compile()` never does, so a lookup site's
 * {@link noteIdUse} is one comparison there and allocates nothing.
 */
export function collectIdScopes<T>(fn: () => T): { value: T; scopes: IdScope[]; reached: Set<number>[] } {
  const before = scopes;
  const beforeReached = reached;
  const beforeFile = fileNow;
  const mine: IdScope[] = [];
  const seen: Set<number>[] = [];
  scopes = mine;
  reached = seen;
  try {
    return { value: fn(), scopes: mine, reached: seen };
  } finally {
    scopes = before;
    reached = beforeReached;
    fileNow = beforeFile;
  }
}

/**
 * Expansion runs the statement at `span` of the open file (`file` undefined). A statement it never
 * runs (an `if` not taken, a loop of no turns, a component nobody places) makes no lookup, so the
 * index cannot see what it names: the language service refuses a rename whose name stands there.
 * One comparison in a compile.
 */
export function noteReached(span: Span | undefined, file: string | undefined): void {
  if (reached && span && file === undefined) reached[reached.length - 1]?.add(span.start);
}

/** A plan's expansion starts (a storey's is one): the statements it runs are kept apart from the last one's. */
export function openReach(): void {
  reached?.push(new Set());
}

/** Is a resolution's reference index being collected? For a site whose note would cost a walk. */
export const notingIds = (): boolean => scopes !== undefined;

/** A group starts resolving: its lookups are noted against the ids `decls` lists. No-op unless collecting. */
export function openIdScope(decls: () => ReadonlyMap<string, IdDecl>, file: () => string | undefined): void {
  if (!scopes) return;
  scopes.push({ decls: decls(), uses: [] });
  fileNow = file;
}

/** The lookups that follow belong to no group (a resolution ended). */
export function closeIdScope(): void {
  if (scopes) fileNow = undefined;
}

/**
 * Note that `ref` was looked up as the id of an element of `kind` (`""`: of any kind). `at` is the span that wrote it, or
 * the object the parser recorded one for (with `field`, a {@link refSpanOf} span; without, a
 * {@link wordSpanOf} one). A lookup with no span is noted without one, so a rename of what it names
 * is refused rather than half done (`src/lsp-ids.ts`).
 */
export function noteIdUse(
  kind: "room" | "wall" | "",
  ref: string | undefined,
  at: Span | object | undefined,
  field?: string,
): void {
  if (!scopes || !fileNow || ref === undefined) return;
  const span =
    at === undefined
      ? undefined
      : field !== undefined
        ? refSpanOf(at, field)
        : typeof (at as Span).start === "number" && typeof (at as Span).end === "number"
          ? (at as Span)
          : wordSpanOf(at);
  const file = fileNow();
  scopes[scopes.length - 1]!.uses.push({
    kind,
    ref,
    ...(span ? { span } : {}),
    ...(file === undefined ? {} : { file }),
  });
}
