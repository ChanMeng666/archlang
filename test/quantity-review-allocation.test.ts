/** Measured lines shared out by phase and by trade (AF142): every line is kept, nothing is lost or given twice, and each column of the CSV adds up by itself. */
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it, vi } from "vitest";
// @ts-expect-error plain Node example outside the TypeScript program
import { allocate, main } from "../tools/quantity-review/allocation.mjs";

type Json = any;
const file = "tools/quantity-review/allocation.json";

const line = (id: string, value: string, unit = "m2", more = {}) => ({
  line: id,
  description: `Wall ${id}`,
  method: "net",
  unit,
  value,
  ...more,
});
const s = (id: string, group: string, value: string, unit = "m2") => ({ line: id, group, value, unit });
const rev = (id: string, shares: Json[], more = {}) => ({ id, shares, ...more });
const view = (revisions: Json[], groups: Json[] = [{ id: "P1" }, { id: "P2" }], name = "phases") => ({
  name,
  groups,
  revisions,
});
const record = (lines: Json[], ...views: Json[]) => ({ project: "P", lines, views });
const wall = [line("1", "14.40")];
const two = [s("1", "P1", "9.60"), s("1", "P2", "4.80")];

/** A plain reader of CSV: quotes, commas and line ends. It knows nothing of the script. */
function table(text: string): Record<string, string>[] {
  const rows: string[][] = [[""]];
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    const row = rows.at(-1)!;
    if (quoted && c === '"' && text[i + 1] === '"') {
      row[row.length - 1] += '"';
      i++;
    } else if (c === '"') quoted = !quoted;
    else if (!quoted && c === ",") row.push("");
    else if (!quoted && c === "\n") rows.push([""]);
    else row[row.length - 1] += c;
  }
  const [head, ...body] = rows;
  return body.map((cells) => {
    expect(cells).toHaveLength(head!.length);
    return Object.fromEntries(head!.map((h, i) => [h, cells[i]!]));
  });
}
const csv = (r: Json, name = "phases") => allocate(r).views.find((v: Json) => v.name === name).csv;
/** What a spreadsheet gives for one column. */
const sum = (rows: Record<string, string>[], column: string) =>
  Math.round(rows.reduce((n, r) => n + Number(r[column]), 0) * 1e6) / 1e6;
/** The fault names its line, and no CSV is given that would add up wrong. */
function fault(r: Json, kind: string, on: string | null, reason: RegExp) {
  const report = allocate(r);
  expect(report.settled).toBe(false);
  const asked = report.toClarify.find((q: Json) => q.kind === kind);
  expect(asked, JSON.stringify(report.toClarify)).toMatchObject({ kind, line: on });
  expect(asked.reason).toMatch(reason);
  expect(asked.settledBy).toBeTruthy();
  const at = report.views.find((v: Json) => v.name === asked.view);
  if (kind !== "not allocated") expect([at.csv, at.totals]).toEqual([null, null]);
  return report;
}

it("shares 14.40 into 9.60 and 4.80, and the other view still makes 14.40", () => {
  const trades = view([rev("T1", [s("1", "Boarding", "14.40")])], [{ id: "Boarding" }], "trades");
  const r = record(wall, view([rev("A", two)]), trades);
  const report = allocate(r);
  expect(report.settled).toBe(true);
  expect(report.views.map((v: Json) => v.totals)).toEqual([
    [
      {
        method: "net",
        unit: "m2",
        original: "14.40",
        in_scope: "14.40",
        not_allocated: "0.00",
        withdrawn: "0.00",
        byGroup: [
          { group: "P1", own: "9.60", withInner: "9.60" },
          { group: "P2", own: "4.80", withInner: "4.80" },
        ],
      },
    ],
    [
      expect.objectContaining({
        in_scope: "14.40",
        byGroup: [{ group: "Boarding", own: "14.40", withInner: "14.40" }],
      }),
    ],
  ]);
  for (const name of ["phases", "trades"]) {
    const rows = table(csv(r, name));
    expect([sum(rows, "original"), sum(rows, "in_scope")]).toEqual([14.4, 14.4]);
  }
});

