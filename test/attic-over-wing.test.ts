/**
 * An attic over a main roof and its wing (card RM9.475, #2067): the clear height is the higher of the two roofs where
 * the wing's runs on into the main one, in `headroom`, `woflv` and the stair check alike.
 *
 * Every height expected here is worked out from the written dimensions. The house is 10000 × 8000 on the centrelines of
 * 300 mm walls, its eaves wall on y 3000, and each wing stands against it: an outer plane rises from the wall's outer
 * face, 150 past the centreline, a lining from the inner face, 150 inside it.
 */
import { describe as suite, expect, it } from "vitest";
import {
  type CarriedRoof,
  carriedRoofs,
  compile,
  describe as facts,
  type HeadroomRoom,
  lint,
  resolvePlan,
} from "../src/index.js";
import { carrier, joinedOf, type JoinedRoof } from "../src/analyze/carried-roof.js";
import { stairUnderRoofFacts } from "../src/analyze/stair-headroom.js";
import { MAX_EVAL_STEPS, withStepMeter } from "../src/expr.js";
import { pointInPolygon } from "../src/geometry/polygon.js";
import { planeOf, zAt } from "../src/geometry/roof-plane.js";
import { TURNS, turnedPlan } from "./helpers/turned-plan.js";
import { DORMER_CASES, dormerCase, turnDormers } from "./tables/dormer-at-wing-plans.js";

const tan = (deg: number): number => Math.tan((deg * Math.PI) / 180);

interface Slope {
  pitch: number;
  eaves: number;
  ceiling?: number;
  flat?: number;
}
interface Wing extends Slope {
  x: [number, number];
  /** Against the wall on y 11000; else on y 3000. */
  south?: true;
  mono?: true;
}
interface House {
  floor: number;
  main: Slope;
  wings: Wing[];
}
const lining = ({ ceiling, flat }: Slope): string =>
  `${ceiling === undefined ? "" : ` ceiling ${ceiling}`}${flat === undefined ? "" : ` flat ${flat}`}`;
/** The attic is of polygons, whole coordinates and no side word but the roofs', so `turnedPlan` can turn it. */
const plan = ({ floor, main, wings }: House, upper = ""): string => `plan "Attic over a main roof and its wing" {
  units mm
  level 1 "Upper floor" height ${floor} {
    wall id=main exterior thickness 300 { (0,3000) (10000,3000) (10000,11000) (0,11000) close }
    room id=big polygon (0,3000) (10000,3000) (10000,11000) (0,11000)
    roof overhang 400 wall main ridge x pitch ${main.pitch} eaves ${main.eaves}${lining(main)}
${wings
  .map(({ x: [a, b], south, mono, pitch, eaves, ...own }, i) => {
    const [c, d] = south ? [11000, 16000] : [-2000, 3000];
    return `    wall id=w${i} exterior thickness 300 { (${a},${c}) (${b},${c}) (${b},${d}) (${a},${d}) close }
    roof overhang 400 wall w${i} ${mono ? `rise ${south ? "up" : "down"}` : "ridge y"} pitch ${pitch} eaves ${eaves}${lining({ pitch, eaves, ...own })}`;
  })
  .join("\n")}
  }
  level 2 "Attic" height 6000 {
    room id=attic polygon (0,3000) (10000,3000) (10000,11000) (0,11000) label "Attic" uses living
    ${upper}
  }
}
`;
/** The higher of the roofs over a point of the attic, above its floor; `lined`: their linings. */
const high = ({ floor, main, wings }: House, x: number, y: number): number => {
  const lined = main.ceiling !== undefined;
  const face = lined ? -150 : 150;
  const at = (s: Slope, u: number): number =>
    Math.min((lined ? s.ceiling! : s.eaves) + tan(s.pitch) * (u + face), lined ? (s.flat ?? Infinity) : Infinity);
  const all = [at(main, Math.min(y - 3000, 11000 - y))];
  for (const w of wings) {
    const [a, b] = w.x;
    // The outer planes go on between the wing's outer wall faces, the linings between its wall centrelines.
    if (x < a - (lined ? 0 : 150) || x > b + (lined ? 0 : 150) || y > 7000 !== (w.south === true)) continue;
    all.push(at(w, w.mono ? (w.south ? 16000 - y : y + 2000) : Math.min(x - a, b - x)));
  }
  return Math.max(...all) - floor;
};

