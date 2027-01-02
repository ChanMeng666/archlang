/**
 * `archlang3d check model.glb` (card RM9.983): a GLB with no plan beside it is checked by what it holds. Every row of
 * the report's table is here, each made from studio's own GLB; the one row only the plan can answer (corners moved
 * together) is held to the report's "not run". Then the title that looks like a path, and the wall material's row.
 */
import { mkdtempSync, rmSync, truncateSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type Accessor, type Document, type Node, WebIO } from "@gltf-transform/core";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { fileTree, GLB_LIMITS, glbParts, glbTooLarge, meshSolids, said } from "../src/check/glb-file.js";
import { checkPlacing, checkSolids } from "../src/check/verify.js";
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
async function changed(change: (doc: Document, by: (kind: string) => Node[]) => void) {
  const io = new WebIO();
  const doc = await io.readBinary(studio);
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

describe("check model.glb reads the model back", () => {
  it("passes studio re-saved by another writer, and says what it did not look at", async () => {
    const r = await changed(() => {});
    expect(r.checks.map((c) => [c.id, c.ok, c.failures])).toEqual([
      ["V-GEO-02", true, []],
      ["V-GLTF-01", true, []],
      ["V-GLTF-02", true, []],
    ]);
    expect(r.notRun.map((n) => n.id)).toEqual(["V-SCH-01", "V-GLTF-02"]);
  });

  it("half of one wall's triangles deleted", async () => {
    const r = await changed((_, by) => {
      const a = indices(by("wall")[0] as Node)[0];
      const all = a?.getArray() as Uint16Array;
      a?.setArray(all.slice(0, 3 * Math.floor(all.length / 6)));
    });
    expect(r.geo).toMatch(/^L1\/wall:\S+: \d+ open edges$/);
  });

  it("walls turned inside out, all or one, and furniture of many small shells", async () => {
    const all = await changed((_, by) => by("wall").forEach(turnOver));
    expect(all.failures("V-GEO-02")).toHaveLength(4);
    expect(all.failures("V-GEO-02").every((f) => f.includes("inside out"))).toBe(true);
    const one = await changed((_, by) => turnOver(by("wall")[0] as Node));
    expect(one.failures("V-GEO-02")).toHaveLength(1);
    const piece = await changed((_, by) => turnOver(by("furniture")[0] as Node));
    expect(piece.geo).toMatch(/^L1\/furniture:\S+: \d+ of \d+ shells inside out$/);
  });

  it("a solid pressed flat", async () => {
    const r = await changed((_, by) => {
      const n = by("slab")[0] as Node;
      for (const p of n.getMesh()?.listPrimitives() ?? []) {
        const a = p.getAttribute("POSITION");
        a?.setArray((a.getArray() as Float32Array).map((v, i) => (i % 3 === 1 ? 0 : v)));
      }
    });
    expect(r.geo).toMatch(/slab\S*: \d+ faces enclose no volume/);
  });

  it("one wall moved 5 m on two axes: by its node a failure; by its corners left to the plan, and said", async () => {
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

  it("all wall nodes deleted", async () => {
    const r = await changed((_, by) => by("wall").forEach((n) => void n.dispose()));
    expect(r.nodes).toContain("stands in a wall and the file has no wall");
  });

  it("wall nodes taken out of the tree and left in the file", async () => {
    const r = await changed((_, by) => by("wall").forEach((n) => void n.getParentNode()?.removeChild(n)));
    expect(r.nodes).toContain("4 nodes in no scene");
  });

  it("every mesh taken off its node, and a mesh of no parts", async () => {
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

  it("level nodes scaled, lifted or turned; an element scaled", async () => {
    const scaled = await changed((_, by) => by("level").forEach((n) => void n.setScale([0.001, 0.001, 0.001])));
    expect(scaled.nodes).toBe('group "level:L1" is moved, turned or scaled');
    const lifted = await changed((_, by) => by("level").forEach((n) => void n.setTranslation([0, 9, 0])));
    expect(lifted.nodes).toBe('group "level:L1" is moved, turned or scaled');
    const turned = await changed((_, by) => by("level").forEach((n) => void n.setRotation([0, 1, 0, 0])));
    expect(turned.nodes).toBe('group "level:L1" is moved, turned or scaled');
    const wall = await changed((_, by) => (by("wall")[0] as Node).setScale([1, 1, -1]));
    expect(wall.nodes).toMatch(/^node "L1\/wall:\S+" is turned or scaled$/);
  });

  it("a storey in extras that is not the parent's, on an element and on the group", async () => {
    const level7 = (n: Node) => n.setExtras({ archlang: { ...(n.getExtras().archlang as object), level: 7 } });
    const wall = await changed((_, by) => level7(by("wall")[0] as Node));
    expect(wall.nodes).toMatch(/^node "L1\/wall:\S+": extras\.archlang says level 7$/);
    const group = await changed((_, by) => level7(by("level")[0] as Node));
    expect(group.nodes).toBe('group "level:L1": extras.archlang says level 7');
  });

  it("all materials removed", async () => {
    const r = await changed((doc) =>
      doc
        .getRoot()
        .listMaterials()
        .forEach((m) => void m.dispose()),
    );
    expect(r.nodes).toMatch(/1 of 1 parts have no material/);
    expect(r.failures("V-GLTF-02").length).toBe(21); // 20 lines and the count of the rest
  });

  it("all nodes deleted", async () => {
    const r = await changed((doc) =>
      doc
        .getRoot()
        .listNodes()
        .forEach((n) => void n.dispose()),
    );
    expect(r.checks.map((c) => [c.id, c.ok])).toEqual([["V-GLTF-01", false]]);
    expect(r.notRun.map((n) => n.id)).toEqual(["V-SCH-01", "V-GEO-02", "V-GLTF-02"]);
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
        const solids = checkSolids(tree, parts);
        shells += Number(solids.facts?.shells);
        for (const f of [...solids.failures, ...checkPlacing(tree, parts)]) bad.push(`${name}: ${f}`);
      }
      expect(bad).toEqual([]);
      expect(shells).toBeGreaterThan(1000);
    });

  it("passes two storeys, a cellar and the full set of checks", async () => {
    for (const name of ["two-storey.arch", "laneway-house.arch"]) {
      const r = await checkGlbFile(await writeGlb(built(example(name)).mesh));
      expect(r.checks.flatMap((c) => c.failures)).toEqual([]);
      expect(r.checks).toHaveLength(3);
    }
  });
});

describe("a file from outside is read within limits", () => {
  /** A GLB of this JSON and no binary chunk. */
  const glb = (json: unknown): Uint8Array => {
    const text = Buffer.from(typeof json === "string" ? json : JSON.stringify(json));
    const body = Buffer.concat([text, Buffer.alloc((4 - (text.length % 4)) % 4, " ")]);
    const head = Buffer.alloc(20);
    head.write("glTF", 0, "latin1");
    for (const [at, v] of [
      [4, 2],
      [8, 20 + body.length],
      [12, body.length],
      [16, 0x4e4f534a],
    ] as const)
      head.writeUInt32LE(v, at);
    return new Uint8Array(Buffer.concat([head, body]));
  };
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

  it("refuses a file by its length without reading it", async () => {
    const big = join(tmp, "big.glb");
    writeFileSync(big, studio);
    truncateSync(big, GLB_LIMITS.bytes + 1); // sparse
    const r = await cli(["check", big, "--json"]);
    expect(r.code).toBe(2);
    expect(JSON.parse(r.out).verify.results[0].failures).toEqual([
      `the GLB is ${GLB_LIMITS.bytes + 1} bytes; the checks read at most ${GLB_LIMITS.bytes}`,
    ]);
  });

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
    const r = await changed((_, by) => by("wall").forEach((n) => void n.setName(`\u001b${"y".repeat(100_000)}`)));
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
    expect(verify.checks).toEqual(["V-GEO-02", "V-GLTF-01", "V-GLTF-02"]);
    expect(verify.notRun.map((n: { id: string }) => n.id)).toEqual(["V-SCH-01", "V-GLTF-02"]);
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
  const TITLES = ["Option A:/ sea view", "Typ C:/D:/E", "Haus (/home/ office)", "A:/B", "Haus /home/office"];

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
    const { mesh } = built(plan("/home/me/plan"));
    expect((await checkGlb(await writeGlb(mesh), mesh)).flatMap((c) => c.failures)).toEqual([]);
  });

  it("still stops a path the file did not get from the plan", async () => {
    const { mesh } = built(plan("Haus"));
    for (const path of ["/home/me/plan.arch", "C:\\Users\\me\\plan.arch", "D:/a/repo", "file:///x", "/tmp/x.arch"]) {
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
