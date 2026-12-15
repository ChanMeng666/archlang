/**
 * Generate `docs/agents/public-surface.md`: one row per named export of `src/index.ts` (the
 * package's one public entry), with its kind, the module that declares it (the re-export chain
 * resolved by the TypeScript checker) and the in-repo files that import it through the package.
 *
 * The export list comes from the checker, never a retyped list: every name the module exports,
 * including the ones `export type * from "./ast.js"` pulls in (which is why the count is higher
 * than a count of the names written in `index.ts`' export statements). Consumers are found by
 * regexes over the source text: static imports (`import { a, b as c, type D } from "<spec>"`,
 * `export { a } from "<spec>"`, `import * as ns from "<spec>"` then `ns.name`, or a read through a
 * cast of the namespace: `(ns as T).name`, `Pick<typeof ns, "a" | "b">` and
 * `typeof ns extends { name: … }`, as `packages/mcp` reads an export an older core may lack; see
 * {@link namespaceNames}) and the dynamic and
 * type-level forms (`import("<spec>").name`, `(await import("<spec>")).name`,
 * `const { a } = await import("<spec>")`, a variable bound to the import and read as `x.name`,
 * `typeof import("<spec>")["name"]`, and `Pick<typeof import("<spec>"), "a" | "b">`, also through a
 * `type Alias = typeof import("<spec>")`). `<spec>` is the package name (`@chanmeng666/archlang`),
 * the `archlang` alias, or (static forms only) a relative path resolving to `src/index`.
 * Remaining limits: `require`, markdown, a module object handed to a function and read there, and
 * file-wide variable reads (any `x.name` in a file that binds `x` to the import counts) are not
 * modelled exactly, so a flagged export may still have a consumer the scan cannot read.
 *
 * Deterministic: sorted, no time, no absolute paths.
 */
import { readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { dirname, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { isDirectRun } from "./direct-run.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = resolve(ROOT, "docs/agents/public-surface.md");
const ENTRY = resolve(ROOT, "src/index.ts");
/** Directory names skipped at any depth: dependencies, build output, VCS, tool state. */
const SKIP_DIRS = new Set([
  "node_modules",
  "dist",
  "dist-mcpb",
  "dist-openai",
  ".git",
  ".claude",
  "coverage",
  "test-results",
  "playwright-report",
  ".wrangler",
]);
/** Exact repo-relative directories skipped (generated or copied-in pages, not sources). */
const SKIP_PATHS = new Set(["docs-site/public", "docs-site/.vitepress/cache"]);
/** The extensions of the files the consumer scan reads, test folders included (`driftWanted` holds to it). */
export const EXTS = new Set([".ts", ".tsx", ".js", ".mjs", ".mts", ".vue"]);

const rel = (p: string): string => relative(ROOT, p).split("\\").join("/");

interface Row {
  readonly name: string;
  readonly kind: "value" | "type";
  readonly module: string;
}

function collectExports(): Row[] {
  const cfgPath = resolve(ROOT, "tsconfig.json");
  const cfg = ts.readConfigFile(cfgPath, ts.sys.readFile);
  const parsed = ts.parseJsonConfigFileContent(cfg.config, ts.sys, ROOT);
  const program = ts.createProgram([ENTRY], { ...parsed.options, noEmit: true });
  const checker = program.getTypeChecker();
  const sf = program.getSourceFile(ENTRY);
  if (!sf) throw new Error("src/index.ts not found");
  const mod = checker.getSymbolAtLocation(sf);
  if (!mod) throw new Error("src/index.ts has no module symbol");
  const rows: Row[] = [];
  for (const exp of checker.getExportsOfModule(mod)) {
    const target = exp.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(exp) : exp;
    const files = (target.declarations ?? []).map((d) => rel(d.getSourceFile().fileName)).sort();
    rows.push({
      name: exp.name,
      kind: target.flags & ts.SymbolFlags.Value ? "value" : "type",
      module: files[0] ?? "(unresolved)",
    });
  }
  return rows.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
}

function* walk(dir: string): Generator<string> {
  for (const name of readdirSync(dir).sort()) {
    if (SKIP_DIRS.has(name)) continue;
    const full = resolve(dir, name);
    if (SKIP_PATHS.has(rel(full))) continue;
    const st = statSync(full);
    if (st.isDirectory()) yield* walk(full);
    else if (EXTS.has(name.slice(name.lastIndexOf(".")))) yield full;
  }
}

/** The consumer bucket of a repo file. */
function bucket(file: string): string {
  const r = rel(file);
  if (r.startsWith("src/cli/") || r === "src/cli.ts") return "src/cli";
  if (r.startsWith("src/")) return "src";
  const parts = r.split("/");
  if (parts[0] === "packages") return `packages/${parts[1]}`;
  return parts[0]!;
}

function isPackageSpec(spec: string, file: string): boolean {
  if (spec === "@chanmeng666/archlang" || spec === "archlang") return true;
  if (!spec.startsWith(".")) return false;
  const target = resolve(dirname(file), spec).replace(/\.(js|ts)$/, "");
  return target === resolve(ROOT, "src/index") || target === resolve(ROOT, "src");
}

const IMPORT_RE = /\b(?:import|export)\s+(?:type\s+)?\{([^}]*)\}\s*from\s*["']([^"']+)["']/g;
const NS_RE = /\bimport\s+(?:type\s+)?\*\s+as\s+(\w+)\s+from\s*["']([^"']+)["']/g;

const PKG = `["'](?:@chanmeng666/archlang|archlang)["']`;
/** `import("<pkg>")`, optionally with an import-attributes object. */
const IMPORT_EXPR = String.raw`import\(\s*${PKG}(?:\s*,\s*\{[^()]*\})?\s*\)`;
const quoted = (s: string): string[] => [...s.matchAll(/["'](\w+)["']/g)].map((m) => m[1]!);

/** Export names a file reads through a dynamic import or a type-level reference to the package. */
function dynamicNames(text: string): string[] {
  const names: string[] = [];
  const all = (re: string): RegExpMatchArray[] => [...text.matchAll(new RegExp(re, "g"))];
  // import("<pkg>").Name  and  typeof import("<pkg>")["name"]
  for (const m of all(String.raw`${IMPORT_EXPR}(?:\.(\w+)|\[\s*["'](\w+)["']\s*\])`)) names.push((m[1] ?? m[2])!);
  // (await import("<pkg>")).name
  for (const m of all(String.raw`\(\s*await\s+${IMPORT_EXPR}\s*\)\.(\w+)`)) names.push(m[1]!);
  // const { a, b: c } = await import("<pkg>")   (or vitest's importOriginal<typeof import("<pkg>")>())
  const source = String.raw`await\s+(?:${IMPORT_EXPR}|importOriginal\s*<\s*typeof\s+${IMPORT_EXPR}\s*>\s*\(\s*\))`;
  for (const m of all(String.raw`\{([^{}]*)\}\s*=\s*${source}`)) {
    for (const part of m[1]!.split(",")) {
      const n = part.split(":")[0]!.trim();
      if (/^\w+$/.test(n)) names.push(n);
    }
  }
  // x = await import("<pkg>") and import("<pkg>").then((x) => ...): any `x.name` in the file
  const vars = new Set<string>();
  for (const m of all(String.raw`(\w+)\s*=\s*${source}`)) vars.add(m[1]!);
  for (const m of all(String.raw`${IMPORT_EXPR}\s*\.then\(\s*\(?\s*(\w+)\s*\)?\s*=>`)) vars.add(m[1]!);
  for (const v of vars) for (const u of all(String.raw`\b${v}\.(\w+)`)) names.push(u[1]!);
  // Pick<typeof import("<pkg>"), "a" | "b"> and, for `type Alias = typeof import("<pkg>")`,
  // Pick<Alias, "a"> and Alias["a"]
  const aliases = all(String.raw`type\s+(\w+)\s*=\s*typeof\s+${IMPORT_EXPR}`).map((m) => m[1]!);
  const target = [String.raw`typeof\s+${IMPORT_EXPR}`, ...aliases].join("|");
  for (const m of all(String.raw`Pick\s*<\s*(?:${target})\s*,([^>]*)>`)) names.push(...quoted(m[1]!));
  for (const a of aliases) for (const m of all(String.raw`\b${a}\s*\[\s*["'](\w+)["']\s*\]`)) names.push(m[1]!);
  return names;
}

/** The index of the bracket closing the one opened at `open` (`(`/`{`/`[`), counting only those
 *  three kinds, or -1 when the text ends first. A linear scan, not a regex. */
function closing(text: string, open: number): number {
  let depth = 0;
  for (let i = open; i < text.length; i++) {
    const c = text[i]!;
    if (c === "(" || c === "{" || c === "[") depth++;
    else if (c === ")" || c === "}" || c === "]") {
      depth--;
      if (depth === 0) return i;
    }
  }
  return -1;
}

/** The keys written at the top level of the object type `{ … }` spanning `[open, close]`. */
function topLevelKeys(text: string, open: number, close: number): string[] {
  const keys: string[] = [];
  let depth = 0;
  let start = true;
  for (let i = open + 1; i < close; i++) {
    const c = text[i]!;
    if (c === "(" || c === "{" || c === "[") depth++;
    else if (c === ")" || c === "}" || c === "]") depth--;
    else if (depth === 0 && (c === ";" || c === "," || c === "\n")) start = true;
    else if (depth === 0 && start && /\w/.test(c)) {
      const m = /^(?:readonly\s+)?(\w+)\s*(?:\?\s*)?:/.exec(text.slice(i, Math.min(close, i + 200)));
      if (m) keys.push(m[1]!);
      start = false;
    } else if (!/\s/.test(c)) start = false;
  }
  return keys;
}

/**
 * The export names a file reads through a namespace import bound to `ns`: `ns.name`, and the reads
 * through a cast that keep a module loading on a core without the export (`packages/mcp`'s
 * `explainUnfixed` and `strictDiagnostics`): `(ns as T).name`, whatever brackets `T` holds, the
 * quoted names of `Pick<typeof ns, "a" | "b">`, and every key at the top of
 * `typeof ns extends { a: …; b: … }`.
 */
export function namespaceNames(text: string, ns: string): string[] {
  const names: string[] = [];
  const all = (re: string): RegExpMatchArray[] => [...text.matchAll(new RegExp(re, "g"))];
  for (const m of all(String.raw`\b${ns}\.(\w+)`)) names.push(m[1]!);
  for (const m of all(String.raw`\(\s*${ns}\s+as\b`)) {
    const end = closing(text, m.index!);
    const read = end < 0 ? null : /^\.(\w+)/.exec(text.slice(end + 1, end + 200));
    if (read) names.push(read[1]!);
  }
  for (const m of all(String.raw`Pick\s*<\s*typeof\s+${ns}\s*,([^>]*)>`)) names.push(...quoted(m[1]!));
  for (const m of all(String.raw`typeof\s+${ns}\s+extends\s*\{`)) {
    const open = m.index! + m[0].length - 1;
    const end = closing(text, open);
    if (end >= 0) names.push(...topLevelKeys(text, open, end));
  }
  return names;
}

function collectConsumers(names: ReadonlySet<string>): Map<string, Set<string>> {
  const out = new Map<string, Set<string>>();
  const add = (name: string, b: string): void => {
    if (!names.has(name)) return;
    let s = out.get(name);
    if (!s) {
      s = new Set();
      out.set(name, s);
    }
    s.add(b);
  };
  for (const file of walk(ROOT)) {
    if (file === ENTRY) continue;
    const text = readFileSync(file, "utf8");
    const b = bucket(file);
    for (const m of text.matchAll(IMPORT_RE)) {
      if (!isPackageSpec(m[2]!, file)) continue;
      for (const part of m[1]!.split(",")) {
        const spec = part
          .replace(/\/\/.*$/gm, "")
          .trim()
          .replace(/^type\s+/, "");
        const orig = spec.split(/\s+as\s+/)[0]!.trim();
        if (orig) add(orig, b);
      }
    }
    for (const n of dynamicNames(text)) add(n, b);
    for (const m of text.matchAll(NS_RE)) {
      if (!isPackageSpec(m[2]!, file)) continue;
      for (const n of namespaceNames(text, m[1]!)) add(n, b);
    }
  }
  return out;
}

function render(): string {
  const rows = collectExports();
  const consumers = collectConsumers(new Set(rows.map((r) => r.name)));
  const flagged = rows.filter((r) => !consumers.has(r.name));
  const values = rows.filter((r) => r.kind === "value").length;
  const byModule = new Map<string, Row[]>();
  for (const r of rows) (byModule.get(r.module) ?? byModule.set(r.module, []).get(r.module)!).push(r);

  const lines: string[] = [
    "<!-- GENERATED by scripts/gen-surface.ts (npm run gen:surface). Do not edit by hand. -->",
    "",
    "# Public surface map",
    "",
    "Every named export of `src/index.ts` (the package's one public entry), grouped by the module that",
    "declares it, with the in-repo files that import it through the package name, the `archlang` alias",
    "or a relative path to `src/index`. Consumer buckets: `src/cli`, `src`, `packages/*`, `playground`,",
    "`editors`, `docs-site`, `scripts`, `eval`, `dataset`, `test`, and so on.",
    "",
    "A flagged export (consumers `none`) is NOT dead: the public surface is a contract and the",
    "release-compat gate pins it. It only has no in-repo exerciser, so a change to it is proven by",
    "nothing here but that gate. The consumer scan is a set of regexes over source text: static imports",
    "(named, re-export, `import * as ns` with `ns.name` or a read through a cast: `(ns as T).name`,",
    '`Pick<typeof ns, "a">`, `typeof ns extends { name: … }`) and the dynamic and type-level forms (`import("pkg").name`,',
    '`await import`, destructuring, `x.name` on a variable bound to the import, `typeof import("pkg")["name"]`,',
    '`Pick<typeof import("pkg"), "a" | "b">`). Not read: `require`, markdown, a module object handed to a',
    "function and read there; a variable read counts file-wide.",
    "",
    "Every module, not only the entry, is in the sibling [`module-map.md`](module-map.md).",
    "",
    "The total counts every name the checker sees as exported, including those pulled in by",
    '`export type * from "./ast.js"`; a count of the names written in `index.ts`\' export statements is lower.',
    "",
    `Totals: ${rows.length} exports (${values} values, ${rows.length - values} types), ${flagged.length} flagged (${flagged.filter((r) => r.kind === "value").length} values).`,
    "",
  ];
  for (const mod of [...byModule.keys()].sort()) {
    lines.push(`## \`${mod}\``, "", "| Export | Kind | In-repo consumers |", "| --- | --- | --- |");
    for (const r of byModule.get(mod)!) {
      const c = consumers.get(r.name);
      const cell = c
        ? [...c]
            .sort()
            .map((x) => `\`${x}\``)
            .join(", ")
        : "none";
      lines.push(`| \`${r.name}\` | ${r.kind} | ${cell} |`);
    }
    lines.push("");
  }
  return `${lines.join("\n")}`;
}

/** Write the map (`npm run gen:surface`; `check:drift` calls it in process). */
export function main(): void {
  const text = render();
  writeFileSync(OUT, text);
  const m = /Totals: (.*)/.exec(text);
  process.stdout.write(`wrote docs/agents/public-surface.md: ${m?.[1] ?? ""}\n`);
}

if (isDirectRun(import.meta.url)) main();
