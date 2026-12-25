/** The open-data converter (RM9.29) on its self-authored sample table: the CSV and WKT readers and their limits, each floor against the centrelines it was authored on, an edge cut where what it faces changes, a wall stub, a wall drawn with a hole, counts taken from the raw rows, the declared source written into every output, file names that cannot collide, work charged before it is done, arcs, turned and mirrored floors, and a byte-stable result. */

import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe as vdescribe, expect, it } from "vitest";
import { CANARY } from "../dataset/canary.js";
import { main, readTable, wholeNumber } from "../dataset/convert/cli.js";
import {
  CONVERTER_VERSION,
  type Conversion,
  CsvReader,
  MAX_FIELD_CHARS,
  MAX_PLAN_ENTITIES,
  MAX_PLAN_POLYGONS,
  MAX_PLAN_VERTICES,
  MAX_RING_VERTICES,
  MAX_WORK,
  type SourceInfo,
  type SourceRow,
  checkSource,
  convertPlan,
  fileNames,
  findArcs,
  groupRows,
  parseWkt,
  readWkt,
  resolveColumns,
  safeName,
} from "../dataset/convert/msd.js";
import {
  type PlanReport,
  checkPlan,
  mdCell,
  pickSample,
  sampleMarkdown,
  summarize,
} from "../dataset/convert/report.js";
import { SAMPLE_SOURCE, sampleCsv } from "../dataset/convert/sample.js";
import { mulberry32 } from "../dataset/rng.js";
import { compile } from "../src/index.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const SAMPLE_PATH = resolve(HERE, "..", "dataset", "convert", "sample", "floors.csv");
const SOURCE_PATH = resolve(HERE, "..", "dataset", "convert", "sample", "source.json");
const SRC: SourceInfo = SAMPLE_SOURCE;

const csv = sampleCsv();
const { plans } = groupRows(csv);
const conversions = new Map<string, Conversion>([...plans].map(([id, rows]) => [id, convertPlan(id, rows, SRC)]));
const reports = new Map<string, PlanReport>([...conversions].map(([id, c]) => [id, checkPlan(c)]));
const conv = (id: string): Conversion => conversions.get(id) as Conversion;
const report = (id: string): PlanReport => reports.get(id) as PlanReport;
const lines = (id: string, word: string): string[] =>
  (conv(id).arch ?? "")
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l.startsWith(`${word} `));

vdescribe("readers", () => {
  it("the committed sample table is the generator's output", () => {
    expect(readFileSync(SAMPLE_PATH, "utf8")).toBe(csv);
    expect(JSON.parse(readFileSync(SOURCE_PATH, "utf8"))).toEqual(SAMPLE_SOURCE);
  });

  it("CSV: quoted commas, doubled quotes, line breaks in a field, CRLF, no final newline", () => {
    const text = 'a,b,c\r\n1,"x, y","say ""hi"""\n2,"line\nbreak",\n\n3,,z';
    const read = (chunk: number): string[][] => {
      const rows: string[][] = [];
      const r = new CsvReader((row) => rows.push(row));
      for (let i = 0; i < text.length; i += chunk) r.push(text.slice(i, i + chunk));
      r.end();
      return rows;
    };
    const whole = read(text.length);
    expect(whole).toEqual([
      ["a", "b", "c"],
      ["1", "x, y", 'say "hi"'],
      ["2", "line\nbreak", ""],
      ["3", "", "z"],
    ]);
    // The same records however the text is cut, even through a doubled quote.
    for (const chunk of [1, 2, 3, 7]) expect(read(chunk)).toEqual(whole);
  });

  it("the chunked file reader groups the table exactly as the in-memory one", () => {
    const fromFile = readTable(SAMPLE_PATH);
    expect(fromFile.error).toBeUndefined();
    expect([...fromFile.plans]).toEqual([...plans]);
  });

  it("columns: both geometry names, floor or plan id, a named group column, and what is missing", () => {
    expect(resolveColumns(["floor_id", "entity_type", "entity_subtype", "geom"])).toMatchObject({ plan: 0, geom: 3 });
    expect(resolveColumns(["plan_id", "Entity_Type", "entity_subtype", " GEOMETRY "])).toMatchObject({
      plan: 0,
      type: 1,
      geom: 3,
    });
    expect(resolveColumns(["plan_id", "floor_id", "entity_type", "roomtype", "geom"], "plan_id").plan).toBe(0);
    expect(resolveColumns(["floor_id", "entity_type", "geom"]).error).toBe("missing column: entity_subtype|roomtype");
    expect(resolveColumns(["entity_type", "entity_subtype"]).error).toBe(
      "missing column: floor_id|plan_id, geom|geometry",
    );
    expect(groupRows("").error).toBe("empty table");
    // `roomtype` stands in for an empty subtype, spelled the way the table spells it.
    const g = groupRows(
      'floor_id,entity_type,entity_subtype,roomtype,geom\n7,AREA,,Living Room,"POLYGON ((0 0, 1 0, 1 1, 0 0))"\n',
    );
    expect(g.plans.get("7")).toEqual([{ type: "area", subtype: "LIVING_ROOM", wkt: "POLYGON ((0 0, 1 0, 1 1, 0 0))" }]);
  });

  it("WKT: polygon, hole, multipolygon, a Z suffix; anything else is null", () => {
    expect(parseWkt("POLYGON ((0 0, 2 0, 2 2, 0 0))")).toEqual([
      [
        [
          { x: 0, y: 0 },
          { x: 2, y: 0 },
          { x: 2, y: 2 },
          { x: 0, y: 0 },
        ],
      ],
    ]);
    expect(parseWkt("polygon((0 0,4 0,4 4,0 0),(1 1,2 1,2 2,1 1))")?.[0]).toHaveLength(2);
    expect(
      parseWkt(
        "MULTIPOLYGON (((0 0, 1 0, 1 1, 0 0)), ((5 5, 6 5, 6 6, 5 5), (5.1 5.1, 5.2 5.1, 5.2 5.2, 5.1 5.1)))",
      )?.map((p) => p.length),
    ).toEqual([1, 2]);
    expect(parseWkt("POLYGON Z ((0 0 3, 1 0 3, 1 1 3, 0 0 3))")?.[0]?.[0]?.[1]).toEqual({ x: 1, y: 0 });
    expect(parseWkt("POLYGON ((-1.5e0 2, 1 0, 1 1, -1.5 2))")?.[0]?.[0]?.[0]).toEqual({ x: -1.5, y: 2 });
    for (const bad of [
      "",
      "POLYGON EMPTY",
      "LINESTRING (0 0, 1 1)",
      "POLYGON ((0 0, 1 nan, 1 1, 0 0))",
      "POLYGON ((0 0, 1 Infinity, 1 1, 0 0))",
      "POLYGON ((0 0, 1 0, 1 1, 0 0)",
      "POLYGON ((0 0, 1 0, 1 1, 0 0)) trailing",
      "POLYGON ((0 0, 1, 1 1, 0 0))",
      "POLYGON (0 0, 1 0, 1 1)",
      "MULTIPOLYGON ((0 0, 1 0, 1 1, 0 0))",
    ])
      expect(parseWkt(bad), bad).toBeNull();
  });
});

