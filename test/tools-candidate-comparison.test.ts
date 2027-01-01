/** The offline candidate comparison checks hard requirements before ranking and reports only the points it measured. */
import { expect, it, vi } from "vitest";
import { compile, describe, lintWithCoverage } from "../src/index.js";
import {
  bedroom,
  continuousFit,
  doorPositions,
  entrances,
  inspectBedroom,
  inspectStudio,
  interrupted,
  inventoryTrials,
  rejectedDoor,
  scan,
  studio,
  windows,
  // @ts-expect-error plain JavaScript recipe, outside the TypeScript project
} from "../tools/candidate-comparison/cases.mjs";
// @ts-expect-error plain JavaScript recipe
import { choose, compare, measure, search } from "../tools/candidate-comparison/compare.mjs";
// @ts-expect-error plain JavaScript recipe
import { decisions, doorTrials, main } from "../tools/candidate-comparison/replay.mjs";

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
  expect(search({ inputs: [blocked], exact: (row: object) => row }).unresolved).toEqual([]);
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
  expect(first.unresolved).toEqual([1]);
  expect(second.unresolved).toEqual([1, 2]);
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

// The pane occupies [500,1700]. Doors at 500 and 1100 overlap it.
// The wall leaves y=0 from 2200 to 7600. Only [7850,8750] fits the last leg.
it("checks the interrupted wall in both orders against direct edits of the original", () => {
  const { original, limited, forward, reverse, grid, wider, continuous, short } = doorTrials();
  expect(original).toEqual({ diagnostics: ["W_NO_ENTRANCE"], unknown: [] });
  expect(limited).toMatchObject({ stop: "budget-stop", candidates: 3, accepted: [] });
  expect(limited.rows).toEqual(forward.rows.slice(0, 3));
  const direct = [];
  for (const x of [500, 1100, 4500, 8300]) {
    const source = interrupted.replace(/}$/, `door at (${x},0) width 900 wall w\n}`);
    const drawing = compile(source);
    const lint = lintWithCoverage(source);
    const plan = describe(source);
    expect(lint.coverage).toBeTruthy();
    expect(plan.ok).toBe(true);
    expect(plan.doors).toHaveLength(2);
    const diagnostics = [...drawing.diagnostics, ...lint.diagnostics].map((d) => d.code);
    const between = plan.doors[1]!.between;
    direct.push({ id: x, diagnostics, between, unknown: [] });
  }
  expect(direct[0]!.diagnostics).toContain("W_OPENING_OVERLAP");
  expect(direct[1]!.diagnostics).toContain("W_OPENING_OVERLAP");
  expect(direct[2]!.diagnostics).toContain("W_DOOR_OFF_WALL");
  expect(direct[3]).toMatchObject({ diagnostics: [], between: ["exterior", "a"] });
  const feasible = direct.filter((r) => !r.diagnostics.length && r.between?.slice().sort().join("/") === "a/exterior");
  expect(feasible.map((r) => r.id)).toEqual([8300]);
  expect(forward.rows).toMatchObject(direct);
  expect(reverse.rows).toMatchObject([...direct].reverse());
  expect(forward.rows[2].reasons).toContain("wrong connection");
  for (const pass of [forward, reverse]) {
    expect(pass).toMatchObject({ stop: "exhausted", candidates: 4, accepted: [8300] });
  }

  // On a 200 mm grid the width becomes 1000. At 400 or 600 one jamb
  // overshoots by 100. A 1200 leg leaves 100 at both ends for x=600.
  expect(grid).toMatchObject({
    stop: "no-solution",
    accepted: [],
    rows: [
      { id: 400, width: 1000, margin: -100 },
      { id: 600, width: 1000, margin: -100 },
    ],
  });
  expect(wider).toMatchObject({ stop: "exhausted", accepted: [600] });
  expect(wider.rows[1].margin).toBe(100);
  // Off grid, subtract 450 at each end. At 900 the bounds meet,
  // at 850 the lower bound exceeds the upper by 50 for every centre.
  expect(continuous).toMatchObject({ lower: 450, upper: 550, fits: true });
  expect(continuousFit(900)).toMatchObject({ lower: 450, upper: 450, fits: true });
  expect(short).toMatchObject({ lower: 450, upper: 400, shortfall: 50, fits: false });
});

// After the bad edit and two identical overlaps, the last slot still reaches
// the clear leg. With only three attempts the clear leg stays unvisited.
it("charges invalid edits and duplicate overlaps before resuming the door replay", () => {
  const problem = doorPositions();
  const inputs = [0, 1100, 1100, 8300].map((id) => ({ id }));
  const replay = {
    ...problem,
    inputs,
    generate: (input: { id: number }) => (input.id === 0 ? 'plan "Invalid" {' : problem.generate(input)),
  };
  const paused = search(replay, 4, false, (i: number) => i === 3);
  expect(paused).toMatchObject({ stop: "cancelled", candidates: 3, recomputed: 3, accepted: [] });
  expect(paused.rows[0].diagnostics.length).toBeGreaterThan(0);
  expect(paused.rows[1].reasons).toContain("W_OPENING_OVERLAP");
  expect(paused.rows[2]).toEqual(paused.rows[1]);
  expect(paused.resume()).toMatchObject({ stop: "exhausted", candidates: 4, recomputed: 4, accepted: [8300] });
});

