/** The build entry whose imports are the compiler chunk (src/compile-path.ts, tsup.config.ts). */
export const ENTRY = "compile-path.js";

/**
 * The built core's files that make the playground's `compiler` chunk, read off the build itself:
 * `index.js` and the chunks `compile-path.js` imports, transitively. vite.config.js puts exactly
 * these in the `compiler` chunk. `compile-path.js` is a build entry (src/compile-path.ts, card
 * RM0.7f) that names what that chunk serves (`compileDrawing`, `THEMES`; `lint` left it at
 * card EB.2, `compile` at card 3.19, `describe()` at card RM9.285), so esbuild split the shared code by it: what it reaches is in the
 * chunks it imports, and what only the rest of `index.js` reaches (`finish`, `repair`, `lint`,
 * `toDxf`, `planToJson`, …; a second build entry, src/first-use-path.ts, splits that again) is in
 * chunks that `index.js` imports and this walk does not take. Those, and anything else under dist/
 * (`cli/review.js`, the Checks overlay's review sheet, and the chunk holding its code), are reached
 * only by lazy imports and load with the lazy chunk that uses them. `index.js` holds only imports
 * and exports; it is in the set, its imports are not followed. `compile-path.js` holds only imports
 * and exports too; the compiler door imports it (`archlang/compile-path`, card 3.19: the
 * `compileDrawing` it serves is no export of `index.js`), so it is in the set, second.
 *
 * The walk reads `import … from "./x.js"` and `import "./x.js"` lines. A re-export
 * (`export … from "./x.js"`) would pull a file in that the walk does not follow, so the core would
 * be split across chunks without a word: it is refused, loudly, instead (in `index.js` too). A
 * dist/ that has `index.js` but no `compile-path.js` is a build from before card RM0.7f, refused
 * as well: walking `index.js` instead would put the whole core back in the chunk without a word.
 * Pure over `read`/`exists` so `playground/test/core-files.test.ts` can hold it to that.
 *
 * @param {(rel: string) => string} read the text of a file under dist/, by its relative path
 * @param {(rel: string) => boolean} exists whether that file exists
 * @returns {Set<string>} the relative paths, `index.js` first
 */
export function coreFiles(read, exists) {
  const seen = new Set();
  const refuseReexport = (rel, text) => {
    const reexport = /^export\s[^;]*?from\s*"\.\/([\w./-]+)";?$/m.exec(text);
    if (reexport)
      throw new Error(
        `playground/scripts/core-files.mjs: dist/${rel} re-exports from "./${reexport[1]}"; the compiler chunk ` +
          "is found by following imports only. Follow re-exports here too (and check what lands in `compiler`).",
      );
  };
  const visit = (rel) => {
    if (seen.has(rel) || !exists(rel)) return;
    seen.add(rel);
    const text = read(rel);
    refuseReexport(rel, text);
    for (const m of text.matchAll(/^import\s(?:[^;]*?from\s*)?"\.\/([\w.-]+\.js)";?$/gm)) visit(m[1]);
  };
  if (!exists("index.js")) return seen;
  if (!exists(ENTRY))
    throw new Error(
      `playground/scripts/core-files.mjs: dist/${ENTRY} is missing beside dist/index.js; rebuild the core ` +
        "(`npm run build` in the repo root): the compiler chunk is the walk from it.",
    );
  seen.add("index.js");
  refuseReexport("index.js", read("index.js"));
  visit(ENTRY);
  return seen;
}

/** The build entry whose imports beyond the compiler chunk are the `describe` chunk (src/describe-path.ts). */
export const DESCRIBE_ENTRY = "describe-path.js";

/**
 * The built core's files that make the playground's `describe` chunk (card RM9.285): the chunks
 * `describe-path.js` imports, transitively, that are not the compiler chunk's, and the entry itself,
 * which the door (playground/src/describe-core.ts) imports as the compiler's door imports
 * `compile-path.js`. The page loads them once a plan is drawn; the embed page loads none.
 * Pure over `read`/`exists`.
 *
 * @param {(rel: string) => string} read the text of a file under dist/, by its relative path
 * @param {(rel: string) => boolean} exists whether that file exists
 * @param {ReadonlySet<string>} compiler the compiler chunk's files ({@link coreFiles})
 * @returns {Set<string>} the relative paths, the entry first; empty when there is no build
 */
export function describeFiles(read, exists, compiler) {
  const files = entryFiles(DESCRIBE_ENTRY, "the describe chunk", read, exists, compiler);
  return exists("index.js") ? new Set([DESCRIBE_ENTRY, ...files]) : files;
}