vdescribe("each sample floor", () => {
  it("1001: rooms land on the centrelines the floor was authored on", () => {
    // Authored centrelines 0…9000 × 0…6000; the page origin is the clear floor's corner (150,150)
    // less the 1000 mm margin, so every authored coordinate reads 850 larger.
    expect(lines("1001", "room")).toEqual([
      'room id=r1 polygon (850,850) (5850,850) (5850,4850) (850,4850) label "Living room" uses living',
      'room id=r2 polygon (5850,850) (9850,850) (9850,4850) (5850,4850) label "Bedroom" uses bedroom',
      'room id=r3 polygon (850,4850) (6850,4850) (6850,6850) (850,6850) label "Corridor" uses hall',
      'room id=r4 polygon (6850,4850) (9850,4850) (9850,6850) (6850,6850) label "Bathroom" uses bath',
    ]);
    // Seven centreline runs: both rooms at a partition report it and it is written once.
    expect(
      lines("1001", "wall")
        .map((l) => l.replace(/^wall id=w\d+ /, ""))
        .sort(),
    ).toEqual([
      "exterior thickness 300 { (850,6850) (9850,6850) }",
      "exterior thickness 300 { (850,850) (850,6850) }",
      "exterior thickness 300 { (850,850) (9850,850) }",
      "exterior thickness 300 { (9850,850) (9850,6850) }",
      "partition thickness 150 { (5850,850) (5850,4850) }",
      "partition thickness 150 { (6850,4850) (6850,6850) }",
      "partition thickness 150 { (850,4850) (9850,4850) }",
    ]);
    expect(lines("1001", "door").map((l) => l.replace(/ wall w\d+$/, ""))).toEqual([
      "door at (3350,4850) width 900",
      "door at (6350,4850) width 800",
      "door at (6850,5850) width 800",
      "door at (850,5850) width 1000",
    ]);
    expect(lines("1001", "window")).toHaveLength(3);
    expect(conv("1001").issues).toEqual({});
  });

  it("1002: rooms that touch share an edge and get no wall on it", () => {
    expect(lines("1002", "room")[0]).toBe(
      'room id=r1 polygon (850,850) (5850,850) (5850,6850) (850,6850) label "Living room" uses living',
    );
    // The kitchen's left edge x = 5850 from y 850 to 3850 carries no wall: only the bedroom's part does.
    const onShared = lines("1002", "wall").filter((l) => l.includes("(5850,"));
    expect(onShared.map((l) => l.replace(/^wall id=w\d+ /, "")).sort()).toEqual([
      "partition thickness 150 { (5850,3850) (5850,6850) }",
      "partition thickness 150 { (5850,3850) (8850,3850) }",
    ]);
    expect(report("1002").compare?.walls_out).toContain("r1|r2");
  });

  it("1003: a slanted partition keeps its slant and hosts its door", () => {
    expect(lines("1003", "wall")).toContain("wall id=w3 partition thickness 150 { (3850,850) (5850,4850) }");
    expect(lines("1003", "door")).toContain("door at (4850,2850) width 800 wall w3");
    expect(report("1003").strict).toBe(true);
  });

  it("1004: sixteen chords become one curved wall, and the window sits on it", () => {
    expect(lines("1004", "room")).toEqual([
      'room id=r1 polygon (850,850) (4850,850) arc (6352,2350) radius 1500 cw arc (4850,3850) radius 1500 cw (850,3850) label "Living room" uses living',
    ]);
    const curved = lines("1004", "wall").filter((l) => l.includes("arc"));
    expect(curved).toEqual([
      "wall id=w4 exterior thickness 300 { (4850,850) arc (6352,2350) radius 1500 cw arc (4850,3850) radius 1500 cw }",
    ]);
    expect(lines("1004", "window")).toEqual(["window at (6352,2350) width 1020 wall w4"]);
    expect(conv("1004").issues).toEqual({ arc_recovered: 1 });
  });

  it("1005: a hole is dropped and counted; its column is drawn", () => {
    expect(conv("1005").issues).toEqual({ hole_dropped: 1, hole_dropped_mm2: 160000 });
    expect(lines("1005", "column")).toEqual(["column at (3650,3150) size 400x400"]);
    // The source area is net of the hole, so the output reads 0.16 m² more.
    const a = report("1005").compare?.areas[0];
    expect((a?.out_m2 ?? 0) - (a?.source_m2 ?? 0)).toBeCloseTo(0.16, 2);
  });

  it("1006: a balcony is outdoor ground, not a room; its railings are left out by name", () => {
    expect(lines("1006", "outdoor")).toEqual(['outdoor id=o1 balcony at (1350,4850) size 3000x1500 label "Balcony"']);
    expect(conv("1006").left_out).toEqual({ separator_railing: 3 });
    expect(report("1006").compare?.rooms_out).toBe(1);
  });

  it("1007: every bad row is reported and the good room still converts", () => {
    expect(conv("1007").issues).toEqual({
      bad_geometry: 4,
      self_intersecting_area: 1,
      sliver_area: 1,
      door_off_wall: 1,
      window_too_narrow: 1,
      window_overlaps_another: 1,
      door_moved_onto_wall: 1,
    });
    expect(conv("1007").left_out).toEqual({ feature_toilet: 1 });
    expect(lines("1007", "room")).toHaveLength(1);
    expect(report("1007").valid).toBe(true);
  });

  it("1008: a wall cut at its doors is one wall, at the thickness drawn", () => {
    expect(
      lines("1008", "wall")
        .map((l) => l.replace(/^wall id=w\d+ (\w+ thickness \d+).*/, "$1"))
        .sort(),
    ).toEqual([
      "exterior thickness 350",
      "exterior thickness 350",
      "exterior thickness 350",
      "exterior thickness 350",
      "partition thickness 200",
    ]);
    expect(lines("1008", "door")).toHaveLength(2);
    expect(report("1008").strict).toBe(true);
  });

  it("1009: a shaft shapes the walls and is not a room; an unknown subtype keeps its floor", () => {
    expect(conv("1009").left_out).toEqual({ area_shaft: 1 });
    expect(conv("1009").issues).toEqual({ unmapped_subtype: 1, multipolygon_split: 1 });
    expect(lines("1009", "room")[1]).toBe(
      'room id=r2 polygon (4850,850) (7850,850) (7850,1700) (8850,1700) (8850,4850) (4850,4850) label "Media room"',
    );
    expect(lines("1009", "room")).toHaveLength(4);
  });

  it("1010, 1011: a floor with nothing to convert is skipped with its reason", () => {
    expect(conv("1010")).toMatchObject({ arch: null, skipped: "no_areas" });
    expect(conv("1011")).toMatchObject({ arch: null, skipped: "no_rooms", left_out: { area_shaft: 1 } });
    expect(convertPlan("", plans.get("1001") ?? [], SRC)).toMatchObject({ arch: null, skipped: "no_floor_id" });
  });

  it("1012, 1013: the same floor turned 30° and mirrored keeps its rooms, areas and doors", () => {
    const base = report("1001").compare;
    for (const id of ["1012", "1013"]) {
      const c = report(id).compare;
      expect(conv(id).issues, id).toEqual({});
      expect(c?.rooms_out, id).toBe(4);
      expect(c?.doors_out, id).toEqual(base?.doors_out);
      expect(c?.walls_out, id).toEqual(base?.walls_out);
      c?.areas.forEach((a, i) => {
        expect(Math.abs((a.out_m2 ?? 0) - (base?.areas[i]?.out_m2 ?? -1)), `${id} ${a.id}`).toBeLessThanOrEqual(0.02);
      });
      expect(lines(id, "wall"), id).toHaveLength(7);
      expect(lines(id, "door"), id).toHaveLength(4);
      expect(lines(id, "window"), id).toHaveLength(3);
    }
    // Turned, the long partition passes through the two corners whole millimetres leave off its line.
    expect(lines("1012", "wall")).toContain(
      "wall id=w3 partition thickness 150 { (1795,4259) (6125,6759) (6992,7259) (9589,8759) }",
    );
  });
});