it("moves only the group when the phase changes", () => {
  const moved = [s("1", "P1", "4.80"), s("1", "P2", "9.60")];
  const r = record(wall, view([rev("A", two), rev("B", moved, { replaces: "A" })]));
  const report = allocate(r);
  expect(report.views[0].changes).toEqual([
    { line: "1", from: ["P1: 9.60 m2", "P2: 4.80 m2"], to: ["P1: 4.80 m2", "P2: 9.60 m2"] },
  ]);
  const original = (t: string) => table(t).filter((x) => x.entry === "original");
  const before = original(csv(record(wall, view([rev("A", two)]))));
  expect(original(report.views[0].csv)).toEqual(before.map((x) => ({ ...x, revision: "B" })));
  // The order of the revisions and of the shares says nothing.
  const other = allocate(record(wall, view([rev("B", [...moved].reverse(), { replaces: "A" }), rev("A", two)])));
  expect(other.views[0].totals[0].in_scope).toBe("14.40");
  expect(other.views[0].revision).toBe("B");
  const same = allocate(record(wall, view([rev("A", two), rev("B", [...two].reverse(), { replaces: "A" })])));
  expect(same.views[0].changes).toEqual([]);
});

it("leaves 9.60 in scope after phase 2 is withdrawn, and keeps the 4.80 in sight", () => {
  const withdraw = [{ group: "P2", by: "Client" }];
  const gone = rev("B", two, { replaces: "A", withdraw });
  const r = record(wall, view([rev("A", two), gone]));
  const rows = table(csv(r));
  expect(["original", "in_scope", "not_allocated", "withdrawn"].map((c) => sum(rows, c))).toEqual([14.4, 9.6, 0, 4.8]);
  expect(allocate(r)).toMatchObject({ settled: true, views: [{ withdrawn: ["P2"] }] });

  // A later revision that does not mention it leaves it withdrawn.
  const quiet = rev("C", two, { replaces: "B" });
  expect(allocate(record(wall, view([rev("A", two), gone, quiet]))).views[0].totals[0].in_scope).toBe("9.60");
  // The 4.80 does not come back as a rest, in another group or as another number.
  const slips: [Json[], RegExp][] = [
    [[two[0]], /P2 held 4.80 m2 of it when it was withdrawn, and now none/],
    [[s("1", "P1", "14.40")], /now none/],
    [[s("1", "P1", "12.00"), s("1", "P2", "2.40")], /now 2.40/],
    [[s("1", "P1", "9.00"), s("1", "P2", "5.40")], /now 5.40/],
  ];
  for (const [shares, reason] of slips) {
    const at = { replaces: "A", withdraw };
    fault(record(wall, view([rev("A", two), rev("B", shares, at)])), "withdrawn share changed", "1", reason);
    const later = rev("C", shares, { replaces: "B" });
    const all = [rev("A", two), gone, later, rev("D", shares, { replaces: "C" })];
    fault(record(wall, view(all)), "withdrawn share changed", "1", reason);
  }
  // Nor does another line leave the order by moving into it.
  const lines = [...wall, line("2", "3.00")];
  const a = [...two, s("2", "P1", "3.00")];
  const b = [...two, s("2", "P2", "3.00")];
  fault(
    record(lines, view([rev("A", a), rev("B", b, { replaces: "A", withdraw })])),
    "withdrawn share changed",
    "2",
    /held none/,
  );
  // Restored, it counts again and can be shared anew.
  const back = rev("C", [s("1", "P1", "14.40")], { replaces: "B", restore: [{ group: "P2", by: "Client" }] });
  expect(allocate(record(wall, view([rev("A", two), gone, back]))).settled).toBe(true);
});

