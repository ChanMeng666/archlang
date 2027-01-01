/**
 * The DXF through an independent reader: `npm run check:dxf`, the driver of `e2e/dxf_check.py`.
 *
 * Every example, every storey, and a plan that holds each door and window kind, are written three
 * times: as the file `toDxf` writes, with no blocks, which is what a Scene with no `parts` writes, and
 * with the room loops the CLI and the playground add. ezdxf has to explode the first into the second, and
 * each loop in the third has to match its room's position, edges and area. What the plan holds comes from
 * `describe()`, resolved statements and the drawing layout, independently of the CAD writer.
 *
 * Before anything else it proves it can fail: a file with one INSERT removed or moved, and an audit
 * fix planted in the file and in the flat file, and a room loop lost, opened or given a wrong bulge, each
 * have to be refused with its own message.
 *
 * Then the read-back (`e2e/dxf_readback.py`): every page of every example, showcase plan and case, and
 * a kilometre-scale plan, each in both forms (the library default and the CLI's room-area loops),
 * including editable dimensions by station, unit, version, room figures and basis note, as a strict
 * CAD reader takes it (an audit with nothing to fix, valid layer
 * lineweights, `$LWDISPLAY`, layer 0 and every layer declared, pattern HATCH with their definition
 * lines and their own 370, none drawing more short lines than `MAX_HATCH_SEGMENTS`). It proves it can fail too: each of those faults, planted on one page, has
 * to be refused with its own message. Locally, with PyMuPDF installed (`e2e/requirements-render.txt`;
 * never in CI, its AGPL licence is not cleared), each page is also drawn by ezdxf at absolute
 * lineweights at the plan's scale into an HTML report beside the compiler's SVG (`--report <dir>`,
 * else `archlang-dxf-report` in the OS temp directory, emptied first). Two more readers are local
 * only, never in CI (their licences are not cleared): the ODA
 * File Converter round trip through DWG when `ARCHLANG_ODA` names `ODAFileConverter.exe`, and
 * AutoCAD's own engine when `ARCHLANG_ACCORECONSOLE` names the `accoreconsole.exe` of DWG TrueView.
 * Unset, each is skipped with a line that says so.
 *
 * The reader is `$ARCHLANG_DXF_PYTHON`, else `python3`, else `python`, run with `-I`. With no ezdxf
 * the check fails under `CI` and says so loudly otherwise, exiting 0 (docs/testing.md §4). To
 * install it: `python -m venv <dir>`, `<dir>/bin/pip install -r e2e/requirements.txt`, and point
 * `ARCHLANG_DXF_PYTHON` at that interpreter. `-I` ignores `PYTHONPATH` and the user site.
 */

import { deepStrictEqual } from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { compile, type CompileResult, describe, resolvePlan, SHEET_MM, type Scene, toDxf } from "../src/index.js";
import { makeNodeWorld } from "../src/cli/io.js";
import { type DxfPatternLine, hatchSegments, MAX_HATCH_SEGMENTS } from "../src/export/dxf-patterns.js";
import type { Point } from "../src/ast.js";
import { MODEL_RANGE_MM } from "../src/num-format.js";
import { CATALOG_CATEGORIES } from "../src/fixtures-catalog.js";
import { DOOR_KINDS, WINDOW_KINDS } from "../src/grammar/tokens.js";
import { expectedPage } from "./dxf-expectations.js";
import { check as checkDoorChange, secondReader, send as sendDoorChange } from "./dxf-receiver/door-change.js";
import { check as checkDoorMove, secondReader as moveReader, send as sendDoorMove } from "./dxf-receiver/door-move.js";
import { crossCheck, partition } from "./dxf-receiver/example.js";
import { checkPartition, jsonSheets, partitionCases } from "../test/helpers/partition-areas.js";
import { BAD, badProblem, readersDiffer } from "../test/helpers/door-move-cases.js";
import { noLine } from "../test/helpers/thickness-line.js";
import { everyWord } from "../test/tables/sheet-text-plans.js";

const CHECK = "e2e/dxf_check.py";
const READBACK = "e2e/dxf_readback.py";

/** The first interpreter that can import ezdxf, in isolated mode. */
function findReader(): string | null {
  const wanted = process.env.ARCHLANG_DXF_PYTHON;
  for (const python of wanted ? [wanted] : ["python3", "python"]) {
    const r = spawnSync(python, ["-I", "-c", "import ezdxf"], { encoding: "utf8" });
    if (r.status === 0) return python;
  }
  return null;
}

/** One door and one window of every kind, each on a wall of its own: the kinds the examples may not hold. */
function everyKind(): string {
  const kinds = [...DOOR_KINDS.map((k) => `door ${k}`), ...WINDOW_KINDS.map((k) => `window ${k}`)];
  const body = kinds.flatMap((kind, i) => {
    const [word, name] = kind.split(" ");
    return [
      `wall id=w${i} exterior thickness 200 { (0,${3000 * i}) (4000,${3000 * i}) }`,
      `${word} id=o${i} ${name} on w${i} at center width 900`,
    ];
  });
  return `plan "every kind" {\n  units mm\n  ${body.join("\n  ")}\n}\n`;
}

/**
 * Room names and dimension texts holding what a CAD program reads as a code (card RM9.527): `%%d`, `^J`, a
 * `\\U+` escape, and in a DIMENSION also `<>`, `[]`, a backslash and braces.
 */
function controlCodes(): string {
  const texts = [
    "20%%d",
    "%%%u",
    "5%% off",
    "%%065",
    "a^Jb",
    "c^ d",
    "x\\Py",
    "{a}",
    "\\U+0041",
    "<>",
    "[]<<>>",
    "9000", // Explicit text equal to the span still needs group 1.
    "é%%c\\S1/2;",
  ];
  const escaped = (s: string) => Array.from(s, (c) => ("\\{}".includes(c) ? `\\${c}` : c)).join("");
  const body = texts.flatMap((t, i) => [
    `room id=r${i} at (${9000 * i},0) size 9000x9000 label "${escaped(t)}"`,
    `dim (${9000 * i},0)->(${9000 * (i + 1)},0) offset 500 text "${escaped(t)}"`,
  ]);
  return `plan "control codes" {\n  units mm\n  ${body.join("\n  ")}\n}\n`;
}

interface Row {
  name: string;
  dxf: string;
  flat: string;
  areas: string;
  rooms: Facts["rooms"];
  inserts: number;
  dimensions: number;
}

type Facts = ReturnType<typeof describe>;

/** A page for the read-back: the file, the SVG beside it, and the scale it is drawn at. */
interface Page {
  name: string;
  slug: string;
  dxf: string;
  svg: string;
  denom: number;
  scale_from: string;
  expected: ReturnType<typeof expectedPage>;
  roomAreas: boolean;
  /** The modelling range (`MODEL_RANGE_MM`): the one reason a pattern HATCH may go without its lines. */
  model_range: number;
  /** The most short lines one pattern HATCH may draw (`MAX_HATCH_SEGMENTS`, the writer's own bound). */
  max_hatch_segments: number;
  /** The patterns this page is expected to write by name alone (the kilometre-scale plan's only). */
  name_only?: string[];
}

/** The page, its `describe` giving the first arc of `room` a radius `by` mm longer. */
function withRadiusOff(page: Page, room: string, by: number): Page {
  const rooms = page.expected.rooms.map((r) =>
    r.id === room && r.floor_arcs
      ? { ...r, floor_arcs: r.floor_arcs.map((arc, i) => (i === 0 ? { ...arc, r: arc.r + by } : arc)) }
      : r,
  );
  return { ...page, expected: { ...page.expected, rooms } };
}