vdescribe("against the source", () => {
  const converted = [...reports.values()].filter((r) => r.status === "converted");

  it("every converted floor compiles with no error", () => {
    expect(converted.map((r) => [r.id, r.errors])).toEqual(converted.map((r) => [r.id, []]));
    expect(converted).toHaveLength(15);
  });

  it("room, window and door counts are the table's rows, and every row not converted is listed", () => {
    // 1007 carries six room rows, three windows and three doors; one room, one window and two doors survive.
    expect(conv("1007").source).toMatchObject({ room_rows: 6, window_rows: 3, door_rows: 3 });
    expect(report("1007").compare).toMatchObject({
      rooms_source: 6,
      rooms_out: 1,
      windows_source: 3,
      windows_out: 1,
      door_rows_source: 3,
      door_rows_out: 2,
      rooms_dropped: [
        { row: 5, subtype: "ROOM", reason: "self_intersecting_area" },
        { row: 6, subtype: "KITCHEN", reason: "bad_geometry" },
        { row: 7, subtype: "KITCHEN", reason: "bad_geometry" },
        { row: 8, subtype: "KITCHEN", reason: "bad_geometry" },
        { row: 10, subtype: "ROOM", reason: "sliver_area" },
      ],
    });
    // 1009 writes one room row as two rooms (a MULTIPOLYGON): that is a difference too.
    expect(report("1009").compare).toMatchObject({ rooms_source: 3, rooms_out: 4, rooms_dropped: [] });
    // A floor skipped outright still says how many rooms the table gave it.
    const lost = convertPlan("x", [{ type: "area", subtype: "BEDROOM", wkt: "POLYGON ((0 0, 1 1" }], SRC);
    expect(lost).toMatchObject({ arch: null, skipped: "no_areas", issues: { bad_geometry: 1 } });
    expect(lost.source).toMatchObject({
      room_rows: 1,
      rooms: [],
      dropped_rooms: [{ row: 0, subtype: "BEDROOM", reason: "bad_geometry" }],
    });
    for (const r of converted) {
      const c = r.compare;
      if (!c || r.id === "1007" || r.id === "1009") continue;
      expect([c.rooms_source, c.rooms_dropped], r.id).toEqual([c.rooms_out, []]);
      expect(c.windows_out, r.id).toBe(c.windows_source);
      expect(c.door_rows_out, r.id).toBe(c.door_rows_source);
    }
  });

  it("room areas, door pairs and wall pairs match the rooms as the source drew them", () => {
    for (const r of converted) {
      const c = r.compare;
      expect(c, r.id).toBeDefined();
      if (!c) continue;
      expect(
        c.areas.every((a) => a.out_m2 !== null),
        r.id,
      ).toBe(true);
      // 1004 reads a little more than its chords (the arc is the true curve); 1005 gains its dropped hole.
      expect(c.area_max_rel, r.id).toBeLessThanOrEqual(0.007);
      expect(c.doors_out, r.id).toEqual(c.doors_source);
      expect(c.walls_out, r.id).toEqual(c.walls_source);
    }
  });

  it("the summary counts floors, reasons and codes; the sample is the same pick every time", () => {
    const all = [...reports.values()];
    const s = summarize(CONVERTER_VERSION, SRC, all);
    expect(s).toMatchObject({
      converter: "msd-arch/2",
      source: SAMPLE_SOURCE,
      floors: 17,
      converted: 15,
      skipped: 2,
      valid: 15,
      strict: 5,
      valid_rate: 1,
      strict_rate: 0.3333,
      skipped_reasons: { no_areas: 1, no_rooms: 1 },
      error_floors: {},
      left_out: { separator_railing: 3, area_shaft: 2, feature_toilet: 1 },
      compare: {
        floors: 15,
        room_count_equal: 13,
        window_count_equal: 14,
        door_count_equal: 14,
        area_within_2pct: 15,
        doors_equal: 15,
        walls_equal: 15,
      },
    });
    // The README quotes these: which floors are strict, and how many floors raise each warning.
    expect(all.filter((r) => r.strict).map((r) => r.id)).toEqual(["1003", "1004", "1005", "1008", "1016"]);
    expect(s.warning_floors).toEqual({
      W_ROOM_DISCONNECTED: 5,
      W_ROOM_NO_FIXTURE: 5,
      W_NO_ENTRANCE: 3,
      W_OPENING_AT_JUNCTION: 3,
      W_BEDROOM_NO_WINDOW: 2,
      W_DOOR_NEAR_CORNER: 1,
      W_HABITABLE_NO_WINDOW: 1,
      W_LEAF_ACROSS_DOORWAY: 1,
      W_LEAF_TOO_WIDE: 1,
      W_SWING_OBSTRUCTED: 1,
    });
    expect(s.issue_floors.bad_geometry).toBe(1);
    const sample = pickSample(all, 10);
    expect(sample.map((r) => r.id)).toEqual([
      "1001",
      "1002",
      "1004",
      "1005",
      "1007",
      "1008",
      "1012",
      "1013",
      "1015",
      "1016",
    ]);
    expect(pickSample([...all].reverse(), 10)).toEqual(sample);
    const md = sampleMarkdown(SRC, CONVERTER_VERSION, sample);
    expect(md.split("\n").filter((l) => l.startsWith("| 10"))).toHaveLength(10);
    expect(md).toContain("| 1001 | 4 → 4 | 3 → 3 | 4 → 4 | 47.46 → 47.46 | 0.00 % | 4 → 4 | 5 → 5 |");
    expect(md).toContain("| 1007 | 6 → 1 | 3 → 1 | 3 → 2 |");
    expect(md).toContain("- 1007 room row 5 (ROOM) not converted: self\\_intersecting\\_area");
    expect(sampleMarkdown(SRC, CONVERTER_VERSION, [report("1003")])).toContain("No differences.");
  });

  it("a floor that fails to compile is counted by its code and compared with nothing", () => {
    const broken: Conversion = { ...conv("1003"), arch: 'plan "x" {\n  room id=r1 polygon (0,0) (1000,0)\n}\n' };
    const r = checkPlan(broken);
    expect(r).toMatchObject({ status: "converted", valid: false, strict: false });
    expect(r.errors.length).toBeGreaterThan(0);
    expect(r.compare).toBeUndefined();
    const s = summarize("t", SRC, [r, report("1003")]);
    expect(s).toMatchObject({ converted: 2, valid: 1, valid_rate: 0.5, compare: { floors: 1 } });
    expect(Object.values(s.error_floors)).toEqual([1]);
  });
});

