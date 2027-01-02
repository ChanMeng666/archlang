/**
 * Diagnostics for the ArchLang compiler.
 *
 * A {@link Diagnostic} is the single, span-carrying problem record produced by
 * every compiler stage (lex/parse/validate). The legacy `{message, line, col}`
 * `errors`/`warnings` arrays on {@link import("./types.js").CompileResult} are
 * *derived* from these. `formatDiagnostic` renders a codespan-style,
 * caret-framed snippet — zero dependencies, pure, isomorphic.
 */

/**
 * A half-open range `[start, end)` into the source string, in UTF-16 code units (how JavaScript
 * indexes a string), so `source.slice(start, end)` is the text it covers. Not UTF-8 bytes: `客` is
 * one unit and three bytes, `🏠` two units and four bytes.
 */
export interface Span {
  start: number;
  end: number;
}

export type Severity = "error" | "warning";

/**
 * How confident a {@link FixSuggestion} is that applying it is correct — the
 * gate an automated applier (`applyFixes`, `arch fix`) uses to decide whether a
 * fix may be applied without human review. Mirrors rustfix / rustc's
 * `Applicability`.
 *
 * - `machine-applicable` — safe to apply automatically; the edit is correct and
 *   complete (this is the only tier applied by default).
 * - `maybe-incorrect` — likely correct but may need review; applied only when a
 *   caller widens the gate.
 * - `has-placeholders` — the `newText` contains `<...>` placeholders the user
 *   must fill in; **never** auto-applied (would produce invalid source).
 * - `unspecified` — confidence unknown; treated conservatively (never
 *   auto-applied).
 */
export type Applicability = "machine-applicable" | "maybe-incorrect" | "has-placeholders" | "unspecified";

/**
 * A single atomic text replacement: replace the original UTF-16 code units in
 * `span` (a half-open `[start, end)` range of offsets into the *unmodified*
 * source) with `newText`. An insertion is `span.start === span.end`.
 *
 * Structurally identical to (and unified with) the LSP {@link
 * import("./lsp.js").TextEdit}; both names name this one shape.
 */
export interface FixEdit {
  span: Span;
  newText: string;
}

/**
 * A proposed fix for a {@link Diagnostic}: a titled bundle of one or more
 * {@link FixEdit}s.
 *
 * Semantics:
 * - **Multiple `fixes` on one diagnostic are mutually-exclusive ALTERNATIVES** —
 *   a tool picks at most one.
 * - **All `edits` within one suggestion are applied together, atomically** — if
 *   any edit of the suggestion cannot be applied (e.g. it overlaps an
 *   already-applied edit) the whole suggestion is rolled back and skipped.
 * - Every edit's `span` is in ORIGINAL-source coordinates (offsets into the
 *   source as first seen), never shifted for earlier edits — the applier
 *   ({@link import("./fix-apply.js").applyFixes}) accounts for shifts via a
 *   piece table.
 * - When `applicability` is `has-placeholders`, `newText` may contain `<...>`
 *   placeholders and the suggestion is never auto-applied.
 */
export interface FixSuggestion {
  /** Human-readable label, e.g. `"add a window to the bedroom"`. */
  title: string;
  applicability: Applicability;
  edits: FixEdit[];
  /** Optional stable id grouping related suggestions (e.g. one lint rule). */
  fixId?: string;
  /**
   * The module path this suggestion's edit spans are offsets into, when that is NOT the
   * source being fixed — i.e. the defect lives in an `import`ed `.arch` file. Absent (the
   * overwhelmingly common case) means "the source you passed in", exactly as before.
   *
   * {@link import("./fix-apply.js").applyFixes} **refuses** to apply a suggestion that
   * carries one. Applying it would splice text measured in another file into this one —
   * an off-wall door inside an imported component would rewrite the middle of the
   * importer's `wall` statement. Append-only field.
   */
  file?: string;
}

