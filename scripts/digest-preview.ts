/**
 * `npm run digest:preview` — the 64-hex digest pins the tests under `test/` and
 * `packages/archlang-3d/test/` hold, measured on this tree WITHOUT vitest, and the rows that moved (card TR12, `archlang-lab/plans/ci-throughput-research.md` § 13.2).
 * OPTIONAL: `check:quick` stays the local gate (AGENTS.md) and CI is the merge evidence.
 *
 * Why: the largest group of real code-PR reds was a drawing change that moved a pinned corpus digest
 * `check:quick`'s corpus-pin budget did not select, some of them plans held inline in `test/tables/*.ts`
 * that a sweep of `.arch` files and docs fences never sees. Each cost a CI round plus a fix.
 *
 * How: it loads the digest test files THEMSELVES, with `vitest` resolved to a stand-in
 * (`scripts/digest-preview/vitest-shim.ts`), and runs their tests one file at a time. So the digest
 * bodies, the tables (`test/tables/*`, `test/helpers/*`) and the pinned values are the tests' own: there
 * is no second measurement to drift from the first. A failed equality whose every difference is a pin (a
 * 64-hex literal in the file's reach) is a MOVED ROW (recorded, and the test carries on, so a table loop
 * reports every row); two measured digests that differ are a failed law; anything else is a failure.
 *
 * Which files (`scripts/digest-preview/select.ts`): every `*.test.ts` of those two folders whose reach
 * (itself, its local test-folder imports, transitively, and the JSON tables they name) holds a 64-hex literal.
 * NOT covered: laws pinned by a vitest snapshot, which the report names, and tests in any other folder.
 * The stand-in cannot replace a module (`vi.mock`, or `vi.spyOn` on a module's exports): a test that needs one
 * replaced and then fails or moves is listed as NOT RUN, for CI; its result says nothing about this tree.
 *
 * Zero work never reads as green: an `--only` that matches no file, a file that registers no test, an async
 * `describe` body (which the stand-in cannot await) or a file that fails to load is exit 2. The one exception is a
 * text-only change (below) that no selected test can read: nothing runs, the report says what was left out and why, and
 * the exit is 0.
 *
 * After the moved rows it lists the LINES that hold them: several laws read one row of `test/corpus-digests/`,
 * so one changed plan is many moved rows and one line (card RM9.579). On movement only, replay those
 * files here and on an archive of the merge base with --base to show the first differing output line
 * (or why it is unavailable). The replay contributes no test results or exit status.
 *
 * It is a PREVIEW. A row this lists is a finding to explain (`docs/testing.md` § 3), never a re-pin. The
 * report is in file order and declaration order whatever `--jobs` is, so it is deterministic; only the
 * timings and the order of live progress and difference lines vary.
 *
 * What it leaves out (`scripts/digest-preview/unmoved.ts`): when the change set is text only (comments and types in
 * code, words on a page), no pinned value can move except through a test that reads such text, so only those run and
 * the report says what was proved, against which commit. A change that proves nothing runs everything. `--all` runs
 * everything whatever changed, and so does an `--only`, for the files it names.
 *
 * Flags: `--all`, `--base <ref>` (what the change is measured against, default origin/main), `--list` (print the selected files, run nothing), `--json` (one JSON object on stdout),
 * `--no-replay` (skip the optional output comparison), `--only <substring>` (repeatable: only files whose path contains one), `--jobs <n>` (default 1: worker
 * processes, files balanced by `test/.durations.json`; one heavy process at a time is the local rule, so
 * raise it only on an idle machine), `--root <dir>` (the tree to read, default this checkout; the tests use
 * it). Each file prints its line as it finishes, in any order with `--jobs`; with `--json` those lines go to stderr. Exit: 0 nothing moved or failed, 1 a row moved or a test failed, 2 zero work or a file the stand-in
 * could not run.
 */

import { spawn } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { register } from "node:module";
import { dirname, join, resolve } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath, pathToFileURL } from "node:url";
import { displayDifference, explainMoves } from "./digest-preview/difference.js";
import {
  aliases,
  digestFiles,
  pinLines,
  pinsOf,
  readTree,
  setupFiles,
  snapshotFiles,
  TEST_ROOTS,
  type Tree,
} from "./digest-preview/select.js";
import { type Unmoved, unmoved } from "./digest-preview/unmoved.js";

const SELF = fileURLToPath(import.meta.url);
const SHIM = pathToFileURL(join(dirname(SELF), "digest-preview", "vitest-shim.ts")).href;
/** A worker prints each file's result on a line of its own that starts so: a test's own output cannot be mistaken for it. */
const RESULT_MARK = "@@digest-preview-result@@";

