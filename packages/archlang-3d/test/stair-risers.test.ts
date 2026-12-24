/**
 * `flight … risers <n>` in the 3D package (card RM9.501, #2262): the written count is the one the solids are
 * built with. By hand, 11 + 2 + 2 = 15 risers up 2745 mm are 183 mm each: ten treads, the landing at
 * 11 × 183 = 2013, one tread at 2196, the landing at 13 × 183 = 2379 and one tread at 2562.
 */
import { describe, expect, it } from "vitest";
import { adaptPlan, buildMesh, type MeshNode, stairRisers, validateScene3D } from "../src/index.js";
import { openEdges, signedVolume } from "../src/node.js";
import { WORLD } from "./corpus.js";

const MM = 1000;
/** The floor's top, which the climb starts from (5 mm over the storey's datum). */
const FLOOR = 5 * MM;
const block = (dir: string, [a, b, c]: string[]): string => `stair id=s dir ${dir} width 1000 {
      flight at (1000,2000) size 1000x2600${a}
      landing at (1000,1000) size 1000x1000
      flight at (2000,1000) size 260x1000${b}
      landing at (2260,1000) size 1000x1000
      flight at (2260,2000) size 1000x260${c}
    }`;
const house = (counts: string[]): string => `plan "Two" {
  units mm
  level 1 "G" height 2745 {
    wall id=w exterior thickness 200 { (0,0) (7000,0) (7000,8000) (0,8000) close }
    room id=r at (0,0) size 7000x8000 label "R" uses hall
    door id=d at (6000,8000) width 900 wall w
    ${block("up", counts)}
  }
  level 2 "U" height 2600 {
    wall id=w2 exterior thickness 200 { (0,0) (7000,0) (7000,8000) (0,8000) close }
    room id=r2 at (0,0) size 7000x8000 label "R" uses hall
    void id=v at (1000,1000) size 2260x3600
    ${block("down", counts)}
  }
}
`;
function sceneOf(src: string) {
  const r = adaptPlan(src, { world: WORLD });
  if (!r.ok) throw new Error(`${r.refusal.code}: ${r.refusal.message}`);
  return r.scene;
}
const treadTops = (n: MeshNode): number[] =>
  n.shells.map((s) => Math.max(...s.positions.filter((_, i) => i % 3 === 1))).sort((a, b) => a - b);

describe("a stair of 11 + 2 + 2 written risers", () => {
  const scene = sceneOf(house([" risers 11", " risers 2", " risers 2"]));
  const mesh = buildMesh(scene);
  const node = mesh.nodes.find((n) => n.kind === "stair" && !n.part)!;

  it("carries the counts on both storeys, in climbing order, and validates", () => {
    expect(scene.levels.map((l) => l.stairs[0]!.flights!.map((f) => f.treads))).toEqual([
      [10, 1, 1],
      [10, 1, 1],
    ]);
    const s = scene.levels[0]!.stairs[0]!;
    expect(stairRisers(s.flights!, s.landings)).toBe(15);
    expect(validateScene3D(scene)).toEqual([]);
  });

  it("builds every step and landing at its riser, closed", () => {
    expect(treadTops(node)).toEqual(Array.from({ length: 14 }, (_, i) => (i + 1) * 183 * MM + FLOOR));
    for (const s of node.shells) {
      expect(openEdges(s)).toBe(0);
      expect(signedVolume(s)).toBeGreaterThan(0);
    }
  });

  it("a count left out is the run's own, and writing that same count builds the same mesh", () => {
    const drawn = sceneOf(house(["", "", ""]));
    expect(drawn.levels[0]!.stairs[0]!.flights!.map((f) => f.treads)).toEqual([9, 2, 2]);
    const same = buildMesh(sceneOf(house([" risers 10", " risers 3", " risers 3"])));
    const solids = (m: typeof mesh) => m.nodes.map((n) => [n.kind, n.shells]);
    expect(solids(same)).toEqual(solids(buildMesh(drawn)));
  });
});
