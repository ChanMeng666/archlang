/**
 * `dims auto overall` on a facade with no axis-parallel wall (RM9.37): the overall chain measures
 * the DRAWN outer outline, at every rotation.
 *
 * A side that `probeSide` finds no wall line on reads the facade outline instead. That read used to
 * evaluate each wall's face LINE at the centreline's ends, which is exact for an infinite line and
 * lands metres past a finite wall's end once the wall is nearly perpendicular to the axis: the
 * card's repro (a 4 m square turned about 1°) printed 15500.32, a true 1° square 15528.87, and 0.1°
 * 118613.06. Each facing segment now reads its own two DRAWN faces (`wallBand`'s), clipped to the
 * measured span and read on the face, so how the walls are grouped into statements, and where a run
 * has a vertex, change nothing. Witness lines are not covered: they still read `facadeAt` as main
 * does (the PR names the residue).
 *
 * KNOWN RESIDUE, accepted by the coordinator for this PR: below 2° the printed overall may fall
 * short of the drawn outline, by at most 1.23 mm on this 200 mm ring (measured over 0.02° steps;
 * worst at 0.72°). On a ring with no rooms the measured span is the centreline
 * extent, and clipping to it trims the tip of the near-axis corner mitre, which stands just past it.
 * At 0° there is no tip, and from 2° up a steeper neighbour's face reaches the corner inside the
 * span, so both are exact. The repro prints 4272.48 against the outline's 4273.47.
 *
 * The oracle here is independent of `src/geometry/band.ts`: each mitred corner is the intersection of
 * the two adjacent outer-face lines, solved in the test. For a ring with right-angle corners that is
 * also `describe().bbox_outer`, whose square caps meet exactly at the mitre there.
 */

import { resolvePlan } from "../src/resolve-full.js";
import { describe as suite, expect, it } from "vitest";
import { compile, describe } from "../src/index.js";
import type { Scene } from "../src/scene.js";
import { fmt2 } from "../src/num-format.js";
import { facadeProfile } from "../src/facade.js";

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

/** Within `mm` of the oracle, beyond the num-format rounding. */
const within = (printed: string, oracle: number, mm: number): boolean =>
  Math.abs(Number(printed) - oracle) <= mm + 0.005;

