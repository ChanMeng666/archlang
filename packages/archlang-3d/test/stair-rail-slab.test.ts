/**
 * A stair's railing beside the slab of the storey above (card RM9.288): where a newel or a handrail would stand in
 * it, it stands at the edge of the stair's opening instead, and the railing still reaches the end of its flight.
 */
import { describe, expect, it } from "vitest";
import { makeVirtualWorld } from "@chanmeng666/archlang";
import { adaptPlan, buildMesh, type Mesh3D, type MeshNode, type Pt, type Scene3D, type Shell } from "../src/index.js";
import { rect } from "../src/mesh/extrude.js";
import { stairDetail } from "../src/mesh/stair.js";
import { slabOver } from "../src/mesh/stair-rail-slab.js";
import { checkShells } from "../src/node.js";
import { EXAMPLE_FILES, WORLD } from "./corpus.js";
import { extentInBox } from "../src/mesh/outdoor.js";

const MM = 1000;
const SHOWCASE = makeVirtualWorld(
  Object.fromEntries(
    Object.entries(EXAMPLE_FILES)
      .filter(([k]) => k.startsWith("showcase/"))
      .map(([k, v]) => [k.slice("showcase/".length), v]),
  ),
);
const sceneOf = (src: string, world = WORLD): Scene3D => {
  const r = adaptPlan(src, { world });
  if (!r.ok) throw new Error(`${r.refusal.code}: ${r.refusal.message}`);
  return r.scene;
};
const built = (src: string): Mesh3D => {
  const mesh = buildMesh(sceneOf(src));
  expect(checkShells(mesh).failures).toEqual([]);
  return mesh;
};
const boxOf3 = (s: Shell): { lo: number[]; hi: number[] } => {
  const of = (k: number) => s.positions.filter((_, i) => i % 3 === k);
  return { lo: [0, 1, 2].map((k) => Math.min(...of(k))), hi: [0, 1, 2].map((k) => Math.max(...of(k))) };
};
/** Whether two shells share volume. The slab's pieces here are level; each is read as the triangles of its top. */
function meets(rail: Shell, slab: Shell): boolean {
  const [a, b] = [boxOf3(rail), boxOf3(slab)];
  if ([0, 1, 2].some((k) => (a.lo[k] as number) >= (b.hi[k] as number) || (b.lo[k] as number) >= (a.hi[k] as number)))
    return false;
  const at = (i: number): Pt => [slab.positions[3 * i] as number, slab.positions[3 * i + 2] as number];
  const top = b.hi[1] as number;
  for (let t = 0; t < slab.indices.length; t += 3) {
    const tri = [0, 1, 2].map((k) => slab.indices[t + k] as number);
    if (tri.some((i) => slab.positions[3 * i + 1] !== top)) continue;
    // What of the triangle lies in the rail's box, read as thin strips along x (the pieces here are rectilinear).
    const [p, q, r] = tri.map(at) as [Pt, Pt, Pt];
    const n = 24;
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++) {
        const x = (a.lo[0] as number) + (((a.hi[0] as number) - (a.lo[0] as number)) * (i + 0.5)) / n;
        const z = (a.lo[2] as number) + (((a.hi[2] as number) - (a.lo[2] as number)) * (j + 0.5)) / n;
        const s = [
          [p, q],
          [q, r],
          [r, p],
        ].map(([u, v]) => Math.sign((v![0] - u![0]) * (z - u![1]) - (v![1] - u![1]) * (x - u![0])));
        if (!(s.every((v) => v > 0) || s.every((v) => v < 0))) continue;
        // The rail itself there, between the slab's faces: a sloping handrail passes them only on part of its run.
        const d = 1;
        const lo: [number, number, number] = [x - d, (b.lo[1] as number) + d, z - d];
        const hi: [number, number, number] = [x + d, top - d, z + d];
        if (extentInBox(rail, lo, hi, 0)) return true;
      }
  }
  return false;
}
const railsOf = (m: Mesh3D): MeshNode[] => m.nodes.filter((n) => n.kind === "stair" && n.part === "rail");
/** The pieces of every stair's railing that stand in the slab or the finish of the storey above. */
const inSlab = (m: Mesh3D): string[] =>
  railsOf(m).flatMap((n) => {
    const over = m.nodes.filter((s) => (s.kind === "slab" || s.kind === "floor") && s.level === n.level + 1);
    return n.shells.flatMap((r, i) => (over.some((o) => o.shells.some((s) => meets(r, s))) ? [`${n.key} #${i}`] : []));
  });

const OVERLAPPED = [
  "garden-house.arch",
  "hillside-villa.arch",
  "townhouse.arch",
  "turning-stair.arch",
  "two-storey.arch",
  "showcase/ferry-terminal.arch",
  "showcase/library-pavilion.arch",
  "showcase/riverside-house.arch",
  "showcase/row-houses.arch",
];

describe("the shipped plans whose railing stood in the slab above", () => {
  it.each(OVERLAPPED)(
    "%s: none of it does",
    (name) => {
      const world = name.startsWith("showcase/") ? SHOWCASE : WORLD;
      const m = buildMesh(sceneOf(EXAMPLE_FILES[name] as string, world));
      expect(railsOf(m).length).toBeGreaterThan(0);
      expect(inSlab(m)).toEqual([]);
      expect(checkShells(m).failures).toEqual([]);
    },
    30_000,
  );
});

