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