/** The page, its `describe` listing the first arc of `room` twice: the second is on no edge left to match. */
function withExtraArc(page: Page, room: string): Page {
  const rooms = page.expected.rooms.map((r) =>
    r.id === room && r.floor_arcs ? { ...r, floor_arcs: [...r.floor_arcs, r.floor_arcs[0]!] } : r,
  );
  return { ...page, expected: { ...page.expected, rooms } };
}

/**
 * The scale a page is drawn at: the plan's, as `describe()` reports it (the sheet's, or the one the
 * plan writes); with none, the one its pens are sized for (`refDim` is `SHEET_MM.ref` paper mm).
 */
function drawnAt(facts: Facts, scene: Scene): { denom: number; scale_from: string } {
  const [one, denom] = (facts.scale ?? "").split(":");
  if (one === "1" && Number(denom) > 0) return { denom: Number(denom), scale_from: "the plan's scale" };
  return { denom: scene.sizes.refDim / SHEET_MM.ref, scale_from: "no scale: the one its pens are sized for" };
}

/** Where each record of `kind` starts in `section`, as a line index (lines pair up, so step by two). */
function recordsOf(lines: readonly string[], section: string, kind: string): number[] {
  const out: number[] = [];
  let current = "";
  for (let i = 0; i + 1 < lines.length; i += 2) {
    if (lines[i] === "0" && lines[i + 1] === "SECTION") current = lines[i + 3] ?? "";
    else if (current === section && lines[i] === "0" && lines[i + 1] === kind) out.push(i);
  }
  return out;
}

/** The first group `code` of the record starting at `at`: its line and value. */
function groupIn(lines: readonly string[], at: number, code: string): { line: number; value: string } | undefined {
  const stop = nextEntity(lines, at);
  for (let i = at + 2; i < stop; i += 2) if (lines[i] === code) return { line: i, value: lines[i + 1]! };
  return undefined;
}

/** The file with one layer's lineweight (370) removed: the first layer AutoCAD does not make itself. */
function unweighted(lines: readonly string[]): { text: string[]; layer: string } {
  for (const at of recordsOf(lines, "TABLES", "LAYER")) {
    const name = groupIn(lines, at, "2")?.value ?? "";
    const weight = groupIn(lines, at, "370");
    if (name === "0" || name === "Defpoints" || !weight) continue;
    return { text: [...lines.slice(0, weight.line), ...lines.slice(weight.line + 2)], layer: name };
  }
  throw new Error("no layer with a lineweight to plant on");
}

/** Codes of a HATCH's pattern definition lines, after their count in group 78. */
const PATTERN_LINE_CODES = new Set(["53", "43", "44", "45", "46", "79", "49"]);

/**
 * The file with the first pattern HATCH's (of pattern `name`, when named) definition lines removed and their count set to 0. Where the
 * writer writes none, the planted file is the file itself (`vacuous`), and the refusal it earns is the
 * one the file already earns.
 */
function bareHatch(
  lines: readonly string[],
  name?: string,
): { text: string[]; at: number; vacuous: boolean } | undefined {
  const at = firstPatternHatch(lines, name);
  const count = at === undefined ? undefined : groupIn(lines, at, "78");
  if (at === undefined || !count) return undefined;
  let stop = count.line + 2;
  while (stop + 1 < lines.length && PATTERN_LINE_CODES.has(lines[stop]!)) stop += 2;
  const text = [...lines.slice(0, count.line), "78", "0", ...lines.slice(stop)];
  return { text, at, vacuous: stop === count.line + 2 && count.value.trim() === "0" };
}

/** The file a report directory holds when this check wrote it, so a later run may clear it. */
const REPORT_MARK = ".archlang-dxf-report";

/**
 * The report directory, emptied, so a page that fails to draw never shows the last run's picture:
 * `--report <dir>`, else `archlang-dxf-report` in the OS temp directory. A named directory is cleared
 * only if it is new, empty or one this check wrote.
 */
function freshReportDir(): string {
  const at = process.argv.indexOf("--report");
  const named = at >= 0 ? process.argv[at + 1] : undefined;
  const dir = named ?? join(tmpdir(), "archlang-dxf-report");
  if (named && existsSync(dir) && readdirSync(dir).length > 0 && !existsSync(join(dir, REPORT_MARK)))
    throw new Error(`--report ${dir} holds files this check did not write: name a new or empty directory`);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, REPORT_MARK), "");
  return dir;
}

/** The first record of `kind` in `section` (see {@link recordsOf}). */
function firstRecord(lines: readonly string[], section: string, kind: string): number {
  const at = recordsOf(lines, section, kind)[0];
  if (at === undefined) throw new Error(`no ${kind} in ${section} to plant on`);
  return at;
}

/** The first pattern (not solid) HATCH, of pattern `name` when named, in ENTITIES or else in BLOCKS. */
function firstPatternHatch(lines: readonly string[], name?: string): number | undefined {
  for (const section of ["ENTITIES", "BLOCKS"])
    for (const at of recordsOf(lines, section, "HATCH"))
      if (
        groupIn(lines, at, "70")?.value.trim() === "0" &&
        (name === undefined || groupIn(lines, at, "2")?.value === name)
      )
        return at;
  return undefined;
}

/** The file with the pair `code value` added to the record at `at`, after its layer (group 8). */
function withGroup(lines: readonly string[], at: number, code: string, value: string): string[] {
  const layer = groupIn(lines, at, "8");
  if (!layer) throw new Error("a record with no layer to plant on");
  return [...lines.slice(0, layer.line + 2), code, value, ...lines.slice(layer.line + 2)];
}

/** The file with group `code` of the record at `at` set to `value`. */
function setGroup(lines: readonly string[], at: number, code: string, value: string): string[] {
  const g = groupIn(lines, at, code);
  if (!g) throw new Error(`a record with no group ${code} to plant on`);
  const out = [...lines];
  out[g.line + 1] = value;
  return out;
}

/** The file without group `code` of the record at `at`. */
function dropGroup(lines: readonly string[], at: number, code: string): string[] {
  const g = groupIn(lines, at, code);
  if (!g) throw new Error(`a record with no group ${code} to plant on`);
  return [...lines.slice(0, g.line), ...lines.slice(g.line + 2)];
}

/**
 * The file with the pattern HATCH at `at` made `by` times denser: its scale (41) and every length of
 * its definition lines (43/44/45/46/49) divided by `by`, as a writer that skipped the density bound
 * would write a big room's hatch.
 */
function denser(lines: readonly string[], at: number, by: number): string[] {
  const out = [...lines];
  for (let i = at + 2; i < nextEntity(lines, at); i += 2)
    if (["41", "43", "44", "45", "46", "49"].includes(lines[i]!)) out[i + 1] = String(Number(lines[i + 1]) / by);
  return out;
}

/**
 * The short lines the pattern HATCH at `at` draws, read from the file: its definition lines (53, 45/46,
 * 49) and its boundary's vertices (10/20 after the path count 91, up to 75), counted the writer's way
 * (`hatchSegments`). Used only to plant a hatch just past the bound and just within it.
 */
function hatchCountAt(lines: readonly string[], at: number): number {
  const defs: DxfPatternLine[] = [];
  const loop: Point[] = [];
  let paths = false;
  for (let i = at + 2; i < nextEntity(lines, at); i += 2) {
    const [c, v] = [lines[i]!, Number(lines[i + 1])];
    if (c === "91") paths = true;
    else if (c === "75") paths = false;
    else if (paths && c === "10") loop.push({ x: v, y: Number.NaN });
    else if (paths && c === "20") loop.at(-1)!.y = v;
    else if (c === "53") defs.push({ angle: v, base: [0, 0], offset: [0, 0], dashes: [] });
    else if (c === "45" && defs.length) defs.at(-1)!.offset = [v, 0];
    else if (c === "46" && defs.length) defs.at(-1)!.offset = [defs.at(-1)!.offset[0], v];
    else if (c === "49" && defs.length) defs.at(-1)!.dashes = [...defs.at(-1)!.dashes, v];
  }
  return hatchSegments(defs, [loop]);
}

