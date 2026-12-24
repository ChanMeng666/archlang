/**
 * Where a wing's roof meets the main roof (card RM9.314, `src/analyze/roof-valleys.ts`; the design is § 5 of
 * `docs/plans/product-roadmap/design/rm9.78-combined-roofs.md`): the two valleys, what each roof keeps, which
 * pairs are left as declared, and what the clear heights, the opening heads and the drawn ridge read from it.
 *
 * Every expected number is worked out here from the written dimensions with `Math.tan`, never read back from the
 * compiler: the reporter's example of issue #1731 (22°), the design's two examples, and a grid of points under
 * the higher of the two linings.
 */
import { describe, expect, it } from "vitest";
import {
  compile,
  describe as describePlan,
  lintWithCoverage,
  makeVirtualWorld,
  type Point,
  resolvePlan,
  type RoofSeam,
  roofValleys,
  type RRoof,
} from "../src/index.js";
import { pointInPolygon } from "../src/geometry/polygon.js";
import { planeOf, zAt } from "../src/geometry/roof-plane.js";
import { countAnalysisSteps } from "../src/analysis-steps.js";
import { MAX_EVAL_STEPS } from "../src/expr.js";
import { TURNS, turnedPlan } from "./helpers/turned-plan.js";
import { WING_ATTIC } from "./tables/roof-storeys-plans.js";

const tan = (deg: number): number => Math.tan((deg * Math.PI) / 180);
const UM = 1e-3;

const plan = (...lines: string[]): string => `plan "Wing" {\n  units mm\n  ${lines.join("\n  ")}\n}\n`;
const ring = (id: string, x0: number, y0: number, x1: number, y1: number, t = 420): string =>
  `wall id=${id} exterior thickness ${t} { (${x0},${y0}) (${x1},${y0}) (${x1},${y1}) (${x0},${y1}) close }`;
const MAIN = ring("main", 0, 4400, 11500, 11940);
const WING = ring("wing", 5900, 0, 11500, 4400);
const roof = (wall: string, planes: string, overhang = 400): string =>
  `roof overhang ${overhang} wall ${wall} ${planes}`;
const MAIN_ROOF = roof("main", "ridge x pitch 37 eaves 1250");
const WING_ROOF = roof("wing", "ridge y pitch 22 eaves 2600", 350);

