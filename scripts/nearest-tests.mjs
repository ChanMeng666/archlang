/**
 * The nearest tests to a set of changed files, by import distance: the graph `check:quick`
 * (`scripts/check-quick.mjs`) runs its local test pass on, shared with the nightly mutant sampler
 * (`scripts/mutants.mjs`), which runs the nearest tests of the one file it mutated. Zero
 * dependencies, plain Node. The quick gate supplies the deletions from its branch diff.
 *
 * `nearestTests(ROOT, changed, deleted)` returns the changed test files, then the tests that import a changed
 * file (or open a changed doc or data file by name; a `README.md` or `CHANGELOG.md` only by a path
 * that resolves to it), nearest first by import distance. The caller cuts the list.
 */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join, posix } from "node:path";

export const TEST_DIRS = /^(test|playground\/test|packages\/[^/]+\/test|editors\/vscode\/test)\//;
export const isTest = (f) => TEST_DIRS.test(f) && f.endsWith(".test.ts");
export const CODE = /\.(ts|tsx|mts|cts|js|mjs|cjs)$/;

// NUL-delimited paths keep non-ASCII names literal on both sides of an import.
export const gitPaths = (ROOT, ...args) =>
  execFileSync("git", args, { cwd: ROOT, encoding: "utf8" }).split("\0").filter(Boolean);

// Static and regex-based on purpose: it only RANKS tests for a local run, CI runs them all.
const ALIAS = {
  archlang: "src/index.ts",
  "@chanmeng666/archlang": "src/index.ts",
  "@chanmeng666/archlang/link": "src/cli/link.ts",
};
export const SPEC = /(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s+)["']([^"']+)["']/g;

/**
 * The repository path `spec` names in `fromFile`, or null. `gone` holds paths deleted from the tree that
 * still count: an import is read as naming one only when no file that exists answers it.
 */
export function resolveSpec(ROOT, fromFile, spec, gone = null) {
  return withDeletions(
    onDisk(fromFile, spec, (p) => existsSync(join(ROOT, p))),
    gone,
  );
}

// Keep the unresolved candidates in priority order for walks that also see deletions.
function onDisk(fromFile, spec, exists) {
  if (ALIAS[spec]) return ALIAS[spec];
  if (!spec.startsWith(".")) return null;
  const base = posix.normalize(posix.join(posix.dirname(fromFile), spec));
  const stem = base.replace(/\.(js|mjs|cjs|ts)$/, "");
  const paths = [base, `${stem}.ts`, `${stem}.tsx`, `${stem}.mts`, `${stem}.mjs`, `${stem}.js`, `${base}/index.ts`];
  return paths.find(exists) ?? paths;
}

const withDeletions = (hit, gone) => (Array.isArray(hit) ? (hit.find((p) => gone?.has(p)) ?? null) : hit);

const specifiers = (text) => [...text.matchAll(SPEC)].map((m) => m[1]);

/**
 * One immutable checkout per selection. Share only facts about files, never a change set,
 * filtered file list or budget. Callers that edit the tree must start a new snapshot.
 * `derive` keys by a stable function of (text, path) so the type and value walks stay distinct.
 */
export function selectionInputs(ROOT, files, read = readFileSync) {
  const contents = new Map();
  const present = new Map();
  const facts = new Map();
  const resolutions = new Map();
  const exists = (file) => {
    if (!present.has(file)) present.set(file, existsSync(join(ROOT, file)));
    return present.get(file);
  };
  const text = (file) => {
    if (!contents.has(file)) {
      try {
        contents.set(file, { value: read(join(ROOT, file), "utf8") });
      } catch (error) {
        contents.set(file, { error });
      }
    }
    const item = contents.get(file);
    if (item.error) throw item.error;
    return item.value;
  };
  const derive = (file, scan) => {
    if (!facts.has(scan)) facts.set(scan, new Map());
    const cache = facts.get(scan);
    if (!cache.has(file)) cache.set(file, scan(text(file), file));
    return cache.get(file);
  };
  // Different walks can see different deletions. Only cache the on-disk answer.
  const resolve = (file, spec, gone) => {
    const key = `${file}\0${spec}`;
    if (!resolutions.has(key)) resolutions.set(key, onDisk(file, spec, exists));
    return withDeletions(resolutions.get(key), gone);
  };
  const specs = (file) => derive(file, specifiers);
  // Resolve test-folder helpers once. Each scanner still restricts them to its own inventory.
  const helperImports = (_, file) =>
    specs(file)
      .filter((s) => s.startsWith(".") && TEST_DIRS.test(posix.join(posix.dirname(file), s)))
      .map((s) => resolve(file, s))
      .filter((dep) => dep && !isTest(dep));
  const helpers = (file) => derive(file, helperImports);
  return { files, exists, text, derive, specs, resolve, helpers, closures: new Map() };
}

