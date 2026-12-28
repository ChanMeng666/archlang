/**
 * What a set of modules really bundles: their imports, followed transitively, read off the sources. `check:quick`
 * uses it for offline tool checks, the built playground (`playgroundInputs`) and the core modules that decide
 * the geometry the 3D package's pins hold (`core3dModules`).
 *
 * Unlike the ranking walk of `scripts/nearest-tests.mjs`, a comment's import and a type-only one do not count: neither
 * reaches a bundle, and one of either kind joins the core into a single knot. Zero dependencies, plain Node.
 */
import { CODE, selectionInputs } from "./nearest-tests.mjs";

/** A string, kept as it is, or a comment. This does not lex regular expressions. A single or double
 * quote in one can pair within its line, and a backtick can pair across lines like a template. */
const STRING_OR_COMMENT =
  /("(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|`(?:\\[\s\S]|[^`\\])*`)|\/\*[\s\S]*?\*\/|\/\/[^\n]*/g;
/** `text` with its comments blanked, line ends kept. */
const uncommented = (text) => text.replace(STRING_OR_COMMENT, (all, str) => str ?? all.replace(/[^\n]/g, " "));

/**
 * A statement at the start of a line, `import type` and `export type` left out. Between the keyword and `from` stand
 * names, braces, commas and `*`, never a bracket or a quote. Read it off uncommented text.
 */
const STATIC_IMPORT = /^(?:import|export)\b(?!\s+type\b)(?:[^"'`;()=]*?\bfrom\b)?\s*["']([^"'\n]+)["']/gm;
/** `import("./x.js")`. */
const LAZY_IMPORT = /\bimport\(\s*["']([^"'\n]+)["']/g;

// Keep the bindings as well as the specifiers: the tool walk narrows named
// re-exports while the core and playground walks follow the whole entry.
function statements(text) {
  const code = uncommented(text);
  const eager = [...code.matchAll(STATIC_IMPORT)];
  const lazy = [...code.matchAll(LAZY_IMPORT)];
  return { eager, lazy, specs: [...eager, ...lazy].map((m) => m[1]) };
}

/** The specifiers a module's text imports for their values, lazy ones too. */
export function valueImports(text) {
  return statements(text).specs;
}

function read(inputs, f, scan) {
  let text;
  try {
    text = inputs.text(f);
  } catch {
    return scan ? scan("") : "";
  }
  return scan ? inputs.derive(f, scan) : text;
}

/** The repository files `roots` reach, themselves included. Reuse `cache` only within one graph. */
export function importClosure(
  ROOT,
  roots,
  aliases = {},
  { gone, cache, entries, inputs = selectionInputs(ROOT) } = {},
) {
  const seen = new Set();
  const queue = [...roots];
  const barrels = new Set();
  while (queue.length > 0) {
    const f = queue.pop();
    if (seen.has(f)) continue;
    let edges = cache?.get(f);
    if (!edges) {
      if (!inputs.exists(f) && !gone?.has(f)) continue;
      edges = { deps: [], entries: [] };
      const imports = CODE.test(f) ? read(inputs, f, statements) : undefined;
      for (const raw of new Set(imports?.specs)) {
        const spec = raw.replace(/[?#].*$/, ""); // `?raw`
        const to = Object.hasOwn(aliases, spec)
          ? aliases[spec]
          : spec.startsWith(".")
            ? inputs.resolve(f, spec, gone)
            : null;
        if (to === null) continue;
        const named = entries?.has(to) && namedSources(inputs, imports, spec, to, gone);
        if (named) {
          edges.entries.push(to);
          edges.deps.push(...named);
        } else edges.deps.push(to);
      }
      cache?.set(f, edges);
    }
    seen.add(f);
    queue.push(...edges.deps);
    for (const entry of edges.entries) barrels.add(entry);
  }
  for (const entry of barrels) seen.add(entry);
  return seen;
}

/**
 * A named import from a public entry reaches its implementation, not every other export.
 * Keep the entry's own imports too (e.g. parse lives in src/index.ts). A namespace,
 * dynamic import or unfamiliar binding falls back to the whole entry.
 */
function namedSources(inputs, imports, spec, entry, gone) {
  if (imports.lazy.some((m) => m[1] === spec)) return;
  const names = new Set();
  for (const m of imports.eager) {
    if (m[1] !== spec) continue;
    const binding = /^import\s*\{([^}]*)\}/.exec(m[0]);
    if (!binding) return;
    for (const part of binding[1].split(",")) names.add(part.trim().split(/\s+as\s+/)[0]);
  }
  if (!names.size) return;
  const deps = [];
  for (const m of read(inputs, entry, statements).eager) {
    const list = /^export\s*\{([^}]*)\}/.exec(m[0]);
    if (
      list &&
      !list[1].split(",").some((p) =>
        names.has(
          p
            .trim()
            .split(/\s+as\s+/)
            .at(-1),
        ),
      )
    )
      continue;
    const dep = inputs.resolve(entry, m[1], gone);
    if (dep) deps.push(dep);
  }
  return deps;
}

const VITE = "playground/vite.config.js";
/** The source a file of the built core comes from: tsup keeps the path under `src/`. */
const builtFrom = (f) => (f.startsWith("dist/") ? f.replace(/^dist\//, "src/").replace(/\.js$/, ".ts") : f);

/** `playground/vite.config.js`'s aliases, each to the source it is built from. */
export function playgroundAliases(ROOT, inputs = selectionInputs(ROOT)) {
  const out = {};
  for (const m of read(inputs, VITE).matchAll(/^\s*"?([@\w/-]+)"?:\s*resolve\(__dirname,\s*"\.\.\/([^"]+)"\)/gm))
    out[m[1]] = builtFrom(m[2]);
  return out;
}

/**
 * Every file whose change can move the size of the built playground: what its two pages' scripts reach, the core's
 * build entries that decide its chunks, and what the build and the measurement themselves are made of. Empty where
 * there is no playground.
 */
export function playgroundInputs(ROOT, inputs = selectionInputs(ROOT)) {
  if (!inputs.exists(VITE)) return new Set();
  const pages = ["playground/index.html", "playground/embed.html"];
  const scripts = pages.flatMap((p) =>
    [...read(inputs, p).matchAll(/<script type="module"[^>]*\bsrc="\/([^"]+)"/g)].map((m) => `playground/${m[1]}`),
  );
  // The entries that split `dist/` into the chunks the page takes. The CLI's are no part of the page.
  const entries = [...read(inputs, "tsup.config.ts").matchAll(/"(src\/(?!cli\b)[^"]+\.ts)"/g)].map((m) => m[1]);
  const tools = [VITE, "tsup.config.ts", "scripts/embed-path-size.mjs"];
  return new Set([
    ...importClosure(ROOT, [...scripts, ...entries, ...tools], playgroundAliases(ROOT, inputs), { inputs }),
    ...pages,
    "package.json",
    "package-lock.json",
    "playground/package.json",
    // The target and the settings each tree is compiled with.
    "tsconfig.json",
    "playground/tsconfig.json",
    "packages/archlang-3d/tsconfig.json",
    "playground/e2e/startup-chunks.baseline.json",
  ]);
}

const CORE_ROOT = "src/index.ts";
const SRC_3D = "packages/archlang-3d/src/";
const CORE = "@chanmeng666/archlang";
/**
 * Taken by a named import, these feed the command line and the replay page, not the shape: the plan's own drawing, the
 * strip's numbers, the lint profile. A pin over a replay page can still move with one, and that is left to CI.
 * Read off the namespace (`core.describe`), one does feed the shape: a storey's slab, a step's drop, the wall a roof
 * follows, a headroom.
 */
const READOUTS = new Set(["compile", "describe", "lint"]);

/** What the 3D package's modules take from the core by value: named imports, `core.x` and `(core as …).x`. */
export function taken3d(ROOT, files, inputs = selectionInputs(ROOT)) {
  const names = new Set();
  for (const f of files) {
    if (!f.startsWith(SRC_3D) || !CODE.test(f)) continue;
    const text = read(inputs, f, uncommented);
    for (const m of text.matchAll(/^import\s*\{([^}]*)\}\s*from\s*["']([^"']+)["']/gm)) {
      if (m[2] !== CORE) continue;
      for (const part of m[1].split(",")) {
        const name = part.trim().split(/\s+as\s+/)[0];
        if (name !== "" && !name.startsWith("type ") && !READOUTS.has(name)) names.add(name);
      }
    }
    for (const m of text.matchAll(/^import\s*\*\s*as\s+(\w+)\s+from\s*["']([^"']+)["']/gm)) {
      if (m[2] !== CORE) continue;
      const reads = new RegExp(`(?<![\\w.$])(?:${m[1]}|\\(\\s*${m[1]}\\s+as\\b[^()]*\\))\\s*\\.\\s*(\\w+)`, "g");
      for (const r of text.matchAll(reads)) names.add(r[1]);
    }
  }
  return names;
}

/**
 * The core modules that decide the geometry the 3D package builds: those that declare what it takes from the core by
 * value (`taken3d`), and all they reach. `files` is the tracked file list.
 */
export function core3dModules(ROOT, files, inputs = selectionInputs(ROOT)) {
  const names = taken3d(ROOT, files, inputs);
  const roots = [];
  for (const m of read(inputs, CORE_ROOT, uncommented).matchAll(/^export\s*\{([^}]*)\}\s*from\s*"([^"]+)"/gm)) {
    const exported = m[1].split(",").map((p) =>
      p
        .trim()
        .split(/\s+as\s+/)
        .at(-1),
    );
    // `lint`'s module also holds the default profile, which the walk reads: the rules decide no shape.
    if (exported.some((n) => names.has(n)) && !exported.some((n) => READOUTS.has(n) && !names.has(n))) roots.push(m[2]);
  }
  return importClosure(
    ROOT,
    roots.map((spec) => inputs.resolve(CORE_ROOT, spec)).filter((f) => f !== null),
    {},
    { inputs },
  );
}
