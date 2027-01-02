/**
 * What the ledger says of a piece that does not fit where it stands (card RM9.982): one a pitched roof comes down into,
 * and a hung one whose own wall ends under its top. Nothing is moved or cut for either.
 */
import { describe, expect, it } from "vitest";
import { adaptPlan, buildMesh, type Mesh3D } from "../src/index.js";
import { prism } from "../src/mesh/extrude.js";
import { throughRoof } from "../src/mesh/furniture-fit.js";
import { roofField } from "../src/mesh/roof.js";
import { SlabCuts } from "../src/mesh/slab-cuts.js";
import type { Polygon } from "../src/scene3d/types.js";

const RULES = /^furniture-(through-roof|hung-above|above-walls|fit-not-compared)/;
const built = (source: string): Mesh3D => {
  const r = adaptPlan(source);
  if (!r.ok) throw new Error(r.refusal.message);
  return buildMesh(r.scene);
};
const rows = (m: Mesh3D) =>
  m.assumptions.filter((a) => RULES.test(a.rule)).map((a) => [a.rule, a.id, a.field, a.value]);
/** The highest point of a piece, mm over its storey's floor finish. */
const topOf = (m: Mesh3D, id: string): number => {
  const ys = m.nodes
    .filter((n) => n.kind === "furniture" && n.id === id)
    .flatMap((n) => n.shells.flatMap((s) => s.positions.filter((_, i) => i % 3 === 1)));
  return ys.reduce((a, b) => Math.max(a, b), -Infinity) / 1000 - 5;
};

const attic = (piece: string, roof = "roof overhang 300 wall w ridge x pitch 45 eaves 1000"): string => `plan "Attic" {
  units mm
  wall id=w exterior thickness 200 { (0,0) (8000,0) (8000,8000) (0,8000) close }
  room id=a at (0,0) size 8000x8000
  ${piece}
  ${roof}
}`;

describe("a piece under a pitched roof", () => {
  // The underside stands 1000 - 150 over the outer face, 100 outside the wall's line, and rises 1 in 1. The row counts
  // from the floor finish, 5 mm up, where the piece stands.
  it.each([
    ["against the low side", "furniture wardrobe at (1000,100) size 1800x600", 845 + 200],
    ["a metre further in", "furniture wardrobe at (1000,1100) size 1800x600", 845 + 1200],
    ["against the other low side", "furniture wardrobe at (1000,7300) size 1800x600 rotate 180", 845 + 200],
    ["with its narrow end to it", "furniture wardrobe at (1000,100) size 600x1800 rotate 90", 845 + 200],
  ])("%s: the lowest underside over it is told, and it is built whole", (_, piece, roof) => {
    const m = built(attic(piece));
    expect(rows(m)).toEqual([["furniture-through-roof", "wardrobe_1", "top_mm", { top: 2100, roof }]]);
    expect(topOf(m, "wardrobe_1")).toBe(2100);
  });

  it("says nothing of a piece the roof clears, by its lowest part or by each of its parts", () => {
    expect(rows(built(attic("furniture wardrobe at (1000,1200) size 1800x600")))).toEqual([]);
    expect(rows(built(attic("furniture wardrobe at (1000,3700) size 1800x600")))).toEqual([]);
    // A bed with its head inward: the head clears the slope over it, and only the head is as high as the piece.
    const bed = built(attic("furniture bed at (1000,100) size 1600x2000 rotate 180"));
    expect(topOf(bed, "bed_1")).toBeGreaterThan(1050 - 500);
    expect(rows(bed)).toEqual([]);
  });

  it("a tall cabinet with `sections` is told with the height the plan writes, as written", () => {
    const at = (block: string) =>
      built(attic(`furniture larder at (1000,100) size 600x600 ${block}`)).assumptions.filter(
        (a) => a.rule === "furniture-through-roof",
      );
    const roof = 845 + 200;
    expect(at("sections height 2400 { oven height 600 cabinet height 1800 }")).toMatchObject([
      { value: { top: 2400, roof }, provenance: "authored" },
    ]);
    expect(at("")).toMatchObject([{ value: { top: 2100, roof }, provenance: "default" }]);
    expect(at("sections height 900 { drawer height 900 }")).toEqual([]);
  });

  it("a grey box is asked too", () => {
    const m = built(
      attic("furniture terrarium at (1000,100) size 1800x600", "roof overhang 300 wall w ridge x pitch 45 eaves 500"),
    );
    expect(m.nodes.find((n) => n.kind === "furniture")?.extras.asset).toBe("greybox");
    expect(rows(m)).toMatchObject([["furniture-through-roof", "terrarium_1", "top_mm", { roof: 345 + 200 }]]);
  });

  it("under two roofs the lower one counts, whichever the walls follow", () => {
    const low = "roof polygon (-400,-400) (4000,-400) (4000,8400) (-400,8400) rise down pitch 0.5 eaves 1900";
    const high = "roof overhang 300 wall w ridge x pitch 45 eaves 3000";
    for (const roofs of [`${low}\n  ${high}`, `${high}\n  ${low}`])
      expect(rows(built(attic("furniture wardrobe at (1000,3700) size 1800x600", roofs)))).toMatchObject([
        ["furniture-through-roof", "wardrobe_1", "top_mm", { top: 2100 }],
      ]);
  });

  it("a stool outside an island's worktop is under the roof too", () => {
    const eaves = (z: number): string => `roof overhang 300 wall w ridge x pitch 45 eaves ${z}`;
    const island = "furniture island at (3000,500) size 1800x900 seating top stools 3 overhang 300";
    const r = rows(built(attic(island, eaves(500))));
    // The worktop starts at y = 500, under 500 - 150 + 600 = 950: 905 clears it. The stools stand nearer the eaves.
    expect(r).toMatchObject([["furniture-through-roof", "island_1", "top_mm", { top: 900 }]]);
    const { roof } = r[0]![3] as { roof: number };
    expect(roof).toBeGreaterThan(400);
    expect(roof).toBeLessThan(650);
    expect(rows(built(attic(island, eaves(900))))).toEqual([]);
  });

  it("a roof that comes down to the floor, or under it, is told as 0", () => {
    // 150 - 150 at the outer face, 200 further in, less the 5 mm finish; then eaves that put the underside under it.
    for (const [eaves, roof] of [
      [150, 195],
      [-50, 0],
      [-45, 0],
      [-400, 0],
    ] as const) {
      const r = adaptPlan(attic("furniture wardrobe at (1000,100) size 1800x600"));
      if (!r.ok) throw new Error(r.refusal.message);
      for (const p of r.scene.levels[0]?.roofs[0]?.planes ?? []) p.z = p.z.map((z) => z + (eaves - 1000) * 1000);
      expect(rows(buildMesh(r.scene)), String(eaves)).toEqual([
        ["furniture-through-roof", "wardrobe_1", "top_mm", { top: 2100, roof }],
      ]);
    }
  });

  it("under a dormer the dormer's own slope counts", () => {
    const roof =
      "roof overhang 300 wall w ridge x pitch 45 eaves 1000 dormer up 2000 5000 eaves 2600 pitch 10 ceiling 2400";
    expect(rows(built(attic("furniture wardrobe at (2600,300) size 1800x600", roof)))).toEqual([]);
    // Beside it the main slope comes down as before.
    expect(rows(built(attic("furniture wardrobe at (5600,100) size 1800x600", roof)))).toEqual([
      ["furniture-through-roof", "wardrobe_1", "top_mm", { top: 2100, roof: 1045 }],
    ]);
  });

  it("a low roof in the notch of an L-shaped part is not through it", () => {
    const r = adaptPlan(
      attic("", "roof polygon (2000,2000) (3000,2000) (3000,3000) (2000,3000) rise down pitch 1 eaves 500"),
    );
    if (!r.ok) throw new Error(r.refusal.message);
    const field = roofField(r.scene.levels[0]!.roofs)!;
    const mm = (...ps: Array<[number, number]>): Polygon => ({ outer: ps.map(([x, y]) => [x * 1000, y * 1000]) });
    const ell = mm([1000, 1000], [3000, 1000], [3000, 1900], [1900, 1900], [1900, 3000], [1000, 3000]);
    const box = mm([1000, 1000], [3000, 1000], [3000, 3000], [1000, 3000]);
    const through = (p: Polygon) => throughRoof([prism(p, 0, 2_000_000)], [box], 0, () => field);
    expect(through(ell)).toBeUndefined();
    expect(through(box)).toBe(350_000);
  });

  it("past the allowance it says that instead, once a storey", () => {
    const charge = SlabCuts.prototype.charge;
    const plan = attic(
      "furniture wardrobe at (1000,100) size 1800x600\n  furniture wardrobe at (4000,100) size 1800x600",
    );
    const r = adaptPlan(plan);
    if (!r.ok) throw new Error(r.refusal.message);
    const whole = buildMesh(r.scene);
    SlabCuts.prototype.charge = () => false;
    try {
      const told = rows(buildMesh(r.scene));
      expect(told.map(([rule, id, field]) => [rule, id, field])).toEqual([
        ["furniture-fit-not-compared", undefined, "top_mm(L1)"],
      ]);
    } finally {
      SlabCuts.prototype.charge = charge;
    }
    expect(rows(whole)).toHaveLength(2);
  });
});

