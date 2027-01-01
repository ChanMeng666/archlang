import { expect, it, vi } from "vitest";
import { adaptPlan, buildMesh, insideOf } from "../src/index.js";

// A missing namespace member reads as undefined on an older peer.
vi.mock("@chanmeng666/archlang", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@chanmeng666/archlang")>()),
  windowFloorSide: undefined,
}));

it("uses the mesh floor on a core without windowFloorSide", () => {
  for (const narrow of [true, false]) {
    const room = narrow
      ? "polygon (360,3000) arc (5640,3000) radius 2640 cw (5340,3000) arc (660,3000) radius 2340 ccw"
      : "circle at (3000,3000) radius 2640";
    const r = adaptPlan(`plan "fallback" {
      wall id=w exterior thickness 720 { (6000,3000) arc (0,3000) radius 3000 ccw }
      room id=a ${room}
      window id=x on w at 51% width 800
    }`);
    if (!r.ok) throw new Error(r.refusal.message);
    const lv = r.scene.levels[0]!;
    const o = lv.openings[0]!;
    expect(o).not.toHaveProperty("floorSide");
    expect(insideOf(o, 720000, lv)).toBe(narrow ? null : -1);
    expect(buildMesh(r.scene).nodes.filter((n) => n.part === "sill")).toHaveLength(narrow ? 0 : 1);
  }
});
