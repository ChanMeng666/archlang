/**
 * Wall dormers (card RM9.430, issue #2067, § 6 of `docs/plans/product-roadmap/design/rm9.78-combined-roofs.md`):
 * `dormer <side> <from> <to> eaves <mm> pitch <deg> [ceiling <mm>]` after a `ridge` roof's values.
 *
 * Every expected height is worked out here from the written dimensions, never read back from the compiler. The room is
 * 9000 × 7000 on the centreline of a 300 mm wall: outer faces at y = -150 and 7150, inner ones at 150 and 6850. With
 * `u` the way in from the outer face, the main plane is `1720 + tan 40° · u` and the dormer's `2600 + tan 10° · u`.
 *
 * The oracle of a clear height is {@link heights}: under a dormer the higher of the two linings, elsewhere the main
 * one. Swap the two (read the main lining between the cheeks) and "the higher of the two linings" goes red.
 */

import { describe, expect, it } from "vitest";
import { joinRoofs } from "../src/analyze/roof-valleys.js";
import { withStepMeter } from "../src/expr.js";
import { pointInPolygon } from "../src/geometry/polygon.js";
import { planeOf, zAt } from "../src/geometry/roof-plane.js";
import {
  compile,
  describe as describePlan,
  diffPlans,
  format,
  lint,
  resolvePlan,
  type RRoof,
  type RRoofSurface,
  roofValleys,
} from "../src/index.js";
import { TURNS, turnedPlan } from "./helpers/turned-plan.js";
import { checkDormerPreflight } from "./helpers/dormer-preflight.js";

checkDormerPreflight();

const tan = (deg: number): number => Math.tan((deg * Math.PI) / 180);
const plan = (body: string): string => `plan "Dormer" {\n  units mm\n  ${body}\n}\n`;
const SHELL = "wall id=shell exterior thickness 300 { (0,0) (9000,0) (9000,7000) (0,7000) close }";
const attic = (roof: string, more = ""): string =>
  plan(`${SHELL}\n  room id=all at (0,0) size 9000x7000\n  ${more}\n  roof overhang 500 ${roof}`);
const DORMER = "dormer up 2000 6000 eaves 2600 pitch 10 ceiling 2400";
const GABLE = "ridge x pitch 40 eaves 1720";
const LINED = `${GABLE} ceiling 1500`;