it("withdraws what stands within a withdrawn group", () => {
  const groups = [{ id: "P1" }, { id: "P2" }, { id: "P2 east", within: "P2" }, { id: "P2 attic", within: "P2 east" }];
  const shares = [s("1", "P1", "9.60"), s("1", "P2 attic", "4.80")];
  const withdraw = [{ group: "P2", by: "Client" }];
  const r = record(wall, view([rev("A", shares), rev("B", shares, { replaces: "A", withdraw })], groups));
  expect(allocate(r).views[0].totals[0]).toMatchObject({ in_scope: "9.60", withdrawn: "4.80" });
  expect(table(csv(r)).find((x) => x.withdrawn)).toMatchObject({ group: "P2 attic", within: "P2 > P2 east" });
  // The inner group was not withdrawn itself, so restoring it would do nothing.
  const c = rev("C", shares, { replaces: "B", restore: [{ group: "P2 attic", by: "Client" }] });
  const all = r.views[0].revisions;
  expect(() => allocate(record(wall, view([...all, c], groups)))).toThrow(
    /nothing to restore, P2 attic is not withdrawn/,
  );
});

it("names the line that is short, over, given twice, split or in another unit", () => {
  const lines = [line("0", "1.00"), ...wall];
  const ok = s("0", "P1", "1.00");
  const one = (shares: Json[], groups?: Json[]) => record(lines, view([rev("A", [ok, ...shares])], groups));
  const report = fault(one([two[0]]), "not allocated", "1", /^4.80 m2 of it is in no group/);
  const rows = table(report.views[0].csv);
  expect([sum(rows, "in_scope"), sum(rows, "not_allocated"), sum(rows, "original")]).toEqual([10.6, 4.8, 15.4]);
  fault(one([]), "not allocated", "1", /^14.40 m2/);
  fault(one([two[0], s("1", "P2", "4.800001")]), "too much", "1", /come to 14.400001, and the line is 14.40/);
  fault(one([two[0], two[0]]), "given twice", "1", /P1 has two shares/);
  fault(one([two[0], s("1", "P2", "4.80", "m")]), "other unit", "1", /in m, and the line is in m2/);
  fault(one([two[0], s("1", "P2", "4800000", "mm2")]), "other unit", "1", /in mm2/);
  fault(one([...two, s("7", "P1", "1")]), "unknown line", "7", /no such line/);
  fault(one([two[0], s("1", "P9", "4.80")]), "unknown group", "1", /P9 is not a group/);

  const inner = [{ id: "P1" }, { id: "P2" }, { id: "P2a", within: "P2" }, { id: "P2b", within: "P2a" }];
  // The shares add up, and still one may hold the other.
  for (const group of ["P2a", "P2b"])
    fault(one([s("1", "P2", "9.60"), s("1", group, "4.80")], inner), "overlap", "1", /is within P2, and both/);
  expect(allocate(one([s("1", "P2b", "9.60"), s("1", "P1", "4.80")], inner)).settled).toBe(true);

  const window = (a: string, b: string, n = "1") =>
    record([line("w", n, "piece")], view([rev("A", [s("w", "P1", a, "piece"), s("w", "P2", b, "piece")])]));
  fault(window("0.5", "0.5"), "split piece", "w", /P1 gets 0.5 of a whole piece/);
  fault(window("1.5", "1.5", "3"), "split piece", "w", /1.5/);
  fault(window("1", "1"), "too much", "w", /come to 2/);
  expect(allocate(window("2", "1", "3")).settled).toBe(true);
  // A new figure for the line is not spread over the old shares.
  fault(record([line("1", "16.20")], view([rev("A", two)])), "not allocated", "1", /^1.80 m2/);
  fault(record([line("1", "12.00")], view([rev("A", two)])), "too much", "1", /14.40/);
});

it("does not add a phase to a trade", () => {
  const phase = [{ id: "P1" }, { id: "P2" }];
  const trade = [{ id: "Boarding" }];
  const phases = view([rev("A", two)], phase);
  const trades = view([rev("A", [s("1", "Boarding", "14.40")])], trade, "trades");
  const sumOf = (shares: Json[]) => view([rev("A", shares)], [...phase, ...trade], "all");
  const all = fault(
    record(wall, phases, trades, sumOf([...two, s("1", "Boarding", "14.40")])),
    "two views",
    "1",
    /P1 is a group of all as well/,
  );
  expect(all.toClarify.find((q: Json) => q.kind === "too much")).toMatchObject({ view: "all", line: "1" });
  expect(all.views.map((v: Json) => v.csv !== null)).toEqual([false, false, false]);
  // Half of each comes to the right total and is still two answers to two questions.
  const half = [s("1", "P1", "7.20"), s("1", "Boarding", "7.20")];
  fault(record(wall, phases, trades, sumOf(half)), "two views", "1", /as well/);
  const spare = view([rev("A", two)], [...phase, { id: "boarding" }]);
  const asked = allocate(record(wall, trades, spare)).toClarify;
  expect(asked.map((q: Json) => [q.kind, q.view, q.line])).toEqual([
    ["two views", "trades", "1"],
    ["two views", "phases", null],
  ]);
});

