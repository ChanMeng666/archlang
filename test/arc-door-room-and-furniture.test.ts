/** Doors on curved walls use the local normal for swing and parallel jambs for furniture collisions. */
import { arcFromChord } from "../src/geometry/arc.js";
import { wallIntrusionDepth } from "../src/geometry/wall-intrusion.js";
import { resolvePlan } from "../src/resolve-full.js";
import { expect, it } from "vitest";
import { compile, describe, lint } from "../src/index.js";

// Transform the authored coordinates so the resolver itself sees all eight orientations.
function frame(i: number) {
  const xy = (x: number, y: number) => {
    if (i & 1) x = -x;
    if (i & 2) y = -y;
    return i & 4 ? ([y, x] as const) : ([x, y] as const);
  };
  const point = (x: number, y: number) => `(${xy(x, y)})`;
  const box = (x: number, y: number, w: number, h: number) => {
    const [a, b] = xy(x, y);
    const [c, d] = xy(x + w, y + h);
    return `at (${Math.min(a, c)},${Math.min(b, d)}) size ${Math.abs(c - a)}x${Math.abs(d - b)}`;
  };
  return { xy, point, box, dir: [0, 3, 5, 6].includes(i) ? "cw" : "ccw" };
}

for (let i = 0; i < 8; i++) {
  const { xy, point, box, dir } = frame(i);
  for (const [x, y, chair] of [
    [2400, -1800, false],
    [2400, 1800, false],
    [3000, 0, false],
    [3000, 0, true],
  ] as const) {
    it(`swings toward the rectangle at (${x},${y}) in frame ${i}${chair ? " with a chair" : ""}`, () => {
      const src = `plan "Test" {
        units mm
        wall id=w exterior thickness 200 { ${point(1800, -2400)} arc ${point(-1800, -2400)} radius 3000 ${dir} major }
        room id=r ${box(x, y - 2000, 2000, 3000)}
        door id=d at ${point(x, y)} width 800 swing into r
        ${chair ? `furniture chair id=f ${box(3200, -300, 300, 300)}` : ""}
      }`;
      const c = compile(src);
      expect(c.diagnostics, src).toEqual([]);
      const leaf = c.scene!.nodes.find((n) => n.layer === "doors" && n.prim.t === "arc")?.prim;
      if (leaf?.t !== "arc") throw Error(src);
      // In the local radial / tangent frame the two jambs are at (a, ±400).
      // The room extends outwards. Sample the entire turn from open to closed.
      const a = Math.sqrt(3000 ** 2 - 400 ** 2);
      const start = Math.atan2(leaf.start.y - leaf.center.y, leaf.start.x - leaf.center.x);
      let error = 0;
      for (let j = 0; j <= 1024; j++) {
        const t = (j * Math.PI) / 2048;
        const r = a + 800 * Math.cos(t);
        const s = -400 + 800 * Math.sin(t);
        const [u, v] = xy((x * r - y * s) / 3000, (y * r + x * s) / 3000);
        const angle = start + (leaf.sweep ? t : -t);
        const dx = leaf.center.x + leaf.r * Math.cos(angle) - u;
        const dy = leaf.center.y + leaf.r * Math.sin(angle) - v;
        error = Math.max(error, Math.hypot(dx, dy));
      }
      expect(error, src).toBeLessThan(0.001);
      if (y === 0) {
        expect(describe(src).doors[0]!.between).toEqual(["exterior", "r"]);
        expect(
          lint(src)
            .map((d) => d.code)
            .sort(),
        ).toEqual(chair ? ["W_DOORWAY_BLOCKED", "W_SWING_OBSTRUCTED"] : []);
      }
    });
  }
}

function swing(src: string) {
  const { ir, diagnostics } = resolvePlan(src);
  expect(diagnostics, src).toEqual([]);
  return ir!.elements.find((e) => e.kind === "door")!.swing;
}

it("uses the local normal when a rectangle is shallower than one probe", () => {
  const source = (wall: string) => `plan "Shallow" {
    units mm
    wall exterior thickness 200 { ${wall} }
    room id=r at (3000,-2000) size 150x3000
    door at (3000,0) width 800 swing into r
  }`;
  expect(compile(source("(3000,-2400) (3000,2400)")).diagnostics).toEqual([]);
  const arc = source("(1800,-2400) arc (-1800,-2400) radius 3000 cw major");
  expect(swing(arc)).toBe("out");
});

for (const reverse of [false, true]) {
  for (const y of [-250, 200, 250, 300]) {
    it(`opens into a rectangle when the bow is ${y} mm from its edge, reversed=${reverse}`, () => {
      const radius = (1500 ** 2 + y ** 2) / (2 * Math.abs(y));
      const dir = (y > 0) !== reverse ? "cw" : "ccw";
      const src = `plan "Bow" {
        units mm
        wall id=w exterior thickness 200 { (${reverse ? 1500 : 4500},0) arc (${reverse ? 4500 : 1500},0) radius ${radius} ${dir} }
        room id=r at (0,0) size 6000x4000
        door id=d at (3000,${y}) width 900 swing into r
      }`;
      expect(swing(src)).toBe(reverse ? "in" : "out");
      const c = compile(src);
      expect(c.diagnostics).toEqual([]);
      const leaf = c.scene!.nodes.find((n) => n.layer === "doors" && n.prim.t === "arc")?.prim;
      if (leaf?.t !== "arc") throw Error(src);
      expect(leaf.start.y).toBeGreaterThan(y + 800);
    });
  }
}