const joinedIn = (src: string): { c: CarriedRoof; joined: JoinedRoof | undefined }[] => {
  const r = resolvePlan(src);
  expect(r.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  const read = withStepMeter(0, () =>
    (carrier(r.levels.map((l) => l.ir))(1) ?? []).flatMap((l) =>
      l.flatMap(({ carried: c }) => (c ? [{ c, joined: joinedOf(c) }] : [])),
    ),
  );
  if (!("value" in read)) throw new Error("the step budget ran out");
  return read.value;
};
const mainOf = (src: string): JoinedRoof => joinedIn(src).find(({ joined }) => joined)!.joined!;
const boxRing = ([x0, y0, x1, y1]: readonly number[]) => [
  { x: x0!, y: y0! },
  { x: x1!, y: y0! },
  { x: x1!, y: y1! },
  { x: x0!, y: y1! },
];
/** What the first roof, or the one a wing runs into, is read as: its record where nothing runs in. */
const readAs = (src: string): Pick<JoinedRoof, "faces" | "under"> => {
  const all = joinedIn(src);
  const joined = all.find((r) => r.joined)?.joined;
  if (joined) return joined;
  const { c } = all[0]!;
  return {
    faces: c.surfaces.map((s) => ({ of: c.roof, face: { ...s, kind: "roof", datum: { z: 0 }, source: "edge" } })),
    under: c.strips.map(boxRing),
  };
};
const attic = (src: string): HeadroomRoom => facts(src, { facts: ["headroom"] }).levels![1]!.headroom!.rooms[0]!;

/** The plan of #2067: both roofs at 45 degrees, the wing's eaves on the attic's floor. */
const SUNBOX: House = {
  floor: 2600,
  main: { pitch: 45, eaves: 1500 },
  wings: [{ x: [3000, 8000], pitch: 45, eaves: 2600 }],
};
const WALLS = `wall id=gw exterior thickness 300 { (0,3000) (0,11000) }
    wall id=ge exterior thickness 300 { (10000,3000) (10000,11000) }
    wall id=gn interior thickness 300 { (0,3000) (10000,3000) }
    wall id=gs interior thickness 300 { (0,11000) (10000,11000) }`;

suite("the reported attic", () => {
  const room = attic(plan(SUNBOX, WALLS));

  it("has the figures worked out by hand", () => {
    // The floor is 9700 × 7700. Main roof: `u` in from an outer face it is u - 1100 over the floor, so the lines of 0,
    // 1 and 2 m are 1100, 2100 and 3100 in, the ridge 4150. The wing's is 2650 at its ridge, x 5500, falling at 45°, so
    // it is over 0, 1 and 2 m on widths of 5300, 3300 and 1300, and meets the main plane where that is as high.
    const m2 = (v: number): number => v / 1e6;
    // Past each main line the wing's floor runs on to the inner face of the eaves wall, 300 in from the outer one, and
    // over it the main plane rises as fast as the wing's falls: no corner of the wing's band is left out.
    const [w0, w1, w2] = [5300 * (1100 - 300), 3300 * (2100 - 300), 1300 * (3100 - 300)];
    const [over0, over1, over2] = [9700 * 6100 + w0, 9700 * 4100 + w1, 9700 * 2100 + w2];
    expect([m2(over2), m2(over1 - over2), m2(over0 - over1)]).toEqual([24.01, 21.7, 17.7]);
    expect(room.bands).toEqual({ from_2_m2: 24.01, from_1_to_2_m2: 21.7, under_1_m2: 17.7 });
    expect(room.uncovered_m2).toBeUndefined();
    expect(room.no_headroom_m2).toBeCloseTo(9.7 * 7.7 - m2(over0), 2);
  });

  it("has the 0 and 2 m lines round the wing", () => {
    const at = (t: number) =>
      room.lines!.filter((l) => l.threshold_mm === t).map(({ from: a, to: b }) => [a.x, a.y, b.x, b.y]);
    expect(at(0)).toEqual([
      [150, 3950, 2850, 3950],
      [150, 10050, 9850, 10050],
      [2850, 3150, 2850, 3950],
      [8150, 3150, 8150, 3950],
      [8150, 3950, 9850, 3950],
    ]);
    expect(at(2000)).toEqual([
      [150, 5950, 4850, 5950],
      [150, 8050, 9850, 8050],
      [4850, 3150, 4850, 5950],
      [6150, 3150, 6150, 5950],
      [6150, 5950, 9850, 5950],
    ]);
  });

  it("gives `woflv` the same bands, and leaves the record other readers have as it was", () => {
    const src = plan(SUNBOX, WALLS);
    expect(facts(src, { facts: ["woflv"] }).levels![1]!.woflv!.rooms[0]!.bands).toEqual(room.bands);
    const [c] = carriedRoofs(resolvePlan(src).levels.map((l) => l.ir)).filter((r) => r.lines.length === 2);
    expect(c!.junctions).toEqual([[2850, 3000, 8150, 3950]]);
    expect(c!.lines[0]!.runs).toEqual([
      [0, 2850],
      [8150, 10000],
    ]);
  });
});

const W: Wing = SUNBOX.wings[0]!;
const HOUSES: Record<string, House> = {
  "the reported one": SUNBOX,
  "a wing whose eaves are under the floor": { ...SUNBOX, wings: [{ ...W, eaves: 2000 }] },
  "a wing whose eaves are over it": { ...SUNBOX, wings: [{ ...W, eaves: 2900 }] },
  "a flatter wing": { ...SUNBOX, wings: [{ ...W, pitch: 20 }] },
  "a flatter, lower wing": { ...SUNBOX, wings: [{ ...W, pitch: 20, eaves: 2000 }] },
  "a mono-pitch wing over the floor": { ...SUNBOX, wings: [{ ...W, mono: true, pitch: 10, eaves: 2300 }] },
  "a mono-pitch wing that crosses it": {
    ...SUNBOX,
    wings: [{ x: [3000, 7000], mono: true, pitch: 20, eaves: 700 }],
  },
  "a wing at the corner": { ...SUNBOX, wings: [{ ...W, x: [0, 4000] }] },
  "three roofs, a wing on each side": {
    ...SUNBOX,
    wings: [W, { ...W, x: [1000, 4000], south: true }],
  },
  "three roofs, both wings on one side": {
    ...SUNBOX,
    wings: [
      { ...W, x: [1000, 4000] },
      { ...W, x: [6000, 9000], eaves: 2200 },
    ],
  },
  "a main roof wholly over the floor": { ...SUNBOX, floor: 1200 },
  "a main roof on the floor at the wall's centreline": { ...SUNBOX, floor: 1650 },
  linings: { floor: 2000, main: { ...SUNBOX.main, ceiling: 1500 }, wings: [{ ...W, eaves: 2700, ceiling: 2100 }] },
  "linings with collars, the wing's exactly 2 m up": {
    floor: 1700,
    main: { ...SUNBOX.main, ceiling: 1500, flat: 4400 },
    wings: [{ ...W, eaves: 2700, ceiling: 2100, flat: 3700 }],
  },
  "a mono-pitch wing's lining": {
    floor: 2000,
    main: { ...SUNBOX.main, ceiling: 1500 },
    wings: [{ ...W, mono: true, pitch: 10, eaves: 2300, ceiling: 1800 }],
  },
};

suite.each(Object.entries(HOUSES))("%s", (_, house) => {
  const src = plan(house);
  const straight = attic(src);

  it.each(TURNS)("the surface is the higher roof at every point, once: %s", (_name, turn) => {
    const got = mainOf(turnedPlan(src, turn));
    // Off every whole millimetre and every line at 45° between two of them, so no point is on an edge.
    for (let x = 57.31; x < 10000; x += 211)
      for (let y = 3041.73; y < 11000; y += 173) {
        const [px, py] = turn(x, y);
        const over = got.faces.filter((f) => pointInPolygon(px, py, f.face.ring));
        const under = got.under.filter((r) => pointInPolygon(px, py, r));
        const z = high(house, x, y);
        expect([over.length, under.length], `${x},${y}`).toEqual(z > 0 ? [1, 0] : [0, 1]);
        if (z > 0) expect(zAt(planeOf(over[0]!.face)!, { x: px, y: py }), `${x},${y}`).toBeCloseTo(z, 4);
      }
    expect(got.open).toEqual([]);
  });

  it.each(TURNS)("the room has the same floor in each band, and every bit of it is told: %s", (_name, turn) => {
    const got = attic(turnedPlan(src, turn));
    // Printed to 0.01 m²: a turned sum on the edge of a rounding may print the next one.
    const near = (a = 0, b = 0) => expect(Math.abs(a - b)).toBeLessThan(0.011);
    near(got.floor_m2, straight.floor_m2);
    near(got.no_headroom_m2, straight.no_headroom_m2);
    for (const k of ["from_2_m2", "from_1_to_2_m2", "under_1_m2"] as const) near(got.bands![k], straight.bands![k]);
    expect(got.unlined).toBe(straight.unlined);
    expect(got.uncovered_m2).toBeUndefined();
    expect(got.floor_m2! + (got.no_headroom_m2 ?? 0)).toBeCloseTo(80, 1);
    // A line at a height is where the higher roof is that high, or its side stands over it.
    const back = TURNS.find(([, t]) => {
      const [x, y] = t(...turn(3, 7));
      return x === 3 && y === 7;
    })![1];
    for (const { threshold_mm: t, from, to } of got.lines!) {
      const [x, y] = back((from.x + to.x) / 2, (from.y + to.y) / 2);
      const beside = [
        [-1, 0],
        [1, 0],
        [0, -1],
        [0, 1],
      ].map(([dx, dy]) => high(house, x + dx!, y + dy!));
      expect(Math.min(...beside), `${t} at ${x},${y}`).toBeLessThan(t + 1e-6);
      expect(Math.max(...beside), `${t} at ${x},${y}`).toBeGreaterThan(t - 0.02);
    }
  });
});

suite("a wing that does not run in leaves the attic as its record has it", () => {
  const JUNCTION = { uncovered_reason: "roof-junction" };
  it.each<[string, House, object]>([
    ["its eaves under the main ones", { ...SUNBOX, wings: [{ ...W, eaves: 1400 }] }, JUNCTION],
    ["its ridge as high as the main one", { ...SUNBOX, wings: [{ ...W, eaves: 3000 }] }, JUNCTION],
    [
      "no lining beside a lined main roof",
      { floor: 2000, main: { ...SUNBOX.main, ceiling: 1500 }, wings: [W] },
      JUNCTION,
    ],
    [
      "a lining under the floor, its roof above it",
      {
        floor: 2000,
        main: { ...SUNBOX.main, ceiling: 1500 },
        wings: [{ ...W, eaves: 1900, ceiling: 1600, flat: 1900 }],
      },
      JUNCTION,
    ],
  ])("%s", (_, house, want) => {
    expect(joinedIn(plan(house)).map((j) => j.joined)).toEqual(
      [undefined, undefined].slice(0, joinedIn(plan(house)).length),
    );
    expect(attic(plan(house))).toMatchObject(want);
  });

  it("one wholly under the floor is no roof to the attic", () => {
    const low = attic(plan({ ...SUNBOX, wings: [{ ...W, pitch: 20, eaves: 1500 }] }));
    expect(low).toEqual(attic(plan({ ...SUNBOX, wings: [] })));
    expect(low.uncovered_m2).toBeUndefined();
  });

  it("beside one that does, only the other's floor is told", () => {
    // Two wings on one side; the second has eaves under the main ones.
    const got = attic(
      plan({
        ...SUNBOX,
        wings: [
          { ...W, x: [1000, 4000] },
          { ...W, x: [6000, 9000], eaves: 1400 },
        ],
      }),
    );
    // Its outer faces are 3300 apart, and the main line 950 in from the centreline: 3.135 m².
    expect(got).toMatchObject({ uncovered_m2: 3.14, ...JUNCTION });
  });
});

/** The planes of a {@link dormerCase} over a point, the wing's between its outer wall faces, above the floor of 2600. */
const highest = ({ dormer: d, wings }: (typeof DORMER_CASES)[string], x: number, y: number): number => {
  const v = y - 3850;
  const all = [1720 + tan(40) * Math.min(v, 7300 - v)];
  // On its own side of the ridge.
  if (x > d.from && x < d.to && y < 7500) all.push(d.eaves + tan(d.pitch) * v);
  for (const { x: at, slope, pitch, eaves } of wings)
    if (x > at[0] - 150 && x < at[1] + 150 && y < 7500)
      all.push(eaves + tan(pitch) * (slope === "ridge y" ? Math.min(x - at[0] + 150, at[1] + 150 - x) : y + 150));
  return Math.max(...all) - 2600;
};

suite.each(Object.entries(DORMER_CASES))("a dormer at a wing, below an attic: %s", (_, c) => {
  const { width: w } = c;
  const src = dormerCase(c).replace(
    /\}\n$/,
    `  level 2 "Attic" height 6000 { room id=a polygon (0,4000) (${w},4000) (${w},11000) (0,11000) uses living }\n}\n`,
  );
  it.each(TURNS)("the surface is the highest of the three at every point, once: %s", (_name, turn) => {
    const got = readAs(turnDormers(turnedPlan(src, turn), turn));
    for (let x = 43.31; x < w; x += 211)
      for (let y = 4037.73; y < 11000; y += 173) {
        const [px, py] = turn(x, y);
        const over = got.faces.filter((f) => pointInPolygon(px, py, f.face.ring));
        const z = highest(c, x, y);
        expect([over.length, got.under.filter((r) => pointInPolygon(px, py, r)).length], `${x},${y}`).toEqual(
          z > 0 ? [1, 0] : [0, 1],
        );
        if (z > 0) expect(zAt(planeOf(over[0]!.face)!, { x: px, y: py }), `${x},${y}`).toBeCloseTo(z, 3);
      }
  });
  it("the room is told in full", () => {
    const room = attic(src);
    expect(room.uncovered_m2).toBeUndefined();
    expect(room.floor_m2! + room.no_headroom_m2!).toBeCloseTo((7 * w) / 1000, 1);
  });
});