/** A secondary source location that explains a diagnostic (e.g. the wall a
 *  misplaced door was expected to lie on). */
export interface RelatedSpan {
  span: Span;
  message: string;
  /**
   * The module this span is measured in, when that is NOT the compiled source: the same rule
   * as {@link Diagnostic.file}, read per span, because one diagnostic can point into two
   * files (a defect inside an `import`ed component's body, plus the `place` statement in
   * the compiled source that put it there). Absent = the compiled source. `stampProvenance`
   * stamps it onto a body's own related spans when it stamps the diagnostic's `file`; a lint
   * rule names it through `LintContext.at`. Append-only field.
   */
  file?: string;
}

export interface Diagnostic {
  severity: Severity;
  message: string;
  /** Source location; absent for whole-program problems (e.g. an empty plan). */
  span?: Span;
  /** Stable machine code, e.g. `"E_ROOM_SIZE"`. */
  code?: string;
  /** Optional follow-up suggestions, each rendered as a `= help:` line. */
  hints?: string[];
  /** Secondary locations that contextualize the problem (rendered as framed
   *  `note:` snippets after the primary span). */
  relatedSpans?: RelatedSpan[];
  /** Machine-applicable fix suggestions (append-only field). Each entry is a
   *  mutually-exclusive alternative; see {@link FixSuggestion}. Consumed by
   *  {@link import("./fix-apply.js").applyFixes} and projected to JSON by
   *  {@link import("./diagnostic-json.js").diagnosticToJson}. */
  fixes?: FixSuggestion[];
  /**
   * Which **storey** raised it, for a multi-storey plan (`level <n> { … }`) — the
   * authored level number, not an index. Absent for a single-storey plan and for
   * whole-file problems (lex/parse/link diagnostics, and the one sheet warning that
   * describes the building rather than a page), so existing output is unchanged.
   *
   * Append-only field. Every level resolves separately, so the same source span can be
   * reported once per storey (a shared `let` that fails, say); this is how a consumer
   * tells those apart and how `arch describe --level N` attributes a problem.
   */
  level?: number;
  /**
   * The FILE this diagnostic's `span` (and every `fixes[].edits[].span`) is measured in,
   * when that is not the compiled source: the module path of the `import`ed `.arch` file
   * whose component body raised it. Absent = the source passed to `compile()`.
   *
   * This exists because a component's body statements carry spans into the file they were
   * WRITTEN in, while the diagnostic is reported against the file being COMPILED. Without
   * it those offsets silently address unrelated text of the importer (verified: an
   * imported component's `W_DOOR_OFF_WALL` fix rewrote the middle of the importer's
   * `wall` statement). Consumers must treat a diagnostic with `file` as pointing into
   * that file, and never render it against the compiled source. Append-only field.
   */
  file?: string;
  /**
   * The `place … as <name>` instance whose expansion raised it — dotted for a nested
   * instance (`west.inner`). Absent for the root plan and for a legacy bare component
   * call (which has no instance identity by design). Append-only field.
   */
  instance?: string;
  /** The component the {@link instance} was made from. Append-only field. */
  component?: string;
  /**
   * The ROOT diagnostic this one follows from (RM9.4): set where it is raised, only when the
   * compiler knows the cause, e.g. a door with no wall to stand in, in rooms whose `walls from
   * rooms` refused to derive (`E_ROOMS_OVERLAP`). `code` and `span` (with `file` when the root is
   * measured in another module) name the root, which is listed before its first dependent
   * ({@link rootsFirst}). Append-only field.
   */
  cause?: { code: string; span: Span; file?: string };
  /**
   * What the parser would have read at the token it stopped at (card AF4, after rustc's "expected
   * one of"): the token at {@link expectedAt} when that is given, else the one `span` starts at. Set
   * on an `E_PARSE` only where the parser knows the position's alternatives. Each entry is a word as
   * it is written (`at`, `right-of`), punctuation or an operator as it is typed (`}`, `,`, `+`), a
   * literal value as it is typed (`90` after `place … rotate`), or a class of tokens in `<…>`
   * (`<number>`, `<name>`, `<string>`, `<W>x<H>`; the lexer's token types, `TOKEN_TEXT` in
   * `src/grammar/tokens.ts`). First the position's own alternatives, then what an earlier clause,
   * statement or expression would still have read there (a room's next clause, `}`, the operators
   * that continue an expression), then the did-you-mean word when there is one. Append-only field.
   */
  expected?: string[];
  /** Source prefix that predicted this warning, in the same file. */
  expectation?: { span: Span; reason?: string };
  /** The offset (UTF-16 code units, as {@link Span}) of the token {@link expected} describes, when the diagnostic is spanned
   *  elsewhere (a missing clause is spanned on its statement; card AF4). Append-only field. */
  expectedAt?: number;
  /** How many entries of a long closed list (the `sheet text` keys) {@link expected} leaves out:
   *  it keeps the list's first 16 (card AF4). Append-only field. */
  expectedMore?: number;
}