/** The folder of the nearest `package.json` above `file` ("" for the repository root). */
function workspaceOf(ROOT, file) {
  let dir = posix.dirname(file);
  while (dir !== "." && dir !== "") {
    if (existsSync(join(ROOT, dir, "package.json"))) return dir;
    dir = posix.dirname(dir);
  }
  return "";
}

/** A single- or double-quoted literal with no space in it: a path a test may open. */
export const QUOTED = /["']([^"'\s]+)["']/g;

/**
 * Whether test `t` reads the changed file `f` whose name (`README.md`, `CHANGELOG.md`, …) is too
 * common to match on alone. A quoted literal ending in the name counts when it resolves to `f`: a
 * `./`/`../` path from the test's folder, any other path from the repository root, and a bare name
 * when `f` sits at the root of the test's own workspace (a `join(ROOT, "README.md")`).
 */
function readsGeneric(ROOT, t, text, f, name) {
  // Plain quotes only: a name in backticks is a comment's, not a path the test opens.
  for (const m of text.matchAll(QUOTED)) {
    const p = m[1];
    if (p !== name && !p.endsWith(`/${name}`)) continue;
    if (p === name) {
      const ws = workspaceOf(ROOT, t);
      if (f === (ws ? `${ws}/${name}` : name)) return true;
    } else if (p.startsWith("./") || p.startsWith("../")) {
      if (posix.normalize(posix.join(posix.dirname(t), p)) === f) return true;
    } else if (posix.normalize(p.replace(/^\//, "")) === f) {
      return true;
    }
  }
  return false;
}

function importGraph(ROOT, gone, inputs) {
  if (!gone.size && inputs.graph) return inputs.graph;
  const inventory = inputs.files ?? gitPaths(ROOT, "ls-files", "-z", "--cached", "--others", "--exclude-standard");
  const tracked = inventory.filter((f) => CODE.test(f) && !f.includes("node_modules/") && !f.startsWith(".claude/"));
  const importers = new Map(); // file -> files that import it
  const testTexts = [];
  for (const f of tracked) {
    let text;
    try {
      text = inputs.text(f);
    } catch (e) {
      // An unstaged deletion still appears in ls-files. Other test read errors must surface.
      if (isTest(f) && e.code !== "ENOENT") throw e;
      continue;
    }
    if (isTest(f)) testTexts.push([f, text]);
    for (const spec of inputs.specs(f)) {
      const target = inputs.resolve(f, spec, gone);
      if (!target) continue;
      if (!importers.has(target)) importers.set(target, new Set());
      importers.get(target).add(f);
    }
  }
  const graph = { importers, testTexts };
  if (!gone.size) inputs.graph = graph;
  return graph;
}

export function nearestTests(ROOT, changed, deleted = [], inputs = selectionInputs(ROOT)) {
  const gone = new Set(deleted);
  const touched = [...changed, ...gone];
  const { importers, testTexts } = importGraph(ROOT, gone, inputs);
  // Keep literal reads specific to this change, outside the cached import graph.
  const readers = new Map();
  // A test that reads a changed non-code file (a doc, an example, AGENTS.md) names it rather than
  // importing it: a test with a string literal ending in the file's name counts as one import away
  // (a mention in a comment does not).
  // A name too common to say which file a test reads (every package has a README.md) counts only
  // when the test's literal resolves to the changed file itself: see `readsGeneric`.
  const GENERIC = new Set(["package.json", "package-lock.json", "README.md", "CHANGELOG.md", "tsconfig.json"]);
  for (const f of touched) {
    if (CODE.test(f)) continue;
    const name = posix.basename(f);
    const generic = GENERIC.has(name);
    for (const [t, text] of testTexts) {
      if (generic ? readsGeneric(ROOT, t, text, f, name) : text.includes(`${name}"`) || text.includes(`${name}'`)) {
        if (!readers.has(f)) readers.set(f, new Set());
        readers.get(f).add(t);
      }
    }
  }
  // Breadth-first from the changed files: a test's distance is how many imports away it sits.
  // A deleted test can be imported by another test, but can never be run itself.
  const order = changed.filter(isTest);
  const seen = new Set(touched);
  let frontier = touched;
  while (frontier.length > 0) {
    const next = [];
    for (const f of frontier.sort()) {
      for (const imp of [...(importers.get(f) ?? []), ...(readers.get(f) ?? [])].sort()) {
        if (seen.has(imp)) continue;
        seen.add(imp);
        if (isTest(imp)) order.push(imp);
        next.push(imp);
      }
    }
    frontier = next;
  }
  return order;
}
