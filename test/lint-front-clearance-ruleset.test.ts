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
    // No clearance in the catalogue, none from a table: nothing for an entry to replace.
    expect(need({ wardrobe: 600 }, "wardrobe")).toBe(0);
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

/** One of the eight ways a drawing can lie: a turn, and a flip before it. */
interface Way {
  turn: 0 | 90 | 180 | 270;
  flip: boolean;
}
const WAYS: Way[] = ([0, 90, 180, 270] as const).flatMap((turn) => [false, true].map((flip) => ({ turn, flip })));
const SIDE = 6000;

/** A point of the upright drawing in a 6000 mm square, as `way` lays it. */
const lay = ({ turn, flip }: Way, x: number, y: number): [number, number] => {
  let p: [number, number] = [flip ? SIDE - x : x, y];
  for (let t = 0; t < turn; t += 90) p = [SIDE - p[1], p[0]];
  return p;
};
const layRect = (way: Way, x: number, y: number, w: number, h: number) => {
  const [p, q] = [lay(way, x, y), lay(way, x + w, y + h)];
  return {
    x: Math.min(p[0], q[0]),
    y: Math.min(p[1], q[1]),
    w: Math.abs(p[0] - q[0]),
    h: Math.abs(p[1] - q[1]),
  };
};

/** The rows of a storey drawn upright (backs on the north wall) and laid `way`. */
const laid = (way: Way) => {
  const at = (x: number, y: number) => `(${lay(way, x, y).join(",")})`;
  return {
    wall: (id: string, x1: number, x2: number, y: number) =>
      `wall id=${id} partition thickness 100 { ${at(x1, y)} ${at(x2, y)} }`,
    opening: (x: number, y: number, wall: string) => `opening at ${at(x, y)} width 900 wall ${wall}`,
    piece: (category: string, x: number, y: number, w: number, h: number, turn: number = way.turn) => {
      const r = layRect(way, x, y, w, h);
      return `furniture ${category} at (${r.x},${r.y}) size ${r.w}x${r.h} rotate ${turn}`;
    },
    plan: (...rows: string[]) => `plan "T" {
  units mm
  wall id=w exterior thickness 200 { (0,0) (${SIDE},0) (${SIDE},${SIDE}) (0,${SIDE}) close }
  room id=r at (0,0) size ${SIDE}x${SIDE} label "Room"
  ${rows.join("\n  ")}
}`,
  };
};

