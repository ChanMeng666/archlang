/**
 * The checked maker of a new diagnostic.
 * Apart because the playground takes whole files (`src/compile-path.ts`, `src/describe-path.ts`), and no first render reads this.
 */
import type { Span, Diagnostic } from "./diagnostics.js";
import type { CatalogCode } from "./error-catalog.js";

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
