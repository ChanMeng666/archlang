/**
 * A `roof polygon` with planes over a storey above its own, in 3D alone (card RM9.420). The core carries a `roof
 * overhang` up and leaves a polygon out (it may be a canopy); `scene3d/polygon-carry.ts` lets one act on a storey
 * when it covers a whole room there. Heights are worked out here from the plan's own numbers, never read back.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { resolvePlan } from "@chanmeng666/archlang";
import type { RRoof } from "@chanmeng666/archlang";
import { describe, expect, it } from "vitest";
import { adaptPlan, buildMesh, buildScene3D, drawView, type Mesh3D, validateScene3D } from "../src/index.js";
import { checkShells } from "../src/node.js";
import { carryPolygons, writtenPolygons } from "../src/scene3d/polygon-carry.js";
import type { Level } from "../src/scene3d/types.js";
import { orientations } from "./attic-plans.js";
import { WORLD } from "./corpus.js";

const DIR = join(dirname(fileURLToPath(import.meta.url)), "fixtures", "roofs");
const fixture = (name: string): string => readFileSync(join(DIR, `${name}.arch`), "utf8");
/** The reporter's plan: a 40° gable from y -650 to 7650, eaves 1300 there; the attic floor 2600 up, y 1500…5500. */
const ATTIC = fixture("polygon-attic");
const ROOF = "roof polygon (-650,-650) (9650,-650) (9650,7650) (-650,7650) ridge x pitch 40 eaves 1300";
const T40 = Math.tan((40 * Math.PI) / 180);
/** The roof's underside over the lower floor at y on its north slope, and at the ridge. */
const under = (y: number, eaves = 1300): number => eaves + (y + 650) * T40 - 150;
const PEAK = under(3500);
/** An attic wall or its flat roof where nothing acts: 2600 + 1900, and the slab on it. */
const FLAT: [number, number] = [4500, 4650];

/** `src` with each of `pairs` replaced; a text that is not there fails. */
function change(src: string, ...pairs: Array<[string, string]>): string {
  return pairs.reduce((s, [a, b]) => {
    expect(s).toContain(a);
    return s.replace(a, b);
  }, src);
}

function built(src: string) {
  const r = adaptPlan(src, { world: WORLD });
  if (!r.ok) throw new Error(`${r.refusal.code}: ${r.refusal.message}`);
  expect(validateScene3D(r.scene)).toEqual([]);
  const mesh = buildMesh(r.scene);
  expect(checkShells(mesh).failures).toEqual([]);
  return { scene: r.scene, storeys: r.storeys, mesh };
}
/** A node's points as [plan x, plan y, z] in mm; none when it is not built. */
const pointsOf = (m: Mesh3D, key: string): Array<[number, number, number]> =>
  (m.nodes.find((n) => n.key === key)?.shells ?? []).flatMap((s) =>
    Array.from({ length: s.positions.length / 3 }, (_, i): [number, number, number] => [
      (s.positions[3 * i] as number) / 1000,
      (s.positions[3 * i + 2] as number) / 1000,
      (s.positions[3 * i + 1] as number) / 1000,
    ]),
  );
const top = (m: Mesh3D, key: string): number => Math.max(...pointsOf(m, key).map((p) => p[2]));
const range = (m: Mesh3D, key: string, axis: 0 | 1 | 2): [number, number] => {
  const v = pointsOf(m, key).map((p) => p[axis]);
  return [Math.min(...v), Math.max(...v)];
};
const flatOver = (m: Mesh3D): boolean => m.nodes.some((n) => n.key === "L2/roof:roof");
const rows = (m: Mesh3D, rule: string) => m.assumptions.filter((a) => a.rule === rule).map((a) => [a.id, a.field]);
const READ = "roof-over-storey-above";
const UNREAD = "roof-over-storey-above-not-read";

