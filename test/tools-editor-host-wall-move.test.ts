/** Each refused wall move says which of three things went wrong, and what was never checked (AF107). */
import { describe as group, expect, it, vi } from "vitest";
import { applyLetOverride, compile, describe, impact, resolvePlan } from "../src/index.js";
// @ts-expect-error plain repository example outside the TypeScript program
import * as tool from "../tools/editor-host/wall-move.mjs";

const { ABSOLUTE, changeTable, LIMITS, main, plan, present, record, RELATIVE, tradeOffs, waysOut } = tool;

type Any = any;
const moves = (...to: number[]) => to.map((v) => ({ id: String(v), change: { to: v } }));
const edit = (old: string, put: string) => ({
  id: put.slice(0, 200) || "removed",
  change: { edits: [{ old, new: put }] },
});
const table = (host: Any, candidates: Any): Any => changeTable(() => host, candidates);
const causes = (row: Any): string[] => row.causes.map((c: Any) => c.cause);
const opening = (row: Any, id: string): Any => row.openings.find((o: Any) => o.id === id);
const order = (host: Any, change: Any) => ({ ...host, order: { ...host.order, ...change } });

const parent: string = plan();
const host = record(parent);
const INSIDE = "  door id=inside between bedroom and living at center width 900 swing into bedroom\n";

group("the four positions on the 10 mm grid", () => {
  const report = table(host, moves(8400, 8405, 8410, 9000));
  const [fits, rounded, close, past] = report.rows;

  it("8400 passes every check", () => {
    expect(fits).toMatchObject({
      requestedMm: 8400,
      landedMm: 8400,
      wall: "holds",
      locks: { status: "holds" },
      entrance: "holds",
      warnings: { status: "holds", new: [] },
      causes: [],
      ready: true,
    });
    expect(opening(fits, "inside")).toMatchObject({ movedMm: { x: 3400, y: 0 }, spaces: "holds", kept: false });
  });

  it("8405 lands on 8410 and the rounding carries both fixed openings 10 mm east", () => {
    expect(rounded).toMatchObject({ requestedMm: 8405, landedMm: 8410, compiled: true, wall: "changed", ready: false });
    expect(rounded.locks.ids).toEqual([
      { id: "entry", status: "changed", detail: "moved 10 mm right" },
      { id: "east", status: "changed", detail: "moved 10 mm right" },
    ]);
    expect(rounded.causes).toEqual([
      { cause: "grid-drift", code: "W_GRID_SNAPPED", wallMm: 5 },
      { cause: "moved-by-grid", opening: "entry", movedMm: { x: 10, y: 0 }, gridMm: { x: 10, y: 0 } },
      { cause: "moved-by-grid", opening: "east", movedMm: { x: 10, y: 0 }, gridMm: { x: 10, y: 0 } },
      { cause: "new-warnings", codes: ["W_GRID_SNAPPED"] },
    ]);
    // The inner door follows the wall. Only 5 of its 3410 mm are the grid's.
    expect(opening(rounded, "inside")).toMatchObject({ movedMm: { x: 3410, y: 0 }, gridMm: { x: 5, y: 0 } });
  });

  it("8410 and 9000 are jamb conflicts, and the locks were never run", () => {
    for (const row of [close, past]) {
      expect(row).toMatchObject({ landedMm: null, compiled: false, wall: "not checked", entrance: "not checked" });
      expect(row.causes).toMatchObject([{ cause: "opening-does-not-fit", code: "E_OPENING_NIB", openings: ["entry"] }]);
      expect(row.locks).toEqual({
        status: "not checked",
        ids: [
          { id: "entry", status: "not checked" },
          { id: "east", status: "not checked" },
        ],
      });
      for (const o of row.openings)
        expect([o.after, o.centre, o.spaces, o.ends]).toEqual([null, ...Array(3).fill("not checked")]);
      expect(row.warnings.status).toBe("not checked");
    }
  });

  it("keeps the 5000 draft, since the host granted nothing", () => {
    expect(report).toMatchObject({ answer: "keep-parent", accepted: null, next: parent });
  });

  it("agrees with impact() itself on every row", () => {
    for (const row of report.rows) {
      const draft = (applyLetOverride(parent, "split", row.id) as { source: string }).source;
      const { lock } = impact(parent, draft, { lock: ["entry", "east"] });
      expect(lock?.checked).toBe(row.compiled);
      expect(lock?.ok).toBe(row.locks.status === "holds");
      expect(compile(draft).svg !== "").toBe(row.compiled);
    }
  });
});

