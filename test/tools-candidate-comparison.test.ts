/** The offline candidate comparison checks hard requirements before ranking and reports only the points it measured. */
import { expect, it, vi } from "vitest";
import { compile } from "../src/index.js";
import {
  bedroom,
  entrances,
  inspectBedroom,
  inspectStudio,
  inventoryTrials,
  scan,
  studio,
  windows,
  // @ts-expect-error plain JavaScript recipe, outside the TypeScript project
} from "../tools/candidate-comparison/cases.mjs";
// @ts-expect-error plain JavaScript recipe
import { choose, compare, measure, search } from "../tools/candidate-comparison/compare.mjs";
// @ts-expect-error plain JavaScript recipe
import { decisions, main } from "../tools/candidate-comparison/replay.mjs";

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
  const bad = measure({ ...windows(), screen: () => "reject everything" });
  expect(bad.falseDrops).toEqual(["x=2500"]);
  expect(bad.timings).toHaveLength(1);
  const out = vi.fn();
  const err = vi.fn();
  const run = vi.fn(() => ({ window: bad, hall: { falseDrops, falseAccepts } }));
  expect(main(["--unexpected"], out, err, run)).toBe(2);
  expect(run).not.toHaveBeenCalled();
  expect(out).not.toHaveBeenCalled();
  expect(err).toHaveBeenCalledWith(expect.stringContaining("Usage:"));
  expect(main([], out, err, run)).toBe(1);
  expect(JSON.parse(out.mock.calls[0]?.[0]).window.falseDrops).toEqual(["x=2500"]);
});

it("starts each pass with an empty compiler cache and alternates the two paths", () => {
  const source = 'plan "Cache" { units mm }';
  const initial = compile(source);
  expect(compile(source)).toBe(initial);
  const drawings = new Set([initial]);
  const events: string[] = [];
  const healthy = measure({
    inputs: [{ id: "one" }],
    screen: () => {
      events.push("screen");
      return null;
    },
    exact: () => {
      events.push("check");
      drawings.add(compile(source));
      return { reasons: [], unknown: [] };
    },
  });
  // The public compiler returns the same object for a cached source.
  expect(drawings.size).toBe(13);
  expect(events).toEqual(Array(3).fill(["check", "screen", "check", "screen", "check", "check"]).flat());
  expect(main([], vi.fn(), vi.fn(), () => ({ window: healthy, hall: healthy }))).toBe(0);

  // Only the second pair disagrees. Its screened pass runs first.
  let count = 0;
  const changed = measure({
    inputs: [{ id: "inconsistent" }],
    screen: () => null,
    exact: () => ({ reasons: ++count === 4 ? ["reject"] : [], unknown: [] }),
  });
  expect(changed.timings).toHaveLength(2);
  expect(changed.falseAccepts).toEqual(["inconsistent"]);
  expect(main([], vi.fn(), vi.fn(), () => ({ window: healthy, hall: changed }))).toBe(1);
});

const smaller = "1500/3400/fixed";
const larger = "1500/3500/fixed";

