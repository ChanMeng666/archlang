/**
 * `FixtureSpec.clearOfFloor`, `FixtureSpec.low` and `FixtureSpec.carries` — a wall-hung TV over a
 * low unit (showcase-redesign SR7.4).
 *
 * A `tv` hangs on its wall clear of the floor, so a sideboard or a chest of drawers under it is the
 * arrangement, and `W_FURNITURE_OVERLAP` no longer reads that pair as a collision. It is NOT
 * `overhead`: the cut plane passes through the screen, so it stays on the `body` layer and every
 * other rule that reads that layer still sees it. The exemption is a PAIR test (`collidesInPlan`)
 * against a POSITIVE list (`low`, held to the 3D heights by
 * `packages/archlang-3d/test/low-under-tv.test.ts`), so each case below carries its counterexample:
 *
 *   - two TVs overlapping each other still warn;
 *   - a TV over anything not `low` still warns: a fireplace's mantel, a wardrobe;
 *   - a TV over a `tv_unit` still warns, because the console's symbol already draws a television
 *     (`carries`), so the plan would show two, and the hint names the `sideboard`, which draws none.
 *
 * `repair` reads the same predicate in its conflict census and its mover, so a pair lint passes is
 * neither a conflict nor pushed apart (the rug and overhead layers included).
 */

import { describe, expect, it } from "vitest";
import { lint, repair } from "../src/index.js";
import { sourceConflicts } from "../src/repair.js";
import { CATALOG_CATEGORIES, fixtureSpec } from "../src/fixtures-catalog.js";
import { isOverhead } from "../src/fixtures-catalog-facts.js";
import {
  collidesInPlan,
  cutPlaneLayer,
  drawsAlready,
  isClearOfFloor,
  isLowUnit,
} from "../src/fixtures-catalog-facts.js";

/** A living room with a door and a window, so the only diagnostics are the furniture's. */
const plan = (body: string): string => `plan "TV" {
  units mm
  room id=r at (0,0) size 5000x4500 label "Living" uses living
  walls from rooms exterior 300 partition 100
  door id=d_front on r.bottom at 1000 from start width 1000 swing inward
  window casement on r.top at 2500 from start width 1500
${body}
}
`;
const diags = (body: string) => lint(plan(body));
const codes = (body: string): string[] => diags(body).map((d) => d.code ?? "");

/** The card's repro, with the unit under the TV as a parameter. */
const under = (unit: string, size = "1800x450"): string =>
  `  furniture ${unit} against r.left offset 2200 size ${size}\n  furniture tv against r.left offset 2200 size 1400x100`;

describe("the catalogue", () => {
  it("`clearOfFloor` is set on `tv` alone, and `tv` stays on the body layer, not overhead", () => {
    expect(CATALOG_CATEGORIES.filter(isClearOfFloor)).toEqual(["tv"]);
    expect(cutPlaneLayer("tv")).toBe("body");
    expect(isOverhead("tv")).toBe(false);
  });

  it("`low` is the positive list of what stands under a wall-hung TV, every alias included", () => {
    expect([...CATALOG_CATEGORIES.filter(isLowUnit)].sort()).toEqual([
      "bench",
      "buffet",
      "chest_of_drawers",
      "console_table",
      "dresser",
      "radiator",
      "sideboard",
    ]);
    // A mantel, a tall unit and the console that draws its own TV are not.
    for (const c of ["fireplace", "wardrobe", "tv_unit", "shoe_cabinet", "desk", "coat_rack", "floor_lamp"]) {
      expect(isLowUnit(c), c).toBe(false);
    }
  });

  it("`carries`: a `tv_unit` draws a `tv`, and the word for the console without one is a `sideboard`", () => {
    expect(drawsAlready("tv_unit", "tv")).toBe("sideboard");
    expect(drawsAlready("sideboard", "tv")).toBeNull();
    expect(drawsAlready("tv", "tv_unit")).toBeNull();
    // Every `carries` names a clear-of-floor family and a catalogued `low` word that carries nothing.
    for (const c of CATALOG_CATEGORIES) {
      const carries = fixtureSpec(c)?.carries;
      if (!carries) continue;
      expect(isClearOfFloor(carries.family), c).toBe(true);
      expect(isLowUnit(carries.without), c).toBe(true);
      expect(fixtureSpec(carries.without)?.carries, c).toBeUndefined();
    }
  });

  it("`collidesInPlan` is symmetric and exempts exactly a hung piece over a `low` unit", () => {
    const cases: [string, string, boolean][] = [
      ["tv", "sideboard", false],
      ["tv", "buffet", false],
      ["tv", "dresser", false],
      ["tv", "chest_of_drawers", false],
      ["tv", "console_table", false],
      ["tv", "radiator", false],
      ["tv", "bench", false],
      ["tv", "fireplace", true],
      ["tv", "widget", true],
      ["tv", "tv", true],
      ["tv", "tv_unit", true],
      ["tv", "wardrobe", true],
      ["tv", "fridge", true],
      ["sideboard", "sideboard", true],
      ["sideboard", "bench", true],
      // The layers are unchanged: a rug or a picture never collides with a TV, as before.
      ["tv", "rug", false],
      ["tv", "wall_art", false],
      ["wall_art", "wall_ac", true],
      ["hob", "range_hood", false],
    ];
    for (const [a, b, want] of cases) {
      expect(collidesInPlan(a, b), `${a} / ${b}`).toBe(want);
      expect(collidesInPlan(b, a), `${b} / ${a}`).toBe(want);
    }
  });
});