it("9000 with the door at a fixed point draws, and still fails because the entrance changed rooms", () => {
  const source = plan({ entry: ABSOLUTE });
  const change = { to: 9000 };
  const report = table(record(source, change), moves(9000));
  const [row] = report.rows;
  expect(row).toMatchObject({ compiled: true, wall: "holds", entrance: "changed", ready: false, granted: true });
  expect(opening(row, "entry")).toMatchObject({
    movedMm: { x: 0, y: 0 },
    centre: "holds",
    ends: "holds",
    spaces: "changed",
  });
  expect(row.causes[0]).toEqual({
    cause: "reattached",
    opening: "entry",
    from: ["exterior", "living"],
    to: ["exterior", "bedroom"],
    straddles: ["bedroom", "living"],
  });
  expect(causes(row)).toEqual(["reattached", "new-warnings"]);
  expect(report).toMatchObject({ answer: "keep-parent", next: source });
});

it("a door that keeps its room's name but stands across the wall is not a pass", () => {
  const [row] = table(record(plan({ entry: ABSOLUTE })), moves(8800)).rows;
  expect(opening(row, "entry")).toMatchObject({
    joined: { after: ["exterior", "living"] },
    straddles: ["bedroom", "living"],
    spaces: "changed",
  });
});

it("removing the inner door passes both locks and fails the connection", () => {
  const [row] = table(host, [edit(INSIDE, "")]).rows;
  expect(row.locks.status).toBe("holds");
  expect(row.causes).toEqual([
    { cause: "opening-removed", opening: "inside" },
    { cause: "new-warnings", codes: ["W_ROOM_DISCONNECTED"] },
  ]);
  expect(row.ready).toBe(false);
});

it("the accepted draft is the one the host granted, in any order of trying", () => {
  const all = [8400, 8405, 8410, 9000];
  for (const list of [all, [...all].reverse(), [9000, 8400, 8410, 8405]]) {
    expect(table(host, moves(...list))).toMatchObject({ answer: "keep-parent", next: parent });
    const granted = table(record(parent, { to: 8400 }), moves(...list));
    expect(granted).toMatchObject({ answer: "next-draft", accepted: "8400", next: plan({ split: 8400 }) });
    // A grant for a position that fails does not fall back to the nearest one that fits.
    for (const to of [8405, 8410, 9000])
      expect(table(record(parent, { to }), moves(...list))).toMatchObject({ accepted: null, next: parent });
  }
  expect(table(record(parent, { to: 8390 }), moves(...all))).toMatchObject({ accepted: null, next: parent });
}, 20_000);

it("checks both ends of the opening and its host before an entrance counts", () => {
  const source = plan({ split: 4500 });
  const at = (x: number, y: number) => ABSOLUTE.replace("9000,7900", `${x},${y}`);
  const drafts = [
    RELATIVE.replace("width 900", "width 20000"),
    RELATIVE.replace("width 900", "width -900"),
    at(9000, 12900),
    at(11900, 7900),
  ];
  const rows = drafts.map((put) => {
    const candidate = edit(RELATIVE, put);
    // Even a host that agreed to the text gets its own draft back.
    const report = table(record(source, candidate.change), [candidate]);
    expect(report).toMatchObject({ answer: "keep-parent", next: source });
    return report.rows[0];
  });
  expect(rows.map((r) => r.causes[0].code ?? r.causes[0].cause)).toEqual([
    "E_OPENING_NIB",
    "E_DOOR_WIDTH",
    "reattached",
    "off-host",
  ]);
  expect(rows.map((r) => [r.compiled, r.entrance])).toEqual([
    [false, "not checked"],
    [false, "not checked"],
    [true, "changed"],
    [true, "changed"],
  ]);
  expect(opening(rows[2], "entry")).toMatchObject({ ends: "changed", offWallMm: 5000, pastEndMm: 0 });
  expect(rows[2].warnings.new).toEqual(["W_DOOR_OFF_WALL", "W_NO_ENTRANCE"]);
  // The centre is on the wall and the room is right. Half the door is past the corner.
  expect(opening(rows[3], "entry")).toMatchObject({ ends: "changed", spaces: "holds", offWallMm: 0, pastEndMm: 450 });
  expect(rows[3].warnings.new).toEqual(["W_DOOR_NEAR_CORNER"]);
});

it("separates an opening that follows the wall from one the grid moved", () => {
  const source = plan({ entry: RELATIVE.replace("from end", "from start") });
  const [exact, rounded] = table(record(source), moves(5300, 5305)).rows;
  expect(exact.causes).toEqual([{ cause: "moved", opening: "entry", movedMm: { x: 300, y: 0 } }]);
  expect(rounded.causes.slice(0, 3)).toMatchObject([
    { cause: "grid-drift", wallMm: 5 },
    { cause: "moved", opening: "entry", movedMm: { x: 310, y: 0 }, gridMm: { x: 5, y: 0 } },
    { cause: "moved-by-grid", opening: "east", movedMm: { x: 10, y: 0 } },
  ]);
});

