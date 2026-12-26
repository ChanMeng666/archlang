/**
 * A plan and its mirror image about x = 0 build mirror images (card RM9.617). A Scene3D rounds half a micrometre away
 * from zero (`roundUm`), and what is worked out from it afterwards has to do the same: `Math.round` takes a half towards
 * +∞, so the trim of a doorway in a wall 100.001 mm thick stood 1 µm off its wall on one side of the axis only.
 */
import { describe, expect, it } from "vitest";
import { adaptPlan, buildMesh, type Mesh3D } from "../src/index.js";
import { toCentre } from "../src/mesh/stack.js";
import type { Pt } from "../src/scene3d/types.js";
import type { DoorPose } from "../src/mesh/build.js";

/** `doors`: each doorway's leaf closed, or as the plan draws it. */
function built(body: string, doors: DoorPose = "closed"): Mesh3D {
  const r = adaptPlan(`plan "p" { units mm grid 0 ${body} }`);
  if (!r.ok) throw new Error(`${r.refusal.code}: ${r.refusal.message}`);
  return buildMesh(r.scene, { doors });
}
/** Every written point across the axis x = 0, and each arc turned the other way. */
const mirrored = (body: string): string =>
  body
    .replace(/\((-?[\d.]+),(-?[\d.]+)\)/g, (_, x: string, y: string) => `(${-Number(x)},${y})`)
    .replace(/\b(ccw|cw)\b/g, (way) => (way === "cw" ? "ccw" : "cw"));
/** Each node's corners, `x` times `sign`. */
const corners = (m: Mesh3D, sign: 1 | -1): Record<string, string[]> =>
  Object.fromEntries(
    m.nodes.map((n) => {
      const at = new Set<string>();
      for (const { positions: p } of n.shells)
        for (let i = 0; i < p.length; i += 3) at.add(`${sign * (p[i] as number) + 0},${p[i + 1]},${p[i + 2]}`);
      return [n.key, [...at].sort()];
    }),
  );

const WALLS = {
  upright: "(1000,1000) (1000,5000)",
  oblique: "(1000,1000) (4000,4500)",
  curved: "(1000,1000) arc (1000,5000) radius 3000 cw",
} as const;
// A half of each of these but the first is half a micrometre more than a whole number of them.
const THICK = [100, 100.001, 99.999, 90.003];

describe("a wall, its openings and their mirror image", () => {
  // The words a reflection turns round: which side a leaf is hung on, slides to and swings to.
  const DOORS: ReadonlyArray<readonly [kind: string, words: readonly string[], on: ReadonlyArray<keyof typeof WALLS>]> =
    [
      ["", ["hinge left swing in", "hinge right swing in", "hinge left swing out", "hinge right swing out"], ["upright", "oblique", "curved"]],
      ["double", ["swing in", "swing out"], ["upright", "oblique", "curved"]],
      ["barn", ["slide left swing in", "slide right swing in", "slide left swing out", "slide right swing out"], ["upright", "oblique"]],
      ["pocket", ["slide left", "slide right"], ["upright", "oblique"]],
      ["bifold", [""], ["upright", "oblique"]],
      ["garage", [""], ["upright", "oblique"]],
    ]; // biome-ignore format: a table

  for (const [kind, words, on] of DOORS)
    it(`a ${kind || "hinged"} door, closed and as drawn`, () => {
      for (const line of on)
        for (const t of THICK)
          for (const pose of ["closed", "plan"] as const) {
            const body = (w = ""): string =>
              `wall id=w exterior thickness ${t} { ${WALLS[line]} } door id=d ${kind} on w at 50% width 1000.001 ${w}`;
            const want = corners(built(body(words[0]), pose), 1);
            expect(Object.keys(want).length).toBeGreaterThan(2);
            // One of the ways to hang it is the reflection of the first, in every corner of every node.
            const got = words.map((w) => corners(built(mirrored(body(w)), pose), -1));
            const exact = got.find((g) => JSON.stringify(g) === JSON.stringify(want));
            expect(exact ?? got[0], `${line} ${t} ${pose}`).toEqual(want);
          }
    }, 30_000);

  it.each([
    ["window id=o on w at 50% width 1000.001"],
    ["opening id=o on w at 50% width 1000.001"],
    // Another wall that ends in the first, and one taken down.
    ["wall id=v partition thickness 80.001 { (1000,3000) (3000,3000) }"],
    ["wall id=v partition thickness 80.001 status demolish { (1000,3000) (3000,3000) }"],
  ])("%s", (inner) => {
    for (const line of Object.values(WALLS))
      for (const t of THICK) {
        const body = `wall id=w exterior thickness ${t} { ${line} } ${inner}`;
        const want = corners(built(body), 1);
        expect(corners(built(mirrored(body)), -1), `${line} ${t}`).toEqual(want);
      }
  });

  it("the lining is as deep as its wall on both sides of the axis", () => {
    // Faces at 1000 ± 50.0005 mm: 949.9995 and 1050.0005, each half a micrometre going away from zero.
    for (const sign of [1, -1] as const) {
      const m = built(
        `wall id=w exterior thickness 100.001 { (${sign * 1000},1000) (${sign * 1000},5000) } opening id=o at (${sign * 1000},3000) width 900 wall w`,
      );
      const xs = m.nodes.find((n) => n.key === "L1/opening:o:lining")?.shells.flatMap((s) => [...s.positions].filter((_, i) => i % 3 === 0)); // biome-ignore format: one line
      expect([...new Set(xs?.map((x) => x * sign))].sort((a, b) => a - b)).toEqual([950_000, 1_050_001]);
    }
  });
});

