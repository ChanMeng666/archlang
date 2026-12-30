/**
 * Card AF46: how much help each catalogued diagnostic code carries, ordered by how often the corpus
 * raises it. A report only: it changes no diagnostic text and moves no `compile()`, `lint()` or
 * `describe()` byte, and it never fails (exit 0 whatever it finds).
 *
 * For every code in `ERROR_CATALOG` (`src/error-catalog.ts`) it reports:
 *   - `explain`: the catalogue's `cause` and prose `fix` (every catalogued code has them);
 *   - `example` / `fixed`: the catalogue's wrong snippet and its corrected half (card AF5);
 *   - `machine fix`: whether a declared producer in `FIX_PRODUCERS` (`src/fixable-codes.ts`) attaches
 *     a span edit to the code, and at which applicabilities;
 *   - `hints` / `fixes` seen: of the times the corpus raised it, how many carried `hints` and how
 *     many carried a span edit (`fixes`), read off the diagnostics themselves.
 *
 * The corpus is compiled offline and linted with the default ruleset: `examples/**` and the eval's
 * public fixtures (`eval/goldens/`, `eval/faults/`, `eval/fidelity-plans/`), which are the briefs'
 * reference plans. The `test/**` `.arch` fixtures are counted in a column of their own, because they
 * are written to raise codes, so they say a code is reachable, not that it is common. Nothing under
 * `eval/live-runs/` is read. A code raised but not catalogued is listed at the end.
 *
 *   npx tsx scripts/diag-help-report.ts > report.md
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { makeNodeWorld } from "../src/cli/io.js";
import { type CatalogEntry, ERROR_CATALOG, ERROR_CODES } from "../src/error-catalog.js";
import { FIX_PRODUCERS } from "../src/fixable-codes.js";
import { compile, type Diagnostic, lintAfterCompile } from "../src/index.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

/** Every `.arch` file under `dir`, sorted, skipping any path that names `live-runs`. */
function archFiles(dir: string): string[] {
  const out: string[] = [];
  const walk = (d: string): void => {
    for (const name of readdirSync(d).sort()) {
      const p = join(d, name);
      if (p.includes("live-runs") || name === "node_modules") continue;
      if (statSync(p).isDirectory()) walk(p);
      else if (name.endsWith(".arch")) out.push(p);
    }
  };
  walk(join(ROOT, dir));
  return out;
}

interface Seen {
  count: number;
  files: Set<string>;
  withHints: number;
  withFixes: number;
}

