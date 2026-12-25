/**
 * The plan's `site { terrain }` in the 3D preview (card RM9.428, issue #2071;
 * `docs/plans/product-roadmap/design/outdoor-ground-3d.md`). The reporter's house on a slope, and one house on
 * other grounds. The ground is read back from the mesh point by point and held against the author's triangles,
 * which the test reads on its own.
 */
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import {
  adaptPlan,
  boxOfNodes,
  buildMesh,
  drawView,
  FENCE_PROFILES,
  type FenceProfile,
  fencePieces,
  type Mesh3D,
  meshWarnings,
  type MeshNode,
  type Pt,
  type Scene3D,
  SIDES,
  validateScene3D,
} from "../src/index.js";
import type { Fence, Level } from "../src/scene3d/types.js";
import { edgesOn, storeyGround } from "../src/mesh/site-ground.js";
import { main } from "../src/cli/run.js";
import { SlabCuts } from "../src/mesh/slab-cuts.js";
import { drape, fenceReads, layTerrain, TerrainField } from "../src/mesh/terrain.js";
import { checkGlb, checkShells, openEdges, replayPayload, signedVolume, writeGlb } from "../src/node.js";
import { MAX_TERRAIN_LOOKS } from "../src/scene3d/terrain.js";
import { REPO } from "./corpus.js";

type P3 = [number, number, number];
type Tri = [P3, P3, P3];
type Map2 = (x: number, y: number) => [number, number];

const SLOPE = readFileSync(join(REPO, "packages/archlang-3d/test/fixtures/terrain/slope.arch"), "utf8");
const SURVEY = readFileSync(join(REPO, "test/terrain-fixtures/slope-1106.arch"), "utf8");
/** Half a millimetre a step, as the surfaces over one another are drawn, and the rounding to a micrometre. */
const STEP = 500;

function built(source: string): { scene: Scene3D; mesh: Mesh3D; warnings: string[] } {
  const r = adaptPlan(source);
  if (!r.ok) throw new Error(r.refusal.message);
  expect(validateScene3D(r.scene)).toEqual([]);
  const mesh = buildMesh(r.scene);
  for (const n of mesh.nodes)
    for (const s of n.shells) {
      expect(openEdges(s), n.key).toBe(0);
      expect(signedVolume(s), n.key).toBeGreaterThan(0);
    }
  return { scene: r.scene, mesh, warnings: r.warnings.map((w) => w.code) };
}

const node = (mesh: Mesh3D, key: string): MeshNode => {
  const n = mesh.nodes.find((o) => o.key === key);
  if (!n) throw new Error(`no ${key} in ${mesh.nodes.map((o) => o.key).join(" ")}`);
  return n;
};
const rows = (mesh: Mesh3D, rule: string) => mesh.assumptions.filter((a) => a.rule === rule);
const ys = (n: MeshNode): number[] => n.shells.flatMap((s) => s.positions.filter((_, k) => k % 3 === 1));

/** The heights at which the plan point (µm) meets an upward face of `n`. */
function tops(n: MeshNode, [x, y]: Pt): number[] {
  const out: number[] = [];
  for (const { positions: p, indices } of n.shells)
    for (let i = 0; i < indices.length; i += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => {
        const v = 3 * (indices[i + k] as number);
        return [p[v], p[v + 2], p[v + 1]] as P3;
      }) as Tri;
      const z = planeAt([a, b, c], x, y);
      const up = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
      // To a thousandth of a micrometre: the barycentric sum is not exact.
      if (z !== undefined && up < 0) out.push(Math.round(z * 1000) / 1000);
    }
  return out;
}

/** The height of the triangle's plane at (x, y), `undefined` outside it: barycentric, not the source's formula. */
function planeAt([a, b, c]: Tri, x: number, y: number): number | undefined {
  const den = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1]);
  if (den === 0) return undefined;
  const u = ((b[1] - c[1]) * (x - c[0]) + (c[0] - b[0]) * (y - c[1])) / den;
  const v = ((c[1] - a[1]) * (x - c[0]) + (a[0] - c[0]) * (y - c[1])) / den;
  const w = 1 - u - v;
  return Math.min(u, v, w) < 0 ? undefined : u * a[2] + v * b[2] + w * c[2];
}

/** The top of a surface that stays at the floor, over the building: no ground, µm. */
const FLOOR = [0, STEP, 2 * STEP];

/** Every ground the mesh has at a plan point in mm: the outdoor nodes' tops, µm. */
const groundAt = (mesh: Mesh3D, [x, y]: Pt): number[] =>
  mesh.nodes.filter((n) => n.kind === "outdoor").flatMap((n) => tops(n, [x * 1000, y * 1000]));

const box = (x: number, y: number, w: number, h: number): Array<[number, number]> => [
  [x, y],
  [x + w, y],
  [x + w, y + h],
  [x, y + h],
];
const same: Map2 = (x, y) => [x, y];

/** A sheet over `x0…x1` by `y0…y1` in `nx` by `ny` squares of two triangles, its heights `z(x, y)`. */
function sheet(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  nx: number,
  ny: number,
  z: (x: number, y: number) => number,
) {
  const at = (i: number, j: number): P3 => {
    const [x, y] = [Math.round(x0 + ((x1 - x0) * i) / nx), Math.round(y0 + ((y1 - y0) * j) / ny)];
    return [x, y, Math.round(z(x, y))];
  };
  const out: Tri[] = [];
  for (let i = 0; i < nx; i++)
    for (let j = 0; j < ny; j++)
      out.push([at(i, j), at(i + 1, j), at(i + 1, j + 1)], [at(i, j), at(i + 1, j + 1), at(i, j + 1)]);
  return out;
}

