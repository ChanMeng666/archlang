/** Physical clearances in the finished mesh (RM9.782). All expected dimensions are in mm. */
import { readFileSync } from "node:fs";
import { expect, it, vi } from "vitest";
import { checkShells, signedVolume } from "../src/check/verify.js";
import { adaptPlan, buildMesh, type Shell } from "../src/index.js";
import { BoxTree, type Box } from "../src/mesh/box-tree.js";
import { lessVoids } from "../src/mesh/slab.js";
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
      const covered = (id: string, part: string, dx: number, dz: number) =>
        shells("window", id, part).some((s) =>
          inside(s, [(x + (x ? -dx : dx)) * 1000, 1990000, (z + (z ? -dz : dz)) * 1000]),
        );
      expect(covered("b", "frame", 0, 50)).toBe(true);
      expect(covered("a", "reveal", 0, 50)).toBe(false);
      for (const depth of [31, 50, 99]) {
        expect(covered("a", "reveal", depth + 1, depth)).toBe(true);
        expect(covered("a", "reveal", depth - 1, depth)).toBe(false);
      }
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

it("meets the other reveal, sill and board on the mitre in the transformed corner-window fixture", () => {
  const file = new URL("../../../test/fixtures/corner-window/corner-window.arch", import.meta.url);
  const { shells, ledger } = built(readFileSync(file, "utf8"));
  for (const [a, b, x, z, sign, sill, head] of [
    ["nw", "wn", 0, 0, 1, 900, 2100],
    ["ne", "en", 9000, 0, -1, 300, 2400],
    ["w.e", "w.n", 15000, -3000, -1, 900, 2100],
  ] as const) {
    for (const [part, y, depth] of [
      ["board", sill + 10, 50],
      ["sill", sill + 10, -50],
      ["reveal", head - 10, 50],
    ] as const) {
      // Inwards from either corner the seam is dx = dz, even on the rotated 300 mm walls.
      const at = (dx: number) =>
        [a, b].map((id) =>
          shells("window", id, part).some((s) => inside(s, [(x + sign * dx) * 1000, y * 1000, (z + depth) * 1000])),
        );
      expect(at(depth + 1)).toEqual([true, false]);
      expect(at(depth - 1)).toEqual([false, true]);
    }
  }
  expect(ledger.filter((a) => a.rule === "window-sill-omitted" || a.rule === "window-board-omitted")).toEqual([]);
});

it("indexes only cells that made a hole", () => {
  const cells = Array.from({ length: 128 }, (_, i) => ({
    id: String(i),
    source: { kind: "void", id: String(i) },
    at: [2000, 2000] as [number, number],
    size: { w: 1000, h: 1000 },
  }));
  const add = vi.spyOn(BoxTree.prototype, "add");
  const queries = vi.spyOn(BoxTree.prototype, "intersects");
  try {
    const surface = lessVoids(
      [
        [0, 0],
        [10000, 0],
        [10000, 5000],
        [5000, 10000],
        [0, 10000],
      ],
      cells,
      "slab",
      [],
    );
    expect(surface[0]?.holes).toHaveLength(1);
    expect(add).toHaveBeenCalledTimes(1);
    expect(queries).toHaveBeenCalledTimes(cells.length);
  } finally {
    queries.mockRestore();
    add.mockRestore();
  }
});

it("stops an indexed overlap query at the first hit without collecting the rest", () => {
  const tree = new BoxTree<{ box: Box }>();
  let reads = 0;
  const box: Box = [0, 0, 100, 100];
  for (let i = 0; i < 128; i++)
    tree.add({
      get box() {
        reads++;
        return box;
      },
    });
  expect(tree.intersects([100, 0, 110, 100])).toBe(false);
  reads = 0;
  expect(tree.intersects(box)).toBe(true);
  expect(reads).toBe(1);
  tree.add({ box: [200, 0, 300, 100] });
  expect(tree.intersects([205, 5, 210, 10])).toBe(true);
  expect(tree.near(box)).toHaveLength(128);
});

it("places an unassigned bed on the finish under its centre and leaves one outside alone", () => {
  const { shells, ledger } = built(`plan "Beds" {
    wall id=w exterior thickness 200 { (0,0) (9000,0) }
    room id=a at (0,0) size 3000x4000
    room id=b at (2999,0) size 3000x4000
    furniture id=f bed at (4000,1000) size 1000x2000
    furniture id=g bed at (7000,1000) size 1000x2000
  }`);
  expect([heights(shells("furniture", "f"))[0], heights(shells("furniture", "g"))[0]]).toEqual([5.5, 5]);
  expect(ledger.filter((a) => a.rule === "furniture-on-ground")).toEqual([]);
});

