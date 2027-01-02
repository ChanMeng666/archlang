/** Quantities added by hand (AF141): each thing on the list counts once whatever arrives later, and no total is given while an item is open. */
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it, vi } from "vitest";
// @ts-expect-error plain Node example outside the TypeScript program
import { main, supplement } from "../tools/quantity-review/supplement.mjs";

type Json = any;
const file = "tools/quantity-review/supplement.json";
const example = (): Json => JSON.parse(readFileSync(file, "utf8"));

const thing = (part: string, more = {}) => ({
  scope: "ground floor",
  part,
  side: "room side",
  method: "net",
  unit: "m2",
  stage: "drawn",
  ...more,
});
const item = (part: string, more = {}) => ({ id: `item ${part}`, ...thing(part, more) });
const of = (part: string, more = {}) => ({ project: "P", ...thing(part, more) });
const row = (id: string, kind: string, value: string | null, drafts: string[], more: Json = {}) => ({
  id,
  kind,
  of: of("102"),
  covers: "whole",
  drafts,
  ...(value !== null && { value }),
  source: "sheet 1",
  ...(kind !== "measured" && { by: "Ann" }),
  ...more,
});
const hand = (drafts = ["A"], value = "3.60", more = {}) => row("hand", "manual", value, drafts, more);
const drawn = (drafts = ["B"], value = "3.60", more = {}) => row("drawn", "measured", value, drafts, more);
const swap = (more = {}) => ({ id: "c", counts: ["drawn"], insteadOf: ["hand"], value: "3.60", by: "Ann", ...more });
const record = (rows: Json[], confirmations: Json[] = [], more: Json = {}) => ({
  project: "P",
  draft: "B",
  drafts: ["A", "B"],
  expected: [item("102")],
  rows,
  confirmations,
  ...more,
});
const totals = (r: Json) => supplement(r).totals.map((t: Json) => t.total);
/** One open question of this kind, no total, and nothing passed off as counted. */
function held(r: Json, kind: string, reason: RegExp) {
  const report = supplement(r);
  expect(report.settled).toBe(false);
  expect(report.toClarify.map((q: Json) => q.kind)).toContain(kind);
  const asked = report.toClarify.find((q: Json) => q.kind === kind);
  expect(asked.reason).toMatch(reason);
  expect(asked.settledBy).toBeTruthy();
  expect(report.totals.every((t: Json) => t.total === null)).toBe(true);
  return report;
}

it("counts the wall once after the drawn figure stands in for the one by hand", () => {
  const r = record([hand(), drawn()], [swap()]);
  const report = supplement(r);
  expect(report.totals).toEqual([
    { stage: "drawn", method: "net", unit: "m2", total: "3.60", countedSoFar: "3.60", excluded: [], open: [] },
  ]);
  expect(report.settled).toBe(true);
  expect(report.history).toEqual([
    { ...hand(), use: "replaced" },
    { ...drawn(), use: "counted" },
  ]);
  // Equal or not, two figures wait until somebody says which one counts.
  held(record([hand(), drawn()]), "open", /nobody said/);
  held(record([hand(["A", "B"]), drawn()]), "open", /nobody said/);
  held(record([drawn(), { ...drawn(), id: "again" }]), "open", /nobody said/);
});

it("keeps another stretch of wall with the same figure", () => {
  const two = { expected: [item("102"), item("103")] };
  const other = { ...drawn(), id: "other", of: of("103") };
  expect(totals(record([hand(), drawn(), other], [swap()], two))).toEqual(["7.20"]);
  // A confirmation across the two walls drops neither and leaves the total open.
  const wrong = held(record([hand(["B"]), other], [swap({ counts: ["other"] })], two), "mismatch", /differ in part/);
  expect(wrong.lines.map((l: Json) => l.value)).toEqual(["3.60", "3.60"]);
});

