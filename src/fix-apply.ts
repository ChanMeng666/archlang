/**
 * Deterministic, pure application of {@link FixSuggestion}s to source text.
 *
 * A port of rustfix's piece-table replacer (`replace.rs` + the filter/apply loop
 * in `lib.rs`) to TypeScript. The heart is {@link Data}: the original source is
 * kept immutable and edits are recorded as a list of contiguous `parts`, so
 * every edit's `span` stays in ORIGINAL-source coordinates — the table accounts
 * for the shifts an earlier edit would introduce. Touching text an earlier edit
 * already replaced is an error (the caller rolls the offending suggestion back),
 * with one exception: replacing the exact same range with the exact same text is
 * an idempotent no-op success.
 *
 * {@link applyFixes} is the public loop: it filters suggestions by
 * {@link Applicability}, applies each suggestion atomically into a trial table,
 * and commits or skips as a unit. No I/O — offsets are code-unit offsets into the
 * source string (the same coordinates {@link import("./diagnostics.js").Span}
 * uses everywhere else in the core).
 */

import { MAX_EVAL_STEPS } from "./expr.js";
import { link } from "./import.js";
import { evaluationSteps } from "./ir/evaluation-steps.js";
import { parseUnmemoised } from "./parser.js";
import { fittedSheetOf, STEPS_PER_CHARACTER } from "./publish-fixes.js";
import { BUILTIN_REGISTRY } from "./registry.js";
import { resolveAllUnmemoised } from "./resolve-full.js";
import type { World } from "./world.js";
import { lex } from "./lexer.js";
import type { Applicability, FixSuggestion, Span } from "./diagnostics.js";

type PartState = "initial" | "replaced" | "inserted";

interface Part {
  /** Start offset of this part in the ORIGINAL source. */
  start: number;
  /** End offset (exclusive) of this part in the ORIGINAL source. */
  end: number;
  state: PartState;
  /** Rendered text: for `initial`, the original slice; otherwise the replacement. */
  text: string;
}

/** Sentinel thrown by {@link Data.replaceRange} when an edit hits already-edited
 *  text; {@link applyFixes} translates it into a skip reason. */
const OVERLAP_REASON = "overlaps an earlier fix";

/**
 * A piece table over an immutable source string: replace ranges cheaply while
 * keeping every not-yet-applied edit addressable in original coordinates.
 */
export class Data {
  private readonly original: string;
  private parts: Part[];

  constructor(source: string) {
    this.original = source;
    this.parts = [{ start: 0, end: source.length, state: "initial", text: source }];
  }

  /** Render the current content by concatenating the parts in order. */
  render(): string {
    let out = "";
    for (const p of this.parts) out += p.text;
    return out;
  }

  /**
   * Replace the original-source range `[start, end)` with `newText`
   * (an insertion when `start === end`). Throws on an invalid range or on
   * touching text an earlier edit already changed — except replacing the exact
   * same range with the exact same text, which is an idempotent no-op success.
   */
  replaceRange(start: number, end: number, newText: string): void {
    if (start > end) throw new Error(`invalid range ${start}..${end}: start is past end`);
    if (end > this.original.length)
      throw new Error(`invalid range ${start}..${end}: source is only ${this.original.length} long`);

    const insertOnly = start === end;

    // We always split a single covering `initial` part into up to three pieces
    // (left / replacement / right), so an `initial` part can never overlap
    // another and two `initial` parts never touch. Skip zero-width `inserted`
    // parts when locating the covering part, so an insertion adjacent to a prior
    // insertion lands after it (matches rustfix).
    const idx = this.parts.findIndex((p) => p.state !== "inserted" && p.start <= start && p.end >= end);
    if (idx < 0) throw new Error(OVERLAP_REASON);

    const part = this.parts[idx]!;

    // Replacing the exact same range with the exact same text: allow it (no-op).
    if (part.start === start && part.end === end && part.state === "replaced" && part.text === newText) return;

    if (part.state !== "initial") throw new Error(OVERLAP_REASON);

    const replacement: Part[] = [];
    if (start > part.start)
      replacement.push({
        start: part.start,
        end: start,
        state: "initial",
        text: this.original.slice(part.start, start),
      });
    replacement.push({ start, end, state: insertOnly ? "inserted" : "replaced", text: newText });
    if (end < part.end)
      replacement.push({ start: end, end: part.end, state: "initial", text: this.original.slice(end, part.end) });

    this.parts = [...this.parts.slice(0, idx), ...replacement, ...this.parts.slice(idx + 1)];
  }
}