interface House {
  tris?: Tri[];
  site?: string;
  outer?: Array<[number, number]>;
  inside?: string;
  map?: Map2;
}
/** One storey, 6 m square on its centrelines unless `outer`, walls 300, with what `inside` adds. */
const house = ({ tris = [], site = "", outer = box(0, 0, 6000, 6000), inside = "", map = same }: House): string => {
  const poly = (ps: Array<[number, number]>) => ps.map(([x, y]) => `(${map(x, y).join(",")})`).join(" ");
  const corners = (t: Tri) => t.map(([x, y, z]) => `(${map(x, y).join(",")},${z})`).join(" ");
  const ground = tris.length ? `terrain { ${tris.map((t) => `tri ${corners(t)}`).join("\n")} }` : "";
  return `plan "On terrain" {
  units mm
  wall id=w exterior thickness 300 { ${poly(outer)} close }
  room id=r polygon ${poly(outer)} label "Room"
  ${inside.replace(/\{\{(.*?)\}\}/g, (_, ps: string) => poly(JSON.parse(`[${ps}]`)))}
  ${site || tris.length ? `site { ${site} ${ground} }` : ""}
}`;
};

/**
 * Every point of a grid over the triangles, off their edges: outside `open` there is ground at the author's height
 * (one, or one a step over another where surfaces overlap), and inside `open` none, only what of a surface stays at the floor there.
 */
function holds(mesh: Mesh3D, tris: Tri[], map: Map2, open: (x: number, y: number) => boolean, zero = 0): number {
  let read = 0;
  const all = tris.flat();
  const [x0, x1] = [Math.min(...all.map((p) => p[0])), Math.max(...all.map((p) => p[0]))];
  const [y0, y1] = [Math.min(...all.map((p) => p[1])), Math.max(...all.map((p) => p[1]))];
  for (let x = x0 + 137; x < x1; x += 611)
    for (let y = y0 + 211; y < y1; y += 587) {
      const z = tris.map((t) => planeAt(t, x, y)).find((h) => h !== undefined);
      if (z === undefined) continue;
      const found = groundAt(mesh, map(x, y));
      const said = `(${x},${y})`;
      if (open(x, y))
        expect(
          found.filter((h) => !FLOOR.includes(Math.round(h))),
          said,
        ).toEqual([]);
      else {
        expect(found.length, said).toBeGreaterThan(0);
        for (const h of found) {
          expect(h, said).toBeGreaterThan((z + zero) * 1000 - 5);
          expect(h, said).toBeLessThan((z + zero) * 1000 + 3 * STEP + 5);
        }
      }
      read++;
    }
  expect(read).toBeGreaterThan(100);
  return read;
}
const inBox = (x0: number, y0: number, x1: number, y1: number) => (x: number, y: number) =>
  x > x0 && x < x1 && y > y0 && y < y1;

describe("the reporter's house on a slope", () => {
  const { scene, mesh, warnings } = built(SLOPE);
  const zero = 2300;
  const tris = [...SLOPE.matchAll(/tri \((.*?)\) \((.*?)\) \((.*?)\)/g)].map(
    (m) => m.slice(1, 4).map((p) => (p as string).split(",").map(Number)) as Tri,
  );

  it("keeps the triangles as written, on the levels' z", () => {
    expect(tris).toHaveLength(6);
    expect(scene.meta.terrain?.triangles).toEqual(
      tris.map((t) => t.map(([x, y, z]) => [x * 1000, y * 1000, (z + zero) * 1000])),
    );
    expect(scene.meta.terrain?.levels).toEqual([0, 1]);
    expect(warnings).toEqual([]);
  });

  it("has one ground everywhere outside the outer face, at the author's height, and none in the house", () => {
    holds(mesh, tris, same, inBox(-150, -150, 9150, 9150), zero);
    // The hole's edge is the wall's outer face, to a tenth of a millimetre on either side.
    for (const s of [500, 4500, 8900])
      for (const [inside, outside] of [
        [
          [-149.9, s],
          [-150.1, s],
        ],
        [
          [9149.9, s],
          [9150.1, s],
        ],
        [
          [s, -149.9],
          [s, -150.1],
        ],
        [
          [s, 9149.9],
          [s, 9150.1],
        ],
      ] as Array<[Pt, Pt]>) {
        expect(groundAt(mesh, inside), String(inside)).toEqual([]);
        expect(groundAt(mesh, outside), String(outside)).toHaveLength(1);
      }
  });

  it("leaves the cellar door clear: the yard before it is at the cellar's floor", () => {
    for (const x of [3400, 4500, 5600]) expect(groundAt(mesh, [x, -200])).toEqual([0]);
  });

  it("bends the drive at the folds and nowhere else", () => {
    const drive = node(mesh, "L1/outdoor:drive");
    expect(drive.shells).toHaveLength(1);
    // The folds at y = 0 and y = 9000, and where the drive crosses the diagonal of a square.
    for (const [y, z] of [
      [-2500, -2300],
      [0, -2300],
      [4500, -1250],
      [9000, -200],
      [10499, -166.7],
    ] as const) {
      const [h] = tops(drive, [10_000_000, y * 1000]);
      expect(Math.abs((h as number) / 1000 - (z + zero)), String(y)).toBeLessThan(0.1);
    }
    expect(rows(mesh, "outdoor-on-ground").find((r) => r.id === "drive")?.value).toMatchObject({ top: { low: 0 } });
  });

  it("stands the fence along the slope, each post on the ground, the rails between the folds", () => {
    const fence = node(mesh, "L1/fence:along");
    for (const s of fence.shells) {
      const plan = s.positions.filter((_, k) => k % 3 === 2);
      const [y0, y1] = [Math.min(...plan) / 1000, Math.max(...plan) / 1000];
      const low = Math.min(...s.positions.filter((_, k) => k % 3 === 1)) / 1000;
      const at = (y: number) => (y <= 0 ? 0 : y <= 9000 ? (y * 2100) / 9000 : 2100 + ((y - 9000) * 100) / 4500);
      const over = low - at(y0);
      if (y1 - y0 < 200) expect(Math.abs(over), `upright at ${y0}`).toBeLessThan(1);
      // A rail keeps its height over the ground at both ends.
      else {
        const far = Math.min(
          ...s.positions.filter((_, k) => k % 3 === 1 && Math.abs((s.positions[k + 1] as number) / 1000 - y1) < 1),
        );
        expect(Math.abs(far / 1000 - at(y1) - over), `rail ${y0} to ${y1}`).toBeLessThan(1);
      }
    }
  });

  it("draws no flat plane in the viewer, and no bare ground where surfaces cover all of it", () => {
    expect(replayPayload(mesh, { title: "t", svg: '<svg viewBox="0 0 1 1"></svg>' }).ground).toBeUndefined();
    expect(mesh.nodes.some((n) => n.extras.surface === "terrain")).toBe(false);
  });

  it("moves nothing in an elevation, whose ground line stays level and whose note stays true", () => {
    const flat = SLOPE.replace(/ {2}site \{[\s\S]*\n {2}\}\n/, "");
    expect(flat).not.toContain("terrain");
    for (const side of SIDES) {
      const [a, b] = [SLOPE, flat].map((s) => drawView(s, { kind: "elevation", side }));
      if (!a?.ok || !b?.ok) {
        expect([side, a?.ok, b?.ok]).toEqual([side, false, false]);
        continue;
      }
      const paths = (svg: string) => svg.match(/<(path|line|polygon|polyline|rect)[^>]*>/g);
      expect(paths(a.svg)?.length, side).toBeGreaterThan(5);
      expect(paths(a.svg), side).toEqual(paths(b.svg));
      expect(a.svg, side).toContain("Not drawn: the terrain.");
    }
  }, 60_000);
});