it("holds the total while only part of the item is drawn", () => {
  const part = drawn(["B"], "2.00", { covers: "part" });
  held(record([part]), "part", /only part/);
  held(record([hand(), part], [swap({ value: "2.00" })]), "part", /only part/);
  const rest = row("rest", "manual", "1.60", ["B"], { covers: "part" });
  const both = swap({ counts: ["drawn", "rest"] });
  held(record([hand(), part, rest], [swap({ value: "2.00" })]), "open", /leaves out/);
  expect(totals(record([hand(), part, rest], [both]))).toEqual(["3.60"]);
  // Parts that somebody left out count for nothing and do not hide the rest.
  const { value: _, ...out } = { ...rest, kind: "excluded" };
  expect(totals(record([hand(), part, out], [{ ...both, value: "2.00" }]))).toEqual(["2.00"]);
  // A figure for the whole beside another would be added to it.
  held(
    record([hand(["A", "B"]), part], [swap({ counts: ["drawn", "hand"], insteadOf: [], value: "5.60" })]),
    "open",
    /whole/,
  );
});

it("says in which property a figure misses its item", () => {
  const wrong: [Json, RegExp][] = [
    [{ project: "Q" }, /its project is Q, and item 102 has P/],
    [{ scope: "upper floor" }, /its scope is upper floor/],
    [{ part: "103" }, /its part is 103/],
    [{ side: "street side" }, /its side is street side/],
    [{ side: null }, /its side is null/],
    [{ method: "gross" }, /its method is gross/],
    [{ unit: "mm2" }, /its unit is mm2, and item 102 has m2/],
    [{ unit: "m" }, /its unit is m, /],
    [{ stage: "planned" }, /its stage is planned/],
    [{ stage: "planned", unit: "m" }, /no item on the list/],
  ];
  for (const [more, reason] of wrong) {
    const stray = { ...drawn(), of: { ...of("102"), ...more } };
    const report = held(record([hand(["B"]), stray]), "not on the list", reason);
    expect(report.history[1].use).toBe("not on the list");
    held(record([hand(["B"]), stray], [swap()]), "mismatch", /not about one thing/);
  }
  // What was written by hand does not vanish with an item that left the list. An old reading does.
  held(record([drawn(), hand(["A"], "1.00", { of: of("9") })]), "not on the list", /its part/);
  expect(totals(record([drawn(), { ...drawn(["A"]), id: "old", of: of("9") }]))).toEqual(["3.60"]);
});

it("goes back to the earlier draft and forward again", () => {
  const rest = row("rest", "manual", "1.60", ["B"], { covers: "part" });
  const r = record([hand(), drawn(["B"], "2.00", { covers: "part" }), rest], [swap({ counts: ["drawn", "rest"] })]);
  expect(totals(r)).toEqual(["3.60"]);
  const back = supplement({ ...r, draft: "A" });
  expect(back.lines[0]).toMatchObject({ value: "3.60", counted: ["hand"] });
  expect(back.laterDrafts).toEqual(["B"]);
  expect(back.history.map((h: Json) => h.use)).toEqual(["counted", "later draft", "later draft"]);
  expect(back.settled).toBe(true);
  // The wall left the drawing again. The old figure by hand was never checked for that draft.
  const c = { ...r, drafts: ["A", "B", "C"], draft: "C" };
  held({ ...c, rows: [hand()], confirmations: [] }, "missing", /hand was not checked for draft C/);
  held({ ...c, rows: [hand(), drawn()], confirmations: [swap()] }, "missing", /not checked for draft C/);
  expect(totals({ ...c, rows: [hand(["A", "C"]), drawn()], confirmations: [swap()] })).toEqual(["3.60"]);
});

it("gives no total without a list, or for an item that nothing was received for", () => {
  for (const expected of [undefined, []]) {
    const r = record([drawn()], [], { expected });
    if (!expected) delete r.expected;
    const report = supplement(r);
    expect(report.toClarify[0].kind).toBe("no list");
    expect([report.totals, report.settled, report.history[0].use]).toEqual([[], false, "not on the list"]);
  }
  const report = held(
    record([drawn()], [], { expected: [item("102"), item("103")] }),
    "missing",
    /nothing was received/,
  );
  expect(report.totals[0]).toMatchObject({ total: null, countedSoFar: "3.60", open: ["item 103"] });
});

