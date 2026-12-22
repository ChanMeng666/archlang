/**
 * Generate `docs/agents/module-map.md`: one row per source module (the files the tracked-file list
 * returns under `src/`, `packages/<pkg>/src/`, `playground/src/` and `playground/worker/`), taken
 * from each module's own header comment, so the map cannot disagree with the code.
 *
 * Per module: the header's first paragraph (comment markers stripped, newlines joined, capped at
 * `SUMMARY_CAP` characters), the optional header tags `@budget <text>`, `@reads <modules>` and
 * `@readBy <modules>`, and one derived fact: whether the code calls `chargeSteps(` (so it charges
 * the step meter). A module with no first paragraph FAILS the generator with its path: give it a
 * one-sentence header.
 *
 * Every row is a function of its own module's path and text alone, sorted by path, with no totals:
 * an edit changes only that module's row, an edit that leaves the header and the `chargeSteps(` calls
 * alone changes nothing, and two branches that change different modules merge textually into what the
 * generator writes on the merged tree. So no line count, importer count or total: each moved with
 * edits to other files. {@link renderMap} is pure.
 *
 * Deterministic: sorted, no time, no absolute paths. Derived from `git ls-files`, so a new file
 * appears once it is tracked (`git add`).
 */
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, posix, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { isDirectRun } from "./direct-run.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = resolve(ROOT, "docs/agents/module-map.md");
export const SUMMARY_CAP = 240;
// `:(glob)` pathspecs: a plain pathspec with a double-star directory would miss the files directly under `src/`.
export const MODULE_GLOBS = [
  ":(glob)src/**/*.ts",
  ":(glob)src/**/*.mjs",
  ":(glob)packages/*/src/**/*.ts",
  ":(glob)playground/src/*.ts",
  ":(glob)playground/worker/*.ts",
] as const;

function lsFiles(globs: readonly string[]): string[] {
  const out = execFileSync("git", ["ls-files", "-z", "--", ...globs], {
    cwd: ROOT,
    encoding: "utf8",
    maxBuffer: 1 << 28,
  });
  return out.split("\0").filter(Boolean).sort();
}

/** The modules the map covers. Shared with `test/module-map.test.ts`. */
export function moduleFiles(): string[] {
  return lsFiles(MODULE_GLOBS).filter((f) => !f.endsWith(".d.ts") && !f.endsWith(".test.ts"));
}