it("a rounded position next to a refused one reports both reasons, and no landing", () => {
  const [row] = table(host, moves(8415)).rows;
  expect(row.causes).toMatchObject([
    { cause: "grid-drift", wallMm: "not checked" },
    { cause: "opening-does-not-fit", openings: ["entry"] },
  ]);
  expect(row.landedMm).toBeNull();
});

const EAST = "  window id=east on living.right at center width 1800\n";

it("a broken, added or removed keep stops a row, and one that starts to hold does not", () => {
  const keep = (at: number) => `  keep fixed living.left at ${at}\n`;
  const broken = parent.replace(EAST, EAST + keep(5000));
  const change = { to: 8400 };
  const held = table(record(broken, change), moves(8400));
  expect(held).toMatchObject({ answer: "keep-parent", next: broken });
  expect(held.rows[0]).toMatchObject({ granted: true, ready: false, keeps: { status: "changed" } });
  expect(held.rows[0].causes).toEqual([
    { cause: "keep", status: "broke", keep: "fixed living.left at 5000", level: null },
  ]);
  const ways: Any = tradeOffs(() => record(broken), 9000, [{ id: "a", change }]);
  expect(ways.rows[0].unmet).toEqual(["keep fixed living.left at 5000"]);
  for (const [source, old, put, status] of [
    [parent, EAST, EAST + keep(5000), "added"],
    [broken, keep(5000), "", "removed"],
  ]) {
    const [row] = table(record(source as string), [edit(old as string, put as string)]).rows;
    expect(row.causes).toMatchObject([{ cause: "keep", status }]);
    expect(row.ready).toBe(false);
  }
  const healed = parent.replace(EAST, EAST + keep(8400));
  expect(table(record(healed, change), moves(8400))).toMatchObject({ accepted: "8400", rows: [{ ready: true }] });
});

it("blames the grid for at most half its size on the wall, and one grid on an opening", () => {
  const [far] = table(host, [edit("let split = 5000", "let split = 8405")]).rows;
  expect(far).toMatchObject({ requestedMm: 5000, landedMm: 8410 });
  expect(far.causes[0]).toEqual({ cause: "wall-off-request", wallMm: 3410 });
  expect(causes(far)).not.toContain("grid-drift");
  expect(causes(far)).not.toContain("moved-by-grid");
  // The entrance jumps 300 mm in an `if` between the two positions compared.
  const other = RELATIVE.replace("2900", "2600");
  const source = plan({ entry: `if split > 8402 {\n  ${other}\n  } else {\n  ${RELATIVE}\n  }` });
  const [row] = table(record(source), moves(8405)).rows;
  expect(row.causes).toMatchObject([
    { cause: "grid-drift", wallMm: 5 },
    { cause: "moved", opening: "entry", movedMm: { x: 310, y: 0 }, gridMm: "not checked" },
    { cause: "moved-by-grid", opening: "east", movedMm: { x: 10, y: 0 } },
    { cause: "new-warnings" },
  ]);
});

it("refuses to start from a wall the grid has already moved, and its advice works", () => {
  for (const split of [5005, 5004, 4996]) {
    const source = plan({ split });
    const report = table(record(source, { to: 8400 }), moves(8405, 8400));
    expect(report).toMatchObject({
      answer: "refused",
      reason: { code: "rounded-parent", field: "parent.wall" },
      rows: [],
      next: source,
    });
    expect(present(report)).toContain(`grid 10 has already moved this wall from where split = ${split} puts it`);
  }
  for (const source of [plan({ split: 5010 }), plan({ split: 5005, grid: 1 }), plan({ split: 5005, grid: 5 })])
    expect(table(record(source, { to: 8400 }), moves(8400))).toMatchObject({ accepted: "8400" });
});

it("takes a position written with a unit, in the plan and in the change", () => {
  const source = plan({ split: "5m" as Any, grid: 1 });
  const [metres, feet, formula] = table(record(source, { to: "8.4m" }), [
    { id: "metres", change: { to: "8.4m" } },
    // 27 ft 6 in is 8382 mm.
    { id: "feet", change: { to: "27ft6in" } },
    { id: "formula", change: { to: "2*4200" } },
  ]).rows;
  expect(metres).toMatchObject({ requestedMm: 8400, landedMm: 8400, ready: true, granted: true });
  expect(feet).toMatchObject({ requestedMm: 8382, landedMm: 8382, ready: true, granted: false });
  expect(causes(formula)).toEqual(["change-not-applied"]);
  const rounded = table(record(plan({ split: "5.005m" as Any })), moves(8400));
  expect(rounded.reason).toEqual({ code: "rounded-parent", field: "parent.wall" });
});

