/** Each quantity row leads back to its objects and source, and a changed draft is compared unrounded (AF130). */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";
import { withTmpDir } from "./helpers/tmp.js";
// @ts-expect-error plain repository example outside the TypeScript program
import { revisions } from "../tools/editor-host/delivery/evidence.mjs";
import {
  checkTable,
  exampleAgreements,
  exampleTable,
  main,
  quantityTable,
  toText,
  // @ts-expect-error plain repository example outside the TypeScript program
} from "../tools/editor-host/delivery/quantities.mjs";

// Every expected figure is worked out by hand in docs/plans/product-roadmap/design/four-sheets.md, "quantities":
// clear depth 8000 - 400 = 7600, and the partition takes 50 mm from each room.
type Row = Record<string, any>;
const agreements = exampleAgreements();
const paving = JSON.parse(agreements[0].text);
const glazing = JSON.parse(agreements[1].text);
const file = (...records: Row[]) => [
  { file: "agreed.jsonl", version: "1", text: records.map((r) => JSON.stringify(r)).join("\n") },
];
const rowsOf = (table: Row) => new Map<string, Row>(table.rows.map((r: Row) => [r.no, r]));
const codes = (table: Row) => table.problems.map((p: Row) => p.code);
function row(table: Row, no: string): Row {
  const found = table.rows.filter((r: Row) => r.no === no);
  expect(found, no).toHaveLength(1);
  return found[0];
}

it.each([
  ["A", 36_100_000, 51_300_000, 90_000, 87_490_000, "0.0900 m²", "87.4900 m²"],
  ["B", 36_100_000, 51_300_000, 104_900, 87_504_900, "0.1049 m²", "87.5049 m²"],
  ["C", 32_300_000, 55_100_000, 104_900, 87_504_900, "0.1049 m²", "87.5049 m²"],
])("measures revision %s as worked out by hand", (id, bedroom, living, strip, covered, stripShown, coveredShown) => {
  const table = exampleTable(id);
  expect(table.problems).toEqual([]);
  expect(table.to_check).toEqual([]);
  expect(row(table, "1.net.bedroom").raw).toBe(bedroom);
  expect(row(table, "1.net.living").raw).toBe(living);
  expect(row(table, "1.net-total.floor")).toMatchObject({ raw: 87_400_000, shown: "87.40 m²" });
  expect(row(table, "1.doorway.inside")).toMatchObject({ raw: strip, shown: stripShown });
  expect(row(table, "1.doorway.entry")).toMatchObject({ raw: 0, status: "left-out" });
  expect(row(table, "1.covered.floor")).toMatchObject({ raw: covered, shown: coveredShown });
  expect(row(table, "1.centreline-total.floor")).toMatchObject({ raw: 92_040_000, status: "reference" });
  expect(row(table, "1.windows.window.1800")).toMatchObject({ raw: 1, objects: ["east"] });
  expect(row(table, "1.panes.east")).toMatchObject({ raw: 2, objects: ["east", "east-1", "east-2"] });
  for (const r of table.rows) {
    expect(r, r.no).toMatchObject({
      revision: id,
      scope: expect.any(String),
      unit: expect.stringMatching(/^(mm2|piece)$/),
    });
    expect(r.objects.length, r.no).toBeGreaterThan(0);
    expect(r.field !== null || r.sources.length > 0 || r.working !== null, r.no).toBe(true);
  }
});

it("adds 149 by 100 mm from A to B, and moves 3.80 m² between the rooms from B to C", () => {
  const b = exampleTable("B");
  const c = exampleTable("C");
  expect(row(b, "1.doorway.inside")).toMatchObject({
    working: "1049 × 100",
    change: 14_900,
    change_shown: "+0.0149 m²",
  });
  expect(row(b, "1.covered.floor")).toMatchObject({ change: 14_900, change_shown: "+0.0149 m²" });
  for (const no of ["1.net.bedroom", "1.net.living", "1.net-total.floor"]) expect(row(b, no).change, no).toBe(0);
  expect(row(c, "1.net.bedroom")).toMatchObject({
    working: "4250 × 7600",
    change: -3_800_000,
    change_shown: "−3.8000 m²",
  });
  expect(row(c, "1.net.living")).toMatchObject({
    working: "7250 × 7600",
    change: 3_800_000,
    change_shown: "+3.8000 m²",
  });
  for (const no of ["1.net-total.floor", "1.doorway.inside", "1.covered.floor"]) expect(row(c, no).change, no).toBe(0);
  expect(row(c, "1.net.bedroom").before).toMatchObject({ revision: "B", raw: 36_100_000, shown: "36.10 m²" });
});

