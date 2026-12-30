/** RM9.833: drawing, terrain and mesh conventions at shared boundaries. */
import { expect, it } from "vitest";
import { num } from "../src/drawing/svg.js";
import { areaOf } from "../src/mesh/roof.js";
import { signedArea2 } from "../src/roofplan/geometry.js";
import { boxOf, meet } from "../src/scene3d/terrain.js";
import type { Pt } from "../src/scene3d/types.js";

it("prints half micrometres away from zero and suppresses negative zero", () => {
  expect([-1.2345, -0.0005, -0.0001, -0, 0.0005, 1.2345].map(num)).toEqual([
    "-1.235",
    "-0.001",
    "0",
    "0",
    "0.001",
    "1.235",
  ]);
});

it("keeps winding for faces, subtracts holes for roofs and includes a touching corner", () => {
  const outer: Pt[] = [
    [-2, -1],
    [2, -1],
    [6, -1],
    [6, 5],
    [-2, 5],
  ];
  const hole: Pt[] = [
    [0, 0],
    [0, 3],
    [2, 3],
    [2, 0],
  ];
  expect(signedArea2(outer)).toBe(96);
  expect(signedArea2(hole)).toBe(-12);
  expect(areaOf({ outer, holes: [hole] })).toBe(42);
  expect(areaOf({ outer: [...outer].reverse(), holes: [[...hole].reverse()] })).toBe(42);
  const box = boxOf(outer);
  expect(box).toEqual([-2, -1, 6, 5]);
  expect(meet(box, [6, 5, 8, 9])).toBe(true);
  expect(meet(box, [7, 5, 8, 9])).toBe(false);
});
