/**
 * The GLB (card A4), light half: written from the same Mesh3D the viewer reads, its node set is the
 * Mesh3D's and the viewer's (diffed both ways), names and `extras` follow plan §3.6, and the bytes
 * are pinned for laneway-house so CI's Node legs and its Windows leg compare across versions and
 * platforms (V-DET-02's start). glTF-Validator, three-run SHA-256 over the corpus (V-DET-01) and the
 * CLI are the heavy half, `e2e/glb.e2e.ts` under `npm run check:3d`.
 */
import { readFileSync } from "node:fs";
import { compile } from "@chanmeng666/archlang";
import { describe, expect, it } from "vitest";
import { sha256 } from "../../../test/helpers/digest.js";
import {
  adaptPlan,
  buildMesh,
  FINISH_PALETTE,
  type FloorFinish,
  KIND_PALETTE,
  type KindMaterial,
  type MeshNode,
  linearRgb,
  PALETTE,
  slotGroups,
} from "../src/index.js";
import { type Node, WebIO } from "@gltf-transform/core";
import {
  bodyMaterialName,
  checkNaming,
  GLB_GENERATOR,
  glbJson,
  glbLeaks,
  glbNodeName,
  readGlbNodes,
  replayPayload,
  writeGlb,
} from "../src/node.js";
import { LANEWAY_GLB_SHA256, PIN_GENERATOR } from "./pins.js";
import { EXAMPLES_LIST, WORLD } from "./corpus.js";

const meshOf = (name: string) => {
  const src = EXAMPLES_LIST.find(([n]) => n === name)?.[1] ?? "";
  const r = adaptPlan(src, { world: WORLD });
  if (!r.ok) throw new Error(r.refusal.code);
  return { src, mesh: buildMesh(r.scene) };
};

/** `a` less `b`, both ways: empty diffs mean equal sets. */
const diff = (a: Iterable<string>, b: Iterable<string>) => {
  const A = new Set(a);
  const B = new Set(b);
  return { onlyLeft: [...A].filter((x) => !B.has(x)), onlyRight: [...B].filter((x) => !A.has(x)) };
};