describe("`W_FURNITURE_OVERLAP` — a wall-hung TV", () => {
  it("over a sideboard is the arrangement: the plan lints clean", () => {
    expect(codes(under("sideboard"))).toEqual([]);
  });

  it("…and over a chest of drawers likewise", () => {
    expect(codes(under("dresser", "1200x450"))).not.toContain("W_FURNITURE_OVERLAP");
  });

  it("over a fireplace still warns: its mantel stands where the screen hangs", () => {
    expect(codes(under("fireplace", "1200x400"))).toContain("W_FURNITURE_OVERLAP");
  });

  it("over a `tv_unit` still warns: the console draws its own television, and the hint says so", () => {
    for (const body of [under("tv_unit"), under("tv_unit").split("\n").reverse().join("\n")]) {
      const overlap = diags(body).filter((d) => d.code === "W_FURNITURE_OVERLAP");
      expect(overlap).toHaveLength(1);
      expect(overlap[0]!.hints).toEqual([
        "A `tv_unit` already draws a `tv` on it, so the plan shows two: delete the `tv`, or draw the unit under a wall-hung `tv` as a `sideboard`, which draws none.",
      ]);
    }
  });

  it("over another TV still warns", () => {
    const body =
      "  furniture tv against r.left offset 2200 size 1400x100\n  furniture tv against r.left offset 2600 size 1400x100";
    expect(codes(body)).toContain("W_FURNITURE_OVERLAP");
  });

  it("over a tall unit still warns: a wardrobe stands through the screen", () => {
    expect(codes(under("wardrobe", "1800x600"))).toContain("W_FURNITURE_OVERLAP");
  });

  it("two overhead wall pieces overlapping each other still warn, as before", () => {
    const body = "  furniture wall_ac against r.left offset 2200\n  furniture wall_art against r.left offset 2400";
    expect(codes(body)).toContain("W_FURNITURE_OVERLAP");
  });

  it("the ordinary hint is unchanged for every other pair", () => {
    const overlap = diags(under("wardrobe", "1800x600")).find((d) => d.code === "W_FURNITURE_OVERLAP");
    expect(overlap?.hints).toEqual(["Move or resize one piece so they don't intersect; leave a walkway between them."]);
  });
});

describe("`repair` reads the same pairs as lint", () => {
  /** The overlap keys of `sourceConflicts`, the census `repair`, `finish` and `furnish` compare. */
  const overlapKeys = (body: string): string[] =>
    [...sourceConflicts(plan(body))!.conflicts.keys()].filter((k) => k.split("|")[1] === "overlap");

  it("the conflict census: a TV over a sideboard is none, a TV over a `tv_unit` is one", () => {
    expect(overlapKeys(under("sideboard"))).toEqual([]);
    expect(overlapKeys(under("tv_unit"))).toHaveLength(1);
    expect(overlapKeys(under("fireplace", "1200x400"))).toHaveLength(1);
  });

  it("the mover leaves a lint-clean TV over a sideboard where it is", () => {
    // Placed with `at`, so repair may rewrite either piece; the TV's lower end overlaps the board.
    const body =
      "  furniture sideboard at (150,1300) size 450x1800 rotate 270\n  furniture tv at (150,3050) size 100x1200 rotate 270";
    expect(lint(plan(body))).toEqual([]);
    const r = repair(plan(body));
    expect(r.changes).toEqual([]);
    expect(r.unresolved).toEqual([]);
    expect(r.changed).toBe(false);
  });

  it("…and a sofa on its rug, and a picture over a sideboard: different layers never push", () => {
    for (const body of [
      "  furniture rug at (1500,1500) size 2000x1400\n  furniture sofa at (1600,1600) size 2000x900",
      "  furniture sideboard at (150,1300) size 450x1800 rotate 270\n  furniture wall_art at (150,1500) size 50x900 rotate 270",
    ]) {
      expect(lint(plan(body))).toEqual([]);
      const r = repair(plan(body));
      expect(r.changes, body).toEqual([]);
      expect(r.unresolved, body).toEqual([]);
    }
  });

  it("…while two pieces at the same height are still separated", () => {
    // The counterexample: the same `at` geometry with a sofa for the rug is an overlap lint
    // reports, and the mover still pushes the later piece clear.
    const body = "  furniture armchair at (1500,1500) size 2000x1400\n  furniture sofa at (1600,1600) size 2000x900";
    expect(lint(plan(body)).map((d) => d.code)).toContain("W_FURNITURE_OVERLAP");
    expect(repair(plan(body)).changes.map((c) => c.kind)).toContain("moved");
  });
});