it("leads a row back to its objects, its line in the plan and the takeoff", () => {
  const a = exampleTable("A");
  const b = exampleTable("B");
  const doors = row(a, "1.doors.hinged.900");
  expect(doors).toMatchObject({ raw: 2, objects: ["inside", "entry"] });
  expect(doors.sources.map((s: Row) => s.line)).toEqual([8, 9]);
  expect(row(b, "1.doors.hinged.900")).toMatchObject({ raw: 1, objects: ["entry"], change: -1 });
  expect(row(b, "1.doors.hinged.1049")).toMatchObject({ raw: 1, objects: ["inside"], change: 1, before: { raw: 0 } });
  expect(row(b, "1.net.bedroom").sources).toEqual([{ file: "two-doors.arch", version: "B", line: 5 }]);
  expect(row(b, "1.net.bedroom").takeoff).toEqual({ key: ",rooms,bedroom,,area_net_m2", value: 36.1 });
  expect(row(b, "1.centreline.bedroom").takeoff).toEqual({ key: ",rooms,bedroom,,area_centreline_m2", value: 38.22 });
  expect(row(b, "1.doorway.inside").sources).toEqual([
    { file: "two-doors.arch", version: "B", line: 8 },
    { file: "paving.jsonl", version: "1", line: 1 },
  ]);
  const text = toText(b);
  expect(text).toContain("1.covered.floor  87.5049 m² (87,504,900 mm²) = 87400000 + 104900");
  expect(text).toContain("was 0.0900 m² in A, change +14,900 mm² (+0.0149 m²)");
  expect(text).toContain("P-01 inside [assumed]");
});

it("gives doors of one width a row for each `leaf` and `clear opening` they write", () => {
  const sized = (id: string, clause: string) => ({
    ...revisions.A,
    id,
    source: revisions.A.source.replace(/(id=inside .* width 900)/, `$1${clause}`),
  });
  const table = quantityTable(sized("S", " leaf 826"), agreements, { revision: revisions.A, evidence: agreements });
  expect(table.problems).toEqual([]);
  expect(row(table, "1.doors.hinged.900")).toMatchObject({
    raw: 1,
    status: "counted",
    objects: ["entry"],
    field: "quantities.doors[hinged, 900].count",
    takeoff: { key: ",doors,hinged,900,count", value: 1 },
    no_longer: [{ id: "inside", now_in: "1.doors.hinged.900.leaf-826" }],
  });
  expect(row(table, "1.doors.hinged.900.leaf-826")).toMatchObject({
    raw: 1,
    status: "counted",
    objects: ["inside"],
    scope: "Every hinged door 900 mm wide with leaf 826 mm. Parts are not counted here",
    field: "quantities.doors[hinged, 900, leaf 826].count",
    takeoff: { key: ",doors,hinged,900,count,leaf_mm=826", value: 1 },
    newly: ["inside"],
  });
  const both = quantityTable(sized("T", " clear opening 765 leaf 826"), agreements);
  expect(both.problems).toEqual([]);
  expect(row(both, "1.doors.hinged.900.leaf-826.clear-opening-765")).toMatchObject({
    raw: 1,
    objects: ["inside"],
    takeoff: { key: ",doors,hinged,900,count,leaf_mm=826,clear_opening_mm=765", value: 1 },
  });
});

it("names the door or window that a count lost, and the row it went to", () => {
  const b = exampleTable("B");
  expect(row(b, "1.doors.hinged.900")).toMatchObject({
    before: { objects: ["inside", "entry"] },
    no_longer: [{ id: "inside", now_in: "1.doors.hinged.1049" }],
    newly: [],
  });
  expect(row(b, "1.doors.hinged.1049")).toMatchObject({ no_longer: [], newly: ["inside"] });
  expect(row(b, "1.windows.window.1800")).toMatchObject({ no_longer: [], newly: [] });
  expect(toText(b)).toContain("no longer here: inside, now in 1.doors.hinged.1049");

  // The two doors change places: each count stays 1, and each row still holds another door.
  const width = (source: string, one: number, two: number) =>
    source.replace(/(id=inside .* width )\d+/, `$1${one}`).replace(/(id=entry .* width )\d+/, `$1${two}`);
  const draft = (id: string, one: number, two: number) => ({
    ...revisions.A,
    id,
    source: width(revisions.A.source, one, two),
  });
  const swapped = quantityTable(draft("2", 800, 900), [], { revision: draft("1", 900, 800), evidence: [] });
  expect(row(swapped, "1.doors.hinged.900")).toMatchObject({
    change: 0,
    no_longer: [{ id: "inside", now_in: "1.doors.hinged.800" }],
    newly: ["entry"],
  });

  // Gone altogether, also when it was the only one of its size.
  const without = { ...revisions.B, id: "B1", source: revisions.B.source.replace(/^ *door id=inside.*\n/m, "") };
  const less = quantityTable(without, [], { revision: revisions.B, evidence: [] });
  expect(row(less, "1.doors.hinged.1049")).toMatchObject({
    status: "gone",
    no_longer: [{ id: "inside", now_in: null }],
  });
  expect(toText(less)).toContain("no longer here: inside\n");

  // A number the compiler gave is no identity, so it is counted and not named.
  const loose = (source: string) => source.replace("door id=inside ", "door ");
  const from = (r: typeof revisions.A) => ({ ...r, source: loose(r.source) });
  const unnamed = quantityTable(from(revisions.B), [], { revision: from(revisions.A), evidence: [] });
  expect(row(unnamed, "1.doors.hinged.900")).toMatchObject({ change: -1, no_longer: [] });
  expect(toText(unnamed)).toContain("has no id of its own in one of the two, so it is not named");
});