describe("GLB from Mesh3D", () => {
  for (const name of ["laneway-house.arch", "two-storey.arch", "hexagon-pavilion.arch", "remodel.arch"]) {
    it(`${name}: the GLB's nodes are the Mesh3D's, and the viewer's are the visible ones`, async () => {
      const { src, mesh } = meshOf(name);
      const glb = await writeGlb(mesh);
      const { levels, nodes } = await readGlbNodes(glb);
      expect(
        diff(
          nodes.map((n) => n.key),
          mesh.nodes.map((n) => n.key),
        ),
      ).toEqual({ onlyLeft: [], onlyRight: [] });
      expect(nodes.length).toBe(mesh.nodes.length); // no duplicates either
      // The viewer draws every node but the hidden ones (the roof, D3); the GLB marks exactly those.
      const viewer = replayPayload(mesh, { title: name, svg: compile(src, { world: WORLD }).svg }).nodes.map(
        (n) => n.key,
      );
      const shown = nodes.filter((n) => n.extras.hidden !== true).map((n) => n.key);
      expect(diff(viewer, shown)).toEqual({ onlyLeft: [], onlyRight: [] });
      expect(levels).toEqual([...new Set(mesh.nodes.map((n) => `level:L${n.level}`))]);
      const naming = checkNaming(nodes, levels, mesh);
      expect(naming.failures).toEqual([]);
    });
  }

  it("names a storey below ground level:L-1 and V-GLTF-02 accepts it", async () => {
    const src = `plan "Keller" {
  units mm
  level -1 "Keller" height 2500 {
    room id=k at (0, 0) size 4000 x 3000 label "Keller"
    walls from rooms exterior 300 partition 100
  }
  level 0 "EG" height 2600 {
    room id=e at (0, 0) size 4000 x 3000 label "EG"
    walls from rooms exterior 300 partition 100
  }
}
`;
    const r = adaptPlan(src, { world: WORLD });
    if (!r.ok) throw new Error(r.refusal.code);
    const mesh = buildMesh(r.scene);
    const { levels, nodes } = await readGlbNodes(await writeGlb(mesh));
    expect(levels).toContain("level:L-1");
    expect(checkNaming(nodes, levels, mesh).failures).toEqual([]);
    for (const lv of [
      "level:Lx",
      "level:L--1",
      "level:L-",
      "level:L-0",
      "level:L-01",
      "level:L01",
      "level:L1e+21",
      "level:L+1",
    ])
      expect(checkNaming(nodes, [lv], mesh).failures).toContain(`group "${lv}" is not level:L<n>`);
    expect(checkNaming(nodes, ["level:L0", "level:L12", "level:L-2"], mesh).failures).toEqual([]);
  });

  it("carries each node's facts in extras.archlang and a fixed generator, no time", async () => {
    const { mesh } = meshOf("laneway-house.arch");
    const glb = await writeGlb(mesh);
    const json = JSON.parse(glbJson(glb)) as {
      asset: { generator: string };
      nodes: Array<{ name: string; extras?: { archlang?: Record<string, unknown> } }>;
    };
    expect(json.asset.generator).toBe(GLB_GENERATOR);
    const door = json.nodes.find((n) => n.name.startsWith("door:"));
    expect(door?.extras?.archlang).toMatchObject({ kind: "door", level: 1, stage: "openings", pose: "closed" });
    expect(door?.extras?.archlang?.host).toBeTypeOf("string");
    const roof = json.nodes.find((n) => n.name.startsWith("roof:"));
    expect(roof?.extras?.archlang?.hidden).toBe(true);
    expect(json.nodes.find((n) => n.name === "level:L1")?.extras?.archlang).toEqual({ kind: "level", level: 1 });
  });

  it("writes a demolished wall (B3a) as its own node under its key, in a translucent material of its own", async () => {
    const { mesh } = meshOf("remodel.arch");
    const json = JSON.parse(glbJson(await writeGlb(mesh))) as {
      nodes: Array<{ name: string; mesh?: number; extras?: { archlang?: Record<string, unknown> } }>;
      meshes: Array<{ primitives: Array<{ material: number }> }>;
      materials: Array<{ name: string; alphaMode?: string }>;
    };
    const ghost = json.nodes.find((n) => n.name === "wall:x_kitchen:demolish");
    expect(ghost?.extras?.archlang).toMatchObject({ kind: "wall", part: "demolish", status: "demolish" });
    const mat = json.materials[json.meshes[ghost?.mesh ?? -1]?.primitives[0]?.material ?? -1];
    expect(mat).toMatchObject({ name: "wall:demolish", alphaMode: "BLEND" });
    const standing = json.nodes.find((n) => n.name === "wall:shell");
    expect(json.materials[json.meshes[standing?.mesh ?? -1]?.primitives[0]?.material ?? -1]?.name).toBe("wall");
  });

  it("writes a T0 piece as ONE node with a primitive per material slot, in the order the viewer draws them", async () => {
    const { src, mesh } = meshOf("laneway-house.arch");
    const json = JSON.parse(glbJson(await writeGlb(mesh))) as {
      nodes: Array<{ name: string; mesh?: number }>;
      meshes: Array<{ primitives: Array<{ material: number }> }>;
      materials: Array<{ name: string; alphaMode?: string; pbrMetallicRoughness?: { baseColorFactor?: number[] } }>;
    };
    const viewer = new Map(
      replayPayload(mesh, { title: "l", svg: compile(src, { world: WORLD }).svg }).nodes.map((n) => [n.key, n]),
    );
    let slotted = 0;
    for (const n of mesh.nodes) {
      const node = json.nodes.filter((x) => x.name === glbNodeName(n));
      expect(node.length, n.key).toBe(1);
      const names = (json.meshes[node[0]?.mesh ?? -1]?.primitives ?? []).map((p) => json.materials[p.material]?.name);
      const groups = slotGroups(n.shells);
      expect(names, n.key).toEqual(groups.map((g) => (g.slot === "body" ? bodyMaterialName(n) : `fixture:${g.slot}`)));
      // The viewer's meshes for the node: the same slots in the same order, or one mesh when unslotted.
      const v = viewer.get(n.key);
      if (n.shells.some((s) => s.slot)) {
        slotted++;
        expect(
          v?.groups?.map((g) => g.slot),
          n.key,
        ).toEqual(groups.map((g) => g.slot));
        expect(
          v?.groups?.reduce((a, g) => a + g.count, 0),
          n.key,
        ).toBe(v?.indices.length);
      } else if (v) expect(v.groups, n.key).toBeUndefined();
    }
    expect(slotted).toBe(15); // RM9.6 CV13 split (PR #996): laneway-house's two new chairs (was 12); CV11-examples: its new counter beside the stove (was 14)
    // Every slot material reads the one palette; glass is translucent.
    for (const m of json.materials.filter((x) => x.name.startsWith("fixture:"))) {
      const p = PALETTE[m.name.slice("fixture:".length) as keyof typeof PALETTE];
      expect(m.pbrMetallicRoughness?.baseColorFactor, m.name).toEqual([...linearRgb(p.srgb), p.alpha]);
      expect(m.alphaMode === "BLEND", m.name).toBe(p.alpha < 1);
    }
    expect(json.materials.some((m) => m.name === "fixture:glass" && m.alphaMode === "BLEND")).toBe(true);
  });

  it("writes the building's materials from the palette the viewer reads: a floor per finish, a window's frame and glass apart (V9)", async () => {
    const { src, mesh } = meshOf("laneway-house.arch");
    const json = JSON.parse(glbJson(await writeGlb(mesh))) as {
      materials: Array<{
        name: string;
        alphaMode?: string;
        pbrMetallicRoughness?: { baseColorFactor?: number[]; metallicFactor?: number; roughnessFactor?: number };
      }>;
    };
    const building = json.materials.filter((m) => !m.name.startsWith("fixture:"));
    // Card RM8.6: a window's reveal, sill and board in their own materials; a door's lining and
    // casing are written in the door's.
    expect(building.map((m) => m.name).sort()).toEqual(
      [
        "door",
        "floor:tile",
        "floor:timber",
        "roof",
        "slab",
        "wall",
        "window:board",
        "window:frame",
        "window:glass",
        "window:reveal",
        "window:sill",
      ].sort(),
    );
    for (const m of building) {
      const p = m.name.startsWith("floor:")
        ? FINISH_PALETTE[m.name.slice("floor:".length) as FloorFinish]
        : KIND_PALETTE[m.name as KindMaterial];
      expect(m.pbrMetallicRoughness?.baseColorFactor, m.name).toEqual([...linearRgb(p.srgb), p.alpha]);
      expect(m.pbrMetallicRoughness?.roughnessFactor ?? 1, m.name).toBe(p.roughness);
      expect(m.alphaMode === "BLEND", m.name).toBe(p.alpha < 1);
    }
    // The viewer draws each floor in the finish the GLB writes it in.
    const viewer = replayPayload(mesh, { title: "l", svg: compile(src, { world: WORLD }).svg }).nodes;
    for (const n of mesh.nodes.filter((x) => x.kind === "floor")) {
      expect(bodyMaterialName(n), n.key).toBe(`floor:${viewer.find((v) => v.key === n.key)?.finish}`);
    }
  });

  it("V-GLTF-02 fails a GLB that lacks a Mesh3D node", async () => {
    const { mesh } = meshOf("laneway-house.arch");
    const { levels, nodes } = await readGlbNodes(await writeGlb(mesh));
    const r = checkNaming(nodes.slice(1), levels, mesh);
    expect(r.ok).toBe(false);
    expect(r.failures.join("\n")).toContain(`Mesh3D node "${nodes[0]?.key}" missing from the GLB`);
  });

  it("V-DET-01/02: three writes, one SHA-256, pinned for laneway-house", async () => {
    const hashes = await Promise.all(
      [0, 1, 2].map(async () =>
        sha256(await writeGlb(meshOf("laneway-house.arch").mesh, { generator: PIN_GENERATOR })),
      ),
    );
    expect(new Set(hashes).size).toBe(1);
    expect(hashes[0]).toBe(LANEWAY_GLB_SHA256);
  });

  it("the default asset.generator names the manifest's version, and an explicit one replaces it", async () => {
    const { version } = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as {
      version: string;
    };
    expect(GLB_GENERATOR).toBe(`archlang-3d ${version}`);
    const { mesh } = meshOf("laneway-house.arch");
    expect(JSON.parse(glbJson(await writeGlb(mesh))).asset.generator).toBe(GLB_GENERATOR);
    expect(JSON.parse(glbJson(await writeGlb(mesh, { generator: "x" }))).asset.generator).toBe("x");
  });

  it("reads a node nested below an element node, so V-GLTF-02 sees it", async () => {
    const { mesh } = meshOf("laneway-house.arch");
    const io = new WebIO();
    const doc = await io.readBinary(await writeGlb(mesh));
    const group = doc.getRoot().listScenes()[0]?.listChildren()[0];
    const first = group?.listChildren()[0];
    if (!group || !first) throw new Error("no element node");
    first.addChild(doc.createNode("stray:x"));
    const { levels, nodes } = await readGlbNodes(await io.writeBinary(doc));
    expect(nodes.map((n) => n.key)).toContain(`${group.getName().slice("level:".length)}/stray:x`);
    expect(checkNaming(nodes, levels, mesh).failures.join("\n")).toContain(
      'GLB node "L1/stray:x" is not a Mesh3D node',
    );
  });
});

