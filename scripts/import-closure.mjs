/**
 * What a set of modules really bundles: their imports, followed transitively, read off the sources. `check:quick`
 * asks it which files the built playground is made of (`playgroundInputs`; card RM9.602), so no list of paths is kept by hand.
 *
 * Unlike the ranking walk of `scripts/nearest-tests.mjs`, a comment's import and a type-only one do not count: neither
 * reaches a bundle, and one of either kind joins the core into a single knot. Zero dependencies, plain Node.
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { CODE, resolveSpec } from "./nearest-tests.mjs";

/**
 * A statement at the start of a line (so never a doc comment's), `import type` and `export type` left out. Between the
 * keyword and `from` stand names, braces, commas, `*` and comments, never a bracket or a quote.
 */
const STATIC_IMPORT = /^(?:import|export)\b(?!\s+type\b)(?:[^"'`;()=]*?\bfrom\b)?\s*["']([^"'\n]+)["']/gm;
/** `import("./x.js")`. */
const LAZY_IMPORT = /\bimport\(\s*["']([^"'\n]+)["']/g;
const COMMENT_LINE = /^\s*(?:\/\/|\/?\*).*$/gm;

/** The specifiers a module's text imports for their values, lazy ones too. */
export const valueImports = (text) =>
  [...text.matchAll(STATIC_IMPORT), ...text.replace(COMMENT_LINE, "").matchAll(LAZY_IMPORT)].map((m) => m[1]);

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
    "playground/e2e/startup-chunks.baseline.json",
  ]);
}