/** The build entry of the `opening-core` chunk (src/opening-measure.ts). */
export const OPENING_ENTRY = "opening-measure.js";

/** The modules that chunk loads: measured jambs with the nearest-name hints, and what only a plan with a roof, an
 *  island with stools, a tall cabinet with sections, lengths in feet and inches, an opening that is refused where it
 *  stands, or dimensions on a side only an arc can tell runs. */
export const OPENING_MODULES = [
  ["src/opening-measure.ts", "src/opening-anchor.ts", "src/near-name.ts", "src/geometry/opening-jambs.ts"],
  [
    "src/elements/roof-body.ts",
    "src/elements/roof-window-body.ts",
    "src/elements/roof-edges.ts",
    "src/elements/roof-dormers.ts",
    "src/roof-circuit.ts",
    "src/geometry/roof-plane.ts",
    "src/elements/seating.ts",
    "src/elements/shower-drain.ts",
    "src/elements/back-line.ts",
    // Why an opening placed by relation is refused, and what to write instead (EMBED-SLIM7).
    "src/opening-refusals.ts",
    // Where a piece refused by `against wall` would stand, and a retaining wall's soil.
    "src/elements/furniture-beside.ts",
    "src/elements/soil-band-cuts.ts",
    "src/elements/cabinet-sections.ts",
  ],
  ["src/written-reading.ts", "src/analyze/written-contacts.ts"],
  ["src/facade-arcs.ts"],
];

/**
 * The built files those modules are in, which vite.config.js swaps for the playground's forwarders
 * (playground/src/opening-reader.ts). Each list has a file to itself: a module of another kind in one of them would be
 * swapped out with it, and one of them elsewhere would stay in the compiler. Either is refused. What parts them is
 * the build entry `src/roof-dormer-tools.ts`, which reaches what they share with the rest of the core.
 * Pure over `read`/`exists`.
 *
 * @param {(rel: string) => string} read the text of a file under dist/, by its relative path
 * @param {(rel: string) => boolean} exists whether that file exists
 * @returns {Set<string>} the relative paths; empty when there is no build
 */
export function openingFiles(read, exists) {
  const files = new Set();
  if (!exists("index.js")) return files;
  const imports = [...read(OPENING_ENTRY).matchAll(/^import\s(?:[^;]*?from\s*)?"\.\/([\w.-]+\.js)";?$/gm)].map(
    (m) => m[1],
  );
  const modules = new Map(
    imports.map((rel) => [rel, [...read(rel).matchAll(/^\/\/ (src\/\S+\.ts)$/gm)].map((m) => m[1]).sort()]),
  );
  for (const wanted of OPENING_MODULES) {
    const file = imports.find((rel) => modules.get(rel).includes(wanted[0]));
    if (file === undefined || modules.get(file).join() !== [...wanted].sort().join())
      throw new Error(
        `playground/scripts/core-files.mjs: ${wanted.join(", ")} are not together in a built file of their own ` +
          `(${file}: ${modules.get(file)?.join(", ")}). Rebuild the core; if it stays, name what they share with the ` +
          "rest of the core in src/roof-dormer-tools.ts.",
      );
    files.add(file);
  }
  return files;
}

/** The build entry whose imports beyond the compiler and describe chunks are the `fix-text` chunk (src/first-use-path.ts). */
export const FIRST_USE_ENTRY = "first-use-path.js";

/**
 * The chunks `entry` imports, transitively, that are not in `stop` (a set whose own imports are all
 * in it, so the walk stops there). The entry itself holds only imports and exports and nothing
 * imports it, so it is not in the set. Empty when there is no `index.js`; a dist/ with `index.js`
 * and no `entry` is refused, as {@link coreFiles} refuses one without `compile-path.js`, and so is a
 * re-export, which the walk would not follow.
 *
 * @param {string} entry the build entry's file under dist/
 * @param {string} chunk what the set makes, for the messages
 * @param {(rel: string) => string} read
 * @param {(rel: string) => boolean} exists
 * @param {ReadonlySet<string>} stop
 * @returns {Set<string>}
 */