// Independent area oracle for the lower semicircle. Sample the furniture, keeping
// points in the annulus and outside the two straight jambs on the door's side.
function solidArea(cx: number, cy: number, x: number, y: number, w: number, h: number) {
  const n = 128;
  let count = 0;
  for (let i = 0; i < n; i++) {
    const u = x + (w * (i + 0.5)) / n;
    for (let j = 0; j < n; j++) {
      const v = y + (h * (j + 0.5)) / n;
      const r2 = u * u + v * v;
      if (v < 0 || r2 < 1200 ** 2 || r2 > 1800 ** 2) continue;
      if (u * cx + v * cy > 0 && Math.abs(u * cy - v * cx) < 600 * 1500) continue;
      count++;
    }
  }
  return (count * w * h) / (n * n);
}

for (let i = 0; i < 8; i++) {
  const { point, box, dir } = frame(i);
  // Reflect the leaf too. The default "in" changes physical side on reflection.
  const swing = dir === "cw" ? "" : " swing out";
  it(`checks furniture against parallel jambs throughout the wall (frame ${i})`, () => {
    for (const [cx, cy, x, y, w, h, area] of [
      [0, 1500, 620, 1600, 70, 60, 4200], // in-wall
      [0, 1500, 350, 1100, 230, 200, 0], // in-cut
      [900, 1200, 1440, 865, 50, 50, 2500],
      [900, 1200, 1100, 560, 50, 50, 0],
    ] as const) {
      const src = `plan "Test" {
        units mm
        wall id=w exterior thickness 600 { ${point(1500, 0)} arc ${point(-1500, 0)} radius 1500 ${dir} }
        door id=d at ${point(cx, cy)} width 1200${swing}
        furniture box id=f ${box(x, y, w, h)}
      }`;
      expect(compile(src).diagnostics, src).toEqual([]);
      expect(solidArea(cx, cy, x, y, w, h)).toBe(area);
      const warnings = lint(src).map((d) => d.code);
      const hits = warnings.filter((c) => c === "W_FURNITURE_WALL_COLLISION");
      expect(hits, src).toHaveLength(area > 0 ? 1 : 0);
      if (x === 350) expect(warnings.sort()).toEqual(["W_DOORWAY_BLOCKED", "W_SWING_OBSTRUCTED"]);
    }
  });
}

const arc = arcFromChord({ x: 1500, y: 0 }, { x: -1500, y: 0 }, 1500, "cw", false)!;
const wall = { a: arc.a, b: arc.b, arc, thickness: 600, wallId: "w", category: "exterior", index: 0 };
const door = { at: { x: 0, y: 1500 }, width: 1200, jambs: "parallel" as const };

it("clips to the annulus before subtracting jambs and retains the depth and run thresholds", () => {
  const depth = (x: number, y: number, w: number, h: number) => wallIntrusionDepth({ x, y, w, h }, wall, [door]);
  expect(depth(350, 1100, 250, 200)).toBe(0); // touches the jamb
  expect(depth(350, 1100, 270, 200)).toBeGreaterThan(30); // clips one jamb
  expect(depth(-650, 1500, 1300, 150)).toBeGreaterThan(30); // solid on both sides
  expect(depth(-700, 1700, 1400, 200)).toBe(0); // outside the jambs only beyond the outer face
  expect(depth(-700, 1680, 1400, 200)).toBeGreaterThan(30);
  const side = { ...door, at: { x: 900, y: 1200 }, width: 100 };
  const clear = (w: number, y: number) => wallIntrusionDepth({ x: -w / 2, y, w, h: 100 }, wall, [side]);
  expect(clear(1, 1600)).toBe(0);
  expect(clear(1.1, 1600)).toBeGreaterThan(30);
  expect(clear(100, 1770)).toBe(30);
  expect(clear(100, 1769)).toBe(31);
});

it("unions overlapping cuts, leaves radial jambs alone and charges the extra intersections", () => {
  const fr = { x: 620, y: 1630, w: 50, h: 30 };
  const radial = { ...door, jambs: "radial" as const };
  let steps = 0;
  const d = wallIntrusionDepth(fr, wall, [door], (n) => {
    steps += n;
  });
  expect(d).toBeGreaterThan(30);
  expect(steps).toBeGreaterThan(10);
  expect(wallIntrusionDepth(fr, wall, [radial])).toBe(0);
  expect(wallIntrusionDepth(fr, wall, [door, radial])).toBe(0);
  expect(wallIntrusionDepth(fr, wall, [door, { ...door, at: { x: 900, y: 1200 } }])).toBe(0);
});