it("asks every view that shares a group name, in whatever order the views come", () => {
  const phase = [{ id: "P1" }, { id: "P2" }];
  const trade = [{ id: "Boarding" }];
  const half = [s("1", "P1", "7.20"), s("1", "Boarding", "7.20")];
  const all = view([rev("A", half)], [...phase, ...trade], "all");
  const phases = view([rev("A", two)], phase);
  const trades = view([rev("A", [s("1", "Boarding", "14.40")])], trade, "trades");
  const at = join(mkdtempSync(join(tmpdir(), "views-")), "r.json");
  for (const views of [
    [all, phases, trades],
    [phases, trades, all],
    [trades, all, phases],
  ]) {
    const report = allocate(record(wall, ...views));
    writeFileSync(at, JSON.stringify(record(wall, ...views)));
    for (const { name } of views) {
      const asked = report.toClarify.filter((q: Json) => q.kind === "two views" && q.view === name);
      expect(asked.length, name).toBeGreaterThan(0);
      expect(asked[0].line).toBe("1");
      expect(report.views.find((v: Json) => v.name === name)).toMatchObject({ csv: null, totals: null });
      const out = vi.fn();
      expect(main([at, name], out, vi.fn())).toBe(1);
      expect(out).not.toHaveBeenCalled();
    }
  }
});

it("holds a withdrawn group to all it had, if the earlier revision gave it two shares", () => {
  const a = rev("A", [s("1", "P1", "4.80"), s("1", "P2", "4.80"), s("1", "P2", "4.80")]);
  const b = (shares: Json[]) => rev("B", shares, { replaces: "A", withdraw: [{ group: "P2", by: "Client" }] });
  const slip = b([s("1", "P1", "9.60"), s("1", "P2", "4.80")]);
  fault(record(wall, view([a, slip])), "withdrawn share changed", "1", /held 9.60 m2 of it .* now 4.80 m2/);
  const kept = allocate(record(wall, view([a, b([s("1", "P1", "4.80"), s("1", "P2", "9.60")])])));
  expect(kept).toMatchObject({ settled: true, views: [{ totals: [{ in_scope: "4.80", withdrawn: "9.60" }] }] });
  // Another unit is another quantity, even with the same digits.
  const metres = b([s("1", "P1", "4.80"), s("1", "P2", "9.60", "m")]);
  fault(record(wall, view([a, metres])), "withdrawn share changed", "1", /9.60 m2/);
});

