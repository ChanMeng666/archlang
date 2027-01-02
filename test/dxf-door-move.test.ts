/** a partition and its door moved 500 mm, read back from the DXF: every part against hand numbers; four planted faults with the digest recomputed; turned, mirrored and back-to-front walls; units and scales; cut arcs; what is left undetermined. */

import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe as suite, expect, it, vi } from "vitest";
import { editEntities, type Point } from "../scripts/dxf-receiver/door-change.js";
import {
  appended,
  asArc,
  changeAsOrdered,
  check,
  draw,
  EXIT,
  FAULTS,
  loose,
  moved,
  NOT_FINITE,
  NOT_READ,
  ORDER,
  type SecondReader,
  secondReader,
  send,
  source,
  stated,
} from "../scripts/dxf-receiver/door-move.js";
import { compile } from "../src/index.js";
import { groupOf } from "./helpers/dxf.js";
import {
  arcOn,
  BAD,
  badProblem,
  CASES,
  cut,
  line,
  MAIN,
  type Alter,
  NEW_AT,
  OLD_HINGE,
  onLayerZero,
  polylineOn,
  readersDiffer,
  receive,
  resized,
  swingPoints,
} from "./helpers/door-move-cases.js";

// Count the batch and the follow-up checks even in shards without Python.
const probe = vi.hoisted(() => vi.fn());
vi.mock("node:child_process", async (original) => {
  const child = await original<typeof import("node:child_process")>();
  return {
    ...child,
    spawnSync: (...args: Parameters<typeof child.spawnSync>) =>
      args[0] === "probe-dxf-reader" ? probe(...args) : child.spawnSync(...args),
  };
});

const brief = (r: ReturnType<typeof receive>) => r.findings.map((f) => `${f.severity} ${f.what} ${f.subject}`);

