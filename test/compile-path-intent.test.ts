/**
 * Card NR.10's premise, pinned: `compile()` never raises an intent violation (`E_INTENT_*`, only
 * `validateIntent` does), so the compile path's fix column (`src/error-catalog-fixes.ts`) leaves
 * those rows out and `compile()`'s error card reads only it (`renderCompileErrorSvg`). Walked from
 * the source: every module `compile()` reaches (`src/compile.ts`, the card and its fix column
 * included) and every module `src/compile-path.ts` reaches (the playground's compiler chunk is built
 * from exactly that entry, which since card 3.19 serves the cardless compile (`compileDrawing`) and reaches neither
 * the card nor the column), through value imports and re-exports, none of which may write an
 * `E_INTENT_` code in a string. A module that starts raising one, or that either starts importing
 * (`src/intent.ts`), fails here; the built chunk is held to the same by the startup-chunks spec
 * (`playground/e2e/preview3d.spec.ts`).
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ERROR_CODES } from "../src/index.js";
import { reach } from "./helpers/import-walk.js";

it("loads inspector measurements independently of the review sheet and lint", () => {
  const inspector = readFileSync("playground/src/inspect-data.ts", "utf8");
  expect(inspector).not.toContain('"archlang/review"');
  expect(inspector).toContain('"archlang/inspect-path"');
  const files = reach("src/inspect-path.ts");
  expect(files).toContain("src/analyze/quantities.ts");
  expect(files).toContain("src/num-format.ts");
  expect(files).not.toContain("src/cli/review.ts");
  expect(files).not.toContain("src/lint.ts");
});

describe("Plan JSON export stays off the compiler path", () => {
  it.each(["src/describe-full.ts", "src/describe.ts", "src/compile-path.ts", "src/describe-path.ts"])(
    "%s keeps the exporter and schema unloaded",
    (entry) => {
      const files = reach(entry);
      for (const forbidden of ["src/plan-json/to-json.ts", "src/plan-json/schema.ts"]) {
        expect(files.includes(forbidden), `${entry} statically reaches ${forbidden}`).toBe(false);
      }
    },
  );
});

describe("The opt-in fact readers stay off the compiler path", () => {
  // `describe()`'s opt-in `headroom` and `woflv` facts, and the slab geometry only they and the two
  // overlays read, the net floor rings, and the `symmetry`, `clearances` and `stairs` facts (card RM9.285) and `depends` (card RM9.506) and `egress` (card RM1.2b). The describe path serves `describeWithoutClearHeights`, whose file imports none of them.
  const READERS = [
    "src/analyze/headroom.ts",
    "src/analyze/woflv.ts",
    "src/geometry/slab-area.ts",
    "src/analyze/carried-roof.ts",
    "src/analyze/charged-slabs.ts",
    "src/describe/net-floor.ts",
    "src/describe/opt-in-facts.ts",
    "src/describe/lift-headroom.ts",
    "src/describe/analysis-meter.ts",
    "src/analyze/symmetry.ts",
    "src/analyze/syntax.ts",
    "src/analyze/quantities.ts",
    "src/analyze/depends.ts",
    "src/analyze/egress.ts",
    "src/analyze/contacts.ts",
    "src/analyze/keep-facts.ts",
    "src/lint/clearance-facts.ts",
    "src/lint/clearance-measure.ts",
    "src/lint/stair-step-facts.ts",
    // The `walls` fact (card RM7.2): no default summary runs it.
    "src/describe/walls.ts",
  ];

  it("the public describe() reaches them (the walk is live)", () => {
    const files = reach("src/describe-full.ts");
    for (const f of [...READERS, "src/describe.ts"]) expect(files, f).toContain(f);
  });

  it("the describe path reaches describe()'s assembly, and no reader; the compile path no reader either", {
    timeout: 60_000,
  }, () => {
    const files = reach("src/describe-path.ts");
    expect(files).toContain("src/describe.ts");
    for (const f of [...READERS, "src/describe-full.ts"]) {
      expect(files, f).not.toContain(f);
      expect(reach("src/compile-path.ts"), f).not.toContain(f);
    }
  });
});

describe("RM9.285, RM9.510: compile() reaches the caption, never describe(); the compile path reaches neither", () => {
  // What only `describe()` runs: its assembly, and the analyses nothing else on the path reads.
  // The embed page draws and never describes, so its chunk, built from this path, holds none.
  const DESCRIBE_ONLY = [
    "src/describe.ts",
    "src/describe/adjacency.ts",
    "src/describe/rooms.ts",
    "src/analyze/gross-area.ts",
  ];

  it("neither the compile path nor compile() itself reaches them; the describe path reaches each (the walk is live)", () => {
    const describes = reach("src/describe-path.ts");
    for (const f of [...DESCRIBE_ONLY, "src/describe/caption.ts"]) expect(describes, f).toContain(f);
    for (const entry of ["src/compile-path.ts", "src/compile.ts"]) {
      const files = reach(entry);
      // What writes an accessible drawing's <desc> (RM9.510), the words it is read aloud in (card RM7.1:
      // `the door to Hall`, `Dimension 3400 millimetres`) and the access graph it reads are handed to a
      // compile from outside the path, so the embed page, which never compiles with `accessible`, does not
      // load them. `compile()` reaches them; the path may not.
      for (const f of ["src/describe/caption.ts", "src/describe/spoken.ts", "src/analyze/access-graph.ts"])
        expect(files.includes(f), `${entry}: ${f}`).toBe(entry === "src/compile.ts");
      expect(
        files.filter((f) => DESCRIBE_ONLY.includes(f)),
        entry,
      ).toEqual([]);
    }
  });
});

describe("NR.10: the compile path raises no intent violation", () => {
  const compilePath = reach("src/compile-path.ts");
  /** What either reaches: `compile()` with its card, and the compiler chunk's entry. */
  const files = [...new Set([...reach("src/compile.ts"), ...compilePath])];

  it("walks compile() and the compile path (the memo, the parser, the pipeline, the card and its fix column)", () => {
    for (const f of [
      "src/compile.ts",
      "src/compile-memo.ts",
      "src/compile-uncached.ts",
      "src/parser.ts",
      "src/pipeline.ts",
      "src/backends/error-svg.ts",
      "src/catalog-fix.ts",
      "src/error-catalog-fixes.ts",
    ])
      expect(files, f).toContain(f);
    // validateIntent's modules and the intent fix column are not.
    for (const f of ["src/intent.ts", "src/intent-feasibility.ts", "src/error-catalog-fixes-intent.ts"])
      expect(files, f).not.toContain(f);
  });

  it("the compile path reaches the pipeline without compile()'s error card (card 3.19)", () => {
    // The playground's compiler chunk serves `compileDrawing` (`src/compile-drawing.ts`);
    // `compile()` draws the card through `src/compile-uncached.ts`, which no file on the path imports.
    for (const f of ["src/compile-drawing.ts", "src/parser.ts", "src/pipeline.ts"]) expect(compilePath, f).toContain(f);
    for (const f of [
      "src/compile.ts",
      "src/compile-uncached.ts",
      "src/backends/error-svg.ts",
      "src/catalog-fix.ts",
      "src/error-catalog-fixes.ts",
    ])
      expect(compilePath, f).not.toContain(f);
  });

  it("no module on it writes an E_INTENT_ code in a string", () => {
    expect(
      ERROR_CODES.some((c) => c.startsWith("E_INTENT_")),
      "the codes exist",
    ).toBe(true);
    const QUOTED = /["'`]E_INTENT_[A-Z$]/;
    expect(QUOTED.test(readFileSync("src/intent.ts", "utf8")), "the probe finds the codes where they are raised").toBe(
      true,
    );
    expect(files.filter((f) => QUOTED.test(readFileSync(f, "utf8")))).toEqual([]);
  });
});