it("adds nothing when the same rows and confirmations arrive again", () => {
  const r = record([hand(), drawn()], [swap()]);
  const again = (o: Json) => Object.fromEntries(Object.entries(o).reverse());
  const twice = { ...r, rows: [...r.rows, ...r.rows.map(again)], confirmations: [swap(), again(swap())] };
  twice.expected = [...r.expected, again(r.expected[0])];
  expect(supplement(twice)).toEqual(supplement(r));
  expect(supplement({ ...r, rows: [...r.rows].reverse() }).totals).toEqual(supplement(r).totals);
  expect(() => supplement({ ...r, rows: [...r.rows, drawn(["B"], "3.61")] })).toThrow(/drawn was given twice/);
  // Two confirmations that agree are one answer. Two that do not are none.
  expect(totals({ ...r, confirmations: [swap(), swap({ id: "d" })] })).toEqual(["3.60"]);
  const other = swap({ id: "d", counts: ["hand"], insteadOf: ["drawn"] });
  held({ ...r, rows: [hand(["A", "B"]), drawn()], confirmations: [swap(), other] }, "conflict", /c and d/);
});

it("keeps planned, drawn and as-built figures of one wall apart", () => {
  const at = (stage: string) => ({ of: of("101", { stage }) });
  const expected = ["planned", "drawn", "as built"].map((stage) => ({ ...item("101", { stage }), id: stage }));
  const rows = [row("p", "manual", "3.60", ["B"], at("planned")), row("d", "measured", "3.60", ["B"], at("drawn"))];
  const report = supplement(record(rows, [], { expected }));
  expect(report.totals.map((t: Json) => [t.stage, t.total])).toEqual([
    ["planned", "3.60"],
    ["drawn", "3.60"],
    ["as built", null],
  ]);
  expect(report.lines[2]).toMatchObject({ status: "missing", value: null });
  const built = row("b", "manual", "3.60", ["B"], at("as built"));
  const all = supplement(record([...rows, built], [], { expected }));
  expect(all.totals.map((t: Json) => t.total)).toEqual(["3.60", "3.60", "3.60"]);
  expect(all.history).toHaveLength(3);
  // The planned figure cannot be confirmed into the built one, nor a reading off a drawing.
  const join = [{ id: "c", counts: ["b"], insteadOf: ["p"], value: "3.60", by: "Ann" }];
  expect(supplement(record([...rows, built], join, { expected })).toClarify[0].reason).toMatch(/differ in stage/);
  const copied = supplement(record([...rows, { ...rows[1], id: "x", ...at("as built") }], [], { expected }));
  expect(copied.lines[2].status).toBe("no evidence");
  expect(copied.totals[2].total).toBeNull();
});

it("tells an estimate, an exclusion, a zero and missing evidence apart", () => {
  const guess = row("guess", "estimate", "3.60", ["B"]);
  held(record([guess]), "provisional", /is an estimate/);
  const promote = swap({ counts: ["guess"], insteadOf: ["hand"] });
  held(record([guess, hand()], [promote]), "provisional", /is an estimate/);
  held(record([guess, drawn()]), "open", /nobody said/);
  expect(totals(record([guess, drawn()], [swap({ insteadOf: ["guess"] })]))).toEqual(["3.60"]);

  const none = row("none", "zero", null, ["B"]);
  const out = row("out", "excluded", null, ["B"]);
  expect(supplement(record([none])).lines[0]).toMatchObject({ status: "zero", value: "0" });
  expect(supplement(record([out])).lines[0]).toMatchObject({ status: "excluded", value: null });
  expect(supplement(record([out])).totals[0]).toMatchObject({ total: "0", excluded: ["item 102"] });
  expect(totals(record([none, hand()], [swap({ counts: ["none"], value: "0" })]))).toEqual(["0"]);
  expect(totals(record([out, hand()], [swap({ counts: ["out"], value: null })]))).toEqual(["0"]);
  // It was left out of the order, and then somebody drew it.
  held(record([{ ...out, drafts: ["A"] }, drawn()]), "open", /nobody said/);
  held(record([{ ...none, drafts: ["A"] }, drawn()]), "open", /nobody said/);

  const { source: _s, ...bare } = drawn();
  held(record([bare]), "no evidence", /drawn has no source/);
  for (const r of [hand(["B"]), none, out]) {
    const { by: _b, ...nobody } = r as Json;
    held(record([nobody]), "no evidence", /who stands behind/);
  }
});

