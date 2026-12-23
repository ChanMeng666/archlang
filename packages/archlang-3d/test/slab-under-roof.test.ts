/**
 * An attic's floor slab and its finish stop at the roof carried onto the storey from below (card RM9.380, issue
 * #1731): neither stands above the roof's top, and no floor a person could stand on is lost. Heights are read off
 * the mesh's faces and compared with the slopes, worked out here from the plan's numbers.
 */
import { describe, expect, it, vi } from "vitest";
import { adaptPlan, buildMesh, type Mesh3D } from "../src/index.js";
import { proudOf } from "../src/mesh/proud.js";
import { RoofCuts } from "../src/mesh/roof.js";
import { SlabCuts } from "../src/mesh/slab-cuts.js";
import { checkShells } from "../src/node.js";
import type { Polygon, Pt } from "../src/scene3d/types.js";
import { attic, orientations, wing } from "./attic-plans.js";
import { wrapped } from "./outline-plans.js";
import { facing, heightAt, inside } from "./probe.js";

/** The work of the cuts asked for: the square of the edges and crossings of each. One past any allowance is not made. */
const cuts = vi.hoisted(() => ({ counting: false, work: 0 }));
vi.mock("../src/mesh/slab.js", async (importOriginal) => {
  const slab = await importOriginal<typeof import("../src/mesh/slab.js")>();
  const edges = (p: Polygon) =>
    [p.outer, ...(p.holes ?? [])].flatMap((r) => r.map((a, i) => [a, r[(i + 1) % r.length]] as [Pt, Pt]));
  const side = ([a, b]: [Pt, Pt], p: Pt) => Math.sign((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]));
  return {
    ...slab,
    cutUnder: (...of: Parameters<typeof slab.cutUnder>) => {
      if (cuts.counting) {
        const [own, theirs] = [edges(of[0]), of[1].flatMap(edges)];
        let n = own.length + theirs.length;
        for (const e of own)
          for (const f of theirs) if (side(e, f[0]) * side(e, f[1]) < 0 && side(f, e[0]) * side(f, e[1]) < 0) n++;
        cuts.work += n * n;
        if (n * n > 1e8) return null;
      }
      return slab.cutUnder(...of);
    },
  };
});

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
const house = (walls: string, upper = UPPER): string => `plan "House" {
  units mm
  level 2 "Upper" height ${DROP} slab 250 {
    ${upper}
  }
  level 3 "Attic" height 1500 slab 220 {
    ${walls}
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
      roofs: "L2/roof_1 L2/roof_2",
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

describe("the first review's cases", () => {
  const areas = (mesh: Mesh3D) =>
    mesh.assumptions
      .filter((a) => /^(slab|floor)-cut-under/.test(a.rule))
      .map((a) => (a.value as { area_mm2: number }).area_mm2);

  it("a floor the roof passes far beneath stays: the slab over the gable's eaves in a wing", () => {
    // The eaves of the 45° gable, 400 past its face at y −200, are at y −600: under `extra` the roof's top is 1720 to
    // 1120 under the attic floor, the slab 200 thick.
    const mesh = built(attic((x, y) => [x, y], wing));
    const [slab, floor] = [reader(mesh, "slab"), reader(mesh, "floor")];
    for (const x of range(4250, 8750, 450))
      for (const y of range(-790, -10, 60)) {
        expect(slab(x, y), `${x},${y}`).toBe(0);
        expect(floor(x, y), `${x},${y}`).toBe(5);
      }
  });

  it("behind a wall that keeps its own height the slab is whole, so no one looks in under the wall", () => {
    const mesh = built(house(`${RING.replace("200 {", "200 height 1200 {")}\n    ${ROOM}`));
    const slab = reader(mesh, "slab");
    for (const x of range(-90, 9090, 340))
      for (const y of range(910, 6090, 70)) expect(slab(x, y), `${x},${y}`).toBe(0);
    expect(rows(mesh)).toEqual([]);
  });

  it("only beside that wall: the rest of the eaves is cut", () => {
    // The south wall is 1200 high from x 0 to 4500 and follows the roof from there on.
    const walls = `wall id=a exterior thickness 200 { (4500,1000) (9000,1000) (9000,6000) (0,6000) (0,1000) }
    wall id=low exterior thickness 200 height 1200 { (0,1000) (4500,1000) }`;
    const slab = reader(built(house(`${walls}\n    ${ROOM}`)), "slab");
    for (const y of [1110, 1230, 1400]) {
      expect(slab(2000, y), String(y)).toBe(0);
      expect(slab(7000, y), String(y)).toBeUndefined();
    }
  });

  it("a wall that follows the roof in one part only keeps the slab under the part that stands", () => {
    const src = wrapped((x, y) => [x, y]).replace("eaves 2400", "eaves 1800");
    const mesh = built(src);
    const [walls, slab] = ["wall", "slab"].map((k) =>
      mesh.nodes.filter((n) => n.kind === k && n.level === 2).flatMap((n) => n.shells),
    );
    let looked = 0;
    for (const x of range(-93, 8093, 41))
      for (const y of range(407, 5593, 43)) {
        const over = walls!.some((s) => inside(s, [x * 1000, 2_401_000, y * 1000]));
        if (!over) continue;
        looked++;
        expect(
          slab!.some((s) => inside(s, [x * 1000, 2_399_000, y * 1000])),
          `${x},${y}`,
        ).toBe(true);
      }
    expect(looked).toBeGreaterThan(200);
  });

  it("a stack of the storey below goes up where the slab over it is gone", () => {
    const stack =
      "wall id=st partition thickness 100 height 4000 { (2800,1000) (3200,1000) (3200,1200) (2800,1200) close }";
    const mesh = built(house(`${RING}\n    ${ROOM}`, `${UPPER}\n    ${stack}`));
    const tops = mesh.nodes.filter((n) => n.id === "st").flatMap((n) => n.shells.flatMap((s) => s.positions));
    expect(Math.max(...tops.filter((_, i) => i % 3 === 1))).toBe(4_000_000);
    expect(mesh.assumptions.some((a) => a.rule === "stops-under-slab-above" && a.id === "st")).toBe(false);
  });

  it("the row names the storey each roof is written on", () => {
    const value = built(house(`${RING}\n    ${ROOM}`)).assumptions.find(
      (a) => a.rule === "slab-cut-under-carried-roof",
    );
    expect(value?.value).toMatchObject({ roofs: "L2/roof_1" });
  });

  it("is the same turned and mirrored, a stair's void across the line included", () => {
    const plain = (t: (x: number, y: number) => [number, number]) =>
      `plan "House" {
  units mm
  level 2 "Upper" height ${DROP} slab 250 {
    wall id=main exterior thickness 400 { (0,0) (9000,0) (9000,7000) (0,7000) close }
    room id=living polygon (0,0) (9000,0) (9000,7000) (0,7000)
    roof overhang 400 wall main ridge ${t(1, 0)[0] ? "x" : "y"} pitch 37 eaves 1250
  }
  level 3 "Attic" height 1500 slab 220 {
    wall id=a exterior thickness 200 { (0,1000) (9000,1000) (9000,6000) (0,6000) close }
    room id=attic polygon (0,1000) (9000,1000) (9000,6000) (0,6000)
    void id=v polygon (2000,1400) (3000,1400) (3000,3400) (2000,3400)
  }
}`.replace(/\((-?\d+),(-?\d+)\)/g, (_, x, y) => `(${t(Number(x), Number(y))})`);
    const [first, ...others] = orientations.map(([, t]) => built(plain(t)));
    const [slab, floor] = areas(first!) as [number, number];
    // As in the plan without a void, less the void's 1 m between y 1400 and the line.
    expect(slab / 1e6).toBeCloseTo((2 * 9200 * (reach(0) - 900) - 1000 * (reach(0) - 1400)) / 1e6, 3);
    expect(floor / 1e6).toBeCloseTo((2 * 9000 * (reach(5) - 1000) - 1000 * (reach(5) - 1400)) / 1e6, 3);
    expect(reader(first!, "slab")(2500, 1600)).toBeUndefined();
    for (const mesh of others)
      for (const [i, a] of areas(mesh).entries()) expect(Math.abs(a - ([slab, floor][i] as number))).toBeLessThan(20);
  });

  it("under a mono-pitch only the low side is cut", () => {
    const upper = UPPER.replace("ridge x pitch 37", "rise down pitch 37");
    const slab = reader(built(house(`${RING}\n    ${ROOM}`, upper)), "slab");
    // One slope over the whole depth, from its eaves at y −200.
    expect(slab(4000, 1200)).toBeUndefined();
    for (const y of [reach(0) + 1, 3500, 5900, 6090]) expect(slab(4000, y), String(y)).toBe(0);
  });

  it("a slab whose every part comes out is left out, with its row", () => {
    // From y 1200 to 1400 in the first plan's roof: over it to y 1259, and too thin a wedge up to 1459.
    const mesh = built(
      house(
        "wall id=a exterior thickness 100 { (0,1250) (9000,1250) (9000,1390) (0,1390) close }\n    room id=attic at (0,1250) size 9000x140",
      ),
    );
    expect(mesh.nodes.some((n) => n.level === 3 && (n.kind === "slab" || n.kind === "floor"))).toBe(false);
    expect(rows(mesh).map(([rule]) => rule)).toEqual(["slab-cut-under-carried-roof", "floor-cut-under-carried-roof"]);
  });

  it("a wedge that closes to nothing at two corners in a row is a closed solid without a doubled face", () => {
    // Under both roofs near the valley the slab's wedge runs out in a corner cut into two by rounding.
    const upper = `wall id=main exterior thickness 400 { (0,4000) (9000,4000) (9000,11000) (0,11000) close }
    wall id=wing exterior thickness 400 { (4000,0) (9000,0) (9000,4000) (4000,4000) close }
    room id=living at (0,4000) size 9000x7000
    room id=bed at (4000,0) size 5000x4000
    roof overhang 350 wall wing ridge y pitch 15 eaves 2350
    roof overhang 400 wall main ridge x pitch 37 eaves 1467`;
    const walls = `wall id=a exterior thickness 200 { (0,5247) (8167,5247) (8167,9851) (0,9851) close }
    room id=attic at (0,5247) size 8167x4604`;
    // `built` checks every shell.
    const mesh = built(house(walls, upper).replace("slab 220", "slab 150"));
    expect(rows(mesh).map(([rule]) => rule)).toEqual(["slab-cut-under-carried-roof", "floor-cut-under-carried-roof"]);
  });

  it("the work is paid for before it is done: past the allowance the slab is whole and the ledger says so", () => {
    const stacks = Array.from({ length: 710 }, (_, k) => {
      const [x, y] = [100 + 120 * (k % 71), 1050 + 100 * Math.floor(k / 71)];
      return `wall id=s${k} partition thickness 10 height 3000 { (${x},${y}) (${x + 60},${y}) (${x + 60},${y + 60}) (${x},${y + 60}) close }`;
    });
    const rooms = Array.from({ length: 100 }, (_, k) => `room id=r${k} at (${10 * k},1000) size 8000x5000`);
    let asked = 0;
    let after = 0;
    const charge = RoofCuts.prototype.charge;
    const spy = vi.spyOn(RoofCuts.prototype, "charge").mockImplementation(function (this: RoofCuts, n: number) {
      const paid = charge.call(this, n);
      if (paid) asked += n;
      else after++;
      return paid;
    });
    try {
      const mesh = built(house([RING, ...rooms, ...stacks].join("\n    ")));
      expect(asked).toBeLessThanOrEqual(3 * 8_000_000);
      expect(after).toBeGreaterThan(0);
      expect(reader(mesh, "slab")(8500, 950)).toBe(0);
      const said = mesh.assumptions.filter((a) => a.rule.includes("-not-cut-under-carried-roof")).map((a) => a.rule);
      expect(new Set(said)).toEqual(new Set(["slab-not-cut-under-carried-roof", "floor-not-cut-under-carried-roof"]));
    } finally {
      spy.mockRestore();
    }
  }, 60_000);
});

describe("the second review's cases", () => {
  const LOW = RING.replace("200 {", "200 height 1200 {");
  /** The slab where the whole floor is asked for: y 1110 to 1650, between the low wall and where the roof covers it. */
  const wholeBehind = (mesh: Mesh3D, but: (x: number, y: number) => boolean = () => false) => {
    const slab = reader(mesh, "slab");
    for (const x of [...range(110, 8890, 190), 1990, 2010, 2990, 3010])
      for (const y of range(1005, 1700, 23)) if (!but(x, y)) expect(slab(x, y), `${x},${y}`).toBe(0);
  };

  it("a void cuts the slab into pieces, and the low wall closes all of them", () => {
    const over = (y0: number, y1: number) => (x: number, y: number) => x > 1995 && x < 3005 && y > y0 - 5 && y < y1 + 5;
    wholeBehind(built(house(`${LOW}\n    ${ROOM}\n    void id=v at (2000,1100) size 1000x2000`)), over(1100, 3100));
    // A trench: the floor goes on past it to the wall.
    wholeBehind(built(house(`${LOW}\n    ${ROOM}\n    void id=v at (2000,1300) size 1000x100`)), over(1300, 1400));
    wholeBehind(built(house(`${LOW}\n    ${ROOM}\n    void id=v at (100,1300) size 8800x100`)), (_, y) =>
      over(1300, 1400)(2500, y),
    );
  });

  it("a low wall drawn by itself closes the floor that ends at it", () => {
    const sides = `wall id=w exterior thickness 200 { (0,1000) (0,6000) }
    wall id=e exterior thickness 200 { (9000,1000) (9000,6000) }`;
    const low = (y: number) => `wall id=low exterior thickness 200 height 1200 { (0,${y}) (9000,${y}) }`;
    wholeBehind(built(house(`${sides}\n    ${low(1000)}\n    ${ROOM}`)));
    // The same, with the room ending at the wall's inner face.
    const inner = "room id=attic at (0,1100) size 9000x4900";
    wholeBehind(built(house(`${sides}\n    ${low(1000)}\n    ${inner}`)), (_, y) => y < 1105);
  });

  it("a wall past the roof's edge closes the floor that runs on to it", () => {
    // The roof ends at y −600, the wall stands at −1000.
    const walls = `wall id=w exterior thickness 200 { (0,-1000) (0,6000) }
    wall id=e exterior thickness 200 { (9000,-1000) (9000,6000) }
    wall id=s exterior thickness 200 { (0,-1000) (9000,-1000) }`;
    const slab = reader(built(house(`${walls}\n    room id=attic at (0,-1000) size 9000x7000`)), "slab");
    for (const x of range(200, 8800, 410))
      for (const y of range(-880, 1700, 47)) expect(slab(x, y), `${x},${y}`).toBe(0);
  });

  it("crossings are paid for: a comb of a room under a comb of walls is refused, not worked out", () => {
    const um = (ps: Array<[number, number]>): Polygon => ({ outer: ps.map(([x, y]) => [x * 1000, y * 1000]) });
    const box = (x0: number, y0: number, x1: number, y1: number): Array<[number, number]> => [
      [x0, y0],
      [x1, y0],
      [x1, y1],
      [x0, y1],
    ];
    // 200 teeth of a room down one slope, 200 thin walls across them: 160,000 crossings from 1,600 edges.
    const teeth = Array.from({ length: 200 }, (_, k) => {
      const [x, y] = [100 + 40 * k, 1200 + k];
      return [
        [x, 5900],
        [x, y],
        [x + 20, y],
        [x + 20, 5900],
      ] as Array<[number, number]>;
    }).flat();
    const room = um([...teeth, [8400, 5950], [50, 5990]]);
    const walls = Array.from({ length: 200 }, (_, k) => ({
      plan: um(box(50, 1300 + 20 * k, 8300, 1304 + 20 * k)),
      closes: true,
    }));
    const ring = um(box(0, 0, 9000, 7000)).outer;
    const z = [-300, -300, 300, 300].map((v) => v * 1000);
    const roof = { id: "r", ring, form: "mono", planes: [{ ring, z, edges: ["eave", "verge", "ridge", "verge"] }] };
    const allowance = new RoofCuts();
    cuts.counting = true;
    cuts.work = 0;
    try {
      const proud = proudOf([roof as never], [], () => walls, [room], -220_000, allowance)!;
      expect(proud.split(room, 0)).toBeNull();
    } finally {
      cuts.counting = false;
    }
    expect(cuts.work).toBeLessThanOrEqual(8_000_000);
    expect(allowance.refused).toBeGreaterThan(0);
  });

  it("a stack of the storey below that straddles the floor's new edge stops whole", () => {
    const stack =
      "wall id=st partition thickness 100 height 4000 { (2800,1300) (3200,1300) (3200,1700) (2800,1700) close }";
    const mesh = built(house(`${RING}\n    ${ROOM}`, `${UPPER}\n    ${stack}`));
    const ys = mesh.nodes
      .filter((n) => n.id === "st")
      .flatMap((n) => n.shells.flatMap((s) => s.positions.filter((_, i) => i % 3 === 1)));
    // Under the slab, 220 thick: 2350 over the storey's floor.
    expect(Math.max(...ys)).toBe(2_350_000);
    expect(mesh.assumptions.some((a) => a.rule === "roof-opened-for-chimney")).toBe(false);
  });

  // Flush with the slab's underside, 2350 over the storey's floor, its low end, at y 950, would show 233 mm over the slope.
  const straddling = "(2800,1000) (3200,1000) (3200,1500) (2800,1500)";
  const turns = [
    ["mirrored", (x: number, y: number) => [9000 - x, 7000 - y]],
    ["turned", (x: number, y: number) => [7000 - y, x]],
  ] as const;
  const stub = (walls: string, turn?: (x: number, y: number) => readonly number[]): Mesh3D => {
    const src = house(
      `${RING}\n    ${ROOM.replace("at (0,1000) size 9000x5000", "polygon (0,1000) (9000,1000) (9000,6000) (0,6000)")}`,
      `${UPPER.replace("at (0,0) size 9000x7000", "polygon (0,0) (9000,0) (9000,7000) (0,7000)")}\n    ${walls}`,
    );
    if (!turn) return built(src);
    const axis = turn(1, 0)[1] === turn(0, 0)[1] ? "ridge x" : "ridge y";
    return built(
      src.replace("ridge x", axis).replace(/\((-?\d+),(-?\d+)\)/g, (_, x, y) => `(${turn(+x, +y).join(",")})`),
    );
  };
  /** How far each vertex of the walls `ids` stands over the main roof's top, mm; `back` undoes the turn. */
  const over = (mesh: Mesh3D, ids: readonly string[], back: (x: number, y: number) => number = (_, y) => y): number[] =>
    mesh.nodes
      .filter((n) => ids.includes(n.id))
      .flatMap((n) =>
        n.shells.flatMap((s) =>
          s.positions.flatMap((x, i) =>
            i % 3 === 0
              ? [
                  (s.positions[i + 1] as number) / 1000 -
                    DROP -
                    slope(back(x / 1000, (s.positions[i + 2] as number) / 1000)),
                ]
              : [],
          ),
        ),
      );

  for (const [name, turn, back] of [
    ["as drawn", undefined, undefined],
    [turns[0][0], turns[0][1], undefined],
    [turns[1][0], turns[1][1], (x: number) => x],
  ] as const)
    it(`a stack that stops whole beside the floor's new edge leaves no stub over the slope: ${name}`, () => {
      const mesh = stub(`wall id=st partition thickness 100 height 4000 { ${straddling} close }`, turn);
      // It ends at the roof's underside, 150 mm under its top, and at the slab's where that is lower.
      expect(Math.max(...over(mesh, ["st"], back))).toBeCloseTo(-150, 1);
      const said = mesh.assumptions.filter((a) => a.id === "st").map((a) => a.rule);
      expect(said).toContain("top-follows-roof");
      expect(said).not.toContain("wall-through-roof");
      expect(mesh.assumptions.some((a) => a.rule.startsWith("roof-opened-for-chimney"))).toBe(false);
    });

  // Two closed stacks side by side: the one written second is left without the side they share.
  const pair = (first: string, second: string): string =>
    [first, second]
      .map((ys, k) => {
        const [a, b] = ys.split(" ");
        return `wall id=s${k + 1} partition thickness 100 height 4000 { (2800,${a}) (3200,${a}) (3200,${b}) (2800,${b}) close }`;
      })
      .join("\n    ");

  for (const [name, turn, back] of [
    ["as drawn", undefined, undefined],
    [turns[0][0], turns[0][1], undefined],
    [turns[1][0], turns[1][1], (x: number) => x],
  ] as const)
    it(`the open side of a stack beside one that stops does not go up through the roof: ${name}`, () => {
      const mesh = stub(pair("1200 1700", "1000 1200"), turn);
      expect(Math.max(...over(mesh, ["s1", "s2"], back))).toBeLessThan(-149);
      expect(mesh.assumptions.filter((a) => a.id === "s2").map((a) => a.rule)).toContain("top-follows-roof");
    });

  for (const [name, turn, back] of [
    ["as drawn", undefined, undefined],
    [turns[0][0], turns[0][1], undefined],
    [turns[1][0], turns[1][1], (x: number) => x],
  ] as const)
    it(`nor does any stack of a row that begins at one that stops: ${name} (RM9.440)`, () => {
      const more = (id: string, x: number, y0: number, y1: number): string =>
        `wall id=${id} partition thickness 100 height 4000 { (${x},${y0}) (${x + 400},${y0}) (${x + 400},${y1}) (${x},${y1}) close }`;
      // s3 lies half on s1 and half on s2, and s4 on s3; t3 lies on s2 alone, on its other side.
      for (const row of [
        [more("s3", 3200, 1000, 1200), more("s4", 3600, 1000, 1200)],
        [more("s3", 3200, 1100, 1400)],
        [more("t3", 2400, 1000, 1200)],
      ]) {
        const mesh = stub([pair("1200 1700", "1000 1200"), ...row].join("\n    "), turn);
        expect(Math.max(...over(mesh, ["s1", "s2", "s3", "s4", "t3"], back))).toBeLessThan(-149);
      }
    });

  it("a wall beside a pair of stacks that ends under the slab keeps its height, and closes no row", () => {
    const third = (h: number): string =>
      `wall id=s3 partition thickness 100 height ${h} { (3200,1100) (3600,1100) (3600,1400) (3200,1400) close }`;
    const high = (mesh: Mesh3D, id: string): number =>
      Math.max(
        ...mesh.nodes
          .filter((n) => n.id === id)
          .flatMap((n) => n.shells.flatMap((s) => s.positions.filter((_, i) => i % 3 === 1))),
      );
    for (const [, turn] of [["as drawn", undefined], ...turns] as const)
      for (const h of [900, 2200]) {
        const mesh = stub(`${pair("1200 1700", "1000 1200")}\n    ${third(h)}`, turn);
        expect(high(mesh, "s3")).toBe(h * 1000);
        expect(mesh.assumptions.filter((a) => a.id === "s3" && a.rule === "top-follows-roof")).toEqual([]);
      }
    // The open one of the pair too.
    const low = stub(pair("1200 1700", "1000 1200").replace(/(id=s2 .*height )4000/, "$1900"));
    expect(high(low, "s2")).toBe(900_000);
  });

  it("a row the work's limit cut short at any one step: each stack stops, or keeps its height with a row", () => {
    const third =
      "wall id=s3 partition thickness 100 height 4000 { (3200,1000) (3600,1000) (3600,1200) (3200,1200) close }";
    const real = SlabCuts.prototype.charge;
    let calls = 0;
    const without = (n: number): Mesh3D => {
      calls = 0;
      const spy = vi.spyOn(SlabCuts.prototype, "charge").mockImplementation(function (this: SlabCuts, k: number) {
        if (calls++ !== n) return real.call(this, k);
        this.refused++;
        return false;
      });
      try {
        return stub(`${pair("1200 1700", "1000 1200")}\n    ${third}`);
      } finally {
        spy.mockRestore();
      }
    };
    without(-1);
    const steps = calls;
    let kept = 0;
    for (let n = 0; n < steps; n++) {
      const mesh = without(n);
      for (const id of ["s1", "s2", "s3"]) {
        if (!(Math.max(...over(mesh, [id])) > 0)) continue;
        kept++;
        const rules = mesh.assumptions.filter((a) => a.id === id).map((a) => a.rule ?? "");
        expect(
          rules.some((r) => r.endsWith("-above-not-cut")),
          `${n} ${id}: ${rules}`,
        ).toBe(true);
      }
    }
    expect(kept).toBeGreaterThan(0);
  }, 30_000);

  it("a row whose first stack goes up goes up with it, and so does a wall round a room beside one that stops", () => {
    const height = (mesh: Mesh3D, id: string): number =>
      Math.max(
        ...mesh.nodes
          .filter((n) => n.id === id)
          .flatMap((n) => n.shells.flatMap((s) => s.positions.filter((_, i) => i % 3 === 1))),
      );
    const third =
      "wall id=s3 partition thickness 100 height 4000 { (3200,1000) (3600,1000) (3600,1200) (3200,1200) close }";
    const up = stub(`${pair("1000 1200", "1200 1700")}\n    ${third}`);
    expect([height(up, "s1"), height(up, "s3")]).toEqual([4_000_000, 4_000_000]);
    const bay = `room id=cup at (3300,300) size 1000x500
    wall id=bay partition thickness 100 height 4000 { (3200,100) (4400,100) (4400,1200) (3200,1200) }`;
    expect(height(stub(`${pair("1200 1700", "1000 1200")}\n    ${bay}`), "bay")).toBe(4_000_000);
  });

  it("a closed stack beside an open one that stops still goes up, and so do two that are both beside the floor", () => {
    const tops = (mesh: Mesh3D, id: string): number =>
      Math.max(
        ...mesh.nodes
          .filter((n) => n.id === id)
          .flatMap((n) => n.shells.flatMap((s) => s.positions.filter((_, i) => i % 3 === 1))),
      );
    expect(tops(stub(pair("1000 1200", "1200 1700")), "s1")).toBe(4_000_000);
    const beside = stub(pair("1200 1400", "1000 1200"));
    expect([tops(beside, "s1"), tops(beside, "s2")]).toEqual([4_000_000, 4_000_000]);
  });

  it("an outdoor surface where the roof took the floor away is not lifted off it (RM9.439)", () => {
    const lifted = (y: number, depth: number): boolean =>
      built(house(`${RING}\n    ${ROOM}\n    outdoor id=t deck at (3000,${y}) size 800x${depth}`)).assumptions.some(
        (a) => a.id === "t" && a.rule === "outdoor-overlap-lift",
      );
    expect(lifted(1000, 200)).toBe(false);
    expect(lifted(2000, 800)).toBe(true);
  });

  it("a stack all under the slab as laid, or all beside it, is as it was", () => {
    const top = (ys: string): number => {
      const [a, b] = ys.split(" ");
      const mesh = stub(
        `wall id=st partition thickness 100 height 4000 { (2800,${a}) (3200,${a}) (3200,${b}) (2800,${b}) close }`,
      );
      expect(mesh.assumptions.some((x) => x.id === "st" && x.rule === "top-follows-roof")).toBe(false);
      return Math.max(
        ...mesh.nodes
          .filter((n) => n.id === "st")
          .flatMap((n) => n.shells.flatMap((s) => s.positions.filter((_, i) => i % 3 === 1))),
      );
    };
    expect(top("2000 2500")).toBe(2_350_000);
    expect(top("1000 1200")).toBe(4_000_000);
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
  const good: Polygon = { outer: square(100, 100, 900, 900) };
  const proud = proudOf([roof], [], () => [], [good], -200_000, new RoofCuts())!;
  expect(proud.split(good, 0)?.under).toHaveLength(1);
  const bow = [good.outer[0], good.outer[2], good.outer[1], good.outer[3]] as Pt[];
  expect(proud.split({ outer: bow }, 0)).toBeNull();
});