const argv = process.argv.slice(2);
if (argv.includes("--help") || argv.includes("-h")) {
  console.log(`Usage: npm run digest:preview -- [flags]

Runs the tests that hold a 64-hex digest pin, without vitest, and lists the pins that moved (minutes, not seconds).

  --jobs <n>          worker processes, 1 to 8 (default 1)
  --only <substring>  only the files whose path contains it (repeatable)
  --all               run every file, even where the change can move no pin
  --base <ref>        what the change is measured against (default origin/main)
  --no-replay         skip the comparison of the output behind a moved pin
  --list              print the selected files, run nothing
  --json              one JSON object on stdout
  --root <dir>        the tree to read (default this checkout)
  --help, -h          print this and run nothing

Exit: 0 nothing moved or failed, 1 a pin moved or a test failed, 2 nothing ran or a file could not run.`);
  process.exit(0);
}
const flag = (name: string) => argv.includes(name);
const values = (name: string) => argv.flatMap((a, i) => (argv[i - 1] === name ? [a] : []));
const ROOT = resolve(values("--root")[0] ?? join(dirname(SELF), ".."));
const JSON_OUT = flag("--json");
const WORKER = flag("--worker");
const JOBS = Math.max(1, Math.min(8, Math.trunc(Number(values("--jobs")[0] ?? 1)) || 1));
// vitest runs every file from the repository root; some read their tables by a root-relative path.
process.chdir(ROOT);

// ---- one file's run --------------------------------------------------------------------------
interface FileResult {
  file: string;
  tests: number;
  skipped: number;
  moved: { test: string; where: string; pinned: string; now: string }[];
  failed: { test: string; message: string }[];
  /** Why the file could not be run under the stand-in, if it could not. */
  unloadable?: string;
  /** Tests that need a module replaced, which the stand-in cannot do, and did not pass without: CI's. */
  notRun: string[];
  /** Snapshot assertions the file made, which nothing here compares. */
  snapshots: number;
  secs: number;
}

const firstLine = (e: unknown) => (e instanceof Error ? `${e.name}: ${e.message}` : String(e)).split("\n")[0] as string;

type Shim = typeof import("./digest-preview/vitest-shim.js");
let shimLoaded: Shim | undefined;

/** Resolve `vitest` to the stand-in, and give `test/` modules vitest's `__dirname`/`__filename`. */
async function loadShim(): Promise<Shim> {
  if (shimLoaded) return shimLoaded;
  const testUrls = TEST_ROOTS.map((r) => `${pathToFileURL(join(ROOT, r)).href}/`);
  const alias = Object.fromEntries(Object.entries(aliases(ROOT)).map(([k, v]) => [k, pathToFileURL(v).href]));
  // Every other specifier goes on to tsx's resolver. A module of a test folder that uses `__dirname` or
  // `__filename` without declaring it gets the value vitest gives every ES module.
  const hook = `const alias = ${JSON.stringify(alias)};
export async function resolve(s, c, next) {
  if (s === "vitest") return { url: ${JSON.stringify(SHIM)}, shortCircuit: true };
  return next(Object.hasOwn(alias, s) ? alias[s] : s, c);
}
export async function load(url, c, next) {
  const r = await next(url, c);
  if (!${JSON.stringify(testUrls)}.some((t) => url.startsWith(t)) || r.format !== "module" || r.source == null) return r;
  const src = typeof r.source === "string" ? r.source : new TextDecoder().decode(r.source);
  const add = [];
  for (const name of ["__filename", "__dirname"]) {
    if (new RegExp("\\\\b" + name + "\\\\b").test(src) && !new RegExp("\\\\b(?:const|let|var|function)\\\\s+" + name + "\\\\b").test(src)) add.push(name);
  }
  if (add.length === 0) return r;
  const head = 'import { fileURLToPath as __dpF } from "node:url"; import { dirname as __dpD } from "node:path";' +
    (add.includes("__filename") ? " const __filename = __dpF(import.meta.url);" : "") +
    (add.includes("__dirname") ? " const __dirname = __dpD(__dpF(import.meta.url));" : "");
  return { ...r, source: head + src };
}`;
  register(`data:text/javascript,${encodeURIComponent(hook)}`);
  // check:quick's property scale (a quarter): a digest row runs no property, a stray one runs fast.
  process.env.FC_SCALE ??= "0.25";
  shimLoaded = (await import(SHIM)) as Shim;
  for (const s of setupFiles(ROOT)) await import(pathToFileURL(join(ROOT, s)).href);
  return shimLoaded;
}

