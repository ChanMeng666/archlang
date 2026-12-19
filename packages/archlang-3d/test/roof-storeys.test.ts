/**
 * A roof over two storeys in 3D (card RM9.77's cross-storey part, issue #1731, ruling RM-D291). A gable
 * declared on the upper floor rises past the attic's floor, so the core carries it onto the attic
 * (`carriedRoofs`, card RM9.199) and the Scene3D says so (`Level.carried`); the 3D package works out no
 * plane of its own. The attic's walls follow the roof's underside by the rule a storey's own roof sets, a
 * wall with a written `height` stands through it, and the attic gets no flat roof of its own. Expected
 * heights are worked out here from the plan's own numbers (pitch, eaves, wall faces, storey height), never
 * read back from the mesh. The older core is `roof-storeys-older-core.test.ts`.
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { adaptPlan, buildMesh, type Mesh3D, type MeshNode, validateScene3D } from "../src/index.js";
import { collectMesh, roofsOver } from "../src/mesh/build.js";
import { checkNaming, openEdges, readGlbNodes, signedVolume, writeGlb } from "../src/node.js";
import { sectionView } from "../src/section/view.js";
import { EXAMPLES_LIST, STRESS_PLANS, WORLD } from "./corpus.js";
import { PIN_GENERATOR } from "./pins.js";

const DIR = join(dirname(fileURLToPath(import.meta.url)), "fixtures", "roofs");
const roofed = (name: string): string => readFileSync(join(DIR, `${name}.arch`), "utf8");
/** Issue #1731's two-storey example, as posted. */
const ATTIC = roofed("gable-attic");
const tan = (deg: number): number => Math.tan((deg * Math.PI) / 180);

function built(src: string) {
  const r = adaptPlan(src, { world: WORLD });
  if (!r.ok) throw new Error(`${r.refusal.code}: ${r.refusal.message}`);
  expect(validateScene3D(r.scene)).toEqual([]);
  return { scene: r.scene, warnings: r.warnings, mesh: buildMesh(r.scene) };
}
const nodeOf = (m: Mesh3D, key: string): MeshNode => {
  const n = m.nodes.find((x) => x.key === key);
  if (!n) throw new Error(`no node ${key}`);
  return n;
};
/** A node's points as [plan x, plan y, z over `floor`] in mm. */
const pointsOf = (n: MeshNode, floor: number): number[][] =>
  n.shells.flatMap((s) =>
    Array.from({ length: s.positions.length / 3 }, (_, i) => [
      (s.positions[3 * i] as number) / 1000,
      (s.positions[3 * i + 2] as number) / 1000,
      (s.positions[3 * i + 1] as number) / 1000 - floor,
    ]),
  );
const span = (n: MeshNode, floor: number): [number, number] => {
  const zs = pointsOf(n, floor).map((p) => p[2] as number);
  return [Math.min(...zs), Math.max(...zs)];
};
const rules = (m: Mesh3D, rule: string) => m.assumptions.filter((a) => a.rule === rule);

// The plan's numbers: the upper floor's 400 mm ring on centrelines (0,0)…(9000,7000), its gable `ridge x pitch
// 37 eaves 1250` (the eaves height at the wall's outer face, y −200 and 7200), the attic floor 2570 mm above
// it. Under the 150 mm build-up the roof's underside over the attic floor, at y on the north slope:
const PITCH = tan(37);
const BUILDUP = 150;
const DROP = 2570;
const under = (y: number): number => 1250 + (y + 200) * PITCH - BUILDUP - DROP;
/** The ridge line, halfway between the outer faces; and where the underside meets the attic floor. */
const RIDGE_Y = 3500;
const ZERO_Y = (BUILDUP + DROP - 1250) / PITCH - 200;