describe("walls hide a free-standing piece past the catalogue's depth (RM9.955)", () => {
  // The piece's front is at y 700. The wall runs from y 1450 to 1550, and the chair beyond it from y 1600.
  const CASES = [
    ["basin", 600],
    ["stove", 600],
    ["dresser", 1200],
  ] as const;
  const DEEP = 1500;
  const clearAt = (src: string, table: Fronts, r: ReturnType<typeof layRect>, category: string, turn: number) =>
    placementClear(
      buildLintContext(resolvePlan(src).ir!, resolveRuleset({}, { frontClearanceByCategoryMm: table }), LINT_RULES),
      r,
      category,
      turn,
    );

  for (const [category, wide] of CASES)
    it(`an armchair in front of a ${category}, all eight ways`, () => {
      const table = { [category]: DEEP };
      for (const way of WAYS) {
        const name = JSON.stringify(way);
        const d = laid(way);
        const p = d.piece(category, 2000, 100, wide, 600);
        const chair = (y: number) => d.piece("armchair", 2000, y, 600, 700, 0);
        const count = (...rows: string[]) => found(d.plan(...rows), own(table)).length;
        const whole = d.wall("q", 0, SIDE, 1500);
        expect(count(p, chair(1600)), name).toBe(1);
        expect(count(p, chair(1600), whole), name).toBe(0);
        // Against the far face of the wall, and on this side of it.
        expect(count(p, chair(1550), whole), name).toBe(0);
        expect(count(p, chair(740), whole), name).toBe(1);
        // A wall over part of the chair, two that meet over it, and one with a way through there.
        expect(count(p, chair(1600), d.wall("q", 0, 2300, 1500)), name).toBe(1);
        expect(count(p, chair(1600), d.wall("q", 0, 2300, 1500), d.wall("s", 2300, SIDE, 1500)), name).toBe(0);
        expect(count(p, chair(1600), whole, d.opening(2300, 1500, "q")), name).toBe(1);

        // A position a hint offers, both ways round.
        const at = layRect(way, 2000, 1600, 600, 700);
        expect(clearAt(d.plan(p), table, at, "armchair", 0), name).toBe(false);
        expect(clearAt(d.plan(p, whole), table, at, "armchair", 0), name).toBe(true);
        const back = layRect(way, 2000, 100, wide, 600);
        expect(clearAt(d.plan(chair(1600)), table, back, category, way.turn), name).toBe(false);
        expect(clearAt(d.plan(chair(1600), whole), table, back, category, way.turn), name).toBe(true);
      }
    });

  it("a bed in the next room is not in front of a WC held to 1200", () => {
    for (const way of WAYS) {
      const d = laid(way);
      const rows = [d.piece("wc", 2000, 100, 400, 700), d.piece("bed", 1500, 1650, 1500, 2000)];
      const table = own({ wc: 1200 });
      expect(found(d.plan(...rows), table)).toHaveLength(1);
      expect(found(d.plan(...rows, d.wall("q", 0, SIDE, 1550)), table)).toEqual([]);
    }
  });

  it("at the catalogue's own figure nothing changes, and a wall alone is never measured", () => {
    const d = laid(WAYS[0]!);
    const wc = d.piece("wc", 2000, 100, 400, 700);
    const near = d.plan(wc, d.wall("q", 0, SIDE, 1000), d.piece("armchair", 2000, 1100, 600, 700, 0));
    const words = (opts: Parameters<typeof lint>[1]) => lint(near, opts).map((x) => [x.code, x.message, x.hints]);
    expect(words(own({ wc: 450 }))).toEqual(words({}));
    expect(found(near)).toHaveLength(1);
    expect(found(d.plan(wc, d.wall("q", 0, SIDE, 1150)), own({ wc: 1200 }))).toEqual([]);
  });

  it("a curved wall between the two is not measured: no warning, and the coverage says so", () => {
    const d = laid(WAYS[0]!);
    const rows = [d.piece("stove", 2000, 100, 600, 600), d.piece("armchair", 2000, 2400, 600, 700, 0)];
    const arc = "wall id=q partition thickness 100 { (500,1600) arc (4100,1600) radius 4000 }";
    const run = (...more: string[]) => lintWithCoverage(d.plan(...rows, ...more), own({ stove: 2000 }));
    expect(run().diagnostics.filter((x) => x.code === CODE)).toHaveLength(1);
    const curved = run(arc);
    expect(curved.diagnostics.filter((x) => x.code === CODE)).toEqual([]);
    expect(JSON.stringify(curved.coverage)).toContain("curved-front-wall");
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

  it("an `offset` in front of a WC that a wall hides is offered", () => {
    const hidden = (offset: number) =>
      across(1500, offset).replace(
        "  room id=r",
        "  wall id=q partition thickness 100 { (0,1500) (6000,1500) }\n  room id=r",
      );
    const ds = lint(hidden(2900), own({ wc: 1600 }));
    expect(ds.find((d) => d.code === "W_FURNITURE_WALL_COLLISION")?.hints?.[0]).toContain("`offset 2600` clears it");
    expect(found(hidden(2600), own({ wc: 1600 }))).toEqual([]);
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

  it("refuses an own entry named `__proto__`, and leaves the prototype alone", () => {
    const table = JSON.parse('{"__proto__": 500}') as Record<string, unknown>;
    expect(Object.hasOwn(table, "__proto__")).toBe(true);
    const [d, ...rest] = lint(facing("wc", 100), own(table as Fronts));
    expect(rest).toEqual([]);
    expect(d).toMatchObject({ code: "E_RULESET_VALUE", message: expect.stringContaining('"__proto__" is not one') });
    expect(({} as Record<string, unknown>)["500"]).toBeUndefined();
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
