/**
 * The DXF through an independent reader: `npm run check:dxf`, the driver of `e2e/dxf_check.py`.
 *
 * Every example, every storey, and a plan that holds each door and window kind, are written twice:
 * as the file `toDxf` writes, and with no blocks, which is what a Scene with no `parts` writes. ezdxf
 * reads both and has to explode the first into the second. What the plan holds comes from
 * `describe()`, never from the file or the Scene, so the check cannot agree with itself.
 *
 * Before anything else it proves it can fail: a file with one INSERT removed has to be refused.
 *
 * Then the read-back (`e2e/dxf_readback.py`): every page of every example, showcase plan and case, as
 * a strict CAD reader takes it (an audit with nothing to fix, valid layer lineweights, `$LWDISPLAY`,
 * every layer declared, pattern HATCH with their definition lines), and each page drawn by ezdxf at
 * absolute lineweights at the plan's scale into an HTML report beside the compiler's SVG
 * (`--report <dir>`, else `archlang-dxf-report` in the OS temp directory). It proves it can fail too:
 * a layer with its lineweight removed, and a pattern HATCH with its definition lines removed, have to
 * be refused. Two more readers are local only, never in CI (their licences are not cleared): the ODA
 * File Converter round trip through DWG when `ARCHLANG_ODA` names `ODAFileConverter.exe`, and
 * AutoCAD's own engine when `ARCHLANG_ACCORECONSOLE` names the `accoreconsole.exe` of DWG TrueView.
 * Unset, each is skipped with a line that says so.
 *
 * The reader is `$ARCHLANG_DXF_PYTHON`, else `python3`, else `python`, run with `-I`. With no ezdxf
 * the check fails under `CI` and says so loudly otherwise, exiting 0 (docs/testing.md §4). To
 * install it: `python -m venv <dir>`, `<dir>/bin/pip install -r e2e/requirements.txt`, and point
 * `ARCHLANG_DXF_PYTHON` at that interpreter. `-I` ignores `PYTHONPATH` and the user site.
 */

import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { compile, describe, SHEET_MM, type Scene, toDxf } from "../src/index.js";
import { makeNodeWorld } from "../src/cli/io.js";
import { MODEL_RANGE_MM } from "../src/num-format.js";
import { CATALOG_CATEGORIES } from "../src/fixtures-catalog.js";
import { DOOR_KINDS, WINDOW_KINDS } from "../src/grammar/tokens.js";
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

interface Row {
  name: string;
  dxf: string;
  flat: string;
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
  /** The modelling range (`MODEL_RANGE_MM`): the one reason a pattern HATCH may go without its lines. */
  model_range: number;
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
 * The file with the first pattern HATCH's definition lines removed and their count set to 0. Where the
 * writer writes none, the planted file is the file itself (`vacuous`), and the refusal it earns is the
 * one the file already earns.
 */
function bareHatch(lines: readonly string[]): { text: string[]; vacuous: boolean } | undefined {
  for (const section of ["ENTITIES", "BLOCKS"]) {
    for (const at of recordsOf(lines, section, "HATCH")) {
      if (groupIn(lines, at, "70")?.value.trim() !== "0") continue;
      const count = groupIn(lines, at, "78");
      if (!count) continue;
      let stop = count.line + 2;
      while (stop + 1 < lines.length && PATTERN_LINE_CODES.has(lines[stop]!)) stop += 2;
      const text = [...lines.slice(0, count.line), "78", "0", ...lines.slice(stop)];
      return { text, vacuous: stop === count.line + 2 && count.value.trim() === "0" };
    }
  }
  return undefined;
}

/** The value of `--report <dir>`, else a directory in the OS temp directory. */
function reportDir(): string {
  const at = process.argv.indexOf("--report");
  return at >= 0 && process.argv[at + 1] ? process.argv[at + 1]! : join(tmpdir(), "archlang-dxf-report");
}

/** What a storey's facts say it draws as a block. */
const blockCount = (f: Pick<Facts, "doors" | "windows" | "furniture">): number =>
  f.doors.length + f.windows.length + f.furniture.filter((p) => CATALOG_CATEGORIES.includes(p.category)).length;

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
  const dir = mkdtempSync(join(tmpdir(), "archlang-dxf-"));
  try {
    const rows: Row[] = [];
    const pages: Page[] = [];
    const report = reportDir();
    mkdirSync(report, { recursive: true });
    /** A page for the read-back; `dxf` is the file already written for it, if any. */
    const addPage = (name: string, scene: Scene, svg: string, facts: Facts, dxf?: string): void => {
      const slug = `${pages.length}-${name.replace(".arch", "").replace(/[^A-Za-z0-9]+/g, "-")}`;
      const file = dxf ?? join(dir, `page-${pages.length}.dxf`);
      if (!dxf) writeFileSync(file, toDxf(scene));
      const svgFile = join(report, `${slug}.svg`);
      writeFileSync(svgFile, svg);
      pages.push({ name, slug, dxf: file, svg: svgFile, ...drawnAt(facts, scene), model_range: MODEL_RANGE_MM });
    };
    const add = (name: string, scene: Scene, facts: Pick<Facts, "doors" | "windows" | "furniture">): void => {
      const dxf = join(dir, `${rows.length}.dxf`);
      const flat = join(dir, `${rows.length}.flat.dxf`);
      writeFileSync(dxf, toDxf(scene));
      writeFileSync(flat, toDxf({ ...scene }));
      const dimensions = scene.parts?.filter((p) => p.t === "dimension").length ?? 0;
      rows.push({ name, dxf, flat, inserts: blockCount(facts), dimensions });
    };
    const world = makeNodeWorld("examples");
    const plans = readdirSync("examples")
      .filter((f) => f.endsWith(".arch"))
      .sort()
      .map((f) => ({ name: f, src: readFileSync(join("examples", f), "utf8") }));
    // What the examples may not hold: every door and window kind, a corner window, and a sheet with a
    // decimal comma, which belongs in a TEXT and a DIMENSION's text and never in a number.
    const cases = [
      { name: "every-kind", src: everyKind() },
      { name: "corner-window", src: readFileSync("test/fixtures/corner-window/corner-window.arch", "utf8") },
      { name: "window-kinds", src: readFileSync("test/fixtures/window-kinds/window-kinds.arch", "utf8") },
      { name: "decimal-comma", src: everyWord('  sheet text { decimal "," }') },
    ];
    for (const { name, src } of [...plans, ...cases]) {
      const c = compile(src, { noCache: true, world });
      const errors = c.diagnostics.filter((d) => d.severity === "error");
      if (errors.length > 0) throw new Error(`${name}: ${errors[0]?.code} ${errors[0]?.message}`);
      const facts = describe(src, { world });
      if (c.pages)
        for (const p of c.pages) {
          add(`${name} L${p.level}`, p.scene, facts.levels![c.pages.indexOf(p)]!);
          addPage(`${name} L${p.level}`, p.scene, p.svg, facts, rows.at(-1)!.dxf);
        }
      else {
        add(name, c.scene!, facts);
        addPage(name, c.scene!, c.svg, facts, rows.at(-1)!.dxf);
      }
    }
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
      { name: "quarry", src: quarry },
    ];
    for (const { name, src } of readbackOnly) {
      const c = compile(src, { noCache: true, world: showcaseWorld });
      const errors = c.diagnostics.filter((d) => d.severity === "error");
      if (errors.length > 0) throw new Error(`${name}: ${errors[0]?.code} ${errors[0]?.message}`);
      const facts = describe(src, { world: showcaseWorld });
      if (c.pages) for (const p of c.pages) addPage(`${name} L${p.level}`, p.scene, p.svg, facts);
      else addPage(name, c.scene!, c.svg, facts);
    }

