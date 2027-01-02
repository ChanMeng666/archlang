/**
 * What `check:quick` (`scripts/check-quick.mjs`) selects, as pure functions of the changed paths and
 * the tracked files: the always-run guards, the directory-scanning guards, the source-tree scanners, the tests of how `src/` is put together, the tests named after a
 * changed module, the text guards, the tests a rule wakes (`WAKE_RULES`), the corpus pins and the 3D package's pins, and `planTests`,
 * which orders them under their caps; and `driftWanted`, `missingBuild`, `unseenFiles`, `wrongTools` and `linkedModules` for the
 * checks before any test. No npm dependencies. Besides the files it is
 * handed it reads `test/.durations.json`, the root `package.json` (`missingBuild`), the lockfile (`wrongTools`, `linkedModules`) and the generated-artifact JSON
 * through `.claude/hooks/local-gate.mjs` (`generatedArtifacts`: the table is TypeScript, which plain Node cannot
 * import). `test/gate-select.test.ts` pins it.
 */
import { createHash } from "node:crypto";
import { existsSync, lstatSync, readFileSync, realpathSync, statSync } from "node:fs";
import { dirname, join, posix } from "node:path";
import { generatedArtifacts as hookArtifacts } from "../.claude/hooks/local-gate.mjs";
import { core3dModules, importClosure } from "./import-closure.mjs";
import { CODE, isTest, QUOTED, selectionInputs, SPEC, TEST_DIRS } from "./nearest-tests.mjs";

// gen:all does not refresh the 3D assets. Their manifest hashes source text
// (comments included) and each import relative to its plan's directory.
export function assetNote(ROOT, touched) {
  const name = "docs-site/public/3d/manifest.json";
  const manifest = join(ROOT, name);
  if (!touched.some((f) => f === name || f.startsWith("examples/")) || !existsSync(manifest)) return;
  let rows;
  try {
    rows = JSON.parse(readFileSync(manifest, "utf8")).assets;
  } catch {
    throw new Error(`Resolve errors or conflict markers in ${name} before checking 3D asset sources.`);
  }
  if (!Array.isArray(rows)) throw new Error(`Restore the assets array in ${name}.`);
  const paths = new Set(touched);
  const stale = new Set();
  const check = (file, expected) => {
    if (!paths.has(file)) return;
    const path = join(ROOT, file);
    if (!existsSync(path) || createHash("sha256").update(readFileSync(path, "utf8")).digest("hex") !== expected)
      stale.add(file);
  };
  for (const { source } of rows) {
    if (source.external) continue;
    check(source.path, source.sha256);
    for (const dep of source.imports ?? []) check(posix.join(posix.dirname(source.path), dep.path), dep.sha256);
  }
  if (stale.size) return `3D asset sources changed (${[...stale].join(", ")}). Run npm run gen:3d-assets.`;
}

// ---- the always-run guards --------------------------------------------------------------------
/**
 * Whole-tree guards that run for ANY change. Other rules reach some of them on some inputs:
 * `namedTests` finds context-size for src/context-size.ts but misses the pages whose size claims it
 * checks. A source-tree scanner can also read workspaces and READMEs outside TREE_ROOTS.
 * `budgetMisses` reports the list once its recorded seconds pass `ALWAYS_MAX_SECS`.
 */
export const ALWAYS_GUARDS = [
  "test/agent-text-hygiene.test.ts",
  "test/context-size.test.ts",
  "test/no-duplicate-helpers.test.ts",
  "test/workspace-seams.test.ts",
  "packages/archlang-3d/test/package-meta.test.ts",
];
export const ALWAYS_MAX_SECS = 10;

/** A tracked but unstaged deletion still appears in ls-files. Require the file itself too. */
export function alwaysGuards(files, ROOT = process.cwd()) {
  const missing = ALWAYS_GUARDS.filter(
    (f) => !files.includes(f) || !statSync(join(ROOT, f), { throwIfNoEntry: false })?.isFile(),
  );
  if (missing.length > 0) throw new Error(`missing ALWAYS_GUARDS: ${missing.join(", ")}`);
  return ALWAYS_GUARDS.map((file) => ({ file, why: "runs for every change" }));
}

