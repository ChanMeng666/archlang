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
import { carrier, joinedOf, type JoinedRoof, withWings } from "../src/analyze/carried-roof.js";
import { countAnalysisSteps } from "../src/analysis-steps.js";
import { roofsAbove } from "../src/lint/roofs-above.js";
import { stairUnderRoofFacts } from "../src/analyze/stair-headroom.js";
import { MAX_EVAL_STEPS, withStepMeter } from "../src/expr.js";
import { lintWithCoverage } from "../src/lint.js";
import { HEADROOM_LAYER } from "../src/overlays/headroom.js";
import { pointInPolygon } from "../src/geometry/polygon.js";
import { planeOf, zAt } from "../src/geometry/roof-plane.js";
import { TURNS, turnedPlan } from "./helpers/turned-plan.js";
import { DORMER_CASES, dormerCase, turnDormers } from "./tables/dormer-at-wing-plans.js";
import { symbolExtent, textBox } from "../src/text-layout.js";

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
const FLOOR = "(0,3000) (10000,3000) (10000,11000) (0,11000)";
const plan = (
  { floor, main, wings }: House,
  upper = "",
  over = FLOOR,
): string => `plan "Attic over a main roof and its wing" {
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
    room id=attic polygon ${over} label "Attic" uses living
    ${upper}
  }
}
`;
/** How high a slope is `u` in from its wall's centreline: its lining where it has one, else its outer plane. */
const at = (s: Slope, u: number): number =>
  s.ceiling === undefined
    ? s.eaves + tan(s.pitch) * (u + 150)
    : Math.min(s.ceiling + tan(s.pitch) * (u - 150), s.flat ?? Infinity);