describe("a wall dormer on the house on the slope", () => {
  const ROOF = "roof overhang 500 ridge x pitch 35 eaves 2750";
  const DORMER = " dormer up 1500 7500 eaves 3600 pitch 10";
  const both = SLOPE.replace(ROOF, ROOF + DORMER);
  const flat = both.replace(/\n {2}site \{[\s\S]*\n {2}\}\n/, "\n");

  it("builds both, every shell closed", async () => {
    expect(flat).not.toContain("terrain");
    const { scene, mesh, warnings } = built(both);
    expect([warnings, meshWarnings(mesh)]).toEqual([[], []]);
    expect(checkShells(mesh)).toMatchObject({ ok: true });
    expect((await checkGlb(await writeGlb(mesh), mesh)).filter((c) => !c.ok)).toEqual([]);

    // The surfaces over the whole terrain lie at the author's heights, and there is no ground in the house.
    const tris = [...both.matchAll(/tri \((.*?)\) \((.*?)\) \((.*?)\)/g)].map(
      (m) => m.slice(1, 4).map((p) => (p as string).split(",").map(Number)) as Tri,
    );
    expect(tris).toHaveLength(6);
    holds(mesh, tris, same, inBox(-150, -150, 9150, 9150), 2300);
    expect(rows(mesh, "terrain-as-written")).toHaveLength(1);

    // The dormer: its plane and its two sides.
    const roof = scene.levels.flatMap((l) => l.roofs)[0];
    expect(roof?.planes?.filter((p) => p.dormer)).toHaveLength(1);
    expect(rows(mesh, "roof-dormer-from-planes")).toHaveLength(1);
    expect(rows(mesh, "roof-dormer-not-drawn")).toEqual([]);
    expect(node(mesh, `L1/roof:${roof?.id}:cheek`).shells.length).toBeGreaterThan(0);
  });

  it("changes neither by the other", () => {
    const { mesh } = built(both);
    const [plain, level] = [built(SLOPE).mesh, built(flat).mesh];
    const of = (m: Mesh3D, kinds: string[]) => m.nodes.filter((n) => kinds.includes(n.kind));
    const site = ["outdoor", "fence"];
    expect(of(mesh, site).map((n) => n.key)).toContain("L1/outdoor:drive");
    expect(of(mesh, site)).toEqual(of(plain, site));
    const house = ["roof", "wall", "window", "slab"];
    expect(of(mesh, house).length).toBeGreaterThan(8);
    expect(of(mesh, house)).toEqual(of(level, house));
    // And the dormer is no part of the plan without it.
    expect(of(mesh, house)).not.toEqual(of(plain, house));
  });
});

describe("the surveyed ground of 271 triangles", () => {
  it("is one closed sheet with one ground a point", () => {
    const { mesh } = built(SURVEY);
    const tris = [...SURVEY.matchAll(/tri \((.*?)\) \((.*?)\) \((.*?)\)/g)].map(
      (m) => m.slice(1, 4).map((p) => (p as string).split(",").map(Number)) as Tri,
    );
    expect(tris).toHaveLength(271);
    expect(node(mesh, "L1/outdoor:terrain:ground").shells).toHaveLength(1);
    holds(mesh, tris, same, inBox(31850, 1850, 38150, 8150));
  });
});

const wavy = (x: number, y: number): number => 120 * Math.sin(x / 2300) + 90 * Math.cos(y / 1700) + 20;
const turned: Map2 = (x, y) => [-y, x];
const mirrored: Map2 = (x, y) => [-x, y];