/** The module's leading comment as plain lines (markers stripped), or [] when it has none. */
function headerLines(text: string): string[] {
  const t = text
    .replace(/^#![^\n]*\n/, "")
    .replace(/^﻿/, "")
    .trimStart();
  if (t.startsWith("/*")) {
    const end = t.indexOf("*/");
    if (end < 0) return [];
    return t
      .slice(2, end)
      .split(/\r?\n/)
      .map((l) => l.replace(/^\s*\*+ ?/, "").trimEnd());
  }
  const lines: string[] = [];
  for (const line of t.split(/\r?\n/)) {
    if (!line.trimStart().startsWith("//")) break;
    lines.push(line.replace(/^\s*\/\/+ ?/, "").trimEnd());
  }
  return lines;
}

interface Header {
  summary: string;
  budget: string;
  reads: string;
  readBy: string;
}

export function parseHeader(text: string): Header {
  const lines = headerLines(text);
  const tag = (name: string): string => {
    for (const l of lines) {
      const m = new RegExp(`^@${name}\\s+(.*\\S)`).exec(l);
      if (m) return m[1]!.trim();
    }
    return "";
  };
  const para: string[] = [];
  let started = false;
  for (const l of lines) {
    if (l.trim() === "") {
      if (started) break;
      continue;
    }
    if (/^@(budget|reads|readBy)\b/.test(l)) continue;
    started = true;
    para.push(l.trim());
  }
  let summary = para.join(" ").replace(/\s+/g, " ");
  if (summary.length > SUMMARY_CAP) {
    const cut = summary.slice(0, SUMMARY_CAP - 1);
    const sp = cut.lastIndexOf(" ");
    summary = `${(sp > 0 ? cut.slice(0, sp) : cut).replace(/[\s,;:(]+$/, "")}…`;
  }
  return { summary, budget: tag("budget"), reads: tag("reads"), readBy: tag("readBy") };
}

// Code with line-leading block comments and `//` comments removed (an inline block comment stays).
function stripComments(text: string): string {
  return text.replace(/^[ \t]*\/\*[\s\S]*?\*\//gm, "").replace(/(^|[^:"'`\\])\/\/.*$/gm, "$1");
}

/** Table-cell escapes, character by character (no regex replace, so no character is left half-escaped). */
const CELL_ESC: Record<string, string> = { "|": "\\|", "\\": "\\\\", "\r": " ", "\n": " " };
const esc = (s: string): string => Array.from(s, (c) => CELL_ESC[c] ?? c).join("");

/** The whole map from each module's path and text, in any order. Throws when a module has no header paragraph. */
export function renderMap(modules: ReadonlyMap<string, string>): string {
  const failures: string[] = [];
  const byDir = new Map<string, string[]>();
  for (const f of [...modules.keys()].sort()) {
    const text = modules.get(f)!;
    const h = parseHeader(text);
    if (!h.summary) {
      failures.push(f);
      continue;
    }
    const charges = /\bchargeSteps\(/.test(stripComments(text));
    const budget = [charges ? "charges the step meter" : "", h.budget].filter(Boolean).join("; ") || "none";
    const rel = [h.reads ? `reads ${h.reads}` : "", h.readBy ? `read by ${h.readBy}` : ""].filter(Boolean).join("; ");
    const dir = posix.dirname(f);
    const row = `| \`${posix.basename(f)}\` | ${esc(h.summary)}${rel ? ` (${esc(rel)})` : ""} | ${esc(budget)} |`;
    (byDir.get(dir) ?? byDir.set(dir, []).get(dir)!).push(row);
  }
  if (failures.length) {
    throw new Error(
      `gen-module-map: no header paragraph (give each a one-sentence header comment):\n  ${failures.join("\n  ")}`,
    );
  }

  const out: string[] = [
    "<!-- GENERATED by scripts/gen-module-map.ts (npm run gen:module-map). Do not edit by hand. -->",
    "",
    "# Module map",
    "",
    "Every source module (`src/`, `packages/<pkg>/src/`, `playground/src/*.ts`, `playground/worker/*.ts`),",
    "one table per directory: the first paragraph of the module's own header comment (cut at 240",
    "characters) and what it charges. To change a row, edit the module's header, then run",
    "`npm run gen:module-map`; a module with no header fails the generator. A header may carry the tags",
    "`@budget <text>`, `@reads <modules>` and `@readBy <modules>`.",
    "",
    '"Charges the step meter" is derived from a `chargeSteps(` call in the code, never from the prose.',
    "A summary is cut at a word boundary; the module's remaining facts are in its own header. A row comes",
    "from its own module alone (no sizes, importer counts or totals), so an edit to one module moves only",
    "its row. To find who imports a module, search the tree for its path.",
    "",
    "[`architecture.md`](architecture.md) holds the pipeline, the conventions and the cross-module",
    "invariants; this file holds every module. The exports of `src/index.ts` are in the sibling",
    "[`public-surface.md`](public-surface.md).",
    "",
  ];
  for (const dir of [...byDir.keys()].sort()) {
    out.push(`## \`${dir}/\``, "", "| Module | Summary | Budget |", "| --- | --- | --- |", ...byDir.get(dir)!, "");
  }
  return out.join("\n");
}

/** Write the map (`npm run gen:module-map`; `check:drift` calls it in process). */
export function main(): void {
  const files = moduleFiles();
  writeFileSync(OUT, renderMap(new Map(files.map((f) => [f, readFileSync(resolve(ROOT, f), "utf8")] as const))));
  process.stdout.write(`wrote docs/agents/module-map.md: ${files.length} modules\n`);
}

if (isDirectRun(import.meta.url)) main();
