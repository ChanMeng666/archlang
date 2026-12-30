/**
 * Rounding is odd-symmetric (backlog M.9 / plan-soundness PS0.26, ruled by RM-D135; card RM1.5b):
 * a half goes away from zero in the grid snap and in every printed number, so a plan and its mirror
 * image snap and print as mirror images. `Math.round` sends a half toward +∞, which gave a room at
 * x = 25 on `grid 50` the corner 50 and its mirror image at −25 the corner 0.
 */

import { describe, expect, it } from "vitest";
import { r2 as navR2 } from "../src/analyze/nav-grid.js";
import { r2 } from "../src/describe/shared.js";
import { r3 } from "../src/describe/shared-rows.js";
import { mm as impactMm } from "../src/impact-geometry.js";
import { compile, describe as describePlan, lint } from "../src/index.js";
import { mm } from "../src/lint/measure.js";
import { num as drawingNum } from "../packages/archlang-3d/src/drawing/svg.js";
import { fmt0, fmt2, fmt3, roundAway, snapToGrid } from "../src/num-format.js";
import { rng } from "./helpers/order-shuffle.js";

describe("roundAway and the formatters are odd", () => {
  it("a half goes away from zero, and everything else rounds as Math.round does", () => {
    expect([0.5, 1.5, 2.5, -0.5, -1.5, -2.5].map(roundAway)).toEqual([1, 2, 3, -1, -2, -3]);
    expect([0.49, -0.49, 0.51, -0.51, 7, -7, 0].map(roundAway)).toEqual([0, -0, 1, -1, 7, -7, 0]);
    const rand = rng(9);
    for (let i = 0; i < 2000; i++) {
      const v = (rand() - 0.5) * 10 ** Math.floor(rand() * 8);
      expect(roundAway(-v)).toBe(-roundAway(v));
      if (Math.abs(v % 1) !== 0.5) expect(Object.is(roundAway(v), Math.round(v)), String(v)).toBe(true);
    }
  });

  it("fmt(−x) is −fmt(x): the M.9 witness 0.125, and seeded values on and off a half", () => {
    expect([fmt2(0.125), fmt2(-0.125)]).toEqual(["0.13", "-0.13"]);
    expect([fmt0(12.5), fmt0(-12.5), fmt3(0.0625), fmt3(-0.0625)]).toEqual(["13", "-13", "0.063", "-0.063"]);
    // Zero has no sign, as before.
    expect([fmt2(-0.001), fmt2(0.001), fmt2(-0)]).toEqual(["0", "0", "0"]);
    const negated = (s: string): string => (s === "0" ? "0" : s.startsWith("-") ? s.slice(1) : `-${s}`);
    const rand = rng(10);
    for (let i = 0; i < 2000; i++) {
      // Dyadic values, so a half at the second and third decimal is exact in the double.
      const v = Math.round((rand() - 0.5) * 2 ** 24) / 2 ** Math.floor(rand() * 8);
      for (const f of [fmt0, fmt2, fmt3]) expect(f(-v), String(v)).toBe(negated(f(v)));
    }
  });
});