describe("other grounds", () => {
  it.each([
    ["as written", same],
    ["turned a quarter", turned],
    ["mirrored", mirrored],
  ] as const)("lays a yard with a house in it over many folds, %s", (_, map) => {
    const tris = sheet(-9000, -9000, 15000, 15000, 7, 9, wavy);
    // The yard runs under the house (its hole is the wall's outer face); the lawn beside it overlaps it.
    const inside =
      "outdoor paving id=yard polygon {{[-3000,-3000],[11000,-3000],[11000,9000],[-3000,9000]}}\n" +
      "outdoor lawn id=lawn polygon {{[8000,-1000],[13000,-1000],[13000,7000],[8000,7000]}}";
    const { mesh } = built(house({ tris, inside, map }));
    holds(mesh, tris, map, inBox(-150, -150, 6150, 6150));
    expect(node(mesh, "L1/outdoor:yard").shells.length).toBeGreaterThan(1);
  });

  it("is a flat ground when the triangles are level", () => {
    const tris = sheet(-9000, -9000, 15000, 15000, 2, 2, () => -300);
    const inside = "outdoor lawn id=lawn polygon {{[7000,0],[9000,0],[9000,5000],[7000,5000]}}";
    const { mesh } = built(house({ tris, inside }));
    const flat = built(house({ site: "ground -300", inside })).mesh;
    const span = (m: Mesh3D) =>
      ys(node(m, "L1/outdoor:lawn")).reduce(
        ([a, b], y) => [Math.min(a as number, y), Math.max(b as number, y)],
        [Infinity, -Infinity],
      );
    expect(span(mesh)).toEqual(span(flat));
    // The slab is 200 thick and stands clear of a ground 300 down, which runs on under it.
    holds(mesh, tris, same, () => false);
    // From the slab's underside, 200 down, to the ground.
    for (const m of [mesh, flat]) expect(rows(m, "slab-over-ground-gap").map((r) => r.value)).toEqual([100]);
  });

  it("follows a bank so steep that its face is nearly upright", () => {
    const step = (x: number): number => (x <= 9000 ? 0 : 3000);
    const tris: Tri[] = [
      ...sheet(-3000, -3000, 9000, 9000, 1, 1, step),
      ...sheet(9000, -3000, 9010, 9000, 1, 1, (x) => (x > 9000 ? 3000 : 0)),
      ...sheet(9010, -3000, 15000, 9000, 1, 1, step),
    ];
    const inside = "outdoor lawn id=lawn polygon {{[7000,1000],[12000,1000],[12000,5000],[7000,5000]}}";
    const { mesh } = built(house({ tris, inside }));
    const lawn = node(mesh, "L1/outdoor:lawn");
    expect(lawn.shells).toHaveLength(1);
    expect(tops(lawn, [8_030_000, 2_870_000])).toEqual([0]);
    expect(tops(lawn, [9_005_000, 2_870_000])[0]).toBeCloseTo(1_500_000, -1);
    expect(tops(lawn, [11_030_000, 2_870_000]).map(Math.round)).toEqual([3_000_000]);
  });

  it("opens only where the ground reaches the slab, and runs on under the rest of the house", () => {
    // From 1 m under the floor at x = 0 to 1 m over it at x = 6000: it meets the slab's underside at x = 2400.
    const tris = sheet(-6000, -6000, 12000, 12000, 1, 1, (x) => (x - 3000) / 3);
    const { mesh } = built(house({ tris }));
    holds(mesh, tris, same, inBox(2400, -150, 6150, 6150));
  });

  it("cuts a surface with a hole of its own, and a house with a re-entrant corner", () => {
    const tris = sheet(-9000, -9000, 15000, 15000, 5, 6, wavy);
    const outer: Array<[number, number]> = [
      [0, 0],
      [6000, 0],
      [6000, 3000],
      [3000, 3000],
      [3000, 6000],
      [0, 6000],
    ];
    const { mesh } = built(
      house({
        tris,
        outer,
        inside: "outdoor lawn id=all polygon {{[-4000,-4000],[10000,-4000],[10000,10000],[-4000,10000]}}",
      }),
    );
    const l = (x: number, y: number) => inBox(-150, -150, 6150, 3150)(x, y) || inBox(-150, -150, 3150, 6150)(x, y);
    holds(mesh, tris, same, l);
    expect(tops(node(mesh, "L1/outdoor:all"), [4_500_000, 4_500_000])).toHaveLength(1);
  });

  it("keeps a balcony and a deck at the floor and opens the ground round a deck it is over", () => {
    const tris = sheet(-9000, -9000, 15000, 15000, 3, 3, (x) => (x > 6000 ? 200 : 0));
    const inside =
      "outdoor deck id=dk polygon {{[8000,1000],[10000,1000],[10000,3000],[8000,3000]}}\n" +
      "outdoor balcony id=bal at (1000,-1350) size 3000x1200";
    const { mesh } = built(house({ tris, inside }));
    expect(tops(node(mesh, "L1/outdoor:dk"), [9_030_000, 1_870_000])).toEqual([0]);
    expect(Math.max(...ys(node(mesh, "L1/outdoor:bal")))).toBeLessThanOrEqual(0);
    expect(tops(node(mesh, "L1/outdoor:terrain:ground"), [9_030_000, 1_870_000])).toEqual([]);
  });
});

