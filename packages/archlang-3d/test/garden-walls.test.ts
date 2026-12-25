/**
 * Walls that run round no room, and lawns drawn over the house (card RM9.557). One 7 × 6 m house at ±0 with a garden
 * wall beside it; each case changes the ground, the wall or what lies over the rooms.
 */
import { describe, expect, it } from "vitest";
import { checkShells } from "../src/check/verify.js";
import { adaptPlan, buildMesh, drawView, type Mesh3D, type Pt, type Scene3D, validateScene3D } from "../src/index.js";
import { WORLD } from "./corpus.js";

type Turn = (x: number, y: number) => Pt;
const same: Turn = (x, y) => [x, y];
const pts = (map: Turn, list: Array<[number, number]>): string => list.map(([x, y]) => `(${map(x, y)})`).join(" ");
const box = (x: number, y: number, w: number, h: number): Array<[number, number]> => [
  [x, y],
  [x + w, y],
  [x + w, y + h],
  [x, y + h],
];
const plan = (body: string, site = "ground -600", map = same): string => `plan "G" {
  units mm
  ${site ? `site { ${site} }` : ""}
  room id=l polygon ${pts(map, box(0, 0, 7000, 6000))} label "Living" uses living
  wall id=w exterior thickness 300 { ${pts(map, box(0, 0, 7000, 6000))} close }
  door id=d on w at 3000 width 1000
  ${body}
}
`;
const SECOND_FLOOR = `plan "U" {
  units mm
  site { ground -600 }
  level 1 height 3000 {
    room id=a at (0,0) size 9000x6000 uses living
    wall id=w1 exterior thickness 300 { (0,0) (9000,0) (9000,6000) (0,6000) close }
    door id=d on w1 at 3000 width 1000
    wall garden id=under thickness 300 { (11000,0) (11000,6000) }
  }
  level 2 height 3000 {
    room id=b at (0,0) size 5000x6000 uses bedroom
    wall id=w2 exterior thickness 300 { (0,0) (5000,0) (5000,6000) (0,6000) close }
    outdoor lawn id=green at (4000,0) size 5000x6000
    outdoor deck id=dk at (9000,-150) size 2500x6300
  }
}
`;

function sceneOf(source: string): Scene3D {
  const r = adaptPlan(source, { world: WORLD });
  if (!r.ok) throw new Error(`refused: ${r.refusal.code} ${r.refusal.message}`);
  expect(validateScene3D(r.scene)).toEqual([]);
  return r.scene;
}
function meshOf(source: string): Mesh3D {
  const scene = sceneOf(source);
  const given = JSON.stringify(scene);
  const m = buildMesh(scene);
  expect(JSON.stringify(scene)).toBe(given);
  expect(checkShells(m).failures).toEqual([]);
  return m;
}
/** A node's box, mm: x, the plan's y, z. */
function boxOf(m: Mesh3D, key: string): [number, number, number, number, number, number] {
  const p = m.nodes.find((n) => n.key === key)?.shells.flatMap((s) => s.positions) ?? [];
  const at = (k: number) => p.filter((_, i) => i % 3 === k).map((v) => v / 1000);
  const of = (k: number): [number, number] => [Math.min(...at(k)), Math.max(...at(k))];
  return [...of(0), ...of(2), ...of(1)];
}
const heights = (m: Mesh3D, key: string): number[] => boxOf(m, key).slice(4);
const rows = (m: Mesh3D, rule: string) => m.assumptions.filter((a) => a.rule === rule).map((a) => [a.id, a.value]);

const L_WALL = "wall garden id=gw thickness 200 height 1500 { (-6000,8000) (-6000,-2000) (-2000,-2000) }";
const FREE = "wall garden id=gw thickness 200 height 1500 { (9000,1000) (12000,1000) }";
const LOT = "at (-8000,-4000) size 22000x16000";