describe("the grid snap is odd", () => {
  it("snapToGrid(−v) is −snapToGrid(v), and `grid 0` snaps nothing", () => {
    expect([snapToGrid(25, 50), snapToGrid(-25, 50), snapToGrid(75, 50), snapToGrid(-75, 50)]).toEqual([
      50, -50, 100, -100,
    ]);
    expect(snapToGrid(-25.5, 0)).toBe(-25.5);
    const rand = rng(11);
    for (let i = 0; i < 2000; i++) {
      const g = [50, 100, 25, 300][Math.floor(rand() * 4)]!;
      const v = Math.round((rand() - 0.5) * 80000) / 2; // whole and half millimetres, halves of a grid step among them
      expect(snapToGrid(-v, g) || 0, `${v} on ${g}`).toBe(-snapToGrid(v, g) || 0);
    }
  });

  it("keeps a snapped coordinate on the same tick even below drawing precision", () => {
    for (const grid of [25.4, 0.1, 0.006, 0.001, 0.0000011]) {
      for (const sign of [1, -1]) {
        // At 0.0000011 mm the quotient of the 451st tick rounds slightly above 451.
        const once = snapToGrid(sign * 450.75 * grid, grid);
        expect(once).toBe(sign * 451 * grid);
        expect(snapToGrid(once, grid)).toBe(once);
        expect(snapToGrid(sign * 450.25 * grid, grid)).toBe(sign * 450 * grid);
      }
    }
    expect(snapToGrid(0.0004999, 0.001)).toBe(0.001);
    expect(snapToGrid(0.0004499, 0.0009)).toBe(0);
  });

  it("treats only offsets under a millionth of a mm as midpoint noise", () => {
    for (const sign of [1, -1]) {
      expect(snapToGrid(sign * 651.2999999999998, 100.2)).toBe(sign * 701.4);
      expect(snapToGrid(sign * 651.3, 100.2)).toBe(sign * 701.4);
      expect(snapToGrid(sign * 651.3000000000001, 100.2)).toBe(sign * 701.4);
      // The written decimal is just below half, within the same absolute tolerance.
      expect(snapToGrid(sign * 0.11699999999999999, 0.006)).toBe(sign * (20 * 0.006));
      for (const [grid, half, tick] of [
        [100.2, 651.3, 6],
        [25.4, 2832.1, 111],
        [0.006, 0.117, 19],
      ] as const) {
        for (const delta of [-0.00001, -0.000001, -0.0000009, 0.00001]) {
          const v = Number((half + delta).toFixed(7));
          expect(snapToGrid(sign * v, grid)).toBe(sign * (delta <= -0.000001 ? tick : tick + 1) * grid);
        }
      }
      // Construct ties in thousandths and check the chosen tick independently.
      for (const step of [100, 300, 1002, 100200]) {
        for (let i = 0; i < 30; i++) {
          const half = i * step + step / 2;
          for (const delta of [-1, 0, 1]) {
            const v = (sign * (half + delta)) / 1000;
            const expected = sign * (delta < 0 ? i : i + 1);
            expect(snapToGrid(v, step / 1000)).toBe(expected * (step / 1000));
          }
        }
      }
    }
  });

  /** One room at (x, y), w × h, mirrored about x = 0 when `mirror` is set. */
  const plan = (x: number, y: number, w: number, h: number, mirror: boolean): string =>
    `plan "m" {\n  units mm\n  grid 50\n  room id=r at (${mirror ? -(x + w) : x},${y}) size ${w}x${h} label "R"\n}\n`;
  const bbox = (src: string) => describePlan(src).rooms[0]!.bbox;

  it("the M.9 witness: a room at x = 25 on grid 50, and its mirror image", () => {
    expect(bbox(plan(25, 25, 3000, 3000, false))).toEqual({ x: 50, y: 50, w: 3000, h: 3000 });
    // The image of [50, 3050] about x = 0 is [−3050, −50]. It used to resolve to [−3000, 0].
    expect(bbox(plan(25, 25, 3000, 3000, true))).toEqual({ x: -3050, y: 50, w: 3000, h: 3000 });
  });

  it("a room on one side of the mirror line and its image resolve to mirror images, on and off a half step", () => {
    const rand = rng(12);
    let halves = 0;
    for (let i = 0; i < 60; i++) {
      // A room snaps its written corner and keeps its size, so its far edge follows the corner.
      // The law is for a room on one side of the mirror line: both its edges then round the
      // same way. A room that stands across the line has its written corner on the other side
      // in the image, and no rounding of a corner makes those two agree.
      const w = 50 * (20 + Math.floor(rand() * 100));
      const h = 50 * (20 + Math.floor(rand() * 100));
      const right = 25 * Math.floor(rand() * 400); // every other one is half a grid step
      const x = i % 2 === 0 ? right : -right - w;
      const y = 25 * Math.floor(rand() * 400) - 5000;
      if (x % 50 !== 0) halves++;
      const a = bbox(plan(x, y, w, h, false));
      const b = bbox(plan(x, y, w, h, true));
      expect({ x: -(b.x + b.w) || 0, y: b.y, w: b.w, h: b.h }, `room at (${x}, ${y}) ${w}x${h}`).toEqual({
        ...a,
        x: a.x || 0,
      });
    }
    expect(halves).toBeGreaterThan(10);
  });
});

