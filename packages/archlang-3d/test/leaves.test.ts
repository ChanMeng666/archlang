import { Group, Object3D, Vector3 } from "three";
import { describe, it, expect } from "vitest";
import { adaptPlan, buildMesh, type WalkPose, type Opening } from "../src/index.js";
import { doorLeaves, leafMotion } from "../src/replay/leaves.js";
const plan = adaptPlan(`plan "Doors" {
 units mm
 grid 100
 wall exterior thickness 150 { (0,0) (6000,0) (6000,4000) (0,4000) close }
 room id=main at (0,0) size 6000x4000 label "Main"
 door id=entry at (3000,4000) width 900 wall exterior hinge left swing in
 window fixed at (0,2000) width 1500 wall exterior
}`);
if (!plan.ok) throw new Error(plan.refusal.message);
const levels = plan.scene.levels;
const storeys = plan.storeys;
const mesh = buildMesh(plan.scene);
const door = levels[0]!.openings.find((o) => o.kind === "door")!;
const window = levels[0]!.openings.find((o) => o.kind === "window")!;
const leaf = mesh.nodes.find((n) => n.id === door.id && !n.part)!;
function setup() {
  const groups = new Map(mesh.nodes.map((n) => [n.key, { g: new Group().add(new Object3D()) }]));
  const controls = doorLeaves(mesh, levels, groups, storeys);
  const part = groups.get(leaf.key)!.g.children[0]!;
  return { part, controls };
}
const pose = (z: number): WalkPose => ({ position: [3000, 1600, z], pitch: 0, yaw: 0, level: leaf.level });
describe("door and sash mechanics", () => {
  it("swings around the authored hinge to the exact drawn endpoint, then closes with a wider exit threshold", () => {
    const { part, controls } = setup();
    const [hinge, far, end] = door.leaves![0]!;
    const point = ([x, z]: number[]) => new Vector3(x! / 1000, 0, z! / 1000);
    expect(controls.update(pose(2600), true, true, 210).moving).toBe(true);
    expect(part.localToWorld(point(hinge)).distanceTo(point(hinge))).toBeLessThan(0.001);
    expect(controls.update(pose(2300), true, true, 210).moving).toBe(false);
    expect(part.localToWorld(point(far)).distanceTo(point(end!))).toBeLessThan(0.001);
    controls.update(pose(1500), true, true, 500);
    expect(part.position.length()).toBe(0);
  });
  it("blocks a fast step through a manually closed doorway, allows passage after a click and resets on exit", () => {
    const { part, controls } = setup();
    controls.update(pose(3900), false, true, 500);
    expect(controls.blocked(pose(3750), pose(4250), false)).toBe(true);
    expect(controls.toggle(leaf.key)).toContain("Open");
    controls.update(pose(3900), false, true, 500);
    expect(controls.blocked(pose(3750), pose(4250), false)).toBe(false);
    expect(part.position.length()).toBeGreaterThan(0);
    controls.update(undefined, true, true, 5);
    expect(part.position.length()).toBe(0);
    const pane = mesh.nodes.find((n) => n.kind === "window" && n.part === "glass")!;
    expect(controls.toggle(pane.key)).toContain("Fixed");
  });
  it("uses the track for sliders and the sill for tilts", () => {
    const sliding: Opening = { ...door, doorKind: "sliding", leaves: undefined, slide: "left" };
    const { slide, angle } = leafMotion(sliding, 0)(1);
    expect(angle).toBe(0);
    expect(slide.length()).toBeCloseTo(900);
    const tilt = leafMotion(window, 0, { windowKind: "tilt" })(1);
    expect(tilt.axis.y).toBe(0);
    expect(tilt.angle).toBeCloseTo(Math.PI / 12);
    expect(leafMotion(window, 0, { windowKind: "sliding" })(1).slide.length()).toBeCloseTo(1500);
  });
  it.each(["barn", "pocket"])("parts a %s door's `slide both` pair, each leaf past its own jamb", (kind) => {
    const both = adaptPlan(`plan "Pair" {
 units mm
 wall id=w exterior thickness 200 { (0,0) (6000,8000) (-2000,14000) (-8000,6000) close }
 door id=d ${kind} at (3000,4000) width 2000 wall w slide both
}`);
    if (!both.ok) throw new Error(both.refusal.message);
    const m = buildMesh(both.scene);
    const node = m.nodes.find((n) => n.id === "d" && !n.part)!;
    const o = both.scene.levels[0]!.openings.find((x) => x.id === "d")!;
    expect(node.shells).toHaveLength(2);
    // As `mount.ts` groups a two-shell door: one object a leaf, numbered in the shells' order.
    const parts = node.shells.map((_, leaf) => Object.assign(new Object3D(), { userData: { leaf } }));
    const groups = new Map([[node.key, { g: new Group().add(...parts) }]]);
    const controls = doorLeaves(m, both.scene.levels, groups, both.storeys);
    controls.toggle(node.key);
    controls.update({ position: [3000, 1600, 4000], pitch: 0, yaw: 0, level: node.level }, false, true, 500);
    // Metres along the doorway from its first jamb, of every corner of each leaf.
    const [a, b] = o.jambs.map(([x, z]) => new Vector3(x / 1e6, 0, z / 1e6)) as [Vector3, Vector3];
    const u = b.clone().sub(a).normalize();
    const spans = node.shells.map(({ positions }, k) => {
      const moved = parts[k]!.position.clone().divideScalar(1000);
      const us: number[] = [];
      for (let i = 0; i < positions.length; i += 3) {
        const p = new Vector3(positions[i]! / 1e6, 0, positions[i + 2]! / 1e6);
        us.push(p.add(moved).sub(a).dot(u));
      }
      return [Math.min(...us), Math.max(...us)];
    });
    for (const [k, want] of [-1, 0, 2, 3].entries()) expect(spans.flat()[k]).toBeCloseTo(want, 4);
    controls.toggle(node.key);
    controls.update({ position: [3000, 1600, 4000], pitch: 0, yaw: 0, level: node.level }, false, true, 500);
    for (const p of parts) expect(p.position.length()).toBe(0);
  });
  it("leaves the four panels of a `glazed_sliding … slide both` door closed, and slides a one-way one", () => {
    // Glass and frame are one object each, so an index names no panel.
    const four: Opening = { ...door, doorKind: "glazed_sliding", leaves: undefined, slide: "both" };
    for (const index of [0, 1]) for (const t of [0.5, 1]) expect(leafMotion(four, index)(t).slide.length()).toBe(0);
    for (const slide of ["left", "right"] as const)
      expect(leafMotion({ ...four, slide }, 0)(1).slide.length()).toBeCloseTo(900);
  });
  it("runs a one-leaf door its whole width to its own side", () => {
    const [p, q] = door.jambs;
    const run = new Vector3((q[0] - p[0]) / 1000, 0, (q[1] - p[1]) / 1000);
    for (const [slide, way] of [
      ["left", -1],
      ["right", 1],
    ] as const) {
      const one: Opening = { ...door, doorKind: "barn", leaves: undefined, slide };
      expect(leafMotion(one, 0)(1).slide.distanceTo(run.clone().multiplyScalar(way))).toBeLessThan(1e-9);
    }
  });
});
