/**
 * The bound on the parts of one model's furniture (card RM9.1049): the count made before building is the number of
 * shells built, no plan kept here comes near the bound, and past it the furniture, and nothing else, stands as boxes.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  adaptPlan,
  type Assumption,
  buildMesh,
  type Furniture,
  type Mesh3D,
  type Scene3D,
  T0_FAMILIES,
  t0Shells,
} from "../src/index.js";
import { MAX_FURNITURE_PARTS, pastParts } from "../src/mesh/parts-budget.js";
import { t0PartCount, t0Reach } from "../src/mesh/t0.js";
import { walkBuilding } from "../src/replay/walk.js";
import { EXAMPLES_LIST, REPO, STRESS_PLANS, WORLD } from "./corpus.js";

const RULE = "furniture-parts-over-limit";
function scene(source: string): Scene3D {
  const r = adaptPlan(source, { world: WORLD });
  if (!r.ok) throw new Error(JSON.stringify(r));
  return r.scene;
}
const pieces = (s: Scene3D): Furniture[] => s.levels.flatMap((l) => l.furniture);
/** The parts a scene's furniture is really built of. */
const builtOf = (s: Scene3D): number => pieces(s).reduce((n, f) => n + (t0Shells(f, 0)?.shells.length ?? 1), 0);
const said = (m: Mesh3D): Assumption[] => m.assumptions.filter((a) => a.rule === RULE);
const others = (m: Mesh3D) => m.nodes.filter((n) => n.kind !== "furniture");
const furniture = (m: Mesh3D) => m.nodes.filter((n) => n.kind === "furniture");

/** The underside and the top (µm over the floor) of shells. */
function heights(shells: ReadonlyArray<{ positions: number[] } | null>, over = 0): [number, number] {
  const ys = shells.flatMap((s) => s?.positions.filter((_, k) => k % 3 === 1) ?? []);
  return [Math.min(...ys) - over, Math.max(...ys) - over];
}

/** Two storeys: an ordinary piece, a reflected one, a hung one, a turned one, an unknown word and a seated island. */
const HOUSE = `plan "t" { units mm grid 0
  level 1 "g" {
    wall id=w exterior thickness 200 { (0,0) (9000,0) (9000,7000) (0,7000) close }
    room id=r at (0,0) size 9000x7000
    door id=d on w at 15% width 900
    window id=x on w at 40% width 1200
    furniture bed id=bed at (1500,3000) size 1600x2000
    furniture chaise id=c at (4000,1200) size 800x1700 mirror
    furniture tv id=tv at (6000,600) size 1200x80
    furniture chair id=turned at (7500,1500) size 500x500
    furniture gizmo id=word at (7500,3000) size 500x500
    furniture island id=isl at (4500,4000) size 2400x1000 seating bottom stools 3 overhang 300
  }
  level 2 "u" {
    wall id=w2 exterior thickness 200 { (0,0) (9000,0) (9000,7000) (0,7000) close }
    room id=r2 at (0,0) size 9000x7000
    furniture wardrobe id=ward at (1500,1500) size 1800x600 rotate 90
  } }`;

/** A cabinet of 24 `sections`, 3000 mm high where a plain one is 2100. */
const SECTIONED = `sections height 3000 { ${"drawer height 125 oven height 125 microwave height 125 cabinet height 125 ".repeat(6)}}`;
const tall = (block: string, size = "600x650", turn = 0): string => `plan "t" { units mm grid 0
  wall id=w exterior thickness 200 height 3200 { (0,0) (9000,0) (9000,7000) (0,7000) close }
  room id=r at (0,0) size 9000x7000
  furniture larder id=tall at (3000,3000) size ${size} rotate ${turn} ${block} }`;