const errors = (src: string) => compile(src).diagnostics.filter((d) => d.severity === "error");
const resolved = (src: string) => {
  const r = resolvePlan(src);
  expect(r.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  return r.levels[0]?.ir ?? r.ir!;
};
const roofOf = (src: string): RRoof => resolved(src).elements.find((e) => e.kind === "roof") as RRoof;
/** The first roof's surfaces as the core's own readers take them. */
const read = (src: string): RRoofSurface[] => {
  const ir = resolved(src);
  const roofs = ir.elements.filter((e) => e.kind === "roof") as RRoof[];
  const r = withStepMeter(0, () => joinRoofs(roofs, ir.walls));
  if (!("value" in r)) throw new Error("out of steps");
  return r.value.surfaces.get(roofs[0]!) ?? roofs[0]!.surfaces!;
};
const rooms = (src: string) => describePlan(src, { facts: ["headroom"] }).headroom!.rooms;

describe("the card's own figures", () => {
  const roof = roofOf(attic(`${GABLE} ${DORMER}`));
  const d = roof.dormers![0]!;
  const deep = (2600 - 1720) / (tan(40) - tan(10));

  it("the two roofs meet 1328 mm in from the outer face, 2834 mm up", () => {
    expect(Math.round(deep)).toBe(1328);
    for (const p of d.valley) expect(p.y + 150).toBeCloseTo(deep, 6);
    expect(d.valley.map((p) => p.x)).toEqual([2000, 6000]);
    const top = 1720 + tan(40) * deep;
    expect(Math.round(top)).toBe(2834);
    for (const k of d.cheeks) {
      expect(k.dormer[1]).toBeCloseTo(top, 6);
      expect(k.main[1]).toBe(k.dormer[1]);
      expect([k.dormer[0], k.main[0]]).toEqual([2600, 1720]);
    }
  });

  it("`RRoof.surfaces` and `roofValleys` stay as declared, and the plan draws nothing for it", () => {
    const [bare, src] = [attic(LINED), attic(`${LINED} ${DORMER}`)];
    expect(roofOf(src).surfaces).toEqual(roofOf(bare).surfaces);
    expect(roofValleys(resolved(src))).toEqual({ meetings: [], surfaces: new Map() });
    expect(compile(src).svg).toBe(compile(bare).svg);
    expect(roofOf(bare).dormers).toBeUndefined();
  });

  it("all four rooms of the reporter's plan have a clear height once the roof has a lining", () => {
    const src = plan(`${SHELL}
  wall id=a partition thickness 150 { (2000,0) (2000,3500) }
  wall id=b partition thickness 150 { (6000,0) (6000,3500) }
  wall id=c partition thickness 150 { (0,3500) (9000,3500) }
  room id=west at (0,0) size 2000x3500
  room id=bath at (2000,0) size 4000x3500
  room id=east at (6000,0) size 3000x3500
  room id=south at (0,3500) size 9000x3500
  roof overhang 500 ${LINED} ${DORMER}`);
    const got = rooms(src);
    expect(got.map((r) => r.omitted)).toEqual([undefined, undefined, undefined, undefined]);
    const bath = got.find((r) => r.id === "bath")!;
    // Between the partitions' faces and from the inner face to the back one: all of it under the dormer's lining.
    const floor = (3850 * (3425 - 150)) / 1e6;
    expect(bath.bands).toEqual({ from_2_m2: Math.round(floor * 100) / 100, from_1_to_2_m2: 0, under_1_m2: 0 });
    expect(bath.lines).toEqual([]);
  });
});

describe("the higher of the two linings", () => {
  interface Case {
    ceiling?: number;
    flat?: number;
    dormer?: number;
    /** The main lining's own rise over run. */
    slope?: number;
    from?: number;
    to?: number;
  }
  /** `[lining, roof]` at a point by hand; the lining undefined where there is none. */
  const heights = (c: Case, x: number, y: number): [number | undefined, number] => {
    const u = Math.min(y, 7000 - y) - 150;
    const under = x > (c.from ?? 2000) && x < (c.to ?? 6000) && y < 3500;
    const main = 1720 + tan(40) * (u + 300);
    const own = 2600 + tan(10) * (u + 300);
    const cap = c.flat ?? Number.POSITIVE_INFINITY;
    let z = c.ceiling === undefined ? undefined : Math.min(c.ceiling + (c.slope ?? tan(40)) * u, cap);
    if (under) {
      const d = c.dormer === undefined ? undefined : Math.min(c.dormer + tan(10) * u, cap);
      // With no main lining the dormer's ends at the main roof; with none of its own its roof is bare inside.
      if (d === undefined) z = own > main ? undefined : z;
      else z = z === undefined ? (d > main ? d : undefined) : Math.max(z, d);
    }
    return [u < 0 || x < 150 || x > 8850 ? undefined : z, under ? Math.max(main, own) : main];
  };
  const CASES: [string, Case][] = [
    ["both lined", { ceiling: 1500, dormer: 2400 }],
    ["the dormer lined alone", { dormer: 2400 }],
    ["the main roof lined alone", { ceiling: 1500 }],
    ["neither", {}],
    ["under a collar the dormer's slope does not reach", { ceiling: 1500, flat: 2700, dormer: 2400 }],
    ["up to a collar", { ceiling: 1500, flat: 2450, dormer: 2400 }],
    ["level at the collar", { ceiling: 1500, flat: 2400, dormer: 2400 }],
    ["rising faster than a main `slope`, up to the collar", { ceiling: 1500, slope: 0.1, flat: 1700, dormer: 1500 }],
    ["higher than a main `slope` it rises faster than", { ceiling: 1500, slope: 0.1, flat: 1700, dormer: 1600 }],
    ["starting at the main one's own height", { ceiling: 1500, dormer: 1500 }],
    ["from end to end of the wall", { ceiling: 1500, dormer: 2400, from: 0, to: 9000 }],
  ];

  it.each(CASES)("%s: every point of the plan has one height, the one worked out by hand", (_, c) => {
    const word = (w: string, v: number | undefined): string => (v === undefined ? "" : ` ${w} ${v}`);
    const src = attic(
      `${GABLE}${word("ceiling", c.ceiling)}${word("slope", c.slope)}${word("flat", c.flat)} dormer up ${c.from ?? 2000} ${c.to ?? 6000} eaves 2600 pitch 10${word("ceiling", c.dormer)}`,
    );
    const surfaces = read(src);
    const bands = [0, 0, 0];
    const at = (kind: string, x: number, y: number): number[] =>
      surfaces.filter((s) => s.kind === kind && pointInPolygon(x, y, s.ring)).map((s) => zAt(planeOf(s)!, { x, y }));
    for (let x = 53; x < 9000; x += 149)
      for (let y = 31; y < 7000; y += 67) {
        const [lining, roof] = heights(c, x, y);
        const [z, top] = [at("ceiling", x, y), at("roof", x, y)];
        expect([z.length, top.length], `${x},${y}`).toEqual([lining === undefined ? 0 : 1, 1]);
        if (lining !== undefined) expect(z[0]).toBeCloseTo(lining, 6);
        expect(top[0]).toBeCloseTo(roof, 6);
      }
    // The bands of `describe`, against strips 1 mm deep, one strip for each side of the cheeks.
    const [a, b] = [Math.max(150, c.from ?? 2000), Math.min(8850, c.to ?? 6000)];
    for (const [x0, x1] of [
      [150, a],
      [a, b],
      [b, 8850],
    ] as const)
      for (let y = 150.5; y < 6850; y++) {
        const [z] = heights(c, (x0 + x1) / 2, y);
        if (z !== undefined && x1 > x0) bands[z >= 2000 ? 0 : z >= 1000 ? 1 : 2]! += (x1 - x0) / 1e6;
      }
    const [room] = rooms(src);
    if (c.ceiling === undefined && c.dormer === undefined) expect(room).toMatchObject({ omitted: "no-lining" });
    else {
      const got = [room!.bands!.from_2_m2, room!.bands!.from_1_to_2_m2, room!.bands!.under_1_m2];
      for (const [i, v] of got.entries()) expect(Math.abs(v - bands[i]!)).toBeLessThan(0.02);
      const bare = 58.29 - bands[0]! - bands[1]! - bands[2]!;
      expect(Math.abs((room!.uncovered_m2 ?? 0) - bare)).toBeLessThan(0.02);
    }
  });

  it("reads each side of the page alike: turned and mirrored, the same bands and the same lines", () => {
    const src = plan(`${SHELL}
  wall id=b partition thickness 150 { (0,3500) (9000,3500) }
  wall id=c partition thickness 150 { (2500,0) (2500,3500) }
  room id=p polygon (0,0) (2500,0) (2500,3500) (0,3500)
  room id=q polygon (2500,0) (9000,0) (9000,3500) (2500,3500)
  room id=r polygon (0,3500) (9000,3500) (9000,7000) (0,7000)
  roof overhang 500 ${LINED} flat 2900 down pitch 30 dormer up 2000 6000 eaves 2600 pitch 10 ceiling 2400 dormer down 1000 3000 eaves 2500 pitch 7 ceiling 2300`);
    const facts = TURNS.map(([, turn]) => {
      const along = (v: number): number => {
        const [x, y] = turn(v, 0);
        return (turn(1, 0)[0] === 0 ? y : x) + 0;
      };
      const turned = turnedPlan(src, turn).replace(/dormer (\w+) (\d+) (\d+)/g, (_, side, from, to) => {
        const [a, b] = [along(Number(from)), along(Number(to))].sort((m, n) => m - n);
        return `dormer ${side} ${a} (${b})`;
      });
      return rooms(turned).map((r) => ({
        ...r,
        lines: r.lines!.map((l) => Math.hypot(l.to.x - l.from.x, l.to.y - l.from.y).toFixed(1)).sort(),
      }));
    });
    for (const f of facts) expect(f).toEqual(facts[0]);
    // In front a line and a cheek each; at the back the line in two pieces and the second dormer's two cheeks.
    expect(facts[0]!.map((r) => r.lines.length)).toEqual([2, 2, 4]);
  });
});

describe("what is refused, and where", () => {
  const at = (roof: string, more = ""): [string, string][] => {
    const src = attic(roof, more);
    return errors(src).map((d) => [d.code!, src.slice(d.span!.start, d.span!.end)]);
  };
  it.each([
    ["the coordinates reversed", `${GABLE} dormer up 6000 2000 eaves 2600 pitch 10`, "E_ROOF_DORMER", "6000 2000"],
    ["no width at all", `${GABLE} dormer up 2000 2000 eaves 2600 pitch 10`, "E_ROOF_DORMER", "2000 2000"],
    ["past the wall's end", `${GABLE} dormer up 2000 9500 eaves 2600 pitch 10`, "E_ROOF_DORMER", "2000 9500"],
    ["before its start", `${GABLE} dormer up -3000 (-1000) eaves 2600 pitch 10`, "E_ROOF_DORMER", "-3000 (-1000)"],
    ["a gable end", `${GABLE} dormer left 2000 6000 eaves 2600 pitch 10`, "E_ROOF_DORMER", "dormer left"],
    ["meeting past the ridge", `${GABLE} dormer up 2000 6000 eaves 4200 pitch 10`, "E_ROOF_DORMER", "eaves 4200"],
    ["meeting inside the wall", `${GABLE} dormer up 2000 6000 eaves 1800 pitch 10`, "E_ROOF_DORMER", "eaves 1800"],
    ["at the roof's own eaves", `${GABLE} dormer up 2000 6000 eaves 1720 pitch 10`, "E_ROOF_DORMER", "eaves 1720"],
    ["as steep as the roof", `${GABLE} dormer up 2000 6000 eaves 2600 pitch 40`, "E_ROOF_DORMER", "pitch 40"],
    ["two that overlap", `${GABLE} ${DORMER} dormer up 5000 7000 eaves 2600 pitch 10`, "E_ROOF_DORMER", "5000 7000"],
    ["two that touch", `${GABLE} dormer up 6000 7000 eaves 2600 pitch 10 ${DORMER}`, "E_ROOF_DORMER", "2000 6000"],
    ["`rise`", "rise up pitch 10 dormer up 2000 6000 eaves 2600 pitch 5", "E_ROOF_DORMER", "dormer up"],
    ["`edges`", `edges eave eave eave eave pitch 40 ${DORMER}`, "E_ROOF_DORMER", "dormer up"],
    ["a flat dormer", `${GABLE} dormer up 2000 6000 eaves 2600 pitch 0`, "E_ROOF_PITCH", "pitch 0"],
    [
      "a lining over its roof",
      `${GABLE} dormer up 2000 6000 eaves 2600 pitch 10 ceiling 2700`,
      "E_ROOF_CEILING",
      "ceiling 2700",
    ],
    [
      "a lining under the main one",
      `${LINED} dormer up 2000 6000 eaves 2600 pitch 10 ceiling 1400`,
      "E_ROOF_CEILING",
      "ceiling 1400",
    ],
    [
      "a lining from the main one's height that rises faster",
      `${LINED} slope 1/10 ${DORMER.replace("2400", "1500")}`,
      "E_ROOF_CEILING",
      "ceiling 1500",
    ],
    ["a lining over the main one that rises faster", `${LINED} slope 1/10 ${DORMER}`, "E_ROOF_CEILING", "ceiling 2400"],
    ["a lining over the collar", `${LINED} flat 2300 ${DORMER}`, "E_ROOF_CEILING", "ceiling 2400"],
    ["a side word after it", `${GABLE} ${DORMER} down pitch 30`, "E_PARSE", "down"],
    ["no pitch", `${GABLE} dormer up 2000 6000 eaves 2600`, "E_PARSE", "}"],
    ["no ridge before it", DORMER, "E_PARSE", "dormer"],
  ])("%s", (_, roof, code, span) => {
    expect(at(roof)).toEqual([[code, span]]);
  });

  it("a second coordinate with a bare minus, which would be a subtraction, says to bracket it", () => {
    const [d] = errors(attic(`${GABLE} dormer up -3000 -1000 eaves 2600 pitch 10`));
    expect(d!.message).toContain("(-1000)");
  });

  it("a `polygon` roof has no wall for it", () => {
    const src = plan(`roof polygon (0,0) (9000,0) (9000,7000) (0,7000) ${GABLE} ${DORMER}`);
    expect(errors(src).map((d) => d.code)).toEqual(["E_ROOF_DORMER"]);
  });

  it("a roof window where a dormer has taken the face away; beside it, and past it, none", () => {
    const at = (x: number, y: number) =>
      errors(attic(`${GABLE} ${DORMER}`, `roof_window at (${x},${y}) width 700 length 900`)).map((d) => d.code);
    // The dormer ends at y = 1177.76 and the window is 900 · cos 40° = 689.4 deep.
    expect(at(4000, 700)).toEqual(["E_ROOF_WINDOW_FACE"]);
    expect(at(4000, 1500)).toEqual(["E_ROOF_WINDOW_FACE"]);
    expect(at(4000, 1530)).toEqual([]);
    expect(at(1600, 700)).toEqual([]);
  });
});

describe("the other readers", () => {
  it("an opening under the dormer is judged by the dormer, and each hint's own remedy clears it", () => {
    const window = (head: number, at = 4000) => `window id=w on shell at ${at} width 2000 sill 900 head ${head}`;
    const found = (roof: string, w: string) =>
      lint(attic(roof, w)).filter((d) => d.code === "W_OPENING_ABOVE_LINING" || d.code === "W_OPENING_ABOVE_ROOF");
    expect(found(LINED, window(2200))).toHaveLength(2);
    expect(found(`${LINED} ${DORMER}`, window(2200))).toEqual([]);
    const [high] = found(`${LINED} ${DORMER}`, window(2500));
    expect(high!.hints!.join(" ")).toContain("raise the dormer's `ceiling`");
    expect(high!.hints!.join(" ")).not.toContain("its own `roof`");
    expect(found(`${LINED} ${DORMER}`, window(2400))).toEqual([]);
    expect(found(`${LINED} ${DORMER.replace("2400", "2500")}`, window(2500))).toEqual([]);
    // Half under it: the half beside it is still judged by the main roof.
    expect(found(`${LINED} ${DORMER}`, window(2200, 6000))).toHaveLength(2);
  });

  it("a dormer level at the collar needs both raised: the hint says so, and doing it clears the warning", () => {
    const window = "window id=w on shell at 4000 width 2000 sill 900 head 2500";
    const found = (flat: number, ceiling: number) =>
      lint(attic(`${LINED} flat ${flat} ${DORMER.replace("2400", String(ceiling))}`, window)).filter(
        (d) => d.code === "W_OPENING_ABOVE_LINING",
      );
    // At the collar, and with a `ceiling` the main lining shares: neither has a slope of its own to read.
    for (const ceiling of [2400, 1500]) {
      const [d] = found(2400, ceiling);
      expect(d!.hints!.at(-1)).toBe(
        "Or raise the dormer's `ceiling` and the roof's `flat` collar, at 2400 mm, together.",
      );
    }
    expect(found(2500, 2400)).toHaveLength(1);
    expect(found(2500, 2500)).toEqual([]);
  });

  const storeys = (height: number, roof: string): string => `plan "Storeys" {
  units mm
  level 1 "Ground" height ${height} {
    ${SHELL}
    room id=g at (0,0) size 9000x7000
    roof overhang 500 ${roof}
  }
  level 2 "Attic" {
    ${SHELL}
    room id=a at (0,0) size 9000x7000
  }
}
`;
  const above = (src: string) => describePlan(src, { facts: ["headroom"] }).levels![1]!.headroom!.rooms[0]!;

  it("carries the roof up as before while the dormer stays below the floor, and with the dormer's when it does not", () => {
    // Where the two linings meet: 1500 + tan 40° · 900 / (tan 40° − tan 10°).
    const top = 1500 + (tan(40) * 900) / (tan(40) - tan(10));
    expect(Math.round(top)).toBe(2639);
    expect(above(storeys(2700, `${LINED} ${DORMER}`))).toEqual(above(storeys(2700, LINED)));
    const low = storeys(2600, `${LINED} ${DORMER}`);
    // From an inner face, 6700 apart, the main lining is 2600 up (this floor) 1100 / tan 40° in and 3600 up
    // 2100 / tan 40° in; its ridge is 1711 over the floor. The dormer's is 2600 up 200 / tan 10° in, sooner.
    expect(1500 + tan(40) * 3350 - 2600).toBeCloseTo(1711, 0);
    const [main, metre, own] = [1100 / tan(40), 2100 / tan(40), 200 / tan(10)];
    const gained = 4 * (main - own);
    const { bands, no_headroom_m2, ...rest } = above(low);
    expect(rest).not.toHaveProperty("omitted");
    expect(rest).not.toHaveProperty("unlined");
    expect(bands!.from_2_m2).toBe(0);
    expect(bands!.from_1_to_2_m2).toBeCloseTo((8.7 * (6700 - 2 * metre)) / 1000, 2);
    expect(bands!.under_1_m2).toBeCloseTo((8.7 * 2 * (metre - main) + gained) / 1000, 2);
    expect(no_headroom_m2).toBeCloseTo((8.7 * 2 * main - gained) / 1000, 2);
    expect(gained / 1000).toBeGreaterThan(0.5);
    const said = compile(low, { overlays: ["headroom"] }).diagnostics.filter((d) => d.code === "W_HEADROOM_NOT_DRAWN");
    expect(said).toEqual([]);
  });

  const WING = (main: string, wing = "") =>
    plan(`wall id=main exterior thickness 420 { (0,4400) (11500,4400) (11500,11940) (0,11940) close }
  wall id=wing exterior thickness 420 { (5900,0) (11500,0) (11500,4400) (5900,4400) close }
  room id=m at (0,4400) size 11500x7540
  room id=w at (5900,0) size 5600x4400
  roof overhang 400 wall main ridge x pitch 37 eaves 1250 ceiling 1100 ${main}
  roof overhang 350 wall wing ridge y pitch 22 eaves 2600 ceiling 2400 ${wing}`);

  it.each(["up", "down"])(
    "beside a wing, a dormer on `%s` adds its own floor to the upper band and nothing else",
    (side) => {
      const [bare, with_] = [WING(""), WING(`dormer ${side} 1000 4000 eaves 2500 pitch 8 ceiling 2300`)];
      expect(roofValleys(resolved(with_)).meetings).toHaveLength(1);
      // 3000 wide, from the inner face to the main lining's 2 m line.
      const gained = (3000 * (900 / tan(37))) / 1e6;
      const [a, b] = [rooms(bare)[0]!, rooms(with_)[0]!];
      expect(Math.abs(b.bands!.from_2_m2 - a.bands!.from_2_m2 - gained)).toBeLessThan(0.011);
      expect(b.floor_m2).toBe(a.floor_m2);
      // Its two cheeks bound the 2 m floor, and the line it broke is two.
      expect(b.lines!.length).toBe(a.lines!.length + 3);
    },
  );

  it("a dormer that ends under the wing's roof does not stop the two roofs from meeting (card RM9.461)", () => {
    const over = WING("dormer up 4000 8000 eaves 2500 pitch 8 ceiling 2300");
    expect(errors(over)).toEqual([]);
    expect(roofValleys(resolved(over)).meetings).toHaveLength(1);
  });

  it("`diffPlans` reports a dormer added, moved or taken away, and nothing for one left alone", () => {
    const roofs = (a: string, b: string) => diffPlans(attic(a), attic(b)).roofs;
    const one = `${LINED} ${DORMER}`;
    // 2000 from the wall's centreline is 2150 from its outer face.
    const figures = { fallDeg: 0, atMm: 2150, widthMm: 4000, pitchDeg: 10, eavesMm: 2600 };
    expect(roofs(one, one)).toEqual([]);
    expect(roofs(LINED, one)).toMatchObject([{ change: "changed", dormersBefore: [], dormersAfter: [figures] }]);
    expect(roofs(one, LINED)).toMatchObject([{ change: "changed", dormersBefore: [figures], dormersAfter: [] }]);
    expect(roofs(one, one.replace("2000 6000", "2200 6000"))).toMatchObject([
      { dormersBefore: [figures], dormersAfter: [{ ...figures, atMm: 2350, widthMm: 3800 }] },
    ]);
  });

  it("`diffPlans` leaves out a dormer that stayed while the overhang, the verge, the wall or the whole roof changed", () => {
    const a = attic(`${LINED} ${DORMER}`);
    const change = (b: string) => {
      const [row, ...more] = diffPlans(a, b).roofs;
      expect(more).toEqual([]);
      return [row!.change, row!.dormersBefore, row!.dormersAfter];
    };
    expect(change(a.replace("overhang 500", "overhang 600"))).toEqual(["resized", undefined, undefined]);
    expect(change(a.replace("overhang 500", "overhang 500 verge 100"))).toEqual(["resized", undefined, undefined]);
    // The wall 100 thicker, then its west end 1000 further out: the dormer is at the same x.
    expect(change(a.replace("thickness 300", "thickness 400"))).toEqual(["resized", undefined, undefined]);
    const longer = a.replace("(0,0) (9000,0)", "(-1000,0) (9000,0)").replace("(0,7000) close", "(-1000,7000) close");
    expect(change(longer)).toEqual(["resized", undefined, undefined]);
    // Ten metres east with the building it has moved with it; left behind on the wall, it has moved along the roof.
    const east = a
      .replace(/\((0|9000),(0|7000)\)/g, (_, x, y) => `(${Number(x) + 1000},${y})`)
      .replace("dormer up 2000 6000", "dormer up 3000 7000");
    expect(change(east)).toEqual(["moved", undefined, undefined]);
    expect(change(east.replace("3000 7000", "2000 6000")).slice(1)).toMatchObject([[{ atMm: 2150 }], [{ atMm: 1150 }]]);
    // Moved east and made 100 longer at once: at the same x it has slid along the roof, whichever way it is read.
    const both = east.replace("3000 7000", "2000 6000").replaceAll("(10000,", "(10100,");
    expect(change(both).slice(1)).toMatchObject([[{ atMm: 2150 }], [{ atMm: 1150 }]]);
    expect(diffPlans(both, a).roofs[0]).toMatchObject({
      dormersBefore: [{ atMm: 1150 }],
      dormersAfter: [{ atMm: 2150 }],
    });
    // Longer at its west end and the dormer slid along with that end, or at its east end and slid the other way: each
    // slid 1000 along the wall that stayed. Both are told from one end, so the figures say so too.
    const slid = longer.replace("dormer up 2000 6000", "dormer up 1000 5000");
    expect(change(slid)).toMatchObject(["resized", [{ atMm: 2150 }], [{ atMm: 1150 }]]);
    expect(diffPlans(slid, a).roofs[0]).toMatchObject({
      dormersBefore: [{ atMm: 2150 }],
      dormersAfter: [{ atMm: 3150 }],
    });
    const mirror = a.replaceAll("(9000,", "(10000,").replace("dormer up 2000 6000", "dormer up 3000 7000");
    expect(change(mirror)).toMatchObject(["resized", [{ atMm: 2150 }], [{ atMm: 3150 }]]);
    // Both ends further out, by unlike lengths: the wall is still where it was, and so is the dormer.
    const wider = longer.replace("(9000,0)", "(9500,0)").replace("(9000,7000)", "(9500,7000)");
    expect(change(wider)).toEqual(["resized", undefined, undefined]);
  });

  it("two roofs on one wall that write the same dormer agree; a dormer of another height, place or none does not", () => {
    const pair = (a: string, b: string) =>
      lint(attic(a, `roof overhang 500 ${b}`)).filter((d) => d.code === "W_ROOF_CONFLICT").length;
    const one = `${LINED} ${DORMER}`;
    const both = `${one} dormer down 1000 3000 eaves 2500 pitch 7`;
    expect(pair(one, one)).toBe(0);
    expect(pair(both, both)).toBe(0);
    expect(pair(LINED, LINED)).toBe(0);
    for (const b of [
      LINED,
      both,
      one.replace("eaves 2600", "eaves 2601"),
      one.replace("2000 6000", "2000 5900"),
      one.replace("eaves 1720", "eaves 1721"),
    ]) {
      expect(pair(one, b), b).toBe(1);
      expect(pair(b, one), b).toBe(1);
    }
    // The same planes past another overhang.
    const wider = attic(one, `roof overhang 700 ${one}`);
    expect(lint(wider).filter((d) => d.code === "W_ROOF_CONFLICT")).toEqual([]);
  });

  it("`fmt` keeps every coordinate apart from the next, and is stable", () => {
    const shell = "wall id=s exterior thickness 300 { (-9000,0) (0,0) (0,7000) (-9000,7000) close }";
    const src = plan(
      `let w = -6000\n  ${shell}\n  roof overhang 500 ${LINED} dormer up (w) (-2000) eaves 2600 pitch 10 ceiling 2400 dormer down w w + 900 eaves 2600 pitch 10 status new`,
    );
    const once = format(src);
    expect(format(once)).toBe(once);
    expect(errors(once)).toEqual([]);
    expect(roofOf(once).dormers).toEqual(roofOf(src).dormers);
    expect(roofOf(once).dormers!.map((d) => d.valley.map((p) => p.x))).toEqual(
      [
        [-6000, -2000],
        [-6000, -5100],
      ].map((v) => v.sort((a, b) => a - b)),
    );
  });

  it("a roof with thousands of dormers returns, within the step budget", () => {
    const many = Array.from(
      { length: 3000 },
      (_, i) => `dormer up ${i * 400 + 500} ${i * 400 + 700} eaves 2600 pitch 10 ceiling 2400`,
    );
    const src = plan(
      `wall id=s exterior thickness 300 { (0,0) (1300000,0) (1300000,7000) (0,7000) close }\n  room id=r at (0,0) size 1300000x7000\n  roof overhang 500 ${LINED} ${many.join(" ")}`,
    );
    expect(errors(src)).toEqual([]);
    expect(rooms(src)).toEqual([{ id: "r", omitted: "budget" }]);
  }, 60_000);
});