const irOf = (src: string, world = makeVirtualWorld({})) => {
  const r = resolvePlan(src, { world });
  expect(r.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  return r.levels[0]?.ir ?? r.ir!;
};
const joined = (...lines: string[]) => roofValleys(irOf(plan(...lines)));
const near = (got: Point, x: number, y: number): void => {
  expect(Math.abs(got.x - x)).toBeLessThan(UM);
  expect(Math.abs(got.y - y)).toBeLessThan(UM);
};

/** A 420 or 400 wall's two gables by hand: the main eaves wall on `y`, the wing's side walls on `x0` and `x1`. */
interface Hand {
  t: number;
  y: number;
  x0: number;
  x1: number;
  pitch: number;
  eaves: number;
}
const byHand = ({ t, y, x0, x1, pitch, eaves }: Hand) => {
  const [mainFace, wingFace] = [y - t / 2, x0 - t / 2];
  const eavesX = wingFace - 350;
  const eavesZ = eaves - 350 * tan(pitch);
  const mid = (x0 + x1) / 2;
  const top = eaves + (mid - wingFace) * tan(pitch);
  const at = (z: number): number => mainFace + (z - 1250) / tan(37);
  return { mid, eavesX, eavesZ, foot: at(eavesZ), top, apex: at(top), eavesY: mainFace - 400 };
};

describe("two valleys, by hand", () => {
  const S: Hand = { t: 400, y: 4000, x0: 4000, x1: 9000, pitch: 22, eaves: 2600 };
  const A: Hand = { t: 420, y: 4400, x0: 5900, x1: 11500, pitch: 20, eaves: 2550 };
  const B: Hand = { ...A, pitch: 22, eaves: 2600 };
  const src = (h: Hand, right: number, bottom: number) =>
    plan(
      ring("main", 0, h.y, right, bottom, h.t),
      ring("wing", h.x0, 0, h.x1, h.y, h.t),
      MAIN_ROOF,
      roof("wing", `ridge y pitch ${h.pitch} eaves ${h.eaves}`, 350),
    );

  it("the hand figures are the ones the reporter and the design give", () => {
    // Issue #1731: the ridge from y 4550 to about 7039, the valleys from about y 5404.
    expect(byHand(S).apex).toBeCloseTo(7039.14, 2);
    expect(byHand(S).foot).toBeCloseTo(5403.85, 2);
    expect([byHand(A).foot, byHand(A).apex, byHand(A).top].map((v) => +v.toFixed(2))).toEqual([5746.11, 7369, 3645.55]);
    expect([byHand(B).foot, byHand(B).apex].map((v) => +v.toFixed(2))).toEqual([5793.85, 7595.35]);
  });

  it.each([
    ["#1731's 22° example", S, 9000, 11000],
    ["the design's example A, 20°", A, 11500, 11940],
    ["the design's example B, 22°", B, 11500, 11940],
  ] as const)("%s", (_, hand, right, bottom) => {
    const h = byHand(hand);
    const v = roofValleys(irOf(src(hand, right, bottom)));
    expect(v.budget).toBeUndefined();
    expect(v.meetings).toHaveLength(1);
    const [m] = v.meetings;
    expect([m!.main._follows, m!.wing._follows]).toEqual(["main", "wing"]);
    expect(m!.walls).toEqual([
      [
        { x: hand.x1, y: hand.y },
        { x: hand.x0, y: hand.y },
      ],
    ]);
    const eastX = 2 * h.mid - h.eavesX;
    const [east, west] = m!.valleys as [RoofSeam, RoofSeam];
    expect(m!.valleys).toHaveLength(2);
    near(east.line[0], eastX, h.foot);
    near(east.line[1], h.mid, h.apex);
    near(west.line[0], h.mid, h.apex);
    near(west.line[1], h.eavesX, h.foot);
    for (const s of m!.valleys) expect(s.wing).toEqual(s.main);
    expect(Math.abs(west.wing[0] - h.top)).toBeLessThan(UM);
    expect(Math.abs(west.wing[1] - h.eavesZ)).toBeLessThan(UM);
    // The cheeks: from the main eaves to the valley's foot, the wing level and the main roof rising to it.
    expect(m!.cheeks).toHaveLength(2);
    const [, cheek] = m!.cheeks;
    near(cheek!.line[0], h.eavesX, h.foot);
    near(cheek!.line[1], h.eavesX, h.eavesY);
    expect(Math.abs(cheek!.wing[1] - h.eavesZ)).toBeLessThan(UM);
    expect(Math.abs(cheek!.main[1] - (1250 - 400 * tan(37)))).toBeLessThan(UM);
    expect(m!.lining).toBeUndefined();

    // Each valley's end is on both declared planes within 1 µm.
    const planes = (r: RRoof) => r.surfaces!.filter((s) => s.kind === "roof").map((s) => planeOf(s)!);
    for (const s of m!.valleys)
      for (const [i, p] of s.line.entries())
        for (const r of [m!.main, m!.wing])
          expect(Math.min(...planes(r).map((pl) => Math.abs(zAt(pl, p) - s.wing[i]!)))).toBeLessThan(UM);

    // The wing's faces run on to the valleys, its ridge to their meeting; the main face has the notch.
    const wing = v.surfaces.get(m!.wing)!;
    for (const s of wing) near(s.ridge![1], h.mid, h.apex);
    const main = v.surfaces.get(m!.main)!;
    expect(main.map((s) => s.ring.length)).toEqual([9, 4]);
    near(main[0]!.ring[1]!, h.eavesX, h.eavesY);
    near(main[0]!.ring[2]!, h.eavesX, h.foot);
    near(main[0]!.ring[3]!, h.mid, h.apex);
    // The declared surfaces are not touched.
    expect(m!.main.surfaces!.map((s) => s.ring.length)).toEqual([4, 4]);
    expect(main[1]).toBe(m!.main.surfaces![1]);
  });
});

describe("other shapes that meet", () => {
  it("a mono-pitch rising to the main roof: one level valley across", () => {
    const v = joined(MAIN, WING, MAIN_ROOF, roof("wing", "rise down pitch 10 eaves 2000", 350));
    const [m] = v.meetings;
    // 2000 at y −210, 10° up; 1250 at y 4190, 37° up.
    const y = (2000 + 210 * tan(10) - 1250 + 4190 * tan(37)) / (tan(37) - tan(10));
    expect(m!.valleys).toHaveLength(1);
    near(m!.valleys[0]!.line[0], 12060, y);
    near(m!.valleys[0]!.line[1], 5340, y);
    expect(m!.cheeks).toHaveLength(2);
  });

  it("a wing as wide as the house, its eaves flush with the main verges: no spur is left on the main face", () => {
    const v = joined(MAIN, ring("wing", 0, 0, 11500, 4400), MAIN_ROOF, roof("wing", "ridge y pitch 10 eaves 2000"));
    expect(v.surfaces.get(v.meetings[0]!.main)![0]!.ring).toHaveLength(5);
  });

  it("hipped ends and `edges`: the same valleys, however the planes are written", () => {
    const want = joined(MAIN, WING, MAIN_ROOF, WING_ROOF).meetings[0]!.valleys;
    for (const [main, wing] of [
      ["ridge x", "edges eave eave verge eave"],
      ["edges eave verge eave verge", "edges verge eave verge eave"],
    ] as const) {
      const got = joined(
        MAIN,
        WING,
        roof("main", `${main} pitch 37 eaves 1250`),
        roof("wing", `${wing} pitch 22 eaves 2600`, 350),
      ).meetings[0]!.valleys;
      expect(got).toHaveLength(2);
      for (const [i, s] of got.entries())
        for (const k of [0, 1] as const) near(s.line[k], want[i]!.line[k].x, want[i]!.line[k].y);
    }
  });

  it("a wing on each side, two on one side, and a link between two houses", () => {
    const second = roof("w2", "ridge y pitch 22 eaves 2600", 350);
    const pairs = (...lines: string[]) => joined(...lines).meetings.map((m) => `${m.wing._follows}>${m.main._follows}`);
    expect(pairs(MAIN, WING, ring("w2", 2000, 11940, 6000, 15000), MAIN_ROOF, WING_ROOF, second)).toEqual([
      "wing>main",
      "w2>main",
    ]);
    expect(
      pairs(MAIN, ring("wing", 0, 0, 4000, 4400), ring("w2", 6500, 0, 11500, 4400), MAIN_ROOF, WING_ROOF, second),
    ).toEqual(["wing>main", "w2>main"]);
    const house = ring("m2", 0, -7540, 11500, 0);
    expect(pairs(MAIN, WING, house, MAIN_ROOF, WING_ROOF, roof("m2", "ridge x pitch 37 eaves 1250"))).toEqual([
      "wing>main",
      "wing>m2",
    ]);
  });

  it("a house at an angle: every valley end on both planes", () => {
    const v = joined(
      "wall id=main exterior thickness 400 { (0,0) (8000,6000) (3200,12400) (-4800,6400) close }",
      "wall id=wing exterior thickness 400 { (1600,1200) (4600,-2800) (8600,200) (5600,4200) close }",
      roof("main", "edges eave verge eave verge pitch 40 eaves 1250"),
      roof("wing", "edges eave verge eave verge pitch 20 eaves 2500", 300),
    );
    const [m] = v.meetings;
    expect(m!.valleys).toHaveLength(2);
    // The wall's direction is (0.8, 0.6), so 40° up from its outer face 200 mm out; the wing's ridge 2700 in from its faces.
    const top = 2500 + 2700 * tan(20);
    const run = (top - 1250) / tan(40) - 200;
    const mid = { x: (1600 + 5600) / 2, y: (1200 + 4200) / 2 };
    near(m!.valleys[0]!.line[1], mid.x - 0.6 * run, mid.y + 0.8 * run);
  });

  it("an imported house placed turned and mirrored: each valley is carried by the frame", () => {
    const lib = plan(MAIN, WING, MAIN_ROOF, WING_ROOF);
    const placed = (how: string) =>
      roofValleys(
        irOf(
          `plan "P" {\n  units mm\n  import "h.arch" as h\n  place h() as a at (0,0) ${how}\n}\n`,
          makeVirtualWorld({ "h.arch": lib }),
        ),
      );
    const apexes = (how: string) => placed(how).meetings.map((m) => m.valleys[0]!.line[1]);
    const [p] = apexes("");
    for (const how of ["rotate 90", "rotate 180", "rotate 270", "mirror x", "mirror y", "rotate 90 mirror x"]) {
      const v = placed(how);
      expect(v.meetings, how).toHaveLength(1);
      expect(v.meetings[0]!.valleys, how).toHaveLength(2);
      const area = (r: RRoof) =>
        v.surfaces.get(r)!.reduce(
          (n, s) =>
            n +
            Math.abs(
              s.ring.reduce((k, a, i) => {
                const b = s.ring[(i + 1) % s.ring.length]!;
                return k + a.x * b.y - b.x * a.y;
              }, 0),
            ) /
              2,
          0,
        );
      // The main roof is 12,720 × 8,760 less the notch; the notch is the strip to the feet and the triangle above.
      const [foot, apex] = [5793.854, 7595.355];
      expect(area(v.meetings[0]!.main), how).toBeCloseTo(12720 * 8760 - 6720 * (foot - 3790 + (apex - foot) / 2), -2);
    }
    expect(p!.x).toBe(8700);
  });
});

describe("pairs left as declared", () => {
  const none = (...lines: string[]) => {
    const v = joined(...lines);
    expect(v.meetings).toEqual([]);
    expect(v.surfaces.size).toBe(0);
  };
  it.each([
    [
      "the wing's ridge as high as the main one or higher",
      [MAIN, WING, MAIN_ROOF, roof("wing", "ridge y pitch 45 eaves 2600", 350)],
    ],
    ["the wing under the main eaves", [MAIN, WING, MAIN_ROOF, roof("wing", "ridge y pitch 5 eaves 900", 350)]],
    ["a valley's foot past the main verge", [MAIN, WING, MAIN_ROOF, roof("wing", "ridge y pitch 22 eaves 2600", 450)]],
    [
      "the wing's slope toward the main wall",
      [MAIN, WING, MAIN_ROOF, roof("wing", "ridge x pitch 22 eaves 2600", 350)],
    ],
    ["a mono-pitch across the wing", [MAIN, WING, MAIN_ROOF, roof("wing", "rise left pitch 10 eaves 2000", 350)]],
    [
      "a hipped main end under the valley",
      [MAIN, WING, roof("main", "edges eave eave eave eave pitch 37 eaves 1250"), WING_ROOF],
    ],
    ["no planes on one roof", [MAIN, WING, MAIN_ROOF, "roof overhang 350 wall wing"]],
    ["the wing's roof coming down", [MAIN, WING, MAIN_ROOF, `${WING_ROOF} status demolish`]],
    ["a wing 2 mm off the main ring", [MAIN, ring("wing", 5900, 0, 11500, 4398), MAIN_ROOF, WING_ROOF]],
    ["two roofs on the main ring", [MAIN, WING, MAIN_ROOF, roof("main", "ridge x pitch 30 eaves 1250"), WING_ROOF]],
    [
      "a third roof over the junction",
      [MAIN, WING, MAIN_ROOF, WING_ROOF, "roof polygon (5000,3790) (8000,3790) (8000,5000) (5000,5000)"],
    ],
    [
      "two wings whose parts of the main roof overlap",
      [
        MAIN,
        ring("wing", 0, 0, 4000, 4400),
        ring("w2", 4500, 0, 11500, 4400),
        MAIN_ROOF,
        WING_ROOF,
        roof("w2", "ridge y pitch 22 eaves 2600", 350),
      ],
    ],
  ] as [string, string[]][])("%s", (_, lines) => none(...lines));

  it("one roof on two rings, or none, costs nothing and finds nothing", () => {
    none(MAIN, WING, MAIN_ROOF);
    none(MAIN);
  });
});

/** A storey with one hall over the whole main ring and one room in the wing, and the hall's bands in m² by a grid of points. */
const hall = (wingRoof: string): string =>
  plan(
    MAIN,
    WING,
    "room id=rest at (0,4400) size 11500x7540",
    "room id=bed at (5900,0) size 5600x4400",
    roof("main", "ridge x pitch 37 eaves 1250 ceiling 1340 flat 2240"),
    roof("wing", wingRoof, 350),
  );
const restOf = (src: string) => describePlan(src, { facts: ["headroom"] }).headroom!.rooms[0]!;
const grid = (wing: (x: number) => number): number[] => {
  const bands = [0, 0, 0];
  const STEP = 2;
  for (let x = 210 + STEP / 2; x < 11290; x += STEP)
    for (let y = 4610 + STEP / 2; y < 11730; y += STEP) {
      const slope = (d: number): number => Math.min(2240, 1340 + tan(37) * d);
      const main = slope(Math.min(y - 4610, 11730 - y));
      const h = x > 5900 && y < 8170 ? Math.max(main, wing(x)) : main;
      bands[h >= 2000 ? 2 : h >= 1000 ? 1 : 0]! += STEP * STEP;
    }
  return bands.map((v) => v / 1e6);
};

describe("the clear heights under the junction", () => {
  it("the design's example A: 4.721 m² of the hall goes from the 1–2 m band to 2 m and more", () => {
    const [low] = describePlan(WING_ATTIC, { facts: ["headroom", "woflv"] }).levels!;
    const rooms = low!.headroom!.rooms;
    // One wall-to-line depth, (2000 − 1340) / tan 37°, over 4480–5900 on the north side and 4480–11290 on the south.
    const depth = 660 / tan(37);
    expect(rooms[1]!.bands!.from_1_to_2_m2).toBeCloseTo((depth * (1420 + 6810)) / 1e6, 2);
    expect(rooms[1]!.bands).toEqual({ from_2_m2: 41.28, from_1_to_2_m2: 7.21, under_1_m2: 0 });
    expect(rooms[1]!.floor_m2).toBe(48.49);
    // The 2.00 m line stops at the wing's wall centreline and runs back along it to the wall.
    expect(rooms[1]!.lines).toEqual([
      { threshold_mm: 2000, from: { x: 4480, y: 5485.85 }, to: { x: 5900, y: 5485.85 } },
      { threshold_mm: 2000, from: { x: 4480, y: 10854.15 }, to: { x: 11290, y: 10854.15 } },
      { threshold_mm: 2000, from: { x: 5900, y: 4610 }, to: { x: 5900, y: 5485.85 } },
    ]);
    // The other rooms read as before.
    expect(rooms[0]!.bands).toEqual({ from_2_m2: 22.06, from_1_to_2_m2: 7.2, under_1_m2: 0 });
    expect(rooms[2]!.bands).toEqual({ from_2_m2: 20.62, from_1_to_2_m2: 0, under_1_m2: 0 });
    expect(low!.woflv!.rooms[1]!.counted_m2).toBe(44.88);
  });

  it.each([
    [
      "a wing lining that crosses 2 m",
      "ridge y pitch 20 eaves 2550 ceiling 1700 flat 2200",
      (x: number) => Math.min(2200, 1700 + tan(20) * Math.min(x - 6110, 11290 - x)),
    ],
    [
      "a wing lining lower than the main one at first",
      "ridge y pitch 20 eaves 2550 ceiling 1200 flat 2100",
      (x: number) => Math.min(2100, 1200 + tan(20) * Math.min(x - 6110, 11290 - x)),
    ],
    [
      "a collar at exactly 2 m",
      "ridge y pitch 20 eaves 2550 ceiling 1700 flat 2000",
      (x: number) => Math.min(2000, 1700 + tan(20) * Math.min(x - 6110, 11290 - x)),
    ],
  ] as const)("the higher lining, against a 2 mm grid: %s", (_, planes, wing) => {
    const room = restOf(hall(planes));
    expect(room.omitted).toBeUndefined();
    expect(room.uncovered_m2).toBeUndefined();
    const b = room.bands!;
    const want = grid(wing);
    for (const [i, got] of [b.under_1_m2, b.from_1_to_2_m2, b.from_2_m2].entries())
      expect(Math.abs(got - want[i]!), `band ${i}`).toBeLessThan(0.01);
  });

  it("as declared where the two linings do not meet, or one roof has none", () => {
    const declared = restOf(hall("ridge y pitch 20 eaves 2550"));
    // A wing collar 60 mm above the main one never comes down to it.
    expect(restOf(hall("ridge y pitch 20 eaves 2550 ceiling 2100 flat 2300"))).toEqual(declared);
    const [m] = roofValleys(irOf(hall("ridge y pitch 20 eaves 2550 ceiling 2100 flat 2300"))).meetings;
    expect(m!.valleys).toHaveLength(2);
    expect(m!.lining).toBeUndefined();
  });

  it("the lining's own valley, by hand", () => {
    const { lining } = roofValleys(irOf(WING_ATTIC)).meetings[0]!;
    // The main lining reaches 2100 at y 5618.55 and its collar, 2240, at y 5804.34.
    const at = (z: number): number => 4610 + (z - 1340) / tan(37);
    const ys = lining!.valleys.flatMap((s) => s.line.map((p) => p.y));
    expect(Math.abs(Math.max(...ys) - at(2240))).toBeLessThan(UM);
    // At the strip's edge the wing's lining, carried on to the wall centreline, is 210 · tan 20° lower.
    expect(Math.abs(Math.min(...ys) - at(2100 - 210 * tan(20)))).toBeLessThan(UM);
  });
});

describe("a main gable whose sides have a `ceiling` of their own (card RM9.207)", () => {
  /** Walls 400: the main house y 0 to 7000, the wing on its north, x 2000 to 7000. The outer ridge is at y 3500. */
  const house = (lining: string, kneewall = 3500) =>
    plan(
      ring("main", 0, 0, 9000, 7000, 400),
      ring("wing", 2000, -4000, 7000, 0, 400),
      "room id=hall polygon (0,0) (9000,0) (9000,7000) (0,7000)",
      "room id=bed polygon (2000,-4000) (7000,-4000) (7000,0) (2000,0)",
      roof("main", `ridge x pitch 45 eaves 2000 ${lining}`),
      roof("wing", `ridge y pitch 30 eaves 3900 ceiling ${kneewall}`, 350),
    );
  /** The wing's lining over `x`, run on to the house, and the peak it has over x 4500. */
  const wingAt = (x: number): number => 3500 + (2300 - Math.abs(x - 4500)) * tan(30);
  const PEAK = wingAt(4500); // 4827.9
  /**
   * The main lining over `y`, its sides `north` and `south` high at the inner faces, y 200 and 6800. It rises to y 4000
   * under kneewalls of 1300 and 2300, to y 3000 under 2300 and 1300, 5100 high both times, and meets the wing's
   * peak at y 3727.9 or 2727.9.
   */
  const mainAt = (north: number, south: number, flat: number, y: number): number =>
    Math.min(north + (y - 200), south + (6800 - y), flat);

  const cases = [
    ["its ridge past the outer one", "ceiling 2300 up ceiling 1300", 1300, 2300, 9999],
    ["its ridge short of the outer one", "ceiling 1300 up ceiling 2300", 2300, 1300, 9999],
    // The collar runs from y 3800 to 4200, or from 2800 to 3200.
    ["its collar past the outer ridge", "ceiling 2300 flat 4900 up ceiling 1300", 1300, 2300, 4900],
    ["its collar short of the outer ridge", "ceiling 1300 flat 4900 up ceiling 2300", 2300, 1300, 4900],
  ] as const;

  it.each(cases)("the linings are joined up to the main lining's own top: %s", (_, lining, north, south, flat) => {
    // At the outer ridge the main lining is lower than the wing's: not yet as high, or on its way down again.
    expect(mainAt(north, south, flat, 3500)).toBeLessThan(PEAK);
    const src = house(lining);
    for (const [how, turn] of TURNS) {
      const { meetings, surfaces } = roofValleys(irOf(turnedPlan(src, turn)));
      expect(meetings, how).toHaveLength(1);
      const [m] = meetings;
      const valleys = m!.lining?.valleys ?? [];
      expect(valleys, how).toHaveLength(2);
      // Foot, apex, foot: the feet on the wing's side wall centrelines, x 2000 and 7000.
      const ends = valleys.flatMap((s) => s.line);
      for (const x of [2000, 4500, 7000]) {
        const [px, py] = turn(x, 200 + wingAt(x) - north);
        expect(
          ends.some((p) => Math.abs(p.x - px) < UM && Math.abs(p.y - py) < UM),
          `${how}, x ${x}`,
        ).toBe(true);
      }
      // The ceiling over the hall is the higher lining as far as the main one's top, and the main one past it.
      const patches = [...surfaces.values()].flat().filter((s) => s.kind === "ceiling");
      const top = north < south ? 4000 : 3000;
      for (let x = 251; x < 8800; x += 487)
        for (let y = 253; y < 6800; y += 311) {
          const [px, py] = turn(x, y);
          const over = patches.filter((s) => pointInPolygon(px, py, s.ring));
          expect(over, `${how}, ${x},${y}`).toHaveLength(1);
          const own = mainAt(north, south, flat, y);
          const want = x > 2000 && x < 7000 && y < top ? Math.max(own, wingAt(x)) : own;
          expect(Math.abs(zAt(planeOf(over[0]!)!, { x: px, y: py }) - want), `${how}, ${x},${y}`).toBeLessThan(UM);
        }
      // Higher than the main lining's own top, 5227.9 over 5100: not joined.
      const [high] = roofValleys(irOf(turnedPlan(house(lining, 3900), turn))).meetings;
      expect(high!.valleys, how).toHaveLength(2);
      expect(high!.lining, how).toBeUndefined();
    }
  });

  it("3.5 m² of the hall under the wing's lining goes to the band of 2 m and more, however the plan is turned", () => {
    for (const [how, turn] of TURNS) {
      const facts = describePlan(turnedPlan(house("ceiling 2300 up ceiling 1300"), turn), { facts: ["headroom"] });
      const hall = facts.headroom!.rooms.find((r) => r.id === "hall")!;
      // Below 2 m to y 900, over the 8.6 m between the walls less the wing's 5.
      expect(hall.bands, how).toEqual({ from_2_m2: 54.24, from_1_to_2_m2: 2.52, under_1_m2: 0 });
    }
    expect(8.6 * 6.6 - 3.6 * 0.7).toBeCloseTo(54.24, 6);
  });
});

describe("the opening heads and the drawn ridge", () => {
  const door = (head: number) => `door id=d2 on wing at 13000 width 900 head ${head}`;
  const src = (head: number, wing = WING_ROOF) =>
    plan(
      "height 4200",
      MAIN,
      WING,
      "room id=living at (0,4400) size 11500x7540 uses living",
      "room id=bed at (5900,0) size 5600x4400 uses bedroom",
      door(head),
      MAIN_ROOF,
      wing,
    );
  const read = (s: string) => {
    const r = lintWithCoverage(s);
    const skipped = r.coverage!.families.find((f) => f.family === "openings")!.skipped ?? [];
    return {
      found: r.diagnostics.filter((d) => d.code === "W_OPENING_ABOVE_ROOF").length,
      junction: skipped.some((k) => k.reason === "roof-junction"),
    };
  };

  it("a door in the shared wall is judged under the wing's roof, and skipped where the roofs are not joined", () => {
    expect(read(src(2100))).toEqual({ found: 0, junction: false });
    // The wing's roof over the door is 2600 + tan 22° · (x − 5690) and never 4000.
    expect(read(src(4000))).toEqual({ found: 1, junction: false });
    expect(read(src(2100, roof("wing", "ridge y pitch 22 eaves 2600", 450)))).toEqual({ found: 0, junction: true });
  });

  it("the wing's ridge is drawn to where its valleys meet, and the plan itself does not move", () => {
    const on = compile(src(2100), { noCache: true, overlays: ["headroom"] });
    const ends = on.scene!.nodes.flatMap((n) =>
      n.overlay && n.layerName === "A-ROOF" && n.prim.t === "line" ? [[n.prim.a, n.prim.b]] : [],
    );
    // Each roof's ridge is every piece on its line, however many texts break it (RM9.344).
    const wing = ends.filter(([a, b]) => a!.x === 8700 && b!.x === 8700);
    expect(wing.length).toBeGreaterThan(0);
    const main = ends.filter((e) => !wing.includes(e));
    expect(main.length).toBeGreaterThan(0);
    expect(main.every(([a, b]) => a!.y === 8170 && b!.y === 8170)).toBe(true);
    near(wing.at(-1)![1]!, 8700, 4190 + (2600 + 3010 * tan(22) - 1250) / tan(37));
    // The outline is still each roof's own: no line is drawn for a valley.
    const outlines = compile(src(2100), { noCache: true }).scene!.nodes.filter((n) => n.layerName === "A-ROOF");
    expect(outlines.map((n) => n.prim.t)).toEqual(["polygon", "polygon"]);
  });
});

describe("the review of the first version", () => {
  const LINED = roof("main", "ridge x pitch 37 eaves 1250 ceiling 1340 flat 2240");
  const LINED_WING = roof("wing", "ridge y pitch 20 eaves 2550 ceiling 1700 flat 2100", 350);
  const ROOMS = ["room id=rest at (0,4400) size 11500x7540", "room id=bed at (5900,0) size 5600x4400"];
  const roomsOf = (...lines: string[]) => describePlan(plan(...lines), { facts: ["headroom"] }).headroom!.rooms;

  it("a point written in the middle of a straight wall changes nothing", () => {
    const read = (main: string, wing: string) => roomsOf(main, wing, ...ROOMS, LINED, LINED_WING);
    const whole = read(MAIN, WING);
    // The hall between the wall faces: 11,080 by 7,120 mm.
    expect(whole[0]!.floor_m2).toBe(78.89);
    const wing = WING.replace("(5900,4400)", "(8700,4400) (5900,4400)");
    const main = MAIN.replace("(11500,4400)", "(8000,4400) (11500,4400)");
    for (const [m, w] of [
      [MAIN, wing],
      [main, WING],
      [main, wing],
    ] as const) {
      expect(m === MAIN && w === WING).toBe(false);
      expect(read(m, w)).toEqual(whole);
      const [meeting] = joined(m, w, MAIN_ROOF, WING_ROOF).meetings;
      expect(meeting!.walls).toEqual(joined(MAIN, WING, MAIN_ROOF, WING_ROOF).meetings[0]!.walls);
    }
  });

  it("a wing lining still the higher one where a mono-pitch's lining ends is not joined", () => {
    const main = roof("main", "rise down pitch 20 eaves 1250 ceiling 1340 flat 1900");
    const wing = roof("wing", "ridge y pitch 22 eaves 2600 ceiling 2050 flat 2100", 350);
    const [m] = joined(MAIN, WING, main, wing).meetings;
    expect(m!.valleys).toHaveLength(2);
    expect(m!.lining).toBeUndefined();
    // Every part of the hall is under the main lining, 1900 at most.
    expect(roomsOf(MAIN, WING, ...ROOMS, main, wing)[0]!.bands).toEqual({
      from_2_m2: 0,
      from_1_to_2_m2: 78.89,
      under_1_m2: 0,
    });
  });

  it("a wing between two houses has its lining joined at both ends, whatever the order", () => {
    const house = ring("m2", 0, -7540, 11500, 0);
    const second = roof("m2", "ridge x pitch 37 eaves 1250 ceiling 1340 flat 2240");
    const south = "room id=south at (0,-7540) size 11500x7540";
    const base = [MAIN, WING, house, ...ROOMS, south];
    for (const roofs of [
      [LINED, second, LINED_WING],
      [second, LINED, LINED_WING],
      [LINED_WING, second, LINED],
    ]) {
      expect(joined(...base, ...roofs).meetings.map((m) => m.lining !== undefined)).toEqual([true, true]);
      const rooms = roomsOf(...base, ...roofs);
      const of = (id: string) => rooms.find((r) => r.id === id)!;
      // The two halls are mirror images, each as with one house alone.
      expect(of("rest").bands).toEqual(roomsOf(MAIN, WING, ...ROOMS, LINED, LINED_WING)[0]!.bands);
      expect(of("south").bands).toEqual(of("rest").bands);
    }
  });

  it("an opening in the hall under the wing's lining is judged by that lining, and not told to draw the wing", () => {
    const partition = "wall id=q partition thickness 100 { (4400,5200) (11500,5200) }";
    const src = (head: number) =>
      WING_ATTIC.replace(
        "door id=d1 on",
        `${partition}\n    door id=dq at (8700,5200) wall q width 900 head ${head}\n    door id=d1 on`,
      );
    const found = (head: number) =>
      lintWithCoverage(src(head)).diagnostics.filter(
        (d) => d.code?.startsWith("W_OPENING_ABOVE") && d.message.includes("partition wall at y 5200"),
      );
    // The wing's collar is at 2240; the main lining there, 1340 + 540 · tan 37° = 1747, is not the ceiling.
    expect(found(2240)).toEqual([]);
    const [warning, ...rest] = found(2300);
    expect(rest).toEqual([]);
    expect(warning!.code).toBe("W_OPENING_ABOVE_LINING");
    expect(warning!.message).toContain("down to 2240 mm");
    expect(warning!.hints!.join(" ")).not.toContain("draw that part");
  });

  it("slopes that close very slowly: one ridge end, and nothing thrown", () => {
    const src = plan(
      "height 95000",
      MAIN,
      WING,
      roof("main", "ridge x pitch 0.0005 eaves 90000"),
      roof("wing", "ridge y pitch 0.0001 eaves 90000.01", 350),
    );
    const { meetings, surfaces } = roofValleys(irOf(src));
    // Where the wing's ridge, 90000.01 + 3010 · tan 0.0001°, meets a slope of 0.0005° that starts at y 4190.
    const y = 4190 + (0.01 + 3010 * tan(0.0001)) / tan(0.0005);
    near(meetings[0]!.valleys[0]!.line[1], 8700, y);
    const faces = surfaces.get(meetings[0]!.wing)!.filter((f) => f.kind === "roof");
    const heads = faces.flatMap((f) => f.ring.filter((p) => Math.abs(p.x - 8700) < 1 && p.y > 4400));
    expect(heads).toHaveLength(2);
    expect(new Set(heads.map((p) => `${p.x} ${p.y}`)).size).toBe(1);
    expect(() => lintWithCoverage(src)).not.toThrow();
  });

  it("a valley that would cross a courtyard of the main house is not joined; one beside it is", () => {
    const court = (y0: number, y1: number) =>
      joined(
        `wall id=main exterior thickness 420 { (0,4400) (11500,4400) (11500,${y0}) (6800,${y0}) (6800,${y1}) (11500,${y1}) (11500,11940) (0,11940) close }`,
        ring("wing", 4000, 0, 9000, 4400),
        roof("main", "edges eave verge verge verge verge verge verge verge pitch 37 eaves 1250"),
        WING_ROOF,
      ).meetings;
    // The right valley runs from (9560, 5794) to (6500, 7435); the first courtyard is open from x 7410 on,
    // y 6210 to 6790: 610 inside its wall's centreline, half the wall and the overhang.
    expect(court(5600, 7400)).toEqual([]);
    expect(court(8800, 10400)).toHaveLength(1);
  });

  it.each(["13201/3", "13202/3", "13199/3"])(
    "an eaves line that is no short decimal (y %s) joins as any other",
    (y) => {
      const at = (s: string) => s.replaceAll("4400)", `${y})`);
      expect(at(MAIN)).not.toBe(MAIN);
      const [m, ...rest] = joined(at(MAIN), at(WING), MAIN_ROOF, WING_ROOF).meetings;
      expect(rest).toEqual([]);
      const [n, d] = y.split("/").map(Number) as [number, number];
      near(m!.valleys[0]!.line[1], 8700, n / d - 210 + (2600 + 3010 * tan(22) - 1250) / tan(37));
    },
  );

  it.each([
    [12, 5],
    [5, 12],
    [-12, 5],
    [-5, -12],
  ])("a house turned to the direction (%i, %i)/13 joins as the one that is not", (c, s) => {
    const turn = (src: string) =>
      src.replace(/\((\d+),(\d+)\)/g, (_, x, y) => {
        const [a, b] = [Number(x), Number(y)];
        return `((${a * c - b * s})/13,(${a * s + b * c})/13)`;
      });
    const flat = joined(MAIN, WING, MAIN_ROOF, WING_ROOF).meetings[0]!;
    const roofs = [
      roof("main", "edges eave verge eave verge pitch 37 eaves 1250"),
      roof("wing", "edges verge eave verge eave pitch 22 eaves 2600", 350),
    ];
    const { meetings } = joined(turn(MAIN), turn(WING), ...roofs);
    expect(meetings).toHaveLength(1);
    const [a, b] = [flat, meetings[0]!].map((m) => m.valleys[0]!.line[1]) as [Point, Point];
    near(b, (a.x * c - a.y * s) / 13, (a.x * s + a.y * c) / 13);
  });

  /** The L-shaped main house of the second review: its lining ends at y 8790 east of x 6390, at 11730 west of it. */
  const L =
    "wall id=main exterior thickness 420 { (0,4400) (11500,4400) (11500,9000) (6600,9000) (6600,11940) (0,11940) close }";
  const L_ROOF = roof("main", "edges eave verge verge verge verge verge pitch 37 eaves 1250 ceiling 1340 flat 1900");
  const L_ROOMS = [
    "room id=rest polygon (0,4400) (11500,4400) (11500,9000) (6600,9000) (6600,11940) (0,11940)",
    "room id=bed at (5900,0) size 5600x4400",
  ];

  it("a main lining that ends earlier on part of the strip is asked there too", () => {
    const wing = (lining: string) => roof("wing", `ridge y pitch 20 eaves 2550 ${lining}`, 350);
    const read = (lining: string) => ({
      m: joined(L, WING, L_ROOF, wing(lining)).meetings[0]!,
      rest: roomsOf(L, WING, ...L_ROOMS, L_ROOF, wing(lining)).find((r) => r.id === "rest")!.bands!,
    });
    // 2100 against the main collar's 1900 at the recess: no meeting, and nothing of the hall is 2 m high.
    const high = read("ceiling 1700 flat 2100");
    expect(high.m.valleys).toHaveLength(2);
    expect(high.m.lining).toBeUndefined();
    expect(high.rest.from_2_m2).toBe(0);
    // A collar below 1900 comes down to the main lining everywhere, and is joined.
    expect(read("ceiling 1500 flat 1800").m.lining).toBeDefined();
  });

  it("the wing's own shape does not decide: a recess in its side, from any first point", () => {
    // The wing is a C on plan, open to the east between y 1000 and 2500, under one slope that rises to the main house:
    // the wall at y 1000 faces that house too, and only the one at y 4400 is next to it.
    const corners = [
      ["(5900,0)", "eave"],
      ["(11500,0)", "verge"],
      ["(11500,1000)", "verge"],
      ["(8000,1000)", "verge"],
      ["(8000,2500)", "verge"],
      ["(11500,2500)", "verge"],
      ["(11500,4400)", "verge"],
      ["(5900,4400)", "verge"],
    ] as const;
    // 2000 at y -210 up to the main slope's 1250 at y 4190: 2000 + (y + 210) tan 10° = 1250 + (y - 4190) tan 37°.
    const y = (750 + 210 * tan(10) + 4190 * tan(37)) / (tan(37) - tan(10));
    for (const k of corners.keys()) {
      const at = [...corners.slice(k), ...corners.slice(0, k)];
      const { meetings } = joined(
        MAIN,
        `wall id=wing exterior thickness 420 { ${at.map(([p]) => p).join(" ")} close }`,
        MAIN_ROOF,
        roof("wing", `edges ${at.map(([, e]) => e).join(" ")} pitch 10 eaves 2000`, 350),
      );
      expect(meetings, `from ${at[0]![0]}`).toHaveLength(1);
      for (const p of meetings[0]!.valleys[0]!.line) expect(Math.abs(p.y - y)).toBeLessThan(UM);
    }
  });

  it("an opening in the hall away from every wing keeps the hint to draw a lower part as its own roof", () => {
    const src = WING_ATTIC.replace(
      "door id=d1 on",
      "wall id=q partition thickness 100 { (1000,5200) (4400,5200) }\n    door id=dq at (2500,5200) wall q width 900 head 2300\n    door id=d1 on",
    );
    expect(src).not.toBe(WING_ATTIC);
    const [w] = lintWithCoverage(src).diagnostics.filter((d) => d.message.includes("partition wall at y 5200"));
    expect(w!.hints!.join(" ")).toContain("draw that part");
  });
});

it("a storey past its step budget says so, and nothing is thrown or written to the plan", () => {
  const ir = irOf(plan(MAIN, WING, MAIN_ROOF, WING_ROOF));
  const before = JSON.stringify(ir);
  roofValleys(ir);
  expect(JSON.stringify(ir)).toBe(before);
  // Each wall ring of 12,000 corners, 0.2 mm in and out: the shared-centreline reads alone pass the budget.
  const many = (w: (typeof ir.walls)[number]) => {
    const [a, b, ...rest] = w.points;
    const n = 12_000;
    const run = Array.from({ length: n }, (_, i) => ({
      x: a!.x + ((b!.x - a!.x) * i) / n,
      y: a!.y + ((b!.y - a!.y) * i) / n + (i % 2) * 0.2,
    }));
    return { ...w, points: [...run, b!, ...rest] };
  };
  const huge = { ...ir, walls: ir.walls.map(many) };
  expect(roofValleys(huge)).toEqual({ meetings: [], surfaces: new Map(), budget: true });
}, 30_000);

describe("the review of #2079 (card RM9.435)", () => {
  const LONG = ring("main", 0, 4400, 18000, 11940);
  const meetings = (turn: (typeof TURNS)[number][1], ...lines: string[]): number =>
    roofValleys(irOf(turnedPlan(plan(LONG, WING, ...lines), turn))).meetings.length;

  it.each(TURNS)("a third roof whose corners all lie within 1 mm of the junction's is still over it: %s", (_, turn) => {
    // The main roof loses (5340,3790) (12060,3790) (12060,5793.85) (8700,7595.35) (5340,5793.85).
    const third = (pts: string) => meetings(turn, MAIN_ROOF, WING_ROOF, `roof polygon ${pts}`);
    expect(meetings(turn, MAIN_ROOF, WING_ROOF)).toBe(1);
    expect(third("(5341,3791) (12061,3791) (12061,5794) (8701,7596) (5341,5794)")).toBe(0);
    expect(third("(5341,3791) (12059,3791) (12059,5793) (8700,7594) (5341,5793)")).toBe(0);
    expect(third("(5340,3790) (12060,3790) (12060,5794) (8700,7595) (5340,5794)")).toBe(0);
    // One that only touches its side, 1 mm over it, is not.
    expect(third("(4000,3000) (5341,3000) (5341,6000) (4000,6000)")).toBe(1);
  });

  it.each(TURNS)(
    "a wall dormer through the whole junction meets the wing too, one beside it or on the other side leaves it alone: %s",
    (_, turn) => {
      const with_ = (where: string) => {
        // `turnedPlan` turns the side word; the two coordinates along the eave are turned here.
        const [side, from, to] = where.split(" ") as [string, string, string];
        const along = (c: number): number => {
          const [a, b] = [turn(c, 0), turn(0, 0)];
          return a[0] - b[0] || a[1] - b[1];
        };
        const [lo, hi] = [along(Number(from)), along(Number(to))].sort((a, b) => a - b);
        const main = `${MAIN_ROOF} dormer ${side} (${lo}) (${hi}) eaves 2300 pitch 10`;
        return roofValleys(irOf(turnedPlan(plan(LONG, WING, main, WING_ROOF), turn))).meetings;
      };
      const through = with_("up 5341 12059");
      expect(through).toHaveLength(1);
      // The dormer meets the main plane where 2300 + v tan 10° = 1250 + v tan 37°, v in from the outer face at y 4190,
      // and the wing is as high there `z` up its own slope from each outer face, x 5690 and 11710.
      const v = 1050 / (tan(37) - tan(10));
      const z = 2300 + v * tan(10);
      expect([v, z].map((n) => +n.toFixed(1))).toEqual([1819, 2620.7]);
      const out = (z - 2600) / tan(22);
      const ends = through[0]!.valleys.flatMap((s) => s.line.map((p, i) => ({ p, z: s.wing[i]! })));
      for (const x of [5690 + out, 11710 - out]) {
        const [px, py] = turn(x, 4190 + v);
        // All three planes meet there: the valley against the dormer ends and the one against the main roof starts.
        const at = ends.filter(({ p }) => Math.hypot(p.x - px, p.y - py) < UM);
        expect(at).toHaveLength(2);
        for (const e of at) expect(Math.abs(e.z - z)).toBeLessThan(UM);
      }
      expect(with_("up 13000 15000")).toHaveLength(1);
      expect(with_("down 6000 9000")).toHaveLength(1);
    },
  );

  /** The hall of 11.08 × 7.12 m beside a mono-pitch wing whose lining rises toward it. */
  const mono = (main = MAIN_LINED, pitch = 10) =>
    plan(
      MAIN,
      WING,
      'room id=rest polygon (0,4400) (11500,4400) (11500,11940) (0,11940) label "Hall" uses circulation',
      'room id=bed polygon (5900,0) (11500,0) (11500,4400) (5900,4400) label "Bed" uses bedroom',
      roof("main", main),
      roof("wing", `rise down pitch ${pitch} eaves 2000 ceiling 1100`, 350),
    );
  const MAIN_LINED = "ridge x pitch 37 eaves 1250 ceiling 1340 flat 2240";
  const bands = (src: string) =>
    describePlan(src, { facts: ["headroom"] }).headroom!.rooms.find((r) => r.id === "rest")!.bands!;

  it.each(TURNS)("a mono-pitch wing's lining ends where it first runs under the main one: %s", (_, turn) => {
    // 1100 + tan 10° · (y − 210) = 1340 + tan 37° · (y − 4610). Past it the wing would come through the collar.
    const y = (1340 - 1100 - 4610 * tan(37) + 210 * tan(10)) / (tan(10) - tan(37));
    expect(y).toBeCloseTo(5538.3, 1);
    const src = turnedPlan(mono(), turn);
    const { lining } = roofValleys(irOf(src)).meetings[0]!;
    expect(lining!.valleys).toHaveLength(1);
    for (const [k, p] of lining!.valleys[0]!.line.entries()) {
      const [a, b] = [turn(11290, y), turn(5900, y)];
      const want = [a, b].map(([px, py]) => Math.hypot(p.x - px, p.y - py));
      expect(Math.min(...want), String(k)).toBeLessThan(UM);
      expect(Math.abs(lining!.valleys[0]!.wing[k]! - (1100 + tan(10) * (y - 210)))).toBeLessThan(UM);
    }
    // The wing's lining is 2 m high at y 5314.15, the main one at 5485.85 and 10854.15.
    const at = (h: number, z: number, k: number, from: number) => from + (h - z) / k;
    const [w, m, far] = [at(2000, 1100, tan(10), 210), at(2000, 1340, tan(37), 4610), 11730 - 660 / tan(37)];
    const high = ((5900 - 210) * (far - m) + (11290 - 5900) * (far - w)) / 1e6;
    expect(bands(src).from_2_m2).toBeCloseTo(high, 2);
    expect(bands(src).from_1_to_2_m2).toBeCloseTo((11080 * 7120) / 1e6 - high, 2);
  });

  it("the same with a wall dormer on the main roof's other side", () => {
    const [plain, dormered] = [MAIN_LINED, `${MAIN_LINED} dormer down 2000 4000 eaves 2300 pitch 10`].map((m) => {
      const v = roofValleys(irOf(mono(m)));
      return v.meetings[0]!.lining;
    });
    expect(dormered).toBeDefined();
    expect(dormered).toEqual(plain);
  });

  it("one that never runs under the main lining is still left as declared", () => {
    // 35° from y 210 stands over 4000 mm at the main wall and climbs nearly as fast as the main lining.
    expect(roofValleys(irOf(mono(MAIN_LINED, 35))).meetings.map((m) => m.lining)).toEqual([]);
    const [m] = roofValleys(
      irOf(mono(MAIN_LINED.replace("ceiling 1340 flat 2240", "ceiling 1000 flat 1100"))),
    ).meetings;
    expect(m).toBeDefined();
    expect(m!.lining).toBeUndefined();
  });
});

describe("what a hint says of a roof joined to another (card RM9.450)", () => {
  const HALL = 'room id=rest polygon (0,4400) (11500,4400) (11500,11940) (0,11940) label "Hall" uses circulation';
  const BED = 'room id=bed polygon (5900,0) (11500,0) (11500,4400) (5900,4400) label "Bed" uses bedroom';
  const tall = (s: string) => s.replace("thickness 420", "thickness 420 height 4000");
  const FOR = (src: string, id: string) =>
    lintWithCoverage(src).diagnostics.filter(
      (d) => d.code?.startsWith("W_OPENING_ABOVE") && d.hints!.join(" ").includes(`\`${id}\``),
    );
  const codes = (src: string) =>
    lintWithCoverage(src)
      .diagnostics.map((d) => d.code)
      .sort();

  /** A door in the shared wall under the wing's roof, 6150 to 7050. */
  const house = (main: number, wing: string, head: number) =>
    plan(
      tall(MAIN),
      tall(WING),
      HALL,
      BED,
      `door id=d at (6600,4400) width 900 head ${head} wall main`,
      roof("main", `ridge x pitch 37 eaves ${main}`),
      roof("wing", wing, 350),
    );
  const SAID =
    /raise the roof's `eaves`, by (\d+) mm, and with it the `eaves` of the roof it runs into, on every side, by (\d+) mm or more: the two meet only/;
  const gable = (pitch: number) => (eaves: number) => `ridge y pitch ${pitch} eaves ${eaves}`;
  const mono = (pitch: number) => (eaves: number) => `rise down pitch ${pitch} eaves ${eaves}`;
  const CASES = [
    ["a gable, 20 degrees", gable(20), 2550, 3700],
    ["a gable, 35 degrees", gable(35), 1900, 3900],
    ["a mono-pitch, 10 degrees", mono(10), 2000, 3900],
    ["a mono-pitch, 18 degrees", mono(18), 1300, 3900],
  ] as const;
  const every = CASES.flatMap(([name, wing, eaves, head]) =>
    TURNS.map(([t, turn]) => [`${name}, ${t}`, wing, eaves, head, turn] as const),
  );

  it.each(every)("raising a wing's `eaves` past the main ridge takes the main roof with it: %s", (...c) => {
    const [, wing, eaves, head, turn] = c;
    const src = (main: number, e: number) => turnedPlan(house(main, wing(e), head), turn);
    const meetings = (s: string) => roofValleys(irOf(s)).meetings.length;
    const before = src(1250, eaves);
    expect(meetings(before)).toBe(1);
    const [d, ...rest] = FOR(before, "d");
    expect(rest).toEqual([]);
    expect(d!.code).toBe("W_OPENING_ABOVE_ROOF");
    const said = SAID.exec(d!.hints!.at(-1)!);
    expect(said, d!.hints!.at(-1)).not.toBeNull();
    const [by, more] = said!.slice(1).map(Number) as [number, number];
    // The wing alone, or the main roof a millimetre short: the two part, and nothing is settled over the wall.
    expect(meetings(src(1250, eaves + by))).toBe(0);
    expect(meetings(src(1250 + more - 1, eaves + by))).toBe(0);
    const after = src(1250 + more, eaves + by);
    expect(meetings(after)).toBe(1);
    expect(FOR(after, "d")).toEqual([]);
    expect(codes(after).filter((k) => !codes(before).includes(k))).toEqual([]);
    expect(lintWithCoverage(after).coverage!.families.find((f) => f.family === "openings")!.skipped ?? []).toEqual([]);
  });

  it("by hand, and a raise the main roof leaves room for says nothing of it", () => {
    // The main ridge is 1250 + 3980 tan 37° = 4249.15 and the wing's 2550 + 3010 tan 20° = 3645.55, 603.6 less.
    expect(1250 + 3980 * tan(37) - (2550 + 3010 * tan(20))).toBeCloseTo(603.6, 1);
    const last = (head: number) => FOR(house(1250, gable(20)(2550), head), "d")[0]!.hints!.at(-1)!;
    // The roof is 2550 + 460 tan 20° = 2717.43 at the jamb: 3321 needs 604 mm more, 3320 needs 603.
    expect(last(3320)).toMatch(/raise the roof's `eaves`\./);
    expect(last(3321)).toContain("by 604 mm, and with it");
    expect(last(3321)).toContain("on every side, by 1 mm or more");
  });

  it.each(TURNS)(
    "a gable wing whose sides start apart takes the main roof only as far as the raised side asks: %s",
    (_, turn) => {
      const src = (main: number, left: number, head: number) =>
        turnedPlan(house(main, `ridge y pitch 20 eaves ${left} right eaves 3000`, head), turn);
      const last = (head: number) => FOR(src(1250, 2550, head), "d")[0]!.hints!.at(-1)!;
      const meetings = (s: string) => roofValleys(irOf(s)).meetings.length;
      // The ridge goes up by half of what one side does: it is 4249.15 - (2550 + 3000 + 6020 tan 20°) / 2 = 378.6 below
      // the main one, so the side can rise 757 mm alone.
      expect(2 * (1250 + 3980 * tan(37)) - (5550 + 6020 * tan(20))).toBeCloseTo(757.2, 1);
      expect(last(3200)).toContain("of 2550 mm");
      expect(last(3200)).not.toContain("and with it");
      expect(FOR(src(1250, 2550 + 483, 3200), "d")).toEqual([]);
      // 983 mm of it lifts the ridge 491.5: the main roof goes up by the 112.9 more.
      expect(last(3700)).toContain("of 2550 mm, by 983 mm, and with it");
      expect(last(3700)).toContain("on every side, by 113 mm or more");
      expect(meetings(src(1250 + 112, 2550 + 983, 3700))).toBe(0);
      expect(FOR(src(1250 + 113, 2550 + 983, 3700), "d")).toEqual([]);
      expect(meetings(src(1250 + 113, 2550 + 983, 3700))).toBe(1);
    },
  );

  /** A door in the hall under where a mono-pitch wing's lining would run on. */
  const hall = (ceiling: number, head: number, pitch = 10, extra = "") =>
    plan(
      MAIN,
      WING,
      HALL,
      BED,
      "wall id=q partition thickness 100 { (6500,5200) (11000,5200) }",
      `door id=dq at (8700,5200) width 900 head ${head} wall q`,
      ...(extra ? [extra] : []),
      roof("main", "ridge x pitch 37 eaves 1250 ceiling 1340 flat 2240"),
      roof("wing", `rise down pitch ${pitch} eaves 2000 ceiling ${ceiling}`, 350),
    );
  const LOWER = /^Or lower the wing's `ceiling` of ([\d.]+) mm to (\d+): its lining is still above this one/;
  const lower = (src: string) => FOR(src, "dq")[0]!.hints!.flatMap((h) => LOWER.exec(h)?.slice(1).map(Number) ?? []);

  it.each(TURNS)(
    "a wing's lining a millimetre too high to join the main one is named, and following it clears: %s",
    (_, turn) => {
      // At the main collar's edge, y 5804.34, the wing's lining is `ceiling` + 5594.34 tan 10° = 2240 at 1253.57.
      expect(2240 - (4610 + 900 / tan(37) - 210) * tan(10)).toBeCloseTo(1253.57, 2);
      const src = (ceiling: number, head = 1900) => turnedPlan(hall(ceiling, head), turn);
      expect(FOR(src(1253), "dq")).toEqual([]);
      for (const c of [1253.6, 1254, 1254.5, 1300.25, 1500]) {
        expect(FOR(src(c), "dq")).toHaveLength(1);
        expect(lower(src(c))).toEqual([c, 1253]);
        expect(codes(src(1253)).filter((k) => !codes(src(c)).includes(k))).toEqual([]);
      }
      // The wing's lining, 1253 + 4940 tan 10° = 2124.05 at the wall's near face, would not clear a 2125 mm head.
      expect(lower(src(1254, 2124))).toEqual([1254, 1253]);
      expect(lower(src(1254, 2125))).toEqual([]);
    },
  );

  it("another pitch, and nothing said where the lower lining would catch another opening", () => {
    const at = Math.floor(2240 - (4400 + 900 / tan(37)) * tan(6));
    expect(lower(hall(at + 40, 1800, 6))).toEqual([at + 40, at]);
    expect(FOR(hall(at, 1800, 6), "dq")).toEqual([]);
    // A window in the wing's low wall that the lining clears by less than it would come down.
    const win = (head: number) => `window id=w at (8700,0) width 1000 sill 300 head ${head}`;
    expect(lower(hall(1500, 1900, 10, win(1253)))).toEqual([1500, 1253]);
    expect(lower(hall(1500, 1900, 10, win(1254)))).toEqual([]);
  });

  it("nothing is said of a wing whose lining stops at a collar, or of an opening away from the wing", () => {
    const collar = hall(1254, 1900).replace("ceiling 1254", "ceiling 1600 flat 2300");
    expect(FOR(collar, "dq")).toHaveLength(1);
    expect(lower(collar)).toEqual([]);
    const away = hall(1254, 1900)
      .replace("(6500,5200) (11000,5200)", "(500,5200) (4000,5200)")
      .replace("(8700,5200)", "(2000,5200)");
    expect(FOR(away, "dq")).toHaveLength(1);
    expect(lower(away)).toEqual([]);
  });

  it("many wings are tried on one step meter: past it the warnings stand and no more is said", () => {
    // `n` mono-pitch wings along one main roof, two doors under each: a trial compares the whole storey.
    const row = (n: number, ceiling: number) => {
      const long = 8000 * n;
      const each = (line: (x: number, i: number) => string[]) =>
        Array.from({ length: n }, (_, i) => line(8000 * i, i)).flat();
      return plan(
        ring("main", 0, 4400, long, 11940),
        `room id=rest polygon (0,4400) (${long},4400) (${long},11940) (0,11940) label "Hall" uses circulation`,
        `wall id=q partition thickness 100 { (300,5200) (${long - 300},5200) }`,
        ...each((x, i) => [
          ring(`w${i}`, x + 200, 0, x + 5800, 4400),
          ...[0, 1, 2, 3].map((k) => `door id=d${i}x${k} at (${x + 900 + 1050 * k},5200) width 900 head 1900 wall q`),
          roof(`w${i}`, `rise down pitch 10 eaves 2000 ceiling ${ceiling}`, 350),
        ]),
        roof("main", "ridge x pitch 37 eaves 1250 ceiling 1340 flat 2240"),
      );
    };
    const read = (n: number, ceiling: number) => {
      const { value, steps } = countAnalysisSteps(() => lintWithCoverage(row(n, ceiling)).diagnostics);
      const low = value.filter((d) => d.code === "W_OPENING_ABOVE_LINING");
      return { steps, low: low.length, said: low.filter((d) => d.hints!.some((h) => LOWER.test(h))).length };
    };
    expect(read(5, 1254)).toMatchObject({ low: 20, said: 20 });
    expect(read(5, 1253)).toMatchObject({ low: 0 });
    const many = read(60, 1254);
    expect(many.low).toBe(240);
    expect(many.said).toBeGreaterThan(0);
    expect(many.said).toBeLessThan(240);
    // What the trials add is one meter at most, beside what the lint of as many joined wings spends.
    expect(many.steps - read(60, 1253).steps).toBeLessThanOrEqual(MAX_EVAL_STEPS);
  }, 30_000);
});
