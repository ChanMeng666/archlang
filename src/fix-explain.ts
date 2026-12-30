/** Why a `fix` run that applied nothing left each warning as it is: the CLI's and MCP's `unfixedWarnings`. */
import type { Diagnostic, FixSuggestion, Span } from "./diagnostics.js";
import { rankFixes } from "./fix-apply.js";

export const COMMENT_LOSS = "The automatic edit would remove a comment.";

/** One warning a zero-fix `fix` run left, and why no automatic edit was made. */
export interface UnfixedWarning {
  code?: string;
  message: string;
  span?: Span;
  file?: string;
  level?: number;
  reason: string;
}

/**
 * Each warning in `diagnostics` with the reason `fix` did not change it: a hint only, a fix
 * `applyFixes` declined (`declined`, its reason), one above the applicability the run allowed
 * (`unsafe` admits `maybe-incorrect`), or, for an admissible fix, why the run stopped
 * (`stopReason`: a rolled-back pass).
 */
export function explainUnfixed(
  diagnostics: readonly Diagnostic[],
  opts: { declined: ReadonlyMap<FixSuggestion, string>; unsafe?: boolean; stopReason?: string },
): UnfixedWarning[] {
  return diagnostics
    .filter((d) => d.severity === "warning")
    .map((d) => {
      const [fix] = rankFixes(d.fixes ?? []);
      let reason: string;
      if (!fix && d.hints?.includes(COMMENT_LOSS)) reason = COMMENT_LOSS;
      else if (!fix)
        reason = d.hints?.length ? `hint only: ${d.hints.join(" ")}` : "no automatic edit; needs an author decision";
      else if (opts.declined.has(fix)) reason = opts.declined.get(fix)!;
      else if (fix.applicability === "maybe-incorrect" && !opts.unsafe)
        reason = `needs review (--unsafe): ${fix.title}`;
      else if (fix.applicability === "has-placeholders") reason = `needs values from the author: ${fix.title}`;
      else if (fix.applicability === "unspecified") reason = `needs review (unspecified applicability): ${fix.title}`;
      else reason = opts.stopReason ?? "no automatic edit";
      return { code: d.code, message: d.message, span: d.span, file: d.file, level: d.level, reason };
    });
}
