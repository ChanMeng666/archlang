/**
 * Walls that run round no room, and lawns drawn over the house (card RM9.557). One 7 × 6 m house at ±0 with a garden
 * wall beside it; each case changes the ground, the wall or what lies over the rooms.
 */
import { describe, expect, it } from "vitest";
import { checkShells } from "../src/check/verify.js";
import { offRooms } from "../src/mesh/over-rooms.js";
import { type StoreyGround, storeyGround } from "../src/mesh/site-ground.js";
import { MAX_SLAB_CUT_WORK, SlabCuts } from "../src/mesh/slab-cuts.js";
import { houseLevel, laidWalls, wallMoves } from "../src/mesh/wall-on-ground.js";
import { freeWalls } from "../src/scene3d/free-walls.js";
import { roofPlan } from "../src/roofplan/plan.js";
import {
  type Assumption,
  adaptPlan,
  buildMesh,
  drawView,
  type Level,
  type Mesh3D,
  type Pt,
  type Scene3D,
  validateScene3D,
  walkBuilding,
  walkFloor,
} from "../src/index.js";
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

  it("a passage in it keeps its lining and casing: its ends still meet the wall (card RM8.6c)", () => {
    const body = `wall garden id=gw thickness 200 height 2400 { (-3000,-3000) (9000,-3000) }
  opening id=pass at (5000,-3000) wall gw width 1000 head 2100`;
    const [low, flat] = [meshOf(plan(body)), meshOf(plan(body, ""))];
    expect(low.assumptions.filter((a) => a.rule === "opening-end-bare")).toEqual([]);
    for (const part of ["lining", "casing"]) {
      const key = `L1/opening:pass:${part}`;
      const [bottom, top] = heights(flat, key) as [number, number];
      expect(heights(low, key), part).toEqual([bottom - 600, top - 600]);
    }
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
      expect(rows(m, "outdoor-not-over-rooms")).toEqual([["lw", "this part is not drawn"]]);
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

/** The heights (mm) between which a node is solid over plan point `x`, `y`; parts that meet are one. */
function solidOver(m: Mesh3D, key: string, x: number, y: number): Array<[number, number]> {
  const [px, py] = [x * 1000 + 0.31, y * 1000 + 0.17];
  const spans = (m.nodes.find((n) => n.key === key)?.shells ?? []).flatMap((s) => {
    const zs: number[] = [];
    for (let i = 0; i < s.indices.length; i += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => {
        const v = 3 * (s.indices[i + k] as number);
        return [s.positions[v], s.positions[v + 2], s.positions[v + 1]] as [number, number, number];
      }) as [[number, number, number], [number, number, number], [number, number, number]];
      const den = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1]);
      if (den === 0) continue;
      const u = ((b[1] - c[1]) * (px - c[0]) + (c[0] - b[0]) * (py - c[1])) / den;
      const v = ((c[1] - a[1]) * (px - c[0]) + (a[0] - c[0]) * (py - c[1])) / den;
      if (u >= 0 && v >= 0 && u + v <= 1) zs.push((u * a[2] + v * b[2] + (1 - u - v) * c[2]) / 1000);
    }
    zs.sort((p, q) => p - q);
    return zs.length > 1 ? [[zs[0], zs[zs.length - 1]] as [number, number]] : [];
  });
  const out: Array<[number, number]> = [];
  for (const [lo, hi] of spans.sort((p, q) => p[0] - q[0])) {
    const last = out[out.length - 1];
    if (last && lo <= last[1] + 0.01) last[1] = Math.max(last[1], Math.round(hi));
    else out.push([Math.round(lo), Math.round(hi)]);
  }
  return out;
}

