/**
 * The assumed flat slab beside a roof the plan writes over a part of the top storey (card RM9.574): it is laid over
 * what has a room and no written roof over it. Each "before" in a comment is what the same plan built before the card.
 */
import { describe, expect, it, vi } from "vitest";
import { adaptPlan, buildMesh, type Mesh3D } from "../src/index.js";
import { BANDS_UNRESOLVED_RULE, OPENED_ROOF, PARTIAL_ROOF, WHOLE_ROOF } from "../src/mesh/build.js";
import * as proud from "../src/mesh/proud.js";
import { BESIDE_PARTIAL_ROOF, BESIDE_ROOMS_RULE, PART_OPEN_RULE } from "../src/mesh/roof-beside.js";
import { checkShells } from "../src/node.js";
import { orientations } from "./attic-plans.js";
import { area, facing, heightAt } from "./probe.js";

type Turn = (x: number, y: number) => readonly [number, number];
const plain: Turn = (x, y) => [x, y];

/** Every `(x,y)` of `source` through `turn`, and the ridge with it. */
function turned(source: string, turn: Turn): string {
  const along = turn(1, 0)[0] ? "y" : "x";
  return source
    .replace(/\((-?\d+),(-?\d+)\)/g, (_, x, y) => `(${turn(Number(x), Number(y)).map(Math.round).join(",")})`)
    .replaceAll("ridge y", `ridge ${along}`);
}

function built(source: string): Mesh3D {
  const r = adaptPlan(source);
  if (!r.ok) throw new Error(r.refusal.message);
  const mesh = buildMesh(r.scene);
  expect(checkShells(mesh).failures).toEqual([]);
  return mesh;
}

/** The assumed slab of a storey: its plan area (mm²), its shells, and whether it lies over a point (mm). */
function slabOf(mesh: Mesh3D, turn: Turn = plain, level = 1) {
  const shells = mesh.nodes.filter((n) => n.key === `L${level}/roof:roof`).flatMap((n) => n.shells);
  const up = shells.flatMap((s) => facing(s, true));
  const over = (x: number, y: number): boolean => {
    const [u, v] = turn(x, y);
    return up.some((f) => heightAt(f, [u * 1000, v * 1000], true) !== Number.NEGATIVE_INFINITY);
  };
  return { area: Math.round(up.reduce((sum, f) => sum + area(f.plan), 0) / 1e6), parts: shells.length, over };
}
const rows = (mesh: Mesh3D, rule: string) => mesh.assumptions.filter((a) => a.rule === rule);
const laidOn = (mesh: Mesh3D) => rows(mesh, "roof-default-footprint").map((a) => a.value);

const plan = (...body: string[]) => `plan "T" {\n units mm\n height 2800\n ${body.join("\n ")}\n}`;
const shell = "wall id=house exterior thickness 200 { (0,0) (10000,0) (10000,8000) (0,8000) close }";
const mid = "wall id=mid interior thickness 100 { (4000,0) (4000,8000) }";
const roomA = 'room id=a polygon (100,100) (3950,100) (3950,7900) (100,7900) label "A"';
const roomB = 'room id=b polygon (4050,100) (9900,100) (9900,7900) (4050,7900) label "B"';
const one = 'room id=a polygon (100,100) (9900,100) (9900,7900) (100,7900) label "A"';
/** A gable over the left 40 % of the house, as far as the line of `mid`. */
const gable = (to = 4000, eaves = 2800) =>
  `roof polygon (-300,-300) (${to},-300) (${to},8300) (-300,8300) ridge y pitch 30 eaves ${eaves}`;
const HOUSE = 10200 * 8200;
/** What of the house the gable is over: from its outer face to the gable's edge. */
const under = (to = 4000) => (to + 100) * 8200;

/** The most the bands left along the eaves and across the gable walls can add: where the slopes stay in the slab. */
const LIPS = 1_100_000;