vdescribe("arcs", () => {
  const circle = (n: number, r: number, from = 0, sweep = 360): { x: number; y: number }[] =>
    Array.from({ length: sweep === 360 ? n : n + 1 }, (_, i) => {
      const a = ((from + (sweep * i) / n) * Math.PI) / 180;
      return { x: Math.round(5000 + r * Math.cos(a)), y: Math.round(5000 + r * Math.sin(a)) };
    });

  it("a regular polygon of twelve or sixteen sides stays a polygon", () => {
    for (const n of [4, 8, 12, 16])
      expect(
        findArcs(circle(n, 3000)).some((p) => p.arc),
        `${n}`,
      ).toBe(false);
  });

  it("a finely drawn circle becomes arcs of one radius, none a half turn or more", () => {
    const pieces = findArcs(circle(48, 3000));
    expect(pieces.every((p) => p.arc)).toBe(true);
    expect(pieces).toHaveLength(3);
    for (const p of pieces) expect(Math.abs((p.arc?.radius ?? 0) - 3000)).toBeLessThanOrEqual(2);
    expect(new Set(pieces.map((p) => p.arc?.curve)).size).toBe(1);
  });

  it("three chords are not a curve; a straight edge meeting a curve stays straight", () => {
    const few = [{ x: 0, y: 5000 }, ...circle(3, 3000, -30, 30), { x: 0, y: 9000 }];
    expect(findArcs(few).some((p) => p.arc)).toBe(false);
    // A quarter circle in 9 chords, closed through the centre: 9 chords in one arc, two straight edges.
    const quarter = [{ x: 5000, y: 5000 }, ...circle(9, 3000, 0, 90)];
    const pieces = findArcs(quarter);
    expect(pieces.filter((p) => p.arc)).toHaveLength(1);
    expect(pieces.filter((p) => !p.arc)).toHaveLength(2);
    const arc = pieces.find((p) => p.arc)?.arc;
    expect(arc?.cw).toBe(true);
    // Whole-millimetre vertices: the fitted radius is within 2 mm.
    expect(Math.abs((arc?.radius ?? 0) - 3000)).toBeLessThanOrEqual(2);
  });

  it("a curve drawn the other way round is the other turn", () => {
    const quarter = [{ x: 5000, y: 5000 }, ...circle(9, 3000, 0, 90)].reverse();
    expect(findArcs(quarter).find((p) => p.arc)?.arc?.cw).toBe(false);
  });
});