describe("what a wall round no room carries", () => {
  const GATE = (tail: string) => `wall garden id=gw thickness 200 ${tail} { (-3000,-3000) (9000,-3000) }
  door id=gate on gw at 5000 width 1000`;

  it.each(["", "height 3000"])("is not the roof the preview assumes over the house (`%s`)", (tail) => {
    const m = meshOf(plan(GATE(tail)));
    expect(heights(m, "L1/wall:gw")).toEqual([-600, 2400]);
    expect(heights(m, "L1/door:gate")).toEqual([-600, 1500]);
    expect(solidOver(m, "L1/wall:gw", 2000, -3000)).toEqual([[1500, 2400]]);
    // That roof lies on the house, and not over the garden wall.
    expect(boxOf(m, "L1/roof:roof").slice(0, 4)).toEqual([-150, 7150, -150, 6150]);
    expect(rows(m, "wall-on-ground")).toEqual([["gw", { foot: -600, top: "moved with it" }]]);
  });

  it("the house's assumed roof lies on the house's walls, whatever the garden wall's height", () => {
    const low = (site: string) =>
      meshOf(
        plan(FREE.replace(" height 1500", ""), site).replace(
          "id=w exterior thickness 300",
          "id=w exterior thickness 300 height 2400",
        ),
      );
    expect(heights(low("ground -600"), "L1/roof:roof")).toEqual([2400, 2550]);
  });

  it("goes down to the ground with its gate where it does carry, and the lintel reaches up", () => {
    const m = meshOf(
      SECOND_FLOOR.replace(
        "{ (11000,0) (11000,6000) }",
        "{ (11000,0) (11000,6000) }\n    door id=gate on under at 3000 width 1000\n    window id=slot on under at 5000 width 600 sill 900 head 2100",
      ),
    );
    expect(heights(m, "L1/wall:under")).toEqual([-600, 3000]);
    expect(heights(m, "L1/door:gate")).toEqual([-600, 1500]);
    expect(solidOver(m, "L1/wall:under", 11000, 3000)).toEqual([[1500, 3000]]);
    expect(solidOver(m, "L1/wall:under", 11000, 1000)).toEqual([[-600, 3000]]);
    // A window stays at the height it is written at, and the wall goes down under it.
    expect(heights(m, "L1/window:slot:glass")).toEqual([900, 2100]);
    expect(solidOver(m, "L1/wall:under", 11000, 5000)).toEqual([
      [-600, 900],
      [2100, 3000],
    ]);
  });

  it.each([
    ["ground -600", -600],
    ["ground -2700", -2700],
    ["ground -30", -30],
  ])("on `%s` with the head of its gate over and under the floor", (site, foot) => {
    const m = meshOf(
      SECOND_FLOOR.replace("ground -600", site).replace(
        "{ (11000,0) (11000,6000) }",
        "{ (11000,0) (11000,6000) }\n    door id=gate on under at 3000 width 1000",
      ),
    );
    expect(solidOver(m, "L1/wall:under", 11000, 3000)).toEqual([[foot + 2100, 3000]]);
    expect(solidOver(m, "L1/wall:under", 11000, 1000)).toEqual([[foot, 3000]]);
  });

  it("cut along the edge of the storey above, with a gate in the one part and a window in the other", () => {
    const m = meshOf(
      SECOND_FLOOR.replace(
        "{ (11000,0) (11000,6000) }",
        `{ (9000,1000) (13400,1000) }
    door id=gate on under at 1200 width 1000
    window id=slot on under at 3400 width 600 sill 900 head 2100`,
      )
        .replace("size 5000x6000 uses bedroom", "size 11300x6000 uses bedroom")
        .replace("(5000,0) (5000,6000)", "(11300,0) (11300,6000)")
        .replace(/ +outdoor (lawn|deck).*\n/g, ""),
    );
    expect(rows(m, "wall-on-ground")).toEqual([["under", { foot: -600, top: "kept" }]]);
    // Under the slab above it ends at that slab's underside.
    expect(solidOver(m, "L1/wall:under", 9400, 1000)).toEqual([[-600, 2800]]);
    expect(solidOver(m, "L1/wall:under", 10200, 1000)).toEqual([[1500, 2800]]);
    expect(solidOver(m, "L1/wall:under", 12400, 1000)).toEqual([
      [-600, 900],
      [2100, 3000],
    ]);
    expect(solidOver(m, "L1/wall:under", 13100, 1000)).toEqual([[-600, 3000]]);
  });

  const CARPORT = (roof: string) => `wall garden id=g1 thickness 200 height 2400 { (9000,0) (9000,6000) }
  wall garden id=g2 thickness 200 height 2400 { (12000,0) (12000,6000) }
  ${roof}`;
  it("is a flat roof whose underside its top reaches, also one with a height of its own", () => {
    const m = meshOf(plan(CARPORT("roof polygon (8800,-100) (12200,-100) (12200,6100) (8800,6100)")));
    for (const id of ["g1", "g2"]) expect(heights(m, `L1/wall:${id}`), id).toEqual([-600, 2400]);
    expect(heights(m, "L1/roof:roof_1")).toEqual([2400, 2550]);
  });

  it("is a flat roof that lies on a small part of it, as on a post", () => {
    const m = meshOf(plan(CARPORT("roof polygon (8800,5000) (12200,5000) (12200,6100) (8800,6100)")));
    for (const id of ["g1", "g2"]) expect(heights(m, `L1/wall:${id}`), id).toEqual([-600, 2400]);
  });

  it("is not a flat roof that lies clear over it", () => {
    const m = meshOf(
      plan(`wall garden id=low thickness 200 height 1000 { (10500,0) (10500,6000) }
  ${CARPORT("roof polygon (8800,-100) (12200,-100) (12200,6100) (8800,6100)")}`),
    );
    expect(heights(m, "L1/wall:low")).toEqual([-600, 400]);
    expect(heights(m, "L1/wall:g1")).toEqual([-600, 2400]);
  });

  it("is a roof two storeys up that a chimney goes through", () => {
    const at = (x: number) =>
      meshOf(`plan "C" {
  units mm
  site { ground -600 }
  level 1 height 3000 {
    room id=a at (0,0) size 7000x6000 uses living
    wall id=w1 exterior thickness 300 { (0,0) (7000,0) (7000,6000) (0,6000) close }
    door id=d on w1 at 3000 width 1000
    wall flue id=ch thickness 100 height 7500 { (${x},2500) (${x + 600},2500) (${x + 600},3300) (${x},3300) close }
  }
  level 2 height 3000 {
    room id=b at (0,0) size 7000x6000 uses bedroom
    wall id=w2 exterior thickness 300 { (0,0) (7000,0) (7000,6000) (0,6000) close }
    roof overhang 400 ridge x pitch 30 eaves 2700
  }
}`);
    const m = at(7500);
    expect(heights(m, "L1/wall:ch")).toEqual([-600, 7500]);
    expect(rows(m, "wall-on-ground")).toEqual([["ch", { foot: -600, top: "kept" }]]);
    // Along the outside wall, within the 200 mm of the room, it is the house's, and stands on its slab.
    expect(heights(at(7200), "L1/wall:ch")).toEqual([0, 7500]);
  });

  it("is a deck it stands on with a good part of its plan", () => {
    const m = meshOf(
      plan(`outdoor deck id=dk at (7150,0) size 6000x6000
  wall garden id=gw thickness 100 height 1000 { (13150,0) (13150,6000) }`),
    );
    expect(heights(m, "L1/wall:gw")).toEqual([-600, 1000]);
    expect(rows(m, "wall-on-ground")).toEqual([["gw", { foot: -600, top: "kept" }]]);
  });

  it("is no deck it only touches with its end", () => {
    const m = meshOf(
      plan(`outdoor deck id=dk at (7150,0) size 3000x6000
  wall garden id=gw thickness 200 height 1500 { (10000,3000) (16000,3000) }`),
    );
    expect(heights(m, "L1/wall:gw")).toEqual([-600, 900]);
  });
});