describe("a pitched roof over two fifths of the house (RM9.574)", () => {
  it.each(orientations)("leaves no band of slab on the walls under its slopes, %s", (_, turn) => {
    const mesh = built(turned(plan(shell, mid, roomA, roomB, gable()), turn));
    const slab = slabOf(mesh, turn);
    // Before: 53,610,000. The outer wall kept a band of slab all round room A, through the slopes.
    expect(slab.area).toBeGreaterThanOrEqual(HOUSE - under());
    expect(slab.area).toBeLessThan(HOUSE - under() + LIPS);
    for (const [x, y] of [
      [0, 4000],
      [100, 4000],
      [2000, 0],
      [2000, 8000],
      [2000, 4000],
    ] as const)
      expect(slab.over(x, y), `${x},${y}`).toBe(false);
    for (const [x, y] of [
      [4040, 4000],
      [7000, 4000],
      [10090, 4000],
      [7000, -90],
    ] as const)
      expect(slab.over(x, y), `${x},${y}`).toBe(true);
    expect(laidOn(mesh)).toEqual([PARTIAL_ROOF]);
  });

  it.each(orientations)("does the same where the roof ends in a room, %s", (_, turn) => {
    const mesh = built(turned(plan(shell, one, gable()), turn));
    const slab = slabOf(mesh, turn);
    // Before: 53,220,000, with the band along the three walls under the gable.
    expect(slab.area).toBeLessThan(HOUSE - under() + LIPS);
    expect(slab.over(100, 4000)).toBe(false);
    expect(slab.over(2000, 0)).toBe(false);
    expect(slab.over(7000, 4000)).toBe(true);
    expect(laidOn(mesh)).toEqual([PARTIAL_ROOF]);
  });

  it("keeps the band where the roof stays in the slab or under it, and takes it where the roof comes out of it", () => {
    // Eaves 400 mm under the storey's height: the slope's top passes the slab's 953 mm in from its eaves.
    const mesh = built(plan(shell, one, gable(4000, 2400)));
    const slab = slabOf(mesh);
    expect(slab.over(0, 4000)).toBe(true);
    expect(slab.over(300, 0)).toBe(true);
    expect(slab.over(600, 0)).toBe(true);
    expect(slab.over(700, 0)).toBe(false);
    expect(slab.over(1500, 0)).toBe(false);
    expect(slab.over(2000, 8000)).toBe(false);
    // A canopy that stays under the slab takes nothing: roof-attic.test.ts, "a porch lapping the wall".
  });

  it("does the same on the storey above another", () => {
    const upper = `level 2 "Upper" height 2800 {\n ${[shell, mid, roomA, roomB, gable()].join("\n ")}\n }`;
    const lower = `level 1 "Ground" height 2800 {\n ${shell.replace("house", "g")}\n ${one.replace("id=a", "id=hall")}\n }`;
    const mesh = built(`plan "T" {\n units mm\n ${lower}\n ${upper}\n}`);
    const slab = slabOf(mesh, plain, 2);
    expect(slab.area).toBeLessThan(HOUSE - under() + LIPS);
    expect(slab.over(100, 4000)).toBe(false);
    expect(slab.over(7000, 4000)).toBe(true);
  });

  it("turned by 30 degrees it leaves no splinter", () => {
    const [c, s] = [Math.cos(Math.PI / 6), 0.5];
    const turn: Turn = (x, y) => [x * c - y * s, x * s + y * c];
    // A `ridge` does not turn by 30 degrees: one slope written by its edges does.
    const slope = "roof polygon (-300,-300) (4000,-300) (4000,8300) (-300,8300)";
    const source = turned(plan(shell, mid, roomA, roomB, slope), turn).replace(
      /roof polygon ([^\n]*)/,
      "roof polygon $1 edges eave verge wall verge pitch 20",
    );
    const slab = slabOf(built(source), turn);
    expect(slab.area).toBeGreaterThan(HOUSE - under() - HOUSE / 1000);
    expect(slab.area).toBeLessThan(HOUSE - under() + LIPS);
    expect(slab.over(2000, 4000)).toBe(false);
    // The eave is along y = -300: the walls under the high end and under the verge have no band.
    expect(slab.over(2000, 8000)).toBe(false);
    expect(slab.over(0, 4000)).toBe(false);
    expect(slab.over(7000, 4000)).toBe(true);
  });

  it("names the rooms once the roof covers half of the house, and not a millimetre before", () => {
    // The outline is 10,200 mm wide, so a gable as far as x = 5000 covers exactly half of it.
    const half = built(plan(shell, mid, roomA, roomB, gable(5000)));
    expect(laidOn(half)).toEqual([BESIDE_PARTIAL_ROOF]);
    expect(rows(half, BESIDE_ROOMS_RULE)).toMatchObject([
      { kind: "roof", id: "L1", field: "rooms", value: { laid: ["b"], under_roof: ["a"] }, provenance: "derived" },
    ]);
    expect(slabOf(half).over(100, 4000)).toBe(false);
    expect(slabOf(half).over(7000, 4000)).toBe(true);
    const less = built(plan(shell, mid, roomA, roomB, gable(4999)));
    expect(laidOn(less)).toEqual([PARTIAL_ROOF]);
    expect(rows(less, BESIDE_ROOMS_RULE)).toEqual([]);
    expect(slabOf(less).over(100, 4000)).toBe(false);
    expect(slabOf(less).over(7000, 4000)).toBe(true);
  });

  it("has no such row where every room keeps the slab, or none does", () => {
    const porch = "roof polygon (4000,-1500) (6000,-1500) (6000,50) (4000,50) ridge y pitch 10 eaves 2300";
    expect(rows(built(plan(shell, mid, roomA, roomB, porch)), BESIDE_ROOMS_RULE)).toEqual([]);
    const whole = "roof overhang 400 wall house ridge y pitch 30";
    expect(rows(built(plan(shell, mid, roomA, roomB, whole)), BESIDE_ROOMS_RULE)).toEqual([]);
  });
});