suite("a stair that comes up under the wing's roof", () => {
  const stair = (x: number, y: number, size = "900x2500", dir = "up"): string =>
    plan(SUNBOX, `stair id=s at (${x},${y}) size ${size} dir down`).replace(
      "    roof overhang 400 wall main",
      `    stair id=s at (${x},${y}) size ${size} dir ${dir}\n    roof overhang 400 wall main`,
    );
  const under = (src: string) => {
    expect(compile(src).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    const { under_roof: got } = facts(src, { facts: ["stairs"] }).levels![1]!.stairs![0]! as { under_roof?: object };
    return got;
  };
  const codes = (src: string) => lint(src).flatMap((d) => (/^W_STAIR_(PAST|HEAD)/.test(d.code ?? "") ? [d] : []));

  it("in the middle of it: 2650 at the ridge, less half the stair's width", () => {
    // Its sides are 450 from the wing's ridge; the main plane is 1850 over the floor at its lower end, y 5800.
    const src = stair(5050, 3300);
    expect(under(src)).toEqual({ roof_level: 1, unlined: true, head_at_most_mm: 2200, flight_at_most_mm: 2200 });
    expect(codes(src)).toEqual([]);
  });

  it("near the wing's eaves: too low, and the hint does not rule out the wing", () => {
    // Its left side is 350 in from the wing's outer face, y 3300 to 5800 long: the head is at the top.
    const src = stair(3200, 3300);
    expect(under(src)).toEqual({ roof_level: 1, unlined: true, head_at_most_mm: 350, flight_at_most_mm: 350 });
    const [d] = codes(src);
    expect(d!.code).toBe("W_STAIR_HEADROOM_LOW");
    expect(d!.message).toContain("350 mm of headroom");
  });

  it("across the wing's side: past the main line, which goes on to where the wing stands over it", () => {
    const src = stair(2600, 3300);
    expect(under(src)).toMatchObject({ head_at_most_mm: 0, flight_at_most_mm: 0, past_line: true, past_mm: 650 });
    expect(codes(src).map((d) => d.code)).toEqual(["W_STAIR_PAST_ROOF"]);
    expect(codes(src)[0]!.message).toContain("the line y 3950 (x 0 to 2850 and 8150 to 10000)");
  });

  it("reads the least of the main roof and the wing over a stair that crosses the valley", () => {
    // From x 3200 to 5700 at y 5000 to 5900: the main plane is 1050 up at its near side, and the wing's 350 at x 3200.
    const src = stair(3200, 5000, "2500x900");
    expect(under(src)).toMatchObject({ flight_at_most_mm: 1050 });
  });

  it("finds a way for a stair that fits only under the wing", () => {
    // Along the slope by 1500: the main roof has 3050 - 750 over it at best, so a limit of 2400 is met only by the wing.
    const src = stair(3200, 5000, "2500x1500");
    const hint = lint(src, { ruleset: { stairHeadroomMm: 2400 } }).find((d) => d.code === "W_STAIR_HEADROOM_LOW")!
      .hints![0]!;
    expect(hint).toContain("Only the part of that roof a wing's roof runs into may be high enough");
  });

  it("is read under the budget: a meter near its end says so", () => {
    const irs = resolvePlan(stair(5050, 3300)).levels.map((l) => l.ir);
    expect([...stairUnderRoofFacts(irs, MAX_EVAL_STEPS - 20)[1]!.values()]).toEqual([
      { under_roof: { omitted: "budget" } },
    ]);
  });
});

suite("the work", () => {
  /** `n` wings 1000 wide along a house, each with a dormerless gable. */
  const row = (n: number): string => {
    const w = 1500 * n + 500;
    const wings = Array.from({ length: n }, (_, i) => {
      const a = 500 + 1500 * i;
      return `    wall id=w${i} exterior thickness 100 { (${a},-2000) (${a + 1000},-2000) (${a + 1000},3000) (${a},3000) close }
    roof overhang 50 wall w${i} ridge y pitch 30 eaves 2500`;
    }).join("\n");
    return `plan "Row" {
  units mm
  level 1 "U" height 2600 {
    wall id=main exterior thickness 300 { (0,3000) (${w},3000) (${w},11000) (0,11000) close }
    roof overhang 400 wall main ridge x pitch 45 eaves 1500
${wings}
  }
  level 2 "A" height 6000 { room id=attic at (0,3000) size ${w}x8000 uses living }
}
`;
  };
  /** The steps the roofs of the attic and their joins take. */
  const steps = (src: string): number => {
    const irs = resolvePlan(src).levels.map((l) => l.ir);
    const read = withStepMeter(0, () => {
      for (const l of carrier(irs)(1)!) for (const { carried: c } of l) if (c) joinedOf(c);
    });
    return read.used;
  };

  it("is charged as it grows, and past the budget the room says so", { timeout: 30_000 }, () => {
    const [few, more] = [steps(row(8)), steps(row(16))];
    expect(attic(row(16)).floor_m2).toBeGreaterThan(0);
    // The pieces are asked about each other in pairs: no worse than the square, and no less than the wings.
    expect(more / few).toBeGreaterThan(2);
    expect(more / few).toBeLessThan(8.5);
    expect(attic(row(400))).toEqual({ id: "attic", omitted: "budget" });
  });

  it("costs an attic with no wing nothing", () => {
    const alone = plan({ ...SUNBOX, wings: [] });
    expect(joinedIn(alone).map((j) => j.joined)).toEqual([undefined]);
  });
});