describe("outside the triangles", () => {
  const tris = sheet(-3000, -3000, 9000, 9000, 1, 1, () => -500);
  const inside =
    "outdoor lawn id=lawn polygon {{[7000,1000],[12000,1000],[12000,5000],[7000,5000]}}\n" +
    "outdoor lawn id=far polygon {{[12500,1000],[13000,1000],[13000,5000],[12500,5000]}}\n" +
    "fence id=f picket { {{[7000,6000],[12000,6000]}} }\n" +
    "column id=c at (11000,6500) size 200x200\n" +
    "column id=on at (8000,8000) size 200x200";
  const about = (mesh: Mesh3D) =>
    rows(mesh, "outside-terrain").map((r) => [r.kind, r.id, (r.value as { height: number }).height]);

  it("is at the floor with a row an element, where the plan writes no ground", () => {
    const { mesh } = built(house({ tris, inside }));
    const lawn = node(mesh, "L1/outdoor:lawn");
    expect(tops(lawn, [8_030_000, 2_870_000])).toEqual([-500_000]);
    const off = tops(lawn, [10_030_000, 2_870_000]);
    expect(off).toHaveLength(1);
    expect(off[0]).toBeGreaterThanOrEqual(0);
    expect(tops(lawn, [8_999_000, 2_870_000])).toEqual([-500_000]);
    // Past the triangles is not over the building.
    const said = rows(mesh, "outdoor-on-ground").find((r) => r.id === "lawn")?.value;
    expect(said).toEqual({ top: -500, past_the_terrain: 0 });
    expect(about(mesh)).toEqual(
      expect.arrayContaining([
        ["outdoor", "lawn", 0],
        ["outdoor", "far", 0],
        ["fence", "f", 0],
        ["column", "c", 0],
      ]),
    );
    expect(about(mesh)).toHaveLength(4);
    expect(Math.min(...ys(node(mesh, "L1/column:on")))).toBe(-500_000);
    expect(Math.min(...ys(node(mesh, "L1/column:c")))).toBeGreaterThanOrEqual(0);
  });

  it("is at the plan's `ground` where it writes one, and the viewer's plane is open over the triangles", () => {
    const { mesh } = built(house({ tris, inside, site: "ground -200" }));
    const lawn = node(mesh, "L1/outdoor:lawn");
    expect(tops(lawn, [8_030_000, 2_870_000])).toEqual([-500_000]);
    expect(tops(lawn, [10_030_000, 2_870_000])).toEqual([-200_000]);
    expect(about(mesh).map((r) => r[2])).toEqual([-200, -200, -200, -200]);
    const area = mesh.ground?.area as { positions: number[]; indices: number[] };
    const plane = { shells: [area] } as unknown as MeshNode;
    const covered = (p: Pt) =>
      tops(plane, p).length +
      tops({ shells: [{ ...area, indices: [...area.indices].reverse() }] } as unknown as MeshNode, p).length;
    expect(covered([8_000_000, 8_500_000])).toBe(0);
    expect(covered([10_000_000, 8_500_000])).toBe(1);
  });
});

describe("what stands on it", () => {
  it("takes furniture and posts to the ground under them, a post by its lowest corner", () => {
    const tris = sheet(-3000, -3000, 15000, 9000, 1, 1, (x) => -(x + 3000) / 10);
    const { mesh } = built(
      house({
        tris,
        inside: "column id=c at (10000,3000) size 400x400\nfurniture bench id=b at (11000,5000) size 1200x400",
      }),
    );
    expect(Math.min(...ys(node(mesh, "L1/column:c")))).toBe(-1_340_000);
    const bench = mesh.nodes.filter((n) => n.kind === "furniture").flatMap(ys);
    // Furniture stands a floor finish (5 mm) up, outdoors too.
    expect(Math.min(...bench) / 1000).toBeCloseTo(-1455, 0);
  });

  it("does not let the hill decide the camera", () => {
    const wide = (r: number) => {
      const { mesh } = built(house({ tris: sheet(-r, -r, r, r, 1, 1, () => 0) }));
      return boxOfNodes(replayPayload(mesh, { title: "t", svg: '<svg viewBox="0 0 1 1"></svg>' }).nodes, { settle: 1 });
    };
    expect(wide(200_000)).toEqual(wide(10_000));
  });

  it("names the bare ground apart from a surface the plan calls terrain", () => {
    const tris = sheet(-3000, -3000, 15000, 9000, 1, 1, () => -300);
    const { mesh } = built(
      house({ tris, inside: "outdoor lawn id=terrain polygon {{[7000,0],[9000,0],[9000,5000],[7000,5000]}}" }),
    );
    expect(
      mesh.nodes
        .filter((n) => n.kind === "outdoor")
        .map((n) => n.id)
        .sort(),
    ).toEqual(["terrain", "terrain_"]);
  });
});

describe("openings that touch in a point", () => {
  // Level ground 100 under the floor; every height is -100 mm.
  const big: Tri[] = [
    [
      [-20000, -10000, -100],
      [30000, -10000, -100],
      [5000, 40000, -100],
    ],
  ];
  const two = sheet(-9000, -9000, 12300 + 9000, 12300 + 9000, 1, 1, () => -100).map(
    // The diagonal from lower left to upper right goes through the house's corner at (6150, 6150).
    (t) => t.map(([x, y, z]) => [x === 21300 ? 21150 : x, y === 21300 ? 21150 : y, z]) as Tri,
  );
  const pavers = (...at: Array<[number, number]>) =>
    at
      .map(([x, y], k) => `outdoor paving id=p${k} polygon {{${JSON.stringify(box(x, y, 1000, 1000)).slice(1, -1)}}}`)
      .join("\n");

  it.each([
    ["a path at the house's corner", big, pavers([6150, 6150])],
    ["two pavers corner to corner", big, pavers([8000, 0], [9000, 1000])],
    ["a house's corner on a triangle's edge", two, pavers([9000, 0])],
    ["a ring of pavers", big, pavers([9000, 0], [10000, 1000], [9000, 2000], [8000, 1000])],
  ])("%s", (_, tris, inside) => {
    // The slab stands on the ground, so the ground is open under all of it.
    for (const map of [same, turned, mirrored]) {
      const { mesh } = built(house({ tris, inside, map }));
      expect(rows(mesh, "terrain-cut-unresolved")).toEqual([]);
      expect(meshWarnings(mesh)).toEqual([]);
      const ground = node(mesh, "L1/outdoor:terrain:ground");
      // The ring closes one square metre off from the rest.
      expect(ground.shells.length).toBe(_ === "a ring of pavers" ? 2 : 1);
      holds(mesh, tris, map, inBox(-150, -150, 6150, 6150));
    }
  });

  it("cuts any set of pavers on a grid whole, whatever corners meet", () => {
    let seed = 7;
    const next = () => {
      seed = (seed * 48271) % 2147483647;
      return seed / 2147483647;
    };
    for (let k = 0; k < 40; k++) {
      const at: Array<[number, number]> = [];
      for (let i = 0; i < 5; i++) for (let j = 0; j < 5; j++) if (next() < 0.45) at.push([8000 + i * 1000, j * 1000]);
      const tris = sheet(-3000, -3000, 15000, 9000, 6, 4, () => -100);
      const { mesh } = built(house({ tris, inside: pavers(...at) }));
      expect(meshWarnings(mesh)).toEqual([]);
      for (let i = 0; i < 5; i++)
        for (let j = 0; j < 5; j++)
          expect(groundAt(mesh, [8000 + i * 1000 + 413, j * 1000 + 287]), `${k}: ${i},${j}`).toEqual([-100_000]);
    }
  }, 60_000);
});

