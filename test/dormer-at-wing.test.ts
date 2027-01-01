/**
 * A wall dormer of the main roof whose end lies under a wing's roof (card RM9.461, reported in #2067): three planes stand
 * over one floor and the highest is the roof (`src/analyze/dormer-at-wing.ts`).
 *
 * Every expected number is worked out here from the written dimensions. With `v` the way in from the main wall's
 * outer face (y 3850) the main plane is `1720 + tan 40° · v` and a dormer's `eaves + tan pitch · v`; a wing's rises
 * from its side walls' outer faces, or, a mono-pitch, from its far wall's.
 */
import { describe, expect, it } from "vitest";
import { joinRoofs } from "../src/analyze/roof-valleys.js";
import { withStepMeter } from "../src/expr.js";
import { pointInPolygon } from "../src/geometry/polygon.js";
import { planeOf, zAt } from "../src/geometry/roof-plane.js";
import {
  compile,
  describe as describePlan,
  dormeredSurfaces,
  lintWithCoverage,
  type Point,
  resolvePlan,
  type RRoof,
  type RRoofSurface,
  roofValleys,
} from "../src/index.js";
import { TURNS, turnedPlan } from "./helpers/turned-plan.js";
import { DORMER_CASES, type DormerCase, dormerAtWing, dormerCase, turnDormers } from "./tables/dormer-at-wing-plans.js";
import { checkDormerPreflight } from "./helpers/dormer-preflight.js";

checkDormerPreflight();

