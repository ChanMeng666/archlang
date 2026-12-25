/** Which site surfaces and slabs others lie over, and how far back each is drawn (card RM9.437). */
import { describe, expect, it } from "vitest";
import { adaptPlan, buildMesh } from "../src/index.js";
import { replayPayload } from "../src/node.js";
import {
  GROUND_DEPTH,
  MAX_LEVELS,
  OUTDOOR_DEPTH,
  pushedBack,
  SLAB_DEPTH,
  stackLevels,
} from "../src/replay/ground-depth.js";
import type { ReplayNode } from "../src/replay/payload.js";
import { EXAMPLE_FILES, WORLD } from "./corpus.js";
import { LARGE_SITE } from "./large-site.js";

function levelsOf(source: string): Record<string, number> {
  const plan = adaptPlan(source, { world: WORLD });
  if (!plan.ok) throw new Error(plan.refusal.message);
  const p = replayPayload(buildMesh(plan.scene), { title: "t", svg: '<svg viewBox="0 0 1 1"></svg>' });
  const levels = stackLevels(p.nodes, new Map(p.events.map((e) => [e.key, e.rank])));
  return Object.fromEntries([...levels].map(([i, level]) => [p.nodes[i]?.key, level]));
}

/** A level quad `y` µm up, facing up. */
const quad = (key: string, kind: string, y: number, [x0, z0, x1, z1]: number[]): ReplayNode =>
  ({
    key,
    kind,
    positions: [x0, y, z0, x0, y, z1, x1, y, z1, x1, y, z0],
    indices: [0, 1, 2, 0, 2, 3],
  }) as ReplayNode;
const inOrder = (nodes: ReplayNode[]) => stackLevels(nodes, new Map(nodes.map((n, i) => [n.key, i])));

describe("site surfaces drawn apart in depth", () => {
  it("counts the longest stack over each surface, whatever the order of the keys", () => {
    // `cross` sorts before `lawn`, `road` and `yard`, and is written last.
    // The lawn stops at the house (RM9.557), so nothing lies over the slab.
    expect(levelsOf(LARGE_SITE)).toEqual({
      "L1/outdoor:lawn": 2,
      "L1/outdoor:road": 1,
      "L1/outdoor:yard": 1,
    });
  });

  it("counts paving drawn over the house, which is not cut there", () => {
    const paved = LARGE_SITE.replace("outdoor lawn", "outdoor paving");
    expect(levelsOf(paved)).toMatchObject({ "L1/slab:slab": 3, "L1/outdoor:lawn": 2 });
  });

  it("counts a patio over the slab, and nothing on a plan without site surfaces", () => {
    expect(levelsOf(EXAMPLE_FILES["courtyard-house.arch"] as string)).toEqual({ "L1/slab:slab": 1 });
    expect(levelsOf(EXAMPLE_FILES["two-storey.arch"] as string)).toEqual({});
  });

  it("leaves out surfaces side by side, touching, or a storey apart", () => {
    const a = quad("a", "outdoor", 0, [0, 0, 10, 10]);
    expect(inOrder([a, quad("b", "outdoor", 500, [10, 0, 20, 10])]).size).toBe(0);
    expect(inOrder([a, quad("b", "outdoor", 0, [5, 5, 15, 15])]).size).toBe(0);
    expect(inOrder([a, quad("b", "outdoor", 3_000_000, [0, 0, 10, 10])]).size).toBe(0);
  });

  it("goes by the build order where a surface slopes, and leaves the land out", () => {
    const slope = (key: string, kind: string, up: number): ReplayNode => {
      const n = quad(key, kind, up, [0, 0, 10, 10]);
      n.positions = n.positions.map((v, i) => (i === 1 || i === 4 ? v + 1000 : v));
      return n;
    };
    const nodes = [slope("z", "outdoor", 0), slope("a", "outdoor", 500), slope("land", "slab", 0)];
    expect([...inOrder(nodes)]).toEqual([[0, 1]]);
  });

  it("stops counting at the bound", () => {
    const stack = Array.from({ length: 50 }, (_, i) => quad(`s${i}`, "outdoor", 0, [0, 0, 10, 10])).map((n, i) => ({
      ...n,
      // A slab's thickness, so each reaches down to the ones under it.
      positions: [...n.positions.map((v, k) => (k % 3 === 1 ? 500 * i : v)), 0, -50_000, 0],
    }));
    const levels = inOrder(stack);
    expect(levels.get(48)).toBe(1);
    expect(levels.get(0)).toBe(MAX_LEVELS);
    expect(Math.max(...levels.values())).toBe(MAX_LEVELS);
  });

  it("keeps the order: upper surface, lower surface, slab, ground plane", () => {
    const order = [
      pushedBack(OUTDOOR_DEPTH, 0),
      pushedBack(OUTDOOR_DEPTH, 1),
      pushedBack(SLAB_DEPTH, 2),
      pushedBack(GROUND_DEPTH, 2),
    ];
    for (const [i, { factor, units }] of order.entries()) {
      if (i === 0) continue;
      expect(factor).toBeGreaterThan(order[i - 1]!.factor);
      expect(units).toBeGreaterThan(order[i - 1]!.units);
    }
    // With nothing over it each is where it was before the card.
    expect([OUTDOOR_DEPTH, SLAB_DEPTH, GROUND_DEPTH].map((d) => pushedBack(d, 0))).toEqual([
      { factor: 1, units: 8 },
      { factor: 1, units: 4 },
      { factor: 2, units: 16 },
    ]);
  });
});
