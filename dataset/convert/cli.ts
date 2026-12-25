/**
 * `npm run dataset:convert -- <table.csv> [--out <dir>] [--group-by <column>] [--sample <n>]
 * [--limit <n>] [--write-sample]`
 *
 * Converts every floor of a Swiss Dwellings style geometry table to `.arch`, checks each with
 * the compiler at the `validate --strict` bar, and writes `<out>/<floor>.arch`,
 * `<out>/report.json` (pass rates, failure codes, what was changed or left out) and
 * `<out>/sample.md` (room count, areas and adjacency, source against output, for `--sample`
 * floors). `<out>` defaults to the git-ignored `dataset/out/convert/`.
 *
 * Nothing here downloads, uploads or publishes: the table is a local file the caller obtained
 * under its own licence, and the output stays on disk. `--write-sample` regenerates the
 * self-authored `dataset/convert/sample/floors.csv` instead.
 */

import { closeSync, mkdirSync, openSync, readSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { StringDecoder } from "node:string_decoder";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  CONVERTER_VERSION,
  type Columns,
  CsvReader,
  type SourceRow,
  addRow,
  convertPlan,
  resolveColumns,
} from "./msd.js";
import { type PlanReport, checkPlan, pickSample, sampleMarkdown, summarize } from "./report.js";
import { sampleCsv } from "./sample.js";

const HERE = dirname(fileURLToPath(import.meta.url));

/** Read a table of any size in 1 MiB chunks. */
export function readTable(path: string, groupBy?: string): { plans: Map<string, SourceRow[]>; error?: string } {
  const plans = new Map<string, SourceRow[]>();
  let cols: Columns | null = null;
  const reader = new CsvReader((row) => {
    if (cols === null) cols = resolveColumns(row, groupBy);
    else if (!cols.error) addRow(plans, cols, row);
  });
  const fd = openSync(path, "r");
  try {
    const buf = Buffer.alloc(1 << 20);
    const dec = new StringDecoder("utf8");
    for (let n = readSync(fd, buf, 0, buf.length, null); n > 0; n = readSync(fd, buf, 0, buf.length, null)) {
      reader.push(dec.write(buf.subarray(0, n)));
    }
    reader.push(dec.end());
    reader.end();
  } finally {
    closeSync(fd);
  }
  const resolved = cols as Columns | null;
  if (resolved === null) return { plans, error: "empty table" };
  return resolved.error ? { plans, error: resolved.error } : { plans };
}

function main(argv: string[]): number {
  const flag = (name: string): string | undefined => {
    const i = argv.indexOf(name);
    return i >= 0 ? argv[i + 1] : undefined;
  };
  if (argv.includes("--write-sample")) {
    const path = join(HERE, "sample", "floors.csv");
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, sampleCsv());
    process.stdout.write(`wrote ${path}\n`);
    return 0;
  }
  const valued = new Set(["--out", "--group-by", "--sample", "--limit"]);
  const input = argv.find((a, i) => !a.startsWith("--") && !valued.has(argv[i - 1] ?? ""));
  if (!input) {
    process.stderr.write(
      "usage: dataset:convert -- <table.csv> [--out <dir>] [--group-by <column>] [--sample <n>] [--limit <n>]\n",
    );
    return 3;
  }
  const out = resolve(flag("--out") ?? join(HERE, "..", "out", "convert"));
  const sampleCount = Number(flag("--sample") ?? 10);
  const limit = Number(flag("--limit") ?? Number.POSITIVE_INFINITY);
  const { plans, error } = readTable(resolve(input), flag("--group-by"));
  if (error) {
    process.stderr.write(`${error}\n`);
    return 2;
  }
  mkdirSync(out, { recursive: true });
  const reports: PlanReport[] = [];
  const ids = [...plans.keys()].sort().slice(0, limit);
  for (const id of ids) {
    const conv = convertPlan(id, plans.get(id) ?? []);
    if (conv.arch !== null) writeFileSync(join(out, `${fileName(id)}.arch`), conv.arch);
    reports.push(checkPlan(conv));
  }
  const summary = summarize(CONVERTER_VERSION, reports);
  writeFileSync(join(out, "report.json"), `${JSON.stringify({ summary, floors: reports }, null, 2)}\n`);
  writeFileSync(join(out, "sample.md"), sampleMarkdown(pickSample(reports, sampleCount)));
  process.stdout.write(`${JSON.stringify(summary, null, 2)}\n`);
  process.stderr.write(`wrote ${reports.length} floor reports to ${out}\n`);
  return 0;
}

const fileName = (id: string): string => id.replace(/[^A-Za-z0-9._-]+/g, "_").slice(0, 64) || "unnamed";

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = main(process.argv.slice(2));
}