describe("a wall partly under what is over it", () => {
  /** The house, and a storey above it `wide` by 6 m; `up` is written in that. */
  const two = (body: string, wide: number, up = "", site = "ground -600"): string => `plan "P" {
  units mm
  site { ${site} }
  level 1 height 3000 {
    room id=a at (0,0) size 7000x6000 uses living
    wall id=w1 exterior thickness 300 { (0,0) (7000,0) (7000,6000) (0,6000) close }
    door id=d on w1 at 3000 width 1000
    ${body}
  }
  level 2 height 3000 {
    room id=b at (0,0) size ${wide}x6000 uses bedroom
    wall id=w2 exterior thickness 300 { (0,0) (${wide},0) (${wide},6000) (0,6000) close }
    ${up}
  }
}`;
  const tops = (m: Mesh3D, id = "gw") =>
    m.assumptions.filter((a) => a.id === id && a.field?.startsWith("top_mm")).map((a) => [a.rule, a.value]);

  it.each([8000, 7000])("less than half under the storey above ends at one height, from x = %d", (x) => {
    const m = meshOf(two(`wall garden id=gw thickness 200 { (${x},1000) (18000,1000) }`, 10000));
    for (const at of [9000, 12000, 17000])
      expect(solidOver(m, "L1/wall:gw", at, 1000), `${at}`).toEqual([[-600, 2400]]);
    expect(tops(m)).toEqual([]);
    // Where it is joined to the house, that is the house's wall: from the floor to the slab above.
    expect(solidOver(m, "L1/wall:gw", 7100, 1000)).toEqual([]);
    expect(solidOver(m, "L1/wall:w1", 7100, 1000)).toEqual([[0, 2800]]);
  });

  it("so little lower that its top would end in the slab above keeps that top, and is cut there", () => {
    const m = meshOf(two("wall garden id=gw thickness 200 { (8000,1000) (18000,1000) }", 10000, "", "ground -100"));
    expect(solidOver(m, "L1/wall:gw", 9000, 1000)).toEqual([[-100, 2800]]);
    expect(solidOver(m, "L1/wall:gw", 12000, 1000)).toEqual([[-100, 3000]]);
  });

  it("with no height of its own does not carry the roof of the storey above", () => {
    const roof = "roof overhang 1000 ridge x pitch 30 eaves 2700";
    const m = meshOf(two("wall garden id=gw thickness 100 { (7500,0) (7500,6000) }", 7000, roof));
    expect(heights(m, "L1/wall:gw")).toEqual([-600, 2400]);
    expect(rows(m, "wall-on-ground")).toEqual([["gw", { foot: -600, top: "moved with it" }]]);
  });

  const ROOFS = `roof polygon (12000,-1000) (14000,-1000) (14000,1620) (12000,1620) ridge x pitch 20 eaves 2600
  roof polygon (12000,END) (14000,END) (14000,7000) (12000,7000) ridge x pitch 20 eaves 2600`;
  it.each([
    // 27 % of the wall under each: together they carry it, and its top follows them.
    [4380, -600, "kept"],
    // 8 % under the second.
    [5500, -600, "moved with it"],
  ])("under two pitched roofs is read under both together, the second from y = %d", (end, foot, top) => {
    const m = meshOf(
      plan(`wall garden id=gw thickness 200 { (13000,0) (13000,6000) }\n  ${ROOFS.replaceAll("END", `${end}`)}`),
    );
    expect(rows(m, "wall-on-ground")).toEqual([["gw", { foot, top }]]);
    const under = m.assumptions.some((a) => a.id === "gw" && a.rule === "top-follows-roof");
    expect(under).toBe(top === "kept");
  });

  it("under a storey and a deck above is read under both together, an area under two counted once", () => {
    const wall = "wall garden id=gw thickness 200 { (8000,1000) (18000,1000) }";
    // 32 % under the storey, 30 % under the deck.
    const both = meshOf(two(wall, 11000, "outdoor deck id=dk at (11150,0) size 3000x3000"));
    expect(rows(both, "wall-on-ground")).toEqual([["gw", { foot: -600, top: "kept" }]]);
    // The deck lies over the same part of the wall as the storey: 32 % in all.
    const same = meshOf(two(wall, 11000, "outdoor deck id=dk at (8000,0) size 3000x3000"));
    expect(rows(same, "wall-on-ground")).toEqual([["gw", { foot: -600, top: "moved with it" }]]);
  });

  it("the rows about its top and a roof give the height it is built to", () => {
    const m = meshOf(
      plan(`wall garden id=gw thickness 200 height 3000 { (13000,0) (13000,6000) }
  roof polygon (12000,-1000) (14000,-1000) (14000,1500) (12000,1500) ridge x pitch 20 eaves 2200`),
    );
    expect(heights(m, "L1/wall:gw")).toEqual([-600, 2400]);
    for (const [rule, value] of tops(m)) expect((value as { top: number }).top, `${rule}`).toBe(2400);
    expect(tops(m).length).toBeGreaterThan(0);
  });

  it("a chimney built on the house's wall is a part of the house, however thick the wall", () => {
    const at = (thickness: number) =>
      meshOf(
        plan(`wall flue id=ch thickness 100 height 4500 { (7000,2500) (7900,2500) (7900,3300) (7000,3300) }`).replace(
          "id=w exterior thickness 300",
          `id=w exterior thickness ${thickness}`,
        ),
      );
    for (const t of [300, 600]) {
      const m = at(t);
      expect(heights(m, "L1/wall:ch"), `${t}`).toEqual([0, 4500]);
      const opened = m.assumptions.some((a) => a.rule === "roof-opened-for-chimney");
      expect(opened, `${t}`).toBe(true);
    }
  });

  it("a gate as high as the wall leaves no edge that ends in another's side", () => {
    const m = meshOf(
      SECOND_FLOOR.replace(
        "thickness 300 { (11000,0) (11000,6000) }",
        "thickness 300 height 3000 { (11000,0) (11000,6000) }\n    door id=gate on under at 3000 width 1000 head 3000",
      ),
    );
    expect(solidOver(m, "L1/wall:under", 11000, 3000)).toEqual([[2400, 3000]]);
    const shells = m.nodes.find((n) => n.key === "L1/wall:under")?.shells ?? [];
    // At the four corners of the cut the body has a point where the lintel starts.
    const at = shells.filter((s) => s.positions.some((_, k) => k % 3 === 1 && s.positions[k] === 2_400_000));
    expect(at.length).toBe(3);
  });
});

