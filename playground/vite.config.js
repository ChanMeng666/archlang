import { defineConfig } from "vite";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  coreFiles,
  describeFiles,
  editAdviceFiles,
  firstUseFiles,
  keepMeasuresFiles,
  lintFiles,
  OPENING_ENTRY,
  openingFiles,
  resolverFiles,
  settleFile,
  siteKeepsFiles,
} from "./scripts/core-files.mjs";

/** The built core's directory, as rolldown spells module ids (forward slashes). */
const CORE_DIST = `${resolve(__dirname, "../dist").replace(/\\/g, "/")}/`;
/** The view path's door to it (src/compiler.ts), which belongs in the same chunk. */
const CORE_DOOR = resolve(__dirname, "src/compiler.ts").replace(/\\/g, "/");
// The built core's files (scripts/core-files.mjs): `index.js` and the chunks `compile-path.js`
// imports (src/compile-path.ts, card RM0.7f: compile, THEMES). Not
// every file under dist/: the chunks only the rest of `index.js` reaches (`finish`, `repair`,
// `lint`, `toDxf`, `planToJson`, `validateIntent`, `completion`, …; split again by
// src/first-use-path.ts, card EB.2, so a copied prompt's share loads apart from edit mode's),
// `cli/review.js` (the Checks overlay's
// review sheet, card P6) and the chunk holding its code are reached only by lazy imports, so they
// stay out of the `compiler` chunk and land in the lazy chunks that use them.
const CORE_FILES = coreFiles(
  (rel) => readFileSync(CORE_DIST + rel, "utf8"),
  (rel) => existsSync(CORE_DIST + rel),
);
const isCompiler = (id) => id === CORE_DOOR || (id.startsWith(CORE_DIST) && CORE_FILES.has(id.slice(CORE_DIST.length)));
// Only the playground defers measured jambs and roofs. All consumers of the
// built core (including describe, lint and both workers) see the same synchronous
// forwarders. Only the private entry reaches their implementations.
const OPENING_CHUNKS = openingFiles(
  (rel) => readFileSync(CORE_DIST + rel, "utf8"),
  (rel) => existsSync(CORE_DIST + rel),
);
for (const file of OPENING_CHUNKS) CORE_FILES.delete(file);
const OPENING_READER = resolve(__dirname, "src/opening-reader.ts").replaceAll("\\", "/");
const OPENING_DOOR = resolve(__dirname, "src/opening-core.ts").replaceAll("\\", "/");
const openingImports = {
  name: "archlang-opening-measure",
  enforce: "pre",
  resolveId(id, importer) {
    const from = importer?.replaceAll("\\", "/");
    if (
      id.startsWith("./") &&
      OPENING_CHUNKS.has(id.slice(2)) &&
      from?.startsWith(CORE_DIST) &&
      from !== CORE_DIST + OPENING_ENTRY &&
      // The files that load together call one another directly.
      !OPENING_CHUNKS.has(from.slice(CORE_DIST.length))
    )
      return OPENING_READER;
  },
};
// What measures a plan's keeps but the site's (src/keep-measures-path.ts, card RM9.627) and the
// playground's door to it (src/keep-measures-core.ts), in one `keep-measures` chunk: the compiler
// takes it as an argument, so both pages load it only for a source that needs it.
const KEEP_MEASURES_FILES = keepMeasuresFiles(
  (rel) => readFileSync(CORE_DIST + rel, "utf8"),
  (rel) => existsSync(CORE_DIST + rel),
  CORE_FILES,
);
// What clears a drawing's printed numbers off one another (src/annotation-settle.ts, card RM9.713), in a chunk of its
// own: the page's first drawing runs it, and the keep measures, which it does not need, import it.
const SETTLE_FILE = settleFile(
  (rel) => readFileSync(CORE_DIST + rel, "utf8"),
  (rel) => existsSync(CORE_DIST + rel),
  CORE_FILES,
  KEEP_MEASURES_FILES,
);
const KEEP_MEASURES_DOOR = resolve(__dirname, "src/keep-measures-core.ts").replace(/\\/g, "/");
const isKeepMeasures = (id) =>
  id === KEEP_MEASURES_DOOR || (id.startsWith(CORE_DIST) && KEEP_MEASURES_FILES.has(id.slice(CORE_DIST.length)));