it("reads rounding from where the wall stands, not from how many warnings there are", () => {
  // The depth is rounded before and after, so the count of warnings on each side is the same.
  const deep = parent.replaceAll("x 7800", "x 7805");
  const [fits, rounded, both] = table(record(deep), moves(8400, 8405, 8415)).rows;
  const warnings = (split: number) =>
    compile(deep.replace("= 5000", `= ${split}`)).diagnostics.filter((d) => d.code === "W_GRID_SNAPPED").length;
  expect([warnings(5000), warnings(8405)]).toEqual([2, 2]);
  expect(fits).toMatchObject({ wall: "holds", landedMm: 8400 });
  expect(rounded.causes.slice(0, 3)).toMatchObject([
    { cause: "grid-drift", wallMm: 5 },
    { cause: "moved-by-grid", opening: "entry", gridMm: { x: 10, y: 0 } },
    { cause: "moved-by-grid", opening: "east", gridMm: { x: 10, y: 0 } },
  ]);
  expect(both.causes).toMatchObject([
    { cause: "grid-drift", wallMm: "not checked" },
    { cause: "opening-does-not-fit" },
  ]);
});

it("sees a wall rounded by its rooms' positions, which has no warning", () => {
  const at = (split: number) =>
    plan({ split })
      .replace("at (100,100) size (split - 100) x 7800", "at (split - 4900,100) size 4900x7800")
      .replace("size (11900 - split) x 7800", "size 6900x7800");
  expect(compile(at(5005)).diagnostics).toEqual([]);
  expect(table(record(at(5005)), moves(5100))).toMatchObject({
    answer: "refused",
    reason: { code: "rounded-parent", field: "parent.wall" },
    next: at(5005),
  });
  const [exact, rounded] = table(record(at(5000)), moves(5100, 5105)).rows;
  expect(exact).toMatchObject({ wall: "holds", landedMm: 5100 });
  expect(rounded.causes[0]).toEqual({ cause: "grid-drift", wallMm: 5 });
});

it("a keep made softer, or given another limit, is not the host's keep any more", () => {
  const keep = (limit: string, grade = "") => `  let least = ${limit}\n  keep min clear living least${grade}\n`;
  const source = parent.replace(EAST, EAST + keep("2000"));
  for (const [put, asks] of [
    [keep("2000", " soft"), { grade: { before: "hard", after: "soft" } }],
    [keep("1000"), { limit: { before: 2000, after: 1000 } }],
  ] as const) {
    const candidate = edit(keep("2000"), put);
    const report = table(record(source, candidate.change), [candidate]);
    expect(report).toMatchObject({ answer: "keep-parent", next: source, rows: [{ ready: false }] });
    expect(report.rows[0].causes).toMatchObject([{ cause: "keep", status: "changed", ...asks }]);
  }
  expect(table(record(source, { to: 8400 }), moves(8400))).toMatchObject({ accepted: "8400" });
  // Softening it and moving the wall at once: the keep now holds, and is still not the one asked for.
  const other = parent.replace(EAST, `${EAST}  keep fixed living.left at 8400\n`);
  const change = { to: 8400, edits: [{ old: "at 8400\n", new: "at 8400 soft\n" }] };
  const report = table(record(other, change), [{ id: "both", change }]);
  expect(report).toMatchObject({ accepted: null, next: other, rows: [{ keeps: { status: "changed" } }] });
  expect(present(report)).toContain("keep changed: fixed living.left at 8400, hard to soft");
});

it("does not call an opening too long for its wall a jamb conflict, and prints the compiler's words", () => {
  for (const put of [RELATIVE.replace("width 900", "width 20000"), RELATIVE.replace("width 900", "width -900")]) {
    const report = table(host, [edit(RELATIVE, put)]);
    const [cause] = report.rows[0].causes;
    const draft = parent.replace(RELATIVE, put);
    expect(cause.message).toBe(compile(draft).diagnostics.find((d) => d.severity === "error")?.message);
    expect(JSON.stringify(cause.cause) + present(report).replace(cause.message, "")).not.toMatch(/jamb/i);
    expect(present(report)).toContain(cause.message);
  }
});

