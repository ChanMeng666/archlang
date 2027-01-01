/** The checks on a finished report, before an editor or API can publish the edits.
 * The embed needs only the drawing and error messages, so these stay off its path. */
import type { PlanNode } from "./ast.js";
import { POSITION_ADVICE, type PositionFix } from "./attach-pos-fix.js";
import type { Diagnostic, FixEdit, FixSuggestion } from "./diagnostics.js";
import { coversComment, modulesOf } from "./import.js";
import { lexUnmemoised } from "./lexer.js";

/** Reason for withholding a machine edit, shared by the compiler and fix clients. */
export const COMMENT_LOSS = "The automatic edit would remove a comment.";

/** What a caller showing edits hands a compile: where an opening may go, and the last check on a finished edit. */
export interface EditAdvice {
  attachPosFix: PositionFix;
  publishFixes: typeof publishFixes;
}

/** The advice of the playground page's first compile, before its editor has loaded `WALL_ADVICE` (`./wall-advice.ts`). */
export const EDIT_ADVICE: EditAdvice = { attachPosFix: POSITION_ADVICE, publishFixes };

export function publishFixes(source: string, plan: PlanNode | undefined, diagnostics: Diagnostic[]): void {
  reconcileArcFixes(diagnostics);
  protectFixes(source, plan, diagnostics);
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
