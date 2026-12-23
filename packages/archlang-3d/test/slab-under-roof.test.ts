/**
 * An attic's floor slab and its finish stop at the roof carried onto the storey from below (card RM9.380, issue
 * #1731): neither stands above the roof's top, and no floor a person could stand on is lost. Heights are read off
 * the mesh's faces and compared with the slopes, worked out here from the plan's numbers.
 */
import { describe, expect, it } from "vitest";
import { adaptPlan, buildMesh, type Mesh3D } from "../src/index.js";
import { proudOf } from "../src/mesh/roof.js";
import { checkShells } from "../src/node.js";
import type { Polygon, Pt } from "../src/scene3d/types.js";
import { facing, heightAt } from "./probe.js";

const T = Math.tan((37 * Math.PI) / 180);
/** The attic floor over the upper one, mm. */
const DROP = 2570;
/** The top of the main gable's south slope over the attic floor, and of its north one: ridge at y 3500, ring 0…7000. */
const slope = (y: number): number => 1250 + (Math.min(y, 7000 - y) + 200) * T - DROP;
/** Where that top is `z` over the attic floor. */
const top = (z: number): number => (DROP + z - 1250) / T - 200;
/** Where the slab or the finish whose top is `z` ends: 75 mm under the roof's top, in the middle of its 150 mm. */
const reach = (z: number): number => top(z + 75);

const UPPER = `wall id=main exterior thickness 400 { (0,0) (9000,0) (9000,7000) (0,7000) close }
    room id=living at (0,0) size 9000x7000
    roof overhang 400 wall main ridge x pitch 37 eaves 1250`;
const RING = "wall id=a exterior thickness 200 { (0,1000) (9000,1000) (9000,6000) (0,6000) close }";
const ROOM = "room id=attic at (0,1000) size 9000x5000";
const house = (attic: string, upper = UPPER): string => `plan "House" {
  units mm
  level 2 "Upper" height ${DROP} slab 250 {
    ${upper}
  }
  level 3 "Attic" height 1500 slab 220 {
    ${attic}
  }
}`;

function built(src: string): Mesh3D {
  const r = adaptPlan(src);
  if (!r.ok) throw new Error(r.refusal.message);
  const mesh = buildMesh(r.scene);
  expect(checkShells(mesh).failures).toEqual([]);
  return mesh;
}
/** The highest face looking up over a plan point, mm over the attic floor; undefined where there is none. */
const reader = (mesh: Mesh3D, kind: string, level = 3) => {
  const faces = mesh.nodes
    .filter((n) => n.kind === kind && n.level === level)
    .flatMap((n) => n.shells.flatMap((s) => facing(s, true)));
  return (x: number, y: number): number | undefined => {
    const z = Math.max(...faces.map((f) => heightAt(f, [x * 1000 + 0.3, y * 1000 + 0.7], true)));
    // To the micrometre the mesh is in: a level face read off three corners is a hair off its height.
    return z === -Infinity ? undefined : Math.round(z) / 1000 - DROP;
  };
};
const range = (from: number, to: number, step: number): number[] =>
  Array.from({ length: Math.floor((to - from) / step) + 1 }, (_, i) => from + i * step);
const rows = (mesh: Mesh3D) =>
  mesh.assumptions.filter((a) => a.rule.endsWith("cut-under-carried-roof")).map((a) => [a.rule, a.id, a.field]);
const XS = range(-93, 9093, 317);
const YS = [...range(903, 6097, 53), ...range(1540, 1670, 3), ...range(5330, 5460, 3)];

