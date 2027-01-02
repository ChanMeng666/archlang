/** Each door's opening, frame, leaf and hardware keep their own source, and a conflict names its lines (AF128). */
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";
import { withTmpDir } from "./helpers/tmp.js";
// @ts-expect-error plain repository example outside the TypeScript program
import { revisions } from "../tools/editor-host/delivery/evidence.mjs";
// @ts-expect-error plain repository example outside the TypeScript program
import { doorParts, exampleEvidence, main, toText } from "../tools/editor-host/delivery/parts.mjs";

// Every expected figure is worked out by hand in docs/plans/product-roadmap/design/four-sheets.md, "door".
type Row = Record<string, any>;
type Doc = { file: string; version: string; text: string };
const PARTS = ["frame", "leaf", "hinge", "handle", "floor"];

function read(revision: unknown, evidence: unknown = exampleEvidence()) {
  const report = JSON.parse(JSON.stringify(doorParts(revision, evidence)));
  const door = (id: string, level = 1): Row[] =>
    report.doors.find((d: Row) => d.door === id && d.level === level)?.rows ?? [];
  const row = (id: string, name: string, level = 1): Row => {
    const found = door(id, level).filter((r) => `${r.part}.${r.field}` === name);
    expect(found, `${id} ${name}`).toHaveLength(1);
    return found[0]!;
  };
  const value = (id: string, name: string, level = 1) => row(id, name, level).value;
  for (const r of report.doors.flatMap((d: Row) => d.rows)) {
    // A figure has a source, a method and the revision it is for. An unknown has a reason and no figure.
    if (r.value === null) expect(r, JSON.stringify(r)).toMatchObject({ basis: "unknown", reason: expect.any(String) });
    else expect(r.sources.length && r.method && r.applies_to, JSON.stringify(r)).toBeTruthy();
  }
  const codes = report.problems.map((p: Row) => p.code).sort();
  return { report, door, row, value, codes, text: toText(report) as string };
}

/** The example's files with the records passed through `change`. Returning null drops a record. */
function records(change: (r: Row) => Row | null, docs: Doc[] = exampleEvidence()): Doc[] {
  return docs.map((doc) => {
    const lines = doc.text.trim().split(/\r?\n/);
    const next = lines.map((line) => change(JSON.parse(line))).filter((r) => r !== null);
    return { ...doc, text: next.map((r) => JSON.stringify(r)).join("\n") };
  });
}
const edit = (part: string, more: Row) => records((r) => (r.part === part ? { ...r, ...more } : r));
/** The same five parts for the south door, a made-up set of its own. */
const entryFits = { nominal_mm: 900, swing_into: "living", host: "exterior" };
const forEntry = () =>
  records((r) => ({
    ...r,
    id: `E-${r.id}`,
    door: "entry",
    fits: entryFits,
    ...(r.zero ? { zero: "east" } : {}),
    ...(r.part === "frame" ? { far_mm: 895, stop_mm: 880 } : {}),
    ...(r.part === "hinge" ? { edge: "east" } : {}),
  })).map((doc) => ({ ...doc, file: `entry-${doc.file}` }));

it("lists two equal 900 mm doors apart in A, with every part unknown", () => {
  const { report, value, door } = read(revisions.A, []);
  expect(report.doors.map((d: Row) => d.door)).toEqual(["inside", "entry"]);
  for (const id of ["inside", "entry"]) {
    expect(value(id, "opening.nominal_mm")).toBe(900);
    expect(door(id).filter((r) => PARTS.includes(r.part) && r.value !== null)).toEqual([]);
  }
  expect([value("inside", "opening.host"), value("entry", "opening.host")]).toEqual(["bedroom|living", "exterior"]);
  expect([value("inside", "opening.swing_into"), value("entry", "opening.swing_into")]).toEqual(["bedroom", "living"]);
  expect(value("inside", "opening.centre_at")).toEqual({ x: 5000, y: 4000 });
  expect(value("entry", "opening.centre_at")).toEqual({ x: 9000, y: 7900 });
  // 9000 less and plus half of 900.
  expect(value("entry", "opening.west_edge_at")).toEqual({ x: 8550, y: 7900 });
  expect(value("entry", "opening.east_edge_at")).toEqual({ x: 9450, y: 7900 });
});