describe("the reproducibility leak check (plan §8.5 L7)", () => {
  const json = (asset: Record<string, unknown>, name = "laneway") =>
    JSON.stringify({ asset: { version: "2.0", ...asset }, scenes: [{ name }], nodes: [{ name: "room:r" }] });

  it("accepts a plan whose own name carries a date and time", () => {
    expect(glbLeaks(json({ generator: GLB_GENERATOR }, "Survey 2026-10-28T09:30"))).toEqual([]);
  });

  it("flags a date or time the writer stamped in the asset fields", () => {
    expect(glbLeaks(json({ generator: `${GLB_GENERATOR} 2026-10-28T09:30:00Z` }))).toHaveLength(1);
    expect(glbLeaks(json({ generator: GLB_GENERATOR, copyright: "2026-10-28" }))).toHaveLength(1);
  });

  it("flags an absolute path anywhere", () => {
    expect(glbLeaks(json({ generator: GLB_GENERATOR }, "C:\\Users\\me\\plan"))).toHaveLength(1);
    expect(glbLeaks(json({ generator: GLB_GENERATOR, extras: { src: "/home/me/plan.arch" } }))).toHaveLength(1);
  });

  it("passes the GLBs this package writes", async () => {
    expect(glbLeaks(glbJson(await writeGlb(meshOf("laneway-house.arch").mesh)))).toEqual([]);
  });
});

