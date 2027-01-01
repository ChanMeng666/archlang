/** The reported storey must reach the mesh through the public core adapter. */
import { it, expect } from "vitest";
import { adaptPlan, buildMesh } from "../src/index.js";
import { axisSurvey as survey, axisTwin as twin } from "../../../test/helpers/haus-plans.js";

function geometry(src: string) {
  const out = adaptPlan(src);
  if (!out.ok) throw new Error(out.refusal.code);
  const level = out.scene.levels[0]!;
  const nodes = buildMesh(out.scene).nodes;
  return {
    floors: level.floors.map((f) => [f.id, f.polygon]),
    walls: level.walls.map((w) => [w.id, w.body]),
    solids: nodes.filter((n) => n.kind === "floor" || n.kind === "wall").map((n) => [n.kind, n.id, n.shells]),
  };
}

it("takes the kitchen finish to the six axes, preserving both doorway cuts and the wall bodies", () => {
  const got = geometry(survey);
  expect(got.floors).toHaveLength(3);
  expect(got.walls).toHaveLength(7);
  expect(got.solids.length).toBeGreaterThanOrEqual(10);
  expect(got).toEqual(geometry(twin));
});
