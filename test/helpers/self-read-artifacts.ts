/**
 * Which generated artifacts their own generator READS: a static scan of each `gen:*` script, and of
 * every module it imports by a relative path (transitively), for `scripts/sync-main.mjs`'s
 * partial-artifact guard (`test/sync-main.test.ts`). A generator that reads the file it writes keeps
 * something of the old file (a hand-written part outside a marked region, the fields it does not
 * derive), so the file is partial unless the read is only a comparison. The imported modules count
 * because a generator's reads often live in a helper module (`gen:doors` reads its community surfaces
 * in `scripts/community-list.ts`); the pure core under `src/` (no I/O outside the CLI) is not scanned.
 *
 * Static on purpose: running every generator against a planted artifact would cost the whole of
 * `gen:all` per test run, and every generator reads through `readFileSync` (directly or through a
 * one-line helper such as `read`/`readJson`) with a path that is a string literal, an exported constant
 * or a local variable bound to one, or `resolve(ROOT, s.file)` inside `for (const s of TABLE)` over an
 * array literal of the same module whose rows name `file:` as a literal or an exported constant (as
 * `gen:doors` reads its block surfaces), or `resolve(ROOT, NAME.file)` with `const NAME = { file: … }`
 * one object literal of the same module (as `gen:doors` names the README it writes whole, card
 * RM9.241). The scan follows exactly those five forms; a read it cannot
 * place but whose path the same module also writes counts against every artifact of the row, so it
 * errs towards "reads its own output".
 */

import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, normalize } from "node:path";
import { GENERATORS } from "../../scripts/generators.js";

/** The text of each first argument passed to `callee(` in `src`, by a bracket-depth scan (no regex backtracking). */
export function firstArgs(src: string, callee: string): string[] {
  const out: string[] = [];
  const needle = `${callee}(`;
  let at = src.indexOf(needle);
  while (at >= 0) {
    const before = at === 0 ? "" : src[at - 1];
    if (!/[\w$.]/.test(before ?? "")) {
      let depth = 0;
      let i = at + needle.length;
      const start = i;
      for (; i < src.length; i++) {
        const c = src[i];
        if (c === "(" || c === "[" || c === "{") depth++;
        else if (c === ")" || c === "]" || c === "}") {
          if (depth === 0) break;
          depth--;
        } else if (c === "," && depth === 0) break;
      }
      out.push(src.slice(start, i).trim());
    }
    at = src.indexOf(needle, at + needle.length);
  }
  return out;
}

/** `export const NAME = "literal"` across `scripts/*.ts`: constant name → path. */
function exportedPathConstants(root: string): Map<string, string> {
  const names = new Map<string, string>();
  for (const f of readdirSync(join(root, "scripts"))) {
    if (!f.endsWith(".ts")) continue;
    for (const m of readFileSync(join(root, "scripts", f), "utf8").matchAll(
      /export const ([A-Z][A-Z0-9_]*) = "([^"\n]+)"/g,
    )) {
      names.set(m[1] as string, m[2] as string);
    }
  }
  return names;
}

/** The script file a `gen:*` npm script runs (its last `.ts` argument). */
function scriptFile(root: string, script: string): string {
  const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8")) as { scripts: Record<string, string> };
  const cmd = pkg.scripts[script];
  const file = cmd
    ?.split(/\s+/)
    .filter((w) => w.endsWith(".ts"))
    .pop();
  if (!file) throw new Error(`${script}: no .ts script in ${JSON.stringify(cmd)}`);
  return file;
}

/**
 * The script itself and every module it imports by a relative path, transitively, as repository paths
 * (a `.js` specifier names its `.ts` source when there is one). JSON, missing files and the pure core
 * are skipped.
 */
export function moduleClosure(root: string, entry: string): string[] {
  const seen: string[] = [];
  const queue = [normalize(entry).replace(/\\/g, "/")];
  while (queue.length > 0) {
    const file = queue.shift() as string;
    if (seen.includes(file)) continue;
    // The compiler under `src/` does no I/O outside the CLI (AGENTS.md), so it reads no artifact: not
    // scanned, nor followed (it would add some 300 modules to every generator that imports the core).
    if (file.startsWith("src/") && file !== "src/cli.ts" && !file.startsWith("src/cli/")) continue;
    let src: string;
    try {
      src = readFileSync(join(root, file), "utf8");
    } catch {
      continue;
    }
    seen.push(file);
    for (const m of src.matchAll(/\b(?:from|import)\s*\(?\s*"(\.{1,2}\/[^"\n]+)"/g)) {
      const spec = m[1] as string;
      if (spec.endsWith(".json")) continue;
      const target = normalize(join(dirname(file), spec)).replace(/\\/g, "/");
      const ts = target.replace(/\.js$/, ".ts");
      queue.push(ts !== target && existsSync(join(root, ts)) ? ts : target);
    }
  }
  return seen;
}

/**
 * The artifacts one module reads, by the rules in the header; `artifacts` is its generator's row and
 * `known` every row's artifacts.
 */