describe("a surface over what is dug into the slope", () => {
  const tris = sheet(-9000, -9000, 15000, 15000, 3, 3, (x) => (x > 6000 ? 200 : 0));

  it("is open over a deck the slope rises above, as the bare ground is", () => {
    const inside =
      "outdoor lawn id=lot polygon {{[-4000,-4000],[12000,-4000],[12000,10000],[-4000,10000]}}\n" +
      "outdoor deck id=dk polygon {{[8000,1000],[10000,1000],[10000,3000],[8000,3000]}}";
    for (const map of [same, turned, mirrored]) {
      const { mesh } = built(house({ tris, inside, map }));
      const lot = node(mesh, "L1/outdoor:lot");
      const um = (x: number, y: number) => map(x, y).map((v) => v * 1000) as Pt;
      expect(tops(lot, um(9030, 1870))).toEqual([]);
      // The deck alone, at its floor, a step or two up over the lawn it is drawn on.
      const there = groundAt(mesh, map(9030, 1870));
      expect(there).toHaveLength(1);
      expect(FLOOR).toContain(there[0]);
      // Up to the deck's edge and no further.
      expect(tops(lot, um(7999, 1870))).toHaveLength(1);
      expect(tops(lot, um(8001, 1870))).toEqual([]);
    }
  });

  describe("a pond and a deck", () => {
    const deck = "outdoor deck id=dk polygon {{[8000,0],[13000,0],[13000,5000],[8000,5000]}}";
    const pond = (x: number) =>
      `outdoor water id=pond polygon {{[${x},1000],[${x + 2000},1000],[${x + 2000},3000],[${x},3000]}}`;
    const at = (mesh: Mesh3D, id: string, p: [number, number]) =>
      tops(node(mesh, `L1/outdoor:${id}`), p.map((v) => v * 1000) as Pt);
    const said = (mesh: Mesh3D) =>
      mesh.assumptions.filter((a) => a.id === "pond" && a.field === "top_mm(L1)").map((a) => [a.rule, a.value]);

    // The ground at the floor, over it, and under it.
    for (const h of [0, 300, -300]) {
      const level = sheet(-9000, -9000, 24000, 15000, 1, 1, () => h);
      const mesh = (...inside: string[]) => built(house({ tris: level, inside: inside.join("\n") })).mesh;

      it(`keeps the pond on the deck it is written after, with the ground at ${h}`, () => {
        const m = mesh(deck, pond(9000));
        expect(at(m, "pond", [10_030, 1870])).toEqual([500]);
        expect(at(m, "dk", [10_030, 1870])).toEqual([0]);
        expect(said(m)).toEqual([]);
        expect(rows(m, "outdoor-overlap-lift").map((a) => [a.id, a.value])).toEqual([["pond", 0.5]]);
      });

      it(`keeps both halves of one that is half on it, with the ground at ${h}`, () => {
        const m = mesh(deck, pond(12_000));
        expect(at(m, "pond", [12_430, 1870])).toEqual([500]);
        expect(at(m, "pond", [13_430, 1870])).toEqual([h * 1000]);
        expect(said(m)).toEqual([["outdoor-on-ground", { top: h, over_a_deck: 0.5 }]]);
      });

      it(`builds or names one written before the deck, with the ground at ${h}`, () => {
        const m = mesh(pond(9000), deck);
        expect(at(m, "dk", [10_030, 1870])).toEqual([500]);
        expect(at(m, "pond", [10_030, 1870])).toEqual([h < 0 ? h * 1000 : 0]);
        expect(said(m)).toEqual([
          h < 0
            ? ["outdoor-on-ground", { top: h }]
            : ["outdoor-ground-cut-unresolved", "whole at the floor: nothing of it is left on the ground"],
        ]);
      });
    }

    const mesh3 = (...inside: string[]) =>
      built(house({ tris: sheet(-9000, -9000, 24000, 15000, 1, 1, () => 300), inside: inside.join("\n") })).mesh;

    it("lays a third surface on both", () => {
      const m = mesh3(
        deck,
        pond(12_000),
        "outdoor paving id=pv polygon {{[12500,1500],[13500,1500],[13500,2500],[12500,2500]}}",
      );
      expect(at(m, "pv", [12_830, 1870])).toEqual([1000]);
      expect(at(m, "pv", [13_230, 1870])).toEqual([300_500]);
    });
  });

  it("says so where a surface could not be opened", () => {
    const { scene } = built(
      house({
        tris,
        inside:
          "outdoor lawn id=lot polygon {{[7000,0],[12000,0],[12000,10000],[7000,10000]}}\n" +
          "outdoor deck id=dk polygon {{[8000,1000],[10000,1000],[10000,3000],[8000,3000]}}",
      }),
    );
    const terrain = scene.meta.terrain as NonNullable<Scene3D["meta"]["terrain"]>;
    const lay = (cuts: SlabCuts) =>
      layTerrain(
        terrain,
        scene.levels,
        () => 0,
        () => undefined,
        cuts,
      );
    let made = 0;
    class Fails extends SlabCuts {
      constructor(private readonly at: number) {
        super();
      }
      private n = 0;
      override cut(...a: Parameters<SlabCuts["cut"]>) {
        made = Math.max(made, ++this.n);
        return this.n === this.at ? null : super.cut(...a);
      }
    }
    lay(new Fails(0));
    // The surfaces are opened last.
    const { ledger } = lay(new Fails(made));
    expect(ledger.filter((a) => a.id === "lot").map((a) => [a.rule, a.value])).toEqual([
      ["outdoor-ground-cut-unresolved", { pieces_not_opened: 1 }],
    ]);
  });

  it("is open over an outside stair that starts in the cellar, and not under one that starts at the ground", () => {
    const stair = "stair id=s at (12650,2000) size 1000x3000 dir up";
    const yard = SLOPE.replace('label "Cellar" uses storage', 'label "Cellar" uses storage\n    ' + stair);
    const { mesh } = built(yard);
    // The slope there is 467 mm over the cellar's floor at y = 2000, and more further up.
    expect(groundAt(mesh, [13_150, 3_300])).toEqual([]);
    const level = house({
      tris: sheet(-3000, -3000, 15000, 9000, 1, 1, () => 0),
      inside:
        "outdoor lawn id=l polygon {{[7000,0],[14000,0],[14000,8000],[7000,8000]}}\n  stair id=s at (9000,2000) size 1000x3000 dir up",
    });
    expect(groundAt(built(level).mesh, [9_500, 3_300]).length).toBe(1);
  });
});

