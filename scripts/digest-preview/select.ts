/**
 * Which test files `npm run digest:preview` runs (`scripts/digest-preview.ts`), as a pure read of the tree.
 *
 * A PIN HOLDER is a `.ts` or `.json` file under one of {@link TEST_ROOTS} that holds a 64-hex literal. A
 * digest test file is a `*.test.ts` there that is not {@link EXCLUDED} and whose REACH holds a pin holder:
 * itself, the local test-folder modules it imports, transitively (`test/helpers/keep-harness.ts`, `test/byte-identity-baseline.ts`,
 * …), and every pin-holding JSON file whose name appears in one of them (`readFileSync` of
 * `test/tables/glyph-dispatch.json`). Derived on every run, so a new law joins by existing;
 * `test/digest-preview.test.ts` checks that every pin holder is reached or excluded by name.
 *
 * Out by construction: laws pinned by a vitest snapshot (`toMatchSnapshot`, `toMatchInlineSnapshot`, …),
 * which hold no hex; {@link snapshotFiles} names them so the report can say so.
 */

import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { basename, dirname, join, relative, resolve } from "node:path";

const HEX64_ANYWHERE = /\b[0-9a-f]{64}\b/;
const HEX64_ALL = /\b[0-9a-f]{64}\b/g;
const LOCAL_IMPORT = /(?:from|import)\s*\(?\s*["'](\.{1,2}\/[^"']+)["']/g;
const SNAPSHOT_MATCHER =
  /\.(?:toMatchSnapshot|toMatchInlineSnapshot|toMatchFileSnapshot|toThrowErrorMatchingSnapshot|toThrowErrorMatchingInlineSnapshot)\(/;
const posix = (p: string) => p.replace(/\\/g, "/");

/**
 * Test files that hold or reach a pin and are NOT run, each with its reason. Only shrinks: an entry whose
 * file is gone or no longer reaches a pin fails `test/digest-preview.test.ts`.
 */
export const EXCLUDED: Record<string, string> = {
  "test/digest-preview.test.ts":
    "the preview's own test: it names the JSON pin table to check that it is reached, and it runs the preview itself",
};

/** The test folders read: the core's, and the 3D package's (its GLB, mesh and drawing pins, RM9.512). */
export const TEST_ROOTS = ["test", "packages/archlang-3d/test"];
const inTestRoot = (f: string) => TEST_ROOTS.some((r) => f.startsWith(`${r}/`));

/** Every `.ts`/`.json` file under `dir`, as a forward-slash repo path, sorted. */
function treeFiles(root: string, dir: string, out: string[] = []): string[] {
  if (!existsSync(join(root, dir))) return out;
  for (const e of readdirSync(join(root, dir), { withFileTypes: true })) {
    const p = `${dir}/${e.name}`;
    if (e.isDirectory()) {
      if (e.name !== "node_modules") treeFiles(root, p, out);
    } else if (/\.(ts|mts|json)$/.test(p)) out.push(p);
  }
  return out.sort();
}

/** A read of the tree, made once: every file's text, and which files hold a pin. */
export interface Tree {
  root: string;
  files: string[];
  text: Map<string, string>;
  holders: Set<string>;
  jsonHolders: string[];
}

export function readTree(root: string): Tree {
  const files = TEST_ROOTS.flatMap((r) => treeFiles(root, r)).sort();
  const text = new Map(files.map((f) => [f, readFileSync(join(root, f), "utf8")]));
  const holders = new Set(files.filter((f) => HEX64_ANYWHERE.test(text.get(f) as string)));
  return { root, files, text, holders, jsonHolders: [...holders].filter((f) => f.endsWith(".json")) };
}

/** A relative import of `file`, as a repo path (`.js` written for a `.ts` module), or null outside {@link TEST_ROOTS}. */
function localModule(root: string, file: string, spec: string): string | null {
  const p = resolve(root, dirname(file), spec);
  for (const c of [p, p.replace(/\.js$/, ".ts"), p.replace(/\.mjs$/, ".mts"), `${p}.ts`]) {
    const rel = posix(relative(root, c));
    if (inTestRoot(rel) && existsSync(c) && statSync(c).isFile()) return rel;
  }
  return null;
}

/** `file`, the local test-folder modules it imports transitively, and the pin-holding JSON files they name. */
export function reach(tree: Tree, file: string): Set<string> {
  const seen = new Set<string>();
  const visit = (f: string): void => {
    if (seen.has(f)) return;
    seen.add(f);
    const t = tree.text.get(f);
    if (t === undefined || f.endsWith(".json")) return;
    for (const m of t.matchAll(LOCAL_IMPORT)) {
      const mod = localModule(tree.root, f, m[1] as string);
      if (mod) visit(mod);
    }
    for (const j of tree.jsonHolders) if (t.includes(basename(j))) seen.add(j);
  };
  visit(file);
  return seen;
}

/** Every 64-hex literal in a file's reach: the pins a failed equality can be measured against. */
export function pinsOf(tree: Tree, file: string): Set<string> {
  const pins = new Set<string>();
  for (const f of reach(tree, file)) {
    if (tree.holders.has(f)) for (const m of (tree.text.get(f) as string).matchAll(HEX64_ALL)) pins.add(m[0]);
  }
  return pins;
}

/**
 * A pin that moved, the lines that hold its value and how many moved rows read it. The lines are found by VALUE: two
 * plans that draw the same hold it twice, and only the row's name says which of them moved.
 */
export interface PinLine {
  pinned: string;
  now: string;
  /** Each literal: `file:line`, and its row's name when the literal stands in a table row or a named constant. */
  at: { line: string; row: string }[];
  rows: number;
}

/**
 * What a pin's literal is called: the constant or the key it is given to, else the first other string of the
 * innermost `[…]` around it (a table row, whichever way round), else empty.
 */
function rowName(text: string, at: number): string {
  const given = /([\w$]+)(?:\s*:[^=\n]*)?\s*=\s*["'`]?$|["']([^"'\n]+)["']\s*:\s*["'`]?$/.exec(
    text.slice(Math.max(0, at - 300), at),
  );
  if (given) return given[1] ?? given[2] ?? "";
  // Read from the last top-level statement before the pin, strings and comments whole: a bracket in a plan's
  // name or in a note is no bracket.
  let start = 0;
  for (const m of text.matchAll(/^(?:export|const|let|function|describe|suite|it)\b/gm))
    if (m.index < at) start = m.index;
  const open: string[][] = [];
  for (const m of text.slice(start).matchAll(/"((?:[^"\\\n]|\\.)*)"|\/\/.*|\/\*[\s\S]*?\*\/|[[\]]/g)) {
    if (m[0] === "[") open.push([]);
    else if (m[0] === "]") {
      const strings = open.pop();
      if (strings && start + m.index > at) return strings.find((s) => !/^[0-9a-f]{64}$/.test(s)) ?? "";
    } else if (m[1] !== undefined) open.at(-1)?.push(m[1]);
  }
  return "";
}