describe("the reporter's attic under a polygon", () => {
  it("cuts both gables to the planes, lays no flat roof and says which roof it read", () => {
    const { scene, mesh } = built(ATTIC);
    expect(scene.levels[1]?.carried).toEqual([
      { level: 1, roof: 0, drop: 2_600_000, box: [-650_000, -650_000, 9_650_000, 7_650_000], polygon: true },
    ]);
    expect(PEAK).toBeCloseTo(4632.26, 2);
    for (const id of ["west", "east"]) {
      expect(top(mesh, `L2/wall:${id}`), id).toBeCloseTo(PEAK, 2);
      const end = pointsOf(mesh, `L2/wall:${id}`).filter((p) => p[1] === 1350);
      expect(Math.max(...end.map((p) => p[2])), id).toBeCloseTo(under(1350), 2);
    }
    expect(flatOver(mesh)).toBe(false);
    expect(rows(mesh, READ)).toEqual([["roof_1", "over(L2)"]]);
    expect(rows(mesh, UNREAD)).toEqual([]);
  });

  it("gives what the same planes give as a `roof overhang`, in the mesh and in a section across the attic", () => {
    // 1720 at the outer wall face, 500 in from the outline's edge.
    const polygon = change(ATTIC, ["eaves 1300", "eaves 1300.45"]);
    const overhang = change(ATTIC, [ROOF, "roof overhang 500 ridge x pitch 40 eaves 1720"]);
    const [a, b] = [built(polygon).mesh, built(overhang).mesh];
    for (const key of ["L2/wall:west", "L2/wall:east"]) expect(Math.abs(top(a, key) - top(b, key))).toBeLessThan(0.01);
    expect(a.nodes.map((n) => n.key)).toEqual(b.nodes.map((n) => n.key));
    const notes = (src: string) => {
      const marked = change(src, ["units mm\n", "units mm\n  section A (4500,-1000)->(4500,8000) look west\n"]);
      const d = drawView(marked, { kind: "section", at: "A" }, { world: WORLD });
      if (!d.ok) throw new Error(d.refusal.message);
      return d.notes.map((n) => n.en);
    };
    expect(notes(polygon)).toEqual(notes(overhang));
    expect(notes(polygon).join(" ")).not.toContain("flat one is assumed");
  });

  it.each(orientations)("%s", (_, transform) => {
    const turned = transform(1, 0)[0] === 0;
    const at = (s: string) => s.replace(/\((-?\d+),(-?\d+)\)/g, (_m, x, y) => `(${transform(Number(x), Number(y))})`);
    const src = at(
      change(
        ATTIC,
        ["room id=attic at (0,1500) size 9000x4000", "room id=attic polygon (0,1500) (9000,1500) (9000,5500) (0,5500)"],
        ["room id=main at (0,0) size 9000x7000", "room id=main polygon (0,0) (9000,0) (9000,7000) (0,7000)"],
        ["ridge x", turned ? "ridge y" : "ridge x"],
      ),
    );
    const { mesh } = built(src);
    for (const id of ["west", "east"]) expect(top(mesh, `L2/wall:${id}`), id).toBeCloseTo(PEAK, 2);
    expect(flatOver(mesh)).toBe(false);
  });

  it("leaves a wall with a height of its own standing through the roof", () => {
    const { mesh } = built(
      change(ATTIC, ["wall id=west exterior thickness 300", "wall id=west exterior thickness 300 height 2300"]),
    );
    expect(top(mesh, "L2/wall:west")).toBe(4900);
    expect(top(mesh, "L2/wall:east")).toBeCloseTo(PEAK, 2);
  });

  it("takes an attic as wide as the house in to where the roof meets its floor", () => {
    const { mesh } = built(
      change(
        ATTIC,
        ["at (0,1500) size 9000x4000", "at (0,0) size 9000x7000"],
        ["(0,1500) (0,5500)", "(0,0) (0,7000)"],
        ["(9000,1500) (9000,5500)", "(9000,0) (9000,7000)"],
      ),
    );
    const foot = (2600 + 150 - 1300) / T40 - 650;
    const [from, to] = range(mesh, "L2/wall:west", 1);
    expect(from).toBeCloseTo(foot, 2);
    expect(to).toBeCloseTo(7000 - foot, 2);
  });
});

