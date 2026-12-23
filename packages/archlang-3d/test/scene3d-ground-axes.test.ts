/**
 * The Scene3D facts a section builder reads (card DS12): `meta.groundZ` and each level's `axes`.
 *
 * - `meta.groundZ` is the plan's `site { ground <mm> }` on the levels' z: measured from ±0 (the
 *   `datum level` storey's floor, else the lowest storey's), plus that storey's elevation. A plan
 *   with no `ground` reads as `ground 0` (the datum storey's elevation) with a `ground-z-default-0`
 *   ledger row, or `ground-z-terrain-not-read` when its `site` writes a `terrain`.
 * - `axes` are the core's `ResolvedPlan.axes` (`RAxis`), position in µm, label as the core gives it;
 *   a plan that declares none has no `axes` key (never guessed).
 * - Neither reaches the Mesh3D: the rows stay with the scene, so the Mesh3D and its GLB of every
 *   corpus plan are what they were (the laneway pins in `mesh.test.ts` and `pins.ts` hold that for
 *   one plan; this file holds the ledger for all of them). Planted faults in either field are in
 *   `scene3d-schema.test.ts`, where the schema and the validator must agree on them.
 */
import { describe, expect, it } from "vitest";
import {
  adaptPlan,
  buildMesh,
  GROUND_Z_DEFAULT_RULE,
  GROUND_Z_RULES,
  GROUND_Z_TERRAIN_RULE,
  type Scene3D,
  validateScene3D,
} from "../src/index.js";
import { EXAMPLES_LIST, STRESS_PLANS, WORLD } from "./corpus.js";

function sceneOf(source: string): Scene3D {
  const r = adaptPlan(source, { world: WORLD });
  if (!r.ok) throw new Error(`refused: ${r.refusal.code}`);
  return r.scene;
}

const storey = (id: string) =>
  `{ wall id=${id} exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }
     room id=r${id} at (0,0) size 6000x4000 label "R" }`;

/** Two storeys of 3000 mm (`lower` and `lower + 1`), with `extra` written at plan level. */
const twoStoreys = (extra: string, lower = 0) => `plan "G" {
  units mm
  height 3000
${extra}
  level ${lower} ${storey("a")}
  level ${lower + 1} ${storey("b")}
}
`;

/** The row a plan with no `ground` gets: its ground is `ground 0`, measured from ±0. */
const defaultRow = (rule: string) => ({
  kind: "site",
  field: "ground_above_datum_mm",
  value: 0,
  provenance: "default",
  rule,
});
const groundRows = (sc: Scene3D) => sc.meta.assumptions.filter((a) => GROUND_Z_RULES.has(a.rule));

describe("Scene3D meta.groundZ (DS12)", () => {
  it("is 0 and ledgered once when the plan writes no `ground`", () => {
    const sc = sceneOf(twoStoreys(""));
    expect(sc.meta.groundZ).toBe(0);
    expect(groundRows(sc)).toEqual([defaultRow(GROUND_Z_DEFAULT_RULE)]);
  });

  it("with a `datum level` and no `ground`, is the datum storey's floor: the same as `ground 0`", () => {
    // A basement (level -1) under a ground floor (level 0) that is ±0.
    const none = sceneOf(twoStoreys("  datum level 0", -1));
    const zero = sceneOf(twoStoreys("  datum level 0\n  site { ground 0 }", -1));
    expect(none.levels.map((l) => l.elevation)).toEqual([0, 3_000_000]);
    expect(none.meta.groundZ).toBe(3_000_000);
    expect(zero.meta.groundZ).toBe(none.meta.groundZ);
    expect(groundRows(none)).toEqual([defaultRow(GROUND_Z_DEFAULT_RULE)]);
    expect(groundRows(zero)).toEqual([]);
    // With no `datum level` the basement's floor is ±0, as in the core.
    expect(sceneOf(twoStoreys("", -1)).meta.groundZ).toBe(0);
  });

  it("a `site` that writes a `terrain` and no `ground` gets its own row: the terrain is not read", () => {
    const terrain = "  site { terrain { tri (-5000,-5000,0) (9000,-5000,2000) (-5000,9000,-800) } }";
    const sc = sceneOf(twoStoreys(terrain));
    expect(sc.meta.groundZ).toBe(0);
    expect(groundRows(sc)).toEqual([defaultRow(GROUND_Z_TERRAIN_RULE)]);
    // A written `ground` beside the terrain is read, and no row is written.
    const both = sceneOf(twoStoreys(terrain.replace("site {", "site { ground -200")));
    expect(both.meta.groundZ).toBe(-200_000);
    expect(groundRows(both)).toEqual([]);
  });

  it("is the written `ground` from the lowest storey's floor when no `datum level` is written", () => {
    const sc = sceneOf(twoStoreys("  site { ground -450 }"));
    expect(sc.levels.map((l) => l.elevation)).toEqual([0, 3_000_000]);
    expect(sc.meta.groundZ).toBe(-450_000);
    expect(groundRows(sc)).toEqual([]);
  });

  it("adds the `datum level` storey's elevation: ±0 on level 1 puts the ground 3 m up the scene", () => {
    const sc = sceneOf(twoStoreys("  datum level 1\n  site { ground -450 }"));
    expect(sc.levels.map((l) => l.elevation)).toEqual([0, 3_000_000]);
    expect(sc.meta.groundZ).toBe(2_550_000);
    // A datum on the lowest storey is the default's answer.
    expect(sceneOf(twoStoreys("  datum level 0\n  site { ground -450 }")).meta.groundZ).toBe(-450_000);
  });

  it("is read from a `site` with a `street` too", () => {
    expect(sceneOf(twoStoreys("  site { street south ground 300 }")).meta.groundZ).toBe(300_000);
  });

  it("on the corpus: no plan writes a `ground`, a `terrain` or a `datum level`: 0 and the one row", () => {
    for (const [n, s] of [...EXAMPLES_LIST, ...Object.entries(STRESS_PLANS)]) {
      const sc = sceneOf(s);
      expect(sc.meta.groundZ, n).toBe(0);
      expect(groundRows(sc), n).toEqual([defaultRow(GROUND_Z_DEFAULT_RULE)]);
    }
  }, 30_000);

  it("never reaches the Mesh3D ledger, on the default path or with doors in plan pose", () => {
    for (const [n, s] of [...EXAMPLES_LIST, ...Object.entries(STRESS_PLANS)]) {
      const sc = sceneOf(s);
      for (const doors of ["closed", "plan"] as const) {
        expect(
          buildMesh(sc, { doors }).assumptions.some((a) => GROUND_Z_RULES.has(a.rule)),
          `${n} ${doors}`,
        ).toBe(false);
      }
    }
  }, 30_000);
});

describe("Scene3D level axes (DS12)", () => {
  it("are the declared axes, in the core's label order, on every storey", () => {
    const sc = sceneOf(twoStoreys("  axes { x at 0, 6000 y at 0, 4000 }"));
    const want = [
      { axis: "x", pos: 0, label: "1" },
      { axis: "x", pos: 6_000_000, label: "2" },
      // `y` axes are lettered bottom-to-top: y = 4000 mm is the lower line on a y-down plan.
      { axis: "y", pos: 4_000_000, label: "A" },
      { axis: "y", pos: 0, label: "B" },
    ];
    expect(sc.levels.map((l) => l.axes)).toEqual([want, want]);
    expect(validateScene3D(sc)).toEqual([]);
  });

  it("are absent when the plan declares none", () => {
    const sc = sceneOf(twoStoreys(""));
    expect(sc.levels.every((l) => !("axes" in l))).toBe(true);
  });
});
