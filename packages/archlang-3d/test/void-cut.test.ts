/**
 * A `void … polygon` in a floor that is no rectangle (card SR8.1, findings SR7.28 and SR7.29). The
 * void reaches the Scene3D as its grid cells, and a floor that is no rectangle took each cell as a
 * hole only when it stood apart from every hole before it: a cross in a round room lost its middle
 * and its east and west arms (SR7.29), and a stepped well cut in alternate cells left 12 open edges
 * in the floor's shell (SR7.28, `V-GEO-02`). Each void is now cut as one hole, its cells' outline.
 */
import { describe, expect, it } from "vitest";
import { checkShells } from "../src/check/verify.js";
import { adaptPlan, buildMesh } from "../src/index.js";
import { type Rect, unionRing } from "../src/mesh/slab.js";
import type { Mesh3D } from "../src/mesh/types.js";

const CROSS =
  "(8500,4000) (10500,4000) (10500,5500) (12000,5500) (12000,7500) (10500,7500) (10500,9000) (8500,9000) (8500,7500) (7000,7500) (7000,5500) (8500,5500)";
const STEPPED =
  "(8000,4000) (9000,4000) (9000,4500) (10000,4500) (10000,5000) (11000,5000) (11000,8000) (10000,8000) (10000,8500) (9000,8500) (9000,9000) (8000,9000) (8000,8500) (7000,8500) (7000,8000) (6500,8000) (6500,5000) (7000,5000) (7000,4500) (8000,4500)";

const plan = (room: string, ring: string): string => `plan "p" {
  units mm
  grid 50
  level 1 "Ground" height 3000 {
    wall exterior thickness 200 { (0,0) (19000,0) (19000,13000) (0,13000) close }
    room id=g at (0,0) size 19000x13000
  }
  level 2 "Upper" height 3000 {
    wall exterior thickness 200 { (0,0) (19000,0) (19000,13000) (0,13000) close }
    ${room}
    void id=v polygon ${ring}
  }
}`;
const ROUND = "room id=r circle at (9500,6500) radius 4500";
const SQUARE = "room id=r at (5000,2000) size 9000x9000";

function meshOf(src: string): Mesh3D {
  const r = adaptPlan(src);
  if (!r.ok) throw new Error(r.refusal.message);
  return buildMesh(r.scene);
}

/** A node's plan area (mm²): its shells' triangles projected on the plan, halved (a top and a bottom cap). */
function planAreaMm2(mesh: Mesh3D, key: string): number {
  const node = mesh.nodes.find((n) => n.key === key);
  if (!node) throw new Error(`no node ${key}`);
  let twice = 0;
  for (const s of node.shells) {
    const p = s.positions;
    for (let t = 0; t < s.indices.length; t += 3) {
      const [a, b, c] = [s.indices[t]!, s.indices[t + 1]!, s.indices[t + 2]!];
      // The plan is the (z, x) plane of the mesh's y-up axes.
      const [ax, az] = [p[3 * a]!, p[3 * a + 2]!];
      const [bx, bz] = [p[3 * b]!, p[3 * b + 2]!];
      const [cx, cz] = [p[3 * c]!, p[3 * c + 2]!];
      twice += Math.abs((bz - az) * (cx - ax) - (bx - ax) * (cz - az));
    }
  }
  return twice / 4 / 1e6; // two caps, twice the area, µm² to mm²
}

describe("a polygon void in a floor that is no rectangle", () => {
  // The round floor's ring at the default tolerance: 144 canonical points at R4500.
  const roundArea = (144 / 2) * 4500 * 4500 * Math.sin((2 * Math.PI) / 144);

  it("cuts a cross in a round room whole: the floor is the round floor less the cross", () => {
    const mesh = meshOf(plan(ROUND, CROSS));
    expect(checkShells(mesh).failures).toEqual([]);
    expect(mesh.assumptions.filter((a) => a.rule === "void-not-cut-non-rect")).toEqual([]);
    // The cross: a 2000 × 5000 bar and two 1500 × 2000 arms.
    expect(planAreaMm2(mesh, "L2/floor:r")).toBeCloseTo(roundArea - (2000 * 5000 + 2 * 1500 * 2000), -2);
  });

  it("cuts a 20-corner stepped well in a round room whole, every shell closed", () => {
    const mesh = meshOf(plan(ROUND, STEPPED));
    expect(checkShells(mesh).failures).toEqual([]);
    expect(mesh.assumptions.filter((a) => a.rule === "void-not-cut-non-rect")).toEqual([]);
    // Its bands: 1000, 3000, 4500, 3000 and 1000 mm wide; 500, 500, 3000, 500 and 500 mm deep.
    const well = 1000 * 500 + 3000 * 500 + 4500 * 3000 + 3000 * 500 + 1000 * 500;
    expect(planAreaMm2(mesh, "L2/floor:r")).toBeCloseTo(roundArea - well, -2);
  });

  it("cuts the same wells in a square room as before", () => {
    for (const ring of [CROSS, STEPPED]) {
      const mesh = meshOf(plan(SQUARE, ring));
      expect(checkShells(mesh).failures).toEqual([]);
    }
  });
});

