/** RM9.1106 (#2858): a measured wall against another is as long in the mesh as its written points. */
import { expect, it } from "vitest";
import { adaptPlan, buildMesh } from "../src/index.js";

it("stops the lining's solid on y 5493 and at the face of the wall across it", () => {
  const out = adaptPlan(`plan "Haus" {
  units mm
  wall id=e exterior thickness 660 face left { (7520,0) (7520,8120) }
  wall id=s exterior thickness 720 face right { (0,8120) (7520,8120) }
  wall id=v partition thickness 160 face left { (6860,5493) (6860,7400) }
}`);
  if (!out.ok) throw new Error(out.refusal.code);
  const wall = buildMesh(out.scene).nodes.find((n) => n.kind === "wall" && n.id === "v")!;
  const at = (axis: 0 | 2): number[] => {
    const all = wall.shells.flatMap(({ positions }) => [...positions].filter((_, i) => i % 3 === axis));
    return [Math.min(...all), Math.max(...all)];
  };
  // Micrometres, with up as the second axis. The thicker walls own what they share with it.
  expect([at(0), at(2)]).toEqual([
    [6700000, 6860000],
    [5493000, 7400000],
  ]);
});
