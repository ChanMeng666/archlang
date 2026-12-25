/**
 * A stair that climbs past a storey, read storey by storey (card RM9.576, review round 1).
 *
 * The climb is the core's (`stairClimbs`, written into `Stair.climb`): the mesh, the walk and the ground under
 * the building read it and work nothing out. Along it every tread asks the storey it stands in for the walls
 * beside it, the railing stands clear of every slab it passes, and a door on a landing is cut in the wall of
 * the storey its sill stands in and of the one over that.
 */
import { stairClimbs, resolvePlan } from "@chanmeng666/archlang";
import { describe, expect, it } from "vitest";
import { adaptPlan, buildMesh, type MeshNode } from "../src/index.js";
import { stairsOnGround } from "../src/mesh/site-ground.js";
import type { StoreyGround } from "../src/mesh/site-ground.js";
import { walkBuilding } from "../src/replay/walk.js";
import type { Level, Opening } from "../src/scene3d/types.js";
import { WORLD } from "./corpus.js";

const MM = 1000;
const STAIR = (dir: string, risers = [6, 6], clause = ""): string => `stair id=st dir ${dir} width 1000 ${clause}{
      flight at (8300,2000) size 1000x1300 risers ${risers[0]}
      landing at (8300,300) size 2260x1700
      flight at (9560,2000) size 1000x1300 risers ${risers[1]}
    }`;
const SHELL = "wall id=n exterior thickness 300 { (7000,150) (11000,150) }\n    room id=r at (7000,300) size 4000x6000";
const VOID = "void id=v at (8300,300) size 2260x3000";
const DOOR = "door id=front at (9430,150) width 1010 wall n on st.landing swing inward";

/** Storeys of 2800 each: the stair on the first and the last, a well through those between; `extra[i]` is added to storey `i`. */
function building(storeys: number, extra: readonly string[] = [], risers?: number[], between = VOID): string {
  const bodies = Array.from({ length: storeys }, (_, i) => {
    const own = i === 0 ? STAIR("up", risers) : i === storeys - 1 ? STAIR("down", risers) : between;
    return `  level ${i} height 2800 {\n    ${SHELL}\n    ${own}\n    ${extra[i] ?? ""}\n  }`;
  });
  return `plan "P" {\n  units mm\n${bodies.join("\n")}\n}\n`;
}

function built(source: string) {
  const r = adaptPlan(source, { world: WORLD });
  if (!r.ok) throw new Error(JSON.stringify(r.refusal));
  return { scene: r.scene, mesh: buildMesh(r.scene) };
}
type Box = [number, number, number, number, number, number];
/** A shell's box: plan x, height, plan y, low then high (µm). */
function boxOf(positions: ArrayLike<number>): Box {
  const b: Box = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  for (let i = 0; i < positions.length; i++) {
    const k = i % 3;
    b[k] = Math.min(b[k] as number, positions[i] as number);
    b[k + 3] = Math.max(b[k + 3] as number, positions[i] as number);
  }
  return b;
}
const boxes = (nodes: readonly MeshNode[]): Box[] => nodes.flatMap((n) => n.shells.map((s) => boxOf(s.positions)));
const side = (m: ReturnType<typeof buildMesh>, field: string): unknown =>
  m.assumptions.find((a) => a.rule === "stair-balustrade-side" && a.field === `side(${field})`)?.value;
const rails = (m: ReturnType<typeof buildMesh>): Box[] =>
  boxes(m.nodes.filter((n) => n.kind === "stair" && n.part === "rail"));