it("fills the inner door of B from its own section and leaves the entrance unknown", () => {
  const { value, row, door, codes, text } = read(revisions.B);
  expect(codes).toEqual([]);
  const expected = {
    "opening.nominal_mm": 1049,
    "opening.north_edge_at": { x: 5000, y: 3475.5 },
    "opening.south_edge_at": { x: 5000, y: 4524.5 },
    "opening.rough_mm": null,
    "frame.near_mm": 5,
    "frame.far_mm": 1044,
    "frame.outside_mm": 1039,
    "frame.stop_mm": 1029,
    "frame.inside_mm": null,
    "leaf.angle_deg": 90,
    "leaf.face_mm": 29,
    "leaf.thickness_mm": 35,
    "leaf.width_mm": null,
    "hinge.edge": "north",
    "hinge.model": null,
    "hinge.count": null,
    "handle.projection_mm": 45,
    "handle.outermost_mm": 74,
    "handle.height_mm": 1000,
    "floor.reference": "bedroom finished floor",
    "floor.cut_mm": 1000,
    "floor.structure_mm": null,
    "floor.threshold_mm": null,
    "floor.absolute_mm": null,
    "reading.estimate_mm": 989,
    "reading.at_stop_mm": 1000,
    "reading.at_handle_mm": 955,
  };
  for (const [name, want] of Object.entries(expected)) expect(value("inside", name), name).toEqual(want);
  expect(door("entry").filter((r) => PARTS.includes(r.part) && r.value !== null)).toEqual([]);
  expect(value("entry", "reading.estimate_mm")).toBe(840);
  expect(value("entry", "reading.at_stop_mm")).toBeNull();
  // The plan's own width is written. The section is made up, and what follows from it says so.
  expect(row("inside", "opening.nominal_mm")).toMatchObject({ basis: "written", unit: "mm", applies_to: "B" });
  expect(row("inside", "opening.nominal_mm").sources).toEqual([{ file: "two-doors.arch", version: "B", line: 8 }]);
  expect(row("inside", "frame.outside_mm")).toMatchObject({ basis: "computed", assumed: true, part_id: "F-01" });
  expect(row("inside", "leaf.thickness_mm")).toMatchObject({ basis: "assumed", part_id: "L-01" });
  expect(row("inside", "leaf.thickness_mm").sources).toEqual([{ file: "inside-node.jsonl", version: "1", line: 2 }]);
  expect(text).toContain("leaf.thickness       35 mm [assumed]");
  expect(text).toContain("leaf.width           unknown: inside-node.jsonl:2 does not say");
});

it("keeps the section when C moves the wall, and works the edges out at the new axis", () => {
  const { value, row, codes } = read(revisions.C);
  expect(codes).toEqual([]);
  expect(value("inside", "opening.north_edge_at")).toEqual({ x: 4500, y: 3475.5 });
  expect(value("inside", "reading.at_handle_mm")).toBe(955);
  expect(row("inside", "frame.near_mm").applies_to).toBe("C");
});

it("changes only the handle and what follows from it when the hardware file is replaced", () => {
  const [node, hardware] = exampleEvidence();
  const text = hardware.text.replace('"projection_mm":45', '"projection_mm":55');
  const was = read(revisions.C);
  const now = read(revisions.C, [node, { ...hardware, version: "2", text }]);
  const before = was.door("inside");
  // By value: an edge of the opening is a pair of coordinates and has to stand still too.
  const moved = now.door("inside").filter((r, i) => JSON.stringify(r.value) !== JSON.stringify(before[i]!.value));
  // 29 + 55 and 1029 - 84.
  expect(moved.map((r) => [`${r.part}.${r.field}`, r.value])).toEqual([
    ["handle.projection_mm", 55],
    ["handle.outermost_mm", 84],
    ["reading.at_handle_mm", 945],
  ]);
  expect(now.value("inside", "opening.nominal_mm")).toBe(1049);
  expect(now.value("inside", "leaf.thickness_mm")).toBe(35);
  expect(now.row("inside", "handle.projection_mm").sources[0].version).toBe("2");
  expect(now.report.evidence[0]).toEqual(was.report.evidence[0]);
  expect(now.report.evidence[1].digest).not.toBe(was.report.evidence[1].digest);
});

