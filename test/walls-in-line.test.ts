/** An outside wall written as two, end to end on the line two rooms share, is as thick there as one (RM9.1015). */

import { describe, expect, it } from "vitest";
import { lint } from "../src/index.js";

type P = readonly [x: number, y: number];
const TURNS: [string, (p: P) => P][] = [
  ["as drawn", (p) => p],
  ["a quarter turn", ([x, y]) => [-y, x]],
  ["a half turn", ([x, y]) => [-x, -y]],
  ["mirrored", ([x, y]) => [-x, y]],
  // 3-4-5: every corner is a whole number, and no wall is square to the sheet.
  ["on a slope", ([x, y]) => [(4 * x - 3 * y) / 5, (3 * x + 4 * y) / 5]],
];

/** Two rooms that meet at y 3000 (`apart` mm apart), an outside wall `thick` mm thick across their shared line on
 *  the west, and a partition on the line that stops at x `stop`. */
const plan = (west: string, stop: number, to: (p: P) => P, apart = 0) => {
  const at = (s: string) => s.replace(/\((-?\d+),(-?\d+)\)/g, (_, x, y) => `(${to([Number(x), Number(y)]).join(",")})`);
  const [n, s] = [3000 - apart / 2, 3000 + apart / 2];
  return `plan "P" {
  units mm
  ${at("wall id=rest exterior thickness 200 { (0,0) (6000,0) (6000,6000) (0,6000) }")}
  ${at(west)}
  ${at(`wall id=p partition thickness 100 { (6000,3000) (${stop},3000) }`)}
  ${at(`room id=a polygon (0,0) (6000,0) (6000,${n}) (0,${n})`)} uses hall
  ${at(`room id=b polygon (0,${s}) (6000,${s}) (6000,6000) (0,6000)`)} uses bath
}`;
};
const found = (src: string) => {
  const all = lint(src);
  expect(all.filter((d) => d.severity === "error")).toEqual([]);
  return all
    .filter((d) => d.code === "W_BOUNDARY_NO_WALL" || d.code === "W_ROOM_NOT_ENCLOSED")
    .map((d) => [d.code, /(?:open for |~)(\d+) mm/.exec(d.message)?.[1]]);
};

const wall = (id: string, thick: number, ...ps: string[]) =>
  `wall id=${id} exterior thickness ${thick} { ${ps.join(" ")} }`;
const WRITTEN: [string, (thick: number) => string][] = [
  ["a vertex on the line", (t) => wall("w", t, "(0,6000)", "(0,3000)", "(0,0)")],
  ["two walls", (t) => `${wall("w1", t, "(0,6000)", "(0,3000)")}\n  ${wall("w2", t, "(0,3000)", "(0,0)")}`],
  ["the second first", (t) => `${wall("w2", t, "(0,3000)", "(0,0)")}\n  ${wall("w1", t, "(0,6000)", "(0,3000)")}`],
  ["both towards the line", (t) => `${wall("w1", t, "(0,6000)", "(0,3000)")}\n  ${wall("w2", t, "(0,0)", "(0,3000)")}`],
  ["both away from it", (t) => `${wall("w1", t, "(0,3000)", "(0,6000)")}\n  ${wall("w2", t, "(0,3000)", "(0,0)")}`],
];

describe("one wall and the same wall in two", () => {
  for (const [turn, to] of TURNS)
    it(`${turn}: the gap runs to the face, however the wall is written`, () => {
      const one = (t: number, stop: number) => found(plan(wall("w", t, "(0,6000)", "(0,0)"), stop, to));
      expect(one(1400, 940)).toEqual([]);
      const open = one(1400, 2000);
      expect(Object.fromEntries(open)).toEqual({ W_BOUNDARY_NO_WALL: "1300", W_ROOM_NOT_ENCLOSED: "1300" });
      for (const [name, west] of WRITTEN) {
        expect([name, found(plan(west(1400), 940, to))]).toEqual([name, []]);
        expect([name, found(plan(west(1400), 2000, to))]).toEqual([name, open]);
      }
    });

  it("rooms drawn to the partition's faces read the same", () => {
    for (const stop of [940, 2000]) {
      const one = found(plan(wall("w", 1400, "(0,6000)", "(0,0)"), stop, (p) => p, 100));
      expect(one.some(([code]) => code === "W_BOUNDARY_NO_WALL")).toBe(stop === 2000);
      for (const [name, west] of WRITTEN)
        expect([name, found(plan(west(1400), stop, (p) => p, 100))]).toEqual([name, one]);
    }
  });

  it("walls of two thicknesses are read to the thicker one's face, either way round", () => {
    const two = (a: number, b: number) =>
      found(plan(`${wall("w1", a, "(0,6000)", "(0,3000)")}\n  ${wall("w2", b, "(0,3000)", "(0,0)")}`, 2000, (p) => p));
    for (const got of [two(1400, 600), two(600, 1400)]) expect(got.map((g) => g[1])).toEqual(["1300", "1300"]);
  });

  it("a wall that stops on the line counts with nothing going on past it, and one that stops short does not", () => {
    const stops = (y: number) => found(plan(wall("w1", 1400, "(0,6000)", `(0,${y})`), 940, (p) => p)).map((f) => f[1]);
    expect(stops(3000)).toEqual([]);
    expect(stops(3040)).toContain("940");
  });

  it("placed by a component, turned or mirrored, on two storeys, and written by its face", () => {
    const face = `wall id=w1 exterior thickness 1400 face left { (700,3000) (700,6000) }
    wall id=w2 exterior thickness 1400 face right { (700,3000) (700,0) }`;
    const two = `${wall("w1", 1400, "(0,6000)", "(0,3000)")}\n  ${wall("w2", 1400, "(0,3000)", "(0,0)")}`;
    for (const west of [face, two])
      for (const [stop, count] of [
        [940, 0],
        [2000, 2],
      ] as const) {
        const flat = plan(west, stop, (p) => p);
        expect(found(flat)).toHaveLength(count);
        const body = flat.slice(flat.indexOf("wall id=rest"), flat.lastIndexOf("}"));
        for (const turn of [
          "",
          " rotate 90",
          " rotate 180",
          " rotate 270",
          " mirror x",
          " mirror y",
          " rotate 90 mirror x",
        ]) {
          const src = `plan "C" {\n  units mm\n  component flat() {\n  ${body}}
  level 0 height 3000 { place flat() as g at (0,0)${turn} }
  level 1 height 3000 { place flat() as g at (0,0)${turn} }\n}`;
          expect([west, turn, found(src).map((f) => f[1])]).toEqual([west, turn, Array(2 * count).fill("1300")]);
        }
      }
  });
});