// What checks an edit (src/edit-advice-path.ts, card RM9.822) and the main page's door to it and the measures
// (src/tools-core.ts), in one `edit-advice` chunk, which imports `keep-measures`: the embed page offers no edit and
// loads the measures alone. The worker imports it by its own URL, so the door must be the chunk's own module.
const EDIT_ADVICE_FILES = editAdviceFiles(
  (rel) => readFileSync(CORE_DIST + rel, "utf8"),
  (rel) => existsSync(CORE_DIST + rel),
  new Set([...CORE_FILES, ...KEEP_MEASURES_FILES]),
);
const TOOLS_DOOR = resolve(__dirname, "src/tools-core.ts").replaceAll("\\", "/");
const isEditAdvice = (id) =>
  id === TOOLS_DOOR || (id.startsWith(CORE_DIST) && EDIT_ADVICE_FILES.has(id.slice(CORE_DIST.length)));
// `describe()`'s built files beyond the compiler's (card RM9.285: src/describe-path.ts) and the
// playground's door to them (src/describe-core.ts), in one `describe` chunk: the page
// loads it once a plan is drawn, so no first drawing waits for it (compilerPathBudget,
// firstUsePathBudget), and the embed page never (embedPathBudget).
const DESCRIBE_FILES = describeFiles(
  (rel) => readFileSync(CORE_DIST + rel, "utf8"),
  (rel) => existsSync(CORE_DIST + rel),
  new Set([...CORE_FILES, ...KEEP_MEASURES_FILES, ...EDIT_ADVICE_FILES]),
);
const DESCRIBE_DOOR = resolve(__dirname, "src/describe-core.ts").replace(/\\/g, "/");
const isDescribe = (id) =>
  id === DESCRIBE_DOOR || (id.startsWith(CORE_DIST) && DESCRIBE_FILES.has(id.slice(CORE_DIST.length)));
// The built core's files a copied prompt reads beyond those two (scripts/core-files.mjs, card
// 3.18): the chunks `first-use-path.js` imports (src/first-use-path.ts: `diagnosticToJson` and the
// catalogue's fix column), with the playground's door to them (src/fix-text.ts), in one `fix-text`
// chunk. Until card RM9.447 the header actions imported it statically and it was the `first-use`
// chunk; they now load it after the first render, so no first use waits for it
// (firstUsePathBudget). What the actions run only on a press (press-core.ts) is no such file, nor,
// since card 3.19b, the compile worker's `lint`.
const FIRST_USE_FILES = firstUseFiles(
  (rel) => readFileSync(CORE_DIST + rel, "utf8"),
  (rel) => existsSync(CORE_DIST + rel),
  new Set([...CORE_FILES, ...KEEP_MEASURES_FILES, ...EDIT_ADVICE_FILES, ...DESCRIBE_FILES]),
);
const FIX_TEXT_DOOR = resolve(__dirname, "src/fix-text.ts").replace(/\\/g, "/");
const isFixText = (id) =>
  id === FIX_TEXT_DOOR || (id.startsWith(CORE_DIST) && FIRST_USE_FILES.has(id.slice(CORE_DIST.length)));
// Walk the site reader back to the compiler and keep measures. Stopping at describe instead
// would let it take the shared geometry helpers and make every survey wait for all of describe.
// Group the intersection first, leaving the reader and its door together in site-keeps-core.
// The page loads this chunk with the first source that writes a site keep or terrain, and the
// compile worker imports it by its own URL (`SITE_KEEPS_URL`), as it does `lint`. The door must be
// the chunk's own module for that URL. `lint` hands the reader in itself, so its chunk imports this one.
const SITE_KEEPS_FILES = siteKeepsFiles(
  (rel) => readFileSync(CORE_DIST + rel, "utf8"),
  (rel) => existsSync(CORE_DIST + rel),
  new Set([...CORE_FILES, ...KEEP_MEASURES_FILES, ...EDIT_ADVICE_FILES]),
);
const SITE_KEEPS_DOOR = resolve(__dirname, "src/site-keeps-core.ts").replace(/\\/g, "/");
const isSiteKeeps = (id) =>
  id === SITE_KEEPS_DOOR || (id.startsWith(CORE_DIST) && SITE_KEEPS_FILES.has(id.slice(CORE_DIST.length)));