it("returns a part to unknown when its record is withdrawn", () => {
  const none = read(revisions.B, []);
  expect(none.door("inside").filter((r) => PARTS.includes(r.part) && r.value !== null)).toEqual([]);
  for (const part of PARTS) {
    const { door, value, codes } = read(
      revisions.B,
      records((r) => (r.part === part ? null : r)),
    );
    expect(codes, part).toEqual([]);
    for (const r of door("inside").filter((r) => r.part === part)) expect(r.value, `${part}.${r.field}`).toBeNull();
    expect(value("inside", "reading.at_stop_mm"), part).toBe(["frame", "leaf"].includes(part) ? null : 1000);
    expect(value("inside", "reading.at_handle_mm"), part).toBe(["hinge", "floor"].includes(part) ? 955 : null);
  }
  // One outer edge gives no outside width, and no gap is filled from the opening.
  const half = read(revisions.B, edit("frame", { near_mm: undefined }));
  expect(half.value("inside", "frame.outside_mm")).toBeNull();
  expect(half.value("inside", "frame.far_mm")).toBe(1044);
});

it("names both doors when their records change places", () => {
  const both = [...exampleEvidence(), ...forEntry()];
  const right = read(revisions.B, both);
  expect(right.codes).toEqual([]);
  // 895 - 5, and 880 - 29.
  expect(right.value("entry", "frame.outside_mm")).toBe(890);
  expect(right.value("entry", "reading.at_stop_mm")).toBe(851);
  const swap = (r: Row) => ({ ...r, door: r.door === "entry" ? "inside" : "entry" });
  const { report, door, codes } = read(revisions.B, records(swap, both));
  expect(new Set(codes)).toEqual(new Set(["other-door"]));
  expect(new Set(report.problems.map((p: Row) => p.door))).toEqual(new Set(["inside", "entry"]));
  expect(report.problems).toHaveLength(10);
  expect(report.problems[0].detail).toContain("nominal_mm is 1049 in the record and 900 in the plan");
  for (const id of ["inside", "entry"])
    expect(door(id).filter((r) => PARTS.includes(r.part) && r.value !== null)).toEqual([]);
});

it("still tells equal doors apart by the wall and the side they open to", () => {
  const fits = { nominal_mm: 900, swing_into: "living", host: "exterior" };
  const moved = records((r) => ({ ...r, revisions: undefined, fits }));
  const { codes, report } = read(revisions.A, moved);
  expect(new Set(codes)).toEqual(new Set(["other-door"]));
  expect(report.problems[0].detail).not.toContain("nominal_mm");
  expect(report.problems[0].detail).toContain("host is exterior in the record and bedroom|living in the plan");
});

it("uses neither of two records with one part id or for one part, and shows both", () => {
  const extra = (more: Row) => {
    const docs = exampleEvidence();
    const leaf = JSON.parse(docs[0].text.split("\n")[1]);
    return [...docs, { file: "late.jsonl", version: "1", text: JSON.stringify({ ...leaf, ...more }) }];
  };
  const part = read(revisions.B, extra({ id: "L-02", thickness_mm: 40 }));
  expect(part.codes).toEqual(["part-twice"]);
  expect(part.report.problems[0].lines).toEqual(["inside-node.jsonl:2", "late.jsonl:1"]);
  expect(part.row("inside", "leaf.thickness_mm")).toMatchObject({
    value: null,
    claims: [{ value: 35 }, { value: 40 }],
  });
  expect(part.text).toContain("says 40 mm: late.jsonl v1 line 1");
  expect(part.value("inside", "reading.at_stop_mm")).toBeNull();
  expect(part.value("inside", "frame.outside_mm")).toBe(1039);
  // The same id on another door's part is the same mistake.
  const shared = read(revisions.B, extra({ door: "entry", fits: entryFits, zero: "east" }));
  expect(shared.codes).toEqual(["part-id-twice"]);
  expect(shared.report.problems[0].detail).toContain("L-01: inside leaf, entry leaf");
  expect(shared.value("inside", "leaf.face_mm")).toBeNull();
  expect(shared.value("entry", "leaf.face_mm")).toBeNull();
});