    const run = (manifest: string) => spawnSync(python, ["-I", CHECK, manifest], { encoding: "utf8" });

    // The plants. A file that has lost an INSERT, or whose block stands a millimetre off, has to be
    // refused by name, or a green below means nothing. A refusal is a FAIL line, never a crash.
    const planted = rows.find((r) => r.inserts > 0)!;
    const lines = readFileSync(planted.dxf, "utf8").split("\n");
    const at = insertAt(lines);
    const stop = nextEntity(lines, at);
    const plants: Array<[string, string[]]> = [
      ["lost", [...lines.slice(0, at), ...lines.slice(stop)]],
      ["moved", nudged(lines, at)],
    ];
    const refusals: string[] = [];
    for (const [name, text] of plants) {
      const dxf = join(dir, `plant-${name}.dxf`);
      const list = join(dir, `plant-${name}.json`);
      writeFileSync(dxf, text.join("\n"));
      writeFileSync(list, JSON.stringify([{ ...planted, dxf }]));
      const refused = run(list)
        .stdout.split("\n")
        .find((l) => l.startsWith("FAIL"));
      if (!refused) {
        console.error(`FAIL check:dxf: the ${name} plant passed: the check cannot fail`);
        return 1;
      }
      refusals.push(`plant ${name} refused: ${refused}`);
    }

    const manifest = join(dir, "manifest.json");
    writeFileSync(manifest, JSON.stringify(rows));
    const r = run(manifest);
    process.stdout.write(r.stdout);
    process.stderr.write(r.stderr);
    for (const line of refusals) console.log(line);

    // The read-back, and its plants: a layer that lost its lineweight and a pattern HATCH that lost
    // its definition lines have to be refused by name.
    const readback = (...args: string[]) =>
      spawnSync(python, ["-I", READBACK, ...args], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
    const target = pages.find((p) => bareHatch(readFileSync(p.dxf, "utf8").split("\n")))!;
    const targetLines = readFileSync(target.dxf, "utf8").split("\n");
    const lost = unweighted(targetLines);
    const bare = bareHatch(targetLines)!;
    const pagePlants: Array<[string, string[], string]> = [
      ["unweighted-layer", lost.text, `layer "${lost.layer}" has no lineweight (370)`],
      ["bare-hatch", bare.text, "have no definition lines"],
    ];
    const pageRefusals: string[] = [];
    for (const [name, text, expected] of pagePlants) {
      const dxf = join(dir, `plant-${name}.dxf`);
      const list = join(dir, `plant-${name}.json`);
      writeFileSync(dxf, text.join("\n"));
      writeFileSync(list, JSON.stringify([{ ...target, dxf }]));
      const refused = readback("check", list)
        .stdout.split("\n")
        .find((l) => l.startsWith("FAIL") && l.includes(expected));
      if (!refused) {
        console.error(`FAIL check:dxf: the ${name} plant passed the read-back: it cannot fail`);
        return 1;
      }
      const note = name === "bare-hatch" && bare.vacuous ? " (the file as written has none to remove)" : "";
      pageRefusals.push(`plant ${name} refused${note}: ${refused}`);
    }
    const pageList = join(dir, "pages.json");
    writeFileSync(pageList, JSON.stringify(pages));
    const back = readback("check", pageList, report);
    process.stdout.write(back.stdout);
    process.stderr.write(back.stderr);
    for (const line of pageRefusals) console.log(line);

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