it("leaves the rooms of an opening not checked when the host's draft had none to compare", () => {
  const source = parent.replace(EAST, `  window id=w at (6000,12900) width 600 wall exterior\n${EAST}`);
  const candidate = edit("(6000,12900)", "(6000,7900)");
  const report = table(record(source, candidate.change), [candidate]);
  expect(opening(report.rows[0], "w")).toMatchObject({ spaces: "not checked", joined: { before: null } });
  expect(causes(report.rows[0])).not.toContain("reattached");
  expect(report).toMatchObject({ answer: "keep-parent", next: source });
  expect(present(report)).toContain("w (6000, 12900) -> (6000, 7900); centre free to move; rooms not checked");
});

it("refuses a missing host record instead of throwing", () => {
  for (const none of [null, undefined, "plan"]) {
    const refusal = {
      answer: "refused",
      reason: { code: "missing-or-unsupported", field: "host" },
      rows: [],
      next: null,
    };
    expect(table(none, moves(8400))).toEqual(refusal);
    expect(tradeOffs(() => none, 9000, waysOut)).toEqual(refusal);
  }
  let reads = 0;
  expect(changeTable(() => (reads++ ? null : host), moves(8400))).toMatchObject({ answer: "refused", next: null });
});

it("takes a change back to the host's own spelling of the number", () => {
  const source = parent.replace("= 5000", "= 5000.0");
  const change = { to: 8400, edits: [{ old: "let split = 5000.0\n", new: "let split = 5000.0\n  north up\n" }] };
  const report: Any = tradeOffs(() => record(source), 9000, [
    { id: "a", change: { to: 8400 } },
    { id: "b", change },
  ]);
  expect(report.rows.map((r: Any) => [r.compiled, r.restores])).toEqual([
    [true, true],
    [true, true],
  ]);
});

/** The same building written four other ways. Every position below was worked out by hand. */
const inComponent = (turn: string, axis: "x" | "y", sense: 1 | -1) => {
  const wrap = (source: string) =>
    source
      .replace("  room id=bedroom", "  component unit() {\n  room id=bedroom")
      .replace(/\n}\n$/, `\n  }\n  place unit() as u at (0,0) ${turn}\n}\n`);
  const u = (ids: string[]) => ids.map((id) => (id === "exterior" ? id : `u.${id}`));
  const make = (grid: number) => {
    const base = record(wrap(plan({ grid })));
    return order(base, {
      move: { parameter: "split", between: u(["bedroom", "living"]), axis, sense },
      keep: u(["entry", "east"]),
      spaces: Object.fromEntries(
        Object.entries(base.order.spaces as Record<string, string[]>).map(([k, v]) => [`u.${k}`, u(v)]),
      ),
      entrance: "u.entry",
    });
  };
  const shift = axis === "x" ? { x: sense * 10, y: 0 } : { x: 0, y: sense * 10 };
  // changes.mjs pairs a rewritten statement by its written id, which a component's prefix hides.
  return { make, entry: "u.entry", shift, ways: waysOut, unknown: ["warnings"] };
};

/** Written the other way round: the living room first, on the left, and the door's rooms swapped. */
const backwards = {
  make(grid: number) {
    const source = `plan "Backwards" {
  units mm
  grid ${grid}
  let split = 5000
  window id=east on living.left at center width 1800
  door id=entry on living.bottom at 2900 from start width 900 swing into living
  door id=inside between living and bedroom at center width 900 swing into bedroom
  room id=living at (100,100) size (11900 - split) x 7800 uses living
  room id=bedroom at (12000 - split,100) size (split - 100) x 7800 uses bedroom
  walls from rooms exterior 200 partition 100
}
`;
    return order(record(source), {
      move: { parameter: "split", between: ["living", "bedroom"], axis: "x", sense: -1 },
      spaces: { inside: ["living", "bedroom"], entry: ["living", "exterior"], east: ["living"] },
    });
  },
  entry: "entry",
  // Measured from the left, the living room's corner does not move, so neither opening does.
  shift: null,
  unknown: [],
  ways: [
    waysOut[0],
    { id: waysOut[1].id, change: { to: 9000, edits: [{ old: "at 2900 from start", new: "at 2300 from start" }] } },
    {
      id: waysOut[2].id,
      change: {
        to: 9600,
        edits: [
          {
            old: "door id=entry on living.bottom at 2900 from start width 900 swing into living",
            new: "door id=entry on bedroom.bottom at 8900 from end width 900 swing into bedroom",
          },
        ],
      },
    },
  ],
};

