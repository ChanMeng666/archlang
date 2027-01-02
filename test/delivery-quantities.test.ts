/** Each quantity row leads back to its objects and source, and a changed draft is compared unrounded (AF130). */
import { expect, it } from "vitest";
// @ts-expect-error plain repository example outside the TypeScript program
import { revisions } from "../tools/editor-host/delivery/evidence.mjs";
import {
  checkTable,
  exampleAgreements,
  exampleTable,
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
  expect(row(table, "1.doorway.c1.leaf")).toMatchObject({ raw: null, reason: "resolvePlan() names no host wall" });
  expect(row(table, "1.covered.floor")).toMatchObject({ raw: null, reason: "doorways not settled: c1.leaf" });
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
