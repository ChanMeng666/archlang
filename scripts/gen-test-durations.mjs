#!/usr/bin/env node
// Write test/.durations.json, the table test/sequencer.ts balances `vitest --shard` by and check:quick's
// test budgets read (scripts/gate-select.mjs), from {file: seconds} maps written by test/durations-reporter.ts:
//   node scripts/gen-test-durations.mjs -o test/.durations.json [--median] [--same-speed] [--drop <file>]... [--keep <file>]... <run>...
// A <run> is a map file, or a directory holding one run's maps (a `gh run download -D <dir>` of a PR run's
// `test-durations-<n>` shard artifacts, or of nightly's `test-durations`), read recursively and joined.
// Without --median the runs' rows replace the table's, a later run winning. With --median each file gets the
// median of the runs that have it, so one slow or fast runner does not set a row. Either way the table's
// other rows are kept while their file is still in the tree, and rows for deleted files are dropped; a file
// with no row gets none (the sequencer counts it as the table's median, after every recorded file).
// `--drop <file>` forgets a file's row: for a change that moved its cost before any run measured it.
// `--same-speed` divides every new row by how much slower the runs' machines were than the table's (`speedOf`): the
// sequencer needs only the ratios between files, and check:quick's budgets are in the table's seconds, so a week
// of slow runners must not look like slower tests. `--keep <file>` leaves a file's old row alone: for a budget pick
// that really grew past its budget (name it to the owner), so that one file does not hold back every other row.
// `-o` is required, and naming it as an input is refused: the old `<report> <out>` form would otherwise let
// the old table override the new rows. A vitest JSON report (`--reporter=json`) is refused: its per-file span
// is first test start to last test end, without import and collect time, so its rows would not compare.
// Not a drift artifact: a stale table costs balance, never correctness.
// Writing the repo's own table (`-o test/.durations.json`) then checks that check:quick's budget picks
// (`BUDGET_PICKS`, scripts/gate-select.mjs) still fit on the real tree, at the table and 1.3 times it, and exits 1
// naming each pick that no longer does: the table is written, and the budget is the owner's call.
// `--check` alone runs that check on the current table and writes nothing.
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { BUDGET_PICKS, budgetMisses } from "./gate-select.mjs";
import { nearestTests } from "./nearest-tests.mjs";

const usable = (s) => typeof s === "number" && Number.isFinite(s) && s >= 0;

/** The median of `values` (the mean of the two middles for an even count), to 0.1. */
export function median(values) {
  const v = [...values].sort((a, b) => a - b);
  const m = v.length >> 1;
  const mid = v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
  return Math.round(mid * 10) / 10;
}

/** Files under this many recorded seconds are mostly start-up noise: they do not vote on the speed. */
const SPEED_FLOOR_S = 5;

