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
<<<<<<< HEAD
  ["src/analyze/nav-reach.ts", "src/analyze/nav-grid.ts"],
=======
  ["src/analyze/nav-reach.ts", null],
  ["src/analyze/room-kinds.ts", "src/analyze/rooms.ts"],
>>>>>>> f9e43c762 (trial: C's own cut)
  ["src/cursor-walk.ts", "src/cursor.ts"],
  ["src/diagnostics-format.ts", "src/diagnostics.ts"],
  ["src/elements/furniture-frame.ts", "src/elements/furniture.ts"],
  ["src/fixture-backing.ts", "src/fixture-orientation.ts"],
  ["src/fixtures-catalog-facts.ts", "src/fixtures-catalog.ts"],
  ["src/geometry/dim-side.ts", "src/geometry.ts"],
  ["src/geometry/door-rects.ts", "src/geometry/rect.ts"],
  ["src/geometry/polygon-extra.ts", "src/geometry/polygon.ts"],
  ["src/keep-summary.ts", "src/keep.ts"],
  ["src/lint-fix-producers.ts", "src/fix-producers.ts"],
  ["src/registry-register.ts", "src/registry.ts"],
  ["src/sanitize-config.ts", "src/sanitize.ts"],
  ["src/vertical-reach.ts", "src/vertical.ts"],
];

/** What the full `compile()` reads for a view or an overlay that `compileWithoutErrorCard` drops (`src/compile-memo.ts`):
 *  off the playground's path alone. */
const CIRCULATION_ONLY = [
  "src/analyze/arrival-ways.ts",
  "src/analyze/building-arrivals.ts",
  "src/analyze/circulation-overlay.ts",
  "src/analyze/nav-grid.ts",
  "src/analyze/shaft-walk.ts",
  "src/overlays/circulation.ts",
];
const FULL_COMPILE_ONLY = [
<<<<<<< HEAD
  "src/analyze/room-kinds.ts",
=======
  ...CIRCULATION_ONLY,
>>>>>>> f9e43c762 (trial: C's own cut)
  "src/elements/fixture-families.ts",
  "src/elements/roof-dormer-exterior.ts",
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
  ["src/analyze/connector-checks.ts", "src/analyze/connector-facts.ts"],
  ["src/analyze/room-kind-checks.ts", "src/analyze/room-kinds.ts"],
  ["src/analyze/face-cover.ts", "src/analyze/wall-faces.ts"],
  ["src/analyze/room-bottlenecks.ts", "src/analyze/circulation.ts"],
  ["src/furniture-strips.ts", "src/furniture-relation.ts"],
  ["src/geometry/arc-band.ts", "src/host-spot.ts"],
  ["src/lint/door-nib.ts", "src/corner-nib.ts"],
  ["src/wall-classify.ts", "src/wall-join.ts"],
  ["src/lint/ruleset.ts", "src/analyze/open-shell.ts"],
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