// A broken edit says nothing about 8300, the clear point on the second leg.
it("leaves a broken draft at the feasible point unresolved", () => {
  const generate = () => 'plan "Invalid" {';
  const result = search({ ...doorPositions(), inputs: [{ id: 8300 }], generate });
  expect(result.stop).toBe("unknown");
  for (const row of [result.rows[0], inspectBedroom(generate()), inspectStudio(generate())]) {
    expect(row).toMatchObject({ reasons: [], unknown: ["draft does not compile"] });
    expect(row.diagnostics).toContain("E_PARSE");
  }
});

// Four unreadable drafts give zero verdicts even after spending all four slots.
it("reports unknown when every door edit is invalid", () => {
  const result = search({ ...doorPositions(), generate: () => 'plan "Invalid" {' });
  expect(result).toMatchObject({
    candidates: 4,
    recomputed: 4,
    accepted: [],
    unresolved: [500, 1100, 4500, 8300],
    stop: "unknown",
  });
});

// An 8000 mm head exceeds the wall height. Only the appended door is on trial.
it("attributes an opening error to the appended door by its source span", () => {
  const problem = doorPositions();
  const source = problem.generate({ id: 8300 });
  const high = source.replace("900 wall w", "900 wall w head 8000");
  const old = source.replace("swing into a", "swing into a head 8000");
  const run = (draft: string) => search({ ...problem, inputs: [{ id: 8300 }], generate: () => draft });
  expect(run(high)).toMatchObject({
    stop: "no-solution",
    rows: [{ diagnostics: ["E_OPENING_ABOVE_WALL"], reasons: ["E_OPENING_ABOVE_WALL"], unknown: [] }],
  });
  expect(run(old)).toMatchObject({
    stop: "unknown",
    rows: [{ diagnostics: ["E_OPENING_ABOVE_WALL"], reasons: [], unknown: ["draft does not compile"] }],
  });
});

// A door held to no end of its edge has no place, so the search has learned nothing about one.
it("leaves a door written without a position unresolved, never rejected", () => {
  const problem = doorPositions();
  const draft = (door: string) => interrupted.replace(/}$/, `${door}\n}`);
  for (const door of ["door on a.bottom width 900", "door between a and b width 900"]) {
    const run = search({ ...problem, inputs: [{ id: 8300 }], generate: () => draft(door) });
    expect(run).toMatchObject({
      stop: "unknown",
      unresolved: [8300],
      rows: [{ diagnostics: ["E_OPENING_DATUM"], reasons: [], unknown: ["draft does not compile"] }],
    });
  }
  // The same door with a place it cannot take is a verdict.
  const wide = search({ ...problem, inputs: [{ id: 8300 }], generate: () => draft("door at (8300,0) width 0 wall w") });
  expect(wide).toMatchObject({ stop: "no-solution", rows: [{ reasons: ["E_DOOR_WIDTH"] }] });
});

// Each condition of the filter alone, on one error placed by hand.
it("counts an error only inside the one door the trial appended", () => {
  const door = "door at (8300,0) width 900 wall w";
  const draft = (added: string) => interrupted.replace(/}$/, `${added}\n}`);
  const source = draft(door);
  const start = source.indexOf(door);
  const end = start + door.length;
  const at = (span: { start: number; end: number }, over: object = {}, text = source) =>
    rejectedDoor(text, { diagnostics: [{ severity: "error", code: "E_DOOR_WIDTH", span, ...over }] });
  expect(at({ start, end })).toEqual(["E_DOOR_WIDTH"]);
  expect(at({ start: start + 5, end: end - 5 })).toEqual(["E_DOOR_WIDTH"]);
  // One character past either end is some other statement's.
  expect(at({ start: start - 1, end })).toEqual([]);
  expect(at({ start, end: end + 1 })).toEqual([]);
  const old = source.indexOf("door between a and b");
  expect(at({ start: old, end: old + 20 })).toEqual([]);
  expect(at({ start, end }, { severity: "warning" })).toEqual([]);
  expect(at({ start, end }, { code: "E_WALL_THICKNESS" })).toEqual([]);
  // A second statement beside the door, an edited original and a broken text name no single trial.
  const pair = draft(`window at (500,3000) width 900 wall w\n${door}`);
  const second = pair.indexOf(door);
  expect(at({ start: second, end: second + door.length }, {}, pair)).toEqual([]);
  const edited = source.replace("width 1200", "width 1100");
  expect(at({ start, end }, {}, edited)).toEqual([]);
  expect(at({ start, end }, {}, `${source.slice(0, -1)}`)).toEqual([]);
  const last = draft(`${door}\nwindow at (500,3000) width 900 wall w`);
  expect(at({ start, end }, {}, last)).toEqual([]);
});

// Two visits exhaust the list. Only the second has a verdict.
it("lists the failed check even when the next point passes", () => {
  const result = search({
    inputs: [{ id: 500 }, { id: 8300 }],
    exact({ id }: { id: number }) {
      if (id === 500) throw new Error("no reading");
      return { reasons: [], unknown: [] };
    },
  });
  expect(result).toMatchObject({ stop: "exhausted", accepted: [8300], unresolved: [500] });
});