describe("the attic's floor under the carried roof", () => {
  const mesh = built(house(`${RING}\n    ${ROOM}`));
  const [slab, floor] = [reader(mesh, "slab"), reader(mesh, "floor")];

  it("neither the slab nor its finish stands above the roof anywhere", () => {
    for (const x of XS)
      for (const y of YS)
        for (const z of [slab(x, y), floor(x, y)])
          if (z !== undefined) expect(z, `${x},${y}`).toBeLessThan(slope(y) - 74.98);
  });

  it("the whole floor stays where the roof is above it, at the heights it had", () => {
    // The slab's top meets the roof's at y 1551.70 and is 75 mm under it at 1651.23; the finish's, 5 mm higher, at 1657.86.
    expect([top(0), reach(0), reach(5)].map((y) => +y.toFixed(2))).toEqual([1551.7, 1651.23, 1657.86]);
    for (const x of XS.filter((v) => v > 0 && v < 9000))
      for (const y of YS) {
        const south = Math.min(y, 7000 - y);
        if (south > reach(0) + 0.1) expect(slab(x, y), `${x},${y}`).toBe(0);
        if (south > reach(5) + 0.1) expect(floor(x, y), `${x},${y}`).toBe(5);
      }
  });

  it("what is left of the slab beyond the line stays under the roof's 150 mm, so nothing opens below it", () => {
    // From the slab's underside, −220, the wedge runs up to the roof's underside.
    for (const y of [1500, 1530]) {
      expect(slope(y) - 150).toBeGreaterThan(-220);
      expect(slab(4000, y)).toBeCloseTo(slope(y) - 150, 1);
    }
    expect(slope(1400) - 150).toBeLessThan(-220);
    expect(slab(4000, 1400)).toBeUndefined();
  });

  it("the ledger gives the area of each", () => {
    expect(rows(mesh)).toEqual([
      ["slab-cut-under-carried-roof", "slab", "cut(L3)"],
      ["floor-cut-under-carried-roof", "attic", "cut(L3)"],
    ]);
    const of = (rule: string) =>
      ((mesh.assumptions.find((a) => a.rule === rule)?.value as { area_mm2: number } | undefined)?.area_mm2 ??
        Number.NaN) / 1e6;
    // Outer faces: x −100…9100, y 900 and 6100. The room: 9000 wide from y 1000.
    expect(of("slab-cut-under-carried-roof")).toBeCloseTo((2 * 9200 * (reach(0) - 900)) / 1e6, 3);
    expect(of("floor-cut-under-carried-roof")).toBeCloseTo((2 * 9000 * (reach(5) - 1000)) / 1e6, 3);
  });
});