/** A straight stair, its opening above and the slab's thickness. */
const house = (stair: string, hole: string, slab = "") => `plan "S" {
  units mm
  level 1 "G" height 2800 {
    wall id=w1 exterior thickness 200 { (0,0) (7000,0) (7000,7000) (0,7000) close }
    room id=a at (0,0) size 7000x7000 label "Hall" uses hall
    door id=d on w1 at 3000 width 900
    stair id=t ${stair} dir up
  }
  level 2 "U" height 2600 ${slab} {
    wall id=w2 exterior thickness 200 { (0,0) (7000,0) (7000,7000) (0,7000) close }
    room id=b at (0,0) size 7000x7000 label "Attic" uses hall
    ${hole}
    stair id=t ${stair} dir down
  }
}`;
/** One going along each axis of the page. */
const RUNS = {
  up: { at: "at (3000,2000) size 900x3000" },
  across: { at: "at (2000,3000) size 3000x900" },
} as const;

describe("a straight stair in an opening of its own size", () => {
  it.each([
    ["up the page", RUNS.up.at],
    ["across the page", RUNS.across.at],
  ])("%s: on both sides, at every slab thickness", (_, at) => {
    for (const slab of ["", "slab 60", "slab 200", "slab 400"]) {
      const m = built(house(at, `void id=v ${at}`, slab));
      expect(railsOf(m), slab).toHaveLength(1);
      expect(inSlab(m), slab).toEqual([]);
    }
  });

  it("the railing built with no word of the slab does stand in it, on both sides (the control)", () => {
    const src = house(RUNS.up.at, `void id=v ${RUNS.up.at}`);
    const m = built(src);
    const s = sceneOf(src).levels[0]?.stairs[0];
    const rails = s && stairDetail(s, 5 * MM, 2_800 * MM, () => false)?.rails;
    (railsOf(m)[0] as MeshNode).shells = rails ?? [];
    // A handrail and a head newel a side.
    expect(inSlab(m)).toHaveLength(4);
  });

  it("the railing still reaches the head of the flight, over the floor above", () => {
    const m = built(house(RUNS.up.at, `void id=v ${RUNS.up.at}`));
    const boxes = (railsOf(m)[0] as MeshNode).shells.map(boxOf3);
    // The flight climbs up the page, from z = 5000 to its head at z = 2000; the floor above is at 2805.
    const newels = boxes.filter((b) => (b.hi[1] as number) > 3_700 * MM && (b.lo[1] as number) < 2_805 * MM);
    const heads = newels.filter((b) => (b.lo[2] as number) === 2_000 * MM);
    expect(heads).toHaveLength(2);
    for (const b of heads) expect(b.hi[1]).toBe((2_805 + 900 + 100) * MM);
    // One flush with each edge of the opening, and a handrail that ends inside each.
    expect(heads.map((b) => b.lo[0]).sort()).toEqual([3_000 * MM, 3_840 * MM]);
    const rails = boxes.filter((b) => (b.hi[2] as number) - (b.lo[2] as number) > 1_000 * MM);
    expect(rails).toHaveLength(2);
    for (const r of rails) expect(heads.some((b) => (r.lo[2] as number) < (b.hi[2] as number))).toBe(true);
  });

  it("an opening of several cells is one opening", () => {
    const halves = `void id=v1 at (3000,2000) size 900x1500
    void id=v2 at (3000,3500) size 900x1500`;
    expect(inSlab(built(house(RUNS.up.at, halves)))).toEqual([]);
  });

  it("a wider opening leaves the railing where it was, centred on the stringers and on the flight's ends", () => {
    const wide = built(house(RUNS.up.at, "void id=v at (2900,1900) size 1100x3200"));
    const alone = sceneOf(house(RUNS.up.at, "void id=v at (2900,1900) size 1100x3200"));
    const s = alone.levels[0]?.stairs[0];
    const none = s && stairDetail(s, 5 * MM, 2_800 * MM, () => false);
    expect(railsOf(wide)[0]?.shells).toEqual(none?.rails);
  });

  it("an opening smaller than the stair changes nothing: its treads pass through the slab too", () => {
    const m = built(house(RUNS.up.at, ""));
    const s = sceneOf(house(RUNS.up.at, "")).levels[0]?.stairs[0];
    expect(railsOf(m)[0]?.shells).toEqual((s && stairDetail(s, 5 * MM, 2_800 * MM, () => false))?.rails);
    expect(inSlab(m).length).toBeGreaterThan(0);
  });
});

describe("the slab as the railing reads it", () => {
  const free = () => true;
  const hole = { ...rect(0, 0, 100, 100), holes: [rect(40, 40, 60, 60).outer] };
  it("touching is not standing in it", () => {
    const s = slabOver([hole], 0, 10, free);
    expect(s.covers([40, 40, 60, 60])).toBe(false);
    expect(s.covers([39, 40, 60, 60])).toBe(true);
    expect(s.covers([45, 45, 50, 50])).toBe(false);
    expect(s.covers([100, 0, 120, 100])).toBe(false);
    expect(s.covers([10, 10, 20, 20])).toBe(true);
    expect(s.covers([-50, -50, 150, 150])).toBe(true);
  });
  it("a sloping edge counts from where it enters", () => {
    const tri: Pt[] = [
      [0, 0],
      [100, 0],
      [0, 100],
    ];
    const s = slabOver([{ outer: tri }], 0, 10, free);
    expect(s.covers([50, 50, 60, 60])).toBe(false);
    expect(s.covers([49, 49, 60, 60])).toBe(true);
  });
  it("nothing is read that is not paid for, and then nothing is covered", () => {
    const s = slabOver([hole], 0, 10, () => false);
    expect(s.covers([10, 10, 20, 20])).toBe(false);
  });
});