it("takes a change from the unrounded areas", () => {
  // One millimetre of partition: 7600 mm², while the rounded areas differ by 0.01 m² or not at all.
  const moved = { ...revisions.A, id: "A1", source: revisions.A.source.replace("split = 5000", "split = 5001") };
  const parent = { revision: revisions.A, evidence: agreements };
  const table = quantityTable(moved, agreements, parent);
  expect(row(table, "1.net.bedroom")).toMatchObject({
    raw: 36_107_600,
    shown: "36.11 m²",
    change: 7600,
    change_shown: "+0.0076 m²",
  });
  expect(row(table, "1.net.living")).toMatchObject({ raw: 51_292_400, shown: "51.29 m²", change: -7600 });
  const sent = structuredClone(table);
  row(sent, "1.net.bedroom").change = 10_000;
  expect(checkTable(sent, moved, agreements, parent).problems).toMatchObject([
    { code: "rounded-first", no: "1.net.bedroom" },
  ]);
});

it("leaves the floor to lay open until somebody says what happens at the doorway", () => {
  const silent = quantityTable(revisions.B, file(glazing));
  expect(row(silent, "1.doorway.inside")).toMatchObject({ raw: null, shown: null, status: "pending" });
  expect(row(silent, "1.covered.floor")).toMatchObject({ raw: null, shown: null, status: "pending" });
  expect(row(silent, "1.net-total.floor").raw).toBe(87_400_000);
  expect(silent.to_check.map((c: Row) => c.no)).toEqual(["1.doorway.inside", "1.covered.floor"]);
  expect(silent.to_check[0].objects).toContain("inside");
  const without = quantityTable(revisions.B, file({ ...paving, laid: false }));
  expect(row(without, "1.doorway.inside")).toMatchObject({ raw: 0, status: "left-out", basis: "assumed" });
  expect(row(without, "1.covered.floor").raw).toBe(87_400_000);
  // Settled in one revision only, the change is not known.
  const settled = quantityTable(revisions.B, agreements, { revision: revisions.A, evidence: [] });
  expect(row(settled, "1.covered.floor")).toMatchObject({ change: null, change_reason: "not known in both revisions" });
});

it("counts a doorway once when each room brings a record for it", () => {
  const table = quantityTable(revisions.B, file(paving, { ...paving, id: "P-02" }));
  expect(codes(table)).toEqual(["paving-twice"]);
  expect(table.problems[0]).toMatchObject({ objects: ["inside"], lines: ["agreed.jsonl:1", "agreed.jsonl:2"] });
  expect(row(table, "1.doorway.inside").raw).toBeNull();
  expect(row(table, "1.covered.floor").raw).toBeNull();
});

it("changes the panes alone when the division schedule changes", () => {
  const two = { revision: revisions.C, evidence: agreements };
  const three = quantityTable(revisions.C, [agreements[0], file({ ...glazing, panes: ["e-1", "e-2", "e-3"] })[0]], two);
  expect(three.rows.filter((r: Row) => r.change !== 0).map((r: Row) => [r.no, r.raw, r.change])).toEqual([
    ["1.panes.east", 3, 1],
  ]);
  const none = quantityTable(revisions.C, [agreements[0]], two);
  expect(row(none, "1.panes.east")).toMatchObject({ raw: null, status: "pending", change: null });
  expect(row(none, "1.windows.window.1800").raw).toBe(1);
  expect(none.to_check).toEqual([{ no: "1.panes.east", objects: ["east"], needs: "no glazing record names it" }]);
});

