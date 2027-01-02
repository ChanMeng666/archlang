/**
 * The generator → artifact table, the source of truth for "generated file". `scripts/check-drift.ts`
 * runs each row's `gen:*` and diffs its artifacts; `scripts/gen-generated-artifacts.ts` writes the
 * same table as `.claude/hooks/generated-artifacts.json`, which the local-gate hook reads to refuse a
 * hand edit (the hook is plain Node and cannot import TypeScript). Moved here from `check-drift.ts`
 * unchanged, so both read one list.
 */

import { PLUGIN_MANIFEST, allPluginSkillFiles } from "./gen-plugin.js";
import { allOutputs } from "./gen-agent-manifests.js";
import { DOORS_ARTIFACTS, DOORS_PARTIAL } from "./gen-doors.js";
import { DRAWING_SVGS, README_SVGS, VIEW_SVGS, drawingSvgPath, svgPath } from "./gen-example-svgs.js";
import { CATALOG_FIXES_PATH, EXPECTATION_TARGETS_PATH, INTENT_CATALOG_FIXES_PATH } from "./gen-error-codes.js";

/** Where `npm run gen:generated-artifacts` writes this table for `.claude/hooks/local-gate.mjs`. */
export const GENERATED_ARTIFACTS_JSON = ".claude/hooks/generated-artifacts.json";

/**
 * Each generator with the exact files it writes (verified against every
 * `scripts/gen-*.ts` `writeFileSync`). Order is load-bearing: spec, then llms, then cli.
 * `partial`: the artifacts the generator does not write whole — it rewrites only a marked region or
 * a few derived fields of a file that is otherwise written by hand — so a merge conflict in one is a
 * real conflict (`scripts/sync-main.mjs` never takes a side). `true` means every artifact of the row,
 * a list names some of them. `test/sync-main.test.ts` pins the list and fails when a generator reads
 * one of its own artifacts without marking it here.
 */
