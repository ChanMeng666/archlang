/**
 * Card RM9.570: a split's fills are chained face by face over the edges beside each face, and over every edge
 * again when that pass leaves a chain open. The loop it replaces read every edge for every face; it is kept, whole,
 * in `helpers/joinery-before-face-buckets.ts`, and is the oracle here over random wall sets, one face a wall as the
 * 3D preview asks. The open passes are counted, so that the way back to the old loop is among what is compared.
 */
import { isDeepStrictEqual } from "node:util";
import fc from "fast-check";
import { describe, expect, it, vi } from "vitest";
import type { Point } from "../src/ast.js";
import { bandBBox, joinWalls } from "../src/geometry/joinery.js";
import { angledWalls, rectilinearWalls, renderWalls, type WallSpec } from "./helpers/arbitrary-joinery.js";
import { joinWalls as joinWallsBefore } from "./helpers/joinery-before-face-buckets.js";

/** How often a pass asked for an open chain to be settled: the outline, a fill, or a face's fill. */
const settled = vi.hoisted(() => ({ calls: 0 }));
vi.mock("../src/geometry/joinery-settle.js", async (original) => {
  const real = await original<typeof import("../src/geometry/joinery-settle.js")>();
  return {
    ...real,
    settle: (...args: Parameters<typeof real.settle>) => {
      settled.calls++;
      return real.settle(...args);
    },
  };
});

/** Walls laid over each other at a small offset: their faces nearly coincide, and passes are left open. */
const piled = (specs: readonly WallSpec[], k: number): WallSpec[] => [
  ...specs,
  ...specs.map((s) => ({
    ...s,
    group: k % 2 ? s.group : `${s.group}'`,
    points: s.points.map((p) => ({ x: p.x + 0.013 * (1 + (k % 3)), y: p.y - 0.007 * (1 + (k % 5)) })),
  })),
];

describe("a split's fills against the loop that read every edge for every face (card RM9.570)", () => {
  it("are the same over random wall sets, a face a wall, and some passes do go back to every edge", () => {
    const sets: WallSpec[][] = [
      ...fc.sample(rectilinearWalls, { seed: 9570, numRuns: 150 }),
      ...fc.sample(angledWalls, { seed: 9571, numRuns: 150 }),
    ];
    const all = [...sets, ...sets.map(piled)];
    let open = 0;
    let withFills = 0;
    const whole = [0, 0];
    for (const [k, specs] of all.entries()) {
      const inp = renderWalls(specs);
      // One face a wall, as `packages/archlang-3d/src/walls/ownership.ts` asks.
      const walls = inp.walls.map((w) => ({ ...w, face: `f${w.index}` }));
      const faces = walls.map((w) => w.face);
      settled.calls = 0;
      const plain = joinWalls(walls, inp.cuts, inp.groups);
      const outlinePasses = settled.calls;
      settled.calls = 0;
      const now = joinWalls(walls, inp.cuts, inp.groups, faces);
      // What the split settles beyond the outline and the groups' fills is a face's pass left open.
      open += settled.calls - outlinePasses;
      const before = joinWallsBefore(walls, inp.cuts, inp.groups, faces);
      expect(now, `set ${k}`).toEqual(before);
      expect({ outline: now.outline, fills: now.fills }, `set ${k}`).toEqual(plain);
      const retraced = joinWalls(walls, inp.cuts, inp.groups, faces, undefined, true);
      expect(retraced, `retraced set ${k}`).toEqual(
        joinWallsBefore(walls, inp.cuts, inp.groups, faces, undefined, true),
      );
      if (now.split?.fills.some((f) => f.loops.length > 0)) withFills++;
      // One face for every wall, whose fill can be the outline itself and is then not chained again (card
      // RM9.589), and two faces, whose fills are not.
      for (const n of [1, 2]) {
        const filed = inp.walls.map((w) => ({ ...w, face: `f${w.index % n}` }));
        const few = Array.from({ length: n }, (_, f) => `f${f}`);
        const got = joinWalls(filed, inp.cuts, inp.groups, few);
        expect(got, `set ${k}, ${n} face(s)`).toEqual(joinWallsBefore(filed, inp.cuts, inp.groups, few));
        if (got.split!.fills.some((f) => f.loops.length > 0 && isDeepStrictEqual(f.loops, got.outline)))
          whole[n - 1]!++;
      }
    }
    expect(withFills).toBeGreaterThan(all.length / 2);
    expect(open).toBeGreaterThan(0);
    expect(whole[0]).toBeGreaterThan(all.length / 4);
    expect(whole[0]).toBeGreaterThan(whole[1]!);
  }, 120_000);
});

describe("endpoint reuse against the join that looked up every point (card RM7.1)", () => {
  it("keeps a retraced crossing 0.005 mm from a corner distinct", () => {
    const wall = { thickness: 200, closed: false, group: "g", openings: [] };
    const { walls, cuts, groups } = renderWalls([
      {
        ...wall,
        points: [
          { x: 0, y: 0 },
          { x: 4000, y: 0 },
        ],
      },
      {
        ...wall,
        points: [
          { x: 0.005, y: -1000 },
          { x: 0.005, y: 1000 },
        ],
      },
    ]);
    for (const retraced of [false, true]) {
      const before = joinWallsBefore(walls, cuts, groups, undefined, undefined, retraced);
      expect(before.outline[0]).toHaveLength(retraced ? 12 : 10);
      expect(joinWalls(walls, cuts, groups, undefined, undefined, retraced)).toEqual(before);
    }
  });

  it("preserves an open end and forgets the previous end across a null edge", () => {
    const a = { x: 0, y: 0 };
    const b = { x: 4000, y: 0 };
    const c = { x: 4000, y: 200 };
    const d = { x: 0, y: 200 };
    const line = (a: Point, b: Point) => ({ t: "line" as const, a, b });
    // Leave a gap before the null edge. Reusing b for the start after it would close the gap.
    const p = { x: 4000, y: 10 };
    for (const loop of [
      [line(a, b), line(b, c), line(c, d)],
      [line(a, b), line(b, b), line(b, c), line(c, d), line(d, a)],
      [line(a, b), line(p, p), line(p, c), line(c, d), line(d, a)],
    ]) {
      const wall = { index: 0, id: "w", thickness: 200, group: "g", loops: [loop], bbox: bandBBox([loop]) };
      const before = joinWallsBefore([wall], [], ["g"]);
      expect(before.outline.length).toBeGreaterThan(0);
      expect(joinWalls([wall], [], ["g"])).toEqual(before);
    }
  });
});
