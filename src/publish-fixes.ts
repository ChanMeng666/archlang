/** The checks on a finished report, before an editor or API can publish the edits.
 * The embed needs only the drawing and error messages, so these stay off its path. */
import type { PlanNode } from "./ast.js";
import { attachPosFix } from "./attach-pos-fix.js";
import type { Diagnostic, FixEdit, FixSuggestion } from "./diagnostics.js";
import { spellingGuess } from "./fix-producers.js";
import { coversComment, link, modulesOf } from "./import.js";
import type { PlanResolution } from "./ir.js";
import { lexUnmemoised } from "./lexer.js";
import { parseUnmemoised } from "./parser.js";
import type { Registry } from "./registry.js";
import type { World } from "./world.js";

/** Reason for withholding a machine edit, shared by the compiler and fix clients. */
export const COMMENT_LOSS = "The automatic edit would remove a comment.";

export const EDIT_ADVICE = { attachPosFix, publishFixes };
export type EditAdvice = typeof EDIT_ADVICE;

/** The caller's own resolver, with the readers it was handed: a trial is read as the source was. */
type Resolve = (ast: PlanNode, registry: Registry, world: World) => PlanResolution;

export function publishFixes(
  source: string,
  plan: PlanNode | undefined,
  diagnostics: Diagnostic[],
  registry: Registry,
  world: World,
  resolve: Resolve,
): void {
  reconcileArcFixes(diagnostics);
  protectFixes(source, plan, diagnostics);
  proveSpelling(source, diagnostics, registry, world, resolve);
}

/** How many spelling fixes one report tries. The rest wait as suggestions until those are applied. */
const MAX_SPELLING_TRIALS = 4;

const isCapped = (d: Diagnostic): boolean => d.code === "E_DIAGNOSTIC_LIMIT";
/** Names two declarations already written in the source, which a misspelt statement only hid. */
const isRevealed = (d: Diagnostic): boolean => d.code === "E_DUP_ID";

/**
 * A did-you-mean stays `machine-applicable` only if the source with that one edit is free of the error
 * and has no error it did not have before (RM9.930). Only the parser's word lists chose it, and a list
 * is no grammar: `panels` after a window reads `panel`, which no window takes. One new error is no
 * count against it ({@link isRevealed}). Never modify a memoised diagnostic.
 */
function proveSpelling(source: string, ds: Diagnostic[], registry: Registry, world: World, resolve: Resolve): void {
  const errors = ds.filter((d) => d.severity === "error");
  // A capped report does not say which errors were there before.
  let left = errors.some(isCapped) ? 0 : MAX_SPELLING_TRIALS;
  for (const [i, d] of ds.entries()) {
    // The spelling producer's fix is the only one of its error, and one edit.
    const fix = d.fixes?.[0];
    if (fix?.fixId !== "spelling" || fix.applicability !== "machine-applicable") continue;
    const { span, newText } = fix.edits[0]!;
    // By place, never by message: a statement read again can renumber the generated ids after it.
    const key = ({ code, span: at, level, instance, file }: Diagnostic, moved: number) =>
      [code, (at?.start ?? 0) + (!file && at && at.start >= span.end ? moved : 0), level, instance, file].join();
    const holds = (): boolean => {
      const known = errors.filter((e) => e !== d).map((e) => key(e, newText.length - span.end + span.start));
      const clean = (after: readonly Diagnostic[]) =>
        after.every((e) => {
          const at = known.indexOf(key(e, 0));
          return e.severity !== "error" || isRevealed(e) || (at >= 0 && known.splice(at, 1));
        });
      const tried = parseUnmemoised(source.slice(0, span.start) + newText + source.slice(span.end), registry);
      if (!tried.plan || !clean(tried.diagnostics)) return false;
      const { plan, diagnostics } = link(tried.plan, world, registry);
      return clean(diagnostics) && clean(resolve(plan, registry, world).diagnostics);
    };
    if (left-- > 0 && holds()) continue;
    ds[i] = { ...d, fixes: d.fixes!.map(spellingGuess) };
  }
}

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

/** Use each alternative's own module offsets. Never change a memoised
 * diagnostic or drop the other suggestions when a replacement erases a comment. */
export function protectFixes(
  source: string,
  plan: PlanNode | undefined,
  diagnostics: Diagnostic[],
  carry?: (from: Diagnostic, to: Diagnostic) => Diagnostic,
): void {
  const modules = plan && modulesOf.get(plan);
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
