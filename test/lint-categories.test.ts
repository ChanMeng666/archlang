/**
 * Every lint rule declares its confidence CATEGORY (ruling RM-D60, card AF11).
 *
 * The category says how far a finding can be trusted: `correctness`, `suspicious`, `style` or
 * `pedantic` (`LINT_CATEGORIES`, `src/lint/context.ts`). It is declared by each rule, one per
 * code, and is metadata only. This file holds:
 *
 *  1. the shape: every rule names a category for exactly the codes it may emit;
 *  2. the table: each code's category, written out, so a change of category is an edit here that
 *     a reviewer reads (the reasons are in the PR that classified them, card AF11);
 *  3. the law: no category reaches `lint()`'s output, `lintWithCoverage()`'s or a diagnostic's
 *     JSON, over every example, the defect corpus and the taste corpus;
 *  4. where it IS said: `explain` (text and `--json`), for a lint code and for no other.
 */

import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve as resolvePath } from "node:path";
import { describe, expect, it } from "vitest";
import { diagnosticToJson, ERROR_CATALOG, LINT_CATEGORIES, LINT_CATEGORY_MEANINGS } from "../src/index.js";
import {
  type LintCategory,
  LINT_CODE_CATEGORIES,
  LINT_CODE_LAYERS,
  LINT_RULES,
  lint,
  lintWithCoverage,
} from "../src/lint.js";
import {
  EXPECTABLE_CODES,
  expectationTargets,
  INELIGIBLE_WARNINGS,
  NON_ELEMENT_CODES,
} from "../src/expectation-targets.js";
import { runArch } from "./helpers/cli.js";
import { EXAMPLES_WORLD, EXAMPLE_FILES, SHIPPED_EXAMPLES } from "./helpers/d4-oracle.js";

