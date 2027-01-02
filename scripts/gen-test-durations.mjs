#!/usr/bin/env node
// Refresh only the CI sequencer's shard assignments and start order from three green runs:
//   node scripts/gen-test-durations.mjs -o test/.ci.durations.json --median <run1> <run2> <run3>
// The separate test/.durations.json prices check:quick picks and digest:preview jobs. A full refresh
// of those estimates needs the owner's decision, even if every calibrated pick fits.
// All tables use {file: seconds} maps. See test/.durations.README.md for the platform refresh commands.
// A <run> is a map file, or a directory holding one run's maps (a `gh run download -D <dir>` of a PR run's
// `[platform-]test-durations-<n>` shards, or nightly's `test-durations`), read recursively and joined.
// Without --median the runs' rows replace the table's, a later run winning. With --median each file gets the
// median of the runs that have it, so one slow or fast runner does not set a row. Either way the table's
// other rows are kept while their file is still in the tree, and rows for deleted files are dropped; a file
// with no row gets none (the sequencer counts it as the table's median, after every recorded file).
// `--drop <file>` forgets a file's row: for a change that moved its cost before any run measured it.
// `-o` is required, and naming it as an input is refused: the old `<report> <out>` form would otherwise let
// the old table override the new rows. A vitest JSON report (`--reporter=json`) is refused: its per-file span
// is first test start to last test end, without import and collect time, so its rows would not compare.
// Also refused, before anything is written (exit 2): `--median` with one run, or with one run named twice; a
// run directory holding the output, a file two of its maps time (a parent of several runs, which would read as
// one), mixed platforms or missing shard maps, and a `--drop` that names no row (a path with backslashes never does).
// To merge part of a run on purpose, name its map files.
// The tables are outside drift checks. Refreshing CI tables leaves quick test selection unchanged.
// After writing the quick table (-o test/.durations.json), check the required picks on the real tree.
// Check scanners every 0.01x from 1x to 1.3x and other rules at both endpoints. Print any exemptions
// from BUDGET_PICKS.scanners (five-tree dataset is required through 1.26x), plus endpoint prices and
// estimates for missing rows. Report uncalibrated 1x scans lost at higher scales, including across
// all paths, as information. Exit 1 for missed requirements. The table is already written and
// a budget change is the owner's call.
// `--check` alone runs that check on the current table and writes nothing. ci.yml's Node 22 checks job runs it
// as a warning.
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, realpathSync, statSync, writeFileSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { FULL_RUN_JOBS } from "./ci-proven.mjs";
import { BUDGET_PICKS, budgetMisses, chargedTable, scannerExemptions } from "./gate-select.mjs";
import { nearestTests } from "./nearest-tests.mjs";

/** FULL_RUN_JOBS is pinned to ci.yml by test/ci-proven.test.ts. */
const SHARDS = {
  node22: FULL_RUN_JOBS.filter((name) => /^Node 22 tests \d+\/\d+$/.test(name)).length,
  node18: FULL_RUN_JOBS.filter((name) => /^Node 18 tests \d+\/\d+$/.test(name)).length,
  windows: FULL_RUN_JOBS.filter((name) => /^Windows tests \d+\/\d+$/.test(name)).length,
};

/** The real path of `p`, or its absolute path while it does not exist: a link and its target are one file. */
const real = (p) => {
  try {
    return realpathSync(p);
  } catch {
    return resolve(p);
  }
};

const usable = (s) => typeof s === "number" && Number.isFinite(s) && s >= 0;

/** The median of `values` (the mean of the two middles for an even count), to 0.1. */
export function median(values) {
  const v = [...values].sort((a, b) => a - b);
  const m = v.length >> 1;
  const mid = v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
  return Math.round(mid * 10) / 10;
}

