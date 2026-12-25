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

import { closeSync, mkdirSync, openSync, readFileSync, readSync, writeFileSync } from "node:fs";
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
  const { plans, error } = readTable(resolve(input), flag("--group-by"));
  if (error) return fail(error, 2);
  mkdirSync(out, { recursive: true });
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
  const summary = summarize(CONVERTER_VERSION, source, reports);
  writeFileSync(join(out, "report.json"), `${JSON.stringify({ summary, floors: reports }, null, 2)}\n`);
  writeFileSync(join(out, "sample.md"), sampleMarkdown(source, CONVERTER_VERSION, pickSample(reports, sampleCount)));
  process.stdout.write(`${JSON.stringify(summary, null, 2)}\n`);
  process.stderr.write(`wrote ${reports.length} floor reports to ${out}\n`);
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = main(process.argv.slice(2));
}
