#!/usr/bin/env node
/**
 * The tests that used to go red only on a train, picked so they report earlier (card RM9.518). Two picks:
 *
 * - **Windows, on the PR's own CI** ({@link windowsTests}): the test files a PR changes that start a process,
 *   call git or delete a temporary folder, themselves, through a test-folder helper or in a script they import. Those behave differently
 *   there (a killed process, a folder still in use, 16 times slower git), and an ordinary PR runs no Windows shard.
 *   `ci.yml`'s `changes` job runs `windows` here, and `windows-early` runs only when it names a file.
 * - **The read-only guards, before a train is pushed** ({@link readOnlyGuards}): the quick tests that judge the
 *   tree by reading it (a scan of `src/`, a reading of `ci.yml`); a few list it with git or write a temporary file. They are where two green members collide, and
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
import { isTest, resolveSpec, SPEC } from "./nearest-tests.mjs";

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
 * `files` is the tracked file list (for the helpers a test imports). A `scripts/` module counts when the test or a
 * helper imports it directly; what that module imports in turn is not followed.
 */
export function windowsTests(ROOT, changed, files, durations = readDurations(ROOT), maxSecs = WINDOWS_MAX_SECS) {
  const tests = new Set(changed.filter(isTest));
  const picked = [];
  const cut = [];
  if (tests.size === 0) return { picked, cut };
  const found = [];
  const scripts = new Map();
  const scriptReason = (f) => {
    if (!scripts.has(f)) scripts.set(f, windowsReason(readFileSync(join(ROOT, f), "utf8")));
    return scripts.get(f);
  };
  /** `{ why, by }` of a test-folder module: its own text first, then the scripts it imports. */
  const reasons = (text, f) => {
    const own = windowsReason(text);
    if (own !== undefined) return { why: own, by: f };
    for (const m of text.matchAll(SPEC)) {
      const dep = m[1].startsWith(".") ? resolveSpec(ROOT, f, m[1]) : null;
      const why = dep?.startsWith("scripts/") ? scriptReason(dep) : undefined;
      if (why !== undefined) return { why, by: dep };
    }
    return undefined;
  };
  for (const { t, reached, direct } of scansViaHelpers(ROOT, files, reasons, (f) => tests.has(f))) {
    const hit = reached.map((f) => direct.get(f)).find((d) => d !== undefined);
    if (hit === undefined) continue;
    const why = `${hit.why}${hit.by === t ? "" : ` via ${hit.by}`}`;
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

/**
 * The read-only guards of the tree at `ROOT`, sorted by path: `[{ file, secs }]` (`secs` null when not recorded yet):
 * every `ALWAYS_GUARDS` file and the root tests that read the tree. A test with no recorded time that starts
 * processes or deletes files may be slow, and could use up the run's limit, so it waits for its time
 * (`untimed` keeps it: `new-guards.mjs` runs only the few a push brings).
 */
export function readOnlyGuards(ROOT, files, durations = readDurations(ROOT), { untimed = false } = {}) {
  const tests = files.filter((f) => f.startsWith("test/") || ALWAYS_GUARDS.includes(f));
  const out = [];
  for (const { t, source, reached, direct } of scansViaHelpers(ROOT, tests, (text, f) =>
    scannedTrees(text, f, files),
  )) {
    const trees = new Set(reached.flatMap((f) => [...direct.get(f)]));
    const always = ALWAYS_GUARDS.includes(t);
    if (!always && !readsTheTree(source, trees)) continue;
    if (!always && !untimed && durations[t] === undefined && windowsReason(source) !== undefined) continue;
    if (always || (durations[t] ?? 0) < GUARD_FILE_SECS) out.push({ file: t, secs: durations[t] ?? null });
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

/**
 * What one vitest run says: `{ failures, unloaded }`, or `{ why }` when it is no verdict. `raw` is the reporter's
 * JSON (null: none was written), `status` the exit code. A recorded failure is one whatever else went wrong; without
 * one, a file that never reported, an error outside every test or an unexplained exit code means "could not run".
 * Beside a failure, that reason is `doubt`: it still holds if a second run takes the failure back.
 */
export function verdictOf(raw, list, status) {
  if (raw === null) return { why: "vitest gave no result" };
  const { failures, unloaded, errors, seen } = raw;
  const lost = list.filter((f) => !seen.includes(f));
  let doubt;
  if (lost.length > 0) doubt = `no result for ${lost.join(", ")}`;
  else if (errors.length > 0) doubt = `an error outside every test: ${errors[0]}`;
  if (failures.length > 0) return { failures, unloaded, doubt };
  if (doubt !== undefined) return { why: doubt };
  if (status !== 0 && unloaded.length === 0) return { why: `vitest exited ${status} and named no failure` };
  return { failures, unloaded };
}

/** One vitest run of `list` at `root`, as {@link verdictOf} reads it. */
function vitestRun(root, list, forks) {
  // Vite loads a module only from the tree itself or the OS temp folder (`vitest.config.ts`, `server.fs.allow`),
  // and `root` may be another checkout than this script's: the reporter goes along in the temp folder.
  const dir = realpathSync.native(mkdtempSync(join(tmpdir(), "early-tests-")));
  const out = join(dir, "results.json");
  const reporter = join(dir, "reporter.mjs");
  try {
    copyFileSync(join(HERE, "early-tests", "reporter.mjs"), reporter);
    const r = spawnSync(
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
        // Its long name: the reporter gives each file relative to it (Windows' temp folder has a short one too).
        cwd: realpathSync.native(root),
        stdio: ["ignore", 2, 2],
        timeout: RUN_MS,
        env: { ...process.env, EARLY_TESTS_OUT: out, FC_SCALE: "0.25" },
      },
    );
    return verdictOf(existsSync(out) ? JSON.parse(readFileSync(out, "utf8")) : null, list, r.status);
  } catch (e) {
    return { why: `the run's result cannot be read: ${e.message}` };
  } finally {
    try {
      rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    } catch {} // a folder still in use is the system's to clear, and says nothing about the guards
  }
}

/**
 * Run `list` (default: every read-only guard) at `root`: `{ ran, failures, unloaded }`, and `why` when `ran` is 0.
 * `ran` counts the files that gave a verdict. A failure is `{ file, test, message, diff }`. A file that failed is
 * run once more alone, so a timeout on a busy machine is no verdict; one that could not load (a package the
 * installed `node_modules` lack) is listed apart, for CI to judge.
 */
export function runGuards(root, list, run = vitestRun) {
  const none = (why) => ({ ran: 0, failures: [], unloaded: [], why });
  const guards = list ?? readOnlyGuards(root, trackedFiles(root)).map((g) => g.file);
  if (guards.length === 0) return none("this tree has none");
  if (!existsSync(join(root, "node_modules", "vitest", "vitest.mjs")) && run === vitestRun)
    return none("vitest is not installed");
  const first = run(root, guards, 3);
  if (first.why !== undefined) return none(first.why);
  let { failures, unloaded } = first;
  if (failures.length > 0) {
    const again = run(root, [...new Set(failures.map((f) => f.file))], 1);
    // A second run that gives no verdict takes nothing back.
    if (again.why === undefined) {
      failures = again.failures;
      unloaded = [...unloaded, ...again.unloaded];
      if (failures.length === 0 && first.doubt !== undefined) return none(first.doubt);
    }
  }
  const ran = guards.length - new Set(unloaded.map((u) => u.file)).size;
  return { ran, failures, unloaded, ...(ran === 0 ? { why: "none could load" } : {}) };
}

// ---- what a failure points at, and whose it is --------------------------------------------------

const PATH_LINE = /((?:[\w@.-]+\/)*[\w@-][\w@.-]*\.[a-z]{2,5}):(\d+)\b/g;

/**
 * What one report holds at most. The text comes from PRs nobody has reviewed: a line is cut before a pattern reads
 * it (`PATH_LINE` is quadratic on a long word), and every hit costs a `git blame`.
 */
export const MAX_LINE_CHARS = 2_000;
export const MAX_HITS = 100;
export const MAX_FAILURES = 20;

// The two repository paths that test/no-control-bytes.test.ts reports together, even for directories.
const CASE_CLASH = ": differs only by case from ";

/** The received side of a failure: the diff's `+` lines, or its message when it has no diff. */
export const receivedLines = ({ diff, message }) => {
  const plus = String(diff ?? "")
    .split("\n")
    .filter((l) => l.startsWith("+") && l !== "+ Received")
    .map((l) => l.slice(1));
  const lines = plus.length > 0 ? plus : String(message ?? "").split("\n");
  // A line of brackets alone is the list's own, not an entry of it.
  return lines.map((l) => l.slice(0, MAX_LINE_CHARS).trim()).filter((l) => !/^[[\]{},]*$/.test(l));
};

/** A path as a guard prints it (`analyze/x.ts`, scanned from `src/`) as a tracked one, or undefined. */
function trackedPath(said, files) {
  if (said.endsWith("/")) return files.some((f) => f.startsWith(said)) ? said : undefined;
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
 * What a failure says, `{ hits, more }`: every line of its received side as `{ text, path?, line?, clash? }`, one per
 * `file:line` it holds, else both sides of a case clash, the one tracked file it names or the text alone.
 * When none has a line number, the lines of the files the guard names that hold a string of it (a step's
 * or a job's name) follow. `more` counts what `MAX_HITS` left out. `read(path)` gives a tracked file's text.
 */
export function hitsOf(failure, files, read) {
  const received = receivedLines(failure);
  const hits = [];
  let more = 0;
  const add = (h) => {
    if (hits.some((o) => o.path === h.path && o.line === h.line && o.text === h.text)) return;
    if (hits.length < MAX_HITS) hits.push(h);
    else more++;
  };
  const known = new Map();
  const tracked = (said) => {
    if (!known.has(said)) known.set(said, trackedPath(said, files));
    return known.get(said);
  };
  for (const raw of received) {
    if (hits.length >= MAX_HITS) {
      more++;
      continue;
    }
    const text = raw.replace(/^"/, "").replace(/",?$/, "");
    const clash = text.indexOf(CASE_CLASH);
    if (clash > 0) {
      // Split on the guard's wording: either path can contain spaces or have no extension.
      for (const name of [text.slice(0, clash), text.slice(clash + CASE_CLASH.length)]) {
        const path = tracked(name);
        add(path === undefined ? { text } : { path, text, clash: true });
      }
      continue;
    }
    const before = hits.length;
    for (const m of text.matchAll(PATH_LINE)) {
      const path = tracked(m[1]);
      if (path !== undefined) add({ path, line: Number(m[2]), text: text.slice(m.index + m[0].length).trim() });
    }
    if (hits.length > before) continue;
    const said = text.split(/[\s"'`,()[\]]+/).map((w) => w.replace(/[:;.]+$/, ""));
    const path = said
      .filter((w) => /\.[a-z]{2,5}$/.test(w))
      .map(tracked)
      .find((p) => p !== undefined);
    add(path === undefined ? { text } : { path, text });
  }
  if (hits.some((h) => h.line !== undefined)) return { hits, more };
  // `"job: Step name": …` names a step: its parts are looked up in what the guard reads.
  const needles = new Set();
  for (const text of received.slice(0, MAX_HITS))
    for (const m of text.matchAll(/"([^"]+)"/g))
      for (const part of m[1].split(": ")) if (part.length >= 8 && needles.size < MAX_HITS) needles.add(part);
  const lines = filesNamed(read(failure.file), files).map((path) => [path, read(path).split("\n")]);
  for (const needle of needles)
    for (const [path, texts] of lines)
      texts.forEach((l, i) => {
        if (l.includes(`name: ${needle}`)) add({ path, line: i + 1, text: needle });
      });
  return { hits, more };
}

/**
 * Who brought a commit, for `git(...args)` at a merged tip: `main` for one the base holds, the member (`{ number,
 * pinned }`) whose head holds it, or `the merge itself`. A PR stacked on another holds the other's commits too:
 * of several, it is the one whose head the others contain.
 */
export function ownerOf(git, commit, { base, members }) {
  const holds = (tip, c = commit) => {
    try {
      git("merge-base", "--is-ancestor", c, tip);
      return true;
    } catch {
      return false;
    }
  };
  if (holds(base)) return "main";
  const held = members.filter((k) => holds(k.pinned));
  const first = held.find((k) => held.every((o) => o === k || holds(o.pinned, k.pinned))) ?? held[0];
  return first ? `#${first.number}` : "the merge itself";
}

/**
 * Failed guards at the merged tip checked out at `root`, each as `{ lines, mains }`: its report, every hit with its
 * owner, and whether it is `main`'s alone (the guard and every line it names).
 */
export function guardFindings(root, failures, { base, members }) {
  const git = (...args) =>
    execFileSync("git", args, {
      cwd: root,
      encoding: "utf8",
      maxBuffer: 1 << 28,
      stdio: ["ignore", "pipe", "ignore"],
    }).trimEnd();
  const memo = (f) => {
    const seen = new Map();
    return (key) => {
      if (!seen.has(key)) seen.set(key, f(key));
      return seen.get(key);
    };
  };
  const files = trackedFiles(root);
  const read = memo((f) => readFileSync(join(root, f), "utf8"));
  const owner = memo((commit) => ownerOf(git, commit, { base, members }));
  const lineOwner = ({ path, line }) => {
    try {
      return owner(
        git("blame", "-l", "-s", "-L", `${line},${line}`, "HEAD", "--", path).split(/\s/)[0].replace(/^\^/, ""),
      );
    } catch {
      return "unknown";
    }
  };
  /** Who changed a file since the base; nobody for one that is `main`'s. */
  const changers = memo((path) => {
    const commits = git("log", "--no-merges", "--format=%H", `${base}..HEAD`, "--", path).split("\n").filter(Boolean);
    return [...new Set(commits.map(owner))];
  });
  // A clash is about an exact name, including a directory entry (-t). Editing a file under that
  // directory cannot introduce the spelling. Read each tree and its ancestry at most once per scan.
  const names = memo((tip) => new Set(git("ls-tree", "-r", "-t", "-z", "--name-only", tip).split("\0")));
  const commits = memo((tip) => new Set(git("rev-list", `${base}..${tip}`).split("\n")));
  const introducers = memo((path) => {
    const name = path.replace(/\/$/, "");
    if (names(base).has(name)) return [];
    const added = members.filter((m) => names(m.pinned).has(name));
    // Independent PRs can both add the name. A stacked PR inherits it from an earlier member.
    const first = added.filter((m) => !added.some((p) => p.pinned !== m.pinned && commits(m.pinned).has(p.pinned)));
    return first.length > 0 ? first.map((m) => `#${m.number}`) : ["the merge itself"];
  });
  return failures.map((f) => {
    const guard = changers(f.file);
    const lines = [
      `${f.file} > ${f.test} (this guard: ${guard.length > 0 ? `changed by ${guard.join(", ")}` : "main's"})`,
    ];
    const { hits, more } = hitsOf(f, files, read);
    const owners = [];
    for (const { path, line, text, clash } of hits) {
      if (path === undefined) {
        lines.push(`  ${text}`);
        owners.push("unknown");
        continue;
      }
      const by = line !== undefined ? [lineOwner({ path, line })] : clash ? introducers(path) : changers(path);
      const who = by.length > 0 ? by.join(", ") : "main";
      owners.push(who);
      lines.push(`  ${who}  ${path}${line === undefined ? "" : `:${line}`}  ${text}`.trimEnd());
    }
    if (more > 0) lines.push(`  … and ${more} more`);
    if (!hits.some((h) => h.path !== undefined))
      for (const path of filesNamed(read(f.file), files)) {
        const by = changers(path);
        if (by.length > 0) lines.push(`  it reads ${path}, changed by ${by.join(", ")}`);
      }
    const mains = guard.length === 0 && more === 0 && owners.length > 0 && owners.every((o) => o === "main");
    return { lines, mains };
  });
}

/** The report of failed guards, as lines; `MAX_FAILURES` of them at most. */
export function guardReport(root, failures, tip) {
  const more = failures.length - MAX_FAILURES;
  return [
    ...guardFindings(root, failures.slice(0, MAX_FAILURES), tip).flatMap((f) => f.lines),
    ...(more > 0 ? [`… and ${more} more failed guard tests`] : []),
  ];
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