type Cause = NonNullable<Diagnostic["cause"]>;

/** A cause's root key: its code, span, file and the dependent's instance, as JSON (no collisions). */
const rootKey = ({ code, span, file }: Pick<Diagnostic, "code" | "span" | "file">, instance?: string): string =>
  JSON.stringify([code, span?.start, span?.end, file, instance]);

/**
 * What a dependent says without its cause (RM9.4), keyed by its own `cause` object: its own hints,
 * and `wall`, when what it lacks is a wall the refused statement would have derived. Set where the
 * dependent is raised; read when its root does not reach the final list.
 */
export const plainOf = new WeakMap<Cause, { hints: string[]; wall: boolean }>();

/** The related note a dependent carries on its root. */
export const rootNote = (code: string): string => `follows from the ${code} here`;

/**
 * A dependent whose root was dropped with its statement (`gone`: the statement went out of the
 * modelling range) and which lacks a wall that statement would have derived now follows from the
 * statement's own range error, `domainOf(root)`, when that is in `list` in the same instance (RM9.4):
 * nothing the statement would derive exists, whatever else it refused. Rewritten in place.
 */
export function causeToDomain(
  list: Diagnostic[],
  gone: readonly Diagnostic[],
  domainOf: (root: Diagnostic) => Diagnostic | undefined,
): void {
  list.forEach((d, i) => {
    const c = d.cause;
    const plain = c && plainOf.get(c);
    if (!c || !plain?.wall) return;
    const k = rootKey(c, d.instance);
    const root = gone.find((r) => rootKey(r, r.instance) === k);
    const to = root && domainOf(root);
    if (!to?.code || !to.span || to.instance !== d.instance || !list.includes(to)) return;
    const cause: Cause = { code: to.code, span: to.span, ...(to.file !== undefined ? { file: to.file } : {}) };
    plainOf.set(cause, plain);
    list[i] = {
      ...d,
      ...(d.hints ? { hints: d.hints.map((h) => h.replace(`\`${c.code}\``, `\`${to.code}\``)) } : {}),
      ...(d.relatedSpans
        ? {
            relatedSpans: d.relatedSpans.map((r) =>
              r.message === rootNote(c.code) ? { ...r, span: to.span!, message: rootNote(to.code!) } : r,
            ),
          }
        : {}),
      cause,
    };
  });
}

/**
 * The diagnostics in their order, but with every ROOT moved to just before the first diagnostic that
 * names it as its {@link Diagnostic.cause} (RM9.4). A root is each diagnostic of the cause's `code`,
 * `span` and `file`, in the dependent's `instance`; the roots of one cause move together, in their
 * own order, and one already before its dependents stays put. A root never names a cause of its own
 * (no chain). A dependent whose root is not in the list names none: it is put back as it is without
 * one (its own hints, no note, no `cause`). A list without a `cause` is returned as it is.
 */
