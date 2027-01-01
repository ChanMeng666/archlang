/**
 * Generate `test/INDEX.md`: for every test file the first sentence of its header and the `src` modules
 * and `test/` helpers it imports, and for every helper (a non-test `.ts` file under `test/`) what it
 * imports, so a reader (or an agent) finds the tests of a module by searching the index for its path,
 * without grepping 500 flat files (card EH3.4).
 *
 * Every line is a function of ONE file's path and text: its own header and its own direct imports, never
 * a count, a total, an ordering by size or a walk through another file. So an edit changes only that
 * file's line, an edit that keeps the header sentence and the imports changes nothing, and two branches
 * that change different files usually merge textually into what the generator writes on the merged tree
 * (not always: an import resolves by whether its target file exists). A test that reaches a module
 * through helpers is found by following the lines back: the helper's line names the module, and a line
 * naming that helper is a test or another helper; repeat for each helper line. A module no line names is
 * imported directly by no test or helper (it may still run through `src/index.ts` or another `src`
 * module); `--unimported` prints the modules no test reaches even through helpers, and writes nothing.
 * The import resolver is a copy of the one in `scripts/nearest-tests.mjs` (static `from`, `import(...)`,
 * bare `import "x"`; plus the `archlang` package aliases `vitest.config.ts` adds); keep the two in step.
 * The scan here also skips a specifier still inside a comment or fixture string on its own line,
 * which the gate's resolver may still count.
 *
 * Only the root `test/` suite is indexed; the workspaces' tests (`playground/test`, `packages/*\/test`,
 * `editors/vscode/test`) reach the core through the package name and are not listed here.
 *
 * A test file with no header comment FAILS the generator: the first sentence of its leading comment
 * is the index entry, so a file without one is a file nobody can find. {@link buildIndex} is pure
 * (file texts in, markdown out) so `test/test-index.test.ts` can regenerate in memory.
 * Run `npm run gen:test-index`.
 */

import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, posix, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { isDirectRun } from "./direct-run.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = "test/INDEX.md";
/** The tracked files the index reads (`driftWanted` in `scripts/gate-select.mjs` holds to it). */
export const INDEX_PATHSPECS = [":(glob)src/**/*.ts", ":(glob)test/**/*.ts"] as const;

/** The package specifiers `vitest.config.ts` aliases to a `src` file. */
const ALIAS: Record<string, string> = {
  archlang: "src/index.ts",
  "archlang/share": "src/share.ts",
  "archlang/text-cuts": "src/text-cuts.ts",
  "@chanmeng666/archlang": "src/index.ts",
  "@chanmeng666/archlang/link": "src/cli/link.ts",
  "@chanmeng666/archlang/share": "src/share.ts",
};
const SPEC = /(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s+)["']([^"']+)["']/g;

/** The tracked files the index reads, with their text: `src/**\/*.ts` and every `.ts` under `test/`. */
export type FileTexts = ReadonlyMap<string, string>;

/** Resolve a relative or aliased specifier from `from` to a tracked file, or null. */
function resolveSpec(from: string, spec: string, files: FileTexts): string | null {
  if (ALIAS[spec]) return ALIAS[spec];
  if (!spec.startsWith(".")) return null;
  const base = posix.normalize(posix.join(posix.dirname(from), spec));
  const stem = base.replace(/\.(js|mjs|cjs|ts)$/, "");
  for (const cand of [base, `${stem}.ts`, `${stem}.tsx`, `${base}/index.ts`]) if (files.has(cand)) return cand;
  return null;
}

const isTest = (f: string): boolean => /^test\/.*\.test\.ts$/.test(f);
const isSrc = (f: string): boolean => f.startsWith("src/") && f.endsWith(".ts") && !f.endsWith(".d.ts");

/**
 * The first sentence of a file's leading comment (a block comment or a run of `//` lines before any
 * code), whitespace collapsed; null when the file starts with code. A `{@link x}` or backtick span
 * is kept as written.
 */