/** Why `json` is not a {file: seconds} map, or undefined when it is one. */
export function refusal(json) {
  if (json === null || typeof json !== "object" || Array.isArray(json)) return "is not a {file: seconds} map";
  if (Array.isArray(json.testResults))
    return "is a vitest JSON report, whose per-file span leaves out import and collect time; write a map with test/durations-reporter.ts";
  return undefined;
}

/**
 * The new table from the old one and the runs (each a {file: seconds} map). `exists(file)` says whether a
 * file the runs do not cover is still in the tree. Returns `{ table, rows, kept, dropped }`, the table sorted by path.
 */
export function mergeTables({ old = {}, runs, useMedian = false, exists, drop = [] }) {
  const seen = new Map();
  for (const run of runs)
    for (const [file, s] of Object.entries(run))
      if (usable(s) && !drop.includes(file)) seen.set(file, [...(seen.get(file) ?? []), s]);
  const table = {};
  let kept = 0;
  let dropped = 0;
  for (const [file, s] of Object.entries(old)) {
    if (seen.has(file)) continue;
    if (exists(file) && !drop.includes(file)) {
      table[file] = s;
      kept++;
    } else dropped++;
  }
  for (const [file, values] of seen) table[file] = useMedian ? median(values) : values[values.length - 1];
  const sorted = Object.fromEntries(Object.entries(table).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
  return { table: sorted, rows: seen.size, kept, dropped };
}

/**
 * One run's map: a map file, or every `.json` map under a directory, joined. Throws on a refused input: a
 * directory that holds `out` (the table being written), two maps that time one file, or part of a run's shards.
 * Check the target platform here and collect the run platforms for --median across directories.
 */
export function readRun(path, out, platforms) {
  const isDir = statSync(path).isDirectory();
  const files = isDir
    ? (function walk(d) {
        return readdirSync(d)
          .sort()
          .flatMap((f) =>
            statSync(join(d, f)).isDirectory() ? walk(join(d, f)) : f.endsWith(".json") ? [join(d, f)] : [],
          );
      })(path)
    : [path];
  if (files.length === 0) throw new Error(`${path}: no .json map in it`);
  if (out !== undefined && files.some((f) => real(f) === real(out)))
    throw new Error(`${path} holds the output ${out}; pass the table only as -o`);
  const target = out && /^\.ci\.durations(?:\.(windows|node18))?\.json$/.exec(basename(out));
  const quick = out && (basename(out) === ".durations.json" || basename(real(out)) === ".durations.json");
  let platform = quick ? "node22" : target ? (target[1] ?? "node22") : undefined;
  const have = new Set();
  const run = {};
  const from = new Map();
  for (const f of files) {
    const map = /^(?:(windows|node18)-)?test-durations(?:-(\d+))?\.json$/.exec(basename(f));
    if (quick && !map) throw new Error(`${f}: the quick table requires a node22 duration artifact`);
    if (map) {
      const source = map[1] ?? "node22";
      if (platform && platform !== source) throw new Error(`${f}: expected ${platform} platform, got ${source}`);
      platform = source;
      if (map[2]) have.add(map[2]);
    }
    const json = JSON.parse(readFileSync(f, "utf8"));
    const why = refusal(json);
    if (why) throw new Error(`${f} ${why} (test/.durations.README.md)`);
    for (const file of Object.keys(json)) {
      if (from.has(file))
        throw new Error(`${path}: ${from.get(file)} and ${f} both time ${file}; name one directory per run`);
      from.set(file, f);
    }
    Object.assign(run, json);
  }
  if (isDir && have.size > 0) {
    const count = SHARDS[platform];
    const missing = Array.from({ length: count }, (_, i) => String(i + 1)).filter((n) => !have.has(n));
    if (missing.length > 0)
      throw new Error(`${path}: shard map ${missing.join(", ")} of ${count} is missing; download the whole run`);
  }
  // Legacy unprefixed maps belong to the original Node 22 run format.
  platforms?.add(platform ?? "node22");
  return run;
}

/**
 * Print prices and exemptions, then report any missed requirements. Exit 1 on a miss.
 * `written` says whether this run wrote the table.
 */
function budgetCheck(root, table, written) {
  const files = execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard"], {
    cwd: root,
    encoding: "utf8",
    maxBuffer: 1 << 26,
  })
    .split("\n")
    .map((f) => f.trim().replace(/\\/g, "/"))
    .filter(Boolean);
  console.log("Checking check:quick budgets against test/.durations.json. CI sharding uses separate tables.");
  for (const line of scannerExemptions()) console.log(`budget exemption: ${line}`);
  const misses = budgetMisses({
    ROOT: root,
    files,
    durations: chargedTable(table),
    related: nearestTests(root, [BUDGET_PICKS.pinsFrom]),
    report: (line) => console.log(`budget cost: ${line}`),
    info: (line) => console.log(`budget info: ${line}`),
  });
  if (misses.length === 0) {
    console.log("budget check: all required picks fit at their checked scales");
    return 0;
  }
  for (const m of misses) console.error(`budget check: ${m}`);
  console.error(
    `budget check: ${written ? "the table is written, but " : ""}check:quick would cut the picks above. Raising a budget in ` +
      "scripts/gate-select.mjs is the owner's call; bring them this list.",
  );
  return 1;
}