const straight = {
  make: (grid: number) => record(plan({ grid })),
  entry: "entry",
  shift: { x: 10, y: 0 },
  unknown: [],
  ways: waysOut,
};
const writings: [string, Any][] = [
  ["as written", straight],
  ["turned 90 degrees", inComponent("rotate 90", "y", 1)],
  ["turned 180 degrees", inComponent("rotate 180", "x", -1)],
  ["mirrored in x", inComponent("mirror x", "x", -1)],
  ["mirrored in y", inComponent("mirror y", "x", 1)],
  ["turned and mirrored", inComponent("rotate 90 mirror x", "y", -1)],
  ["written backwards", backwards],
];

group.each(writings)("%s", (_, { make, entry, shift, ways, unknown }) => {
  it("gives the same four answers", () => {
    const { rows } = table(make(10), moves(8400, 8405, 8410, 9000));
    expect(rows.map((r: Any) => r.ready)).toEqual([true, false, false, false]);
    expect(Math.abs(rows[1].landedMm - rows[1].requestedMm)).toBe(5);
    expect(rows[1].causes[0].cause).toBe("grid-drift");
    expect(opening(rows[1], entry).movedMm).toEqual(shift ?? { x: 0, y: 0 });
    // The locks alone would let the backwards one through with its wall in the wrong place.
    expect(rows[1].locks.status).toBe(shift ? "changed" : "holds");
    for (const row of rows.slice(2)) {
      expect(row.causes).toMatchObject([{ cause: "opening-does-not-fit", openings: [entry] }]);
      expect(row.locks.status).toBe("not checked");
    }
  }, 20_000);

  it("pastes each compiler suggestion back and says what it gives up", () => {
    const { source, ...rest } = make(10);
    for (const row of table({ source, ...rest }, moves(8410, 9000)).rows) {
      expect(row.suggested).toHaveLength(1);
      const [s] = row.suggested;
      expect(s).toMatchObject({ compiled: true, relaxes: [`${entry} centre`], unmet: [`lock ${entry}`], unknown });
      expect(s.restores).toBe(true);
      // By hand, without the tool: the same replacements in the same text.
      let text = source.replace("split = 5000", `split = ${s.change.to}`);
      for (const e of s.change.edits) text = text.replace(e.old, () => e.new);
      expect(text).not.toBe(source);
      expect(compile(text).diagnostics).toEqual([]);
    }
  }, 20_000);

  it("compares the three ways out without choosing one", () => {
    const fine = make(1);
    const report: Any = tradeOffs(() => fine, 9000, ways);
    expect(report).toMatchObject({ answer: "no-solution", meetsAll: [], next: fine.source });
    const [stop, slide, join] = report.rows;
    const wall = expect.stringMatching(/^wall at -?9000$|^wall at 3000$/);
    expect(stop).toMatchObject({ compiled: true, relaxes: [wall], unmet: [], unknown: [] });
    expect(slide).toMatchObject({
      compiled: true,
      relaxes: [`${entry} centre`],
      unmet: [`lock ${entry}`],
      unknown,
    });
    expect(join).toMatchObject({ compiled: true, relaxes: [wall, `${entry} rooms`], unknown: [] });
    expect(join.unmet).toEqual([`lock ${entry}`, "entrance", "W_ENTRANCE_INTO_PRIVATE"]);
    expect(report.rows.every((r: Any) => r.restores && !r.granted)).toBe(true);
    // The wall is 600 mm short, then right, then 600 mm past.
    const off = report.rows.map((r: Any) => Math.abs(r.landedMm - stop.landedMm));
    expect(off).toEqual([0, 600, 1200]);
  }, 20_000);
});

it("a wider opening fails all three ways out, and moves the last position that fits", () => {
  const wide = (text: string) => text.replaceAll("width 900 swing into living", "width 966 swing into living");
  const source = wide(plan({ grid: 1 }));
  const ways = JSON.parse(wide(JSON.stringify(waysOut)).replaceAll("width 900", "width 966"));
  const report: Any = tradeOffs(() => record(source), 9000, ways);
  expect(report.answer).toBe("no-solution");
  for (const r of report.rows) {
    expect(r).toMatchObject({ compiled: false, relaxes: [], unmet: ["E_OPENING_NIB"], restores: true });
    expect(r.unknown).toContain("wall at 9000");
    expect(r.unknown).toContain("lock entry");
  }
  const rows = table(record(source), moves(8367, 8368)).rows;
  expect(rows.map((r: Any) => r.ready)).toEqual([true, false]);
  expect(causes(rows[1])).toEqual(["opening-does-not-fit"]);
});

