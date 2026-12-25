/**
 * Which catalogued codes a statement can raise, found by raising them (card AF18): each catalogue
 * example is compiled and linted, bare and inside {@link HOST}, and a code counts for the statement its
 * diagnostic points at. An example of one statement is also tried as the ones written alike
 * ({@link ALIKE}). No list is typed out, and no code is taken from the word after its `E_`.
 *
 * It is not every code: one that needs a larger plan than its example is not found here.
 */
import { compile } from "../src/compile.js";
import type { Diagnostic } from "../src/diagnostics.js";
import { ERROR_CATALOG } from "../src/error-catalog.js";
import { KEYWORDS } from "../src/grammar/tokens.js";
import { lint } from "../src/lint.js";
import { parse } from "../src/parser.js";

/** Statements written alike: an example of one is tried as each of the others. */
const ALIKE = [
  ["door", "window", "opening"],
  ["stair", "escalator"],
] as const;

const STATEMENTS: ReadonlySet<string> = new Set([...KEYWORDS.element, ...KEYWORDS.control]);
/** The statement keyword `src` has at byte `at`, or undefined. */
const keywordAt = (src: string, at: number): string | undefined => {
  const word = /^[a-z_]+/.exec(src.slice(at))?.[0];
  return word !== undefined && STATEMENTS.has(word) ? word : undefined;
};

/** Rooms and walls for a one-line example to stand in; none of the statements a signature covers. */
const HOST = `room id=bath at (0,0) size 3000x3000
  wall id=w1 exterior thickness 200 { (0,0) (3000,0) (3000,3000) (0,3000) close }`;

/** The keyword of the innermost statement around byte `at`, or undefined. */
function statementAt(src: string, at: number): string | undefined {
  const own = keywordAt(src, at);
  if (own !== undefined) return own;
  let best: { start: number; end: number } | undefined;
  const walk = (v: unknown): void => {
    if (Array.isArray(v)) v.forEach(walk);
    else if (v !== null && typeof v === "object") {
      const { kind, span } = v as { kind?: unknown; span?: { start: number; end: number } };
      if (typeof kind === "string" && span && span.start <= at && at <= span.end)
        if (keywordAt(src, span.start) !== undefined)
          if (!best || span.end - span.start < best.end - best.start) best = span;
      Object.values(v).forEach(walk);
    }
  };
  walk(parse(src).plan?.body);
  return best && keywordAt(src, best.start);
}

const plan = (body: string): string => `plan "E" {\n  units mm\n  ${body}\n}\n`;

/** Each statement keyword, with the catalogued codes an example raises on it. */
export function codesByStatement(topics: readonly string[]): Record<string, Set<string>> {
  const out: Record<string, Set<string>> = Object.fromEntries(topics.map((t) => [t, new Set<string>()]));
  for (const { code, example } of Object.values(ERROR_CATALOG)) {
    const leads = (k: string): boolean => new RegExp(`(^|\\n)\\s*${k} `).test(example);
    const alike: readonly string[] = ALIKE.find((g) => g.some(leads)) ?? [];
    const lead = alike.find(leads);
    const texts = lead
      ? alike.map((k) => example.replace(new RegExp(`(^|\\n)(\\s*)${lead} `, "g"), `$1$2${k} `))
      : [example];
    for (const text of texts) {
      if (!topics.some((t) => new RegExp(`\\b${t} `).test(text))) continue;
      const sources = /^\s*plan\b/.test(text) ? [text] : [plan(text), plan(`${HOST}\n  ${text}`)];
      for (const src of sources) {
        const raised: Diagnostic[] = [...compile(src, { noCache: true }).diagnostics, ...lint(src)];
        for (const d of raised)
          if (d.code === code && d.span) {
            const at = statementAt(src, d.span.start);
            if (at !== undefined) out[at]?.add(code);
          }
      }
    }
  }
  return out;
}
