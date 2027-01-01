/**
 * An attic over a roof with wall dormers that rise through its floor (card RM9.463, issue #2067): the attic reads the
 * main roof outside a dormer and the dormer's own roof inside it, where it used to read neither.
 *
 * Every expected height is worked out here from the written dimensions. The storey below is 9000 × 7000 on the
 * centreline of a 300 mm wall, so with `u` the way in from an outer face the main plane is `1720 + tan 40° · u`.
 */

import { describe, expect, it } from "vitest";
import { pointInPolygon } from "../src/geometry/polygon.js";
import { planeOf, zAt } from "../src/geometry/roof-plane.js";
import {
  type CarriedRoof,
  carriedRoofs,
  compile,
  describe as describePlan,
  type HeadroomRoom,
  lint,
  resolvePlan,
} from "../src/index.js";
import { TURNS, turnedPlan } from "./helpers/turned-plan.js";
import { dormerAtWing } from "./tables/dormer-at-wing-plans.js";
import { checkDormerPreflight } from "./helpers/dormer-preflight.js";

checkDormerPreflight();

const tan = (deg: number): number => Math.tan((deg * Math.PI) / 180);
const SHELL = "wall id=shell exterior thickness 300 { (0,0) (9000,0) (9000,7000) (0,7000) close }";
const GABLE = "ridge x pitch 40 eaves 1720";
/** The dormer of the report: its roof meets the main one 2926 mm up. */
const REPORTED = "dormer up 2000 6000 eaves 2800 pitch 5 ceiling 2400";
const ROOM = 'room id=a polygon (0,0) (9000,0) (9000,7000) (0,7000) label "Attic" uses storage';