vdescribe("bounds and stability", () => {
  const room = (wkt: string): SourceRow => ({ type: "area", subtype: "ROOM", wkt });

  it("a floor over the entity cap, a ring over the vertex cap and a table not in metres are refused by name", () => {
    const many = Array.from({ length: MAX_PLAN_ENTITIES + 1 }, () => room("POLYGON ((0 0, 4 0, 4 4, 0 4, 0 0))"));
    expect(convertPlan("big", many, SRC)).toMatchObject({ arch: null, skipped: "too_many_entities" });
    const pts = Array.from({ length: MAX_RING_VERTICES + 1 }, (_, i) => {
      const a = (i / (MAX_RING_VERTICES + 1)) * Math.PI * 2;
      return `${(10 * Math.cos(a)).toFixed(5)} ${(10 * Math.sin(a)).toFixed(5)}`;
    });
    const long = convertPlan("ring", [room(`POLYGON ((${[...pts, pts[0]].join(", ")}))`)], SRC);
    expect(long).toMatchObject({ arch: null, skipped: "no_areas", issues: { ring_too_long: 1 } });
    expect(long.source.dropped_rooms).toEqual([{ row: 0, subtype: "ROOM", reason: "ring_too_long" }]);
    // Millimetres where metres belong: a 4 m room reads 4 km.
    expect(convertPlan("mm", [room("POLYGON ((0 0, 4000 0, 4000 4000, 0 4000, 0 0))")], SRC)).toMatchObject({
      arch: null,
      skipped: "out_of_range",
    });
  });

  it("the largest floor the cap admits converts and compiles", () => {
    // 31 × 32 rooms turned 23°, a wall, a door and a window or second door per room: 4,962 entities.
    const c = Math.cos((23 * Math.PI) / 180);
    const s = Math.sin((23 * Math.PI) / 180);
    const rows: SourceRow[] = [];
    const add = (type: string, subtype: string, x0: number, y0: number, x1: number, y1: number): void => {
      const ring = [
        [x0, y0],
        [x1, y0],
        [x1, y1],
        [x0, y1],
        [x0, y0],
      ].map(
        ([x, y]) =>
          `${(((x ?? 0) * c - (y ?? 0) * s) / 1000).toFixed(6)} ${(-((x ?? 0) * s + (y ?? 0) * c) / 1000).toFixed(6)}`,
      );
      rows.push({ type, subtype, wkt: `POLYGON ((${ring.join(", ")}))` });
    };
    const [nx, ny, W, H] = [31, 32, 4000, 3500];
    for (let i = 0; i < nx; i++) {
      for (let j = 0; j < ny; j++) {
        add("area", "ROOM", i * W + 75, j * H + 75, (i + 1) * W - 75, (j + 1) * H - 75);
        add("separator", "WALL", i * W - 75, j * H - 75, (i + 1) * W + 75, j * H + 75);
        add("separator", "WALL", i * W - 75, j * H - 75, i * W + 75, (j + 1) * H + 75);
        add("opening", "DOOR", i * W + 1500, j * H - 75, i * W + 2400, j * H + 75);
        add("opening", j % 2 ? "DOOR" : "WINDOW", i * W - 75, j * H + 1200, i * W + 75, j * H + 2100);
      }
    }
    add("separator", "WALL", -75, ny * H - 75, nx * W + 75, ny * H + 75);
    add("separator", "WALL", nx * W - 75, -75, nx * W + 75, ny * H + 75);
    expect(rows.length).toBe(4962);
    const big = convertPlan("grid", rows, SRC);
    expect(big.issues).toEqual({});
    // The work is a count, so it is the same on every machine: this floor costs 406 million steps.
    expect(big.work).toBeGreaterThan(300_000_000);
    expect(big.work).toBeLessThan(MAX_WORK * 0.75);
    expect(big.source.rooms).toHaveLength(992);
    expect(big.source.door_pairs).toHaveLength(1488);
    const out = compile(big.arch ?? "");
    expect(out.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  }, 30_000);

  it("the same rows give the same bytes, and no output carries the dataset canary", () => {
    for (const [id, rows] of plans) {
      const again = convertPlan(id, rows, SRC);
      expect(again, id).toEqual(conv(id));
      expect(again.arch ?? "", id).not.toContain(CANARY);
    }
    expect(conv("1001").arch?.split("\n").slice(0, 5)).toEqual([
      "# Source: ArchLang converter sample (fictional floors written for this repository; not open data, not from any dataset), version 2, dataset/convert/sample.ts.",
      "# Licence: MIT, as the repository. Licence check: not applicable: written here.",
      "# Converted by msd-arch/2. A conversion, not a survey: rooms run to wall centrelines, and",
      "# entities the language has no form for were left out.",
      'plan "Floor 1001" {',
    ]);
  });

  it("mangled rows never throw, and whatever comes out is source the compiler accepts or refuses", () => {
    const rng = mulberry32(929);
    const all = [...plans.values()].flat();
    let converted = 0;
    for (let n = 0; n < 240; n++) {
      const base = [...(plans.get(["1001", "1003", "1004", "1009", "1012"][n % 5] ?? "") ?? [])];
      const rows = base.map((row) => {
        const roll = rng();
        if (roll < 0.08) return all[Math.floor(rng() * all.length)] ?? row; // a row from another floor
        if (roll < 0.16) return { ...row, wkt: row.wkt.slice(0, Math.floor(rng() * row.wkt.length)) }; // cut short
        if (roll < 0.3) {
          // one coordinate knocked sideways by up to half a metre
          let k = Math.floor(rng() * 8);
          return {
            ...row,
            wkt: row.wkt.replace(/-?\d+\.\d+/g, (m) => (k-- === 0 ? String(Number(m) + rng() - 0.5) : m)),
          };
        }
        if (roll < 0.34) return { ...row, type: "area" };
        if (roll < 0.38) return { ...row, subtype: "" };
        return row;
      });
      const out = convertPlan(`fuzz${n}`, rows, SRC);
      if (out.arch === null) continue;
      converted++;
      // Every 8th is compiled too: the converter may emit a plan the compiler refuses, never one it chokes on.
      if (n % 8 === 0) expect(() => compile(out.arch ?? ""), `fuzz${n}`).not.toThrow();
    }
    expect(converted).toBeGreaterThan(200);
  }, 30_000);
});

vdescribe("review round 1", () => {
  const row = (type: string, subtype: string, wkt: string): SourceRow => ({ type, subtype, wkt });

  it("1014: an edge is cut where what it faces changes, so an open edge gets no wall and no room overlaps", () => {
    // The living room's far edge has a 200 wall for 6 m, then 4 m open to the kitchen.
    expect(lines("1014", "room")).toEqual([
      'room id=r1 polygon (1000,3900) (6900,3900) (6900,4000) (11000,4000) (11000,8000) (1000,8000) label "Living room" uses living',
      'room id=r2 polygon (6900,1000) (11000,1000) (11000,4000) (6900,4000) label "Kitchen" uses kitchen',
      'room id=r3 polygon (1000,1000) (6900,1000) (6900,3900) (1000,3900) label "Bedroom" uses bedroom',
    ]);
    // The wall stops at the partition; nothing is written across the 4 m opening.
    expect(lines("1014", "wall")).toEqual([
      "wall id=w1 partition thickness 200 { (1000,3900) (6900,3900) }",
      "wall id=w2 partition thickness 200 { (6900,1000) (6900,4000) }",
    ]);
    expect(conv("1014").issues).toEqual({});
    expect(report("1014").warnings).not.toContain("W_ROOM_OVERLAP");
    expect(report("1014").compare?.area_max_rel).toBeLessThanOrEqual(0.001);
  });

  it("1017: a side that is a 100 wall and then a 300 wall is two walls end to end, never two side by side", () => {
    expect(lines("1017", "wall")).toEqual([
      "wall id=w1 partition thickness 300 { (5000,2650) (9000,2650) }",
      "wall id=w2 partition thickness 100 { (1000,2550) (5000,2550) }",
      "wall id=w3 partition thickness 100 { (5000,2550) (5000,6000) }",
    ]);
    expect(lines("1017", "room")[0]).toBe(
      'room id=r1 polygon (1000,1000) (9000,1000) (9000,2650) (5000,2650) (5000,2550) (1000,2550) label "Corridor" uses hall',
    );
    expect(report("1017").warnings).not.toContain("W_ROOM_OVERLAP");
  });

  it("1015: a wall standing into a room is written and counted, not dropped", () => {
    expect(lines("1015", "wall")).toContain("wall id=w5 partition thickness 150 { (2975,900) (2975,2000) }");
    expect(lines("1015", "wall")).toHaveLength(5);
    expect(conv("1015").issues).toEqual({ wall_off_room_edge_kept: 1 });
    // One the language cannot draw as a straight run is left out BY NAME.
    const bent = convertPlan(
      "bent",
      [
        row("area", "ROOM", "POLYGON ((0 0,4 0,4 4,0 4,0 0))"),
        row("separator", "WALL", "POLYGON ((-0.2 -0.2,4.2 -0.2,4.2 4.2,-0.2 4.2,-0.2 -0.2),(0 0,0 4,4 4,4 0,0 0))"),
        row("separator", "WALL", "POLYGON ((1 1,2 1,2 1.1,1.1 1.1,1.1 2,1 2,1 1))"),
      ],
      SRC,
    );
    expect(bent.left_out).toEqual({ wall_not_on_room_edge: 1 });
    expect(bent.arch?.split("\n").filter((l) => l.includes("wall id="))).toHaveLength(4);
  });

  it("1016: a wall drawn as one polygon with the room as its hole keeps its walls, door and window", () => {
    expect(lines("1016", "wall")).toEqual([
      "wall id=w1 exterior thickness 200 { (900,900) (5100,900) }",
      "wall id=w2 exterior thickness 200 { (5100,900) (5100,5100) }",
      "wall id=w3 exterior thickness 200 { (900,5100) (5100,5100) }",
      "wall id=w4 exterior thickness 200 { (900,900) (900,5100) }",
    ]);
    expect(lines("1016", "door")).toEqual(["door at (2450,5100) width 900 wall w3"]);
    expect(lines("1016", "window")).toEqual(["window at (5100,3250) width 1500 wall w2"]);
    expect([conv("1016").issues, conv("1016").left_out, report("1016").strict]).toEqual([{}, {}, true]);
  });

  it("every counted change has a name: a closed bare gap and a recovered arc are issues", () => {
    expect(conv("1004").issues).toEqual({ arc_recovered: 1 });
    // Two rooms 60 mm apart with no wall drawn between them: the gap is closed, and counted.
    const gap = convertPlan(
      "gap",
      [
        row("area", "ROOM", "POLYGON ((0 0,3 0,3 3,0 3,0 0))"),
        row("area", "ROOM", "POLYGON ((3.06 0,6 0,6 3,3.06 3,3.06 0))"),
      ],
      SRC,
    );
    expect(gap.issues).toEqual({ bare_gap_closed: 2 });
    expect(gap.arch).toContain("(4030,1000)");
  });

  it("the source is required, checked, and written into every output", () => {
    expect(checkSource(SAMPLE_SOURCE)).toEqual(SAMPLE_SOURCE);
    expect(checkSource(null)).toBe("the source must be a JSON object");
    expect(checkSource({ ...SAMPLE_SOURCE, licence: undefined })).toBe('the source needs a "licence" string');
    expect(checkSource({ ...SAMPLE_SOURCE, licence_checked: " \n " })).toBe('the source\'s "licence_checked" is empty');
    // A line break in a field cannot start a line of plan source after the comment.
    const hostile = checkSource({ ...SAMPLE_SOURCE, name: 'x\n}\nplan "y" {' }) as SourceInfo;
    expect(hostile.name).toBe('x } plan "y" {');
    const real: SourceInfo = {
      name: "Some open dataset",
      version: "1.2",
      reference: "doi:10.0000/example",
      licence: "CC BY 4.0",
      licence_checked: "unverified",
    };
    const out = convertPlan("1001", plans.get("1001") ?? [], real);
    expect(out.arch?.split("\n").slice(0, 2)).toEqual([
      "# Source: Some open dataset, version 1.2, doi:10.0000/example.",
      "# Licence: CC BY 4.0. Licence check: unverified.",
    ]);
    expect(sampleMarkdown(real, "c", []).split("\n").slice(0, 2)).toEqual([
      "Source: Some open dataset, version 1.2, doi:10.0000/example.",
      "Licence: CC BY 4.0. Licence check: unverified.",
    ]);
    // The made-up sample says it is made up, in the plan itself.
    expect(conv("1001").arch).toContain("fictional floors written for this repository; not open data");
  });

  it("limits are checked before the work they bound", () => {
    // Text length first: nothing of an over-long geometry is parsed.
    const spaces = `POLYGON${" ".repeat(MAX_FIELD_CHARS)}x`;
    const budget = { polygons: MAX_PLAN_POLYGONS, vertices: MAX_PLAN_VERTICES };
    expect(readWkt(spaces, budget)).toEqual({ error: "geometry_too_long" });
    expect(budget).toEqual({ polygons: MAX_PLAN_POLYGONS, vertices: MAX_PLAN_VERTICES });
    // Under the length cap the same shape is one linear pass and plain bad geometry.
    expect(readWkt(`POLYGON${" ".repeat(MAX_FIELD_CHARS - 20)}x`, budget)).toEqual({ error: "bad_geometry" });
    // The floor's polygon budget stops a MULTIPOLYGON at the first part past it.
    const squares = (n: number): string =>
      `MULTIPOLYGON (${Array.from({ length: n }, () => "((0 0,0 1,1 0,0 0))").join(",")})`;
    const small = { polygons: 10, vertices: 1000 };
    expect(readWkt(squares(50), small)).toEqual({ error: "too_many_polygons" });
    expect(small.vertices).toBe(1000 - 10 * 4);
    expect(readWkt(squares(50), { polygons: 100, vertices: 30 })).toEqual({ error: "too_many_vertices" });
    // One row cannot carry a floor past the caps, however it is written.
    const many = squares(MAX_PLAN_POLYGONS + 1);
    expect(many.length).toBeLessThan(MAX_FIELD_CHARS);
    const flood = convertPlan("flood", [row("area", "ROOM", many)], SRC);
    expect(flood).toMatchObject({ arch: null, skipped: "too_many_polygons" });
    expect(flood.work).toBe(1);
    const fat = Array.from({ length: 40 }, () => row("separator", "WALL", fatRing(1999)));
    const heavy = convertPlan("heavy", [row("area", "ROOM", "POLYGON ((0 0,4 0,4 4,0 4,0 0))"), ...fat], SRC);
    expect(heavy).toMatchObject({ arch: null, skipped: "too_many_vertices" });
    expect(heavy.work).toBeLessThan(100);
    // The CSV reader cuts an over-long field and flags its row; the converter counts it.
    const { plans: cut } = groupRows(`floor_id,entity_type,entity_subtype,geom\n7,area,ROOM,"${spaces}"\n`);
    expect(cut.get("7")?.[0]).toMatchObject({ overlong: true });
    expect(cut.get("7")?.[0]?.wkt.length).toBe(MAX_FIELD_CHARS);
    expect(convertPlan("7", cut.get("7") ?? [], SRC)).toMatchObject({
      skipped: "no_areas",
      issues: { geometry_too_long: 1 },
    });
  });

  it("a floor built to be slow stops at the work limit, by count", () => {
    // 4,500 twelve-sided rooms on top of each other: every one is every other's neighbour.
    const gon = (k: number): string => {
      const r = 3 + (k % 50) * 0.05;
      const pts = Array.from({ length: 13 }, (_, i) => {
        const a = ((i % 12) * Math.PI) / 6;
        return `${(r * Math.cos(a) + k * 0.001).toFixed(4)} ${(r * Math.sin(a)).toFixed(4)}`;
      });
      return `POLYGON ((${pts.join(",")}))`;
    };
    const rows = Array.from({ length: 4500 }, (_, k) => row("area", "ROOM", gon(k)));
    const out = convertPlan("slow", rows, SRC);
    expect(out).toMatchObject({ arch: null, skipped: "work_limit" });
    expect(out.work).toBeGreaterThan(MAX_WORK);
    expect(out.work).toBeLessThan(MAX_WORK + 10_000_000);
  }, 120_000);

  it("an unclosed quote is an error naming its record, not a table that silently ends there", () => {
    const text =
      'floor_id,entity_type,entity_subtype,geom\n1,area,ROOM,"POLYGON ((0 0,1 0,1 1,0 0))"\n2,area,ROOM,"POLYGON ((0 0\n3,area,ROOM,x\n';
    expect(groupRows(text).error).toBe("record 3 opens a quoted field that never closes");
    // A quote that closes on the last character is fine.
    expect(groupRows('floor_id,entity_type,entity_subtype,geom\n1,area,ROOM,"x"').error).toBeUndefined();
    expect(groupRows("").error).toBe("empty table");
  });

  it("no two floors share a file name, on any file system", () => {
    const ids = ["A/1", "A 1", "a_1", "A_1", `${"x".repeat(70)}1`, `${"x".repeat(70)}2`, "con", "..", "", "A/1"];
    const names = fileNames(ids);
    expect([...names]).toEqual([
      ["A/1", "A_1"],
      ["A 1", "A_1-2"],
      ["a_1", "a_1-3"],
      ["A_1", "A_1-4"],
      [`${"x".repeat(70)}1`, "x".repeat(56)],
      [`${"x".repeat(70)}2`, `${"x".repeat(56)}-2`],
      ["con", "floor_con"],
      ["..", "unnamed"],
      ["", "unnamed-2"],
    ]);
    const lower = [...names.values()].map((n) => n.toLowerCase());
    expect(new Set(lower).size).toBe(lower.length);
    expect(safeName("../../etc/passwd")).toBe("etc_passwd");
  });

  it("the CLI refuses a missing source and a flag that is not a number, and records which file holds which floor", () => {
    expect([wholeNumber("10", 0), wholeNumber("abc", 0), wholeNumber("0", 1), wholeNumber("1e3", 0)]).toEqual([
      10,
      null,
      null,
      null,
    ]);
    expect(wholeNumber("-1", 0)).toBeNull();
    const dir = mkdtempSync(join(tmpdir(), "archlang-convert-"));
    const err = process.stderr.write;
    const std = process.stdout.write;
    const said: string[] = [];
    process.stderr.write = ((chunk: string) => said.push(String(chunk)) > 0) as typeof process.stderr.write;
    process.stdout.write = (() => true) as typeof process.stdout.write;
    try {
      const table = join(dir, "t.csv");
      const sq = (x: number): string => `"POLYGON ((${x} 0,${x + 3} 0,${x + 3} 3,${x} 3,${x} 0))"`;
      writeFileSync(
        table,
        `floor_id,entity_type,entity_subtype,geom\nA/1,area,ROOM,${sq(0)}\nA 1,area,ROOM,${sq(10)}\na_1,area,ROOM,${sq(20)}\n`,
      );
      const out = join(dir, "out");
      expect(main([table, "--out", out])).toBe(3);
      expect(said.join("")).toContain("--source is required");
      expect(main([table, "--out", out, "--source", SOURCE_PATH, "--limit", "abc"])).toBe(3);
      expect(main([table, "--out", out, "--source", SOURCE_PATH, "--sample", "abc"])).toBe(3);
      expect(main([table, "--out", out, "--source", SOURCE_PATH, "--bogus", "1"])).toBe(3);
      expect(main([table, "--out", out, "--source", table])).toBe(2);
      expect(main([table, "--out", out, "--source", SOURCE_PATH])).toBe(0);
      expect(readdirSync(out).sort()).toEqual(["A_1-2.arch", "A_1.arch", "a_1-3.arch", "report.json", "sample.md"]);
      const rep = JSON.parse(readFileSync(join(out, "report.json"), "utf8"));
      expect(rep.summary.source).toEqual(SAMPLE_SOURCE);
      expect(rep.floors.map((f: PlanReport) => [f.id, f.file])).toEqual([
        ["A 1", "A_1.arch"],
        ["A/1", "A_1-2.arch"],
        ["a_1", "a_1-3.arch"],
      ]);
      // Each file is its own floor: the three rooms sit at three different places in the table.
      expect(readFileSync(join(out, "A_1.arch"), "utf8")).toContain('plan "Floor A_1"');
      expect(readFileSync(join(out, "sample.md"), "utf8").split("\n")[0]).toContain("fictional floors");
    } finally {
      process.stderr.write = err;
      process.stdout.write = std;
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("a floor id cannot break the sample table", () => {
    expect(mdCell("a|b\nc")).toBe("a\\|b c");
    const odd: PlanReport = { ...report("1003"), id: "9|9\n| x |" };
    const md = sampleMarkdown(SRC, CONVERTER_VERSION, [odd]);
    const rowLine = md.split("\n").filter((l) => l.startsWith("| 9"));
    expect(rowLine).toHaveLength(1);
    // Nine cells: ten unescaped bars.
    expect(rowLine[0]?.replaceAll("\\|", "").split("|")).toHaveLength(11);
  });
});

/** A ring of `n` vertices round a circle, as WKT. */
function fatRing(n: number): string {
  const pts = Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2;
    return `${(50 + 10 * Math.cos(a)).toFixed(4)} ${(10 * Math.sin(a)).toFixed(4)}`;
  });
  return `POLYGON ((${[...pts, pts[0]].join(",")}))`;
}