/** The same outside wall, 1400 mm thick on one side of a joint and thinner on the other (RM9.1057). */
describe("two thicknesses flush on one face", () => {
  /** The thinner wall's line from the thicker one's, for a flush left face, a flush right one, and neither. */
  const pair = (joint: number, off: number, thin: number, thickTo: number) => {
    const line = (id: string, t: number, x: number, from: number, to: number) =>
      wall(id, t, `(${x},${from})`, `(${x},${to})`);
    return thickTo === 6000
      ? `${line("w1", 1400, 0, 6000, joint)}\n  ${line("w2", thin, off, joint, 0)}`
      : `${line("w1", thin, off, 6000, joint)}\n  ${line("w2", 1400, 0, joint, 0)}`;
  };
  const gaps = (src: string) => found(src).filter(([code]) => code === "W_BOUNDARY_NO_WALL");

  for (const [turn, to] of TURNS)
    it(`${turn}: the gap runs to the thicker wall's face, with the joint on the rooms' line or off it`, () => {
      for (const thin of [200, 600])
        for (const off of [-(1400 - thin) / 2, (1400 - thin) / 2])
          for (const [joint, thickTo] of [
            [3000, 6000],
            [3005, 6000],
            [3040, 6000],
            [3100, 6000],
            [3200, 6000],
            [3000, 0],
            [2995, 0],
            [2960, 0],
            [2900, 0],
          ] as const) {
            const at = [thin, off, joint];
            const west = pair(joint, off, thin, thickTo);
            // 240 mm is left, which is no doorway; 1300 mm is.
            expect([at, gaps(plan(west, 940, to))]).toEqual([at, []]);
            expect([at, gaps(plan(west, 2000, to))]).toEqual([at, [["W_BOUNDARY_NO_WALL", "1300"]]]);
          }
    });

  it("a room with its whole side on the thicker wall is as closed", () => {
    for (const thin of [200, 600])
      for (const off of [-(1400 - thin) / 2, (1400 - thin) / 2])
        for (const joint of [3005, 3040, 3100]) {
          expect(found(plan(pair(joint, off, thin, 6000), 940, (p) => p))).toEqual([]);
          const open = found(plan(pair(joint, off, thin, 6000), 2000, (p) => p));
          expect(open.map(([, n]) => n)).toEqual(["1300", "1300"]);
        }
  });

  it("walls flush on neither face stay two walls", () => {
    for (const [off, gap] of [
      [0, "840"],
      [100, "740"],
      [590, "740"],
    ] as const)
      expect([off, found(plan(pair(3040, off, 200, 6000), 940, (p) => p))]).toEqual([
        off,
        [["W_ROOM_NOT_ENCLOSED", gap]],
      ]);
  });

  it("in feet, and placed by a component", () => {
    // 4 ft 6 in and 8 in: flush on the left to a rounded millimetre.
    const feet = (stop: string) => `plan "F" {
  units mm
  component flat() {
    wall id=rest exterior thickness 8in { (0,0) (20ft,0) (20ft,20ft) (0,20ft) }
    wall id=w1 exterior thickness 4ft6in { (0,20ft) (0,10ft2in) }
    wall id=w2 exterior thickness 8in { (-1ft11in,10ft2in) (-1ft11in,0) }
    wall id=p partition thickness 4in { (20ft,10ft) (${stop},10ft) }
    room id=a polygon (0,0) (20ft,0) (20ft,10ft) (0,10ft) uses hall
    room id=b polygon (0,10ft) (20ft,10ft) (20ft,20ft) (0,20ft) uses bath
  }
  place flat() as g at (0,0) rotate 90
}`;
    expect(found(feet("3ft"))).toEqual([]);
    expect(gaps(feet("7ft")).map(([, n]) => n)).toEqual(["1448"]);
  });
});