/** The HATCH at `at` made denser until it draws `want` short lines, to within 0.5 %. */
function denserTo(lines: readonly string[], at: number, want: number): string[] {
  let [lo, hi] = [1, 2];
  while (hatchCountAt(denser(lines, at, hi), at) < want) [lo, hi] = [hi, hi * 2];
  for (let i = 0; i < 60; i++) {
    const mid = Math.sqrt(lo * hi);
    const n = hatchCountAt(denser(lines, at, mid), at);
    if (Math.abs(n / want - 1) < 0.005) return denser(lines, at, mid);
    if (n < want) lo = mid;
    else hi = mid;
  }
  throw new Error(`no density of the hatch at ${at} draws ${want} short lines`);
}

/** The file with header variable `name` set to `value`. */
function setHeader(lines: readonly string[], name: string, value: string): string[] {
  for (let i = 0; i + 3 < lines.length; i += 2) {
    if (lines[i] === "9" && lines[i + 1] === name) {
      const out = [...lines];
      out[i + 3] = value;
      return out;
    }
  }
  throw new Error(`no header variable ${name} to plant on`);
}

/** What a storey's facts say it draws as a block. */
const blockCount = (f: Pick<Facts, "doors" | "windows" | "openings" | "furniture">): number =>
  f.doors.length +
  f.windows.length +
  f.openings.length +
  f.furniture.filter((p) => CATALOG_CATEGORIES.includes(p.category)).length;

/** The line of a file's first INSERT in ENTITIES. Lines pair up as code and value, so step by two. */
function insertAt(lines: readonly string[]): number {
  let inEntities = false;
  for (let i = 0; i + 1 < lines.length; i += 2) {
    if (lines[i] === "2" && lines[i + 1] === "ENTITIES") inEntities = true;
    if (inEntities && lines[i] === "0" && lines[i + 1] === "INSERT") return i;
  }
  throw new Error("no INSERT to plant on");
}

/** The line where the entity starting at `from` ends. */
function nextEntity(lines: readonly string[], from: number): number {
  for (let i = from + 2; i + 1 < lines.length; i += 2) if (lines[i] === "0") return i;
  throw new Error("an entity with no end");
}

/** The file with the INSERT at `at` standing a millimetre to the east. */
function nudged(lines: readonly string[], at: number): string[] {
  const out = [...lines];
  for (let i = at; i < nextEntity(lines, at); i += 2) {
    if (out[i] === "10") {
      out[i + 1] = String(Number(out[i + 1]) + 1);
      return out;
    }
  }
  throw new Error("an INSERT with no position");
}

/** Take one room-area file and one default file per compiled page, in any order. */
function pairingError(expected: readonly string[], pages: readonly Page[]): string | undefined {
  const remaining = new Set<string>();
  for (const { name } of pages) {
    if (remaining.has(name)) return `duplicate DXF in the read-back: ${name}`;
    remaining.add(name);
  }
  for (const name of expected) {
    if (name.endsWith(" (default)")) return `ambiguous DXF page name: ${name}`;
    const areas = remaining.delete(name);
    const standard = remaining.delete(`${name} (default)`);
    if (!areas && !standard) return `${name}: both DXFs missing from the read-back`;
    if (!areas || !standard) return `${name}: ${areas ? "default" : "room-area"} DXF missing from the read-back`;
  }
  if (remaining.size) return `unexpected DXF in the read-back: ${[...remaining].join(", ")}`;
}