// ---- the directory-scanning guards -----------------------------------------------------------
// A folder whose files a suite LISTS rather than names. `touches` says which changed path wakes them.
export const SCANNED_DIRS = [
  { dir: "examples", why: "an examples/ change", touches: (f) => f.startsWith("examples/") },
  { dir: "docs", why: "a docs/**/*.md change", touches: (f) => f.startsWith("docs/") && f.endsWith(".md") },
];
const LISTS_A_DIR = /\b(?:readdirSync|readdir|opendirSync|globSync)\s*\(/;
/** A test that pins what it reads (a snapshot, a digest, a baseline or a `tables/` row) moves on ANY edit. */
const PINS = /toMatch(?:Inline|File)?Snapshot\(|createHash\(|\bdigest|baseline|\btables\//i;

/** The scanned folders a module's text lists: a directory call plus a quoted folder literal for it. */
export function listedDirs(text, scanned = SCANNED_DIRS) {
  const dirs = new Set();
  if (!LISTS_A_DIR.test(text)) return dirs;
  for (const m of text.matchAll(QUOTED)) {
    const segs = m[1]
      .replace(/^(?:\.\.?\/)+/, "")
      .replace(/\/$/, "")
      .split("/");
    // A folder (`"examples"`, `"../examples"`, `"docs/agents"`), never a file (`"examples/studio.arch"`).
    if (scanned.some((s) => s.dir === segs[0]) && !segs[segs.length - 1].includes(".")) dirs.add(segs[0]);
  }
  return dirs;
}

/** A test (each that `wanted` keeps) and the test-folder helpers it imports, breadth first. Scan each source once per pass. */
export function* scansViaHelpers(ROOT, files, scan, wanted = () => true, inputs = selectionInputs(ROOT)) {
  const modules = files.filter((f) => TEST_DIRS.test(f) && CODE.test(f) && inputs.exists(f));
  const direct = new Map(modules.map((f) => [f, scan(inputs.text(f), f)]));
  for (const t of modules.filter((f) => isTest(f) && wanted(f, inputs.text(f)))) {
    // Breadth-first over the helpers it imports; a test file is never a helper.
    const reached = new Set([t]);
    let frontier = [t];
    while (frontier.length > 0) {
      const next = [];
      for (const f of frontier) {
        for (const dep of inputs.helpers(f)) {
          if (direct.has(dep) && !reached.has(dep)) {
            reached.add(dep);
            next.push(dep);
          }
        }
      }
      frontier = next;
    }
    yield { t, source: inputs.text(t), reached: [...reached], direct };
  }
}

/**
 * The tests that list one of `dirs`, themselves or through a test-folder helper they import
 * (transitively): a test file whose source calls `readdirSync(`/`readdir(`/`opendirSync(`/`globSync(`
 * and quotes the folder. Ordered: tests that pin what they read first, then by the duration CI
 * recorded (`test/.durations.json`, cheapest first, so the cap buys the most guards), then by name.
 * Each is `{ file, why }`. `files` is the tracked and untracked file list.
 */
export function scanningGuards(
  ROOT,
  dirs,
  files,
  scanned = SCANNED_DIRS,
  durations = readDurations(ROOT),
  inputs = selectionInputs(ROOT),
) {
  const guards = [];
  for (const { t, source, reached, direct } of scansViaHelpers(
    ROOT,
    files,
    (text) => listedDirs(text, scanned),
    undefined,
    inputs,
  )) {
    const hit = reached.find((f) => dirs.some((d) => direct.get(f).has(d)));
    if (!hit) continue;
    const listed = dirs.filter((d) => reached.some((f) => direct.get(f).has(d)));
    const pins = PINS.test(source);
    const why = `lists ${listed.map((d) => `${d}/`).join(" and ")}${hit === t ? "" : ` via ${hit}`}${pins ? ", pins its output" : ""}`;
    guards.push({ file: t, why, pins, secs: durations[t] ?? Number.POSITIVE_INFINITY });
  }
  return guards.sort((a, b) => Number(b.pins) - Number(a.pins) || a.secs - b.secs || (a.file < b.file ? -1 : 1));
}

// ---- the source-tree scanners ----------------------------------------------------------------
// A guard that lists a SOURCE folder (`TREE_ROOTS`) and asserts over every
// file it finds: no CLI spawn, no escaper chain, the provenance walk. No import reaches it from the file that
// broke it, and a folder this wide cannot join `SCANNED_DIRS` (a test that lists `test/fixtures` is not one).
// They run beyond the `--max` cap. Sub-second scanners cost no seconds, but still compete for
// one of TREE_MAX_FILES slots. The table includes import and collect time (test/durations-reporter.ts).
// BUDGET_PICKS below records the guards the seconds budget protects across table refreshes.
export const TREE_ROOTS = ["src", "scripts", "eval", "test", "packages", ".claude", "playground", "editors"];
/** Roots added after the caps were set (RM9.573). Rank them last within each group. */
const LATE_ROOTS = ["playground", "editors"];
/** Roots a scanner may list by a folder below them (`playground/test`): it wakes for a change in that folder. */
const BY_SUBFOLDER = ["src", "packages", ...LATE_ROOTS];
export const TREE_MAX_FILES = 36;
export const TREE_FREE_SECS = 1;
export const TREE_MAX_SECS = 55;
/** The recorded seconds assumed for a scanner the duration record does not list yet (a source scan is cheap). */
export const UNKNOWN_SCAN_SECS = 0.5;
const LISTS_A_TREE = /\b(?:readdirSync|readdir|opendirSync|globSync|walkFiles)\s*\(|ls-files/;
const READS_FILES = /\breadFileSync\s*\(/;

/** Whether `f` is a change a scanner of the `root` tree can see (code; any file under `.claude/`). */
export const touchesTree = (root, f) => f.startsWith(`${root}/`) && (CODE.test(f) || root === ".claude");

// A directory call, a recursive walk, or a path bound for one. A joined path has to end
// at a directory. "src" in join(ROOT, "playground", "src") is not the repository's src/.
const DIR_ARG =
  /(?<!["'`])\b(?:readdirSync|readdir|opendirSync|globSync|walk|codesInSource)\s*\(\s*(?:["']([^"'\s]+)["']|([\w$]+)\s*(?=[,)]))/g;
const DIR_CONST = /\bconst\s+([\w$]+)\s*=\s*["']([^"'\s]+)["'][ \t]*(?=;|$)/gm;
// With no filter, test/helpers/corpus.ts walks plans, even under test/ or eval/.
const FILTERED_WALK = /\bwalkFiles\s*\(\s*["']([^"'\s]+)["']\s*,/g;
const PACKAGE_LIST = /\.\.\.readdirSync\(\s*(?:join|resolve)\(\s*\w+\s*,\s*["']packages["']\s*\)/;
const DIR_PATH =
  /\b(?:join|resolve|resolvePath)\(\s*(?:(?:[\w.]+|fileURLToPath\(new URL\([^()]*\)\))\s*,\s*)?(?:["']\.\.?["']\s*,\s*)*["']([^"'\s]+)["'](?:\s*,\s*["']([\w-]+)["'])?\s*\)/g;

// Keep inferred listings separate so they can use spare slots without displacing direct scans.
function treeListings(text, changed) {
  const roots = new Set();
  const inferred = new Set();
  if (!LISTS_A_TREE.test(text)) return { roots, inferred };
  const code = text
    .split("\n")
    .filter((line) => !COMMENT_LINE.test(line))
    .join("\n");
  const addDir = (dir, into = roots) => {
    const path = dir.replace(/^(?:\.\.?\/)+/, "").replace(/\/$/, "");
    if (TREE_ROOTS.includes(path)) into.add(path);
    else if (!path.includes(".")) {
      const root = path.split("/")[0];
      if (BY_SUBFOLDER.includes(root) && changed.some((f) => touchesTree(path, f))) into.add(root);
    }
  };
  for (const m of code.matchAll(FILTERED_WALK)) addDir(m[1], inferred);
  if (LISTS_A_DIR.test(code)) {
    // An unrelated label or a file read can also name a source directory.
    // Only follow constants used as the whole first argument of a listing.
    const names = new Set();
    for (const m of code.matchAll(DIR_ARG)) {
      if (m[1]) addDir(m[1]);
      else names.add(m[2]);
    }
    if (names.size) {
      for (const m of code.matchAll(DIR_CONST)) if (names.has(m[1])) addDir(m[2], inferred);
    }
    for (const m of code.matchAll(DIR_PATH)) addDir(m[2] ? `${m[1]}/${m[2]}` : m[1]);
    // Walkers that enumerate root and workspace tests from a directory array.
    for (const list of code.matchAll(/\b(\w+)\s*=\s*\[([^[\]]*)\]/g)) {
      const named = list[1].endsWith("ROOTS");
      if (!named && !PACKAGE_LIST.test(list[2])) continue;
      for (const m of list[2].matchAll(QUOTED)) addDir(m[1], named ? roots : inferred);
    }
  }
  if (/["']ls-files["']/.test(code)) {
    // Literal directory arguments, glob pathspecs and anchored filters like /^(?:src|eval)\//.
    for (const list of code.matchAll(/\[\s*["']ls-files["']([^[\]]*)\]/g))
      for (const m of list[1].matchAll(QUOTED)) addDir(m[1]);
    for (const m of code.matchAll(/["'](?::\(glob\))?([.\w-]+)\/[^"'\s]*\*/g))
      if (TREE_ROOTS.includes(m[1])) roots.add(m[1]);
    for (const m of code.matchAll(/(?:\^|\(\?:|\|)(\\?\.?\w+)(?=\||\)?\\\/)/g)) {
      const root = m[1].replaceAll("\\", "");
      if (TREE_ROOTS.includes(root)) roots.add(root);
    }
    if (code.includes("*.test.ts")) roots.add("test");
    if (/["']\*\.ts["']|\bCODE_EXTS\.has\(/.test(code)) for (const root of TREE_ROOTS) roots.add(root);
  }
  return { roots, inferred };
}

/** A walk below a `BY_SUBFOLDER` root only sees changes in that subtree. */
export function listedTrees(text, changed = []) {
  const { roots, inferred } = treeListings(text, changed);
  return new Set([...roots, ...inferred]);
}

/** A test that imports the core (`../src/...`): it runs the compiler over what it reads. */
const IMPORTS_CORE = /from\s+["'](?:\.\.\/)+src\//;

/**
 * Whether a test is a source-tree scanner, and the roots it scans. It lives in the repo's own `test/` folder
 * (a workspace test's `src` is the workspace's), enumerates a source root (`listedTrees`), reads the files it
 * finds as text, and does not run the compiler over a corpus: a test that lists `examples/` or `docs/` AND
 * imports the core is a corpus test, which `scanningGuards` and `corpusPins` select.
 */
function sourceScan(text, file, changed, reads = READS_FILES) {
  if (!file.startsWith("test/") || !reads.test(text)) return;
  const scan = treeListings(text, changed);
  if (scan.roots.size === 0 && scan.inferred.size === 0) return;
  if (IMPORTS_CORE.test(text) && listedDirs(text).size > 0) return;
  return scan;
}

export function scannedTrees(text, file = "test/x.test.ts", changed = []) {
  const scan = sourceScan(text, file, changed);
  return scan ? new Set([...scan.roots, ...scan.inferred]) : new Set();
}

/** The head of `ordered` that fits `maxFiles` files and `maxSecs` seconds (a file that would overspend ends the list). */
function capByCost(ordered, maxFiles, maxSecs) {
  const out = [];
  let spent = 0;
  for (const g of ordered) {
    if (out.length >= maxFiles || spent + g.secs > maxSecs) break;
    spent += g.secs;
    out.push(g);
  }
  return out;
}

// Discovery depends on the paths, never their prices. A table refresh can try all scales on one scan.
function treeCandidates(ROOT, changed, files, inputs, reads) {
  const woken = TREE_ROOTS.filter((r) => changed.some((f) => touchesTree(r, f)));
  if (woken.length === 0) return [];
  const found = [];
  const tests = files.filter((f) => f.startsWith("test/") && !ALWAYS_GUARDS.includes(f));
  const scan = (text, file) => sourceScan(text, file, changed, reads);
  for (const { t, reached, direct } of scansViaHelpers(ROOT, tests, scan, undefined, inputs)) {
    const scanned = new Set();
    const inferred = new Set();
    for (const f of reached) {
      const hit = direct.get(f);
      if (!hit) continue;
      for (const r of hit.roots) scanned.add(r);
      for (const r of hit.inferred) inferred.add(r);
    }
    const primary = [...scanned].filter((r) => woken.includes(r));
    const roots = [...primary];
    for (const r of inferred) if (woken.includes(r) && !scanned.has(r)) roots.push(r);
    if (roots.length > 0) {
      // An additional match must not change the rank of a scan already selected directly.
      const breadth = primary.length ? scanned : inferred;
      found.push({
        file: t,
        roots,
        breadth: [...breadth].filter((r) => !LATE_ROOTS.includes(r)).length,
        late: (primary.length ? primary : roots).every((r) => LATE_ROOTS.includes(r)),
        inferred: primary.length === 0,
        why: `scans ${roots.map((r) => `${r}/`).join(" and ")}`,
      });
    }
  }
  return found;
}

function pickScanners(candidates, maxFiles, maxSecs, durations) {
  const found = candidates.map((g) => ({ ...g, secs: durations[g.file] ?? UNKNOWN_SCAN_SECS }));
  found.sort(
    (a, b) =>
      Number(a.inferred) - Number(b.inferred) ||
      Number(a.late) - Number(b.late) ||
      a.breadth - b.breadth ||
      a.secs - b.secs ||
      (a.file < b.file ? -1 : 1),
  );
  // A calibrated scanner keeps its file priority on both sides of the free threshold.
  // A stable sort preserves the tree rank for ties and for all uncalibrated scanners.
  const charge = (g) => (g.secs < TREE_FREE_SECS ? 0 : g.secs);
  const priority = (g) => (CALIBRATED_SCANNERS.has(g.file) ? charge(g) : Number.MAX_VALUE);
  const order = [...found].sort((a, b) => priority(a) - priority(b));
  const taken = new Set();
  let spent = 0;
  for (const g of order) {
    if (taken.size >= maxFiles) break;
    // Only a prefix of the paid scans can run. Backfilling a cheaper paid scan when a
    // dearer one stops fitting can bring it back as prices rise. Free scans still fit.
    const cost = charge(g);
    spent += cost;
    if (cost > 0 && spent > maxSecs) continue;
    taken.add(g);
  }
  return found.filter((g) => taken.has(g));
}

/**
 * The scanners woken by changed code. A scan reached only by inference comes after direct
 * matches. Within each group rank by late roots last, then fewest trees, seconds, name.
 * Missing prices use UNKNOWN_SCAN_SECS. Allocate slots to calibrated scans first by
 * charged cost, then to the rest in rank order. The paid prefix must fit maxSecs. Free scans
 * still compete for a slot, including slots released when a paid scan goes over budget.
 */
export function treeGuards(
  ROOT,
  changed,
  files,
  maxFiles = TREE_MAX_FILES,
  maxSecs = TREE_MAX_SECS,
  durations = readDurations(ROOT),
  inputs,
) {
  return pickScanners(treeCandidates(ROOT, changed, files, inputs), maxFiles, maxSecs, durations);
}

// ---- the tests of how src/ is put together (TR59) ---------------------------------------------
// They read the source itself: which module imports which, what each file says, what a type holds. A change
// to any module can redden one, and no import leads to it, so no other rule is sure to run it or to name it.
// On 2027-01-02 a merge passed here while `import-closure` was red: it reads files through `selectionInputs`,
// which `READS_FILES` does not know, so `treeGuards` never offered it.
/** The most recorded seconds of a test `structureTests` always runs. A dearer one is left to the other rules. */
export const STRUCTURE_SECS = 8;
const READS_SOURCES = /\b(?:readFileSync|selectionInputs)\s*\(/;
/** A module-boundary test: it walks the import graph from an entry and forbids a module on the way. */
const WALKS_IMPORTS = /from\s+["'][./\w-]*\/helpers\/import-walk\.js["']/;
const TS_PROGRAM = /\bcreateProgram\s*\(/;
/** A walk of its own: it parses source files, looks for their import statements, and names a path in `src/`. */
const OWN_WALK = [READS_FILES, /\bcreateSourceFile\s*\(/, /\bisImportDeclaration\s*\(/, /["']src(?:\/[^"']*)?["']/];

/** What the table says, held price or not: `chargedTable` hides the time of a `HELD_PRICES` file. */
function recordedSecs(file, durations) {
  const held = HELD_PRICES[file];
  return held && durations[file] === held.charge ? held.table : (durations[file] ?? UNKNOWN_SCAN_SECS);
}

/**
 * The tests of the repository's own `test/` that read how `src/` is put together, for a change to code under `src/`
 * (`changed`, deletions included). Found by what the test does, never by a list: it scans `src/` or a changed folder
 * below it (as `treeGuards` finds them, and through `selectionInputs` too), walks its imports
 * (`test/helpers/import-walk.ts`, or its own reading of the import statements), or asks the TypeScript checker. All that
 * cost at most `maxSecs` each run, outside every slot and budget; one the table does not list runs as well. `planTests`
 * names a dearer one that no rule runs (`unrunStructure`). Each is `{ file, why, secs }`.
 */
export function structureTests(
  ROOT,
  changed,
  files,
  durations = readDurations(ROOT),
  inputs = selectionInputs(ROOT),
  maxSecs = STRUCTURE_SECS,
) {
  const src = changed.filter((f) => touchesTree("src", f));
  if (src.length === 0) return [];
  const found = new Map(treeCandidates(ROOT, src, files, inputs, READS_SOURCES).map((g) => [g.file, g.why]));
  for (const f of files) {
    if (!f.startsWith("test/") || !isTest(f) || ALWAYS_GUARDS.includes(f) || found.has(f) || !inputs.exists(f))
      continue;
    const text = inputs.text(f);
    if (WALKS_IMPORTS.test(text) || OWN_WALK.every((sign) => sign.test(text)))
      found.set(f, "walks the import graph of src/");
    else if (TS_PROGRAM.test(text)) found.set(f, "asks the TypeScript checker about the sources");
  }
  return [...found]
    .map(([file, why]) => ({ file, why, secs: recordedSecs(file, durations) }))
    .filter((g) => g.secs <= maxSecs);
}

// ---- tests named after a changed module ------------------------------------------------------
const GENERIC_STEMS = new Set(["index", "types", "util", "utils", "helpers", "main", "constants", "common", "shared"]);
/** A stem shared by more tests than this names a family, not a module. */
const NAMED_MAX = 6;
export const NAMED_MAX_FILES = 5;
/**
 * Covers, times 1.3, the costliest picks the test-time table's 10 s used to make for any `src/` module, now
 * that the table counts collect time (`clause-order-byte-identity`, 36.1 s; `test/gate-select.test.ts`).
 */
export const NAMED_MAX_SECS = 50;

/** The median of the recorded seconds (what a test the record does not list yet is costed at). */
export function medianSecs(durations) {
  const v = Object.values(durations)
    .filter((n) => typeof n === "number")
    .sort((a, b) => a - b);
  return v.length === 0 ? 0 : v[Math.floor(v.length / 2)];
}

/**
 * The tests named after a changed code file: `src/lint/rules/room-contents.ts` -> `test/lint-room-contents.test.ts`
 * (the stem is a whole hyphen-delimited run of the test's name). A stem under 6 characters, a generic one,
 * or one that names more than `NAMED_MAX` tests (`lint`) is skipped. Of those, the cheapest by recorded
 * seconds (a test the record does not list is costed at the median) within `maxFiles` files and `maxSecs`
 * seconds. At equal cost prefer an exact stem in the changed module's own test tree (#2238).
 * Each is `{ file, why, secs }`.
 */
export function namedTests(changed, files, durations = {}, maxFiles = NAMED_MAX_FILES, maxSecs = NAMED_MAX_SECS) {
  const tests = files.filter(isTest);
  const median = medianSecs(durations);
  const exact = new Set();
  const found = [];
  for (const f of changed) {
    if (!CODE.test(f) || isTest(f)) continue;
    const stem = posix.basename(f).replace(/\.[^.]+$/, "");
    if (stem.length < 6 || GENERIC_STEMS.has(stem)) continue;
    const hits = tests.filter((t) => `-${posix.basename(t).replace(/\.test\.ts$/, "")}-`.includes(`-${stem}-`));
    if (hits.length > NAMED_MAX) continue;
    const workspace = /^(?:packages\/[^/]+|playground|editors\/vscode)\//.exec(f)?.[0] ?? "";
    for (const t of hits) {
      if (t === `${workspace}test/${stem}.test.ts`) exact.add(t);
      if (!found.some((o) => o.file === t))
        found.push({ file: t, why: `named after ${f}`, secs: durations[t] ?? median });
    }
  }
  found.sort(
    (a, b) => a.secs - b.secs || Number(exact.has(b.file)) - Number(exact.has(a.file)) || (a.file < b.file ? -1 : 1),
  );
  return capByCost(found, maxFiles, maxSecs);
}

// ---- the text guards --------------------------------------------------------------------------
/**
 * Three guards that read catalogue, docs and allowlisted TEXT by a path the import graph never follows,
 * so the nearest-tests cut misses them and CI fails on them instead (#848). Each has its own inputs.
 */
export const OPAQUE_GUARD = "test/opaque-literal-guard.test.ts";
export const DOCS_FLAGS = "test/docs-flags.test.ts";
export const FIX_TEXTS = "test/lint-fix-texts.test.ts";
export const TEXT_GUARDS = [OPAQUE_GUARD, DOCS_FLAGS, FIX_TEXTS];

/**
 * Every path a `.gitleaksignore` fingerprint (`<commit>:<path>:<ruleID>:<line>`) names, deduplicated and
 * sorted, as written. The one parser: `test/opaque-literal-guard.test.ts` reads its guarded set with it.
 */
export function fingerprintPaths(text) {
  return [
    ...new Set(
      text
        .split("\n")
        .map((l) => l.trim())
        .filter((l) => l && !l.startsWith("#"))
        .map((l) => l.split(":")[1] ?? ""),
    ),
  ]
    .filter(Boolean)
    .sort();
}

/** The paths `.gitleaksignore` names, with `/` separators; empty when the file cannot be read. */
export function gitleaksExcluded(ROOT, inputs = selectionInputs(ROOT)) {
  let text = "";
  try {
    text = inputs.text(".gitleaksignore");
  } catch {
    return new Set();
  }
  return new Set(fingerprintPaths(text).map((p) => p.replace(/\\/g, "/")));
}

/**
 * The files `test/docs-flags.test.ts` reads, read out of its text (never retyped): every quoted literal
 * that is a tracked file or one of `gone` (a page deleted or renamed away, which the test may still name),
 * and each `skills/<name>/SKILL.md` when it lists `skills`.
 */
export function docsFlagsReads(ROOT, files, gone = [], inputs = selectionInputs(ROOT)) {
  let text = "";
  try {
    text = inputs.text(DOCS_FLAGS);
  } catch {
    return new Set();
  }
  const known = new Set([...files, ...gone]);
  const read = new Set([...text.matchAll(/"([^"\n]+)"/g)].map((m) => m[1]).filter((l) => known.has(l)));
  if (/readdirSync\(\s*"skills"\s*\)/.test(text)) {
    for (const f of known) if (/^skills\/[^/]+\/SKILL\.md$/.test(f)) read.add(f);
  }
  return read;
}

/**
 * The files a guard imports directly by a relative specifier (`../src/manifest.js` -> `src/manifest.ts`),
 * read out of its text. The import graph ranks a guard by distance, so the capped list can cut it even
 * for a change to the very module it imports (#867). Empty when the guard cannot be read.
 */
export function guardImports(ROOT, guard, gone = null, inputs = selectionInputs(ROOT)) {
  let specs;
  try {
    specs = inputs.specs(guard);
  } catch {
    return new Set();
  }
  const out = new Set();
  for (const spec of specs) {
    const dep = inputs.resolve(guard, spec, gone);
    if (dep && !isTest(dep)) out.add(dep);
  }
  return out;
}

/** The error catalogue: its index, its fix texts and every entry module. */
export const isErrorCatalogue = (f) =>
  f === "src/error-catalog.ts" ||
  f === "src/error-catalog-fixes.ts" ||
  f === "src/error-catalog-fixes-intent.ts" ||
  f.startsWith("src/error-catalog/");

/** A property that carries diagnostic text: `message:`, `fix:`, `hint:` or `hints:` (optional ones too). */
const TEXT_PROP = /(?:^|[\s{,(])(message|fix|hint|hints)\??\s*:/m;
/** A comment line (`//`, `/*`, or a doc comment's ` * ` line): prose, never a property. */
const COMMENT_LINE = /^\s*(?:\/\/|\/\*|\*)/;

/** Every non-test module `guard` reaches through its imports, transitively (`guardImports` per step); memoised. */
export function guardClosure(ROOT, guard, gone = null, inputs = selectionInputs(ROOT)) {
  const hit = !gone && inputs.closures.get(guard);
  if (hit) return hit;
  const seen = new Set();
  const queue = [...guardImports(ROOT, guard, gone, inputs)];
  while (queue.length > 0) {
    const f = queue.pop();
    if (seen.has(f)) continue;
    seen.add(f);
    for (const dep of guardImports(ROOT, f, gone, inputs)) if (!seen.has(dep)) queue.push(dep);
  }
  if (!gone) inputs.closures.set(guard, seen);
  return seen;
}

/**
 * Why a changed module composes the fix and hint text `test/lint-fix-texts.test.ts` reads, read out of
 * its own source (never a list of paths), or `undefined`: a `message:`/`fix:`/`hint:`/`hints:` property
 * outside a comment line, or a leading doc comment that mentions "message" or "hint". Only `src/` code
 * inside the guard's transitive import closure (`guardClosure`); a deleted or unreadable module composes nothing.
 */
export function composesFixText(ROOT, f, inputs = selectionInputs(ROOT)) {
  if (!f.startsWith("src/") || !CODE.test(f)) return undefined;
  if (!guardClosure(ROOT, FIX_TEXTS, null, inputs).has(f)) return undefined;
  let text = "";
  try {
    text = inputs.text(f);
  } catch {
    return undefined;
  }
  const code = text
    .split("\n")
    .filter((line) => !COMMENT_LINE.test(line))
    .join("\n");
  const prop = TEXT_PROP.exec(code);
  if (prop) return `a module with a \`${prop[1]}:\` property`;
  const start = text.indexOf("/**");
  const end = start === -1 ? -1 : text.indexOf("*/", start);
  const head = end === -1 || text.slice(0, start).trim() !== "" ? "" : text.slice(start, end);
  if (/\b(message|hint)s?\b/i.test(head)) return "a module whose header names message text";
  return undefined;
}

/** The key file IndexNow serves at the domain root, which `opaque-literal-guard` matches to the test's key. */
export const isIndexNowKey = (f) => /^docs-site\/public\/[0-9a-f]{32}\.txt$/.test(f);

/**
 * Why a changed path `f` wakes `guard`, or `undefined`. `ctx` is `{ excluded, docs, imports?, root? }`: the
 * `.gitleaksignore` paths, the files `test/docs-flags.test.ts` reads, each guard's `guardImports`, and the
 * repo root `composesFixText` reads a changed module under.
 */
export function textGuardTrigger(guard, f, ctx) {
  if (guard === FIX_TEXTS) {
    if (isErrorCatalogue(f)) return "the error catalogue";
    if (f === "src/fix-producers.ts" || f === "src/lint-fix-producers.ts") return "the fix producers";
    const composes = ctx.root === undefined ? undefined : composesFixText(ctx.root, f, ctx.inputs);
    if (composes) return composes;
    // Its imports are the whole core (`src/index.ts`, `src/lint.ts`): not a trigger of their own.
    return undefined;
  }
  if (guard === OPAQUE_GUARD) {
    if (f === ".gitleaksignore") return "the gitleaks allowlist";
    if (f === ".gitleaks.toml") return "the gitleaks config";
    if (ctx.excluded.has(f)) return "a file .gitleaksignore names";
    if (isIndexNowKey(f)) return "the published IndexNow key";
    if (isErrorCatalogue(f)) return "the error catalogue";
  }
  if (guard === DOCS_FLAGS && ctx.docs.has(f)) return `a page ${DOCS_FLAGS} reads`;
  if (ctx.imports?.get(guard)?.has(f)) return `a module ${guard} imports`;
  return undefined;
}

/**
 * The text guards a change set wakes, each by its own inputs: `lint-fix-texts` by the error catalogue,
 * the fix producers and a module whose own source composes fix text (`composesFixText`); `opaque-literal-guard` by `.gitleaksignore`,
 * `.gitleaks.toml`, the files the former names, the published IndexNow key and the catalogue; `docs-flags` by the pages it reads,
 * a deleted or renamed-away one too (`gone`); those two also by a module they import directly. Each is
 * `{ file, why }`, the why naming the trigger.
 */
export function textGuards(ROOT, changed, files, gone = [], inputs = selectionInputs(ROOT)) {
  const ctx = {
    inputs,
    excluded: gitleaksExcluded(ROOT, inputs),
    docs: docsFlagsReads(ROOT, files, gone, inputs),
    imports: new Map(TEXT_GUARDS.map((g) => [g, guardImports(ROOT, g, null, inputs)])),
    root: ROOT,
  };
  const out = [];
  for (const guard of TEXT_GUARDS) {
    if (!files.includes(guard)) continue;
    for (const f of [...changed, ...gone]) {
      const why = textGuardTrigger(guard, f, ctx);
      if (why) {
        out.push({ file: guard, why: `${why} changed (${f})` });
        break;
      }
    }
  }
  return out;
}

// ---- tests a rule wakes ----------------------------------------------------------------------
/**
 * Changes that CI kept failing on after a green gate (RM9.512): the import graph ranks these tests too far
 * away, and no path or name leads to them. `tests` is a list or a pattern over the tracked test files.
 *   - The CLI contract, help, flag and spec-length tests all read the manifest through `src/index.ts`.
 *   - The catalogue's fix texts are part of `validate --json`, which `keep-byte-identity` hashes over every
 *     shipped plan, and `keep-digests` (a corpus pin already) over its own. A changed character in every fix
 *     text moved those two of the 94 digest files and no other. A lint rule's messages also move the narrower
 *     laws of its own subject, which only `digest:preview` lists. `lint-fix-texts` has its own rule.
 *   - A stair's reading (its facts, risers, headroom, shaft) is what the block-stair suites pin.
 *   - The caption and the drawing's title and description are pinned by hand, one of them in `playground/`
 *     (RM9.573): `digest:preview` sees none of the three.
 *   - Read off a text or a server's answer, each red on #2429 with a green gate (RM9.591): the root's values
 *     (one that `src/ast.ts` exports and `src/index.ts` does not list is declared and undefined), the error
 *     value's tags, and the bytes and the words of the MCP servers.
 *   - Red on #2428 with a green gate (RM9.591): the two that read each fix site off the text of `src/`
 *     (`fixable-codes` 40 s, `fix-coverage` 4 s), the one that lists `playground/e2e/` against the shards of
 *     `ci.yml` (0.1 s), and the hostile inputs over every `describe` fact (20 s).
 */
export const WAKE_RULES = [
  {
    why: "what an accessible drawing says",
    // The caption, the facts it is written from, and the two places that write it into the page.
    touches: (f) =>
      /^src\/(?:describe(?:\/[\w-]+)?|analyze\/net-area[\w-]*|scene-build|pipeline|text-safe|backends\/svg)\.ts$/.test(
        f,
      ),
    tests: ["test/accessible-svg.test.ts", "test/acc-metadata.test.ts", "playground/test/embed-caption.test.ts"],
  },
  {
    why: "the CLI manifest",
    touches: (f) => f === "src/manifest.ts",
    tests: [
      "test/cli-contract.test.ts",
      "test/cli-flag-matrix.test.ts",
      "test/cli-help.test.ts",
      "test/cli-manifest.test.ts",
      "test/llm-spec-drift.test.ts",
    ],
  },
  {
    why: "the one-page spec",
    touches: (f) => f === "spec.llm.md" || f === "scripts/gen-llm-spec.ts",
    tests: ["test/llm-spec-drift.test.ts"],
  },
  {
    why: "the catalogue's texts",
    touches: isErrorCatalogue,
    tests: ["test/visual.test.ts", "test/keep-byte-identity.test.ts"],
  },
  {
    why: "a decision record",
    // Each is a page of the site by being there, through a module of `docs-site/`: no literal in the test names it.
    touches: (f) => /^docs\/adr\/[^/]+\.md$/.test(f),
    tests: ["test/docs-page-meta.test.ts"],
  },
  {
    why: "a lint rule",
    touches: (f) => f === "src/lint.ts" || (f.startsWith("src/lint/") && CODE.test(f)),
    tests: ["test/visual.test.ts"],
  },
  {
    why: "where a finding gets its fix",
    touches: (f) => f === "src/lint.ts" || (f.startsWith("src/lint/rules/") && CODE.test(f)),
    tests: ["test/fix-coverage.test.ts", "test/fixable-codes.test.ts"],
  },
  {
    why: "a browser test file",
    touches: (f) => /^(?:playground|docs-site)\/e2e\/.+\.spec\.ts$/.test(f),
    tests: ["test/e2e-shards.test.ts"],
  },
  {
    why: "what a `describe` fact says",
    touches: (f) => /^src\/(?:describe|analyze)\//.test(f) && CODE.test(f),
    tests: ["test/hostile-inputs-facts.test.ts"],
  },
  {
    why: "a stair's reading",
    touches: (f) => f.startsWith("src/") && CODE.test(f) && /(?:^|[-/])(?:stairs?|headroom|shaft)(?:[-.]|$)/.test(f),
    tests: /^test\/block-stair[\w-]*\.test\.ts$/,
  },
  {
    why: "the package root's values",
    // It reads the root through a TypeScript program and is one import from every module, so no path or name ranks it.
    touches: (f) => f === "src/ast.ts" || f === "src/index.ts",
    tests: ["test/index-values.test.ts"],
  },
  {
    why: "where the error value comes from",
    // It reads each site's tag off the text of `src/`; every file with one is here (`test/gate-select.test.ts`).
    touches: (f) => /^src\/(?:ir(?:\/[\w-]+)?|expr|builtins|room-datums)\.ts$/.test(f),
    tests: ["test/error-value-law.test.ts"],
  },
  {
    why: "how large an impact reply can get",
    // Its budget is a number of characters over the whole reply: a new field of a finding or a row can pass it.
    touches: (f) => f === "src/impact.ts" || f === "src/diagnostic-element.ts",
    tests: ["test/impact-reply-size.test.ts"],
  },
  {
    why: "what the MCP servers say",
    touches: (f) => /^packages\/mcp(?:-worker)?\/src\//.test(f) || f === "packages/mcp/capabilities.md",
    tests: ["packages/mcp/test/tool-bytes.test.ts", "packages/mcp/test/capabilities.test.ts"],
  },
];

/** The tests `WAKE_RULES` names for a change set, each once, as `{ file, why }`; a test the tree lacks is left out. */
export function wokenTests(changed, files, rules = WAKE_RULES) {
  const out = [];
  for (const rule of rules) {
    const f = changed.find(rule.touches);
    if (f === undefined) continue;
    const hits = Array.isArray(rule.tests)
      ? rule.tests.filter((t) => files.includes(t))
      : files.filter((t) => rule.tests.test(t));
    for (const file of hits) if (!out.some((o) => o.file === file)) out.push({ file, why: `${rule.why} (${f})` });
  }
  return out;
}

// ---- published samples -----------------------------------------------------------------------
// Match the input a test reads, not its filename. A recipe's plan, imported parts and replay data
// belong together. Keep separate recipes independent even when both ship an example/plan.arch.
const SAMPLE_INPUTS = [
  { path: /^dataset\//, reads: /["'`][./]*dataset(?:\/|["'`])/ },
  { path: /^playground\/src\/samples\.ts$/, reads: /\/samples\.[jt]s["']/ },
  {
    path: /^(?:examples\/.+\.arch|playground\/src\/examples\.ts)$/,
    reads:
      /\b(?:readFileSync|URL|join|resolve)\([^()\n]*["'`][./]*examples(?:\/|["'`])|playground\/src\/examples\.ts|docs-site\/examples\.md/,
  },
  {
    path: /^(?:src\/cli\/(?:commands-meta|context-starter|templates)\.ts|scripts\/gen-llm-spec\.ts|spec\.llm\.md)$/,
    reads: /\bLEAD_EXAMPLE\b|\/context-starter\.js|["']starter["']/,
  },
  {
    path: /^(?:docs\/lessons\/.+\.arch|docs-site\/(?:[^/]+\.mjs|install\.md)|scripts\/repair-lesson\.ts)$/,
    reads: /["'][./]*docs-site\/|\/repair-lesson\.js/,
  },
];
const RECIPE = /^tools\/[^/]+\//;
const SAMPLE_CHECKS = ["src/lint.ts", "src/finish.ts", "src/repair.ts"];

/** Full-list expectations, including a strict CLI success, a recipe replay and a page's lint count.
 * A filtered assertion on a single warning code does not promise a clean plan. */
function expectsClean(text) {
  if (text.includes("/replay.mjs") && (text.includes("strict: true") || text.includes("expect(problems("))) return true;
  if (text.includes('"lint-clean", 0')) return true;
  if (!/\blint\s*\(|--strict/.test(text)) return false;
  const codes = /Set\(\s*lint\s*\(/.test(text);
  const results = new Set();
  // Assertions and their arguments often span lines. Keep a simple local binding to
  // the whole lint result, but never treat a filtered subset as the whole list.
  const statements = text.split(";");
  return statements.some((s, i) => {
    if (/["']validate["']/.test(s) && /["']--strict["']/.test(s))
      return /\.status\s*\)\s*\.toBe\(\s*(?:0|EXIT\.OK)\s*\)/.test(s + (statements[i + 1] ?? ""));
    const binding = /\b(?:const|let|var)\s+([\w$]+)\s*=/.exec(s);
    if (binding) results.delete(binding[1]);
    if (/\.filter\s*\(/.test(s)) return false;
    if (binding && /^\s*(?:\w+\.)?lint\s*\(/.test(s.slice(binding.index + binding[0].length))) results.add(binding[1]);
    if (!/\.to(?:(?:Strict)?Equal\(\s*\[\s*\]|(?:HaveLength|Be)\(\s*0)\s*(?:,\s*)?\)/.test(s)) return false;
    if (/\bexpect\s*\(\s*(?:\w+\.)?lint\s*\(/.test(s) || (codes && /\bexpect\s*\(\s*codes\s*\(/.test(s))) return true;
    const name = /\bexpect\s*\(\s*([\w$]+)(?:\.length)?\s*[,)]/.exec(s)?.[1];
    return results.has(name);
  });
}

// Keep the argument of lint (and a filter inside it) separate from a filter
// on its return value. Collapse calls to a marker so a tuple can be split at
// commas and expect's message can be ignored. The gate also runs before npm ci.
function sampleShape(statement) {
  const tokens = statement.match(/"([^"\\]|\\.)*"|'([^'\\]|\\.)*'|`([^`\\]|\\.)*`|[\w$]+|\S/g) ?? [];
  let depth = 0;
  let shape = "";
  for (const [i, token] of tokens.entries()) {
    if (depth) {
      if (token === "(") depth++;
      if (token === ")") depth--;
    } else if (token === "(" && /^(?:lint|compile|filter|map|flatMap)$/.test(tokens[i - 1])) {
      depth = 1;
      shape += "@";
    } else shape += /^["'`]/.test(token) ? "#" : token;
  }
  // Normalise only the parentheses around the awaited call. A filter on
  // that result must remain visible to the full-list check below.
  return shape.replaceAll(/(?<![\w$])\(awaitlint@\)/g, "lint@");
}

// Additional forms run only in spare sample slots. Do not replace an existing
// reader with a newly discovered, cheaper one.
function boundClean(text) {
  if (!/\blint\s*\(/.test(text) || !/\.to(?:Be|HaveLength|(?:Strict)?Equal)/.test(text)) return false;
  const results = new Map();
  const unfiltered = (expr) => /\blint@/.test(expr) && !expr.includes(".filter@");
  const whole = (expr) => {
    if (!expr.startsWith("[")) return unfiltered(expr);
    // A combined diagnostics array may filter a sibling spread, or filter
    // the whole array after assembling it. Only the latter drops warnings.
    const end = expr.lastIndexOf("]");
    return end > 0 && !expr.slice(end).includes(".filter@") && expr.slice(1, end).split(",").some(unfiltered);
  };
  for (const part of text.split(";")) {
    const binding = /\b(?:const|let|var)\s+(\[[^\]]*\]|[\w$]+)\s*(?::[^=]+)?=/.exec(part);
    if (binding) {
      const lhs = binding[1];
      const value = sampleShape(part.slice(binding.index + binding[0].length)).replace(/^await/, "");
      if (lhs.startsWith("[")) {
        const names = lhs
          .slice(1, -1)
          .split(",")
          .map((n) => n.trim());
        const tuple = /^(?:Promise\.all\()?\[([^\]]*)\]/.exec(value)?.[1]?.split(",");
        for (const [i, name] of names.entries()) {
          const expression = tuple ? (tuple[i] ?? "") : value;
          const rest = name.startsWith("...");
          const kind = tuple || rest ? "all" : "first";
          if (tuple || i === 0) results.set(rest ? name.slice(3) : name, whole(expression) ? kind : null);
        }
      } else results.set(lhs, whole(value) ? "all" : null);
    }
    if (!part.includes("expect")) continue;
    const s = sampleShape(part);
    const arg = /\bexpect\((?:await)?(\[[^\]]*\][^,)]*|[^,)]*)/.exec(s)?.[1];
    if (!arg) continue;
    const kind = results.get(arg.replace(/\.length$/, ""));
    if (kind === "first" && /\.toBeUndefined\(\)/.test(s)) return true;
    if ((kind === "all" || whole(arg)) && /\.to(?:(?:Strict)?Equal\(\[\]|(?:HaveLength|Be)\(0),?\)/.test(s))
      return true;
  }
  return false;
}

function sampleChange(ROOT, src, gone, inputs) {
  // A type-only edge through describe.ts would pull in the whole public entry. Follow values for
  // behaviour, but also resolve missing paths for a deletion, as for the public type walk.
  let by = src.find((f) => f.startsWith("src/lint/") || SAMPLE_CHECKS.includes(f));
  if (!by && src.length) {
    const deps = importClosure(ROOT, SAMPLE_CHECKS, {}, { inputs });
    by = src.find((f) => deps.has(f));
    if (!by && gone) {
      for (const c of SAMPLE_CHECKS) {
        const all = guardClosure(ROOT, c, gone, inputs);
        by = src.find((f) => gone.has(f) && all.has(f));
        if (by) break;
      }
    }
  }
  return by;
}

function publishedSamples(ROOT, touched, files, gone, snapshot) {
  const src = touched.filter((f) => f.startsWith("src/"));
  // A new graph hit must not reprioritise readers already triggered by a
  // TypeScript change, a recipe or a dataset in the same diff.
  const by = sampleChange(
    ROOT,
    src.filter((f) => f.endsWith(".ts")),
    gone,
    snapshot,
  );
  const more = by
    ? undefined
    : sampleChange(
        ROOT,
        src.filter((f) => !f.endsWith(".ts")),
        gone,
        snapshot,
      );
  const inputs = SAMPLE_INPUTS.map(({ path, reads }) => ({ reads, file: by ?? touched.find((f) => path.test(f)) }));
  const lesson = by ?? more ?? touched.find((f) => /^docs\/lessons\/.+\.arch$/.test(f));
  const recipes = new Map();
  for (const f of touched) {
    const dir = RECIPE.exec(f)?.[0];
    if (dir && /\.(?:arch|json|mjs)$/.test(f)) recipes.set(dir, f);
  }
  if (!by && !more && !recipes.size && !inputs.some((s) => s.file)) return [];
  const readsSample = (text) => {
    let extra;
    for (const { reads, file } of inputs) {
      if (!(file || more) || !reads.test(text)) continue;
      if (file) return { file };
      extra = more;
    }
    for (const m of text.matchAll(/["'`][./]*(tools\/[^/"'`\s]+\/)/g)) {
      const file = by ?? recipes.get(m[1]);
      if (file) return { file };
      extra = more;
    }
    if (lesson && /["'`][./]*docs\/lessons(?:\/|["'`])/.test(text)) extra = lesson;
    if (extra) return { file: extra, extra: true };
  };
  const out = [];
  // The gate's own test contains sample checks as fixture strings.
  const requiredBy = (t) => REQUIRED_SAMPLES.has(t) && by;
  const additional = new Set();
  const wanted = (t, source) => {
    if (t === "test/gate-select.test.ts") return false;
    if (requiredBy(t) || snapshot.derive(t, expectsClean)) return true;
    if (!(more && REQUIRED_SAMPLES.has(t)) && !/\blint\s*\(/.test(source)) return false;
    additional.add(t);
    return true;
  };
  for (const { t, reached, direct } of scansViaHelpers(ROOT, files, readsSample, wanted, snapshot)) {
    const hits = reached.map((f) => direct.get(f)).filter(Boolean);
    const hit = hits.find((h) => !h.extra) ?? hits[0];
    const required = requiredBy(t) || (REQUIRED_SAMPLES.has(t) && more);
    const input = required || hit?.file;
    if (!input || (!required && additional.has(t) && !snapshot.derive(t, boundClean))) continue;
    const extra = !requiredBy(t) && (additional.has(t) || !hit || !!hit.extra);
    out.push({ file: t, why: `published sample checks depend on ${input}`, extra });
  }
  return out;
}

// Prices are in worker seconds, not wall time. The five mandatory checks took 61.5 s
// together on Linux. Allow the same 1.3x headroom as BUDGET_SCALES, rounded up.
export const SAMPLE_SECS = 80;
const REQUIRED_SAMPLES = new Set([
  "playground/test/samples.test.ts",
  "test/cli-transform.test.ts",
  "test/tools-extend-without-fork.test.ts",
  "test/tools-reusable-parts.test.ts",
]);
// Local check:quick --only measurements, the slower of two runs rounded up to a tenth (RM9.656, RM9.680,
// RM9.817). A test the table does not list yet costs its `secs`. `table` is the recorded time a
// measurement found too low: only while the table still says exactly that is `secs` used instead. A
// refreshed time then replaces it, lower as well as higher, and the row can go.
const MEASURED = {
  "test/cli-new-template.test.ts": { secs: 8.3 },
  "test/cli-transform.test.ts": { secs: 12.6 },
  "test/stair-room-at-edge.test.ts": { secs: 41.6 },
  "test/tools-candidate-comparison.test.ts": { secs: 13.7 },
  "test/tools-dishwasher-door.test.ts": { secs: 36.5 },
  "test/tools-extend-without-fork.test.ts": { secs: 37.9, table: 7.3 },
  "test/tools-reusable-parts.test.ts": { secs: 13.5 },
  "test/tools-bed-access.test.ts": { secs: 7.1 },
  "test/tools-stair-elevations.test.ts": { secs: 3.8 },
  "test/room-clear-byte-identity.test.ts": { secs: 11.2 },
  "test/dataset-model-authoring.test.ts": { secs: 13.4, table: 10.9 },
};

/** What a test is expected to cost here: its recorded seconds, or this machine's own measurement. */
export function measuredPrice(f, durations) {
  const recorded = durations[f];
  const own = MEASURED[f];
  return own && (recorded === undefined || recorded === own.table) ? own.secs : (recorded ?? UNKNOWN_SECS);
}

function pickSamples(samples, surface, durations, budget) {
  // Work in tenths so e.g. 1.1 + 2.2 fits exactly 3.3 recorded seconds.
  const price = (f) => measuredPrice(f, durations);
  let left = Math.round(budget * 10) - (surface ? Math.round(price(surface) * 10) : 0);
  const take = [];
  const rest = [];
  for (const g of samples) {
    const secs = price(g.file);
    if (!g.extra && REQUIRED_SAMPLES.has(g.file)) {
      take.push(g);
      left -= Math.round(secs * 10);
    } else rest.push({ ...g, secs });
  }
  // Spend on all original readers first. A required name discovered only
  // by a new edge has priority within the remaining slots.
  const rank = (g) => (!g.extra ? 0 : g.surface || REQUIRED_SAMPLES.has(g.file) ? 1 : 2);
  rest.sort((a, b) => rank(a) - rank(b) || a.secs - b.secs || (a.file < b.file ? -1 : 1));
  const cut = [];
  for (const g of rest) {
    const cost = Math.round(g.secs * 10);
    if (cost > left) cut.push(g);
    else {
      left -= cost;
      take.push(g);
    }
  }
  return { take, cut, left };
}

// ---- offline checks in tools/ -----------------------------------------------------------------
// The same suite can exercise several commands (the remodel checks share one CLI bundle).
// Discover the programs in the index, including a path deleted or renamed away. A suite is
// named for the tool or the command. The wiring test checks the convention against the tree.
export function toolChecks(files, gone = new Set()) {
  const tracked = new Set(files);
  const checks = new Map();
  for (const path of new Set([...files, ...gone])) {
    const m = /^tools\/([^/]+)\/((?:[\w-]+[_-])?check(?:[_-][\w-]+)?)\.(?:mjs|py)$/.exec(path);
    if (!m) continue;
    const name = m[2].replaceAll("_", "-");
    const own = [`test/${name}.test.ts`, `test/tools-${m[1]}-${name}.test.ts`].find((f) => tracked.has(f));
    const file = name !== "check" && own ? own : `test/tools-${m[1]}.test.ts`;
    if (!tracked.has(file) || gone.has(file)) continue;
    if (!checks.has(file)) checks.set(file, { file, dir: `tools/${m[1]}/`, programs: [] });
    checks.get(file).programs.push(path);
  }
  return [...checks.values()];
}

// Include paths opened at runtime, including plans named by JSON cases, relative
// imports inside those plans and paths from the repo root in Python helpers.
function toolData(snapshot, inputs, file, dir, known, gone) {
  for (const path of inputs) {
    if (gone.has(path) || (path !== file && !path.startsWith("tools/"))) continue;
    if (!CODE.test(path) && !/\.(?:py|arch|json)$/.test(path)) continue;
    if (!snapshot.exists(path)) continue;
    const text = snapshot.text(path);
    for (const m of text.matchAll(QUOTED)) {
      const p = m[1];
      if (!/\.(?:arch|json|txt)$/.test(p)) continue;
      for (const f of [p, posix.join(posix.dirname(path), p), posix.join(dir, p)]) {
        if (known.has(f)) inputs.add(f);
      }
      // A suite may join a separate example directory and file name.
      if (path === file && !p.includes("/")) {
        for (const f of known) if (f.startsWith(dir) && f.endsWith(`/${p}`)) inputs.add(f);
      }
    }
  }
}

/** Follow the suite and program imports in one value graph, including esbuild entry points. */
export function offlineChecks(ROOT, files, touched, gone = new Set(), snapshot = selectionInputs(ROOT)) {
  const aliases = {
    "@chanmeng666/archlang": "src/index.ts",
    "@chanmeng666/archlang-3d": "packages/archlang-3d/src/index.ts",
  };
  const graph = { gone, inputs: snapshot, cache: new Map(), entries: new Set(Object.values(aliases)) };
  // An unstaged deletion stays in the index but is absent from gone if added after the merge base.
  const checks = toolChecks(files, gone).filter(({ file }) => snapshot.exists(file));
  const known = new Set([...files, ...gone]);
  for (const check of checks) {
    const { file, dir, programs } = check;
    const text = snapshot.text(file);
    const roots = [file, ...programs];
    for (const m of text.matchAll(/\bentryPoints:\s*\[([^\]]*)\]/g)) {
      for (const q of m[1].matchAll(QUOTED)) roots.push(q[1]);
    }
    if (programs.some((p) => p.endsWith(".py"))) {
      for (const f of known) if (f.startsWith(dir) && f.endsWith(".py")) roots.push(f);
    }
    const inputs = importClosure(ROOT, roots, aliases, graph);
    if (touched.some((f) => !CODE.test(f))) toolData(snapshot, inputs, file, dir, known, gone);
    const by = touched.find((f) => inputs.has(f));
    if (by) check.why = `${programs.join(", ")} for ${by}`;
  }
  return checks;
}

// Keep all prior picks. Buy only missing checks, cheapest first, in the unused part
// of the named-test and published-sample budgets. Both charge tenths of a second.
function pickTools(checks, held, named, sampleLeft, durations) {
  const run = [];
  const extra = [];
  const cut = [];
  const pending = [];
  for (const check of checks) {
    if (held.has(check.file)) run.push({ ...check, budget: "already selected" });
    else if (check.why) pending.push({ ...check, secs: measuredPrice(check.file, durations) });
  }
  let slots = NAMED_MAX_FILES - named.length;
  let left = NAMED_MAX_SECS * 10 - named.reduce((n, g) => n + Math.round(g.secs * 10), 0);
  pending.sort((a, b) => a.secs - b.secs || (a.file < b.file ? -1 : 1));
  for (const check of pending) {
    const cost = Math.round(check.secs * 10);
    // Use the smaller remainder that fits, keeping the larger one for a dearer check.
    if (cost <= sampleLeft && (slots === 0 || sampleLeft <= left || cost > left)) {
      sampleLeft -= cost;
      check.budget = "published samples";
    } else if (slots > 0 && cost <= left) {
      slots--;
      left -= cost;
      check.budget = "named tests";
    } else {
      cut.push(check);
      continue;
    }
    run.push(check);
    extra.push(check);
  }
  return { run, extra, cut, skipped: checks.length - run.length - cut.length };
}

// ---- tests named after the subject of a change ------------------------------------------------
/**
 * The recorded seconds each changed folder's family of tests takes (`folderTests`). The tests that start
 * with `plan-json` are to fit at 1.3 times the current table (`test/gate-select.test.ts`).
 */
export const FOLDER_SECS = 80;
/** The recorded seconds the subjects of the changed lines take together (`lineTests`): the plugin family (30 s) beside a smaller one, at 1.3 times the recorded seconds. */
export const LINE_SECS = 50;
/** A first word more tests than this start with (`cli`, `lint`, `roof`) is an area, not a subject. */
export const SUBJECT_MAX = 12;

const byRankThenCost = (a, b) => a.rank - b.rank || a.secs - b.secs || (a.file < b.file ? -1 : 1);

/**
 * The tests named after the FOLDER a changed `src/` module sits in: `src/plan-json/emit.ts` -> `test/plan-json-*.test.ts`
 * (card TR62). A module split into a folder keeps its tests' names, and `namedTests` and `handTests` read the file's
 * own name only, so a change under `src/plan-json/` ran none of the tests called `plan-json-*`. Only tests the
 * change reaches by import (`related`). Each folder has `maxSecs` of its own, the names that start with it first, then
 * cheapest first; `held` are the files another rule runs already, and cost nothing. Returns `{ take, cut }`.
 */
export function folderTests(changed, related, durations = {}, held = new Set(), maxSecs = FOLDER_SECS) {
  const median = medianSecs(durations);
  const folders = new Map();
  for (const f of changed) {
    if (!f.startsWith("src/") || !CODE.test(f)) continue;
    for (const dir of f.split("/").slice(1, -1)) if (!folders.has(dir)) folders.set(dir, f);
  }
  const take = [];
  const cut = [];
  const seen = new Set(held);
  for (const [dir, f] of folders) {
    const family = related
      .filter((t) => isTest(t) && !seen.has(t))
      .map((file) => ({ file, rank: stemRank(file, dir), secs: durations[file] ?? median }))
      .filter((t) => t.rank < 3)
      .sort(byRankThenCost)
      .map(({ file, secs }) => ({ file, secs, why: `named after the folder of ${f}` }));
    const fits = capByCost(family, Infinity, maxSecs);
    for (const t of fits) seen.add(t.file);
    take.push(...fits);
    cut.push(...family.slice(fits.length));
  }
  return { take, cut: cut.filter((t, i) => !seen.has(t.file) && cut.findIndex((o) => o.file === t.file) === i) };
}

/** A word and its plural are one subject (`plugins`, `test/plugin-refusal.test.ts`). */
const singular = (w) => (w.length > 4 && w.endsWith("s") && !w.endsWith("ss") ? w.slice(0, -1) : w);

/**
 * How much each word of an identifier is what a unified diff is about: its share of the words of the file's hunks, a
 * changed line counting twice, in the file where that is largest. By file, so that two lines on plugins in `src/ir.ts`
 * are not lost beside 300 lines of another module. Comments count: they say what a block is about. Imports and file
 * headers do not.
 */
function diffWords(diff) {
  const share = new Map();
  let count = new Map();
  let all = 0;
  const close = () => {
    for (const [w, n] of count) share.set(w, Math.max(share.get(w) ?? 0, n / all));
    count = new Map();
    all = 0;
  };
  for (const line of diff.split("\n")) {
    if (line.startsWith("diff --git ")) close();
    if (!/^[ +-]/.test(line) || /^(?:(?:\+\+\+|---) |.import\b)/.test(line)) continue;
    const times = line[0] === " " ? 1 : 2;
    for (const m of line.matchAll(/[A-Z]?[a-z]+|[A-Z]+(?![a-z])/g)) {
      const w = singular(m[0].toLowerCase());
      count.set(w, (count.get(w) ?? 0) + times);
      all += times;
    }
  }
  close();
  return share;
}

/**
 * The tests of the subjects the CHANGED LINES speak of: lines of `src/ir.ts` that read `plugins` -> the
 * `test/plugin-*.test.ts` files (card TR62). A large module holds many subjects, and neither its name, its exports nor
 * its import distance says which one a change is in. A subject is the first word of two to `SUBJECT_MAX` test names
 * the change reaches, of six letters or more. `diff` is the unified diff of `src/` with its context lines: an edit
 * inside a plugin block need not name one. The subjects that are the largest part of a file's change, for the seconds their tests take, go first, each
 * with its whole family, cheapest test first, within `maxSecs` together. Returns `{ take, cut }`.
 */
export function lineTests(diff, related, durations = {}, held = new Set(), maxSecs = LINE_SECS) {
  const words = diffWords(diff);
  if (words.size === 0) return { take: [], cut: [] };
  const median = medianSecs(durations);
  const families = new Map();
  for (const file of related) {
    if (!isTest(file)) continue;
    const subject = singular(
      posix
        .basename(file)
        .replace(/\.test\.ts$/, "")
        .split("-")[0],
    );
    if (subject.length < 6 || GENERIC_STEMS.has(subject) || !words.has(subject)) continue;
    families.set(subject, [...(families.get(subject) ?? []), { file, secs: durations[file] ?? median }]);
  }
  const queues = [...families]
    .filter(([, list]) => list.length > 1 && list.length <= SUBJECT_MAX)
    .map(([subject, list]) => ({
      weight: words.get(subject) / list.reduce((sum, t) => sum + t.secs, 0),
      subject,
      tests: list
        .filter((t) => !held.has(t.file))
        .sort((a, b) => a.secs - b.secs || (a.file < b.file ? -1 : 1))
        .map((t) => ({ ...t, why: `the changed lines speak of "${subject}"` })),
    }))
    .sort((a, b) => b.weight - a.weight || (a.subject < b.subject ? -1 : 1));
  const take = [];
  const cut = [];
  let spent = 0;
  for (const t of queues.flatMap((q) => q.tests)) {
    if (spent + t.secs > maxSecs) cut.push(t);
    else {
      spent += t.secs;
      take.push(t);
    }
  }
  return { take, cut };
}

// ---- hand-written expectations ----------------------------------------------------------------
/**
 * The recorded seconds of the hand-written expectations a change takes beyond every other rule (RM9.573): room for
 * the dearest test named exactly after a module that a change of one module should run (`fixable-codes`, 51.3 s).
 */
export const HAND_SECS = 60;
/**
 * The recorded seconds of its own tests each changed module takes, whatever the other modules took: its nearest
 * named test at any cost, then those its name starts, cheapest first. Without it, one change of 306 files left
 * `impact-renumbered` to CI (2026-12-25); there 15 s runs it and adds about 350 recorded seconds in all.
 */
export const OWN_SECS = 15;
/** A name more tests than this import (`compile`, `lint`) is a family: its users are counted, not listed. */
export const CALLERS_MAX = 60;
const SNAPSHOT_MATCHER = /\.to(?:Match(?:Inline|File)?|ThrowErrorMatching(?:Inline)?)Snapshot\(/;
const HEX64 = /\b[0-9a-f]{64}\b/;
/** The modules that hold digests for the laws that name their rows (card RM9.579): the shared tables, and the first one. */
const DIGEST_TABLE = /from\s+["'][./\w-]*\/(?:corpus-digests\/[\w-]+|byte-identity-baseline)\.js["']/;
/**
 * Does a test pin a digest: written in its text, or a row of a table it imports? A text rule, not `digestFiles`
 * (`scripts/digest-preview/select.ts`): that module is TypeScript, and it follows every import, so a hand-written test
 * that shares a helper with a law would count as one. `test/gate-select.test.ts` holds this to a subset of it.
 */
export const pinsDigest = (text) => HEX64.test(text) || DIGEST_TABLE.test(text);
/** What the gate says when a shared digest table is among `changed`: twenty nearest tests are not all its laws. */
export const digestTableNote = (changed) =>
  changed.some((f) => /^test\/(?:corpus-digests\/|byte-identity-baseline\.ts$)/.test(f))
    ? "a shared digest table changed, and this gate runs only some of the laws that read it: run `npm run digest:preview` " +
      "(or `check:quick -- --digests`), which runs them all"
    : undefined;

/** How a test's name holds a module's stem, a plural `s` on either aside: 0 is the stem, 1 starts with it, 2 has it. */
export function stemRank(test, stem) {
  const name = `-${posix.basename(test).replace(/\.test\.ts$/, "")}-`;
  const forms = [stem, `${stem}s`, ...(stem.endsWith("s") ? [stem.slice(0, -1)] : [])].map((s) => `-${s}-`);
  if (forms.includes(name)) return 0;
  if (forms.some((s) => name.startsWith(s))) return 1;
  return forms.some((s) => name.includes(s)) ? 2 : 3;
}

/** An import's specifier: the import graph answers those, so they are no path a test opens. */
const NOT_OPENED = new RegExp(SPEC.source, "g");
/** The repository paths the literals of test `t` may name: from the root, or from its own folder. */
function openedPaths(t, text) {
  const out = new Set();
  // A test of the selection itself names paths as data.
  if (/["'][./\w-]*\/(?:gate-select|early-tests)\.mjs["']/.test(text)) return out;
  for (const m of text.replace(NOT_OPENED, "").matchAll(/["'`]([^"'`\s]+)["'`]/g)) {
    const p = m[1];
    if (!p.includes("/")) continue;
    out.add(posix.normalize(p.replace(/^(?:\.{0,2}\/)+/, "")).replace(/\/$/, ""));
    if (p.startsWith(".")) out.add(posix.normalize(posix.join(posix.dirname(t), p)).replace(/\/$/, ""));
  }
  return out;
}
/** The lint entry and its profile table, and a test that lints under a profile it names. */
const LINT_PROFILE = /^src\/(?:lint|lint\/ruleset)\.ts$/;
const NAMES_PROFILE = /\bprofile\b\s*[:,}]/;

/**
 * The tests whose expected values someone wrote by hand and a change can redden without the rules above seeing it.
 * One queue per reason, and the queues take turns; each module's own tests run besides, so no module starves another:
 *   - per changed module, the tests that open it by its path (`scripts/smoke.mjs`, cut into pieces as text) or that
 *     are named after it. `namedTests` leaves out a stem that is short (`door`), plural in the test (`doors`) or
 *     shared by a family (`lint`, `roof`), and takes five files for the whole change set, so a change of several
 *     modules lost its own tests. Nearest name first, then cheapest. A named test counts only when the change
 *     reaches it by import (`related`), so a common stem brings no stranger;
 *   - the vitest snapshots a source change reaches;
 *   - for a change under `src/`, the module-boundary tests: a new import reddens them from any distance;
 *   - for the lint entry or its profile table, the tests that lint under a profile by name.
 *   - after all of those, the tests that import a changed module's export by its name (`impact`), unless more than
 *     `CALLERS_MAX` do.
 * Each is `{ file, why, secs }`. `own`: it runs whatever the budget is (`OWN_SECS`). `pinned`: it holds a 64-hex pin
 * or reads one from a shared table, and its name does not start with the module's, so `digest:preview` runs it and the gate only names it.
 */
export function handTests(
  ROOT,
  changed,
  files,
  related,
  durations = readDurations(ROOT),
  inputs = selectionInputs(ROOT),
) {
  const modules = changed.filter((f) => CODE.test(f) && !isTest(f) && !TEST_DIRS.test(f));
  if (modules.length === 0) return [];
  const reach = new Set(related);
  const median = medianSecs(durations);
  const tests = [];
  for (const file of files) {
    if (!isTest(file) || !inputs.exists(file)) continue;
    tests.push({ ...inputs.derive(file, handFacts), secs: durations[file] ?? median });
  }
  const queueOf = (list, why) =>
    list
      .map((t) => ({ ...t, pinned: t.hex && t.rank !== 0 && t.rank !== 1 }))
      .sort((a, b) => a.pinned - b.pinned || a.rank - b.rank || a.secs - b.secs || (a.file < b.file ? -1 : 1))
      .map((t) => ({ file: t.file, why: t.why ?? why, secs: t.secs, rank: t.rank, pinned: t.pinned }));
  // Rank 4: beside the names, so a pinned one of these is only named.
  const matching = (keep, why) =>
    queueOf(
      tests.filter(keep).map((t) => ({ ...t, rank: 4 })),
      why,
    );
  const own = new Set();
  const queues = modules.map((f) => {
    const stem = posix.basename(f).replace(/(?:\.d)?\.[^.]+$/, "");
    const home = /^(?:packages\/[^/]+|playground|editors\/vscode)\//.exec(f)?.[0] ?? "";
    const named = tests.flatMap((t) => {
      if (GENERIC_STEMS.has(stem)) return [];
      // The module's own test counts without an import: a script's test may start it as a process.
      const rank = reach.has(t.file) || t.file === `${home}test/${stem}.test.ts` ? stemRank(t.file, stem) : 3;
      return rank < 3 ? [{ ...t, rank }] : [];
    });
    const queue = queueOf(named, `named after ${f}`);
    let spent = 0;
    for (const [i, t] of queue.entries()) {
      if (i > 0 && (t.pinned || t.rank > 1 || spent + t.secs > OWN_SECS)) break;
      spent += t.secs;
      own.add(t.file);
    }
    const opened = tests.filter((t) => t.opens.has(f)).map((t) => ({ ...t, rank: t.hex ? 4 : 0, why: `opens ${f}` }));
    const rest = named.filter((t) => !t.opens.has(f) || t.hex);
    return queueOf([...opened, ...rest], `named after ${f}`);
  });
  queues.push(matching((t) => reach.has(t.file) && SNAPSHOT_MATCHER.test(t.text), "a snapshot the change reaches"));
  if (modules.some((f) => f.startsWith("src/")))
    queues.push(matching((t) => WALKS_IMPORTS.test(t.text), "walks the import graph of src/"));
  const lint = modules.find((f) => LINT_PROFILE.test(f));
  if (lint)
    queues.push(matching((t) => reach.has(t.file) && NAMES_PROFILE.test(t.text), `lints under a profile (${lint})`));
  // Lock reports belong to impact even when its full set of callers exceeds CALLERS_MAX.
  if (modules.includes("src/impact.ts"))
    queues.push(
      matching(
        (t) => reach.has(t.file) && stemRank(t.file, "lock") <= 1 && inputs.derive(t.file, importedNames).has("impact"),
        "checks impact lock reports",
      ),
    );
  const out = new Map();
  const add = (t) => {
    // A test one queue only names and another would run is one to run.
    const had = out.get(t.file);
    if (had === undefined)
      out.set(t.file, { file: t.file, why: t.why, secs: t.secs, own: own.has(t.file), pinned: t.pinned });
    else if (!t.pinned) had.pinned = false;
  };
  // #2522 changed evaluation charges without changing the AF9 openings themselves.
  // Give this known correspondence the first turn within HAND_SECS. Cheaper import
  // walkers used to fill the queue before it reached the hand-written refusal costs.
  const meter = modules.find((f) => /^src\/(?:ir|ir\/side-table-reads|resolve-full|decimal-reading)\.ts$/.test(f));
  if (meter) {
    const af9 = tests.find((t) => t.file === "test/af9-fixes.test.ts");
    if (af9) add({ ...af9, why: `pins refusal step costs (${meter})`, pinned: false });
  }
  // #2405 changed what a window's and an opening's fix costs. Each new test named after either module would
  // otherwise take this one's turn.
  const fixed = modules.find((f) => /^src\/elements\/(?:window|opening)\.ts$/.test(f));
  if (fixed) {
    const charge = tests.find((t) => t.file === "test/window-opening-fix-charge.test.ts");
    if (charge) add({ ...charge, why: `named after ${fixed}` });
  }
  for (let i = 0; queues.some((q) => i < q.length); i++) for (const q of queues) if (i < q.length) add(q[i]);
  for (const c of callers(
    inputs,
    modules,
    tests.filter((t) => reach.has(t.file)),
  ))
    if (c.tests.length <= CALLERS_MAX)
      for (const t of c.tests) add({ ...t, why: `calls ${c.name} (${c.file})`, pinned: t.hex });
  return [...out.values()];
}

/** The names a module declares and exports (a re-export belongs to the module it comes from). */
function exportedNames(text) {
  const out = new Set();
  for (const m of text.matchAll(/^export\s+(?:async\s+)?(?:function\s*\*?|const|let|class)\s+([\w$]+)/gm))
    out.add(m[1]);
  for (const m of text.matchAll(/^export\s*\{([^}]*)\}(?!\s*from)/gm))
    for (const p of m[1].split(","))
      if (p.trim() !== "")
        out.add(
          p
            .trim()
            .split(/\s+as\s+/)
            .at(-1),
        );
  return out;
}
const NAMED_IMPORT = /\bimport\s+(?:[\w$]+\s*,\s*)?\{([^}]*)\}\s*from\s*["'](?:\.|archlang|@chanmeng666\/)/g;
function handFacts(text, file) {
  return { file, text, hex: pinsDigest(text), opens: openedPaths(file, text) };
}

function importedNames(text) {
  const names = new Set();
  for (const m of text.matchAll(NAMED_IMPORT))
    for (const p of m[1].split(",")) names.add(p.trim().split(/\s+as\s+/)[0]);
  return names;
}

/** Of `tests`, those that import each export of `modules` by its name: `{ file, name, tests }`. */
function callers(inputs, modules, tests) {
  const users = new Map();
  for (const t of tests) {
    for (const n of inputs.derive(t.file, importedNames)) users.set(n, [...(users.get(n) ?? []), t]);
  }
  return modules.flatMap((file) => {
    if (!inputs.exists(file)) return [];
    return [...inputs.derive(file, exportedNames)]
      .filter((name) => users.has(name))
      .map((name) => ({
        file,
        name,
        tests: users.get(name).sort((a, b) => a.secs - b.secs || (a.file < b.file ? -1 : 1)),
      }));
  });
}

// ---- corpus pins ------------------------------------------------------------------------------
/** The recorded seconds assumed for a test file the duration record does not list yet. */
export const UNKNOWN_SECS = 3;
/**
 * The recorded-seconds budget of the corpus pins (`--pins`), including collection. Keep the distinct
 * checks this was calibrated for ahead of cheaper tests that merely mention a digest.
 */
export const PIN_SECS = 35;

/**
 * Of the tests a code change reaches (`related`), the ones that pin their output over the examples corpus
 * (`exampleGuards`, from `scanningGuards(["examples"])`). Take representatives of distinct surfaces
 * first, then fill the remaining time, cheapest first in each group, within `budgetSecs` of recorded
 * duration. They sit far from a changed `src/` file by import distance (every one goes through
 * `src/index.ts`), so the nearest-first cut never reaches them, and they are what CI most often fails.
 */
export function corpusPins(exampleGuards, related, budgetSecs, durations = {}) {
  const reach = new Set(related);
  const pins = exampleGuards
    .filter((g) => g.pins && reach.has(g.file))
    .map((g) => ({ ...g, cost: durations[g.file] ?? UNKNOWN_SECS }))
    .sort(
      (a, b) =>
        Number(PIN_SURFACES.has(b.file)) - Number(PIN_SURFACES.has(a.file)) ||
        a.cost - b.cost ||
        (a.file < b.file ? -1 : 1),
    );
  const out = [];
  let spent = 0;
  for (const g of pins) {
    if (spent + g.cost > budgetSecs) continue;
    spent += g.cost;
    const surface = PIN_SURFACES.get(g.file);
    out.push(surface ? { ...g, why: `${g.why} (covers ${surface})` } : g);
  }
  return out;
}

// ---- the 3D package's pins ---------------------------------------------------------------------
/**
 * The recorded seconds of the 3D package's pins a change to the core's geometry, or to the package's own `src/`, takes
 * (`pins3d`; cards RM9.602, RM9.629). For the core it runs all of them but the dearest, `drawing`, on the table it was
 * set with, about 35 s of the gate's own time; for #2512's change to the package, 14 files in 56 s on their own.
 */
export const PINS_3D_SECS = 100;
const TESTS_3D = "packages/archlang-3d/test/";
const SRC_3D = "packages/archlang-3d/src/";

/**
 * The 3D package's tests that hold a pinned value (a 64-hex digest or a snapshot, in their own text or in a test
 * helper they import, `pins.ts`), when a changed file decides the core geometry they are built from
 * (`core3dModules`): the import graph ranks them past every cap, and CI went red on five branches for them.
 * A changed module of the package's own `src/` wakes those of them that import it (`related`, the import-distance
 * order), which that order cut too (`site-ground`, #2512; RM9.629).
 * Cheapest first while `budgetSecs` lasts. `held` are the files another rule runs already: they cost nothing here.
 * Returns `{ take, cut }`, each a list of `{ file, why, secs }`.
 */
export function pins3d(
  ROOT,
  changed,
  files,
  durations,
  held = new Set(),
  budgetSecs = PINS_3D_SECS,
  related = [],
  inputs = selectionInputs(ROOT),
) {
  const code = changed.filter((f) => f.startsWith("src/") && CODE.test(f));
  const core = code.length === 0 ? new Set() : core3dModules(ROOT, files, inputs);
  const byCore = code.find((f) => core.has(f));
  const by = byCore ?? changed.find((f) => f.startsWith(SRC_3D) && CODE.test(f));
  if (by === undefined) return { take: [], cut: [] };
  const reach = new Set(related);
  const pins = [];
  const tree = files.filter((f) => TEST_DIRS.test(f));
  const holds = (text) => HEX64.test(text) || SNAPSHOT_MATCHER.test(text);
  for (const { t, reached, direct } of scansViaHelpers(ROOT, tree, holds, (f) => f.startsWith(TESTS_3D), inputs)) {
    const at = reached.find((f) => direct.get(f));
    if (at === undefined || held.has(t) || (byCore === undefined && !reach.has(t))) continue;
    const why = `pins 3D geometry${at === t ? "" : ` via ${posix.basename(at)}`} (${by})`;
    pins.push({ file: t, why, secs: durations[t] ?? UNKNOWN_SECS });
  }
  pins.sort((a, b) => a.secs - b.secs || (a.file < b.file ? -1 : 1));
  const take = capByCost(pins, Infinity, budgetSecs);
  return { take, cut: pins.slice(take.length) };
}

/**
 * Rows recorded in card TR62 whose real price would take other checks out of the gate (`no-argument-spread` at its
 * own displaces `error-value-law` and `digest-preview`): until the owner decides on the budgets, the selection charges
 * what it charged before, `charge` or, without one, nothing recorded. As in `MEASURED`, only while the table still says
 * exactly `table`: a refreshed time then counts in full.
 */
export const HELD_PRICES = {
  "test/keep-measures-handed.test.ts": { table: 10.1 },
  "test/keep-site-entries.test.ts": { table: 4.6 },
  "test/merge-train.test.ts": { table: 50.4, charge: 12.5 },
  "test/no-argument-spread.test.ts": { table: 17.7 },
};
/** The recorded table as the selection charges it. */
export function chargedTable(table) {
  const out = { ...table };
  for (const [file, { table: recorded, charge }] of Object.entries(HELD_PRICES)) {
    if (out[file] !== recorded) continue;
    if (charge === undefined) delete out[file];
    else out[file] = charge;
  }
  return out;
}

/** The quick gate's prices: `test/.durations.json`, with `HELD_PRICES`. */
const parseDurations = (text) => chargedTable(JSON.parse(text));
export function readDurations(ROOT, inputs = selectionInputs(ROOT)) {
  try {
    return inputs.derive("test/.durations.json", parseDurations);
  } catch {
    return {};
  }
}

// ---- the budget calibration -------------------------------------------------------------------
/** Price reports and the non-scanner checks use the table and the slowest runner (1.3x). */
export const BUDGET_SCALES = [1, 1.3];
// Reaching the 1 s cutoff or skipping an expensive file can change the picks between the endpoints.
const SCANNER_SCALES = Array.from({ length: 31 }, (_, i) => (100 + i) / 100);

const CALIBRATED_PINS = {
  "keep-digests": "keep rows across describe, compile and validate",
  "nav-grid-residual": "navigation versus drawn walls",
  "block-stair-frames": "stair rotations and reflections",
  "plan-json-dropped": "losses in Plan JSON",
  "packages/archlang-3d/test/browser-safety.test.ts": "the 3D browser bundle",
};

/**
 * The picks the budgets were set for: what the test-time table's 15 / 10 / 5 s picked, the budget-sensitive ones
 * (a cheaper pick of the same rule rides along). `test/gate-select.test.ts` checks them on a frozen copy of the
 * table; `scripts/gen-test-durations.mjs` checks them on the real tree whenever it writes `test/.durations.json`,
 * so a pick a refresh stops fitting is reported to whoever refreshes, as an owner decision on a budget.
 */
export const BUDGET_PICKS = {
  // Each change set's source-tree scanners of 1 s or more that 15 s picked, and `no-replace-chain-escapers`
  // (0.2 s: cut at 25 s on a run's table before the sub-second rule).
  scanners: [
    [
      "src/",
      ["src/lint.ts"],
      [
        "pure-guard",
        "core-no-3d",
        "no-import-side-effects",
        "sheet-text",
        "lint-provenance",
        "dataset",
        "docs-fences",
        "no-replace-chain-escapers",
      ],
    ],
    ["test/", ["test/cache.test.ts"], ["no-clock-assertions", "docs-fences", "no-cli-spawn"]],
    ["eval/", ["eval/l2-run.ts"], ["vocabulary-equivalence", "dataset", "no-replace-chain-escapers"]],
    [
      "five-tree",
      [
        "src/lint.ts",
        "test/cache.test.ts",
        "scripts/gen-module-map.ts",
        "eval/l2-run.ts",
        ".claude/hooks/local-gate.mjs",
      ],
      [
        "pure-guard",
        "core-no-3d",
        "no-import-side-effects",
        "sheet-text",
        "lint-provenance",
        "vocabulary-equivalence",
        "no-clock-assertions",
        "dataset",
        "docs-fences",
        "no-replace-chain-escapers",
      ],
      // Last required scale for this pick. Together the frozen guards cost exactly 55 s at
      // 1.26x, 55.5 s at 1.27x and 56.7 s at 1.3x. Never change the selector's actual budget.
      { dataset: 1.26 },
    ],
  ],
  // A changed module and the costliest of its named tests 10 s picked.
  named: [
    ["src/clause-order.ts", "clause-order-byte-identity"],
    ["src/lint/rules/footprint.ts", "footprint-any-placement"],
    ["src/elements/opening.ts", "window-opening-fix-charge"],
    ["src/geometry/joinery.ts", "joinery-pipeline"],
    ["src/lint/rules/room-contents.ts", "lint-room-contents"],
  ],
  // The budget-sensitive representatives of the surfaces the corpus rule covers.
  pinsFrom: "src/lint.ts",
  pins: Object.keys(CALIBRATED_PINS),
  // The 3D package's pins CI went red on, the dearest that fit 1.3 times the table, for a change to `pins3dFrom`.
  pins3dFrom: "src/geometry/joinery.ts",
  pins3d: ["mesh", "outdoor-steps", "replay", "roof-plan-drawing", "site-ground", "slab-cut"].map(
    (n) => `packages/archlang-3d/test/${n}.test.ts`,
  ),
};

/** A pick's test file: a bare name is `test/<name>.test.ts`, a path is itself. */
export const pickPath = (n) => (n.includes("/") ? n : `test/${n}.test.ts`);

const CALIBRATED_SCANNERS = new Set(BUDGET_PICKS.scanners.flatMap(([, , required]) => required.map(pickPath)));

// The other, cheaper representatives from the calibration cover different contracts too.
// This is a rank only. Reachability, pin detection and the caller's budget still apply to each.
export const PIN_SURFACES = new Map(
  Object.entries({
    ...CALIBRATED_PINS,
    "lint-rule-order": "lint registration",
    section: "section marks and readout",
    "packages/archlang-3d/test/glb.test.ts": "GLB bytes",
    "packages/archlang-3d/test/supersample.test.ts": "supersampling",
  }).map(([name, surface]) => [pickPath(name), surface]),
);

/** `durations` with every row times `k`, to 0.1 s. */
export const scaleTable = (durations, k) =>
  Object.fromEntries(Object.entries(durations).map(([f, s]) => [f, Math.round(s * k * 10) / 10]));

/** Consecutive hundredths share a range. Keep gaps visible if a file slot changes hands. */
function scannerRanges(scales) {
  const ranges = [];
  for (const k of scales) {
    const last = ranges.at(-1);
    if (last && Math.round((k - last.end) * 100) === 1) last.end = k;
    else ranges.push({ start: k, end: k });
  }
  return ranges.map(({ start, end }) => (start === end ? `x${start}` : `x${start}–x${end}`)).join(", ");
}

/** Print the policy even on a checkout where a historical scanner is absent. */
export function scannerExemptions() {
  const lines = [];
  for (const [name, , , through = {}] of BUDGET_PICKS.scanners) {
    for (const [n, limit] of Object.entries(through)) {
      const exempt = SCANNER_SCALES.filter((k) => k > limit);
      if (exempt.length) lines.push(`${name} ${pickPath(n)} at ${scannerRanges(exempt)} (required through x${limit})`);
    }
  }
  return lines;
}

/**
 * Every `BUDGET_PICKS` pick that no longer fits its budget (scanners at each hundredth, the others
 * at `BUDGET_SCALES`), every sub-second scanner cut below the ceiling on files, and the always-run
 * guards once they pass `ALWAYS_MAX_SECS`. One line per scanner and trigger lists the affected
 * scale ranges. Returns [] when all required picks fit. `related` is the import-distance order
 * from `BUDGET_PICKS.pinsFrom` (`nearestTests`), and `exampleGuards` the corpus guards (`scanningGuards` over `examples/` by default). A pick the tree no longer
 * offers (deleted, renamed, no longer a scanner, a named test or a reached pin) is skipped: no budget picks it.
 * The optional `report` receives each calibrated pick's price, whether it fits or not.
 * `info` receives losses among uncalibrated scanners picked at 1x, including an all-paths sweep.
 */
export function budgetMisses({ ROOT, files, durations, related, exampleGuards, report, info }) {
  const inputs = selectionInputs(ROOT);
  const guards = exampleGuards ?? scanningGuards(ROOT, ["examples"], files, SCANNED_DIRS, durations, inputs);
  const reach = new Set(related);
  const pinCandidates = new Set(guards.filter((g) => g.pins && reach.has(g.file)).map((g) => g.file));
  const fileOf = (l) => l.map((g) => g.file);
  const scans = BUDGET_PICKS.scanners.map(([name, changed, required, through = {}]) => {
    const candidates = treeCandidates(ROOT, changed, files, inputs);
    const offered = new Set(fileOf(candidates));
    const picks = new Map();
    for (const n of required) if (offered.has(pickPath(n))) picks.set(pickPath(n), through[n] ?? Infinity);
    return { name, candidates, picks, cuts: new Map(), losses: new Map() };
  });
  // All eligible paths together can displace a scan earlier than the five-tree change.
  // This extra trigger has no requirements and never changes the check's exit status.
  if (info)
    scans.push({ name: "all-paths", candidates: treeCandidates(ROOT, files, files, inputs), losses: new Map() });
  const misses = [];
  for (const k of SCANNER_SCALES) {
    const d = scaleTable(durations, k);
    // Use each selector's actual fallback for an unrecorded file. Report successes too, so a
    // refresh shows the prices behind a cut without changing the list of failures.
    const price = (group, file, fallback) =>
      report?.(`x${k} ${group}: ${file} ${(d[file] ?? fallback).toFixed(1)} s${d[file] == null ? " (estimate)" : ""}`);
    const endpoint = BUDGET_SCALES.includes(k);
    for (const { name, candidates, picks, cuts, losses } of scans) {
      const got = new Set(fileOf(pickScanners(candidates, TREE_MAX_FILES, TREE_MAX_SECS, d)));
      const required = new Set();
      if (picks) {
        if (endpoint) for (const f of picks.keys()) price(`scanner ${name}`, f, UNKNOWN_SCAN_SECS);
        for (const [file, limit] of picks) if (k <= limit) required.add(file);
        const free = candidates.filter((g) => (d[g.file] ?? UNKNOWN_SCAN_SECS) < TREE_FREE_SECS);
        if (free.length <= TREE_MAX_FILES) for (const { file } of free) required.add(file);
      }
      // Track at most TREE_MAX_FILES per trigger. A required miss is already a failure.
      if (info && k === 1) for (const file of got) if (!CALIBRATED_SCANNERS.has(file)) losses.set(file, []);
      for (const [file, scales] of losses) if (!got.has(file) && !required.has(file)) scales.push(k);
      for (const file of required) {
        if (got.has(file)) continue;
        if (!cuts.has(file)) cuts.set(file, []);
        cuts.get(file).push(k);
      }
    }
    if (!endpoint) continue;
    for (const f of ALWAYS_GUARDS) price("always", f, UNKNOWN_SCAN_SECS);
    const always = ALWAYS_GUARDS.reduce((sum, f) => sum + (d[f] ?? UNKNOWN_SCAN_SECS), 0);
    if (always > ALWAYS_MAX_SECS)
      misses.push(
        `x${k}: the always-run guards cost ${always.toFixed(1)} s, over ALWAYS_MAX_SECS (${ALWAYS_MAX_SECS} s)`,
      );
    const median = medianSecs(d);
    for (const [mod, t] of BUDGET_PICKS.named) {
      const f = pickPath(t);
      if (!fileOf(namedTests([mod], files, d, Infinity, Infinity)).includes(f)) continue;
      price(`named ${mod}`, f, median);
      if (!fileOf(namedTests([mod], files, d)).includes(f))
        misses.push(
          `x${k}: ${f}, named after ${mod}, no longer fits NAMED_MAX_SECS (${NAMED_MAX_SECS} s) within NAMED_MAX_FILES (${NAMED_MAX_FILES})`,
        );
    }
    const three = pins3d(ROOT, [BUDGET_PICKS.pins3dFrom], files, d, new Set(), PINS_3D_SECS, [], inputs);
    const taken = new Set(fileOf(three.take));
    const cut = new Set(fileOf(three.cut));
    for (const f of BUDGET_PICKS.pins3d) {
      if (taken.has(f) || cut.has(f)) price("3D pin", f, UNKNOWN_SECS);
      if (cut.has(f))
        misses.push(
          `x${k}: ${f}, a 3D pin a ${BUDGET_PICKS.pins3dFrom} change can move, no longer fits PINS_3D_SECS (${PINS_3D_SECS} s)`,
        );
    }
    const pins = fileOf(corpusPins(guards, related, PIN_SECS, d));
    for (const f of PIN_SURFACES.keys()) if (pinCandidates.has(f)) price("corpus pin", f, UNKNOWN_SECS);
    for (const f of BUDGET_PICKS.pins.map(pickPath))
      if (pinCandidates.has(f) && !pins.includes(f))
        misses.push(
          `x${k}: ${f}, a corpus pin a ${BUDGET_PICKS.pinsFrom} change reaches, no longer fits PIN_SECS (${PIN_SECS} s)`,
        );
  }
  for (const { name, picks, cuts, losses } of scans) {
    for (const [file, scales] of losses) {
      if (scales.length) info(`${name} ${file} picked at x1, omitted at ${scannerRanges(scales)}`);
    }
    if (!cuts) continue;
    for (const [file, scales] of cuts) {
      const reason = picks.has(file)
        ? `a scanner the ${name} change set wakes, no longer fits TREE_MAX_SECS (${TREE_MAX_SECS} s) within TREE_MAX_FILES (${TREE_MAX_FILES})`
        : `a sub-second scanner the ${name} change set wakes, is cut`;
      misses.push(`${scannerRanges(scales)}: ${file}, ${reason}`);
    }
  }
  return misses;
}

/** A text guard or source-tree scanner under this many recorded seconds runs in the first test step. */
export const FIRST_SECS = 1.5;

// ---- regressions first seen on the integration branch (RM9.817) -------------------------------
// The blocked entrance changed the desk warnings, the authoring repair and the D4 witness.
// The dimension hints changed a diagnostic in the room-clear law. These tests exercise both
// kinds of output through the public entry, often hundreds of places down the import order.
export const WALK_OR_DIMENSION = new Set([
  "src/analyze/circulation.ts",
  "src/analyze/egress-walk.ts",
  "src/analyze/nav-grid.ts",
  "src/analyze/storey-walk.ts",
  "src/lint/rules/circulation-facts.ts",
  "src/elements/dim.ts",
  "src/error-catalog-fixes.ts",
  "src/error-catalog/drafting.ts",
]);

// Priced by `measuredPrice`, cheapest first.
const REGRESSION_READERS = [
  "test/room-clear-byte-identity.test.ts",
  "test/dataset-model-authoring.test.ts",
  "test/reader-text.test.ts",
];
const REGRESSION_TESTS = ["test/equivariance-corpus.test.ts", ...REGRESSION_READERS];

function integrationChecks(touched, related, files, gone, selected, durations, remaining) {
  const take = [];
  const cut = [];
  const pending = (file) => files.includes(file) && !gone?.has(file) && !selected(file);

  // The entry's own test. A namespace import has no named caller, and "index" is a generic stem.
  const api = "test/hostile-inputs-api-1.test.ts";
  if (touched.includes("src/index.ts") && pending(api))
    take.push({ file: api, why: "checks every exported function of src/index.ts against the reader table" });

  // The shortlist only controls extra runs. Any source edit reaching one of these
  // tests must account for it, even through the public entry or a test helper.
  if (!touched.some((f) => f.startsWith("src/") && CODE.test(f))) return { take, cut };
  const reached = REGRESSION_TESTS.filter((file) => related.includes(file) && pending(file));
  const by = touched.find((f) => WALK_OR_DIMENSION.has(f));
  if (by) {
    const readers = REGRESSION_READERS.filter((file) => reached.includes(file))
      .map((file) => ({ file, cost: Math.round(measuredPrice(file, durations) * 10) }))
      .sort((a, b) => a.cost - b.cost);
    let left = Math.round(remaining * 10);
    for (const { file, cost } of readers) {
      if (cost > left) continue;
      left -= cost;
      take.push({ file, why: `checks walk and dimension diagnostics (${by})` });
    }
  }
  for (const file of reached) if (!take.some((g) => g.file === file)) cut.push(file);
  return { take, cut };
}

// ---- the test list ----------------------------------------------------------------------------
/**
 * What the gate would run, as a pure function of the change set. `related` is the import-distance order
 * (`nearestTests`), `files` the tracked and untracked files, `gone` the paths the branch deleted or renamed
 * away (read by the text guards and release compatibility check). `mine` is the subset of `changed` this branch wrote itself, when it
 * also merges another branch (a train head); all of `changed` otherwise. Two parts:
 *   - capped by `max` (`--max`), together and in this order: the changed test files, the branch's own (`mine`)
 *     first, the directory-scanning guards an `examples/` or `docs/**\/*.md` change wakes, then the nearest
 *     tests. The branch's own are never cut, however many they are;
 *   - beyond `max`: the always-run and triggered text guards, the tests `WAKE_RULES` wakes, named tests, tree
 *     scanners, corpus pins and the 3D package's pins (`pins3d`). Each rule has its own budget so a full scanner list leaves room for corpus pins.
 * A test `WAKE_RULES` wakes is only ever added: it leaves every other pick in place, and lengthens the gate.
 * Then the hand-written expectations (`handTests`), which displace nothing either: each changed module's own tests
 * first of all (`OWN_SECS`), the others within `handSecs`. Those that do not fit are `unrun`, and the 3D pins
 * that do not fit theirs `unrun3d`, for `check:quick` to name.
 * Public surface and published sample checks share sampleSecs outside the ordinary slots.
 * unrunSamples names the ones no rule runs. Release compatibility runs for
 * changes to the core type entry graph or the test's imports, beyond all caps.
 * Offline checks use spare named and sample budgets. `tools` reports the selected, skipped and cut suites.
 * `diff` is the unified diff of `src/` against the same base: `lineTests` reads the subjects of its lines. Those
 * tests and the ones of a changed folder (`folderTests`) come after every other rule, each within its own seconds;
 * `unrunSubjects` holds the ones that do not fit.
 * For code under `src/`, every cheap test of how it is put together (`structureTests`) runs besides, whatever the
 * other rules took. `unrunStructure` holds the dearer ones that nothing runs.
 * Before them add the public entry's own test and spend remaining hand-written seconds on the integration
 * regressions. `unrunRegressions` lists the ones still left to CI for the gate's last line.
 * Each extra is `{ file, why, rule }`. The cheap guards in `first` run before the rest.
 */
export function planTests({
  ROOT,
  changed,
  added = undefined,
  mine = changed,
  files,
  related,
  diff = "",
  gone = [],
  max = 20,
  pinSecs = PIN_SECS,
  handSecs = HAND_SECS,
  sampleSecs = SAMPLE_SECS,
  pins3dSecs = PINS_3D_SECS,
  structureSecs = STRUCTURE_SECS,
  // The real-tree comparison runs the same plan with this final pass omitted.
  // The gate always takes the default.
  includeRegressions = true,
  inputs = selectionInputs(ROOT),
  durations = readDurations(ROOT, inputs),
}) {
  // Charge these once, to their own budget, before any other rule spends a slot on them.
  const always = alwaysGuards(files, ROOT);
  const touched = [...changed, ...gone];
  const goneSet = gone.length ? new Set(gone) : null;
  // Resolve against the graph itself. It also contains JS, other TS suffixes
  // and imported data such as the MCP Playground library.
  const sources = touched.filter((f) => !TEST_DIRS.test(f));
  const inputOf = (root) => {
    if (!sources.length) return undefined;
    const deps = guardClosure(ROOT, root, goneSet, inputs);
    const reaches = (f) => f === root || deps.has(f);
    return sources.find((f) => f.endsWith(".ts") && reaches(f)) ?? sources.find(reaches);
  };
  const publicInput = inputOf("src/index.ts");
  const surface = "test/public-surface.test.ts";
  const surfaceInput = touched.find((f) => f === "docs/agents/public-surface.md") ?? publicInput;
  const checkSurface = surfaceInput && files.includes(surface) && !goneSet?.has(surface);
  const readers = publishedSamples(ROOT, touched, files, goneSet, inputs);
  const extraSurface = checkSurface && surfaceInput === publicInput && !publicInput.endsWith(".ts");
  if (extraSurface)
    readers.push({ file: surface, why: `public surface reads ${surfaceInput}`, extra: true, surface: true });
  const samples = pickSamples(readers, checkSurface && !extraSurface && surface, durations, sampleSecs);
  // Reserve only the original selection. Removing a new reader here can
  // turn a family into a small named group and evict an unrelated test.
  const reserved = new Set([...ALWAYS_GUARDS, ...samples.take.filter((s) => !s.extra).map((s) => s.file)]);
  if (checkSurface && !extraSurface) reserved.add(surface);
  // Keep authored tests in their own step. Even a nearby sample or a directory scanner must
  // leave its slot to the next ordinary test when it will run unconditionally.
  const candidates = files.filter((f) => !reserved.has(f));
  const nearest = related.filter((f) => !reserved.has(f) || (changed.includes(f) && !ALWAYS_GUARDS.includes(f)));
  const authored = nearest.filter((f) => changed.includes(f) && mine.includes(f));
  const own = [...authored, ...nearest.filter((f) => changed.includes(f) && !mine.includes(f))];
  const woken = SCANNED_DIRS.filter((s) => changed.some(s.touches));
  const guards =
    woken.length > 0
      ? scanningGuards(
          ROOT,
          woken.map((s) => s.dir),
          candidates,
          SCANNED_DIRS,
          durations,
          inputs,
        ).filter((g) => !own.includes(g.file))
      : [];
  const guardPick = guards.slice(0, Math.max(0, max - own.length));
  const capped = [
    ...own,
    ...guardPick.map((g) => g.file),
    ...nearest.filter((f) => !own.includes(f) && !guardPick.some((g) => g.file === f)),
  ].slice(0, Math.max(max, authored.length));
  const extras = [];
  const selected = (file) => capped.includes(file) || extras.some((e) => e.file === file);
  const addExtras = (rule, list) => {
    for (const g of list) if (!selected(g.file)) extras.push({ file: g.file, why: g.why, rule });
  };
  addExtras("alwaysGuards", always);
  const ignore = "test/ignore-generators.test.ts";
  if (added && files.includes(ignore) && !goneSet?.has(ignore))
    addExtras("wakeRules", [{ file: ignore, why: `new path ${added} may match a generated-artifact pattern` }]);
  if (reserved.has(surface)) addExtras("wakeRules", [{ file: surface, why: `public surface reads ${surfaceInput}` }]);
  addExtras(
    "publishedSamples",
    samples.take.filter((s) => !s.extra),
  );
  addExtras("textGuards", textGuards(ROOT, changed, files, gone, inputs));
  const named = namedTests(changed, candidates, durations);
  addExtras("namedTests", named);
  addExtras("wakeRules", wokenTests(changed, candidates));
  const scans = treeGuards(ROOT, touched, files, TREE_MAX_FILES, TREE_MAX_SECS, durations, inputs);
  addExtras(
    "treeGuards",
    scans.filter((g) => !g.inferred),
  );
  // With no remaining import hits, corpusPins' intersection is empty. Avoid a second
  // scan of the same test folders after discovering the published samples.
  if (nearest.length && changed.some((f) => f.startsWith("src/") && CODE.test(f))) {
    addExtras(
      "corpusPins",
      corpusPins(
        scanningGuards(ROOT, ["examples"], candidates, SCANNED_DIRS, durations, inputs),
        nearest,
        pinSecs,
        durations,
      ),
    );
  }
  const held = new Set([...capped, ...extras.map((e) => e.file)]);
  const threeD = pins3d(ROOT, changed, candidates, durations, held, pins3dSecs, nearest, inputs);
  addExtras("pins3d", threeD.take);
  for (const g of threeD.take) held.add(g.file);
  const unrun = [];
  let handSpent = 0;
  for (const g of handTests(ROOT, changed, candidates, nearest, durations, inputs)) {
    if (held.has(g.file)) continue;
    // A module's own test pays while there is budget, so running it never lets a dearer test in before a later one.
    const fits = handSpent + g.secs <= handSecs && (g.own || !g.pinned);
    if (fits) handSpent += g.secs;
    if (fits || g.own) addExtras("handTests", [g]);
    else unrun.push(g);
  }
  for (const s of samples.take) if (s.extra) addExtras(s.surface ? "wakeRules" : "publishedSamples", [s]);
  // checkPublicTypes opens src/index.ts directly. The test also imports the MCP server and error
  // catalogue. Follow both graphs, including type-only imports and re-exports.
  // Add it after the capped picks so the usual test batch pays for it without displacing another test.
  const compat = "test/release-compat.test.ts";
  if (sources.length && files.includes(compat) && !selected(compat)) {
    const by = publicInput ?? inputOf(compat);
    if (by) addExtras("wakeRules", [{ file: compat, why: `release compatibility reads ${by}` }]);
  }
  const tools = pickTools(
    offlineChecks(ROOT, files, touched, goneSet ?? new Set(), inputs),
    new Set([...capped, ...extras.map((e) => e.file)]),
    named,
    samples.left,
    durations,
  );
  addExtras("offlineChecks", tools.extra);
  // Finish every original pick first. Keep the time already charged for a module's own
  // tests. Only the mandatory export inventory can be added without time left.
  const regressions = includeRegressions
    ? integrationChecks(touched, related, files, goneSet, selected, durations, handSecs - handSpent)
    : { take: [], cut: [] };
  addExtras("wakeRules", regressions.take);
  // A scan can also be a hand-written reader. Taking it out of that queue early can
  // admit a costlier test and displace another reader further down the queue.
  addExtras(
    "treeGuards",
    scans.filter((g) => g.inferred),
  );
  // Last of all, so the tests of a change's folder and of its lines displace no pick above.
  const heldNow = [...capped, ...extras.map((e) => e.file)];
  const folder = folderTests(touched, related, durations, new Set(heldNow));
  const lines = lineTests(diff, related, durations, new Set([...heldNow, ...folder.take.map((g) => g.file)]));
  // Chosen apart from every rule, and added once all have chosen: it can only lengthen the list.
  const structure = structureTests(ROOT, touched, files, durations, inputs, Infinity);
  addExtras(
    "structureTests",
    structure.filter((g) => g.secs <= structureSecs),
  );
  addExtras("folderTests", folder.take);
  addExtras("lineTests", lines.take);
  const subjectCut = [...folder.cut, ...lines.cut].filter((g) => !selected(g.file));
  const cheap = (e) =>
    e.rule === "alwaysGuards" ||
    (["textGuards", "treeGuards", "structureTests"].includes(e.rule) &&
      (durations[e.file] ?? UNKNOWN_SCAN_SECS) < FIRST_SECS);
  const first = extras.filter(cheap).map((e) => e.file);
  const picked = [...extras.map((e) => e.file), ...capped];
  const cuts = [...samples.cut, ...tools.cut].map((g) => g.file);
  const unrunRegressions = regressions.cut.filter((f) => !selected(f));
  cuts.push(...unrunRegressions);
  const structureCut = structure.filter((g) => !selected(g.file));
  cuts.push(...structureCut.map((g) => g.file));
  const total = new Set([...related, ...guards.map((g) => g.file), ...picked, ...cuts]).size;
  // The hand-written rule may still run one the 3D budget cut, and never names one the 3D rule names.
  const unrun3d = threeD.cut.filter((g) => !picked.includes(g.file));
  const reported = new Set([...picked, ...unrun3d.map((g) => g.file), ...tools.cut.map((g) => g.file)]);
  const unrunSamples = samples.cut.filter((g) => !reported.has(g.file));
  for (const g of unrunSamples) reported.add(g.file);
  const left = unrun.filter((g) => !reported.has(g.file));
  for (const g of left) reported.add(g.file);
  const unrunStructure = structureCut.filter((g) => !reported.has(g.file));
  for (const g of unrunStructure) reported.add(g.file);
  const unrunSubjects = [];
  for (const g of subjectCut) {
    if (reported.has(g.file)) continue;
    reported.add(g.file);
    unrunSubjects.push(g);
  }
  return {
    own,
    authored,
    woken,
    guards,
    guardPick,
    extras,
    picked,
    first,
    total,
    unrun: left,
    unrunStructure,
    unrunSubjects,
    unrunRegressions,
    unrun3d,
    unrunSamples,
    tools,
  };
}

// ---- which deterministic CI steps a change set needs -----------------------------------------
/**
 * The files under a test folder that generators read: code. `gen:test-index` reads every `test/**\/*.ts`
 * (its `INDEX_PATHSPECS`) and `gen:surface` scans every code file for consumers (its `EXTS`), which
 * `test/gate-select.test.ts` holds this to, so a test file added, removed, renamed, re-headed or re-imported
 * can move `test/INDEX.md` or `public-surface.md`. `gen:workspace-seams` also reads
 * `test/workspace-seams.allow.ts`. `gen:module-map` reads no test code.
 */
export const GENERATOR_READS = /\.(ts|tsx|mts|js|mjs|vue)$/;

/**
 * Every generated artifact: `GENERATORS` (`scripts/generators.ts`) as the local-gate hook reads it, from the
 * JSON `gen:generated-artifacts` renders for plain Node. Empty when that JSON cannot be read.
 */
export const generatedArtifacts = (ROOT) => new Set(Object.keys(hookArtifacts(ROOT)));

/**
 * Whether `check:drift` runs: unless every changed path (`gone` included) is a test-folder file no generator
 * reads or writes, such as a fixture, a snapshot or a JSON record. Code under a test folder is an input
 * (`GENERATOR_READS`); `artifacts` (`generatedArtifacts`) are the outputs, `test/INDEX.md` among them.
 */
export const driftWanted = (changed, artifacts = new Set()) =>
  changed.some((f) => !TEST_DIRS.test(f) || GENERATOR_READS.test(f) || artifacts.has(f));

/**
 * The type entries of the root `package.json` `exports` (`./dist/*.d.ts`) missing at `ROOT`. The dev
 * typecheck and each workspace's resolve the core through them, so without `npm run build` tsc fails on
 * every import of the package. Empty when the manifest cannot be read.
 */
export function missingBuild(ROOT) {
  let pkg;
  try {
    pkg = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8"));
  } catch {
    return [];
  }
  const types = Object.values(pkg.exports ?? {})
    .map((e) => (typeof e === "object" && e !== null ? e.types : undefined))
    .filter((t) => typeof t === "string");
  return [...new Set(types)].filter((t) => !existsSync(join(ROOT, t)));
}

/**
 * The untracked files CI will not have. A generator that reads `git ls-files` (`module-map`, `test-index`) cannot
 * see them, so drift passes here and goes red there; a test finds its forgotten fixture here and not there.
 * A linked `node_modules` (a worktree that borrows another checkout's) shows as an untracked file and is not one.
 */
export const unseenFiles = (untracked) =>
  untracked.filter((f) => !f.startsWith(".claude/worktrees/") && !/(?:^|\/)node_modules$/.test(f));

/** The tools the gate runs through `npx`. */
export const GATE_TOOLS = ["@biomejs/biome", "typescript", "tsx", "vitest"];

/**
 * The gate's tools whose installed version is not the one `package-lock.json` pins, as
 * `{ name, locked, installed, at }` (`installed` null when absent): found as Node finds them, so a worktree
 * that borrows another checkout's `node_modules` is judged by what it really runs (RM9.343). Empty when there
 * is no lockfile to compare with; a tool the lockfile does not list is skipped.
 */
export function wrongTools(ROOT, names = GATE_TOOLS) {
  let locked;
  try {
    locked = JSON.parse(readFileSync(join(ROOT, "package-lock.json"), "utf8")).packages ?? {};
  } catch {
    return [];
  }
  const out = [];
  for (const name of names) {
    const want = locked[`node_modules/${name}`]?.version;
    if (want === undefined) continue;
    let at = null;
    for (let dir = ROOT; ; dir = dirname(dir)) {
      const p = join(dir, "node_modules", name, "package.json");
      if (existsSync(p)) at = p;
      if (at !== null || dirname(dir) === dir) break;
    }
    const installed = at === null ? null : JSON.parse(readFileSync(at, "utf8")).version;
    if (installed !== want) out.push({ name, locked: want, installed, at: at === null ? null : dirname(at) });
  }
  return out;
}

/**
 * Whether Node `version` is in a `package.json` engines `range` of `^a.b.c` and `>=a.b.c` parts joined by `||`. A range
 * written any other way counts as met: the build itself then says.
 */
export function nodeMeets(version, range) {
  const nums = (v) => v.replace(/^v/, "").split(".").map(Number);
  const have = nums(version);
  return range.split("||").some((part) => {
    const m = /^\s*(\^|>=)\s*(\d+(?:\.\d+){0,2})\s*$/.exec(part);
    if (m === null) return true;
    const want = nums(m[2]);
    if (m[1] === "^" && have[0] !== want[0]) return false;
    for (const [i, n] of want.entries()) if (have[i] !== n) return have[i] > n;
    return true;
  });
}

/** The Node range the playground's Vite asks for, off the lockfile, when Node `version` is outside it; else undefined. */
export function playgroundNodeMissing(ROOT, version = process.version) {
  let range;
  try {
    const { packages } = JSON.parse(readFileSync(join(ROOT, "package-lock.json"), "utf8"));
    range = (packages["playground/node_modules/vite"] ?? packages["node_modules/vite"])?.engines?.node;
  } catch {}
  return range === undefined || nodeMeets(version, range) ? undefined : range;
}

/**
 * The `node_modules` folders of the checkout (the root's and each workspace's, as the lockfile lists them) that are
 * links, as `{ path, real }` (`real` null when the link is broken). `npm ci` empties the folder it finds there, through
 * the link: in a worktree that borrows the main checkout's packages it deletes the main checkout's.
 * Node reports a Windows junction as a symbolic link.
 */
export function linkedModules(ROOT) {
  let dirs = [];
  try {
    const { packages } = JSON.parse(readFileSync(join(ROOT, "package-lock.json"), "utf8"));
    dirs = Object.keys(packages ?? {}).filter((d) => d !== "" && !d.split("/").includes("node_modules"));
  } catch {}
  const out = [];
  for (const dir of ["", ...dirs]) {
    const path = join(ROOT, dir, "node_modules");
    if (!lstatSync(path, { throwIfNoEntry: false })?.isSymbolicLink()) continue;
    let real = null;
    try {
      real = realpathSync(path);
    } catch {}
    out.push({ path, real });
  }
  return out;
}