const tan = (deg: number): number => Math.tan((deg * Math.PI) / 180);
const resolved = (src: string) => {
  const r = resolvePlan(src);
  expect(r.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  return r.levels[0]?.ir ?? r.ir!;
};
const rooms = (src: string) => describePlan(src, { facts: ["headroom"] }).headroom!.rooms;
const room = (src: string, id: string) => rooms(src).find((r) => r.id === id)!;
const near = (p: Point, x: number, y: number, tol = 1e-3) => {
  expect(Math.abs(p.x - x)).toBeLessThan(tol);
  expect(Math.abs(p.y - y)).toBeLessThan(tol);
};

describe("the reported plan", () => {
  const src = dormerAtWing();
  // Where the main plane has the height `z`, and the wing's ridge, 2150 in from its face.
  const mainAt = (z: number) => 3850 + (z - 1720) / tan(40);
  const ridge = 2800 + 2150 * tan(22);

  it("has every valley, and the wing's ridge ends where the report puts it", () => {
    expect(mainAt(ridge)).toBeCloseTo(6172.32, 2);
    const v = roofValleys(resolved(src));
    expect(v.meetings).toHaveLength(1);
    const lines = v.meetings[0]!.valleys;
    expect(lines).toHaveLength(3);
    // The right-hand valley from the wing's eaves edge, 200 out, to the ridge; the left one down to the dormer's end.
    near(lines[0]!.line[0], 9350, mainAt(2800 - 200 * tan(22)));
    near(lines[0]!.line[1], 7000, mainAt(ridge));
    near(lines[1]!.line[1], 4850, mainAt(2800));
    // Under the eaves the dormer and the wing are as high as each other along a line of their own.
    near(lines[2]!.line[0], 4850, 3850);
    near(lines[2]!.line[1], 4850 - (400 * tan(5)) / tan(22), 3450);
    for (const { wing, main } of lines) expect(wing).toEqual(main);
  });

  it("gives the clear heights the two roofs leave", () => {
    // The bath lies under the wing's level lining. The study has the dormer's over it from x 1000 to 4850; the 950 mm
    // beside it are under the main one, which is 2 m up 500 / tan 40° in.
    const low = (950 * 500) / tan(40) / 1e6;
    expect(room(src, "bath")).toMatchObject({ floor_m2: 12.54, bands: { from_2_m2: 12.54, from_1_to_2_m2: 0 } });
    expect(room(src, "study").bands!.from_1_to_2_m2).toBeCloseTo(low, 2);
    expect(room(src, "study").bands!.from_2_m2).toBeCloseTo(4.8 * 3.3 - low, 2);
    expect(room(src, "bed").bands!.from_2_m2).toBe(13.69);
    expect(room(src, "living").bands).toMatchObject({ from_2_m2: 23.53, from_1_to_2_m2: 5.18 });
  });

  it("differs from the dormer that stops short of the wing only by the floor the dormer gains", () => {
    const [long, short] = [src, dormerAtWing(4645)];
    for (const id of ["bed", "bath", "living"]) expect(room(long, id)).toEqual(room(short, id));
    const gained = (205 * 500) / tan(40) / 1e6;
    const [a, b] = [long, short].map((s) => room(s, "study").bands!.from_2_m2) as [number, number];
    expect(Math.abs(a - b - gained)).toBeLessThan(0.011);
  });

  it("judges the door between the two by the wing's lining", () => {
    const above = (head: number) =>
      lintWithCoverage(
        src.replace("door id=d3 at (7000,4000) width 800", `door id=d3 at (7000,4000) width 800 head ${head}`),
      ).diagnostics.filter((d) => /^W_OPENING_ABOVE/.test(d.code ?? ""));
    expect(above(2350)).toEqual([]);
    expect(above(2420).map((d) => d.code)).toEqual(["W_OPENING_ABOVE_LINING"]);
  });

  it("draws the headroom lines `describe` reports, with no warning", () => {
    const said = compile(src, { overlays: ["headroom"] }).diagnostics.map((d) => d.code ?? "");
    expect(said.filter((c) => /HEADROOM|ROOF/.test(c))).toEqual([]);
  });
});

/** The heights of the planes over a point of the case as written: the main roof's, the dormer's and each wing's. */
const outer = ({ dormer: d, wings }: DormerCase, x: number, y: number): number => {
  const v = y - 3850;
  const all = [1720 + tan(40) * Math.min(v, 7300 - v)];
  if (x > d.from && x < d.to) all.push(d.eaves + tan(d.pitch) * v);
  for (const {
    x: [a, b],
    slope,
    pitch,
    eaves,
  } of wings)
    if (x > a - 350 && x < b + 350)
      all.push(eaves + tan(pitch) * (slope === "ridge y" ? Math.min(x - a + 150, b + 150 - x) : y + 150));
  return Math.max(...all);
};

describe.each(Object.entries(DORMER_CASES))("%s", (_, c) => {
  const src = dormerCase(c);

  it.each(TURNS)("the roof is the highest plane at every point, once: %s", (_name, turn) => {
    const ir = resolved(turnDormers(turnedPlan(src, turn), turn));
    const v = roofValleys(ir);
    const roofs = ir.elements.filter((e) => e.kind === "roof") as RRoof[];
    const faces = roofs
      .flatMap((r): readonly RRoofSurface[] => dormeredSurfaces(r, v.surfaces.get(r) ?? r.surfaces)!)
      .filter((s) => s.kind === "roof")
      .map((s) => ({ ring: s.ring, plane: planeOf(s)! }));
    expect(v.meetings).toHaveLength(c.wings.length);
    for (let x = -333; x < c.width + 350; x += 211)
      for (let y = 3461; y < 7500; y += 173) {
        const [px, py] = turn(x, y);
        const on = faces.filter((f) => pointInPolygon(px, py, f.ring));
        expect(on, `${x},${y}`).toHaveLength(1);
        expect(Math.abs(zAt(on[0]!.plane, { x: px, y: py }) - outer(c, x, y)), `${x},${y}`).toBeLessThan(1e-3);
      }
  });

  it("turned or mirrored, every room has the same clear heights", () => {
    const want = rooms(src).map((r) => [r.id, r.floor_m2, r.bands, r.omitted, r.lines!.length]);
    expect(want.map((r) => r[3])).toEqual(want.map(() => undefined));
    for (const [name, turn] of TURNS) {
      const got = rooms(turnDormers(turnedPlan(src, turn), turn));
      expect(
        got.map((r) => [r.id, r.floor_m2, r.bands, r.omitted, r.lines!.length]),
        name,
      ).toEqual(want);
    }
  });
});

it("the hall's low floor is what neither a wing nor a dormer covers", () => {
  // The hall is 2 m high from 500 / tan 40° in; nearer both eaves only where no lining stands over the main one.
  const strip = 500 / tan(40);
  const low = (name: string, open: number) => {
    const c = DORMER_CASES[name]!;
    const got = room(dormerCase(c), "hall").bands!.from_1_to_2_m2;
    expect(Math.abs(got - ((c.width - 300 + open) * strip) / 1e6), name).toBeLessThan(0.011);
  };
  low("a wing on the right", 850 + 150);
  low("a wing on the left", 850 + 150);
  low("an end deep under the wing", 850);
  low("a dormer through the whole wing", 850 + 350);
  low("a wing on each side", 0);
  low("a narrow dormer inside a wing", 2850 + 1850);
  low("a dormer higher than the wing's ridge", 850 + 350);
  // This wing's lining is still above the main one's collar where the two would meet, so it stays as declared.
  low("a mono-pitch wing", 850 + 3850);
});

it("a rising lining is read beside a dormer that covers part of it", () => {
  const src = dormerCase(DORMER_CASES["a mono-pitch wing whose lining meets the main one"]!);
  // The wing's lining is 1295 + 4000 tan 10° = 2000.3 up at the main wall's inner face and rises: no low floor from x 3000
  // to 7000. The dormer's is 2 m up 100 / tan 20° in; that counts from x 1000 to 3000. The rest is the main one's.
  expect(1295 + 4000 * tan(10)).toBeGreaterThan(2000);
  const low = ((850 + 1850 + 8700) * 500) / tan(40) + (2000 * 100) / tan(20);
  expect(low / 1e6).toBeCloseTo(7.34, 2);
  const bare = room(src.replace(/ dormer up .*/, ""), "hall").bands!.from_1_to_2_m2;
  for (const [name, turn] of TURNS) {
    const got = room(turnDormers(turnedPlan(src, turn), turn), "hall").bands!.from_1_to_2_m2;
    expect(Math.abs(got - low / 1e6), name).toBeLessThan(0.011);
    expect(got, name).toBeLessThan(bare);
  }
});

it.each([
  // The main plane, 1720 + v tan 40°, is as high as the wing's, 1900 + (v + 4000) tan 15°.
  ["a mono-pitch wing", 7350, 6041.71, 3559.06],
  // At x 4200 the wing is 1350 in from its face, 2800 + 1350 tan 22° up; the dormer, 3300 + v tan 5°, is as high there.
  ["a narrow dormer inside a wing", 4200, 4369.33, 3345.44],
  // The dormer's foot, clear of the wing: 3900 + v tan 2° = 1720 + v tan 40°.
  ["a dormer higher than the wing's ridge", 8500, 6560.84, 3994.67],
] as const)("%s: a corner by hand", (name, x, y, z) => {
  const v = y - 3850;
  const c = DORMER_CASES[name]!;
  const planes: Record<string, [number, number]> = {
    "a mono-pitch wing": [1720 + v * tan(40), 1900 + (v + 4000) * tan(15)],
    "a narrow dormer inside a wing": [2800 + 1350 * tan(22), 3300 + v * tan(5)],
    "a dormer higher than the wing's ridge": [1720 + v * tan(40), 3900 + v * tan(2)],
  };
  for (const h of planes[name]!) expect(Math.abs(h - z)).toBeLessThan(0.01);
  const corners = [...roofValleys(resolved(dormerCase(c))).surfaces.values()].flatMap((all) =>
    all.filter((s) => s.kind === "roof").flatMap((s) => s.ring.map((p, i) => ({ ...p, z: s.z[i]! }))),
  );
  const at = corners.filter((p) => Math.hypot(p.x - x, p.y - y) < 0.01);
  expect(at.length).toBeGreaterThan(1);
  for (const p of at) expect(Math.abs(p.z - z)).toBeLessThan(0.01);
});

describe("an end at an exact place", () => {
  // The wing's roof starts at x 4650, its outer face stands at 4850 and its centreline at 5000.
  const at = (to: number) =>
    dormerCase({ ...DORMER_CASES["a wing on the right"]!, dormer: { from: 1000, to, eaves: 2800, pitch: 5 } });
  it.each([4649, 4650, 4651, 4850, 4999, 5000, 5001, 8850])("%d", (to) => {
    const src = at(to);
    expect(roofValleys(resolved(src)).meetings).toHaveLength(1);
    const open = 850 + Math.max(0, 5000 - to);
    const got = room(src, "hall").bands!.from_1_to_2_m2;
    expect(Math.abs(got - ((8700 + open) * (500 / tan(40))) / 1e6)).toBeLessThan(0.011);
  });
});

it("a dormer with no ceiling leaves only its own floor without a lining, not the wing's", () => {
  const src = dormerAtWing().replace(" pitch 5 ceiling 2400", " pitch 5");
  expect(room(src, "bath")).toMatchObject({ floor_m2: 12.54, bands: { from_2_m2: 12.54 } });
  expect(room(src, "bath").uncovered_m2).toBeUndefined();
  expect(room(src, "study").uncovered_reason).toBe("no-lining");
});

it("under a dormer with no ceiling the wing's lining counts where the wing's roof is the higher one", () => {
  const src = dormerAtWing(6000).replace(" pitch 5 ceiling 2400", " pitch 5");
  // The two roofs are as high as each other v tan 5° / tan 22° in from the wing's face, x 4850. The dormer's shows past
  // the bath's edge, x 5050, in a triangle up to its foot.
  const foot = 1080 / (tan(40) - tan(5));
  const run = tan(5) / tan(22);
  const bare = ((foot * run - 200) * (foot - 200 / run)) / 2 / 1e6;
  expect(bare).toBeCloseTo(0.03, 2);
  const bath = room(src, "bath");
  expect(Math.abs(bath.uncovered_m2! - bare)).toBeLessThan(0.006);
  expect(Math.abs(bath.bands!.from_2_m2 - (12.54 - bare))).toBeLessThan(0.011);
});

describe("a dormer of the wing itself, up to the main roof", () => {
  const WING = "eaves 2800 ceiling 2399 flat 2400";
  const own = (src: string, eaves: number) =>
    src.replace(WING, `${WING} dormer left 1500 4000 eaves ${eaves} pitch 5 ceiling 2399`);
  const plain = dormerAtWing(4000);

  it("does not stop the two roofs from meeting while the wing stands above the main roof under it", () => {
    const src = own(plain, 3300);
    expect(roofValleys(resolved(src)).meetings).toHaveLength(1);
    expect(room(src, "bath")).toEqual(room(plain, "bath"));
  });

  it.each([
    [
      "the main roof comes up through the wing's beside it",
      own(plain.replace(/ dormer up .*/, "").replace("eaves 1720 ceiling 1500", "eaves 2640 ceiling 2000"), 3000),
    ],
    ["a dormer of the main roof ends there too", own(dormerAtWing(), 3300)],
  ])("where %s, the room is not measured and the drawing says so", (_, src) => {
    expect(roofValleys(resolved(src)).meetings).toHaveLength(0);
    expect(room(src, "bath")).toEqual({ id: "bath", omitted: "overlapping-ceilings" });
    expect(room(src, "study").omitted).toBeUndefined();
    expect(compile(src, { overlays: ["headroom"] }).diagnostics.map((d) => d.code)).toContain("W_HEADROOM_NOT_DRAWN");
  });
});

it("is bounded: the largest row of wings and dormers is worked out, a longer one says it is not", () => {
  // Each wing has a dormer beside it whose end lies under the next one's roof.
  const row = (n: number): string => {
    const each = (f: (x: number, i: number) => string) => Array.from({ length: n }, (_, i) => f(8000 * i, i));
    return `plan "Row" {
  units mm
  wall id=main exterior thickness 420 { (0,4400) (${8000 * n},4400) (${8000 * n},11940) (0,11940) close }
  room id=hall at (0,4400) size ${8000 * n}x7540
  ${each((x, i) => `wall id=w${i} exterior thickness 420 { (${x + 200},0) (${x + 5800},0) (${x + 5800},4400) (${x + 200},4400) close }`).join("\n  ")}
  ${each((_, i) => `roof overhang 350 wall w${i} ridge y pitch 20 eaves 2550 ceiling 2100 flat 2230`).join("\n  ")}
  roof overhang 400 wall main ridge x pitch 37 eaves 1250 ceiling 1340 flat 2240 ${each((x) => `dormer up ${x + 5300} ${x + 7900} eaves 2300 pitch 5 ceiling 2100`).join(" ")}
}`;
  };
  const read = (n: number) => roofValleys(resolved(row(n)));
  expect(read(60).meetings).toHaveLength(60);
  expect(read(400)).toEqual({ meetings: [], surfaces: new Map(), budget: true });
  expect(room(row(400), "hall").omitted).toBe("budget");
}, 30_000);

it("gives the plan back as it was", () => {
  const ir = resolved(dormerAtWing());
  const before = JSON.stringify(ir);
  const roofs = ir.elements.filter((e) => e.kind === "roof") as RRoof[];
  withStepMeter(0, () => joinRoofs(roofs, ir.walls));
  expect(JSON.stringify(ir)).toBe(before);
});
