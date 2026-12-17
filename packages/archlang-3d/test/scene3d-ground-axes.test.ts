/**
 * The Scene3D facts a section builder reads (card DS12): `meta.groundZ` and each level's `axes`.
 *
 * - `meta.groundZ` is the plan's `site { ground <mm> }` on the levels' z: measured from ±0 (the
 *   `datum level` storey's floor, else the lowest storey's), plus that storey's elevation. A plan
 *   with no `ground` gets 0 and the `ground-z-default-0` ledger row.
 * - `axes` are the core's `ResolvedPlan.axes` (`RAxis`), position in µm, label as the core gives it;
 *   a plan that declares none has no `axes` key (never guessed).
 * - Neither reaches the Mesh3D: the row stays with the scene, so the Mesh3D and its GLB of every
 *   corpus plan are what they were (the laneway pins in `mesh.test.ts` and `pins.ts` hold that for
 *   one plan; this file holds the ledger for all of them).
 */
import { describe, expect, it } from "vitest";
import { adaptPlan, buildMesh, GROUND_Z_DEFAULT_RULE, type Scene3D, validateScene3D } from "../src/index.js";
import { EXAMPLES_LIST, STRESS_PLANS, WORLD } from "./corpus.js";

function sceneOf(source: string): Scene3D {
  const r = adaptPlan(source, { world: WORLD });
  if (!r.ok) throw new Error(`refused: ${r.refusal.code}`);
  return r.scene;
}

const storey = (id: string) =>
  `{ wall id=${id} exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }
     room id=r${id} at (0,0) size 6000x4000 label "R" }`;

/** Two storeys of 3000 mm (level 0 and 1), with `extra` written at plan level. */
const twoStoreys = (extra: string) => `plan "G" {
  units mm
  height 3000
${extra}
  level 0 ${storey("a")}
  level 1 ${storey("b")}
}
`;

const DEFAULT_ROW = {
  kind: "site",
  field: "groundZ",
  value: 0,
  provenance: "default",
  rule: GROUND_Z_DEFAULT_RULE,
};

describe("Scene3D meta.groundZ (DS12)", () => {
  it("is 0 and ledgered once when the plan writes no `ground`", () => {
    const sc = sceneOf(twoStoreys(""));
    expect(sc.meta.groundZ).toBe(0);
    expect(sc.meta.assumptions.filter((a) => a.rule === GROUND_Z_DEFAULT_RULE)).toEqual([DEFAULT_ROW]);
  });

  it("is the written `ground` from the lowest storey's floor when no `datum level` is written", () => {
    const sc = sceneOf(twoStoreys("  site { ground -450 }"));
    expect(sc.levels.map((l) => l.elevation)).toEqual([0, 3_000_000]);
    expect(sc.meta.groundZ).toBe(-450_000);
    expect(sc.meta.assumptions.some((a) => a.rule === GROUND_Z_DEFAULT_RULE)).toBe(false);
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

  it("on the corpus: every plan writes no `ground`, so each scene carries 0 and the one row", () => {
    for (const [n, s] of [...EXAMPLES_LIST, ...Object.entries(STRESS_PLANS)]) {
      const sc = sceneOf(s);
      expect(sc.meta.groundZ, n).toBe(0);
      expect(
        sc.meta.assumptions.filter((a) => a.rule === GROUND_Z_DEFAULT_RULE),
        n,
      ).toEqual([DEFAULT_ROW]);
    }
  });

  it("never reaches the Mesh3D ledger, on the default path or with doors in plan pose", () => {
    for (const [n, s] of [...EXAMPLES_LIST, ...Object.entries(STRESS_PLANS)]) {
      const sc = sceneOf(s);
      for (const doors of ["closed", "plan"] as const) {
        expect(
          buildMesh(sc, { doors }).assumptions.some((a) => a.rule === GROUND_Z_DEFAULT_RULE),
          `${n} ${doors}`,
        ).toBe(false);
      }
    }
  });

  it("the validator refuses a millimetre float", () => {
    const sc = structuredClone(sceneOf(twoStoreys("")));
    expect(validateScene3D(sc)).toEqual([]);
    sc.meta.groundZ = 0.5;
    expect(validateScene3D(sc).map((i) => i.path)).toEqual(["/meta/groundZ"]);
  });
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

  it("the validator refuses an unknown axis or an empty label", () => {
    const sc = sceneOf(twoStoreys("  axes { x at 0, 6000 }"));
    const bad = structuredClone(sc);
    bad.levels[0]!.axes![0]!.axis = "z" as "x";
    bad.levels[1]!.axes![1]!.label = "";
    expect(validateScene3D(bad).map((i) => i.path)).toEqual(["/levels/0/axes/0/axis", "/levels/1/axes/1/label"]);
  });
});