describe("Float32 face preservation (RM9.644)", () => {
  function readFaces(node: Node, original: MeshNode) {
    expect(node.getMesh()!.listPrimitives()).toHaveLength(1);
    const offset = node.getTranslation();
    const [prim] = node.getMesh()!.listPrimitives();
    const positions = prim!.getAttribute("POSITION")!;
    const normals = prim!.getAttribute("NORMAL")!;
    const indices = prim!.getIndices()!;
    // Compare all indexed corners in draw order, including duplicates at creases.
    const expected = original.shells.flatMap((s) => s.indices.flatMap((i) => s.positions.slice(3 * i, 3 * i + 3)));
    const read = Array.from({ length: indices.getCount() }, (_, i) => {
      const v = indices.getScalar(i);
      return positions.getElement(v, []).map((p, k) => (p + offset[k]!) * 1000);
    });
    expect(read.length * 3).toBe(expected.length);
    const error = Math.max(...read.flat().map((p, i) => Math.abs(p - expected[i]! / 1000)));
    const crosses: number[][] = [];
    let minFacing = Infinity;
    for (let i = 0; i < read.length; i += 3) {
      const a = read[i]!;
      const [u, v] = [1, 2].map((j) => read[i + j]!.map((p, k) => p - a[k]!)) as [number[], number[]];
      const cross = [0, 1, 2].map((k) => {
        const j = (k + 1) % 3,
          l = (k + 2) % 3;
        return u[j]! * v[l]! - u[l]! * v[j]!;
      });
      crosses.push(cross);
      for (const j of [0, 1, 2]) {
        const normal = normals.getElement(indices.getScalar(i + j), []);

        minFacing = Math.min(
          minFacing,
          cross.reduce((sum, p, k) => sum + p * normal[k]!, 0),
        );
      }
    }
    return { expected, read, error, crosses, minFacing };
  }

  const cases = [
    {
      name: "a 0.5 mm² ear",
      source: `wall exterior thickness 100 { (0,0) (4000,0) }
        room polygon (5999,8002) (0,12000) (0,8000) (3000,8001)`,
      keys: ["L1/floor:room_1", "L1/slab:slab"],
    },
    {
      name: "a 1 mm jamb 33 km away",
      source: `wall id=w exterior thickness 100 { (33000000,0) (33004000,0) }
        window on w at 501 width 1000`,
      keys: ["L1/wall:w"],
    },
  ];
  for (const { name, source, keys } of cases)
    it(`keeps ${name} in the bytes, with the original facing and world positions`, async () => {
      const r = adaptPlan(`plan "P" { ${source} }`);
      if (!r.ok) throw new Error(r.refusal.message);
      const mesh = buildMesh(r.scene);
      expect(mesh.assumptions.filter((a) => a.field === "shells_dropped")).toEqual([]);
      const doc = await new WebIO().readBinary(await writeGlb(mesh));
      for (const key of keys) {
        const original = mesh.nodes.find((n) => n.key === key)!;
        const node = doc
          .getRoot()
          .listNodes()
          .find((n) => n.getName() === key.slice(3))!;
        const { read, error, crosses, minFacing } = readFaces(node, original);
        expect(error).toBeLessThan(0.0003);
        expect(minFacing, key).toBeGreaterThan(0);
        let ears = 0;
        for (const [i, cross] of crosses.entries()) {
          const a = read[3 * i]!;
          if (Math.abs(Math.abs(cross[1]!) - 1) < 0.001) {
            expect(Math.sign(cross[1]!)).toBe(a[1]! > (original.kind === "floor" ? 1 : -1) ? 1 : -1);
            ears++;
          }
        }
        if (original.kind === "wall")
          expect([...new Set(read.map((p) => Math.round(p[0]!)))].sort((a, b) => a - b)).toEqual([
            33000000, 33000001, 33001001, 33004000,
          ]);
        else expect(ears).toBe(2);
      }
    });

  // The distance is radial. Round each authored point to whole millimetres
  // before meshing, so the wall joins can create very thin cap triangles.
  function rotatedHouse(km: number, degrees: number) {
    const a = (degrees * Math.PI) / 180;
    const c = Math.cos(a),
      s = Math.sin(a);
    const p = (x: number, y: number) =>
      `(${Math.round(km * 8e5 + x * c - y * s)},${Math.round(km * 6e5 + x * s + y * c)})`;
    return `plan "P" {
      wall id=w exterior thickness 200 { ${p(0, 0)} ${p(10000, 0)} ${p(10000, 8000)} ${p(0, 8000)} close }
      wall id=h partition thickness 100 { ${p(0, 4000)} ${p(10000, 4000)} }
      wall id=v partition thickness 100 { ${p(5000, 0)} ${p(5000, 4000)} }
      window on w at 2011 width 1000
      window on w at 14000 width 1200
      window on w at 22500 width 1000
    }`;
  }

  // Match vertices by their original integer µm coordinates. Compare all
  // three decoded coordinates exactly, including the node translation.
  async function checkHouse(source: string) {
    const r = adaptPlan(source);
    if (!r.ok) throw new Error(r.refusal.message);
    const mesh = buildMesh(r.scene);
    const doc = await new WebIO().readBinary(await writeGlb(mesh));
    const nodes = doc
      .getRoot()
      .listNodes()
      .filter((n) => n.getMesh());
    expect(nodes.map((n) => n.getName())).toEqual(mesh.nodes.map(glbNodeName));
    const first = new Map<string, { key: string; point: number[] }>();
    const pairs = new Set<string>();
    for (const [j, node] of nodes.entries()) {
      const original = mesh.nodes[j]!;
      expect(node.getExtras().archlang).not.toHaveProperty("float32LostFaces");
      const { expected, read, error, minFacing } = readFaces(node, original);
      expect(minFacing, original.key).toBeGreaterThan(0);
      // Half a Float32 spacing at 30 km is just under 1 mm. Rebased
      // houses span less than 16 m and stay within half a micrometre.
      expect(error).toBeLessThan(node.getTranslation().some((v) => v !== 0) ? 0.0005 : 1);
      for (const [i, point] of read.entries()) {
        const corner = expected.slice(3 * i, 3 * i + 3).join(",");
        const seen = first.get(corner);
        if (!seen) first.set(corner, { key: original.key, point });
        else if (seen.key !== original.key) {
          const pair = `${seen.key} ${original.key}`;
          pairs.add(pair);
          expect(point, `${pair} at ${corner}`).toStrictEqual(seen.point);
        }
      }
    }
    return { nodes, pairs };
  }

  it.each([0, 1, 10, 30])("preserves faces and shared corners of seeded rotated houses at %i km", async (km) => {
    let seed = 0xdfd6e8ec;
    for (let sample = 0; sample < 12; sample++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const { nodes, pairs } = await checkHouse(rotatedHouse(km, (seed * 360) / 2 ** 32));
      expect(nodes).toHaveLength(11);
      expect(pairs).toContain("L1/roof:roof L1/wall:w");
    }
  });

  it("keeps the partition corner where only wall:v used to move", async () => {
    const { pairs } = await checkHouse(rotatedHouse(30, 298.3744));
    expect(pairs).toContain("L1/wall:h L1/wall:v");
    expect(pairs).toContain("L1/wall:v L1/wall:w");
  });

  it.each([1, 2])("keeps the upper slab and pitched roof flush with a 1 mm jamb on level %i", async (level) => {
    const storey = (n: number) => `level ${n} {
      wall id=w exterior thickness 200 { (32900000,0) (32910000,0) (32910000,8000) (32900000,8000) close }
      ${
        n === level
          ? `window on w at 1500 width 1000
      window on w at 2501 width 1000`
          : ""
      }
      ${n === 2 ? "roof polygon (32899900,-100) (32910100,-100) (32910100,8100) (32899900,8100) ridge x pitch 30 eaves 3000" : ""}
    }`;
    const { nodes, pairs } = await checkHouse(`plan "Two" { ${storey(1)} ${storey(2)} }`);
    expect(pairs).toContain("L1/wall:w L2/slab:slab");
    expect(pairs).toContain("L2/roof:roof_1:fascia L2/wall:w");
    const origin = nodes[0]!.getTranslation();
    expect(origin).not.toEqual([0, 0, 0]);
    for (const node of nodes) expect(node.getTranslation()).toStrictEqual(origin);
  });

  it("shares the cut edges with both windows and a door 32.9 km away", async () => {
    const r = adaptPlan(`plan "Gap" {
      wall id=w exterior thickness 200 { (32900000,0) (32910000,0) }
      window id=x on w at 501 width 1000
      window id=y on w at 3517 width 1000
      door id=z on w at 7001 width 1000
    }`);
    if (!r.ok) throw new Error(r.refusal.message);
    const doc = await new WebIO().readBinary(await writeGlb(buildMesh(r.scene)));
    const nodes = doc.getRoot().listNodes();
    const wall = nodes.find((n) => n.getName() === "wall:w")!;
    const origin = wall.getTranslation();
    expect(origin).not.toEqual([0, 0, 0]);
    const xs = (name: string) => {
      const node = nodes.find((n) => n.getName() === name)!;
      expect(node.getTranslation()).toEqual(origin);
      const p = node.getMesh()!.listPrimitives()[0]!.getAttribute("POSITION")!;
      return Array.from(
        { length: p.getCount() },
        (_, i) => (p.getElement(i, [])[0]! + node.getTranslation()[0]) * 1000 - 32900000,
      );
    };
    const cuts = xs("wall:w");
    for (const [left, parts] of [
      [1, ["window:x:frame", "window:x:glass"]],
      [3017, ["window:y:frame", "window:y:glass"]],
      [6501, ["door:z", "door:z:lining", "door:z:casing"]],
    ] as const) {
      for (const edge of [left, left + 1000]) {
        const cut = cuts.find((x) => Math.abs(x - edge) < 0.0005)!;
        expect(cut).toBeDefined();
        for (const part of parts) expect(Math.min(...xs(part).map((x) => Math.abs(x - cut))), part).toBe(0);
      }
    }
  });

  function sampleWall() {
    const r = adaptPlan('plan "P" { wall id=w exterior thickness 100 { (0,0) (4000,0) } }');
    if (!r.ok) throw new Error(r.refusal.message);
    const mesh = buildMesh(r.scene);
    const wall = mesh.nodes.find((n) => n.key === "L1/wall:w")!;
    return { mesh, wall };
  }

  it("anchors at the merged edge when the opposite vertex is at the world origin", async () => {
    const { mesh, wall } = sampleWall();
    const q = 33_000_000_000;
    wall.shells = [
      {
        positions: [0, 0, 0, q, 0, 1e6, q + 1000, 0, 1e6, 0, -1e6, 0],
        indices: [0, 1, 2, 0, 3, 1, 0, 2, 3, 1, 3, 2],
      },
    ];
    const doc = await new WebIO().readBinary(await writeGlb(mesh));
    const node = doc
      .getRoot()
      .listNodes()
      .find((n) => n.getName() === "wall:w")!;
    const pos = node.getMesh()!.listPrimitives()[0]!.getAttribute("POSITION")!;
    const xs = Array.from({ length: pos.getCount() }, (_, i) =>
      Math.round((pos.getElement(i, [])[0]! + node.getTranslation()[0]) * 1000),
    );
    expect([...new Set(xs)].sort((a, b) => a - b)).toEqual([0, 33000000, 33000001]);
  });

  it("does not skip a nonzero face when its integer products round to the same double", async () => {
    const { mesh, wall } = sampleWall();
    // A closed tetrahedron. The first face has cross Y = (q-1)(q+1) - q² = -1 µm².
    const q = 1_000_000_000;
    wall.shells = [
      {
        positions: [0, 0, 0, q, 0, q - 1, q + 1, 0, q, 0, 1, 0],
        indices: [0, 1, 2, 0, 3, 1, 0, 2, 3, 1, 3, 2],
      },
    ];
    const doc = await new WebIO().readBinary(await writeGlb(mesh));
    const node = doc
      .getRoot()
      .listNodes()
      .find((n) => n.getName() === "wall:w")!;
    const { crosses, error } = readFaces(node, wall);
    expect(crosses[0]![1]).toBeLessThan(0);
    expect(error).toBeLessThan(0.002);
    expect(node.getExtras().archlang).not.toHaveProperty("float32LostFaces");
  });

  it("keeps the better origin and records the remaining lost faces on two strips 66 km apart", async () => {
    const { mesh, wall } = sampleWall();
    const original = wall.shells[0]!;
    wall.shells = [-1, 1].map((sign) => ({
      ...original,
      positions: original.positions.map((p, i) => (i % 3 === 0 ? sign * 33_000_000_000 + p / 4000 : p)),
    }));
    const bytes = await writeGlb(mesh);
    const doc = await new WebIO().readBinary(bytes);
    const node = doc
      .getRoot()
      .listNodes()
      .find((n) => n.getName() === "wall:w")!;
    // The world origin flattens both 1 mm strips. The selected origin
    // preserves the first one. The second has eight flat triangles.
    const { crosses, error } = readFaces(node, wall);
    const flat = (face: number[]) => face.every((v) => v === 0);
    const split = original.indices.length / 3;
    expect(crosses.slice(0, split).filter(flat)).toHaveLength(0);
    expect(crosses.slice(split).filter(flat)).toHaveLength(8);
    expect(error).toBeLessThan(1.001);
    expect(node.getExtras().archlang).toMatchObject({ float32LostFaces: 8 });
    const { nodes, levels } = await readGlbNodes(bytes);
    expect(checkNaming(nodes, levels, mesh)).toMatchObject({ ok: true, facts: { float32LostFaces: 8 } });
  });
});

