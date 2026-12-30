/** Physical clearances in the finished mesh (RM9.782). All expected dimensions are in mm. */
import { expect, it } from "vitest";
import { checkShells, signedVolume } from "../src/check/verify.js";
import { adaptPlan, buildMesh, type Shell } from "../src/index.js";
import { inside } from "./probe.js";

function built(source: string) {
  const result = adaptPlan(source);
  if (!result.ok) throw new Error(result.refusal.message);
  const mesh = buildMesh(result.scene);
  expect(checkShells(mesh).failures).toEqual([]);
  const shells = (kind: string, id?: string, part?: string) =>
    mesh.nodes.filter((n) => n.kind === kind && (!id || n.id === id) && n.part === part).flatMap((n) => n.shells);
  return { shells, ledger: mesh.assumptions };
}

const volume = (shells: Shell[]) => shells.reduce((sum, s) => sum + signedVolume(s), 0) / 1e9;

it("cuts both wells in either order, including the square inside the L's notch", () => {
  const a = "void id=a polygon (500,500) (3500,500) (3500,1500) (1500,1500) (1500,3500) (500,3500)";
  const b = "void id=b at (1900,1900) size 1200x1200";
  for (const holes of [
    [a, b],
    [b, a],
  ]) {
    const { shells, ledger } = built(`plan "Wells" {
      wall id=w exterior thickness 200 { (0,0) (6000,0) (6000,2500) (5000,2500) (5000,4000) (0,4000) close }
      room id=r polygon (0,0) (6000,0) (6000,2500) (5000,2500) (5000,4000) (0,4000)
      ${holes.join("\n      ")}
    }`);
    // The notch in the floor removes 1000 × 1500. The two wells remove 5 m² and 1.44 m².
    expect(volume(shells("slab"))).toBeCloseTo(3_620_000_000, 3);
    expect(volume(shells("floor", "r"))).toBeCloseTo(80_300_000, 3);
    expect(ledger.filter((a) => a.rule === "void-not-cut-non-rect")).toEqual([]);
    for (const [kind, y] of [
      ["slab", -100],
      ["floor", 2],
    ] as const) {
      const filled = (z: number) => shells(kind).some((s) => inside(s, [2500000, y * 1000, z * 1000]));
      expect([filled(1000), filled(1700), filled(2600)]).toEqual([false, true, false]);
    }
  }
});

it("keeps a one-micrometre gap but reports contact among many wells", () => {
  for (const gap of [0, 0.001]) {
    const { shells, ledger } = built(`plan "Row" {
      wall id=w exterior thickness 200 { (0,0) (40000,0) (40000,2000) (39000,2000) (39000,4000) (0,4000) close }
      for i in 0..9 {
        void polygon (4000*i+500,500) (4000*i+3500,500) (4000*i+3500,1500)
          (4000*i+1500,1500) (4000*i+1500,3500) (4000*i+500,3500)
        void at (4000*i+1500+${gap},1900) size 1200x1200
      }
    }`);
    const area = 40200 * 4200 - 1000 * 2000 - 9 * (5000000 + (gap ? 1200 ** 2 : 0));
    expect(volume(shells("slab"))).toBeCloseTo(area * 200, 2);
    expect(ledger.filter((a) => a.rule === "void-not-cut-non-rect")).toHaveLength(gap ? 0 : 9);
  }
});

function heights(shells: Shell[]) {
  const ys = shells.flatMap((s) => s.positions.filter((_, i) => i % 3 === 1));
  return [Math.min(...ys) / 1000, Math.max(...ys) / 1000];
}

it("shrinks the rails for every positive clearance left by the slab", () => {
  for (const [sill, head, rail] of [
    [2740, 2800, 29.5],
    [2740, 2801, 29.5],
    [2720, 2801, 39.5],
    [2719, 2801, 40],
    [2799, 2801, 0.333],
    [2800, 2801, 0],
  ] as const) {
    const { shells, ledger } = built(`plan "Clerestory" {
      level 0 height 3000 {
        wall id=w exterior thickness 200 { (0,0) (3000,0) }
        window id=a on w at 1500 width 900 sill ${sill} head ${head}
      }
      level 1 slab 200 {
        wall id=u exterior thickness 200 { (0,0) (3000,0) }
      }
    }`);
    const glass = shells("window", "a", "glass");
    const frame = shells("window", "a", "frame");
    const rules = ledger.filter((a) => a.id === "a").map((a) => a.rule);
    if (!rail) {
      expect([...glass, ...frame]).toEqual([]);
      expect(rules).toContain("opening-omitted-at-slab-above");
    } else {
      expect(heights(glass)).toEqual([sill, 2800]);
      expect(frame.slice(2).map((s) => heights([s]))).toEqual([
        [sill, sill + rail],
        [2800 - rail, 2800],
      ]);
      expect(rules.includes("head-at-slab-above")).toBe(head > 2800);
      const mid = (sill + 2800) * 500;
      expect(shells("wall", "w").some((s) => inside(s, [1500000, mid, 0]))).toBe(false);
    }
  }
});

