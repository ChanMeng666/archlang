/** one door 100 mm wider, read back from files: the clean handoff; the sender's record; each planted fault; hinge and swing; damaged files; the change explained; what ezdxf can save; the page. */

import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe as suite, expect, it } from "vitest";
import {
  CHANGE,
  changeAsRecorded,
  check,
  editEntities,
  entityDiff,
  explainChange,
  FAULTS,
  handing,
  issue,
  LIMITS,
  readTags,
  receive,
  revise,
  type SecondReader,
  secondReader,
  send,
  source,
  TOLERANCE_MM,
} from "../scripts/dxf-receiver/door-change.js";
import { compile, lint } from "../src/index.js";

const before = issue(source);
const after = issue(revise(source));
const [ground, first] = after.sheets;
const whats = (dxf: string, sheet = ground!, sender = sheet) => receive(sheet, sender, dxf).findings.map((f) => f.what);
const door = before.sheets[0]!.doors.find((d) => d.key.id === CHANGE.id)!;

/** A fresh handoff folder, with one of its files rewritten. */
function handoff(file?: string, rewrite?: (text: string) => string): string {
  const folder = mkdtempSync(join(tmpdir(), "door-change-"));
  send(folder);
  if (file && rewrite) writeFileSync(join(folder, file), rewrite(readFileSync(join(folder, file), "utf8")));
  return folder;
}
const folderWhats = (report: ReturnType<typeof check>) => report.findings.map((f) => `${f.file}: ${f.what}`);
const storeyWhats = (report: ReturnType<typeof check>, file: string) =>
  report.storeys.find((s) => s.file === file)?.findings.map((f) => f.what);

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
        for (const d of report.doors) expect(d.error).toBeLessThanOrEqual(TOLERANCE_MM);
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

  it("accepts a position and a width that are not whole millimetres", () => {
    const odd = issue(
      source.replace("door id=back at (4000,4500) width 900", "door id=back at (4000,4500.25) width 900.4"),
    );
    const report = receive(odd.sheets[0]!, odd.sheets[0]!, odd.files[0]!);
    expect(report.findings).toEqual([]);
    expect(report.doors.find((d) => d.key.id === "back")).toMatchObject({ at: [4000, -4500.25], swingRadius: 900.4 });
  });

  it("reads the names that are not ASCII, and the net figure beside each", () => {
    expect([...after.files[0]!].every((c) => c.charCodeAt(0) < 128)).toBe(true);
    const texts = readTags(after.files[0]!).texts.map(([, text]) => text);
    expect(texts).toEqual(expect.arrayContaining(["Café", "书房", "22.3 m²", "28.1 m²"]));
    expect(readTags(after.files[0]!).loops.map((l) => [l.id, l.label, l.area_m2])).toEqual([
      ["day", "Café", 24],
      ["study", "书房", 30],
    ]);
    // A right loop does not vouch for the printed figure: a wrong figure fails by itself.
    expect(whats(after.files[0]!.replace("28.1 m\\U+00B2", "30.0 m\\U+00B2"))).toEqual([
      "not the original",
      "text missing",
    ]);
  });

  it("gives a loop on the wrong layer, or with another name, its own reason", () => {
    const moved = after.files[0]!.replace("A-AREA\n100\nAcDbPolyline", "A-ANNO\n100\nAcDbPolyline");
    expect(whats(moved)).toEqual(["not the original", "loop on another layer"]);
    const renamed = after.files[0]!.replace('["day","Caf\\u00e9"]', '["day","Bar"]');
    expect(whats(renamed)).toEqual(["not the original", "loop label"]);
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

  it("rejects another storey's file and a change made on the wrong storey", () => {
    expect(whats(before.files[0]!)).toEqual(["not the original", "door width"]);
    expect(new Set(whats(after.files[1]!))).toEqual(
      new Set(["not the original", "door missing", "door unexpected", "loop of another storey"]),
    );
    const wrong = issue(revise(source, { ...CHANGE, level: 2 }));
    expect(whats(wrong.files[0]!)).toEqual(["not the original", "door width"]);
    expect(whats(wrong.files[1]!, first!)).toEqual(["not the original", "door width"]);
  });

  it("refuses a record that is empty, written for the earlier source, or wrong about a door", () => {
    // An empty record once passed: the receiver compared its own sheet with itself.
    const empty = check(handoff("record.json", () => '{"before":[],"after":[]}'));
    expect(empty.ok).toBe(false);
    expect(empty.storeys.map((s) => s.findings.map((f) => `${f.what}: ${f.subject}`))).toEqual(
      Array.from({ length: 4 }, () => ["stale record: no record for this storey"]),
    );
    expect(folderWhats(empty)).toEqual(["record.json: change not as recorded"]);
    expect(receive(ground!, before.sheets[0]!, after.files[0]!).findings).toEqual([
      expect.objectContaining({
        what: "stale record",
        subject: "sourceSha256; dxfSha256; L1/door:entry; L1/door:inner; L1/door:back; L1/room:day; L1/room:study",
      }),
    ]);
    const wrong = check(
      handoff("record.json", (text) => {
        const record = JSON.parse(text);
        record.after[0].doors[1].at = [4000, -1600];
        record.after[0].doors[1].width = 950;
        record.after[0].doors[2].key.id = "bck";
        return JSON.stringify(record);
      }),
    );
    expect(wrong.ok).toBe(false);
    expect(wrong.storeys[2]!.findings).toEqual([
      expect.objectContaining({ what: "stale record", subject: "L1/door:inner; L1/door:back" }),
    ]);
    expect(wrong.storeys.filter((s) => s.findings.length)).toHaveLength(1);
  });

  it("reads the change from the record, and holds the two sources to it", () => {
    expect(changeAsRecorded(CHANGE, before.sheets, after.sheets)).toEqual([]);
    const other = check(
      handoff("record.json", (text) => JSON.stringify({ ...JSON.parse(text), change: { ...CHANGE, to: 1100 } })),
    );
    expect(other.ok).toBe(false);
    expect(other.findings).toEqual([
      expect.objectContaining({
        what: "change not as recorded",
        detail: "L1/door:inner goes from 900 to 1000, the record says 900 to 1100",
      }),
    ]);
    expect(changeAsRecorded({ ...CHANGE, id: "back" }, before.sheets, after.sheets)).toEqual([
      "L1/door:inner changed, and the record does not say so",
      "L1/door:back goes from 900 to 900, the record says 900 to 1000",
    ]);
    expect(changeAsRecorded(null, before.sheets, after.sheets)).toHaveLength(1);
  });

  it("puts the hinge and the open leaf where the source's hinge and swing put them, for all four", () => {
    for (const hinge of ["left", "right"] as const) {
      for (const swing of ["in", "out"] as const) {
        const clause = ` hinge ${hinge} swing ${swing}`;
        const text = revise(source)
          .replace("width 1000 wall divider", `width 1000 wall divider${clause}`)
          .replace("width 900 wall shell", `width 900 wall shell${clause}`);
        const { sheets, files } = issue(text);
        expect(sheets[0]!.doors.map((d) => [d.key.id, d.hinge, d.swing])).toEqual([
          ["entry", hinge, swing],
          ["inner", hinge, swing],
          ["back", "left", "in"],
        ]);
        const report = receive(sheets[0]!, sheets[0]!, files[0]!);
        expect(report.findings).toEqual([]);
        const inner = report.doors.find((d) => d.key.id === "inner")!;
        expect({ hinge: inner.hinge, openTip: inner.openTip }).toEqual(handing({ width: 1000, hinge, swing }));
      }
    }
  });

  it("reports a door re-hung along with the widening, though its INSERT is the same", () => {
    const rehung = issue(
      revise(source).replace("width 1000 wall divider", "width 1000 wall divider hinge right swing out"),
    );
    // The model-space INSERT does not differ: only the tag box does. The block's content is what changed.
    expect(entityDiff(after.files[0]!, rehung.files[0]!).added.map((r) => r.type)).not.toContain("INSERT");
    // 1. A file that hangs the door otherwise than its source says.
    expect(whats(rehung.files[0]!)).toEqual(["not the original", "door hinge or swing"]);
    // 2. A sender who re-hung it in the source too: every file matches its source, and the change is not the recorded one.
    const folder = handoff();
    writeFileSync(
      join(folder, "after.arch"),
      revise(source).replace("width 1000 wall divider", "width 1000 wall divider hinge right swing out"),
    );
    for (const [i, file] of rehung.files.entries()) writeFileSync(join(folder, `after.L${i + 1}.dxf`), file);
    const record = JSON.parse(readFileSync(join(folder, "record.json"), "utf8"));
    writeFileSync(join(folder, "record.json"), JSON.stringify({ ...record, after: rehung.sheets }));
    const report = check(folder);
    expect(report.storeys.map((s) => s.findings)).toEqual([[], [], [], []]);
    expect(report.ok).toBe(false);
    expect(report.findings.map((f) => f.what)).toEqual(["change not as recorded"]);
    expect(report.findings[0]!.detail).toContain("hinge left to right, swing in to out");
    expect(report.comparison).toMatchObject({ handingKept: false, ok: false });
    // 3. A block both files define must draw the same thing in both.
    const redrawn = after.files[0]!.replace("DOOR-HINGED-1000\n70\n0\n10\n0", "DOOR-HINGED-1000\n70\n0\n10\n5");
    expect(redrawn).not.toBe(after.files[0]);
    expect(explainChange(after.files[0]!, redrawn, door, CHANGE.to).redefinedBlocks).toEqual(["DOOR-HINGED-1000"]);
  });

  it("reports a door block that is scaled or mirrored by its INSERT", () => {
    const mirrored = editEntities(after.files[0]!, (r) =>
      r.type === "INSERT" && r.pairs.some(([code, value]) => code === 2 && value === "DOOR-HINGED-1000")
        ? { ...r, pairs: [...r.pairs, [41, "-1"]] }
        : r,
    );
    expect(whats(mirrored)).toEqual(["not the original", "door scaled"]);
  });

  it("takes a copy with other line ends for a copy: the same objects, not the original", () => {
    const copy = after.files[0]!.replaceAll("\n", "\r\n");
    expect(readTags(copy)).toEqual(readTags(after.files[0]!));
    expect(whats(copy)).toEqual(["not the original"]);
  });

  it("explains every changed entity by the door, and fails on one it cannot explain", () => {
    const change = explainChange(before.files[0]!, after.files[0]!, door, CHANGE.to);
    expect(change).toEqual({
      removed: 14,
      added: 14,
      classes: { door: 2, wallEnds: 12, wallHatch: 2, tag: 10, scheduleCell: 2 },
      unexplained: [],
      wallEndsMoved: true,
      redefinedBlocks: [],
      handingKept: true,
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
    // Two files that state no extents have not shown that the extents are the same.
    const bare = (dxf: string) => dxf.replace(/\$EXTMIN\n[\s\S]*?\$INSUNITS/, "$INSUNITS");
    expect(bare(before.files[0]!)).not.toContain("$EXTMIN");
    expect(explainChange(bare(before.files[0]!), bare(after.files[0]!), door, CHANGE.to)).toMatchObject({
      frameUnchanged: false,
      ok: false,
    });
  });

  it("checks a handoff folder from its files, and fails when one of them is swapped", () => {
    const folder = handoff();
    const report = check(folder);
    expect(report.ok).toBe(true);
    expect(report.change).toEqual(CHANGE);
    expect(report.findings).toEqual([]);
    expect(report.storeys.map((s) => [s.file, s.findings.length])).toEqual([
      ["before.L1.dxf", 0],
      ["before.L2.dxf", 0],
      ["after.L1.dxf", 0],
      ["after.L2.dxf", 0],
    ]);
    expect(report.comparison!.untouched).toEqual([{ level: 2, byteIdentical: true }]);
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
    expect(swapped.comparison!.ok).toBe(false);
  });

  it("turns a missing, cut or unreadable file into a finding, never a throw", () => {
    const gone = handoff();
    rmSync(join(gone, "after.L2.dxf"));
    const missing = check(gone);
    expect(missing.ok).toBe(false);
    expect(folderWhats(missing)).toEqual(["after.L2.dxf: file missing"]);

    const cut = check(handoff("after.L1.dxf", (text) => text.slice(0, Math.floor(text.length * 0.6))));
    expect(cut.ok).toBe(false);
    expect(storeyWhats(cut, "after.L1.dxf")).toEqual(expect.arrayContaining(["not the original", "cannot read"]));
    expect(cut.storeys[2]!.findings.find((f) => f.what === "cannot read")!.detail).toContain("cut short");

    const notJson = check(handoff("after.L1.dxf", (text) => text.replace('["study",', "[study,")));
    expect(storeyWhats(notJson, "after.L1.dxf")).toEqual([
      "not the original",
      "cannot read",
      "loop missing",
      "loop unexpected",
    ]);

    const curved = check(
      handoff("after.L1.dxf", (text) =>
        editEntities(text, (r) =>
          r.type === "LWPOLYLINE" && r.pairs.some(([code, value]) => code === 1000 && value.includes("study"))
            ? { ...r, pairs: r.pairs.flatMap((p) => (p[0] === 20 ? [p, [42, "0.5"] as [number, string]] : [p])) }
            : r,
        ),
      ),
    );
    expect(storeyWhats(curved, "after.L1.dxf")).toEqual(["not the original", "cannot read", "loop missing"]);
    expect(curved.storeys[2]!.findings[1]!.detail).toContain("curved edge");

    const turned = check(
      handoff("after.L1.dxf", (text) =>
        text.replace("DOOR-HINGED-1000\n10\n4000\n20\n-1500\n50\n270", "DOOR-HINGED-1000\n10\n4000\n20\n-1500\n50\n45"),
      ),
    );
    expect(storeyWhats(turned, "after.L1.dxf")).toEqual(expect.arrayContaining(["cannot read", "door width"]));

    expect(folderWhats(check(handoff("record.json", () => "{oops")))).toEqual([
      "record.json: cannot read",
      "record.json: change not as recorded",
    ]);
    const noCompile = check(handoff("after.arch", (text) => text.replace("units mm", "units furlongs")));
    expect(noCompile.ok).toBe(false);
    expect(folderWhats(noCompile)).toEqual(["after.arch: cannot read"]);
    expect(() => editEntities("0\nSECTION\n2\nHEADER\n0\nENDSEC\n0\nEOF\n", (r) => r)).toThrow(
      "no complete ENTITIES section",
    );
    expect(() =>
      editEntities(after.files[0]!.slice(0, after.files[0]!.indexOf("\nENTITIES\n") + 400), (r) => r),
    ).toThrow("no complete ENTITIES section");
  });

  it("fails when the second reader cannot save an edit, loses a fact on saving, or reads otherwise", () => {
    const stub =
      (alter: (probe: ReturnType<SecondReader>["probes"][string]) => void): SecondReader =>
      (files) => ({
        version: "stub",
        probes: Object.fromEntries(
          Object.entries(files).map(([name, dxf]) => {
            const probe = {
              reading: readTags(dxf),
              edits: { doors: "insert x +1", loops: "vertex x +1", texts: "text value" },
              writeBack: { bytes: "changed", reading: "preserved" },
            };
            if (name === "after.L1.dxf") alter(probe);
            return [name, probe];
          }),
        ),
      });
    const folder = handoff();
    expect(
      check(
        folder,
        stub(() => {}),
      ).ok,
    ).toBe(true);
    const cases: [(probe: ReturnType<SecondReader>["probes"][string]) => void, string][] = [
      [
        (p) => {
          p.edits!.doors = "failed";
        },
        "second reader cannot save",
      ],
      [
        (p) => {
          p.edits!.loops = "unchecked";
        },
        "second reader cannot save",
      ],
      [
        (p) => {
          p.writeBack!.reading = "changed";
        },
        "second reader cannot save",
      ],
      [
        (p) => {
          p.reading!.doors[0]!.wallGap = 1;
        },
        "readers disagree",
      ],
      [
        (p) => {
          p.error = "DXFStructureError";
          p.reading = undefined;
        },
        "readers disagree",
      ],
    ];
    for (const [alter, what] of cases) {
      const report = check(folder, stub(alter));
      expect(report.ok).toBe(false);
      expect(folderWhats(report)).toEqual([`after.L1.dxf: ${what}`]);
    }
  });

  // CI installs the pinned reader in the builds job, where check:dxf runs the same folder check.
  const python = process.env.ARCHLANG_DXF_PYTHON ?? (process.platform === "win32" ? "python" : "python3");
  const hasReader = spawnSync(python, ["-I", "-c", "import ezdxf"]).status === 0;
  it.skipIf(!hasReader && !process.env.ARCHLANG_DXF_PYTHON)(
    "agrees with ezdxf on good and damaged files, and records what ezdxf can save",
    () => {
      const report = check(handoff(), secondReader(python));
      expect(report.ok).toBe(true);
      expect(report.readers[1]).toMatch(/^ezdxf \d/);
      expect(report.capability).toMatchObject({
        "after.L1.dxf": {
          edits: { doors: "insert x +1", loops: "vertex x +1", texts: "text value" },
          writeBack: { bytes: "changed", reading: "preserved" },
        },
      });
      // Damaged files: both readers report the same thing, so neither "readers disagree" nor a throw.
      const damaged: ((text: string) => string)[] = [
        (text) => text.slice(0, Math.floor(text.length * 0.6)),
        (text) => text.replace('["study",', "[study,"),
        (text) =>
          text.replace(
            "DOOR-HINGED-1000\n10\n4000\n20\n-1500\n50\n270",
            "DOOR-HINGED-1000\n10\n4000\n20\n-1500\n50\n45",
          ),
        (text) =>
          text.replace(
            "DOOR-HINGED-1000\n10\n4000\n20\n-1500\n50\n270",
            "DOOR-HINGED-1000\n10\n4000\n20\n-1500\n41\n-1\n50\n270",
          ),
      ];
      for (const damage of damaged) {
        const bad = check(handoff("after.L1.dxf", damage), secondReader(python));
        expect(bad.ok).toBe(false);
        expect(folderWhats(bad)).toEqual([]);
        expect(storeyWhats(bad, "after.L1.dxf")!.length).toBeGreaterThan(1);
      }
    },
    120_000,
  );

  it("says on its page what was run, and leaves the CAD programs blank", () => {
    const page = readFileSync("scripts/dxf-receiver/DOOR-CHANGE.md", "utf8").replace(/\s+/g, " ");
    expect(page).toContain("node --import tsx scripts/dxf-receiver/door-change.ts --send handoff");
    expect(page).toContain("node --import tsx scripts/dxf-receiver/door-change.ts --receive handoff");
    expect(page).toContain("No CAD program was run");
    for (const fault of Object.keys(FAULTS)) expect(page.toLowerCase()).toContain(fault.toLowerCase());
    for (const line of LIMITS.redrawToRepeatTheChangeInCad) expect(page.toLowerCase()).toContain(line.toLowerCase());
    for (const scope of ["hinged doors", "quarter turn", "straight room outlines"]) expect(page).toContain(scope);
  });
});
