/**
 * The rename law of RM9.53 (design `docs/plans/product-roadmap/design/rm9.53-id-navigation.md` §4),
 * importable without vitest so one body measures any tree.
 *
 * For one source: at every `id=<name>` the text writes, found by the lexer and not by the index
 * under test, ask for a rename to a name the source does not hold. A refusal is returned with its
 * reason, for the caller to hold against the exceptions it names. Each rename given is applied; then every page's SVG, `describe()`, `lint()` and `compile().diagnostics`
 * of the renamed text, with each new name written back as the old one, must be the original's.
 * Renaming every renamed id back, in the same order, must give the original text byte for byte.
 *
 * How the two sides are compared:
 * - A new name has the old name's LENGTH whenever the old one has four characters or more (`zq` +
 *   a counter, padded). Every UTF-16 offset in the text is then where it was, so the outputs are
 *   compared whole: spans, lines and columns included.
 * - A shorter id (`a`, `w1`) cannot take a same-length name that is also absent from every output,
 *   so it takes a longer one. Offsets after it move, and the comparison then drops the positional
 *   keys of the diagnostics (`span`, `line`, `col`, `relatedSpans`, `fixes`, `expectedAt`) and
 *   nothing else.
 * - The names are written back with a plain replace: a new name occurs nowhere in the original
 *   text or its outputs (checked), so every occurrence in the renamed outputs is the id.
 */

import { allStoreysDiagnosticsParts, type CompilerApi } from "./byte-identity-payload.js";

/** The language-service half the law drives, and the lexer that finds what the author wrote. */
export interface RenameApi {
  lex(source: string): { tokens: { type: string; value: string; start: number }[] };
  renameOutcome(
    source: string,
    offset: number,
    newName: string,
  ): { edits: { span: { start: number; end: number }; newText: string }[] } | { refused: string } | null;
}

/** One `id=<name>` as written: the word before `id` (the statement's keyword), the name, where. */
export interface IdSite {
  keyword: string;
  name: string;
  start: number;
}

/** Every `id = <name>` of `source`, by its tokens alone. */
export function idSites(api: Pick<RenameApi, "lex">, source: string): IdSite[] {
  const t = api.lex(source).tokens;
  const out: IdSite[] = [];
  for (let i = 1; i + 2 < t.length; i++)
    if (t[i]!.type === "ident" && t[i]!.value === "id" && t[i + 1]!.type === "equals" && t[i + 2]!.type === "ident")
      out.push({ keyword: t[i - 1]!.value, name: t[i + 2]!.value, start: t[i + 2]!.start });
  return out;
}

export interface RenameLawResult {
  /** How many `id=` names the text writes. */
  written: number;
  /** How many ids were renamed (and renamed back). */
  renamed: number;
  /** Every `id=` that was not renamed, with the reason given (`null`: none was given). */
  refusals: { keyword: string; name: string; refused: string | null }[];
  /** Whether every new name kept its old name's length, so positions were compared too. */
  exact: boolean;
  /** Every way the law failed; empty when it holds. */
  failures: string[];
}

const POSITIONAL = new Set(["span", "line", "col", "relatedSpans", "fixes", "expectedAt", "endLine", "endCol"]);

/** `json` without the keys that hold a position in the source. */
function withoutPositions(json: string): string {
  return JSON.stringify(JSON.parse(json), (k, v: unknown) => (POSITIONAL.has(k) ? undefined : v));
}

function applyEdits(source: string, edits: { span: { start: number; end: number }; newText: string }[]): string {
  let out = source;
  for (const e of [...edits].sort((a, b) => b.span.start - a.span.start))
    out = out.slice(0, e.span.start) + e.newText + out.slice(e.span.end);
  return out;
}

export function renameLaw(api: CompilerApi & RenameApi, src: string): RenameLawResult {
  const failures: string[] = [];
  const refusals: RenameLawResult["refusals"] = [];
  const before = allStoreysDiagnosticsParts(api, src);
  const haystack = [src, ...before].join("\n");
  const written = idSites(api, src).length;
  /** The renames made: the site's ordinal, the new name, the old one. */
  const names: [site: number, fresh: string, old: string][] = [];
  let exact = true;
  let cur = src;
  let n = 0;
  const freshFor = (old: string): string => {
    for (;;) {
      const tag = `zq${(n++).toString(36)}`;
      const name = old.length >= 4 && tag.length <= old.length ? tag.padEnd(old.length, "q") : `${tag}zq`;
      if (!haystack.includes(name) && !names.some(([, f]) => f.includes(name) || name.includes(f))) return name;
    }
  };
  const result = (): RenameLawResult => ({ written, renamed: names.length, refusals, exact, failures });
  for (let i = 0; i < written; i++) {
    const s = idSites(api, cur)[i];
    if (!s) {
      failures.push(`\`id=\` number ${i} is gone after ${names.length} renames`);
      break;
    }
    const fresh = freshFor(s.name);
    const out = api.renameOutcome(cur, s.start, fresh);
    if (!out || !("edits" in out)) {
      refusals.push({ keyword: s.keyword, name: s.name, refused: out ? out.refused : null });
      continue;
    }
    if (fresh.length !== s.name.length) exact = false;
    cur = applyEdits(cur, out.edits);
    names.push([i, fresh, s.name]);
  }
  const back = (text: string): string => names.reduce((t, [, fresh, old]) => t.replaceAll(fresh, old), text);
  if (back(cur) !== src) failures.push("the renamed text, with the names written back, is not the original text");
  const after = allStoreysDiagnosticsParts(api, cur);
  if (after.length !== before.length) failures.push(`${before.length} parts before, ${after.length} after`);
  const pages = before.length - 3;
  const label = (k: number): string =>
    k < pages ? `SVG page ${k + 1}` : ["describe()", "lint()", "compile().diagnostics"][k - pages]!;
  for (let k = 0; k < Math.min(before.length, after.length); k++) {
    let a = back(after[k]!);
    let b = before[k]!;
    if (!exact && k >= pages) {
      a = withoutPositions(a);
      b = withoutPositions(b);
    }
    if (a !== b) {
      let at = 0;
      while (at < a.length && a[at] === b[at]) at++;
      failures.push(
        `${label(k)} differs at ${at}: …${b.slice(Math.max(0, at - 60), at + 60)}… became …${a.slice(Math.max(0, at - 60), at + 60)}…`,
      );
    }
  }
  // Back again, in the same order: the text must be the original, byte for byte.
  let undo = cur;
  for (const [site, fresh, old] of names) {
    const s = idSites(api, undo)[site];
    const out = s ? api.renameOutcome(undo, s.start, old) : null;
    if (!out || !("edits" in out)) {
      failures.push(`renaming "${fresh}" back to "${old}" refused: ${out ? out.refused : "not a name"}`);
      return result();
    }
    undo = applyEdits(undo, out.edits);
  }
  if (undo !== src) failures.push("renaming every id back does not give the original text");
  return result();
}
