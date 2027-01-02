/**
 * A room's `floor_offset` in 3D (RM9.975): not drawn yet, and said so. The preview stands every room on its storey's
 * floor, so the scene is the one of the plan without the clause, and `assumptions` has a row for each such room.
 */
import { expect, it } from "vitest";
import { adaptPlan, type Scene3D } from "../src/index.js";

const plan = (a: string, b: string): string => `plan "F" {
  units mm
  height 3000
  room id=a at (0,0) size 4000x4000${a}
  room id=b at (4000,0) size 4000x4000${b}
  walls from rooms exterior 200 partition 100
}
`;

function sceneOf(source: string): Scene3D {
  const r = adaptPlan(source);
  if (!r.ok) throw new Error(`refused: ${r.refusal.code}`);
  return r.scene;
}

it("lists each room whose floor the preview leaves on the storey's", () => {
  const rows = (s: Scene3D) => s.meta.assumptions.filter((a) => a.rule === "room-floor-offset-omitted");
  expect(rows(sceneOf(plan("", "")))).toEqual([]);
  expect(rows(sceneOf(plan(" floor_offset 0", " floor_offset 300")))).toEqual([
    {
      kind: "floor",
      id: "b",
      field: "floor_offset",
      value: "300 mm, not drawn: the room's floor, doors and windows stand on the storey floor",
      provenance: "authored",
      rule: "room-floor-offset-omitted",
    },
  ]);
  // Spans apart, the clause being longer than nothing.
  const levels = (src: string) => JSON.stringify(sceneOf(src).levels, (k, v) => (k === "span" ? undefined : v));
  expect(levels(plan("", " floor_offset 300"))).toBe(levels(plan("", "")));
});
