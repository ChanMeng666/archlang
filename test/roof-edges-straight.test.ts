/**
 * What card RM9.322 left of `roof … edges` in the core: a computed point in the middle of a slanted wall
 * (`10000/3` is no decimal, so three written points are never exactly in line) is on that wall, not a corner; and two rooms under one four-slope roof each get their own share of
 * its headroom. Expected areas are worked out here from the plan's numbers.
 */
import { describe, expect, it } from "vitest";
import { describe as describePlan, resolvePlan, type RRoof } from "../src/index.js";
import { ringTurns, wallCorners } from "../src/elements/roof-edges.js";

const overhang = (ring: string, words: string, tail = "pitch 30") => `plan "Slant" {
  units mm
  wall id=w exterior thickness 200 { ${ring} close }
  roof overhang 400 wall w edges ${words} ${tail}
}`;
const polygon = (ring: string, words: string) => `plan "Slant" {
  units mm
  roof polygon ${ring} edges ${words} pitch 30
}`;
const errorsOf = (src: string) =>
  resolvePlan(src)
    .diagnostics.filter((d) => d.severity === "error")
    .map((d) => `${d.code}: ${d.message}`);
function roofOf(src: string): RRoof {
  const r = resolvePlan(src);
  expect(r.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  return r.ir!.elements.find((e): e is RRoof => e.kind === "roof")!;
}

// Three slanted walls, each with a point written a fraction k/den of the way along: 114 plans a form.
const SLANTS = [
  [10000, 5000],
  [9000, 2000],
  [7000, -3000],
] as const;
const FRACTIONS = [3, 7, 9, 11, 13].flatMap((den) => Array.from({ length: den - 1 }, (_, i) => [i + 1, den] as const));
const corners = (X: number, Y: number) => `(0,0) (${X},${Y}) (${X},9000) (0,9000)`;
const pointed = (X: number, Y: number, k: number, den: number) =>
  `(0,0) (${X}*${k}/${den}, ${Y}*${k}/${den}) (${X},${Y}) (${X},9000) (0,9000)`;

describe("a computed point in the middle of a slanted wall (RM9.322)", () => {
  it("`roof overhang … edges`: the faces are those of the wall without the point, for every fraction", () => {
    for (const [X, Y] of SLANTS) {
      const whole = roofOf(overhang(corners(X, Y), "eave eave eave eave"));
      for (const [k, den] of FRACTIONS) {
        const split = roofOf(overhang(pointed(X, Y, k, den), "eave eave eave eave eave"));
        expect(split.surfaces, `${X},${Y} ${k}/${den}`).toEqual(whole.surfaces);
        expect(split.hips).toEqual(whole.hips);
      }
    }
  });

  it("`roof overhang … edges` with a lining: the ceiling's faces too", () => {
    const tail = "pitch 30 eaves 1250 ceiling 1340";
    const whole = roofOf(overhang(corners(10000, 5000), "eave eave eave eave", tail));
    const split = roofOf(overhang(pointed(10000, 5000, 1, 3), "eave eave eave eave eave", tail));
    expect(whole.surfaces!.some((s) => s.kind === "ceiling")).toBe(true);
    expect(split.surfaces).toEqual(whole.surfaces);
  });

  it("`roof polygon … edges`: accepted, with the faces and hips the outline without the point has", () => {
    for (const [X, Y] of SLANTS) {
      const whole = roofOf(polygon(corners(X, Y), "eave eave eave eave"));
      for (const [k, den] of FRACTIONS) {
        const src = polygon(pointed(X, Y, k, den), "eave eave eave eave eave");
        expect(errorsOf(src), `${X},${Y} ${k}/${den}`).toEqual([]);
        const split = roofOf(src);
        // The two eaves on the slanted line rise as one face: four faces, not five.
        expect(split.surfaces).toHaveLength(4);
        // The outline keeps the written point, so the clip runs on other doubles: equal to the last printed digit or so.
        expect(split.hips).toHaveLength(whole.hips!.length);
        for (const [i, hip] of split.hips!.entries())
          for (const [j, p] of hip.entries()) {
            expect(p.x).toBeCloseTo(whole.hips![i]![j]!.x, 6);
            expect(p.y).toBeCloseTo(whole.hips![i]![j]!.y, 6);
          }
        // The slanted face keeps the written point on its eave, at the eaves height to a rounding.
        const face = split.surfaces![0]!;
        expect(face.ring.length).toBe(whole.surfaces![0]!.ring.length + 1);
        for (const [i, p] of face.ring.entries())
          if (Math.abs(p.x * Y - p.y * X) < 1) expect(face.z[i]).toBeCloseTo(face.datum.z, 6);
      }
    }
  });

  it("the words on the two parts still have to agree about the eave", () => {
    for (const src of [
      overhang(pointed(10000, 5000, 1, 3), "eave verge eave eave eave"),
      polygon(pointed(10000, 5000, 1, 3), "eave verge eave eave eave"),
      overhang(pointed(7000, -3000, 1, 3), "wall eave eave eave eave"),
      polygon(pointed(7000, -3000, 1, 3), "wall eave eave eave eave"),
    ])
      expect(errorsOf(src).join("\n")).toMatch(/E_ROOF_EDGES: .*straight on into/);
  });

  it("a real corner is still a corner, however shallow", () => {
    // Whole millimetres are read exactly: 1 mm in 10 m inward between two eaves is a valley.
    const valley = "(0,0) (10000,5001) (20000,10000) (20000,19000) (0,19000)";
    expect(errorsOf(overhang(valley, "eave eave eave eave eave")).join("\n")).toMatch(/is a valley/);
    expect(errorsOf(polygon(valley, "eave eave eave eave eave")).join("\n")).toMatch(/is a valley/);
    // And 1 mm outward is a hip of its own: five faces.
    const hip = "(0,0) (10000,4999) (20000,10000) (20000,19000) (0,19000)";
    expect(roofOf(polygon(hip, "eave eave eave eave eave")).surfaces).toHaveLength(5);
    // A fractional point a micrometre off the line is far outside a rounding: still a valley.
    const micro = "(0,0) (10000,5000.001) (20000,10000) (20000,19000) (0,19000)";
    expect(errorsOf(overhang(micro, "eave eave eave eave eave")).join("\n")).toMatch(/is a valley/);
    expect(errorsOf(polygon(micro, "eave eave eave eave eave")).join("\n")).toMatch(/is a valley/);
  });

  it("reads a turn within 8 units in the last place of the largest coordinate as straight, and no more", () => {
    const third = 10000 / 3;
    // (10000/3, 5000/3) rounds off the line from (0,0) to (10000,5000); the next double up is still within it.
    expect(
      ringTurns([
        { x: 0, y: 0 },
        { x: third, y: 5000 / 3 },
        { x: 10000, y: 5000 },
        { x: 0, y: 9000 },
      ])[1],
    ).toBe(0);
    // 2⁻⁴⁹ of 10000 mm is 1.8e-11 mm; a point 1e-9 mm off the line is a corner, inward here.
    const off = [
      { x: 0, y: 0 },
      { x: third, y: 5000 / 3 + 1e-9 },
      { x: 10000, y: 5000 },
      { x: 0, y: 9000 },
    ];
    expect(ringTurns(off)[1]).toBe(-1);
    expect(ringTurns(off.map((p) => ({ x: p.x, y: -p.y })))[1]).toBe(-1);
    // At the far end of the modelling range the allowance grows with the coordinate, and whole millimetres stay exact.
    const far = 33_000_000;
    expect(
      ringTurns([
        { x: far, y: 0 },
        { x: far + 10000, y: 5001 },
        { x: far + 20000, y: 10000 },
        { x: far, y: 19000 },
      ])[1],
    ).toBe(-1);
  });

  it("a wall's run keeps the signs its first segment gave where the points are exactly in line", () => {
    const words = ["eave", "eave", "eave", "eave", "eave", "eave"] as const;
    const runs = wallCorners(
      [
        { x: 0, y: 0 },
        { x: 3000, y: 0 },
        { x: 9000, y: 0 },
        { x: 9000, y: 7000 },
        { x: 4000, y: 7000 },
        { x: 0, y: 7000 },
      ],
      [...words],
    );
    if ("refused" in runs) throw new Error(runs.refused);
    expect(runs.points).toHaveLength(4);
    expect(runs.parallel(0, 2)).toBe(true);
    expect(runs.parallel(0, 1)).toBe(false);
    expect(runs.side(0, 0)).toBe(0n);
    // Opposite walls run opposite ways: no common side.
    expect(runs.side(0, 2)).toBeUndefined();
  });
});

describe("two points almost on each other are not a line (RM9.322, review)", () => {
  // `0.1+0.2-0.3` is 5.6e-17: the second point of the east wall is that far from its corner. An edge shorter than
  // the allowance has both its ends "within the allowance of the chord", so the allowance is not read there.
  const E = "0.1+0.2-0.3";
  const BASE = ["(0,0)", "(8000,0)", `(8000,${E})`, "(8000,6000)", "(0,6000)"];
  const MIRRORED = ["(8000,0)", "(0,0)", `(0,${E})`, "(0,6000)", "(8000,6000)"];
  const turned = (ring: readonly string[], by: number) => [...ring.slice(by), ...ring.slice(0, by)];
  const RINGS: ReadonlyArray<readonly [string, readonly string[]]> = [
    ["as the review wrote it", BASE],
    ["the pair last and first", turned(BASE, 2)],
    ["the pair first", turned(BASE, 1)],
    ["the other way round", [...BASE].reverse()],
    ["the other way round, the pair last and first", turned([...BASE].reverse(), 3)],
    ["mirrored", MIRRORED],
    ["mirrored, the pair last and first", turned(MIRRORED, 2)],
  ];
  const FIVE = "eave eave eave eave eave";
  const rectangle = "(0,0) (8000,0) (8000,6000) (0,6000)";

  it.each(RINGS)("`roof overhang … edges`, %s: the four slopes of the rectangle", (_, ring) => {
    const whole = roofOf(overhang(rectangle, "eave eave eave eave"));
    const split = roofOf(overhang(ring.join(" "), FIVE));
    expect(whole.surfaces).toHaveLength(4);
    // The faces come in the written order of their eaves, which the ring's first point decides: compare them as a set.
    const set = (r: RRoof) => r.surfaces!.map((f) => JSON.stringify(f)).sort();
    expect(set(split)).toEqual(set(whole));
    expect(split.hips).toEqual(whole.hips);
  });

  it.each(RINGS)("`roof polygon … edges`, %s: four faces, a hip at every corner and the ridge", (_, ring) => {
    const whole = roofOf(polygon(rectangle, "eave eave eave eave"));
    const split = roofOf(polygon(ring.join(" "), FIVE));
    expect(split.surfaces).toHaveLength(4);
    expect(split.hips).toEqual(whole.hips);
  });

  it("the turns: the corner beside the short edge stays a corner", () => {
    const tiny = 0.1 + 0.2 - 0.3;
    const ring = [
      { x: 0, y: 0 },
      { x: 8000, y: 0 },
      { x: 8000, y: tiny },
      { x: 8000, y: 6000 },
      { x: 0, y: 6000 },
    ];
    expect(ringTurns(ring)).toEqual([1, 1, 0, 1, 1]);
    // An edge just under a millimetre is read exactly too; one of a millimetre takes the allowance.
    const third = 10000 / 3;
    const near = (len: number) => [
      { x: 0, y: 0 },
      { x: third, y: 5000 / 3 },
      { x: third + len * 2, y: 5000 / 3 + len },
      { x: 20000, y: 10000 + 1e-9 },
      { x: 0, y: 19000 },
    ];
    // The second point is 1e-13 mm or so off the line through its neighbours either way: straight by the allowance,
    // a turn of some sign read exactly.
    expect(ringTurns(near(1))[1]).toBe(0);
    expect(ringTurns(near(0.4))[1]).not.toBe(0);
  });
});

describe("a computed point on an eave that goes on across a recess (RM9.322, review)", () => {
  // Eaves 0 and 1 and eave 5 lie on y = x / 7; a recess stands between them. (900, 900/7) is computed.
  const tail = "(2800,2000) (7000,2000) (7000,1000) (14000,2000) (14000,9000) (0,9000)";
  const words = "wall wall wall eave wall wall wall";
  const plain = polygon(`(0,0) (2800,400) ${tail}`, `eave ${words}`);
  const pointed = polygon(`(0,0) (900,900/7) (2800,400) ${tail}`, `eave eave ${words}`);
  const farPointed = polygon(
    `(0,0) (2800,400) (2800,2000) (7000,2000) (7000,1000) (10000,10000/7) (14000,2000) (14000,9000) (0,9000)`,
    "eave wall wall wall eave eave wall wall wall",
  );

  it("is accepted, and the eaves on the line rise as the one face they are without the point", () => {
    expect(errorsOf(plain)).toEqual([]);
    const whole = roofOf(plain);
    expect(whole.surfaces).toHaveLength(1);
    for (const src of [pointed, farPointed]) {
      expect(errorsOf(src)).toEqual([]);
      const split = roofOf(src);
      expect(split.surfaces).toHaveLength(1);
      expect(split.hips).toEqual(whole.hips);
      const [a, b] = [split.surfaces![0]!, whole.surfaces![0]!];
      // The face keeps the written point: one vertex more, the rest where they were.
      expect(a.ring).toHaveLength(b.ring.length + 1);
      for (const p of b.ring) expect(a.ring.some((q) => Math.hypot(q.x - p.x, q.y - p.y) < 1e-6)).toBe(true);
      expect(a.datum).toEqual(b.datum);
    }
  });

  it("a far eave really behind the line is still refused", () => {
    const behind = pointed.replace("(7000,1000) (14000,2000)", "(7000,999) (14000,1999)");
    expect(errorsOf(behind).join("\n")).toMatch(/E_ROOF_EDGES/);
  });
});

describe("two rooms under one four-slope roof (RM9.322)", () => {
  // Wall centreline 9000 × 7000, 400 thick: the floor is 200..8800 × 200..6800. Knee 500 at the inner face and a
  // lining rising 1 in 2: 1 m of headroom 1000 in from each inner face, 2 m 3000 in.
  const plan = (rooms: string) => `plan "Hip" {
  units mm
  wall id=s exterior thickness 400 { (0,0) (9000,0) (9000,7000) (0,7000) close }
  ${rooms}
  roof overhang 400 wall s edges eave eave eave eave pitch 45 eaves 1250 ceiling 500 slope 1/2
}`;
  const m2 = (w: number, h: number) => Math.round((Math.max(0, w) * Math.max(0, h)) / 1e4) / 100;
  /** The bands of the part of the floor between x = `x0` and `x1`. */
  const bands = (x0: number, x1: number) => {
    const all = m2(x1 - x0, 6600);
    const one = m2(Math.min(x1, 7800) - Math.max(x0, 1200), 4600);
    const two = m2(Math.min(x1, 5800) - Math.max(x0, 3200), 600);
    return {
      from_2_m2: two,
      from_1_to_2_m2: Math.round((one - two) * 100) / 100,
      under_1_m2: Math.round((all - one) * 100) / 100,
    };
  };
  const facts = (rooms: string) => {
    const d = describePlan(plan(rooms), { facts: ["headroom", "woflv"] });
    expect(d.ok).toBe(true);
    return d;
  };

  it.each([
    ["halves", 4500],
    ["a third and the rest", 3000],
    ["the split past the 2 m rectangle", 6500],
  ] as const)("%s: each room has its own bands, and together the one room's", (_, at) => {
    const d = facts(
      `room id=west at (0,0) size ${at}x7000 label "West" uses bedroom\n  room id=east at (${at},0) size ${9000 - at}x7000 label "East" uses bedroom`,
    );
    const [west, east] = d.headroom!.rooms;
    expect(west!.omitted).toBeUndefined();
    expect(east!.omitted).toBeUndefined();
    expect(west!.bands).toEqual(bands(200, at));
    expect(east!.bands).toEqual(bands(at, 8800));
    const one = facts('room id=attic at (0,0) size 9000x7000 label "Attic" uses bedroom');
    expect(one.headroom!.rooms[0]!.bands).toEqual(bands(200, 8800));
    expect(d.woflv!.totals).toEqual(one.woflv!.totals);
  });
});