describe("each tread asks the storey it stands in (review 1)", () => {
  // The second flight climbs from the landing at 2800 to 5600: wholly in the storey of level 1. Its right
  // edge is x = 10560.
  const G = "wall id=g interior thickness 200 { (10660,300) (10660,3300) }";
  const railed = (m: ReturnType<typeof buildMesh>): boolean =>
    rails(m).some(([x0, y0, , x1]) => x0 > 10400 * MM && x1 < 10700 * MM && y0 > 2800 * MM);

  it("a wall of the storey the climb starts on is not beside the flight over it", () => {
    const { mesh } = built(building(3, [G]));
    expect(side(mesh, "flight 2, right")).toBe("open");
    expect(railed(mesh)).toBe(true);
  });

  it("a wall of the storey the flight stands in is", () => {
    const { mesh } = built(building(3, ["", G]));
    expect(side(mesh, "flight 2, right")).toBe("wall");
    expect(railed(mesh)).toBe(false);
  });

  it("and the first flight asks the storey it starts on alone", () => {
    const H = "wall id=h interior thickness 200 { (8200,2000) (8200,3300) }";
    expect(side(built(building(3, [H])).mesh, "flight 1, left")).toBe("wall");
    expect(side(built(building(3, ["", H])).mesh, "flight 1, left")).toBe("open");
  });

  it("a low wall of the storey between is beside the treads under its top only", () => {
    const { mesh } = built(building(3, ["", G.replace("thickness 200", "thickness 200 height 900")]));
    expect(side(mesh, "flight 2, right")).not.toBe("wall");
    expect(railed(mesh)).toBe(true);
  });
});

describe("the railing stands clear of every slab the climb passes and of the one it arrives at (review 2)", () => {
  /** The rail shells that stand in the slab of the storey `level`, past the well's edge at y = 3300. */
  const inSlab = (m: ReturnType<typeof buildMesh>, level: number): Box[] => {
    const [z0, z1] = [(level * 2800 - 200) * MM, level * 2800 * MM];
    return rails(m).filter(([, y0, p0, , y1, p1]) => p1 > 3300 * MM + 1 && p0 < 9000 * MM && y1 > z0 && y0 < z1);
  };

  it("the newel at the head stands inside the well of the storey it arrives on", () => {
    const { mesh } = built(building(3, ["", "", "void id=v2 at (8300,300) size 2260x3000"]));
    expect(inSlab(mesh, 2)).toEqual([]);
    expect(inSlab(mesh, 1)).toEqual([]);
  });

  it("and of each one over three storeys", () => {
    const well = "void id=v2 at (8300,300) size 2260x3000";
    const { mesh } = built(building(4, ["", "", "", well]));
    for (const level of [1, 2, 3]) expect(inSlab(mesh, level)).toEqual([]);
  });
});

