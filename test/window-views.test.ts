/** one window 100 mm wider, measured in the plan, the elevation and the schedule: clean; each wrong handoff; extra openings; walls in front by height and direction; decimals; unreadable drawings; the dist gate; the page. */

import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe as suite, expect, it } from "vitest";
// @ts-expect-error — a zero-dep .mjs script with no type declarations.
import { noteReading, stamp } from "../scripts/dist-fresh.mjs";
import { editEntities, revise } from "../scripts/dxf-receiver/door-change.js";
import { buildFirst } from "../scripts/dxf-receiver/window-check.js";
import {
  CHANGE,
  checkViews,
  FAULTS,
  GAPS,
  readElevation,
  readPlan,
  readSchedule,
  report,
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
/** A free-standing wall north of the house, in front of part of the north face. */
const screened = (span: string, height = "") =>
  views(
    changed.replace(
      '  level 1 "Ground" {',
      `  level 1 "Ground" {\n    wall id=screen exterior thickness 200 ${height}{ ${span} }`,
    ),
  );
const measured = (found: { what: string }[]) =>
  [...new Set(found.map((f) => f.what))].filter((what) => what !== "not this source's drawing").sort();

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
    expect(readPlan(ground.dxf).map((w) => [w.block, w.at, w.blockWidth, w.wallGap, w.scale])).toEqual([
      ["WINDOW-1600", [2000, 0], 1600, 1600, [1, 1]],
      ["WINDOW-1500", [6500, 0], 1500, 1500, [1, 1]],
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
    expect(target[0]).toMatchObject({ planCoordinate: { at: [2000, 0], blockWidth: 1600, wallGap: 1600 } });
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
      ["opening width in elevation", "schedule width", "window width in plan"],
    ],
    ["the schedule is the earlier one", ["schedule width"]],
    ["the plan keeps the earlier window block", ["window width in plan"]],
    ["one opening is left out of the plan", ["window missing in plan"]],
    ["one opening is left out of the elevation", ["opening missing in elevation"]],
    ["the elevation is mirrored", ["opening missing in elevation", "opening unexpected in elevation"]],
    [
      "the south sheet is handed in as the north one",
      ["opening missing in elevation", "opening unexpected in elevation", "wrong view"],
    ],
  ])("fails when %s", (fault, expected) => {
    const found = checkViews(after, FAULTS[fault]!(after, before)).findings;
    // Leave the digests out: each view must fail by what was measured in it.
    expect(measured(found)).toEqual(expected);
    expect(found.some((f) => f.what === "not this source's drawing")).toBe(true);
  });

  it("covers every planted fault, each names the target, and the report judges them without the digest", () => {
    expect(Object.keys(FAULTS)).toHaveLength(7);
    for (const plant of Object.values(FAULTS)) {
      const subjects = checkViews(after, plant(after, before)).findings.map((f) => f.subject);
      expect(subjects.some((s) => s.startsWith("L1/window:w_a in ") || s === "Café in schedule L1")).toBe(true);
    }
    const result = report();
    expect(result.ok).toBe(true);
    for (const caught of Object.values(result.faults)) {
      expect(caught.length).toBeGreaterThan(0);
      expect(caught).not.toContain("not this source's drawing");
    }
  });

  it("reads the width the window block draws, apart from the gap in the wall", () => {
    const swapped = FAULTS["the plan keeps the earlier window block"]!(after, before);
    const check = checkViews(after, swapped);
    expect(check.findings.filter((f) => f.what === "window width in plan")).toEqual([
      {
        what: "window width in plan",
        subject: "L1/window:w_a in plan L1",
        detail: "block WINDOW-1500 draws 1500 mm, wall gap 1600 mm, source 1600 mm",
      },
    ]);
    expect(check.rows.find((r) => r.key.level === 1 && r.key.id === "w_a" && r.view === "plan L1")!.status).toBe(
      "failed",
    );
    const stretched = {
      ...after,
      plans: after.plans.map((p) =>
        p.level === 1
          ? {
              ...p,
              dxf: editEntities(p.dxf, (r) =>
                r.type === "INSERT" && r.pairs.some(([c, v]) => c === 2 && v === "WINDOW-1600")
                  ? { ...r, pairs: [...r.pairs, [41, "2"]] }
                  : r,
              ),
            }
          : p,
      ),
    };
    expect(measured(checkViews(after, stretched).findings)).toEqual(["window scaled in plan"]);
  });

  it("measures both panes independently of the sill, block name and wall gap", () => {
    const dxf = after.plans[0]!.dxf.replaceAll("\r\n", "\n");
    const line = (y: number, half: number) => `\n10\n-${half}\n20\n${y}\n11\n${half}\n21\n${y}\n`;
    // The sill extends 40 mm past each jamb. Even a longer sill leaves both panes unchanged.
    const sill = dxf.replace(line(140, 840), line(140, 900));
    expect(sill).not.toBe(dxf);
    expect(readPlan(sill)[0]).toMatchObject({ blockWidth: 1600, wallGap: 1600 });
    const one = dxf.replace(line(-25, 800), line(-25, 750));
    expect(readPlan(one)[0]).toMatchObject({ blockWidth: null, wallGap: 1600 });
    const both = one.replace(line(25, 800), line(25, 750));
    expect(readPlan(both)[0]).toMatchObject({ block: "WINDOW-1600", blockWidth: 1500, wallGap: 1600 });
    const wrong = { ...after, plans: [{ ...after.plans[0]!, dxf: both }, ...after.plans.slice(1)] };
    expect(measured(checkViews(after, wrong).findings)).toEqual(["window width in plan"]);
  });

  it("reports a window nobody wrote, in the plan, the elevation and the schedule", () => {
    const extra = views(
      changed.replace(
        "    stair id=stair at (7900,1400) size 900x3250 dir up",
        "    window id=w_c at (8200,0) width 600 wall shell\n    stair id=stair at (7900,1400) size 900x3250 dir up",
      ),
    );
    expect(extra.storeys[0]!.windows).toHaveLength(3);
    const found = checkViews(after, extra).findings.filter((f) => f.what !== "not this source's drawing");
    expect(found.map((f) => [f.what, f.subject])).toEqual([
      ["window unexpected in plan", "WINDOW-600 in plan L1"],
      ["schedule row unexpected", "书房 in schedule L1"],
      ["opening unexpected in elevation", "L1 in north elevation"],
    ]);
    // The outside door on the south face has the head height of a window: it is known, not unexpected.
    expect(after.storeys[0]!.alsoDrawn.south).toEqual([[1550, 2450]]);
  });

  it("measures a width and a position that are not whole millimetres", () => {
    const odd = views(
      changed.replace("window id=w_b at (6500,0) width 1500", "window id=w_b at (6500.3,0) width 1500.2"),
    );
    const check = checkViews(odd, odd);
    expect(check.findings).toEqual([]);
    expect(readPlan(odd.plans[0]!.dxf)[1]).toMatchObject({ block: "WINDOW-1500P2", blockWidth: 1500.2 });
    // The wall gap is a difference of two written coordinates: 1500.2 only within the written precision.
    expect(readPlan(odd.plans[0]!.dxf)[1]!.wallGap).not.toBe(1500.2);
    expect(readPlan(odd.plans[0]!.dxf)[1]!.wallGap).toBeCloseTo(1500.2, 6);
    expect(readSchedule(odd.plans[0]!.svg).find((r) => r.tag === "W02")).toMatchObject({ widthText: "1500.2" });
    expect(statuses(odd).filter((s) => s.startsWith("w_b"))).toEqual([
      "w_b plan L1: measured",
      "w_b north elevation: measured",
      "w_b south elevation: out of view",
      "w_b schedule L1: measured",
    ]);
  });

  it("checks each elevation's storey marks against the source's storeys", () => {
    const raised = {
      ...after,
      elevations: after.elevations.map((e) => ({ ...e, svg: e.svg.replace("+2.700 First", "+2.900 First") })),
    };
    expect(raised.elevations[0]!.svg).not.toBe(after.elevations[0]!.svg);
    expect(measured(checkViews(after, raised).findings)).toEqual(["storey mark in elevation"]);
  });

  it("turns a drawing it cannot read into a finding, never a throw", () => {
    const broken = {
      ...after,
      elevations: after.elevations.map((e) => ({ ...e, svg: "<svg/>" })),
      plans: after.plans.map((p) => ({ ...p, dxf: p.dxf.slice(0, Math.floor(p.dxf.length / 2)), svg: "" })),
    };
    const check = checkViews(after, broken);
    expect(check.ok).toBe(false);
    expect(check.findings.filter((f) => f.what === "cannot read").map((f) => f.subject)).toEqual([
      "north elevation",
      "south elevation",
      "plan L1 (DXF)",
      "plan L2 (DXF)",
    ]);
    expect(measured(check.findings)).toEqual(["cannot read", "schedule row missing", "window missing in plan"]);
    expect(checkViews(after, { ...after, plans: [], elevations: [] }).ok).toBe(false);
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

  it("lets a wall hide only what it is tall enough to hide", () => {
    // The window's sill is at 900 and its head at 2100.
    expect(after.storeys[0]!.windows[0]!.facade).toMatchObject({ sill: 900, head: 2100 });
    const span = "(1000,-2000) (3000,-2000)";
    // No higher than the sill: nothing of the window is hidden, and its width is checked as usual.
    const low = screened(span, "height 900 ");
    expect(checkViews(low, low).findings).toEqual([]);
    expect(statuses(low)).toContain("w_a north elevation: measured");
    expect(low.storeys[0]!.windows[0]!.facade).toMatchObject({ hidden: "no", occludedBy: [] });
    // Because it is measured, a wrong width behind the low wall is still caught.
    const wrong = views(
      changed
        .replace("width 1600", "width 1700")
        .replace(
          '  level 1 "Ground" {',
          `  level 1 "Ground" {\n    wall id=screen exterior thickness 200 height 900 { ${span} }`,
        ),
    );
    expect(measured(checkViews(low, wrong).findings)).toEqual([
      "opening width in elevation",
      "schedule width",
      "window width in plan",
    ]);
    // Between sill and head, and exactly head high (the head line still shows): part.
    for (const height of ["height 1500 ", "height 2100 "]) {
      const part = screened(span, height);
      expect(checkViews(part, part).findings).toEqual([]);
      expect(statuses(part)).toContain("w_a north elevation: partly occluded");
    }
    const over = screened(span, "height 2101 ");
    expect(checkViews(over, over).findings).toEqual([]);
    expect(statuses(over)).toContain("w_a north elevation: occluded");
  });

  it("counts a wall in front whichever way it runs", () => {
    // A wall running north-south in front of the window's middle: a correct drawing is not a failure.
    for (const span of ["(2000,-2000) (2000,-5000)", "(2000,0) (2000,-3000)", "(1500,-1000) (2600,-3000)"]) {
      const fin = screened(span);
      expect(checkViews(fin, fin).findings).toEqual([]);
      expect(statuses(fin)).toContain("w_a north elevation: partly occluded");
      expect(statuses(fin)).toContain("w_b north elevation: measured");
    }
    // A wall behind the face, inside the house, is in front of nothing.
    expect(after.storeys[0]!.windows.map((w) => w.facade.hidden)).toEqual(["no", "no"]);
  });

  it("fails when a window the source says is wholly hidden is drawn all the same", () => {
    const hidden = screened("(1000,-2000) (3000,-2000)");
    const check = checkViews(hidden, { ...hidden, elevations: after.elevations });
    expect(measured(check.findings)).toEqual(["opening unexpected in elevation"]);
    expect(
      check.rows.find((r) => r.key.level === 1 && r.key.id === "w_a" && r.view === "north elevation"),
    ).toMatchObject({
      status: "failed",
      drawn: 1,
    });
  });

  it("calls two windows of one room ambiguous in the schedule, and still checks the room's widths", () => {
    const twins = (text: string) =>
      views(
        text
          .replace("window id=w_b at (6500,0)", "window id=w_b at (3000,0)")
          .replace("window id=w_a at (2000,0)", "window id=w_a at (900,0)"),
      );
    const [now, earlier] = [twins(changed), twins(source)];
    const check = checkViews(now, now);
    expect(check.findings).toEqual([]);
    expect(
      check.rows.filter((r) => r.status === "ambiguous").map((r) => [r.key.id, r.view, r.candidates, r.widthsAgree]),
    ).toEqual([
      ["w_a", "schedule L1", ["W01", "W02"], true],
      ["w_b", "schedule L1", ["W01", "W02"], true],
    ]);
    expect(statuses(now).filter((s) => s.includes("elevation: measured"))).toHaveLength(2);
    // Which row is which window stays unknown; that the room's rows print 1500 twice is known to be wrong.
    const stale = checkViews(now, { ...now, plans: now.plans.map((p, i) => ({ ...p, svg: earlier.plans[i]!.svg })) });
    expect(stale.findings.filter((f) => f.what === "schedule width")).toEqual([
      {
        what: "schedule width",
        subject: "Café in schedule L1",
        detail: "rows print 1500, 1500, the source has 1600, 1500",
      },
    ]);
    expect(stale.rows.filter((r) => r.status === "ambiguous").map((r) => r.widthsAgree)).toEqual([false, false]);
  });

  it("stops with a plain message when dist/ is missing or behind, before the elevation's package is loaded", () => {
    const root = mkdtempSync(join(tmpdir(), "window-check-"));
    mkdirSync(join(root, "src"));
    expect(buildFirst(root)).toContain("dist/ is missing. Run `npm run build` first.");
    // A build recorded by `npm run build` is fresh, however the root is spelled; an edit after it is not.
    execFileSync("git", ["init", "-q"], { cwd: root });
    writeFileSync(join(root, "src", "a.ts"), "a");
    mkdirSync(join(root, "dist"));
    noteReading(root);
    writeFileSync(join(root, "dist", "index.d.ts"), "d");
    stamp(root);
    expect(buildFirst(root)).toBeUndefined();
    expect(buildFirst(`${root}/`)).toBeUndefined();
    writeFileSync(join(root, "src", "a.ts"), "b");
    expect(buildFirst(`${root}/`)).toContain("dist/ is built from another src/. Run `npm run build` first.");
  }, 30_000);

  it("says on its page what each drawing lacks, and what was not read", () => {
    const page = readFileSync("scripts/dxf-receiver/WINDOW-VIEWS.md", "utf8").replace(/\s+/g, " ");
    expect(page).toContain("npm run build");
    expect(page.indexOf("npm run build")).toBeLessThan(
      page.indexOf("node --import tsx scripts/dxf-receiver/window-check.ts"),
    );
    for (const fault of Object.keys(FAULTS)) expect(page.toLowerCase()).toContain(fault.toLowerCase());
    for (const status of ["out of view", "occluded", "partly occluded", "ambiguous"]) expect(page).toContain(status);
    expect(GAPS.notRead.length).toBeGreaterThan(0);
    expect(page).toContain("No section is read");
  });
});
