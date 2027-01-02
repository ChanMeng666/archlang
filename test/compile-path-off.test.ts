/**
 * What the drawing never reads stays off the path every compile loads (card RM9.500), and so out of
 * the embed page's first load (`embedPathBudget`, `playground/e2e/startup-chunks.baseline.json`).
 * The bundler puts a source file in the compiler chunk whole, so one import of one small function
 * brings the rest of its file: each file below was on the path for that reason alone.
 */
import { describe, expect, it } from "vitest";
import { reach } from "./helpers/import-walk.js";

/** The file only `describe()`, lint, the furnisher or the editor reads, and the part of it a compile needs. */
const SPLIT: ReadonlyArray<readonly [off: string, on: string | null]> = [
  ["src/analyze/circulation.ts", null],
  ["src/analyze/contacts.ts", null],
  ["src/analyze/depends.ts", "src/analyze/statement-reads.ts"],
  ["src/analyze/entrance.ts", null],
  ["src/analyze/keep-facts.ts", null],
  ["src/analyze/perimeter-gap.ts", "src/analyze.ts"],
  ["src/describe/analysis-meter.ts", null],
  ["src/describe/verticals.ts", null],
  ["src/furniture-relation.ts", "src/furniture-facing.ts"],
  ["src/lint/relational-clause.ts", "src/opening-relation.ts"],
  ["src/lint/unchained-openings.ts", "src/facade.ts"],
  ["src/site.ts", "src/site-boundary.ts"],
  ["src/steps-height.ts", "src/lower-landings.ts"],
  ["src/wall-ref.ts", "src/wall-phrase.ts"],
  ["src/analyze/column-inside.ts", null],
  ["src/analyze/connector-facts.ts", "src/analyze/connectors.ts"],
  ["src/analyze/fixture-clearance.ts", "src/analyze.ts"],
  ["src/analyze/nav-reach.ts", null],
  ["src/cursor-walk.ts", "src/cursor.ts"],
  ["src/diagnostics-format.ts", "src/diagnostics.ts"],
  ["src/elements/furniture-frame.ts", "src/elements/furniture.ts"],
  ["src/fixture-backing.ts", "src/fixture-orientation.ts"],
  ["src/fixtures-catalog-facts.ts", "src/fixture-dimensions.ts"],
  ["src/geometry/swing-overlap.ts", "src/geometry/swing-pair.ts"],
  ["src/geometry/dim-side.ts", "src/geometry.ts"],
  ["src/geometry/door-rects.ts", "src/geometry/rect.ts"],
  ["src/geometry/polygon-extra.ts", "src/geometry/polygon.ts"],
  ["src/keep-summary.ts", "src/keep.ts"],
  ["src/lint-fix-producers.ts", "src/fix-producers.ts"],
  ["src/fix-apply.ts", "src/diagnostics.ts"],
  ["src/fix-explain.ts", "src/diagnostics.ts"],
  ["src/fix-pass.ts", "src/fix-producers.ts"],
  ["src/registry-register.ts", "src/registry.ts"],
  ["src/sanitize-config.ts", "src/sanitize.ts"],
  ["src/analyze/net-area-figures.ts", "src/analyze/net-area-memo.ts"],
  ["src/scene-memo-read.ts", "src/scene-memo.ts"],
  ["src/scene-plain.ts", "src/scene-build.ts"],
  ["src/num-format-literal.ts", "src/num-format.ts"],
  ["src/wall-phrase-diff.ts", "src/wall-phrase.ts"],
  ["src/keep-mm.ts", "src/keep.ts"],
  ["src/vertical-reach.ts", "src/vertical.ts"],
  ["src/analyze/room-holding-most.ts", "src/analyze/rooms.ts"],
  ["src/algebra/d4-letters.ts", "src/algebra/d4.ts"],
  ["src/describe/shared-rows.ts", "src/describe/shared.ts"],
  ["src/lint/shaft-climbs.ts", "src/lint/shaft-neighbours.ts"],
  ["src/lint/storey-allowance.ts", null],
  ["src/resolve-plan.ts", null],
  ["src/terrain-above.ts", "src/terrain-diagnostics.ts"],
  ["src/scene-copy.ts", "src/scene-memo.ts"],
  ["src/lint/passing-climbs.ts", "src/lint/shaft-neighbours.ts"],
];

/** What the full `compile()` reads for a view or an overlay that `compileWithoutErrorCard` drops (`src/compile-memo.ts`):
 *  off the playground's path alone. */