async function runFile(file: string, pins: Set<string>): Promise<FileResult> {
  const shim = await loadShim();
  const t0 = Date.now();
  const r: FileResult = { file, tests: 0, skipped: 0, moved: [], failed: [], notRun: [], snapshots: 0, secs: 0 };
  shim.takeTests();
  shim.takeNotes();
  shim.setPins(pins);
  try {
    await import(pathToFileURL(join(ROOT, file)).href);
  } catch (e) {
    r.unloadable = firstLine(e);
    r.secs = (Date.now() - t0) / 1000;
    return r;
  }
  const tests = shim.takeTests();
  const collected = shim.takeNotes();
  if (collected.asyncDescribes.length > 0) {
    r.unloadable = `an async describe body the stand-in cannot await: ${collected.asyncDescribes.join("; ")}`;
  } else if (tests.length === 0) {
    r.unloadable = "registered no test";
  }
  if (r.unloadable !== undefined) {
    r.secs = (Date.now() - t0) / 1000;
    return r;
  }
  for (const t of tests) {
    if (t.skip) {
      r.skipped++;
      continue;
    }
    r.tests++;
    const out = await shim.runTest(t);
    if (out.needsModule && (out.error !== undefined || out.moved.length > 0)) {
      r.notRun.push(t.name);
      continue;
    }
    for (const m of out.moved) r.moved.push({ test: t.name, ...m });
    if (out.error !== undefined) r.failed.push({ test: t.name, message: firstLine(out.error) });
  }
  try {
    await shim.finishFile(tests);
  } catch (e) {
    r.failed.push({ test: "afterAll", message: firstLine(e) });
  }
  r.snapshots = shim.takeNotes().snapshots;
  r.secs = (Date.now() - t0) / 1000;
  return r;
}

const fileLine = (r: FileResult): string =>
  r.unloadable !== undefined
    ? `LOAD  ${r.file}: ${r.unloadable}`
    : `${r.moved.length || r.failed.length ? "MOVED" : "ok   "} ${r.file} (` +
      `${r.moved.length || r.failed.length ? `${r.moved.length} moved, ${r.failed.length} failed` : "unchanged"}, ` +
      `${r.secs.toFixed(1)}s)`;

// ---- worker mode: run the named files, print each result on a marked line as it is ready -----
if (WORKER) {
  // A replay worker has exactly one file. Its parent already read the tree for this side.
  const pinsFile = values("--worker-pins")[0];
  const source = pinsFile ? new Set<string>(JSON.parse(readFileSync(pinsFile, "utf8"))) : readTree(ROOT);
  for (const f of values("--file")) {
    const pins = source instanceof Set ? source : pinsOf(source, f);
    const line = `\n${RESULT_MARK}${JSON.stringify(await runFile(f, pins))}\n`;
    await new Promise<void>((done) => process.stdout.write(line, () => done()));
  }
  process.exit(0);
}

// ---- main ------------------------------------------------------------------------------------
const tree = readTree(ROOT);
const only = values("--only");
const matching = digestFiles(tree).filter((f) => only.length === 0 || only.some((o) => f.file.includes(o)));
const snapshotLaws = snapshotFiles(tree).filter((f) => !matching.some((s) => s.file === f));
const proof: Unmoved =
  flag("--all") || only.length > 0
    ? { proven: false, why: flag("--all") ? "--all" : "--only names the files" }
    : unmoved(
        ROOT,
        matching.map((f) => f.file),
        values("--base")[0],
      );
const selected = proof.proven ? matching.filter((f) => proof.readers.has(f.file)) : matching;
const leftOut = matching.length - selected.length;
const proofNote = proof.proven
  ? `left out: ${leftOut} of ${matching.length} digest test files, which cannot have moved since ${proof.base.slice(0, 9)}. ` +
    `Only comments, types or page text differ in the ${proof.changed.length} changed file${proof.changed.length === 1 ? "" : "s"}, ` +
    `and these tests read no such text. ${selected.length === 0 ? "None is left to run" : `The ${selected.length} that may read it run`}; --all runs every one.`
  : "";
const notCovered =
  snapshotLaws.length > 0
    ? `not covered: snapshot laws ${snapshotLaws.map((f) => f.replace(/^test\//, "").replace(/\.test\.ts$/, "")).join(", ")}; CI checks them`
    : "";

