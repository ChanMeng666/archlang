/**
 * `npm run dataset:convert -- <table.csv> --source <source.json> [--out <dir>]
 * [--group-by <column>] [--sample <n>] [--limit <n>]`
 *
 * Converts every floor of a Swiss Dwellings style geometry table to `.arch`, checks each with
 * the compiler at the `validate --strict` bar, and writes `<out>/<file>.arch`,
 * `<out>/report.json` (pass rates, failure codes, what was changed or left out, which file holds
 * which floor) and `<out>/sample.md` (room, window and door counts, areas and adjacency, source
 * against output, for `--sample` floors). `<out>` defaults to the git-ignored
 * `dataset/out/convert/`.
 *
 * `--source` is required: a JSON file naming the dataset, its version, a DOI or URL, the licence
 * and whether anyone has checked that licence at the source (`"licence_checked": "unverified"`
 * until someone has). It is copied into every file written. `sample/source.json` describes the
 * made-up sample table.
 *
 * Nothing here downloads, uploads or publishes: the table is a local file the caller obtained
 * under its own licence, and the output stays on disk. `--write-sample` regenerates the
 * self-authored `dataset/convert/sample/` files instead.
 */

import { closeSync, existsSync, mkdirSync, openSync, readFileSync, readSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { StringDecoder } from "node:string_decoder";
import { fileURLToPath, pathToFileURL } from "node:url";
import { CONVERTER_VERSION, type Grouped, TableReader, checkSource, convertPlan, fileNames } from "./msd.js";
import { type PlanReport, checkPlan, pickSample, sampleMarkdown, summarize } from "./report.js";
import { SAMPLE_SOURCE, sampleCsv } from "./sample.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const USAGE =
  "usage: dataset:convert -- <table.csv> --source <source.json> [--out <dir>] [--group-by <column>] [--sample <n>] [--limit <n>]\n";

/**
 * Read a table from disk in 1 MiB chunks, so the file's text is never held whole. Its rows are:
 * every row is kept (three strings each) until the table ends, because a floor's rows need not
 * be adjacent. Memory therefore grows with the table.
 */
export function readTable(path: string, groupBy?: string): Grouped {
  const reader = new TableReader(groupBy);
  const fd = openSync(path, "r");
  try {
    const buf = Buffer.alloc(1 << 20);
    const dec = new StringDecoder("utf8");
    for (let n = readSync(fd, buf, 0, buf.length, null); n > 0; n = readSync(fd, buf, 0, buf.length, null)) {
      reader.push(dec.write(buf.subarray(0, n)));
    }
    reader.push(dec.end());
  } finally {
    closeSync(fd);
  }
  return reader.end();
}

/** A whole number of at least `min` from a flag's text, or null when it is anything else. */
export function wholeNumber(text: string, min: number): number | null {
  if (text.length === 0 || text.length > 9) return null;
  for (const ch of text) if (ch < "0" || ch > "9") return null;
  const n = Number(text);
  return n >= min ? n : null;
}

/** Run the converter. Returns the exit code: 0 done, 2 unreadable input, 3 bad usage. */
export function main(argv: string[]): number {
  const valued = new Set(["--out", "--group-by", "--sample", "--limit", "--source"]);
  const fail = (message: string, code: number): number => {
    process.stderr.write(`${message}\n`);
    return code;
  };
  const flag = (name: string): string | undefined => {
    const i = argv.indexOf(name);
    return i >= 0 ? argv[i + 1] : undefined;
  };
  if (argv.includes("--write-sample")) {
    const dir = join(HERE, "sample");
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, "floors.csv"), sampleCsv());
    writeFileSync(join(dir, "source.json"), `${JSON.stringify(SAMPLE_SOURCE, null, 2)}\n`);
    process.stdout.write(`wrote ${dir}\n`);
    return 0;
  }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i] ?? "";
    if (!a.startsWith("--")) continue;
    if (!valued.has(a)) return fail(`unknown option ${a}\n${USAGE}`, 3);
    if (argv[i + 1] === undefined || (argv[i + 1] ?? "").startsWith("--"))
      return fail(`${a} needs a value\n${USAGE}`, 3);
    i++;
  }
  const input = argv.find((a, i) => !a.startsWith("--") && !valued.has(argv[i - 1] ?? ""));
  if (!input) return fail(USAGE, 3);
  const sampleCount = wholeNumber(flag("--sample") ?? "10", 0);
  if (sampleCount === null) return fail(`--sample needs a whole number, got "${flag("--sample")}"`, 3);
  const limit = wholeNumber(flag("--limit") ?? "999999999", 1);
  if (limit === null) return fail(`--limit needs a whole number of at least 1, got "${flag("--limit")}"`, 3);
  const sourcePath = flag("--source");
  if (!sourcePath)
    return fail(
      `--source is required: a JSON file that says where the table came from and under what licence\n${USAGE}`,
      3,
    );
  let parsed: unknown;
  try {
    parsed = JSON.parse(readFileSync(resolve(sourcePath), "utf8"));
  } catch (e) {
    return fail(`cannot read ${sourcePath}: ${e instanceof Error ? e.message : String(e)}`, 2);
  }
  const source = checkSource(parsed);
  if (typeof source === "string") return fail(`${sourcePath}: ${source}`, 2);

  const out = resolve(flag("--out") ?? join(HERE, "..", "out", "convert"));
  let table: Grouped;
  try {
    table = readTable(resolve(input), flag("--group-by"));
  } catch (e) {
    return fail(`cannot read ${input}: ${e instanceof Error ? e.message : String(e)}`, 2);
  }
  const { plans, error } = table;
  if (error) return fail(error, 2);
  mkdirSync(out, { recursive: true });
  const stale = earlierFiles(out);
  const reports: PlanReport[] = [];
  const ids = [...plans.keys()].sort().slice(0, limit);
  const names = fileNames(ids);
  for (const id of ids) {
    const conv = convertPlan(id, plans.get(id) ?? [], source);
    const report = checkPlan(conv);
    if (conv.arch !== null) {
      report.file = `${names.get(id)}.arch`;
      writeFileSync(join(out, report.file), conv.arch);
    }
    reports.push(report);
    plans.delete(id); // a floor's rows are not needed once it is written
  }
  // Plans an earlier run of this tool wrote here and this run did not write again would read as
  // this run's: they are removed, and named in the report.
  const written = new Set(reports.map((r) => r.file));
  const removed = stale.filter((f) => !written.has(f));
  for (const f of removed) rmSync(join(out, f), { force: true });
  const summary = summarize(CONVERTER_VERSION, source, reports);
  if (removed.length > 0) summary.removed_stale = removed;
  writeFileSync(join(out, "report.json"), `${JSON.stringify({ summary, floors: reports }, null, 2)}\n`);
  writeFileSync(join(out, "sample.md"), sampleMarkdown(source, CONVERTER_VERSION, pickSample(reports, sampleCount)));
  process.stdout.write(`${JSON.stringify(summary, null, 2)}\n`);
  process.stderr.write(`wrote ${reports.length} floor reports to ${out}\n`);
  return 0;
}

/**
 * The `.arch` files the last run recorded in `<out>/report.json` that are still there and still
 * open with this tool's `# Source:` line. Nothing else in the directory is ever touched.
 */
function earlierFiles(out: string): string[] {
  let floors: unknown;
  try {
    floors = (JSON.parse(readFileSync(join(out, "report.json"), "utf8")) as { floors?: unknown }).floors;
  } catch {
    return [];
  }
  if (!Array.isArray(floors)) return [];
  const files: string[] = [];
  for (const f of floors) {
    const name = (f as { file?: unknown } | null)?.file;
    if (typeof name !== "string" || !name.endsWith(".arch")) continue;
    if (name.includes("/") || name.includes("\\") || name.startsWith(".")) continue;
    const path = join(out, name);
    if (!existsSync(path)) continue;
    const fd = openSync(path, "r");
    try {
      const head = Buffer.alloc(10);
      readSync(fd, head, 0, 10, 0);
      if (head.toString("utf8") === "# Source: ") files.push(name);
    } finally {
      closeSync(fd);
    }
  }
  return files;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = main(process.argv.slice(2));
}
