/**
 * A cap whose triangles cannot be split within `MAX_CAP_SPLIT_WORK` (card RM9.570): the solid is left out and the
 * ledger says so, apart from a degenerate one. No plan the core admits is near the limit, so the refusal is made here.
 */
import { describe, expect, it, vi } from "vitest";
import { adaptPlan, buildMesh } from "../src/index.js";
import { proudOf } from "../src/mesh/proud.js";
import { RoofCuts } from "../src/mesh/roof.js";
import type { Polygon, Pt } from "../src/scene3d/types.js";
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

  type Mesh = ReturnType<typeof buildMesh>;
  const meshOf = (source: string, corners: number, following = false): Mesh => {
    const adapted = adaptPlan(source, { world: WORLD });
    if (!adapted.ok) throw new Error(adapted.refusal.message);
    // A scene may say of a wall that it follows the roof (`followsRoof`); then its top is cut in cells whatever
    // the share of it under the planes reads as.
    const scene = following
      ? {
          ...adapted.scene,
          levels: adapted.scene.levels.map((lv) => ({
            ...lv,
            walls: lv.walls.map((w) => ({ ...w, followsRoof: true })),
          })),
        }
      : adapted.scene;
    limit.corners = corners;
    try {
      return buildMesh(scene);
    } finally {
      limit.corners = Number.POSITIVE_INFINITY;
    }
  };
  const dropped = (mesh: Mesh, rule: string): string[] =>
    mesh.assumptions.filter((a) => a.rule === rule).map((a) => `${a.kind} ${a.id} ${a.field} ${a.value}`);

  it("says so of a wall that follows a pitched roof, whose top is cut in cells", () => {
    const source = `plan "Gable" {
  units mm
  wall id=shell exterior thickness 200 { (0,0) (8000,0) (8000,4000) (4000,4000) (4000,7000) (0,7000) close }
  room id=r polygon (0,0) (8000,0) (8000,4000) (4000,4000) (4000,7000) (0,7000) label "L"
  roof polygon (-400,-400) (8400,-400) (8400,7400) (-400,7400) ridge x pitch 30 eaves 2400
}`;
    const whole = meshOf(source, Number.POSITIVE_INFINITY, true);
    expect(whole.nodes.some((n) => n.kind === "wall" && n.id === "shell")).toBe(true);
    expect(dropped(whole, "shell-caps-too-large")).toEqual([]);
    const less = meshOf(source, 4, true);
    expect(less.nodes.some((n) => n.kind === "wall" && n.id === "shell")).toBe(false);
    expect(dropped(less, "shell-caps-too-large")).toContain("wall shell shells_dropped 1");
    expect(dropped(less, "shell-degenerate-or-touching-hole")).toEqual(
      dropped(whole, "shell-degenerate-or-touching-hole"),
    );
  });

  it("says so of a roof plane with more corners than the allowance reaches, which is no shell at all", () => {
    const source = `plan "Mono" {
  units mm
  wall id=shell exterior thickness 200 { (0,0) (8000,0) (8000,7000) (0,7000) close }
  room id=r at (0,0) size 8000x7000 label "R"
  roof polygon (0,0) (8000,0) (8000,4000) (4000,4000) (4000,7000) (0,7000) edges eave verge wall wall verge wall pitch 10 eaves 3000
}`;
    const plane = (mesh: Mesh) => mesh.nodes.filter((n) => n.kind === "roof" && n.part === "plane-0");
    const whole = meshOf(source, Number.POSITIVE_INFINITY);
    expect(plane(whole)).toHaveLength(1);
    expect(dropped(whole, "shell-caps-too-large")).toEqual([]);
    const less = meshOf(source, 4);
    expect(plane(less)).toEqual([]);
    expect(dropped(less, "shell-caps-too-large")).toContain("roof roof_1 shells_dropped 1");
    // The boards along its eaves and verges have four corners each, and stand.
    expect(less.nodes.some((n) => n.kind === "roof" && n.part === "fascia")).toBe(true);
  });

  it("does not take a slab that could not be cut in cells for one wholly under the carried roof", () => {
    const mm = (pts: number[][]): Pt[] => pts.map(([x, y]) => [(x as number) * 1000, (y as number) * 1000]);
    const ring = mm([
      [0, 0],
      [1000, 0],
      [1000, 1000],
      [0, 1000],
    ]);
    const planes = [
      { ring, z: [-500, -500, 500, 500].map((z) => z * 1000), edges: ["eave", "verge", "join", "verge"] },
    ];
    const roof = { id: "r", ring, form: "gable", planes } as never;
    // An L that reaches down past where the roof's top comes under the slab: what is cut away has six corners.
    const slab: Polygon = {
      outer: mm([
        [100, 100],
        [900, 100],
        [900, 500],
        [500, 500],
        [500, 900],
        [100, 900],
      ]),
    };
    const split = (corners: number) => {
      limit.corners = corners;
      try {
        return proudOf([roof], [], () => [], [slab], -200_000, new RoofCuts())?.split(slab, 0);
      } finally {
        limit.corners = Number.POSITIVE_INFINITY;
      }
    };
    expect(split(Number.POSITIVE_INFINITY)?.under.map((u) => u.outer.length)).toEqual([6]);
    // Not known: the caller ledgers the slab as not cut to the roof, and builds it whole.
    expect(split(4)).toBeNull();
  });

  it("keeps the reason with the opening whose trim it was, though a storey's trim is all built before any node", () => {
    // The two windows in the aquarium's curved wall have a reveal, a sill and a board that follow the arc: more
    // than eight corners each, where the trim of an opening in a straight wall has four.
    const source = EXAMPLE_FILES["aquarium.arch"] as string;
    const of = (mesh: Mesh, rule: string): Record<string, number> => {
      const sums: Record<string, number> = {};
      for (const a of mesh.assumptions)
        if (a.rule === rule && (a.kind === "window" || a.kind === "door"))
          sums[`${a.id}`] = (sums[`${a.id}`] ?? 0) + (a.value as number);
      return sums;
    };
    const whole = meshOf(source, Number.POSITIVE_INFINITY);
    const less = meshOf(source, 8);
    const large = of(less, "shell-caps-too-large");
    expect(Object.keys(large).sort()).toEqual(["w_arc1", "w_arc2"]);
    expect(large.w_arc1).toBe(large.w_arc2);
    expect(large.w_arc1).toBeGreaterThanOrEqual(3);
    // None of them is said to be degenerate instead, on these windows or on another opening.
    expect(of(less, "shell-degenerate-or-touching-hole")).toEqual(of(whole, "shell-degenerate-or-touching-hole"));
  });
});