/** Options for {@link applyFixes}. */
export interface ApplyFixesOptions {
  /**
   * The widest {@link Applicability} tier to apply. Default `"machine-applicable"`
   * — only fully-confident fixes. Pass `"maybe-incorrect"` to also apply
   * likely-correct fixes. `"has-placeholders"` and `"unspecified"` are **never**
   * applied, whatever this is set to.
   */
  maxApplicability?: Applicability;
}

/** The outcome of {@link applyFixes}: the rewritten source plus what was and
 *  wasn't applied. */
export interface ApplyReport {
  /** The source after applying every committed suggestion. */
  output: string;
  /** Suggestions that were applied, in the order applied. */
  applied: FixSuggestion[];
  /** Suggestions that were skipped, each with a human-readable reason. */
  skipped: { suggestion: FixSuggestion; reason: string }[];
}

const firstEditStart = (s: FixSuggestion): number =>
  s.edits.reduce((min, e) => Math.min(min, e.span.start), Number.POSITIVE_INFINITY);

/**
 * Rank an {@link Applicability} for the confidence gate: `machine-applicable` (0)
 * < `maybe-incorrect` (1); the placeholder/unspecified tiers are never
 * applicable (∞).
 */
const APPLY_RANK: Record<Applicability, number> = {
  "machine-applicable": 0,
  "maybe-incorrect": 1,
  "has-placeholders": Number.POSITIVE_INFINITY,
  unspecified: Number.POSITIVE_INFINITY,
};

/** Total change magnitude of a suggestion: Σ over its edits of the UTF-16 code units it
 *  removes (`span.end - span.start`) plus the units it inserts (`newText.length`).
 *  The smaller-change-wins term of {@link rankFixes} (egg-style extraction). */
const editMagnitude = (s: FixSuggestion): number =>
  s.edits.reduce((sum, e) => sum + (e.span.end - e.span.start) + e.newText.length, 0);

/**
 * Order the mutually-exclusive {@link FixSuggestion} ALTERNATIVES on **one**
 * diagnostic (see {@link import("./diagnostics.js").FixSuggestion}) into a single
 * canonical, deterministic sequence so every consumer — the `arch fix` fixpoint,
 * LSP quick-fixes — picks or presents them the same way. Returns a **new** sorted
 * array; the input is not mutated (pure).
 *
 * Suggestions are compared by a cost tuple, lexicographically:
 * 1. {@link APPLY_RANK} of `applicability` — the more confidently applicable fix
 *    first (`machine-applicable` < `maybe-incorrect` < placeholder/unspecified);
 * 2. total edit magnitude ({@link editMagnitude}) — the smallest change wins;
 * 3. earliest edit start offset ({@link firstEditStart});
 * 4. original array index — a stable tie-break.
 *
 * Where every alternative moves one opening along its wall (`opening-move`), 2 and 3 are left out: what
 * counts is how far it goes, and the producer (`openingMoveFix`, `./fix-producers.ts`) lists the nearer
 * move first, then the shorter edit. An array order, not a field, so that a copy or a JSON reply of the
 * fixes ranks as the report itself does (RM9.1095).
 *
 * On a singleton array this is the identity.
 */