describe("a wall's top is over the floor, wherever its foot is", () => {
  const HOUSE = "wall id=w1 exterior thickness 300 { (0,0) (7000,0) (7000,6000) (0,6000) close }";
  /** One storey, its house wall as `house`; or, with `upper`, a second one 10 m wide over it. */
  const on = (ground: number, body: string, house = HOUSE, upper = false): string => `plan "T" {
  units mm
  site { ground ${ground} }
  level 1 height 3000 {
    room id=a at (0,0) size 7000x6000 uses living
    ${house}
    door id=d on w1 at 3000 width 1000
    ${body}
  }
  ${
    upper
      ? `level 2 height 3000 {
    room id=b at (0,0) size 10000x6000 uses bedroom
    wall id=w2 exterior thickness 300 { (0,0) (10000,0) (10000,6000) (0,6000) close }
  }`
      : ""
  }
}`;
  const named = (m: Mesh3D, rule: string) => m.assumptions.filter((a) => a.rule === rule).map((a) => [a.id, a.value]);
  /** The plan area (m²) of a node's top faces. */
  const over = (m: Mesh3D, key: string): number => {
    let area = 0;
    for (const { positions: p, indices: t } of m.nodes.find((n) => n.key === key)?.shells ?? [])
      for (let i = 0; i < t.length; i += 3) {
        const [a, b, c] = [t[i], t[i + 1], t[i + 2]].map((k) => [p[3 * (k as number)], p[3 * (k as number) + 2]]) as [
          [number, number],
          [number, number],
          [number, number],
        ];
        area += Math.max(0, (b[1] - a[1]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[1] - a[1])) / 2;
      }
    return area / 1e12;
  };

  it("on a higher ground ends at the slab above, as its row says", () => {
    const m = meshOf(on(500, "wall garden id=gw thickness 200 height 2600 { (8000,1000) (9500,1000) }", HOUSE, true));
    expect(heights(m, "L1/wall:gw")).toEqual([500, 2800]);
    expect(named(m, "stops-under-slab-above")).toContainEqual(["gw", 2800]);
  });

  it("on a higher ground is cut along the edge of the slab above", () => {
    const m = meshOf(on(500, "wall garden id=gw thickness 200 height 2600 { (8000,1000) (14000,1000) }", HOUSE, true));
    expect(solidOver(m, "L1/wall:gw", 9000, 1000)).toEqual([[500, 2800]]);
    expect(solidOver(m, "L1/wall:gw", 12000, 1000)).toEqual([[500, 3100]]);
    // So is one with no height of its own, where less than half of it is under that slab.
    const tall = meshOf(on(500, "wall garden id=gw thickness 200 { (8000,1000) (18000,1000) }", HOUSE, true));
    expect(solidOver(tall, "L1/wall:gw", 9000, 1000)).toEqual([[500, 2800]]);
    expect(solidOver(tall, "L1/wall:gw", 15000, 1000)).toEqual([[500, 3500]]);
  });

  it.each([
    ["a flat roof", "roof polygon (12000,-1000) (16000,-1000) (16000,7000) (12000,7000)"],
    [
      "a pitched roof",
      "roof polygon (12000,-1000) (16000,-1000) (16000,7000) (12000,7000) ridge y pitch 10 eaves 2300",
    ],
  ])("on a higher ground keeps its top where it is written to stay under %s, and says so", (_, roof) => {
    const walls = `wall garden id=gw thickness 200 height 2200 { (13000,0) (13000,6000) }
    wall garden id=g2 thickness 200 height 2400 { (15000,-500) (15000,6500) }`;
    const m = meshOf(on(500, `${walls}\n    ${roof}`));
    expect(heights(m, "L1/wall:gw")).toEqual([0, 2200]);
    expect(named(m, "wall-on-ground")).toContainEqual([
      "gw",
      expect.objectContaining({ foot: 0, top: "kept", ground: 500 }),
    ]);
    expect(named(m, "wall-through-roof").map(([id]) => id)).not.toContain("gw");
  });

  it.each([
    // The house's wall is lower than the garden's as written: the joint ends with the house's, under the roof.
    [-600, 2400, [-600, 2400]],
    // The garden's wall goes up past the roof beside it: the roof is not opened over the joint.
    [500, 3000, [500, 3500]],
  ])("the joint in the house's wall ends with that wall under the assumed roof, on a ground at %d", (g, h, built) => {
    const house = h === 3000 ? HOUSE : HOUSE.replace("300 {", `300 height ${h} {`);
    const gw = "wall garden id=gw thickness 500 { (7000,3000) (12000,3000) }";
    const m = meshOf(on(g, gw, house));
    expect(solidOver(m, "L1/wall:w1", 7000, 3000)).toEqual([[0, h]]);
    expect(solidOver(m, "L1/wall:gw", 7000, 3000)).toEqual([]);
    expect(solidOver(m, "L1/wall:gw", 9000, 3000)).toEqual([built]);
    expect(heights(m, "L1/roof:roof")).toEqual([h, h + 150]);
    // Whole over the house: 7.3 x 6.3 m.
    expect(over(m, "L1/roof:roof")).toBeCloseTo(7.3 * 6.3, 6);
    expect(named(m, "wall-through-roof")).toEqual([]);
  });

  it("a gate's head is cut at the slab above where it is built, not where it is written", () => {
    const gw =
      "wall garden id=gw thickness 200 { (7500,1000) (9800,1000) }\n    door id=gate on gw at 1200 width 900 head 2900";
    const m = meshOf(on(-600, gw, HOUSE, true));
    expect(heights(m, "L1/door:gate")).toEqual([-600, 2300]);
    expect(solidOver(m, "L1/wall:gw", 8700, 1000)).toEqual([[2300, 2800]]);
    expect(m.assumptions.filter((a) => a.id === "gate" && a.rule === "head-at-slab-above")).toEqual([]);
  });

  it("what hangs on a wall is above the walls only where it is built above them", () => {
    const hung =
      "wall garden id=gw thickness 200 { (9000,0) (9000,6000) }\n    furniture wall_ac id=ac at (9100,2000) size 200x800";
    const low = HOUSE.replace("300 {", "300 height 2200 {");
    const said = (g: number) =>
      named(meshOf(on(g, hung.replace("200 {", "200 height 1500 {"), low)), "furniture-hung-above-walls").length;
    expect(said(0)).toBe(1);
    expect(said(-600)).toBe(0);
  });

  it("keeps the height the plan writes in `height_mm`", () => {
    const lv = meshOf(on(-600, "wall garden id=gw thickness 200 height 1500 { (9000,0) (9000,6000) }"));
    expect(lv.nodes.find((n) => n.key === "L1/wall:gw")?.extras.height_mm).toBe(1500);
  });

  it("the posts under a window's sill meet the wall beside them in every point", () => {
    const m = meshOf(
      SECOND_FLOOR.replace(
        "thickness 300 { (11000,0) (11000,6000) }",
        "thickness 300 height 3000 { (11000,0) (11000,6000) }\n    window id=win on under at 3000 width 1000 sill 900 head 2100",
      ),
    );
    const shells = m.nodes.find((n) => n.key === "L1/wall:under")?.shells ?? [];
    const sill = shells.find((s) => Math.max(...s.positions.filter((_, k) => k % 3 === 1)) === 900_000);
    expect(sill?.positions.filter((v, k) => k % 3 === 1 && v === 0).length).toBeGreaterThan(0);
  });

  it("hides a roof in the roof plan up to where it is built", () => {
    const body = `wall garden id=gw thickness 200 height 2900 { (9000,2000) (9000,14000) }
    roof polygon (8000,0) (11000,0) (11000,6000) (8000,6000) ridge y pitch 1 eaves 2700`;
    const tops = (ground: number) => {
      const scene = sceneOf(on(ground, body));
      const rp = roofPlan(scene);
      // Those seen over the roof.
      return "wallTops" in rp ? rp.wallTops.filter(({ a, b }) => (a[1] + b[1]) / 2 < 5_900_000).length : -1;
    };
    // 2900 is over the roof there, and 600 lower it is under it.
    expect(tops(0)).toBeGreaterThan(0);
    expect(tops(-600)).toBe(0);
  });
});