/** Each lint code's category. Edited on purpose, never to green a run. */
const CATEGORY: Readonly<Record<string, LintCategory>> = {
  W_ROOM_TOO_SMALL: "suspicious",
  W_ROOM_DISCONNECTED: "suspicious",
  W_BEDROOM_NO_WINDOW: "suspicious",
  W_ROOM_NOT_ENCLOSED: "suspicious",
  W_ROOM_NO_FIXTURE: "pedantic",
  W_GARAGE_TOO_NARROW: "suspicious",
  W_ROOM_TOO_NARROW: "suspicious",
  W_GARAGE_OPENING_UNDERSIZED: "suspicious",
  W_FURNITURE_OVERLAP: "suspicious",
  W_FURN_CLEARANCE: "suspicious",
  W_FIXTURE_FLOATING: "suspicious",
  W_FIXTURE_WRONG_ROOM: "suspicious",
  W_FURNITURE_WALL_COLLISION: "suspicious",
  W_BATH_VIA_BEDROOM: "suspicious",
  W_ROOM_UNREACHABLE: "suspicious",
  W_SWING_OBSTRUCTED: "suspicious",
  W_DOORWAY_BLOCKED: "suspicious",
  W_DOOR_CLEARANCE: "suspicious",
  W_ROOM_NO_CLEAR_PATH: "suspicious",
  W_NO_ENTRANCE: "suspicious",
  W_PATH_TOO_NARROW: "suspicious",
  W_CIRCUITOUS_PATH: "pedantic",
  W_ALIAS_MATCH: "pedantic",
  W_FIXTURE_BACK_TO_ROOM: "suspicious",
  W_DIM_INSIDE: "style",
  W_STAIR_UNMATCHED: "suspicious",
  W_DIM_OVERLAP: "style",
  W_ROOM_NOT_EQUATOR_FACING: "pedantic",
  W_POCKET_RUN: "suspicious",
  W_OUTDOOR_OVERLAPS_ROOM: "suspicious",
  W_BALCONY_NO_DOOR: "suspicious",
  W_DOOR_NEAR_CORNER: "suspicious",
  W_OPENING_NOT_DIMENSIONED: "style",
  W_ROOM_VIA_PRIVATE: "suspicious",
  W_WET_ROOM_DOOR: "suspicious",
  W_ENTRANCE_INTO_PRIVATE: "suspicious",
  W_OPENING_AT_JUNCTION: "suspicious",
  W_OPENING_OVERLAP: "suspicious",
  W_CONNECTOR_AMBIGUOUS: "suspicious",
  W_HABITABLE_NO_WINDOW: "suspicious",
  W_ROOM_MISSING_DEFINING: "pedantic",
  W_BOUNDARY_NO_WALL: "suspicious",
  W_FLOOR_UNASSIGNED: "suspicious",
  W_ROOM_OUTSIDE_SHELL: "suspicious",
  W_FURN_CLEAR_FRONT: "correctness",
  W_FURN_CLEAR_SIDES: "correctness",
  W_SEAT_FACING_AWAY: "suspicious",
  W_DIM_TEXT_MISMATCH: "correctness",
  W_ANNOTATION_OVERLAP: "style",
  W_TITLE_OVERFLOW: "style",
  W_WC_SIDE_CLEARANCE: "suspicious",
  W_FURNITURE_OVER_WINDOW: "suspicious",
  W_FOOTPRINT_TRANSPOSED: "suspicious",
  W_LEAF_ACROSS_DOORWAY: "suspicious",
  W_SWING_OVER_STAIR: "suspicious",
  W_STAIR_NO_LANDING: "suspicious",
  W_STAIR_SIDE_ENTRY: "suspicious",
  W_STAIR_HEAD_VOID: "suspicious",
  W_STAIR_TOO_STEEP: "suspicious",
  W_SHAFT_FOOTPRINT_MISMATCH: "suspicious",
  W_HOB_UNDER_WINDOW: "suspicious",
  W_HOB_FRIDGE_GAP: "suspicious",
  W_LEAF_TOO_WIDE: "suspicious",
  W_ACCESSIBLE_WC_SIDE_WALL: "suspicious",
  W_EXIT_APPROACH_BLOCKED: "suspicious",
  W_BED_UNDERSIZED: "suspicious",
  W_BED_HEAD_AT_WINDOW: "suspicious",
  W_WALL_END_SHORT: "suspicious",
  W_FURNITURE_ON_STAIR: "suspicious",
  W_EXTERIOR_RING_OPEN: "suspicious",
  W_FURNITURE_ON_VOID: "suspicious",
  W_STAIR_RISER_TOO_HIGH: "suspicious",
  W_LABEL_PIECE_MISSING: "pedantic",
  W_DIM_THICKNESS_UNPLACED: "style",
  W_EXTERIOR_DOOR_ONTO_ROOF: "suspicious",
  W_TABLE_NO_SEAT: "pedantic",
  W_STAIR_NO_VOID: "suspicious",
  W_SEAT_FACING_WALL: "suspicious",
  W_CORRIDOR_DRAWN_INSIDE: "pedantic",
  W_SEAT_DRAWN_TWICE: "suspicious",
  W_HOB_NO_LANDING: "suspicious",
  W_SCALE_WITHOUT_PAPER: "style",
  W_WALL_OUTSIDE_SHELL: "suspicious",
  W_OPENING_LONGER_THAN_WALL: "suspicious",
  W_OPENING_PAST_WALL_END: "suspicious",
  W_OPENING_ABOVE_LINING: "suspicious",
  W_OPENING_ABOVE_ROOF: "suspicious",
  W_ROOM_PAST_ROOF: "suspicious",
  W_STAIR_PAST_ROOF: "suspicious",
  W_STAIR_HEADROOM_LOW: "suspicious",
  W_ROOF_CONFLICT: "correctness",
  W_STAIR_NO_TRANSFER: "suspicious",
  W_DOOR_ONTO_VOID: "suspicious",
  W_EXPECT_UNFULFILLED: "correctness",
  W_STAIR_DIR_MISMATCH: "suspicious",
  W_PASSAGE_STEPS_NO_FIT: "suspicious",
  W_PASSAGE_STEPS_CLASH: "suspicious",
  W_PASSAGE_NO_STEPS: "suspicious",
  W_ROOM_NO_STEP_FREE_ROUTE: "suspicious",
};

/** Every `.arch` under a folder, sorted, as [relative name, source]. */
function archFiles(dir: string): Array<[string, string]> {
  const out: Array<[string, string]> = [];
  const walk = (d: string): void => {
    for (const f of readdirSync(d).sort()) {
      const p = join(d, f);
      if (statSync(p).isDirectory()) walk(p);
      else if (p.endsWith(".arch")) out.push([p.replaceAll("\\", "/"), readFileSync(p, "utf8")]);
    }
  };
  walk(resolvePath(dir));
  return out;
}

const CORPUS: Array<[string, string]> = [
  ...SHIPPED_EXAMPLES.map((rel): [string, string] => [`examples/${rel}`, EXAMPLE_FILES[rel]!]),
  ...archFiles("test/defect-corpus"),
  ...archFiles("test/taste-corpus"),
];

