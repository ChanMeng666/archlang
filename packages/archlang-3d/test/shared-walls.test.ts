/**
 * Two pitched roofs of one storey over the wall they share (card RM9.969): the wall ends at the higher underside,
 * whichever roof is written first. Every height here is worked out by hand from the sizes the plan writes.
 */
import { describe, expect, it } from "vitest";
import { adaptPlan, buildMesh, type Mesh3D, type Scene3D, validateScene3D } from "../src/index.js";
import { collectMesh } from "../src/mesh/build.js";
import { RoofCuts } from "../src/mesh/roof.js";
import { checkShells } from "../src/node.js";
import { inside } from "./probe.js";
import { unlikeItsShell } from "./section-oracle.js";

/** The eight ways a plan can lie: what a point and a compass word become. */
const turns: ReadonlyArray<readonly [name: string, at: (x: number, y: number) => [number, number]]> = [
  ["as drawn", (x, y) => [x, y]],
  ["rotated 90", (x, y) => [-y, x]],
  ["rotated 180", (x, y) => [-x, -y]],
  ["rotated 270", (x, y) => [y, -x]],
  ["mirrored in x", (x, y) => [-x, y]],
  ["mirrored in y", (x, y) => [x, -y]],
  ["transposed", (x, y) => [y, x]],
  ["transposed the other way", (x, y) => [-y, -x]],
];
type At = (x: number, y: number) => [number, number];
const points = (at: At, ...ps: Array<[number, number]>): string =>
  ps.map(([x, y]) => `(${at(x, y).join(",")})`).join(" ");
/** The word for the plan's `x` axis, and for its `right` side, once turned. */
const along = (at: At): "x" | "y" => (at(1, 0)[0] !== 0 ? "x" : "y");
const toLeft = (at: At): string => {
  const [x, y] = at(-1, 0);
  return x < 0 ? "left" : x > 0 ? "right" : y < 0 ? "up" : "down";
};

const built = (source: string): { scene: Scene3D; mesh: Mesh3D } => {
  const r = adaptPlan(source);
  if (!r.ok) throw new Error(r.refusal.message);
  expect(validateScene3D(r.scene)).toEqual([]);
  const mesh = buildMesh(r.scene);
  expect(checkShells(mesh).failures).toEqual([]);
  return { scene: r.scene, mesh };
};
/** The top (mm over the lowest floor) of the walls of storey `level` over a point of the plan, to 0.1 mm. */
const topAt = (m: Mesh3D, [x, y]: [number, number], level = 1): number => {
  const shells = m.nodes.filter((n) => n.kind === "wall" && n.level === level).flatMap((n) => n.shells);
  const solid = (z: number): boolean => shells.some((s) => inside(s, [(x + 0.13) * 1000, z * 1000, (y + 0.17) * 1000]));
  let [low, high] = [-500, 9000];
  for (let z = high; z > low; z -= 20)
    if (solid(z)) {
      [low, high] = [z, z + 20];
      break;
    }
  for (let k = 0; k < 9; k++) {
    const mid = (low + high) / 2;
    if (solid(mid)) low = mid;
    else high = mid;
  }
  return low;
};
const t = (deg: number): number => Math.tan((deg * Math.PI) / 180);

/** A house 8000 x 6000 with a wing 3000 x 3000 on its right, a room in each. */
const house = (at: At, roofs: readonly string[], rooms = ""): string => `plan "House and wing" {
  units mm
  wall id=main exterior thickness 200 { ${points(at, [0, 0], [8000, 0], [8000, 6000], [0, 6000])} close }
  wall id=wing exterior thickness 200 { ${points(at, [8000, 1500], [11000, 1500], [11000, 4500], [8000, 4500])} close }
  ${
    rooms ||
    `room id=hall polygon ${points(at, [0, 0], [8000, 0], [8000, 6000], [0, 6000])}
  room id=annex polygon ${points(at, [8000, 1500], [11000, 1500], [11000, 4500], [8000, 4500])}`
  }
  ${roofs.join("\n  ")}
}`;
/** The underside (mm) of each roof over a line `y` of the plan as drawn. */
const mainOver = (y: number): number => 2700 + (3100 - Math.abs(y - 3000)) * t(40) - 150;
const wingOver = (y: number): number => 2400 + (1600 - Math.abs(y - 3000)) * t(20) - 150;
const overhangs = (at: At): [string, string] => [
  `roof overhang 300 wall main ridge ${along(at)} pitch 40 eaves 2700`,
  `roof overhang 300 wall wing ridge ${along(at)} pitch 20 eaves 2400`,
];
const bothWays = <T>(pair: readonly T[]): T[][] => [[...pair], [...pair].reverse()];
/** The wall shells of a mesh with no regard to their order. */
const wallsOf = (m: Mesh3D): string[] =>
  m.nodes
    .filter((n) => n.kind === "wall")
    .flatMap((n) => n.shells.map((s) => `${n.key} ${JSON.stringify(s)}`))
    .sort();

