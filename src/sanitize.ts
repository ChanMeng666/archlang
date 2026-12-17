/**
 * Config sanitization — a denylist for **untrusted** `.arch`-sourced config.
 *
 * Source-derived config (theme/style values) is escaped at the serialization
 * boundary (see `sanitizeTheme`), but a few shapes are better rejected outright:
 * prototype-polluting keys (`__proto__`, `constructor`, `prototype`) and string
 * values carrying markup (`<`, `>`) or a fetching CSS function (`url(…)`, `image-set(…)`), which could make an inline SVG fetch
 * attacker-selected resources from a `fill`/`stroke`. Trusted `CompileOptions` are
 * author-controlled and skip this entirely.
 */

import type { Diagnostic } from "./diagnostics.js";

const DENIED_KEYS = new Set(["__proto__", "constructor", "prototype"]);
const BAD_VALUE = /[<>]/;
const CSS_ESCAPED_NEWLINE = /\\(?:\r\n|[\n\r\f])/g;
const CSS_ESCAPE = /\\(?:([0-9a-f]{1,6})[ \t\r\n\f]?|([^\r\n\f0-9a-f]))/gi;
/** CSS functions that fetch: `url(…)`, and `image-set(…)` / `-webkit-image-set(…)`, which also take a bare string. */
const CSS_FETCH = /url\(|image-set\(/;

/**
 * Drop CSS comments in one linear pass (a lazy `/\*…*\/` regex is quadratic on many unclosed
 * openers). An unclosed `/*` is kept as text, so what follows it is still scanned.
 */
function stripCssComments(value: string): string {
  let out = "";
  let at = 0;
  for (;;) {
    const open = value.indexOf("/*", at);
    const close = open === -1 ? -1 : value.indexOf("*/", open + 2);
    if (close === -1) return out + value.slice(at);
    out += value.slice(at, open);
    at = close + 2;
  }
}

/** Drop whitespace and control characters (U+0000–U+0020, U+007F), which CSS can put inside `url (`. */
function stripControls(value: string): string {
  let out = "";
  for (const ch of value) {
    const code = ch.charCodeAt(0);
    if (code > 0x20 && code !== 0x7f) out += ch;
  }
  return out;
}

/** Undo CSS escapes and drop whitespace and control characters, optionally comments first. */
function normalizeCss(value: string, dropComments: boolean): string {
  return stripControls(
    (dropComments ? stripCssComments(value) : value)
      .replace(CSS_ESCAPED_NEWLINE, "")
      .replace(CSS_ESCAPE, (_whole, hex: string | undefined, escaped: string | undefined) => {
        if (hex === undefined) return escaped ?? "";
        const point = Number.parseInt(hex, 16);
        return point === 0 || point > 0x10ffff ? "\uFFFD" : String.fromCodePoint(point);
      }),
  ).toLowerCase();
}

/**
 * CSS identifier escapes and comments can conceal a fetching function from a literal substring
 * check. The text is read twice, with and without comments: a `/*` inside a CSS string is text,
 * so stripping it alone could hide a real `url(` that follows it.
 */
function hasCssUrl(value: string): boolean {
  return CSS_FETCH.test(normalizeCss(value, true)) || CSS_FETCH.test(normalizeCss(value, false));
}

/** True if a config string value carries markup or any fetching CSS function. */
export function isDisallowedConfigValue(s: string): boolean {
  return BAD_VALUE.test(s) || hasCssUrl(s);
}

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
