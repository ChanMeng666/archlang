/**
 * Per-room floor offsets in the 3D preview: each room's slab and finish move with
 * its floor, walls start at the lowest floor beside them, windows and doors are
 * measured from that floor, furniture stands on it, and a section labels the
 * distinct floors. A plan that writes no `floor_offset` keeps the Scene3D and the
 * Mesh3D it had.
 */
import { describe, expect, it } from "vitest";
import { adaptPlan, buildMesh, drawView, type MeshNode, validateScene3D } from "../src/index.js";
import { openEdges, signedVolume } from "../src/node.js";
import { EXAMPLES_LIST, WORLD } from "./corpus.js";

const PLAN = `plan "Split" {
  units mm
  height 3200
  room id=living at (0,0) size 4000x4500 label "Living"
  room id=kitchen right-of living gap 0 size 3000x4500 label "Kitchen" floor_offset 300
  walls from rooms exterior 150 partition 100
  opening id=pass between living and kitchen at center width 1600 steps risers 2 going 300
  door id=front on living.bottom at center width 1000 swing into living
  window id=w1 on kitchen.top width 1500 sill 1100 head 2100
  furniture id=sofa sofa at (800,800) size 1800x800 in living
  furniture id=counter counter at (4500,400) size 1800x600 in kitchen
  section A (500,2250)->(6500,2250) look north
}`;

function sceneOf(source: string) {
  const r = adaptPlan(source, { world: WORLD });
  if (!r.ok) throw new Error(`refused: ${r.refusal.code} ${r.refusal.message}`);
  expect(validateScene3D(r.scene)).toEqual([]);
  return r.scene;
}

const zRange = (n: MeshNode): [number, number] => {
  let lo = Number.POSITIVE_INFINITY;
  let hi = Number.NEGATIVE_INFINITY;
  for (const s of n.shells)
    for (let i = 1; i < s.positions.length; i += 3) {
      lo = Math.min(lo, s.positions[i] as number);
      hi = Math.max(hi, s.positions[i] as number);
    }
  return [lo / 1000, hi / 1000];
};

describe("floor_offset in Scene3D and the mesh", () => {
  const scene = sceneOf(PLAN);
  const lv = scene.levels[0]!;
  const mesh = buildMesh(scene);

  it("records the kitchen floor and the openings that stand on it", () => {
    expect(lv.floors.find((f) => f.id === "living")?.floorOffset).toBeUndefined();
    expect(lv.floors.find((f) => f.id === "kitchen")?.floorOffset).toBe(300_000);
    expect(lv.openings.find((o) => o.id === "w1")?.floorOffset).toBe(300_000);
    expect(lv.openings.find((o) => o.id === "pass")?.floorOffset).toBe(300_000);
    expect(lv.openings.find((o) => o.id === "front")?.floorOffset).toBeUndefined();
    expect(lv.openings.find((o) => o.id === "pass")?.steps?.risers).toBe(2);
  });

  it("builds closed solids with the kitchen floor, window and furniture 300 mm up", { timeout: 60_000 }, () => {
    for (const n of mesh.nodes)
      for (const s of n.shells) {
        expect(openEdges(s), n.key).toBe(0);
        expect(signedVolume(s), n.key).toBeGreaterThan(0);
      }
    const node = (key: string) => {
      const n = mesh.nodes.find((x) => x.key === key);
      if (!n) throw new Error(`no ${key}`);
      return n;
    };
    expect(zRange(node("L1/floor:living"))).toEqual([0, 5]);
    expect(zRange(node("L1/floor:kitchen"))).toEqual([300, 305]);
    expect(zRange(node("L1/window:w1:glass"))).toEqual([1400, 2400]);
    expect(zRange(node("L1/door:front"))[0]).toBe(0);
    expect(zRange(node("L1/opening:pass:lining"))[0]).toBe(300);
    expect(zRange(node("L1/opening:pass:steps"))).toEqual([0, 150]);
    expect(zRange(node("L1/furniture:sofa"))[0]).toBe(5);
    expect(zRange(node("L1/furniture:counter"))[0]).toBe(305);
    expect(zRange(node("L1/slab:slab"))[0]).toBe(-200);
    expect(zRange(node("L1/slab:slab"))[1]).toBe(300);
  });

  it("starts the kitchen stretch of the exterior wall at the kitchen floor", () => {
    const wall = mesh.nodes.find((n) => n.key === "L1/wall:exterior");
    if (!wall) throw new Error("no exterior wall");
    let kitchen = Number.POSITIVE_INFINITY;
    let living = Number.POSITIVE_INFINITY;
    for (const s of wall.shells)
      for (let i = 0; i < s.positions.length; i += 3) {
        const x = (s.positions[i] as number) / 1000;
        const z = (s.positions[i + 1] as number) / 1000;
        if (x > 5500) kitchen = Math.min(kitchen, z);
        if (x < 2000) living = Math.min(living, z);
      }
    expect(living).toBe(0);
    expect(kitchen).toBe(300);
  });

  it("labels the kitchen floor on the section", () => {
    const drawn = drawView(PLAN, { kind: "section", at: "A" }, { world: WORLD });
    expect(drawn.ok).toBe(true);
    if (drawn.ok) expect(drawn.svg).toContain("+0.300");
  });
});

describe("a plan without floor_offset", () => {
  it("writes no floorOffset and no passage steps on the shipped examples", { timeout: 60_000 }, () => {
    for (const [name, source] of EXAMPLES_LIST) {
      if (name === "split-level-house.arch") continue;
      const r = adaptPlan(source, { world: WORLD });
      if (!r.ok) continue;
      for (const lv of r.scene.levels) {
        expect(
          lv.floors.every((f) => f.floorOffset === undefined),
          name,
        ).toBe(true);
        expect(
          lv.openings.every((o) => o.floorOffset === undefined && o.steps === undefined),
          name,
        ).toBe(true);
      }
    }
  });
});