it("gives a group its own shares and the sum with everything within it", () => {
  const groups = [{ id: "P1" }, { id: "P2b", within: "P2a" }, { id: "P2a", within: "P2" }, { id: "P2" }, { id: "P3" }];
  const lines = ["1", "2", "3"].map((id) => line(id, ["9.60", "4.80", "1.20"][Number(id) - 1]!));
  const shares = [s("1", "P2", "9.60"), s("2", "P2a", "4.80"), s("3", "P2b", "1.20")];
  const r = record(lines, view([rev("A", shares)], groups));
  expect(allocate(r).views[0].totals[0].byGroup).toEqual([
    { group: "P2b", own: "1.20", withInner: "1.20" },
    { group: "P2a", own: "4.80", withInner: "6.00" },
    { group: "P2", own: "9.60", withInner: "15.60" },
  ]);
  const given = table(csv(r)).filter((x) => x.entry === "share");
  expect(given.map((x) => x.within)).toEqual(["", "P2", "P2 > P2a"]);
  // A spreadsheet finds the same 15.60 from the two columns.
  const inP2 = given.filter((x) => x.group === "P2" || x.within!.split(" > ").includes("P2"));
  expect(sum(inP2, "in_scope")).toBe(15.6);
  // A group with no share of its own is listed for what stands within it. A withdrawn one is not.
  const only = record([line("1", "1.20")], view([rev("A", [s("1", "P2b", "1.20")])], groups));
  expect(allocate(only).views[0].totals[0].byGroup.at(-1)).toEqual({ group: "P2", own: "0.00", withInner: "1.20" });
  const gone = rev("B", shares, { replaces: "A", withdraw: [{ group: "P2a", by: "Client" }] });
  expect(allocate(record(lines, view([rev("A", shares), gone], groups))).views[0].totals[0].byGroup).toEqual([
    { group: "P2", own: "9.60", withInner: "9.60" },
  ]);
  expect(() => allocate(record(wall, view([rev("A", [])], [{ id: "P2 > a" }])))).toThrow(/ > /);
  const deep = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `g${i}`, ...(i && { within: `g${i - 1}` }) }));
  expect(() => allocate(record(wall, view([rev("A", [s("1", "g5", "14.40")])], deep(6))))).not.toThrow();
  expect(() => allocate(record(wall, view([rev("A", [])], deep(7))))).toThrow(/six levels/);
});

it("asks about two methods that differ only in capitals or spaces", () => {
  const lines = [line("1", "1"), line("2", "2", "m2", { method: "Net" }), line("3", "3", "m2", { method: "gross" })];
  const shares = lines.map((l) => s(l.line, "P1", l.value));
  const other = view(
    [
      rev(
        "A",
        shares.map((x) => ({ ...x, group: "T" })),
      ),
    ],
    [{ id: "T" }],
    "trades",
  );
  const report = fault(
    record(lines, view([rev("A", shares)]), other),
    "method spelling",
    "2",
    /its method is Net, and line 1 has net/,
  );
  expect(report.views.map((v: Json) => v.csv)).toEqual([null, null]);
  expect(report.toClarify.map((q: Json) => q.view)).toEqual(["phases", "trades"]);
});

it("keeps line numbers, units and decimals through a CSV in any order", () => {
  const lines = [
    line("1.10", "14.40", "m2", { description: 'Wall 3" thick, "north"' }),
    line("01", "0.100", "m3", { description: "墙；北，一" }),
    line("1.1", "1234567890.123456", "m", { method: "axis, to axis" }),
    line("W-7", "2", "piece"),
  ];
  const shares = lines.flatMap((l) =>
    l.unit === "piece"
      ? [s(l.line, "P1", "1", "piece"), s(l.line, "P2", "1", "piece")]
      : l.line === "1.10"
        ? [s("1.10", "P2", "4.8"), s("1.10", "P1", "9.60")]
        : [s(l.line, "P1", l.value, l.unit)],
  );
  const r = record(lines, view([rev("A", shares)]));
  const rows = table(csv(r));
  const original = rows.filter((x) => x.entry === "original");
  expect(
    original.map((x) => ({
      line: x.line,
      description: x.description,
      method: x.method,
      unit: x.unit,
      value: x.original,
    })),
  ).toEqual(lines);
  const given = rows
    .filter((x) => x.entry === "share")
    .map((x) => ({ line: x.line, group: x.group, value: x.in_scope, unit: x.unit }));
  const sorted = (list: Json[]) => list.map((x) => JSON.stringify(x, ["line", "group", "value", "unit"])).sort();
  expect(sorted(given)).toEqual(sorted(shares));
  const turned = record([...lines].reverse(), view([rev("A", [...shares].reverse())]));
  expect(csv(turned).split("\n").sort()).toEqual(csv(r).split("\n").sort());
  // What was read back is a record again, and gives the same file.
  const again = record(
    original.map((x, i) => ({ ...lines[i], line: x.line, unit: x.unit, value: x.original })),
    view([rev("A", given)]),
  );
  expect(csv(again)).toBe(csv(r));
});