describe("a storey that is not at the terrain", () => {
  const LAND =
    "terrain { tri (-20000,-20000,-300) (30000,-20000,-300) (30000,30000,-300)\n tri (-20000,-20000,-300) (30000,30000,-300) (-20000,30000,-300) }";
  const parapet = (site: string) => `plan "T" {
  units mm
  site { ${site} }
  level 1 height 3000 {
    room id=a at (0,0) size 9000x6000 uses living
    wall id=w1 exterior thickness 300 { (0,0) (9000,0) (9000,6000) (0,6000) close }
    door id=d on w1 at 3000 width 1000
  }
  level 2 height 3000 {
    room id=b at (0,0) size 5000x6000 uses bedroom
    wall id=w2 exterior thickness 300 { (0,0) (5000,0) (5000,6000) (0,6000) close }
    wall parapet id=pp thickness 200 height 1000 { (5000,0) (9000,0) (9000,6000) (5000,6000) }
  }
}`;
  it("can be walked on where its slab is, by the parapet of a roof terrace", () => {
    const scene = sceneOf(parapet(LAND));
    const m = buildMesh(scene);
    expect(boxOf(m, "L2/slab:slab").slice(0, 2)[1]).toBeGreaterThan(8900);
    const floor = walkBuilding(scene.levels, 1600, m)[1];
    expect(floor?.place(7000, 3000, 0, 0)).toBeDefined();
    expect(scene.levels.map((l) => l.house !== undefined)).toEqual([false, false]);
  });

  it("nor is any when the terrain is not built, for the scene or for the mesh", () => {
    const yard = "wall garden id=yard thickness 200 height 1500 { (9000,0) (13000,0) (13000,5000) (9000,5000) close }";
    const scene = sceneOf(plan(yard, LAND));
    const level = scene.levels[0] as Level;
    expect(level.house).toBeDefined();
    const built = buildMesh(scene);
    expect(built.wholeSlabs).toBeUndefined();
    expect(walkBuilding(scene.levels, 1600, built)[0]?.place(11_000, 2500, 0, 0)).toBeUndefined();
    // One triangle twice, so the outline does not close and the mesh builds no terrain: the slab goes under the yard after all, and so does the walk.
    const terrain = scene.meta.terrain as NonNullable<Scene3D["meta"]["terrain"]>;
    const twice = { ...terrain, triangles: [...terrain.triangles, ...terrain.triangles.slice(0, 1)] };
    const refused = { ...scene, meta: { ...scene.meta, terrain: twice } } as Scene3D;
    const m = buildMesh(refused);
    expect(m.assumptions.some((a) => a.rule === "terrain-cut-unresolved" && typeof a.value === "string")).toBe(true);
    expect(m.wholeSlabs).toEqual([1]);
    expect(boxOf(m, "L1/slab:slab")[1]).toBe(13_100);
    expect(walkBuilding(refused.levels, 1600, m)[0]?.place(11_000, 2500, 0, 0)).toBeDefined();
  });

  it("a square pier past the terrain is on the plan's ground, or said to be at the floor", () => {
    // Built against the end of another wall, no side of it is longer than its thickness.
    const pier = `wall g1 id=g1 thickness 400 height 1000 { (16000,3000) (18000,3000) }
  wall pier id=pier thickness 400 height 1000 { (18000,3000) (18300,3000) }`;
    const near =
      "terrain { tri (-5000,-5000,-300) (15000,-5000,-300) (15000,15000,-300)\n tri (-5000,-5000,-300) (15000,15000,-300) (-5000,15000,-300) }";
    const on = meshOf(plan(pier, `ground -600 ${near}`));
    expect(heights(on, "L1/wall:pier")).toEqual([-600, 400]);
    for (const m of [on, meshOf(plan(pier, near))])
      expect(m.assumptions.filter((a) => a.id === "pier" && a.rule === "outside-terrain")).toHaveLength(1);
  });
});

