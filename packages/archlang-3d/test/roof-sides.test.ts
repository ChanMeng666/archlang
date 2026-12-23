/**
 * A gable whose two sides have values of their own (card RM9.207), as the 3D package reads it: which side's eaves the
 * plan leaves to the storey, on the roof plan and in the ledger, and a wing joined to such a house, which has a
 * `verge` too. Every plan is also read in its eight positions on the page (`turned-plan.ts`), and every expected
 * number is worked out here from the plan's own figures.
 */
import { describe, expect, it } from "vitest";
import { TURNS, turnedPlan, turnedSide } from "../../../test/helpers/turned-plan.js";
import { adaptPlan, buildMesh, type Mesh3D, type Scene3D, validateScene3D } from "../src/index.js";
import { checkShells } from "../src/node.js";
import { drawRoofPlan } from "../src/roofplan/draw.js";
import { facing, heightAt } from "./probe.js";

const tan = (d: number): number => Math.tan((d * Math.PI) / 180);

describe("eaves written on one side of a gable alone", () => {
  const house = (planes: string) => `plan "House" {
  units mm
  height 2600
  wall id=main exterior thickness 400 { (0,0) (9000,0) (9000,7000) (0,7000) close }
  roof overhang 400 wall main ridge x pitch 30 ${planes}
}`;
  const read = (src: string) => {
    const d = drawRoofPlan(src);
    if (!d.ok) throw new Error(d.refusal.message);
    return {
      notes: d.notes.map((n) => n.en).filter((n) => n.includes("eaves height")),
      rows: d.assumptions.filter((a) => a.rule === "roof-eaves-storey-height").map((a) => [a.field, a.value]),
    };
  };
  const SHEET = { up: "top", right: "right", down: "bottom", left: "left" } as const;

  it("the note and the ledger name the side left to the storey, wherever it is on the sheet", () => {
    for (const [how, turn] of TURNS) {
      const side = SHEET[turnedSide("down", turn)];
      const { notes, rows } = read(turnedPlan(house("up eaves 3000"), turn));
      expect(notes, how).toHaveLength(1);
      expect(notes[0], how).toContain(
        `Roof roof_1 writes no eaves height for its side toward the ${side} of the sheet; the storey's 2600 mm is taken there.`,
      );
      expect(rows, how).toEqual([["eaves_mm", { side, height_mm: 2600 }]]);
    }
    // With neither side's written the roof is named whole, as before, and with both there is nothing to say.
    expect(read(house("up pitch 35"))).toEqual({
      notes: [expect.stringContaining("Roof roof_1 writes no eaves height; the storey's 2600 mm is taken.")],
      rows: [["eaves_mm", 2600]],
    });
    expect(read(house("up eaves 3000 down eaves 2800"))).toEqual({ notes: [], rows: [] });
  });
});

describe("a wing joined to a house whose sides differ, with a `verge`", () => {
  /** Walls 400: the house y 4000 to 11000, the wing on its north, x 4000 to 9000. */
  const HOUSE = `plan "House with a wing" {
  units mm
  height 2600
  wall id=main exterior thickness 400 { (0,4000) (9000,4000) (9000,11000) (0,11000) close }
  wall id=wing exterior thickness 400 { (4000,0) (9000,0) (9000,4000) (4000,4000) close }
  roof overhang 400 verge 500 wall main ridge x pitch 37 eaves 1250 up pitch 40 eaves 1400
  roof overhang 350 wall wing ridge y pitch 22 eaves 2600
}`;
  const north = (y: number): number => 1400 + (y - 3800) * tan(40);
  const mainTop = (y: number): number => Math.min(north(y), 1250 + (11200 - y) * tan(37));
  const wingTop = (x: number): number => 2600 + (2700 - Math.abs(x - 6500)) * tan(22);
  const [WEST, EAST] = [3800 - 350, 9200 + 350];
  /** Where the north face is as high as \`z\`. */
  const reach = (z: number): number => 3800 + (z - 1400) / tan(40);

  function built(src: string): { scene: Scene3D; mesh: Mesh3D } {
    const r = adaptPlan(src);
    if (!r.ok) throw new Error(r.refusal.message);
    expect(validateScene3D(r.scene)).toEqual([]);
    return { scene: r.scene, mesh: buildMesh(r.scene) };
  }

  it("the shells are closed, the ledger has both valleys, and the roof is the higher plane out to the verge", () => {
    const [foot, head] = [reach(wingTop(WEST)), reach(wingTop(6500))];
    expect(foot).toBeCloseTo(5061.58, 2);
    expect(head).toBeCloseTo(6530.15, 2);
    for (const [how, turn] of TURNS) {
      const { scene, mesh } = built(turnedPlan(HOUSE, turn));
      expect(checkShells(mesh).failures, how).toEqual([]);

      const [main, wing] = scene.levels[0]!.roofs;
      const rows = scene.meta.assumptions.filter((a) => a.rule === "roof-valley-from-planes");
      expect(
        rows.map((a) => [a.id, a.field, (a.value as { main: string }).main]),
        how,
      ).toEqual([
        [wing!.id, "valley_1", main!.id],
        [wing!.id, "valley_2", main!.id],
      ]);
      // Each valley from its foot to the ridge's end, both ends at the wing's own height.
      const ends = rows.flatMap((a) => {
        const { line_um, z_um } = a.value as { line_um: [number, number][]; z_um: number[] };
        return line_um.map(([x, y], i) => [x, y, z_um[i]!] as const);
      });
      expect(ends, how).toHaveLength(4);
      for (const [x, y, count] of [
        [WEST, foot, 1],
        [6500, head, 2],
        [EAST, foot, 1],
      ] as const) {
        const [px, py] = turn(x, y).map((v) => v * 1000) as [number, number];
        const here = ends.filter((e) => Math.hypot(e[0] - px, e[1] - py) < 2);
        expect(here, `${how}, ${x}`).toHaveLength(count);
        for (const e of here) expect(Math.abs(e[2] - wingTop(x) * 1000), `${how}, ${x}`).toBeLessThan(2);
      }

      // The outline runs 500 past the gable ends, x -200 and 9200, and 400 past the eaves walls.
      const corners = [turn(-700, 3400), turn(9700, 11600)].map((p) => p.map((v) => v * 1000)) as [number, number][];
      for (const k of [0, 1] as const) {
        const at = main!.ring.map((p) => p[k]);
        expect([Math.min(...at), Math.max(...at)], how).toEqual(corners.map((c) => c[k]).sort((a, b) => a - b));
      }
      const faces = mesh.nodes
        .filter((n) => n.kind === "roof")
        .flatMap((n) => n.shells)
        .flatMap((s) => facing(s, true));
      const top = (x: number, y: number): number => {
        const [px, py] = turn(x, y);
        return Math.max(...faces.map((f) => heightAt(f, [px * 1000 + 0.3, py * 1000 + 0.7], true))) / 1000;
      };
      for (const x of [-690, -333, 1777, 3440, 3460, 5011, 6503, 8191, 9540, 9560, 9690])
        for (let y = 3911; y < 11500; y += 397) {
          const want = x > WEST && x < EAST ? Math.max(mainTop(y), wingTop(x)) : mainTop(y);
          expect(Math.abs(top(x, y) - (y < 7300 ? want : mainTop(y))), `${how}, ${x},${y}`).toBeLessThan(0.02);
        }
      for (const x of [-710, 9710]) expect(top(x, 6000), how).toBe(-Infinity);
    }
  });
});