function entryFiles(entry, chunk, read, exists, stop) {
  const seen = new Set();
  if (!exists("index.js")) return seen;
  if (!exists(entry))
    throw new Error(
      `playground/scripts/core-files.mjs: dist/${entry} is missing beside dist/index.js; rebuild the ` +
        `core (\`npm run build\` in the repo root): ${chunk} is the walk from it.`,
    );
  const visit = (rel) => {
    if (seen.has(rel) || stop.has(rel) || !exists(rel)) return;
    seen.add(rel);
    const text = read(rel);
    const reexport = /^export\s[^;]*?from\s*"\.\/([\w./-]+)";?$/m.exec(text);
    if (reexport)
      throw new Error(
        `playground/scripts/core-files.mjs: dist/${rel} re-exports from "./${reexport[1]}"; ${chunk} ` +
          "is found by following imports only. Follow re-exports here too (and check what lands in it).",
      );
    for (const m of text.matchAll(/^import\s(?:[^;]*?from\s*)?"\.\/([\w.-]+\.js)";?$/gm)) visit(m[1]);
  };
  visit(entry);
  seen.delete(entry);
  return seen;
}

/**
 * The built core's files that make the playground's `fix-text` chunk (card 3.18): the chunks
 * `first-use-path.js` imports, transitively, that are in neither the compiler chunk nor the
 * `describe` chunk (`loaded`, {@link coreFiles} and {@link describeFiles} together). `first-use-path.js` (src/first-use-path.ts) names what a
 * prompt the header actions copy reads beyond the compiler (`diagnosticToJson`), which since card
 * RM9.447 loads after the first render, through the door playground/src/fix-text.ts.
 * esbuild splits them into chunks by the set of entries that reach each module; vite.config.js
 * puts exactly these files and the door in one chunk, which the actions import dynamically. The compile worker's `lint` was
 * named there too until card 3.19b; it is {@link lintFiles}'s now, which no view-mode render loads.
 * Pure over `read`/`exists`.
 *
 * @param {(rel: string) => string} read the text of a file under dist/, by its relative path
 * @param {(rel: string) => boolean} exists whether that file exists
 * @param {ReadonlySet<string>} loaded the compiler and describe chunks' files
 * @returns {Set<string>} the relative paths, in walk order
 */
export function firstUseFiles(read, exists, loaded) {
  return entryFiles(FIRST_USE_ENTRY, "the fix-text chunk", read, exists, loaded);
}

/** What resolving selected walls needs beyond the compiler, facts and keeps.
 * Lint uses the same resolver. Keep the shared files out of the lint group.
 * @param {(rel: string) => string} read
 * @param {(rel: string) => boolean} exists
 * @param {ReadonlySet<string>} loaded
 */
export function resolverFiles(read, exists, loaded) {
  return entryFiles("resolve-full.js", "the wall resolver", read, exists, loaded);
}

/** The build entry whose imports beyond the compiler, describe and fix-text chunks are the `lint` chunk (src/lint-path.ts). */
export const LINT_ENTRY = "lint-path.js";

/**
 * The built core's files that make the playground's `lint` chunk (card 3.19b): the chunks
 * `lint-path.js` imports, transitively, that are in none of the compiler, `describe` and `fix-text`
 * chunks (`loaded`, {@link coreFiles}, {@link describeFiles} and {@link firstUseFiles} together). `lint-path.js`
 * (src/lint-path.ts) names `lint`, which no view-mode render runs. vite.config.js puts exactly these
 * files in one chunk with the playground's door to them (playground/src/lint-core.ts), which edit
 * mode imports statically and the compile worker imports by that chunk's own URL. Left to the
 * bundler, the door would be inlined into edit mode's chunk, and the worker would then import edit
 * mode's code with it. Pure over `read`/`exists`.
 *
 * @param {(rel: string) => string} read the text of a file under dist/, by its relative path
 * @param {(rel: string) => boolean} exists whether that file exists
 * @param {ReadonlySet<string>} loaded the compiler, describe and fix-text chunks' files
 * @returns {Set<string>} the relative paths, in walk order
 */
export function lintFiles(read, exists, loaded) {
  return entryFiles(LINT_ENTRY, "the lint chunk", read, exists, loaded);
}

/** The build entry whose imports beyond the compiler chunk are the `keep-measures` chunk (src/keep-measures-path.ts). */
export const KEEP_MEASURES_ENTRY = "keep-measures-path.js";

/**
 * The built core's files that make the playground's `keep-measures` chunk (card RM9.627): the entry
 * itself, which its door (playground/src/keep-measures-core.ts) imports, and the chunks it imports,
 * transitively, that are not the compiler chunk's. It names `KEEP_MEASURES`, what measures a plan's
 * keeps, which the compiler chunk's `compile` takes as an argument: each page imports
 * the door dynamically, for a source that needs it (tools-page.ts, keep-measures-page.ts). The `describe`
 * and `lint` chunks, whose resolver hands it in itself, import this chunk. Pure over `read`/`exists`.
 *
 * @param {(rel: string) => string} read the text of a file under dist/, by its relative path
 * @param {(rel: string) => boolean} exists whether that file exists
 * @param {ReadonlySet<string>} compiler the compiler chunk's files ({@link coreFiles})
 * @returns {Set<string>} the relative paths, the entry first; empty when there is no build
 */
