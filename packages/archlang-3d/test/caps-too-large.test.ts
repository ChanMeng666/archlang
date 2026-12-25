/**
 * A cap whose triangles cannot be split within `MAX_CAP_SPLIT_WORK` (card RM9.570): the solid is left out and the
 * ledger says so, apart from a degenerate one. No plan the core admits is near the limit, so the refusal is made here.
 */
import { describe, expect, it, vi } from "vitest";
import { adaptPlan, buildMesh } from "../src/index.js";
import { EXAMPLE_FILES, WORLD } from "./corpus.js";

/** Refuse to read the vertices of an outline with more corners than this; `Infinity` refuses nothing. */
const limit = vi.hoisted(() => ({ corners: Number.POSITIVE_INFINITY }));
vi.mock("../src/mesh/edge-points.js", async (original) => {
  const real = await original<typeof import("../src/mesh/edge-points.js")>();
  return {
    ...real,
    edgePoints: (flat: readonly number[], pay: (n: number) => boolean) =>
      flat.length / 2 > limit.corners ? () => undefined : real.edgePoints(flat, pay),
  };
});

describe("a cap past its allowance (card RM9.570)", () => {
  it("leaves the solid out and ledgers it as too large, not as degenerate", () => {
    const adapted = adaptPlan(EXAMPLE_FILES["studio.arch"] as string, { world: WORLD });
    if (!adapted.ok) throw new Error("studio.arch must adapt");
    const rows = (rule: string, mesh: ReturnType<typeof buildMesh>) => mesh.assumptions.filter((a) => a.rule === rule);

    limit.corners = Number.POSITIVE_INFINITY;
    const whole = buildMesh(adapted.scene);
    expect(rows("shell-caps-too-large", whole)).toEqual([]);

    // A wall's body runs round the plan or past its doorways, so it has more than four corners; panes and trim have four.
    limit.corners = 4;
    const less = buildMesh(adapted.scene);
    limit.corners = Number.POSITIVE_INFINITY;
    const large = rows("shell-caps-too-large", less);
    expect(large.length).toBeGreaterThan(0);
    expect(large.every((a) => a.field === "shells_dropped" && (a.value as number) > 0)).toBe(true);
    expect(large.some((a) => a.kind === "wall")).toBe(true);
    // None of them is counted as degenerate as well. (Furniture is built of parts with a fixed, small outline by
    // `t0.ts`, which no plan can make large; refused here all the same, its parts are ledgered as before.)
    const degenerate = (mesh: ReturnType<typeof buildMesh>) =>
      rows("shell-degenerate-or-touching-hole", mesh)
        .filter((a) => a.kind !== "furniture")
        .map((a) => `${a.kind} ${a.id}`);
    expect(degenerate(less)).toEqual(degenerate(whole));
    // What was left out is not built open: fewer shells, every other node as it was.
    const shells = (mesh: ReturnType<typeof buildMesh>) => mesh.nodes.reduce((n, node) => n + node.shells.length, 0);
    expect(shells(less)).toBeLessThan(shells(whole));
    const dropped = large.reduce((n, a) => n + (a.value as number), 0);
    expect(shells(whole) - shells(less)).toBeGreaterThanOrEqual(dropped);
  });
});