// The wall worker uses the public resolvePlan from index.js. Its implementation
// also serves lint. Give that common code its own chunk for a view-mode wall click.
const BEFORE_LINT = new Set([
  ...CORE_FILES,
  ...KEEP_MEASURES_FILES,
  ...EDIT_ADVICE_FILES,
  ...DESCRIBE_FILES,
  ...FIRST_USE_FILES,
  ...SITE_KEEPS_FILES,
]);
const RESOLVER_FILES = resolverFiles(
  (rel) => readFileSync(CORE_DIST + rel, "utf8"),
  (rel) => existsSync(CORE_DIST + rel),
  BEFORE_LINT,
);
const isResolver = (id) => id.startsWith(CORE_DIST) && RESOLVER_FILES.has(id.slice(CORE_DIST.length));
// `lint`'s built files beyond those (card 3.19b: the chunks `lint-path.js` imports,
// src/lint-path.ts) and the playground's door to them (src/lint-core.ts), in one `lint` chunk: edit
// mode imports the door statically, and the compile worker imports that chunk by its own URL
// (`LINT_URL`) for the editor's first request, so a first use in view mode loads none of it
// (firstUsePathBudget). The door must be the chunk's own module: inlined into edit mode's chunk, its
// URL would be edit mode's, which the worker cannot run. The worker reads `lint` from the global the
// door sets when it runs, not from the chunk's exports, whose names the bundler shortens.
const LINT_FILES = lintFiles(
  (rel) => readFileSync(CORE_DIST + rel, "utf8"),
  (rel) => existsSync(CORE_DIST + rel),
  new Set([...BEFORE_LINT, ...RESOLVER_FILES]),
);
const LINT_DOOR = resolve(__dirname, "src/lint-core.ts").replace(/\\/g, "/");
const isLint = (id) => id === LINT_DOOR || (id.startsWith(CORE_DIST) && LINT_FILES.has(id.slice(CORE_DIST.length)));

/*
 * The compiler is its own chunk (`compiler-*.js`, the codeSplitting group below), which main.ts
 * reaches through a dynamic `import("./compiler.js")` on first use, or (imported only, nothing
 * compiled) when the browser is idle (card MP5, ruling MP-D4): a visit on the built-in plan has the drawing, its facts line and its
 * rooms' facts in the HTML, so it needs no compiler to show them. index.html therefore names no
 * `<link rel="modulepreload">` for it (it had one until MP5, which every visit paid for, ~430 KB
 * brotli, whether it used the compiler or not). embed.html imports the core statically, so Vite
 * loads it there at once.
 */

/**
 * pdfkit and every package it imports, which only Download PDF reaches (src/pdf-export.ts): one
 * lazy chunk, `pdfkit`. The list is pdfkit's dependency tree as the lockfile has it; a package
 * missing from it is still loaded only with a PDF, in a chunk of its own name.
 */
const PDF_MODULES =
  /node_modules[\\/](?:pdfkit|fontkit|fflate|linebreak|png-js|@noble[\\/](?:ciphers|hashes)|@swc[\\/]helpers|base64-js|brotli|clone|dfa|fast-deep-equal|pako|restructure|tiny-inflate|tslib|unicode-properties|unicode-trie)[\\/]/;

/** The core's version: the root package.json's, never retyped. */
const coreVersion = () => JSON.parse(readFileSync(resolve(__dirname, "../package.json"), "utf8")).version;

/**
 * Fill index.html's JSON-LD with the values it must not retype: the core's version (the root
 * package.json, the way the docs config reads it) and the archlang.uk node ids it references
 * (`ids` in site-shared/identity.json, the same ids the docs graph defines its nodes by, so a
 * renamed id cannot leave this page pointing at a node nobody defines, as `#chan-meng` once did).
 * Each placeholder is a quoted JSON string, so the file stays valid JSON-LD-shaped text; a
 * placeholder that is missing, or one left unfilled, fails the build.
 *
 * No `sameAs` here: the playground app is a web app, a different entity from the library, so the
 * library's listings (npm, GitHub, marketplaces) belong on the docs `#software` node only. The app
 * points at that node with `isPartOf`/`isBasedOn` instead.
 */