const CIRCULATION_ONLY = [
  "src/analyze/arrival-ways.ts",
  "src/analyze/building-arrivals.ts",
  "src/analyze/circulation-overlay.ts",
  "src/analyze/nav-grid.ts",
  "src/analyze/shaft-walk.ts",
  "src/analyze/storey-walk.ts",
  "src/lift-sides.ts",
  "src/vertical-links.ts",
  "src/overlays/circulation.ts",
];
const FULL_COMPILE_ONLY = [
  // A sheet with a schedule, legend or notes gets its renderer with the measures.
  "src/sheet-table-nodes.ts",
  "src/sheet-renderers.ts",
  "src/scene-annotations.ts",
  "src/backends/svg.ts",
  "src/fixtures-catalog.ts",
  "src/attach-pos-fix.ts",
  "src/publish-fixes.ts",
  ...CIRCULATION_ONLY,
  // The checks of a plugin's results: the playground hands no plugins (RM9.598).
  "src/plugin-shape-check.ts",
  "src/plugin-input.ts",
  "src/plugin-context.ts",
  // Only the label column is needed for drawing. The full table feeds the keep reader.
  "src/elements/facets.ts",
  "src/analyze/statement-names.ts",
  "src/cursor-reads.ts",
  // What measures a plan's keeps, which move nothing: the playground hands it in (RM9.627).
  "src/keep-measure.ts",
  "src/keep-naming.ts",
  "src/keep-clear.ts",
  // The site reader checks the survey and measures the ground (RM9.662).
  "src/terrain.ts",
  // What only an accessible drawing's caption reads (RM9.510).
  "src/analyze/edge-cover.ts",
  "src/describe/caption.ts",
  "src/analyze/access-graph.ts",
  "src/analyze/demolished-runs.ts",
  "src/analyze/door-pairs.ts",
  "src/analyze/ground-walk.ts",
  "src/analyze/open-runs.ts",
  "src/algebra/paths.ts",
  "src/analyze/door-pair-spans.ts",
  "src/algebra/semiring-boolean.ts",
  "src/analyze/edge-ids.ts",
  "src/analyze/outside-node.ts",
  "src/analyze/reach-from.ts",
  "src/analyze/size-rect.ts",
  "src/analyze/room-kinds.ts",
  "src/analyze/room-uses.ts",
  "src/fixture-layers.ts",
  "src/geometry/rings-adjacent.ts",
  "src/ir/side-table-reads.ts",
  "src/lint/plan-steps.ts",
  "src/num-format-ratio.ts",
  "src/elements/fixture-families.ts",
  "src/elements/roof-dormer-exterior.ts",
  "src/roof-support.ts",
  "src/vertical-entry.ts",
  "src/vocabulary-match.ts",
  "src/wall-join.ts",
];

describe("RM9.500: files no drawing reads are off the compile path", () => {
  const paths = ["src/compile-path.ts", "src/compile.ts"].map((entry) => [entry, reach(entry)] as const);
  const whole = reach("src/index.ts");

  it.each(SPLIT)("%s", (off, on) => {
    // The library still reaches it, so the walk is live and the name is not stale.
    expect(whole, off).toContain(off);
    for (const [entry, files] of paths) {
      expect(files.includes(off), `${entry} statically reaches ${off}`).toBe(false);
      if (on !== null) expect(files, `${entry} draws with ${on}`).toContain(on);
    }
  });

  it("both drawing entries read the generated fixture projection", () => {
    for (const [entry, files] of paths) expect(files, entry).toContain("src/grammar/fixture-drawing.ts");
  });

  it.each(FULL_COMPILE_ONLY)("%s, off the playground's compile path", (off) => {
    const [[, playground], [, full]] = [paths[0]!, paths[1]!];
    expect(full, off).toContain(off);
    expect(playground.includes(off), off).toBe(false);
  });
});

/** What only lint or an export reads, and the file `describe()` reads that it was in: `describe()`'s chunk is on
 *  the first use's path (`firstUsePathBudget`), which is held for the same reason. */