describe("the work", () => {
  /** 4000 cells of 1 m by 10 m along x. */
  const strip = sheet(-2000, -2000, 3_998_000, 8000, 4000, 1, (x) => -100 - ((x / 1000) % 3) * 20);
  const um = (tris: Tri[]) => tris.map((t) => t.map((p) => p.map((v) => v * 1000)) as Tri);
  const bare = { level: 1, elevation: 0, footprint: [], floors: [], outdoor: [] } as unknown as Level;
  const reads = (field: TerrainField, f: Fence, lv: Level = bare) => {
    const under = vi.spyOn(field, "under");
    const along = vi.spyOn(field, "along");
    // The very pieces the mesh stands along the fence.
    const ground = storeyGround(lv, [], undefined, field);
    fencePieces(f, FENCE_PROFILES[f.style] as FenceProfile, 1100, ground);
    return (
      under.mock.calls.reduce((n, [p]) => n + field.deepestIn([p[0], p[1], p[0], p[1]], 0), 0) +
      along.mock.results.reduce((n, r) => n + (r.value as { reads: number }).reads, 0)
    );
  };
  const fence = (points: Array<[number, number]>, style = "picket") =>
    ({ id: "f", style, closed: false, points: points.map(([x, y]) => [x * 1000, y * 1000]) }) as unknown as Fence;

  it("finds the ground in a long strip without reading the strip", () => {
    const field = new TerrainField(um(strip));
    expect(field.listed).toBeLessThanOrEqual(8 * strip.length);
    expect(field.deepest).toBeLessThanOrEqual(12);
    const along = fence(Array.from({ length: 73 }, (_, i) => [-1000 + 55_000 * i, 7000 + (i % 2) * 300]));
    const done = reads(field, along);
    expect(done).toBeGreaterThan(100_000);
    expect(done).toBeLessThan(10_000_000);
  }, 60_000);

  it("charges a fence no less than it reads, along a strip, past it and round a fan of thin triangles", () => {
    const fan = Array.from({ length: 1500 }, (_, k): Tri => {
      const at = (i: number): P3 => [
        Math.round(30000 * Math.cos((i * Math.PI) / 1500)),
        Math.round(30000 * Math.sin((i * Math.PI) / 1500)),
        -i,
      ];
      return [[0, 0, 0], at(k), at(k + 1)];
    });
    for (const [tris, points] of [
      [
        strip,
        [
          [-1000, 7000],
          [54_000, 7300],
          [109_000, 7000],
        ],
      ],
      [
        strip,
        [
          [3_990_000, 1000],
          [4_050_000, 1200],
          [3_990_000, 1400],
        ],
      ],
      [
        strip,
        [
          [5000, -5000],
          [5000, 9000],
        ],
      ],
      [
        fan,
        [
          [-20_000, 1000],
          [20_000, 1100],
        ],
      ],
      [
        fan,
        [
          [-25_000, 0],
          [25_000, 0],
        ],
      ],
    ] as Array<[Tri[], Array<[number, number]>]>)
      for (const style of ["picket", "panel", "post"]) {
        const field = new TerrainField(um(tris));
        expect(field.listed).toBeLessThanOrEqual(8 * tris.length);
        const f = fence(points, style);
        const charged = fenceReads(field, f, []);
        expect(reads(field, f), `${style} ${points[0]}`).toBeLessThanOrEqual(charged);
      }
  }, 30_000);

  it("charges the cuts at the decks and the building a fence passes", () => {
    const field = new TerrainField(
      um([
        [
          [-90_000, -90_000, 0],
          [190_000, -90_000, 0],
          [50_000, 190_000, 0],
        ],
      ]),
    );
    const box = (x: number) =>
      [
        [x, -500],
        [x + 400, -500],
        [x + 400, 500],
        [x, 500],
      ].map((p) => p.map((v) => v * 1000));
    const lv = {
      ...bare,
      footprint: [box(50_000)],
      outdoor: Array.from({ length: 100 }, (_, i) => ({
        id: `d${i}`,
        surface: "deck",
        polygon: { outer: box(i * 450) },
      })),
    } as unknown as Level;
    const f = fence(
      [
        [-1000, 0],
        [54_000, 0],
      ],
      "post",
    );
    const done = reads(field, f, lv);
    expect(done).toBeGreaterThan(fenceReads(field, f, []));
    expect(done).toBeLessThanOrEqual(fenceReads(field, f, edgesOn(lv, [])));
  });
});