export function headerSentence(text: string): string | null {
  const t = text.replace(/^﻿/, "").replace(/^#!.*\n/, "");
  let body: string | null = null;
  const block = /^\s*\/\*+([\s\S]*?)\*\//.exec(t);
  if (block)
    body = (block[1] ?? "")
      .split("\n")
      .map((l) => l.replace(/^\s*\*+ ?/, ""))
      .join(" ");
  else {
    const m = /^(\s*\/\/[^\n]*\n)+/.exec(t);
    if (m)
      body = m[0]
        .split("\n")
        .map((l) => l.replace(/^\s*\/\/+ ?/, ""))
        .join(" ");
  }
  if (body === null) return null;
  const flat = body.replace(/\s+/g, " ").trim();
  if (!flat) return null;
  // First sentence: up to the first ". " / ".\n" / end; a "e.g." or "i.e." inside does not end it.
  const m = /^(.*?(?<!\be\.g|\bi\.e|\betc|\bvs|\bcf)[.!?])(?=\s|$)/.exec(flat);
  const first = m?.[1] ?? flat;
  return first.length > 220 ? `${first.slice(0, 217).trimEnd()}...` : first;
}

export interface IndexInput {
  /** Every tracked `src/**\/*.ts` and `test/**\/*.ts` file with its text. */
  files: FileTexts;
}

/** Scan a line up to each candidate once. A closed quote or block comment leaves us back in code. */
function* codeSpecifiers(text: string): Generator<string> {
  let cursor = 0;
  let lineEnd = 0;
  for (const m of text.matchAll(SPEC)) {
    if (cursor > m.index) continue;
    if (lineEnd <= m.index) {
      const end = text.indexOf("\n", m.index);
      lineEnd = end < 0 ? text.length : end;
      const start = text.lastIndexOf("\n", m.index) + 1;
      cursor = Math.max(start, cursor);
      if (/^\s*\*/.test(text.slice(start, lineEnd))) cursor = lineEnd;
    }
    while (cursor < m.index) {
      const c = text[cursor];
      if (c === '"' || c === "'" || c === "`") {
        cursor++;
        while (cursor < text.length && text[cursor] !== c && text[cursor] !== "\n") {
          if (text[cursor] === "\\") cursor++;
          cursor++;
        }
        cursor++;
      } else if (text.startsWith("/*", cursor)) {
        const end = text.indexOf("*/", cursor + 2);
        if (end < 0) return;
        cursor = end + 2;
      } else if (text.startsWith("//", cursor)) {
        cursor = lineEnd;
      } else cursor++;
    }
    if (cursor === m.index) yield m[1] as string;
  }
}

/**
 * The tracked `src` modules and `test/` files that `file`'s own text imports directly, sorted and
 * deduplicated (never itself). Reads no other file's text, so it cannot move when another file changes.
 */
export function directImports(file: string, files: FileTexts): string[] {
  const out = new Set<string>();
  const text = files.get(file) ?? "";
  for (const spec of codeSpecifiers(text)) {
    const r = resolveSpec(file, spec, files);
    if (r && r !== file && (isSrc(r) || r.startsWith("test/"))) out.add(r);
  }
  return [...out].sort();
}

/**
 * The `src` modules no root test reaches, directly or through the `test/` files it imports (the walk stops at
 * `src`, so the `src/index.ts` barrel does not count as importing everything), sorted. For `--unimported`.
 */
export function unimportedModules(files: FileTexts): string[] {
  const reached = new Set<string>();
  const seen = new Set<string>();
  const queue = [...files.keys()].filter(isTest);
  while (queue.length > 0) {
    const f = queue.pop() as string;
    if (seen.has(f)) continue;
    seen.add(f);
    for (const dep of directImports(f, files)) {
      if (isSrc(dep)) reached.add(dep);
      else queue.push(dep);
    }
  }
  return [...files.keys()].filter((f) => isSrc(f) && !reached.has(f)).sort();
}

const isHelper = (f: string): boolean => f.startsWith("test/") && f.endsWith(".ts") && !isTest(f);
const imports = (list: readonly string[]): string => list.map((f) => `\`${f}\``).join(", ");

/** The generated markdown. Throws when a test file has no header comment. */
export function buildIndex({ files }: IndexInput): string {
  const tests = [...files.keys()].filter(isTest).sort();
  const headers = new Map<string, string>();
  const missing: string[] = [];
  for (const t of tests) {
    const h = headerSentence(files.get(t) ?? "");
    if (h) headers.set(t, h);
    else missing.push(t);
  }
  if (missing.length > 0) {
    throw new Error(
      `${missing.length} test file(s) have no header comment (the index quotes its first sentence); add one:\n  ${missing.join("\n  ")}`,
    );
  }
  const lines: string[] = [
    "<!-- Generated by scripts/gen-test-index.ts (npm run gen:test-index). Do not edit; edit the test headers and src imports. -->",
    "",
    "# Test index",
    "",
    "What each test file is for and what it imports. Generated; `npm run check:drift` fails when it is stale.",
    "How to add a test: `docs/testing.md` § 4.",
    "",
    "To find the tests of a `src` module, search this file for its path (`src/lint.ts`): a test line names the",
    "tests that import it directly, a helper line names a helper, and that helper's path, searched in turn, names",
    "the tests that reach the module through it. A module no line names is imported directly by no test or helper",
    "(it may still run through `src/index.ts` or another `src` module). Each line comes from its own file alone",
    "(no counts or totals), so an edit to one file moves only its line.",
    "",
    "## Test files",
    "",
    "The first sentence of each file's header comment, then the `src` modules and `test/` files it imports.",
    "",
  ];
  for (const t of tests) {
    const deps = directImports(t, files);
    lines.push(`- \`${t}\` — ${headers.get(t)}${deps.length > 0 ? ` Imports ${imports(deps)}.` : ""}`);
  }
  lines.push(
    "",
    "## Helpers",
    "",
    "Every other `.ts` file under `test/` (a helper, a table, a baseline) that imports a `src` module or a `test/` file.",
    "",
  );
  for (const h of [...files.keys()].filter(isHelper).sort()) {
    const deps = directImports(h, files);
    if (deps.length > 0) lines.push(`- \`${h}\` — imports ${imports(deps)}.`);
  }
  lines.push("");
  return lines.join("\n");
}

function gitFiles(...specs: string[]): string[] {
  return execFileSync("git", ["ls-files", ...specs], { cwd: ROOT, encoding: "utf8", maxBuffer: 1 << 26 })
    .split("\n")
    .filter(Boolean);
}

/** The tracked `src/**\/*.ts` and `test/**\/*.ts` files with their text, in a stable order. */
export function readFiles(): Map<string, string> {
  const names = gitFiles(...INDEX_PATHSPECS).sort();
  return new Map(names.map((f) => [f, readFileSync(resolve(ROOT, f), "utf8")] as const));
}

/**
 * Write the index (`npm run gen:test-index`; `check:drift` calls it in process, with no arguments). With
 * `--unimported` it prints the modules no test reaches and writes nothing.
 */
export function main(argv: readonly string[] = []): void {
  if (argv.includes("--unimported")) {
    // Stdout only: the index itself carries no whole-tree list, so it cannot go stale on one.
    for (const m of unimportedModules(readFiles())) process.stdout.write(`${m}\n`);
    return;
  }
  const md = buildIndex({ files: readFiles() });
  writeFileSync(resolve(ROOT, OUT), md);
  process.stdout.write(`✓ generated ${OUT} (${md.split("\n").length} lines)\n`);
}

if (isDirectRun(import.meta.url)) main(process.argv.slice(2));
