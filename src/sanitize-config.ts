/**
 * The guard on a theme configuration from outside.
 * Apart because the playground's compiler chunk takes whole files (`src/compile-path.ts`), and no compile reads this.
 */
import type { Diagnostic } from "./diagnostics.js";
import { isDisallowedConfigValue } from "./sanitize.js";

const DENIED_KEYS = new Set(["__proto__", "constructor", "prototype"]);

/**
 * Deep-sanitize an untrusted config value: drop prototype-polluting keys and
 * blank disallowed string values, collecting a diagnostic for each. Objects are
 * rebuilt with safe assignment (denied keys are never written), so prototype
 * pollution is impossible regardless of input shape.
 */
export function sanitizeConfig<T>(raw: unknown): { value: T; diagnostics: Diagnostic[] } {
  const diagnostics: Diagnostic[] = [];
  const walk = (v: unknown): unknown => {
    if (typeof v === "string") {
      if (isDisallowedConfigValue(v)) {
        diagnostics.push({
          severity: "warning",
          code: "W_SANITIZED_CONFIG",
          message: "Stripped a disallowed config value",
        });
        return "";
      }
      return v;
    }
    if (Array.isArray(v)) return v.map(walk);
    if (v && typeof v === "object") {
      const out: Record<string, unknown> = {};
      for (const k of Object.keys(v as Record<string, unknown>)) {
        if (DENIED_KEYS.has(k)) {
          diagnostics.push({
            severity: "warning",
            code: "W_SANITIZED_CONFIG",
            message: `Ignored disallowed config key "${k}"`,
          });
          continue;
        }
        out[k] = walk((v as Record<string, unknown>)[k]);
      }
      return out;
    }
    return v;
  };
  return { value: walk(raw) as T, diagnostics };
}