describe("where something else keeps the place", () => {
  it("a stack that goes through the roof keeps the slab it stands on, and what is inside it", () => {
    const stack =
      "wall id=st partition thickness 100 height 3000 { (3000,1200) (3600,1200) (3600,1700) (3000,1700) close }";
    const mesh = built(house(`${RING}\n    ${ROOM}\n    ${stack}`));
    const slab = reader(mesh, "slab");
    for (const [x, y] of [
      [3000, 1200],
      [3300, 1200],
      [3300, 1400],
      [3640, 1160],
    ] as const)
      expect(slab(x, y), `${x},${y}`).toBe(0);
    expect(slab(2900, 1400)).toBeUndefined();
    expect(slab(3700, 1400)).toBeUndefined();
  });

  it("the attic's own roof over a part of it keeps that part, as an outline and with planes", () => {
    for (const own of [
      "roof polygon (-200,800) (4000,800) (4000,6200) (-200,6200)",
      "roof polygon (-200,800) (4000,800) (4000,6200) (-200,6200) ridge x pitch 20 eaves 1500",
    ]) {
      const [with_, without] = [ROOM, `${ROOM}\n    ${own}`].map((l) =>
        reader(built(house(`${RING}\n    ${l}`)), "slab"),
      );
      for (const y of [950, 1200, 1400]) {
        expect(without!(2000, y), own).toBe(0);
        expect(without!(6000, y), own).toBe(with_!(6000, y));
      }
      expect(with_!(2000, 1200)).toBeUndefined();
    }
  });

  it("under a roof that covers one end only, the slab past the roof is whole", () => {
    // The upper floor runs on 4 m to the east, clear of the gable's outline, which ends at x 9600.
    const upper = `${UPPER}
    wall id=ext exterior thickness 400 { (9000,1000) (13000,1000) (13000,6000) (9000,6000) }
    room id=more at (9000,1000) size 4000x5000`;
    const attic = `wall id=a exterior thickness 200 { (0,1000) (13000,1000) (13000,6000) (0,6000) close }
    room id=attic at (0,1000) size 13000x5000`;
    const mesh = built(house(attic, upper));
    const [slab, floor] = [reader(mesh, "slab"), reader(mesh, "floor")];
    expect(slab(9590, 1200)).toBeUndefined();
    expect(slab(9610, 1200)).toBe(0);
    expect(floor(9590, 1200)).toBeUndefined();
    expect(floor(9610, 1200)).toBe(5);
  });

  it("a wing joined at valleys keeps the slab where it is the higher roof", () => {
    // The main house from y 4000 to 11000 and a 22° wing on its north: over x 4500…8500 the wing's top, 2600 +
    // (2700 − |x − 6500|) tan 22° at x 6500, is 3691 over the upper floor and so over the attic's.
    const upper = `wall id=main exterior thickness 400 { (0,4000) (9000,4000) (9000,11000) (0,11000) close }
    wall id=wing exterior thickness 400 { (4000,0) (9000,0) (9000,4000) (4000,4000) close }
    room id=living at (0,4000) size 9000x7000
    room id=bed at (4000,0) size 5000x4000
    roof overhang 400 wall main ridge x pitch 37 eaves 1250
    roof overhang 350 wall wing ridge y pitch 22 eaves 2600`;
    const attic = `wall id=a exterior thickness 200 { (0,5200) (9000,5200) (9000,9800) (0,9800) close }
    room id=attic at (0,5200) size 9000x4600`;
    const mesh = built(house(attic, upper));
    const slab = reader(mesh, "slab");
    // The main slope is 75 mm over the attic floor 1651.23 from the wall's centreline.
    for (const y of [5250, 5400]) {
      expect(slab(1500, y)).not.toBe(0);
      expect(slab(6500, y)).toBe(0);
    }
    expect(slab(1500, 4000 + reach(0) + 1)).toBe(0);
    expect(rows(mesh).map(([rule]) => rule)).toEqual(["slab-cut-under-carried-roof", "floor-cut-under-carried-roof"]);
    // Near its own eaves, 2600 − 350 tan 22° = 2459 over the upper floor, the wing's top is under the attic's too.
    expect(mesh.assumptions.find((a) => a.rule === "slab-cut-under-carried-roof")?.value).toMatchObject({
      roofs: "roof_1 roof_2",
    });
  });

  it("under a wing that is not carried up, the attic keeps its floor", () => {
    // The wing's end toward the house is written as an eave, so only the main roof is carried. Its slope is under
    // the attic floor to y 5564.97; the wing's roof, 2600 + 2700 tan 22° = 3690.9 at x 6500, is over it there.
    const upper = `wall id=main exterior thickness 400 { (0,4000) (9000,4000) (9000,11000) (0,11000) close }
    wall id=wing exterior thickness 400 { (4000,0) (9000,0) (9000,4000) (4000,4000) close }
    room id=living at (0,4000) size 9000x7000
    room id=bed at (4000,0) size 5000x4000
    roof overhang 400 wall main ridge x pitch 37 eaves 1250
    roof overhang 350 wall wing edges eave eave verge eave pitch 22 eaves 2600`;
    const attic = `wall id=a exterior thickness 200 { (0,5000) (9000,5000) (9000,9800) (0,9800) close }
    room id=attic at (0,5000) size 9000x4800`;
    const mesh = built(house(attic, upper));
    const [slab, roof] = [reader(mesh, "slab"), reader(mesh, "roof", 2)];
    expect(roof(6500, 5200)).toBeGreaterThan(500);
    expect(slab(6500, 5200)).toBe(0);
    expect(slab(1500, 5200)).toBeUndefined();
    // Nor does it stand out of the wing itself: with eaves 2450 its foot is 120 mm under the attic floor.
    const low = built(house(attic, upper.replace("eaves 2600", "eaves 2450")));
    const [s, f, r] = [reader(low, "slab"), reader(low, "floor"), reader(low, "roof", 2)];
    let looked = 0;
    for (const x of range(3300, 9090, 73))
      for (const y of range(4905, 6100, 61))
        for (const z of [s(x, y), f(x, y)])
          if (z !== undefined) {
            looked++;
            expect(z, `${x},${y}`).toBeLessThan((r(x, y) as number) - 74.9);
          }
    expect(looked).toBeGreaterThan(500);
  });

  it("a storey no roof reaches is as it was, and the ledger has no row", () => {
    const high = house(
      "wall id=a exterior thickness 200 { (0,2000) (9000,2000) (9000,5000) (0,5000) close }\n    room id=attic at (0,2000) size 9000x3000",
    );
    const mesh = built(high);
    expect(mesh.assumptions.some((a) => a.rule === "roof-over-storey-above")).toBe(true);
    expect(rows(mesh)).toEqual([]);
    expect(mesh.nodes.find((n) => n.key === "L3/slab:slab")?.shells).toHaveLength(1);
  });
});

it("a slab that cannot be cut is kept whole: the reader is told, never given a guess", () => {
  const square = (x0: number, y0: number, x1: number, y1: number): Pt[] =>
    [
      [x0, y0],
      [x1, y0],
      [x1, y1],
      [x0, y1],
    ].map(([x, y]) => [x! * 1000, y! * 1000]);
  const planes = [
    {
      ring: square(0, 0, 1000, 1000),
      z: [-500, -500, 500, 500].map((z) => z * 1000),
      edges: ["eave", "verge", "join", "verge"],
    },
  ];
  const roof = { id: "r", ring: square(0, 0, 1000, 1000), form: "gable", planes } as never;
  const proud = proudOf([roof], [], () => [])!;
  const good: Polygon = { outer: square(100, 100, 900, 900) };
  expect(proud.split(good, 0)?.under).toHaveLength(1);
  const bow = [good.outer[0], good.outer[2], good.outer[1], good.outer[3]] as Pt[];
  expect(proud.split({ outer: bow }, 0)).toBeNull();
});