describe("a walled garden beside a house with a roof written (RM9.574)", () => {
  const house = "wall id=house exterior thickness 200 { (0,0) (6000,0) (6000,6000) (0,6000) close }";
  const room = 'room id=a polygon (100,100) (5900,100) (5900,5900) (100,5900) label "A"';
  const wall = (far: number, tail = "garden thickness 200 height 1800") =>
    `wall id=garden ${tail} { (6000,0) (${far},0) (${far},12000) (0,12000) (0,6000) }`;
  const lawn = (far: number) =>
    `outdoor lawn id=lawn polygon (6100,100) (${far - 100},100) (${far - 100},11900) (100,11900) (100,6100) (6100,6100)`;
  const pitched = "roof polygon (-300,-300) (6300,-300) (6300,6300) (-300,6300) ridge y pitch 30 eaves 2800";
  const porch = "roof polygon (2000,-1500) (4000,-1500) (4000,50) (2000,50) ridge y pitch 10 eaves 2300";

  it.each([
    ["a large one", 20000, undefined],
    ["a small one", 9000, undefined],
    ["one within walls as high as the house", 20000, "exterior thickness 200"],
  ])("lays no slab over the garden of a house under its own roof, %s", (_, far, tail) => {
    // Before, the large one: 205,480,000 over the garden, since the roof covered under half of the walls' outline.
    const mesh = built(plan(house, wall(far, tail), room, lawn(far), pitched));
    expect(slabOf(mesh).parts).toBe(0);
    expect(laidOn(mesh)).toEqual([]);
    // Nothing is laid, so nothing is said of what it would have left open: a plan under its own roof builds as before.
    expect(rows(mesh, "roof-open-to-sky")).toEqual([]);
  });

  it.each(orientations)("lays it over the house alone where the roof written is a porch's, %s", (_, turn) => {
    const mesh = built(turned(plan(house, wall(20000), room, lawn(20000), porch), turn));
    const slab = slabOf(mesh, turn);
    // Before: 246,440,000, garden and all.
    expect(slab.area).toBe(6200 * 6200);
    expect(slab.over(3000, 3000)).toBe(true);
    expect(slab.over(3000, 0)).toBe(true);
    expect(slab.over(12000, 6000)).toBe(false);
    expect(slab.over(3000, 9000)).toBe(false);
    expect(slab.over(20000, 6000)).toBe(false);
    expect(laidOn(mesh)).toEqual([OPENED_ROOF]);
    expect(rows(mesh, "roof-open-to-sky")).toMatchObject([{ id: "L1", value: { walls: ["garden"] } }]);
  });

  it("lays it over the house alone on a storey above one that writes a roof", () => {
    const ground = [
      "wall id=g exterior thickness 200 { (0,0) (10000,0) (10000,8000) (0,8000) close }",
      'room id=hall polygon (100,100) (9900,100) (9900,7900) (100,7900) label "Hall"',
      "roof polygon (3000,-1500) (5000,-1500) (5000,50) (3000,50) ridge y pitch 10 eaves 2300",
    ];
    const top = [
      "wall id=house exterior thickness 200 { (0,0) (6000,0) (6000,8000) (0,8000) close }",
      "wall id=parapet exterior thickness 200 height 1100 { (6000,0) (10000,0) (10000,8000) (6000,8000) }",
      'room id=bed polygon (100,100) (5900,100) (5900,7900) (100,7900) label "Bed"',
      "outdoor deck id=deck polygon (6100,100) (9900,100) (9900,7900) (6100,7900)",
    ];
    const mesh = built(
      `plan "T" {\n units mm\n level 1 "Ground" height 2800 {\n ${ground.join("\n ")}\n }\n level 2 "Upper" height 2800 {\n ${top.join("\n ")}\n }\n}`,
    );
    const slab = slabOf(mesh, plain, 2);
    // Before: 83,640,000, the terrace under it: the outline stayed whole wherever any storey wrote a roof.
    expect(slab.area).toBe(6200 * 8200);
    expect(slab.over(8000, 4000)).toBe(false);
    expect(laidOn(mesh)).toEqual([OPENED_ROOF]);
    expect(rows(mesh, "roof-open-to-sky")).toMatchObject([{ id: "L2", value: { walls: ["parapet"] } }]);
  });
});