export function keepMeasuresFiles(read, exists, compiler) {
  const files = entryFiles(KEEP_MEASURES_ENTRY, "the keep-measures chunk", read, exists, compiler);
  return exists("index.js") ? new Set([KEEP_MEASURES_ENTRY, ...files]) : files;
}

/** The build entry whose imports beyond the compiler and keep-measures chunks are the `edit-advice` chunk
 * (src/edit-advice-path.ts). */
export const EDIT_ADVICE_ENTRY = "edit-advice-path.js";

/**
 * The built core's files that make the playground's `edit-advice` chunk (card RM9.822), with the page's door to them
 * (playground/src/tools-core.ts): what checks an edit, which the embed page, loading the keep measures, never
 * offers. Pure over `read`/`exists`.
 *
 * @param {(rel: string) => string} read the text of a file under dist/, by its relative path
 * @param {(rel: string) => boolean} exists whether that file exists
 * @param {ReadonlySet<string>} loaded the compiler and keep-measures chunks' files
 * @returns {Set<string>} the relative paths, in walk order
 */
export function editAdviceFiles(read, exists, loaded) {
  const files = entryFiles(EDIT_ADVICE_ENTRY, "the edit-advice chunk", read, exists, loaded);
  return exists("index.js") ? new Set([EDIT_ADVICE_ENTRY, ...files]) : files;
}

/**
 * The built file that holds `settleAnnotations` (src/annotation-settle.ts, card RM9.713), which every drawing of the
 * main page runs: of the keep-measures chunk's files, the one that defines it. No build entry names it, since one
 * more entry would cut the whole core differently. It is refused unless it holds that module alone and imports
 * the compiler chunk's files alone: a first drawing would load the rest with it. Pure over `read`/`exists`.
 *
 * @param {(rel: string) => string} read the text of a file under dist/, by its relative path
 * @param {(rel: string) => boolean} exists whether that file exists
 * @param {ReadonlySet<string>} compiler the compiler chunk's files ({@link coreFiles})
 * @param {ReadonlySet<string>} measures the keep-measures chunk's files ({@link keepMeasuresFiles})
 * @returns {string | undefined} its relative path; undefined when there is no build
 */
export function settleFile(read, exists, compiler, measures) {
  if (!exists("index.js")) return undefined;
  const file = [...measures].find((rel) => /^function settleAnnotations\(/m.test(read(rel)));
  const text = file === undefined ? "" : read(file);
  const modules = [...text.matchAll(/^\/\/ (src\/\S+\.ts)$/gm)].map((m) => m[1]);
  const imports = [...text.matchAll(/^(?:import\s(?:[^;]*?from\s*)?|\} from )"\.\/([\w.-]+\.js)";?$/gm)].map(
    (m) => m[1],
  );
  if (modules.join() !== "src/annotation-settle.ts" || imports.some((rel) => !compiler.has(rel)))
    throw new Error(
      `playground/scripts/core-files.mjs: src/annotation-settle.ts is not in a built file of its own (${file}: ` +
        `${modules.join(", ")}). See \`SCENE_RENDERERS\`, src/sheet-table-nodes.ts.`,
    );
  return file;
}

/** The built entry for terrain checks and site limits (src/site-keeps-path.ts). */
export const SITE_KEEPS_ENTRY = "site-keeps-path.js";

/**
 * Walk the reader's imports beyond the compiler and keep measures. Include the files shared
 * with describe so vite.config.js can put that intersection in `site-shared`. The remaining
 * files and playground/src/site-keeps-core.ts form `site-keeps-core`. The page loads it
 * on the first source with terrain or `keep site`, and the worker imports it by its own URL.
 * Pure over `read`/`exists`.
 *
 * @param {(rel: string) => string} read the text of a file under dist/, by its relative path
 * @param {(rel: string) => boolean} exists whether that file exists
 * @param {ReadonlySet<string>} loaded the compiler and keep-measures chunks' files
 * @returns {Set<string>} the relative paths, in walk order
 */
export function siteKeepsFiles(read, exists, loaded) {
  return entryFiles(SITE_KEEPS_ENTRY, "the site-keeps chunk", read, exists, loaded);
}
