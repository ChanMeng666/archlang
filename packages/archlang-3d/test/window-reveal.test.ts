/**
 * A window's `reveal` and `frame` in 3D (RM9.1112): not built yet, and said so. The frame stands in the middle of its wall
 * as in the plan without the clauses, and `assumptions` has a row for each such window, which the core's Plan JSON names.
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

const rowsOf = (s: Scene3D) =>
  s.meta.assumptions.flatMap((a) =>
    a.rule.startsWith("window-reveal-") && a.field === "reveal" ? [[a.id, a.rule]] : [],
  );
/** A room with a window that writes the clauses, `w`, and one that does not, `v`. */
const BODY = plan(" reveal outside 100 frame 70").split("\n").slice(2, -2).join("\n");

it("lists the window of each instance of a component placed twice, turned and mirrored too", () => {
  for (const how of ["", " rotate 90", " mirror x"])
    expect(
      rowsOf(
        sceneOf(`plan "P" {
  units mm
  component c() {
${BODY}
  }
  place c() as p at (0,0)
  place c() as q at (20000,0)${how}
}
`),
      ),
      how,
    ).toEqual([
      ["p.w", "window-reveal-omitted"],
      ["q.w", "window-reveal-omitted"],
    ]);
});

it("lists the window on the storey that writes the clauses, and not its namesake on another", () => {
  const storeys = (first: string, second: string) =>
    sceneOf(`plan "S" {
  units mm
  level 0 {
${first}
  }
  level 1 {
${second}
  }
}
`);
  const plain = BODY.replace(" reveal outside 100 frame 70", "");
  const row = ["w", "window-reveal-omitted"];
  expect(rowsOf(storeys(BODY, plain))).toEqual([row]);
  expect(rowsOf(storeys(plain, BODY))).toEqual([row]);
  expect(rowsOf(storeys(BODY, BODY))).toEqual([row, row]);
  expect(rowsOf(storeys(plain, plain))).toEqual([]);
  // `assumptions` does not number its rows' storeys, so which storey is asked is read off the ids.
  const other = BODY.replace("id=w ", "id=up ");
  expect(rowsOf(storeys(plain, other))).toEqual([["up", "window-reveal-omitted"]]);
});

it("says it does not know, where the core cannot write the plan as Plan JSON", () => {
  const nested = (body: string) =>
    sceneOf(`plan "N" {
  units mm
  component inner() {
${body}
  }
  component outer() {
    place inner() as i at (0,0)
  }
  place outer() as o at (0,0)
}
`);
  expect(rowsOf(nested(BODY))).toEqual([
    ["o.i.w", "window-reveal-unknown"],
    ["o.i.v", "window-reveal-unknown"],
  ]);
  expect(rowsOf(nested(BODY.replace(" reveal outside 100 frame 70", "")))).toEqual([]);
});
