/**
 * `frontClearanceByCategoryMm`: the ruleset's own clear depth in front of a piece, in place of the catalogue's
 * `clearanceMm` (`frontNeedMm`, `src/lint/clearance-measure.ts`). `W_FURN_CLEARANCE` and every position a hint
 * offers read the same figure, and `validateRuleset` refuses a category the catalogue lists no clearance for.
 */

import { describe, expect, it } from "vitest";
import { DEFAULT_RULESET, LINT_PROFILES, lint, lintWithCoverage } from "../src/index.js";
import { CATALOG_CATEGORIES } from "../src/fixtures-catalog.js";
import { frontClearanceMm } from "../src/fixtures-catalog-facts.js";
import { frontNeedMm } from "../src/lint/clearance-measure.js";
import { buildLintContext } from "../src/lint/context.js";
import { placementClear } from "../src/lint/fixture-paste.js";
import { ruleRefOf } from "../src/lint/rule-ref.js";
import { LINT_RULES } from "../src/lint/rules/index.js";
import { type LintRuleset, resolveRuleset } from "../src/lint/ruleset.js";
import { validateRuleset } from "../src/lint/ruleset-values.js";
import { resolvePlan } from "../src/resolve-full.js";

const CODE = "W_FURN_CLEARANCE";
type Fronts = LintRuleset["frontClearanceByCategoryMm"];
const own = (frontClearanceByCategoryMm: Fronts): { ruleset: Partial<LintRuleset> } => ({
  ruleset: { frontClearanceByCategoryMm },
});

/** A 6000 × 5000 room inside a 200 mm shell (inner faces 100 mm in). */
const room = (body: string): string => `plan "T" {
  units mm
  wall id=w exterior thickness 200 { (0,0) (6000,0) (6000,5000) (0,5000) close }
  room id=r at (0,0) size 6000x5000 label "Room"
  door id=d at (5000,5000) width 900 wall w
  ${body}
}`;

/** `piece` with its back on the north face and its front at y 800, and an armchair `gap` mm ahead of it. */
const facing = (piece: string, gap: number, clause = ""): string =>
  room(`furniture id=p ${piece} at (1000,100) size 700x700 ${clause}
  furniture id=c armchair at (1000,${800 + gap}) size 700x700`);

const found = (src: string, opts: Parameters<typeof lint>[1] = {}) => lint(src, opts).filter((d) => d.code === CODE);

describe("the figure W_FURN_CLEARANCE holds a piece to", () => {
  it("is the catalogue's with no entry, whatever else the table holds, and cites no key", () => {
    const src = facing("wc", 440);
    const plain = lint(src);
    expect(found(src)[0]?.message).toContain("needs 450 mm of clear space in front");
    expect(ruleRefOf(found(src)[0]!)).toBeUndefined();
    for (const table of [{}, { wc: undefined }, { hob: 900 }]) expect(lint(src, own(table))).toEqual(plain);
  });

  it("deepens: 480 mm is clear at the catalogue's 450 and short of 533, and the warning cites the key", () => {
    expect(found(facing("wc", 480))).toEqual([]);
    const [d, ...rest] = found(facing("wc", 480), own({ wc: 533 }));
    expect(rest).toEqual([]);
    expect(d!.message).toContain("needs 533 mm of clear space in front");
    expect(d!.message).toContain("leaves 480 mm (53 mm short)");
    expect(d!.hints!.join(" ")).toContain("a wall run with 533 mm of free floor");
    expect(ruleRefOf(d!)).toEqual({ key: "frontClearanceByCategoryMm.wc", value: 533, profile: null });
    expect(found(facing("wc", 533), own({ wc: 533 }))).toEqual([]);
  });

  it("lowers: 550 mm is short of the catalogue's 600 and clear at 500", () => {
    expect(found(facing("chest_of_drawers", 550))).toHaveLength(1);
    expect(found(facing("chest_of_drawers", 550), own({ chest_of_drawers: 500 }))).toEqual([]);
    expect(found(facing("chest_of_drawers", 490), own({ chest_of_drawers: 500 }))[0]?.message).toContain(
      "needs 500 mm of clear space in front",
    );
  });

  it("is a floor a shallower `clear front` does not silence, as the catalogue's is (ADR 0029)", () => {
    const codes = (gap: number, clear: string) =>
      lint(facing("wc", gap, clear), own({ wc: 533 }))
        .map((d) => d.code)
        .filter((c) => c === CODE || c === "W_FURN_CLEAR_FRONT");
    expect(codes(510, "clear front 500")).toEqual([CODE]);
    // At least as deep, the plan's own number replaces it.
    expect(codes(510, "clear front 533")).toEqual(["W_FURN_CLEAR_FRONT"]);
    // The same plan under a lower figure: 500 now stands in for the catalogue's 600.
    const chest = facing("chest_of_drawers", 550, "clear front 500");
    expect(found(chest)).toHaveLength(1);
    expect(found(chest, own({ chest_of_drawers: 500 }))).toEqual([]);
  });

  it("covers the whole family; a piece's own name wins, then the deepest, whatever the order", () => {
    const need = (table: Fronts, category: string) =>
      frontNeedMm(resolveRuleset({}, { frontClearanceByCategoryMm: table }), category);
    expect(need({ wc: 533 }, "toilet")).toBe(533);
    expect(need({ toilet: 533 }, "wc")).toBe(533);
    expect(need({ wc: 533, toilet: 400 }, "toilet")).toBe(400);
    expect(need({ stove: 600, hob: 700 }, "cooktop")).toBe(700);
    expect(need({ hob: 700, stove: 600 }, "cooktop")).toBe(700);
    expect(need({ hob: undefined, stove: 600 }, "hob")).toBe(600);
    expect(need({ wc: 533 }, "bidet")).toBe(450);
    expect(need({ wc: 533 }, "a_plugin_piece")).toBe(0);
    const cited = (table: Fronts) => ruleRefOf(found(facing("cooktop", 500), own(table))[0]!)?.key;
    expect(cited({ stove: 600, hob: 600 })).toBe("frontClearanceByCategoryMm.hob");
    expect(cited({ hob: 600, stove: 600 })).toBe("frontClearanceByCategoryMm.hob");
  });

  it("merges per category: the caller's entry over the profile's, the others kept", () => {
    const merged = resolveRuleset(
      { frontClearanceByCategoryMm: { wc: 533, basin: 500 } },
      { frontClearanceByCategoryMm: { wc: 600 } },
    );
    expect(merged.frontClearanceByCategoryMm).toEqual({ wc: 600, basin: 500 });
  });

  it("no default and no built-in profile sets one", () => {
    expect(DEFAULT_RULESET.frontClearanceByCategoryMm).toEqual({});
    for (const profile of Object.values(LINT_PROFILES)) expect(profile.frontClearanceByCategoryMm).toBeUndefined();
  });
});