describe("a closed ring of walls inside the house (RM9.574)", () => {
  const core = "wall id=core interior thickness 100 { (3000,2000) (7000,2000) (7000,6000) (3000,6000) close }";
  const rooms = [
    'room id=c polygon (3050,2050) (6950,2050) (6950,5950) (3050,5950) label "Core"',
    'room id=h polygon (100,100) (9900,100) (9900,7900) (100,7900) label "Hall"',
  ];
  const porch = "roof polygon (4000,-1500) (6000,-1500) (6000,50) (4000,50) ridge y pitch 10 eaves 2300";

  it.each([
    ["with no roof written", [] as string[], WHOLE_ROOF],
    ["with a porch's roof written", [porch], WHOLE_ROOF],
  ])("has one slab over it, not two, %s", (_, roofs, value) => {
    const mesh = built(plan(shell, core, ...rooms, ...roofs));
    const slab = slabOf(mesh);
    // Before: 100,450,000 in two shells, the second 4100 mm square within the first.
    expect(slab.area).toBe(HOUSE);
    expect(slab.parts).toBe(1);
    expect(laidOn(mesh)).toEqual([value]);
  });

  it("keeps two slabs for two houses side by side", () => {
    const second = "wall id=shed exterior thickness 200 { (12000,0) (15000,0) (15000,3000) (12000,3000) close }";
    const slab = slabOf(built(plan(shell, second, ...rooms.slice(1))));
    expect(slab.area).toBe(HOUSE + 3200 * 3200);
    expect(slab.parts).toBe(2);
  });
});