suite("dims auto overall measures the drawn outline at every rotation (RM9.37)", () => {
  for (const deg of [0, 0.1, 0.5, 1, 4.3, 10, 45, 89.9]) {
    it(`a closed 200 mm ring around a 4 m square turned ${deg}°`, () => {
      const pts = square(deg);
      const src = ring(pts);
      const truth = extent(outerCorners(pts));
      const { h, v } = overall(src);
      expect(h).toHaveLength(1);
      expect(v).toHaveLength(1);
      // Exact at 0° and from 2° up; below 2° the clipped mitre tip may cost up to 1.25 mm (the header).
      const near = (deg > 0 && deg < 2) || (deg > 88 && deg < 90);
      const ok = (printed: string, mm: number): boolean => (near ? within(printed, mm, 1.25) : closeTo(printed, mm));
      expect(ok(h[0]!, truth.w), `${h[0]} vs ${truth.w}`).toBe(true);
      expect(ok(v[0]!, truth.h), `${v[0]} vs ${truth.h}`).toBe(true);
      // Never more than the outline: the clip only trims.
      expect(Number(h[0]!)).toBeLessThanOrEqual(truth.w + 0.005);
      expect(Number(v[0]!)).toBeLessThanOrEqual(truth.h + 0.005);
      // Right-angle corners: the square-capped box `describe()` reports meets the mitre exactly.
      const bo = describe(src).bbox_outer;
      expect(ok(h[0]!, bo.w)).toBe(true);
      expect(ok(v[0]!, bo.h)).toBe(true);
    });
  }

  it("the card's minimal repro prints the outline less the clipped mitre tip, not 15500.32", () => {
    const pts = [
      { x: 0, y: 0 },
      { x: 4000, y: 70 },
      { x: 3930, y: 4070 },
      { x: -70, y: 4000 },
    ];
    const { h, v } = overall(ring(pts));
    // KNOWN RESIDUE (the header): 4272.48 against the drawn outline's 4273.47.
    expect(h).toEqual(["4272.48"]);
    expect(v).toEqual(["4272.48"]);
    expect(describe(ring(pts)).bbox_outer.w.toFixed(2)).toBe("4273.47");
  });

  it("one skewed wall among orthogonal ones: the skewed side reads its face at the measured span", () => {
    // The east wall leans 100 mm over 4 m; the other three are axis-parallel, so the probe still
    // finds the west, north and south walls and only the east side reads the outline. Its face is
    // read where the measured span (the centreline extent, 0..4000) ends: 6300.03, what main
    // printed too, which is the same residue as the header's. The south-east mitre stands 100 mm
    // further along the lean, past the span, at 6302.53.
    const pts = [
      { x: 0, y: 0 },
      { x: 6000, y: 0 },
      { x: 6100, y: 4000 },
      { x: 0, y: 4000 },
    ];
    const truth = extent(outerCorners(pts));
    const { h, v } = overall(ring(pts));
    expect(h).toEqual(["6300.03"]);
    expect(truth.w.toFixed(2)).toBe("6302.53");
    expect(v).toEqual(["4200"]);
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

  it("a run past the rooms reads the same as one segment, with a vertex, or as two walls (review q13)", () => {
    // Review round 2's q13: a 4 m run leaving the plan's north-west corner, turned 0°, 1° and 10°,
    // written as one segment (A), with a vertex where it leaves the rooms (B), and as two walls (C).
    const turn = (deg: number) => {
      const r = (deg * Math.PI) / 180;
      const c = Math.cos(r);
      const s = Math.sin(r);
      return (x: number, y: number): string => `(${(x * c - y * s).toFixed(2)},${(x * s + y * c).toFixed(2)})`;
    };
    for (const deg of [0, 1, 10]) {
      const q = turn(deg);
      const rooms = `  room id=a polygon ${q(0, 0)} ${q(2000, 0)} ${q(2000, 5000)} ${q(0, 5000)} label "A"
  room id=b polygon ${q(2000, 0)} ${q(6000, 0)} ${q(6000, 4000)} ${q(2000, 4000)} label "B"`;
      const shell = `${q(0, 0)} ${q(6000, 0)} ${q(6000, 4000)} ${q(2000, 4000)} ${q(2000, 5000)} ${q(0, 5000)}`;
      const plan = (walls: string): string => `plan "P" {\n  units mm\n  dims auto overall\n${rooms}\n${walls}\n}\n`;
      const a = overall(plan(`  wall id=x exterior thickness 200 { ${q(0, 9000)} ${shell} }`));
      const b = overall(plan(`  wall id=x exterior thickness 200 { ${q(0, 9000)} ${q(0, 5000)} ${shell} }`));
      const c = overall(
        plan(
          `  wall id=n exterior thickness 200 { ${q(0, 9000)} ${q(0, 5000)} }\n  wall id=x exterior thickness 200 { ${q(0, 5000)} ${shell} }`,
        ),
      );
      for (const o of [b, c]) {
        expect(within(o.h[0]!, Number(a.h[0]!), 0.01), `${deg}°: ${o.h} vs ${a.h}`).toBe(true);
        expect(within(o.v[0]!, Number(a.v[0]!), 0.01), `${deg}°: ${o.v} vs ${a.v}`).toBe(true);
      }
    }
  });

  it("a garden wall leaving a corner does not jump as its start crosses the rooms' edge (review q2)", () => {
    const at = (x: number): string => `plan "P" {
  units mm
  dims auto overall
  room id=a at (0,0) size 2000x5000 label "A"
  room id=b at (2000,0) size 4000x4000 label "B"
  wall id=x exterior thickness 200 { (0,5000) (0,0) (6000,0) (6000,4000) (2000,4000) (2000,5000) (0,5000) }
  wall id=g exterior thickness 200 { (${x},4000) (${x + 5000},9000) }
}
`;
    expect(overall(at(5000)).v).toEqual(["5241.42"]);
    expect(overall(at(5999)).v).toEqual(["5200"]);
    expect(overall(at(6000)).v).toEqual(["5200"]);
    for (const x of [5000, 5999, 6000]) expect(overall(at(x)).h).toEqual(["6200"]);
  });

  it("a nib written as part of the shell or as its own wall reads the same (review q1)", () => {
    for (const t of [200, 600]) {
      for (const len of [100, 300, 301, 900, 901, 1000]) {
        const head = `plan "P" {
  units mm
  dims auto overall
  room id=a at (0,0) size 2000x5000 label "A"
  room id=b at (2000,0) size 4000x4000 label "B"
`;
        const ring = "(0,0) (6000,0) (6000,4000) (2000,4000) (2000,5000) (0,5000)";
        const joined = overall(`${head}  wall id=x exterior thickness ${t} { (0,${5000 + len}) ${ring} }\n}\n`);
        const split = overall(
          `${head}  wall id=n exterior thickness ${t} { (0,${5000 + len}) (0,5000) }\n  wall id=x exterior thickness ${t} { (0,5000) ${ring} }\n}\n`,
        );
        expect(split.h, `t=${t} L=${len}`).toEqual(joined.h);
        expect(split.v, `t=${t} L=${len}`).toEqual(joined.v);
        // Orthogonal: exactly main's figures.
        expect(joined.h).toEqual([String(6000 + t)]);
        expect(joined.v).toEqual([String(5000 + t)]);
      }
    }
  });

  it("each facing segment reads only its own two faces, so the work is linear in segments", () => {
    // A deterministic count, not a timing: a 3000-point zigzag profiles to one entry per facing
    // segment, each holding exactly its own two faces (no scan of every band vertex per segment).
    const pts: string[] = [];
    for (let i = 0; i < 3000; i++) pts.push(`(${i * 250},${i % 2 === 0 ? 0 : 3000})`);
    const src = `plan "Z" {\n  units mm\n  dims auto overall\n  wall exterior thickness 200 { ${pts.join(" ")} }\n}\n`;
    const ir = resolvePlan(src).ir!;
    for (const axis of ["h", "v"] as const) {
      const profile = facadeProfile(ir.walls, axis);
      expect(profile.segs).toHaveLength(2999);
      for (const s of profile.segs) expect(s.faces).toHaveLength(2);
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