// Compare every edit once by depth to keep each case short. Totals are 51, 42, 4 and 2.
it.each([
  { depth: 1500, count: 12, gains: 6, cleanGains: 4 },
  { depth: 1600, count: 13, gains: 10, cleanGains: 0 },
  { depth: 1700, count: 13, gains: 13, cleanGains: 0 },
  { depth: 1800, count: 13, gains: 13, cleanGains: 0 },
])("compares screened and direct results for every entry at depth $depth", ({ depth, count, gains, cleanGains }) => {
  const problem = entrances();
  const inputs = problem.inputs.filter((r: { depth: number }) => r.depth === depth);
  const { direct, screened, leaks, falseDrops, falseAccepts } = compare({ ...problem, inputs });
  const accepted = depth === 1500 ? [smaller, larger] : [];
  const stop = depth === 1500 ? "exhausted" : "no-solution";
  expect(direct).toMatchObject({ candidates: count, recomputed: count, stop, accepted });
  expect(screened).toMatchObject({ candidates: count, recomputed: depth === 1500 ? 6 : 0, stop, accepted });
  expect(leaks).toEqual(
    depth === 1500 ? ["1500/3400/center", "1500/3500/center", "1500/3600/center", "1500/3600/fixed"] : [],
  );
  expect([falseDrops, falseAccepts]).toEqual([[], []]);
  let gained = 0;
  let strict = 0;
  for (const r of direct.rows) {
    // Expand the area transfers from the original 2800 × 1300 and 2200 × 1300 net rectangles.
    const x = r.split - 3000;
    const y = r.depth - 1500;
    expect(r.unknown).toEqual([]);
    expect(r.gainM2).toBe((1300 * x + 2800 * y + x * y) / 1e6);
    expect(r.bathLossM2).toBe((1300 * x - 2200 * y + x * y) / 1e6);
    expect(r.clearMm).toBe(2800 - y);
    expect(r.lock).toBe(x === 0 || r.door === "fixed");
    if (r.gainM2 >= 0.5) {
      gained++;
      if (r.strict) strict++;
    }
  }
  expect([gained, strict]).toEqual([gains, cleanGains]);
});

