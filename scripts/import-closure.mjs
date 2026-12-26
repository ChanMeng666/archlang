/**
 * What a set of modules really bundles: their imports, followed transitively, read off the sources. `check:quick`
 * asks it two questions (card RM9.602): which files the built playground is made of (`playgroundInputs`), and which
 * core modules decide the geometry the 3D package's pins hold (`core3dModules`). Neither is a list of paths kept by hand.
 *
 * Unlike the ranking walk of `scripts/nearest-tests.mjs`, a comment's import and a type-only one do not count: neither
 * reaches a bundle, and one of either kind joins the core into a single knot. Zero dependencies, plain Node.
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { CODE, resolveSpec } from "./nearest-tests.mjs";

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

/** The specifiers a module's text imports for their values, lazy ones too. */
export function valueImports(text) {
  const code = uncommented(text);
  return [...code.matchAll(STATIC_IMPORT), ...code.matchAll(LAZY_IMPORT)].map((m) => m[1]);
}

const read = (ROOT, f) => {
  try {
    return readFileSync(join(ROOT, f), "utf8");
  } catch {
    return "";
  }
};

/** The repository files `roots` reach, themselves included. `aliases` maps a bare specifier to a repository file. */
export function importClosure(ROOT, roots, aliases = {}) {
  const seen = new Set();
  const queue = [...roots];
  while (queue.length > 0) {
    const f = queue.pop();
    if (seen.has(f) || !existsSync(join(ROOT, f))) continue;
    seen.add(f);
    if (!CODE.test(f)) continue;
    for (const raw of valueImports(read(ROOT, f))) {
      const spec = raw.replace(/[?#].*$/, ""); // `?raw`
      const to = Object.hasOwn(aliases, spec)
        ? aliases[spec]
        : spec.startsWith(".")
          ? resolveSpec(ROOT, f, spec)
          : null;
      if (to !== null) queue.push(to);
    }
  }
  return seen;
}

const VITE = "playground/vite.config.js";
/** The source a file of the built core comes from: tsup keeps the path under `src/`. */
const builtFrom = (f) => (f.startsWith("dist/") ? f.replace(/^dist\//, "src/").replace(/\.js$/, ".ts") : f);

/** `playground/vite.config.js`'s aliases, each to the source it is built from. */
export function playgroundAliases(ROOT) {
  const out = {};
  for (const m of read(ROOT, VITE).matchAll(/^\s*"?([@\w/-]+)"?:\s*resolve\(__dirname,\s*"\.\.\/([^"]+)"\)/gm))
    out[m[1]] = builtFrom(m[2]);
  return out;
}

/**
 * Every file whose change can move the size of the built playground: what its two pages' scripts reach, the core's
 * build entries that decide its chunks, and what the build and the measurement themselves are made of. Empty where
 * there is no playground.
 */
export function playgroundInputs(ROOT) {
  if (!existsSync(join(ROOT, VITE))) return new Set();
  const pages = ["playground/index.html", "playground/embed.html"];
  const scripts = pages.flatMap((p) =>
    [...read(ROOT, p).matchAll(/<script type="module"[^>]*\bsrc="\/([^"]+)"/g)].map((m) => `playground/${m[1]}`),
  );
  // The entries that split `dist/` into the chunks the page takes. The CLI's are no part of the page.
  const entries = [...read(ROOT, "tsup.config.ts").matchAll(/"(src\/(?!cli\b)[^"]+\.ts)"/g)].map((m) => m[1]);
  const tools = [VITE, "tsup.config.ts", "scripts/embed-path-size.mjs"];
  return new Set([
    ...importClosure(ROOT, [...scripts, ...entries, ...tools], playgroundAliases(ROOT)),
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
export function taken3d(ROOT, files) {
  const names = new Set();
  for (const f of files) {
    if (!f.startsWith(SRC_3D) || !CODE.test(f)) continue;
    const text = uncommented(read(ROOT, f));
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
export function core3dModules(ROOT, files) {
  const names = taken3d(ROOT, files);
  const roots = [];
  for (const m of uncommented(read(ROOT, CORE_ROOT)).matchAll(/^export\s*\{([^}]*)\}\s*from\s*"([^"]+)"/gm)) {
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
    roots.map((spec) => resolveSpec(ROOT, CORE_ROOT, spec)).filter((f) => f !== null),
  );
}
