/** The checks on a finished report, before an editor or API can publish the edits.
 * The embed needs only the drawing and error messages, so these stay off its path. */
import type { PlanNode } from "./ast.js";
import { POSITION_ADVICE, type PositionFix } from "./attach-pos-fix.js";
import type { Diagnostic, FixEdit, FixSuggestion } from "./diagnostics.js";
import { MAX_EVAL_STEPS } from "./expr.js";
import { spellingCandidates, spellingFix } from "./fix-producers.js";
import { coversComment, link, modulesOf } from "./import.js";
import type { PlanResolution } from "./ir.js";
import type { KeepResult } from "./keep.js";
import { keepResultsOf } from "./ir/side-table-reads.js";
import { evaluationSteps } from "./ir/evaluation-steps.js";
import { lexUnmemoised } from "./lexer.js";
import { parseUnmemoised } from "./parser.js";
import type { Registry } from "./registry.js";
import { resolveAllUnmemoisedWith } from "./resolve-unmemoised.js";
import { NULL_WORLD, type World } from "./world.js";

/** Reason for withholding a machine edit, shared by the compiler and fix clients. */
export const COMMENT_LOSS = "The automatic edit would remove a comment.";

/** What a caller showing edits hands a compile: where an opening may go, and the last check on a finished edit. */
export interface EditAdvice {
  attachPosFix: PositionFix;
  publishFixes: typeof publishFixes;
  resolveAllUnmemoisedWith: typeof resolveAllUnmemoisedWith;
}

/** The advice of the playground page's first compile, before its editor has loaded `WALL_ADVICE` (`./wall-advice.ts`). */
export const EDIT_ADVICE: EditAdvice = { attachPosFix: POSITION_ADVICE, publishFixes, resolveAllUnmemoisedWith };

/** Resolves an edited plan as the report's own was resolved, in no memo, on the steps already spent. */
type Trial = (ast: PlanNode, stepsBefore: number) => PlanResolution;

/** The failures alone cannot identify a loop iteration. Keep its measured rows beside
 * the report, including those beyond the diagnostic cutoff, without changing its bytes. */
export const keepsByReport = new WeakMap<readonly Diagnostic[], readonly KeepResult[]>();

/** `resolved`: the resolution the report was made from. Without it and a `trial` no fix is tried. */
export function publishFixes(
  source: string,
  plan: PlanNode | undefined,
  diagnostics: Diagnostic[],
  registry: Registry,
  world: World,
  resolved?: PlanResolution | null,
  trial?: Trial,
): void {
  if (resolved?.diagnostics.some((d) => d.code === "W_KEEP_VIOLATED")) {
    const rows = keepResultsOf(resolved.ir, resolved.levels);
    if (rows) keepsByReport.set(diagnostics, rows);
  }
  reconcileArcFixes(diagnostics);
  if (resolved && trial) proveSpelling(source, plan, diagnostics, registry, world, trial, evaluationSteps(resolved));
  // A partial resolution can omit whole statements or the axes. Only a
  // successful compile establishes that the original drawing fits.
  const fitted = resolved?.ir.sheet?.drawingFits && !diagnostics.some((d) => d.severity === "error");
  protectFixes(source, plan, diagnostics, undefined, fitted);
}

const isCapped = (d: Diagnostic): boolean => d.code === "E_DIAGNOSTIC_LIMIT";
/** Names two declarations already written in the source, which a misspelt statement only hid. */
const isRevealed = (d: Diagnostic): boolean => d.code === "E_DUP_ID";
/** A module the world did not serve: a fact about the folder, whatever the word that now reads the import. */
const UNREAD = new Set(["NOT_FOUND", "OUTSIDE_ROOT", "NOT_ARCH", "TOO_LARGE"].map((c) => `E_IMPORT_${c}`));
const isUnread = (d: Diagnostic): boolean => UNREAD.has(d.code ?? "");
const isCandidate = (d: Diagnostic): boolean => !!d.fixes && spellingCandidates.has(d.fixes[0]!);