it("accepts its own table and names each way one can go wrong", () => {
  const parent = { revision: revisions.B, evidence: agreements };
  const check = (change: (rows: Map<string, Row>, sent: Row) => void) => {
    const sent = exampleTable("C");
    change(rowsOf(sent), sent);
    return checkTable(sent, revisions.C, agreements, parent).problems.map((p: Row) => [p.code, p.no]);
  };
  expect(check(() => {})).toEqual([]);
  const set = (no: string, more: Row) => (rows: Map<string, Row>) => Object.assign(rows.get(no)!, more);
  // 87,400,000 and twice 104,900.
  expect(check(set("1.covered.floor", { raw: 87_609_800 }))).toEqual([["doorway-twice", "1.covered.floor"]]);
  expect(check((rows, sent) => sent.rows.push(rows.get("1.doorway.inside")))).toEqual([
    ["doorway-twice", "1.doorway.inside"],
  ]);
  expect(check(set("1.net.bedroom", { raw: 34_320_000 }))).toEqual([["centreline-for-net", "1.net.bedroom"]]);
  expect(check(set("1.net.bedroom", { change: 3_800_000 }))).toEqual([["wrong-value", "1.net.bedroom"]]);
  expect(check((_, sent) => sent.rows.shift())).toEqual([["missing-row", "1.net.bedroom"]]);
  expect(check((_, sent) => sent.rows.push({ no: "1.net.attic", raw: 1 }))).toEqual([["extra-row", '"1.net.attic"']]);
  expect(check((_, sent) => Object.assign(sent.revision, { id: "B" }))).toEqual([["other-input", null]]);
  // A whole table of the revision before has the right total and the wrong rooms.
  const old = checkTable(exampleTable("B"), revisions.C, agreements, parent).problems;
  expect(old.filter((p: Row) => p.field === "raw").map((p: Row) => p.no)).toEqual([
    "1.net.bedroom",
    "1.net.living",
    "1.centreline.bedroom",
    "1.centreline.living",
  ]);
  expect(() => checkTable({}, revisions.C)).toThrow("no rows");
});

const walls = `wall id=out exterior thickness 200 { (0,0) (6000,0) (6000,8000) (0,8000) close }
    wall id=mid partition thickness 100 { (6000,4000) (0,4000) }
    room id=north at (0,0) size 6000x4000
    room id=south at (0,4000) size 6000x4000`;
const house = {
  id: "1",
  file: "house.arch",
  source: `plan "Two storeys" {
  units mm
  component cell() { door id=leaf at (0,0) width 700 wall partition }
  level 1 "Ground" {
    ${walls}
    door id=d at (2000,4000) width 900 wall mid
    place cell() as c1 at (4000,4000)
    window at (0,2000) width 1200 wall out
  }
  level 2 "Upper" {
    ${walls}
    opening id=d on mid at 3000 width 1000
  }
}`,
};

it("keeps storeys apart and says which doorway it cannot measure", () => {
  const laid = [1, 2].map((level) => ({ ...paving, id: `P${level}`, level, door: "d" }));
  const table = quantityTable(house, file(...laid, { ...paving, id: "P3", door: "c1.leaf" }));
  expect(codes(table)).toEqual([]);
  // 5800 by 4000 - 100 - 50, twice.
  for (const level of [1, 2]) expect(row(table, `${level}.net-total.floor`).raw).toBe(44_660_000);
  expect([row(table, "1.doorway.d").raw, row(table, "2.doorway.d").raw]).toEqual([90_000, 100_000]);
  expect(row(table, "2.covered.floor").raw).toBe(44_760_000);
  // 700 by 100; with the 900 by 100 of `d` and the rooms, 44 660 000 + 90 000 + 70 000.
  expect(row(table, "1.doorway.c1.leaf").raw).toBe(70_000);
  expect(row(table, "1.covered.floor").raw).toBe(44_820_000);
  // Where the wall there is no `partition`, which the placed door asks for, it has none.
  const away = { ...house, source: house.source.replaceAll("id=mid partition", "id=mid screen") };
  const off = quantityTable(away, file(...laid, { ...paving, id: "P3", door: "c1.leaf" }));
  expect(row(off, "1.doorway.c1.leaf")).toMatchObject({ raw: null, reason: "resolvePlan() names no host wall" });
  expect(row(off, "1.covered.floor")).toMatchObject({ raw: null, reason: "doorways not settled: c1.leaf" });
  expect(row(table, "2.net.north").takeoff).toEqual({ key: "2,rooms,north,,area_net_m2", value: 22.33 });
  // Nothing ties a record to an id the plan did not write.
  const guess = quantityTable(house, file({ ...glazing, window: "window_1" }));
  expect(codes(guess)).toEqual(["generated-id"]);
  expect(row(guess, "1.panes.window_1").raw).toBeNull();
});

const shape = (body: string) =>
  quantityTable({ id: "1", file: "s.arch", source: `plan "S" {\n  units mm\n  grid 1\n${body}\n}` });

it("measures a U-shaped room and a round one, and does not add up rooms that overlap", () => {
  const u =
    shape(`  wall id=w exterior thickness 200 { (0,0) (6000,0) (6000,6000) (4000,6000) (4000,2000) (2000,2000) (2000,6000) (0,6000) close }
  room id=u polygon (0,0) (6000,0) (6000,6000) (4000,6000) (4000,2000) (2000,2000) (2000,6000) (0,6000)`);
  // 5800 × 5800 less a notch 2200 wide and 4000 deep.
  expect(row(u, "1.net.u").raw).toBe(24_840_000);
  expect(row(u, "1.net.u").working).toContain("8 edges");
  const round = shape("  room id=r circle at (3000,3000) radius 1000");
  expect(row(round, "1.net.r").raw).toBeCloseTo(Math.PI * 1e6, 2);
  const over = shape(`  room id=p at (0,0) size 6000x4000\n  room id=q at (1000,1000) size 1000x1000`);
  expect(codes(over)).toEqual(["net-total-differs"]);
  expect(row(over, "1.net-total.floor")).toMatchObject({ raw: null, shown: "24.00 m²", status: "unknown" });
  expect(row(over, "1.covered.floor").raw).toBeNull();
});