it.each([
  ["a position from the other edge", edit("leaf", { zero: "south" }), "basis-conflict", { stop: null, handle: null }],
  [
    "an edge this wall does not have",
    edit("leaf", { zero: "east" }),
    "basis-not-on-wall",
    { stop: null, handle: null },
  ],
  [
    "a handle height from the structural slab",
    edit("handle", { reference: "structural slab" }),
    "height-basis-conflict",
    { stop: 1000, handle: null, "handle.height_mm": null, "handle.projection_mm": 45 },
  ],
  ["a section cut below the handle", edit("floor", { cut_mm: 900 }), "cut-misses-handle", { stop: 1000, handle: null }],
  [
    "a hinge on the other edge",
    edit("hinge", { edge: "south" }),
    "hinge-conflict",
    { stop: null, handle: null, "hinge.edge": null },
  ],
  [
    "an outermost point 1 mm off",
    edit("handle", { zero: "north", outermost_mm: 75 }),
    "handle-conflict",
    { stop: 1000, handle: null },
  ],
  [
    "a frame wider than the opening",
    edit("frame", { far_mm: 1050 }),
    "does-not-fit",
    { stop: null, "frame.outside_mm": null },
  ],
  ["a stop on the hinge side", edit("frame", { stop_mm: 20 }), "does-not-fit", { stop: null, handle: null }],
  ["a handle past the stop", edit("handle", { projection_mm: 1001 }), "does-not-fit", { stop: 1000, handle: null }],
])("names %s and draws no conclusion from it", (_, evidence, code, want) => {
  const { codes, report, value } = read(revisions.B, evidence);
  expect(codes).toEqual([code]);
  expect(report.problems[0]).toMatchObject({ door: "inside", level: 1 });
  expect(report.problems[0].lines[0]).toMatch(/^inside-(node|hardware)\.jsonl:\d$/);
  for (const [name, expected] of Object.entries(want)) {
    const field = name === "stop" || name === "handle" ? `reading.at_${name}_mm` : name;
    expect(value("inside", field), field).toBe(expected);
  }
  expect(value("inside", "opening.nominal_mm")).toBe(1049);
});

it("takes figures exactly on a limit, and only reads across the wall at 90 degrees", () => {
  const edges = read(revisions.B, edit("frame", { near_mm: 0, far_mm: 1049 }));
  expect(edges.codes).toEqual([]);
  expect(edges.value("inside", "frame.outside_mm")).toBe(1049);
  const flush = read(revisions.B, edit("handle", { projection_mm: 0 }));
  expect(flush.value("inside", "reading.at_handle_mm")).toBe(1000);
  const ajar = read(revisions.B, edit("leaf", { angle_deg: 80 }));
  expect(ajar.value("inside", "handle.outermost_mm")).toBeNull();
  expect(ajar.value("inside", "reading.at_handle_mm")).toBeNull();
  expect(ajar.value("inside", "reading.at_stop_mm")).toBe(1000);
  // Measured from the south edge throughout, the same parts give the same readings.
  const south = records((r) => {
    if (r.part === "frame") return { ...r, zero: "south", near_mm: 5, far_mm: 1044, stop_mm: 20 };
    return r.part === "leaf" ? { ...r, zero: "south", face_mm: 1020 } : r;
  });
  const turned = read(revisions.B, south);
  expect(turned.codes).toEqual([]);
  expect(turned.value("inside", "handle.outermost_mm")).toBe(975);
  expect(turned.value("inside", "reading.at_handle_mm")).toBe(955);
});