export function rankFixes(fixes: FixSuggestion[]): FixSuggestion[] {
  const listed = fixes.every((f) => f.fixId === "opening-move");
  return fixes
    .map((fix, index) => ({ fix, index }))
    .sort(
      (a, b) =>
        APPLY_RANK[a.fix.applicability] - APPLY_RANK[b.fix.applicability] ||
        (listed ? 0 : editMagnitude(a.fix) - editMagnitude(b.fix) || firstEditStart(a.fix) - firstEditStart(b.fix)) ||
        a.index - b.index,
    )
    .map(({ fix }) => fix);
}

/**
 * Apply `suggestions` to `source`, atomically per suggestion and deterministically.
 *
 * Suggestions are filtered by {@link Applicability} (see
 * {@link ApplyFixesOptions.maxApplicability}), then processed in a deterministic
 * order — by their earliest edit's start offset, ties broken by original array
 * order. Each surviving suggestion is applied into a trial copy of the piece
 * table; if any of its edits conflicts (overlaps an already-applied edit, or is
 * out of range) the **whole** suggestion is rolled back and recorded in
 * `skipped`. Pure: no I/O, and the same inputs always yield the same report.
 *
 * This orders suggestions across diagnostics by edit position only; it does **not**
 * treat the several `fixes` on one diagnostic as mutually-exclusive alternatives.
 * A caller that wants the pick-one semantics those alternatives promise should
 * reduce each diagnostic's `fixes` to its top-ranked one via {@link rankFixes}
 * before handing them here.
 */
export function applyFixes(source: string, suggestions: FixSuggestion[], opts: ApplyFixesOptions = {}): ApplyReport {
  const threshold = opts.maxApplicability === "maybe-incorrect" ? 1 : 0;
  const admissible = suggestions
    .map((suggestion, index) => ({ suggestion, index }))
    .filter(({ suggestion }) => APPLY_RANK[suggestion.applicability] <= threshold);

  // Deterministic order: earliest edit first, ties by original position.
  admissible.sort((a, b) => firstEditStart(a.suggestion) - firstEditStart(b.suggestion) || a.index - b.index);

  const applied: FixSuggestion[] = [];
  const skipped: { suggestion: FixSuggestion; reason: string }[] = [];

  // Whole-statement deletions (currently seat-drawn-twice) can leave an expectation
  // attached to the next statement, even when the result parses. Index original
  // token offsets once, including prefixes separated from their target by comments.
  const predicted = new Set<number>();
  if (source.includes("expect") && admissible.some(({ suggestion }) => suggestion.edits.some((e) => !e.newText))) {
    const { tokens } = lex(source);
    for (let i = 4; i < tokens.length; i++) {
      if (
        tokens[i - 4]!.type === "ident" &&
        tokens[i - 4]!.value === "expect" &&
        tokens[i - 3]!.type === "ident" &&
        tokens[i - 2]!.value === "reason" &&
        tokens[i - 1]!.type === "string"
      )
        predicted.add(tokens[i]!.start);
    }
  }

  for (const { suggestion } of admissible) {
    // NEVER edit the wrong file. A suggestion carrying `file` was produced from a
    // statement written in an `import`ed module: its spans are offsets into THAT source,
    // so splicing them here would corrupt unrelated bytes of this one. Skipped with a reason rather than silently dropped, so
    // `arch fix` can tell the author where the real edit belongs.
    if (suggestion.file !== undefined) {
      skipped.push({ suggestion, reason: `fix belongs to imported module "${suggestion.file}" — edit that file` });
      continue;
    }
    if (suggestion.edits.some((e) => !e.newText && predicted.has(e.span.start))) {
      skipped.push({ suggestion, reason: "deleting this element would detach its expect prefix" });
      continue;
    }
    // Edit spans are in ORIGINAL coordinates, so trial-apply this suggestion onto
    // a fresh table replaying every already-committed edit — a conflict there
    // means it touches text an earlier committed fix owns. All-or-nothing: on any
    // failure the suggestion contributes nothing (the trial table is discarded).
    const trial = cloneWithReplay(source, applied);
    let ok = true;
    let reason = OVERLAP_REASON;
    for (const edit of orderedEdits(suggestion.edits)) {
      try {
        trial.replaceRange(edit.span.start, edit.span.end, edit.newText);
      } catch (e) {
        ok = false;
        reason = e instanceof Error ? e.message : String(e);
        break;
      }
    }

    if (ok) applied.push(suggestion);
    else skipped.push({ suggestion, reason });
  }

  const output = cloneWithReplay(source, applied).render();
  if (output !== source) {
    const edit = applied.find((s) => fittedSheetOf.has(s));
    if (edit) return preserveSheet(source, { output, applied, skipped }, fittedSheetOf.get(edit)!);
  }
  return { output, applied, skipped };
}

