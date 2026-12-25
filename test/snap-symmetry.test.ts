/**
 * Rounding is odd-symmetric (backlog M.9 / plan-soundness PS0.26, ruled by RM-D135; card RM1.5b):
 * a half goes away from zero in the grid snap and in every printed number, so a plan and its mirror
 * image snap and print as mirror images. `Math.round` sends a half toward +∞, which gave a room at
 * x = 25 on `grid 50` the corner 50 and its mirror image at −25 the corner 0.
 */

import { describe, expect, it } from "vitest";
import { describe as describePlan } from "../src/index.js";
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