if (flag("--list")) {
  for (const f of selected) console.log(`${f.file}${f.via.length ? `  (pins in ${f.via.join(", ")})` : ""}`);
  console.log(`${selected.length} digest test files`);
  if (proofNote) console.log(proofNote);
  if (notCovered) console.log(notCovered);
  process.exit(matching.length === 0 ? 2 : 0);
}
if (matching.length === 0) {
  console.error(
    `digest:preview: no digest test file matches${only.length ? ` --only ${only.join(", ")}` : ""}; nothing ran.`,
  );
  process.exit(2);
}

if (proofNote && !JSON_OUT) console.log(`digest:preview: ${proofNote}`);

/** `files` split into `n` groups of near-equal recorded time (longest first onto the lightest group). */
function balance(files: string[], n: number): string[][] {
  let durations: Record<string, number> = {};
  const table = join(ROOT, "test", ".durations.json");
  if (existsSync(table)) durations = JSON.parse(readFileSync(table, "utf8"));
  const cost = (f: string) => durations[f] ?? 3;
  const groups = Array.from({ length: n }, () => ({ files: [] as string[], secs: 0 }));
  for (const f of [...files].sort((a, b) => cost(b) - cost(a) || (a < b ? -1 : 1))) {
    const g = groups.reduce((a, b) => (b.secs < a.secs ? b : a));
    g.files.push(f);
    g.secs += cost(f);
  }
  return groups.map((g) => g.files).filter((g) => g.length > 0);
}

function runWorker(
  files: string[],
  onFile: (r: FileResult) => void,
  root = ROOT,
  store?: string,
  signal?: AbortSignal,
): Promise<FileResult[]> {
  return new Promise((done, fail) => {
    // The same Node flags this process runs under (tsx's loader), so the worker resolves `.ts` alike.
    const args = [...process.execArgv];
    const env = { ...process.env };
    if (store) {
      args.push("--import", new URL("./digest-moves/record-payloads.mjs", import.meta.url).href);
      env.DIGEST_PAYLOAD_DIR = store;
      env.DIGEST_PAYLOAD_FILTER = join(store, "wanted.json");
    }
    args.push(SELF, "--worker", "--root", root, ...files.flatMap((f) => ["--file", f]));
    if (store) args.push("--worker-pins", join(store, "pins.json"));
    const child = spawn(process.execPath, args, { cwd: root, stdio: ["ignore", "pipe", "inherit"], env });
    // On cancellation wait for close, so the parent can safely remove the archived tree on Windows.
    const cancel = () => child.kill("SIGKILL");
    signal?.addEventListener("abort", cancel, { once: true });
    const got: FileResult[] = [];
    // `line` waits for the whole of it: a result longer than a pipe's buffer comes in several pieces.
    createInterface({ input: child.stdout }).on("line", (line) => {
      if (!line.startsWith(RESULT_MARK)) return;
      const r = JSON.parse(line.slice(RESULT_MARK.length)) as FileResult;
      got.push(r);
      onFile(r);
    });
    child.on("error", fail);
    child.on("close", (code) => {
      signal?.removeEventListener("abort", cancel);
      const lost = files.filter((f) => !got.some((r) => r.file === f));
      if (lost.length > 0)
        fail(new Error(`a digest:preview worker exited ${code} without a result for ${lost.join(", ")}`));
      else done(got);
    });
  });
}

const started = Date.now();
const files = selected.map((f) => f.file);
let results: FileResult[];
let finished = 0;
/** One line per file, the moment it is done: the run takes minutes. */
const progress = (r: FileResult) => {
  const line = `[${++finished}/${files.length}] ${fileLine(r)}`;
  if (JSON_OUT) console.error(line);
  else console.log(line);
};
if (JOBS === 1) {
  results = [];
  for (const f of files) {
    const r = await runFile(f, pinsOf(tree, f));
    results.push(r);
    progress(r);
  }
} else {
  const order = new Map(files.map((f, i) => [f, i]));
  results = (await Promise.all(balance(files, JOBS).map((g) => runWorker(g, progress))))
    .flat()
    .sort((a, b) => (order.get(a.file) ?? 0) - (order.get(b.file) ?? 0));
}
const moved = results.flatMap((r) => r.moved.map((m) => ({ file: r.file, ...m })));
const rowName = (r: (typeof moved)[number]) => `${r.file} > ${r.test}${r.where ? ` ${r.where}` : ""}`;
const secs = (Date.now() - started) / 1000;

