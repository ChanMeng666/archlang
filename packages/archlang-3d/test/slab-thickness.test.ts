/**
 * A storey's `level … slab` in 3D (card RM6.1b). The core reports it in `describe().heights.slab`
 * (RM6.1); the adapter reads it there for a plan whose `level` blocks write one, and the Scene3D
 * carries it as `Level.slab` (µm). A storey that writes one lays a slab that thick,
 * [elevation − slab, elevation], and a wall of the storey below stops under it
 * (`stops-under-slab-above`), so the wall's top is the core's derived clear height. A storey that
 * writes none keeps the 200 mm default, ledgered `slab-default-200`; a plan that writes none anywhere
 * has no `slab` key, and so the Mesh3D and GLB it always had (the laneway pins in `mesh.test.ts` and
 * `pins.ts` hold that for one plan; the corpus test below holds the default path for every one).
 * A slab as thick as the storey below, or thicker, is laid down to that storey's floor
 * (`slab-above-too-thick`); one that rounds to 0 µm is laid 1 µm thick (`slab-rounded-up`); a
 * basement's is read by its negative level number. Planted `slab` faults are in
 * `scene3d-schema.test.ts`, where the schema and the validator must agree on them.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe as describePlan } from "@chanmeng666/archlang";
import { describe, expect, it } from "vitest";
import { adaptPlan, buildMesh, type MeshNode, type Scene3D, validateScene3D } from "../src/index.js";
import { EXAMPLES_LIST, REPO, STRESS_PLANS, WORLD } from "./corpus.js";

const DEFAULT_RULE = "slab-default-200";

function sceneOf(source: string): Scene3D {
  const r = adaptPlan(source, { world: WORLD });
  if (!r.ok) throw new Error(`refused: ${r.refusal.code}`);
  return r.scene;
}

/** A node's lowest and highest z (µm). */
const zRange = (n: MeshNode): [number, number] => {
  let lo = Number.POSITIVE_INFINITY;
  let hi = Number.NEGATIVE_INFINITY;
  for (const s of n.shells)
    for (let i = 1; i < s.positions.length; i += 3) {
      lo = Math.min(lo, s.positions[i] as number);
      hi = Math.max(hi, s.positions[i] as number);
    }
  return [lo, hi];
};

const storey = (id: string) =>
  `{ wall id=${id} exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }
     room id=r${id} at (0,0) size 6000x4000 label "R" }`;

/**
 * Two storeys of 3000 mm, one over the other, each header ending in `s0`/`s1`. Each clause is
 * nine bytes (` slab 200` or nine spaces), so every source span is the same either way.
 */
const twoStoreys = (s0: string, s1: string) => `plan "S" {
  units mm
  level 0 height 3000${s0} ${storey("a")}
  level 1 height 3000${s1} ${storey("b")}
}
`;
const UNWRITTEN = " ".repeat(9);

/** A Scene3D with every `Level.slab` taken out, as JSON. */
const withoutSlabs = (sc: Scene3D): string =>
  JSON.stringify({ ...sc, levels: sc.levels.map(({ slab: _, ...l }) => l) });