describe("an outside wall drawn off its room", () => {
  const off = (gap: number, thickness = 200) => {
    const c = gap + thickness / 2;
    return `plan "O" {
  units mm
  site { ground -600 }
  room id=l at (0,0) size 7000x6000 label "Living" uses living
  wall id=w exterior thickness ${thickness} { (${-c},${-c}) (${7000 + c},${-c}) (${7000 + c},${6000 + c}) (${-c},${6000 + c}) close }
  door id=d on w at 3000 width 1000
}
`;
  };
  it.each([0, 49, 51, 100, 199, 200])("by %d mm is the house's, and stays", (gap) => {
    for (const t of [60, 200, 500]) {
      const m = meshOf(off(gap, t));
      expect(heights(m, "L1/wall:w"), `${t}`).toEqual([0, 3000]);
      expect(boxOf(m, "L1/slab:slab").slice(0, 2), `${t}`).toEqual([-gap - t, 7000 + gap + t]);
    }
  });
  it("by more than the core's 200 mm is not", () => {
    expect(heights(meshOf(off(260)), "L1/wall:w")[0]).toBe(-600);
  });
  it("and one that only ends or turns there is a garden wall still", () => {
    for (const [line, t] of [
      ["(7100,3000) (12000,3000)", 200],
      ["(7100,3000) (9000,4900)", 100],
      ["(-3000,-150) (-100,-150) (-100,-3000)", 100],
    ] as const) {
      const m = meshOf(plan(`wall garden id=gw thickness ${t} height 1500 { ${line} }`));
      expect(heights(m, "L1/wall:gw")[0], line).toBe(-600);
    }
  });
});

