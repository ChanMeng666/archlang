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
  const warn = (message: string) => diagnostics.push({ severity: "warning", code: "W_SANITIZED_CONFIG", message });
  const active = new Set<object>();
  type Fields = Record<string, unknown>;
  const frames: Array<{
    source: Fields | unknown[];
    out: Fields | unknown[];
    keys?: string[];
    length: number;
    next: number;
  }> = [];

  // Allocate one shell at a time. Only ancestors are active: two properties
  // sharing a child still receive independent copies and diagnostics.
  const copy = (v: unknown): unknown => {
    if (typeof v === "string" && isDisallowedConfigValue(v)) {
      warn("Stripped a disallowed config value");
      return "";
    }
    if (!v || typeof v !== "object") return v;
    active.add(v);
    if (Array.isArray(v)) {
      const out: unknown[] = [];
      frames.push({ source: v, out, length: v.length, next: 0 });
      return out;
    }
    const keys = Object.keys(v);
    const out: Fields = {};
    frames.push({ source: v as Fields, out, keys, length: keys.length, next: 0 });
    return out;
  };
  const value = copy(raw) as T;
  while (frames.length) {
    const f = frames[frames.length - 1]!;
    if (f.next === f.length) {
      active.delete(f.source);
      frames.pop();
      continue;
    }
    const i = f.next++;
    const key = f.keys?.[i];
    if (key !== undefined && DENIED_KEYS.has(key)) {
      warn(`Ignored disallowed config key "${key}"`);
      continue;
    }
    if (key === undefined && !(i in f.source)) {
      (f.out as unknown[]).length++;
      continue;
    }
    const child = key === undefined ? (f.source as unknown[])[i] : (f.source as Fields)[key];
    if (child && typeof child === "object" && active.has(child)) {
      warn("Ignored cyclic config reference");
      continue;
    }
    if (key === undefined) (f.out as unknown[]).push(copy(child));
    else (f.out as Fields)[key] = copy(child);
  }
  return { value, diagnostics };
}