export function rootsFirst(list: Diagnostic[]): Diagnostic[] {
  if (!list.some((d) => d.cause)) return list;
  const roots = new Map<string, Diagnostic[]>();
  for (const d of list) {
    const k = rootKey(d, d.instance);
    const at = roots.get(k);
    if (at) at.push(d);
    else roots.set(k, [d]);
  }
  const out = new Set<Diagnostic>();
  for (const d of list) {
    const c = d.cause;
    const rs = c && roots.get(rootKey(c, d.instance));
    if (rs) for (const r of rs) out.add(r);
    out.add(c && !rs ? withoutCause(d, c) : d);
  }
  return [...out];
}

/** `d` as it was raised before it named `c`: in its own key order, the note on the root left out. */
function withoutCause(d: Diagnostic, c: Cause): Diagnostic {
  const { cause: _c, relatedSpans, ...rest } = d;
  const plain = plainOf.get(c);
  if (plain) rest.hints = plain.hints;
  const kept = relatedSpans?.filter((r) => r.message !== rootNote(c.code));
  return kept?.length ? { ...rest, relatedSpans: kept } : rest;
}

/** In a CR-only file, CR ends a line. With any LF, keep the existing reading of CR
 * (including literal CRs in strings and comments) and count a CRLF only at the LF. */
export function sourceLineBreak(source: string): "\n" | "\r" {
  return !source.includes("\n") && source.includes("\r") ? "\r" : "\n";
}

/**
 * The line-start table of a source: `starts[i]` is the offset of the first character of line
 * `i + 1`, so `starts[0]` is `0` and each line break at offset `k` adds `k + 1`.
 * Built once per source and kept in a small count-bounded FIFO, newest first,
 * so the many `offsetToLineCol` calls one compile
 * makes for its diagnostics share one O(n) scan.
 */
const lineTables: { src: string; starts: Uint32Array }[] = [];
const LINE_TABLE_MAX = 8;

export function lineStartsOf(source: string): Readonly<Uint32Array> {
  for (const t of lineTables) if (t.src === source) return t.starts;
  const newline = sourceLineBreak(source);
  // Count, then fill an exactly sized table for the module or entry file.
  const scan = (table?: Uint32Array) => {
    let n = 1;
    for (let k = source.indexOf(newline); k !== -1; k = source.indexOf(newline, k + 1)) {
      if (table) table[n] = k + 1;
      n++;
    }
    return n;
  };
  const starts = new Uint32Array(scan());
  scan(starts);
  if (lineTables.length >= LINE_TABLE_MAX) lineTables.pop();
  lineTables.unshift({ src: source, starts });
  return starts;
}

/** Clear the line-start tables (called by `clearCache`). */
export function clearLineTableCache(): void {
  lineTables.length = 0;
}

/** The full separator immediately before a line start in the lexer's table. */
function endingBefore(source: string, start: number): string {
  if (!start) return "\n";
  if (source[start - 1] === "\r") return "\r";
  return source[start - 2] === "\r" ? "\r\n" : "\n";
}

/** Bounds exclude the terminator. Insert above a line with the break before it,
 * below with the break after it. At either edge borrow the other break, or LF
 * for a one-line file. A bare CR inside an LF file is still ordinary text. */
export function sourceLineAt(source: string, offset: number) {
  const starts = lineStartsOf(source);
  const line = lineIndexAt(starts, offset);
  const start = starts[line]!;
  const next = starts[line + 1];
  const before = endingBefore(source, start || next || 0);
  const after = next === undefined ? before : endingBefore(source, next);
  return { start, end: next === undefined ? source.length : next - after.length, before, after };
}

/** Adjacent body statements can have plan declarations between them. Only
 * skip whitespace and the lexer comments the caller will carry, in order. */