it("asks again when the confirmed figure is no longer the one in the rows", () => {
  held(record([hand(), drawn(["B"], "3.80")], [swap()]), "stale", /given for 3.60, and the rows now make 3.80/);
  held(record([drawn(["B"], "3.80")], [swap({ insteadOf: [] })]), "stale", /3.80/);
  held(record([hand(), drawn()], [swap({ value: null })]), "stale", /null/);
  expect(totals(record([hand(), drawn(["B"], "3.6")], [swap()]))).toEqual(["3.6"]);
  const more = row("new", "manual", "1.00", ["B"]);
  held(record([hand(), drawn(), more], [swap()]), "open", /leaves out/);
});

it("adds exactly, and never across stages, methods or units", () => {
  const kinds = [{}, {}, {}, { method: "gross" }, { unit: "mm2" }, { unit: "piece" }];
  const expected = kinds.map((k, i) => item(`${i}`, k));
  const values = ["0.1", "0.2", "1234567.123456", "5", "3600000", "2"];
  const rows = kinds.map((k, i) => drawn(["B"], values[i], { id: `r${i}`, of: of(`${i}`, k) }));
  expect(totals(record(rows, [], { expected }))).toEqual(["1234567.423456", "5", "3600000", "2"]);
});

it("refuses a list that holds one thing twice", () => {
  const list =
    (...more: Json[]) =>
    () =>
      supplement(record([], [], { expected: [item("102"), ...more] }));
  expect(list({ ...item("102"), id: "b" })).toThrow(/b repeats all or part of item 102/);
  expect(list({ ...item("102", { side: "Room  Side" }), id: "b" })).toThrow(/repeats/);
  expect(list({ ...item("102", { side: "both" }), id: "b" })).toThrow(/repeats/);
  expect(list({ ...item("102", { side: null }), id: "b" })).toThrow(/repeats/);
  expect(list({ ...item("102", { side: "both" }), id: "a" }, item("103"))).toThrow(/repeats/);
  for (const more of [{ side: "street side" }, { unit: "m" }, { method: "gross" }, { stage: "planned" }])
    expect(list({ ...item("102", more), id: "b" })).not.toThrow();
  const both = [{ ...item("102", { side: "both" }), id: "a" }, item("102")];
  expect(() => supplement(record([], [], { expected: both }))).toThrow(/repeats/);
});

it("refuses a record it would have to guess at", () => {
  const rows = (more: Json, drop?: string) => {
    const r: Json = { ...hand(), ...more };
    if (drop) delete r[drop];
    return () => supplement(record([r]));
  };
  for (const value of [3.6, "3,60", "1e3", "-1", "", " 3.6", ".5", "03", "3.6000001", null, ["3.6"]])
    expect(rows({ value })).toThrow(/plain decimal/);
  expect(rows({ value: "0.00" })).toThrow(/figure of 0/);
  expect(rows({ value: "1.5", of: of("102", { unit: "piece" }) })).toThrow(/part of a piece/);
  expect(rows({ of: of("102", { unit: "sqm" }) })).toThrow(/unit/);
  expect(rows({ of: of("102", { stage: "built" }) })).toThrow(/stage/);
  expect(rows({ of: of("102", { part: "" }) })).toThrow(/part/);
  expect(rows({ of: of(" 102") })).toThrow(/part/);
  expect(rows({ kind: "zero" })).toThrow(/unsupported field on row: value/);
  expect(rows({ kind: "constructor" }, "value")).toThrow(/kind/);
  expect(rows({ confirmed: true })).toThrow(/unsupported field on row: confirmed/);
  expect(rows({}, "covers")).toThrow(/covers missing/);
  expect(rows({ covers: "most" })).toThrow(/whole or part/);
  expect(rows({ drafts: ["Z"] })).toThrow(/not listed/);
  expect(rows({ drafts: [] })).toThrow(/expected 1 to/);
  const c = (more: Json) => () => supplement(record([hand(), drawn()], [swap(more)]));
  expect(c({ counts: ["nobody"] })).toThrow(/unknown row nobody/);
  expect(c({ insteadOf: ["drawn"] })).toThrow(/twice/);
  expect(c({ counts: [] })).toThrow(/expected 1 to/);
  expect(() => supplement(record([], [], { draft: "Z" }))).toThrow(/draft is not one of/);
  expect(() => supplement(record([], [], { drafts: ["A", "B", "B"] }))).toThrow(/listed twice/);
  const long = { note: "x".repeat(128) };
  expect(() => supplement(record(Array.from({ length: 1001 }, (_, i) => hand(["A"], "1", { id: `${i}` }))))).toThrow(
    /rows: expected/,
  );
  expect(() =>
    supplement(record(Array.from({ length: 900 }, (_, i) => hand(["A"], "1", { id: `${i}`, ...long })))),
  ).toThrow(/too large/);
});