/** Try the complete batch first. Only split a batch that introduced drawing
 * overflow. Always test the next group on top of the edits already accepted,
 * in original coordinates, so two individually safe edits cannot spoil the sheet together. */
function preserveSheet(source: string, batch: ApplyReport, world: World): ApplyReport {
  const { applied, skipped } = batch;
  let spent = 0;
  const overflows = (text: string): boolean => {
    const { plan } = parseUnmemoised(text);
    if (!plan) return false;
    const linked = link(plan, world, BUILTIN_REGISTRY, parseUnmemoised);
    const result = resolveAllUnmemoised(linked.plan, BUILTIN_REGISTRY, world);
    spent += evaluationSteps(result) + text.length * STEPS_PER_CHARACTER;
    for (const mod of linked.modules?.values() ?? []) spent += (mod?.src.length ?? 0) * STEPS_PER_CHARACTER;
    return result.diagnostics.some((d) => d.code === "W_DRAWING_OVERFLOW");
  };
  if (!overflows(batch.output)) return batch;

  const kept: FixSuggestion[] = [];
  let output = source;
  // failedAt records the prefix length for which this group already overflowed.
  const pending: { start: number; end: number; failedAt?: number }[] = [{ start: 0, end: applied.length, failedAt: 0 }];
  while (pending.length) {
    const { start, end, failedAt } = pending.pop()!;
    if (kept.length !== failedAt) {
      // Bound the work across retries. An unverified edit stays unresolved.
      spent += kept.length + end - start;
      if (spent >= MAX_EVAL_STEPS) {
        for (let i = start; i < end; i++)
          skipped.push({ suggestion: applied[i]!, reason: "could not verify sheet fit after W_DRAWING_OVERFLOW" });
        continue;
      }
      const previous = kept.length;
      for (let i = start; i < end; i++) kept.push(applied[i]!);
      const candidate = cloneWithReplay(source, kept).render();
      if (!overflows(candidate)) {
        output = candidate;
        continue;
      }
      kept.length = previous;
    }
    if (end === start + 1) {
      skipped.push({ suggestion: applied[start]!, reason: "would introduce W_DRAWING_OVERFLOW on a sheet that fits" });
      continue;
    }
    const mid = (start + end) >>> 1;
    // Visit the left half first. If all of it fits, the right half with
    // that prefix is the combined trial that just failed.
    pending.push({ start: mid, end, failedAt: kept.length + (mid - start) }, { start, end: mid });
  }
  return { output, applied: kept, skipped };
}

/** Edits of one suggestion, ordered by span for a stable, self-consistent replay. */
function orderedEdits(edits: { span: Span; newText: string }[]): { span: Span; newText: string }[] {
  return [...edits].sort((a, b) => a.span.start - b.span.start || a.span.end - b.span.end);
}

/** A fresh piece table with every already-committed suggestion's edits replayed —
 *  the base a trial applies its own edits on top of. */
function cloneWithReplay(source: string, committed: FixSuggestion[]): Data {
  const d = new Data(source);
  for (const s of committed)
    for (const edit of orderedEdits(s.edits)) d.replaceRange(edit.span.start, edit.span.end, edit.newText);
  return d;
}