const storeys = (roof: string, upper = ROOM, height: number | string = 2600): string => `plan "Attic above a dormer" {
  units mm
  level 1 "Upper floor" height ${height} {
    ${SHELL}
    room id=g polygon (0,0) (9000,0) (9000,7000) (0,7000)
    roof overhang 500 ${roof}
  }
  level 2 "Attic" height 1900 {
    ${upper}
  }
}
`;
const carriedOn = (src: string): CarriedRoof => {
  const r = resolvePlan(src);
  expect(r.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  const all = carriedRoofs(r.levels.map((l) => l.ir));
  expect(all).toHaveLength(1);
  return all[0]!;
};
const attic = (src: string): HeadroomRoom =>
  describePlan(src, { facts: ["headroom"] }).levels![1]!.headroom!.rooms.at(-1)!;
/** `lint()`'s findings of one code, on a plan that compiles: one that does not has none. */
const codes = (src: string, code: string) => {
  expect(compile(src).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  return lint(src).filter((d) => d.code === code);
};

describe("the reported plan", () => {
  const upper = `room id=attic at (0,1500) size 9000x4000 label "Attic" uses storage
    wall id=west exterior thickness 300 { (0,1500) (0,5500) }
    wall id=east exterior thickness 300 { (9000,1500) (9000,5500) }`;
  const lined = `${GABLE} ceiling 1500 flat 2400`;

  it("the attic has the clear heights of the house without the dormer", () => {
    const got = attic(storeys(`${lined} ${REPORTED}`, upper));
    expect(got).toMatchObject({
      unlined: true,
      floor_m2: 34.8,
      bands: { from_2_m2: 3.79, from_1_to_2_m2: 20.74, under_1_m2: 10.27 },
    });
    expect(got).toEqual(attic(storeys(lined, upper)));
  });

  it("the overlay no longer says the roof is not carried", () => {
    const said = compile(storeys(`${lined} ${REPORTED}`, upper), { overlays: ["headroom"] }).diagnostics;
    expect(said.map((d) => d.message).join()).not.toContain("dormer");
  });

  it("a point under the dormer, by hand: 2800 + tan 5° · 950 over the storey, less its 2600", () => {
    const c = carriedOn(storeys(`${lined} ${REPORTED}`));
    // 800 in from the centreline is 950 from the outer face; the main roof is 83 mm under the floor there.
    const z = (x: number) =>
      c.surfaces.filter((s) => pointInPolygon(x, 800, s.ring)).map((s) => zAt(planeOf(s as never)!, { x, y: 800 }));
    expect(z(4000)).toHaveLength(1);
    expect(z(4000)[0]).toBeCloseTo(200 + tan(5) * 950, 5);
    expect(z(4000)[0]).toBeCloseTo(283.11, 2);
    expect(1720 + tan(40) * 950 - 2600).toBeCloseTo(-82.86, 2);
    expect(z(1000)).toEqual([]);
  });
});

interface Dormer {
  side: "up" | "down";
  from: number;
  to: number;
  eaves: number;
  pitch: number;
  ceiling?: number;
}
interface Case {
  height: number;
  ceiling?: number;
  flat?: number;
  dormers: Dormer[];
}
const roofOf = ({ ceiling, flat, dormers }: Case): string =>
  [
    GABLE,
    ceiling === undefined ? "" : `ceiling ${ceiling}`,
    flat === undefined ? "" : `flat ${flat}`,
    ...dormers.map(
      (d) =>
        `dormer ${d.side} ${d.from} ${d.to} eaves ${d.eaves} pitch ${d.pitch}${d.ceiling === undefined ? "" : ` ceiling ${d.ceiling}`}`,
    ),
  ].join(" ");
const D = (more: Partial<Dormer> = {}): Dormer => ({
  side: "up",
  from: 2000,
  to: 6000,
  eaves: 2800,
  pitch: 5,
  ...more,
});

const CASES: [string, Case][] = [
  ["above the floor out to the wall", { height: 2600, dormers: [D()] }],
  ["meeting the floor on a line of its own", { height: 2850, dormers: [D()] }],
  ["at the corner", { height: 2850, dormers: [D({ from: 0, to: 3000 })] }],
  ["along the whole eave", { height: 2850, dormers: [D({ from: 0, to: 9000 })] }],
  [
    "two on one side, unlike",
    { height: 2600, dormers: [D({ from: 500, to: 2500 }), D({ from: 4000, to: 7000, eaves: 3200, pitch: 10 })] },
  ],
  [
    "the deeper one written first",
    { height: 2600, dormers: [D({ from: 500, to: 2500, eaves: 3200, pitch: 10 }), D({ from: 4000, to: 7000 })] },
  ],
  ["one on each side", { height: 2600, dormers: [D(), D({ side: "down", from: 1000, to: 3000, eaves: 3000 })] }],
  [
    "one through the floor and one below it",
    { height: 2600, dormers: [D(), D({ from: 7000, to: 8000, eaves: 2000 })] },
  ],
  ["high enough to stand under", { height: 1700, dormers: [D({ eaves: 3800, pitch: 3 })] }],
  ["under linings", { height: 2000, ceiling: 1500, dormers: [D({ ceiling: 2400 })] }],
  [
    "under linings with a collar",
    { height: 2000, ceiling: 1500, flat: 2700, dormers: [D({ pitch: 20, ceiling: 2600 })] },
  ],
  [
    "under linings, the dormer's with a line of its own",
    { height: 2450, ceiling: 1500, dormers: [D({ ceiling: 2400 })] },
  ],
  ["with no lining of its own on a lined roof", { height: 2000, ceiling: 1500, dormers: [D()] }],
  // Its roof meets the main one 1436.9 in from the outer face, and the main lining this floor 1460.9 in from there.
  ["with no lining, ending short of the main lining's line", { height: 2600, ceiling: 1500, dormers: [D()] }],
  [
    "the same beside one with a lining",
    { height: 2600, ceiling: 1500, dormers: [D({ from: 500, to: 2500 }), D({ from: 4000, to: 7000, ceiling: 2700 })] },
  ],
];

/** The surface over the attic floor at a point, by hand; undefined where nothing says what it is. */
function heightAt(c: Case, x: number, y: number): number | undefined {
  const lined = c.ceiling !== undefined;
  const cap = lined ? (c.flat ?? Infinity) : Infinity;
  const at = (side: "up" | "down"): number => (side === "up" ? y : 7000 - y) + 150;
  const u = Math.min(at("up"), at("down"));
  let z = Math.min(lined ? c.ceiling! + tan(40) * (u - 300) : 1720 + tan(40) * u, cap);
  for (const d of c.dormers) {
    if (x < d.from || x > d.to) continue;
    const v = at(d.side);
    const roof = (d.eaves - 1720) / (tan(40) - tan(d.pitch));
    if (v > 3650) continue;
    if (!lined) z = Math.max(z, d.eaves + tan(d.pitch) * v);
    else if (d.ceiling !== undefined) z = Math.max(z, Math.min(d.ceiling + tan(d.pitch) * (v - 300), cap));
    else if (v < roof) return undefined;
  }
  return z - c.height;
}

describe("every point of the attic floor has one reading, the one worked out by hand", () => {
  it.each(CASES)("%s", (_, c) => {
    const src = storeys(roofOf(c), ROOM, c.height);
    const got = carriedOn(src);
    expect(got.unlined).toBe(c.ceiling === undefined);
    const inBox = (x: number, y: number) => (b: readonly number[]) => b[0]! < x && x < b[2]! && b[1]! < y && y < b[3]!;
    for (let x = 57; x < 9000; x += 149)
      for (let y = 31; y < 7000; y += 67) {
        const z = heightAt(c, x, y);
        const over = got.surfaces.filter((s) => pointInPolygon(x, y, s.ring));
        const places = [
          over.length,
          got.strips.filter(inBox(x, y)).length,
          (got.gaps ?? []).filter(inBox(x, y)).length,
        ];
        const want = z === undefined ? [0, 0, 1] : z > 0 ? [1, 0, 0] : [0, 1, 0];
        expect(places, `${x},${y}`).toEqual(want);
        if (z !== undefined && z > 0) expect(zAt(planeOf(over[0] as never)!, { x, y })).toBeCloseTo(z, 4);
      }
    // The bays: floor the dormers give past the main roof's line, by the same hand.
    const bare = { ...c, dormers: [] };
    for (let x = 57; x < 9000; x += 149)
      for (let y = 31; y < 7000; y += 67) {
        const z = heightAt(c, x, y);
        const gained = heightAt(bare, x, y)! <= 0 && (z === undefined || z > 0);
        expect((got.bays ?? []).filter((b) => inBox(x, y)(b.box)).length, `${x},${y}`).toBe(gained ? 1 : 0);
      }

    // The bands of `describe`, against strips 1 mm deep in each column between two dormer sides.
    const xs = [...new Set([0, 9000, ...c.dormers.flatMap((d) => [d.from, d.to])])].sort((a, b) => a - b);
    const sums = { from_2: 0, from_1: 0, under_1: 0, none: 0, unknown: 0 };
    for (const [i, a] of xs.slice(0, -1).entries())
      for (let y = 0.5; y < 7000; y++) {
        const [b, z] = [xs[i + 1]!, heightAt(c, (a + xs[i + 1]!) / 2, y)];
        const k = z === undefined ? "unknown" : z <= 0 ? "none" : z < 1000 ? "under_1" : z < 2000 ? "from_1" : "from_2";
        sums[k] += (b - a) / 1e6;
      }
    const room = attic(src);
    const figures = [
      room.bands!.from_2_m2,
      room.bands!.from_1_to_2_m2,
      room.bands!.under_1_m2,
      room.no_headroom_m2 ?? 0,
      room.uncovered_m2 ?? 0,
    ];
    for (const [i, v] of Object.values(sums).entries()) expect(Math.abs(figures[i]! - v)).toBeLessThan(0.025);
    if (sums.unknown > 0) expect(room.uncovered_reason).toBe("no-lining");

    // Every line parts two bands: of the points 5 mm off its middle, one is at the threshold or over, one under.
    for (const { threshold_mm: t, from, to } of room.lines!) {
      const [x, y] = [(from.x + to.x) / 2, (from.y + to.y) / 2];
      const pair: [number, number][] =
        from.x === to.x
          ? [
              [x - 5, y],
              [x + 5, y],
            ]
          : [
              [x, y - 5],
              [x, y + 5],
            ];
      const zs = pair.map(([p, q]) => (p < 0 || p > 9000 ? undefined : heightAt(c, p, q)));
      expect(
        zs.filter((z) => z !== undefined && z >= t),
        `${t} at ${x},${y}`,
      ).toHaveLength(1);
    }
  });

  it("a dormer's side has a line at each height it passes", () => {
    const [, c] = CASES.find(([name]) => name === "high enough to stand under")!;
    const sides = attic(storeys(roofOf(c), ROOM, c.height)).lines!.filter((l) => l.from.x === 2000 && l.to.x === 2000);
    // The main roof's line under the attic floor would be past the ring here, so only the 1 m and the 2 m lines are.
    expect([...new Set(sides.map((l) => l.threshold_mm))]).toEqual([1000, 2000]);
    const low = attic(storeys(roofOf({ height: 2600, dormers: [D()] }))).lines!.filter((l) => l.from.x === l.to.x);
    // tan 40° · 1048.74 = 880: the main roof meets the floor 898.74 in from the centreline.
    expect(low.map((l) => [l.threshold_mm, l.from.x, l.from.y, l.to.y])).toEqual([
      [0, 2000, 0, 898.74],
      [0, 6000, 0, 898.74],
    ]);
  });
});

describe("a dormer that does not rise through the floor changes nothing", () => {
  const without = (roof: string): string => roof.replace(/ dormer.*/, "");
  /** Where the reported dormer's roof meets the main one, over the storey. */
  const top = 1720 + (tan(40) * 1080) / (tan(40) - tan(5));
  it.each([
    ["below it", 3000],
    ["exactly at it", top.toFixed(9)],
  ])("%s", (_, height) => {
    const roof = `${GABLE} ${REPORTED}`;
    expect(attic(storeys(roof, ROOM, height))).toEqual(attic(storeys(without(roof), ROOM, height)));
    expect(carriedOn(storeys(roof, ROOM, height)).surfaces).toHaveLength(2);
  });
  it("and one a millimetre over it gives that millimetre", () => {
    const c = carriedOn(storeys(`${GABLE} ${REPORTED}`, ROOM, (top - 1).toFixed(6)));
    const own = c.surfaces.filter((s) => s.dormer);
    expect(own).toHaveLength(1);
    expect(Math.max(...own[0]!.z)).toBeCloseTo(1, 4);
  });
});

it("turned and mirrored, the same bands, lines and checks", () => {
  const src = storeys(
    `${GABLE} dormer up 2000 6000 eaves 2800 pitch 5 dormer up 7000 8500 eaves 3300 pitch 10 dormer down 1000 3000 eaves 3000 pitch 7`,
    `room id=p polygon (0,0) (2500,0) (2500,3500) (0,3500) uses storage
    room id=q polygon (2500,0) (9000,0) (9000,3500) (2500,3500) uses storage
    room id=r polygon (0,3500) (9000,3500) (9000,7000) (0,7000) uses storage`,
  );
  const seen = TURNS.map(([, turn]) => {
    const along = (v: number): number => {
      const [x, y] = turn(v, 0);
      return (turn(1, 0)[0] === 0 ? y : x) + 0;
    };
    const turned = turnedPlan(src, turn).replace(/dormer (\w+) (\d+) (\d+)/g, (_, side, from, to) => {
      const [a, b] = [along(Number(from)), along(Number(to))].sort((m, n) => m - n);
      return `dormer ${side} ${a} (${b})`;
    });
    return {
      rooms: describePlan(turned, { facts: ["headroom"] }).levels![1]!.headroom!.rooms.map((r) => ({
        ...r,
        lines: r
          .lines!.map((l) => `${l.threshold_mm} ${Math.hypot(l.to.x - l.from.x, l.to.y - l.from.y).toFixed(1)}`)
          .sort(),
      })),
      lint: lint(turned)
        .map((d) => d.code)
        .sort(),
    };
  });
  for (const s of seen) expect(s).toEqual(seen[0]);
  expect(seen[0]!.rooms.every((r) => r.omitted === undefined)).toBe(true);
});

describe("the checks that read the line", () => {
  it("a room past it is told where, and ending it there clears the warning", () => {
    const roof = `${GABLE} dormer up 2000 6000 eaves 2800 pitch 5`;
    const [d, ...more] = codes(storeys(roof), "W_ROOM_PAST_ROOF");
    expect(more).toEqual([]);
    expect(d!.message).toContain("y 898.74 (x 0 to 2000 and 6000 to 9000) and y 6101.26 (x 0 to 9000)");
    expect(d!.hints!.join(" ")).toContain("a dormer of this roof breaks the line");
    expect(d!.hints!.join(" ")).not.toContain("another roof");
    // The edge moves on two stretches and not between them: no one edit does that.
    expect(d!.fixes).toBeUndefined();
    const ended =
      "room id=a polygon (0,899) (2000,899) (2000,0) (6000,0) (6000,899) (9000,899) (9000,6101) (0,6101) uses storage";
    expect(codes(storeys(roof, ended), "W_ROOM_PAST_ROOF")).toEqual([]);
    // 5 mm wider than the dormer, it is past the main roof's line there.
    expect(codes(storeys(roof, ended.replaceAll("2000,", "1995,")), "W_ROOM_PAST_ROOF")).toHaveLength(1);
  });

  it("a room beside the dormer keeps its fix, and it clears the warning", () => {
    const roof = `${GABLE} dormer up 2000 6000 eaves 2800 pitch 5`;
    const src = storeys(roof, 'room id=b at (0,0) size 2000x3000 label "B" uses storage');
    const [d] = codes(src, "W_ROOM_PAST_ROOF");
    const edits = [...d!.fixes![0]!.edits].sort((p, q) => q.span.start - p.span.start);
    const fixed = edits.reduce((s, e) => s.slice(0, e.span.start) + e.newText + s.slice(e.span.end), src);
    expect(fixed).toContain("(0,899) size 2000x2101");
    expect(codes(fixed, "W_ROOM_PAST_ROOF")).toEqual([]);
  });

  const walls = `wall id=ring exterior thickness 300 { (0,0) (9000,0) (9000,7000) (0,7000) close }
    room id=a at (0,1376) size 9000x4248 label "Attic" uses storage
    door id=d on ring at 14000 width 900 head 1800`;
  it("floor under a dormer too low to stand under is no floor to give a room, a high one's is", () => {
    // The main roof meets this floor 1375 in. Over that line the first dormer is 233 mm high, the second 1333.
    expect(
      codes(storeys(`${GABLE} dormer up 2000 6000 eaves 3100 pitch 5`, walls, 3000), "W_FLOOR_UNASSIGNED"),
    ).toEqual([]);
    expect(
      codes(storeys(`${GABLE} dormer up 2000 6000 eaves 4200 pitch 5`, walls, 3000), "W_FLOOR_UNASSIGNED"),
    ).toHaveLength(1);
  });

  it("two bent gables are closed by the main roof and the dormer between them, and not without a roof", () => {
    const bent = `wall exterior thickness 300 height 2600 { (3000,899) (0,899) (0,6101) (3000,6101) }
    wall exterior thickness 300 height 2600 { (8000,899) (9000,899) (9000,6101) (8000,6101) }
    room id=a at (0,899) size 9000x5202 label "Attic" uses storage`;
    const open = (roof: string) => codes(storeys(roof, bent), "W_EXTERIOR_RING_OPEN").length;
    expect(open(GABLE)).toBe(0);
    expect(open(`${GABLE} dormer up 4000 6000 eaves 2800 pitch 5`)).toBe(0);
    // The walls end at x 3000 and 8000: within the dormer's sides at one end, at both, and on them.
    for (const [from, to] of [
      [0, 6000],
      [1000, 8500],
      [0, 9000],
      [3000, 8000],
      [5000, 9000],
      [0, 2000],
    ])
      expect(open(`${GABLE} dormer up ${from} ${to} eaves 2800 pitch 5`), `${from} ${to}`).toBe(0);
    // With `eaves 100` the roof meets this floor 2500 / tan 40° = 2979 in, at y 2829: the room's floor from its edge at
    // y 899 to there is under nothing, dormer or not but between x 4000 and 6000. So both walls stay open, 2 findings,
    // as with no roof at all.
    expect(open("ridge x pitch 40 eaves 100")).toBe(2);
    expect(open("ridge x pitch 40 eaves 100 dormer up 4000 6000 eaves 2800 pitch 5")).toBe(2);
    expect(codes(storeys(GABLE, bent).replace(/roof overhang.*/, ""), "W_EXTERIOR_RING_OPEN")).toHaveLength(2);
  });
});

describe("a dormer with no lining on a lined roof", () => {
  /** The review's plan: a main roof with a dormer over x 1000 to 4000 and, from x 4850 on, a wing against its eaves. */
  const winged = (dormer: string, height = 2600): string => `plan "Wing" {
  units mm
  level 1 "Upper" height ${height} {
    wall id=main exterior thickness 300 { (0,4000) (9000,4000) (9000,11000) (0,11000) close }
    wall id=wing exterior thickness 300 { (5000,0) (9000,0) (9000,4000) (5000,4000) close }
    room id=g at (0,4000) size 9000x7000
    roof overhang 200 wall wing ridge y pitch 22 eaves 2800
    roof overhang 400 wall main ridge x pitch 40 eaves 1720 ceiling 1500 ${dormer}
  }
  level 2 "Attic" height 1900 { room id=a at (0,4000) size 9000x7000 uses storage }
}`;
  // From the wall's centreline: the main lining's line, and the depth at which the dormer's roof meets the main one.
  const main = (2600 - 1500) / tan(40) + 150;
  const deep = 1080 / (tan(40) - tan(5)) - 150;
  const lineRuns = (src: string) =>
    carriedRoofs(resolvePlan(src).levels.map((l) => l.ir))
      .flatMap((c) => c.lines)
      .find((l) => l.axis === "y" && l.up > 0 && !l.dormer)!.runs;

  it("beside a wing, what lies under the wing's eaves stays a junction, and there is no fix", () => {
    const [bare, got] = [winged(""), winged("dormer up 1000 4000 eaves 2800 pitch 5")].map(attic);
    // The wing's outer face is at x 4850.
    expect((4.15 * main) / 1000).toBeCloseTo(6.06, 2);
    expect(bare).toMatchObject({ uncovered_m2: 6.06, uncovered_reason: "roof-junction", no_headroom_m2: 20.23 });
    expect((3 * deep) / 1000).toBeCloseTo(3.86, 2);
    expect(got).toMatchObject({
      bands: bare!.bands,
      uncovered_by_reason_m2: { "no-lining": 3.86, "roof-junction": 6.06 },
      no_headroom_m2: 16.37,
    });
    const src = winged("dormer up 1000 4000 eaves 2800 pitch 5");
    expect(lineRuns(src)).toEqual([
      [0, 1000],
      [4000, 4850],
    ]);
    const [d] = codes(src, "W_ROOM_PAST_ROOF");
    expect(d!.message).toContain("y 5460.93 (x 0 to 1000 and 4000 to 4850)");
    expect(d!.fixes).toBeUndefined();
  });

  it("one with a lining, beside the same wing, leaves the junction as it is too", () => {
    const src = winged("dormer up 1000 4000 eaves 2900 pitch 5 ceiling 2700");
    const got = attic(src);
    expect(got).toMatchObject({ uncovered_m2: 6.06, uncovered_reason: "roof-junction" });
    // Its lining is over this floor out to the wall: 3 m of the floor past the line has headroom.
    expect(got.no_headroom_m2).toBeCloseTo(20.23 - (3 * main) / 1000, 1);
    expect(lineRuns(src)).toEqual([
      [0, 1000],
      [4000, 4850],
    ]);
    expect(codes(src, "W_ROOM_PAST_ROOF")[0]!.fixes).toBeUndefined();
  });

  const roof = `${GABLE} ceiling 1500 dormer up 2000 6000 eaves 2800 pitch 5`;
  it("without a wing, the floor of unknown height is in no line, and no fix takes it away", () => {
    expect((4 * deep) / 1000).toBeCloseTo(5.15, 2);
    expect(attic(storeys(roof))).toMatchObject({ uncovered_m2: 5.15, uncovered_reason: "no-lining" });
    const [d] = codes(storeys(roof), "W_ROOM_PAST_ROOF");
    expect(d!.message).toContain("y 1460.93 (x 0 to 2000 and 6000 to 9000)");
    expect(d!.fixes).toBeUndefined();
    // A room within the dormer's sides is past no line on that side.
    expect(codes(storeys(roof, "room id=a at (2000,0) size 4000x3500 uses storage"), "W_ROOM_PAST_ROOF")).toEqual([]);
  });

  it.each([
    ["with no lining", roof, "1460.93"],
    ["on a roof with none", `${GABLE} dormer up 2000 6000 eaves 2800 pitch 5`, "898.74"],
  ])("a `roof polygon` over the floor past the line silences it: a dormer %s", (_, below, line) => {
    const room = "room id=a at (0,0) size 9000x3500 uses storage";
    const over = `${room}\n    roof polygon (0,0) (9000,0) (9000,1600) (0,1600) rise down pitch 5 eaves 2000`;
    expect(codes(storeys(below, room), "W_ROOM_PAST_ROOF")[0]!.message).toContain(`y ${line} `);
    expect(codes(storeys(below, over), "W_ROOM_PAST_ROOF")).toEqual([]);
    // One that covers only the floor before the dormer leaves the two stretches beside it.
    const part = over.replace(
      /\(0,0\) \(9000,0\) \(9000,1600\) \(0,1600\)/,
      "(2000,0) (6000,0) (6000,1600) (2000,1600)",
    );
    expect(codes(storeys(below, part), "W_ROOM_PAST_ROOF")).toHaveLength(1);
  });
});

/** Both halves of issue #2067 at once: a dormer that ends under a wing's roof (RM9.461) and rises through the floor. */
describe("a dormer that ends under a wing's roof, below an attic", () => {
  const withAttic = (to: number): string =>
    dormerAtWing(to).replace(
      /\}\n$/,
      `  level 2 "Attic" height 1900 { room id=a at (0,4000) size 9000x7000 label "Attic" uses storage }\n}\n`,
    );
  // The main eaves wall is on y 4000, its outer face on y 3850. The wing's outer face is on x 4850.
  it.each([4850, 6000])("one that ends at x %d", (to) => {
    const src = withAttic(to);
    const all = carriedRoofs(resolvePlan(src).levels.map((l) => l.ir)).filter((c) => c.roof.dormers);
    expect(all).toHaveLength(1);
    const over = (x: number, y: number): number[] =>
      all[0]!.surfaces.filter((s) => pointInPolygon(x, y, s.ring)).map((s) => zAt(planeOf(s as never)!, { x, y }));
    // 950 in, before the main roof's line: 2800 + tan 5° · 950 - 2600, and the main roof is under the floor.
    expect(1720 + tan(40) * 950 - 2600).toBeLessThan(0);
    expect(over(3000, 4800)).toEqual([expect.closeTo(200 + tan(5) * 950, 4)]);
    expect(over(3000, 4800)[0]).toBeCloseTo(283.11, 2);
    expect(over(4800, 4800)[0]).toBeCloseTo(283.11, 2);
    expect(over(500, 4800)).toEqual([]);
    // Under the wing's eaves nothing is said there, with the dormer over it or not.
    expect(over(5500, 4800)).toEqual([]);
    // 1150 in, past that line: the dormer's roof within its sides, the main one beyond them.
    expect(over(3000, 5000)[0]).toBeCloseTo(200 + tan(5) * 1150, 4);
    expect(over(5500, 5000)[0]).toBeCloseTo(to > 5500 ? 200 + tan(5) * 1150 : 1720 + tan(40) * 1150 - 2600, 4);

    const line = 880 / tan(40) - 150;
    const room = attic(src);
    expect(room.omitted).toBeUndefined();
    // The room reads the wing's roof where the record has its junction (RM9.475): its eaves are 200 over the floor, so
    // there is headroom there, all 4.15 m of the line.
    expect(room.uncovered_m2).toBeUndefined();
    expect(room.no_headroom_m2).toBeCloseTo(((1 + 9) * line) / 1000, 2);
    expect(room.floor_m2).toBeCloseTo(9 * 7 - ((1 + 9) * line) / 1000, 2);
  });

  it("leaves the storey below as it is without the attic", () => {
    const own = (src: string) => describePlan(src, { facts: ["headroom"] });
    expect(own(withAttic(4850)).levels![0]!.headroom).toEqual(own(dormerAtWing()).headroom);
  });
});

describe("a room mostly under a dormer", () => {
  const roof = `${GABLE} dormer up 2000 6000 eaves 4200 pitch 3`;
  const hint = (at: string, r = roof): string =>
    codes(storeys(r, `room id=a ${at} uses storage`), "W_ROOM_PAST_ROOF")[0]?.hints?.[0] ?? "";
  it("is told to end at the dormer's side, which clears the warning", () => {
    expect(attic(storeys(roof, "room id=a at (1900,0) size 2000x800"))).toMatchObject({ no_headroom_m2: 0.08 });
    const said = hint("at (1900,0) size 2000x800");
    expect(said).toBe(
      "The only floor of the room that has headroom is under a dormer of that roof, x 2000 to 6000: end the room at x 2000.",
    );
    expect(hint("at (2000,0) size 1900x800")).toBe("");
  });
  it("on both sides, and where some of it is under the main roof", () => {
    expect(hint("at (1900,0) size 5000x1200")).toContain("Most of the room's floor");
    expect(hint("at (1900,0) size 5000x1200")).toContain("end the room at x 2000 and x 6000.");
    expect(hint("at (2000,0) size 4000x1200")).toBe("");
    // More of it under the main roof: the line is where to end it.
    expect(hint("at (1900,0) size 2000x5000")).toContain("End the room at y 899");
  });
  it("under two dormers, each part is a room of its own; under one of unknown height, it is not said to have headroom", () => {
    const two = `${GABLE} dormer up 1000 3000 eaves 4200 pitch 3 dormer up 5000 8000 eaves 4200 pitch 3`;
    expect(hint("at (0,0) size 9000x800", two)).toContain("x 1000 to 3000 and x 5000 to 8000: draw each");
    const unknown = `${GABLE} ceiling 1500 dormer up 2000 6000 eaves 2800 pitch 5`;
    expect(hint("at (1900,0) size 2000x800", unknown)).toContain("can have headroom");
  });
});

it("two storeys above the roof, the attic reads what one storey above it does at the same height", () => {
  const roof = `${GABLE} dormer up 2000 6000 eaves 2800 pitch 5`;
  const between = `level 2 "Between" height 1000 { room id=b at (0,0) size 9000x7000 uses storage }\n  level 3 "Attic"`;
  const src = storeys(roof, ROOM, 1600).replace('level 2 "Attic"', between);
  const top = describePlan(src, { facts: ["headroom"] }).levels![2]!.headroom!.rooms[0]!;
  expect(top).toEqual(attic(storeys(roof)));
  const all = carriedRoofs(resolvePlan(src).levels.map((l) => l.ir));
  expect(all.map((c) => [c.onto, c.drop])).toEqual([
    [1, 1600],
    [2, 2600],
  ]);
  // 800 in from the centreline at x 4000, by hand: 283.11 over this floor, 1000 more over the one below.
  for (const [c, z] of [
    [all[0]!, 1283.11],
    [all[1]!, 283.11],
  ] as const) {
    const [s, ...more] = c.surfaces.filter((q) => pointInPolygon(4000, 800, q.ring));
    expect(more).toEqual([]);
    expect(zAt(planeOf(s as never)!, { x: 4000, y: 800 })).toBeCloseTo(z, 1);
  }
});

it("the pairs of pieces are charged also where the main roof clears the floor by itself", () => {
  const n = 800;
  const w = n * 200 + 400;
  const dormers = Array.from({ length: n }, (_, i) => `dormer up ${200 + i * 200} ${300 + i * 200} eaves 2800 pitch 5`);
  const rooms = Array.from({ length: 20 }, (_, i) => `room id=a${i} at (0,0) size ${w}x7000`);
  const src = storeys("ROOF", rooms.join("\n"), 1700)
    .replaceAll("9000", String(w))
    .replace("ROOF", `${GABLE} ${dormers.join(" ")}`);
  const read = describePlan(src, { facts: ["headroom"] }).levels![1]!.headroom!.rooms;
  // 2401 pieces: 2 * 2401² reads, at 14 to a step, is 0.82 M of the storey's steps for each room.
  expect(read[0]!.bands).toBeDefined();
  expect(read.at(-1)!.omitted).toBe("budget");
}, 30_000);

describe("a stair that arrives under the roof", () => {
  /** A straight stair along the ridge, its top step at x 2500 and its foot at x 5000, `y` its upper edge. */
  const stair = (roof: string, y: number, height = 2600): string =>
    storeys(
      roof,
      `stair id=s at (2500,${y}) size 2500x900 dir down\n    room id=a at (0,0) size 9000x7000 uses storage`,
      height,
    ).replace("room id=g", `stair id=s at (2500,${y}) size 2500x900 dir up\n    room id=g`);
  const read = (src: string) => describePlan(src, { facts: ["stairs"] }).levels![1]!.stairs![0]!.under_roof;
  it("reads the dormer's height under it, and none beside it", () => {
    const over = "dormer up 2000 6000 eaves 4200 pitch 3";
    const [bare, dormered] = [stair(GABLE, 300), stair(`${GABLE} ${over}`, 300)].map(read);
    expect(bare).toMatchObject({ head_at_most_mm: 0, past_line: true });
    // The upper edge is 450 in from the outer face.
    expect((dormered as { head_at_most_mm: number }).head_at_most_mm).toBeCloseTo(1600 + tan(3) * 450, 2);
    expect(dormered).not.toHaveProperty("past_line");
    // Its foot out past the dormer's side, the head still under it.
    const out = read(stair(`${GABLE} ${over.replace("6000", "4000")}`, 300));
    expect(out).toMatchObject({ past_line: true, flight_at_most_mm: 0 });
  });
  it("touching the dormer's side from outside is not under it, nor from inside beside it", () => {
    const at = (from: number, to: number) => read(stair(`${GABLE} dormer up ${from} ${to} eaves 4200 pitch 3`, 1200));
    const main = 1720 + tan(40) * 1350 - 2600;
    expect((at(5000, 8000) as { flight_at_most_mm: number }).flight_at_most_mm).toBeCloseTo(main, 2);
    expect((at(2500, 5000) as { flight_at_most_mm: number }).flight_at_most_mm).toBeCloseTo(1600 + tan(3) * 1350, 2);
  });
  it("where only a dormer may be high enough, the hint says so instead of ruling a move out", () => {
    const [d] = codes(stair(`${GABLE} dormer up 2000 6000 eaves 4500 pitch 3`, 900), "W_STAIR_HEADROOM_LOW");
    const [bare] = codes(stair(GABLE, 3050), "W_STAIR_HEADROOM_LOW");
    expect(bare!.hints![0]).toContain("does not help");
    expect(d!.hints![0]).toContain("Only a dormer of that roof may be high enough");
    expect(codes(stair(`${GABLE} dormer up 2000 6000 eaves 4580 pitch 3`, 900), "W_STAIR_HEADROOM_LOW")).toEqual([]);
  });
});
