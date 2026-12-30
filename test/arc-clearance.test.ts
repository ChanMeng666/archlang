/** Small clearances on curved boundaries, measured independently in the source frame. */
import { expect, it } from "vitest";
import { roomRegion } from "../src/analyze/net-area.js";
import { floorBoundary } from "../src/analyze/region-boundary.js";
import { describe, lint } from "../src/index.js";

const plan = (body: string) => `plan "Arc" {\n units mm\n ${body}\n}`;

// Rebuild from the written coordinates, including a change of handedness.
function variants(body: string): string[] {
  const map = (f: (x: number, y: number) => number[]) =>
    body.replaceAll(
      /\((-?[\d.]+),(-?[\d.]+)\)/g,
      (_, x, y) => `(${f(Number(x), Number(y)).map((n) => n.toFixed(10))})`,
    );
  return [
    body,
    map((x, y) => [-x, y]).replaceAll(/ (ccw|cw)\b/g, (_, dir) => (dir === "cw" ? " ccw" : " cw")),
    map((x, y) => [-y, x]),
    map((x, y) => [x + 173.125, y - 427.375]),
    map((x, y) => [x + 0.35, y + 0.9]),
  ].map(plan);
}

it("reports the empty floor beyond a circular room touching the round end of a hall", () => {
  // Inside the wall is a 5.8 x 5.9 rectangle plus a semicircle. The room uses
  // the whole disk, to within a 0.0000005 mm shift along the diameter.
  const empty = (5.8 * 5.9 - (Math.PI * 2.9 ** 2) / 2).toFixed(2);
  const warnings = (src: string) => lint(src).filter((d) => d.code === "W_FLOOR_UNASSIGNED");
  for (const path of [
    "(-3000,0) arc (3000,0) radius 3000 cw (3000,6000) (-3000,6000)",
    "(3000,0) arc (-3000,0) radius 3000 ccw (-3000,6000) (3000,6000)",
  ]) {
    const shell = `wall exterior thickness 200 { ${path} close }`;
    for (const src of variants(`${shell}\nroom id=r circle at (0.0000005,0) radius 2900`)) {
      expect(describe(src).ok, src).toBe(true);
      expect(
        warnings(src).map((d) => d.message.split(" m²")[0]),
        src,
      ).toEqual([empty]);
    }
    expect(warnings(plan(`${shell}\nroom id=r polygon ${path}`))).toEqual([]);
  }
});

it("does not report the entire hall as empty when a round room touches a straight wall", () => {
  const hall = `wall exterior thickness 200 { (5000,0) (11000,0) (11000,6000) (5000,6000) close }
door id=d at (8000,6000) width 900 wall exterior
room id=r circle at (6100,2000.9) radius 1000`;
  const empty = Number((5.8 ** 2 - Math.PI).toFixed(2));
  const read = (src: string) => {
    expect(describe(src).ok, src).toBe(true);
    return lint(src)
      .filter((d) => d.code === "W_FLOOR_UNASSIGNED")
      .map((d) => Number(d.message.split(" m²")[0]));
  };
  // Without a distinct pair of sides at the tangent, omit the reading.
  expect(read(plan(hall))).toEqual([]);
  for (const src of variants(hall)) expect([[], [empty]], src).toContainEqual(read(src));
  expect(read(plan(hall.replace("2000.9", "2000")))).toEqual([empty]);
});

it("retries a collapsed probe when measuring the disk inside its tangent box", () => {
  const at = { x: 5100, y: 100 };
  const size = { w: 5800, h: 5800 };
  const box = roomRegion({ at, size, poly: [at, { x: 5100, y: 5900 }, { x: 10900, y: 5900 }, { x: 10900, y: 100 }] });
  const disk = roomRegion({ at, size, circle: { c: { x: 6100, y: 2000.9 }, r: 1000 } });
  const curves = [...box.curves, ...disk.curves];
  // Same tangent as the hall. For the intersection the fixed probes
  // straddle the disk, so the whole circumference contributes.
  expect(floorBoundary(curves, (p) => box.inside(p) && disk.inside(p), at)).toBeCloseTo(Math.PI * 1000 ** 2, 5);
  expect(floorBoundary(curves, (p) => box.inside(p) && !disk.inside(p), at)).toBeNaN();
});