it("adds the strip of an open boundary, and none where a wall is demolished", () => {
  const rooms = "  room id=a at (0,0) size 3000x3000\n  room id=b at (3000,0) size 3000x3000";
  const open = `${rooms}\n  walls from rooms exterior 200 partition 100 {\n    open between a and b\n  }`;
  const laid = quantityTable(
    { id: "1", file: "o.arch", source: `plan "O" {\n  units mm\n${open}\n}` },
    file({ ...paving, door: "a|b:open" }),
  );
  expect(codes(laid)).toEqual([]);
  // Two floors of 2850 × 2800, and 2800 × 100 between them: the whole clear floor, 5800 × 2800.
  expect(row(laid, "1.net-total.floor").raw).toBe(15_960_000);
  expect(row(laid, "1.covered.floor").raw).toBe(16_240_000);
  const gone = shape(`  wall id=w exterior thickness 200 { (0,0) (6000,0) (6000,3000) (0,3000) close }
  wall id=p partition thickness 100 status demolish { (3000,0) (3000,3000) }
${rooms}`);
  expect(row(gone, "1.doorway.p")).toMatchObject({ raw: 0, status: "left-out" });
  expect(row(gone, "1.net-total.floor").raw).toBe(16_240_000);
  expect(row(gone, "1.covered.floor").raw).toBe(16_240_000);
});

it("lists a room only one revision has, and gives it no change", () => {
  const one = (rooms: string) => ({
    id: rooms.includes("b") ? "2" : "1",
    file: "r.arch",
    source: `plan "R" {\n  units mm\n${rooms}\n}`,
  });
  const a = one("  room id=a at (0,0) size 2000x3000");
  const both = one("  room id=a at (0,0) size 2000x3000\n  room id=b at (2000,0) size 1000x3000");
  const more = quantityTable(both, [], { revision: a });
  expect(row(more, "1.net.b")).toMatchObject({ raw: 3_000_000, change: null, change_reason: "no such row in 1" });
  expect(row(more, "1.net-total.floor").change).toBe(3_000_000);
  const less = quantityTable(a, [], { revision: both });
  expect(row(less, "1.net.b")).toMatchObject({ raw: null, status: "gone", before: { raw: 3_000_000, objects: ["b"] } });
  expect(toText(less)).toContain("1.net.b");
});

it("names records that match nothing, clash, or are malformed", () => {
  const table = (...records: Row[]) => codes(quantityTable(revisions.B, file(...records)));
  expect(table({ ...paving, door: "indside" })).toEqual(["no-such-object"]);
  expect(table({ ...paving, level: 2 })).toEqual(["no-such-object"]);
  expect(table({ ...paving, door: "entry" })).toEqual(["outside-door"]);
  expect(table({ ...paving, door: "entry", laid: false })).toEqual([]);
  expect(table({ ...glazing, panes: ["e", "e"] })).toEqual(["id-twice"]);
  expect(table(glazing, { ...glazing, id: "G-02", panes: ["x"] })).toEqual(["glazing-twice"]);
  expect(() => table({ ...paving, laid: "yes" })).toThrow("true or false");
  expect(() => table({ ...paving, depth: "100" })).toThrow('"host wall"');
  expect(() => table({ ...glazing, panes: [] })).toThrow("1 to 64 ids");
  expect(() => table({ ...glazing, panes: Array.from({ length: 65 }, (_, i) => `p${i}`) })).toThrow("1 to 64 ids");
  expect(() => table({ kind: "toString" })).toThrow("a paving or a glazing record");
});

it("refuses a plan with more objects or storeys than it lists", () => {
  const source = (body: string) => ({ id: "1", file: "m.arch", source: `plan "M" {\n  units mm\n${body}\n}` });
  const rooms = (n: number) => source(`  for i in 0..${n} { room at (i * 2000, 0) size 1000x1000 }`);
  expect(() => quantityTable(rooms(1001))).toThrow("over 1000 rooms, doors and windows");
  const levels = Array.from({ length: 51 }, (_, i) => `  level ${i + 1} "L" { room id=r at (0,0) size 1000x1000 }`);
  expect(() => quantityTable(source(levels.join("\n")))).toThrow("over 50 storeys");
});