function main(argv) {
  let out;
  let useMedian = false;
  let check = false;
  const inputs = [];
  const drop = [];
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "-o" || argv[i] === "--out") out = argv[++i];
    else if (argv[i] === "--median") useMedian = true;
    else if (argv[i] === "--drop") drop.push(argv[++i]);
    else if (argv[i] === "--check") check = true;
    else inputs.push(argv[i]);
  }
  const root = process.cwd();
  const quickTable = resolve(root, "test", ".durations.json");
  if (check && !out && !useMedian && inputs.length === 0 && drop.length === 0) {
    return budgetCheck(root, JSON.parse(readFileSync(quickTable, "utf8")), false);
  }
  if (check || !out || inputs.length === 0 || drop.some((d) => !d)) {
    console.error(
      "usage: gen-test-durations.mjs -o <table.json> [--median] [--drop <file>]... <map.json | run dir>...\n" +
        "       gen-test-durations.mjs --check",
    );
    return 2;
  }
  if (inputs.some((p) => real(p) === real(out))) {
    console.error(`${out} is both an input and the output; pass the table only as -o`);
    return 2;
  }
  if (useMedian && new Set(inputs.map(real)).size < Math.max(2, inputs.length)) {
    console.error("--median needs two or more different runs; one run's rows are not a median");
    return 2;
  }
  let runs;
  try {
    const platforms = new Set();
    runs = inputs.map((p) => readRun(p, out, platforms));
    if (useMedian && platforms.size > 1)
      throw new Error(`--median requires one platform across runs, got ${[...platforms].join(", ")}`);
  } catch (e) {
    console.error(e.message);
    return 2;
  }
  let old = {};
  try {
    old = JSON.parse(readFileSync(out, "utf8"));
  } catch {}
  for (const d of drop)
    if (![old, ...runs].some((t) => Object.hasOwn(t, d))) {
      console.error(`--drop ${d}: no such row${d.includes("\\") ? "; write the path with / separators" : ""}`);
      return 2;
    }
  const exists = (f) => existsSync(resolve(root, f));
  const { table, rows, kept, dropped } = mergeTables({ old, runs, useMedian, exists, drop });
  writeFileSync(out, `${JSON.stringify(table, null, 2)}\n`);
  console.log(`${runs.length} run(s)${useMedian ? ", median" : ""}: ${rows} rows, ${kept} kept, ${dropped} dropped`);
  console.log(`${Object.keys(table).length} files -> ${out}`);
  return resolve(out) === quickTable ? budgetCheck(root, table, true) : 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  process.exitCode = main(process.argv.slice(2));
