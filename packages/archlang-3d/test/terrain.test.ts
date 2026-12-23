/**
 * The plan's `site { terrain }` in the 3D preview (card RM9.428, issue #2071;
 * `docs/plans/product-roadmap/design/outdoor-ground-3d.md`). The reporter's house on a slope, and one house on
 * other grounds. The ground is read back from the mesh point by point and held against the author's triangles,
 * which the test reads on its own.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  adaptPlan,
  boxOfNodes,
  buildMesh,
  drawView,
  type Mesh3D,
  type MeshNode,
  type Pt,
  type Scene3D,
  SIDES,
  validateScene3D,
} from "../src/index.js";
import { SlabCuts } from "../src/mesh/slab-cuts.js";
import { drape, layTerrain, TerrainField } from "../src/mesh/terrain.js";
import { openEdges, replayPayload, signedVolume } from "../src/node.js";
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
    expect(rows(mesh, "ground-gap-under-slab").length).toBe(rows(flat, "ground-gap-under-slab").length);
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
  });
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
    const shells = drape(field, pieces, 50, 0);
    expect(shells).toHaveLength(2);
    for (const s of shells) expect(s && openEdges(s)).toBe(0);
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
