/**
 * `polygonsOverlap` (`src/geometry/polygon.ts`) on rings whose every vertex and edge midpoint lies
 * on the other's boundary (backlog SR.26). Two identical outlines and a rectangle filling one arm
 * of an L overlap; two rings that share only an edge or a vertex do not. The answer is the same
 * whichever ring comes first, whichever way each winds, and under every turn, mirror and move of the
 * pair, at quarter turns exactly and at any other angle to within `VERTEX_EPS`.
 * `test/helpers/interiors-meet.ts` decides each case by area, sharing none of the function's cases.
 */

import { describe, expect, it } from "vitest";
import type { Point } from "../src/ast.js";
import { polygonsOverlap } from "../src/geometry/polygon.js";
import { compile } from "../src/index.js";
import { interiorsMeet } from "./helpers/interiors-meet.js";

const ring = (...xy: number[]): Point[] => {
  const out: Point[] = [];
  for (let i = 0; i < xy.length; i += 2) out.push({ x: xy[i]!, y: xy[i + 1]! });
  return out;
};
const rect = (x: number, y: number, w: number, h: number): Point[] => ring(x, y, x + w, y, x + w, y + h, x, y + h);

const L = ring(0, 0, 4000, 0, 4000, 2000, 2000, 2000, 2000, 4000, 0, 4000);

/** [name, a, b, overlap?] — each pair at mm scale. */
const CASES: Array<[string, Point[], Point[], boolean]> = [
  ["identical L", L, L, true],
  ["a rectangle filling the L's upright arm", L, rect(0, 0, 2000, 4000), true],
  ["a rectangle filling the L's lower arm", L, rect(0, 0, 4000, 2000), true],
  ["a square in the L's corner, flush on two sides", L, rect(0, 0, 2000, 2000), true],
  ["identical rectangles", rect(0, 0, 3000, 2000), rect(0, 0, 3000, 2000), true],
  ["nested, clear of every edge", L, rect(500, 500, 1000, 1000), true],
  ["the room in the L's notch: two shared edges", L, rect(2000, 2000, 2000, 2000), false],
  ["a room beside the L: one shared edge", L, rect(4000, 0, 2000, 2000), false],
  ["a room at the L's corner: one shared vertex", L, rect(4000, 2000, 2000, 2000), false],
  ["collinear edges meeting at one vertex", L, rect(4000, -2000, 2000, 2000), false],
  ["apart", L, rect(5000, 5000, 1000, 1000), false],
];

const reversed = (r: readonly Point[]): Point[] => [...r].reverse();

/** Every quarter turn and mirror (a signed permutation), then a move; exact in binary64. */
const D4: Array<(p: Point) => Point> = [
  (p) => ({ x: p.x, y: p.y }),
  (p) => ({ x: -p.y, y: p.x }),
  (p) => ({ x: -p.x, y: -p.y }),
  (p) => ({ x: p.y, y: -p.x }),
  (p) => ({ x: -p.x, y: p.y }),
  (p) => ({ x: p.x, y: -p.y }),
  (p) => ({ x: p.y, y: p.x }),
  (p) => ({ x: -p.y, y: -p.x }),
];
const MOVES: Point[] = [
  { x: 0, y: 0 },
  { x: 12_345, y: -6_789 },
  { x: 2 ** 23, y: 2 ** 22 },
];
/** Turns off the quarter, where shared edges agree only to a rounding (~1e-12 mm). */
const ANGLES = [0.3, 1.1, 2.5, -0.77];
const turned =
  (theta: number, by: Point) =>
  (p: Point): Point => ({
    x: p.x * Math.cos(theta) - p.y * Math.sin(theta) + by.x,
    y: p.x * Math.sin(theta) + p.y * Math.cos(theta) + by.y,
  });