export const GENERATORS: readonly {
  script: string;
  artifacts: readonly string[];
  partial?: true | readonly string[];
}[] = [
  {
    script: "gen:grammars",
    artifacts: [
      "editors/archlang.tmLanguage.json",
      "playground/src/arch-language.js",
      "docs-site/.vitepress/theme/arch-highlight.js",
      "src/grammar/fixture-names.ts",
      "src/grammar/fixture-drawing.ts",
    ],
  },
  {
    script: "gen:errors",
    artifacts: ["docs/error-codes.md", CATALOG_FIXES_PATH, EXPECTATION_TARGETS_PATH, INTENT_CATALOG_FIXES_PATH],
  },
  // The spec, its reference-topic table (card AF43) and the typed signatures (card AF18), from the same grammar lines.
  { script: "gen:spec", artifacts: ["spec.llm.md", "src/spec-topics.ts", "src/spec-signatures.ts"] },
  // `gen:llms` also measures the bundle into `src/context-size.ts`, which the manifest's
  // `context` help states, so `gen:cli` (rendered from that manifest) runs after it.
  { script: "gen:llms", artifacts: ["llms-full.txt", "llms-full.mcp.txt", "src/context-size.ts"] },
  { script: "gen:cli", artifacts: ["docs/cli-reference.md"] },
  { script: "gen:gbnf", artifacts: ["grammars/archlang.gbnf"] },
  { script: "gen:plan-schema", artifacts: ["schemas/plan.schema.json"] },
  { script: "gen:intent-schema", artifacts: ["schemas/intent.schema.json"] },
  // Imported, never retyped: the curated README drawing list lives in the generator, so a
  // name added there is drift-gated here with no second edit (and cannot be forgotten).
  // The drawing-only README pictures (card SR4c.6) are listed from the generator's own list too.
  {
    script: "gen:example-svgs",
    artifacts: [...README_SVGS.map(svgPath), ...DRAWING_SVGS.map(drawingSvgPath), ...VIEW_SVGS.map((v) => v.dest)],
  },
  // The skill copies (both plugin folders) are whole files; the manifest keeps its hand-written
  // fields and gets only `version` and the hosted MCP server rewritten (`pluginManifest()`).
  {
    script: "gen:plugin",
    artifacts: [...allPluginSkillFiles().map((f) => f.dest), PLUGIN_MANIFEST],
    partial: [PLUGIN_MANIFEST],
  },
  // The per-route `.md` Content-Type rules, derived from the PAGES + SITE_PAGES tables in docs-site/sync-docs.mjs.
  { script: "gen:docs-headers", artifacts: ["docs-site/public/_headers"], partial: true },
  // The topmost-`todo` finder for the /loop driver, derived from the `### ` headings of docs/backlog.md.
  { script: "gen:backlog-index", artifacts: ["docs/backlog-index.md"] },
  // The card and ruling indexes of the product roadmap, from the card headings and the ruling anchors.
  {
    script: "gen:roadmap-index",
    artifacts: [
      "docs/plans/product-roadmap/cards-index.md",
      "docs/plans/product-roadmap/rulings-index.md",
      "docs/plans/product-roadmap/cards-index.json",
      "docs/plans/product-roadmap/rulings-index.json",
    ],
  },
  // What each test file is for and what each test file and helper imports, from the test headers and imports.
  { script: "gen:test-index", artifacts: ["test/INDEX.md"] },
  { script: "gen:agent-manifests", artifacts: allOutputs() },
  // The `<arch-plan>` element the docs site serves, built by packages/web-component/scripts/build.ts.
  { script: "gen:arch-plan", artifacts: ["docs-site/public/arch-plan.js"] },
  // The "Try it" doors and the package list (site-shared/doors.json, site-shared/community.json). Partial
  // only where it rewrites a block: the docs site's /extend page (from its template) and the served
  // community.json are whole files.
  { script: "gen:doors", artifacts: DOORS_ARTIFACTS, partial: DOORS_PARTIAL },
  // Both MCP servers resolve Playground imports without reading the caller's files.
  { script: "gen:mcp-playground-libs", artifacts: ["packages/mcp/src/playground-libs.json"] },
  // The `archlang://capabilities` MCP resource, from the tool registry, the CLI manifest, EXPORT_FORMATS and
  // the fix producers' FIX_PRODUCERS (src/fixable-codes.ts).
  { script: "gen:mcp-capabilities", artifacts: ["packages/mcp/capabilities.md"] },
  // The hosted Worker's HTTP contract (OpenAPI), read from route() and its handlers in its app.ts, its
  // limits.ts and wrangler.jsonc's rate bindings (card AF49); the docs site serves it (ROOT_COPIES).
  { script: "gen:mcp-http-contract", artifacts: ["packages/mcp-worker/http-contract.openapi.json"] },
  // The public-surface map: every export of `src/index.ts`, its declaring module and in-repo consumers.
  { script: "gen:surface", artifacts: ["docs/agents/public-surface.md"] },
  // The bundled plan names `example_open` may carry, from EXAMPLE_ROWS and SAMPLES (card RM9.120): the
  // Worker's closed list, since it cannot import the page's `?raw` example sources. Before
  // gen:module-map, which reads the generated module's first comment.
  { script: "gen:plan-names", artifacts: ["playground/worker/plan-names.ts"] },
  // The module map: every source module's header summary and budget, from the tracked tree.
  { script: "gen:module-map", artifacts: ["docs/agents/module-map.md"] },
  // The /showcase page, from the manifest `npm run sync:showcase` writes out of an archlang-showcase
  // checkout (CI has none, so the sync is not a row; `test/showcase-sync.test.ts` holds the pictures
  // and links to the manifest).
  { script: "gen:showcase", artifacts: ["docs/showcase.md"] },
  // What a passed check says (cards AF120, AF121), from its template, the rule list and counts of the repository.
  { script: "gen:passed-check", artifacts: ["docs/passed-check.md"] },
  // The workspace seam table, from `ALLOW` in test/workspace-seams.allow.ts.
  { script: "gen:workspace-seams", artifacts: ["docs/agents/workspace-seams.md"] },
  // This table itself, as JSON for the local-gate hook's generated-file rule (it lists its own path).
  { script: "gen:generated-artifacts", artifacts: [GENERATED_ARTIFACTS_JSON] },
];
