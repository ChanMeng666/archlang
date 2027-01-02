import { realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { defineConfig } from "vitest/config";
import DurationSequencer from "./test/sequencer.js";

export default defineConfig({
  // Mirror the playground's Vite alias so its tests (and the modules they import)
  // resolve the bare `archlang` specifier to the core — a repo-root
  // node_modules/archlang symlink otherwise points at the vscode extension.
  // Aliased to the SOURCE entry (not dist/) so tests need no prior build (CI
  // runs the suite without `npm run build`) and never see a stale artifact.
  resolve: {
    alias: {
      // The compiler's rule for cutting a name (dist/text-cuts.js in the playground's build), likewise before the
      // bare name (card RM9.900).
      "archlang/text-cuts": resolve(__dirname, "src/text-cuts.ts"),
      // The browser-safe share-link subpath, BEFORE the bare name (an alias also matches `name/…`).
      "archlang/share": resolve(__dirname, "src/share.ts"),
      // The diagnostic catalogue the edit-mode diagnostics panel reads (dist/error-catalog.js in
      // the playground's build), likewise before the bare name.
      "archlang/error-catalog": resolve(__dirname, "src/error-catalog.ts"),
      // The playground's compiler door reads its build entry (dist/compile-path.js in the
      // playground's build, card 3.19), likewise before the bare name.
      "archlang/compile-path": resolve(__dirname, "src/compile-path.ts"),
      // Its site keeps door's, likewise (ADR 0038).
      "archlang/site-keeps-path": resolve(__dirname, "src/site-keeps-path.ts"),
      // Its lint door's, likewise (card RM9.704).
      "archlang/lint-path": resolve(__dirname, "src/lint-path.ts"),
      // Its keep measures door's, likewise (card RM9.627).
      "archlang/keep-measures-path": resolve(__dirname, "src/keep-measures-path.ts"),
      // What checks the page's edits, likewise (card RM9.822).
      "archlang/edit-advice-path": resolve(__dirname, "src/edit-advice-path.ts"),
      "archlang/opening-measure": resolve(__dirname, "src/opening-measure.ts"),
      "archlang/annotation-settle": resolve(__dirname, "src/annotation-settle.ts"),
      "archlang/scene-annotations": resolve(__dirname, "src/scene-annotations.ts"),
      // Its describe door's, likewise (card RM9.285).
      "archlang/describe-path": resolve(__dirname, "src/describe-path.ts"),
      // Its PDF door's, likewise (backlog U.18).
      "archlang/pdf-path": resolve(__dirname, "src/pdf-path.ts"),
      // The Checks panel's review sheet (dist/cli/review.js in the playground's build), likewise.
      "archlang/review": resolve(__dirname, "src/cli/review.ts"),
      "archlang/inspect-path": resolve(__dirname, "src/inspect-path.ts"),
      archlang: resolve(__dirname, "src/index.ts"),
      // The Node-only subpath, listed BEFORE the bare name: an alias also matches `name/…`, so
      // the bare entry would otherwise rewrite this one to `src/index.ts/link`.
      "@chanmeng666/archlang/link": resolve(__dirname, "src/cli/link.ts"),
      "@chanmeng666/archlang/share": resolve(__dirname, "src/share.ts"),
      // The MCP shim (packages/mcp) imports the core by its published name; alias it
      // to the SOURCE entry too so its smoke test runs against src/ with no prior
      // build (CI runs the suite without `npm run build`) — same rationale as above.
      "@chanmeng666/archlang": resolve(__dirname, "src/index.ts"),
      // Its browser entry, BEFORE the bare name (the 3D tab's tests).
      "@chanmeng666/archlang-3d/browser": resolve(__dirname, "packages/archlang-3d/src/browser.ts"),
      // The 3D package by name, for the playground modules a playground test reads
      // (`playground/src/plan3d.ts`): its source entry, as the playground's Vite alias does.
      "@chanmeng666/archlang-3d": resolve(__dirname, "packages/archlang-3d/src/index.ts"),
    },
  },
  // Vite 6.4.4+ loads a module only from a directory in `server.fs.allow` (Vitest adds the workspace
  // root), so a test that writes a module to a scratch directory and imports it (`importSource` in
  // `test/helpers/tmp.ts`, the 3D browser-safety bundle) failed with "Failed to load url". The run's temp
  // root (`test/setup/temp-root.ts`) is made under this directory, after this config loads; its long
  // form, because a module path is the long form and Vite refuses a Windows path with an 8.3 `~` segment.
  server: { fs: { allow: [realpathSync.native(tmpdir())] } },
  test: {
    include: [
      "test/**/*.test.ts",
      "playground/test/**/*.test.ts",
      "packages/*/test/**/*.test.ts",
      "editors/vscode/test/**/*.test.ts",
    ],
    environment: "node",
    // Every run's fixtures go under one private temp folder that is deleted afterwards (header of the file).
    globalSetup: ["./test/setup/temp-root.ts"],
    // fast-check run policy: `FC_SCALE` scales every property's run count (header of the file).
    // It also loads `test/setup/yield-between-tests.ts`: an event-loop turn after every test (its header).
    setupFiles: ["./test/setup/fast-check.ts"],
    // `--shard` balances by recorded duration, not by path hash (header of test/sequencer.ts).
    sequence: { sequencer: DurationSequencer },
    // Coverage is REPORT-ONLY and deliberately has NO thresholds: it is a map of
    // what the suite reaches, not a gate. Nothing fails on a coverage number, so
    // `npm test` stays the single pass/fail signal and nobody games a percentage.
    // Only opted into via `npm run test:coverage` (nightly.yml's `coverage` job), so the
    // ordinary test legs pay none of the instrumentation cost.
    coverage: {
      provider: "v8",
      // `text` for the console, `json-summary` for the machine-readable totals CI
      // turns into a step summary + artifact.
      reporter: ["text", "json-summary"],
      // Measure the CORE only. The harnesses (test/, eval/, dataset/, scripts/,
      // bench/) are the things doing the measuring — counting them as covered
      // code would inflate the number and say nothing about the compiler.
      include: ["src/**"],
      // Rolled-up barrels and type-only modules carry no branches worth reporting.
      exclude: ["src/index.ts", "src/types.ts", "src/**/*.d.ts"],
      all: true,
    },
  },
});