it("reads a second project from its own record", () => {
  const source = `plan "Workshop" {
  units mm
  grid 10
  let divider = 4000
  room id=work at (100,100) size (divider - 100) x 6800
  room id=hall at (divider,100) size (9900 - divider) x 6800
  walls from rooms exterior 200 partition 100
  door id=link between work and hall at center width 800 swing into work
  door id=north on hall.top at 2900 from end width 1000 swing into hall
  window id=west on work.left at center width 1600
}
`;
  const change = { to: 4400 };
  const workshop = order(record(source, change), {
    move: { parameter: "divider", between: ["work", "hall"], axis: "x", sense: 1 },
    keep: ["north", "west"],
    spaces: { link: ["work", "hall"], north: ["exterior", "hall"], west: ["work"] },
    entrance: "north",
  });
  const narrow = { id: "narrow", change: { to: 4400, edits: [{ old: "width 1600", new: "width 1400" }] } };
  const gone = {
    id: "gone",
    change: { to: 4400, edits: [{ old: "  window id=west on work.left at center width 1600\n", new: "" }] },
  };
  const report = table(workshop, [...moves(4400), narrow, gone]);
  expect(report).toMatchObject({ accepted: "4400", next: source.replace("= 4000", "= 4400") });
  expect(report.rows[1].causes).toEqual([
    { cause: "lock-changed", opening: "west", detail: "width 1600 mm → 1400 mm" },
  ]);
  expect(causes(report.rows[2])).toContain("opening-removed");
  expect(report.rows[2].ready).toBe(false);
});

it("names every opening one statement draws when a refusal cannot tell them apart", () => {
  const loop = "for i in 0..2 { window on living.bottom at (1000 + i * 1000) from end width 600 }";
  const source = plan()
    .replace("  window id=east", `  ${loop}\n  window id=east`)
    .replace("2900 from end", "4500 from end");
  const ids = resolvePlan(source)
    .ir!.elements.filter((e) => e.kind === "window" && e.id !== "east")
    .map((e) => e.id);
  expect(ids).toHaveLength(2);
  const door = `  ${RELATIVE.replace("2900", "4500")}\n`;
  const loose = order(record(source), { keep: ["east"], spaces: { east: ["living"] }, entrance: null });
  const row = table(loose, [{ id: "a", change: { to: 10400, edits: [{ old: door, new: "" }] } }]).rows[0];
  expect(row.causes).toMatchObject([{ cause: "opening-does-not-fit", openings: ids }]);
});

it("keeps the report short when one statement draws many openings, or one line is very long", () => {
  const loop = "  for i in 0..40 { window on living.bottom at (1000 + i * 10) from end width 5 }\n";
  const source = plan({ entry: `${RELATIVE}${" ".repeat(50_000)}` }).replace(
    "  window id=east",
    `${loop}  window id=east`,
  );
  const loose = order(record(source), { keep: ["east"], spaces: { east: ["living"] }, entrance: null });
  const [row] = table(loose, moves(10900)).rows;
  expect(row.errorsOmitted).toBeGreaterThan(0);
  expect(row.causes).toHaveLength(LIMITS.errors);
  const wide = row.causes.find((c: Any) => c.openingsCount);
  expect(wide).toMatchObject({ cause: "opening-does-not-fit", openingsCount: 40 });
  expect(wide.openings).toHaveLength(LIMITS.among);
  // The door's line is over the limit, so its suggested fix is left untried, not called a failure.
  const [long] = table(record(source.replace(loop, "")), moves(8410)).rows;
  expect(long.suggested).toMatchObject([{ status: "not checked" }]);
  expect(JSON.stringify([row, long]).length).toBeLessThan(20_000);
});

it("reads rooms by id when their labels are equal, empty or not Latin", () => {
  for (const [bedroom, living] of [
    ["卧室", "卧室"],
    ["", ""],
    ["bedroom | living", "exterior"],
  ]) {
    const source = plan()
      .replace("uses bedroom", `uses bedroom label "${bedroom}"`)
      .replace("uses living", `uses living label "${living}"`);
    expect(table(record(source, { to: 8400 }), moves(8400, 9000))).toMatchObject({
      accepted: "8400",
      rows: [{ ready: true }, { ready: false }],
    });
  }
});