describe("what counts as standing in front does not change with the figure", () => {
  it("another sanitary fixture counts below `frontBodyDepthMm`, not below the figure", () => {
    const src = room(`furniture id=p wc at (1000,100) size 400x700
  furniture id=b basin at (900,1300) size 600x450 rotate 180`);
    expect(found(src, own({ wc: 533 }))).toEqual([]);
    const both = { ruleset: { frontClearanceByCategoryMm: { wc: 533 }, frontBodyDepthMm: 533 } };
    expect(found(src, both)[0]?.message).toContain("leaves 500 mm (33 mm short)");
  });

  // A basin whose front is at y 550, a wall from y 1150 to 1250, and a piece beyond it at y 1300: all
  // deeper than the catalogue's 450, so the walls must be read as deep as the ruleset's figure.
  const beyond = (piece: string, wall: string) =>
    room(`${wall}
  furniture id=p basin at (1000,100) size 600x450
  furniture id=g ${piece} at (1000,1300) size 600x650`);
  const WALL = "wall id=q partition thickness 100 { (0,1200) (6000,1200) }";

  it("a wall past the catalogue's depth still hides an appliance beyond it", () => {
    expect(found(beyond("fridge", ""), own({ basin: 1500 }))).toHaveLength(1);
    expect(found(beyond("fridge", WALL), own({ basin: 1500 }))).toEqual([]);
  });

  it("and a fixed piece beyond it", () => {
    const deep = { ruleset: { frontClearanceByCategoryMm: { basin: 1500 }, frontBodyDepthMm: 1500 } };
    expect(found(beyond("shower", ""), deep)).toHaveLength(1);
    expect(found(beyond("shower", WALL), deep)).toEqual([]);
  });
});