it("the hall screen leaves the door swing and the lock to exact checks", () => {
  const run = search(entrances(), 51, true);
  expect(run).toMatchObject({
    total: 51,
    candidates: 51,
    recomputed: 6,
    stop: "exhausted",
    accepted: [smaller, larger],
  });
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

it("preserves the original keep independently of the edited drawing", () => {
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
});

it("reports a missing host once in the candidate's diagnostics and rejection reasons", () => {
  const src = bedroom.replace(
    "on sleep.bottom at 3800 from start width 900 swing into sleep",
    "at (3800,4500) width 900 wall nosuch",
  );
  const result = inspectBedroom(src);
  for (const codes of [result.diagnostics, result.reasons]) {
    expect(codes.filter((code: string) => code === "W_DOOR_OFF_WALL")).toHaveLength(1);
    expect(codes).toContain("W_NO_ENTRANCE");
  }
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
  expect(get("reuse-bed-id").reasons).toEqual(["rename target guest already in inventory", "missing bed chosen"]);
  const blocked = inspectBedroom(bedroom.replace("id=pane", "id=other").replace("id=chosen", "id=absent"), {
    allowObstruction: true,
  });
  expect(blocked).toMatchObject({ reasons: ["missing bed chosen"], unknown: ["pane position"] });
  const stop = (inputs: object[], budget = inputs.length) =>
    search({ inputs, exact: (row: object) => row }, budget).stop;
  expect(stop([get("unmeasured")])).toBe("unknown");
  expect(stop([blocked])).toBe("no-solution");
  expect(stop([blocked, get("drop-bed")])).toBe("no-solution");
  expect(stop([blocked, get("unmeasured")])).toBe("unknown");
  expect(stop([blocked, get("keep")])).toBe("exhausted");
  expect(stop([blocked, get("drop-bed")], 1)).toBe("budget-stop");
  const seen: string[] = [];
  const penalty = (r: { id: string; penalty: number }) => {
    seen.push(r.id);
    return r.penalty;
  };
  const pool = ["drop-bed", "unmeasured", "keep", "drop-wardrobe"].map(get);
  expect(choose(pool, { penalty }, true).selected).toBe("keep");
  expect(seen).toEqual(["keep"]);
});

it("a rename can use a fresh id but cannot reuse any original id, even with removal permission", () => {
  const source = bedroom.replace("pane_x = 1300", "pane_x = 2500");
  const rename = (from: string, to: string, remove?: string) =>
    inspectBedroom(source.replace("id=guest", "id=visitor"), { rename: { from, to }, remove });
  expect(rename("guest", "visitor")).toMatchObject({ reasons: [], unknown: [], missing: [] });
  for (const target of ["chosen", "guest", "closet"]) {
    expect(rename("guest", target, "guest").reasons).toContain(`rename target ${target} already in inventory`);
  }
  expect(rename("chosen", "guest", "guest").reasons).toContain("rename target guest already in inventory");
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
  expect(result.placementControls).toMatchObject([
    { d: 350, centre: 3775, clear: 3625, solverResidual: -25, margin: 25, pass: false },
    { d: 450, centre: 3725, clear: 3575, solverResidual: 25, margin: -25, pass: false },
    { d: 450, centre: 3750, clear: 3600, solverResidual: 50, margin: 0, pass: false },
  ]);
  for (const row of result.placementControls) {
    expect(row.reason).toContain("fixed line");
    expect(row.withBan).toBe(false);
  }
  expect(result.points[4].reasonWithBan).toBe("excluded");
  expect(result.points[8].reason).toBe("at minimum");
  expect(result.points[9].reason).toBe("short by 50 mm");
});

// Four slots buy two failed attempts and two visits to the same feasible point.
// The fifth input is outside the budget even after two interruptions.
it("keeps the spent prefix, failures and fixed order across cancellation", () => {
  const inputs = [1, 2, 3, 3, 4].map((id) => ({ id }));
  const visited: number[] = [];
  const problem = {
    inputs,
    generate({ id }: { id: number }) {
      visited.push(id);
      if (id === 1) throw new Error("edit unavailable");
      return id;
    },
    exact(id: number) {
      if (id === 2) throw new Error("measurement unavailable");
      return { reasons: [], unknown: [] };
    },
  };
  const first = search(problem, 4, false, (i: number) => i === 1);
  expect(first).toMatchObject({
    stop: "cancelled",
    nextIndex: 1,
    candidates: 1,
    recomputed: 0,
    inputs: inputs.slice(0, 4),
    rows: [{ id: 1, failedAt: "generate", unknown: ["edit unavailable"] }],
  });
  expect(visited).toEqual([1]);
  inputs.reverse();
  const second = first.resume((i: number) => i === 2);
  expect(second).toMatchObject({ stop: "cancelled", nextIndex: 2, recomputed: 1, accepted: [] });
  expect(second.rows[1]).toMatchObject({ id: 2, failedAt: "exact", unknown: ["measurement unavailable"] });
  expect(first.rows).toHaveLength(1);
  expect(first.resume).toThrow("Already resumed");
  const final = second.resume();
  expect(final).toMatchObject({
    stop: "budget-stop",
    budget: 4,
    total: 5,
    candidates: 4,
    recomputed: 3,
    accepted: [3],
  });
  expect(final.rows.slice(0, 2)).toEqual(second.rows);
  expect(visited).toEqual([1, 2, 3, 3]);
  expect(search({ ...problem, inputs: [{ id: 2 }] }).stop).toBe("unknown");
});

it("preserves an inconclusive comparison even if both passes lose the same verdict", () => {
  const problem = {
    inputs: [{ id: "missing" }, { id: "blocked" }],
    screen: () => null,
    exact: ({ id }: { id: string }) => (id === "blocked" ? { reasons: ["disconnected"], unknown: [] } : undefined),
  };
  const pair = measure(problem);
  expect(pair.timings).toHaveLength(1);
  expect(pair.direct).toMatchObject({ stop: "unknown", candidates: 2, accepted: [] });
  expect(main([], vi.fn(), vi.fn(), () => ({ window: pair, hall: pair }))).toBe(1);
  const failed = search(
    {
      ...problem,
      screen: () => {
        throw new Error("no screen");
      },
    },
    2,
    true,
  );
  expect(failed).toMatchObject({ stop: "unknown", recomputed: 0, candidates: 2 });
  expect(failed.rows[0].failedAt).toBe("screen");
  expect(search(problem, 0, false, () => true)).toMatchObject({ stop: "budget-stop", candidates: 0 });
});