const PORCH = "roof polygon (-650,-2000) (9650,-2000) (9650,1700) (-650,1700) rise down pitch 20 eaves 2500";
/** Each stays as it was: the attic's gables at the storey height, and the reason why. */
const STILL: ReadonlyArray<readonly [name: string, src: string, unread: boolean, assumed: boolean]> = [
  ["a flat canopy", change(ATTIC, [" ridge x pitch 40 eaves 1300", ""]), false, true],
  ["a pitched porch 200 mm over the wall line", change(ATTIC, [ROOF, PORCH]), true, true],
  [
    "a polygon over half of the room",
    change(ATTIC, ["(9650,-650) (9650,7650)", "(4500,-650) (4500,7650)"]),
    true,
    true,
  ],
  [
    "a polygon 1 mm short of the room",
    change(ATTIC, ["(9650,-650) (9650,7650)", "(8999,-650) (8999,7650)"]),
    true,
    true,
  ],
  [
    "an attic with a flat outline of its own",
    change(ATTIC, ["room id=attic", "roof polygon (-200,1300) (9200,1300) (9200,5700) (-200,5700)\n    room id=attic"]),
    true,
    false,
  ],
];

describe("what does not act", () => {
  it.each(STILL)("%s", (_, src, unread, assumed) => {
    const { scene, mesh } = built(src);
    expect(scene.levels[1]).not.toHaveProperty("carried");
    for (const id of ["west", "east"]) expect(top(mesh, `L2/wall:${id}`), id).toBe(FLAT[0]);
    expect(rows(mesh, UNREAD).length > 0).toBe(unread);
    expect(flatOver(mesh)).toBe(assumed);
  });

  it("a polygon that ends exactly on the room's edge acts", () => {
    const { mesh } = built(change(ATTIC, ["(9650,-650) (9650,7650)", "(9000,-650) (9000,7650)"]));
    expect(top(mesh, "L2/wall:west")).toBeCloseTo(PEAK, 2);
  });

  it("a storey height the plan does not write, on the `level` or on the plan", () => {
    const bare = change(ATTIC, ['"Upper floor" height 2600', '"Upper floor"']);
    const { scene, mesh } = built(bare);
    expect(scene.levels[1]).not.toHaveProperty("carried");
    expect(rows(mesh, UNREAD)).toEqual([["roof_1", "over(L2)"]]);
    expect(built(change(bare, ["units mm", "units mm\n  height 2600"])).scene.levels[1]?.carried).toHaveLength(1);
  });

  it("an attic with a pitched roof of its own keeps the model it has", () => {
    const own = change(ATTIC, ["room id=attic", `${ROOF.replace("eaves 1300", "eaves 100")}\n    room id=attic`]);
    const { scene, mesh } = built(own);
    expect(scene.levels[1]).not.toHaveProperty("carried");
    expect(top(mesh, "L2/wall:west")).toBeCloseTo(2600 + under(3500, 100), 2);
  });

  it("a `roof overhang` that the core refuses to carry is never taken for a polygon", () => {
    const { scene, mesh } = built(
      change(ATTIC, [ROOF, "roof overhang 500 wall shell edges eave eave eave eave pitch 40 eaves 1720"]),
    );
    expect(scene.levels[0]?.roofs[0]?.planes?.length).toBe(4);
    // It covers the whole attic room and rises above its floor: written as a polygon it would act.
    expect(scene.levels[1]).not.toHaveProperty("carried");
    expect(top(mesh, "L2/wall:west")).toBe(FLAT[0]);
    expect(flatOver(mesh)).toBe(true);
  });
});