/** What a trial pays per character of the sources it parses again: a character read takes about as long
 *  as this many evaluation steps. */
export const STEPS_PER_CHARACTER = 8;

/**
 * A did-you-mean becomes `machine-applicable` only if the source with that one edit is free of the error
 * and has no error it did not have before (RM9.930). Only the parser's word lists chose it, and a list
 * is no grammar: `panels` after a window reads `panel`, which no window takes. Three new errors
 * are no count against it: a repeated id ({@link isRevealed}), a module that cannot be read
 * ({@link isUnread}), and the next misspelt word, which the first had kept from being read and which has a
 * fix of its own to try. The drawing budget is not asked.
 *
 * All the trials and the report's own resolution (`spent`) share one step budget, and a trial also pays
 * for the text it parses. What that leaves untried stays a suggestion, and is tried again once the first
 * fixes are applied. Never modify a memoised diagnostic, and never fill a memo with a trial.
 */
function proveSpelling(
  source: string,
  plan: PlanNode | undefined,
  ds: Diagnostic[],
  registry: Registry,
  world: World,
  trial: Trial,
  spent: number,
): void {
  // A capped report does not say which errors were there before.
  if (!ds.some(isCandidate) || ds.some(isCapped)) return;
  const errors = ds.filter((d) => d.severity === "error");
  let text = source.length;
  for (const m of (plan && modulesOf.get(plan))?.values() ?? []) text += m?.src.length ?? 0;
  for (const [i, d] of ds.entries()) {
    if (!isCandidate(d)) continue;
    spent += text * STEPS_PER_CHARACTER;
    if (spent > MAX_EVAL_STEPS) return;
    const { span, newText } = d.fixes![0]!.edits[0]!;
    const end = span.start + newText.length;
    // By place, never by message: a statement read again can renumber the generated ids after it.
    const key = ({ code, span: at, level, instance, file }: Diagnostic, moved: number) =>
      [code, (at?.start ?? 0) + (!file && at && at.start >= span.end ? moved : 0), level, instance, file].join();
    const holds = (): boolean => {
      const known = errors.filter((e) => e !== d).map((e) => key(e, end - span.end));
      const clean = (after: readonly Diagnostic[]) =>
        after.every((e) => {
          const at = known.indexOf(key(e, 0));
          if (e.severity !== "error" || isRevealed(e) || isUnread(e) || (at >= 0 && known.splice(at, 1))) return true;
          return isCandidate(e) && e.fixes![0]!.edits[0]!.span.start >= end;
        });
      const tried = parseUnmemoised(source.slice(0, span.start) + newText + source.slice(span.end), registry);
      if (!tried.plan || !clean(tried.diagnostics)) return false;
      const linked = link(tried.plan, world, registry, parseUnmemoised);
      if (!clean(linked.diagnostics)) return false;
      const resolution = trial(linked.plan, spent);
      spent = evaluationSteps(resolution);
      return clean(resolution.diagnostics);
    };
    if (holds()) ds[i] = { ...d, fixes: d.fixes!.map(provenSpelling) };
  }
}

const provenSpelling = ({ edits: [edit] }: FixSuggestion): FixSuggestion =>
  spellingFix(edit!.span, { word: edit!.newText, unique: true }, true, true)![0]!;

/** A shared radius edit may only be offered if every instance and storey that reports it
 * agrees. The capped report may be missing a refusal. Never modify a memoised diagnostic. */
function reconcileArcFixes(ds: Diagnostic[]): void {
  const key = (d: Diagnostic) => `${d.file ?? ""}:${d.span?.start}`;
  let refused: Set<string> | undefined;
  for (const d of ds)
    if (d.code === "E_ARC_RADIUS" && !d.fixes) {
      refused ??= new Set();
      refused.add(key(d));
    }
  const capped = ds.some((d) => d.code === "E_DIAGNOSTIC_LIMIT");
  if (!refused && !capped) return;
  for (let i = 0; i < ds.length; i++) {
    const d = ds[i]!;
    if (d.code === "E_ARC_RADIUS" && d.fixes && (capped || refused?.has(key(d)))) {
      const { fixes: _removed, ...rest } = d;
      ds[i] = rest;
    }
  }
}

