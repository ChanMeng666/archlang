/**
 * With no `grid`, a stored coordinate or length is the double the source evaluates to, bit for bit
 * (cards RM1.5a/b, second review): nothing takes "float noise" off it. A reading that rounded one
 * value and not the value it must meet turned plans that draw into errors, so these plans are held
 * to what `main` gives them: the sums stay sums (`8191.999999999999`, `6600.000000000001`). Rooms
 * placed left of or above another keep their sums too, and share the edge they stand against (RM9.595).
 */

import { describe, expect, it } from "vitest";
import { compile, describe as describePlan, parse } from "../src/index.js";
import { resolve } from "../src/resolve-full.js";
import { rng } from "./helpers/order-shuffle.js";

const HEAD = `plan "t" {\n  units mm\n`;
const codes = (src: string): string[] => compile(src, { noCache: true }).diagnostics.map((d) => d.code ?? "");
const boxes = (src: string) => describePlan(src).rooms.map((r) => [r.bbox.x, r.bbox.y, r.bbox.w, r.bbox.h]);
const walls = (src: string) => {
  const { ir, diagnostics } = resolve(parse(src).plan!);
  expect(diagnostics).toEqual([]);
  return ir.walls.map((w) => w.points.map((p) => [p.x, p.y]));
};

type Dir = "right" | "left" | "down" | "up";
const strip = (dir: Dir, at: string, first: string): string => {
  const cross = dir === "right" || dir === "left" ? "height" : "width";
  return `${HEAD}  strip ${dir} at ${at} gap 0 ${cross} 3000 {\n    room id=r0 size ${first}\n    room id=r1 size 1638.4\n    room id=r2 size 819.2\n    room id=r3 size 2000\n  }\n  walls from rooms exterior 200 partition 100\n}\n`;
};
const A = 5734.4;
const B = A + 1638.4; // 7372.799999999999
const C = B + 819.2; // 8191.999999999999, within noise of 8192

describe("a strip whose shared edges are sums a few ulps off a whole", () => {
  it("right and down tile, each room starting on the sum before it", () => {
    expect(C).not.toBe(8192);
    expect(codes(strip("right", "(0,0)", "5734.4"))).toEqual([]);
    expect(boxes(strip("right", "(0,0)", "5734.4"))).toEqual([
      [0, 0, A, 3000],
      [A, 0, 1638.4, 3000],
      [B, 0, 819.2, 3000],
      [C, 0, 2000, 3000],
    ]);
    expect(codes(strip("down", "(0,0)", "5734.4"))).toEqual([]);
    expect(boxes(strip("down", "(0,0)", "5734.4"))).toEqual([
      [0, 0, 3000, A],
      [0, A, 3000, 1638.4],
      [0, B, 3000, 819.2],
      [0, C, 3000, 2000],
    ]);
  });

  it("left and up tile too: each room keeps `x − w`, and ends on the edge it stands against (RM9.595)", () => {
    // `x − w + w` is not `x` in doubles, so the sum missed the edge by one step and the rooms were
    // refused as not tiling. The position and the size are what they were.
    const [p0, p1] = [-A, -A - 1638.4];
    const p2 = p1 - 819.2;
    expect([p0 + A === 0, p1 + 1638.4 === p0, p2 + 819.2 === p1]).toContain(false);
    expect(codes(strip("left", "(0,0)", "5734.4"))).toEqual([]);
    expect(boxes(strip("left", "(0,0)", "5734.4"))).toEqual([
      [p0, 0, A, 3000],
      [p1, 0, 1638.4, 3000],
      [p2, 0, 819.2, 3000],
      [p2 - 2000, 0, 2000, 3000],
    ]);
    expect(codes(strip("up", "(0,0)", "5734.4"))).toEqual([]);
    expect(boxes(strip("up", "(0,0)", "5734.4"))).toEqual([
      [0, p0, 3000, A],
      [0, p1, 3000, 1638.4],
      [0, p2, 3000, 819.2],
      [0, p2 - 2000, 3000, 2000],
    ]);
  });

  it("an origin off the lattice and a first room written as a product tile", () => {
    const src = strip("right", "(0.1,0)", "12000 * 0.55");
    const w = 12000 * 0.55; // 6600.000000000001
    expect(codes(src)).toEqual([]);
    expect(boxes(src)).toEqual([
      [0.1, 0, w, 3000],
      [0.1 + w, 0, 1638.4, 3000],
      [0.1 + w + 1638.4, 0, 819.2, 3000],
      [0.1 + w + 1638.4 + 819.2, 0, 2000, 3000],
    ]);
  });
});