describe("what the card leaves as it was (RM9.574)", () => {
  it("a roof over the whole house has no slab and no row, and no roof at all the whole slab", () => {
    const whole = built(plan(shell, mid, roomA, roomB, "roof overhang 400 wall house ridge y pitch 30"));
    expect(slabOf(whole).parts).toBe(0);
    expect(rows(whole, BESIDE_ROOMS_RULE)).toEqual([]);
    const none = built(plan(shell, mid, roomA, roomB));
    expect(slabOf(none).area).toBe(HOUSE);
    expect(laidOn(none)).toEqual([WHOLE_ROOF]);
    expect(rows(none, BESIDE_ROOMS_RULE)).toEqual([]);
  });

  it("a house that draws no room keeps the slab outside a roof over two fifths of its outline", () => {
    const mesh = built(plan(shell, mid, gable()));
    expect(laidOn(mesh)).toEqual([PARTIAL_ROOF]);
    expect(slabOf(mesh).over(7000, 4000)).toBe(true);
    expect(slabOf(mesh).over(2000, 4000)).toBe(false);
  });
});

describe("a room the roof covers half of or more, and leaves a part of open (RM9.574, review)", () => {
  const partOpen = (mesh: Mesh3D) => rows(mesh, PART_OPEN_RULE).map((a) => [a.kind, a.id, a.field, a.value]);

  it("has no slab there, as before, and a row that gives the room and how much of it is open", () => {
    // The roof covers exactly half of the outline, and 4900 of the room's 9800 mm.
    const mesh = built(plan(shell, one, gable(5000)));
    expect(slabOf(mesh).parts).toBe(0);
    expect(partOpen(mesh)).toEqual([["room", "a", "open(L1)", { mm2: 4900 * 7800 }]]);
    expect(rows(mesh, BESIDE_ROOMS_RULE)).toEqual([]);
    // A millimetre less of roof, and the slab is laid beside it: nothing is open, and there is no row.
    const less = built(plan(shell, one, gable(4999)));
    expect(slabOf(less).over(7000, 4000)).toBe(true);
    expect(partOpen(less)).toEqual([]);
  });

  it("is not called a room under the roof beside one that is and one that keeps the slab", () => {
    const rooms = [
      roomA,
      'room id=b polygon (4050,100) (8000,100) (8000,7900) (4050,7900) label "B"',
      'room id=c polygon (8050,100) (9900,100) (9900,7900) (8050,7900) label "C"',
    ];
    const mesh = built(plan(shell, mid, ...rooms, gable(7000)));
    expect(partOpen(mesh)).toEqual([["room", "b", "open(L1)", { mm2: 1000 * 7800 }]]);
    expect(rows(mesh, BESIDE_ROOMS_RULE).map((a) => a.value)).toEqual([
      { laid: ["c"], under_roof: ["a"], part_open: ["b"] },
    ]);
    expect(slabOf(mesh).over(7500, 4000)).toBe(false);
    expect(slabOf(mesh).over(9000, 4000)).toBe(true);
  });

  it("says nothing of a room a roof covers whole", () => {
    const whole = built(plan(shell, mid, roomA, roomB, "roof overhang 400 wall house ridge y pitch 30"));
    expect(partOpen(whole)).toEqual([]);
    expect(partOpen(built(plan(shell, mid, roomA, roomB, gable(5000))))).toEqual([]);
  });

  it("has no row of rooms where the roofs cover half of the house and every room keeps the slab", () => {
    // The roof is over the half with no room drawn.
    const mesh = built(plan(shell, mid, roomB, gable(5000)));
    expect(laidOn(mesh)).toEqual([BESIDE_PARTIAL_ROOF]);
    expect(slabOf(mesh).over(7000, 4000)).toBe(true);
    expect(rows(mesh, BESIDE_ROOMS_RULE)).toEqual([]);
    expect(partOpen(mesh)).toEqual([]);
  });
});