it("shares one sill and lintel between paired windows at all four corners", () => {
  for (const [side, x] of [
    ["right", 6000],
    ["left", 0],
  ] as const) {
    for (const [end, z] of [
      ["top", 0],
      ["bottom", 4000],
    ] as const) {
      const a = `window id=a on r.${end} at corner r.${side} width 1400 sill 850 head 2000`;
      const b = `window id=b on r.${side} at corner r.${end} width 1400 sill 850 head 2000`;
      const { shells, ledger } = built(`plan "Corner" {
        room id=r at (0,0) size 6000x4000
        walls from rooms exterior 200 partition 100
        ${x ? a : b}
        ${x ? b : a}
      }`);
      const wall = shells("wall");
      // Both nominal cuts include the 200 × 200 corner. Remove its area once.
      expect(volume(wall)).toBeCloseTo(11_402_000_000, 3);
      for (const [dx, dz] of [
        [1, 3],
        [3, 1],
        [-20, 40],
        [40, -20],
      ] as const) {
        const count = (y: number) => wall.filter((s) => inside(s, [(x + dx) * 1000, y * 1000, (z + dz) * 1000])).length;
        expect([count(400), count(1400), count(2400)]).toEqual([1, 0, 1]);
      }
      expect(ledger.filter((a) => a.field === "shells_dropped")).toEqual([]);
      for (const id of ["a", "b"]) {
        expect(heights(shells("window", id, "glass"))).toEqual([850, 2000]);
        // Two rails and only the free jamb. No post where the panes meet.
        expect(shells("window", id, "frame")).toHaveLength(3);
      }
    }
  }
});

it("keeps curved frame and pane within both wall faces in either direction", () => {
  for (const [direction, thickness] of [
    ["cw", 40],
    ["ccw", 12],
    ["cw", 60],
    ["ccw", 200],
  ] as const) {
    const { shells } = built(`plan "Arc" {
      wall id=w exterior thickness ${thickness} { (0,0) arc (4000,0) radius 2000 ${direction} }
      window id=a on w at center width 800
    }`);
    for (const [part, depth] of [
      ["frame", 60],
      ["glass", 16],
    ] as const) {
      const members = shells("window", "a", part);
      expect(members).toHaveLength(part === "frame" ? 4 : 1);
      const half = Math.min(thickness, depth) / 2;
      for (const { positions: p } of members) {
        const radii: number[] = [];
        for (let i = 0; i < p.length; i += 3) radii.push(Math.hypot(p[i]! / 1000 - 2000, p[i + 2]! / 1000));
        // Each edge lies on its circle up to the rounded chord endpoints.
        expect(Math.min(...radii)).toBeCloseTo(2000 - half, 1);
        expect(Math.max(...radii)).toBeCloseTo(2000 + half, 1);
      }
    }
  }
});

it("stands furniture on its room's finish, including successive overlap lifts", () => {
  for (const [x, step] of [
    [2999, 0.5],
    [3000, 0],
  ] as const) {
    const { shells, ledger } = built(`plan "Floors" {
      wall id=w exterior thickness 200 { (0,0) (9000,0) }
      room id=a at (0,0) size 3000x4000 label ""
      room id=b at (${x},0) size 3000x4000 label "卧室"
      room id=c at (${2 * x},0) size 3000x4000 label "卧室"
      furniture id=f bed in b centered size 1000x2000
      furniture id=g bed in c centered size 1000x2000
    }`);
    for (const [room, id, lift] of [
      ["b", "f", step],
      ["c", "g", step * 2],
    ] as const) {
      expect(heights(shells("floor", room))).toEqual([lift, 5 + lift]);
      const bed = shells("furniture", id);
      expect(heights(bed)[0]).toBe(5 + lift);
      expect(bed.map((s) => heights([s]))).toContainEqual([5 + lift, 95 + lift]);
    }
    expect(ledger.filter((a) => a.rule === "furniture-on-ground")).toEqual([]);
  }
});

it("records the TV and mirror undersides from the finish at local grade", () => {
  for (const ground of [-600, 0]) {
    const { shells, ledger } = built(`plan "Garden wall" {
      site { ground ${ground} }
      room id=r at (0,0) size 6000x4000
      wall id=b exterior thickness 150 { (0,6000) (6000,6000) }
      furniture id=t tv against wall b side left size 1200x100
      furniture id=m mirror against wall b offset 4500 side left size 600x50
    }`);
    // The TV hangs by its top at 1700 and its 16:9 screen is 675 high.
    for (const [id, field, underside] of [
      ["t", "mount_mm", 1025],
      ["m", "mount_mm(mirror)", 1100],
    ] as const) {
      expect(heights(shells("furniture", id))[0]).toBe(ground + 5 + underside);
      expect(ledger.filter((a) => a.field === field).map((a) => a.value)).toEqual([underside]);
    }
  }
});