it("stops when the host's own record or draft is not enough to judge by", () => {
  for (const [change, field] of [
    [{ parent: null }, "parent"],
    [{ move: { ...host.order.move, sense: 2 } }, "move.sense"],
    [{ move: { ...host.order.move, axis: "z" } }, "move.axis"],
    [{ move: { ...host.order.move, between: ["bedroom"] } }, "move.between"],
    [{ keep: "entry" }, "keep"],
    [{ keep: Array.from({ length: LIMITS.openings + 1 }, (_, i) => `d${i}`) }, "keep"],
    [{ spaces: { entry: "living" } }, "spaces"],
    [{ entrance: 1 }, "entrance"],
    [{ accept: { to: 8400, approved: true } }, "accept"],
    [{ expires: 3 }, "expires"],
  ] as const)
    expect(table(order(host, change), moves(8400))).toEqual({
      answer: "refused",
      reason: { code: "missing-or-unsupported", field },
      rows: [],
      next: parent,
    });
  for (const [change, code, field] of [
    [{ keep: ["entry", "west"] }, "requirement", "parent.west"],
    [{ spaces: { entry: ["exterior", "bedroom"] } }, "requirement", "parent.entry.rooms"],
    [{ move: { ...host.order.move, axis: "y" } }, "unverified", "parent.wall"],
    [{ move: { ...host.order.move, parameter: "width" } }, "unverified", "move.parameter"],
  ] as const)
    expect(table(order(host, change), moves(8400))).toMatchObject({ reason: { code, field }, next: parent });
  const level = parent
    .replace("  room id=bedroom", "  level 1 {\n  room id=bedroom")
    .replace(/\n}\n$/, "\n  }\n  level 2 { room id=up at (0,0) size 3000x3000 }\n}\n");
  expect(describe(level).levels).toHaveLength(2);
  expect(table(record(level), moves(8400))).toMatchObject({ reason: { field: "parent.plan" }, next: level });
  expect(table({ ...host, source: `${parent}\n` }, moves(8400))).toMatchObject({ reason: { code: "changed-draft" } });
});

it("refuses a list it cannot check whole, and a change that does not say where it goes", () => {
  for (const list of [
    null,
    [{ id: "a", change: {} }],
    [{ id: "a", change: { to: Number.NaN } }],
    [...moves(8400), ...moves(8400)],
    Array.from({ length: LIMITS.candidates + 1 }, (_, i) => ({ id: `${i}`, change: { to: 8400 } })),
  ])
    expect(table(host, list)).toMatchObject({ reason: { field: "candidates" }, next: parent });
  const [twice, big] = table(host, [
    edit("width 900", "width 800"),
    edit("units mm", `units mm${" ".repeat(70_000)}`),
  ]).rows;
  for (const row of [twice, big]) {
    expect(causes(row)).toEqual(["change-not-applied"]);
    expect([row.wall, row.locks.status, row.warnings.status, row.entrance]).toEqual(Array(4).fill("not checked"));
  }
});

it("lists a bounded number of other openings and never calls the rest checked", () => {
  const extra = Array.from(
    { length: 12 },
    (_, i) => `  window id=w${i} at (${600 + i * 700},100) width 300 wall exterior\n`,
  );
  const source = parent.replace("  window id=east", `${extra.join("")}  window id=east`);
  const change = { to: 5000, edits: [{ old: extra.join(""), new: "" }] };
  const report = table(record(source, change), [{ id: "strip", change }]);
  expect(report.rows[0].openings).toHaveLength(3 + LIMITS.others);
  expect(report.rows[0]).toMatchObject({ openingsOmitted: 4, ready: false });
  expect(report.next).toBe(source);
});

it("keeps the host's newer text when it changes during the check", () => {
  for (const [now, code] of [
    [{ ...host, source: `${parent}\n` }, "changed-draft"],
    [record(parent, { to: 8400 }), "changed-order"],
  ] as const) {
    let reads = 0;
    const report = changeTable(() => (reads++ ? now : record(parent, { to: 8390 })), moves(8390));
    expect(report).toMatchObject({ answer: "refused", reason: { code }, next: now.source });
  }
});

it("prints the three reasons in words, and takes no unknown argument", () => {
  const out: string[] = [];
  const err = vi.fn();
  expect(main([], (t: string) => out.push(t), err)).toBe(0);
  const text = out.join("");
  for (const line of [
    "8400: requested 8400, landed 8400; locks holds; warnings holds; keeps holds; ready, granted",
    "why: grid rounding moved the wall 5 mm past the request",
    "why: E_OPENING_NIB: entry does not fit. Door",
    "why: entry now joins exterior and bedroom, was exterior and living",
    "9000: requested 9000, landed not checked; locks not checked;",
    "stop the wall at 8400: gives up wall at 9000;",
  ])
    expect(text).toContain(line);
  expect(main(["--json"], (t: string) => expect(JSON.parse(t).grid.rows).toHaveLength(4), err)).toBe(0);
  expect(err).not.toHaveBeenCalled();
  expect(main(["--jsn"], vi.fn(), err)).toBe(2);
  expect(err).toHaveBeenCalledOnce();
  expect(present(table(order(host, { parent: null }), []))).toBe("refused: missing-or-unsupported parent\n");
});