/**
 * The moved rows by the literal that holds them, in first-moved order. A pin measured as two values (one digest
 * two different payloads shared) is two entries; a pin in several files names each.
 */
export function pinLines(tree: Tree, moved: readonly { file: string; pinned: string; now: string }[]): PinLine[] {
  const out = new Map<string, PinLine & { files: Set<string> }>();
  for (const m of moved) {
    const key = `${m.pinned} ${m.now}`;
    const entry = out.get(key) ?? { pinned: m.pinned, now: m.now, at: [], rows: 0, files: new Set<string>() };
    out.set(key, entry);
    entry.rows++;
    for (const f of reach(tree, m.file)) if (tree.holders.has(f)) entry.files.add(f);
  }
  return [...out.values()].map(({ files, ...l }) => {
    for (const f of [...files].sort()) {
      const text = tree.text.get(f) as string;
      for (const m of text.matchAll(new RegExp(`\\b${l.pinned}\\b`, "g")))
        l.at.push({ line: `${f}:${text.slice(0, m.index).split("\n").length}`, row: rowName(text, m.index) });
    }
    return l;
  });
}

/** The digest test files, sorted, each with the pin holders it reaches besides itself. */
export function digestFiles(tree: Tree): { file: string; via: string[] }[] {
  const out: { file: string; via: string[] }[] = [];
  for (const file of tree.files) {
    if (!file.endsWith(".test.ts") || file in EXCLUDED) continue;
    const r = reach(tree, file);
    const via = [...r].filter((f) => f !== file && tree.holders.has(f)).sort();
    if (tree.holders.has(file) || via.length > 0) out.push({ file, via });
  }
  return out;
}

/** The test files pinned by a vitest snapshot: out of the preview by construction, named in its report. */
export function snapshotFiles(tree: Tree): string[] {
  return tree.files.filter((f) => f.endsWith(".test.ts") && SNAPSHOT_MATCHER.test(tree.text.get(f) as string));
}

/**
 * vitest's `resolve.alias` table, read from `vitest.config.ts` (`"name": resolve(__dirname, "path")`): a bare
 * specifier such as `@chanmeng666/archlang` to its source file, so the preview never reads `dist/`.
 */
export function aliases(root: string): Record<string, string> {
  const config = join(root, "vitest.config.ts");
  if (!existsSync(config)) return {};
  const text = readFileSync(config, "utf8");
  const rows = text.matchAll(/^\s*"?([@\w/.-]+)"?:\s*resolve\(__dirname,\s*"([^"]+)"\)/gm);
  return Object.fromEntries([...rows].map((m) => [m[1] as string, resolve(root, m[2] as string)]));
}

/** vitest's `setupFiles`, read from `vitest.config.ts`, so the preview loads what every test file gets. */
export function setupFiles(root: string): string[] {
  const config = join(root, "vitest.config.ts");
  if (!existsSync(config)) return [];
  const m = /setupFiles:\s*\[([^\]]*)\]/.exec(readFileSync(config, "utf8"));
  return m ? [...(m[1] as string).matchAll(/["']([^"']+)["']/g)].map((x) => x[1] as string) : [];
}
