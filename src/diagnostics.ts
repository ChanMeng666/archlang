/**
 * Diagnostics for the ArchLang compiler.
 *
 * A {@link Diagnostic} is the single, span-carrying problem record produced by
 * every compiler stage (lex/parse/validate). The legacy `{message, line, col}`
 * `errors`/`warnings` arrays on {@link import("./types.js").CompileResult} are
 * *derived* from these. {@link formatDiagnostic} renders a codespan-style,
 * caret-framed snippet — zero dependencies, pure, isomorphic.
 */

import type { CatalogCode } from "./error-catalog.js";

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
 * A single atomic text replacement: replace the ORIGINAL-source bytes in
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
   * carries one. Applying it would splice bytes measured in another file into this one —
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
  /** The offset (UTF-16 code units, as {@link Span}) of the token {@link expected} describes, when the diagnostic is spanned
   *  elsewhere (a missing clause is spanned on its statement; card AF4). Append-only field. */
  expectedAt?: number;
  /** How many entries of a long closed list (the `sheet text` keys) {@link expected} leaves out:
   *  it keeps the list's first 16 (card AF4). Append-only field. */
  expectedMore?: number;
}

type Cause = NonNullable<Diagnostic["cause"]>;

/** A cause's root key: its code, span, file and the dependent's instance, as JSON (no collisions). */
const rootKey = (code?: string, span?: Span, file?: string, instance?: string): string =>
  JSON.stringify([code, span?.start, span?.end, file ?? null, instance ?? null]);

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
    const k = rootKey(c.code, c.span, c.file, d.instance);
    const root = gone.find((r) => rootKey(r.code, r.span, r.file, r.instance) === k);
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
    const k = rootKey(d.code, d.span, d.file, d.instance);
    const at = roots.get(k);
    if (at) at.push(d);
    else roots.set(k, [d]);
  }
  const out = new Set<Diagnostic>();
  for (const d of list) {
    const c = d.cause;
    const rs = c && roots.get(rootKey(c.code, c.span, c.file, d.instance));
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

/**
 * A diagnostic whose code the compiler checks against the catalogue: write NEW call sites with
 * it (`diag(code, message, span)`), so a misspelt or uncatalogued code fails `tsc`. Existing
 * sites keep their `code: "…"` literals; `Diagnostic.code` stays `string`. The severity follows
 * the code's prefix (`E_` error, `W_` warning), which every catalogue entry obeys (pinned in
 * `test/error-catalog-families.test.ts`), so this module never loads the catalogue's prose.
 */
export function diag(
  code: CatalogCode,
  message: string,
  span?: Span,
  extra?: Omit<Diagnostic, "severity" | "message" | "span" | "code">,
): Diagnostic {
  // Keys in the order severity, message, span, code: existing sites that write
  // `{ severity, code, … }` would have their raw keys reordered by moving to diag(), so a
  // migration is NOT a pure move (JSON output of a diagnostic follows its key order).
  return {
    severity: code.startsWith("E_") ? "error" : "warning",
    message,
    ...(span ? { span } : {}),
    code,
    ...extra,
  };
}

/**
 * The line-start table of a source: `starts[i]` is the offset of the first character of line
 * `i + 1`, so `starts[0]` is `0` and every `\n` at offset `k` adds `k + 1`. Only `\n` ends a
 * line (a `\r` is an ordinary column, as it always was). Built once per source and kept in
 * a small count-bounded FIFO, newest first, so the many `offsetToLineCol` calls one compile
 * makes for its diagnostics share one O(n) scan.
 */
const lineTables: { src: string; starts: Uint32Array }[] = [];
const LINE_TABLE_MAX = 8;

function lineStartsOf(source: string): Uint32Array {
  for (const t of lineTables) if (t.src === source) return t.starts;
  let count = 1;
  for (let k = source.indexOf("\n"); k !== -1; k = source.indexOf("\n", k + 1)) count++;
  const starts = new Uint32Array(count);
  let i = 1;
  for (let k = source.indexOf("\n"); k !== -1; k = source.indexOf("\n", k + 1)) starts[i++] = k + 1;
  if (lineTables.length >= LINE_TABLE_MAX) lineTables.pop();
  lineTables.unshift({ src: source, starts });
  return starts;
}

/** Clear the line-start tables (called by `clearCache`). */
export function clearLineTableCache(): void {
  lineTables.length = 0;
}

/**
 * Convert an offset in UTF-16 code units (a {@link Span}'s `start` or `end`) into a 1-based
 * `{line, col}`. Offsets are clamped. `line` is one more than the `\n`s before the offset; `col`
 * one more than the UTF-16 code units since the last of them. O(log lines) per call after the source's first (see {@link lineStartsOf}). A byte-order
 * mark the source opens with is no column (an editor shows none; the lexer skips it, `BOM` in
 * `src/lexer.ts`), so an offset on line 1 reads the same `col` as in the source without it.
 */
export function offsetToLineCol(source: string, offset: number): { line: number; col: number } {
  const at = lineColIn(source, offset);
  if (at.line === 1 && at.col > 1 && source.charCodeAt(0) === 0xfeff) return { line: 1, col: at.col - 1 };
  return at;
}

function lineColIn(source: string, offset: number): { line: number; col: number } {
  const clamped = Math.max(0, Math.min(offset, source.length));
  if (!(clamped > 0)) return { line: 1, col: 1 }; // 0, and NaN (which counts no units)
  const o = Math.ceil(clamped); // a fractional offset counts the units below it
  const starts = lineStartsOf(source);
  // The last line start at or before `o`.
  let lo = 0;
  let hi = starts.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >>> 1;
    if (starts[mid]! <= o) lo = mid;
    else hi = mid - 1;
  }
  return { line: lo + 1, col: o - starts[lo]! + 1 };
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

/** Offset (UTF-16 code units) of the start of the line containing `offset`. */
function lineStart(source: string, offset: number): number {
  let k = Math.max(0, Math.min(offset, source.length));
  while (k > 0 && source[k - 1] !== "\n") k--;
  // The excerpt of line 1 leaves out a leading byte-order mark, as `offsetToLineCol`'s `col` does.
  return k === 0 && offset >= 1 && source.charCodeAt(0) === 0xfeff ? 1 : k;
}

/** Offset (UTF-16 code units) just past the end of the line containing `offset` (excludes `\n`). */
function lineEnd(source: string, offset: number): number {
  let k = Math.max(0, Math.min(offset, source.length));
  while (k < source.length && source[k] !== "\n") k++;
  return k;
}

/**
 * The diagnostics a strict run reports (`archlang compile|validate --strict`, the MCP `validate`
 * tool's `strict:true`): `W_ROOM_OVERLAP` keeps its code and is labelled an error, every other one
 * is as it was. Only the label moves: a strict run already fails on any warning. Without `strict`
 * the list itself comes back. `compile()`, `describe()` and `lint()` never call it.
 */
export function strictDiagnostics(diags: Diagnostic[], strict?: boolean): Diagnostic[] {
  return strict ? diags.map((d) => (d.code === "W_ROOM_OVERLAP" ? { ...d, severity: "error" } : d)) : diags;
}

/**
 * Render a diagnostic as a framed source snippet:
 *
 * ```text
 * error[E_ROOM_SIZE]: room "bed" must have a positive size
 *   --> 4:30
 *    |
 *  4 | room id=bed at (0,0) size 0x4000
 *    |                           ^^^^^^ width is 0
 *    = help: did you mean 3000x4000?
 * ```
 *
 * With no `span`, only the header line is produced.
 *
 * A diagnostic carrying `file` is measured in ANOTHER module's source (an imported
 * component's body — see {@link Diagnostic.file}), so `source` — the string this
 * function was handed — cannot be indexed for line/col or a source excerpt without
 * confidently pointing at the wrong bytes. That case prints `--> <file> [start..end]`
 * instead, no excerpt, matching the JSON projection's rule
 * ({@link import("./diagnostic-json.js").diagnosticToJson}: `file` present means no
 * `line`/`col`).
 */
export function formatDiagnostic(source: string, d: Diagnostic): string {
  const codeTag = d.code ? `[${d.code}]` : "";
  const header = `${d.severity}${codeTag}: ${d.message}`;
  const lines: string[] = [header];

  if (d.span && d.file !== undefined) {
    lines.push(` --> ${d.file} [${d.span.start}..${d.span.end}]`);
    for (const hint of d.hints ?? []) {
      lines.push(` = help: ${hint}`);
    }
  } else if (d.span) {
    const { line, col } = offsetToLineCol(source, d.span.start);
    const ls = lineStart(source, d.span.start);
    const le = lineEnd(source, d.span.start);
    const srcLine = source.slice(ls, le);
    // Underline within this one line; multi-line spans underline to line end.
    const caretStart = d.span.start - ls;
    const caretEnd = Math.min(d.span.end, le) - ls;
    const caretLen = Math.max(1, caretEnd - caretStart);

    const gutter = String(line);
    const pad = " ".repeat(gutter.length);
    lines.push(`${pad} --> ${line}:${col}`);
    lines.push(`${pad} |`);
    lines.push(`${gutter} | ${srcLine}`);
    lines.push(`${pad} | ${" ".repeat(caretStart)}${"^".repeat(caretLen)}`);
    for (const hint of d.hints ?? []) {
      lines.push(`${pad} = help: ${hint}`);
    }
  } else {
    for (const hint of d.hints ?? []) {
      lines.push(`  = help: ${hint}`);
    }
  }

  // Related locations: a small framed snippet per secondary span. Each is measured in its
  // OWN `file` (`RelatedSpan.file`, absent = the compiled source), not the owning
  // diagnostic's: a defect inside an imported component's body carries `file`, while the
  // "placed here" span `stampProvenance` adds points at the `place` statement in the
  // compiled source. The same "cannot index the wrong file" rule as the primary span above
  // applies: `file` present means `--> <file> [start..end]`, no excerpt.
  for (const rel of d.relatedSpans ?? []) {
    if (rel.file !== undefined) {
      lines.push(` --> ${rel.file} [${rel.span.start}..${rel.span.end}] note: ${rel.message}`);
      continue;
    }
    const { line, col } = offsetToLineCol(source, rel.span.start);
    const ls = lineStart(source, rel.span.start);
    const le = lineEnd(source, rel.span.start);
    const srcLine = source.slice(ls, le);
    const caretStart = rel.span.start - ls;
    const caretLen = Math.max(1, Math.min(rel.span.end, le) - ls - caretStart);
    const gutter = String(line);
    const pad = " ".repeat(gutter.length);
    lines.push(`${pad} --> ${line}:${col}`);
    lines.push(`${gutter} | ${srcLine}`);
    lines.push(`${pad} | ${" ".repeat(caretStart)}${"-".repeat(caretLen)} note: ${rel.message}`);
  }

  return lines.join("\n");
}
