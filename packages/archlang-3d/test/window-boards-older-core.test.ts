import { compile, resolvePlan, windowFloorSide } from "@chanmeng666/archlang";
import { expect, it, vi } from "vitest";
import { adaptPlan, buildMesh } from "../src/index.js";

// Cores 1.89 and 1.90 read a room on the wall face its written lengths meet (`_contact`) here.
vi.mock("@chanmeng666/archlang", async (importOriginal) => {
  const core = await importOriginal<typeof import("@chanmeng666/archlang")>();
  const older: typeof core.windowFloorSide = (elements) =>
    core.windowFloorSide(
      elements.map((e) => (e.kind === "room" && e._contact ? { ...e, ...e._contact, _contact: undefined } : e)),
    );
  return { ...core, windowFloorSide: older };
});

it("reads the rooms as drawn on a core whose windowFloorSide does not (RM9.954)", () => {
  // Drawn, the floor is 8 mm off the face of the wall. Written, it is on it.
  const src = `plan "older" { grid 0
    wall id=w exterior thickness 16in { (0,8ft) (6000,8ft) }
    room id=a at (0,8ft+8in+20*0.0625in-1.25in) size 6000x100
    window id=x on w at 50% width 1200
  }`;
  const { elements } = resolvePlan(src).ir!;
  const window = elements.find((e) => e.kind === "window")!;
  // The older reading, and the plan, which draws no sill.
  expect(windowFloorSide(elements)(window)).toBe(1);
  const nodes = compile(src).scene!.nodes.filter((n) => n.layer === "windows");
  expect(nodes.length).toBeGreaterThan(0);
  expect(nodes.some((n) => n.prim.t === "polygon" && n.paint.fill === "none")).toBe(false);
  const r = adaptPlan(src);
  if (!r.ok) throw new Error(r.refusal.message);
  expect(r.scene.levels[0]!.openings[0]).not.toHaveProperty("floorSide");
  expect(
    buildMesh(r.scene)
      .nodes.filter((n) => n.kind === "window")
      .map((n) => n.part),
  ).toEqual(["frame", "glass"]);
});