function identityJsonLd() {
  const version = coreVersion();
  const { ids } = JSON.parse(readFileSync(resolve(__dirname, "../site-shared/identity.json"), "utf8"));
  const values = {
    '"%ARCHLANG_VERSION%"': JSON.stringify(version),
    '"%ARCHLANG_ID_WEBSITE%"': JSON.stringify(ids.website),
    '"%ARCHLANG_ID_AUTHOR%"': JSON.stringify(ids.author),
    '"%ARCHLANG_ID_SOFTWARE%"': JSON.stringify(ids.software),
  };
  return {
    name: "archlang-identity-jsonld",
    transformIndexHtml: {
      order: "pre",
      handler(html, ctx) {
        if (!ctx.filename.replace(/\\/g, "/").endsWith("/index.html")) return html;
        let out = html;
        for (const [slot, value] of Object.entries(values)) {
          if (!out.includes(slot)) throw new Error(`vite.config.js: index.html no longer holds ${slot}`);
          out = out.split(slot).join(value);
        }
        if (out.includes('"%ARCHLANG_'))
          throw new Error("vite.config.js: index.html has an unfilled %ARCHLANG_…% value");
        return out;
      },
    },
  };
}

/**
 * Fill index.html's lede (ruling PG-D6, card RM9.875: the sentence beside the plan's name) with the
 * headline from site-shared/doors.json (RM-D477), the one copy every public surface reads, so the
 * page never retypes it. HTML-escaped; a missing slot fails the build.
 */
function headline() {
  const { headline: line } = JSON.parse(readFileSync(resolve(__dirname, "../site-shared/doors.json"), "utf8"));
  const slot = "<!--doors:headline-->";
  const text = line.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  return {
    name: "archlang-headline",
    transformIndexHtml: {
      order: "pre",
      handler(html, ctx) {
        if (!ctx.filename.replace(/\\/g, "/").endsWith("/index.html")) return html;
        if (!html.includes(slot)) throw new Error(`vite.config.js: index.html no longer holds ${slot}`);
        return html.split(slot).join(text);
      },
    },
  };
}