const [before] = stated(source);
const [after] = stated(moved(source));
suite("a partition and its door moved 500 mm, read back from the DXF (AF108)", () => {
  it("compiles the example cleanly, before and after", () => {
    for (const text of [source, moved(source)]) expect(compile(text).diagnostics).toEqual([]);
    expect(() => moved("plan")).toThrow("not unique");
  });

  it("measures every part where the order's own numbers put it, and nothing else has moved", () => {
    const report = receive();
    expect(report.findings).toEqual([]);
    expect(report.verdict).toBe("moved together");
    const [inside, entry, east] = report.storeys[0]!.moves;
    // By hand: the partition runs down the page, so its start is the upper edge, and `left` hangs the leaf there.
    // The opening is 3550 to 4450 down; the leaf opens 900 into the bedroom, to the west.
    const door = (x: number) => ({
      edgeStart: [x, -3550],
      edgeEnd: [x, -4450],
      leafHinge: [x, -3550],
      leafTip: [x - 900, -3550],
      arcCentre: [x, -3550],
      arcOpen: [x - 900, -3550],
      arcShut: [x, -4450],
    });
    expect(inside!.before_mm).toEqual(door(4500));
    expect(inside!.after_mm).toEqual(door(5000));
    expect(new Set(Object.values(inside!.moved_mm).map(String))).toEqual(new Set(["500,0"]));
    // The south entrance runs right to left, so its left-hung leaf stands at 9450 and opens north.
    expect(entry!.after_mm).toMatchObject({ leafHinge: [9450, -7900], leafTip: [9450, -7000], arcShut: [8550, -7900] });
    expect(east!.after_mm).toEqual({ edgeStart: [11900, -3100], edgeEnd: [11900, -4900] });
    for (const row of [entry!, east!])
      expect(new Set(Object.values(row.moved_mm).map(String))).toEqual(new Set(["0,0"]));
    expect(report.storeys[0]!.files.every((f) => f.sameAsOwnExport)).toBe(true);
  });

  // The digest is recomputed each time, so no finding here comes from a hash.
  it.each([
    ["only the old swing arc", ["fail arc door:inside"]],
    ["only the old leaf", ["fail leaf door:inside"]],
    [
      "the whole old drawing",
      [
        "fail opening edge door:inside",
        "fail opening edge door:inside",
        "fail leaf door:inside",
        "fail arc door:inside",
      ],
    ],
    ["the same block on another layer", ["fail another layer door:inside", "fail another layer door:inside"]],
  ])("finds %s", (fault, expected) => {
    const report = receive(MAIN, FAULTS[fault]!);
    expect(brief(report)).toEqual(expected);
    expect(report.verdict).toBe("failed");
    expect(report.storeys[0]!.files[1]!.sameAsOwnExport).toBe(false);
    for (const f of report.findings) expect(f.entity).toMatch(/^(LINE|ARC) [0-9A-F]+ on A-/);
    // How far off, and which entity: the old place is 500 mm to the west.
    for (const f of report.findings.filter((x) => x.what !== "another layer")) {
      expect(f.off_mm, f.what).toEqual([-500, 0]);
      if (f.what === "opening edge") {
        // The old partition's own wall ends, not the shell's: at x 4500, 3550 and 4450 down.
        expect(f.entity).toMatch(/on A-WALL-INTR$/);
        expect([-3550, -4450]).toContain(f.measured![0]![1]);
        expect(f.measured![0]![0]).toBe(4500);
        continue;
      }
      expect(f.expected![0]).toEqual([5000, -3550]);
      expect(f.measured![0]).toEqual([4500, -3550]);
    }
  });

  const pair = CASES["two doors of one storey of two"]!;
  const adjoining = pair.before.replace("4500) width 900 wall divider", "2400) width 900 wall divider");
  const shared = adjoining.replace("1500) width 900 wall divider", "1500) width 900 wall divider hinge right");
  const sharedHinge = { before: shared, after: shared, order: { ...pair.order, by: [0, 0] as Point } };

  it("does not assign a stray swing to the first of two equally wide doors (RM9.948)", () => {
    const oneArc = (dxf: string) => {
      const bare = editEntities(dxf, (r) => (r.type === "INSERT" && groupOf(r, 10) === "4500" ? null : r));
      return appended(bare, [
        ...line("FF10", "A-DOOR", [4500, -1050], [3600, -1050]),
        ...line("FF11", "A-DOOR", [4500, -4050], [3600, -4050]),
        ...arcOn("A-DOOR", [4500, -2550]),
      ]);
    };
    const report = receive(pair, oneArc);
    expect(report.verdict).toBe("failed");
    expect(brief(report).sort()).toEqual(["fail arc door:back", "fail arc door:inner"]);
    for (const id of ["back", "inner"]) {
      const row = report.storeys[0]!.moves.find((r) => r.id === id)!;
      expect(row.moved_mm.arcCentre).toBeNull();
      expect(row.moved_mm.leafTip).toEqual([500, 0]);
    }
  });

  it("leaves competing leaf positions unknown in either source order (RM9.948)", () => {
    const off = (dxf: string) =>
      editEntities(dxf, (r) =>
        r.type === "INSERT" && groupOf(r, 10) === "4500"
          ? { ...r, pairs: r.pairs.map(([k, v]) => [k, k === 10 ? "4400" : v]) }
          : r,
      );
    const reverse = (text: string) => {
      const rows = text.split("\n");
      const first = rows.findIndex((l) => l.includes("door id=inner"));
      const second = rows.findIndex((l) => l.includes("door id=back"));
      [rows[first], rows[second]] = [rows[second]!, rows[first]!];
      return rows.join("\n");
    };
    for (const c of [pair, { ...pair, before: reverse(pair.before), after: reverse(pair.after) }]) {
      const report = receive(c, off);
      expect(report.verdict).toBe("failed");
      expect(brief(report).sort()).toEqual([
        "fail arc door:back",
        "fail arc door:inner",
        "fail leaf door:back",
        "fail leaf door:inner",
      ]);
      for (const id of ["back", "inner"]) {
        const row = report.storeys[0]!.moves.find((r) => r.id === id)!;
        expect(row.moved_mm).toMatchObject({ edgeStart: [500, 0], leafHinge: null, arcCentre: null });
      }
    }
  });

  it("fails both missing swings even when both old arcs remain (RM9.948)", () => {
    const report = receive(pair, (dxf) => {
      const bare = editEntities(dxf, (r) => (r.type === "INSERT" && groupOf(r, 10) === "4500" ? null : r));
      return appended(bare, [
        ...line("FF10", "A-DOOR", [4500, -1050], [3600, -1050]),
        ...line("FF11", "A-DOOR", [4500, -4050], [3600, -4050]),
        ...arcOn("A-DOOR", [4000, -1050]),
        ...arcOn("A-DOOR", [4000, -4050], 180, 270, 900, "FF51"),
      ]);
    });
    expect(report.verdict).toBe("failed");
    expect(brief(report).sort()).toEqual(["fail arc door:back", "fail arc door:inner"]);
    for (const id of ["inner", "back"]) {
      const row = report.storeys[0]!.moves.find((m) => m.id === id)!;
      expect(row.moved_mm).toMatchObject({
        edgeStart: [500, 0],
        leafTip: [500, 0],
        arcCentre: null,
        arcOpen: null,
        arcShut: null,
      });
    }
  });

  const wrongPair: Record<string, Alter> = {
    "the unchanged old file": (_now, was) => was,
    "the old file with new handles": (_now, was) =>
      editEntities(was, (r) =>
        r.type === "INSERT" || r.type === "LINE"
          ? { ...r, pairs: r.pairs.map(([k, v]) => [k, k === 5 ? `FF${v}` : v]) }
          : r,
      ),
    "the old file in metres": (_now, was) => resized(was, 1 / 1000, 6),
    "the old file with an extra line": (_now, was) => appended(was, line("FF10", "TEMP", [0, 0], [500, 500])),
    "both doors and their openings 100 mm off": () =>
      stated(
        pair.after
          .replaceAll("(4500,", "(4400,")
          .replace("at (0,0) size 4500", "at (0,0) size 4400")
          .replace("at (4400,0) size 4500", "at (4400,0) size 4600"),
      )[0]!.dxf,
  };
  it.each(Object.keys(wrongPair))("fails missing parts without assigning stray ones in %s (RM9.948)", (name) => {
    const report = receive(pair, wrongPair[name]!);
    expect(report.verdict).toBe("failed");
    expect(brief(report).sort()).toEqual([
      "fail arc door:back",
      "fail arc door:inner",
      "fail leaf door:back",
      "fail leaf door:inner",
      "fail opening edge door:back",
      "fail opening edge door:inner",
    ]);
    for (const f of report.findings) {
      expect(f.detail).toContain("cannot be assigned uniquely");
      expect(f.off_mm).toBeUndefined();
      expect(f.measured).toBeUndefined();
    }
    const lower = report.storeys.find((s) => s.level === 1)!;
    for (const id of ["back", "inner"]) {
      const row = lower.moves.find((m) => m.id === id)!;
      expect(Object.values(row.moved_mm)).toEqual(Array(7).fill(null));
    }
    const upper = report.storeys.find((s) => s.level === 2)!;
    expect(upper.moves.find((m) => m.id === "inner")!.moved_mm.leafHinge).toEqual([0, 0]);
  });

  it("leaves a missing part open if an unread entity could supply it (RM9.948)", () => {
    const report = receive(pair, (_now, was) =>
      appended(was, ["0", "CIRCLE", "5", "FF60", "8", "A-DOOR", "10", "4500", "20", "-1050", "40", "900"]),
    );
    expect(report.verdict).toBe("undetermined");
    expect(brief(report)).toContain("open cannot read DXF");
    for (const part of ["opening edge", "leaf", "arc"]) {
      for (const id of ["inner", "back"]) expect(brief(report)).toContain(`open ${part} door:${id}`);
    }
  });

  it("redraws just one of two nearby inserts of the same block (RM9.948)", () => {
    const close = (text: string) => text.replaceAll("4500) width 900 wall divider", "2800) width 900 wall divider");
    const c = { ...pair, before: close(pair.before), after: close(pair.after) };
    const report = receive(c, (dxf) => loose(dxf, [4500, -1500], { leaf: [0, 0], arc: [0, 0] }));
    expect(report.findings).toEqual([]);
    const back = report.storeys[0]!.moves.find((r) => r.id === "back")!;
    expect(back.after_mm.leafHinge).toEqual([4500, -2350]);
    expect(back.moved_mm.arcCentre).toEqual([500, 0]);
  });

  it("keeps the neighbour's jambs and wall faces when two doors slide by one pitch (RM9.948)", () => {
    const start = pair.before.replace("4500) width 900 wall divider", "2800) width 900 wall divider");
    const slide = (x: number, y: number) => start.replace("4000,2800", `4000,${y}`).replace("4000,1500", `4000,${x}`);
    for (const by of [0, 1300]) {
      const report = receive({
        before: start,
        after: slide(1500 + by, 2800 + by),
        order: { ...pair.order, by: [0, by] },
      });
      expect(report.findings).toEqual([]);
      for (const id of ["inner", "back"]) {
        const row = report.storeys[0]!.moves.find((r) => r.id === id)!;
        expect(Object.values(row.moved_mm)).toEqual(Array(7).fill([0, 0 - by]));
      }
    }
  });

  it("keeps the measured sides of a shared cut when the first of three doors slides (RM9.948)", () => {
    const before = pair.before
      .replace("(4000,1500)", "(4000,700)")
      .replace(
        "    door id=back at (4000,4500)",
        "    door id=middle at (4000,1900) width 900 wall divider\n    door id=back at (4000,2800)",
      );
    const report = receive({
      before,
      after: before.replace("(4000,700)", "(4000,4500)"),
      order: { level: 1, doors: ["inner"], by: [0, 3800] },
    });
    expect(report.verdict).toBe("undetermined");
    expect(brief(report)).toEqual([
      "open opening edge door:middle",
      "open opening edge door:back",
      "open opening edge door:middle",
      "open opening edge door:back",
    ]);
    const ground = report.storeys.find((s) => s.level === 1)!;
    expect(ground.files.every((f) => f.sameAsOwnExport)).toBe(true);
    const move = (id: string) => ground.moves.find((m) => m.id === id)!.moved_mm;
    expect(Object.values(move("inner"))).toEqual(Array(7).fill([0, -3800]));
    expect(move("middle")).toMatchObject({ edgeStart: [0, 0], edgeEnd: null, leafTip: [0, 0] });
    expect(move("back")).toMatchObject({ edgeStart: null, edgeEnd: [0, 0], arcCentre: [0, 0] });
  });

  it("matches duplicate leaf outlines at the delivery's precision in metres (RM9.948)", () => {
    const duplicate = (delta: number) => (dxf: string) =>
      resized(
        editEntities(loose(dxf, NEW_AT, { leaf: [0, 0] }, { keep: true }), (r) =>
          r.type === "LINE" && groupOf(r, 5) === "F001"
            ? { ...r, pairs: r.pairs.map(([k, v]) => [k, k === 10 || k === 11 ? String(Number(v) + delta) : v]) }
            : r,
        ),
        1 / 1000,
        6,
      );
    for (const delta of [0.1, -0.2, 0.2]) {
      const close = receive(MAIN, duplicate(delta));
      expect(close.storeys[0]!.tolerance_mm.after!.point).toBe(0.2);
      expect(close.verdict, String(delta)).toBe("undetermined");
      expect(brief(close)).toEqual(["open more than one door:inside"]);
      expect(close.storeys[0]!.moves[0]!.moved_mm.leafTip).toBeNull();
    }
    for (const delta of [-0.3, 0.4]) {
      const apart = receive(MAIN, duplicate(delta));
      expect(apart.verdict, String(delta)).toBe("failed");
      expect(brief(apart)).toContain("fail left behind door layer");
    }
  });

  it("does not pick either outline at a shared hinge (RM9.948)", () => {
    const report = receive(sharedHinge);
    expect(report.verdict).toBe("undetermined");
    expect(brief(report)).toContain("open more than one door:inner");
    expect(brief(report)).toContain("open more than one door:back");
    expect(report.storeys[0]!.moves.find((r) => r.id === "inner")!.moved_mm.leafTip).toBeNull();
  });

  it("cannot use a single line as two coincident leaves (RM9.948)", () => {
    const single = (dxf: string) => {
      const bare = editEntities(dxf, (r) => (r.type === "INSERT" && groupOf(r, 10) === "4000" ? null : r));
      return appended(bare, [
        ...line("FF10", "A-DOOR", [4000, -1950], [3100, -1950]),
        ...arcOn("A-DOOR", [4000, -1950]),
        ...arcOn("A-DOOR", [4000, -1950], 90, 180, 900, "FF51"),
      ]);
    };
    const report = receive(sharedHinge, single);
    expect(report.verdict).toBe("undetermined");
    for (const id of ["inner", "back"]) {
      const row = report.storeys[0]!.moves.find((r) => r.id === id)!;
      expect(row.after_mm.leafHinge).toBeUndefined();
      expect(row.after_mm.leafTip).toBeUndefined();
      expect(row.moved_mm.arcCentre).toEqual([0, 0]);
    }
  });

  it("leaves a shared cut without a drawn dividing jamb undetermined (RM9.948)", () => {
    const report = receive({ before: adjoining, after: adjoining, order: { ...pair.order, by: [0, 0] } });
    expect(report.verdict).toBe("undetermined");
    expect(report.findings.every((f) => f.what === "opening edge")).toBe(true);
    const row = report.storeys[0]!.moves.find((r) => r.id === "inner")!;
    expect(row.moved_mm).toMatchObject({ edgeStart: [0, 0], edgeEnd: null, arcCentre: [0, 0], leafTip: [0, 0] });
  });

  it("does not judge an old fitted arc past the stated precision on a spare layer (RM9.948)", () => {
    for (const scale of [1, 2]) {
      const report = receive(
        MAIN,
        (dxf) => resized(appended(dxf, polylineOn("TEMP", swingPoints(OLD_HINGE, 16))), 1 / (scale * 1000), 6),
        { scale },
      );
      expect(report.verdict).toBe(scale === 1 ? "failed" : "undetermined");
      expect(report.findings).toHaveLength(1);
      expect(report.findings[0]).toMatchObject({
        what: scale === 1 ? "left behind" : "cannot read",
        entity: "LWPOLYLINE FF51 on TEMP",
      });
    }
  });

  it("distinguishes a trimmed old swing from an arc on the other side of its circle (RM9.948)", () => {
    for (const [from, to] of [
      [0, 90],
      [90, 180],
      [270, 360],
    ] as const) {
      const report = receive(MAIN, (dxf) => appended(dxf, arcOn("TEMP", OLD_HINGE, from, to)), { both: true });
      expect(report.findings).toEqual([]);
    }
    expect(brief(receive(MAIN, (dxf) => appended(dxf, arcOn("TEMP", OLD_HINGE, 250, 300))))).toEqual([
      "fail left behind door:inside",
    ]);
  });

  it("checks the clockwise old swing of a right-hung door (RM9.948)", () => {
    const right = (text: string) => text.replace("swing into bedroom", "hinge right swing into bedroom");
    const c = { ...MAIN, before: right(MAIN.before), after: right(MAIN.after) };
    // The old hinge is at the lower jamb. The sweep from west to north overlaps 90 to 120 degrees.
    const extra = (from: number) => (dxf: string) => appended(dxf, arcOn("TEMP", [4500, -4450], from, from + 60));
    expect(brief(receive(c, extra(60)))).toEqual(["fail left behind door:inside"]);
    expect(receive(c, extra(180)).findings).toEqual([]);
  });

  it("uses the actual wall curve on both sides of a near miss (RM9.948)", () => {
    const wall = (x: number, from: number) => (dxf: string) =>
      appended(dxf, arcOn("A-WALL-INTR", [x, -4000], from, from + 180, 10000));
    // The right face is x=5050. At either jamb the first arc is still east of it.
    expect(receive(MAIN, wall(-4939, -90)).findings).toEqual([]);
    // The second arc reaches x=5049 between the vertices of the old approximation.
    expect(brief(receive(MAIN, wall(15049, 93)))).toEqual(["fail opening closed door:inside"]);
    expect(receive(MAIN, wall(15051, 93)).findings).toEqual([]);
  });

  it("explains which whole circles were left out of the result (RM9.948)", () => {
    const circle = (layer: string) => (dxf: string) =>
      appended(dxf, ["0", "CIRCLE", "5", "FF60", "8", layer, "10", "4500", "20", "-3550", "40", "900"]);
    const report = receive(MAIN, circle("TEMP"));
    expect(report.findings).toEqual([]);
    expect(report.not_read).toContain("whole circles outside door, window and wall families");
    for (const layer of ["A-DOOR", "A-WALL-INTR", "A-GLAZ"]) {
      expect(brief(receive(MAIN, circle(layer)))).toEqual(["open cannot read DXF"]);
    }
  });

  it("names an entity whose coordinate is no finite number and compares the rest (RM9.998)", () => {
    const report = (c: Parameters<typeof receive>[1]) => receive(MAIN, c);
    for (const bad of ["nan", "NaN", "1e999", "x"]) {
      const broken = ["A-DOOR", "A-WALL-INTR", "TEMP"].flatMap((layer, i) =>
        line(`FF1${i}`, layer, [7777, 0], [100, 0]).map((v) => (v === "7777" ? bad : v)),
      );
      const got = report((dxf) => appended(dxf, broken));
      expect(got.verdict, bad).toBe("undetermined");
      expect(
        got.findings.map((f) => f.detail),
        bad,
      ).toEqual(["A-DOOR", "A-WALL-INTR", "TEMP"].map((l, i) => `LINE FF1${i} on ${l}: ${NOT_FINITE}`));
      // Every part is still measured where the same file without those lines has it.
      expect(got.storeys[0]!.moves, bad).toEqual(receive().storeys[0]!.moves);
    }
    // A mistake elsewhere in the file is still found.
    const both = report((now, was) =>
      appended(FAULTS["only the old swing arc"]!(now, was), line("FF10", "TEMP", [Number.NaN, 0], [1, 0])),
    );
    expect(brief(both)).toContain("open cannot read DXF");
    expect(both.findings.find((f) => f.what === "arc")?.off_mm).toEqual([-500, 0]);
  });

  it("names a number that is finite in the file and not in millimetres (RM9.998)", () => {
    const got = receive(MAIN, (dxf) => appended(resized(dxf, 1 / 1000, 6), line("FF10", "A-DOOR", [1e306, 0], [1, 0])));
    expect(got.findings.map((f) => f.detail)).toEqual([`LINE FF10 on A-DOOR: ${NOT_FINITE}`]);
  });

  it("does not take a dimension with no finite span as proof of the scale (RM9.998)", () => {
    const dimension = ["0", "DIMENSION", "5", "FF20", "8", "TEMP", "70", "1", "1", "9000"];
    const at = ["13", "x", "23", "0", "14", "9000", "24", "0"];
    const mine = draw(appended(after!.dxf, [...dimension, ...at]));
    expect(mine.problems).toEqual([`DIMENSION FF20: ${NOT_FINITE}`]);
    expect(mine.dimensions).toEqual(draw(after!.dxf).dimensions);
  });

  it("uses the same reader batch for the corresponding bad deliveries (RM9.948)", () => {
    const disputed = "the same block on another layer";
    probe.mockImplementation((_python, _args, { input }) => {
      const files: Record<string, string> = JSON.parse(input);
      const probes = Object.fromEntries(Object.entries(files).map(([name, dxf]) => [name, { drawn: draw(dxf) }]));
      // A disagreement in the batch must reach the individual verdict after the files are renamed.
      if (probes[disputed]) probes[disputed].drawn.insunits = 6;
      return { status: 0, stdout: JSON.stringify({ version: "probe", probes }) };
    });
    const python = "probe-dxf-reader";
    expect(readersDiffer(python).differ).toEqual([disputed]);
    expect(badProblem(BAD[disputed]!, secondReader(python))).toContain("readers disagree");
    for (const name of ["only the old swing arc", "only the old leaf"]) {
      expect(badProblem(BAD[name]!, secondReader(python))).toBeNull();
    }
    expect(probe).toHaveBeenCalledTimes(1);
    const other = {
      ...BAD["only the old leaf"]!,
      alter: (dxf: string) => appended(dxf, line("FF70", "TEMP", [0, 0], [2, 3])),
    };
    expect(badProblem(other, secondReader(python))).toContain("moved together");
    expect(probe).toHaveBeenCalledTimes(2);
  }, 30_000);

  it("covers every planted fault", () => {
    expect(Object.keys(FAULTS)).toHaveLength(4);
  });

  it.each(Object.keys(BAD))("refuses %s", (name) => {
    expect(badProblem(BAD[name]!)).toBeNull();
  });

  it("names the old opening when the door has moved and the wall has not, in a wall at any angle", () => {
    for (const name of ["a wall across the page", "a wall at 45 degrees", "a door slid along a wall that stays"]) {
      const c = CASES[name]!;
      const edges = receive(c, (_now, was) => was).findings.filter((f) => f.what === "opening edge");
      expect(edges, name).toHaveLength(2);
      for (const f of edges) {
        expect(f.off_mm![0], name).toBeCloseTo(0 - c.order.by[0], 2);
        expect(f.off_mm![1], name).toBeCloseTo(c.order.by[1], 2);
      }
    }
  });

  it("says how closely each file fixes a point, and measures none past a millimetre", () => {
    expect(receive().storeys[0]!.tolerance_mm).toEqual({
      before: { point: 0.0002, cut_arc: 0.001 },
      after: { point: 0.0002, cut_arc: 0.001 },
    });
    const metres = receive(MAIN, (dxf) => resized(dxf, 1 / 1000, 6));
    expect(metres.verdict).toBe("moved together");
    expect(metres.storeys[0]!.tolerance_mm.after).toEqual({ point: 0.2, cut_arc: 1 });
    const coarse = receive(MAIN, BAD["a sheet at 1:100 in metres"]!.alter, { scale: 100 });
    expect(coarse.findings).toHaveLength(1);
    expect(coarse.findings[0]!.detail).toContain("only known to 20 mm");
    // At 1:2 in metres a point is good to 0.4 mm and the centre of a cut arc only to 2: the arc is not judged.
    const half = receive(MAIN, (dxf) => resized(cut(dxf, 16), 1 / 2000, 6), { scale: 2 });
    expect(half.verdict).toBe("undetermined");
    expect(half.findings[0]!.detail).toContain("known only to 2 mm");
    expect(receive(MAIN, (dxf) => resized(dxf, 1 / 2000, 6), { scale: 2 }).verdict).toBe("moved together");
  });

  it("takes what a block holds on layer 0 for the insert's layer", () => {
    expect(onLayerZero(after!.dxf)).not.toBe(after!.dxf);
    expect(receive(MAIN, onLayerZero).findings).toEqual([]);
    // The insert on another layer is still on another layer.
    const both = receive(MAIN, (dxf) => FAULTS["the same block on another layer"]!(onLayerZero(dxf), dxf));
    expect(brief(both)).toEqual(Array(2).fill("fail another layer door:inside"));
  });

  it("keeps an exit code for a check that did not run", () => {
    const folder = mkdtempSync(join(tmpdir(), "door-move-"));
    try {
      send(folder);
      const run = (...args: string[]) =>
        spawnSync(process.execPath, ["--import", "tsx", "scripts/dxf-receiver/door-move.ts", ...args], {
          encoding: "utf8",
          env: { ...process.env, ARCHLANG_DXF_PYTHON: join(folder, "no-python-here") },
        });
      const without = run("--receive", folder);
      expect(without.status).toBe(EXIT["check did not run"]);
      expect(without.stdout).toBe("");
      expect(without.stderr).toContain("says nothing about the files");
      expect(without.stderr).toContain("ARCHLANG_DXF_PYTHON");
      expect(run().status).toBe(EXIT.usage);
      expect(new Set(Object.values(EXIT)).size).toBe(Object.keys(EXIT).length);
    } finally {
      rmSync(folder, { recursive: true, force: true });
    }
  }, 60_000);

  it("finds what is left behind beside a door that is right", () => {
    const old: Point = [-500, 0];
    const extra =
      (shift: { leaf?: Point; arc?: Point }, layer?: string): Alter =>
      (dxf) =>
        loose(dxf, NEW_AT, shift, { keep: true, ...(layer ? { layer } : {}) });
    expect(brief(receive(MAIN, extra({ arc: old })))).toEqual(["fail left behind door layer"]);
    expect(brief(receive(MAIN, extra({ leaf: old })))).toEqual(Array(4).fill("fail left behind door layer"));
    // Parked on a layer that is no door layer: one line of the leaf runs from the old hinge to the old tip.
    expect(brief(receive(MAIN, extra({ leaf: old, arc: old }, "TEMP")))).toEqual(
      Array(2).fill("fail left behind door:inside"),
    );
    // One face of the old partition, and an old opening edge.
    for (const [a, b] of [
      [
        [4450, -200],
        [4450, -3550],
      ],
      [
        [4450, -3550],
        [4550, -3550],
      ],
    ] as [Point, Point][]) {
      const report = receive(MAIN, (dxf) => appended(dxf, line("FF10", "A-WALL-INTR", a, b)));
      expect(brief(report)).toEqual(["fail left behind door:inside"]);
      expect(report.findings[0]).toMatchObject({ entity: "LINE FF10 on A-WALL-INTR", measured: [a, b] });
    }
  });

  it("finds an opening, a fixed door or a window that did not do as ordered", () => {
    const shifted =
      (at: string, by: number): Alter =>
      (dxf) =>
        editEntities(dxf, (r) =>
          r.type === "INSERT" && groupOf(r, 10) === at
            ? { ...r, pairs: r.pairs.map(([c, v]) => [c, c === 20 ? String(Number(v) + by) : v]) }
            : r,
        );
    // The door 60 mm along its wall: the wall's opening is right, the leaf and the arc are not in it.
    const off = receive(MAIN, shifted("5000", 60));
    expect(brief(off)).toEqual(["fail leaf door:inside", "fail arc door:inside"]);
    expect(off.findings.map((f) => f.off_mm)).toEqual([
      [0, 60],
      [0, 60],
    ]);
    expect(brief(receive(MAIN, shifted("9000", -5)))).toEqual(["fail leaf door:entry", "fail arc door:entry"]);
    const east = receive(MAIN, shifted("11900", 10));
    expect(new Set(brief(east))).toEqual(new Set(["fail window window:east", "fail window window layer"]));
    // Turned about: it opens into the other room, from the other end.
    const turned = receive(MAIN, (dxf) => dxf.replace("10\n5000\n20\n-4000\n50\n270", "10\n5000\n20\n-4000\n50\n90"));
    expect(turned.verdict).toBe("failed");
    expect(
      brief(turned)
        .filter((w) => /leaf|arc/.test(w))
        .slice(0, 2),
    ).toEqual(["fail leaf door:inside", "fail arc door:inside"]);
  });

  it.each(Object.keys(CASES))("holds for %s", (name) => {
    const c = CASES[name]!;
    const clean = receive(c);
    expect(clean.findings).toEqual([]);
    expect(clean.verdict).toBe("moved together");
    const sheet = stated(c.after).find((s) => s.level === c.order.level)!;
    const fact = sheet.openings.find((o) => o.id === c.order.doors[0])!;
    const back: Point = [0 - c.order.by[0], c.order.by[1]];
    const alters: Record<string, Alter> = {
      arc: (dxf) => loose(dxf, fact.at, { leaf: [0, 0], arc: back }),
      leaf: (dxf) => loose(dxf, fact.at, { leaf: back, arc: [0, 0] }),
      whole: (_dxf, was) => was,
      "another layer": (dxf) =>
        editEntities(dxf, (r) =>
          r.type === "INSERT" && Number(groupOf(r, 10)) === fact.at[0] && Number(groupOf(r, 20)) === fact.at[1]
            ? { ...r, pairs: r.pairs.map(([code, value]) => [code, code === 8 ? "TEMP" : value]) }
            : r,
        ),
    };
    // Redrawn loose where it belongs, it passes: the faults below are found for their shift alone.
    expect(receive(c, (dxf) => loose(dxf, fact.at, { leaf: [0, 0], arc: [0, 0] })).findings).toEqual([]);
    for (const [what, alter] of Object.entries(alters)) {
      const report = receive(c, alter);
      expect(report.verdict, what).toBe("failed");
      const wanted = what === "whole" ? ["leaf", "arc"] : [what];
      for (const w of wanted) expect(brief(report), what).toContain(`fail ${w} door:${fact.id}`);
      expect(report.findings.some((f) => f.what === "record")).toBe(false);
    }
  });

  it("reads all four hangings against the source", () => {
    for (const hinge of ["left", "right"]) {
      for (const into of ["bedroom", "living"]) {
        const say = (text: string) => text.replace("swing into bedroom", `hinge ${hinge} swing into ${into}`);
        const c = { ...MAIN, before: say(source), after: say(moved(source)) };
        const report = receive(c);
        expect(report.findings).toEqual([]);
        // Left is the upper end of the partition, and the bedroom is to the west.
        const y = hinge === "left" ? -3550 : -4450;
        const x = into === "bedroom" ? 4100 : 5900;
        expect(report.storeys[0]!.moves[0]!.after_mm).toMatchObject({ leafHinge: [5000, y], leafTip: [x, y] });
        // Hung the other way in the file than in the source.
        const wrong = receive(c, () => after!.dxf);
        if (hinge === "left" && into === "bedroom") expect(wrong.verdict).toBe("moved together");
        else expect(brief(wrong)).toEqual(expect.arrayContaining(["fail leaf door:inside", "fail arc door:inside"]));
      }
    }
  });

  it.each([
    ["metres", 1 / 1000, 6, 1],
    ["centimetres", 1 / 10, 5, 1],
    ["inches", 1 / 25.4, 1, 1],
    ["a sheet at 1:100 in millimetres", 1 / 100, 4, 100],
    ["a sheet at 1:50 in centimetres", 1 / 500, 5, 50],
  ])("restores model millimetres from %s before measuring", (_name, by, insunits, scale) => {
    const good = receive(MAIN, (dxf) => resized(dxf, by, insunits), { scale });
    expect(good.findings).toEqual([]);
    expect(good.verdict).toBe("moved together");
    const [x, y] = good.storeys[0]!.moves[0]!.moved_mm.arcCentre!;
    expect(Math.abs(x - 500)).toBeLessThan(0.5);
    expect(Math.abs(y)).toBeLessThan(0.5);
    for (const fault of Object.values(FAULTS)) {
      const bad = receive(MAIN, (now, was) => resized(fault(now, was), by, insunits), { scale });
      expect(bad.verdict).toBe("failed");
      const off = bad.findings.find((f) => f.what === "arc" || f.what === "leaf")?.off_mm;
      if (off) expect(Math.abs(off[0] + 500)).toBeLessThan(0.5);
    }
  });

  it("reads an arc cut into straight pieces, and records how far from the arc they can be", () => {
    for (const pieces of [2, 5, 16, 64]) {
      const report = receive(MAIN, (dxf) => cut(dxf, pieces));
      expect(report.findings).toEqual([]);
      const { arc, after_mm } = report.storeys[0]!.moves[0]!;
      expect(arc.after).toMatchObject({ form: "straight pieces", pieces });
      // By hand: a chord over the angle a lies inside the circle by r (1 - cos(a / 2)) at its middle.
      const sagitta = 900 * (1 - Math.cos(Math.PI / 2 / pieces / 2));
      expect(arc.after!.error_mm).toBeGreaterThanOrEqual(sagitta);
      expect(arc.after!.error_mm).toBeLessThan(sagitta + 0.002);
      expect(after_mm.arcOpen).toEqual([4100, -3550]);
    }
    const old = receive(MAIN, (dxf) => cut(dxf, 16, -500));
    expect(brief(old)).toEqual(["fail arc door:inside"]);
    expect(Math.abs(old.findings[0]!.off_mm![0] + 500)).toBeLessThan(0.01);
    // Points that are on no circle, that turn back, or that are too few to give one.
    const where = { type: "LWPOLYLINE", handle: "1", layers: ["A-DOOR"], blocks: [] };
    const on = (deg: number): Point => [900 * Math.cos((deg * Math.PI) / 180), 900 * Math.sin((deg * Math.PI) / 180)];
    expect(asArc({ ...where, points: [0, 30, 60, 90].map(on) }, 0.001)).toMatchObject({ pieces: 3 });
    expect(asArc({ ...where, points: [on(0), on(30), [500, 800], on(90)] }, 0.001)).toBeNull();
    expect(asArc({ ...where, points: [0, 60, 30, 90].map(on) }, 0.001)).toBeNull();
    expect(asArc({ ...where, points: [0, 90].map(on) }, 0.001)).toBeNull();
    expect(
      asArc(
        {
          ...where,
          points: [
            [0, 0],
            [100, 0],
            [200, 0],
          ],
        },
        0.001,
      ),
    ).toBeNull();
  });

  it("returns undetermined when the file does not settle the question", () => {
    const open = (report: ReturnType<typeof receive>, whats: string[]) => {
      expect(report.verdict).toBe("undetermined");
      expect(report.findings.map((f) => f.what)).toEqual(whats);
      return report.findings[0]!.detail;
    };
    // Two arcs, or two whole doors, that both fit.
    open(
      receive(MAIN, (dxf) => loose(dxf, NEW_AT, { arc: [0, 0] }, { keep: true })),
      ["more than one"],
    );
    open(
      receive(MAIN, (dxf) => loose(dxf, NEW_AT, { arc: [0, 0] }, { keep: true, layer: "TEMP" })),
      ["more than one"],
    );
    const twice = (dxf: string) => {
      const at = dxf.indexOf("0\nINSERT\n");
      return dxf.slice(0, at) + dxf.slice(at, dxf.indexOf("\n0\n", at) + 1) + dxf.slice(at);
    };
    expect(open(receive(MAIN, twice), ["more than one", "more than one"])).toContain("does not say which");
    // The unit or the scale: absent, unknown, unconfirmed or contradicted.
    const noUnit = (dxf: string) => dxf.replace("$INSUNITS\n70\n4\n", "$INSUNITS\n70\n0\n");
    expect(open(receive(MAIN, noUnit), ["unit or scale"])).toContain("$INSUNITS is 0");
    expect(
      open(
        receive(MAIN, (dxf) => dxf, { scale: null }),
        ["unit or scale"],
      ),
    ).toContain("states no drawing scale");
    expect(
      open(
        receive(MAIN, (dxf) => resized(dxf, 1, 5)),
        ["unit or scale"],
      ),
    ).toContain("DIMENSION");
    expect(
      open(
        receive(MAIN, (dxf) => resized(dxf, 1 / 100, 4)),
        ["unit or scale"],
      ),
    ).toContain("scale of 1:1");
    expect(
      open(
        receive(MAIN, (dxf) => dxf, { scale: 100 }),
        ["unit or scale"],
      ),
    ).toContain("scale of 1:100");
    const bare = (dxf: string) => editEntities(dxf, (r) => (r.type === "DIMENSION" ? null : r));
    expect(open(receive(MAIN, bare), ["unit or scale"])).toContain("no dimension");
    // The arc is there as something this reader does not read: it is not called missing, and not assumed.
    const spline = (dxf: string) =>
      appended(loose(dxf, NEW_AT, { leaf: [0, 0] }), [
        "0",
        "ELLIPSE",
        "5",
        "FF20",
        "330",
        "1F",
        "100",
        "AcDbEntity",
        "8",
        "A-DOOR",
        "100",
        "AcDbEllipse",
        "10",
        "5000",
        "20",
        "-3550",
        "11",
        "900",
        "21",
        "0",
        "40",
        "1",
        "41",
        "3.14159",
        "42",
        "4.71239",
      ]);
    expect(open(receive(MAIN, spline), ["cannot read", "arc"])).toContain("ELLIPSE FF20 on A-DOOR");
    // With nothing unread there is no doubt: the arc is missing.
    expect(brief(receive(MAIN, (dxf) => loose(dxf, NEW_AT, { leaf: [0, 0] })))).toEqual(["fail arc door:inside"]);
    // A stretched or arrayed block, and one whose definition is gone.
    for (const [groups, why] of [
      ["41\n2\n", "stretched"],
      ["70\n3\n", "array"],
      ["230\n-1\n", "behind"],
    ] as const) {
      const report = receive(MAIN, (dxf) =>
        dxf.replace("10\n5000\n20\n-4000\n50\n270\n", `10\n5000\n20\n-4000\n${groups}50\n270\n`),
      );
      expect(report.verdict).not.toBe("moved together");
      expect(report.findings[0]!.detail).toContain(why);
    }
    // A second reader that took other facts, or could not open the file.
    const stub =
      (answer: (dxf: string) => { drawn?: ReturnType<typeof draw>; error?: string }): SecondReader =>
      (files) => ({
        version: "stub",
        probes: Object.fromEntries(Object.entries(files).map(([n, dxf]) => [n, answer(dxf)])),
      });
    expect(receive(MAIN, undefined, { second: stub((dxf) => ({ drawn: draw(dxf) })) }).verdict).toBe("moved together");
    open(
      receive(MAIN, undefined, { second: stub((dxf) => ({ drawn: { ...draw(dxf), insunits: 6 } })) }),
      Array(2).fill("readers disagree"),
    );
    open(receive(MAIN, undefined, { second: stub(() => ({ error: "no" })) }), Array(2).fill("readers disagree"));
  });

  it("reads a door through nested, mirrored and off-centre blocks", () => {
    // The door's insert wrapped in a block with its base point elsewhere, mirrored twice on the way.
    const wrap = (dxf: string) => {
      const name = groupOfInsert(dxf);
      const outer = [
        "0",
        "BLOCK",
        "5",
        "FF30",
        "330",
        "1F",
        "100",
        "AcDbEntity",
        "8",
        "A-DOOR",
        "100",
        "AcDbBlockBegin",
        "2",
        "WRAP",
        "70",
        "0",
        "10",
        "70",
        "20",
        "30",
        "30",
        "0",
        "3",
        "WRAP",
        "1",
        "",
      ];
      // Inside: mirrored in x. Outside: mirrored in x again, so the door is as it was.
      const inner = [
        "0",
        "INSERT",
        "5",
        "FF31",
        "330",
        "1F",
        "100",
        "AcDbEntity",
        "8",
        "A-DOOR",
        "100",
        "AcDbBlockReference",
        "2",
        name,
        "10",
        "70",
        "20",
        "30",
        "41",
        "-1",
      ];
      const close = [
        "0",
        "ENDBLK",
        "5",
        "FF32",
        "330",
        "1F",
        "100",
        "AcDbEntity",
        "8",
        "A-DOOR",
        "100",
        "AcDbBlockEnd",
      ];
      const end = dxf.indexOf("\n0\nENDSEC\n", dxf.indexOf("\n2\nBLOCKS\n"));
      const withBlock = `${dxf.slice(0, end)}\n${[...outer, ...inner, ...close].join("\n")}${dxf.slice(end)}`;
      return withBlock.replace(
        `${name}\n10\n5000\n20\n-4000\n50\n270\n`,
        "WRAP\n10\n5000\n20\n-4000\n41\n-1\n50\n270\n",
      );
    };
    const groupOfInsert = (dxf: string) => {
      let found = "";
      editEntities(dxf, (r) => {
        if (r.type === "INSERT" && groupOf(r, 10) === "5000") found = groupOf(r, 2)!;
        return r;
      });
      return found;
    };
    const wrapped = wrap(after!.dxf);
    expect(draw(wrapped).arcs.some((a) => a.blocks[0] === "WRAP" && a.blocks.length === 2)).toBe(true);
    expect(receive(MAIN, wrap).findings).toEqual([]);
    // Mirrored once only, the leaf hangs at the other end.
    const once = receive(MAIN, (dxf) => wrap(dxf).replace("-4000\n41\n-1\n50", "-4000\n41\n1\n50"));
    expect(once.verdict).toBe("failed");
    // Blocks that hold themselves end, and say so.
    const loop = after!.dxf.replace(
      "0\nENDBLK\n5\n3A",
      "0\nINSERT\n5\nFF40\n8\nA-DOOR\n2\nDOOR-HINGED-900\n10\n0\n20\n0\n0\nINSERT\n5\nFF41\n8\nA-DOOR\n2\nDOOR-HINGED-900\n10\n0\n20\n0\n0\nENDBLK\n5\n3A",
    );
    expect(loop).not.toBe(after!.dxf);
    expect(draw(loop).problems.some((p) => p.includes("nested too deep"))).toBe(true);
  });

  it("holds the two sources to the order, and the files to the record", () => {
    expect(changeAsOrdered(ORDER, [before!], [after!])).toEqual([]);
    expect(changeAsOrdered({ ...ORDER, by: [400, 0] }, [before!], [after!])).toEqual([
      "door inside changed from 4500,-4000 width 900 left in to 5000,-4000 width 900 left in, not as ordered",
    ]);
    expect(changeAsOrdered({ ...ORDER, doors: ["nobody"] }, [before!], [after!])).toHaveLength(2);
    expect(changeAsOrdered(null, [before!], [after!])).toHaveLength(1);
    // Right in the source, and delivered from it: still not what was ordered.
    const strayed = moved(source).replace("2900 from end", "3000 from end");
    const report = receive({ ...MAIN, after: strayed });
    expect(report.verdict).toBe("failed");
    expect(brief(report)).toContain("fail not as ordered record.json");
    expect(brief(report)).toContain("fail moved otherwise door:entry");

    const folder = mkdtempSync(join(tmpdir(), "door-move-"));
    try {
      const whats = () => check(folder).findings.map((f) => `${f.severity} ${f.file}: ${f.what}`);
      send(folder);
      writeFileSync(join(folder, "after.dxf"), after!.dxf.replaceAll("\n", "\r\n"));
      expect(whats()).toEqual(["fail after.dxf: record"]);
      writeFileSync(join(folder, "after.dxf"), after!.dxf.slice(0, after!.dxf.length >> 1));
      expect(check(folder).verdict).toBe("failed");
      expect(whats()).toContain("open after.dxf: cannot read");
      rmSync(join(folder, "after.dxf"));
      expect(whats()).toEqual(["open after.dxf: file missing"]);
      send(folder);
      writeFileSync(join(folder, "record.json"), "{oops");
      expect(whats()).toContain("open record.json: record");
      send(folder);
      const sliding = moved(source).replace("id=entry on", "id=entry sliding on");
      writeFileSync(join(folder, "after.arch"), sliding);
      expect(whats()).toContain("open after.arch: cannot read");
      expect(check(folder).storeys).toEqual([]);
    } finally {
      rmSync(folder, { recursive: true, force: true });
    }
  });

  // CI's test shards have no ezdxf. Its builds job does, and check:dxf there runs this same comparison.
  const python = process.env.ARCHLANG_DXF_PYTHON ?? (process.platform === "win32" ? "python" : "python3");
  const hasReader = spawnSync(python, ["-I", "-c", "import ezdxf"]).status === 0;
  it.skipIf(!hasReader && !process.env.ARCHLANG_DXF_PYTHON)(
    "takes the same lines and arcs as ezdxf from every drawing above",
    () => {
      const { compared, differ } = readersDiffer(python);
      expect(differ).toEqual([]);
      expect(compared).toBeGreaterThan(40);
      expect(receive(MAIN, FAULTS["only the old swing arc"], { second: secondReader(python) }).verdict).toBe("failed");
    },
    120_000,
  );

  it("says on its page what is read, what is not, and how to run it", () => {
    const page = readFileSync("scripts/dxf-receiver/DOOR-MOVE.md", "utf8").replace(/\s+/g, " ");
    for (const mode of ["--send", "--receive"]) {
      expect(page).toContain(`node --import tsx scripts/dxf-receiver/door-move.ts ${mode} handoff`);
    }
    for (const text of [...Object.keys(FAULTS), ...NOT_READ]) expect(page.toLowerCase()).toContain(text.toLowerCase());
  });
});