function moduleReads(
  src: string,
  artifacts: readonly string[],
  known: ReadonlySet<string>,
  constants: Map<string, string>,
): string[] {
  const found = new Set<string>();
  // `readFileSync` and the one-line helpers that wrap it (`const read = (p) => readFileSync(…)`).
  const readers = ["readFileSync"];
  for (const line of src.split("\n")) {
    const helper = /\b(?:const|let|function)\s+([A-Za-z_$][\w$]*)\b.*\breadFileSync\(/.exec(line);
    if (helper && helper[1] !== undefined) readers.push(helper[1]);
  }
  /** A path expression's value when it is a string literal or an exported path constant; else null. */
  const pathValue = (expr: string): string | null =>
    /^"([^"\n]+)"$/.exec(expr)?.[1] ?? (/^[A-Z][A-Z0-9_]*$/.test(expr) ? (constants.get(expr) ?? null) : null);
  /**
   * The `file:` paths of the tables a loop variable walks: `for (const s of TABLE)` with `TABLE` an
   * array literal in this module. Null when the variable walks anything else, or a row's `file:` is
   * neither a literal nor an exported constant.
   */
  const loopFiles = (variable: string): string[] | null => {
    const tables = [...src.matchAll(new RegExp(`for \\(const ${variable} of ([A-Z][A-Z0-9_]*)\\)`, "g"))].map(
      (m) => m[1] as string,
    );
    if (tables.length === 0) return null;
    const files: string[] = [];
    for (const table of tables) {
      // The rows start after the declaration's `= [`, so an inline type (`{ file: string }[]`) is not a row.
      const decl = new RegExp(`\\bconst ${table}\\b[^=\\n]*= \\[`).exec(src);
      const start = decl === null ? -1 : decl.index + decl[0].length;
      const end = start < 0 ? -1 : src.indexOf("\n]", start);
      if (end < 0) return null;
      const rows = [...src.slice(start, end).matchAll(/\bfile:\s*([^,}\n]+)/g)].map((m) => (m[1] as string).trim());
      if (rows.length === 0) return null;
      for (const row of rows) {
        const value = pathValue(row);
        if (value === null) return null;
        files.push(value);
      }
    }
    return files;
  };
  /**
   * The `file:` of `const NAME = { … }`, one object literal of this module on one line (as
   * `gen:doors`' `README_SURFACE`), when it is a literal or an exported constant; else null.
   */
  const objectFile = (name: string): string | null => {
    const decl = new RegExp(`\\bconst ${name}\\b[^=\\n]*= \\{([^}\\n]*)\\}`).exec(src);
    const row = decl?.[1] === undefined ? undefined : /\bfile:\s*([^,}\n]+)/.exec(decl[1])?.[1];
    return row === undefined ? null : pathValue(row.trim());
  };
  /** The artifacts one path expression names: literals and exported constants, or a local bound to one. */
  const named = (expr: string, seen = new Set<string>()): string[] | null => {
    const hits = artifacts.filter(
      (a) =>
        expr.includes(JSON.stringify(a)) ||
        [...constants].some(([name, path]) => path === a && new RegExp(`\\b${name}\\b`).test(expr)),
    );
    if (hits.length > 0) return hits;
    // A path built from a loop over a table of this module (`resolve(ROOT, s.file)` inside
    // `for (const s of SURFACES)`, as `gen:doors` reads its block surfaces): that table's files.
    const field = /^(?:resolve|join)\(\s*ROOT\s*,\s*([A-Za-z_$][\w$]*)\.file\s*\)$/.exec(expr);
    if (field?.[1] !== undefined) {
      const files = loopFiles(field[1]);
      const placed = files === null ? [] : artifacts.filter((a) => files.includes(a));
      if (placed.length > 0 || files?.every((f) => known.has(f))) return placed;
      // …or the `file:` of one object literal of this module (`resolve(ROOT, README_SURFACE.file)`).
      const file = objectFile(field[1]);
      if (file !== null && known.has(file)) return artifacts.filter((a) => a === file);
      // A path no generator's row lists is not placed: the write-back fallback decides.
      return null;
    }
    const local = /^(?:resolve|join)\(\s*ROOT\s*,\s*([A-Za-z_$][\w$]*)\s*\)$|^([A-Za-z_$][\w$]*)$/.exec(expr);
    const name = local?.[1] ?? local?.[2];
    if (name === undefined || seen.has(name)) return null;
    seen.add(name);
    const def = new RegExp(`\\b(?:const|let)\\s+${name}\\s*=\\s*([^;\\n]+)`).exec(src);
    return def?.[1] === undefined ? null : named(def[1].trim(), seen);
  };
  const writes = new Set(firstArgs(src, "writeFileSync"));
  for (const reader of readers) {
    for (const arg of firstArgs(src, reader)) {
      const hits = named(arg);
      if (hits !== null) for (const a of hits) found.add(a);
      // A path the scan cannot place but that the module also writes to: every artifact of the row.
      else if (writes.has(arg)) for (const a of artifacts) found.add(a);
    }
  }
  return [...found];
}

/**
 * Every artifact whose own generator reads it, per the rules in the header. `generators` defaults to
 * the real table; a test passes a planted one.
 */
export function selfReadArtifacts(
  root: string,
  generators: readonly { script: string; artifacts: readonly string[] }[] = GENERATORS,
): string[] {
  const constants = exportedPathConstants(root);
  const known = new Set(generators.flatMap((g) => g.artifacts));
  const found = new Set<string>();
  for (const { script, artifacts } of generators) {
    for (const file of moduleClosure(root, scriptFile(root, script))) {
      for (const a of moduleReads(readFileSync(join(root, file), "utf8"), artifacts, known, constants)) found.add(a);
    }
  }
  return [...found].sort();
}