it("asks when two confirmations count different rows, whichever of them names every row", () => {
  // `drawn` for `hand` and the estimate, and `hand` for `drawn`. Only the first one names all three.
  const rows = [hand(["A", "B"], "5.00"), drawn(), row("extra", "estimate", "4.00", ["B"])];
  const first = swap({ id: "c1", insteadOf: ["hand", "extra"] });
  const second = swap({ id: "c2", counts: ["hand"], insteadOf: ["drawn"], value: "5.00" });
  for (const both of [
    [first, second],
    [second, first],
  ])
    held(record(rows, both), "conflict", /c1 and c2|c2 and c1/);
  expect(totals(record(rows, [first]))).toEqual(["3.60"]);
  // The same row with another figure is no agreement either.
  held(record(rows, [first, swap({ id: "c3", value: "3.50" })]), "stale", /c3 was given for 3.50/);
});

it("names what was excluded beside a drawn part", () => {
  const { value: _, ...out } = row("out", "excluded", "1", ["B"], { covers: "part" });
  const part = drawn(["B"], "2.00", { covers: "part" });
  const both = swap({ counts: ["drawn", "out"], insteadOf: [], value: "2.00" });
  const report = supplement(record([part, out], [both]));
  expect(report.totals[0]).toMatchObject({ total: "2.00", excluded: ["item 102"] });
  expect(report.lines[0]).toMatchObject({ status: "counted", value: "2.00", counted: ["drawn"], excluded: ["out"] });
  expect(report.history.map((h: Json) => h.use)).toEqual(["counted", "excluded"]);
  // One that was replaced is no longer left out.
  const back = supplement(record([{ ...out, covers: "whole" }, drawn()], [swap({ insteadOf: ["out"] })]));
  expect([back.totals[0].excluded, back.lines[0].excluded]).toEqual([[], []]);
});

it("asks about two methods that differ only in capitals or spaces", () => {
  for (const method of ["Net", "NET", "ｎｅｔ"]) {
    const expected = [item("102"), item("103", { method })];
    const rows = [drawn(), drawn(["B"], "1.00", { id: "other", of: of("103", { method }) })];
    const report = held(record(rows, [], { expected }), "method spelling", /item 103 has .*, and item 102 has net/);
    expect(report.totals).toHaveLength(2);
  }
  const expected = [item("102"), item("103", { method: "gross" })];
  const rows = [drawn(), drawn(["B"], "1.00", { id: "other", of: of("103", { method: "gross" }) })];
  expect(supplement(record(rows, [], { expected })).settled).toBe(true);
});

/**
 * A second reading for whole rows with a source and the confirmed figure. It puts each row forward as the
 * answer in turn. The row stands if nobody who spoke about this draft chose another, and one person
 * struck out every rival. Nothing is grouped or compared as a set.
 */
