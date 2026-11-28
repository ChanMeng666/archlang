/**
 * `dims auto overall` on a facade with no axis-parallel wall (RM9.37): the overall chain measures
 * the DRAWN outer outline, at every rotation.
 *
 * A side that `probeSide` finds no wall line on reads the facade outline instead. That read used to
 * evaluate each wall's face LINE at the centreline's ends, which is exact for an infinite line and
 * lands metres past a finite wall's end once the wall is nearly perpendicular to the axis: a 4 m
 * square turned 1° printed 15500.32, and at 0.1° 118292.89. The extent now comes from each segment's
 * drawn face ends (the vertices of its wall's band near it), segment by segment, so how the walls
 * are grouped into statements and which way a ring runs change nothing. Witness lines are not
 * covered: they still read `facadeAt` as main does (the PR names the residue).
 *
 * The oracle here is independent of `src/geometry/band.ts`: each mitred corner is the intersection of
 * the two adjacent outer-face lines, solved in the test. For a ring with right-angle corners that is
 * also `describe().bbox_outer`, whose square caps meet exactly at the mitre there.
 */

import { describe as suite, expect, it } from "vitest";
import { compile, describe } from "../src/index.js";
import type { Scene } from "../src/scene.js";
import { fmt2 } from "../src/num-format.js";

type P = { x: number; y: number };

const T = 200;

/** A closed exterior ring through `pts`, with `dims auto overall`. */
const ring = (pts: readonly P[]): string => `plan "Skew" {
  units mm
  dims auto overall
  wall exterior thickness ${T} { ${pts.map((p) => `(${p.x},${p.y})`).join(" ")} close }
}
`;

/** A 4 m square turned `deg` degrees about its first corner, written to 0.01 mm. */
const square = (deg: number): P[] => {
  const r = (deg * Math.PI) / 180;
  const c = Math.cos(r);
  const s = Math.sin(r);
  const L = 4000;
  const q = (x: number, y: number): P => ({ x: Number(x.toFixed(2)), y: Number(y.toFixed(2)) });
  return [q(0, 0), q(L * c, L * s), q(L * c - L * s, L * s + L * c), q(-L * s, L * c)];
};

/** Each mitred OUTER corner of a closed ring: where the two adjacent outer-face lines meet. */
function outerCorners(pts: readonly P[]): P[] {
  const n = pts.length;
  let area2 = 0;
  for (let i = 0; i < n; i++) {
    const a = pts[i]!;
    const b = pts[(i + 1) % n]!;
    area2 += a.x * b.y - b.x * a.y;
  }
  // Left normal (−dy, dx) points outward when the signed area is negative.
  const out = area2 < 0 ? 1 : -1;
  const face = (i: number): { p: P; d: P } => {
    const a = pts[i]!;
    const b = pts[(i + 1) % n]!;
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    const d = { x: (b.x - a.x) / len, y: (b.y - a.y) / len };
    const h = (out * T) / 2;
    return { p: { x: a.x - d.y * h, y: a.y + d.x * h }, d };
  };
  const corners: P[] = [];
  for (let i = 0; i < n; i++) {
    const f = face((i + n - 1) % n);
    const g = face(i);
    const den = f.d.x * g.d.y - f.d.y * g.d.x;
    const t = ((g.p.x - f.p.x) * g.d.y - (g.p.y - f.p.y) * g.d.x) / den;
    corners.push({ x: f.p.x + t * f.d.x, y: f.p.y + t * f.d.y });
  }
  return corners;
}

const extent = (
  pts: readonly P[],
): { w: number; h: number; minX: number; maxX: number; minY: number; maxY: number } => {
  const xs = pts.map((p) => p.x);
  const ys = pts.map((p) => p.y);
  const [minX, maxX, minY, maxY] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  return { w: maxX - minX, h: maxY - minY, minX, maxX, minY, maxY };
};

/** The overall chain's two printed numbers (horizontal, vertical) and every dims-layer line. */
function overall(src: string): { h: string[]; v: string[]; lines: [P, P][] } {
  const { scene, errors } = compile(src, { noCache: true });
  expect(errors).toEqual([]);
  const h: string[] = [];
  const v: string[] = [];
  const lines: [P, P][] = [];
  for (const node of (scene as Scene).nodes) {
    if (node.layer !== "dims") continue;
    if (node.prim.t === "text") (node.prim.rotate ? v : h).push(node.prim.value);
    if (node.prim.t === "line") lines.push([node.prim.a, node.prim.b]);
  }
  return { h, v, lines };
}

/** Equal to the num-format rounding: the printed value is the oracle formatted, or within half a unit of it. */
const closeTo = (printed: string, mm: number): boolean =>
  printed === fmt2(mm) || Math.abs(Number(printed) - mm) <= 0.005 + 1e-9;

