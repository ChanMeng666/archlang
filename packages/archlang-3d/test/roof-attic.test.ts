import { describe, expect, it } from "vitest";
import { adaptPlan, buildMesh, drawView, type Mesh3D, type MeshNode, validateScene3D } from "../src/index.js";
import { checkShells } from "../src/node.js";
import { attic, house, inset, orientations, strip, wing } from "./attic-plans.js";
import { area, facing, inside } from "./probe.js";

function built(src: string) {
  const r = adaptPlan(src);
  if (!r.ok) throw new Error(r.refusal.message);
  expect(validateScene3D(r.scene)).toEqual([]);
  const mesh = buildMesh(r.scene);
  expect(checkShells(mesh).failures).toEqual([]);
  return { mesh, warnings: r.warnings };
}

function node(mesh: Mesh3D, key: string): MeshNode {
  const n = mesh.nodes.find((n) => n.key === key);
  if (!n) throw new Error(key);
  return n;
}

// Plan area from the upward triangles of each shell, in mm².
const areas = (n: MeshNode) =>
  n.shells.map((s) => facing(s, true).reduce((sum, f) => sum + area(f.plan), 0) / 1e6).sort((a, b) => a - b);
const plain = orientations[0][1];
const flat = (src: string) => node(built(src).mesh, "L1/roof:roof");

describe("the assumed slab ends at the declared planes", () => {
  for (const [name, turn] of orientations)
    it(`a carried gable leaves just the wing, ${name}`, () => {
      const { mesh } = built(attic(turn, wing));
      const roof = node(mesh, "L3/roof:roof");
      // The gable's edge is y = -200 - 400. The 5400 × 400 end and two
      // (-600 + 3800) × 400 returns remain. Neither gable wall nor flue gets a lid.
      expect(areas(roof)).toEqual([5400 * 400 + 2 * 3200 * 400]);
      const hit = (x: number, y: number) => {
        const [u, v] = turn(x, y);
        return roof.shells.some((s) => inside(s, [u * 1000, 4_700_000, v * 1000]));
      };
      expect(hit(4000, -601)).toBe(true);
      expect(hit(4000, -599)).toBe(false);
      expect(hit(0, 3500)).toBe(false);
      expect(hit(9000, 3500)).toBe(false);
      expect(hit(2500, 4500)).toBe(false);
      expect(mesh.assumptions.filter((a) => a.rule === "roof-default-footprint")).toMatchObject([
        { id: "L3", value: "wall footprint excluding the area under declared roof planes" },
      ]);
    });

  it("keeps the lid on a separate chimney clear of the planes", () => {
    const { mesh } = built(attic(plain, wing.replaceAll("4300", "-3000").replaceAll("4800", "-2500")));
    // A 600 × 500 centreline ring and 60 mm on each side.
    const roof = node(mesh, "L3/roof:roof");
    expect(areas(roof)).toEqual([720 * 620, 4_720_000]);
    expect(roof.shells.some((s) => inside(s, [2_500_000, 4_700_000, -2_750_000]))).toBe(true);
  });

  it("an overhanging strip splits the slab and an outline without planes takes nothing away", () => {
    const outline = "roof polygon (7000,1000) (8000,1000) (8000,2000) (7000,2000)";
    for (const src of [strip, strip + "\n" + outline, strip + "\n" + strip]) {
      // Outer wall faces at -100 and 10100, roof from 3000 to 5000, depth 6000 + 200.
      expect(areas(flat(house(src)))).toEqual([3100 * 6200, 5100 * 6200]);
    }
  });

  it("a roof inside the footprint cuts a hole", () => {
    const roof = flat(house(inset));
    expect(areas(roof)).toEqual([10200 * 6200 - 2000 * 4000]);
    expect(roof.shells.some((s) => inside(s, [4_000_000, 2_650_000, 3_000_000]))).toBe(false);
  });

  it("ledgers a 0.01 × 6200 mm sliver and keeps the right side", () => {
    const { mesh } = built(house(strip.replaceAll("(3000,", "(-99.99,").replaceAll("(5000,", "(2000,")));
    expect(areas(node(mesh, "L1/roof:roof"))).toEqual([8100 * 6200]);
    expect(mesh.assumptions.filter((a) => a.rule === "roof-default-sliver")).toMatchObject([
      { field: "omitted_mm2", value: 62 },
    ]);
  });

  it("two overlapping roofs cover the house together", () => {
    const { mesh } = built(house(strip.replaceAll("(3000,", "(-500,") + "\n" + strip.replaceAll("(5000,", "(10500,")));
    expect(mesh.nodes.filter((n) => n.kind === "roof" && n.extras.form === "flat")).toEqual([]);
    expect(mesh.assumptions.filter((a) => a.rule === "roof-default-footprint" || a.rule === "roof-flat-150")).toEqual(
      [],
    );
  });

  for (const ask of [
    { kind: "section", at: "A" },
    { kind: "elevation", side: "left" },
  ] as const)
    it(`${ask.kind} distinguishes the assumed slab from the open room between the returns`, () => {
      const src = attic(plain, wing).replace("north up", "north up\nsection A (4500,-6000)->(4500,9000) look east");
      const d = drawView(src, ask);
      if (!d.ok) throw new Error(d.refusal.message);
      expect(d.notes.map((n) => n.en)).toContain(
        "A flat roof is assumed only on the top storey's wall footprint outside the declared roof planes.",
      );
      expect(d.assumptions.filter((a) => a.rule === "section-no-roof-written")).toMatchObject([
        { value: { none_over: ["extra"] } },
      ]);
    });
});
