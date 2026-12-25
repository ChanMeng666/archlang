#!/usr/bin/env node
/**
 * The tests that used to go red only on a train, picked so they report earlier (card RM9.518). Two picks:
 *
 * - **Windows, on the PR's own CI** ({@link windowsTests}): the test files a PR changes that start a process,
 *   call git or delete a temporary folder, themselves or through a test-folder helper. Those behave differently
 *   there (a killed process, a folder still in use, 16 times slower git), and an ordinary PR runs no Windows shard.
 *   `ci.yml`'s `changes` job runs `windows` here, and `windows-early` runs only when it names a file.
 * - **The read-only guards, before a train is pushed** ({@link readOnlyGuards}): the tests that only read files and
 *   judge the whole tree (a scan of `src/`, a reading of `ci.yml`). They are where two green members collide, and
 *   all of them take well under a minute. `scripts/merge-train.mjs` runs them on the train tip;
 *   `scripts/new-guards.mjs` runs a guard new to `main` on every open PR.
 *
 *   node scripts/early-tests.mjs windows [--base <ref>]   print (and write to $GITHUB_OUTPUT as `tests`) the files
 *   node scripts/early-tests.mjs guards [--list]          run the read-only guards on this checkout, or list them
 *
 * Neither pick removes a test from any other run. Zero dependencies (vitest is the checkout's own).
 * Exit codes: 0, 1 when a guard failed, 2 for usage or guards that could not run.
 */
import { execFileSync, spawnSync } from "node:child_process";
import { appendFileSync, copyFileSync, existsSync, mkdtempSync, readFileSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, posix } from "node:path";
import { fileURLToPath } from "node:url";
import { ALWAYS_GUARDS, readDurations, scannedTrees, scansViaHelpers, UNKNOWN_SECS } from "./gate-select.mjs";
import { isTest } from "./nearest-tests.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));

// ---- Windows, on the PR itself ------------------------------------------------------------------

/**
 * The recorded seconds of the files one PR runs on Windows, cheapest first (at least one file, always). A PR that
 * touches more leaves the rest to the train, and says so. Git-heavy files take up to 16 times their recorded
 * seconds there, over three workers: the job's own limit in `ci.yml` leaves room for that.
 */
export const WINDOWS_MAX_SECS = 300;