it("keeps straight and curved frame members within the opening in the GLB (RM9.644)", async () => {
  for (const [wall, at, width] of [
    ["(0,0) (3000,0)", 1500, 600],
    ["(0,0) (6000,0) (6000,6000) arc (0,6000) radius 3000 ccw (0,0) close", 15000, 3000],
  ] as const) {
    for (const [h, rail] of [
      [20, 9.5],
      [39, 19],
      [40, 19.5],
      [80, 39.5],
      [81, 40],
    ] as const) {
      const r = adaptPlan(`plan "W" {
        wall id=w exterior thickness 250 { ${wall} }
        window id=x on w at ${at} width ${width} sill 900 head ${900 + h}
      }`);
      if (!r.ok) throw new Error(r.refusal.message);
      const doc = await new WebIO().readBinary(await writeGlb(buildMesh(r.scene)));
      for (const part of ["frame", "glass"]) {
        const n = doc
          .getRoot()
          .listNodes()
          .find((n) => n.getName() === `window:x:${part}`)!;
        const p = n.getMesh()!.listPrimitives()[0]!.getAttribute("POSITION")!;
        const ys = Array.from(
          { length: p.getCount() },
          (_, i) => Math.round((p.getElement(i, [])[1]! + n.getTranslation()[1]) * 1e6) / 1000 - 900,
        );
        expect([...new Set(ys)].sort((a, b) => a - b)).toEqual(part === "glass" ? [0, h] : [0, rail, h - rail, h]);
      }
    }
  }
});
