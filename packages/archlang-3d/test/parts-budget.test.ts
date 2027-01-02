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
  validateScene3D,
} from "../src/index.js";
import { MAX_FURNITURE_PARTS, withinParts } from "../src/mesh/parts-budget.js";
import { t0PartCount } from "../src/mesh/t0.js";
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

describe("the count made before building", () => {
  const HALF = Math.ceil(EXAMPLES_LIST.length / 2);
  it("is the number of shells, for every family and size", () => {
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
          const shells = t0Shells(f, 0)?.shells.length;
          expect(t0PartCount(f), `${family} ${w}x${d} ${yawDeg}`).toBe(shells ?? null);
          if (shells !== undefined) counted++;
        }
    expect(counted).toBeGreaterThan(900);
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
        const shells = t0Shells(f, 0)?.shells.length;
        expect(t0PartCount(f), `${name} ${f.id}`).toBe(shells ?? null);
        built += shells ?? 1;
      }
      expect(withinParts(s).scene, name).toBe(s);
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

  it("counts all storeys together, and the bound itself is still inside", () => {
    const all = builtOf(house);
    expect(withinParts(house, all).scene).toBe(house);
    const past = withinParts(house, all - 1);
    expect(past.scene).not.toBe(house);
    // Each storey alone is inside it.
    for (const level of house.levels) {
      const one = { ...house, levels: [level] };
      expect(withinParts(one, all - 1).scene).toBe(one);
    }
  });

  it("every piece is a box, and the walls, slabs, doors, windows and roofs are as they were", () => {
    const { scene: boxed, ledger } = withinParts(house, 20);
    expect(validateScene3D(boxed)).toEqual([]);
    const before = buildMesh(house);
    const after = buildMesh(boxed);
    expect(others(after)).toEqual(others(before));
    expect(others(after).length).toBeGreaterThan(5);
    expect(furniture(after).map((n) => n.key)).toEqual(furniture(before).map((n) => n.key));
    for (const n of furniture(after)) {
      expect(n.shells, n.key).toHaveLength(1);
      expect(n.extras.asset, n.key).toBe("greybox");
    }
    // Five have a generator. The turned chair and the unknown word are boxes either way.
    expect(ledger.map((a) => a.value)).toMatchObject([{ built: "greybox", pieces: 5 }]);
    const turned = (m: Mesh3D) => m.assumptions.filter((a) => a.rule === "furniture-t0-not-quarter-turn");
    expect(turned(after)).toEqual(turned(before));
    expect(turned(after)).toHaveLength(1);
  });

  it("a plan of boxes alone is left as it is, with nothing to say", () => {
    const s = scene(`plan "t" { units mm grid 0 wall exterior thickness 200 { (0,2000) (6000,2000) }
      for i in 0..4 { furniture gizmo at (i*1000,0) size 500x500 } }`);
    expect(withinParts(s, 2)).toEqual({ scene: s, ledger: [] });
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