/** The higher of the roofs over a point of the attic, above its floor. */
const high = ({ floor, main, wings }: House, x: number, y: number): number => {
  const all = [at(main, Math.min(y - 3000, 11000 - y))];
  for (const w of wings) {
    const [a, b] = w.x;
    // The outer planes go on between the wing's outer wall faces, the linings between its wall centrelines.
    const beyond = w.ceiling === undefined ? 150 : 0;
    if (x < a - beyond || x > b + beyond || y > 7000 !== (w.south === true)) continue;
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
  "a wing's lining at a main roof with none": { ...SUNBOX, wings: [{ ...W, ceiling: 2600 }] },
  "a wing's lining with a collar at a main roof with none": {
    ...SUNBOX,
    wings: [{ ...W, ceiling: 2700, flat: 3700 }],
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

suite("a wing's lining under this floor, at a main roof with none", () => {
  it("is not read: the outer planes of both are", () => {
    const low = { ...SUNBOX, wings: [{ ...W, ceiling: 2000, flat: 2500 }] };
    expect(attic(plan(low))).toEqual(attic(plan(SUNBOX)));
  });
});

/** The attic's floor on over the wing `x` too. */
const across = ([a, b]: readonly [number, number]): string => {
  const ring = [
    [a, -2000],
    [b, -2000],
    [b, 3000],
    [10000, 3000],
    [10000, 11000],
    [0, 11000],
    [0, 3000],
    [a, 3000],
  ];
  return ring
    .filter(([x, y], i) => ring.findIndex(([u, v]) => u === x && v === y) === i)
    .map((p) => `(${p.join(",")})`)
    .join(" ");
};

suite("one room over the main house and the wing", () => {
  const LINED: House = {
    floor: 2600,
    main: { pitch: 45, eaves: 4000, ceiling: 3900 },
    wings: [{ x: [3000, 8000], pitch: 20, eaves: 4000, ceiling: 3400 }],
  };
  /** The wing's plane is 1000 over the floor all along the shared wall, and the main one 850. */
  const LEVEL: House = {
    floor: 2600,
    main: { pitch: 45, eaves: 3300 },
    wings: [{ x: [3000, 8000], pitch: 10, mono: true, eaves: 3600 - tan(10) * 5150 }],
  };

  it("has the bands, the floor and the lines worked out by hand", () => {
    const room = attic(plan(LINED, "", across([3000, 8000])));
    // The main lining is 1150 over the floor at the shared wall and 2000 850 in from each eaves wall. The wing's is 745
    // there, 800 at its inner faces, and 1000 at 200 / tan 20° in from those.
    const u = 150 + 200 / tan(20);
    const [from2, under1] = [10 * (8 - 1.7), (2 * u * 5000) / 1e6];
    expect(from2 + under1).toBeCloseTo(63 + 6.995, 3);
    expect(room).toMatchObject({
      floor_m2: 105,
      bands: { from_2_m2: 63, from_1_to_2_m2: 35.01, under_1_m2: 6.99 },
    });
    expect([room.uncovered_m2, room.no_headroom_m2]).toEqual([undefined, undefined]);
    const lines = room.lines!.map(({ threshold_mm: t, from: a, to: b }) => [t, a.x, a.y, b.x, b.y]);
    // Along the shared wall the ceiling steps from under 1 m to 1150 on either side of the wing's own lines.
    expect(lines).toEqual([
      [1000, 3000, 3000, 3699.5, 3000],
      [1000, 3699.5, -2000, 3699.5, 3000],
      [1000, 7300.5, 3000, 8000, 3000],
      [1000, 7300.5, -2000, 7300.5, 3000],
      [2000, 0, 3850, 10000, 3850],
      [2000, 0, 10150, 10000, 10150],
    ]);
  });

  /** By its sides the wing's lining is under the floor at the shared wall, where the main one is 1150 over it: it is no wing that runs in. */
  const SUNK: House = {
    floor: 2600,
    main: { pitch: 45, eaves: 4000, ceiling: 3900 },
    wings: [{ x: [3000, 8000], pitch: 45, eaves: 2600, ceiling: 2000 }],
  };

  it("has the 0 and 1 m lines on the shared wall where the wing's side is under the floor", () => {
    const on = (house: House) =>
      attic(plan(house, "", across([3000, 8000]))).lines!.flatMap(({ threshold_mm: t, from: a, to: b }) =>
        a.y === 3000 && b.y === 3000 ? [[t, a.x, b.x]] : [],
      );
    // The wing's lining meets the floor 600 in from its inner faces, and is 1000 over it 1600 in.
    const want = [
      [0, 3000, 3750],
      [0, 7250, 8000],
      [1000, 3000, 3750],
      [1000, 3750, 4750],
      [1000, 6250, 7250],
      [1000, 7250, 8000],
    ];
    expect(on(SUNK)).toEqual(want);
    const high = { ...SUNK, wings: [{ ...SUNK.wings[0]!, pitch: 60 }] };
    expect(joinedIn(plan(high)).some((j) => j.joined)).toBe(false);
    const lines = on(high);
    expect(lines.filter(([t]) => t === 0)).toEqual([
      [0, 3000, 3496.41],
      [0, 7503.59, 8000],
    ]);
    expect(lines).toContainEqual([1000, 3000, 3496.41]);
  });

  it.each(TURNS)(
    "has the 0 m line once where the main roof meets the floor on the wall's centreline: %s",
    (_n, turn) => {
      // The main plane is 1500 + 150 · tan 45° = 1650 there, the floor. The wing's meets it (150 / tan 20° - 150) in.
      const house: House = { floor: 1650, main: SUNBOX.main, wings: [{ ...W, pitch: 20, eaves: 1500 }] };
      const src = turnedPlan(plan(house, "", across([3000, 8000])), turn);
      const inwards = 150 / tan(20) - 150;
      const want = [
        [3000, 3000 + inwards, 3000 + inwards],
        [8000 - inwards, 8000, 2000 + inwards],
      ];
      const zero = attic(src).lines!.filter((l) => l.threshold_mm === 0);
      const drawn = compile(src, { overlays: ["headroom"], noCache: true })
        .pages!.find((p) => p.level === 2)!
        .scene.nodes.flatMap((n) =>
          n.layerName === HEADROOM_LAYER && n.prim.t === "line" ? [{ from: n.prim.a, to: n.prim.b }] : [],
        );
      for (const lines of [zero, drawn])
        for (const [a, b, length] of want) {
          const [x, y] = turn((a! + b!) / 2, 3000);
          const on = lines.filter(
            ({ from: p, to: q }) =>
              Math.min(p.x, q.x) <= x + 0.1 &&
              x - 0.1 <= Math.max(p.x, q.x) &&
              Math.min(p.y, q.y) <= y + 0.1 &&
              y - 0.1 <= Math.max(p.y, q.y),
          );
          expect(on.length, `${x},${y}`).toBe(1);
          // The main roof's own, on from the end of its wall, 3000 or 2000 beyond the wing.
          expect(Math.hypot(on[0]!.to.x - on[0]!.from.x, on[0]!.to.y - on[0]!.from.y)).toBeCloseTo(length!, 1);
        }
    },
  );

  const over: [string, House][] = [
    ["the reviewed one", LINED],
    ["a wing exactly 1000 high all along the wall", LEVEL],
    ...Object.entries(HOUSES).filter(([, h]) => h.wings.length === 1),
  ];
  it("the wing runs in on each of these, so its seam on the shared wall is the one read", () => {
    for (const [name, house] of over)
      expect(
        joinedIn(plan(house, "", across(house.wings[0]!.x))).some((j) => j.joined !== undefined),
        name,
      ).toBe(true);
  });

  suite.each([
    ...over,
    ["a wing whose sides are under the floor", SUNK] as [string, House],
    [
      "and one with no lining, beside a main roof with none",
      { ...SUNK, main: { pitch: 45, eaves: 3000 }, wings: [{ ...W, eaves: 2000 }] },
    ] as [string, House],
  ])("%s", (_, house) => {
    const w = house.wings[0]!;
    const src = plan(house, "", across(w.x));
    const roofs = joinedIn(src).some((j) => j.joined) ? house : { ...house, wings: [] };
    it.each(TURNS)("a line runs along the shared wall just where the heights beside it need one: %s", (_name, turn) => {
      const room = attic(turnedPlan(src, turn));
      const whole = 80 + (5 * (w.x[1] - w.x[0])) / 1000;
      expect(room.floor_m2! + (room.no_headroom_m2 ?? 0) + (room.uncovered_m2 ?? 0)).toBeCloseTo(whole, 1);
      const wingAt = (x: number, y: number): number =>
        at(w, w.mono ? y + 2000 : Math.min(x - w.x[0], w.x[1] - x)) - house.floor;
      for (let x = w.x[0] + 7.31; x < w.x[1]; x += 41) {
        const [main, wing] = [high(roofs, x, 3000.5), wingAt(x, 2999.5)];
        const [px, py] = turn(x, 3000);
        for (const t of [0, 1000, 2000]) {
          const on = room.lines!.filter(({ threshold_mm, from: a, to: b }) => {
            const [dx, dy] = [b.x - a.x, b.y - a.y];
            const along = (px - a.x) * dx + (py - a.y) * dy;
            const off = Math.abs((px - a.x) * dy - (py - a.y) * dx) / Math.hypot(dx, dy);
            return threshold_mm === t && off < 0.01 && along > 0 && along < dx * dx + dy * dy;
          });
          expect(on.length, `${t} at x ${x}: ${main} and ${wing}`).toBe(
            (t ? main >= t === wing >= t : main > 0 === wing > 0) ? 0 : 1,
          );
        }
      }
    });
  });
});

suite("the headroom overlay over an attic with a wing run in", () => {
  /** The strokes on the attic's page for its headroom lines. */
  const drawn = (src: string) =>
    compile(src, { overlays: ["headroom"], noCache: true })
      .pages!.find((p) => p.level === 2)!
      .scene.nodes.flatMap((n) =>
        n.layerName === HEADROOM_LAYER && n.prim.t === "line" ? [[n.prim.a, n.prim.b]] : [],
      );
  const ends = (ls: readonly (readonly { x: number; y: number }[])[]) =>
    ls
      .map((l) =>
        l
          .map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`)
          .sort()
          .join(" "),
      )
      .sort();
  const facts0 = (src: string, least: number) =>
    ends(attic(src).lines!.flatMap((l) => (l.threshold_mm <= least ? [[l.from, l.to]] : [])));

  it("draws every line of the fact where both are lined, and the 0 m lines alone where not", () => {
    for (const name of ["linings", "a mono-pitch wing's lining"]) {
      const src = plan(HOUSES[name]!);
      expect(facts0(src, 2000).length).toBeGreaterThan(5);
      expect(ends(drawn(src)), name).toEqual(facts0(src, 2000));
    }
    const bare = plan(SUNBOX);
    expect(facts0(bare, 0)).toHaveLength(5);
    expect(ends(drawn(bare))).toEqual(facts0(bare, 0));
  });
});

suite("the ridges of an attic with a wing run in", () => {
  /** The ridges on a storey's page, their ends in order. */
  const ridges = (src: string, level: number): number[][] =>
    compile(src, { overlays: ["headroom"], noCache: true })
      .pages!.find((p) => p.level === level)!
      .scene.nodes.flatMap((n) =>
        n.overlay && n.layerName !== HEADROOM_LAYER && n.prim.t === "line"
          ? [[n.prim.a.x, n.prim.a.y, n.prim.b.x, n.prim.b.y]]
          : [],
      );

  /** The boxes of the texts on the page without the overlay, so a gap cannot pass by moving a text. */
  const texts = (src: string, level: number) =>
    compile(src, { noCache: true })
      .pages!.find((p) => p.level === level)!
      .scene.nodes.flatMap(({ prim }) => (prim.t === "text" ? [textBox(prim, symbolExtent(prim).w).box] : []));
  /** `ridge` as drawn: broken at each text that stands across it, with no piece shorter than a dash between two texts. */
  const broken = (src: string, level: number, ridge: number[]): number[][] => {
    const [ax, ay, bx, by] = ridge as [number, number, number, number];
    const flat = ay === by;
    const met = texts(src, level)
      .filter((b) =>
        flat
          ? b.minY < ay && b.maxY > ay && b.maxX > Math.min(ax, bx) && b.minX < Math.max(ax, bx)
          : b.minX < ax && b.maxX > ax && b.maxY > Math.min(ay, by) && b.minY < Math.max(ay, by),
      )
      .map((b) => (flat ? [b.minX, b.maxX] : [b.minY, b.maxY]))
      .sort((p, q) => p[0]! - q[0]!);
    const at = [flat ? ax : ay, ...met.flat(), flat ? bx : by] as number[];
    const [dash] = compile(src, { noCache: true })
      .pages!.flatMap((p) => p.scene.nodes)
      .find((n) => n.layerName === "A-ROOF")!.paint.dash!;
    return at.flatMap((u, i) => {
      const v = at[i + 1]!;
      if (i % 2 || (i > 0 && i < at.length - 2 && v - u < dash!)) return [];
      // A turned zero is -0, which no drawing holds.
      return [(flat ? [u, ay, v, ay] : [ax, u, ax, v]).map((c) => c + 0)];
    });
  };

  it("the wing's goes on from the shared wall to where its own storey ends it", () => {
    const src = plan(SUNBOX);
    // Its ridge is 2650 over the attic's floor, and the main plane that high at y 6600.
    expect(ridges(src, 1)).toContainEqual([5500, -1850, 5500, 6600]);
    const main = broken(src, 2, [0, 7000, 10000, 7000]);
    expect(main).toHaveLength(2);
    expect(ridges(src, 2)).toEqual([...main, [5500, 3000, 5500, 6600]]);
    // Over a room that goes on under the wing it is one line, and it stops with the room.
    const under = plan(SUNBOX, "", across([3000, 8000]));
    const wing = ridges(under, 2).filter(([ax, , bx]) => ax === 5500 && bx === 5500);
    expect(wing).toEqual(broken(under, 2, [5500, -2000, 5500, 6600]));
    expect(wing).toHaveLength(2);
    expect(ridges(plan(SUNBOX, "", "(0,3000) (10000,3000) (10000,5000) (0,5000)"), 2)).toEqual([
      [5500, 3000, 5500, 5000],
    ]);
    const left = plan(SUNBOX, "", "(0,3000) (5000,3000) (5000,11000) (0,11000)");
    expect(ridges(left, 2)).toEqual(broken(left, 2, [0, 7000, 5000, 7000]));
  });

  it.each(TURNS)("the same after a turn: %s", (_name, turn) => {
    const src = turnedPlan(plan(SUNBOX), turn);
    const got = ridges(src, 2);
    const line = (a: readonly [number, number], b: readonly [number, number]) =>
      [turn(...a), turn(...b)].sort(([a, b], [c, d]) => a - c || b - d).flat();
    // The two ridges and no third, each in as many pieces as the upright texts leave of it.
    const main = broken(src, 2, line([0, 7000], [10000, 7000]));
    const wing = broken(src, 2, line([5500, 3000], [5500, 6600]));
    expect(wing).toHaveLength(1);
    expect(got).toHaveLength(main.length + 1);
    for (const piece of [...main, ...wing]) expect(got).toContainEqual(piece);
  });

  it("with no wing they stand in the order the rooms first name their roofs, one a room does not reach included", () => {
    const house = (id: string, x: number): string =>
      `wall id=${id} exterior thickness 300 { (${x},0) (${x + 8000},0) (${x + 8000},8000) (${x},8000) close }
    roof overhang 400 wall ${id} ridge x pitch 45 eaves 1500`;
    const src = `plan "Two houses" {
  units mm
  level 1 "Upper floor" height 2600 {
    ${house("a", 0)}
    ${house("b", 20000)}
  }
  level 2 "Attic" height 6000 {
    room id=r1 at (1000,1500) size 2000x2000
    room id=r2 at (21000,3000) size 2000x2000
    room id=r3 at (4000,3000) size 2000x2000
  }
}
`;
    expect(ridges(src, 2)).toEqual([
      ...broken(src, 2, [4000, 4000, 6000, 4000]),
      ...broken(src, 2, [21000, 4000, 23000, 4000]),
    ]);
  });

  it("a mono-pitch has none, and one that does not run in is not drawn there", () => {
    for (const house of [HOUSES["a mono-pitch wing over the floor"]!, { ...SUNBOX, wings: [{ ...W, eaves: 1400 }] }]) {
      const src = plan(house);
      expect(ridges(src, 2)).toEqual(broken(src, 2, [0, 7000, 10000, 7000]));
    }
  });
});

suite("the floor lint calls past the roof", () => {
  const roofs = (src: string) => {
    const irs = resolvePlan(src).levels.map((l) => l.ir);
    const read = withStepMeter(0, () =>
      withWings(carrier(irs)(1)!).flatMap((l) => l.flatMap((s) => (s.carried ? [s.carried] : []))),
    );
    if (!("value" in read)) throw new Error("the step budget ran out");
    return read.value;
  };
  const inBox = ([x0, y0, x1, y1]: readonly number[], x: number, y: number): boolean =>
    x > x0! && x < x1! && y > y0! && y < y1!;

  suite.each(Object.entries(HOUSES))("%s", (_, house) => {
    it.each(TURNS)(
      "is all of it where no roof is over the floor, and no more; each line parts the two: %s",
      (_n, turn) => {
        const all = roofs(turnedPlan(plan(house), turn));
        const main = all.find((c) => c.lines.some((l) => l.winged)) ?? all.find((c) => c.above);
        expect(main).toBeDefined();
        for (let x = 57.31; x < 10000; x += 211)
          for (let y = 3041.73; y < 11000; y += 173) {
            const [px, py] = turn(x, y);
            expect(
              main!.strips.some((b) => inBox(b, px, py)),
              `${x},${y}`,
            ).toBe(high(house, x, y) <= 0);
          }
        const back = TURNS.find(([, t]) => t(...turn(3, 7)).join() === "3,7")![1];
        for (const { axis, at: c, up, runs } of main!.lines)
          for (const [u, v] of runs)
            for (const w of [u + 0.5, (u + v) / 2, v - 0.5]) {
              const over = (d: number): number =>
                high(house, ...back(...((axis === "y" ? [w, c + d] : [c + d, w]) as [number, number])));
              const edge = back(...((axis === "y" ? [w, c - up * 0.5] : [c - up * 0.5, w]) as [number, number]));
              expect(over(up * 0.5), `${axis} ${c}`).toBeGreaterThan(0);
              // A line on the ring's own edge has nothing past it.
              if (edge[0] > 0 && edge[0] < 10000 && edge[1] > 3000 && edge[1] < 11000)
                expect(over(-up * 0.5), `${axis} ${c}`).toBeLessThanOrEqual(0);
            }
      },
    );

    it("a room is told of just where it has some of that floor", () => {
      // Rooms of 1.4 × 0.9 m over the whole attic; one with less than 3 mm of it is left to the tolerance.
      const codes = (ring: string) => lint(plan(house, "", ring)).filter((d) => d.code === "W_ROOM_PAST_ROOF");
      for (let x = 130; x + 1400 < 10000; x += 1610)
        for (const y of [3040, 3420, 9650]) {
          const ring = [
            [x, y],
            [x + 1400, y],
            [x + 1400, y + 900],
            [x, y + 900],
          ];
          let [below, near] = [false, false];
          for (let i = 0; i <= 140; i++)
            for (let j = 0; j <= 90; j++) {
              const h = high(house, x + 10 * i, y + 10 * j);
              if (h < -10) below = true;
              else if (h <= 0) near = true;
            }
          if (near && !below) continue;
          expect(codes(ring.map((p) => `(${p.join(",")})`).join(" ")).length, `${x},${y}`).toBe(below ? 1 : 0);
        }
    }, 30_000);
  });

  const past = (src: string) => lint(src).filter((d) => d.code === "W_ROOM_PAST_ROOF");
  /** Its lining-less planes are 0 over the floor on y 3950 (and y 10050), and on x 3450 and x 7550. */
  const LOW = plan(HOUSES["a wing whose eaves are under the floor"]!);
  const ringed = (house: string, ring: string): string => plan(HOUSES[house]!, "", ring);

  it("names the wing's lines with the main one, and a room cut back to them is not told of again", () => {
    const [d] = past(LOW);
    expect(d!.message).toContain(
      "on the lines y 3950 (x 0 to 3450 and 7550 to 10000), y 10050 (x 0 to 10000), x 3450 (y 3000 to 3950) and x 7550 (y 3000 to 3950)",
    );
    expect(d!.hints![0]).toBe(
      "End the room at y 3950, y 10050, x 3450 and x 7550, the first whole millimetre under the roof, each along the stretch given for it, as a wing's roof runs into this one.",
    );
    const cut = (by: number) =>
      `(0,3950) (${3450 - by},3950) (${3450 - by},3000) (7550,3000) (7550,3950) (10000,3950) (10000,10050) (0,10050)`;
    expect(past(ringed("a wing whose eaves are under the floor", cut(0)))).toEqual([]);
    expect(past(ringed("a wing whose eaves are under the floor", cut(1)))).toEqual([]);
    expect(past(ringed("a wing whose eaves are under the floor", cut(2)))).toHaveLength(1);
  });

  it("names the wing's line alone for a room that never reaches the main one, and moves its edge there", () => {
    // The attic's floor is 2100 up the main plane: its line is on y 4950, and the wing's 800 in from its outer faces.
    const deep: House = { floor: 3600, main: SUNBOX.main, wings: [{ ...W, eaves: 2800 }] };
    const src = plan(deep, "", "(3000,3000) (7350,3000) (7350,4900) (3000,4900)").replace(
      "uses living",
      "uses storage",
    );
    const [d, ...more] = past(src);
    expect(more).toEqual([]);
    expect(d!.message).toContain("on the line x 3650 (y 3000 to 4950),");
    expect(d!.hints![0]).toContain(
      "End the room at x 3650, the first whole millimetre under the roof, along the stretch given,",
    );
    const edits = d!.fixes![0]!.edits;
    const fixed = [...edits]
      .sort((p, q) => q.span.start - p.span.start)
      .reduce((s, e) => s.slice(0, e.span.start) + e.newText + s.slice(e.span.end), src);
    expect(fixed).toContain("(3650,3000) (7350,3000) (7350,4900) (3650,4900)");
    expect(past(fixed)).toEqual([]);
  });

  /** `src` with the one fix its one finding offers. */
  const fixed = (src: string): string =>
    [...past(src)[0]!.fixes![0]!.edits]
      .sort((p, q) => q.span.start - p.span.start)
      .reduce((s, e) => s.slice(0, e.span.start) + e.newText + s.slice(e.span.end), src);

  it("does not name a line of the wing that the room never reaches", () => {
    // The wing stands from x 3000, its outer face 2850: a room up to x 2000 meets the main roof's line alone.
    const src = ringed("a mono-pitch wing that crosses it", "(0,3000) (2000,3000) (2000,9000) (0,9000)");
    const [d, ...more] = past(src);
    expect(more).toEqual([]);
    expect(d!.message).toMatch(/on the line y 3950 \(x [^)]*\),/);
    expect(d!.hints![0]).toMatch(/^End the room at y 3950, /);
    expect(fixed(src)).toContain("(0,3950) (2000,3950) (2000,9000) (0,9000)");
    expect(past(fixed(src))).toEqual([]);
  });

  it("lets a room go 1 mm past the wing's line, and names no line on the far side of the gap between two wings", () => {
    // The first wing's plane is on the floor at its outer face, x 4150; the second's line is x 6250.
    const to = (x: number) =>
      past(ringed("three roofs, both wings on one side", `(1000,3000) (${x},3000) (${x},3900) (1000,3900)`));
    expect(to(4150)).toEqual([]);
    expect(to(4151)).toEqual([]);
    const [d, ...more] = to(4152);
    expect(more).toEqual([]);
    expect(d!.message).toMatch(/on the line x 4150 \(y [^)]*\),/);
  });

  it("does not name a wing's line the room goes less than 1 mm over, on the headroom's side either", () => {
    // The wing's plane meets the floor 600 / tan 40° = 715.05 in from its outer face, x 2850: on x 3565.05.
    const house = (x: number) =>
      plan({ ...SUNBOX, wings: [{ ...W, pitch: 40, eaves: 2000 }] }, "", `(0,3000) (${x},3000) (${x},7000) (0,7000)`);
    const [d, ...more] = past(house(3566));
    expect(more).toEqual([]);
    expect(d!.message).toMatch(/on the line y 3950 \(x [^)]*\),/);
    expect(d!.hints![0]).toMatch(/^End the room at y 3950, /);
    // 1.95 mm over it is over it.
    expect(past(house(3567))[0]!.message).toContain("x 3565.05 (y 3000 to 3950)");
  });

  it("names one edge and offers one cut where a dormer splits the strip opposite it", () => {
    // The dormer rises to floor level partway along the wing's x 5450 line.
    // The floor to remove is wholly in the two adjoining strips.
    const house: House = { ...SUNBOX, wings: [{ ...W, x: [5000, 9000], eaves: 2000 }] };
    const src = plan(house, "", "(3000,3000) (7800,3000) (7800,3900) (3000,3900)")
      .replace("uses living", "uses storage")
      .replace("eaves 1500", "eaves 1500 dormer up 500 2500 eaves 2550 pitch 5");
    for (const [, turn] of TURNS) {
      const turned = turnDormers(turnedPlan(src, turn), turn);
      const [d] = past(turned);
      expect(d!.message).toContain("on the line ");
      expect(d!.fixes).toHaveLength(1);
      expect(past(fixed(turned))).toEqual([]);
    }
    expect(past(src)[0]!.message).toContain("on the line x 5450 (y 3000 to 3950)");
    expect(fixed(src)).toContain("(5450,3000) (7800,3000) (7800,3900) (5450,3900)");
    // The edge would remove floor under the dormer too.
    const wider = src.replaceAll("(3000,3000) (7800", "(2000,3000) (7800").replace("(3000,3900)", "(2000,3900)");
    expect(past(wider)[0]!.fixes).toBeUndefined();
  });

  it("keeps the wing's own house out of the dormer advice", () => {
    const house: House = { ...SUNBOX, wings: [{ ...W, x: [5000, 9000], eaves: 2000 }] };
    const source = (room: string) =>
      plan(house, "", room).replace("eaves 1500", "eaves 1500 dormer up 500 2500 eaves 3500 pitch 5");
    const src = source("(300,3000) (5000,3000) (5000,2500) (5600,2500) (5600,3900) (300,3900)");
    const [d] = past(src);
    expect(d!.message).toContain("x 5450");
    expect(d!.hints![0]).toMatch(/end the room at x 500 and x 2500\.$/);
    expect(past(source("(500,3000) (2500,3000) (2500,3900) (500,3900)"))).toEqual([]);
  });

  it("a room mostly under a dormer is told to end at the dormer's sides, beside a wing as without one", () => {
    // The main line is y 3950. The dormer gives 2000 × 900 of the room headroom, and the wing 150 × 900 from x 5450.
    const room = "(300,3000) (5600,3000) (5600,3900) (300,3900)";
    const house = (wings: Wing[]) =>
      plan({ ...SUNBOX, wings }, "", room).replace("eaves 1500", "eaves 1500 dormer up 500 2500 eaves 3500 pitch 5");
    const want = /is under a dormer of that roof, x 500 to 2500: end the room at x 500 and x 2500\.$/;
    expect(past(house([]))[0]!.hints![0]).toMatch(want);
    const [d] = past(house([{ ...W, x: [5000, 9000], eaves: 2000 }]));
    expect(d!.message).toContain("x 5450");
    expect(d!.hints![0]).toMatch(want);
  });

  it("asks no room for the floor beside the wing that has no headroom, and does for what the wing covers", () => {
    // 1498 in from the wing's centrelines its plane meets the floor: on either side 1.6 m of the wing's width has none.
    const inside = (a: number, b: number) =>
      plan(
        HOUSES["a flatter, lower wing"]!,
        "wall id=gx exterior thickness 300 { (0,3000) (10000,3000) (10000,11000) (0,11000) close }",
        `(0,3950) (${a},3950) (${a},3000) (${b},3000) (${b},3950) (10000,3950) (10000,10050) (0,10050)`,
      );
    const unassigned = (src: string) => lint(src).filter((d) => d.code === "W_FLOOR_UNASSIGNED");
    expect(high(HOUSES["a flatter, lower wing"]!, 4499, 3100)).toBeGreaterThan(0);
    expect(high(HOUSES["a flatter, lower wing"]!, 4498, 3100)).toBeLessThan(0);
    expect(unassigned(inside(4499, 6501))).toEqual([]);
    expect(past(inside(4499, 6501))).toEqual([]);
    expect(unassigned(inside(6500, 6501))).toHaveLength(1);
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

  it("under the wing's lining, though the main roof has none: 300 lower than its outer plane", () => {
    const src = stair(5050, 3300).replace("eaves 2600", "eaves 2600 ceiling 2600");
    // The lining is 2600 at the inner face, 300 in from the outer one: 1900 beside the ridge.
    expect(under(src)).toEqual({ roof_level: 1, unlined: true, head_at_most_mm: 1900, flight_at_most_mm: 1900 });
    // The hint takes the roof's build-up off the main roof's height alone.
    const last = (s: string) => codes(s)[0]!.hints!.at(-1)!;
    expect(last(src)).toContain(
      "Where a wing's roof with a lining runs into it, the height is to that finished lining",
    );
    expect(last(stair(3200, 3300))).not.toContain("wing");
  });

  it("does not say the roof is nowhere high enough where only the wing's part of it is", () => {
    const house: House = {
      floor: 2600,
      main: { pitch: 30, eaves: 2700 },
      wings: [{ x: [2000, 8000], pitch: 20, eaves: 2700, mono: true }],
    };
    const drawn = "stair id=s at (300,3300) size 900x2500 dir";
    const src = plan(house, `${drawn} down`)
      .replace("main ridge x", "main rise down")
      .replace("    roof overhang 400 wall main", `    ${drawn} up\n    roof overhang 400 wall main`);
    // Both rise away from the wing. At the far wall's centreline, y 11000, the main plane is 8150 in from its outer face
    // and the wing's 13150: the wing's is still higher, and the two meet over the overhang.
    expect([8150 * tan(30), 13150 * tan(20)].map((z) => Math.round(100 + z))).toEqual([4805, 4886]);
    const low = (limit: number) =>
      lint(src, { ruleset: { stairHeadroomMm: limit } }).find((x) => x.code === "W_STAIR_HEADROOM_LOW")!;
    expect(low(4850).message).not.toContain("everywhere inside the wall centrelines");
    expect(low(4850).hints![0]).not.toContain("no place inside the wall centrelines is high enough");
    // Past the wing's height too, no place is.
    expect(low(4900).message).toContain(
      "everywhere inside the wall centrelines, at most 4886.21 mm at its highest there",
    );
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

  /** `n` rooms, each from its own wing on under the main roof (RM9.485). */
  const comb = (n: number): string =>
    row(n)
      .replaceAll("eaves 2500", "eaves 2900")
      .replace(
        /room id=attic .*(?= \}\n)/,
        Array.from({ length: n }, (_, i) => `room id=r${i} at (${500 + 1500 * i},0) size 1000x7000 uses living`).join(
          "\n    ",
        ),
      );

  it("reads a room under two roofs along the line they share, not every side of both", { timeout: 30_000 }, () => {
    const [few, many] = [4, 96].map((n) => facts(comb(n), { facts: ["headroom"] }).levels![1]!.headroom!.rooms);
    // The same room over and over: every one has the first one's floor and as many lines.
    expect(few![0]!.lines!.length).toBeGreaterThan(0);
    expect(many).toHaveLength(96);
    for (const r of many!) {
      expect(r.omitted).toBeUndefined();
      expect([r.bands, r.lines!.length]).toEqual([few![0]!.bands, few![0]!.lines!.length]);
    }
  });

  it("gives up a row of wings before spending the whole storey on it", { timeout: 30_000 }, () => {
    const plan = { left: 2 * MAX_EVAL_STEPS };
    const roofs = roofsAbove(resolvePlan(row(400)).levels, plan)(1);
    if (!roofs || typeof roofs === "string") throw new Error("missing main roof");
    const before = plan.left;
    const { value, steps } = countAnalysisSteps(() => roofs.floor());
    expect(value.stop).toBe("budget");
    expect(value.layers).toBe(roofs.layers);
    expect(steps).toEqual(before - plan.left);
    expect(steps).toBeLessThan(MAX_EVAL_STEPS);
    expect(countAnalysisSteps(() => roofs.floor()).steps).toBe(0);
  });

  it("past the budget lint reads the main roof's own lines, and says that it did", { timeout: 30_000 }, () => {
    const { diagnostics, coverage } = lintWithCoverage(row(400));
    expect(diagnostics.filter((d) => d.code === "W_ROOM_PAST_ROOF")).toHaveLength(1);
    expect(JSON.stringify(coverage)).toContain("roof-line-budget");
    expect(JSON.stringify(lintWithCoverage(row(16)).coverage)).not.toContain("roof-line-budget");
  });

  it("costs an attic with no wing nothing", () => {
    const alone = plan({ ...SUNBOX, wings: [] });
    expect(joinedIn(alone).map((j) => j.joined)).toEqual([undefined]);
  });
});