it("measures a joint just short of tangency and a shallow crossing at an arc end", () => {
  // The line stops 0.00003 mm before the tangent foot. Its cap cuts
  // essentially half the segment above the chord 1800 mm from centre.
  const segment = 4 * Math.acos(1.8 / 2) - 1.8 * Math.sqrt(4 - 1.8 ** 2);
  for (const line of ["(-3000,1900) (-0.00003,1900)", "(-0.00003,1900) (-3000,1900)"]) {
    for (const src of variants(`room id=r circle at (0,0) radius 2000
wall partition thickness 200 { ${line} }`)) {
      expect(describe(src).rooms[0]!.net_area_m2, src).toBe(Number((4 * Math.PI - segment / 2).toFixed(2)));
    }
  }

  const line = ["(0,0) (2000,0)", "(2000,0) (0,0)"];
  const bend = ["(1000,1000) arc (2000,0) radius 1000 cw", "(2000,0) arc (1000,1000) radius 1000 ccw"];
  for (const [first, end, length] of [
    // The outer face of the arc starts just beyond the second root on
    // y = -100. Its circle reaches about 0.000000036 mm past that line.
    [line, 2499.994, 2000],
    // The common normal of the two circles falls past the first arc.
    [bend, 2500.001, (1000 * Math.PI) / 2],
  ] as const) {
    const second = [`(2000,0) arc (${end},500) radius 500 cw`, `(${end},500) arc (2000,0) radius 500 ccw`];
    // A 6 m square minus two strips. An annular sector has area
    // thickness times centreline length. The square caps at the joint
    // add less than 1000 mm² (100 mm run, at most 14 mm sagitta,
    // integrated over the two curved strips), clear of the rounding ties.
    const sweep = 2 * Math.asin(Math.hypot(end - 2000, 500) / 1000);
    const expected = Number((36 - (200 * (length + 500 * sweep)) / 1e6).toFixed(2));
    for (const i of [0, 1]) {
      const body = `wall partition thickness 200 { ${first[i]} }
wall partition thickness 200 { ${second[i]} }
room id=r polygon (-1000,-2000) (5000,-2000) (5000,4000) (-1000,4000)`;
      for (const src of variants(body)) {
        const facts = describe(src);
        expect(facts.ok, src).toBe(true);
        expect.soft(facts.rooms[0]!.net_area_m2, src).toBe(expected);
      }
    }
  }
});

it("keeps a near miss between two arcs valid as a room outline", () => {
  // A 2 x 4 rectangle less a quarter circle and a semicircle of radius 1 m.
  // The first arc stops 0.001 mm before the tangent to the second circle.
  const src = plan(`room id=r polygon (0,-1000) arc (999.9999999995,-0.001) radius 1000 cw
    (0,0) (0,2000) (2000,2000) (2000,1000) arc (2000,-1000) radius 1000 cw (2000,-2000) (0,-2000)`);
  const facts = describe(src);
  expect(facts.ok).toBe(true);
  expect(facts.rooms[0]!.area_m2).toBe(Number((8 - (3 * Math.PI) / 4).toFixed(2)));
});

const quantities = (src: string) => {
  const facts = describe(src, { facts: ["quantities"] });
  expect(facts.ok, src).toBe(true);
  return facts.quantities!;
};

const circles = `wall partition thickness 200 { (2200,2000.35) arc (200,2000.35) radius 1000 cw arc (2200,2000.35) radius 1000 cw }
wall partition thickness 200 { (5000,4500) arc (4000,4500) radius 500 cw arc (5000,4500) radius 500 cw }`;

it("counts a shared room and wall edge once when an arc touches it", () => {
  // The room sits on the four inside faces. Both sides of each circular
  // band are exposed. A single point of contact costs no length.
  const expected = Math.round(4 * 5800 + 4 * Math.PI * (1000 + 500));
  for (const path of ["(0,0) (6000,0) (6000,6000) (0,6000)", "(0,0) (0,6000) (6000,6000) (6000,0)"]) {
    const walls = `wall exterior thickness 200 { ${path} close }\n${circles}`;
    const box = "room id=r at (100,100) size 5800x5800";
    for (const src of variants(`${walls}\n${box}`)) {
      // Move the rectangle's origin to the lower coordinate after the
      // reflection or quarter turn. Its size is unchanged.
      const moved = src.replace("at (-100.0000000000,100.0000000000)", "at (-5900,100)");
      expect.soft(quantities(moved).rooms[0]!.perimeter_net_mm, moved).toBe(expected);
    }
  }
});

it("counts both straight edges of the narrow strip in an arc-edged room", () => {
  for (const gap of [0, 0.00005, 0.001, 0.014, 0.015, 0.016]) {
    const y = -100 - gap;
    // Two 6000 mm sides + two arcs (chord 3100.00005, radius 4000)
    // + the entire 6000 x 200 wall outline = 18367 + 12400 = 30767 mm.
    // At contact the shared 6000 mm disappears from both outlines.
    const outer = 12000 + 4 * 4000 * Math.asin((3000 - y) / 8000);
    const expected = Math.round(outer + 12400 - (gap === 0 ? 12000 : 0));
    for (const [path, wall] of [
      [`(0,${y}) (6000,${y}) arc (6000,3000) radius 4000 cw (0,3000) arc (0,${y}) radius 4000 cw`, "(0,0) (6000,0)"],
      [`(0,${y}) arc (0,3000) radius 4000 ccw (6000,3000) arc (6000,${y}) radius 4000 ccw`, "(6000,0) (0,0)"],
    ]) {
      for (const src of variants(`room id=r polygon ${path}\nwall partition thickness 200 { ${wall} }`)) {
        expect.soft(quantities(src).rooms[0]!.perimeter_net_mm, src).toBe(expected);
      }
    }
  }
});

it("counts the short chord of the cap left on a circular floor", () => {
  const r = 3000;
  for (const gap of [0.00005, 0.001, 0.014]) {
    const y = r - 100 - gap;
    // Each cut replaces the smaller circular segment by its chord.
    const angle = (h: number) => Math.acos(h / r);
    const a = angle(y - 100);
    const b = angle(y + 100);
    const perimeter = 2 * r * (Math.PI - a + b + Math.sin(a) + Math.sin(b));
    for (const sign of [1, -1]) {
      for (const src of variants(`room id=r circle at (0,0) radius ${r}
wall partition thickness 200 { (${sign * 4000},${y}) (${-sign * 4000},${y}) }`)) {
        expect.soft(quantities(src).rooms[0]!.perimeter_net_mm, src).toBe(Math.round(perimeter));
      }
    }
  }
});