describe("the count made before building", () => {
  const HALF = Math.ceil(EXAMPLES_LIST.length / 2);
  it("is the number of shells, and the reach theirs, for every family and size", () => {
    let counted = 0;
    for (const family of Object.keys(T0_FAMILIES))
      for (const [w, d] of [
        [40, 30],
        [600, 600],
        [900, 2100],
        [3000, 700],
        [40_000, 650],
      ] as const)
        for (const yawDeg of [0, -90]) {
          const f: Furniture = {
            id: "f",
            source: { offset: 0, line: 1 } as unknown as Furniture["source"],
            category: family,
            centre: [0, 0],
            size: { w: w * 1000, d: d * 1000 },
            yawDeg,
            asset: `t0:${family}`,
          };
          const shells = t0Shells(f, 0)?.shells;
          expect(t0PartCount(f), `${family} ${w}x${d} ${yawDeg}`).toBe(shells?.length ?? null);
          // And its plain box is as high as the piece, a hung one's from its own underside. (A miniature is built lower.)
          if (w > 40) expect(t0Reach(f), `${family} ${w}x${d} ${yawDeg}`).toEqual(shells ? heights(shells) : null);
          if (shells) counted++;
        }
    expect(counted).toBeGreaterThan(900);
  });

  it.each([
    ["on its own front", "600x650", 0],
    ["turned", "650x900", 90],
  ])("is the number of shells of a cabinet of 24 `sections`, and the reach the height written, %s", (_, size, turn) => {
    const [f] = pieces(scene(tall(SECTIONED, size, turn)));
    const shells = t0Shells(f!, 0)!.shells;
    expect(shells.length).toBeGreaterThan(100);
    expect(t0PartCount(f!)).toBe(shells.length);
    expect(t0Reach(f!)).toEqual([0, 3_000_000]);
    expect(heights(shells)).toEqual([0, 3_000_000]);
    // No generator builds it at another turn.
    const askew = { ...f!, yawDeg: -45 };
    expect([t0PartCount(askew), t0Reach(askew), t0Shells(askew, 0)]).toEqual([null, null, null]);
  });

  const big = readFileSync(join(REPO, "test", "review-sheet", "p8-many.arch"), "utf8");
  it.each([
    ["the first examples", EXAMPLES_LIST.slice(0, HALF), 10, 300],
    ["the other examples", EXAMPLES_LIST.slice(HALF), 10, 300],
    // With the plan of this repository that has the most furniture.
    ["the stress plans", [...Object.entries(STRESS_PLANS), ["p8-many", big] as const], 10, 5000],
  ] as const)("is the number of shells on %s, which stay far inside the bound", (_, plans, atLeast, most) => {
    let read = 0;
    let top = 0;
    for (const [name, source] of plans) {
      const r = adaptPlan(source, { world: WORLD });
      if (!r.ok) continue;
      const s = r.scene;
      read++;
      let built = 0;
      for (const f of pieces(s)) {
        const shells = t0Shells(f, 0)?.shells;
        expect(t0PartCount(f), `${name} ${f.id}`).toBe(shells?.length ?? null);
        expect(t0Reach(f), `${name} ${f.id}`).toEqual(shells ? heights(shells) : null);
        built += shells?.length ?? 1;
      }
      expect(pastParts(s), name).toBeUndefined();
      top = Math.max(top, built);
    }
    expect(read).toBeGreaterThan(atLeast);
    expect(top).toBeGreaterThan(most);
    expect(top * 10).toBeLessThan(MAX_FURNITURE_PARTS);
  });
});

