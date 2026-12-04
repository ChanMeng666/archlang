/**
 * `FixtureSpec.clearOfFloor` and `FixtureSpec.carries` — a wall-hung TV over a low unit
 * (showcase-redesign SR7.4).
 *
 * A `tv` hangs on its wall clear of the floor, so a sideboard, a dresser or a fireplace under it
 * is the arrangement, and `W_FURNITURE_OVERLAP` no longer reads that pair as a collision. It is
 * NOT `overhead`: the cut plane passes through the screen, so it stays on the `body` layer and
 * every other rule that reads that layer still sees it. The exemption is a PAIR test
 * (`collidesInPlan`), so each case below carries its counterexample:
 *
 *   - two TVs overlapping each other still warn;
 *   - a TV over a TALL unit (a wardrobe, to about a door head) still warns;
 *   - a TV over a `tv_unit` still warns, because the console's symbol already draws a television
 *     (`carries`), so the plan would show two, and the hint names the `sideboard`, which draws none.
 */

import { describe, expect, it } from "vitest";
import { lint } from "../src/index.js";
import {
  CATALOG_CATEGORIES,
  collidesInPlan,
  cutPlaneLayer,
  drawsAlready,
  fixtureSpec,
  isClearOfFloor,
  isOverhead,
  isTallUnit,
} from "../src/fixtures-catalog.js";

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

  it("`carries`: a `tv_unit` draws a `tv`, and the word for the console without one is a `sideboard`", () => {
    expect(drawsAlready("tv_unit", "tv")).toBe("sideboard");
    expect(drawsAlready("sideboard", "tv")).toBeNull();
    expect(drawsAlready("tv", "tv_unit")).toBeNull();
    // Every `carries` names a clear-of-floor family and a catalogued word that carries nothing.
    for (const c of CATALOG_CATEGORIES) {
      const carries = fixtureSpec(c)?.carries;
      if (!carries) continue;
      expect(isClearOfFloor(carries.family), c).toBe(true);
      expect(fixtureSpec(carries.without), c).not.toBeNull();
      expect(fixtureSpec(carries.without)?.carries, c).toBeUndefined();
    }
  });

  it("`collidesInPlan` is symmetric and exempts exactly a hung piece over a low unit", () => {
    const cases: [string, string, boolean][] = [
      ["tv", "sideboard", false],
      ["tv", "dresser", false],
      ["tv", "fireplace", false],
      ["tv", "widget", false],
      ["tv", "tv", true],
      ["tv", "tv_unit", true],
      ["tv", "wardrobe", true],
      ["tv", "fridge", true],
      ["sideboard", "sideboard", true],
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
    expect(isTallUnit("wardrobe")).toBe(true);
  });
});

describe("`W_FURNITURE_OVERLAP` — a wall-hung TV", () => {
  it("over a sideboard is the arrangement: the plan lints clean", () => {
    expect(codes(under("sideboard"))).toEqual([]);
  });

  it("…and over a fireplace or a dresser likewise", () => {
    expect(codes(under("fireplace", "1200x400"))).not.toContain("W_FURNITURE_OVERLAP");
    expect(codes(under("dresser", "1200x450"))).not.toContain("W_FURNITURE_OVERLAP");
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