describe("a hung piece and the wall it hangs on", () => {
  const room = (line: string, place: string, height = "height 1100"): string => `plan "Low wall" {
  units mm
  wall id=w exterior thickness 200 { (0,0) (8000,0) (8000,8000) (0,8000) close }
  wall id=low partition thickness 100 ${height} { ${line} }
  room id=a at (0,0) size 8000x8000
  furniture upper_cabinet ${place}
}`;
  const across = "(3000,3000) (6000,3000)";
  const down = "(3000,3000) (3000,6000)";
  const SIDES = [
    ["below it", across, "at (4000,3050) size 900x350"],
    ["above it", across, "at (4000,2600) size 900x350 rotate 180"],
    ["right of it", down, "at (3050,4000) size 350x900 rotate 270"],
    ["left of it", down, "at (2600,4000) size 350x900 rotate 90"],
  ] as const;

  it.each(SIDES)("%s: a wall that ends under its top is told, though others are taller", (_, line, place) => {
    const m = built(room(line, place));
    expect(rows(m)).toEqual([
      ["furniture-hung-above-its-wall", "upper_cabinet_1", "top_mm", { top: 2100, wall: "low", wall_top: 1095 }],
    ]);
    expect(topOf(m, "upper_cabinet_1")).toBe(2100);
    expect(rows(built(room(line, place, "")))).toEqual([]);
  });

  it("is not told of a piece that hangs on the tall wall with a low one beside it, or on none", () => {
    expect(rows(built(room("(2000,0) (2000,3000)", "at (2050,100) size 900x350")))).toEqual([]);
    expect(rows(built(room(across, "at (4000,5000) size 900x350")))).toEqual([]);
  });

  it("above every wall the row it had stays, alone", () => {
    const m = built(
      room(across, "at (4000,3050) size 900x350").replace("thickness 200 {", "thickness 200 height 1500 {"),
    );
    expect(rows(m)).toEqual([["furniture-hung-above-walls", "upper_cabinet_1", "top_mm", 2100]]);
  });
});
