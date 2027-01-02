import { copyFileSync, mkdirSync } from "node:fs";
import { build, defineConfig } from "tsup";

/** The JS target of both builds below. */
const TARGET = "es2022";
/**
 * Optional export-backend deps are lazy-imported; never bundle them so the core build stays
 * self-contained and they remain truly optional. Both builds below leave them out.
 */
const EXTERNAL = ["pdfkit", "clipper2-wasm", "@resvg/resvg-js", "@chanmeng666/archlang-font-cjk"];

export default defineConfig({
  // `src/cli/link.ts` is the Node-only `@chanmeng666/archlang/link` subpath (it uses zlib), so
  // the MCP shim mints the same share links as `archlang link`; the main entry stays browser-safe.
  // `src/cli/review.ts` (`arch preview --review`'s sheet, pure and browser-safe) is built as its
  // own file, `dist/cli/review.js`, for the playground's Checks overlay, which draws the same
  // review rings from the same function. It is not a package export: no `exports` entry names it,
  // and it gets no declaration file (one would split the shared types out of `index.d.ts`); the
  // playground reads its types from the source.
  // `src/share.ts` is the browser-safe `@chanmeng666/archlang/share` subpath (the share-link
  // decoder, caps and id shape, no encoder), `dist/share.js` + `dist/share.d.ts`. Its web codec
  // lands in a small chunk that `dist/share.js`, `dist/cli/link.js` and `dist/cli.js` share (the
  // Node encoder imports the edit flag from it); `dist/index.js` imports none of it, so it stays
  // out of the compiler chunk the playground splits off.
  // `src/compile-path.ts` (card RM0.7f) names what the playground's compiler chunk serves; as an
  // entry of its own it splits the shared code in two, the chunks it reaches and the chunks only
  // the rest of `dist/index.js` reaches, so the playground's `compiler` group can take the first
  // and leave the rest (`finish`, `repair`, `toDxf`, …) to the lazy chunks that use it. Its own
  // file holds only imports and exports; it is not a package export and not in the npm tarball.
  // `src/first-use-path.ts` (card EB.2) does the same for the rest: what a prompt the header actions copy
  // reads (`diagnosticToJson`) goes in chunks apart from what only edit mode, the intent panel, takeoff
  // and the 3D preview reach; a first use loads neither (card RM9.447). Not exported, not in the
  // tarball either. `src/actions-path.ts` (card 3.18) splits off what the header actions run only
  // on a press (`finish`, `repair`, `format`, `toDxf`, `renderAscii`), which the playground loads
  // with the press, not with the first use. Not exported, not in the tarball.
  // `src/lint-path.ts` (card 3.19b) splits `lint` off both: no view-mode render runs it, so the
  // playground loads it with edit mode (or the Checks overlay, or a press of Format, Finish or
  // Repair or a DXF or TXT download, whose press-only core imports it), not with the first use. Not exported, not in the tarball.
  // `src/pdf-path.ts` (backlog U.18) splits the vector PDF exporter off the rest: the playground runs
  // it only for a PDF download, with pdfkit's browser build. Not exported, not in the tarball.
  // `src/site-keeps-path.ts` names what measures a plan's `keep site` (ADR 0038): the resolver takes it
  // as an argument, so the playground's compiler and describe chunks carry none of it and the page
  // loads it with the first source that writes one. Not exported, not in the tarball.
  // `src/keep-measures-path.ts` (card RM9.627) names what measures every other keep, handed in the same way: the
  // embed page loads it with the first source that writes one. Not exported, not in the tarball.
  // `src/edit-advice-path.ts` (card RM9.822) splits what checks an edit off those measures, since the embed page
  // offers none. Not exported, not in the tarball.
  // `src/describe-path.ts` (card RM9.285) splits `describe()` off the first: the playground's own page
  // runs it on every render, the embed page never does. Not exported, not in the tarball.
  // Expose the existing resolver as a build boundary so a wall click can use
  // resolvePlan without downloading the lint rules (RM9.692).
  entry: [
    "src/index.ts",
    "src/cli.ts",
    "src/cli/link.ts",
    "src/cli/review.ts",
    // Private 3D inspector measurements, kept separate from the Checks overlay.
    "src/inspect-path.ts",
    "src/share.ts",
    "src/compile-path.ts",
    "src/describe-path.ts",
    "src/first-use-path.ts",
    "src/actions-path.ts",
    "src/lint-path.ts",
    "src/resolve-full.ts",
    "src/pdf-path.ts",
    "src/site-keeps-path.ts",
    "src/keep-measures-path.ts",
    "src/edit-advice-path.ts",
    // Isolate the near-jamb calculation for the playground (RM9.845).
    "src/opening-measure.ts",
    // Keep the shared roof helpers apart from the lazy reader (EMBED-SLIM6).
    "src/roof-dormer-tools.ts",
  ],
  format: ["esm"],
  dts: { entry: ["src/index.ts", "src/cli.ts", "src/cli/link.ts", "src/share.ts"] },
  clean: true,
  sourcemap: true,
  target: TARGET,
  external: EXTERNAL,
  // CLI needs a shebang; library entry stays clean.
  banner: ({ format }) => (format === "esm" ? {} : {}),
  // Ship the PNG backend's bundled font next to the emitted chunks so
  // `backends/png.ts` can resolve `./assets/Roboto-Regular.ttf` at runtime. The
  // font is read lazily (only when rendering PNG), so it stays out of the JS bundle.
  onSuccess: async () => {
    mkdirSync("dist/assets", { recursive: true });
    copyFileSync("assets/fonts/Roboto-Regular.ttf", "dist/assets/Roboto-Regular.ttf");
    // `dist/error-catalog.js`: the diagnostic catalogue (`src/error-catalog.ts`) in one file of its
    // own, for the playground's edit-mode diagnostics panel (card RM0.7), so its messages, causes and
    // examples load there and not with the compiler chunk. A second build, after the first, with no
    // splitting: as a sixth entry of the build above it would split the shared chunk `dist/index.js`
    // imports in two (the catalogue and what it reads, ~460 KB, against everything else), and the
    // playground's `compiler` group, which captures what `index.js` imports, would take it back. Not a
    // package export (no `exports` entry, no declaration file), like `dist/cli/review.js`, and not in
    // the npm tarball either (`files` in package.json): only the repository's playground reads it.
    // No `silent`: tsup's flag is module-global, and would mute the main build's log in watch mode.
    await build({
      config: false,
      entry: { "error-catalog": "src/error-catalog.ts" },
      format: ["esm"],
      splitting: false,
      clean: false,
      dts: false,
      sourcemap: true,
      target: TARGET,
      external: EXTERNAL,
      outDir: "dist",
    });
    // `dist/text-cuts.js`: where a name may be cut (`src/text-cuts.ts`, card RM9.900), for the same reason in a
    // file of its own: the playground's facts line reads it on every visit, and as an entry of the build above it
    // would share a chunk with the compiler, which a visit does not load. Not exported, not in the tarball.
    await build({
      config: false,
      entry: { "text-cuts": "src/text-cuts.ts" },
      format: ["esm"],
      splitting: false,
      clean: false,
      dts: false,
      sourcemap: true,
      target: TARGET,
      external: EXTERNAL,
      outDir: "dist",
    });
    // `dist/scene-annotations.js`: the source spans and names every drawing of the playground's page carries
    // (`src/scene-annotations.ts`, card RM9.926), in a file of its own again: the page's first use reads it without
    // the tables and measures the build above keeps beside it. Pure functions, so the second copy is the same.
    // Not exported, not in the tarball.
    await build({
      config: false,
      entry: { "scene-annotations": "src/scene-annotations.ts" },
      format: ["esm"],
      splitting: false,
      clean: false,
      dts: false,
      sourcemap: true,
      target: TARGET,
      external: EXTERNAL,
      outDir: "dist",
    });
  },
});
