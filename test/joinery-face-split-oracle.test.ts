/**
 * Card RM9.570: a split's fills are chained face by face over the edges beside each face, and over every edge
 * again when that pass leaves a chain open. The loop it replaces read every edge for every face; it is kept, whole,
 * in `helpers/joinery-before-face-buckets.ts`, and is the oracle here over random wall sets, one face a wall as the
 * 3D preview asks. The open passes are counted, so that the way back to the old loop is among what is compared.
 */
import fc from "fast-check";
import { describe, expect, it, vi } from "vitest";
import { joinWalls } from "../src/geometry/joinery.js";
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
      if (now.split?.fills.some((f) => f.loops.length > 0)) withFills++;
    }
    expect(withFills).toBeGreaterThan(all.length / 2);
    expect(open).toBeGreaterThan(0);
  }, 120_000);
});