describe("two `roof overhang`s over the wall they share", () => {
  it.each(turns)("%s: the wall goes up to the higher, whichever is written first", (_, at) => {
    const meshes = bothWays(overhangs(at)).map((roofs) => built(house(at, roofs)).mesh);
    for (const m of meshes) {
      for (const [x, y] of [
        [7950, 2000],
        [8050, 2000],
        [7950, 3900],
        [8050, 3900],
        [7950, 700],
      ] as const)
        expect(Math.abs(topAt(m, at(x, y)) - mainOver(y)), `${x},${y}`).toBeLessThan(0.5);
      // Past the main roof's verge the wing's wall is under its own roof alone.
      for (const y of [1500, 4450]) expect(Math.abs(topAt(m, at(9500, y)) - wingOver(y))).toBeLessThan(0.5);
      // It goes up through the lower roof, and the preview says so.
      const through = m.assumptions.filter((a) => a.rule === "top-through-lower-roof").map((a) => a.id);
      expect(through).toEqual(["main", "wing"]);
    }
    expect(wallsOf(meshes[0]!)).toEqual(wallsOf(meshes[1]!));
  });

  it("where the two trade height along the wall, it bends at the crossing", () => {
    // Under the wing's steeper, lower-eaved roof: 2000 + (y - 1400)·tan 60 over 2700 + (y + 100)·tan 20.
    const roofs = [
      "roof overhang 300 wall main ridge x pitch 20 eaves 2700",
      "roof overhang 300 wall wing ridge x pitch 60 eaves 2000",
    ];
    const main = (y: number) => 2700 + (3100 - Math.abs(y - 3000)) * t(20) - 150;
    const wing = (y: number) => 2000 + (1600 - Math.abs(y - 3000)) * t(60) - 150;
    for (const pair of bothWays(roofs)) {
      const { mesh } = built(house(turns[0]![1], pair));
      for (const y of [1600, 2100, 2600, 2900, 3400, 4300])
        expect(Math.abs(topAt(mesh, [8050, y]) - Math.max(main(y), wing(y))), String(y)).toBeLessThan(0.5);
    }
    expect(main(1600)).toBeGreaterThan(wing(1600));
    expect(main(2900)).toBeLessThan(wing(2900));
  });

  it("the section's wall ends where the preview's does", () => {
    for (const pair of bothWays(overhangs(turns[0]![1]))) {
      const c = collectMesh(built(house(turns[0]![1], pair)).scene);
      expect(unlikeItsShell(c)).toEqual([]);
    }
  });

  it("carried onto a storey above, they compare there too", () => {
    const plan = (roofs: readonly string[]): string => `plan "Attic" {
  units mm
  level 1 "Ground" height 2600 {
    wall id=main exterior thickness 200 { (0,0) (8000,0) (8000,6000) (0,6000) close }
    wall id=wing exterior thickness 200 { (8000,1000) (12000,1000) (12000,5000) (8000,5000) close }
    room id=hall at (0,0) size 8000x6000
    room id=annex at (8000,1000) size 4000x4000
    ${roofs.join("\n    ")}
  }
  level 2 "Attic" height 2400 {
    wall id=mid exterior thickness 200 { (8000,2000) (8000,4000) }
    room id=loft at (0,1500) size 8000x3000
    room id=nook at (8000,2000) size 4000x2000
  }
}`;
    const roofs = [
      "roof overhang 300 wall main ridge x pitch 45 eaves 2400",
      "roof overhang 300 wall wing ridge x pitch 45 eaves 2000",
    ];
    for (const pair of bothWays(roofs)) {
      const { scene, mesh } = built(plan(pair));
      expect(scene.levels[1]?.carried).toHaveLength(2);
      // 2400 + (y + 100) less the slab, over the wing's 2000 + (y - 900).
      for (const y of [2300, 2900])
        for (const x of [7950, 8050])
          expect(Math.abs(topAt(mesh, [x, y], 2) - (2400 + y + 100 - 150))).toBeLessThan(0.5);
    }
  });
});