export function onlyTrivia(source: string, start: number, end: number, carried?: readonly { span: Span }[]): boolean {
  if (start > end) return false;
  if (carried) {
    for (const { span } of carried) {
      if (span.start >= end) break;
      if (span.end <= start) continue;
      if (span.start < start || span.end > end || /[^ \t\r\n]/.test(source.slice(start, span.start))) return false;
      start = span.end;
    }
  }
  return !/[^ \t\r\n]/.test(source.slice(start, end));
}

/** A whole-document reprint has no splice offsets. Match unchanged lines
 * first, then pair rewritten statements by leading word in occurrence order.
 * New lines inherit the preceding break. Never turn a literal CR in the
 * printer's output into a line break by taking away the file's last LF. */
export function sourceReprint(source: string, printed: string): string | undefined {
  if (!source.includes("\r")) return printed;
  if (sourceLineBreak(source) === "\r") return printed.includes("\r") ? undefined : printed.replaceAll("\n", "\r");
  if (!source.includes("\r\n")) return printed;
  if (!/(^|[^\r])\n/.test(source)) return printed.replaceAll("\n", "\r\n");

  const starts = lineStartsOf(source);
  const key = (s: string) => /^[ \t]*([a-zA-Z_][\w-]*)/.exec(s)?.[1] ?? s.replaceAll(/[ \t]/g, "");
  // Keep a blank with the line just above it. A new gap after the settings
  // must not consume a blank from between two later statements.
  type Ending = { line: string; eol: string | undefined; blank?: string; reserved?: boolean };
  const original: Ending[] = [];
  const exact = new Map<string, Ending[]>();
  const byWord = new Map<string, Ending[]>();
  const add = (index: Map<string, Ending[]>, name: string, ending: Ending) => {
    const stack = index.get(name);
    if (stack) stack.push(ending);
    else index.set(name, [ending]);
  };
  let blank: string | undefined;
  // An unterminated last line still anchors the preceding lines. It has
  // no break to donate, so its printed counterpart inherits the previous one.
  for (let i = starts.length; i > 0; i--) {
    const next = starts[i];
    const eol = next === undefined ? undefined : endingBefore(source, next);
    const line = source.slice(starts[i - 1], (next ?? source.length) - (eol?.length ?? 0));
    const word = key(line);
    if (!word) {
      blank = eol;
      continue;
    }
    const ending = { line, eol, blank };
    original.push(ending);
    add(exact, line, ending);
    add(byWord, word, ending);
    blank = undefined;
  }
  original.reverse();
  const lines = printed.split("\n");
  const target = lines.filter(Boolean);
  const matches = new Array<Ending | undefined>(target.length);

  // An earlier reindent can create an exact copy of a later untouched line.
  // Anchor unique lines in increasing order. Match inwards from both ends
  // of each disjoint gap (including the document edges), ignoring blanks.
  const unique = new Map<string, number>();
  for (const [i, line] of target.entries()) unique.set(line, unique.has(line) ? -1 : i);
  function pair(i: number, j: number) {
    const entry = original[i]!;
    if (entry.line !== target[j]) return false;
    entry.reserved = true;
    matches[j] = entry;
    return true;
  }
  function align(i: number, j: number, sourceEnd: number, targetEnd: number) {
    while (i < sourceEnd && j < targetEnd && pair(i, j)) {
      i++;
      j++;
    }
    while (i < sourceEnd && j < targetEnd && pair(sourceEnd - 1, targetEnd - 1)) {
      sourceEnd--;
      targetEnd--;
    }
    // With no net insertions, keep unchanged interior lines in their slots too.
    if (sourceEnd - i === targetEnd - j) {
      for (; i < sourceEnd; i++, j++) pair(i, j);
    }
  }
  let sourceStart = 0;
  let targetStart = 0;
  for (let i = 0; i < original.length; i++) {
    const line = original[i]!.line;
    const j = unique.get(line);
    if (j === undefined || j < targetStart || exact.get(line)!.length !== 1) continue;
    align(sourceStart, targetStart, i, j);
    pair(i, j);
    sourceStart = i + 1;
    targetStart = j + 1;
  }
  align(sourceStart, targetStart, original.length, target.length);

  // Remaining exact matches still take precedence over the leading-word
  // fallback. Each source entry is popped at most once from each index.
  function take(stack?: Ending[]) {
    let match: Ending | undefined;
    do {
      match = stack?.pop();
    } while (match?.reserved);
    if (match) match.reserved = true;
    return match;
  }
  for (let i = 0; i < target.length; i++) matches[i] ??= take(exact.get(target[i]!));
  let previous = endingBefore(source, starts[1]!);
  blank = undefined;
  let next = 0;
  for (let i = 0; i < lines.length - 1; i++) {
    const line = lines[i]!;
    const match = line ? (matches[next++] ?? take(byWord.get(key(line)))) : undefined;
    previous = (line ? match?.eol : blank) ?? previous;
    blank = match?.blank;
    lines[i] = line + previous;
  }
  return lines.join("");
}

