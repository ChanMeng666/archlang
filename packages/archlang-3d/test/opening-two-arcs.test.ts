/**
 * A doorway across two arcs of different radius is open in 3D too (card RM9.628): the core's cut now goes right
 * through the wall there, and this package builds the wall from the joinery the cut went into.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { adaptPlan, buildMesh } from "../src/index.js";

type XY = [number, number];
const inside = (ring: readonly XY[], [x, y]: XY): boolean => {
  let odd = false;
  ring.forEach(([ax, ay], i) => {
    const [bx, by] = ring[(i + 1) % ring.length]!;
    if (ay > y !== by > y && x < ax + ((y - ay) * (bx - ax)) / (by - ay)) odd = !odd;
  });
  return odd;
};

describe("an opening across two arcs of different radius", () => {
  it("retains the six parallel portal linings of hexagon-pavilion", () => {
    const plan = adaptPlan(readFileSync(new URL("../../../examples/hexagon-pavilion.arch", import.meta.url), "utf8"));
    if (!plan.ok) throw new Error(JSON.stringify(plan));
    const mesh = buildMesh(plan.scene);
    for (const n of mesh.nodes.filter((n) => n.kind === "opening" && n.part === "lining")) {
      for (const shell of n.shells) {
        const radii: number[] = [];
        for (let k = 0; k < shell.positions.length; k += 3) {
          const r = Math.hypot(shell.positions[k]! / 1000 - 8500, shell.positions[k + 1]! / 1000 - 7000);
          radii.push(r);
        }
        expect(Math.min(...radii)).toBeCloseTo(2400, 0);
        expect(Math.max(...radii)).toBeCloseTo(3600, 0);
      }
    }
    expect(
      [...new Set(mesh.nodes.filter((n) => n.kind === "opening" && n.part === "lining").map((n) => n.id))].sort(),
    ).toEqual(["p_n", "p_ne", "p_nw", "p_s", "p_se", "p_sw"]);
  });

  // Radius 2900 then 6000, and the other way round: the skin stood at the outer face, then at the inner one.
  const walls = [
    { run: ["-2900,0", "0,-2900", "6000,3100"], radii: [2900, 6000], far: 6000 },
    { run: ["-6000,3100", "0,-2900", "2900,0"], radii: [6000, 2900], far: 2900 },
  ];
  for (const { run, radii, far } of walls)
    for (const kind of ["door", "window", "opening"])
      it(`leaves no wall in the ${kind}'s hole, radius ${radii.join(" then ")}`, () => {
        const r = adaptPlan(`plan "P" {
  units mm
  grid 0
  wall id=w exterior thickness 300 { (${run[0]}) arc (${run[1]}) radius ${radii[0]} cw arc (${run[2]}) radius ${radii[1]} cw }
  ${kind} id=o at (0,-2900) width 900 wall w
}`);
        if (!r.ok) throw new Error(JSON.stringify(r));
        const body = r.scene.levels[0]!.walls[0]!.body;
        // Across the second arc's wall, 400 mm on from the middle: inside the hole, where the skin was 14 mm thick at one face. 700 mm on: past its jamb.
        const across = (run: number): XY[] =>
          [-146, -70, 0, 70, 146].map((v) => {
            const th = -Math.PI / 2 + run / far;
            return [(far + v) * Math.cos(th) * 1000, (far - 2900 + (far + v) * Math.sin(th)) * 1000];
          });
        const solid = (p: XY): boolean => body.some((b) => inside(b.outer as XY[], p));
        expect(across(400).map(solid)).toEqual([false, false, false, false, false]);
        expect(across(700).map(solid)).toEqual([true, true, true, true, true]);
        expect(buildMesh(r.scene).nodes.length).toBeGreaterThan(2);
      });
});