describe("a `roof polygon` over a wing on the ground floor", () => {
  it.each(turns)("%s: the wall they share follows the higher, whichever is written first", (_, at) => {
    const roofs = [
      overhangs(at)[0],
      `roof polygon ${points(at, [7700, 1200], [11300, 1200], [11300, 4800], [7700, 4800])} rise ${toLeft(at)} pitch 15 eaves 2300`,
    ];
    for (const pair of bothWays(roofs)) {
      const { mesh } = built(house(at, pair));
      for (const y of [2000, 3900])
        for (const x of [7950, 8050])
          expect(Math.abs(topAt(mesh, at(x, y)) - mainOver(y)), `${x},${y}`).toBeLessThan(0.5);
      expect(Math.abs(topAt(mesh, at(10950, 3000)) - (2300 + 350 * t(15) - 150))).toBeLessThan(0.5);
    }
  });
});

describe("what keeps its order", () => {
  const links = (source: string) => built(source).scene.levels.flatMap((l) => l.roofs.map((r) => r.sharesWith));
  const poly = (x0: number, x1: number, eaves: number) =>
    `roof polygon (${x0},-300) (${x1},-300) (${x1},4300) (${x0},4300) rise up pitch 10 eaves ${eaves}`;
  const rooms = (...roofs: string[]): string => `plan "Rooms" {
  units mm
  wall id=w exterior thickness 200 { (0,0) (8000,0) (8000,4000) (0,4000) close }
  wall id=mid partition thickness 100 { (4000,0) (4000,4000) }
  room id=a at (0,0) size 4000x4000
  room id=b at (4000,0) size 4000x4000
  ${roofs.join("\n  ")}
}`;

  it("two roofs over exactly the same rooms: the first written", () => {
    for (const [pair, eaves] of [
      [[poly(-300, 8300, 2600), poly(-300, 8300, 3000)], 2600],
      [[poly(-300, 8300, 3000), poly(-300, 8300, 2600)], 3000],
    ] as const) {
      expect(links(rooms(...pair))).toEqual([undefined, undefined]);
      const top = eaves + 2300 * t(10) - 150;
      expect(Math.abs(topAt(built(rooms(...pair)).mesh, [4000, 2000]) - top)).toBeLessThan(0.5);
    }
  });

  it("two that meet exactly on the line between two rooms are not compared", () => {
    expect(links(rooms(poly(-300, 4000, 2600), poly(4000, 8300, 3000)))).toEqual([undefined, undefined]);
  });

  it("a low roof over a part of one room, under the roof over all of it", () => {
    expect(links(rooms(poly(-300, 8300, 3000), poly(-300, 2000, 2600)))).toEqual([undefined, undefined]);
  });

  it("one roof, and two that stand apart, have no link", () => {
    expect(links(rooms(poly(-300, 8300, 3000)))).toEqual([undefined]);
    expect(links(rooms(poly(-300, 3000, 3000), poly(5000, 8300, 2600)))).toEqual([undefined, undefined]);
  });
});

describe("the link in a Scene3D", () => {
  const scene = (): Scene3D => built(house(turns[0]![1], overhangs(turns[0]![1]))).scene;

  it("is written once for a pair, by id", () => {
    expect(scene().levels[0]?.roofs.flatMap((r) => r.sharesWith?.map((o) => [r.id, o].sort()) ?? [])).toEqual([
      ["roof_1", "roof_2"],
    ]);
  });

  it.each(["roof_1", "roof_9", "main"])("cannot name %s", (name) => {
    const bad = scene();
    bad.levels[0]!.roofs[0]!.sharesWith = [name];
    expect(validateScene3D(bad).map((e) => e.path)).toEqual(["/levels/0/roofs/0/sharesWith/0"]);
  });

  it("past the allowance the order stands, and the ledger says so", () => {
    const charge = RoofCuts.prototype.charge;
    RoofCuts.prototype.charge = () => false;
    try {
      const r = adaptPlan(house(turns[0]![1], overhangs(turns[0]![1])));
      if (!r.ok) throw new Error(r.refusal.message);
      expect(r.scene.levels[0]?.roofs.map((o) => o.sharesWith)).toEqual([undefined, undefined]);
      expect(
        r.scene.meta.assumptions.filter((a) => a.rule === "roof-heights-not-compared").map((a) => a.field),
      ).toEqual(["shared_walls(L1)"]);
    } finally {
      RoofCuts.prototype.charge = charge;
    }
  });
});