it("refuses a door, a revision or an id the plan does not have", () => {
  expect(new Set(read(revisions.A).codes)).toEqual(new Set(["other-revision"]));
  const other = records((r) => ({ ...r, door: "insde" }));
  expect(new Set(read(revisions.B, other).codes)).toEqual(new Set(["no-such-door"]));
  const upstairs = records((r) => ({ ...r, level: 2 }));
  expect(new Set(read(revisions.B, upstairs).codes)).toEqual(new Set(["no-such-door"]));
  const unnamed = { ...revisions.B, source: revisions.B.source.replace("door id=inside", "door") };
  const generated = read(
    unnamed,
    records((r) => ({ ...r, door: "door_1" })),
  );
  expect(new Set(generated.codes)).toEqual(new Set(["generated-id"]));
});

// Two storeys with the same ids. The door stands in a wall that runs east to west, and hangs on the east edge.
const house = (kind = "", hang = "hinge left swing in") => `plan "Two storeys" {
  units mm
  component cell() { door id=leaf at (0,0) width 700 wall partition }
  level 1 "Ground" {
    wall id=out exterior thickness 200 { (0,0) (6000,0) (6000,8000) (0,8000) close }
    wall id=mid partition thickness 100 { (6000,4000) (0,4000) }
    room id=north at (0,0) size 6000x4000
    room id=south at (0,4000) size 6000x4000
    door ${kind} id=d at (2000,4000) width 900 wall mid ${hang}
    place cell() as c1 at (4000,4000)
  }
  level 2 "Upper" {
    wall id=out exterior thickness 200 { (0,0) (6000,0) (6000,8000) (0,8000) close }
    wall id=mid partition thickness 100 { (6000,4000) (0,4000) }
    room id=north at (0,0) size 6000x4000
    room id=south at (0,4000) size 6000x4000
    door id=d at (3000,4000) width 900 wall mid hinge left swing in
  }
}`;

it("keeps storeys and placed doors apart, and says what a placed door does not publish", () => {
  const revision = { id: "1", file: "house.arch", source: house() };
  const bare = read(revision, []);
  expect(bare.report.doors.map((d: Row) => [d.level, d.door])).toEqual([
    [1, "d"],
    [1, "c1.leaf"],
    [2, "d"],
  ]);
  expect(bare.row("c1.leaf", "opening.nominal_mm")).toMatchObject({ instance: "c1", value: 700 });
  expect(bare.value("c1.leaf", "opening.host")).toBe("mid");
  // Out of every wall's reach it has none.
  const off = read({ ...revision, source: house().replace("as c1 at (4000,4000)", "as c1 at (4000,2000)") }, []);
  expect(off.row("c1.leaf", "opening.host").reason).toContain("no host wall");
  expect(bare.value("d", "opening.west_edge_at", 2)).toEqual({ x: 2550, y: 4000 });
  expect(bare.value("d", "opening.east_edge_at", 2)).toEqual({ x: 3450, y: 4000 });
  // The wall is drawn from (6000,4000) to (0,4000). Facing west along it, left is the near jamb and `in` is north.
  const [edge, into] = ["east", "north"];
  expect(bare.value("d", "opening.drawn_hinge", 2)).toBe(edge);
  expect(bare.value("d", "opening.swing_into", 2)).toBe(into);
  const upper = records((r) => ({
    ...r,
    level: 2,
    door: "d",
    revisions: undefined,
    fits: { nominal_mm: 900, swing_into: into, host: "mid" },
    ...(r.zero ? { zero: edge } : {}),
    ...(r.part === "hinge" ? { edge } : {}),
    ...(r.part === "frame" ? { far_mm: 895, stop_mm: 880 } : {}),
  }));
  const filled = read(revision, upper);
  expect(filled.codes).toEqual([]);
  expect(filled.value("d", "reading.at_stop_mm", 2)).toBe(851);
  expect(filled.value("d", "frame.outside_mm", 1)).toBeNull();
  const double = read(
    { ...revision, source: house("double", "") },
    records((r) => ({ ...r, level: 1, door: "d", revisions: undefined })),
  );
  expect(new Set(double.codes)).toEqual(new Set(["not-one-leaf"]));
});

