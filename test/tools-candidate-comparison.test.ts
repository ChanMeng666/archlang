/** The offline candidate comparison checks hard requirements before ranking and reports only the points it measured. */
import { expect, it } from "vitest";
import {
  entrances,
  inspectStudio,
  inventoryTrials,
  scan,
  studio,
  windows,
  // @ts-expect-error plain JavaScript recipe, outside the TypeScript project
} from "../tools/candidate-comparison/cases.mjs";
// @ts-expect-error plain JavaScript recipe
import { choose, compare, search } from "../tools/candidate-comparison/compare.mjs";
// @ts-expect-error plain JavaScript recipe
import { decisions } from "../tools/candidate-comparison/replay.mjs";

it("a clean window can move too far, and a short run cannot rule out the next position", () => {
  const { direct, screened, leaks, falseDrops, falseAccepts } = compare(windows());
  expect(direct).toMatchObject({ candidates: 3, recomputed: 3, accepted: ["x=2500"], stop: "exhausted" });
  expect(direct.rows).toMatchObject([
    { x: 1500, reasons: ["W_FURNITURE_OVER_WINDOW"] },
    { x: 2500, moveMm: 1200, strict: true, lock: true },
    { x: 3300, strict: true, reasons: ["move 2000 > 1500 mm"] },
  ]);
  expect(screened).toMatchObject({ recomputed: 2, accepted: ["x=2500"] });
  expect([leaks, falseDrops, falseAccepts]).toEqual([["x=1500"], [], []]);
  expect(search(windows(), 1)).toMatchObject({ stop: "budget-stop", candidates: 1, accepted: [] });
  expect(search(windows(100))).toMatchObject({ stop: "no-solution", candidates: 3, accepted: [] });
  expect(search(windows(2000))).toMatchObject({ accepted: ["x=2500", "x=3300"] });
  // An overzealous screen must be visible even if only one position was lost.
  expect(compare({ ...windows(), screen: () => "reject everything" }).falseDrops).toEqual(["x=2500"]);
});

it("the hall screen leaves the door swing and the lock to exact checks", () => {
  const problem = entrances();
  // The full replay also compiles the 45 early refusals. Keep this test small.
  const run = search(problem, 51, true);
  const smaller = "1500/3400/fixed";
  const larger = "1500/3500/fixed";
  expect(run).toMatchObject({ total: 51, recomputed: 6, stop: "exhausted", accepted: [smaller, larger] });
  expect(new Set(run.rows.map((r: { id: string }) => r.id)).size).toBe(51);
  for (const r of run.rows) {
    // A deeper entry leaves at most 2700 mm. At 1500 mm depth, gaining
    // 0.50 m² over 1300 mm of net depth requires at least 385 mm extra width.
    if (r.depth > 1500 || r.split < 3400) {
      expect(r.screenedOut).toBe(true);
    } else {
      expect(r.clearMm).toBe(2800);
      expect(r.gainM2).toBe(((r.split - 3000) * 1300) / 1e6);
      expect(r.bathLossM2).toBe(((r.split - 3000) * 1300) / 1e6);
      expect(r.lock).toBe(r.door === "fixed");
      expect(r.diagnostics).toEqual(r.split === 3600 ? ["W_SWING_OBSTRUCTED"] : []);
    }
  }
  const short = studio.replace("hall_d = 1500", "hall_d = 1700");
  expect(inspectStudio(short).diagnostics).toContain("W_KEEP_VIOLATED");
  for (const s of [short.replace("2750", "2550"), short.replace("keep min clear r_main 2750", "")]) {
    expect(inspectStudio(s)).toMatchObject({
      strict: true,
      gainM2: 0.56,
      clearMm: 2600,
      reasons: ["original living room keep changed or missing", "clear 2600 < 2750 mm"],
    });
  }
  const seen: object[] = [];
  const record = (r: object) => seen.push(r);
  choose(run.rows, { a: record, b: record });
  expect(seen).toHaveLength(4);
  expect(seen[0]).toBe(seen[2]);
  expect(seen[1]).toBe(seen[3]);
  expect(seen.every(Object.isFrozen)).toBe(true);
  const { single, agreement, disagreement, confirmation } = decisions(run.rows);
  expect(single).toMatchObject({ selected: smaller, writeBack: false });
  expect(agreement.selected).toBe(smaller);
  expect(disagreement).toMatchObject({ selected: null, branches: [smaller, larger] });
  expect(confirmation).toMatchObject({ decision: "confirm each draft", selected: null });
  expect(choose(run.rows, { tied: () => 0 }, true).selected).toBeNull();
  expect(decisions([...run.rows].reverse()).single.selected).toBe(smaller);
});

it("even a second bed and zero warnings cannot replace the named bed", () => {
  const trials = inventoryTrials();
  const get = (id: string) => trials.find((r: { id: string }) => r.id === id);
  expect(get("keep")).toMatchObject({ diagnostics: ["W_FURNITURE_OVER_WINDOW"], penalty: 10, reasons: [] });
  expect(get("drop-bed")).toMatchObject({
    strict: true,
    penalty: 5,
    pieces: ["guest", "closet"],
    reasons: ["missing bed chosen"],
  });
  expect(get("drop-wardrobe")).toMatchObject({ strict: true, penalty: 5, reasons: ["missing wardrobe closet"] });
  expect(get("rename").reasons).toEqual(["missing wardrobe closet"]);
  for (const id of ["approved-removal", "approved-bed-removal", "approved-rename", "temporary", "restored"]) {
    expect(get(id)).toMatchObject({ reasons: [], unknown: [] });
  }
  expect(get("temporary").pieces).toContain("spare");
  expect(get("restored").pieces).toEqual(["chosen", "guest", "closet"]);
  expect(get("unmeasured")).toMatchObject({ strict: true, penalty: 0, unknown: ["pane position"] });
  const unresolved = { inputs: [{ id: "other" }], exact: () => get("unmeasured") };
  expect(search(unresolved).stop).toBe("unknown");
  const seen: string[] = [];
  const penalty = (r: { id: string; penalty: number }) => {
    seen.push(r.id);
    return r.penalty;
  };
  const pool = ["drop-bed", "unmeasured", "keep", "drop-wardrobe"].map(get);
  expect(choose(pool, { penalty }, true).selected).toBe("keep");
  expect(seen).toEqual(["keep"]);
});

it("the fixed line is exact even at a 50 mm design shortfall, and a hole stays a hole", () => {
  const result = scan();
  expect(result).toMatchObject({ passes: 9, centreOnly: [450, 500, 550], passesWithBan: 8 });
  expect(result.points).toHaveLength(13);
  for (const [i, row] of result.points.entries()) {
    const d = 50 * i;
    expect(row).toMatchObject({
      d,
      unit: "mm",
      direction: "west (-x)",
      basis: "horizontal between wall faces",
      clear: 4000 - d,
      centre: 4150 - d,
      solverResidual: 0,
      margin: 400 - d,
      pass: i <= 8,
      withBan: i <= 8 && i !== 4,
    });
  }
  expect(result.points[4].reasonWithBan).toBe("excluded");
  expect(result.points[8].reason).toBe("at minimum");
  expect(result.points[9].reason).toBe("short by 50 mm");
});