describe("what reads a wall that went down", () => {
  it("a stair beside it has a rail where the wall no longer reaches the tread", () => {
    const stair = (site: string) =>
      meshOf(`plan "S" {
  units mm
  site { ${site} }
  level 1 height 3000 {
    room id=a at (0,0) size 7000x6000 uses living
    wall id=w1 exterior thickness 300 { (0,0) (7000,0) (7000,6000) (0,6000) close }
    door id=d on w1 at 3000 width 1000
    stair id=s at (9000,1000) size 1000x3300 dir up width 1000
    wall garden id=gw thickness 200 height 2000 { (10100,-500) (10100,5500) }
  }
  level 2 height 3000 {
    room id=b at (0,0) size 7000x6000 uses bedroom
    wall id=w2 exterior thickness 300 { (0,0) (7000,0) (7000,6000) (0,6000) close }
    outdoor deck id=dk at (7150,-1000) size 3000x2000
  }
}`);
    const rails = (m: Mesh3D) =>
      m.nodes.filter((n) => n.kind === "stair" && n.part === "rail").reduce((n, r) => n + r.shells.length, 0);
    const [flat, down] = [stair("ground 0"), stair("ground -600")];
    expect(heights(down, "L1/wall:gw")).toEqual([-600, 1400]);
    // 600 mm of the wall's height are three more treads with a baluster beside them.
    expect(rails(down)).toBeGreaterThan(rails(flat));
  });

  it("the walk does not go into a yard whose slab went with its walls", () => {
    const YARD = "wall garden id=yard thickness 200 height 1500 { (9000,0) (13000,0) (13000,5000) (9000,5000) close }";
    const at = (site: string) => {
      const level = sceneOf(plan(YARD, site)).levels[0] as Level;
      return walkFloor(level).place(11_000, 2500, 0, 0) !== undefined;
    };
    expect(at("ground 0")).toBe(true);
    expect(at("ground -600")).toBe(false);
  });

  it("a piece hangs on the wall nearest to it", () => {
    const m = meshOf(
      plan(`wall garden id=low thickness 100 height 2400 { (7500,-4000) (7500,7000) }
  furniture tv id=tv at (7150,2000) size 100x1200`),
    );
    const flat = meshOf(plan("furniture tv id=tv at (7150,2000) size 100x1200", ""));
    // Its back is on the house's wall, though the garden wall is within its reach.
    expect(heights(m, "L1/furniture:tv")).toEqual(heights(flat, "L1/furniture:tv"));
  });

  it("the casing of its gate is left out where a low piece on the ground stands against it", () => {
    const casing = (site: string) =>
      rows(
        meshOf(
          plan(
            `wall garden id=gw thickness 200 height 2400 { (9000,-3000) (9000,8000) }
  door id=gate on gw at 8000 width 900
  furniture bath id=ct at (9100,3500) size 600x1040`,
            site,
          ),
        ),
        "door-casing-omitted",
      );
    expect(casing("")).toHaveLength(1);
    // So deep that the piece is wholly under the floor the gate is written on.
    expect(casing("ground -900")).toEqual(casing(""));
  });

  it("a part of it past the terrain is said", () => {
    const m = meshOf(
      plan(
        "wall garden id=gw thickness 200 height 1500 { (9000,3000) (20000,3000) }",
        "terrain { tri (-5000,-5000,-300) (15000,-5000,-300) (15000,15000,-300)\n tri (-5000,-5000,-300) (15000,15000,-300) (-5000,15000,-300) }",
      ),
    );
    expect(m.assumptions.filter((a) => a.id === "gw" && a.rule === "outside-terrain")).toHaveLength(1);
  });
});

describe("when the allowance is used up", () => {
  const spent = (left = 0): SlabCuts => {
    const cuts = new SlabCuts();
    cuts.charge(MAX_SLAB_CUT_WORK - left);
    return cuts;
  };
  const level = (body: string): Level =>
    sceneOf(plan(`${body}\n  wall garden id=gw thickness 200 height 1500 { (9000,-4000) (9000,4000) }`))
      .levels[0] as Level;
  const GROUND = {
    flat: -600_000,
    at: () => true,
    past: () => false,
    reads: 12,
    zAt: () => -600_000,
  } as unknown as StoreyGround;
  const moved = (lv: Level, cuts: SlabCuts, ground = GROUND) => {
    const ledger: Assumption[] = [];
    const wall = lv.walls.find((w) => w.id === "gw") as Level["walls"][number];
    const loads = [{ plan: lv.outdoor.map((o) => o.polygon), reached: () => true }];
    const carried = { loads, follows: () => false };
    const move = wallMoves(
      houseLevel(lv, new Set([wall])),
      new Set([wall]),
      ground,
      undefined,
      carried,
      cuts,
      ledger,
    ).get(wall);
    return [move?.by, move?.foot, ledger.map((r) => r.value)];
  };

  it("the ground under a wall is paid for with the outlines of the storeys below in it", () => {
    const lv = level("");
    const own = storeyGround(lv, [], -600_000) as StoreyGround;
    const over = storeyGround(lv, [lv, lv], -600_000) as StoreyGround;
    expect(over.reads).toBe(3 * own.reads);
  });

  it("a wall not read is the house's, and is handed back", () => {
    const unread: Level["walls"] = [];
    expect(freeWalls(level(""), spent(), unread).size).toBe(0);
    expect(unread.map((w) => w.id)).toEqual(["w", "gw"]);
  });

  it("a wall whose ground is not found stays at the floor, one whose load is not read keeps its top, both said", () => {
    const lv = level("outdoor paving id=pv at (8000,-2000) size 3000x3000");
    expect(moved(lv, spent())).toEqual([
      undefined,
      undefined,
      [{ foot: 0, why: "at the floor: finding the ground under it takes more than the allowance" }],
    ]);
    expect(moved(lv, spent(80))).toEqual([
      0,
      -600_000,
      [
        {
          foot: -600,
          top: "kept",
          why: "finding what lies on it takes more than the allowance",
          joint: "not cut at the house: the wall goes to the ground there too",
        },
      ],
    ]);
    // On a higher ground it stays at the floor, and that is said too.
    const higher = { ...GROUND, flat: 500_000, zAt: () => 500_000 } as StoreyGround;
    expect(moved(lv, spent(80), higher)).toEqual([
      undefined,
      undefined,
      [{ foot: 0, top: "kept", ground: 500, why: "finding what lies on it takes more than the allowance" }],
    ]);
    expect(moved(lv, new SlabCuts())).toEqual([-600_000, -600_000, [{ foot: -600, top: "moved with it" }]]);
  });

  it("a storey is read by the one below with its walls where they are built, the joint in the house's own", () => {
    const lv = sceneOf(plan("wall garden id=gw thickness 500 { (7000,3000) (12000,3000) }")).levels[0] as Level;
    const own = new Set(lv.walls.filter((w) => w.id === "gw"));
    const house = houseLevel(lv, own);
    const [gw] = own;
    const area = (id: string, l: Level): number | undefined => l.walls.find((w) => w.id === id)?.footprint.length;
    for (const z of [-600_000, 500_000]) {
      const at = { ...GROUND, flat: z, zAt: () => z } as StoreyGround;
      const none = { loads: [], follows: () => false };
      const [laid, by] = laidWalls(house, wallMoves(house, own, at, undefined, none, new SlabCuts(), []));
      const wall = laid.walls.find((w) => w.id === "gw") as Level["walls"][number];
      expect(wall.height).toBe((gw?.height ?? 0) + z);
      expect(by.get(wall)?.by).toBe(z);
      expect([area("w", laid), area("w", lv)]).toEqual([2, 1]);
      expect(Math.min(...wall.footprint.flatMap((q) => q.outer.map(([x]) => x)))).toBeGreaterThanOrEqual(7_100_000);
    }
  });

  it("a lawn is drawn whole and said, also when only a later cut of a piece of it fails", () => {
    const lv = level(`outdoor lawn id=lw ${LOT}`);
    const whole: Assumption[] = [];
    expect(offRooms(lv, new Set(), spent(), whole)).toBeUndefined();
    expect(whole.map((r) => r.value)).toEqual(["drawn: it could not be cut at the walls"]);
    const later: Assumption[] = [];
    const cuts = new SlabCuts();
    const off = offRooms(lv, new Set(), cuts, later);
    expect(later.map((r) => r.value)).toEqual(["this part is not drawn"]);
    for (let n = MAX_SLAB_CUT_WORK; n >= 1; n = Math.floor(n / 2)) while (cuts.charge(n));
    const piece = { outer: (lv.outdoor[0] as Level["outdoor"][number]).polygon.outer };
    expect(off?.less("lw", [piece])).toEqual([piece]);
    expect(later.map((r) => r.value)).toEqual(["drawn in part: a piece could not be cut at the walls"]);
  });
});