/** Each diagnostic `compile()` and `lint()` raise on one file, once per code and span. */
function diagnosticsOf(file: string): Diagnostic[] {
  const source = readFileSync(file, "utf8");
  const world = makeNodeWorld(dirname(file), ROOT);
  const all = [...compile(source, { world, noCache: true }).diagnostics, ...lintAfterCompile(source, { world })];
  const seen = new Set<string>();
  return all.filter((d) => {
    const key = `${d.code}@${d.span ? `${d.span.start}-${d.span.end}` : "-"}@${d.message}`;
    if (!d.code || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function tally(files: string[]): Map<string, Seen> {
  const by = new Map<string, Seen>();
  for (const file of files) {
    for (const d of diagnosticsOf(file)) {
      const s = by.get(d.code!) ?? { count: 0, files: new Set(), withHints: 0, withFixes: 0 };
      s.count += 1;
      s.files.add(relative(ROOT, file));
      if (d.hints?.length) s.withHints += 1;
      if (d.fixes?.length) s.withFixes += 1;
      by.set(d.code!, s);
    }
  }
  return by;
}

const corpusFiles = [
  ...archFiles("examples"),
  ...archFiles("eval/goldens"),
  ...archFiles("eval/faults"),
  ...archFiles("eval/fidelity-plans"),
];
const fixtureFiles = archFiles("test");
const corpus = tally(corpusFiles);
const fixtures = tally(fixtureFiles);

const producersOf = new Map<string, Set<string>>();
for (const p of FIX_PRODUCERS)
  for (const code of Object.keys(p.codes)) {
    const s = producersOf.get(code) ?? new Set<string>();
    for (const a of p.applicability) s.add(a);
    producersOf.set(code, s);
  }

const yes = (b: boolean): string => (b ? "yes" : "**no**");
const seenText = (s: Seen | undefined, n: (s: Seen) => number): string => (s ? `${n(s)}/${s.count}` : "–");

interface Row {
  code: string;
  entry: CatalogEntry;
  corpus: Seen | undefined;
  fixtures: Seen | undefined;
}
const rows: Row[] = ERROR_CODES.map((code) => ({
  code,
  entry: ERROR_CATALOG[code]!,
  corpus: corpus.get(code),
  fixtures: fixtures.get(code),
}));
// Most raised in the corpus first, then most raised in the fixtures, then the catalogue's order.
const order = new Map(ERROR_CODES.map((c, i) => [c, i]));
rows.sort(
  (a, b) =>
    (b.corpus?.count ?? 0) - (a.corpus?.count ?? 0) ||
    (b.fixtures?.count ?? 0) - (a.fixtures?.count ?? 0) ||
    order.get(a.code)! - order.get(b.code)!,
);

const lines: string[] = [];
lines.push("# Diagnostic help coverage (AF46)");
lines.push("");
lines.push(
  `Generated by \`npx tsx scripts/diag-help-report.ts\`. Corpus: ${corpusFiles.length} plans (\`examples/**\`, \`eval/goldens/\`, \`eval/faults/\`, \`eval/fidelity-plans/\`); fixtures: ${fixtureFiles.length} \`.arch\` files under \`test/\`. Each plan is compiled and linted with the default ruleset; one diagnostic is one code at one span.`,
);
lines.push("");
const n = rows.length;
const count = (f: (r: Row) => boolean): number => rows.filter(f).length;
lines.push(`- Catalogued codes: ${n}.`);
lines.push(`- With a corrected example (\`fixed\`): ${count((r) => !!r.entry.fixed)} of ${n}.`);
lines.push(`- With a declared machine fix: ${count((r) => producersOf.has(r.code))} of ${n}.`);
lines.push(
  `- Raised by the corpus: ${count((r) => !!r.corpus)}; only by the test fixtures: ${count((r) => !r.corpus && !!r.fixtures)}; by neither: ${count((r) => !r.corpus && !r.fixtures)}.`,
);
lines.push("");
lines.push("## Raised by the corpus, most often first");
lines.push("");
lines.push(
  "| Code | Sev | Corpus raises (plans) | Fixture raises | explain | example | fixed | machine fix | hints seen | fixes seen |",
);
lines.push("|---|---|---:|---:|---|---|---|---|---|---|");
const row = (r: Row): string =>
  `| \`${r.code}\` | ${r.entry.severity === "error" ? "E" : "W"} | ${r.corpus ? `${r.corpus.count} (${r.corpus.files.size})` : "0"} | ${r.fixtures?.count ?? 0} | ${yes(!!(r.entry.cause && r.entry.fix))} | ${yes(!!r.entry.example)} | ${yes(!!r.entry.fixed)} | ${producersOf.has(r.code) ? [...producersOf.get(r.code)!].join(", ") : "**no**"} | ${seenText(r.corpus ?? r.fixtures, (s) => s.withHints)} | ${seenText(r.corpus ?? r.fixtures, (s) => s.withFixes)} |`;
for (const r of rows.filter((x) => x.corpus)) lines.push(row(r));
lines.push("");
lines.push("## Raised only by the test fixtures");
lines.push("");
lines.push("Hints and fixes seen are counted over the fixtures' raises.");
lines.push("");
lines.push(
  "| Code | Sev | Corpus raises (plans) | Fixture raises | explain | example | fixed | machine fix | hints seen | fixes seen |",
);
lines.push("|---|---|---:|---:|---|---|---|---|---|---|");
for (const r of rows.filter((x) => !x.corpus && x.fixtures)) lines.push(row(r));
lines.push("");
lines.push("## Raised by neither");
lines.push("");
lines.push(
  rows
    .filter((x) => !x.corpus && !x.fixtures)
    .map(
      (r) =>
        `\`${r.code}\`${r.entry.fixed ? "" : " (no `fixed`)"}${producersOf.has(r.code) ? "" : " (no machine fix)"}`,
    )
    .join(", ") || "none",
);
const uncatalogued = [...new Set([...corpus.keys(), ...fixtures.keys()])].filter((c) => !ERROR_CATALOG[c]).sort();
lines.push("");
lines.push("## Raised but not catalogued");
lines.push("");
lines.push(uncatalogued.length ? uncatalogued.map((c) => `\`${c}\``).join(", ") : "none");
process.stdout.write(`${lines.join("\n")}\n`);