const LINT_ONLY: ReadonlyArray<readonly [off: string, on: string]> = [
  ["src/analyze/building-outlines.ts", "src/analyze/gross-area.ts"],
  ["src/analyze/charged-slabs.ts", "src/analyze/ring-charge.ts"],
  ["src/analyze/connector-checks.ts", "src/analyze/connector-facts.ts"],
  ["src/analyze/egress-walk.ts", "src/analyze.ts"],
  ["src/analyze/room-kind-checks.ts", "src/analyze/room-kinds.ts"],
  ["src/analyze/face-cover.ts", "src/analyze/wall-faces.ts"],
  ["src/analyze/room-bottlenecks.ts", "src/analyze/circulation.ts"],
  ["src/furniture-strips.ts", "src/furniture-relation.ts"],
  ["src/geometry/arc-band.ts", "src/host-spot.ts"],
  ["src/lint/door-nib.ts", "src/corner-nib.ts"],
  ["src/wall-classify.ts", "src/wall-join.ts"],
  ["src/lint/ruleset.ts", "src/analyze/open-shell.ts"],
  ["src/analyze/net-area-figures.ts", "src/analyze/net-area-memo.ts"],
  ["src/analyze/net-area-omission.ts", "src/analyze/net-area-memo.ts"],
  ["src/analyze/shell-crossings.ts", "src/analyze/net-area.ts"],
  ["src/analyze/walk-ways.ts", "src/analyze/entrance.ts"],
  ["src/algebra/d4-ops.ts", "src/algebra/d4.ts"],
  ["src/chrome-rows.ts", "src/chrome-layout.ts"],
  ["src/title-fit.ts", "src/chrome-layout.ts"],
  ["src/clear-spans.ts", "src/keep-summary.ts"],
  ["src/describe/diff-summary.ts", "src/describe.ts"],
  ["src/describe/fabric.ts", "src/describe.ts"],
  ["src/describe/opt-in-facts.ts", "src/describe.ts"],
  ["src/diag.ts", "src/diagnostics.ts"],
  ["src/elements/chair-seat.ts", "src/elements/glyph-lib.ts"],
  ["src/elements/standing-roof.ts", "src/elements/roof.ts"],
  ["src/export/hatch-facts.ts", "src/hatches.ts"],
  ["src/frame-inverse.ts", "src/frame.ts"],
  ["src/geometry/arc-primitive.ts", "src/geometry/arc.ts"],
  ["src/lint/storey-steps.ts", "src/lint/plan-steps.ts"],
  ["src/plan-json/room-type-uses.ts", "src/plan-json/room-types.ts"],
  ["src/scene-drawn.ts", "src/scene-build.ts"],
  ["src/wall-ref.ts", "src/wall-phrase.ts"],
  ["src/scene-memo-read.ts", "src/scene-memo.ts"],
  ["src/site-orientation.ts", "src/site.ts"],
  ["src/theme-style-key.ts", "src/theme.ts"],
  ["src/vocabulary-words.ts", "src/vocabulary.ts"],
  ["src/analyze/room-schedule.ts", "src/analyze.ts"],
  ["src/datum-heads.ts", "src/datum.ts"],
  ["src/describe/instance-transform.ts", "src/describe.ts"],
  ["src/export/core-band.ts", "src/elements/wall-core-band.ts"],
  ["src/export/ground-pattern.ts", "src/elements/outdoor.ts"],
  ["src/keep-refs.ts", "src/keep-summary.ts"],
  ["src/lex-word.ts", "src/lexer.ts"],
  ["src/lint/edge-names.ts", "src/analyze/door-pairs.ts"],
  ["src/lint/outside-rooms.ts", "src/analyze/open-shell.ts"],
  ["src/lint/pair-steps.ts", "src/lint/plan-steps.ts"],
  ["src/lint/run-standing.ts", "src/vertical-reach.ts"],
  ["src/lint/stands-on.ts", "src/opening-relation.ts"],
  ["src/num-format-exact.ts", "src/num-format.ts"],
  ["src/plan-json/room-type-uses.ts", "src/plan-json/room-types.ts"],
  ["src/plan-json/segment-select-text.ts", "src/segment-select.ts"],
  ["src/setting-slots.ts", "src/ast.ts"],
  ["src/sheet-spec.ts", "src/sheet.ts"],
  ["src/statement-print.ts", "src/statement-print-placed.ts"],
  ["src/symbolic-facing.ts", "src/site.ts"],
  ["src/wall-ref.ts", "src/wall-phrase.ts"],
];

describe("files no first use reads are off the describe path", () => {
  const paths = ["src/compile-path.ts", "src/describe-path.ts"].map((entry) => [entry, reach(entry)] as const);
  const whole = reach("src/index.ts");

  it.each(LINT_ONLY)("%s", (off, on) => {
    expect(whole, off).toContain(off);
    for (const [entry, files] of paths) expect(files.includes(off), `${entry} statically reaches ${off}`).toBe(false);
    expect(paths[1]![1], `describe() reads ${on}`).toContain(on);
  });
});

describe("the circulation overlay's walks are in the describe chunk", () => {
  it("the describe path reaches what draws the overlay, for the playground's Paths layer", () => {
    const files = reach("src/describe-path.ts");
    for (const f of CIRCULATION_ONLY) expect(files, f).toContain(f);
  });
});
