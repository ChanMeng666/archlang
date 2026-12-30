/** Small clearances on curved boundaries, measured independently in the source frame. */
import { expect, it } from "vitest";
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
