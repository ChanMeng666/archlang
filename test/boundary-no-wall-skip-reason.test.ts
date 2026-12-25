// Card RM9.149: a `W_BOUNDARY_NO_WALL` storey that runs out of its step budget says which part spent
// it. The cap is `wall-index` when the crossing came while the walls' index was built or queried,
// `room-pairs` when it came while the rooms' pairs were compared. The meter is started near the limit, so each
// cause is a small plan.
import { resolvePlan } from "../src/resolve-full.js";
import { describe, expect, it } from "vitest";
import { countAnalysisSteps } from "../src/analysis-steps.js";
import { MAX_EVAL_STEPS } from "../src/expr.js";
import type { EnclosureBudgetCap } from "../src/lint/coverage.js";
import { buildLintContext } from "../src/lint/context.js";
import { boundaryNoWallMetered } from "../src/lint/rules/enclosure.js";
import { LINT_RULES } from "../src/lint/rules/index.js";
import { DEFAULT_RULESET } from "../src/lint/ruleset.js";
import { lintStoreys } from "../src/lint/storeys.js";
import { overlappingRows } from "./helpers/analysis-meter-law.js";

/** Meter the rule from `used` steps; the cap of each skip it filed, and its warnings. */
function run(src: string, used: number): { caps: Array<EnclosureBudgetCap | undefined>; found: number; steps: number } {
  const { ir, levels } = resolvePlan(src);
  const storey = lintStoreys(ir!, levels, DEFAULT_RULESET.tolMm)[0]!;
  const caps: Array<EnclosureBudgetCap | undefined> = [];
  const ctx = buildLintContext(storey.ir, DEFAULT_RULESET, LINT_RULES, storey.building, (_reason, _room, cap) =>
    caps.push(cap),
  );
  const { value, steps } = countAnalysisSteps(() => boundaryNoWallMetered(ctx, used));
  return { caps, found: value.length, steps };
}

/** Two rooms that meet along a run with no wall: one warning, charged last. */
const TWO_ROOMS = `plan "p" {
  units mm
  room at (0, 0) size 4000x3000
  room at (0, 3000) size 4000x3000
}
`;

/** Tiny walls set a small cell; 72 long ones fill about a million of them: the index costs ~1.3M steps. */
const MANY_WALLS = `plan "w" {
  units mm
  for i in 0..80 { wall partition thickness 10 { (i * 113, -9000) (i * 113 + 1, -9000) } }
  for k in 0..72 { wall partition thickness 10 { (k * 900000 - 32400000, 0) (k * 900000 - 31500000, 0) } }
  room at (-30000000, 1000) size 60000000x1000
  room at (-30000000, 2000) size 60000000x1000
}
`;

describe("W_BOUNDARY_NO_WALL's enclosure-budget skip names what spent the budget (RM9.149)", () => {
  it("a budget that ran out comparing the pairs is room-pairs", () => {
    const full = run(TWO_ROOMS, 0);
    expect(full.caps).toEqual([]);
    expect(full.found).toBe(1);
    // One step short of the whole run: the last charge, after the index, crosses.
    const cut = run(TWO_ROOMS, MAX_EVAL_STEPS - (full.steps - 1));
    expect(cut.caps).toEqual(["room-pairs"]);
  });

  it("a budget that ran out building the wall index is wall-index", () => {
    const cut = run(MANY_WALLS, MAX_EVAL_STEPS - 100_000);
    expect(cut.caps).toEqual(["wall-index"]);
    expect(cut.found).toBe(0);
  });

  it("a budget that ran out while a wall-index query walked its cells is wall-index", () => {
    // The build (about 1.3M steps) fits; the one run's query (about 0.68M) does not.
    const cut = run(MANY_WALLS, MAX_EVAL_STEPS - 1_600_000);
    expect(cut.caps).toEqual(["wall-index"]);
    expect(cut.found).toBe(0);
  });

  it("an input whose wall index alone costs the whole budget says wall-index at the real limit", () => {
    // 300 walls 900 m long, at a 113 mm cell, each filling its cells: no room pair is ever compared.
    const src = `plan "w" {
  units mm
  for i in 0..301 { wall partition thickness 10 { (i * 113, -9000) (i * 113 + 1, -9000) } }
  for k in 0..300 { wall partition thickness 10 { (-450000, 20000 + k * 500) (450000, 20000 + k * 500) } }
  room at (0, 0) size 4000x3000
  room at (0, 3000) size 4000x3000
}
`;
    const real = run(src, 0);
    expect(real.caps).toEqual(["wall-index"]);
    expect(real.steps).toBe(MAX_EVAL_STEPS);
    expect(real.found).toBe(0);
  }, 60_000);

  // Where the rooms spend most of the budget (86 % at 300 rows: 699,125 steps of index, 4,300,899 of
  // pairs) the cap is the pairs', whichever step happens to cross the limit.
  it.each([300, 301, 302, 303, 304, 305])(
    "a storey whose pairs spend most of the budget is room-pairs (%i rows)",
    (n) => {
      const tiny = `plan "A" {
  units mm
  for i in 0..20 { wall partition thickness 10 { (i * 113, -9000) (i * 113 + 1, -9000) } }
  wall partition thickness 10 { (0, -20000) (6000, -20000) }
`;
      const src = tiny + overlappingRows(n).replace(/^plan "A" \{\n {2}units mm\n/, "");
      const real = run(src, 0);
      expect(real.steps).toBe(MAX_EVAL_STEPS);
      expect(real.caps).toEqual(["room-pairs"]);
    },
    60_000,
  );
});
