/** one door 100 mm wider, read back from files: the clean handoff; each planted fault; the change explained; the page. */

import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe as suite, expect, it } from "vitest";
import {
  CHANGE,
  check,
  entityDiff,
  explainChange,
  FAULTS,
  issue,
  LIMITS,
  readTags,
  receive,
  revise,
  send,
  source,
  TOLERANCE_MM,
} from "../scripts/dxf-receiver/door-change.js";
import { compile, lint } from "../src/index.js";

const before = issue(source);
const after = issue(revise(source));
const [ground, first] = after.sheets;
const whats = (dxf: string, sheet = ground!, sender = sheet) => receive(sheet, sender, dxf).findings.map((f) => f.what);

suite("a door made 100 mm wider, handed over as DXF (RM9.218)", () => {
  it("draws a plan with no error and no warning, before and after", () => {
    for (const text of [source, revise(source)]) {
      expect(compile(text).diagnostics).toEqual([]);
      expect(lint(text)).toEqual([]);
    }
  });

  it("rewrites the one door of the one storey, and refuses a statement it cannot single out", () => {
    const changed = revise(source);
    const lines = (text: string) => text.split("\n");
    const differing = lines(source).flatMap((line, i) => (line === lines(changed)[i] ? [] : [lines(changed)[i]]));
    expect(differing).toEqual(["    door id=inner at (4000,1500) width 1000 wall divider"]);
    expect(() => revise(source, { ...CHANGE, id: "nobody" })).toThrow("not unique");
    expect(() => revise(source, { ...CHANGE, level: 3 })).toThrow("no level 3");
    expect(() => revise(changed)).toThrow("not unique");
  });

  it("finds every stated door and room in each storey's file, within the written precision", () => {
    for (const { sheets, files } of [before, after]) {
      for (const [i, sheet] of sheets.entries()) {
        const report = receive(sheet, sheet, files[i]!);
        expect(report.findings).toEqual([]);
        expect(report.units).toBe(4);
        for (const door of report.doors) expect(door.error).toBeLessThanOrEqual(TOLERANCE_MM);
        expect(report.loops.map((l) => l.measured_m2)).toEqual(report.loops.map((l) => l.expected_m2));
      }
    }
    const widths = (sheet: (typeof after.sheets)[number], dxf: string) =>
      Object.fromEntries(receive(sheet, sheet, dxf).doors.map((d) => [d.key.id, [d.swingRadius, d.wallGap]]));
    expect(widths(before.sheets[0]!, before.files[0]!)).toEqual({
      entry: [900, 900],
      inner: [900, 900],
      back: [900, 900],
    });
    expect(widths(ground!, after.files[0]!)).toEqual({ entry: [900, 900], inner: [1000, 1000], back: [900, 900] });
    // The other storey's door of the same id and width has not moved, and neither has its file.
    expect(widths(first!, after.files[1]!)).toEqual({ inner: [900, 900] });
    expect(after.files[1]).toBe(before.files[1]);
  });

  it("reads the names that are not ASCII, and the net figure beside each", () => {
    expect([...after.files[0]!].every((c) => c.charCodeAt(0) < 128)).toBe(true);
    const texts = readTags(after.files[0]!).texts.map(([, text]) => text);
    expect(texts).toEqual(expect.arrayContaining(["Café", "书房", "22.3 m²", "28.1 m²"]));
    expect(readTags(after.files[0]!).loops.map((l) => [l[1], l[2], l[5]])).toEqual([
      ["day", "Café", 24],
      ["study", "书房", 30],
    ]);
    // A right loop does not vouch for the printed figure: a wrong figure fails by itself.
    expect(whats(after.files[0]!.replace("28.1 m\\U+00B2", "30.0 m\\U+00B2"))).toEqual([
      "not the original",
      "text missing",
    ]);
  });

  it.each([
    ["widened the wrong one of two equal doors", ["door width", "door width"]],
    ["one room loop deleted", ["loop missing"]],
    ["units stated as centimetres", ["wrong units"]],
    ["the other storey's room of the same name", ["loop of another storey"]],
  ])("catches %s, and nothing else", (fault, expected) => {
    const planted = FAULTS[fault]!(after.files[0]!, after.files[1]!);
    expect(planted).not.toBe(after.files[0]);
    expect(whats(planted)).toEqual(["not the original", ...expected]);
  });

  it("covers every planted fault", () => {
    expect(Object.keys(FAULTS)).toHaveLength(4);
  });

  it("rejects a record written for the earlier source, another storey's file and a change on the wrong storey", () => {
    expect(receive(ground!, before.sheets[0]!, after.files[0]!).findings).toEqual([
      expect.objectContaining({ what: "stale record", subject: "sourceSha256, dxfSha256" }),
    ]);
    expect(whats(before.files[0]!)).toEqual(["not the original", "door width"]);
    expect(new Set(whats(after.files[1]!))).toEqual(
      new Set(["not the original", "door missing", "door unexpected", "loop of another storey"]),
    );
    const wrong = issue(revise(source, { ...CHANGE, level: 2 }));
    expect(whats(wrong.files[0]!)).toEqual(["not the original", "door width"]);
    expect(whats(wrong.files[1]!, first!)).toEqual(["not the original", "door width"]);
  });

  it("takes a copy with other line ends for a copy: the same objects, not the original", () => {
    const copy = after.files[0]!.replaceAll("\n", "\r\n");
    expect(readTags(copy)).toEqual(readTags(after.files[0]!));
    expect(whats(copy)).toEqual(["not the original"]);
  });

  it("explains every changed entity by the door, and fails on one it cannot explain", () => {
    const door = before.sheets[0]!.doors.find((d) => d.key.id === CHANGE.id)!;
    const change = explainChange(before.files[0]!, after.files[0]!, door, CHANGE.to);
    expect(change).toEqual({
      removed: 14,
      added: 14,
      classes: { door: 2, wallEnds: 12, wallHatch: 2, tag: 10, scheduleCell: 2 },
      unexplained: [],
      wallEndsMoved: true,
      frameUnchanged: true,
      ok: true,
    });
    // The same door widened, and a window moved as well: the window's entities have no explanation.
    const more = issue(revise(source).replace("window id=w_b at (6500,0)", "window id=w_b at (6600,0)"));
    const extra = explainChange(before.files[0]!, more.files[0]!, door, CHANGE.to);
    expect(extra.ok).toBe(false);
    expect(extra.unexplained.length).toBeGreaterThan(0);
    // A second door of the same wall widened too: its wall ends are not the target's.
    const both = issue(revise(revise(source), { ...CHANGE, id: "back" }));
    expect(explainChange(before.files[0]!, both.files[0]!, door, CHANGE.to)).toMatchObject({
      wallEndsMoved: false,
      ok: false,
    });
    // The outer shell is the same line for line: no changed entity is on its layer.
    const { removed, added } = entityDiff(before.files[0]!, after.files[0]!);
    expect(
      [...removed, ...added].filter((r) => r.pairs.some(([code, value]) => code === 8 && value === "A-WALL-EXTR")),
    ).toEqual([]);
  });

  it("checks a handoff folder from its files, and fails when one of them is swapped", () => {
    const folder = mkdtempSync(join(tmpdir(), "door-change-"));
    send(folder);
    const report = check(folder);
    expect(report.ok).toBe(true);
    expect(report.storeys.map((s) => [s.file, s.findings.length])).toEqual([
      ["before.L1.dxf", 0],
      ["before.L2.dxf", 0],
      ["after.L1.dxf", 0],
      ["after.L2.dxf", 0],
    ]);
    expect(report.comparison.untouched).toEqual([{ level: 2, byteIdentical: true }]);
    expect(report.limits.notMeasured).toEqual({
      autocad: null,
      odaFileConverter: null,
      otherCad: null,
      plottedSheet: null,
    });
    // The earlier file under the later name: the record and the source both say otherwise.
    writeFileSync(join(folder, "after.L1.dxf"), readFileSync(join(folder, "before.L1.dxf")));
    const swapped = check(folder);
    expect(swapped.ok).toBe(false);
    expect(swapped.storeys[2]!.findings.map((f) => f.what)).toEqual(["not the original", "door width"]);
    expect(swapped.comparison.ok).toBe(false);
  });

  // CI installs the pinned reader in the builds job, where check:dxf runs the same folder check.
  const python = process.env.ARCHLANG_DXF_PYTHON ?? (process.platform === "win32" ? "python" : "python3");
  const hasReader = spawnSync(python, ["-I", "-c", "import ezdxf"]).status === 0;
  it.skipIf(!hasReader && !process.env.ARCHLANG_DXF_PYTHON)(
    "agrees with ezdxf on every file, and records what ezdxf can save",
    () => {
      const folder = mkdtempSync(join(tmpdir(), "door-change-"));
      send(folder);
      const report = check(folder, python);
      expect(report.ok).toBe(true);
      expect(report.readers[1]).toMatch(/^ezdxf \d/);
      expect(report.capability).toMatchObject({
        "after.L1.dxf": {
          edits: { doors: "insert x +1", loops: "vertex x +1", texts: "text value" },
          writeBack: { bytes: "changed", reading: "preserved" },
        },
      });
    },
    60_000,
  );

  it("says on its page what was run, and leaves the CAD programs blank", () => {
    const page = readFileSync("scripts/dxf-receiver/DOOR-CHANGE.md", "utf8").replace(/\s+/g, " ");
    expect(page).toContain("node --import tsx scripts/dxf-receiver/door-change.ts --send handoff");
    expect(page).toContain("node --import tsx scripts/dxf-receiver/door-change.ts --receive handoff");
    expect(page).toContain("No CAD program was run");
    for (const fault of Object.keys(FAULTS)) expect(page.toLowerCase()).toContain(fault.toLowerCase());
    for (const line of LIMITS.redrawToRepeatTheChangeInCad) expect(page.toLowerCase()).toContain(line.toLowerCase());
  });
});