it("does not add two methods or two units", () => {
  const lines = [line("1", "0.1"), line("2", "0.2"), line("3", "5", "m2", { method: "gross" }), line("4", "7", "m")];
  const shares = lines.map((l) => s(l.line, "P1", l.value, l.unit));
  const { totals } = allocate(record(lines, view([rev("A", shares)]))).views[0];
  expect(totals.map((t: Json) => [t.method, t.unit, t.original, t.in_scope])).toEqual([
    ["net", "m2", "0.3", "0.3"],
    ["gross", "m2", "5", "5"],
    ["net", "m", "7", "7"],
  ]);
});

it("refuses a record it would have to guess at", () => {
  const bad = (r: Json, reason: RegExp) => expect(() => allocate(r)).toThrow(reason);
  const v = (revisions: Json[], groups?: Json[]) => record(wall, view(revisions, groups));
  for (const value of [14.4, "14,40", "1e1", "-1", null, "", "1.1234567"])
    bad(record([{ ...wall[0], value }], view([rev("A", [])])), /plain decimal/);
  bad(v([rev("A", [s("1", "P1", "0")])]), /share of 0/);
  bad(v([rev("A", [s("1", "P1", "9", "sqm")])]), /unit/);
  bad(record([...wall, ...wall], view([rev("A", two)])), /line 1 repeats 1/);
  bad(v([rev("A", two)], [{ id: "P1" }, { id: "p1" }]), /p1 repeats P1/);
  bad(
    v(
      [rev("A", two)],
      [
        { id: "P1", within: "P2" },
        { id: "P2", within: "P1" },
      ],
    ),
    /within itself/,
  );
  bad(v([rev("A", two)], [{ id: "P1", within: "P9" }]), /unknown group/);
  bad(v([rev("A", two), rev("B", two)]), /2 revisions read as current/);
  bad(v([rev("A", two, { replaces: "B" }), rev("B", two, { replaces: "A" })]), /no revisions read as current/);
  bad(v([rev("A", two, { replaces: "B" }), rev("B", two, { replaces: "A" }), rev("C", two)]), /circle/);
  bad(v([rev("B", two, { replaces: "A" })]), /A, which is not here/);
  const w = [{ group: "P2", by: "Client" }];
  bad(v([rev("A", two, { withdraw: [{ group: "P9", by: "Client" }] })]), /no group P9/);
  bad(v([rev("A", two, { restore: w })]), /nothing to restore/);
  bad(v([rev("A", two, { withdraw: w }), rev("B", two, { replaces: "A", withdraw: w })]), /nothing to withdraw/);
  bad(v([rev("A", two, { withdraw: w, restore: w })]), /at once/);
  bad(v([rev("A", two, { withdrawn: w })]), /unsupported field on revision: withdrawn/);
  for (const start of ["=", "+", "-", "@"]) bad(record([line(`${start}1`, "1")], view([rev("A", [])])), /as a formula/);
  const many = Array.from({ length: 1001 }, (_, i) => line(`${i}`, "1"));
  bad(record(many, view([rev("A", [])])), /lines: expected/);
  const shares = Array.from({ length: 2501 }, () => s("1", "P1", "1"));
  bad(v([rev("A", shares), rev("B", shares, { replaces: "A" })]), /too large|up to 5000/);
});