describe("the common wall's centreline (`toCentre`)", () => {
  // The sides of a flue 600 mm wide that ends on the face of a wall 100.001 mm thick, 50.0005 mm to its middle.
  const open: Pt[] = [
    [1_000_000, 500_000],
    [400_000, 500_000],
    [400_000, 0],
    [1_000_000, 0],
  ];
  const mirror = (ring: readonly Pt[]): Pt[] => ring.map(([x, y]): Pt => [-x, y]).reverse();

  it("goes as far in the mirror image, and in every quarter turn", () => {
    const { outer } = toCentre({ outer: open }, 100_001);
    expect(outer.slice(4)).toEqual([
      [1_050_001, 0],
      [1_050_001, 500_000],
    ]);
    const other = toCentre({ outer: mirror(open) }, 100_001).outer.slice(4);
    expect(other).toEqual([
      [-1_050_001, 500_000],
      [-1_050_001, 0],
    ]);
    const turn = (ring: readonly Pt[]): Pt[] => ring.map(([x, y]): Pt => [0 - y, x]);
    let ring = open;
    let want: Pt[] = outer.slice(4);
    for (let k = 0; k < 4; k++) {
      [ring, want] = [turn(ring), turn(want)];
      expect(toCentre({ outer: ring }, 100_001).outer.slice(4), String(k)).toEqual(want);
    }
  });

  it.each([120, 120.001, 120.003])("a room drawn to it is a room on either side of a flue %s mm thick", (t) => {
    // Two rings share a side, and the second goes round a room that is drawn to the middle of that side. It is no
    // chimney, so nothing is said of it. In the mirror image of one of the two it was one, closed for want of a side.
    const ring = (id: string, x: number): string =>
      `wall id=${id} partition thickness ${t} height 5000 { (${x},1250) (${x + 600},1250) (${x + 600},1750) (${x},1750) close }`;
    for (const [flue, room] of [
      [2000, 2600],
      [2600, 2000],
      [-2600, -3200],
      [-3200, -2600],
    ] as const) {
      // biome-ignore format: a table
      const s = Math.sign(flue);
      const shell = `(${s * 600},600) (${s * 7400},600) (${s * 7400},5400) (${s * 600},5400)`;
      const m = built(`height 2700 wall id=house exterior thickness 200 { ${shell} close }
        ${ring("ch", flue)} ${ring("store", room)} room id=r at (${room},1250) size 600x500
        roof polygon (0,0) (${s * 8000},0) (${s * 8000},6000) (0,6000) ridge x pitch 30 eaves 2400`);
      const said = m.assumptions.filter((a) => a.rule.startsWith("roof-chimney") || a.rule === "roof-opened-for-chimney"); // biome-ignore format: one line
      expect(said.map((a) => [a.rule, (a.value as { wall?: string }).wall]), `${flue}`).toEqual([["roof-opened-for-chimney", "ch"]]); // biome-ignore format: one line
    }
  });
});