describe("issue #1731: a gable on the upper floor is the attic's roof too", () => {
  const { scene, mesh, warnings } = built(ATTIC);
  const attic = (scene.levels[1]?.elevation ?? Number.NaN) / 1000;

  it("the Scene3D names the upper floor's gable on the attic, as the core carries it", () => {
    expect(scene.levels.map((l) => l.level)).toEqual([2, 3]);
    expect(scene.levels[0]).not.toHaveProperty("carried");
    // Lowered by the attic's elevation over the upper floor's (2570, the storey height; `slab` is not in it),
    // over the ring's centreline box.
    expect(scene.levels[1]?.carried).toEqual([
      { level: 2, roof: 0, drop: 2_570_000, box: [0, 0, 9_000_000, 7_000_000] },
    ]);
    expect(scene.levels[0]?.roofs[0]?.form).toBe("gable");
    expect(attic).toBe(DROP);
  });

  it("takes the attic's gable walls up the slope: nothing at the eaves side, the ridge's underside at the peak", () => {
    expect(under(RIDGE_Y)).toBeCloseTo(1318.15, 2);
    expect(ZERO_Y).toBeCloseTo(1750.76, 2);
    for (const [id, x] of [
      ["gw", -200],
      ["ge", 9200],
    ] as const) {
      const n = nodeOf(mesh, `L3/wall:${id}`);
      const face = pointsOf(n, attic).filter((p) => p[0] === x);
      const top = (y: number): number => Math.max(...face.filter((p) => p[1] === y).map((p) => p[2] as number));
      expect(span(n, attic)[1], id).toBeCloseTo(under(RIDGE_Y), 2);
      expect(top(RIDGE_Y), id).toBeCloseTo(under(RIDGE_Y), 2);
      // The wall is written from y 1552 to 5448; where the underside is below the floor nothing of it stands.
      const ys = face.map((p) => p[1] as number);
      expect(Math.min(...ys), id).toBeCloseTo(ZERO_Y, 2);
      expect(Math.max(...ys), id).toBeCloseTo(7000 - ZERO_Y, 2);
      expect(top(Math.min(...ys)), id).toBe(0);
    }
    // The attic window's jamb, 300 mm off the ridge: the wall is still over its 900 mm head.
    expect(
      Math.max(
        ...pointsOf(nodeOf(mesh, "L3/wall:gw"), attic)
          .filter((p) => p[1] === 3200)
          .map((p) => p[2] as number),
      ),
    ).toBeCloseTo(under(3200), 2);
    expect(rules(mesh, "top-follows-roof").filter((a) => a.field === "top_mm(L3)")).toEqual([
      {
        kind: "wall",
        id: "gw",
        field: "top_mm(L3)",
        value: { low: 0, high: 1318.15 },
        provenance: "derived",
        rule: "top-follows-roof",
      },
      {
        kind: "wall",
        id: "ge",
        field: "top_mm(L3)",
        value: { low: 0, high: 1318.15 },
        provenance: "derived",
        rule: "top-follows-roof",
      },
    ]);
  });

  it("stands the chimney through the roof at its written 2.10 m, ledgered and with no warning (RM-D291)", () => {
    expect(span(nodeOf(mesh, "L3/wall:ch3"), attic)).toEqual([0, 2100]);
    // The roof's underside is lowest over the chimney's south outer face, y 4800 + 60.
    const low = 1250 + (7200 - 4860) * PITCH - BUILDUP - DROP;
    const [row, ...more] = rules(mesh, "wall-through-roof");
    expect(more).toEqual([]);
    expect(row).toMatchObject({ kind: "wall", id: "ch3", field: "top_mm(L3)", provenance: "authored" });
    const value = row?.value as { top: number; roof_underside_low: number } | undefined;
    expect(value?.top).toBe(2100);
    expect(value?.roof_underside_low).toBeCloseTo(low, 2);
    expect(warnings).toEqual([]);
  });

  it("builds the roof once, on the upper floor, and no second, flat roof on the attic", () => {
    expect(
      mesh.nodes
        .filter((n) => n.kind === "roof")
        .map((n) => [n.key, n.hidden])
        .sort(),
    ).toEqual([
      ["L2/roof:roof_1:fascia", true],
      ["L2/roof:roof_1:plane-0", true],
      ["L2/roof:roof_1:plane-1", true],
      ["L2/roof:roof_1:verge", true],
    ]);
    expect(rules(mesh, "roof-default-footprint")).toEqual([]);
    expect(rules(mesh, "roof-flat-150")).toEqual([]);
  });

  it("ledgers the roof as read over the attic, and no longer as not read", () => {
    expect(rules(mesh, "roof-over-storey-above")).toEqual([
      {
        kind: "roof",
        id: "roof_1",
        field: "over(L3)",
        value: { level: 2, drop_mm: 2570, box_mm: [0, 0, 9000, 7000] },
        provenance: "derived",
        rule: "roof-over-storey-above",
      },
    ]);
    expect(rules(mesh, "roof-over-storey-above-not-read")).toEqual([]);
  });

  it("every solid is closed, outward and whole micrometres; the GLB names every node", async () => {
    for (const n of mesh.nodes)
      for (const s of n.shells) {
        expect(openEdges(s), n.key).toBe(0);
        expect(signedVolume(s), n.key).toBeGreaterThan(0);
        expect(s.positions.every(Number.isInteger), n.key).toBe(true);
      }
    const { levels, nodes } = await readGlbNodes(await writeGlb(mesh));
    expect(checkNaming(nodes, levels, mesh).failures).toEqual([]);
    expect(nodes.length).toBe(mesh.nodes.length);
  }, 60_000);
});