/** How many times slower `table` ran than `old`: the median ratio over the files both hold, 1 when none counts. */
export function speedOf(old, table) {
  const r = Object.keys(table)
    .filter((f) => old[f] >= SPEED_FLOOR_S && table[f] > 0)
    .map((f) => table[f] / old[f])
    .sort((a, b) => a - b);
  return r.length === 0 ? 1 : r[r.length >> 1];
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
 * file the runs do not cover is still in the tree. `sameSpeed` and `keep` are the
 * flags of those names. Returns `{ table, rows, kept, dropped, speed }`, the table sorted by path.
 */
export function mergeTables({ old = {}, runs, useMedian = false, sameSpeed = false, exists, drop = [], keep = [] }) {
  const seen = new Map();
  for (const run of runs)
    for (const [file, s] of Object.entries(run))
      if (usable(s) && !drop.includes(file) && !(keep.includes(file) && file in old))
        seen.set(file, [...(seen.get(file) ?? []), s]);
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
  const now = {};
  for (const [file, values] of seen) now[file] = useMedian ? median(values) : values[values.length - 1];
  const speed = sameSpeed ? speedOf(old, now) : 1;
  for (const [file, s] of Object.entries(now)) table[file] = speed === 1 ? s : Math.round((s / speed) * 10) / 10;
  const sorted = Object.fromEntries(Object.entries(table).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
  return { table: sorted, rows: seen.size, kept, dropped, speed };
}

/** One run's map: a map file, or every `.json` map under a directory, joined. Throws on a refused input. */
export function readRun(path) {
  const files = statSync(path).isDirectory()
    ? (function walk(d) {
        return readdirSync(d)
          .sort()
          .flatMap((f) =>
            statSync(join(d, f)).isDirectory() ? walk(join(d, f)) : f.endsWith(".json") ? [join(d, f)] : [],
          );
      })(path)
    : [path];
  if (files.length === 0) throw new Error(`${path}: no .json map in it`);
  const run = {};
  for (const f of files) {
    const json = JSON.parse(readFileSync(f, "utf8"));
    const why = refusal(json);
    if (why) throw new Error(`${f} ${why} (test/.durations.README.md)`);
    Object.assign(run, json);
  }
  return run;
}

/**
 * Check the budget picks on the tree at `root` with `table`: 0 and one line when all fit, else 1 and a line
 * per pick that no longer fits.
 */
function budgetCheck(root, table) {
  const files = execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard"], {
    cwd: root,
    encoding: "utf8",
    maxBuffer: 1 << 26,
  })
    .split("\n")
    .map((f) => f.trim().replace(/\\/g, "/"))
    .filter(Boolean);
  const misses = budgetMisses({
    ROOT: root,
    files,
    durations: table,
    related: nearestTests(root, [BUDGET_PICKS.pinsFrom]),
  });
  if (misses.length === 0) {
    console.log("budget check: every BUDGET_PICKS pick fits, at the table and 1.3 times it");
    return 0;
  }
  for (const m of misses) console.error(`budget check: ${m}`);
  console.error(
    "budget check: the table is written, but check:quick would cut the picks above. Raising a budget in " +
      "scripts/gate-select.mjs is the owner's call; bring them this list.",
  );
  return 1;
}

function main(argv) {
  let out;
  let useMedian = false;
  let sameSpeed = false;
  let check = false;
  const inputs = [];
  const drop = [];
  const keep = [];
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "-o" || argv[i] === "--out") out = argv[++i];
    else if (argv[i] === "--median") useMedian = true;
    else if (argv[i] === "--same-speed") sameSpeed = true;
    else if (argv[i] === "--drop") drop.push(argv[++i]);
    else if (argv[i] === "--keep") keep.push(argv[++i]);
    else if (argv[i] === "--check") check = true;
    else inputs.push(argv[i]);
  }
  const root = process.cwd();
  const repoTable = resolve(root, "test", ".durations.json");
  if (check && !out && inputs.length === 0 && drop.length === 0) {
    return budgetCheck(root, JSON.parse(readFileSync(repoTable, "utf8")));
  }
  if (check || !out || inputs.length === 0 || [...drop, ...keep].some((d) => !d)) {
    console.error(
      "usage: gen-test-durations.mjs -o <table.json> [--median] [--same-speed] [--drop <file>]... [--keep <file>]... <map.json | run dir>...\n" +
        "       gen-test-durations.mjs --check",
    );
    return 2;
  }
  if (inputs.some((p) => resolve(p) === resolve(out))) {
    console.error(`${out} is both an input and the output; pass the table only as -o`);
    return 2;
  }
  let runs;
  try {
    runs = inputs.map(readRun);
  } catch (e) {
    console.error(e.message);
    return 2;
  }
  let old = {};
  try {
    old = JSON.parse(readFileSync(out, "utf8"));
  } catch {}
  const exists = (f) => existsSync(resolve(root, f));
  const { table, rows, kept, dropped, speed } = mergeTables({ old, runs, useMedian, sameSpeed, exists, drop, keep });
  writeFileSync(out, `${JSON.stringify(table, null, 2)}\n`);
  console.log(`${runs.length} run(s)${useMedian ? ", median" : ""}: ${rows} rows, ${kept} kept, ${dropped} dropped`);
  if (sameSpeed)
    console.log(`the runs were ${speed.toFixed(2)} times as slow as the table; the new rows are divided by that`);
  console.log(`${Object.keys(table).length} files -> ${out}`);
  return resolve(out) === repoTable ? budgetCheck(root, table) : 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  process.exitCode = main(process.argv.slice(2));