describe("past the bound", () => {
  // No plan can write a turn of 30 degrees: a Scene3D can, and the chair stands as a box for it.
  const house = scene(HOUSE);
  for (const f of pieces(house)) if (f.id === "turned") f.yawDeg = -30;

  /** `s` past the bound, by long runs of cabinets far from everything it holds. */
  const crowded = (s: Scene3D): Scene3D => {
    const run = pieces(scene(rows(1)))[0]!;
    const far = Array.from({ length: 900 }, (_, i) => ({
      ...run,
      id: `far${i}`,
      centre: [900_000_000, i * 1_000_000] as [number, number],
    }));
    const [first, ...rest] = s.levels;
    return { ...s, levels: [{ ...first!, furniture: [...first!.furniture, ...far] }, ...rest] };
  };
  const own = (m: Mesh3D) => furniture(m).filter((n) => !n.id.startsWith("far"));

  it("counts all storeys together, and the bound itself is still inside", () => {
    const all = builtOf(house);
    expect(pastParts(house, all)).toBeUndefined();
    // Five have a generator. The turned chair and the unknown word are boxes either way.
    expect(pastParts(house, all - 1)?.value).toMatchObject({ built: "greybox", pieces: 5 });
    // Each storey alone is inside it.
    for (const level of house.levels) expect(pastParts({ ...house, levels: [level] }, all - 1)).toBeUndefined();
  });

  it("every piece is one box, and a piece that was one keeps its reason", () => {
    const before = buildMesh(house);
    const after = buildMesh(crowded(house));
    expect(others(after)).toEqual(others(before));
    expect(others(after).length).toBeGreaterThan(5);
    expect(own(after).map((n) => n.key)).toEqual(furniture(before).map((n) => n.key));
    for (const n of own(after)) {
      expect(n.shells, n.key).toHaveLength(1);
      expect(n.extras.asset, n.key).toBe("greybox");
      expect(n.extras.mirror, n.key).toBeUndefined();
    }
    const of = (m: Mesh3D, rule: string) => m.assumptions.filter((a) => a.rule === rule);
    expect(of(after, "furniture-t0-not-quarter-turn")).toEqual(of(before, "furniture-t0-not-quarter-turn"));
    expect(of(after, "furniture-t0-not-quarter-turn")).toHaveLength(1);
    // A box has no materials and no stools to tell of.
    expect(of(before, "furniture-material-default").length).toBeGreaterThan(3);
    expect(of(after, "furniture-material-default")).toEqual([]);
    expect(of(after, "island-worktop-underside-default")).toEqual([]);
    expect(of(after, "furniture-polygon-as-bounding-block")).toEqual([]);
  });

  /** Pieces that lie flat, hang and stand high, some of them in the way of a door's casing or a window's board. */
  const ROOM = scene(`plan "t" { units mm grid 0
    wall id=w exterior thickness 200 { (0,0) (9000,0) (9000,7000) (0,7000) close }
    wall id=p partition thickness 100 { (5000,0) (5000,7000) }
    room id=a at (0,0) size 5000x7000
    room id=b at (5000,0) size 4000x7000
    door id=d on p at 50% width 900
    door id=d2 on p at 20% width 900
    window id=x on w at 8% width 1200 sill 1300 head 2000
    furniture carpet id=carpet at (4000,2500) size 950x2000
    furniture chair id=chair at (4200,3300) size 500x500
    furniture rug id=rug at (5050,2500) size 1500x2000
    furniture counter id=counter at (100,100) size 1500x600
    furniture wall_cabinet id=cab at (100,100) size 1500x350
    furniture upper_cabinet id=up at (4600,1860) size 350x800
    furniture tv id=tv at (6000,100) size 1200x80
    furniture pool id=pool at (6000,4500) size 2500x2000
    furniture tree id=tree at (2000,5000) size 1500x1500 }`);

  it.each([
    ["an alias of a rug, flat", "carpet", 0, 12],
    ["a rug", "rug", 0, 12],
    ["a pool, flat", "pool", 0, 50],
    ["a hung cabinet's alias", "cab", 1400, 2100],
    ["a hung cabinet", "up", 1400, 2100],
    ["a television, hung by its top", "tv", 1025, 1700],
    ["a tree", "tree", 0, 4500],
    ["a counter", "counter", 0, 900],
  ])("%s: its box goes from its own underside to its own top", (_, id, low, high) => {
    const at = (m: Mesh3D) => heights(furniture(m).find((n) => n.id === id)!.shells, 5000);
    const m = buildMesh(crowded(ROOM));
    expect(furniture(m).find((n) => n.id === id)!.shells).toHaveLength(1);
    expect(at(m)).toEqual([low * 1000, high * 1000]);
    expect(at(m)).toEqual(at(buildMesh(ROOM)));
  });

  it("a cabinet of `sections` counts as what it builds, and its box has the height written", () => {
    const s = scene(tall(SECTIONED));
    const own24 = builtOf(s);
    expect(pastParts(s, own24)).toBeUndefined();
    expect(pastParts(s, own24 - 1)?.value).toMatchObject({ built: "greybox", pieces: 1 });
    const m = buildMesh(crowded(s));
    const [node] = own(m);
    expect(node!.shells).toHaveLength(1);
    expect(heights(node!.shells, 5000)).toEqual([0, 3_000_000]);
    // A box has no fronts to tell of, and no height of its family's.
    expect(m.assumptions.filter((a) => a.rule.startsWith("furniture-section-"))).toEqual([]);
    expect(m.assumptions.filter((a) => a.field === "height_mm(larder)")).toEqual([]);
  });

  it("walls, slabs, doors, windows and every piece of trim are as they were, beside a rug and a hung cabinet too", () => {
    const [before, after] = [buildMesh(ROOM), buildMesh(crowded(ROOM))];
    expect(others(after)).toEqual(others(before));
    const casing = (m: Mesh3D, id: string) => m.nodes.find((n) => n.id === id && n.part === "casing")!.shells;
    // Both faces' two legs and heads: the door stands on the carpet and the rug.
    expect(casing(after, "d")).toHaveLength(6);
    // The cabinet hung over the other door's casing does take from it, here and there alike.
    const trim = (m: Mesh3D) => m.assumptions.filter((a) => /^(door|window)-/.test(a.rule));
    expect(trim(after)).toEqual(trim(before));
    expect(trim(after).some((a) => JSON.stringify(a).includes("furniture up"))).toBe(true);
  });

  it("an island whose outline is no rectangle says it is the box round it, and the walk has no stools in its way", () => {
    const s = scene(`plan "t" { units mm grid 0
      wall id=w exterior thickness 200 { (0,0) (9000,0) (9000,7000) (0,7000) close }
      room id=r at (0,0) size 9000x7000
      furniture island id=isl polygon (2000,2000) (5000,2000) (5000,2600) (3000,4500) (2000,4500) seating edge from (2000,2000) to (5000,2000) stools 3 overhang 300 }`);
    const m = buildMesh(crowded(s));
    expect(m.assumptions.filter((a) => a.rule === "furniture-polygon-as-bounding-block")).toEqual([
      {
        kind: "furniture",
        id: "isl",
        field: "asset",
        value: "greybox",
        provenance: "default",
        rule: "furniture-polygon-as-bounding-block",
      },
    ]);
    expect(heights(own(m)[0]!.shells, 5000)).toEqual([0, 900_000]);
    const stool = pieces(s)[0]!.seating!.stools[0]!.map((v) => v / 1000) as [number, number];
    const stands = (mesh: Mesh3D, [x, y]: readonly [number, number]) =>
      walkBuilding(s.levels, 1600, mesh)[0]!.place(x, y, 0, 0) !== undefined;
    const clear = [stool[0], stool[1] - 200] as const;
    expect([stands(buildMesh(s), clear), stands(m, clear)]).toEqual([false, true]);
    // The corner cut off the outline is filled by the box.
    expect([stands(buildMesh(s), [4700, 4200]), stands(m, [4700, 4200])]).toEqual([true, false]);
  });

  it("a plan of boxes alone is left as it is, with nothing to say", () => {
    const s = scene(`plan "t" { units mm grid 0 wall exterior thickness 200 { (0,2000) (6000,2000) }
      for i in 0..4 { furniture gizmo at (i*1000,0) size 500x500 } }`);
    expect(pastParts(s, 2)).toBeUndefined();
  });

  // Few pieces of many parts each, so that the plan is small and only the count is long.
  const rows = (n: number) => `plan "t" { units mm grid 0
    wall id=w exterior thickness 200 { (-500,-500) (41000,-500) (41000,1000000) (-500,1000000) close }
    for i in 0..${n} { furniture counter at (0,i*1000) size 40000x600 } }`;

  it("buildMesh keeps to it, and says how many pieces and why", () => {
    const s = scene(rows(900));
    expect((t0PartCount(pieces(s)[0]!) as number) * 900).toBeGreaterThan(MAX_FURNITURE_PARTS);
    const m = buildMesh(s);
    expect(furniture(m)).toHaveLength(900);
    expect(furniture(m).reduce((n, f) => n + f.shells.length, 0)).toBe(900);
    expect(others(m).some((n) => n.kind === "wall")).toBe(true);
    expect(said(m)).toEqual([
      {
        kind: "furniture",
        field: "asset",
        value: { built: "greybox", pieces: 900, reason: "the furniture's parts are past the limit for one model" },
        provenance: "default",
        rule: RULE,
      },
    ]);
    // The same run with a few of them is built in full.
    const few = buildMesh(scene(rows(3)));
    expect(said(few)).toEqual([]);
    expect(furniture(few)[0]!.shells.length).toBeGreaterThan(100);
  });
});