describe("the rule is for one coordinate, not for a shape", () => {
  const bboxes = (src: string) => describePlan(src).rooms.map((r) => [r.bbox.x, r.bbox.x + r.bbox.w]);

  it("two rooms that meet on a half step on both sides of zero part, as RM-D135 rules", () => {
    // `a` snaps its written corner −1050 away from zero to −1100 and keeps its width, so it ends
    // at 1000; `b`'s corner 1050 snaps to 1100. Before, −1050 went toward +∞ to −1000 and the two
    // met at 1100. The behaviour is the ruling's; the CHANGELOG and the `grid` row say so.
    const src = `plan "z" {\n  units mm\n  grid 100\n  room id=a at (-1050,0) size 2100x3000\n  room id=b at (1050,0) size 2000x3000\n}\n`;
    expect(bboxes(src)).toEqual([
      [-1100, 1000],
      [1100, 3100],
    ]);
    // Written on the grid, they meet.
    expect(bboxes(src.replace("-1050", "-1100").replace("2100x", "2200x").replace("(1050", "(1100"))).toEqual([
      [-1100, 1100],
      [1100, 3100],
    ]);
  });

  it("a room and the room written at its mirror image need not be mirror images", () => {
    const room = (x: number) => `plan "z" {\n  units mm\n  grid 100\n  room id=r at (${x},0) size 2750x3000\n}\n`;
    // Written from 50 to 2800: the corner snaps to 100 and the width to 2800, so [100, 2900].
    expect(bboxes(room(50))).toEqual([[100, 2900]]);
    // Its image is written from −2800 to −50: the corner is on the grid, so [−2800, 0], which is
    // not the image of [100, 2900]. A corner and a size snap each on their own.
    expect(bboxes(room(-2800))).toEqual([[-2800, 0]]);
  });
});

describe("every printed coordinate and length rounds a half away from zero", () => {
  it("a message's millimetres, describe()'s figures and the 3D drawing's numbers are odd", () => {
    expect([mm(2.5), mm(-2.5), mm(-0.4)]).toEqual(["3", "-3", "0"]);
    expect([impactMm(2.5), impactMm(-2.5), impactMm(-0.4)]).toEqual(["3 mm", "-3 mm", "0 mm"]);
    expect([r2(0.125), r2(-0.125), r3(0.0625), r3(-0.0625)]).toEqual([0.13, -0.13, 0.063, -0.063]);
    expect([navR2(0.125), navR2(-0.125)]).toEqual([0.13, -0.13]);
    expect([drawingNum(0.0625), drawingNum(-0.0625), drawingNum(-0.0001)]).toEqual(["0.063", "-0.063", "0"]);
    const rand = rng(17);
    for (let i = 0; i < 500; i++) {
      const v = Math.round((rand() - 0.5) * 4000) / 8; // eighths: halves at every scale used here
      const neg = (s: string) => (s === "0" ? "0" : s.startsWith("-") ? s.slice(1) : `-${s}`);
      expect(mm(-v), String(v)).toBe(neg(mm(v)));
      expect(r2(-v) || 0, String(v)).toBe(-r2(v) || 0);
      expect(r3(-v) || 0, String(v)).toBe(-r3(v) || 0);
      expect(drawingNum(-v / 64), String(v)).toBe(neg(drawingNum(v / 64)));
    }
  });

  it("the language's round() is not the snap: it still sends a half toward +∞", () => {
    const value = (expr: string) =>
      describePlan(`plan "r" {\n  units mm\n  room id=r at (${expr}, 0) size 1000x1000\n}\n`).rooms[0]!.bbox.x;
    expect(value("round(2.5)")).toBe(3);
    expect(value("round(-2.5)")).toBe(-2);
  });
});

it("snaps the diagonal wall centre like its literal midpoint, including reflected and turned walls", () => {
  for (const [end, middle] of [
    ["3700,3400", "1850,1700"],
    ["-3700,3400", "-1850,1700"],
    ["-3400,3700", "-1700,1850"],
  ] as const) {
    const source = (where: string) => `plan "P" {
      grid 100
      wall id=w exterior thickness 200 { (0,0) (${end}) }
      door ${where} width 900
      window on w at 3400 width 700
    }`;
    const centre = source("on w at center");
    const literal = source(`at (${middle})`);
    expect(compile(centre).diagnostics).toEqual([]);
    expect(compile(literal).diagnostics.map((d) => d.code)).toEqual(["W_GRID_SNAPPED"]);
    expect(compile(centre).svg).toBe(compile(literal).svg);
    expect(lint(centre)).toMatchObject([{ code: "W_OPENING_OVERLAP", message: expect.stringContaining("48 mm") }]);
  }
});