describe("a wall round no room", () => {
  it("stands on the ground, its written height from there, and is no part of the slab", () => {
    const m = meshOf(plan(`${L_WALL}\n  outdoor lawn id=lw at (-7000,-3000) size 6000x12000`));
    expect(heights(m, "L1/wall:gw")).toEqual([-600, 900]);
    expect(boxOf(m, "L1/slab:slab").slice(0, 4)).toEqual([-150, 7150, -150, 6150]);
    // The lawn runs on under it, whole and on the ground.
    expect(m.nodes.find((n) => n.key === "L1/outdoor:lw")?.shells).toHaveLength(1);
    expect(heights(m, "L1/outdoor:lw")).toEqual([-650, -600]);
    expect(rows(m, "wall-on-ground")).toEqual([["gw", { foot: -600, top: "moved with it" }]]);
  });

  it.each([
    ["ground 500", 500],
    ["ground -1", -1],
    ["ground -2900", -2900],
  ])("on `%s`", (site, foot) => {
    expect(heights(meshOf(plan(FREE, site)), "L1/wall:gw")).toEqual([foot, foot + 1500]);
  });

  it.each(["", "ground 0"])("changes nothing with the ground at the floor (`%s`)", (site) => {
    const m = meshOf(plan(FREE, site));
    expect(heights(m, "L1/wall:gw")).toEqual([0, 1500]);
    expect(boxOf(m, "L1/slab:slab")[1]).toBe(12_100);
    expect(rows(m, "wall-on-ground")).toEqual([]);
    expect(sceneOf(plan(FREE, site)).levels[0]).not.toHaveProperty("house");
  });

  it("goes down with one end at the house, thinner or thicker, and leaves the house's wall whole", () => {
    for (const thickness of [100, 300, 500]) {
      const m = meshOf(plan(`wall garden id=gw thickness ${thickness} height 1500 { (7000,3000) (12000,3000) }`));
      expect(heights(m, "L1/wall:gw")[0], `${thickness}`).toBe(-600);
      expect(boxOf(m, "L1/slab:slab")[1], `${thickness}`).toBe(7150);
      expect(heights(m, "L1/wall:w"), `${thickness}`).toEqual([0, 3000]);
    }
  });

  it("is a wall that closes a yard on the house, too", () => {
    const m = meshOf(
      plan("wall garden id=gw thickness 200 height 1500 { (0,6000) (0,12000) (7000,12000) (7000,6000) }"),
    );
    expect(heights(m, "L1/wall:gw")).toEqual([-600, 900]);
    expect(boxOf(m, "L1/slab:slab")[3]).toBe(6150);
  });

  it("takes its gate, its window and what hangs on it along", () => {
    const m = meshOf(
      plan(`wall garden id=gw thickness 200 height 2400 { (-3000,-3000) (9000,-3000) }
  door id=gate on gw at 5000 width 1000
  window id=slot on gw at 8000 width 900 sill 600 head 1500
  wall screen id=sc thickness 200 height 2400 { (10000,0) (10000,6000) }
  furniture tv id=tv at (9700,2000) size 200x1200`),
    );
    const flat = meshOf(
      plan(
        `wall screen id=sc thickness 200 height 2400 { (10000,0) (10000,6000) }
  furniture tv id=tv at (9700,2000) size 200x1200`,
        "",
      ),
    );
    expect(heights(m, "L1/wall:gw")).toEqual([-600, 1800]);
    expect(heights(m, "L1/door:gate")).toEqual([-600, 1500]);
    expect(heights(m, "L1/window:slot:glass")).toEqual([0, 900]);
    expect(heights(m, "L1/door:d")[0]).toBeGreaterThanOrEqual(0);
    expect(heights(m, "L1/furniture:tv")).toEqual(heights(flat, "L1/furniture:tv").map((z) => z - 600));
  });

  it("keeps its top and reaches down where it carries the storey above", () => {
    const m = meshOf(SECOND_FLOOR);
    expect(heights(m, "L1/wall:under")).toEqual([-600, 3000]);
    expect(rows(m, "wall-on-ground")).toEqual([["under", { foot: -600, top: "kept" }]]);
  });

  it("stays at the floor on a deck", () => {
    const m = meshOf(plan(`outdoor deck id=dk at (7150,0) size 6000x6000\n  ${FREE}`));
    expect(heights(m, "L1/wall:gw")).toEqual([0, 1500]);
  });

  it("is also the demolished one, and never a partition or a stub in a room", () => {
    const m = meshOf(
      plan(`wall garden id=old thickness 200 height 1500 status demolish { (9000,1000) (12000,1000) }
  wall partition id=stub thickness 100 { (0,3000) (2000,3000) }
  wall partition id=isle thickness 100 { (3000,2000) (3000,4000) }`),
    );
    expect(heights(m, "L1/wall:old:demolish")).toEqual([-600, 900]);
    expect(heights(m, "L1/wall:stub")[0]).toBe(0);
    expect(heights(m, "L1/wall:isle")[0]).toBe(0);
  });

  it("does the same in a mirrored and a turned file", () => {
    for (const map of [same, (x, y) => [-x, y], (x, y) => [-y, x]] as Turn[]) {
      const wall = `wall garden id=gw thickness 200 height 1500 { ${pts(map, [
        [7000, 3000],
        [12000, 3000],
      ])} }`;
      const m = meshOf(plan(wall, "ground -600", map));
      expect(heights(m, "L1/wall:gw")).toEqual([-600, 900]);
      const [x0, x1, y0, y1] = boxOf(m, "L1/slab:slab");
      expect([x1 - x0, y1 - y0].sort()).toEqual([6300, 7300]);
    }
  });

  it("on a terrain stands on the lowest ground under it", () => {
    const slope =
      "terrain { tri (-5000,-5000,0) (15000,-5000,0) (15000,15000,-3000)\n tri (-5000,-5000,0) (15000,15000,-3000) (-5000,15000,-3000) }";
    const m = meshOf(plan("wall garden id=gw thickness 200 height 1500 { (11000,-4000) (11000,14000) }", slope));
    // The slope falls 150 mm a metre from y -5 m; the wall's low end is at y 14.1 m.
    expect(heights(m, "L1/wall:gw")).toEqual([-2865, -1365]);
    expect(boxOf(m, "L1/slab:slab")[1]).toBe(7150);
  });
});