it("calls a width written only where the door's line says that number", () => {
  const from = (width: string) => {
    const source = revisions.B.source
      .replace("width 1049", `width ${width}`)
      .replace("let split", "let wide = 1000\n  let split");
    return read({ ...revisions.B, source }, []).row("inside", "opening.nominal_mm");
  };
  expect(from("1049")).toMatchObject({ value: 1049, basis: "written" });
  expect(from("wide + 49")).toMatchObject({ value: 1049, basis: "computed" });
  expect(from("(1000 + 49)")).toMatchObject({ value: 1049, basis: "computed" });
  expect(from("3ft")).toMatchObject({ value: 914, basis: "computed" });
});

it("stops at malformed evidence and at its size limits", () => {
  const one = (text: string) => () => doorParts(revisions.B, [{ file: "x.jsonl", version: "1", text }]);
  expect(one("{")).toThrow("x.jsonl:1 is not JSON");
  expect(one("\n[]")).toThrow("x.jsonl:2 must be an object");
  expect(one('{"part":"toString"}')).toThrow("no part this example knows");
  expect(() => doorParts(revisions.B, edit("leaf", { thickness_mm: "35" }))).toThrow("thickness_mm is out of range");
  expect(() => doorParts(revisions.B, edit("leaf", { zero: undefined }))).toThrow("the edge it starts from");
  expect(() => doorParts(revisions.B, edit("handle", { reference: undefined }))).toThrow("the level it starts from");
  expect(() => doorParts(revisions.B, edit("leaf", { width: 900 }))).toThrow('unknown key "width"');
  expect(() => doorParts(revisions.B, edit("leaf", { method: "x".repeat(257) }))).toThrow("1 to 256");
  expect(one(" ".repeat(65537))).toThrow("over 65536 characters");
  expect(one(Array(401).fill("{}").join("\n"))).toThrow("over 400 records");
  expect(() => doorParts(revisions.B, [exampleEvidence()[0], exampleEvidence()[0]])).toThrow("supplied twice");
  const broken = { ...revisions.B, source: revisions.B.source.replace("width 1049", "width 20000") };
  expect(() => doorParts(broken, [])).toThrow("E_OPENING_NIB");
});

it("puts no more than 400 records on view, however many name one part", () => {
  const leaf = JSON.parse(exampleEvidence()[0].text.split("\n")[1]);
  const many = (n: number) =>
    Array.from({ length: n }, (_, i) => JSON.stringify({ ...leaf, id: `L${i}`, method: "m" }));
  // A file holds 65,536 characters, so it takes four of them.
  const docs = [0, 1, 2, 3].map((i) => ({
    file: `${i}.jsonl`,
    version: "1",
    text: many(100).join("\n").replaceAll('"L', `"${i}L`),
  }));
  const { codes, row, text } = read(revisions.B, docs);
  expect(codes).toEqual(["part-twice"]);
  expect(row("inside", "leaf.face_mm").claims).toHaveLength(400);
  expect(text.length).toBeLessThan(200_000);
});

const plan = (body: string) => ({ id: "1", file: "p.arch", source: `plan "P" {\n  units mm\n  grid 1\n${body}\n}` });
const box = "  wall id=w exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }";
const halves = (wall = "(3000,0) (3000,4000)") => `${box}
  wall id=p partition thickness 100 { ${wall} }
  room id=a at (0,0) size 3000x4000
  room id=b at (3000,0) size 3000x4000`;