// The playground consumes the *built* core (run `npm run build` in the repo
// root first): `dist/index.js` and the built files beside it (`cli/review.js`, `share.js`,
// `error-catalog.js`), never `src/`. Aliasing to dist/ keeps the published core import path
// honest and avoids re-resolving the source's `.js` ESM specifiers.
export default defineConfig({
  root: __dirname,
  base: "./",
  plugins: [identityJsonLd(), headline(), openingImports],
  resolve: {
    alias: {
      // The review sheet (`arch preview --review`), for the Checks overlay: its own built file,
      // listed before the bare name, which would otherwise match it as a prefix.
      "archlang/review": resolve(__dirname, "../dist/cli/review.js"),
      "archlang/inspect-path": resolve(__dirname, "../dist/inspect-path.js"),
      // The share-link decoder (`@chanmeng666/archlang/share`), likewise before the bare name.
      "archlang/share": resolve(__dirname, "../dist/share.js"),
      // The diagnostic catalogue (messages, causes, examples), for the edit-mode diagnostics panel
      // only (card RM0.7): its own built file, `dist/error-catalog.js` (tsup.config.ts builds it
      // with no shared chunk), likewise before the bare name. `ERROR_CATALOG` imported from
      // `archlang` would land in the `compiler` chunk (the group below captures every statement of
      // the core's shared chunk any chunk uses), ~57 KB gzip on the path every first compile loads.
      // This file is no core file (scripts/core-files.mjs), so it lands in the lazy chunk that
      // needs it. The fix column `diagnosticToJson` reads (`src/error-catalog-fixes.ts`) is in
      // neither: it rides the `fix-text` chunk, which no first use waits for (card RM9.447).
      // e2e/startup-chunks.baseline.json measures the paths.
      "archlang/error-catalog": resolve(__dirname, "../dist/error-catalog.js"),
      // The compiler door's build entry (src/compile-path.ts, card 3.19): `compileDrawing`,
      // which `dist/index.js` does not export, so the compiler chunk carries no error card and no
      // catalogue fix column. A core file (scripts/core-files.mjs), likewise before the bare name.
      "archlang/compile-path": resolve(__dirname, "../dist/compile-path.js"),
      // The site keeps' reader (src/site-keeps-path.ts): a lazy chunk of its own, loaded with the
      // first source that writes `keep site` (src/site-keeps-core.ts), likewise before the bare name.
      "archlang/site-keeps-path": resolve(__dirname, "../dist/site-keeps-path.js"),
      // The lint door's build entry (src/lint-path.ts), for what checks an edit's place (card RM9.704), likewise.
      "archlang/lint-path": resolve(__dirname, "../dist/lint-path.js"),
      // What measures the other keeps (src/keep-measures-path.ts, card RM9.627), likewise.
      "archlang/keep-measures-path": resolve(__dirname, "../dist/keep-measures-path.js"),
      // What checks the page's edits (src/edit-advice-path.ts, card RM9.822), likewise.
      "archlang/edit-advice-path": resolve(__dirname, "../dist/edit-advice-path.js"),
      "archlang/opening-measure": resolve(__dirname, "../dist/opening-measure.js"),
      // What clears the printed numbers off one another (src/annotation-settle.ts, card RM9.713): see SETTLE_FILE.
      "archlang/annotation-settle": resolve(__dirname, `../dist/${SETTLE_FILE}`),
      // The annotations every drawing of the page carries (src/scene-annotations.ts, card RM9.926): a built
      // file of its own, so the first use loads them without the tables and measures beside them.
      "archlang/scene-annotations": resolve(__dirname, "../dist/scene-annotations.js"),
      // The describe door's build entry (src/describe-path.ts, card RM9.285), likewise.
      "archlang/describe-path": resolve(__dirname, "../dist/describe-path.js"),
      // The PDF door's build entry (src/pdf-path.ts, backlog U.18), likewise: the exporter in a
      // chunk of its own, loaded with pdfkit on the first PDF download.
      "archlang/pdf-path": resolve(__dirname, "../dist/pdf-path.js"),
      // Where a name may be cut (src/text-cuts.ts, card RM9.900), likewise: the facts line is on every
      // visit's path, which loads no compiler.
      "archlang/text-cuts": resolve(__dirname, "../dist/text-cuts.js"),
      archlang: resolve(__dirname, "../dist/index.js"),
      // archlang-3d is read from its source, as it always was: its published `exports` name a
      // dist/ this build has no reason to need. The longer key goes first (prefix match).
      "@chanmeng666/archlang-3d/browser": resolve(__dirname, "../packages/archlang-3d/src/browser.ts"),
      "@chanmeng666/archlang-3d": resolve(__dirname, "../packages/archlang-3d/src/index.ts"),
      // The 3D preview tab (preview3d.ts) reads the core through archlang-3d's own import
      // specifier: the same built file, so the lazy chunk shares the startup chunk's core.
      "@chanmeng666/archlang": resolve(__dirname, "../dist/index.js"),
    },
  },
  // The version a report line quotes (src/recovery.ts), in edit mode's chunk: the core's, as above.
  define: { __ARCHLANG_VERSION__: JSON.stringify(coreVersion()) },
  server: {
    fs: { allow: [resolve(__dirname, "..")] },
  },
  // The core's optional Node-only backends (@resvg/resvg-js, clipper2-wasm)
  // are reached only via lazy `import()`s that never run in the browser. Exclude
  // them from dev dep-prebundling so esbuild doesn't try to load their native
  // `.node`/wasm files (the `build.rolldownOptions.external` below covers prod).
  // pdfkit is not one of them here: Download PDF imports its browser build (src/pdf-export.ts).
  optimizeDeps: { exclude: ["@resvg/resvg-js", "clipper2-wasm", "archlang"] },
  build: {
    outDir: "dist",
    emptyOutDir: true,
    modulePreload: {
      // No polyfill: it only fetches the preloads early on a browser that has none of its own
      // (Safari before 17, Firefox before 115), which loads the same modules by its imports. Every
      // page would carry it, and embed.html's budget is the tightest.
      polyfill: false,
      // Both pages already have the compiler and its runtime, or have asked for them, when they request the
      // site reader or the keeps' measures.
      // Keep the parallel preload of the shared geometry, without listing the compiler twice.
      // The embed's script and the header actions import both statically, so nothing they load names them again.
      resolveDependencies: (file, deps, { hostId }) =>
        file.startsWith("assets/opening-core-")
          ? []
          : /^assets\/(site-keeps-core|keep-measures|edit-advice)-/.test(file) ||
              /^assets\/(embed|actions)-/.test(hostId)
            ? deps.filter((dep) => !/^assets\/(compiler|rolldown-runtime)-/.test(dep))
            : deps,
    },
    rolldownOptions: {
      // Two pages: the full playground (index.html) and the chrome-less embed
      // renderer (embed.html) that third-party pages iframe in.
      input: {
        index: resolve(__dirname, "index.html"),
        embed: resolve(__dirname, "embed.html"),
      },
      // The core's Node-only backends (PNG via @resvg/resvg-js, angled-geometry via
      // clipper2-wasm) are reached only through lazy `import()`s that never run in the
      // browser — the playground rasterizes via <canvas>. Externalize them (and node:
      // builtins) so Rolldown doesn't try to bundle native binaries it can't parse. The
      // core's own `import("pdfkit")` is hidden from the bundler and never runs here either:
      // Download PDF hands `toPdf` pdfkit's browser build (src/pdf-export.ts), which is bundled.
      external: [/^node:/, "@resvg/resvg-js", "clipper2-wasm"],
      output: {
        // The built core's compile path in one chunk, `compiler`, whichever page or lazy chunk
        // reaches it (the rest of the core goes with the lazy chunks that use it, card RM0.7f):
        // the startup chunk stays the view path alone (e2e/startup-chunks.baseline.json).
        // Vite's dynamic-import helper is shared by the startup chunk and the core (whose
        // optional Node backends are lazy imports), so it gets a chunk of its own first:
        // left to the bundler it lands in `compiler`, and the startup chunk would then import
        // the whole core statically just to reach it.
        // pdfkit and what it imports (Download PDF's lazy import, src/pdf-export.ts) are a group of
        // their own for the same trap with the bundler's runtime helpers (`__export`,
        // `__commonJS`, …), which the compiler, pdfkit and the 3D chunks all use. No group `test`
        // ever sees that runtime module: left to the automatic split, it was put in the PDF
        // library's chunk (jsPDF then), and the compiler imported all of it (~129 KB gzip)
        // statically on every visit. With the library captured by a group, Rolldown
        // emits the runtime as its own `rolldown-runtime` chunk (~0.4 KB gzip). That placement is
        // a bundler heuristic, not something this config can pin: no group can name the runtime,
        // and a Rolldown upgrade or a new shared dependency may move it again. What holds it is
        // the startup gate (playground/e2e/preview3d.spec.ts, "startup chunks"), which walks the
        // static imports from both pages and fails when pdfkit or another lazy chunk is reached.
        // `fix-text` (cards 3.18, RM9.447) is what a copied prompt reads beyond the compiler
        // (FIRST_USE_FILES above); `lint` (card 3.19b) is `lint()` and its door, which edit mode,
        // the Checks overlay, the press-only core and the compile worker share (LINT_FILES above).
        codeSplitting: {
          groups: [
            { name: "preload-helper", test: (id) => id.includes("vite/preload-helper") },
            { name: "pdfkit", test: (id) => PDF_MODULES.test(id) },
            {
              name: "compiler",
              test: (id) => id.replaceAll("\\", "/") === OPENING_READER || isCompiler(id.replaceAll("\\", "/")),
            },
            {
              name: "opening-core",
              // The synchronous reader and shared roof tools belong to the compiler.
              includeDependenciesRecursively: false,
              test: (id) => {
                const path = id.replaceAll("\\", "/");
                return (
                  path === OPENING_DOOR ||
                  path === CORE_DIST + OPENING_ENTRY ||
                  (path.startsWith(CORE_DIST) && OPENING_CHUNKS.has(path.slice(CORE_DIST.length)))
                );
              },
            },
            // Ahead of the keep measures, whose files hold this one too.
            { name: "settle", test: (id) => id.replaceAll("\\", "/") === CORE_DIST + SETTLE_FILE },
            {
              name: "keep-measures",
              test: (id) => isKeepMeasures(id.replaceAll("\\", "/")),
            },
            { name: "edit-advice", test: (id) => isEditAdvice(id.replaceAll("\\", "/")) },
            // Neither lazy entry should fetch the other just to use their common helpers.
            {
              name: "site-shared",
              test: (id) => {
                const path = id.replaceAll("\\", "/");
                return isSiteKeeps(path) && isDescribe(path);
              },
            },
            { name: "describe", test: (id) => isDescribe(id.replace(/\\/g, "/")) },
            { name: "fix-text", test: (id) => isFixText(id.replace(/\\/g, "/")) },
            { name: "site-keeps-core", test: (id) => isSiteKeeps(id.replace(/\\/g, "/")) },
            { name: "resolver", test: (id) => isResolver(id.replaceAll("\\", "/")) },
            { name: "lint", test: (id) => isLint(id.replace(/\\/g, "/")) },
          ],
        },
      },
    },
  },
});