/**
 * Convert an offset in UTF-16 code units (a {@link Span}'s `start` or `end`) into a 1-based
 * `{line, col}`. Offsets are clamped. `line` is one more than the line breaks before the offset; `col`
 * one more than the UTF-16 code units since the last of them. O(log lines) per call after the source's first (see {@link lineStartsOf}). A byte-order
 * mark the source opens with is no column (an editor shows none; the lexer skips it, `BOM` in
 * `src/lexer.ts`), so an offset on line 1 reads the same `col` as in the source without it.
 */
export function offsetToLineCol(source: string, offset: number): { line: number; col: number } {
  const o = Math.min(Math.ceil(offset), source.length);
  if (!(o > 0)) return { line: 1, col: 1 }; // includes NaN, which counts no units
  const starts = lineStartsOf(source);
  const index = lineIndexAt(starts, o);
  // At a positive offset, only the first line can lose a column to a BOM.
  const start = index === 0 && source.charCodeAt(0) === 0xfeff ? 1 : starts[index]!;
  return { line: index + 1, col: o - start + 1 };
}

function lineIndexAt(starts: Readonly<Uint32Array>, o: number): number {
  // The last line start at or before `o`.
  let lo = 0;
  let hi = starts.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >>> 1;
    if (starts[mid]! <= o) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

/**
 * The most diagnostics one compile reports (ruling EH-D8). Past it the producers stop
 * collecting and {@link capDiagnostics} appends ONE limit diagnostic, so a source that floods
 * them (a page of stray characters, thousands of re-declared names) costs a bounded amount of
 * reporting. A count, never a time; no example plan comes near it.
 */
export const MAX_DIAGNOSTICS = 500;

/** The cap's own marker, in either severity. */
const isMarker = (d: Diagnostic): boolean => d.code === "E_DIAGNOSTIC_LIMIT" || d.code === "W_DIAGNOSTIC_LIMIT";

/**
 * The budget and cap codes: each says why work STOPPED, so the cap never drops one (a flood of
 * `E_UNKNOWN_REF` must not hide the `E_STEP_LIMIT` that ended it). Every catalogue code naming a
 * LIMIT or BUDGET, bar the marker itself (pinned in test/diagnostics-volume.test.ts). Each is
 * raised once per budget, loop or storey and charged to the step meter or bounded by the storeys, so
 * keeping them all stays bounded.
 */
export const LIMIT_CODES: ReadonlySet<string> = new Set([
  "E_DRAWING_LIMIT",
  "E_ELEMENT_LIMIT",
  "E_IMPORT_LIMIT",
  "E_KEEP_LIMIT",
  "E_RANGE_LIMIT",
  "E_RATE_LIMITED",
  "E_ROOM_WALL_LIMIT",
  "E_STEP_LIMIT",
  "E_WHILE_LIMIT",
  "W_LABEL_LIMIT",
]);

/** A diagnostic the cap always keeps (see {@link LIMIT_CODES}). */
export const isLimitClass = (d: Diagnostic): boolean => d.code !== undefined && LIMIT_CODES.has(d.code);

/**
 * `list` with its first {@link MAX_DIAGNOSTICS} ordinary diagnostics plus EVERY limit-class one
 * ({@link LIMIT_CODES}), in their original order, then one marker last when any were dropped.
 * The marker's severity follows the diagnostics (EH-D8 as amended): `E_DIAGNOSTIC_LIMIT` when
 * there is an error ANYWHERE — in the whole uncapped `list`, kept or dropped, or among what a
 * producer stopped collecting (`droppedError`, the parser's flag) — and `W_DIAGNOSTIC_LIMIT`
 * otherwise, so a plan that only floods warnings still draws, lints and describes.
 *
 * A list with at most 500 ordinary diagnostics and no marker is returned AS IS (the same array),
 * so sub-cap output is byte-identical. Idempotent: a marker from upstream (the parse stage) is
 * moved to the end, keeps its span, and an `E_DIAGNOSTIC_LIMIT` there stays an error (it stands
 * for an error the parser dropped). A new marker's span is the unit just past the 500th ordinary
 * diagnostic's span, or the end of the source when that one has no span or is measured in
 * another file.
 *
 * `blocking` is one error of `list` that is never dropped either: the drawing layer's, raised last of all
 * and the only reason nothing is drawn, which 500 warnings before it would otherwise hide.
 */
export function capDiagnostics(
  list: Diagnostic[],
  sourceLength: number,
  droppedError = false,
  blocking?: Diagnostic,
): Diagnostic[] {
  if (list.length <= MAX_DIAGNOSTICS) return list;
  const always = (d: Diagnostic): boolean => d === blocking || isLimitClass(d);
  let ordinary = 0;
  let upstream: Diagnostic | undefined;
  for (const d of list) {
    if (isMarker(d)) upstream ??= d;
    else if (!always(d)) ordinary++;
  }
  if (ordinary <= MAX_DIAGNOSTICS && upstream === undefined) return list;
  const anyError =
    droppedError || list.some((d) => d.code === "E_DIAGNOSTIC_LIMIT" || (d.severity === "error" && !isMarker(d)));
  const kept: Diagnostic[] = [];
  let lastOrdinary: Diagnostic | undefined;
  let count = 0;
  for (const d of list) {
    if (isMarker(d)) continue;
    if (always(d)) kept.push(d);
    else if (count < MAX_DIAGNOSTICS) {
      kept.push(d);
      lastOrdinary = d;
      count++;
    }
  }
  let span: Span;
  if (upstream?.span) span = upstream.span;
  else {
    const at =
      lastOrdinary?.span && lastOrdinary.file === undefined
        ? Math.min(Math.max(0, lastOrdinary.span.end), sourceLength)
        : sourceLength;
    span = { start: at, end: Math.min(at + 1, sourceLength) };
  }
  const message = `More than ${MAX_DIAGNOSTICS} diagnostics; further diagnostics were not collected`;
  const hints = ["fix the first problems reported and compile again"];
  const limit: Diagnostic = anyError
    ? { severity: "error", message, code: "E_DIAGNOSTIC_LIMIT", span, hints }
    : { severity: "warning", message, code: "W_DIAGNOSTIC_LIMIT", span, hints };
  return [...kept, limit];
}

/** Thrown internally by the parser's `eat*` helpers (and for a plugin's parser, `src/plugin-input.ts`); always
 *  caught within the parser. Here and not in `src/parser.ts`, so that `plugin-input.ts` loads no parser. */
export class ParseError extends Error {
  constructor(readonly diagnostic: Diagnostic) {
    super(diagnostic.message);
  }
}
