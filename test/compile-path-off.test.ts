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
});

describe("the circulation overlay is handed in, so its walks are off the compile path", () => {
  /** What draws the overlay and what only its walks, `describe()` and lint read. */
  const WALKS = [
    "src/overlays/circulation.ts",
    "src/analyze/arrival-ways.ts",
    "src/analyze/building-arrivals.ts",
    "src/analyze/building-ground.ts",
    "src/analyze/circulation-overlay.ts",
    "src/analyze/nav-grid.ts",
    "src/analyze/shaft-walk.ts",
    "src/lift-sides.ts",
    "src/vertical-reach.ts",
  ];

  it("compile() and the describe path, which serves the Paths layer, reach them; the compile path reaches none", () => {
    const drawn = reach("src/compile.ts");
    const describes = reach("src/describe-path.ts");
    const chunk = reach("src/compile-path.ts");
    for (const f of WALKS) {
      expect(drawn, f).toContain(f);
      expect(describes, f).toContain(f);
      expect(chunk, f).not.toContain(f);
    }
  });
});