it("agrees with plain addition on records put together at random", () => {
  let seed = 142;
  const any = (n: number) => {
    seed = (seed * 48271) % 2147483647;
    return seed % n;
  };
  const seen = { settled: 0, rest: 0, over: 0, withdrawn: 0 };
  for (let n = 0; n < 800; n++) {
    // Hundredths as whole numbers, so that the addition here is exact as well.
    const text = (cents: number) => (cents / 100).toFixed(2);
    const size = Array.from({ length: 1 + any(4) }, () => 100 + any(900));
    const out = any(2) === 1;
    const want = { in_scope: 0, not_allocated: 0, withdrawn: 0 };
    const shares: Json[] = [];
    const over: string[] = [];
    const short: string[] = [];
    size.forEach((all, i) => {
      let left = all;
      for (const group of ["P1", "P2", "P3"]) {
        const part = group === "P3" && any(2) ? left + (any(4) ? 0 : 1) : any(left);
        if (part <= 0) continue;
        shares.push(s(`${i}`, group, text(part)));
        want[out && group === "P2" ? "withdrawn" : "in_scope"] += part;
        left -= part;
      }
      if (left < 0) over.push(`${i}`);
      if (left > 0) short.push(`${i}`);
      want.not_allocated += Math.max(left, 0);
    });
    const extra = out ? { withdraw: [{ group: "P2", by: "Client" }] } : {};
    const groups = ["P1", "P2", "P3"].map((id) => ({ id }));
    const r = record(
      size.map((v, i) => line(`${i}`, text(v))),
      view([rev("A", shares), rev("B", shares, { replaces: "A", ...extra })], groups),
    );
    const report = allocate(r);
    const asked = (kind: string) => report.toClarify.filter((q: Json) => q.kind === kind).map((q: Json) => q.line);
    expect(asked("too much")).toEqual(over);
    expect(asked("not allocated")).toEqual(short);
    expect(report.toClarify).toHaveLength(over.length + short.length);
    seen[over.length ? "over" : short.length ? "rest" : "settled"]++;
    if (over.length) {
      expect(report.views[0].csv).toBeNull();
      continue;
    }
    const rows = table(report.views[0].csv);
    for (const [column, cents] of Object.entries(want)) {
      expect(sum(rows, column)).toBe(cents / 100);
      expect(report.views[0].totals[0][column]).toBe(text(cents));
    }
    expect(sum(rows, "original")).toBe(size.reduce((a, b) => a + b, 0) / 100);
    if (want.withdrawn) seen.withdrawn++;
  }
  expect(Math.min(...Object.values(seen))).toBeGreaterThan(50);
});

it("prints one view as CSV, or the whole check as JSON", () => {
  const [out, err] = [vi.fn(), vi.fn()];
  expect(main([file], out, err)).toBe(0);
  const report = JSON.parse(out.mock.calls[0]![0]);
  expect(report.views[0]).not.toHaveProperty("csv");
  expect(
    report.views.map((v: Json) => v.totals.map((t: Json) => [t.unit, t.original, t.in_scope, t.withdrawn])),
  ).toEqual([
    [
      ["m2", "14.40", "9.60", "4.80"],
      ["piece", "3", "2", "1"],
    ],
    [
      ["m2", "14.40", "14.40", "0.00"],
      ["piece", "3", "3", "0"],
    ],
  ]);
  expect(main([file, "phases"], out, err)).toBe(0);
  expect(out.mock.calls[1]![0]).toBe(allocate(JSON.parse(readFileSync(file, "utf8"))).views[0].csv);
  expect(err).not.toHaveBeenCalled();
  for (const [args, reason] of [
    [[file, "phases", "trades"], /one at a time/],
    [[file, "floors"], /no view floors. The record has phases, trades/],
    [[], /usage/],
  ] as const) {
    expect(main([...args], out, err)).toBe(1);
    expect(err.mock.calls.at(-1)![0]).toMatch(reason);
  }
  expect(out).toHaveBeenCalledTimes(2);

  const at = join(mkdtempSync(join(tmpdir(), "allocation-")), "r.json");
  const lines = Array.from({ length: 25 }, (_, i) => line(`${i}`, "1"));
  writeFileSync(at, JSON.stringify(record(lines, view([rev("A", [])]))));
  const fail = vi.fn();
  // A rest is printed with the file. Anything else that is wrong gives no file.
  expect(main([at, "phases"], out, fail)).toBe(1);
  expect(out).toHaveBeenCalledTimes(3);
  expect(fail.mock.calls.at(0)![0]).toBe("line 0: 1 m2 of it is in no group");
  expect(fail.mock.calls.at(-1)![0]).toBe("and 5 more");
  writeFileSync(at, JSON.stringify(record(wall, view([rev("A", [...two, s("1", "P2", "1")])]))));
  expect(main([at, "phases"], out, fail)).toBe(1);
  expect(out).toHaveBeenCalledTimes(3);
});