describe("unionRing: the outline of a void's cells", () => {
  const ringOf = (rects: Rect[]): string | null =>
    unionRing(rects)
      ?.map((p) => p.join(","))
      .join(" ") ?? null;

  it("joins touching cells into one ring with no vertex along a straight run", () => {
    // An L of three cells.
    const l = unionRing([
      [0, 0, 10, 10],
      [10, 0, 30, 10],
      [0, 10, 10, 30],
    ]);
    expect(l).toHaveLength(6);
    // A cross of five cells: 12 corners.
    expect(
      unionRing([
        [10, 0, 20, 10],
        [0, 10, 10, 20],
        [10, 10, 20, 20],
        [20, 10, 30, 20],
        [10, 20, 20, 30],
      ]),
    ).toHaveLength(12);
    // A rectangle cut in two is a rectangle.
    expect(
      ringOf([
        [0, 0, 10, 10],
        [10, 0, 20, 10],
      ]),
    ).toBe("0,0 20,0 20,10 0,10");
  });

  it("refuses what is not one simple ring: cells apart, a corner touch, a ring round a gap", () => {
    expect(
      unionRing([
        [0, 0, 10, 10],
        [20, 0, 30, 10],
      ]),
    ).toBeNull();
    expect(
      unionRing([
        [0, 0, 10, 10],
        [10, 10, 20, 20],
      ]),
    ).toBeNull();
    const frame: Rect[] = [
      [0, 0, 30, 10],
      [0, 10, 10, 20],
      [20, 10, 30, 20],
      [0, 20, 30, 30],
    ];
    expect(unionRing(frame)).toBeNull();
  });
});

describe("a rectangular void near the edge of an L (RM9.644)", () => {
  it("still removes the entire rectangular slab when the two outlines coincide", () => {
    const mesh = meshOf(`plan "Square" {
      wall exterior thickness 200 { (0,0) (2000,0) (4000,0) (4000,4000) (0,4000) close }
      void id=v at (-100,-100) size 4200x4200
    }`);
    expect(mesh.nodes.map((n) => n.key)).toEqual(["L1/roof:roof", "L1/wall:exterior_1"]);
    expect(mesh.assumptions.filter((a) => a.rule === "void-not-cut-non-rect" || a.field === "shells_dropped")).toEqual(
      [],
    );
  });

  it("keeps a flush slab and finish on every side and cuts both 1 mm inside", () => {
    for (const [x, y, dx, dy] of [
      [500, -100, 0, 1],
      [3100, 500, -1, 0],
      [500, 3100, 0, -1],
      [-100, 500, 1, 0],
    ] as const) {
      for (const inset of [0, 1]) {
        const mesh = meshOf(`plan "L" {
          wall exterior thickness 200 { (0,0) (4000,0) (4000,2000) (2000,2000) (2000,4000) (0,4000) close }
          room id=r polygon (-100,-100) (4100,-100) (4100,2100) (2100,2100) (2100,4100) (-100,4100) label ""
          void id=v at (${x + dx * inset},${y + dy * inset}) size 1000x1000
        }`);
        for (const key of ["L1/slab:slab", "L1/floor:r"])
          expect(planAreaMm2(mesh, key)).toBe(4200 ** 2 - 2000 ** 2 - inset * 1000 ** 2);
        expect(mesh.assumptions.filter((a) => a.field === "shells_dropped")).toEqual([]);
        expect(mesh.assumptions.filter((a) => a.rule === "void-not-cut-non-rect")).toEqual(
          inset
            ? []
            : ["slab", "floor:r"].map((value) => ({
                kind: "void",
                id: "v",
                field: "cut",
                value,
                provenance: "default",
                rule: "void-not-cut-non-rect",
              })),
        );
      }
    }
  });
});
