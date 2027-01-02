/**
 * A door's own `leaf` in 3D (#2857): the leaf is built as wide as the plan says, closed and open. The door frame beside
 * it is not built, and `assumptions` has a row for each such door.
 */
import { expect, it } from "vitest";
import { adaptPlan, buildMesh, type Scene3D } from "../src/index.js";

const body = (kind: string, clauses: string): string => `
  room id=a at (0,0) size 6000x4000
  walls from rooms exterior 200 partition 100
  door id=d ${kind} on a.top at center width 1800${clauses}
  door id=e on a.bottom at center width 900
`;
const plan = (kind: string, clauses: string): string => `plan "L" {\n  units mm${body(kind, clauses)}}\n`;
function sceneOf(source: string): Scene3D {
  const r = adaptPlan(source);
  if (!r.ok) throw new Error(`refused: ${r.refusal.code}`);
  return r.scene;
}
const rows = (s: Scene3D) => s.meta.assumptions.filter((a) => a.rule === "door-leaf-frame-omitted");

/** How far the door's leaves run in x and in z, mm. */
function spans(s: Scene3D, doors: "closed" | "plan"): [number, number] {
  const ps = buildMesh(s, { doors })
    .nodes.filter((n) => n.key === "L1/door:d")
    .flatMap((n) => n.shells.flatMap((h) => [...h.positions]));
  const run = (axis: number): number => {
    const vs = ps.filter((_, i) => i % 3 === axis);
    return (Math.max(...vs) - Math.min(...vs)) / 1000;
  };
  return [run(0), run(2)];
}

it.each([
  ["hinged", 1638, 1638],
  ["double", 826, 1652],
])("builds the leaves of a %s door as wide as `leaf` says, and says that no frame is", (kind, leaf, across) => {
  const [without, written] = [plan(kind, ""), plan(kind, ` leaf ${leaf}`)].map(sceneOf) as [Scene3D, Scene3D];
  expect(rows(without)).toEqual([]);
  expect(spans(without, "closed")[0]).toBe(1800);
  expect(rows(written)).toEqual([
    {
      kind: "door",
      id: "d",
      field: "leaf",
      value: `built ${leaf} mm wide, as \`leaf\` says: the opening stays open beside it, where no door frame is built`,
      provenance: "authored",
      rule: "door-leaf-frame-omitted",
    },
  ]);
  expect(spans(written, "closed")[0]).toBe(across);
  expect(spans(written, "plan")[1]).toBe(leaf);
});

it("has no row for a leaf that fills the opening or a `clear opening` alone, and one for each placed copy", () => {
  expect(rows(sceneOf(plan("hinged", " leaf 1800")))).toEqual([]);
  expect(rows(sceneOf(plan("double", " leaf 900")))).toEqual([]);
  expect(rows(sceneOf(plan("hinged", " clear opening 1500")))).toEqual([]);
  const twice = `plan "P" {
  units mm
  component c() {${body("hinged", " leaf 1638")}  }
  place c() as p at (0,0)
  place c() as q at (20000,0) mirror x
}
`;
  expect(rows(sceneOf(twice)).map((r) => r.id)).toEqual(["p.d", "q.d"]);
});