describe("the hints read the same figure", () => {
  /** Whether a piece may be put with its back on the north face, front at y 800, with `src`'s pieces there. */
  const context = (src: string, table: Fronts) => {
    const rules = resolveRuleset({}, { frontClearanceByCategoryMm: table });
    return buildLintContext(resolvePlan(src).ir!, rules, LINT_RULES);
  };
  const at = (y: number) => ({ x: 1000, y, w: 700, h: 700 });

  it("a proposed piece keeps its own front clear, and every standing piece's", () => {
    const chair = room("furniture armchair at (1000,1280) size 700x700");
    expect(placementClear(context(chair, {}), at(100), "wc", 0)).toBe(true);
    expect(placementClear(context(chair, { wc: 533 }), at(100), "wc", 0)).toBe(false);
    const wc = room("furniture wc at (1000,100) size 700x700");
    expect(placementClear(context(wc, {}), at(1280), "armchair", 0)).toBe(true);
    expect(placementClear(context(wc, { wc: 533 }), at(1280), "armchair", 0)).toBe(false);
    const chest = room("furniture chest_of_drawers at (1000,100) size 700x700");
    expect(placementClear(context(chest, {}), at(1350), "armchair", 0)).toBe(false);
    expect(placementClear(context(chest, { dresser: 500 }), at(1350), "armchair", 0)).toBe(true);
  });

  // An armchair on the south wall, drawn into a stub wall at x 2950 to 3050. The nearest place clear of the stub
  // is to its right (offset 2600), `gap` mm in front of the WC on the north wall; the next is to its left (3400).
  const across = (gap: number, offset: number) => `plan "T" {
  units mm
  wall id=w exterior thickness 200 { (0,0) (6000,0) (6000,${1600 + gap}) (0,${1600 + gap}) close }
  wall id=s partition thickness 100 { (3000,${1600 + gap}) (3000,${1000 + gap}) }
  room id=r at (0,0) size 6000x${1600 + gap} label "Room"
  door id=d at (5500,0) width 700 wall w
  furniture id=p wc at (3200,100) size 400x700
  furniture id=c armchair against wall w segment 2 offset ${offset} side left size 700x700
}`;

  // 1500 is deeper than any figure in the catalogue, so the search for a place must look that far too.
  for (const [gap, figure] of [
    [600, 700],
    [1500, 1600],
  ] as const)
    it(`an \`offset\` a hint offers does not raise the warning: ${gap} mm in front of a WC held to ${figure}`, () => {
      const hint = (table: Fronts) =>
        lint(across(gap, 2900), own(table)).find((d) => d.code === "W_FURNITURE_WALL_COLLISION")?.hints?.[0];
      expect(hint({})).toContain("`offset 2600` clears it");
      expect(hint({ wc: figure })).toContain("`offset 3400` clears it");
      expect(found(across(gap, 2600), own({ wc: figure }))).toHaveLength(1);
      expect(found(across(gap, 3400), own({ wc: figure }))).toEqual([]);
    });
});

describe("E_RULESET_VALUE: what the table refuses", () => {
  const errors = (table: Record<string, unknown>) =>
    validateRuleset(resolveRuleset({}, { frontClearanceByCategoryMm: table as Fronts }));

  it("takes every category the catalogue lists a clearance for, and no other", () => {
    for (const category of CATALOG_CATEGORIES)
      expect(errors({ [category]: 500 }), category).toHaveLength(frontClearanceMm(category) > 0 ? 0 : 1);
    for (const name of ["constructor", "WC", "", "bedroom"]) expect(errors({ [name]: 500 }), name).toHaveLength(1);
  });

  it("names the category, offers the nearest one, and runs no rule", () => {
    const r = lintWithCoverage(facing("wc", 100), own({ toilett: 500 }));
    expect(r.coverage).toBeNull();
    expect(r.diagnostics).toEqual([
      {
        code: "E_RULESET_VALUE",
        severity: "error",
        message:
          'The lint ruleset\'s `frontClearanceByCategoryMm` takes only a category the catalogue lists a front clearance for; "toilett" is not one, so no rule ran',
        span: { start: 0, end: 0 },
        hints: ['Did you mean "toilet"?'],
      },
    ]);
    // A name of any length is cut in the message.
    expect(errors({ ["x".repeat(5000)]: 500 })[0]!.message.length).toBeLessThan(300);
  });

  it("refuses a figure that is not a number above 0 and within the range", () => {
    const bad = [0, -1, Number.NaN, Infinity, 1e300, null, "500", {}, true];
    for (const v of bad) {
      const ds = errors({ wc: v });
      expect(ds, String(v)).toHaveLength(1);
      expect(ds[0]!.message).toContain("`frontClearanceByCategoryMm.wc` must be a finite number above 0 and within");
    }
    expect(errors({ wc: 0 })[0]!.message).toContain("; it is zero or less,");
    expect(errors({ wc: 0.5 })).toEqual([]);
  });

  it("reports each bad entry once, in one order whatever the caller's", () => {
    const messages = (table: Record<string, unknown>) => errors(table).map((d) => d.message);
    const ds = messages({ wc: 0, wardrobe: 600, basin: null });
    expect(ds).toHaveLength(3);
    expect(messages({ basin: null, wardrobe: 600, wc: 0 })).toEqual(ds);
  });
});