describe("a walled garden does not uncover a house that kept its slab (RM9.574, review)", () => {
  const house = (h = "") => `wall id=house exterior thickness 200 ${h} { (0,0) (6000,0) (6000,6000) (0,6000) close }`;
  const room = 'room id=a polygon (100,100) (5900,100) (5900,5900) (100,5900) label "A"';
  const large = [
    "wall id=garden garden thickness 200 height 1800 { (6000,0) (20000,0) (20000,12000) (0,12000) (0,6000) }",
    "outdoor lawn id=lawn polygon (6100,100) (19900,100) (19900,11900) (100,11900) (100,6100) (6100,6100)",
  ];
  const roof = (to: number, eaves = 2800) =>
    `roof polygon (-300,-300) (${to},-300) (${to},6300) (-300,6300) ridge y pitch 30 eaves ${eaves}`;

  it.each(orientations)("the rest of the room keeps it beside a roof over most of the house, %s", (_, turn) => {
    // The roof covers 63 % of the house and a fifth of the walls' outline, the garden in it. Before the card the slab
    // lay over the rest of the outline, garden and all (221,480,000). It stays over the house.
    const mesh = built(turned(plan(house(), ...large, room, roof(3800)), turn));
    const slab = slabOf(mesh, turn);
    expect(slab.area).toBe(2300 * 6200);
    expect(slab.over(2000, 3000)).toBe(false);
    expect(slab.over(4500, 3000)).toBe(true);
    expect(slab.over(6050, 3000)).toBe(true);
    expect(slab.over(12000, 6000)).toBe(false);
    expect(slab.over(3000, 9000)).toBe(false);
    expect(rows(mesh, "roof-open-to-sky")).toMatchObject([{ id: "L1", value: { walls: ["garden"] } }]);
    expect(rows(mesh, PART_OPEN_RULE)).toEqual([]);
  });

  const low = [
    house("height 2400"),
    "wall id=mid interior thickness 100 height 2400 { (3000,0) (3000,6000) }",
    'room id=a polygon (100,100) (2950,100) (2950,5900) (100,5900) label "A"',
    'room id=b polygon (3050,100) (5900,100) (5900,5900) (3050,5900) label "B"',
  ];
  /** A strip of garden beside the house, within walls as high as the storey: 400 mm higher than the house's. */
  const strip = [
    "wall id=garden exterior thickness 200 { (6000,0) (8000,0) (8000,6000) (6000,6000) }",
    "outdoor lawn id=lawn polygon (6100,100) (7900,100) (7900,5900) (6100,5900)",
  ];
  const underside = (mesh: Mesh3D): number[] => {
    const zs = new Set<number>();
    for (const n of mesh.nodes.filter((n) => n.key === "L1/roof:roof"))
      for (const s of n.shells) for (let i = 1; i < s.positions.length; i += 3) zs.add(s.positions[i] as number);
    return [...zs].sort((a, b) => a - b);
  };

  it.each([
    ["under half of the outline: laid on the outline", 2000, PARTIAL_ROOF],
    ["half of the outline: laid room by room", 4000, BESIDE_PARTIAL_ROOF],
  ])("the slab lies on the house's walls, not on the garden's higher ones, %s", (_, to, value) => {
    // Before the review's fix the second lay at 2800, 400 mm clear of the house's walls.
    const mesh = built(plan(...low, ...strip, roof(to, 2400)));
    expect(laidOn(mesh)).toEqual([value]);
    expect(underside(mesh)).toEqual([2_400_000, 2_550_000]);
    expect(slabOf(mesh).over(5000, 3000)).toBe(true);
    expect(slabOf(mesh).over(7000, 3000)).toBe(false);
  });
});

describe("past the allowance the wall bands stay as they were (RM9.574, review)", () => {
  it("keeps the slab, with the bands under the slopes, and says so", () => {
    const source = plan(shell, one, "roof polygon (3000,-500) (5000,-500) (5000,8500) (3000,8500) ridge y pitch 30");
    const told = built(source);
    expect(rows(told, BANDS_UNRESOLVED_RULE)).toEqual([]);
    expect(slabOf(told).over(4000, 0)).toBe(false);
    const fault = vi.spyOn(proud, "planeBands").mockReturnValue(null);
    try {
      const mesh = built(source);
      // The whole slab but the strip between the walls: what this plan built before the card.
      expect(slabOf(mesh).area).toBe(HOUSE - 2000 * 7800);
      expect(slabOf(mesh).over(4000, 0)).toBe(true);
      expect(rows(mesh, BANDS_UNRESOLVED_RULE)).toMatchObject([
        { kind: "roof", id: "L1", field: "wall_bands", value: { reason: "exceeds the geometry budget" } },
      ]);
    } finally {
      fault.mockRestore();
    }
  });
});