/** The plan area (m²) of a node inside the outer face of the 7 × 6 m house's walls. */
function overHouse(m: Mesh3D, key: string): number {
  let n = 0;
  for (let x = -100; x < 7150; x += 100)
    for (let y = -100; y < 6150; y += 100) if (solidOver(m, key, x, y).length > 0) n++;
  return n / 100;
}

describe("a lawn over the house, by the area it covers", () => {
  it.each(["", "ground -600"])("nothing of it is over the rooms or their walls (`%s`)", (site) => {
    expect(overHouse(meshOf(plan(`outdoor lawn id=lw ${LOT}`, site)), "L1/outdoor:lw")).toBe(0);
    expect(overHouse(meshOf(plan(`outdoor paving id=lw ${LOT}`, site)), "L1/outdoor:lw")).toBeGreaterThan(45);
  });

  it.each([
    "steps up bottom risers 3 going 300 drop 450",
    "steps down bottom risers 2 going 300 drop 40",
    "steps down bottom risers 3 going 300 drop 450",
  ])("also with `%s`", (steps) => {
    const m = meshOf(plan(`outdoor lawn id=lot ${LOT} ${steps}`, ""));
    expect(overHouse(m, "L1/outdoor:lot")).toBe(0);
    expect(heights(m, "L1/outdoor:lot")[1]).toBe(0);
    expect(m.nodes.some((n) => n.key === "L1/outdoor:lot:steps")).toBe(true);
  });

  it("in a courtyard keeps its place on the slab, less the walls", () => {
    const m = meshOf(`plan "Y" {
  units mm
  room id=a at (0,0) size 9000x3000 uses living
  room id=b at (0,3000) size 3000x3000 uses bedroom
  room id=c at (6000,3000) size 3000x3000 uses bedroom
  room id=d at (0,6000) size 9000x3000 uses living
  walls from rooms exterior 300 partition 100
  outdoor lawn id=cl at (3000,3000) size 3000x3000
}`);
    expect(boxOf(m, "L1/outdoor:cl")).toEqual([3150, 5850, 3150, 5850, -49.5, 0.5]);
  });

  it("planting through a glass wall is built outside, and the row says that this is a part", () => {
    const m = meshOf(plan("outdoor planting id=pl at (6000,1000) size 3000x2000", ""));
    expect(boxOf(m, "L1/outdoor:pl").slice(0, 2)).toEqual([7150, 9000]);
    expect(rows(m, "outdoor-not-over-rooms")).toEqual([["pl", "this part is not drawn"]]);
  });

  /** A closed wall ring round no room but with `n` teeth, and a lawn whose teeth cross each of them. */
  const comb = (n: number, across: boolean): string => {
    const [w, l] = [60, 60 * 2 * n];
    const out: Array<[number, number]> = [];
    for (let i = 0; i < n; i++) out.push([2 * i * w, 0], [2 * i * w, l], [(2 * i + 1) * w, l], [(2 * i + 1) * w, 0]);
    out.push([l, 0], [l, -500], [0, -500]);
    return out.map(([x, y]) => (across ? `(${y},${x})` : `(${x},${y})`)).join(" ");
  };
  it("whose crossings with the rooms cannot be paid is kept whole, and said", { timeout: 30_000 }, () => {
    const started = meshOf(`plan "Comb" {
  units mm
  room id=r polygon ${comb(500, false)} uses living
  wall id=w exterior thickness 200 { (-9000,0) (-9000,5000) }
  outdoor lawn id=lw polygon ${comb(500, true)}
}`);
    expect(rows(started, "outdoor-not-over-rooms")).toEqual([["lw", "drawn: it could not be cut at the walls"]]);
  });
});
