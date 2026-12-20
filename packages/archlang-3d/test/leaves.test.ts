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
});