describe("a wing and a terrace", () => {
  it("each roof acts inside its own outline: the wing's gable under its polygon, the main ones under the overhang", () => {
    const { scene, mesh } = built(fixture("polygon-wing"));
    expect(scene.levels[1]?.carried?.map((c) => [c.roof, c.polygon])).toEqual([
      [0, undefined],
      [1, true],
    ]);
    // Eaves 1500 at x 2350, 45°: 2650 to the ridge at x 5000.
    expect(top(mesh, "L2/wall:south")).toBeCloseTo(1500 + 2650 - 150, 2);
    // Eaves 1720 at the wall's outer face, y -150.
    for (const id of ["west", "east"]) expect(top(mesh, `L2/wall:${id}`), id).toBeCloseTo(1720 + 3650 * T40 - 150, 2);
    expect(rows(mesh, UNREAD)).toEqual([]);
    expect(flatOver(mesh)).toBe(false);
  });

  it("cut back over a terrace, the gable stands under the roof, the parapet stays, and nothing roofs the terrace", () => {
    const { mesh } = built(fixture("polygon-terrace"));
    expect(top(mesh, "L2/wall:east")).toBeCloseTo(PEAK, 2);
    expect(top(mesh, "L2/wall:parapet")).toBe(3500);
    expect(flatOver(mesh)).toBe(false);
    // Joined to the gable, the parapet and the gable are one outline round the terrace.
    const joined = change(fixture("polygon-terrace"), [
      "(7300,0) (9000,0) (9000,7000) (7300,7000)",
      "(6500,1500) (9000,1500) (9000,5500) (6500,5500)",
    ]);
    expect(flatOver(built(joined).mesh)).toBe(false);
  });
});

describe("a roof over part of a storey", () => {
  const rooms = (walls: string): string =>
    change(
      ATTIC,
      ["(9650,-650) (9650,7650)", "(4500,-650) (4500,7650)"],
      [
        'room id=attic at (0,1500) size 9000x4000 label "Attic" uses storage',
        'room id=attic at (0,1500) size 4500x4000 label "A" uses storage\n    room id=beside at (4500,1500) size 4500x4000 label "B" uses storage',
      ],
      ["wall id=west exterior thickness 300 { (0,1500) (0,5500) }", walls],
    );

  it("acts on the room it covers, and the other keeps its walls and its flat roof", () => {
    const { mesh } = built(rooms("wall id=west exterior thickness 300 { (0,1500) (0,5500) }"));
    expect(top(mesh, "L2/wall:west")).toBeCloseTo(PEAK, 2);
    expect(top(mesh, "L2/wall:east")).toBe(FLAT[0]);
    expect(range(mesh, "L2/roof:roof", 2)).toEqual(FLAT);
    expect(range(mesh, "L2/roof:roof", 0)).toEqual([4500, 9150]);
  });

  it("a wall mostly under it has both heights: the slope where covered, its storey's past the edge", () => {
    const { mesh } = built(rooms("wall id=west exterior thickness 300 { (0,2500) (7000,2500) }"));
    const points = pointsOf(mesh, "L2/wall:west");
    const capAt = (x: number, y: number): number =>
      Math.max(...points.filter((p) => p[0] === x && p[1] === y).map((p) => p[2]));
    for (const y of [2350, 2650]) {
      expect(capAt(-150, y), `covered, y ${y}`).toBeCloseTo(under(y), 2);
      expect(capAt(7150, y), `past it, y ${y}`).toBe(FLAT[0]);
    }
  });

  it("a wall with half or less of it under the roof keeps its height, and the ledger says it goes through", () => {
    const { mesh } = built(rooms("wall id=west exterior thickness 300 { (2000,2500) (9000,2500) }"));
    expect(range(mesh, "L2/wall:west", 2)).toEqual([2600, FLAT[0]]);
    expect(rows(mesh, "wall-through-roof")).toContainEqual(["west", "top_mm(L2)"]);
  });
});