describe("limits", () => {
  it("leaves a terrain out whole, with a warning that gives the count, before a cut is made", () => {
    const tris = sheet(-90000, -90000, 90000, 90000, 60, 60, () => -300);
    const lawns = Array.from(
      { length: 10 },
      (_, k) =>
        `outdoor lawn id=l${k} polygon {{[${-80000 + k},8000],[80000,8000],[80000,80000],[${-80000 + k},80000]}}`,
    );
    const inside = lawns.join("\n");
    const r = adaptPlan(house({ tris, inside }));
    if (!r.ok) throw new Error(r.refusal.message);
    expect(r.scene.meta.terrain).toBeUndefined();
    const w = r.warnings.find((x) => x.code === "W3D_TERRAIN_TOO_LARGE");
    expect(w?.message).toContain("7200 triangles");
    expect(w?.message).toContain(String(MAX_TERRAIN_LOOKS));
    // A sheet that draws no terrain misses none.
    const drawn = drawView(house({ tris, inside }), { kind: "elevation", side: "bottom" });
    if (!drawn.ok) throw new Error(drawn.refusal.message);
    expect(drawn.warnings).toEqual([]);
    // Then the surfaces are what they are without one.
    const plain = adaptPlan(house({ inside }));
    if (!plain.ok) throw new Error(plain.refusal.message);
    expect(buildMesh(r.scene).nodes).toEqual(buildMesh(plain.scene).nodes);
  });

  it("builds nothing of a terrain whose cuts cannot be paid, and says so", () => {
    const { scene } = built(SLOPE);
    const spent = new SlabCuts();
    while (spent.charge(1_000_000));
    const laid = layTerrain(
      scene.meta.terrain as NonNullable<Scene3D["meta"]["terrain"]>,
      scene.levels,
      () => 0,
      () => undefined,
      spent,
    );
    expect(laid).not.toHaveProperty("grounds");
    expect(laid.ledger.map((a) => a.rule)).toEqual(["terrain-cut-unresolved"]);
    const [w] = meshWarnings({ assumptions: laid.ledger, nodes: [{ level: 1 }, { level: 0 }] });
    expect(w).toMatchObject({ code: "W3D_TERRAIN_INCOMPLETE", level: 0 });
    expect(w?.message).toContain("not built");
  });

  it("says what is missing of one that is built in part, and not that it is as written", () => {
    const { scene } = built(SURVEY);
    const terrain = scene.meta.terrain as NonNullable<Scene3D["meta"]["terrain"]>;
    class OneFails extends SlabCuts {
      private n = 0;
      override cut(...a: Parameters<SlabCuts["cut"]>) {
        return this.n++ === 0 ? null : super.cut(...a);
      }
    }
    const laid = layTerrain(
      terrain,
      scene.levels,
      () => 0,
      () => undefined,
      new OneFails(),
    );
    expect(laid.ledger.map((a) => a.rule)).toEqual(["terrain-cut-unresolved"]);
    expect(meshWarnings({ assumptions: laid.ledger, nodes: [] })[0]?.message).toContain("1 triangles");
  });

  it("refuses a strict build of a plan whose terrain is not built", async () => {
    // A comb of 150 teeth over 1800 triangles, three times: more than the cuts may take.
    const comb = (k: number) => {
      const teeth = Array.from({ length: 150 }, (_, i) => {
        const x = -15000 + i * 200;
        return [
          [x, 12000 + k],
          [x + 100, 12000 + k],
          [x + 100, 28000 + k],
          [x + 190, 28000 + k],
        ];
      }).flat();
      return `outdoor lawn id=c${k} polygon {{${JSON.stringify([[-15000, 40000], ...teeth, [20000, 40000]]).slice(1, -1)}}}`;
    };
    const dir = mkdtempSync(join(tmpdir(), "archlang-terrain-"));
    const plan = join(dir, "comb.arch");
    writeFileSync(
      plan,
      house({
        tris: sheet(-20000, -20000, 40000, 40000, 30, 30, () => -300),
        inside: [0, 20, 40].map(comb).join("\n"),
      }),
    );
    const said: string[] = [];
    const err = vi.spyOn(process.stderr, "write").mockImplementation((s) => said.push(String(s)) > 0);
    try {
      expect(await main(["build", plan, "--strict", "-o", join(dir, "out.glb")])).toBe(2);
    } finally {
      err.mockRestore();
    }
    expect(said.join("")).toContain("E3D_STRICT W3D_TERRAIN_INCOMPLETE");
    expect(existsSync(join(dir, "out.glb"))).toBe(false);
    rmSync(dir, { recursive: true });
  }, 30_000);
});

describe("a terrain's sheet", () => {
  it("is one shell over a fold and two where pieces meet in a point", () => {
    const t = (...ps: P3[]) => ps as Tri;
    const field = new TerrainField([
      t([0, 0, 0], [1000, 0, 0], [0, 1000, 500]),
      t([1000, 0, 0], [1000, 1000, 0], [0, 1000, 500]),
      t([1000, 1000, 0], [2000, 1000, 0], [1000, 2000, 0]),
    ]);
    const pieces = field.plans.map((outer, tri) => ({ poly: { outer }, tri }));
    const { shells, lost } = drape(field, pieces, 50, 0);
    expect([shells.length, lost]).toEqual([2, 0]);
    for (const s of shells) expect(openEdges(s)).toBe(0);
  });

  it("does not depend on the order or the turn the triangles are written in", () => {
    const tris = sheet(-9000, -9000, 15000, 15000, 4, 4, wavy);
    const inside = "outdoor paving id=yard polygon {{[-3000,-3000],[11000,-3000],[11000,9000],[-3000,9000]}}";
    const other = [...tris].reverse().map(([a, b, c]) => [c, b, a] as Tri);
    const [a, b] = [tris, other].map((t) => built(house({ tris: t, inside })).mesh) as [Mesh3D, Mesh3D];
    for (const [x, y] of box(-2500, -2500, 12500, 10000)) {
      const [p, q] = [groundAt(a, [x, y]), groundAt(b, [x, y])];
      expect(p).toHaveLength(q.length);
      expect(Math.abs((p[0] ?? 0) - (q[0] ?? 0))).toBeLessThanOrEqual(2);
    }
  });
});
