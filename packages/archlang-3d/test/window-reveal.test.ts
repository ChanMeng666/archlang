/**
 * A window's `reveal` and `frame` in 3D (RM9.1112): not built yet, and said so. The frame stands in the middle of its wall
 * as in the plan without the clauses, and `assumptions` has a row for each such window.
 */
import { expect, it } from "vitest";
import { adaptPlan, type Scene3D } from "../src/index.js";

const plan = (clauses: string): string => `plan "F" {
  units mm
  room id=a at (0,0) size 4000x4000
  walls from rooms exterior 480 partition 100
  window id=w on a.top at center width 1200${clauses}
  window id=v on a.bottom at center width 1200
}
`;

function sceneOf(source: string): Scene3D {
  const r = adaptPlan(source);
  if (!r.ok) throw new Error(`refused: ${r.refusal.code}`);
  return r.scene;
}

it.each([" reveal outside 100", " reveal outside 100 frame 70", " frame 70"])(
  "lists the window that writes%s",
  (clauses) => {
    const rows = (s: Scene3D) => s.meta.assumptions.filter((a) => a.rule === "window-reveal-omitted");
    expect(rows(sceneOf(plan("")))).toEqual([]);
    expect(rows(sceneOf(plan(clauses)))).toEqual([
      {
        kind: "window",
        id: "w",
        field: "reveal",
        value: "`reveal` and `frame` are not built: the frame stands in the middle of its wall, at the default depth",
        provenance: "authored",
        rule: "window-reveal-omitted",
      },
    ]);
    // Spans apart, the clauses being longer than nothing.
    const levels = (src: string) => JSON.stringify(sceneOf(src).levels, (k, v) => (k === "span" ? undefined : v));
    expect(levels(plan(clauses))).toBe(levels(plan("")));
  },
);