function byHand(r: Json, part: string): string | null {
  const now = r.drafts.indexOf(r.draft);
  const here = (x: Json) => x.drafts.some((d: string) => d === r.draft);
  const past = (x: Json) => x.kind !== "measured" && x.drafts.some((d: string) => r.drafts.indexOf(d) <= now);
  const rows = r.rows.filter((x: Json) => x.of.part === part);
  const said = r.confirmations.filter((c: Json) => rows.some((x: Json) => x.id === c.counts[0] && here(x)));
  const stands = (x: Json) => {
    if (!here(x) || x.kind === "estimate") return false;
    if (said.some((c: Json) => c.counts[0] !== x.id)) return false;
    const rivals = rows.filter((y: Json) => y.id !== x.id && (here(y) || past(y)));
    return !rivals.length || said.some((c: Json) => !rivals.some((y: Json) => !c.insteadOf.includes(y.id)));
  };
  const standing = rows.filter(stands);
  expect(standing.length).toBeLessThan(2);
  return standing[0]?.value ?? null;
}

it("agrees with a slow second reading on records put together at random", () => {
  let seed = 141;
  const any = (n: number) => {
    seed = (seed * 48271) % 2147483647;
    return seed % n;
  };
  const seen = { counted: 0, open: 0, replaced: 0, conflict: 0 };
  for (let n = 0; n < 1500; n++) {
    const parts = ["102", "103"];
    const rows = Array.from({ length: 1 + any(5) }, (_, i) =>
      row(
        `r${i}`,
        ["measured", "manual", "manual", "estimate"][any(4)]!,
        `${1 + any(3)}.50`,
        [["A"], ["B"], ["C"], ["A", "B"], ["B", "C"]][any(5)]!,
        {
          of: of(parts[any(2)]!),
        },
      ),
    );
    const confirmations = Array.from({ length: any(6) }, (_, i) => {
      const one = rows[any(rows.length)]!;
      const rest = rows.filter((x) => x !== one && x.of.part === one.of.part && any(4));
      return { id: `c${i}`, counts: [one.id], insteadOf: rest.map((x) => x.id), value: (one as Json).value, by: "Ann" };
    });
    const r = record(rows, confirmations, {
      drafts: ["A", "B", "C"],
      draft: "ABC"[any(3)],
      expected: parts.map((p) => item(p)),
    });
    const report = supplement(r);
    const want = parts.map((p) => byHand(r, p));
    expect(
      report.lines.map((l: Json) => l.value),
      JSON.stringify(r),
    ).toEqual(want);
    const sum = want.every((v) => v !== null) ? want.reduce((s, v) => s + Number(v), 0) : null;
    expect(report.totals[0].total === null ? null : Number(report.totals[0].total)).toBe(sum);
    // Every row comes back once, as it was written.
    expect(report.history.map(({ use, ...x }: Json) => x)).toEqual(rows);
    for (const v of want) seen[v === null ? "open" : "counted"]++;
    seen.conflict += report.lines.filter((l: Json) => l.status === "conflict").length;
    seen.replaced += report.history.filter((h: Json) => h.use === "replaced").length;
  }
  expect(Math.min(seen.counted, seen.open, seen.replaced, seen.conflict)).toBeGreaterThan(100);
});

it("prints the example in the README and fails the command while an item is open", () => {
  const [out, err] = [vi.fn(), vi.fn()];
  expect(main([file], out, err)).toBe(1);
  const report = JSON.parse(out.mock.calls[0]![0]);
  expect(report).toEqual(supplement(example()));
  expect(report.totals.map((t: Json) => [t.stage, t.total])).toEqual([
    ["drawn", "10.80"],
    ["planned", null],
    ["as built", null],
  ]);
  const settled = example();
  settled.expected = settled.expected.filter((i: Json) => i.stage === "drawn");
  settled.rows = settled.rows.filter((r: Json) => r.of.stage === "drawn");
  const at = join(mkdtempSync(join(tmpdir(), "supplement-")), "r.json");
  writeFileSync(at, JSON.stringify(settled));
  expect(main([at], out, err)).toBe(0);
  expect(err).not.toHaveBeenCalled();
  expect(main([], out, err)).toBe(1);
  writeFileSync(at, " ".repeat(262_144 * 3 + 1));
  expect(main([at], out, err)).toBe(1);
  expect(err.mock.calls[1]![0]).toMatch(/too large/);
});
