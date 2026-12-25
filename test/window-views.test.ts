/** one window 100 mm wider, measured in the plan, the elevation and the schedule: clean; each wrong handoff; hidden, out of view, ambiguous; the page. */

import { readFileSync } from "node:fs";
import { describe as suite, expect, it } from "vitest";
import { revise } from "../scripts/dxf-receiver/door-change.js";
import {
  CHANGE,
  checkViews,
  FAULTS,
  GAPS,
  readElevation,
  readPlan,
  readSchedule,
  source,
  views,
} from "../scripts/dxf-receiver/window-views.js";

const changed = revise(source, CHANGE);
const before = views(source);
const after = views(changed);
const statuses = (v: ReturnType<typeof views>, level: number = CHANGE.level) =>
  checkViews(v, v)
    .rows.filter((r) => r.key.level === level)
    .map((r) => `${r.key.id} ${r.view}: ${r.status}`);
/** A free-standing wall 2 m north of the house, in front of part of the north face. */
const screened = (span: string) =>
  views(
    changed.replace(
      '  level 1 "Ground" {',
      `  level 1 "Ground" {\n    wall id=screen exterior thickness 200 { ${span} }`,
    ),
  );

suite("a window made 100 mm wider, measured in three drawings (RM9.372)", () => {
  it("changes the one window of the one storey", () => {
    const lines = (text: string) => text.split("\n");
    expect(lines(changed).filter((line, i) => line !== lines(source)[i])).toEqual([
      "    window id=w_a at (2000,0) width 1600 wall shell",
    ]);
  });

  it("measures every window in every drawing that shows it, before and after", () => {
    for (const v of [before, after]) expect(checkViews(v, v)).toMatchObject({ ok: true, findings: [] });
    expect(statuses(after)).toEqual([
      "w_a plan L1: measured",
      "w_a north elevation: measured",
      "w_a south elevation: out of view",
      "w_a schedule L1: measured",
      "w_b plan L1: measured",
      "w_b north elevation: measured",
      "w_b south elevation: out of view",
      "w_b schedule L1: measured",
    ]);
  });

  it("reads 1600 for the target and 1500 for the others, in each drawing on its own", () => {
    const ground = after.plans[0]!;
    expect(readPlan(ground.dxf).map((w) => [w.block, w.at, w.wallGap])).toEqual([
      ["WINDOW-1600", [2000, 0], 1600],
      ["WINDOW-1500", [6500, 0], 1500],
    ]);
    expect(
      readSchedule(ground.svg)
        .filter((r) => r.type === "window")
        .map((r) => [r.tag, r.rooms, r.width]),
    ).toEqual([
      ["W01", "Café", 1600],
      ["W02", "书房", 1500],
    ]);
    const north = readElevation(after.elevations[0]!.svg);
    expect(north).toMatchObject({ side: "north", scale: 50 });
    expect(north.width).toBeCloseTo(9200, 0);
    expect(north.marks).toEqual(
      expect.arrayContaining([
        { name: "Ground", elevation: 0 },
        { name: "First", elevation: 2700 },
      ]),
    );
    // Window heads only (2100 above each floor): the frames inside them have lower heads.
    const heads = north.openings.filter((o) => o.headAboveGround === 2100 || o.headAboveGround === 4800);
    expect(heads.map((o) => [o.headAboveGround, Math.round(o.fromLeft[1] - o.fromLeft[0])]).sort()).toEqual(
      [
        [2100, 1500],
        [2100, 1600],
        [4800, 1500],
        [4800, 1500],
      ].sort(),
    );
    const rows = checkViews(after, after).rows.filter((r) => r.view === "north elevation");
    for (const row of rows) expect(row.error).toBeLessThanOrEqual(row.tolerance!);
    // Plan point, facade projection and paper position are three separate records.
    const target = checkViews(after, after).rows.filter((r) => r.key.level === 1 && r.key.id === "w_a");
    expect(target[0]).toMatchObject({ planCoordinate: { at: [2000, 0], width: 1600 } });
    expect(target[1]).toMatchObject({ projection: { width: 1600, headAboveGround: 2100 }, paper: { head: 102.375 } });
  });

  it("leaves the other storey's window of the same id as it was", () => {
    expect(after.plans[1]!.dxf).toBe(before.plans[1]!.dxf);
    expect(after.plans[1]!.svg).toBe(before.plans[1]!.svg);
    expect(statuses(after, 2).filter((s) => s.startsWith("w_a"))).toEqual([
      "w_a plan L2: measured",
      "w_a north elevation: measured",
      "w_a south elevation: out of view",
      "w_a schedule L2: measured",
    ]);
    expect(after.storeys[1]!.windows[0]).toMatchObject({ key: { level: 2, id: "w_a" }, plan: { width: 1500 } });
  });

  it.each([
    [
      "the other window of the same width was widened",
      ["window width in plan", "opening width in elevation", "schedule width"],
    ],
    ["the schedule is the earlier one", ["schedule width"]],
    ["one opening is left out of the plan", ["window missing in plan"]],
    ["one opening is left out of the elevation", ["opening missing in elevation"]],
    ["the elevation is mirrored", ["opening missing in elevation"]],
    ["the south sheet is handed in as the north one", ["wrong view", "opening missing in elevation"]],
  ])("fails when %s", (fault, expected) => {
    const found = checkViews(after, FAULTS[fault]!(after, before)).findings;
    // Leave the digests out: each view must fail by what was measured in it.
    const measured = [...new Set(found.map((f) => f.what))].filter((what) => what !== "not this source's drawing");
    expect(measured).toEqual(expected);
    expect(found.some((f) => f.what === "not this source's drawing")).toBe(true);
  });

  it("covers every planted fault, and each names the target", () => {
    expect(Object.keys(FAULTS)).toHaveLength(6);
    for (const plant of Object.values(FAULTS)) {
      const subjects = checkViews(after, plant(after, before)).findings.map((f) => f.subject);
      expect(subjects.some((s) => s.startsWith("L1/window:w_a in "))).toBe(true);
    }
  });

  it("lists a window behind a wall as hidden, not as measured and not as failed", () => {
    const all = screened("(1000,-2000) (3000,-2000)");
    expect(checkViews(all, all).findings).toEqual([]);
    expect(statuses(all)).toContain("w_a north elevation: occluded");
    expect(statuses(all)).toContain("w_b north elevation: measured");
    expect(statuses(screened("(2000,-2000) (3500,-2000)"))).toContain("w_a north elevation: partly occluded");
    // A wall whose face ends exactly at the window's edge: the sheet draws one line for both, so the
    // window is listed as partly hidden. One millimetre clear of it, the window is measured.
    expect(statuses(screened("(0,-2000) (1100,-2000)"))).toContain("w_a north elevation: partly occluded");
    const clear = screened("(0,-2000) (1099,-2000)");
    expect(checkViews(clear, clear).findings).toEqual([]);
    expect(statuses(clear)).toContain("w_a north elevation: measured");
  });

  it("calls two windows of one room ambiguous in the schedule, and still measures them elsewhere", () => {
    const twins = views(
      changed
        .replace("window id=w_b at (6500,0)", "window id=w_b at (3000,0)")
        .replace("window id=w_a at (2000,0)", "window id=w_a at (900,0)"),
    );
    const check = checkViews(twins, twins);
    expect(check.findings).toEqual([]);
    expect(check.rows.filter((r) => r.status === "ambiguous").map((r) => [r.key.id, r.view, r.candidates])).toEqual([
      ["w_a", "schedule L1", ["W01", "W02"]],
      ["w_b", "schedule L1", ["W01", "W02"]],
    ]);
    expect(statuses(twins).filter((s) => s.includes("elevation: measured"))).toHaveLength(2);
  });

  it("says on its page what each drawing lacks, and what was not read", () => {
    const page = readFileSync("scripts/dxf-receiver/WINDOW-VIEWS.md", "utf8");
    expect(page).toContain("node --import tsx scripts/dxf-receiver/window-views.ts");
    for (const fault of Object.keys(FAULTS)) expect(page.toLowerCase()).toContain(fault.toLowerCase());
    for (const status of ["out of view", "occluded", "partly occluded", "ambiguous"]) expect(page).toContain(status);
    expect(GAPS.notRead.length).toBeGreaterThan(0);
    expect(page).toContain("No section is read");
  });
});