/** A whole-statement rewrite can turn `800window` into `leftwindow`. Check
 * both seams, including the one left by a deletion, before publishing an edit. */
function separate(text: string, edit: FixEdit): FixEdit {
  const { start, end } = edit.span;
  let value = edit.newText;
  const left = text.charAt(start - 1);
  const right = text.charAt(end);
  if (/\w/.test(left) && /^\w/.test(value || right)) value = " " + value;
  if (/\w$/.test(value) && /\w/.test(right)) {
    // A bare number may touch a keyword (1799head). Let the lexer distinguish
    // a suffix or exponent. Two unit letters, x and a decimal start need at most five characters.
    if (!Number.isFinite(Number(value)) || lexUnmemoised("1" + text.slice(end, end + 5)).tokens[0]?.end !== 1)
      value += " ";
  }
  return value === edit.newText ? edit : { ...edit, newText: value };
}

/** Only edits offered for a drawing that fits need a sheet check. Retain the
 * already-read module texts, never a live reader, for a pure replay by applyFixes. */
export const fittedSheetOf = new WeakMap<FixSuggestion, World>();

/** Worker replies carry the fit verdict but lose weak keys. Pair the selected
 * copy with the editor's in-memory library without changing the posted row. */
export function onFittedSheet(fix: FixSuggestion, library: World = NULL_WORLD): FixSuggestion {
  if (fittedSheetOf.has(fix)) return fix;
  const local = { ...fix };
  fittedSheetOf.set(local, library);
  return local;
}

/** Use each alternative's own module offsets. Never change a memoised
 * diagnostic or drop the other suggestions when a replacement erases a comment. */
export function protectFixes(
  source: string,
  plan: PlanNode | undefined,
  diagnostics: Diagnostic[],
  carry?: (from: Diagnostic, to: Diagnostic) => Diagnostic,
  fitted = false,
): void {
  const modules = plan && modulesOf.get(plan);
  const sheet: World | undefined = fitted ? { read: (path) => modules?.get(path)?.src ?? null } : undefined;
  // A loop shares one list of suggestions across its iterations. Preserve
  // that sharing even when a long statement needs a separator.
  // The linker forwards no fixes. The resolver and lint stamp each fix with its own file.
  const memo = new Map<FixSuggestion[], FixSuggestion[]>();
  const protect = (original: FixSuggestion[]) => {
    const old = memo.get(original);
    if (old) return old;
    const safe = original.flatMap((f) => {
      const file = f.file;
      const mod = file === undefined ? undefined : modules?.get(file);
      const comments = file === undefined ? plan?.comments : mod?.comments;
      if (
        comments?.length &&
        f.applicability === "machine-applicable" &&
        f.edits.some((e) => coversComment(comments, e))
      )
        return [];
      const text = file === undefined ? source : mod?.src;
      return text === undefined ? f : { ...f, edits: f.edits.map((e) => separate(text, e)) };
    });
    if (sheet) for (const fix of safe) fittedSheetOf.set(fix, sheet);
    memo.set(original, safe);
    return safe;
  };
  const guarded = (d: Diagnostic) => ({ ...d, fixes: d.fixes && protect(d.fixes) });
  for (let i = 0; i < diagnostics.length; i++) {
    const d = diagnostics[i]!;
    if (!d.fixes) continue;
    const next = guarded(d);
    if (next.fixes && next.fixes.length < d.fixes.length) next.hints = [COMMENT_LOSS, ...(d.hints ?? [])];
    const { fixes, ...rest } = next;
    const result = fixes?.length ? next : rest;
    diagnostics[i] = carry ? carry(d, result) : result;
  }
}