describe("a lawn drawn over the house", () => {
  it.each(["lawn", "planting", "soil", "gravel", "sand", "water"])("%s stops at the walls", (kind) => {
    for (const site of ["", "ground -600"]) {
      const m = meshOf(plan(`outdoor ${kind} id=lw ${LOT}`, site));
      const top = site ? -600 : 0;
      expect(heights(m, "L1/outdoor:lw")).toEqual([top - 50, top]);
      const p = m.nodes.find((n) => n.key === "L1/outdoor:lw")?.shells.flatMap((s) => s.positions) ?? [];
      // No corner of it is inside the walls' outer face.
      const inside = p.some(
        (x, i) =>
          i % 3 === 0 && x > -150_000 && x < 7_150_000 && (p[i + 2] ?? 0) > -150_000 && (p[i + 2] ?? 0) < 6_150_000,
      );
      expect(inside).toBe(false);
      expect(rows(m, "outdoor-not-over-rooms")).toEqual([["lw", "not drawn"]]);
    }
  });

  it.each(["paving", "patio", "driveway", "deck"])("%s is built over it as before", (kind) => {
    const m = meshOf(plan(`outdoor ${kind} id=lw ${LOT}`));
    expect(heights(m, "L1/outdoor:lw")[1]).toBeGreaterThanOrEqual(0);
    expect(rows(m, "outdoor-not-over-rooms")).toEqual([]);
  });

  it("beside the walls, up to their face, is left alone", () => {
    const m = meshOf(plan("outdoor lawn id=lw at (7150,0) size 5000x6000", ""));
    expect(boxOf(m, "L1/outdoor:lw")).toEqual([7150, 12150, 0, 6000, -50, 0]);
    expect(rows(m, "outdoor-not-over-rooms")).toEqual([]);
  });

  it("a pool written in a room is kept", () => {
    const pool = meshOf(plan("outdoor water id=p at (1000,1000) size 3000x2000", ""));
    expect(boxOf(pool, "L1/outdoor:p").slice(0, 4)).toEqual([1000, 4000, 1000, 3000]);
  });

  it("on the roof of the storey below stops at its own storey's walls alone", () => {
    const m = meshOf(SECOND_FLOOR);
    expect(boxOf(m, "L2/outdoor:green").slice(0, 2)).toEqual([5150, 9000]);
  });
});

describe("the note that a terrain is not drawn", () => {
  const TRI = "terrain { tri (-9000,-9000,-900) (15000,-9000,-900) (0,15000,-300) }";
  const notes = (site: string, view: Parameters<typeof drawView>[1]): string[] => {
    const r = drawView(plan("section A (4000,-6000)->(4000,12000) look east", site), view, { world: WORLD });
    if (!r.ok) throw new Error(r.refusal.message);
    return r.notes.map((n) => n.en).filter((n) => n.includes("terrain"));
  };
  it.each([[{ kind: "section", at: "A" }], [{ kind: "elevation", side: "south" }]] as Array<
    [Parameters<typeof drawView>[1]]
  >)("$kind: with a terrain, whether or not `ground` is written", (view) => {
    expect(notes(TRI, view)).toEqual(["Not drawn: the terrain. The ground is drawn level at ±0.000."]);
    expect(notes(`${TRI} ground -300`, view)).toEqual(["Not drawn: the terrain. The ground is drawn level at -0.300."]);
    expect(notes("ground -300", view)).toEqual([]);
    expect(notes("", view)).toEqual([]);
  });
});