/** What a test-folder module does that Windows does otherwise, or undefined. Comment lines do not count. */
export function windowsReason(text) {
  const code = text
    .split("\n")
    .filter((l) => !/^\s*(?:\/\/|\/\*|\*)/.test(l))
    .join("\n");
  if (/["'](?:node:)?child_process["']/.test(code)) return "starts a process";
  if (
    /\b(?:rmSync|rmdirSync|rmdir|unlinkSync|unlink|rm)\s*\(/.test(code) &&
    /["'](?:node:)?fs(?:\/promises)?["']/.test(code)
  )
    return "deletes files or folders";
  return undefined;
}

/**
 * The changed test files to run on Windows now: `{ picked: [{ file, why }], cut: [file] }`, both cheapest first.
 * `files` is the tracked file list (for the helpers a test imports).
 */
export function windowsTests(ROOT, changed, files, durations = readDurations(ROOT), maxSecs = WINDOWS_MAX_SECS) {
  const tests = new Set(changed.filter(isTest));
  const picked = [];
  const cut = [];
  if (tests.size === 0) return { picked, cut };
  const found = [];
  const reasons = (text) => windowsReason(text);
  for (const { t, reached, direct } of scansViaHelpers(ROOT, files, reasons, (f) => tests.has(f))) {
    const by = reached.find((f) => direct.get(f) !== undefined);
    if (by === undefined) continue;
    const why = `${direct.get(by)}${by === t ? "" : ` via ${by}`}`;
    found.push({ file: t, why, secs: durations[t] ?? UNKNOWN_SECS });
  }
  let spent = 0;
  for (const g of found.sort((a, b) => a.secs - b.secs || (a.file < b.file ? -1 : 1))) {
    if (picked.length > 0 && spent + g.secs > maxSecs) cut.push(g.file);
    else {
      spent += g.secs;
      picked.push({ file: g.file, why: g.why });
    }
  }
  return { picked, cut };
}

// ---- the read-only guards -----------------------------------------------------------------------

/** A guard that costs this many recorded seconds or more is no early check; CI runs it. */
export const GUARD_FILE_SECS = 6;
const READS = /\breadFileSync\s*\(/;
const LISTS = /\b(?:readdirSync|globSync|walkFiles)\s*\(|ls-files/;
const IMPORTS_CORE = /from\s+["'](?:\.\.\/)+src\//;

/** Whether a root test reads files and judges them, by its own text and the trees it scans through its helpers. */
function readsTheTree(text, trees) {
  if (!READS.test(text) && trees.size === 0) return false;
  if (trees.size > 0 || text.includes(".github/workflows")) return true;
  return LISTS.test(text) && !IMPORTS_CORE.test(text);
}

/** The read-only guards of the tree at `ROOT`, sorted by path: `[{ file, secs }]` (`secs` null when not recorded yet). */
export function readOnlyGuards(ROOT, files, durations = readDurations(ROOT)) {
  const tests = files.filter((f) => f.startsWith("test/"));
  const out = [];
  for (const { t, source, reached, direct } of scansViaHelpers(ROOT, tests, (text, f) =>
    scannedTrees(text, f, files),
  )) {
    const trees = new Set(reached.flatMap((f) => [...direct.get(f)]));
    if (!ALWAYS_GUARDS.includes(t) && !readsTheTree(source, trees)) continue;
    if ((durations[t] ?? 0) < GUARD_FILE_SECS) out.push({ file: t, secs: durations[t] ?? null });
  }
  return out.sort((a, b) => (a.file < b.file ? -1 : 1));
}

/** The tracked files of a checkout, with `/` separators. */
export const trackedFiles = (root) =>
  execFileSync("git", ["ls-files", "-z"], { cwd: root, encoding: "utf8", maxBuffer: 1 << 28 })
    .split("\0")
    .filter(Boolean);

/** How long one run of the guards may take: past it they are "could not run", never a verdict. */
const RUN_MS = 5 * 60_000;

/** One vitest run of `list` at `root`: the reporter's `{ failures, unloaded }`, or null when it gave none. */
function vitestRun(root, list, forks) {
  // Vite loads a module only from the tree itself or the OS temp folder (`vitest.config.ts`, `server.fs.allow`),
  // and `root` may be another checkout than this script's: the reporter goes along in the temp folder.
  const dir = realpathSync.native(mkdtempSync(join(tmpdir(), "early-tests-")));
  const out = join(dir, "results.json");
  const reporter = join(dir, "reporter.mjs");
  try {
    copyFileSync(join(HERE, "early-tests", "reporter.mjs"), reporter);
    spawnSync(
      process.execPath,
      [
        join(root, "node_modules", "vitest", "vitest.mjs"),
        "run",
        `--reporter=${reporter}`,
        `--poolOptions.forks.maxForks=${forks}`,
        "--poolOptions.forks.minForks=1",
        ...list,
      ],
      {
        cwd: root,
        stdio: ["ignore", 2, 2],
        timeout: RUN_MS,
        env: { ...process.env, EARLY_TESTS_OUT: out, FC_SCALE: "0.25" },
      },
    );
    return existsSync(out) ? JSON.parse(readFileSync(out, "utf8")) : null;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/**
 * Run `list` (default: every read-only guard) at `root`: `{ ran, failures, unloaded }`, or `{ ran: 0, why }` when
 * there is nothing to run or no result. A failure is `{ file, test, message, diff }`. A file that failed is run
 * once more alone, so a timeout on a busy machine is no verdict; one that could not load (a package the installed
 * `node_modules` lack) is listed apart, for CI to judge.
 */
export function runGuards(root, list, run = vitestRun) {
  const guards = list ?? readOnlyGuards(root, trackedFiles(root)).map((g) => g.file);
  if (guards.length === 0) return { ran: 0, failures: [], unloaded: [], why: "this tree has none" };
  if (!existsSync(join(root, "node_modules", "vitest", "vitest.mjs")) && run === vitestRun)
    return { ran: 0, failures: [], unloaded: [], why: "vitest is not installed" };
  const first = run(root, guards, 3);
  if (first === null) return { ran: 0, failures: [], unloaded: [], why: "vitest gave no result" };
  if (first.failures.length === 0) return { ran: guards.length, ...first };
  const again = run(root, [...new Set(first.failures.map((f) => f.file))], 1);
  if (again === null) return { ran: guards.length, ...first };
  return { ran: guards.length, failures: again.failures, unloaded: [...first.unloaded, ...again.unloaded] };
}

// ---- what a failure points at, and whose it is --------------------------------------------------

const PATH_LINE = /((?:[\w@.-]+\/)*[\w@-][\w@.-]*\.[a-z]{2,5}):(\d+)\b/g;

/** The received side of a failure: the diff's `+` lines, or its message when it has no diff. */
export const receivedLines = ({ diff, message }) => {
  const plus = String(diff ?? "")
    .split("\n")
    .filter((l) => l.startsWith("+") && l !== "+ Received")
    .map((l) => l.slice(1).trim());
  return plus.length > 0 ? plus : String(message ?? "").split("\n");
};

/** A path as a guard prints it (`analyze/x.ts`, scanned from `src/`) as a tracked one, or undefined. */
function trackedPath(said, files) {
  if (files.includes(said)) return said;
  if (files.includes(`src/${said}`)) return `src/${said}`;
  const ends = files.filter((f) => f.endsWith(`/${said}`));
  return ends.length === 1 ? ends[0] : undefined;
}

/** The tracked files a test's source names in quotes (`"../.github/workflows/ci.yml"`), itself left out. */
export function filesNamed(source, files) {
  const known = new Set(files);
  const named = [...source.matchAll(/["'`]([^"'`\s]+)["'`]/g)].map((m) =>
    posix.normalize(m[1]).replace(/^(?:\.\.\/)+/, ""),
  );
  return [...new Set(named)].filter((f) => known.has(f));
}

/**
 * Every place a failure points at, `[{ path, line, text }]`: each `file:line` it prints; when it prints none, the
 * lines of the files the guard names that hold a string of its received side (a step's or a job's name).
 * `read(path)` gives a tracked file's text.
 */
export function hitsOf(failure, files, read) {
  const received = receivedLines(failure);
  const out = [];
  const add = (path, line, text) => {
    if (!out.some((h) => h.path === path && h.line === line && h.text === text)) out.push({ path, line, text });
  };
  for (const text of received) {
    for (const m of text.matchAll(PATH_LINE)) {
      const path = trackedPath(m[1], files);
      if (path !== undefined)
        add(
          path,
          Number(m[2]),
          text
            .replace(/^"|",?$/g, "")
            .slice(m.index + m[0].length)
            .trim(),
        );
    }
  }
  if (out.length > 0) return out;
  // `"job: Step name": …` names a step: its parts, longest first, are looked up in what the guard reads.
  const needles = new Set();
  for (const text of received)
    for (const m of text.matchAll(/"([^"]+)"/g))
      for (const part of m[1].split(": ")) if (part.length >= 8) needles.add(part);
  const lines = filesNamed(read(failure.file), files).map((path) => [path, read(path).split("\n")]);
  for (const needle of needles)
    for (const [path, texts] of lines)
      texts.forEach((l, i) => {
        if (l.includes(`name: ${needle}`)) add(path, i + 1, needle);
      });
  return out;
}

/**
 * Who brought a line or a file, for `git(...args)` at a merged tip: the first of `members` (`{ number, pinned }`)
 * that holds its commit, `main` for one the base holds, or `the merge itself`.
 */
export function ownerOf(git, commit, { base, members }) {
  const holds = (tip) => {
    try {
      git("merge-base", "--is-ancestor", commit, tip);
      return true;
    } catch {
      return false;
    }
  };
  if (holds(base)) return "main";
  const m = members.find((k) => holds(k.pinned));
  return m ? `#${m.number}` : "the merge itself";
}

/** The report of failed guards at the merged tip checked out at `root`, every hit with its owner. */
export function guardReport(root, failures, { base, members }) {
  const git = (...args) =>
    execFileSync("git", args, {
      cwd: root,
      encoding: "utf8",
      maxBuffer: 1 << 28,
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
  const files = trackedFiles(root);
  const read = (f) => readFileSync(join(root, f), "utf8");
  const owner = (commit) => ownerOf(git, commit, { base, members });
  const lineOwner = ({ path, line }) => {
    try {
      return owner(
        git("blame", "-l", "-s", "-L", `${line},${line}`, "HEAD", "--", path).split(/\s/)[0].replace(/^\^/, ""),
      );
    } catch {
      return "unknown";
    }
  };
  const fileOwners = (path) => {
    const commits = git("log", "--no-merges", "--format=%H", `${base}..HEAD`, "--", path).split("\n").filter(Boolean);
    return [...new Set(commits.map(owner))];
  };
  const out = [];
  for (const f of failures) {
    const guard = fileOwners(f.file);
    out.push(`${f.file} > ${f.test} (this guard: ${guard.length > 0 ? `changed by ${guard.join(", ")}` : "main's"})`);
    const hits = hitsOf(f, files, read);
    for (const h of hits) out.push(`  ${lineOwner(h)}  ${h.path}:${h.line}  ${h.text}`.trimEnd());
    if (hits.length > 0) continue;
    for (const l of String(f.message).split("\n").slice(0, 3)) out.push(`  ${l}`);
    for (const path of filesNamed(read(f.file), files)) {
      const by = fileOwners(path);
      if (by.length > 0) out.push(`  it reads ${path}, changed by ${by.join(", ")}`);
    }
  }
  return out;
}

// ---- the command --------------------------------------------------------------------------------

function windowsCommand(root, base) {
  const files = trackedFiles(root);
  const changed = execFileSync("git", ["diff", "--name-only", "--no-renames", "--diff-filter=d", "-z", base, "HEAD"], {
    cwd: root,
    encoding: "utf8",
  })
    .split("\0")
    .filter(Boolean);
  const { picked, cut } = windowsTests(root, changed, files);
  // The list goes into a shell line of ci.yml: a name outside this set is not run early.
  const safe = picked.filter((p) => /^[\w./-]+$/.test(p.file));
  console.log(
    safe.length === 0
      ? "No changed test starts a process or deletes files: nothing to run on Windows before the train."
      : `Changed tests that behave differently on Windows, run there now:\n${safe.map((p) => `  ${p.file} (${p.why})`).join("\n")}`,
  );
  if (cut.length > 0)
    console.log(`Left to the train's Windows shards (over ${WINDOWS_MAX_SECS} recorded seconds): ${cut.join(", ")}`);
  if (process.env.GITHUB_OUTPUT)
    appendFileSync(process.env.GITHUB_OUTPUT, `tests=${safe.map((p) => p.file).join(" ")}\n`);
  return 0;
}

function guardsCommand(root, list) {
  if (list) {
    const guards = readOnlyGuards(root, trackedFiles(root));
    for (const g of guards) console.log(`${g.file}  ${g.secs === null ? "not timed yet" : `${g.secs} s`}`);
    return 0;
  }
  const started = Date.now();
  const r = runGuards(root);
  if (r.ran === 0) {
    console.error(`early-tests: no guard ran: ${r.why}`);
    return 2;
  }
  for (const u of r.unloaded) console.log(`could not load ${u.file}: ${u.message}`);
  const git = (...a) => execFileSync("git", a, { cwd: root, encoding: "utf8" }).trim();
  const head = git("rev-parse", "HEAD");
  if (r.failures.length > 0) for (const l of guardReport(root, r.failures, { base: head, members: [] })) console.log(l);
  console.log(
    `${r.ran} read-only guards, ${r.failures.length} failed, ${((Date.now() - started) / 1000).toFixed(1)} s`,
  );
  return r.failures.length > 0 ? 1 : 0;
}

const isEntry = (() => {
  try {
    return realpathSync(fileURLToPath(import.meta.url)) === realpathSync(process.argv[1] ?? "");
  } catch {
    return false;
  }
})();
if (isEntry) {
  const [mode, ...rest] = process.argv.slice(2);
  const root = execFileSync("git", ["rev-parse", "--show-toplevel"], { encoding: "utf8" }).trim();
  if (mode === "windows")
    process.exitCode = windowsCommand(root, rest[0] === "--base" && rest[1] ? rest[1] : "origin/main");
  else if (mode === "guards") process.exitCode = guardsCommand(root, rest.includes("--list"));
  else {
    console.error("usage: node scripts/early-tests.mjs windows [--base <ref>] | guards [--list]");
    process.exitCode = 2;
  }
}