describe("lint rule categories: the shape", () => {
  it("every rule names one of the four categories for exactly its own codes", () => {
    for (const r of LINT_RULES) {
      if (typeof r.category === "string") {
        expect(LINT_CATEGORIES, r.name).toContain(r.category);
        continue;
      }
      expect(Object.keys(r.category).sort(), r.name).toEqual([...r.codes].sort());
      for (const k of Object.values(r.category)) expect(LINT_CATEGORIES, r.name).toContain(k);
      // A record is for codes that differ; one category for all is written as the word.
      expect(new Set(Object.values(r.category)).size, r.name).toBeGreaterThan(1);
    }
  });

  it("every lint code has a category, and nothing else has one", () => {
    expect(Object.keys(LINT_CODE_CATEGORIES).sort()).toEqual(Object.keys(LINT_CODE_LAYERS).sort());
    for (const c of Object.keys(LINT_CODE_CATEGORIES)) expect(ERROR_CATALOG[c]?.severity, c).toBe("warning");
  });

  it("each category has a meaning, and each is used", () => {
    expect(Object.keys(LINT_CATEGORY_MEANINGS)).toEqual([...LINT_CATEGORIES]);
    for (const k of LINT_CATEGORIES) expect(Object.values(LINT_CODE_CATEGORIES), k).toContain(k);
  });
});

describe("lint rule categories: the table", () => {
  it("each code is in the category the table gives it", () => {
    expect(LINT_CODE_CATEGORIES).toEqual(CATEGORY);
  });

  it("admits exactly the non-correctness lint warnings with an element owner", () => {
    // A floor finding sits beside an element but is about the uncovered floor itself.
    const unowned = ["W_NO_ENTRANCE", "W_TITLE_OVERFLOW", "W_SCALE_WITHOUT_PAPER", "W_FLOOR_UNASSIGNED"];
    const eligible: string[] = [];
    const ineligible: string[] = [];
    for (const code of Object.keys(ERROR_CATALOG)) {
      const category = LINT_CODE_CATEGORIES[code];
      const allowed = !!category && category !== "correctness" && !unowned.includes(code);
      expect(!!expectationTargets(code), code).toBe(allowed);
      if (allowed) eligible.push(code);
      else if (code.startsWith("W_")) ineligible.push(code);
    }
    expect([...EXPECTABLE_CODES].sort()).toEqual(eligible.sort());
    expect([...INELIGIBLE_WARNINGS].sort()).toEqual(ineligible.sort());
    expect([...NON_ELEMENT_CODES].sort()).toEqual(unowned.sort());
    for (const key of ["constructor", "__proto__", "toString"]) expect(expectationTargets(key)).toBeUndefined();
  });

  it("the `correctness` class is exactly this list", () => {
    // The class AF12 will refuse to `expect` away: kept small, and listed where a reader sees it grow.
    const correctness = Object.keys(CATEGORY).filter((c) => CATEGORY[c] === "correctness");
    expect(correctness.sort()).toEqual([
      "W_DIM_TEXT_MISMATCH",
      "W_EXPECT_UNFULFILLED",
      "W_FURN_CLEAR_FRONT",
      "W_FURN_CLEAR_SIDES",
      "W_ROOF_CONFLICT",
    ]);
  });
});

describe("lint rule categories: never in lint()'s output", () => {
  const WORDS = new RegExp(`"(category|${LINT_CATEGORIES.join("|")})"`);

  it("no diagnostic, coverage report or diagnostic JSON carries a category, over the corpus", () => {
    let warnings = 0;
    for (const [name, src] of CORPUS) {
      const opts = name.startsWith("examples/") ? { world: EXAMPLES_WORLD } : {};
      const ds = lint(src, opts);
      warnings += ds.length;
      for (const d of ds) {
        expect(Object.keys(d), `${name} ${d.code}`).not.toContain("category");
        expect(JSON.stringify(diagnosticToJson(src, d)), `${name} ${d.code}`).not.toMatch(/"category"/);
      }
      // The whole serialisation: no key named for it and no value that is a category word.
      expect(JSON.stringify(ds), name).not.toMatch(WORDS);
      expect(JSON.stringify(lintWithCoverage(src, opts)), name).not.toMatch(WORDS);
    }
    // Non-vacuous: the corpus raises warnings to look in.
    expect(warnings).toBeGreaterThan(100);
  }, 120_000);
});

describe("lint rule categories: where they are said", () => {
  it("`explain` gives a lint code's category, in text and in --json, and no other code one", async () => {
    const lintCode = await runArch(["explain", "W_ROOF_CONFLICT", "--json"]);
    expect(JSON.parse(lintCode.stdout)).toMatchObject({ ok: true, category: "correctness" });
    const text = await runArch(["explain", "w_habitable_no_window"]);
    expect(text.stdout).toContain(`Category:\n  suspicious: ${LINT_CATEGORY_MEANINGS.suspicious}`);
    // A compile-channel warning and an error are no lint findings: no category.
    for (const code of ["W_AREA_AS_LENGTH", "E_ROOM_SIZE"]) {
      const j = JSON.parse((await runArch(["explain", code, "--json"])).stdout) as Record<string, unknown>;
      expect(Object.keys(j), code).toEqual(["ok", "code", "entry"]);
      expect((await runArch(["explain", code])).stdout, code).not.toContain("Category:");
    }
  });
});