/** The lines to look at: a digest several laws read (`test/corpus-digests/`) is many moved rows and one line. */
const lines = pinLines(tree, moved);
const failed = results.flatMap((r) => r.failed.map((f) => ({ file: r.file, ...f })));
const unloadable = results.flatMap((r) =>
  r.unloadable === undefined ? [] : [{ file: r.file, message: r.unloadable }],
);
const notRun = results.flatMap((r) => r.notRun.map((test) => ({ file: r.file, test })));
const tests = results.reduce((n, r) => n + r.tests, 0);
const skipped = results.reduce((n, r) => n + r.skipped, 0);
const snapshots = results.reduce((n, r) => n + r.snapshots, 0);

if (!JSON_OUT) {
  if (moved.length > 0) {
    console.log("\nMoved rows (file > test [row]: pinned, now):");
    for (const r of moved) {
      console.log(`  ${rowName(r)}\n    pinned ${r.pinned}\n    now    ${r.now}`);
    }
  }
  if (lines.length > 0) {
    console.log("\nThe lines that hold them (file:line, row name, pinned, now, moved rows that read it):");
    for (const l of lines) {
      if (l.at.length > 1)
        console.log(`  ${l.at.length} lines hold this value; the moved rows above say which of these names moved:`);
      for (const a of l.at) console.log(`  ${a.line}${a.row ? ` ${a.row}` : ""}`);
      console.log(`    pinned ${l.pinned}\n    now    ${l.now}  (${l.rows} rows)`);
    }
  }
  if (failed.length > 0) {
    console.log("\nOther failures in digest test files (a failed law between two measured digests says so):");
    for (const f of failed) console.log(`  ${f.file} > ${f.test}\n    ${f.message.slice(0, 300)}`);
  }
  if (notRun.length > 0) {
    console.log("\nNot run (the test replaces a module, which the stand-in cannot do); CI runs them:");
    for (const n of notRun) console.log(`  ${n.file} > ${n.test}`);
  }
  console.log(
    `\ndigest:preview: ${files.length} files, ${tests} tests (${skipped} skipped): ${moved.length} moved rows, ` +
      `${failed.length} other failures, ${unloadable.length} unloadable, ${notRun.length} not run, in ${secs.toFixed(1)}s (--jobs ${JOBS}).` +
      (snapshots > 0 ? ` ${snapshots} snapshot assertions in these files were not compared.` : "") +
      (moved.length > 0
        ? " A moved row is a finding to explain (docs/testing.md § 3), never a re-pin; CI is the gate."
        : ""),
  );
  if (proofNote) console.log(proofNote);
  if (notCovered) console.log(notCovered);
}
let reported = moved;
if (moved.length && !flag("--no-replay")) {
  const message = "Replaying moved files for first output differences (old, then new per file)…";
  if (JSON_OUT) console.error(message);
  else {
    console.log(`\n${message}`);
    // Flush the full verdict before even the synchronous git archive starts.
    await new Promise<void>((done) => process.stdout.write("", () => done()));
  }
  let archivedTree: Tree | undefined;
  reported = await explainMoves(moved, ROOT, values("--base")[0] ?? "origin/main", {
    jobs: JOBS,
    async replay(root, file, store, signal) {
      // Keep all pins in reach so an earlier moved assertion lets the rest of the test run.
      if (root !== ROOT) archivedTree ??= readTree(root);
      const source = root === ROOT ? tree : archivedTree!;
      writeFileSync(join(store, "pins.json"), JSON.stringify([...pinsOf(source, file)]));
      const [result] = await runWorker([file], () => {}, root, store, signal);
      if (result!.unloadable) return "could not load the test file";
      if (result!.failed.length) return "had a test failure";
      return undefined;
    },
    onDifference(row, difference) {
      if (!JSON_OUT) console.log(`  ${rowName(row)}\n    ${displayDifference(difference)}`);
    },
  });
}

if (JSON_OUT) {
  console.log(
    JSON.stringify({
      files: files.length,
      tests,
      skipped,
      moved: reported,
      lines,
      failed,
      unloadable,
      notRun,
      snapshotsNotCompared: snapshots,
      notCovered: snapshotLaws,
      leftOut,
      ...(proof.proven ? { base: proof.base, changed: proof.changed } : { ranAllBecause: proof.why }),
      jobs: JOBS,
      secs,
    }),
  );
}
// A report with many excerpts can exceed the pipe buffer.
await new Promise<void>((done) => process.stdout.write("", () => done()));
process.exit(unloadable.length > 0 ? 2 : moved.length > 0 || failed.length > 0 ? 1 : 0);