describe("a storey above a roof the core does not carry stands as it did", () => {
  it("with the upper floor's height left to its default, the attic keeps its walls and its flat roof", () => {
    // The core carries a roof only across written storey heights (a default is a guess about a real floor).
    const { scene, mesh } = built(
      ATTIC.replace(`level 2 "Upper floor" height 2570 slab 250`, `level 2 "Upper floor" slab 250`),
    );
    expect(scene.levels.some((l) => "carried" in l)).toBe(false);
    const attic = (scene.levels[1]?.elevation ?? Number.NaN) / 1000;
    expect(span(nodeOf(mesh, "L3/wall:gw"), attic)).toEqual([0, 1500]);
    expect(nodeOf(mesh, "L3/roof:roof").hidden).toBe(true);
    expect(rules(mesh, "roof-over-storey-above-not-read").map((a) => [a.id, a.field])).toEqual([
      ["roof_1", "over(L3)"],
    ]);
    expect(rules(mesh, "roof-over-storey-above")).toEqual([]);
  });
});

describe("byte identity: a plan with no carried roof reads exactly what it read before", () => {
  const PLANS: ReadonlyArray<readonly [string, string]> = [
    ...EXAMPLES_LIST,
    ...Object.entries(STRESS_PLANS),
    ...(["gable-cottage", "veranda", "mono-canopy"] as const).map((n) => [n, roofed(n)] as const),
  ];
  it("no storey carries a roof, and the roofs over each storey are its own list, the same object", () => {
    for (const [name, src] of PLANS) {
      const r = adaptPlan(src, { world: WORLD });
      if (!r.ok) continue;
      for (const lv of r.scene.levels) {
        expect("carried" in lv, name).toBe(false);
        expect(roofsOver(lv, r.scene.levels), name).toBe(lv.roofs);
      }
    }
  }, 60_000);
});

/**
 * The attic plan's Scene3D JSON, Mesh3D, GLB (fixed generator) and its six views (the four elevations and a
 * section each way through the middle, bands and lines, as `section.test.ts` T7 hashes them), each as one
 * SHA-256, taken on Windows with Node 26. A row moves with the plan, the Scene3D, the mesh or the envelope, and
 * only with the reason in the commit.
 */
const PINS: ReadonlyArray<readonly [what: string, sha256: string]> = [
  ["scene", "b1388d6178750d721d0cdb57760fb447d6746aed630bb45573d04376d124274c"],
  ["mesh", "316b48174aebfdd2caf1d678b01a4217830f407390f1447fca773f0d41fef378"],
  ["glb", "32b2116e44780e938a0fcd06b9e70946c8970b105337f2b674f6d631689991c8"],
  ["views", "e218b5190e3d530f72a20ff4cd37b648f03f9a61e50115405913dfae2df24a37"],
];
describe("the attic plan: one digest per output on every machine", () => {
  const sha = (b: string | Uint8Array): string => createHash("sha256").update(b).digest("hex");
  const { scene, mesh } = built(ATTIC);
  const of = async (what: string): Promise<string> => {
    if (what === "scene") return sha(JSON.stringify(scene));
    if (what === "mesh") return sha(JSON.stringify(mesh));
    if (what === "glb") return sha(await writeGlb(mesh, { generator: PIN_GENERATOR }));
    const c = collectMesh(scene);
    const points = c.solids.filter((s) => s.kind !== "outdoor" && s.kind !== "fence").flatMap((s) => s.rings.flat());
    const middle = (k: 0 | 1): number => {
      const v = points.map((p) => p[k] as number).sort((a, b) => a - b);
      return Math.round(((v[0] as number) + (v[v.length - 1] as number)) / 2);
    };
    const h = createHash("sha256");
    for (const v of [
      ...(["up", "down", "left", "right"] as const).map((look) => ({ kind: "elevation" as const, look })),
      { kind: "section" as const, look: "up" as const, at: middle(1) },
      { kind: "section" as const, look: "right" as const, at: middle(0) },
    ]) {
      const { bands, lines } = sectionView(c, v);
      h.update(JSON.stringify([bands, lines]));
    }
    return h.digest("hex");
  };
  it.each(PINS)("%s", async (what, want) => expect(await of(what)).toBe(want), 60_000);
});