describe("more roofs than one", () => {
  const HIGH = ROOF.replace("eaves 1300", "eaves 1800");
  it.each([
    ["the lower", `${ROOF}\n    ${HIGH}`, 1300],
    ["the higher", `${HIGH}\n    ${ROOF}`, 1800],
  ])("of two polygons over one room the first written gives the wall tops: %s", (_, roofs, eaves) => {
    const { mesh } = built(change(ATTIC, [ROOF, roofs]));
    expect(top(mesh, "L2/wall:west")).toBeCloseTo(under(3500, eaves), 2);
    expect(rows(mesh, READ)).toHaveLength(2);
  });

  it("a dormer's polygon over part of a room stays unread beside the main one", () => {
    const dormer = "roof polygon (-650,-650) (1500,-650) (1500,2500) (-650,2500) ridge y pitch 30 eaves 3000";
    const { mesh } = built(change(ATTIC, [ROOF, `${ROOF}\n    ${dormer}`]));
    expect(rows(mesh, READ)).toEqual([["roof_1", "over(L2)"]]);
    expect(rows(mesh, UNREAD)).toEqual([["roof_2", "over(L2)"]]);
    expect(top(mesh, "L2/wall:west")).toBeCloseTo(PEAK, 2);
  });

  /** A 60° gable on level 1, eaves 2400 at y 0, over two storeys of gables at x 0 and 8000. */
  const storeys = (two = "", three = ""): string => `plan "Three storeys" {
  units mm
  height 2400
  level 1 "Ground" {
    wall id=g exterior thickness 200 { (0,0) (8000,0) (8000,6000) (0,6000) close }
    room id=hall at (0,0) size 8000x6000 label "Hall" uses living
    roof polygon (-100,0) (8100,0) (8100,6000) (-100,6000) ridge x pitch 60 eaves 2400
  }
  level 2 "First" {
    ${two}
    wall id=fw exterior thickness 200 { (0,500) (0,5500) }
    room id=loft at (0,500) size 8000x5000 label "Loft" uses storage
  }
  level 3 "Top" height 2300 {
    ${three}
    wall id=tw exterior thickness 200 { (0,500) (0,5500) }
    wall id=te exterior thickness 200 { (8000,500) (8000,5500) }
    room id=a at (0,500) size 4000x5000 label "A" uses storage
    room id=b at (4000,500) size 4000x5000 label "B" uses storage
  }
}`;
  const T60 = Math.tan(Math.PI / 3);

  it("acts on both storeys above it, each lowered by its own elevation", () => {
    const { scene, mesh } = built(storeys());
    expect(scene.levels.map((l) => l.carried?.map((c) => c.drop))).toEqual([undefined, [2_400_000], [4_800_000]]);
    expect(top(mesh, "L3/wall:tw")).toBeCloseTo(2400 + 3000 * T60 - 150, 2);
    expect(rows(mesh, READ).map((r) => r[1])).toEqual(["over(L2)", "over(L3)"]);
  });

  it("the nearer storey's polygon takes the rooms it covers", () => {
    const near = "roof polygon (-100,0) (8100,0) (8100,6000) (-100,6000) ridge x pitch 45 eaves 2400";
    const { scene, mesh } = built(storeys(near));
    expect(scene.levels[2]?.carried?.map((c) => c.level)).toEqual([2]);
    expect(top(mesh, "L3/wall:tw")).toBeCloseTo(4800 + 3000 - 150, 2);
  });

  it("an outline of its own shelters one room; the other stays under the polygon", () => {
    const { scene, mesh } = built(storeys("", "roof polygon (-100,400) (4000,400) (4000,5600) (-100,5600)"));
    expect(scene.levels[2]?.carried?.[0]?.outlinedRooms).toEqual(["a"]);
    expect(top(mesh, "L3/wall:tw")).toBe(4800 + 2300);
    expect(top(mesh, "L3/wall:te")).toBeCloseTo(2400 + 3000 * T60 - 150, 2);
  });

  it("does not act on a room it covers only where it is under that floor", () => {
    // At y 1000 the underside is at 3982, under the third floor's 4800, although the ridge is far above it.
    const src = storeys()
      .replaceAll("4000x5000", "4000x500")
      .replace(/(id=t[we] .*)5500/g, "$11000");
    const { scene } = built(src);
    expect(scene.levels.map((l) => l.carried?.length)).toEqual([undefined, 1, undefined]);
  });
});