describe("a door on a landing over its own storey is cut where it stands (review 3)", () => {
  const door = (m: ReturnType<typeof buildMesh>): Box | undefined => {
    const all = boxes(m.nodes.filter((n) => n.kind === "door" && n.id === "front" && !n.part));
    if (!all.length) return undefined;
    return all.reduce((a, b) => [
      Math.min(a[0], b[0]),
      Math.min(a[1], b[1]),
      Math.min(a[2], b[2]),
      Math.max(a[3], b[3]),
      Math.max(a[4], b[4]),
      Math.max(a[5], b[5]),
    ]);
  };
  const slot = (lv: Level): Opening | undefined => lv.openings.find((o) => o.id === "front#above");
  /** Whether the wall `n` of the storey `level` is solid at the doorway, at `z` over the building's datum. */
  const solidAt = (m: ReturnType<typeof buildMesh>, level: number, z: number): boolean =>
    boxes(m.nodes.filter((n) => n.kind === "wall" && n.id === "n" && n.level === level)).some(
      ([x0, y0, , x1, y1]) => x0 < 9400 * MM && x1 > 9460 * MM && y0 < z * MM && y1 > z * MM,
    );

  it("sill 4200, head 6300 over four storeys: cut in two walls, the leaf to its head", () => {
    const { scene, mesh } = built(building(4, [DOOR]));
    const o = scene.levels[0]?.openings.find((x) => x.id === "front");
    expect([o?.sill, o?.head, o?.on?.from]).toEqual([4200 * MM, 6300 * MM, 1]);
    expect(slot(scene.levels[1] as Level)).toMatchObject({ sill: 1400 * MM, head: 2800 * MM });
    expect(slot(scene.levels[2] as Level)).toMatchObject({ sill: 0, head: 700 * MM });
    const box = door(mesh);
    expect([box?.[1], box?.[4]]).toEqual([4200 * MM, 6300 * MM]);
    // Its own wall is whole under it; the walls over it are wall under the sill and over the head, open between.
    expect(solidAt(mesh, 0, 1400)).toBe(true);
    expect(solidAt(mesh, 1, 2800 + 700)).toBe(true);
    expect(solidAt(mesh, 1, 2800 + 2000)).toBe(false);
    expect(solidAt(mesh, 2, 5600 + 300)).toBe(false);
    expect(solidAt(mesh, 2, 5600 + 1500)).toBe(true);
    expect(mesh.assumptions.filter((a) => a.id === "front" && /head_mm/.test(a.field))).toEqual([]);
  });

  it("sill 6300, head 8400: cut in the wall two storeys up, and built", () => {
    const { scene, mesh } = built(building(4, [DOOR], [9, 3]));
    const o = scene.levels[0]?.openings.find((x) => x.id === "front");
    expect([o?.sill, o?.head, o?.on?.from]).toEqual([6300 * MM, 8400 * MM, 2]);
    expect(slot(scene.levels[1] as Level)).toBeUndefined();
    expect(slot(scene.levels[2] as Level)).toMatchObject({ sill: 700 * MM, head: 2800 * MM });
    const box = door(mesh);
    expect([box?.[1], box?.[4]]).toEqual([6300 * MM, 8400 * MM]);
    expect(solidAt(mesh, 1, 2800 + 1400)).toBe(true);
    expect(solidAt(mesh, 2, 5600 + 1500)).toBe(false);
  });

  it("the landing at a floor: the doorway starts in that storey's wall, from its floor", () => {
    const { scene, mesh } = built(building(4, [DOOR], [4, 8]));
    const o = scene.levels[0]?.openings.find((x) => x.id === "front");
    expect([o?.sill, o?.head, o?.on?.from]).toEqual([2800 * MM, 4900 * MM, 1]);
    expect(slot(scene.levels[1] as Level)).toMatchObject({ sill: 0, head: 2100 * MM });
    const box = door(mesh);
    expect([box?.[1], box?.[4]]).toEqual([2800 * MM, 4900 * MM]);
  });

  it("no wall to open in that storey: not built, and the ledger says so", () => {
    const shell = SHELL.replace("wall id=n", "wall id=m");
    const src = building(4, [DOOR])
      .replace(/level 1 height 2800 \{\n {4}wall id=n/, "level 1 height 2800 {\n    wall id=q")
      .replace(
        "wall id=q exterior thickness 300 { (7000,150) (11000,150) }",
        "wall id=q exterior thickness 300 { (7000,150) (9000,150) }",
      );
    expect(shell).toContain("wall id=m");
    const { scene, mesh } = built(src);
    const o = scene.levels[0]?.openings.find((x) => x.id === "front");
    expect(o?.on).toEqual({ stair: "st", landing: 1, from: 1 });
    expect(door(mesh)).toBeUndefined();
    const rows = mesh.assumptions.filter((a) => a.id === "front" && a.rule === "landing-door-stops-at-storey-top");
    expect(rows).toHaveLength(1);
    expect(rows[0]?.value).toMatchObject({ sill_mm: 4200, head_mm: 6300 });
    expect(JSON.stringify(rows[0]?.value)).toContain("not_built");
    expect(solidAt(mesh, 0, 1400)).toBe(true);
  });
});

describe("the walk pairs the climbs the mesh builds (review 4)", () => {
  it("one climb over the storey between, walked from the lowest floor to the highest", () => {
    const { scene, mesh } = built(building(3, ["", "", VOID]));
    const floors = walkBuilding(scene.levels, 1600, mesh);
    const ground = floors[0]!;
    // Before the foot of the first flight, facing up it (the landing is at the top of the page).
    let pose = ground.place(8800, 3700, 0, 0)!;
    expect(pose).toBeDefined();
    const eyes: number[] = [];
    const go = (forward: number, right: number): void => {
      for (let k = 0; k < 30; k++) {
        pose = ground.move(pose, forward / 30, right / 30);
        eyes.push(pose.position[1]);
      }
    };
    go(2500, 0);
    go(0, 1260);
    go(-2500, 0);
    // One climb, named from the storey it starts on to the one it arrives on; the eye rises through the
    // storey between, which draws no stair, and ends at the eye height of the last.
    expect(pose.stair ?? { id: "st", from: 0, to: 2 }).toEqual({ id: "st", from: 0, to: 2 });
    expect(pose.level).toBe(2);
    expect(Math.max(...eyes)).toBeCloseTo(5600 + 1600, 3);
    expect(eyes.every((e, k) => k === 0 || e >= (eyes[k - 1] as number) - 1e-9)).toBe(true);
    // Half way up the second flight the eye is where the mesh's treads are: over 2800, under 5600.
    expect(eyes.some((e) => e > 2800 + 1600 + 500 && e < 5600 + 1600 - 500)).toBe(true);
  });
});

describe("the climb is the core's (m2)", () => {
  it("a lift of the same id between: the core stops there, and so does the mesh", () => {
    const src = building(3, [], undefined, "elevator id=st at (8300,300) size 2260x3000");
    const storeys = resolvePlan(src, { world: WORLD }).levels;
    expect(stairClimbs(storeys).map((m) => [...m])).toEqual([[], [], []]);
    const { scene, mesh } = built(src);
    expect(scene.levels.flatMap((lv) => lv.stairs.map((s) => s.climb))).toEqual([undefined, undefined]);
    expect(mesh.assumptions.filter((a) => a.rule === "stair-rise-past-storey")).toEqual([]);
    const tops = mesh.nodes
      .filter((n) => n.kind === "stair" && !n.part)
      .map((n) => Math.max(...boxes([n]).map((b) => b[4])) / MM);
    // Two climbs of one storey each, as before the card.
    expect(tops).toHaveLength(2);
    expect(tops[0]).toBeGreaterThan(2000);
    expect(tops[0]).toBeLessThanOrEqual(2805);
    expect(tops[1]).toBeGreaterThan(4800);
    expect(tops[1]).toBeLessThanOrEqual(5605);
  });

  it("the fact is written into the Scene3D, and the mesh reads it", () => {
    const src = building(3);
    expect(stairClimbs(resolvePlan(src, { world: WORLD }).levels).map((m) => [...m])).toEqual([
      [["st", { to: 2, rise: 5600 }]],
      [],
      [],
    ]);
    const { scene } = built(src);
    expect(scene.levels[0]?.stairs[0]?.climb).toEqual({ to: 2, rise: 5600 * MM });
    // Without the fact a stair climbs to the next storey: nothing here works a climb out.
    const bare = JSON.parse(JSON.stringify(scene)) as typeof scene;
    for (const lv of bare.levels) for (const st of lv.stairs) delete st.climb;
    const mesh = buildMesh(bare);
    expect(mesh.assumptions.filter((a) => a.rule === "stair-rise-past-storey")).toEqual([]);
    expect(mesh.nodes.filter((n) => n.kind === "stair" && !n.part)).toHaveLength(2);
  });
});

describe("small readings along the climb", () => {
  it("a `rail` clause on the stop the climb arrives at is not read, and the ledger says so (m4)", () => {
    const src = building(3).replace("dir down width 1000 ", "dir down width 1000 rail left ");
    const rows = built(src).mesh.assumptions.filter((a) => a.rule === "stair-rail-on-upper-stop");
    expect(rows.map((a) => [a.id, a.field, a.value])).toEqual([["st", "rail(L2)", "not-read"]]);
  });

  it("the ground names no foot or head on a storey the climb passes (m5)", () => {
    const { scene } = built(building(3));
    const parts = new Map([
      [
        "yard",
        {
          clear: [
            {
              outer: [
                [0, 0],
                [20000 * MM, 0],
                [20000 * MM, 20000 * MM],
                [0, 20000 * MM],
              ],
            },
          ],
        },
      ],
    ]);
    const ground = { at: () => true, zAt: () => 0, parts } as unknown as StoreyGround;
    const met = (at: number) => stairsOnGround(ground, scene.levels, at).map((m) => m.end);
    expect(met(0)).toEqual(["foot"]);
    expect(met(1)).toEqual([]);
    expect(met(2)).toEqual(["head"]);
  });
});