describe("polygonsOverlap on flush-aligned rings (SR.26)", () => {
  for (const [name, a, b, want] of CASES) {
    it(`${name}: ${want ? "overlap" : "no overlap"}, in either order and either winding`, () => {
      // The oracle agrees, and can say no: half the table is its "no".
      expect(interiorsMeet(a, b)).toBe(want);
      for (const [p, q] of [
        [a, b],
        [b, a],
        [reversed(a), b],
        [a, reversed(b)],
        [reversed(a), reversed(b)],
      ] as const) {
        expect(polygonsOverlap(p, q)).toBe(want);
      }
    });
  }

  it("the same answer under every quarter turn, mirror and move of the pair", () => {
    let checked = 0;
    for (const [name, a, b, want] of CASES) {
      for (const g of D4) {
        for (const t of MOVES) {
          const move = (p: Point): Point => {
            const q = g(p);
            return { x: q.x + t.x, y: q.y + t.y };
          };
          expect(polygonsOverlap(a.map(move), b.map(move)), `${name} ${t.x}`).toBe(want);
          expect(polygonsOverlap(b.map(move), a.map(move))).toBe(want);
          checked++;
        }
      }
    }
    expect(checked).toBe(CASES.length * D4.length * MOVES.length);
  });

  it("the same answer at angles off the quarter, where the shared edges agree only to a rounding", () => {
    for (const [name, a, b, want] of CASES) {
      for (const theta of ANGLES) {
        const f = turned(theta, { x: 1234.5678, y: -987.25 });
        expect(polygonsOverlap(a.map(f), b.map(f)), `${name} ${theta}`).toBe(want);
        expect(polygonsOverlap(b.map(f), reversed(a.map(f)))).toBe(want);
      }
    }
  });

  it("residue: two rings that each pass through the other's vertices still read as apart", () => {
    // Two parallelograms whose overlap is the 3 m square (3000..6000)²: every crossing is a touch at
    // a vertex inside the other ring's edge, no run is shared and no vertex or midpoint is strictly
    // inside. Pinned as it stands so the fix (an edge entering the other ring at such a vertex,
    // `docs/backlog.md`) flips it on purpose.
    const a = ring(3000, 3000, 9000, 3000, 6000, 6000, 0, 6000);
    const b = ring(6000, 3000, 6000, 9000, 3000, 6000, 3000, 0);
    expect(interiorsMeet(a, b)).toBe(true);
    expect(polygonsOverlap(a, b)).toBe(false);
  });
});

describe("W_ROOM_OVERLAP on flush polygon rooms (SR.26)", () => {
  const codes = (body: string): Array<string | undefined> =>
    compile(`plan "P" {\n  units mm\n${body}\n}\n`, { noCache: true }).diagnostics.map((d) => d.code);
  const lRoom = (id: string) => `  room id=${id} polygon (0,0) (4000,0) (4000,2000) (2000,2000) (2000,4000) (0,4000)`;

  it("two identical L rooms overlap, as two identical rectangles do", () => {
    expect(codes(`${lRoom("a")}\n${lRoom("b")}`)).toContain("W_ROOM_OVERLAP");
    expect(codes("  room id=a at (0,0) size 3000x2000\n  room id=b at (0,0) size 3000x2000")).toContain(
      "W_ROOM_OVERLAP",
    );
  });

  it("a rectangle room filling one arm of an L room overlaps it", () => {
    expect(codes(`${lRoom("a")}\n  room id=b at (0,0) size 2000x4000`)).toContain("W_ROOM_OVERLAP");
    expect(codes(`${lRoom("a")}\n  room id=b at (0,0) size 4000x2000`)).toContain("W_ROOM_OVERLAP");
  });

  it("the room in the L's notch and the room beside it do not", () => {
    const c = codes(`${lRoom("a")}\n  room id=b at (2000,2000) size 2000x2000\n  room id=c at (4000,0) size 2000x2000`);
    expect(c).not.toContain("W_ROOM_OVERLAP");
  });
});
