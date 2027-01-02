/**
 * `archlang3d check model.glb` (card RM9.983): a GLB with no plan beside it is checked by what it holds. Every row of
 * HUNT-61's table for F3 is here under its own words ("row: …"), each made from studio's own GLB; what only the plan
 * can answer (a wall's corners moved together) is held to the report's "not run". Then the title that looks like a path, and the wall material's row.
 */
import { execFileSync, spawn } from "node:child_process";
import { closeSync, mkdtempSync, openSync, rmSync, truncateSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type Accessor, type Document, type Node, type Primitive, VertexLayout, WebIO } from "@gltf-transform/core";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { fileTree, GLB_LIMITS, glbParts, glbTooLarge, meshSolids, said } from "../src/check/glb-file.js";
import { checkPlacing, checkSolids } from "../src/check/verify.js";
import { readBounded } from "../src/cli/commands.js";
import { main } from "../src/cli/run.js";
import { adaptPlan, buildMesh } from "../src/index.js";
import { checkGlb, checkGlbFile, glbJson, glbLeaks, glbOmissions, writeGlb } from "../src/node.js";
import { EXAMPLES_LIST, WORLD } from "./corpus.js";

const built = (src: string) => {
  const r = adaptPlan(src, { world: WORLD });
  if (!r.ok) throw new Error(r.refusal.message);
  return { scene: r.scene, mesh: buildMesh(r.scene) };
};
const example = (name: string) => EXAMPLES_LIST.find(([n]) => n === name)?.[1] as string;
const tmp = mkdtempSync(join(tmpdir(), "a3d-glb-check-"));
afterAll(() => rmSync(tmp, { recursive: true, force: true }));

async function cli(argv: string[]): Promise<{ code: number; out: string; err: string }> {
  let out = "";
  let err = "";
  const o = vi.spyOn(process.stdout, "write").mockImplementation((s) => {
    out += String(s);
    return true;
  });
  const e = vi.spyOn(process.stderr, "write").mockImplementation((s) => {
    err += String(s);
    return true;
  });
  try {
    return { code: await main(argv), out, err };
  } finally {
    o.mockRestore();
    e.mockRestore();
  }
}

let studio: Uint8Array;
beforeAll(async () => {
  studio = await writeGlb(built(example("studio.arch")).mesh);
});

/** studio's GLB after `change`, every failure of its checks by id. */
async function changed(
  change: (doc: Document, by: (kind: string) => Node[]) => void,
  { from = studio, layout = VertexLayout.INTERLEAVED }: { from?: Uint8Array; layout?: VertexLayout } = {},
) {
  const io = new WebIO().setVertexLayout(layout);
  const doc = await io.readBinary(from);
  change(doc, (kind) =>
    doc
      .getRoot()
      .listNodes()
      .filter((n) => n.getName().startsWith(`${kind}:`)),
  );
  const r = await checkGlbFile(await io.writeBinary(doc));
  const failures = (id: string) => r.checks.find((c) => c.id === id)?.failures ?? [];
  return { ...r, failures, geo: failures("V-GEO-02").join("\n"), nodes: failures("V-GLTF-02").join("\n") };
}
/** studio's GLB with its JSON chunk changed by hand: what the library cannot write. */
function edited(change: (json: any) => void, from = studio): Uint8Array {
  const b = Buffer.from(from);
  const end = 20 + b.readUInt32LE(12);
  const json = JSON.parse(b.toString("utf8", 20, end));
  change(json);
  return pack(json, b.subarray(end));
}
/** A GLB of this JSON, and of a whole binary chunk when there is one. */
function pack(json: unknown, rest: Uint8Array = new Uint8Array(0)): Uint8Array {
  const text = Buffer.from(typeof json === "string" ? json : JSON.stringify(json));
  const body = Buffer.concat([text, Buffer.alloc((4 - (text.length % 4)) % 4, " ")]);
  const head = Buffer.alloc(20);
  head.write("glTF", 0, "latin1");
  for (const [at, v] of [
    [4, 2],
    [8, 20 + body.length + rest.length],
    [12, body.length],
    [16, 0x4e4f534a],
  ] as const)
    head.writeUInt32LE(v, at);
  return new Uint8Array(Buffer.concat([head, body, rest]));
}
const failuresOf = async (glb: Uint8Array) => (await checkGlbFile(glb)).checks.flatMap((c) => c.failures);
/** Every corner of the node's parts moved by `to`, in streams of its own. */
const reshape = (n: Node, to: (v: number, axis: number, corner: number) => number) => {
  for (const p of n.getMesh()?.listPrimitives() ?? []) {
    const own = (p.getAttribute("POSITION") as Accessor).clone();
    own.setArray((own.getArray() as Float32Array).map((v, i) => to(v, i % 3, Math.floor(i / 3))));
    p.setAttribute("POSITION", own);
  }
};

/** The node's index streams, each made its own first: the writer shares equal streams between nodes. */
const indices = (n: Node) =>
  (n.getMesh()?.listPrimitives() ?? []).map((p) => {
    const own = (p.getIndices() as Accessor).clone();
    p.setIndices(own);
    return own;
  });