const shell = "  wall id=w exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }";
const halves = `${shell}
  wall id=p partition thickness 100 { (3000,0) (3000,4000) }
  room id=a at (0,0) size 3000x4000
  room id=b at (3000,0) size 3000x4000`;
const named = (body: string, id = "1") => ({
  id,
  file: "n.arch",
  source: `plan "N" {\n  units mm\n  grid 1\n${body}\n}`,
});
/** A table that its own checker takes back, with one row to a number. */
function settled(table: Row, ...inputs: unknown[]) {
  expect(new Set(table.rows.map((r: Row) => r.no)).size).toBe(table.rows.length);
  expect(checkTable(table, ...inputs)).toEqual({ ok: true, problems: [] });
}

it("compares the storey's total with the rounded rows it is published from", () => {
  // 2004 × 1000 is 2.004 m² and shows as 2.00. Two of them show as 4.00 and measure 4.008.
  const plan = named("  room id=a at (0,0) size 2004x1000\n  room id=b at (2004,0) size 2004x1000");
  const table = quantityTable(plan);
  expect(table.problems).toEqual([]);
  for (const no of ["1.net-total.floor", "1.centreline-total.floor"])
    expect(row(table, no)).toMatchObject({ raw: 4_008_000, shown: "4.00 m²", reason: null });
  expect(row(table, "1.covered.floor")).toMatchObject({ raw: 4_008_000, shown: "4.0080 m²" });
  settled(table, plan);
});

const removed = (extra: string) => `  wall id=w exterior thickness 200 { (0,0) (8000,0) (8000,4000) (0,4000) close }
  wall id=old partition thickness 100 status demolish { (4000,0) (4000,4000) }
  room id=hall at (0,0) size 4000x4000
${extra}`;
it.each([
  [
    "between three rooms",
    "  room id=bed at (4000,0) size 4000x1500\n  room id=bath at (4000,1500) size 4000x2500",
    ["old", "hall", "bed", "bath"],
  ],
  [
    "cut in two by another wall",
    "  room id=bed at (4000,0) size 4000x4000\n  wall id=stub partition thickness 200 { (4000,1000) (5500,1000) }",
    ["old", "hall", "bed"],
  ],
])("gives a demolished wall %s one row", (_, extra, objects) => {
  const plan = named(removed(extra));
  const parent = { revision: plan, evidence: [] };
  const table = quantityTable(plan, [], parent);
  expect(row(table, "1.doorway.old")).toMatchObject({ raw: 0, status: "left-out", objects });
  settled(table, plan, [], parent);
});

it.each([
  ["with an id", "wall id=old partition", "old", true, 0],
  ["without one", "wall partition", "partition_2", false, null],
])("names the line of a demolished wall %s", (_, wall, id, id_written, change) => {
  const plan = named(removed("  room id=bed at (4000,0) size 4000x4000").replace("wall id=old partition", wall));
  const parent = { revision: plan, evidence: [] };
  const table = quantityTable(plan, [], parent);
  // The plan's name, its units and its grid stand on the first three lines, the outside wall on the fourth.
  const sources = [{ file: "n.arch", version: "1", line: 5 }];
  expect(row(table, `1.doorway.${id}`)).toMatchObject({ raw: 0, sources, id_written, change });
  settled(table, plan, [], parent);
});

it("does not take one unnamed room for another", () => {
  const parent = {
    revision: named("  room at (0,0) size 3000x3000\n  room at (3000,0) size 2000x3000", "A"),
    evidence: [],
  };
  const plan = named("  room at (3000,0) size 2000x3000", "B");
  const table = quantityTable(plan, [], parent);
  const left = row(table, "1.net.room_1");
  expect(left).toMatchObject({ raw: 6_000_000, change: null, change_shown: null, before: { raw: null, shown: null } });
  expect(left.change_reason).toContain("no id of its own");
  expect(table.to_check.map((c: Row) => c.no)).toContain("1.net.room_1");
  expect(row(table, "1.net-total.floor").change).toBe(-9_000_000);
  // The earlier rooms stay on view, and nothing says that either of them went away.
  expect(table.parent.unmatched.filter((r: Row) => r.no.includes(".net.")).map((r: Row) => r.raw)).toEqual([
    9_000_000, 6_000_000,
  ]);
  expect(table.rows.filter((r: Row) => r.status === "gone")).toEqual([]);
  expect(toText(table)).toContain("9.00 m²");
  settled(table, plan, [], parent);
  // An id written in one revision only ties nothing either.
  const half = quantityTable(named("  room id=room_1 at (3000,0) size 2000x3000", "B"), [], parent);
  expect(row(half, "1.net.room_1").change).toBeNull();
});