/** The example's records for a 900 mm door `d` in the wall `p`, whatever the plan says of it. */
const forD = (door = "d") =>
  records((r) => ({ ...r, door, revisions: undefined, fits: { nominal_mm: 900, swing_into: "a", host: "p" } }));

it.each([
  [
    "slanted",
    `${box}
  wall id=p partition thickness 100 { (2000,0) (4000,4000) }
  room id=a polygon (0,0) (2000,0) (4000,4000) (0,4000)
  room id=b polygon (2000,0) (6000,0) (6000,4000) (4000,4000)
  door id=d at (3000,2000) width 900 wall p`,
  ],
  ["curved", `${halves("(3000,0) arc (3000,4000) radius 20000")}\n  door id=d on p at center width 900`],
])("says that a door in a %s wall takes no records", (word, body) => {
  const { codes, report, value, door } = read(plan(body), forD());
  expect(codes).toEqual(Array(5).fill("unsupported-wall"));
  expect(report.problems[0].detail).toContain(word);
  expect(value("d", "opening.nominal_mm")).toBe(900);
  expect(door("d").filter((r) => PARTS.includes(r.part) && r.value !== null)).toEqual([]);
});

it("names the other leaf of a pair, and takes no records for a pair or a sliding door", () => {
  const body = `${halves()}
  door id=l1 on p at 1000 width 700 hinge left
  door id=l2 on p at 1700 width 700 hinge right
  door sliding id=s on p at 3000 width 900`;
  const { codes, value, door } = read(plan(body), [
    ...forD("l2"),
    ...forD("s").map((d) => ({ ...d, file: `s-${d.file}`, text: d.text.replaceAll('"id":"', '"id":"S') })),
  ]);
  expect(codes).toEqual(Array(10).fill("not-one-leaf"));
  expect([value("l1", "opening.pair_with"), value("l2", "opening.pair_with")]).toEqual(["l2", "l1"]);
  expect(door("s").some((r) => r.field === "pair_with")).toBe(false);
  expect(value("s", "opening.nominal_mm")).toBe(900);
});

it.each([
  ["a leaf wider than the opening", edit("leaf", { width_mm: 1050 }), "leaf.width_mm"],
  ["a frame wider inside than the opening", edit("frame", { inside_mm: 1050 }), "frame.inside_mm"],
  ["a frame wider inside than outside", edit("frame", { inside_mm: 1040 }), "frame.inside_mm"],
])("reports %s and leaves the readings that do not use it", (_, evidence, name) => {
  const { codes, value } = read(revisions.B, evidence);
  expect(codes).toEqual(["does-not-fit"]);
  expect(value("inside", name)).toBeNull();
  expect(value("inside", "reading.at_stop_mm")).toBe(1000);
  const exact = name === "leaf.width_mm" ? edit("leaf", { width_mm: 1049 }) : edit("frame", { inside_mm: 1039 });
  expect(read(revisions.B, exact).codes).toEqual([]);
});

it("reads a plan and its records from files", async () => {
  await withTmpDir((dir: string) => {
    const put = (name: string, text: string) => {
      writeFileSync(join(dir, name), text);
      return join(dir, name);
    };
    const flat = put("flat.arch", revisions.B.source);
    const files = exampleEvidence().map((d: Doc) => put(d.file, d.text));
    const named = main([flat, ...files, "--revision", "B"]);
    expect(named.code).toBe(0);
    expect(named.output).toContain("reading.at_handle    955 mm");
    // Without a name the revision is called after its file, and these records are for B and C.
    const bare = main([flat, ...files]);
    expect(bare).toMatchObject({ code: 1, output: expect.stringContaining("other-revision") });
    expect(JSON.parse(main([flat, "--json"]).output).revision).toMatchObject({ id: "flat", file: "flat.arch" });
    for (const args of [[flat, "--jsn"], [flat, "--revision"], ["D"], ["B", flat]])
      expect(() => main(args), args.join(" ")).toThrow("Usage");
    expect(() => main([join(dir, "none.arch")])).toThrow("none.arch cannot be read");
  });
});
