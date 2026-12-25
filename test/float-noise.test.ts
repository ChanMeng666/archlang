/**
 * With no `grid`, a computed coordinate loses its float noise and nothing else (backlog E.11, card
 * RM1.5b): a value within 16 ulps of a multiple of 2⁻¹⁰ mm resolves to that multiple, so
 * `12000 * 0.55` is 6600. The translation law it buys is in `test/equivariance-corpus.test.ts`
 * ("closed classes"); a coordinate really off the lattice is that file's `float-translation` witness.
 */

import { describe, expect, it } from "vitest";
import { compile, describe as describePlan } from "../src/index.js";
import { denoise, MODEL_QUANTUM_MM } from "../src/num-format.js";
import { rng } from "./helpers/order-shuffle.js";

describe("with no grid, a computed value loses its float noise and nothing else (E.11)", () => {
  it("denoise takes a value within noise of the lattice onto it, and is odd", () => {
    expect(MODEL_QUANTUM_MM).toBe(2 ** -10);
    expect(12000 * 0.55).not.toBe(6600);
    expect(denoise(12000 * 0.55)).toBe(6600);
    expect(denoise(-(12000 * 0.55))).toBe(-6600);
    expect(denoise(0.1 + 0.2 + 0.2)).toBe(0.5);
    // On the lattice already: returned as it is.
    expect([denoise(0.5), denoise(-1234.25), denoise(33554432), denoise(0)]).toEqual([0.5, -1234.25, 33554432, 0]);
    expect(denoise(1e308)).toBe(1e308);
    expect(Number.isNaN(denoise(Number.NaN))).toBe(true);
  });

  it("nothing but 0 reads as 0: a tiny or subnormal coordinate is not noise", () => {
    expect([denoise(2 ** -1074), denoise(-(2 ** -1074)), denoise(1e-17), denoise(2 ** -40)]).toEqual([
      2 ** -1074,
      -(2 ** -1074),
      1e-17,
      2 ** -40,
    ]);
  });

  it("a value really off the lattice is not moved: thirds still sum to their whole", () => {
    const third = 1000 / 3;
    expect([denoise(third), denoise(0.1), denoise(-0.1), denoise(6600.000001)]).toEqual([
      third,
      0.1,
      -0.1,
      6600.000001,
    ]);
    expect(denoise(third) + denoise(third) + denoise(third)).toBe(1000);
    const rand = rng(13);
    for (let i = 0; i < 2000; i++) {
      const v = (rand() - 0.5) * 2 ** 26;
      const d = denoise(v);
      expect(denoise(-v)).toBe(-d || 0);
      // Either untouched, or moved by no more than the noise bound onto a lattice point.
      if (d !== v) {
        expect(Math.abs(d - v)).toBeLessThanOrEqual(Math.abs(d) * 2 ** -48);
        expect(d / MODEL_QUANTUM_MM).toBe(Math.round(d / MODEL_QUANTUM_MM));
        expect(d + 20000 - 20000).toBe(d);
      }
      expect(denoise(d)).toBe(d);
    }
  });

  it("a computed position an ulp off its value resolves to the value, and a third stays a third", () => {
    const src = `plan "w" {\n  units mm\n  room id=r at (12000 * 0.55, 1000 / 3) size 2000x4000 label "R"\n}\n`;
    expect(describePlan(src).rooms[0]!.bbox).toEqual({ x: 6600, y: 1000 / 3, w: 2000, h: 4000 });
  });
});

describe("noise comes off what is written, never off a position derived from it", () => {
  const strip = (sizes: readonly number[], dir: "right-of" | "below"): string => {
    const size = (v: number) => (dir === "right-of" ? `${v}x3000` : `3000x${v}`);
    const rooms = sizes.map((v, i) =>
      i === 0 ? `  room id=r0 at (0,0) size ${size(v)}` : `  room id=r${i} ${dir} r${i - 1} size ${size(v)}`,
    );
    return `plan "t" {\n  units mm\n${rooms.join("\n")}\n  walls from rooms exterior 200 partition 100\n}\n`;
  };
  const errors = (src: string) => compile(src, { noCache: true }).diagnostics.filter((d) => d.severity === "error");

  it("the witness: four rooms whose shared edge is the sum 8191.999999999999 still tile", () => {
    // 5734.4 + 1638.4 + 819.2 is 8191.999999999999 in doubles, within noise of 8192. While the
    // snap itself took noise off, the fourth room's corner became 8192 and no longer met the
    // third room's edge, which is the unrounded sum: E_ROOMS_NOT_TILING on a plan that tiled.
    const src = strip([5734.4, 1638.4, 819.2, 2000], "right-of");
    expect(errors(src)).toEqual([]);
    const xs = describePlan(src).rooms.map((r) => r.bbox.x);
    expect(xs).toEqual([0, 5734.4, 5734.4 + 1638.4, 5734.4 + 1638.4 + 819.2]);
    expect(xs[3]).not.toBe(8192);
  });

  it("2 to 8 rooms of decimal sizes, one against the next, tile: each starts where the last ends", () => {
    const rand = rng(31);
    let noisy = 0;
    for (let i = 0; i < 120; i++) {
      const n = 2 + Math.floor(rand() * 7);
      // Tenths of a millimetre, and multiples of 0.2 × 2^k, whose sums land a few ulps off a whole.
      const sizes = Array.from({ length: n }, () =>
        rand() < 0.5 ? Math.round((600 + rand() * 5000) * 10) / 10 : 409.6 * (1 + Math.floor(rand() * 14)),
      );
      const dir = i % 2 === 0 ? "right-of" : "below";
      const src = strip(sizes, dir);
      expect(errors(src), src).toEqual([]);
      const rooms = describePlan(src).rooms;
      let edge = 0;
      rooms.forEach((r, k) => {
        const at = dir === "right-of" ? r.bbox.x : r.bbox.y;
        expect(at, `${src} room ${k}`).toBe(edge);
        edge = at + sizes[k]!;
        if (denoise(edge) !== edge) noisy++;
      });
    }
    // The law bites: some of those shared edges are sums the noise bound would have moved.
    expect(noisy).toBeGreaterThan(5);
  });
});