it("uses the highest covering finish unless a room is named and respects the notch", () => {
  const { shells } = built(`plan "Notch" {
    wall id=w exterior thickness 200 { (0,0) (9000,0) }
    room id=a at (0,0) size 4000x6000
    room id=b polygon (2000,0) (7000,0) (7000,3000) (5000,3000) (5000,6000) (2000,6000)
    furniture id=f bed at (2500,500) size 1000x2000
    furniture id=g bed at (2500,3500) size 1000x2000 in a
    furniture id=h bed at (5500,3500) size 1000x2000
  }`);
  expect(["f", "g", "h"].map((id) => heights(shells("furniture", id))[0])).toEqual([5.5, 5, 5]);
});

it("reports each underside above the slope at its centre while keeping all three pieces on the wall", () => {
  const { shells, ledger } = built(`plan "Slope" {
    site { terrain {
      tri (-1000,5000,-700) (7000,5000,100) (7000,7000,100)
      tri (-1000,5000,-700) (7000,7000,100) (-1000,7000,-700)
    } }
    room id=r at (0,0) size 6000x4000
    wall id=b exterior thickness 150 { (0,6000) (6000,6000) }
    furniture id=t tv against wall b offset 5000 side left size 1200x100
    furniture id=m mirror against wall b offset 3000 side left size 600x50
    furniture id=n mirror against wall b offset 1000 side left size 600x50
  }`);
  // The wall starts at -600, but the grade at x is x/10 - 600. Each finish adds 5 mm.
  for (const [id, bottom, top, grade] of [
    ["t", 430, 1105, -100],
    ["m", 505, 1305, -300],
    ["n", 505, 1305, -500],
  ] as const) {
    expect(heights(shells("furniture", id))).toEqual([bottom, top]);
    const field = id === "t" ? "mount_mm" : "mount_mm(mirror)";
    expect(ledger.filter((a) => a.id === id && a.field === field).map((a) => a.value)).toEqual([bottom - grade - 5]);
  }
  expect(ledger.filter((a) => a.field === "mount_mm(mirror)")).toHaveLength(2);
});

it("keeps a closed reveal even when the free jamb reaches the mitre", () => {
  const { shells } = built(`plan "Short return" {
    room id=r at (0,0) size 6000x4000
    walls from rooms exterior 200 partition 100
    window id=a on r.top at corner r.right width 201 sill 850 head 2000
    window id=b on r.right at corner r.top width 1400 sill 850 head 2000
  }`);
  // At depth 95 the return spans x = 5899..5905. Its jamb has only 6 of its usual 15 mm.
  const reveal = shells("window", "a", "reveal");
  expect(reveal).toHaveLength(2);
  for (const y of [1500, 1990]) {
    const at = (x: number) => reveal.filter((s) => inside(s, [x * 1000, y * 1000, 95000])).length;
    expect([at(5904), at(5906)]).toEqual([1, 0]);
  }
  for (const id of ["a", "b"]) {
    expect(shells("window", id, "board")).toHaveLength(1);
    expect(shells("window", id, "sill")).toHaveLength(1);
  }
});

it("retains every batch while growing the cell index", () => {
  const tree = new BoxTree<{ box: Box; i: number }>();
  const all: Array<{ box: Box; i: number }> = [];
  for (let i = 0; i < 257; i++) {
    const x = (i * 47) % 257;
    const item = { box: [3 * x, 0, 3 * x + 2, 10] as Box, i };
    all.push(item);
    tree.add(item);
    const left = (i * 13) % 771;
    const q: Box = [left, 1, left + 7, 8];
    const hits = all.filter(({ box }) => box[0] < left + 7 && box[2] > left);
    expect(tree.intersects(q)).toEqual(hits.length > 0);
    expect(tree.near(q).map((v) => v.i)).toEqual(hits.map((v) => v.i));
  }
});

it("selects the highest of multiple raised finishes and excludes the centre of a well", () => {
  const { shells } = built(`plan "Overlap" {
    wall id=w exterior thickness 200 { (0,0) (12000,0) }
    room id=a at (0,0) size 4500x5000
    room id=b at (2000,0) size 4500x5000
    room id=c at (3000,0) size 6500x5000
    void id=v at (7000,1000) size 1800x3000
    furniture id=f bed at (3500,1000) size 1000x2000
    furniture id=g bed at (7400,1500) size 1000x2000
  }`);
  expect(heights(shells("floor", "c"))).toEqual([1, 6]);
  expect(["f", "g"].map((id) => heights(shells("furniture", id))[0])).toEqual([6, 5]);
});
