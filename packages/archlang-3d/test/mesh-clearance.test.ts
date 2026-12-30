/** Physical clearances in the finished mesh (RM9.782). All expected dimensions are in mm. */
import { expect, it } from "vitest";
import { checkShells, signedVolume } from "../src/check/verify.js";
import { adaptPlan, buildMesh, type Shell } from "../src/index.js";
import { inside } from "./probe.js";

function built(source: string) {
  const result = adaptPlan(source);
  if (!result.ok) throw new Error(result.refusal.message);
  const mesh = buildMesh(result.scene);
  expect(checkShells(mesh).failures).toEqual([]);
  const shells = (kind: string, id?: string, part?: string) =>
    mesh.nodes
      .filter((n) => n.kind === kind && (!id || n.id === id) && n.part === part)
      .flatMap((n) => n.shells);
  return { shells, ledger: mesh.assumptions };
}

const volume = (shells: Shell[]) => shells.reduce((sum, s) => sum + signedVolume(s), 0) / 1e9;

it("cuts both wells in either order, including the square inside the L's notch", () => {
  const a = "void id=a polygon (500,500) (3500,500) (3500,1500) (1500,1500) (1500,3500) (500,3500)";
  const b = "void id=b at (1900,1900) size 1200x1200";
  for (const holes of [[a, b], [b, a]]) {
    const { shells, ledger } = built(`plan "Wells" {
      wall id=w exterior thickness 200 { (0,0) (6000,0) (6000,2500) (5000,2500) (5000,4000) (0,4000) close }
      room id=r polygon (0,0) (6000,0) (6000,2500) (5000,2500) (5000,4000) (0,4000)
      ${holes.join("\n      ")}
    }`);
    // The notch in the floor removes 1000 × 1500. The two wells remove 5 m² and 1.44 m².
    expect(volume(shells("slab"))).toBeCloseTo(3_620_000_000, 3);
    expect(volume(shells("floor", "r"))).toBeCloseTo(80_300_000, 3);
    expect(ledger.filter((a) => a.rule === "void-not-cut-non-rect")).toEqual([]);
    for (const [kind, y] of [["slab", -100], ["floor", 2]] as const) {
      const filled = (z: number) => shells(kind).some((s) => inside(s, [2500000, y * 1000, z * 1000]));
      expect([filled(1000), filled(1700), filled(2600)]).toEqual([false, true, false]);
    }
  }
});