const turnOver = (n: Node) => {
  for (const a of indices(n)) a.setArray((a.getArray() as Uint16Array).slice().reverse());
};

/** A part's first shell: its triangles up to where each edge, by the places of its ends, has met its reverse. */
function firstShell(part: Primitive) {
  const at = part.getAttribute("POSITION") as Accessor;
  const where = (v: number) => at.getElement(v, []).join();
  const ix = part.getIndices()?.getArray() as Uint16Array;
  const own = new Set<number>();
  const open = new Set<string>();
  let end = 0;
  for (; end < ix.length && (end === 0 || open.size > 0); end += 3)
    for (const k of [0, 1, 2]) {
      const [a, b] = [ix[end + k] as number, ix[end + ((k + 1) % 3)] as number];
      own.add(a);
      if (!open.delete(`${where(b)}>${where(a)}`)) open.add(`${where(a)}>${where(b)}`);
    }
  return { own, ix, end };
}

describe("check model.glb reads the model back", () => {
  it("passes studio, and studio saved again with each stream stored apart, and says what it did not look at", async () => {
    const apart = await changed(() => {}, { layout: VertexLayout.SEPARATE });
    for (const r of [await checkGlbFile(studio), apart]) {
      expect(r.checks.map((c) => [c.id, c.ok, c.failures])).toEqual([
        ["V-GLTF-01", true, []],
        ["V-GLTF-02", true, []],
        ["V-GEO-02", true, []],
      ]);
      expect(r.notRun.map((n) => [n.id, n.what.split(":")[0]])).toEqual([
        ["V-SCH-01", "the Scene3D against its schema"],
        ["V-GLTF-02", "the nodes and their places against the plan"],
        ["V-GLTF-02", "where a piece of furniture stands"],
        ["V-GEO-02", "how many shells a node should have"],
        ["V-GEO-02", "the normals a viewer shades by"],
        ["V-GLTF-02", "which material a part has"],
      ]);
    }
  });

  it("what it says it does not see, it does not fail: normals turned round, a wrong material, a shell left out, furniture moved", async () => {
    const normals = await changed((_, by) => {
      for (const p of by("wall").flatMap((n) => n.getMesh()?.listPrimitives() ?? [])) {
        const own = (p.getAttribute("NORMAL") as Accessor).clone();
        p.setAttribute("NORMAL", own.setArray((own.getArray() as Float32Array).map((v) => -v)));
      }
    });
    expect(normals.checks.flatMap((c) => c.failures)).toEqual([]);
    const glass = await changed((doc, by) => {
      const m = doc
        .getRoot()
        .listMaterials()
        .find((x) => x.getName() === "window:glass");
      for (const p of by("wall").flatMap((n) => n.getMesh()?.listPrimitives() ?? [])) p.setMaterial(m ?? null);
    });
    expect(glass.checks.flatMap((c) => c.failures)).toEqual([]);
    const shells = (r: Awaited<ReturnType<typeof checkGlbFile>>) =>
      Number(r.checks.find((c) => c.id === "V-GEO-02")?.facts?.shells);
    const fewer = await changed((_, by) => {
      const wall = by("wall")[0] as Node;
      const { end } = firstShell(wall.getMesh()?.listPrimitives()[0] as Primitive);
      const a = indices(wall)[0] as Accessor;
      expect(end).toBeLessThan(a.getCount());
      a.setArray((a.getArray() as Uint16Array).slice(end));
    });
    expect(fewer.checks.flatMap((c) => c.failures)).toEqual([]);
    expect(shells(fewer)).toBe(shells(await checkGlbFile(studio)) - 1);
    const away = await changed((_, by) => {
      const piece = by("furniture")[0] as Node;
      const [x, y, z] = piece.getTranslation();
      piece.setTranslation([x + 50, y, z]);
    });
    expect(away.checks.flatMap((c) => c.failures)).toEqual([]);
    expect(away.notRun.map((n) => n.what).join("\n")).toContain("furniture stands: one moved");
  });

  it("row: half of one wall's triangles deleted", async () => {
    const r = await changed((_, by) => {
      const a = indices(by("wall")[0] as Node)[0];
      const all = a?.getArray() as Uint16Array;
      a?.setArray(all.slice(0, 3 * Math.floor(all.length / 6)));
    });
    expect(r.geo).toMatch(/^L1\/wall:\S+: \d+ open edges$/);
  });

  it("row: all walls turned inside out; and one wall, and one piece of furniture", async () => {
    const all = await changed((_, by) => by("wall").forEach(turnOver));
    expect(all.failures("V-GEO-02")).toHaveLength(4);
    expect(all.failures("V-GEO-02").every((f) => f.includes("inside out"))).toBe(true);
    const one = await changed((_, by) => turnOver(by("wall")[0] as Node));
    expect(one.failures("V-GEO-02")).toHaveLength(1);
    const piece = await changed((_, by) => turnOver(by("furniture")[0] as Node));
    expect(piece.geo).toMatch(/^L1\/furniture:\S+: \d+ of \d+ shells inside out$/);
  });

  it("a model pressed to a plane or to a point, one node or all, and one shell of several", async () => {
    const all = await changed((doc) => {
      for (const n of doc.getRoot().listNodes()) reshape(n, () => 0);
    });
    expect(all.checks.find((c) => c.id === "V-GEO-02")).toMatchObject({ ok: false, facts: { shells: 0 } });
    const slab = await changed((_, by) => reshape(by("slab")[0] as Node, (v, k) => (k === 1 ? 0 : v)));
    expect(slab.geo).toMatch(/^L1\/slab\S*: \d+ shells enclose no volume$/);
    const shells = Number((await checkGlbFile(studio)).checks.find((c) => c.id === "V-GEO-02")?.facts?.shells);
    for (const press of ["plane", "point"]) {
      const one = await changed((_, by) => {
        const wall = by("wall")[0] as Node;
        const part = wall.getMesh()?.listPrimitives()[0] as Primitive;
        const at = part.getAttribute("POSITION") as Accessor;
        const { own, ix } = firstShell(part);
        expect(own.size).toBeLessThan(at.getCount());
        const first = at.getElement(ix[0] as number, []);
        reshape(wall, (v, k, c) => (own.has(c) && (press === "point" || k === 1) ? Number(first[k]) : v));
      });
      const check = one.checks.find((c) => c.id === "V-GEO-02");
      expect(one.geo, press).toMatch(/^L1\/wall:\S+: \d+ shells enclose no volume$/);
      expect(check?.facts?.shells, press).toBe(shells - 1);
    }
  });

  it("a node whose part has no triangles left", async () => {
    const r = await changed((_, by) => {
      for (const a of indices(by("slab")[0] as Node)) a.setArray(new Uint16Array([0, 0, 0]));
    });
    expect(r.geo).toMatch(/^L1\/slab\S*: /);
  });

  it("excuses a flat shell only on a node that says single precision flattened it, and not one with nothing left", async () => {
    const { mesh } = built(`plan "Long" {
      wall id=w exterior thickness 200 { (-33000000,0) (33000000,0) }
      window on w at 501 width 1000
      window on w at 65999499 width 1000
    }`);
    const glb = await writeGlb(mesh);
    const r = await checkGlbFile(glb);
    expect(r.checks.find((c) => c.id === "V-GLTF-02")?.facts?.float32LostFaces).toBe(12);
    expect(r.checks.flatMap((c) => c.failures)).toEqual([]);
    const facts = (n: Node) => n.getExtras().archlang as Record<string, unknown>;
    // The wall's own flattened shells are what the count excuses.
    const plain = await changed(
      (doc) => {
        for (const n of doc.getRoot().listNodes()) {
          const { float32LostFaces: _, ...rest } = facts(n);
          n.setExtras({ archlang: rest });
        }
      },
      { from: glb },
    );
    const pressed = await changed((_, by) => {
      const slab = by("slab")[0] as Node;
      slab.setExtras({ archlang: { ...facts(slab), float32LostFaces: 1 } });
      reshape(slab, () => 0);
    });
    expect(plain.geo).toBe("L1/wall:w: 6 shells enclose no volume");
    expect(pressed.geo).toMatch(/^L1\/slab\S*: no closed shell$/);
  });

  it("row: one wall moved 5 m on two axes: by its node a failure; by its corners left to the plan, and said", async () => {
    const node = await changed((_, by) => (by("wall")[0] as Node).setTranslation([5, 0, 5]));
    expect(node.nodes).toMatch(/wall:\S+" is moved from the rest of the building/);
    const corners = await changed((_, by) => {
      for (const p of (by("wall")[0] as Node).getMesh()?.listPrimitives() ?? []) {
        const a = p.getAttribute("POSITION");
        a?.setArray((a.getArray() as Float32Array).map((v, i) => (i % 3 === 1 ? v : v + 5)));
      }
    });
    expect(corners.checks.every((c) => c.ok)).toBe(true);
    expect(corners.notRun.find((n) => n.id === "V-GLTF-02")?.what).toContain("corners were moved");
  });

  it("row: all wall nodes deleted; and one wall that a window stands on", async () => {
    const r = await changed((_, by) => by("wall").forEach((n) => void n.dispose()));
    expect(r.nodes).toMatch(/window:\S+" stands on wall "\S+", which is not in the file/);
    const host = (n: Node) => (n.getExtras().archlang as { host?: string; id: string }).host;
    const one = await changed((_, by) => {
      const held = by("window").map(host)[0];
      by("wall")
        .find((n) => (n.getExtras().archlang as { id: string }).id === held)
        ?.dispose();
    });
    expect(one.failures("V-GLTF-02")).toHaveLength(1);
  });

  it("does not fail a plan whose wall is all door, and says it cannot tell", async () => {
    for (const [what, open] of [
      ["a door", "door id=d at (1000,0) width 2000 wall w head 3000"],
      [
        "two doors",
        "door id=d at (500,0) width 1000 wall w head 3000\n door id=e at (1500,0) width 1000 wall w head 3000",
      ],
    ] as const) {
      const { mesh } = built(`plan "P" { units mm
        wall id=w exterior thickness 200 height 3000 { (0,0) (2000,0) }
        ${open} }`);
      expect(
        mesh.nodes.some((n) => n.kind === "wall"),
        what,
      ).toBe(false);
      const r = await checkGlbFile(await writeGlb(mesh));
      expect(
        r.checks.flatMap((c) => c.failures),
        what,
      ).toEqual([]);
      expect(r.notRun.map((n) => n.what).join("\n"), what).toMatch(/whether 1 wall is missing: "w" of node/);
    }
    // studio has every wall its openings name: no such line.
    expect((await checkGlbFile(studio)).notRun.some((n) => n.what.startsWith("whether"))).toBe(false);
  });

  it("the scene a viewer opens: none, an empty one, a second one", async () => {
    expect(await failuresOf(edited((j) => j.scenes.push({ name: "empty" })))).toEqual([
      "the file has 2 scenes, not one",
    ]);
    const empty = await failuresOf(
      edited((j) => {
        j.scenes.push({ name: "empty" });
        j.scene = 1;
      }),
    );
    expect(empty).toEqual(["the file has 2 scenes, not one", "the file's one scene is not its default scene"]);
    expect(await failuresOf(edited((j) => void delete j.scene))).toEqual([
      "the file's one scene is not its default scene",
    ]);
  });

  it("an animation, a skin, morph targets, an extension on a node: each can move what the file holds", async () => {
    const wall = (j: any) => j.nodes.find((n: any) => n.name.startsWith("wall:"));
    const cases: Array<[(j: any) => void, RegExp]> = [
      [(j) => (j.animations = [{ channels: [], samplers: [] }]), /animations/],
      [(j) => (j.skins = [{ joints: [0] }]), /skins/],
      [(j) => (wall(j).skin = 0), /wall:\S+" carries a skin/],
      [(j) => (wall(j).extensions = { EXT_mesh_gpu_instancing: {} }), /carries EXT_mesh_gpu_instancing/],
      [
        (j) => (j.nodes.find((n: any) => n.name === "level:L1").extensions = { X_y: {} }),
        /group "level:L1" carries X_y/,
      ],
      [(j) => (j.meshes[0].primitives[0].targets = [{ POSITION: 0 }]), /1 mesh has morph targets/],
      [(j) => (j.scenes[0].extensions = { X_y: {} }), /scene carries an extension/],
    ];
    for (const [change, what] of cases) {
      const parts = glbParts(edited(change));
      expect(checkPlacing(fileTree(parts), parts).join("\n")).toMatch(what);
      expect(
        (await checkGlbFile(edited(change))).checks.some((c) => !c.ok),
        String(what),
      ).toBe(true);
    }
  });

  it("a part drawn as points or lines is no solid", () => {
    for (const mode of [0, 1, 2, 3]) {
      const parts = glbParts(edited((j) => (j.meshes[0].primitives[0].mode = mode)));
      const { check, notRun } = checkSolids(fileTree(parts), parts);
      expect(check.failures.join("\n"), `${mode}`).toContain("it is drawn as points or lines");
      expect(notRun).toEqual([]);
    }
  });

  it("a form the exporter does not write is not run, never a failure of the shells", () => {
    for (const [change, why] of [
      [
        (j: any) => (j.accessors[j.meshes[0].primitives[0].attributes.POSITION].sparse = { count: 1 }),
        "positions stored sparsely",
      ],
      [(j: any) => (j.meshes[0].primitives[0].mode = 5), "not drawn as single triangles"],
      [
        (j: any) => (j.meshes[0].primitives[0].extensions = { KHR_draco_mesh_compression: {} }),
        "drawn through an extension",
      ],
    ] as const) {
      const parts = glbParts(edited(change));
      const { check, notRun } = checkSolids(fileTree(parts), parts);
      expect(check.failures, why).toEqual([]);
      expect(notRun.map((n) => n.reason)).toEqual([why]);
    }
  });

  it("wall nodes taken out of the tree and left in the file", async () => {
    const r = await changed((_, by) => by("wall").forEach((n) => void n.getParentNode()?.removeChild(n)));
    expect(r.nodes).toContain("4 nodes in no scene");
  });

  it("row: every mesh taken off its node; and one", async () => {
    const r = await changed((doc) =>
      doc
        .getRoot()
        .listNodes()
        .forEach((n) => void n.setMesh(null)),
    );
    expect(r.nodes).toContain("has no mesh");
    const one = await changed((_, by) => (by("door")[0] as Node).setMesh(null));
    expect(one.failures("V-GLTF-02")).toHaveLength(1);
  });

  it("row: level nodes scaled by 0.001; level node lifted 9 m; and one turned, an element scaled", async () => {
    const scaled = await changed((_, by) => by("level").forEach((n) => void n.setScale([0.001, 0.001, 0.001])));
    expect(scaled.nodes).toBe('group "level:L1" is moved, turned or scaled');
    const lifted = await changed((_, by) => by("level").forEach((n) => void n.setTranslation([0, 9, 0])));
    expect(lifted.nodes).toBe('group "level:L1" is moved, turned or scaled');
    const turned = await changed((_, by) => by("level").forEach((n) => void n.setRotation([0, 1, 0, 0])));
    expect(turned.nodes).toBe('group "level:L1" is moved, turned or scaled');
    const wall = await changed((_, by) => (by("wall")[0] as Node).setScale([1, 1, -1]));
    expect(wall.nodes).toMatch(/^node "L1\/wall:\S+" is turned or scaled$/);
  });

  it("row: a wall's extras level set to 7; and its storey group's", async () => {
    const level7 = (n: Node) => n.setExtras({ archlang: { ...(n.getExtras().archlang as object), level: 7 } });
    const wall = await changed((_, by) => level7(by("wall")[0] as Node));
    expect(wall.nodes).toMatch(/^node "L1\/wall:\S+": extras\.archlang says level 7$/);
    const group = await changed((_, by) => level7(by("level")[0] as Node));
    expect(group.nodes).toBe('group "level:L1": extras.archlang says level 7');
  });

  it("row: all materials removed", async () => {
    const r = await changed((doc) =>
      doc
        .getRoot()
        .listMaterials()
        .forEach((m) => void m.dispose()),
    );
    expect(r.nodes).toMatch(/1 of 1 parts have no material/);
    expect(r.failures("V-GLTF-02").length).toBe(21); // 20 lines and the count of the rest
  });

  it("row: all nodes deleted", async () => {
    const r = await changed((doc) => {
      for (const n of doc.getRoot().listNodes()) n.dispose();
    });
    expect(r.checks.every((c) => c.ok)).toBe(false);
    expect(r.checks.find((c) => c.id === "V-GLTF-01")?.ok).toBe(false);
  });

  // The whole report over every example, glTF-Validator included, is `e2e/glb.e2e.ts`.
  for (const quarter of [0, 1, 2, 3])
    it(`passes the examples with their doors at the plan's pose, part ${quarter + 1} of 4`, async () => {
      const bad: string[] = [];
      let shells = 0;
      for (const [name, src] of EXAMPLES_LIST.filter((_, i) => i % 4 === quarter)) {
        const r = adaptPlan(src, { world: WORLD });
        if (!r.ok) throw new Error(name);
        const parts = glbParts(await writeGlb(buildMesh(r.scene, { doors: "plan" })));
        const tree = fileTree(parts);
        const solids = checkSolids(tree, parts).check;
        shells += Number(solids.facts?.shells);
        for (const f of [...solids.failures, ...checkPlacing(tree, parts)]) bad.push(`${name}: ${f}`);
      }
      expect(bad).toEqual([]);
      expect(shells).toBeGreaterThan(1000);
    });

  it("passes the whole report on two storeys, a cellar and a house", async () => {
    const cellar = `plan "Keller" { units mm
      level -1 "Keller" height 2500 { room id=k at (0,0) size 4000x3000 walls from rooms exterior 300 partition 100 }
      level 0 "EG" height 2600 { room id=e at (0,0) size 4000x3000 walls from rooms exterior 300 partition 100 } }`;
    for (const src of [example("two-storey.arch"), cellar, example("laneway-house.arch")]) {
      const { mesh } = built(src);
      const r = await checkGlbFile(await writeGlb(mesh));
      expect(r.checks.flatMap((c) => c.failures)).toEqual([]);
      expect(r.checks).toHaveLength(3);
    }
  });
});

describe("a file from outside is read within limits", () => {
  const glb = pack;
  const asset = { version: "2.0" };

  it("gives a failed check, never an exception, on bytes that are no model", async () => {
    const cut = studio.slice(0, studio.length >> 1);
    const magic = studio.slice(0, 6);
    for (const bytes of [cut, magic, glb("{"), glb("[1]"), glb("5"), glb("null"), glb("[".repeat(50_000))]) {
      const r = await checkGlbFile(bytes);
      expect(r.checks.map((c) => [c.id, c.ok, c.failures.length])).toEqual([["V-GLTF-01", false, 1]]);
      expect(r.notRun).toHaveLength(3);
    }
    // Wrong types all through: the readers take them as absent.
    for (const json of [
      { asset, nodes: 5, scenes: "x", meshes: { a: 1 } },
      { asset, nodes: [null, 3, { children: 7, name: 4, extras: 1, translation: "a" }], scenes: [{ nodes: [2, 9] }] },
      { asset, meshes: [{ primitives: [null, { attributes: 3, indices: "q" }] }], nodes: [], scenes: [null] },
    ]) {
      const parts = glbParts(glb(json));
      expect(() => [glbTooLarge(parts), fileTree(parts), meshSolids(parts)]).not.toThrow();
      expect((await checkGlbFile(glb(json))).checks.some((c) => !c.ok)).toBe(true);
    }
  });

  it("refuses by the counts the file states, before it allocates for them", async () => {
    const accessor = (count: number) => ({ count, componentType: 5126, type: "VEC3" });
    const parts = (n: number, own: boolean) =>
      Array.from({ length: n }, (_, i) => ({ attributes: { POSITION: 0 }, ...(own ? { indices: i } : {}) }));
    for (const [json, what] of [
      [{ asset, accessors: [accessor(GLB_LIMITS.elements + 1)] }, "accessor elements"],
      [{ asset, nodes: Array.from({ length: GLB_LIMITS.nodes + 1 }, () => ({})) }, "nodes"],
      [
        { asset, accessors: Array(10).fill(accessor(1e6)), meshes: [{ primitives: parts(10, true) }] },
        "triangle corners",
      ],
    ] as const) {
      const r = await checkGlbFile(glb(json));
      expect(r.checks[0]?.failures[0]).toMatch(new RegExp(`^the GLB has \\d+ ${what}; the checks read at most \\d+$`));
      expect(r.notRun.some((n) => n.reason === "the file is too large")).toBe(true);
    }
    // Equal parts are one reading, however many there are.
    const row = { asset, accessors: [accessor(1e6)], meshes: [{ primitives: parts(1000, false) }] };
    expect(glbTooLarge(glbParts(glb(row)))).toBeUndefined();
    // At the limit it is read.
    const even = glbParts(glb({ asset, nodes: Array.from({ length: GLB_LIMITS.nodes }, () => ({})) }));
    expect(glbTooLarge(even)).toBeUndefined();
  });

  it("refuses a JSON chunk by its length, before it is parsed", async () => {
    // Not JSON: parsed first, it would be refused for that.
    const r = await checkGlbFile(pack("x".repeat(GLB_LIMITS.json + 4)));
    expect(r.checks.flatMap((c) => c.failures)).toEqual([
      `the GLB's JSON chunk is ${GLB_LIMITS.json + 4} bytes; the checks read at most ${GLB_LIMITS.json}`,
    ]);
    expect(r.notRun.some((n) => n.reason === "the file is too large")).toBe(true);
    expect(GLB_LIMITS.json * 4).toBeLessThan(GLB_LIMITS.bytes);
  });

  it("refuses a file by its length without reading it", async () => {
    const big = join(tmp, "big.glb");
    writeFileSync(big, studio);
    truncateSync(big, 2 ** 31 + 2 ** 20); // more than Node reads in one piece: reading it would exit 1
    const r = await cli(["check", big, "--json"]);
    rmSync(big);
    expect(r.code, r.err).toBe(2);
    expect(JSON.parse(r.out).verify.results[0].failures).toEqual([
      `the GLB is over ${GLB_LIMITS.bytes} bytes, the most the checks read`,
    ]);
  });

  it("stops reading a stream once it is a GLB past the limit, and reads a plan whole", () => {
    const read = (bytes: Uint8Array, most: number) => {
      const file = join(tmp, "stream");
      writeFileSync(file, bytes);
      const fd = openSync(file, "r");
      try {
        return readBounded(fd, most);
      } finally {
        closeSync(fd);
      }
    };
    expect(read(studio, studio.length - 1)).toBeUndefined();
    expect(Buffer.compare(read(studio, studio.length) as Buffer, studio)).toBe(0);
    const text = Buffer.alloc(200_000, "a");
    expect(read(text, 1000)?.length).toBe(text.length);
    expect(read(new Uint8Array(0), 1000)?.length).toBe(0);
  });

  it("stops at the validator's own cap, and says so", async () => {
    const r = await checkGlbFile(edited((j) => j.nodes.push(...Array.from({ length: 12_000 }, () => ({ name: "" })))));
    expect(r.checks[0]).toMatchObject({ id: "V-GLTF-01", ok: false });
    expect(r.checks[0]?.failures.at(-1)).toBe("more than 10000 issues; the rest was not read");
  });

  it("goes on past a warning: the file is glTF, and the rest is read", async () => {
    const r = await checkGlbFile(edited((j) => (j.asset.colour = "red"))); // a field glTF does not have
    expect(r.checks.map((c) => [c.id, c.ok])).toEqual([
      ["V-GLTF-01", false],
      ["V-GLTF-02", true],
      ["V-GEO-02", true],
    ]);
    expect(JSON.stringify(r.notRun)).not.toContain("not valid glTF");
  });

  it("refuses a name past its length, so that no storey's name is copied long before each of its nodes", async () => {
    const level = (j: any) => j.nodes.find((n: any) => n.name.startsWith("level:"));
    const wall = (j: any) => j.nodes.find((n: any) => n.name.startsWith("wall:"));
    const cases: Array<[string, number, (j: any, s: string) => void]> = [
      ["the name of group", GLB_LIMITS.group, (j, s) => (level(j).name = s)],
      ["a name or id of node", GLB_LIMITS.name, (j, s) => (wall(j).name = s)],
      ...["id", "key", "part", "host"].map((k): [string, number, (j: any, s: string) => void] => [
        "a name or id of node",
        GLB_LIMITS.name,
        (j, s) => (wall(j).extras.archlang[k] = s),
      ]),
    ];
    for (const [what, most, set] of cases) {
      const over = await checkGlbFile(edited((j) => set(j, "x".repeat(most + 1))));
      expect(over.checks).toHaveLength(1);
      expect(over.checks[0]).toMatchObject({ id: "V-GLTF-01", ok: false });
      expect(over.checks[0]?.failures[0]).toContain(what);
      expect(over.checks[0]?.failures[0]?.length).toBeLessThan(200);
      // At the limit it is read, and each key and line stays short.
      const glb = edited((j) => set(j, "x".repeat(most)));
      const tree = fileTree(glbParts(glb));
      for (const n of tree.nodes) expect(n.key.length).toBeLessThanOrEqual(GLB_LIMITS.group + GLB_LIMITS.name);
      const even = await checkGlbFile(glb);
      expect(even.checks).toHaveLength(3);
      for (const f of even.checks.flatMap((c) => c.failures)) expect(f.length).toBeLessThan(400);
    }
    // The exporter's own longest storey name passes.
    expect(`level:L${BigInt(-Number.MAX_VALUE)}`.length).toBeLessThan(GLB_LIMITS.group);
  });

  it.skipIf(process.platform === "win32")(
    "stops reading a pipe named as a file, too",
    async () => {
      const pipe = join(tmp, "pipe");
      execFileSync("mkfifo", [pipe]);
      const model = join(tmp, "piped.glb");
      writeFileSync(model, studio);
      const feed = (script: string) => spawn("sh", ["-c", script, "sh", model, pipe], { stdio: "ignore" });
      // Far past the limit: read to its end, the writer would finish and exit 0.
      const writer = feed('exec 3>"$2"; cat "$1" >&3; exec head -c 3000000000 /dev/zero >&3');
      const ended = new Promise((done) => writer.on("exit", (code, signal) => done(signal ?? code)));
      const r = await cli(["check", pipe, "--json"]);
      expect(r.code, r.err).toBe(2);
      expect(JSON.parse(r.out).verify.results[0].failures[0]).toContain("the most the checks read");
      expect(await ended).not.toBe(0);
      feed('exec cat "$1" > "$2"');
      const good = await cli(["check", pipe, "--json"]);
      expect(good.code, good.err).toBe(0);
    },
    30_000,
  );

  it("walks a ring and a long chain of nodes once each", () => {
    const ring = fileTree(
      glbParts(glb({ nodes: [{ children: [1] }, { children: [0, 1] }], scenes: [{ nodes: [0] }] })),
    );
    expect([ring.nodes.length, ring.twice]).toEqual([1, 2]);
    const chain = Array.from({ length: 50_000 }, (_, i) => (i < 49_999 ? { children: [i + 1] } : {}));
    const long = fileTree(glbParts(glb({ nodes: chain, scenes: [{ nodes: [0] }] })));
    expect([long.nodes.length, long.loose]).toEqual([49_999, 0]);
  });

  it("says a file's own words on one short line", async () => {
    expect(said("a\u001b[31m\nb")).toBe("a [31m b");
    expect(said("x".repeat(1e6))).toBe(`${"x".repeat(120)}…`);
    expect(said("\u{1F3E0}".repeat(130))).toBe(`${"\u{1F3E0}".repeat(120)}…`);
    const r = await changed((_, by) => by("wall").forEach((n) => void n.setName(`\u001b${"y".repeat(4000)}`)));
    expect(JSON.stringify(r.checks).length).toBeLessThan(10_000);
    expect(r.nodes).not.toContain("\u001b");
  });
});

describe("archlang3d check --json", () => {
  it("lists what was not run for a GLB, and nothing for a plan", async () => {
    const plan = join(tmp, "studio.arch");
    const model = join(tmp, "studio.glb");
    writeFileSync(plan, example("studio.arch"));
    writeFileSync(model, studio);
    const g = await cli(["check", model, "--json"]);
    expect(g.code, g.err).toBe(0);
    const verify = JSON.parse(g.out).verify;
    expect(verify.checks).toEqual(["V-GLTF-01", "V-GLTF-02", "V-GEO-02"]);
    expect(verify.notRun).toHaveLength(6);
    expect(g.err).toContain("not run V-SCH-01");
    const p = await cli(["check", plan, "--json"]);
    expect(p.code, p.err).toBe(0);
    expect(JSON.parse(p.out).verify.notRun).toEqual([]);
  });
});

describe("a title that looks like a path", () => {
  const plan = (title: string) => `plan "${title}" {
  units mm
  wall id=w exterior thickness 200 { (0,0) (4000,0) (4000,3000) (0,3000) close }
  room id=a at (0,0) size 4000x3000
}`;
  const TITLES = [
    "Option A:/ sea view",
    "Typ C:/D:/E",
    "Haus (/home/ office)",
    "A:/B",
    "Plan A:/Haus Nr. 5",
    "Und/oder",
  ];

  it("is built, and the file passes on its own", async () => {
    for (const title of TITLES) {
      const { mesh } = built(plan(title));
      const glb = await writeGlb(mesh);
      expect(JSON.parse(glbJson(glb)).scenes[0].name).toBe(title);
      expect(
        (await checkGlb(glb, mesh)).flatMap((c) => c.failures),
        title,
      ).toEqual([]);
      expect(
        (await checkGlbFile(glb)).checks.flatMap((c) => c.failures),
        title,
      ).toEqual([]);
    }
    const file = join(tmp, "path.arch");
    writeFileSync(file, plan(TITLES[0] as string));
    const r = await cli(["build", file, "-o", join(tmp, "path.glb")]);
    expect(r.code, r.err).toBe(0);
  });

  it("is built whatever the author calls the plan", async () => {
    for (const title of ["/home/me/plan", "C:/Users/me/plan.arch", "Haus /home/office"]) {
      const { mesh } = built(plan(title));
      expect(
        (await checkGlb(await writeGlb(mesh), mesh)).flatMap((c) => c.failures),
        title,
      ).toEqual([]);
    }
  });

  it("still stops a path the file did not get from the plan", async () => {
    const { mesh } = built(plan("Haus"));
    for (const path of [
      "D:/plan.arch",
      "C:\\plan.arch",
      "Haus (C:/Users/me/plan.arch)",
      "/home/me/plan.arch",
      "Haus /home/me",
      "C:\\Users\\me\\plan.arch",
      "D:/a/repo",
      "file:///x",
      "/tmp/x.arch",
      "\\\\server\\share\\plan.arch",
      "Haus (\\\\server\\share)",
    ]) {
      const glb = await writeGlb({ ...mesh, name: path });
      expect(
        (await checkGlb(glb, mesh)).some((c) => !c.ok),
        path,
      ).toBe(true);
      expect(
        (await checkGlbFile(glb)).checks.some((c) => !c.ok),
        path,
      ).toBe(true);
      // Stamped by the writer, or in a node's facts: anywhere but the title.
      const stamped = await writeGlb({ ...mesh, name: "Haus" }, { generator: `archlang-3d ${path}` });
      expect(
        (await checkGlb(stamped, mesh)).some((c) => !c.ok),
        path,
      ).toBe(true);
    }
    expect(glbLeaks(JSON.stringify({ scenes: [{ name: "Haus /home/me/plan.arch" }] }))).toHaveLength(1);
    expect(glbLeaks(JSON.stringify({ scenes: [{ name: "Haus (C:\\Users\\me)" }] }))).toHaveLength(1);
    // A name that is no path, and not the plan's either.
    expect((await checkGlb(await writeGlb({ ...mesh, name: "Hof" }), mesh)).flatMap((c) => c.failures)).toEqual([
      "the GLB's scene name is not the plan's title",
    ]);
    // The plan's title excuses the scene's name alone.
    const title = "/home/me/x";
    expect(glbLeaks(JSON.stringify({ scenes: [{ name: title }] }), title)).toEqual([]);
    expect(glbLeaks(JSON.stringify({ scenes: [{ name: title, extras: { src: title } }] }), title)).toHaveLength(1);
    expect(glbLeaks(JSON.stringify({ scenes: [{ name: title }], nodes: [{ name: title }] }), title)).toHaveLength(1);
  });
});

describe("a wall's material in the GLB", () => {
  const plan = (a: string, b = a) => `plan "P" {
  units mm
  level 0 { wall id=w exterior thickness 200 ${a} { (0,0) (4000,0) (4000,3000) (0,3000) close }
    wall id=v partition thickness 100 ${a} { (2000,0) (2000,3000) }
    room id=a at (0,0) size 4000x3000 }
  level 1 { wall id=w exterior thickness 200 ${b} { (0,0) (4000,0) (4000,3000) (0,3000) close }
    room id=a at (0,0) size 4000x3000 }
}`;

  it("is one row for each word, said by build for the storeys it writes, and the bytes do not move", async () => {
    const plain = built(plan(""));
    const mixed = built(plan("material brick", "material concrete"));
    expect(glbOmissions(plain.scene.levels)).toEqual([]);
    expect(glbOmissions(mixed.scene.levels).map((r) => [r.rule, r.value])).toEqual([
      ["wall-material-not-in-glb", "brick"],
      ["wall-material-not-in-glb", "concrete"],
    ]);
    expect(Buffer.compare(await writeGlb(plain.mesh), await writeGlb(mixed.mesh))).toBe(0);
    const file = join(tmp, "brick.arch");
    writeFileSync(file, plan("material brick", "material concrete"));
    const rows = async (...flags: string[]) => {
      const r = await cli(["build", file, "--json", "-o", join(tmp, "brick.out"), ...flags]);
      expect(r.code, r.err).toBe(0);
      return (JSON.parse(r.out).assumptions as { rule: string; value: string }[])
        .filter((a) => a.rule === "wall-material-not-in-glb")
        .map((a) => a.value);
    };
    expect(await rows()).toEqual(["brick", "concrete"]);
    expect(await rows("--storey", "2")).toEqual(["concrete"]);
    // A Scene3D keeps the word on each wall.
    expect(await rows("-f", "scene3d")).toEqual([]);
  });

  it("is said of a demolished wall too", () => {
    const { scene } = built(`plan "P" { units mm
      wall id=w exterior thickness 200 { (0,0) (4000,0) (4000,3000) (0,3000) close }
      wall id=x partition thickness 100 material brick status demolish { (2000,0) (2000,3000) }
      room id=a at (0,0) size 4000x3000 }`);
    expect(glbOmissions(scene.levels).map((r) => r.value)).toEqual(["brick"]);
  });
});