describe("a storey's `slab` in 3D (RM6.1b)", () => {
  // The core's fixture of RM6.1: three storeys, a 320 mm slab on the upper two, none on the lowest.
  const levelsArch = readFileSync(join(REPO, "test/fixtures/slab-clear/levels.arch"), "utf8");

  it("is the slab's thickness, and the wall below stops at the core's clear height", () => {
    const sc = sceneOf(levelsArch);
    expect(validateScene3D(sc)).toEqual([]);
    expect(sc.levels.map((l) => [l.level, l.elevation, l.slab])).toEqual([
      [0, 0, undefined],
      [1, 2_510_000, 320_000],
      [2, 5_260_000, 320_000],
    ]);
    expect("slab" in (sc.levels[0] as object)).toBe(false);
    const mesh = buildMesh(sc);
    const slabs = mesh.nodes.filter((n) => n.kind === "slab");
    expect(slabs.map((n) => [n.level, zRange(n), n.extras])).toEqual([
      [0, [-200_000, 0], { thickness_mm: 200 }],
      [1, [2_190_000, 2_510_000], { thickness_mm: 320 }],
      [2, [4_940_000, 5_260_000], { thickness_mm: 320 }],
    ]);
    // The lowest storey writes no slab: the default is still laid there, and ledgered.
    expect(mesh.assumptions.filter((a) => a.rule === DEFAULT_RULE)).toHaveLength(1);
    // Each wall under a slab stops at its underside: the core's derived clear height above its floor.
    const core = describePlan(levelsArch);
    const clear = (n: number) => core.levels?.find((l) => l.level === n)?.heights?.clear_height;
    expect([clear(0), clear(1)]).toEqual([2190, 2430]);
    const stops = mesh.assumptions.filter((a) => a.rule === "stops-under-slab-above");
    expect(stops.map((a) => [a.id, a.field, a.value])).toEqual([
      ["s", "top_mm(L0)", clear(0)],
      ["s", "top_mm(L1)", clear(1)],
    ]);
    const walls = mesh.nodes.filter((n) => n.kind === "wall" && n.id === "s" && n.part === undefined);
    expect(walls.map((n) => [n.level, zRange(n)])).toEqual([
      [0, [0, 2_190_000]],
      [1, [2_510_000, 4_940_000]],
      [2, [5_260_000, 8_010_000]],
    ]);
  });

  it("written as the default's 200 mm, builds the default's Mesh3D, less the default's ledger row", () => {
    const unwritten = sceneOf(twoStoreys(UNWRITTEN, UNWRITTEN));
    const written = sceneOf(twoStoreys(" slab 200", " slab 200"));
    expect(unwritten.levels.map((l) => l.slab)).toEqual([undefined, undefined]);
    expect(written.levels.map((l) => l.slab)).toEqual([200_000, 200_000]);
    // The Scene3D gains the two keys and nothing else.
    expect(withoutSlabs(written)).toBe(JSON.stringify(unwritten));
    const a = buildMesh(unwritten);
    const b = buildMesh(written);
    expect(b.nodes).toEqual(a.nodes);
    expect(a.assumptions.filter((x) => x.rule === DEFAULT_RULE)).toHaveLength(1);
    expect(b.assumptions).toEqual(a.assumptions.filter((x) => x.rule !== DEFAULT_RULE));
  });

  it("follows the written value to the micrometre, on the storey that writes it alone", () => {
    const sc = sceneOf(twoStoreys(UNWRITTEN, " slab 250.5"));
    expect(sc.levels.map((l) => l.slab)).toEqual([undefined, 250_500]);
    const mesh = buildMesh(sc);
    expect(
      mesh.nodes.filter((n) => n.kind === "slab" || n.kind === "wall").map((n) => [n.key, zRange(n), n.extras]),
    ).toEqual([
      ["L0/slab:slab", [-200_000, 0], { thickness_mm: 200 }],
      ["L0/wall:a", [0, 2_749_500], { category: "exterior", height_mm: 3000, thickness_mm: 200 }],
      ["L1/slab:slab", [2_749_500, 3_000_000], { thickness_mm: 250.5 }],
      ["L1/wall:b", [3_000_000, 6_000_000], { category: "exterior", height_mm: 3000, thickness_mm: 200 }],
    ]);
    expect(
      mesh.assumptions.filter((a) => a.rule === "stops-under-slab-above").map((a) => [a.id, a.field, a.value]),
    ).toEqual([["a", "top_mm(L0)", 2749.5]]);
    expect(mesh.assumptions.filter((a) => a.rule === DEFAULT_RULE)).toHaveLength(1);
  });

  // The core accepts a slab as thick as the storey below, or thicker (its clear height is omitted,
  // `slab-above-too-thick`); so does the preview. The slab is laid down to that storey's floor and
  // no further, ledgered under the core's name, and what stood under it stops at no height.
  for (const slab of [3500, 3000]) {
    it(`laid down to the storey below's floor when it is ${slab} mm over a 3000 mm storey`, () => {
      const room = (id: string) =>
        `{ wall id=${id} exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }
           room id=r${id} at (0,0) size 6000x4000 label "R"
           door id=d${id} at (3000,4000) width 900 wall ${id}
           column id=c${id} at (2900,1900) size 200x200 }`;
      const src = `plan "T" {
  units mm
  level 0 height 3000 ${room("a")}
  level 1 height 3000 slab ${slab} ${room("b")}
}
`;
      expect(describePlan(src).levels?.[0]?.heights?.clear_height_omitted).toBe("slab-above-too-thick");
      const sc = sceneOf(src);
      expect(validateScene3D(sc)).toEqual([]);
      expect(sc.levels.map((l) => l.slab)).toEqual([undefined, slab * 1000]);
      const mesh = buildMesh(sc);
      const slabs = mesh.nodes.filter((n) => n.kind === "slab");
      expect(slabs.map((n) => [n.key, zRange(n), n.extras])).toEqual([
        ["L0/slab:slab", [-200_000, 0], { thickness_mm: 200 }],
        ["L1/slab:slab", [0, 3_000_000], { thickness_mm: 3000 }],
      ]);
      expect(mesh.assumptions.filter((a) => a.rule === "slab-above-too-thick")).toEqual([
        {
          kind: "slab",
          id: "slab",
          field: "bottom_mm(L1)",
          value: { storey_below: 0, slab_mm: slab, storey_below_height_mm: 3000, bottom_mm: 0 },
          provenance: "derived",
          rule: "slab-above-too-thick",
        },
      ]);
      // Under it, the wall and the column stop at the floor: nothing of them stands inside the slab.
      expect(
        mesh.assumptions
          .filter((a) => a.rule === "stops-under-slab-above")
          .map((a) => [a.kind, a.id, a.field, a.value]),
      ).toEqual([
        ["column", "ca", "top_mm(L0)", 0],
        ["wall", "a", "top_mm(L0)", 0],
      ]);
      expect(mesh.nodes.filter((n) => n.level === 0 && ["wall", "column", "door"].includes(n.kind))).toEqual([]);
      // The storey above is built as before.
      expect(mesh.nodes.filter((n) => n.level === 1 && n.kind === "wall").map((n) => [n.key, zRange(n)])).toEqual([
        ["L1/wall:b", [3_000_000, 6_000_000]],
      ]);
    });
  }

  it("a slab that rounds to 0 µm is laid 1 µm thick and ledgered, never the 200 mm default", () => {
    const sc = sceneOf(twoStoreys(UNWRITTEN, " slab 0.0004"));
    expect(validateScene3D(sc)).toEqual([]);
    expect(sc.levels.map((l) => l.slab)).toEqual([undefined, 1]);
    const row = {
      kind: "slab",
      id: "slab",
      field: "slab_um(L1)",
      value: { written_mm: 0.0004, built_um: 1 },
      provenance: "derived",
      rule: "slab-rounded-up",
    };
    expect(sc.meta.assumptions.filter((a) => a.rule === "slab-rounded-up")).toEqual([row]);
    const mesh = buildMesh(sc);
    expect(mesh.assumptions.filter((a) => a.rule === "slab-rounded-up")).toEqual([row]);
    const upper = mesh.nodes.find((n) => n.key === "L1/slab:slab");
    expect(upper && [zRange(upper), upper.extras]).toEqual([[2_999_999, 3_000_000], { thickness_mm: 0.001 }]);
  });

  it("is read by level number on a basement storey (negative level, `datum level 0`)", () => {
    const src = `plan "B" {
  units mm
  datum level 0
  level -1 height 2600 slab 400 ${storey("a")}
  level 0 height 3000 slab 250 ${storey("b")}
}
`;
    const core = describePlan(src);
    // The core measures the basement from the datum storey's floor; the Scene3D from the lowest.
    expect(core.levels?.map((l) => [l.level, l.heights?.elevation, l.heights?.slab])).toEqual([
      [-1, -2600, 400],
      [0, 0, 250],
    ]);
    const sc = sceneOf(src);
    expect(sc.levels.map((l) => [l.level, l.elevation, l.slab])).toEqual([
      [-1, 0, 400_000],
      [0, 2_600_000, 250_000],
    ]);
    const mesh = buildMesh(sc);
    expect(
      mesh.nodes.filter((n) => n.kind === "slab" || n.kind === "wall").map((n) => [n.key, zRange(n), n.extras]),
    ).toEqual([
      ["L-1/slab:slab", [-400_000, 0], { thickness_mm: 400 }],
      ["L-1/wall:a", [0, 2_350_000], { category: "exterior", height_mm: 2600, thickness_mm: 200 }],
      ["L0/slab:slab", [2_350_000, 2_600_000], { thickness_mm: 250 }],
      ["L0/wall:b", [2_600_000, 5_600_000], { category: "exterior", height_mm: 3000, thickness_mm: 200 }],
    ]);
    // The basement's wall stops at the core's clear height; every storey writes its slab: no default.
    const clear = core.levels?.find((l) => l.level === -1)?.heights?.clear_height;
    expect(clear).toBe(2350);
    expect(
      mesh.assumptions.filter((a) => a.rule === "stops-under-slab-above").map((a) => [a.id, a.field, a.value]),
    ).toEqual([["a", "top_mm(L-1)", clear]]);
    expect(mesh.assumptions.some((a) => a.rule === DEFAULT_RULE)).toBe(false);
  });

  it("on the corpus: no plan writes a `slab`, so every storey lays the ledgered 200 mm default", () => {
    for (const [n, s] of [...EXAMPLES_LIST, ...Object.entries(STRESS_PLANS)]) {
      const sc = sceneOf(s);
      expect(
        sc.levels.some((l) => "slab" in l),
        n,
      ).toBe(false);
      for (const doors of ["closed", "plan"] as const) {
        const mesh = buildMesh(sc, { doors });
        expect(mesh.assumptions.filter((a) => a.rule === DEFAULT_RULE).length, `${n} ${doors}`).toBe(1);
        for (const node of mesh.nodes.filter((x) => x.kind === "slab")) {
          const lv = sc.levels.find((l) => l.level === node.level);
          expect(node.extras, `${n} ${node.key}`).toEqual({ thickness_mm: 200 });
          expect(zRange(node)[0], `${n} ${node.key}`).toBe((lv?.elevation ?? 0) - 200_000);
        }
      }
    }
  }, 30_000);
});