it("measures a pair once, by either leaf, and a sliding door and a slanted wall like any other", () => {
  const pair = `${halves}
  door id=l1 on p at 1000 width 700 hinge left
  door id=l2 on p at 1700 width 700 hinge right
  door sliding id=s on p at 3000 width 900`;
  const laid = (...doors: string[]) => file(...doors.map((door, i) => ({ ...paving, id: `P${i}`, door })));
  for (const leaf of ["l1", "l2"]) {
    const table = quantityTable(named(pair), laid(leaf, "s"));
    expect(codes(table)).toEqual([]);
    // 700 + 700 wide, and 100 deep.
    expect(row(table, "1.doorway.l1")).toMatchObject({ raw: 140_000, objects: ["l1", "l2", "a", "b"] });
    expect(row(table, "1.doorway.s").raw).toBe(90_000);
    expect(row(table, "1.doors.sliding.900").raw).toBe(1);
  }
  expect(codes(quantityTable(named(pair), laid("l1", "l2")))).toEqual(["paving-twice"]);
  const slant = `${shell}
  wall id=p partition thickness 100 { (2000,0) (4000,4000) }
  room id=a polygon (0,0) (2000,0) (4000,4000) (0,4000)
  room id=b polygon (2000,0) (6000,0) (6000,4000) (4000,4000)
  door id=d at (3000,2000) width 900 wall p`;
  expect(row(quantityTable(named(slant), laid("d")), "1.doorway.d").raw).toBe(90_000);
  const curved = halves.replace("(3000,0) (3000,4000)", "(3000,0) arc (3000,4000) radius 20000");
  const arc = quantityTable(named(`${curved}\n  door id=d on p at center width 900`), laid("d"));
  expect(row(arc, "1.doorway.d")).toMatchObject({ raw: null, status: "unknown", reason: "the wall is curved" });
});

const court = `  wall id=w exterior thickness 200 { (0,0) (9000,0) (9000,9000) (0,9000) close }
  wall id=c exterior thickness 200 { (3000,3000) (6000,3000) (6000,6000) (3000,6000) close }
  room id=n at (0,0) size 9000x3000
  room id=s at (0,6000) size 9000x3000
  room id=l at (0,3000) size 3000x3000
  room id=r at (6000,3000) size 3000x3000
  door id=d at (4500,3000) width 900 wall c`;
const water = `${halves}
  outdoor id=pool water at (6100,0) size 3000x4000
  door id=d at (6000,2000) width 900 wall w`;
it.each([
  ["a closed court", court, "n"],
  ["water", water, "b"],
])("lays a doorway onto %s once a record says so", (_, body, room) => {
  const open = quantityTable(named(body));
  expect(row(open, "1.doorway.d")).toMatchObject({ raw: null, status: "pending" });
  const laid = quantityTable(named(body), file({ ...paving, door: "d" }));
  expect(codes(laid)).toEqual([]);
  // 900 wide in a 200 mm wall.
  expect(row(laid, "1.doorway.d")).toMatchObject({ raw: 180_000, status: "counted", objects: ["d", room] });
  const dry = quantityTable(named(body), file({ ...paving, door: "d", laid: false }));
  expect(row(dry, "1.doorway.d")).toMatchObject({ raw: 0, status: "left-out" });
});

it.each([
  [
    "inside, with a wall end in the middle of it",
    `  wall id=w partition thickness 200 { (0,0) (6000,0) }
  room id=a at (0,0) size 3000x4000
  room id=b at (3000,0) size 3000x4000
  room id=c at (0,-4000) size 6000x4000
  door id=d at (3000,0) width 900 wall w`,
  ],
  [
    "in the outside wall, over the gap between two rooms",
    `  wall id=w exterior thickness 400 { (0,0) (7000,0) (7000,4000) (0,4000) close }
  room id=a at (0,0) size 3450x4000
  room id=b at (3550,0) size 3450x4000
  door id=d on w at 3500 width 900`,
  ],
])("leaves a doorway open while its rooms are not settled: %s", (_, body) => {
  for (const agreed of [[], file({ ...paving, door: "d" })]) {
    const table = quantityTable(named(body), agreed);
    expect(row(table, "1.doorway.d")).toMatchObject({ raw: null, status: "unknown" });
    expect(row(table, "1.doorway.d").reason).toContain("which rooms");
    expect(row(table, "1.covered.floor").raw).toBeNull();
  }
  const dry = quantityTable(named(body), file({ ...paving, door: "d", laid: false }));
  expect(row(dry, "1.doorway.d")).toMatchObject({ raw: 0, status: "left-out" });
});

it("refuses a record that writes one key twice", () => {
  const line = (text: string) => () => quantityTable(revisions.B, [{ file: "k.jsonl", version: "1", text }]);
  const good = JSON.stringify(paving);
  expect(line(good.replace('"laid":true', '"laid":false,"laid":true'))).toThrow(
    'k.jsonl:1 writes the key "laid" twice',
  );
  expect(line(good.replace('"laid":true', '"la\\u0069d":false,"laid":true'))).toThrow('the key "laid" twice');
  // The same word as a value, or in another object, is no repetition.
  expect(line(good.replace(paving.method, 'laid \\" , \\"laid\\": {'))).not.toThrow();
});