describe("a wall written on a room's edge stands on that edge", () => {
  const rooms = `  room id=r0 at (0,0) size 5734.4x3000\n  room id=r1 right-of r0 size 1638.4x3000\n  room id=r2 right-of r1 size 819.2x3000\n  room id=r3 right-of r2 size 2000x3000\n`;

  it("a wall from (r2.right, r2.top) to (r2.right, r2.bottom) is one wall, on the sum", () => {
    const src = `${HEAD}${rooms}  wall partition thickness 100 { (r2.right, r2.top) (r2.right, r2.bottom) }\n}\n`;
    expect(codes(src)).toEqual([]);
    expect(walls(src)).toEqual([
      [
        [C, 0],
        [C, 3000],
      ],
    ]);
    expect(describePlan(src).rooms[3]!.bbox.x).toBe(C);
  });

  it("a wall between a room and a placed room, both written with one product, is drawn", () => {
    const src = `${HEAD}  component unit() {\n    room id=main at (0,0) size 3000x3000\n  }\n  room id=r at (0,0) size 12000 * 0.55 x 3000\n  place unit() as u at (12000 * 0.55, 0)\n  wall partition thickness 100 between r and u.main\n}\n`;
    const w = 12000 * 0.55;
    expect(w).not.toBe(6600);
    expect(codes(src)).toEqual([]);
    expect(walls(src)).toEqual([
      [
        [w, 0],
        [w, 3000],
      ],
    ]);
  });
});

describe("rooms of decimal sizes written one against the next", () => {
  it("left of and above: every edge two rooms share is one line, for each thing that derives from it (RM9.595)", () => {
    const rand = rng(595);
    let missed = 0;
    for (let i = 0; i < 160; i++) {
      const n = 2 + Math.floor(rand() * 6);
      const sizes = Array.from({ length: n }, () =>
        rand() < 0.5 ? Math.round((1200 + rand() * 5000) * 10) / 10 : 409.6 * (3 + Math.floor(rand() * 12)),
      );
      const [dir, rel, side, beside, far] =
        i % 2 === 0 ? ["left", "left-of", "top", "below", "right"] : ["up", "above", "left", "right-of", "bottom"];
      const x = Math.round(rand() * 200_000 - 100_000) / 10;
      const size = (v: number) => (dir === "left" ? `${v}x3000.3` : `3000.3x${v}`);
      const asStrip = i % 4 < 2;
      const rooms = asStrip
        ? `  strip ${dir} at (${x},${x}) gap 0 ${dir === "left" ? "height" : "width"} 3000.3 {\n${sizes.map((v, k) => `    room id=r${k} size ${v}`).join("\n")}\n  }`
        : sizes
            .map((v, k) => `  room id=r${k} ${k === 0 ? `at (${x},${x})` : `${rel} r${k - 1}`} size ${size(v)}`)
            .join("\n");
      // A room of the same extent beside the second one ends where that one ends.
      const body = `${rooms}\n  room id=ex ${beside} r1 size ${size(sizes[1]!)}\n`;
      const door = `  door on r1.${side} at center width 800\n  door between r0 and r1 at center width 800\n`;
      const all = sizes.map((_, k) => `r${k}`).join(" ");
      for (const walls of [
        "  walls from rooms exterior 200 partition 100\n",
        `  wall id=p partition thickness 100 between r0 and r1\n  wall exterior thickness 200 around [${all} ex]\n`,
      ]) {
        const src = `${HEAD}${body}${walls}${door}}\n`;
        expect(codes(src), src).toEqual([]);
      }
      const { ir } = resolve(
        parse(
          `${HEAD}${body}  wall garden thickness 50 { (r1.${far}, 0) (r0.${side === "top" ? "left" : "top"}, 0) (0, 50) }\n}\n`,
        ).plan!,
      );
      const [a, b] = ir.walls[0]!.points;
      expect(a!.x).toBe(b!.x);
      const r = describePlan(`${HEAD}${body}}\n`).rooms;
      const at = (k: number) => (dir === "left" ? r[k]!.bbox.x : r[k]!.bbox.y);
      for (let k = 1; k < n; k++) if (at(k) + sizes[k]! !== at(k - 1)) missed++;
    }
    // Not vacuous: many of these sums miss the edge.
    expect(missed).toBeGreaterThan(60);
  }, 30_000);

  it("2 to 8 rooms tile: each starts on the float sum the last ends on", () => {
    const rand = rng(31);
    for (let i = 0; i < 120; i++) {
      const n = 2 + Math.floor(rand() * 7);
      const sizes = Array.from({ length: n }, () =>
        rand() < 0.5 ? Math.round((600 + rand() * 5000) * 10) / 10 : 409.6 * (1 + Math.floor(rand() * 14)),
      );
      const dir = i % 2 === 0 ? "right-of" : "below";
      const size = (v: number) => (dir === "right-of" ? `${v}x3000` : `3000x${v}`);
      const rooms = sizes.map((v, k) =>
        k === 0 ? `  room id=r0 at (0,0) size ${size(v)}` : `  room id=r${k} ${dir} r${k - 1} size ${size(v)}`,
      );
      const src = `${HEAD}${rooms.join("\n")}\n  walls from rooms exterior 200 partition 100\n}\n`;
      expect(codes(src), src).toEqual([]);
      let edge = 0;
      describePlan(src).rooms.forEach((r, k) => {
        const at = dir === "right-of" ? r.bbox.x : r.bbox.y;
        expect(at, `${src} room ${k}`).toBe(edge);
        edge = at + sizes[k]!;
      });
    }
  });
});