function main(): number {
  const python = findReader();
  if (!python) {
    const why = `no Python with ezdxf (tried ${process.env.ARCHLANG_DXF_PYTHON ?? "python3, python"}); see the header of scripts/check-dxf.ts`;
    if (process.env.CI) {
      console.error(`FAIL check:dxf: ${why}`);
      return 1;
    }
    console.error(`\n*** SKIPPED check:dxf: ${why} ***\n`);
    return 0;
  }
  // Cross-check the four transfers before the corpus sweep. The copied drawings may regain data.
  const { reports } = crossCheck(python);
  const original = reports[0]!;
  if (
    original.classes.some((c) => c.status !== "match") ||
    original.units.status !== "mm" ||
    Object.values(original.edits).some((edit) => edit === "failed" || edit === "unchecked") ||
    reports.some((report) => report.textRoundTrip !== "preserved")
  ) {
    console.error("FAIL check:dxf: two-room receiver", JSON.stringify(reports));
    return 1;
  }
  // The spread keeps the symbol and a structured clone keeps the wall projection (#2341).
  // Neither carries non-enumerable parts or the room WeakMap entry. JSON also loses the note.
  for (const report of reports) {
    const counts = Object.fromEntries(report.classes.map((c) => [c.kind, c.received]));
    const actual = [counts.dimensions, counts.loops, counts.note];
    console.log(report.transfer, "DIMENSION / A-AREA / basis note", actual);
    // 16 are the chains: the wall thicknesses, 200 and 100, are words below them (card RM9.621).
    deepStrictEqual(actual, report.transfer === "original" ? [16, 2, 1] : [0, 0, report.transfer === "json" ? 0 : 1]);
  }
  console.log("Two-room DXF transfers agree across readers:", original.readable.join(", "));
  // Exercise the file arguments, damaged deliveries through both readers and a writer that drops edits.
  const receiver = spawnSync(python, ["-I", "scripts/dxf-receiver/test_readback.py"], {
    input: partition().files.original,
    stdio: ["pipe", "inherit", "inherit"],
  });
  if (receiver.status !== 0) return 1;
  // One door made wider on one storey of two, sent as files and read back by both readers (RM9.218).
  // `ok` is false when a reader disagrees, when ezdxf cannot save an edit, or when its save loses a fact.
  const handoff = mkdtempSync(join(tmpdir(), "archlang-door-change-"));
  let doorChange: ReturnType<typeof checkDoorChange>;
  try {
    sendDoorChange(handoff);
    doorChange = checkDoorChange(handoff, secondReader(python));
  } finally {
    rmSync(handoff, { recursive: true, force: true });
  }
  if (!doorChange.ok || doorChange.capability === "second reader not run") {
    console.error("FAIL check:dxf: door change handoff", JSON.stringify(doorChange));
    return 1;
  }
  console.log("Door change handoff agrees across readers:", doorChange.readers.join(", "));
  const moving = mkdtempSync(join(tmpdir(), "archlang-door-move-"));
  let doorMove: ReturnType<typeof checkDoorMove>;
  try {
    sendDoorMove(moving);
    doorMove = checkDoorMove(moving, moveReader(python));
  } finally {
    rmSync(moving, { recursive: true, force: true });
  }
  if (doorMove.verdict !== "moved together" || doorMove.readers.length !== 2) {
    console.error("FAIL check:dxf: moved door handoff", JSON.stringify(doorMove));
    return 1;
  }
  console.log("Moved door handoff agrees across readers:", doorMove.readers.join(", "));
  // The test shards have no ezdxf, so the comparison of the two readers and the bad files run here in CI.
  const { compared, differ } = readersDiffer(python);
  if (compared < 40 || differ.length > 0) {
    console.error(`FAIL check:dxf: of ${compared} moved-door drawings the readers differ on`, differ);
    return 1;
  }
  const passed = Object.entries(BAD).flatMap(([name, bad]) => {
    const problem = badProblem(bad, name === "a file cut short" ? undefined : moveReader(python));
    return problem === null ? [] : [`${name}: ${problem}`];
  });
  if (passed.length > 0) {
    console.error("FAIL check:dxf: bad moved-door files not refused as they should be", passed);
    return 1;
  }
  console.log(`Moved door: ${compared} drawings read alike, ${Object.keys(BAD).length} bad files refused`);
  const dir = mkdtempSync(join(tmpdir(), "archlang-dxf-"));
  try {
    const rows: Row[] = [];
    const pages: Page[] = [];
    const edits = new Map<string, (typeof partitionCases)[number]>(partitionCases.map((p) => [p.name, p]));
    // Count from the compiler, independently of the calls that enqueue either file for reading.
    const expectedPages: string[] = [];
    const expectPages = (name: string, c: CompileResult): void => {
      if (c.pages) for (const p of c.pages) expectedPages.push(`${name} L${p.level}`);
      else expectedPages.push(name);
    };
    const report = freshReportDir();

    /** The two files for this page always use the same independent expectation. */
    const addPage = (
      name: string,
      scene: Scene,
      svg: string,
      facts: Facts,
      expected: Page["expected"],
      roomAreas: boolean,
      dxf: string,
      nameOnly?: string[],
    ): void => {
      const slug = `${pages.length}-${name.replaceAll(".arch", "").replace(/[^A-Za-z0-9]+/g, "-")}`;
      const svgFile = join(report, `${slug}.svg`);
      writeFileSync(svgFile, svg);
      const page = {
        name,
        slug,
        dxf,
        expected,
        roomAreas,
        svg: svgFile,
        ...drawnAt(facts, scene),
        model_range: MODEL_RANGE_MM,
        max_hatch_segments: MAX_HATCH_SEGMENTS,
      };
      pages.push(nameOnly ? { ...page, name_only: nameOnly } : page);
    };
    let largest = { nodes: 0, summary: "" };
    function checkPlan(
      name: string,
      src: string,
      world: ReturnType<typeof makeNodeWorld>,
      blocks: boolean,
      nameOnly?: string[],
    ) {
      // Separate written dimensions from automatic ink and locate stamps after label fitting.
      const c = compile(src, { noCache: true, world, annotate: true });
      if (!c.scene || c.errors.length) throw new Error(`${name}: ${JSON.stringify(c.errors)}`);
      expectPages(name, c);
      const edit = edits.get(name);
      const plans = edit && jsonSheets(src);
      const facts = describe(src, { world });
      const resolved = resolvePlan(src, { world });
      if (!facts.ok || !resolved.ir) throw new Error(`${name}: missing independent facts`);
      for (const { level, scene, svg } of c.pages ?? [{ level: undefined, scene: c.scene, svg: c.svg }]) {
        const page = level === undefined ? name : `${name} L${level}`;
        const storey = level === undefined ? facts : facts.levels?.find((f) => f.level === level);
        const ir = level === undefined ? resolved.ir : resolved.levels.find((f) => f.level === level)?.ir;
        if (!storey || !ir) throw new Error(`${page}: missing storey`);
        const start = performance.now();
        const expected = expectedPage(scene, ir, storey.rooms);
        if (scene.nodes.length > largest.nodes) {
          largest = {
            nodes: scene.nodes.length,
            summary: `${page}, ${ir.elements.length} elements, ${scene.nodes.length} nodes, ${expected.dimensions.length} dimensions, ${storey.rooms.length} rooms in ${(performance.now() - start).toFixed(2)} ms`,
          };
        }
        if (edit && plans) {
          const sheet = edit.sheets.find((s) => s.level === level);
          const plan = plans.find((p) => p.level === level);
          if (!sheet || !plan) throw new Error(`${page}: missing partition page`);
          checkPartition(sheet, storey.rooms, plan.json, svg);
          // Hold the existing ezdxf expectations to the same hand figures before reading either DXF.
          deepStrictEqual(
            expected.rooms.map((r, i) => [r.id, r.area_m2, r.net_area_m2, expected.stamps[i]!.text]),
            sheet.rows,
            page,
          );
          deepStrictEqual(
            expected.stamps.map((s) => s.id),
            ["left", "right"],
            page,
          );
          deepStrictEqual([expected.needsNote, expected.basis], [true, "Room areas net of walls (* room outline)"]);
        }
        if (name === "stamp-fallback") {
          // 220 partitions remove 220 × 0.1 × 3 m². Only the separate stamp allowance runs out.
          const [room] = storey.rooms;
          deepStrictEqual([room!.area_m2, room!.net_area_m2, expected.stamps[0]!.text], [150, 84, "150.0 m²*"]);
          deepStrictEqual([expected.needsNote, expected.basis], [true, "Net room areas (* outline)"]);
          deepStrictEqual([svg.includes(">150.0 m²*</text>"), svg.includes(`>${expected.basis}</text>`)], [true, true]);
        }
        const dxf = join(dir, `page-${pages.length}.default.dxf`);
        const areas = join(dir, `page-${pages.length}.areas.dxf`);
        writeFileSync(dxf, toDxf(scene));
        writeFileSync(areas, toDxf(scene, { roomAreas: true }));
        if (blocks) {
          // Keep the old projection check as well. It never supplies the reader's expectations.
          deepStrictEqual(
            scene.parts?.filter((p) => p.t === "dimension").length ?? 0,
            expected.dimensions.length,
            page,
          );
          const flat = join(dir, `${rows.length}.flat.dxf`);
          writeFileSync(flat, toDxf({ ...scene }));
          rows.push({
            name: page,
            dxf,
            flat,
            areas,
            rooms: storey.rooms,
            inserts: blockCount(storey),
            dimensions: expected.dimensions.length,
          });
        }
        addPage(page, scene, svg, facts, expected, true, areas, nameOnly);
        addPage(`${page} (default)`, scene, svg, facts, expected, false, dxf, nameOnly);
      }
    }
    const world = makeNodeWorld("examples");
    const plans = readdirSync("examples")
      .filter((f) => f.endsWith(".arch"))
      .sort()
      .map((f) => ({ name: f, src: readFileSync(join("examples", f), "utf8") }));
    // What the examples may not hold: every door and window kind, a corner window, and a sheet with a
    // decimal comma, which belongs in a TEXT and a DIMENSION's text and never in a number.
    const cases = [
      ...partitionCases.map(({ name, src }) => ({ name, src })),
      { name: "zero", src: 'plan "Zero" { room at (0,0) size 1000x1000 }' },
      { name: "zero-with-dim", src: 'plan "Zero" { room at (0,0) size 1000x1000 dim (0,0)->(1000,0) offset -100 }' },
      {
        name: "small-curves",
        src: `plan "Small curves" {
  units mm
  grid 0
  room id=bow polygon (0,0) (100,0) arc (100,100) radius 62.5 cw (0,100)
  room id=disk circle at (300,50) radius 50
}`,
      },
      {
        // Radii 0.0001 to 0.0004 mm under half the chord, which the compiler rounds up to a half turn.
        name: "near-semicircles",
        src: `plan "Near semicircles" {
  units mm
  grid 0
  room id=a polygon (0,0) (4000,0) arc (4000,4000) radius 1999.9996 (0,4000)
  room id=b polygon (0,9000) (4000.1234567,9000) arc (4000.1234567,12999.7654321) radius 1999.88261605 cw (0,13000)
}`,
      },
      {
        name: "stamp-fallback",
        src: `plan "Over stamp allowance" {
  units mm
  sheet text { area_basis "Net room areas (* outline)" }
  room at (0,0) size 50000x3000
  for i in 0..220 {
    wall partition thickness 100 { (100 + i * 200,0) (100 + i * 200,3000) }
  }
}`,
      },
      {
        name: "precision",
        src: `plan "Precision" {
  units mm
  grid 0
  component bay() {
    room id=bow polygon (0,0) (4000,0) arc (4000,4000) radius 2000 cw (0,4000) label "A^JB"
    dim (4000,0)->(4000,4000) offset 250
    dim (0,0)->(0.00004,0) offset 0
    dim (0,0)->(0.00005,0) offset 0
  }
  place bay() as a at (0,0)
  place bay() as b at (12000,6000) rotate 90 mirror x
}`,
      },
      {
        name: "twins",
        src: `plan "Equal counts" {
  units mm
  level 1 {
    dim (0,0)->(3000,0) offset 100
    dim (0,0)->(3000,0) offset 100
  }
  level 2 {
    dim (0,2000)->(3000,2000) offset 100
    dim (0,2000)->(3000,2000) offset 100
  }
}`,
      },
      { name: "control-codes", src: controlCodes() },
      {
        name: "doorways",
        src: `plan "Doorways" {
  units mm
  wall exterior thickness 200 { (0,0) (9000,0) (9000,4000) (0,4000) close }
  wall partition thickness 100 { (4500,0) (4500,4000) }
  room id=a at (0,0) size 4500x4000 label "A"
  room id=b at (4500,0) size 4500x4000 label "B"
  opening id=way at (4500,2000) width 1000 wall partition
  door id=d at (2000,4000) width 900 wall exterior
}`,
      },
      {
        // With no place for the line of wall thicknesses, the figures 200 and 100 are drawn: the plant below edits one.
        name: "figures",
        src: noLine(`plan "Figures" {
  units mm
  dims auto all
  wall exterior thickness 200 { (0,0) (9000,0) (9000,4000) (0,4000) close }
  wall partition thickness 100 { (4500,0) (4500,4000) }
  room id=a at (0,0) size 4500x4000 label "A"
  room id=b at (4500,0) size 4500x4000 label "B"
}`),
      },
      { name: "every-kind", src: everyKind() },
      { name: "corner-window", src: readFileSync("test/fixtures/corner-window/corner-window.arch", "utf8") },
      { name: "window-kinds", src: readFileSync("test/fixtures/window-kinds/window-kinds.arch", "utf8") },
      { name: "decimal-comma", src: everyWord('  sheet text { decimal "," }') },
    ];
    for (const { name, src } of [...plans, ...cases]) checkPlan(name, src, world, true);
    // The showcase is read back too; the block check above has every case its plans could add.
    const showcaseWorld = makeNodeWorld("examples/showcase");
    // And a drawing kilometres across, the one case where a pattern HATCH goes by name alone: gravel's
    // definition at its scale would leave the modelling range, sand's still fits.
    const quarry = `plan "Quarry" {\n  outdoor gravel at (0,0) size 20000000x20000000\n  outdoor sand at (0,20000000) size 20000000x1000000\n}\n`;
    const readbackOnly = [
      ...readdirSync("examples/showcase")
        .filter((f) => f.endsWith(".arch"))
        .sort()
        .map((f) => ({ name: `showcase/${f}`, src: readFileSync(join("examples/showcase", f), "utf8") })),
      { name: "quarry", src: quarry, nameOnly: ["GRAVEL"] },
    ];
    for (const { name, src, nameOnly } of readbackOnly as Array<{ name: string; src: string; nameOnly?: string[] }>)
      checkPlan(name, src, showcaseWorld, false, nameOnly);
    console.log("Largest layout checked:", largest.summary);
    const readback = (...args: string[]) =>
      spawnSync(python, ["-I", READBACK, ...args], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
    /**
     * The read-back of a whole list of pages, as the corpus gets it below: refused before anything is read unless
     * it holds one file of each form per compiled page. The plants go through it too, so a read-back that no longer
     * asks reads a planted list and passes it, and the check fails.
     */
    const readPages = (label: string, list: readonly Page[]) => {
      const refused = pairingError(expectedPages, list);
      if (refused) return { refused };
      const file = join(dir, `${label}.json`);
      writeFileSync(file, JSON.stringify(list));
      return { file, run: readback("check", file, report) };
    };

    const refusals: string[] = [];
    // Losing both files leaves the totals balanced. The check must name the missing page.
    const omitted = expectedPages[0]!;
    const without = (...names: string[]): Page[] => pages.filter((p) => !names.includes(p.name));
    const listPlants: Array<[string, Page[], string]> = [
      [
        "missing DXF pair",
        without(omitted, `${omitted} (default)`),
        `${omitted}: both DXFs missing from the read-back`,
      ],
      ["missing default DXF", without(`${omitted} (default)`), `${omitted}: default DXF missing from the read-back`],
      ["missing room-area DXF", without(omitted), `${omitted}: room-area DXF missing from the read-back`],
      ["repeated DXF", [...pages, pages[0]!], `duplicate DXF in the read-back: ${pages[0]!.name}`],
      [
        "extra DXF",
        [...pages, { ...pages[0]!, name: "no such page" }],
        "unexpected DXF in the read-back: no such page",
      ],
    ];
    for (const [label, list, expected] of listPlants) {
      const { refused } = readPages("planted-pages", list);
      if (refused !== expected) {
        console.error(
          `FAIL check:dxf: the ${label} plant was not refused with "${expected}": ${refused ?? "it was read"}`,
        );
        return 1;
      }
      refusals.push(`plant ${label} refused: ${refused}`);
    }

    /**
     * A plant: `row` (with a planted file) run through `runner`, which has to print a FAIL line that
     * holds `expected`. A refusal is a FAIL line naming the fault, never a crash or another FAIL.
     */
    const plant = (label: string, runner: (list: string) => string, row: object, expected: string): boolean => {
      const list = join(dir, `plant-${label}.json`);
      writeFileSync(list, JSON.stringify([row]));
      const refused = runner(list)
        .split("\n")
        .find((l) => l.startsWith("FAIL") && l.includes(expected));
      if (!refused) {
        console.error(`FAIL check:dxf: the ${label} plant was not refused with "${expected}": the check cannot fail`);
        return false;
      }
      refusals.push(`plant ${label} refused: ${refused}`);
      return true;
    };
    const plantFile = (label: string, text: readonly string[]): string => {
      const file = join(dir, `plant-${label}.dxf`);
      writeFileSync(file, text.join("\n"));
      return file;
    };

    const run = (manifest: string) => spawnSync(python, ["-I", CHECK, manifest], { encoding: "utf8" });
    const runCheck = (list: string): string => run(list).stdout;

    // The block check's plants: a lost INSERT, a block standing a millimetre off, and an audit fix in
    // the file and in the flat file.
    const planted = rows.find((r) => r.inserts > 0)!;
    const lines = readFileSync(planted.dxf, "utf8").split("\n");
    const flatLines = readFileSync(planted.flat, "utf8").split("\n");
    const at = insertAt(lines);
    const stop = nextEntity(lines, at);
    // An out-of-range colour (62) is a fault ezdxf's audit repairs: "Removed invalid color index".
    const badColour = (text: readonly string[]) => withGroup(text, firstRecord(text, "ENTITIES", "LINE"), "62", "300");
    const blockPlants: Array<[string, object, string]> = [
      [
        "lost",
        { ...planted, dxf: plantFile("lost", [...lines.slice(0, at), ...lines.slice(stop)]) },
        "INSERT, the plan has",
      ],
      ["moved", { ...planted, dxf: plantFile("moved", nudged(lines, at)) }, "not in the flat drawing"],
      ["audit-fix", { ...planted, dxf: plantFile("audit-fix", badColour(lines)) }, ": audit fixes:"],
      [
        "flat-audit-fix",
        { ...planted, flat: plantFile("flat-audit-fix", badColour(flatLines)) },
        "(flat): audit errors and fixes",
      ],
    ];
    for (const [label, row, expected] of blockPlants) if (!plant(label, runCheck, row, expected)) return 1;

    // Prove the reader can distinguish lost, open and geometrically wrong
    // room loops. A named example with a real arc, so changing its bulge changes the area; named,
    // so a new example sorting ahead of it cannot move the plant onto a loop it does not suit.
    const CURVED = "aquarium.arch";
    const curved = rows.find((r) => r.name === CURVED);
    if (!curved) throw new Error(`${CURVED} is not among the DXF rows: the bulge plant names it`);
    if (
      !(() => {
        const text = readFileSync(curved.areas, "utf8").split("\n");
        return recordsOf(text, "ENTITIES", "LWPOLYLINE").some((at) => groupIn(text, at, "42"));
      })()
    )
      throw new Error(`${CURVED} has no circular room edge to plant on`);
    const areaText = readFileSync(curved.areas, "utf8").split("\n");
    const loop = recordsOf(areaText, "ENTITIES", "LWPOLYLINE").find((at) => groupIn(areaText, at, "42"))!;
    for (const [label, text, expected] of [
      ["lost-loop", [...areaText.slice(0, loop), ...areaText.slice(nextEntity(areaText, loop))], "missing room loops"],
      ["open-loop", setGroup(areaText, loop, "70", "0"), "open room"],
      ["wrong-bulge", setGroup(areaText, loop, "42", "0"), "wrong centreline area"],
    ] as const) {
      if (!plant(label, runCheck, { ...curved, areas: plantFile(label, text) }, expected)) return 1;
    }

    const manifest = join(dir, "manifest.json");
    writeFileSync(manifest, JSON.stringify(rows));
    const r = run(manifest);
    process.stdout.write(r.stdout);
    process.stderr.write(r.stderr);

    // Each mutation starts from clean bytes. Batch the files in one interpreter, requiring
    // each named page to fail its own assertion, even if the audit also objects.
    const pageOf = (name: string) => pages.find((p) => p.name === name)!;
    const linesOf = (p: Page) => readFileSync(p.dxf, "utf8").split("\n");
    const base = pageOf("partition");
    const data = linesOf(base);
    const dim = firstRecord(data, "ENTITIES", "DIMENSION");
    const figures = pageOf("figures");
    const figureData = linesOf(figures);
    const thickness = recordsOf(figureData, "ENTITIES", "DIMENSION").find(
      (i) =>
        ["13", "23", "14", "24"].map((c) => groupIn(figureData, i, c)?.value).join(",") === "4450,-2000,4550,-2000",
    );
    if (thickness === undefined || groupIn(figureData, thickness, "1")) {
      throw new Error("Expected a live 100 mm partition dimension for the stale override check");
    }
    const style = groupIn(figureData, thickness, "3")!.line;
    const staleOverride = [...figureData.slice(0, style), "1", "100", ...figureData.slice(style)];
    const end = nextEntity(data, dim);
    const type = groupIn(data, dim, "70")!.line;
    const ring = firstRecord(data, "ENTITIES", "LWPOLYLINE");
    const textAt = (value: string) =>
      recordsOf(data, "ENTITIES", "TEXT").find((i) => groupIn(data, i, "1")?.value === value)!;
    const stamp = textAt("33.9 m\\U+00B2");
    const note = textAt("Room areas net of walls (* room outline)");
    const zero = pageOf("zero");
    const small = linesOf(zero);
    const smallRing = firstRecord(small, "ENTITIES", "LWPOLYLINE");
    const twins = pageOf("twins L1");
    const mismatch = "DIMENSION multiset mismatch";
    // Give the duplicate its own handle so the reader cannot coalesce it with the first.
    const copy = (handle: string) => setGroup(data, dim, "5", handle).slice(dim, end);
    const duplicate = copy("FFFF");
    const replaced = copy(groupIn(data, end, "5")!.value);
    const arcPage = pageOf("precision");
    const arcData = linesOf(arcPage);
    const arcRing = firstRecord(arcData, "ENTITIES", "LWPOLYLINE");
    const secondArc = recordsOf(arcData, "ENTITIES", "LWPOLYLINE")[1]!;
    const swappedBows = setGroup(
      setGroup(arcData, arcRing, "1000", groupIn(arcData, secondArc, "1000")!.value),
      secondArc,
      "1000",
      groupIn(arcData, arcRing, "1000")!.value,
    );
    const bulge = groupIn(arcData, arcRing, "42")!.line;
    // Only the vertices change. The square keeps its area and XDATA in all three files.
    const square = (vertices: string) => [
      ...small.slice(0, groupIn(small, smallRing, "10")!.line),
      ...vertices.split(" "),
      ...small.slice(groupIn(small, smallRing, "1001")!.line),
    ];
    const extraCorner = square("10 0 20 0 10 500 20 0 10 1000 20 0 10 1000 20 -1000 10 0 20 -1000");
    const firstVertex = groupIn(small, smallRing, "10")!.line;
    const inPlane = (...tags: string[]) => [...small.slice(0, firstVertex), ...tags, ...small.slice(firstVertex)];
    const smallCurves = pageOf("small-curves");
    const halfTurns = pageOf("near-semicircles");
    const curves = linesOf(smallCurves);
    const [bow, disk] = recordsOf(curves, "ENTITIES", "LWPOLYLINE");
    const firstHalf = groupIn(curves, disk!, "42")!.line;
    const reverseDisk = setGroup(setGroup(curves, disk!, "42", "1"), firstHalf, "42", "1");
    const fallback = pageOf("stamp-fallback");
    const fallbackData = linesOf(fallback);
    const starred = recordsOf(fallbackData, "ENTITIES", "TEXT").find(
      (i) => groupIn(fallbackData, i, "1")?.value === "150.0 m\\U+00B2*",
    )!;
    // Move just one T1 loop or figure into T2. Keep the T2 handle, text anchor and all dimensions.
    const upper = pageOf("stacked-partition L2");
    const fresh = linesOf(upper);
    const loopFor = (lines: string[], tag: string) =>
      recordsOf(lines, "ENTITIES", "LWPOLYLINE").find((i) => groupIn(lines, i, "1000")?.value === tag)!;
    const left = '["left","Living"]';
    const right = '["right","Study"]';
    const oldLoop = loopFor(data, left);
    const newLoop = loopFor(fresh, left);
    const oldRecord = setGroup(data, oldLoop, "5", groupIn(fresh, newLoop, "5")!.value);
    const staleLoop = [
      ...fresh.slice(0, newLoop),
      ...oldRecord.slice(oldLoop, nextEntity(data, oldLoop)),
      ...fresh.slice(nextEntity(fresh, newLoop)),
    ];
    const freshStamp = recordsOf(fresh, "ENTITIES", "TEXT").find(
      (i) => groupIn(fresh, i, "1")?.value === "37.8 m\\U+00B2",
    )!;
    const staleStamp = setGroup(fresh, freshStamp, "1", groupIn(data, stamp, "1")!.value);
    const swapped = setGroup(setGroup(fresh, newLoop, "1000", right), loopFor(fresh, right), "1000", left);
    const faults: Array<[string, Page, string[], string]> = [
      ["T2 L2 stale loop", upper, staleLoop, "wrong A-AREA for left: 36.0 vs 40"],
      ["T2 L2 stale stamp", upper, staleStamp, "wrong area stamp for left"],
      ["T2 L2 swapped rooms", upper, swapped, "wrong A-AREA for right: 40.0 vs 56"],
      ["missing-dim", base, [...data.slice(0, dim), ...data.slice(end)], mismatch],
      ["extra-dim", base, [...data.slice(0, end), ...duplicate, ...data.slice(end)], mismatch],
      ["replaced-dim", base, [...data.slice(0, end), ...replaced, ...data.slice(nextEntity(data, end))], mismatch],
      ["wrong-storey", twins, linesOf(pageOf("twins L2")), mismatch],
      ["expected-zero", zero, linesOf(pageOf("zero-with-dim")), mismatch],
      ["wrong-layer", base, setGroup(data, dim, "8", "A-ANNO-TEXT"), "wrong DIMENSION type or layer"],
      ["wrong-kind", base, setGroup(data, dim, "70", "161"), "wrong DIMENSION type or layer"],
      ["wrong-line", base, setGroup(data, dim, "10", "-987"), mismatch],
      ["wrong-station", base, setGroup(data, dim, "13", "-987"), mismatch],
      ["wrong-second-station", base, setGroup(data, dim, "14", "-987"), mismatch],
      ["wrong-text-anchor", base, setGroup(data, dim, "11", "-987"), mismatch],
      ["stale-override", figures, staleOverride, mismatch],
      ["wrong-angle", base, setGroup(data, dim, "50", "15"), mismatch],
      [
        "wrong-measure",
        base,
        [...data.slice(0, type), "42", "123456", ...data.slice(type)],
        "wrong DIMENSION measurement",
      ],
      ["inches", base, setHeader(data, "$INSUNITS", "1"), "$INSUNITS must be 4"],
      ["new-version", base, setHeader(data, "$ACADVER", "AC1027"), "$ACADVER must be AC1015"],
      ["effective-units", base, setHeader(data, "$INSUNITS", "6"), "effective version/units AC1015/6"],
      ["effective-version", base, setHeader(data, "$ACADVER", "AC1024"), "effective version/units AC1024/4"],
      ["no-ring", base, [...data.slice(0, ring), ...data.slice(nextEntity(data, ring))], "missing A-AREA loops"],
      ["invalid-json", base, setGroup(data, ring, "1000", "["), "invalid A-AREA XDATA"],
      ["invalid-pair", base, setGroup(data, ring, "1000", '["left",1]'), "invalid A-AREA XDATA (expected [id, label])"],
      [
        "shifted",
        zero,
        square("10 1000 20 0 10 2000 20 0 10 2000 20 -1000 10 1000 20 -1000"),
        "wrong A-AREA vertex for",
      ],
      ["mirrored", zero, square("10 0 20 0 10 1000 20 0 10 1000 20 1000 10 0 20 1000"), "wrong A-AREA vertex for"],
      ["raised", zero, inPlane("38", "1000"), "wrong A-AREA plane for"],
      ["flipped-normal", zero, inPlane("210", "0", "220", "0", "230", "-1"), "wrong A-AREA plane for"],
      ["extra-corner", zero, setGroup(extraCorner, smallRing, "90", "5"), "wrong A-AREA vertex count"],
      ["equal-area-swap", arcPage, swappedBows, "wrong A-AREA vertex for b.bow"],
      ["collapsed-arc", arcPage, setGroup(arcData, bulge, "20", "0"), "collapsed A-AREA or arc endpoints"],
      ["wrong-arc", arcPage, setGroup(arcData, arcRing, "42", "0"), "wrong A-AREA for a.bow"],
      ["lost-curve", smallCurves, setGroup(curves, bow!, "42", "0"), "wrong A-AREA edge type for bow"],
      // The 100 mm chord at R62.5 has bulge -0.5. Both changes still round to 0.01 m².
      ["wrong-radius", smallCurves, setGroup(curves, bow!, "42", "-0.49999"), "wrong A-AREA radius for bow"],
      ["small-segment", smallCurves, setGroup(curves, bow!, "42", "-0.49"), "A-AREA relative error >= 0.1% for bow"],
      // Room a's radius is 0.0004 mm under half the chord. 0.0009 less is past the grid's 0.0012.
      ["half-turn-radius", withRadiusOff(halfTurns, "a", -0.0009), linesOf(halfTurns), "wrong A-AREA radius for a"],
      // The file is whole: describe lists one arc more than the ring has.
      ["extra-describe-arc", withExtraArc(smallCurves, "bow"), curves, "unmatched describe arc for bow"],
      ["reversed-circle", smallCurves, reverseDisk, "wrong A-AREA sweep for disk"],
      ["small-circle", smallCurves, setGroup(curves, disk!, "42", "-0.99"), "A-AREA relative error >= 0.1% for disk"],
      [
        "bad-caret",
        arcPage,
        setGroup(arcData, arcRing, "1000", '["a.bow","AJB"]'),
        "unexpected, repeated or mislabelled A-AREA",
      ],
      ["open-ring", base, setGroup(data, ring, "70", "0"), "expected a closed A-AREA"],
      ["wrong-outline", base, setGroup(data, ring, "10", "500"), "wrong A-AREA for left"],
      // Moving one corner by 2 mm on a metre square loses 0.001 m², invisible at two decimals.
      ["relative-bound", zero, setGroup(small, smallRing, "10", "2"), "A-AREA relative error"],
      ["extra-default-ring", pageOf("partition (default)"), data, "unexpected, repeated or mislabelled A-AREA"],
      ["stale-basis", base, setGroup(data, note, "1", "Room areas on outlines"), "wrong area basis note"],
      ["stamp-units", base, setGroup(data, stamp, "1", "33.9 ft\\U+00B2"), "wrong area stamp for left"],
      ["stamp-outline", base, setGroup(data, stamp, "1", "36.0 m\\U+00B2"), "wrong area stamp for left"],
      ["missing-star", fallback, setGroup(fallbackData, starred, "1", "150.0 m\\U+00B2"), "wrong area stamp for"],
    ];
    // Each code the writer escapes, put back as the plan wrote it.
    const codes = pageOf("control-codes");
    const codeData = linesOf(codes);
    const unescaped = (kind: string, written: string, raw: string): string[] => {
      const at = recordsOf(codeData, "ENTITIES", kind).find((i) => groupIn(codeData, i, "1")?.value === written);
      if (at === undefined) throw new Error(`no ${kind} reads ${written}`);
      return setGroup(codeData, at, "1", raw);
    };
    faults.push(
      ["raw-degree", codes, unescaped("TEXT", "20%%%%%%d", "20%%d"), "wrong room name for r0"],
      ["raw-caret", codes, unescaped("TEXT", "a^ Jb", "a^Jb"), "wrong room name for r4"],
      ["raw-escape", codes, unescaped("TEXT", "\\U+005CU+0041", "\\U+0041"), "wrong room name for r8"],
      ["wrong-override", codes, unescaped("DIMENSION", "9000", "9001"), mismatch],
      ["raw-dim-degree", codes, unescaped("DIMENSION", "20%%%%%%d", "20%%d"), mismatch],
      ["raw-measure", codes, unescaped("DIMENSION", "<{}>", "<>"), mismatch],
      ["raw-braces", codes, unescaped("DIMENSION", "\\{a\\}", "{a}"), mismatch],
    );
    // The extents, the opening view and a doorway closed by the cover's outline, as the writer left them before.
    const doorways = pageOf("doorways");
    const doorData = linesOf(doorways);
    const wallLine = firstRecord(doorData, "ENTITIES", "LINE");
    const [gapA, gapB] = doorways.expected.gaps[0]!;
    const closing = Object.entries({
      "5": "FFFF",
      "8": "A-DOOR",
      "10": gapA![0],
      "20": gapA![1],
      "11": gapB![0],
      "21": gapB![1],
    })
      .reduce((text, [code, value]) => setGroup(text, wallLine, code, String(value)), doorData)
      .slice(wallLine, nextEntity(doorData, wallLine));
    const view = firstRecord(doorData, "TABLES", "VPORT");
    const layoutRow = firstRecord(doorData, "OBJECTS", "LAYOUT");
    faults.push(
      ["stale-extents", doorways, setHeader(doorData, "$EXTMAX", "8000"), "wrong extents, right"],
      ["loose-extents", doorways, setHeader(doorData, "$EXTMAX", "10000"), "wrong extents, right 10000"],
      ["empty-layout", doorways, setGroup(doorData, layoutRow, "15", "-1e+20"), "the Model layout's extents"],
      ["stale-view", doorways, setGroup(doorData, view, "40", "1000"), "the opening view does not hold the drawing"],
      [
        "closed-doorway",
        doorways,
        [...doorData.slice(0, wallLine), ...closing, ...doorData.slice(wallLine)],
        "a line closes the doorway",
      ],
    );
    const damaged = faults.map(([name, page, text]) => ({ ...page, name, dxf: plantFile(name, text) }));
    const damagedList = join(dir, "damaged.json");
    writeFileSync(damagedList, JSON.stringify(damaged));
    const negative = readback("check", damagedList);
    const messages = negative.stdout.split("\n");
    for (const [name, , , expected] of faults) {
      const failure = messages.find((line) => line.startsWith(`FAIL ${name}: ${expected}`));
      if (negative.status !== 1 || !failure) {
        console.error(
          `FAIL check:dxf: expected ${name} to fail with "${expected}"\n${negative.stdout}${negative.stderr}`,
        );
        return 1;
      }
      refusals.push(`plant ${name} refused: ${failure}`);
    }

    // Plant the remaining faults on a page with a pattern HATCH and no name-only allowance.
    const runReadback = (list: string): string => readback("check", list).stdout;
    const target = pages.find(
      (p) => !p.name_only && !p.name.endsWith(" (default)") && bareHatch(readFileSync(p.dxf, "utf8").split("\n")),
    )!;
    const targetLines = readFileSync(target.dxf, "utf8").split("\n");
    const lost = unweighted(targetLines);
    const bare = bareHatch(targetLines)!;
    if (bare.vacuous) {
      console.error(`FAIL check:dxf: ${target.name}'s first pattern HATCH has no definition lines to strip`);
      return 1;
    }
    const hatchAt = bare.at;
    const lineAt = firstRecord(targetLines, "ENTITIES", "LINE");
    const layer0 = recordsOf(targetLines, "TABLES", "LAYER").find((i) => groupIn(targetLines, i, "2")?.value === "0");
    if (layer0 === undefined) {
      console.error(`FAIL check:dxf: ${target.name} declares no layer "0" to plant on`);
      return 1;
    }
    const pagePlants: Array<[string, string[], string]> = [
      ["unweighted-layer", lost.text, `layer "${lost.layer}" has no lineweight (370)`],
      ["bare-hatch", bare.text, "(not a page that may hold one by name alone)"],
      // A scale past the range written into the file is no licence to go by name alone.
      [
        "bare-hatch-huge-scale",
        setGroup(bare.text, hatchAt, "41", String(MODEL_RANGE_MM)),
        `(not a page that may hold one by name alone), e.g. ${groupIn(targetLines, hatchAt, "2")!.value} at scale ${MODEL_RANGE_MM}`,
      ],
      ["unweighted-hatch", dropGroup(targetLines, hatchAt, "370"), "have no lineweight (370) of their own"],
      // Its pattern made finer until it draws 5 % more short lines than the bound, so a check that
      // compared against another number fails.
      ["dense-hatch", denserTo(targetLines, hatchAt, MAX_HATCH_SEGMENTS * 1.05), "draw more than"],
      [
        "undeclared-layer",
        setGroup(targetLines, lineAt, "8", "NO-SUCH-LAYER"),
        'on layer "NO-SUCH-LAYER", which the LAYER table does not declare',
      ],
      [
        "no-layer-0",
        [...targetLines.slice(0, layer0), ...targetLines.slice(nextEntity(targetLines, layer0))],
        'the LAYER table declares no layer "0"',
      ],
      ["lwdisplay-0", setHeader(targetLines, "$LWDISPLAY", "0"), "$LWDISPLAY is 0, not 1"],
      ["audit-fix", badColour(targetLines), "fixes a reader has to make"],
    ];
    // And one on a default-output page, so its read-back is proved able to fail too.
    const targetDefault = pages.find((p) => p.name === `${target.name} (default)`)!;
    const defaultLines = readFileSync(targetDefault.dxf, "utf8").split("\n");
    if (
      !plant(
        "read-back-default-audit-fix",
        runReadback,
        { ...targetDefault, dxf: plantFile("read-back-default-audit-fix", badColour(defaultLines)) },
        "fixes a reader has to make",
      )
    )
      return 1;
    for (const [label, text, expected] of pagePlants)
      if (
        !plant(`read-back-${label}`, runReadback, { ...target, dxf: plantFile(`read-back-${label}`, text) }, expected)
      )
        return 1;
    // And 5 % within the bound the same hatch passes: the bound is the writer's, not a looser one.
    const within = {
      ...target,
      dxf: plantFile("read-back-dense-within", denserTo(targetLines, hatchAt, MAX_HATCH_SEGMENTS * 0.95)),
    };
    const withinList = join(dir, "plant-read-back-dense-within.json");
    writeFileSync(withinList, JSON.stringify([within]));
    // It must be read and pass outright: exit 0 and the densest-hatch line for this page, not merely
    // no refusal (a crash prints none).
    const withinRun = readback("check", withinList);
    const read = withinRun.stdout.split("\n").some((l) => l.startsWith(`densest pattern HATCH: ${target.name},`));
    if (withinRun.status !== 0 || !read) {
      console.error(
        `FAIL check:dxf: a hatch 5 % within the bound did not pass the read-back:\n${withinRun.stdout}${withinRun.stderr}`,
      );
      return 1;
    }
    refusals.push("plant read-back-dense-within passed: a hatch at 95 % of the bound is not refused");
    // The other half of the name-alone rule: on the one page that may hold such a hatch, a pattern it
    // names whose definition fits the range must still carry its lines (sand's, stripped here).
    const quarryPage = pages.find((p) => p.name === "quarry")!;
    const sand = bareHatch(readFileSync(quarryPage.dxf, "utf8").split("\n"), "AR-SAND");
    if (!sand || sand.vacuous) {
      console.error("FAIL check:dxf: the quarry has no AR-SAND hatch with lines to strip");
      return 1;
    }
    const inRange = { ...quarryPage, name_only: [...(quarryPage.name_only ?? []), "AR-SAND"] };
    if (
      !plant(
        "read-back-bare-hatch-in-range",
        runReadback,
        { ...inRange, dxf: plantFile("read-back-bare-hatch-in-range", sand.text) },
        "(its definition fits the modelling range), e.g. AR-SAND",
      )
    )
      return 1;
    const whole = readPages("pages", pages);
    if (!whole.run) {
      console.error(`FAIL check:dxf: ${whole.refused}`);
      return 1;
    }
    const { file: pageList, run: back } = whole;
    process.stdout.write(back.stdout);
    process.stderr.write(back.stderr);
    for (const line of refusals) console.log(line);

    // The readers whose licences are not cleared for CI: local only, and skipped out loud.
    const local = (env: string, mode: string, label: string): number => {
      const exe = process.env[env];
      if (process.env.CI) {
        console.log(`skipped ${label}: local only, never under CI`);
        return 0;
      }
      if (!exe) {
        console.log(`\n*** SKIPPED ${label}: ${env} is not set (local only, docs/testing.md) ***\n`);
        return 0;
      }
      if (!existsSync(exe)) {
        console.error(`FAIL check:dxf: ${env} names ${exe}, which does not exist`);
        return 1;
      }
      const l = readback(mode, pageList, exe, join(dir, mode), ...(mode === "acad" ? [report] : []));
      process.stdout.write(l.stdout);
      process.stderr.write(l.stderr);
      return l.status ?? 1;
    };
    const oda = local("ARCHLANG_ODA", "oda", "the ODA File Converter round trip");
    const acad = local("ARCHLANG_ACCORECONSOLE", "acad", "AutoCAD's console");
    return [r.status ?? 1, back.status ?? 1, oda, acad].some((s) => s !== 0) ? 1 : 0;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

process.exitCode = main();