it("reads plans and records from files, and checks a table that comes back", async () => {
  await withTmpDir((dir: string) => {
    const put = (name: string, text: string) => {
      writeFileSync(join(dir, name), text);
      return join(dir, name);
    };
    const was = put("old.arch", revisions.A.source);
    const now = put("new.arch", `\ufeff${revisions.B.source}`);
    const [floor, glass] = agreements.map((d: Row) => put(d.file, `\ufeff${d.text}`));
    const inputs = [now, floor!, glass!, "--parent", was];
    const text = main(inputs);
    expect(text.code).toBe(0);
    expect(text.output).toContain("Revision new, new.arch, compared with old");
    expect(text.output).toContain("change +14,900 mm² (+0.0149 m²)");
    const sent = put("sent.json", main([...inputs, "--json"]).output);
    expect(main([...inputs, "--check", sent])).toEqual({
      code: 0,
      output: "The table agrees with the plan and the records.",
    });
    const table = JSON.parse(readFileSync(sent, "utf8"));
    row(table, "1.covered.floor").raw = 87_609_800;
    const bad = main([...inputs, "--check", put("bad.json", JSON.stringify(table))]);
    expect(bad.code).toBe(1);
    expect(bad.output).toContain("doorway-twice: 1.covered.floor raw");
    // Another schedule for the earlier plan, and a name for each revision.
    const other = [
      now,
      floor!,
      "--revision",
      "B",
      "--parent",
      was,
      "--parent-revision",
      "A",
      "--parent-records",
      glass!,
    ];
    expect(main(other).output).toContain("Revision B, new.arch, compared with A");
    for (const args of [
      [now, "--jsn"],
      ["--parent", was],
      [now, "--parent"],
      [now, "--parent-records", glass!],
      [now, "--check", sent, "--json"],
    ])
      expect(() => main(args), args.join(" ")).toThrow("Usage");
    expect(() => main([now, put("broken.jsonl", "{")])).toThrow("broken.jsonl:1 is not JSON");
  });
});

it("keeps every file of the earlier records apart from the current ones", async () => {
  await withTmpDir((dir: string) => {
    const put = (name: string, text: string) => {
      writeFileSync(join(dir, name), text);
      return join(dir, name);
    };
    const was = put("old.arch", revisions.A.source);
    const now = put("new.arch", revisions.B.source);
    const [floor, glass] = agreements.map((d: Row) => d.text);
    const current = put("glazing.jsonl", glass);
    const old = [put("glazing-old.jsonl", glass), put("paving-old.jsonl", floor)];
    const start = [now, current, "--parent", was];
    const each = main([...start, ...old.flatMap((file) => ["--parent-records", file]), "--json"]);
    expect(each.code).toBe(0);
    const table = JSON.parse(each.output);
    const files = (r: Row) => r.evidence.map((d: Row) => d.file);
    expect(files(table)).toEqual(["glazing.jsonl"]);
    expect(files(table.parent)).toEqual(["glazing-old.jsonl", "paving-old.jsonl"]);
    // Nobody agreed on the doorway for the current plan. In the earlier one it was 900 × 100.
    expect(row(table, "1.doorway.inside")).toMatchObject({ raw: null, status: "pending", before: { raw: 90_000 } });
    // A second name straight after the option would have counted for the current plan.
    expect(() => main([...start, "--parent-records", ...old])).toThrow(
      "paving-old.jsonl follows the value of --parent-records, which takes one file. Write --parent-records before each of its files, and put the other files first",
    );
    expect(() => main([now, "--parent", was, "--parent-records", old[0]!, current])).toThrow("glazing.jsonl follows");
    expect(() => main([now, "--jsn"])).toThrow("[--parent-records old.jsonl]...");
  });
});

it("says what is to settle in the earlier plan, and ends with code 1 for it", async () => {
  await withTmpDir((dir: string) => {
    const put = (name: string, text: string) => {
      writeFileSync(join(dir, name), text);
      return join(dir, name);
    };
    const was = put("old.arch", revisions.A.source);
    const now = put("new.arch", revisions.B.source);
    const files = agreements.map((d: Row) => put(d.file, d.text));
    const stray = put("stray.jsonl", JSON.stringify({ ...paving, id: "P-09", door: "gone" }));
    const args = [now, ...files, "--parent", was, ...[...files, stray].flatMap((file) => ["--parent-records", file])];
    const { code, output } = main(args);
    expect(code).toBe(1);
    expect(output).toContain("To settle first in old\n  no-such-object: revision old has no such doorway on level 1");
    expect(output).not.toContain("To settle first\n");
    const json = main([...args, "--json"]);
    expect([json.code, codes(JSON.parse(json.output))]).toEqual([1, []]);
  });
});