suite("dims auto overall measures the drawn outline at every rotation (RM9.37)", () => {
  for (const deg of [0, 0.1, 0.5, 1, 4.3, 10, 45, 89.9]) {
    it(`a closed 200 mm ring around a 4 m square turned ${deg}°`, () => {
      const pts = square(deg);
      const src = ring(pts);
      const truth = extent(outerCorners(pts));
      const { h, v } = overall(src);
      expect(h).toHaveLength(1);
      expect(v).toHaveLength(1);
      expect(closeTo(h[0]!, truth.w), `${h[0]} vs ${truth.w}`).toBe(true);
      expect(closeTo(v[0]!, truth.h), `${v[0]} vs ${truth.h}`).toBe(true);
      // Right-angle corners: the square-capped box `describe()` reports meets the mitre exactly.
      const bo = describe(src).bbox_outer;
      expect(closeTo(h[0]!, bo.w)).toBe(true);
      expect(closeTo(v[0]!, bo.h)).toBe(true);
    });
  }

  it("the card's minimal repro prints the outline, not 15500.32", () => {
    const pts = [
      { x: 0, y: 0 },
      { x: 4000, y: 70 },
      { x: 3930, y: 4070 },
      { x: -70, y: 4000 },
    ];
    const { h, v } = overall(ring(pts));
    expect(h).toEqual(["4273.47"]);
    expect(v).toEqual(["4273.47"]);
    expect(describe(ring(pts)).bbox_outer.w.toFixed(2)).toBe("4273.47");
  });

  it("one skewed wall among orthogonal ones: the skewed side reads its own mitred corner", () => {
    // The east wall leans 100 mm over 4 m; the other three are axis-parallel, so the probe still
    // finds the west, north and south walls and only the east side reads the outline.
    const pts = [
      { x: 0, y: 0 },
      { x: 6000, y: 0 },
      { x: 6100, y: 4000 },
      { x: 0, y: 4000 },
    ];
    const truth = extent(outerCorners(pts));
    const { h, v } = overall(ring(pts));
    expect(closeTo(h[0]!, truth.w), `${h[0]} vs ${truth.w}`).toBe(true);
    expect(v).toEqual(["4200"]);
    // Not a right angle at the east corners, so the mitre is not the square cap: the chain follows
    // the drawing, not `bbox_outer`.
    expect(truth.w).not.toBeCloseTo(describe(ring(pts)).bbox_outer.w, 2);
  });

  it("a ring with a curved edge prints the same overall mirrored, transposed, or both", () => {
    // Review round 1's cove: three straight walls and an arc. Reading only one end of each band
    // edge made the mirror image print a different width.
    const cove = (sx: 1 | -1, sy: 1 | -1, swap: boolean): string => {
      const p = (x: number, y: number): string => {
        const [u, w] = swap ? [y, x] : [x, y];
        return `(${sx * u},${sy * w})`;
      };
      // An odd number of reflections reverses the turn, so the arc's sense flips with it.
      const sense = (sx * sy === 1) !== swap ? "ccw" : "cw";
      return `plan "P" {
  units mm
  dims auto overall
  wall exterior thickness 200 { ${p(0, 0)} ${p(6000, 200)} ${p(5800, 4200)} arc ${p(-200, 4000)} radius 5000 ${sense} close }
}
`;
    };
    const base = overall(cove(1, 1, false));
    const straight = base.h.filter((t) => !t.startsWith("R"));
    const across = base.v.filter((t) => !t.startsWith("R"));
    for (const [sx, sy] of [
      [-1, 1],
      [1, -1],
      [-1, -1],
    ] as const) {
      const m = overall(cove(sx, sy, false));
      expect(m.h.filter((t) => !t.startsWith("R"))).toEqual(straight);
      expect(m.v.filter((t) => !t.startsWith("R"))).toEqual(across);
    }
    for (const [sx, sy] of [
      [1, 1],
      [1, -1],
    ] as const) {
      const t = overall(cove(sx, sy, true));
      expect(t.h.filter((x) => !x.startsWith("R"))).toEqual(across);
      expect(t.v.filter((x) => !x.startsWith("R"))).toEqual(straight);
    }
  });

  it("how the walls are grouped into statements does not move the overall", () => {
    // Review round 1's stepped plan with a garden run off its south-west corner, written as one
    // polyline and as two walls. The garden run lies outside the measured rooms in both.
    const rooms = `  room id=a at (0,0) size 2000x5000 label "A"
  room id=b at (2000,0) size 4000x4000 label "B"`;
    const joined = `plan "P" {
  units mm
  dims auto overall
${rooms}
  wall id=x exterior thickness 200 { (-3000,9000) (-3000,5000) (0,5000) (0,0) (6000,0) (6000,4000) (2000,4000) (2000,5000) (0,5000) }
}
`;
    const split = `plan "P" {
  units mm
  dims auto overall
${rooms}
  wall id=g exterior thickness 200 { (-3000,9000) (-3000,5000) (0,5000) }
  wall id=x exterior thickness 200 { (0,5000) (0,0) (6000,0) (6000,4000) (2000,4000) (2000,5000) (0,5000) }
}
`;
    for (const src of [joined, split]) {
      const { h, v } = overall(src);
      expect(h).toEqual(["6200"]);
      expect(v).toEqual(["5200"]);
    }
  });
});