describe("on a sloping terrain", () => {
  /** Falls 2 m across the plan, from 200 below the floor at y -4000; a lawn and a fence lie beside the house. */
  const TERRAIN = `site {
    terrain {
      tri (-4000,-4000,-200) (14000,-4000,-200) (14000,12000,-2200)
      tri (-4000,-4000,-200) (14000,12000,-2200) (-4000,12000,-2200)
    }
  }
`;
  const YARD = `outdoor lawn id=yard polygon (9150,-4000) (14000,-4000) (14000,12000) (9150,12000)
    fence id=edge picket { (13000,-3000) (13000,11000) }
    room id=main`;
  const yard = change(ATTIC, ["room id=main", YARD]);
  const onSlope = (src: string): string => src.replace(/\}\s*$/, `  ${TERRAIN}}\n`);
  const outdoors = (m: Mesh3D) => m.nodes.filter((n) => n.kind === "outdoor" || n.kind === "fence");
  const building = (m: Mesh3D) => m.nodes.filter((n) => n.kind !== "outdoor" && n.kind !== "fence");

  it("the roof shapes the attic, the yard follows the ground, and neither moves the other", () => {
    const both = built(onSlope(yard)).mesh;
    const roofAlone = built(yard).mesh;
    const groundAlone = built(onSlope(change(yard, [" ridge x pitch 40 eaves 1300", ""]))).mesh;
    for (const id of ["west", "east"]) expect(top(both, `L2/wall:${id}`), id).toBeCloseTo(PEAK, 2);
    expect(flatOver(both)).toBe(false);
    expect(rows(both, READ)).toEqual([["roof_1", "over(L2)"]]);
    expect(building(both)).toEqual(building(roofAlone));
    expect(
      outdoors(both)
        .map((n) => n.key)
        .sort(),
    ).toEqual(["L1/fence:edge", "L1/outdoor:terrain:ground", "L1/outdoor:yard"]);
    expect(outdoors(both)).toEqual(outdoors(groundAlone));
    // Each half does something: the yard lies elsewhere without the terrain, the attic stands taller with a canopy.
    expect(outdoors(both)).not.toEqual(outdoors(roofAlone));
    expect(top(groundAlone, "L2/wall:west")).toBe(FLAT[0]);
    const [low, high] = range(both, "L1/outdoor:yard", 2);
    expect(high).toBeCloseTo(-200, 0);
    expect(low).toBeLessThan(-2100);
  });
});

describe("which roofs are polygons, and what the comparisons cost", () => {
  it("a span that a polygon and an overhang share names neither", () => {
    const { plan } = resolvePlan(ATTIC);
    const { storeys } = built(ATTIC);
    const roof = storeys[0]?.ir.elements.find((e): e is RRoof => e.kind === "roof") as RRoof;
    expect(writtenPolygons(plan ?? undefined)(roof)).toBe(true);
    const other = { kind: "roof", overhang: {}, span: roof.span };
    expect(writtenPolygons({ ...plan, body: [...(plan?.body ?? []), other] } as never)(roof)).toBe(false);
    expect(writtenPolygons(undefined)(roof)).toBe(false);
  });

  it("nothing acts in a scene built without what the parsed plan says", () => {
    const { storeys } = built(ATTIC);
    expect(buildScene3D(storeys, { coreVersion: "unknown" }).levels[1]).not.toHaveProperty("carried");
  });

  it("stops at its allowance, leaving the polygons unread", () => {
    const square = (x: number, side: number): Array<[number, number]> => [
      [x, 0],
      [x + side, 0],
      [x + side, side],
      [x, side],
    ];
    /** `n` narrow roofs, each over a strip of every room, then one over all: more comparisons than the allowance. */
    const run = (n: number): number => {
      const plane = (ring: Array<[number, number]>) => ({
        id: "r",
        planes: [{ ring, z: [9e6, 9e6, 9e6, 9e6], edges: ["eave", "verge", "eave", "verge"] }],
        ring,
      });
      const roofs = [...Array.from({ length: n }, (_, i) => plane(square(i * 1000, 5e5))), plane(square(-1e6, 1e7))];
      const floors = Array.from({ length: n }, (_, i) => ({ id: `f${i}`, polygon: { outer: square(i, 3e6) } }));
      const levels = [
        { level: 1, elevation: 0, roofs, floors: [] },
        { level: 2, elevation: 2e6, roofs: [], floors },
      ] as unknown as Level[];
      const standing = [roofs.map(() => ({ kind: "roof" }) as RRoof), []];
      carryPolygons(levels, standing, { isPolygon: () => true, heights: [true, true] }, () => {});
      return levels[1]?.carried?.length ?? 0;
    };
    expect(run(10)).toBe(1);
    expect(run(1000)).toBe(0);
  }, 60_000);
});
