/**
 * The WoFlV area table on the sheet (card RM9.75; owner rulings RM-D189 and RM-D251; RM-D250, delegated by the owner):
 * `compile(src, { overlays: ["woflv"] })` and `archlang compile --overlay woflv` print, on each storey's page, a
 * separate "WoFlV AREAS" table at the end of the table row (`src/overlays/woflv-table.ts`), which prints
 * `describe --facts woflv` and computes nothing of its own.
 *
 * Held here:
 *   - the 6 m × 4 m renovation pair (`test/fixtures/roof-planes/gable-room.arch`, and raised 0.50 m) read back from
 *     the SVG text, without paper, on A4 at 1:50 and beside a ROOM SCHEDULE: 12.00/8.00/4.00/16.00 m² before,
 *     16.00/8.00/0.00/20.00 m² after;
 *   - the drawing law with the option ON, over every row of the woflv law (`test/helpers/woflv-law.ts`): each
 *     page's Scene is the Scene without it plus table nodes at its end, every other Scene field equal but the
 *     page's size (`width`/`height`, the margins of a page without paper, the page of a sheet); the SVG with the
 *     `A-AREA-WOFL` group cut out is the SVG without the option drawn on the grown page, byte for byte, and every
 *     group of the SVG without it (the ROOM SCHEDULE and every other table included) is in the SVG with it, byte
 *     for byte, and line for line only the root element (the page's size), its background rect and the area-basis
 *     footer at its foot differ (RM-D251); the diagnostics are the same; every cell is the `describe()` fact's figure
 *     (in the plan's `sheet text` words and decimal mark) or a withheld marker, each marker used is footnoted; the
 *     table meets no node already on the page (a pinned label among them), no other table, the title block or the
 *     scale bar, and stays on the page; it draws no more than its budget;
 *   - a label pinned below the building, a round room the measurement leaves out, the plan's `sheet text`;
 *   - RM-D241's bookkeeping, as for the headroom lines: the DXF, handles included, differs only in `$HANDSEED`,
 *     the LAYER count and the new rows (numbered after every other handle, the headroom lines' included); the
 *     PDF's operators are those without it plus the table run after everything else;
 *   - `describe()`/`lint()` never learn the option (the Scene `lint()` reads is the one offered before the table),
 *     and the playground's cardless compile never draws it;
 *   - with the headroom lines too: the lines, then the table, each as alone;
 *   - every storey of a two-storey plan its own table; no table where no lining reaches a room;
 *   - the CLI flag.
 * The option OFF: `test/woflv-table-byte-identity.test.ts` (DXF and PDF, measured before the table) and
 * `test/woflv-byte-identity.test.ts` (SVG, `describe()`, `lint()`), over the same rows.
 */

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { inflateSync } from "node:zlib";
import { describe as suite, expect, it } from "vitest";
import {
  clearCache,
  compile,
  describe,
  lint,
  resolvePlan,
  type CompileResult,
  type Scene,
  type SceneNode,
  type WoflvFacts,
} from "../src/index.js";
import { makeNodeWorld } from "../src/cli/io.js";
import { renderSvg } from "../src/backends/svg.js";
import { chromeBandBottom } from "../src/chrome-layout.js";
import { toDxf } from "../src/export/dxf.js";
import type { ResolvedPlan, RRoof, RRoom } from "../src/ir.js";
import { roomRing } from "../src/geometry/room-ring.js";
import { HEADROOM_LAYER } from "../src/overlays/headroom.js";
import {
  WOFLV_CAPTION,
  WOFLV_HEADINGS,
  WOFLV_NOTES,
  WOFLV_TABLE_LAYER,
  woflvTableUnits,
} from "../src/overlays/woflv-table.js";
import { primBBox } from "../src/label-placement.js";
import { memoScene } from "../src/scene-memo-read.js";
import { MAX_SHEET_WORD, type SheetText, sheetText } from "../src/sheet-text.js";
import { charsIn, clip, COL_NAME } from "../src/sheet-tables.js";
import { dxfDeclaredLayers } from "./helpers/dxf.js";
import { woflvLawRows } from "./helpers/woflv-law.js";
import { runArch } from "./helpers/cli.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const GABLE = readFileSync(join(ROOT, "test/fixtures/roof-planes/gable-room.arch"), "utf8").replace(/\r\n/g, "\n");
const RAISED = GABLE.replace("eaves 600 ceiling 500", "eaves 1000 ceiling 1000");
const ON = { overlays: ["woflv"] } as const;
const PAPER = (src: string) => src.replace("  units mm\n", "  units mm\n  paper A4 landscape\n  scale 1:50\n");
const TABLES = (src: string) => src.replace("  units mm\n", "  units mm\n  schedule rooms\n  legend\n");
const BOW = "  wall id=bow partition thickness 200 { (2000,2000) arc (4000,2000) radius 1000 cw }";

const pagesOf = (r: CompileResult): { svg: string; scene: Scene; level?: number }[] =>
  r.pages ? r.pages.map((p) => ({ svg: p.svg, scene: p.scene, level: p.level })) : [{ svg: r.svg, scene: r.scene! }];
const tableNodes = (s: Scene): SceneNode[] => s.nodes.filter((n) => n.layerName === WOFLV_TABLE_LAYER);
const textsOf = (nodes: readonly SceneNode[]): string[] =>
  nodes.flatMap((n) => (n.prim.t === "text" ? [n.prim.value] : []));

/** The SVG's `<g id="…">` groups by id (sliced by index: no lazy regex over compiler output). */
function groups(svg: string): Map<string, string> {
  const out = new Map<string, string>();
  for (let at = svg.indexOf('<g id="'); at >= 0; ) {
    const id = svg.slice(at + 7, svg.indexOf('"', at + 7));
    const end = svg.indexOf("</g>\n", at) + "</g>\n".length;
    out.set(id, svg.slice(at, end));
    at = svg.indexOf('<g id="', end);
  }
  return out;
}

/** The SVG with the table's group cut out. */
function withoutTableGroup(svg: string): string {
  const g = groups(svg).get(WOFLV_TABLE_LAYER);
  return g === undefined ? svg : svg.replace(g, "");
}

/**
 * What differs, line by line, between the SVG without the option and the SVG with it less the table's group,
 * each line named: `svg` (the root element: its size and viewBox), `background` (the page's background rect), `footer`
 * (the area-basis note at the page's foot), else the line itself. Lines that are the same are left out.
 */
function pageLinesMoved(off: string, on: string): string[] {
  const a = off.split("\n");
  const b = withoutTableGroup(on).split("\n");
  if (a.length !== b.length) return [`line count ${a.length} -> ${b.length}`];
  // The background: the page's rect before the first layer group; the footer: a `<text>` after the last one.
  const firstGroup = a.findIndex((l) => l.startsWith("<g "));
  const groupsEnd = a.lastIndexOf("</g>");
  const name = (l: string, i: number): string =>
    i === 0 && l.startsWith("<svg ")
      ? "svg"
      : l.startsWith("<rect ") && i < firstGroup
        ? "background"
        : i > groupsEnd && l.startsWith("<text ")
          ? "footer"
          : l;
  return a.flatMap((l, i) => (l === b[i] ? [] : [name(l, i) === name(b[i]!, i) ? name(l, i) : `${l} -> ${b[i]}`]));
}

/** The text of each `<text>` in the table's group, in order. */
function svgTexts(svg: string): string[] {
  const g = groups(svg).get(WOFLV_TABLE_LAYER) ?? "";
  return g
    .split("\n")
    .filter((l) => l.startsWith("<text "))
    .map((l) => l.slice(l.indexOf(">") + 1, l.lastIndexOf("</text>")));
}

/** Give `scene` (a Scene without the option) the page `grown` stands on: its size, margins and sheet page. */
function onPageOf(scene: Scene, grown: Scene): Scene {
  scene.width = grown.width;
  scene.height = grown.height;
  if (grown.chrome) scene.chrome = { ...scene.chrome!, margin: grown.chrome.margin };
  if (grown.sheet) scene.sheet = { ...scene.sheet!, page: grown.sheet.page, grown: grown.sheet.grown };
  return scene;
}

/** A Scene's fields but its nodes and its page's size. */
function rest(s: Scene): Record<string, unknown> {
  const { nodes: _n, width: _w, height: _h, chrome, sheet, ...others } = s;
  return {
    ...others,
    chrome: chrome && { ...chrome, margin: undefined },
    sheet: sheet && { ...sheet, page: undefined, grown: undefined },
  };
}

type Box = { x0: number; y0: number; x1: number; y1: number };
const boxOf = (nodes: readonly SceneNode[]): Box => {
  const frame = nodes[0]!.prim;
  if (frame.t !== "polygon") throw new Error("the table starts with its frame");
  const xs = frame.pts.map((p) => p.x);
  const ys = frame.pts.map((p) => p.y);
  return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
};
const meets = (a: Box, b: Box): boolean => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;

/** The box a node's ink fills: its `primBBox`, a line's two ends. */
function inkBox(p: SceneNode["prim"]): Box | undefined {
  if (p.t === "line") {
    const [x0, x1] = [Math.min(p.a.x, p.b.x), Math.max(p.a.x, p.b.x)];
    return { x0, y0: Math.min(p.a.y, p.b.y), x1, y1: Math.max(p.a.y, p.b.y) };
  }
  const b = primBBox(p);
  return b ? { x0: b.x, y0: b.y, x1: b.x + b.w, y1: b.y + b.h } : undefined;
}

/**
 * Does a roof's ceiling lining on the storey reach the room? Read from the resolved storey itself: the box of
 * each roof's `ceiling` surface against the room's ring's box (sharing an interior point).
 */
function reachedByLining(ir: ResolvedPlan, id: string): boolean {
  const room = ir.elements.find((e): e is RRoom => e.kind === "room" && e.id === id)!;
  const box = (pts: readonly { x: number; y: number }[]): Box => ({
    x0: Math.min(...pts.map((p) => p.x)),
    y0: Math.min(...pts.map((p) => p.y)),
    x1: Math.max(...pts.map((p) => p.x)),
    y1: Math.max(...pts.map((p) => p.y)),
  });
  const r = box(roomRing(room));
  return ir.elements.some(
    (e) =>
      e.kind === "roof" && ((e as RRoof).surfaces ?? []).some((s) => s.kind === "ceiling" && meets(r, box(s.ring))),
  );
}

/**
 * What the table must print for one storey's fact, read from `describe()`, the storey's roofs and the plan's
 * `sheet text` alone: every text, in order. A storey prints one when a lining reaches a room: one has bands,
 * or one left out of the measurement (withheld for coverage, but not for `no-lining` or `roof-outline`) under a roof's
 * ceiling lining.
 */
function expectedTexts(
  f: WoflvFacts,
  names: Map<string, string>,
  words: SheetText,
  ir: ResolvedPlan,
): string[] | undefined {
  const lined = f.rooms.some(
    (r) =>
      r.bands !== undefined ||
      (r.withheld === "coverage" &&
        !r.withheld_by!.some((w) => w === "no-lining" || w === "roof-outline") &&
        reachedByLining(ir, r.id)),
  );
  if (!lined) return undefined;
  const n = (x: number) => words.num(x.toFixed(2));
  let roomBudget = false;
  let totalBudget = false;
  const used = new Set<string>();
  const m = (k: string): string => {
    used.add(k);
    if (k === "budget") return "(b)";
    return { use: "(u)", deduction: "(d)", coverage: "(c)", overlap: "(o)", rooms: "(t)" }[k]!;
  };
  const rows = f.rooms.flatMap((r) => {
    const budget = r.withheld === "coverage" && r.withheld_by!.includes("budget");
    if (budget) roomBudget = true;
    const why = budget ? "budget" : r.withheld;
    return [
      clip(names.get(r.id) ?? r.id, charsIn(COL_NAME)),
      ...(r.bands
        ? [n(r.bands.from_2_m2), n(r.bands.from_1_to_2_m2), n(r.bands.under_1_m2)]
        : [m(why ?? "coverage"), m(why ?? "coverage"), m(why ?? "coverage")]),
      r.counted_m2 !== undefined ? n(r.counted_m2) : m(why!),
    ];
  });
  const t = f.totals;
  const tot = (v: number | undefined) => {
    if (v !== undefined) return n(v);
    if (f.totals_withheld === "budget") totalBudget = true;
    return m(f.totals_withheld!);
  };
  const total = [
    clip(words.word("total"), charsIn(COL_NAME)),
    ...[t.from_2_m2, t.from_1_to_2_m2, t.under_1_m2, t.counted_m2].map(tot),
  ];
  const notes = [
    ...(used.has("use") ? [WOFLV_NOTES.use] : []),
    ...(used.has("deduction") ? [WOFLV_NOTES.deduction] : []),
    ...(used.has("coverage") ? [WOFLV_NOTES.coverage] : []),
    ...(roomBudget && totalBudget
      ? [WOFLV_NOTES.budgetBoth]
      : roomBudget
        ? [WOFLV_NOTES.budgetRoom]
        : totalBudget
          ? [WOFLV_NOTES.budget]
          : []),
    ...(used.has("overlap") ? [WOFLV_NOTES.overlap] : []),
    ...(used.has("rooms") ? [WOFLV_NOTES.rooms] : []),
  ];
  return [WOFLV_CAPTION, words.word("name"), ...WOFLV_HEADINGS, ...rows, ...total, ...notes];
}

suite("the 6 m × 4 m renovation pair, read back from the SVG text", () => {
  for (const [name, wrap] of [
    ["without paper", (s: string) => s],
    ["on A4 at 1:50", PAPER],
    ["beside a ROOM SCHEDULE and a LEGEND", TABLES],
    ["beside the tables on A4 at 1:50", (s: string) => PAPER(TABLES(s))],
  ] as const) {
    it(`${name}: 12.00 / 8.00 / 4.00 / 16.00 m² before, 16.00 / 8.00 / 0.00 / 20.00 m² after`, () => {
      const head = [WOFLV_CAPTION, "NAME", "FROM 2 m", "1–2 m", "UNDER 1 m", "COUNTED (WoFlV)"];
      expect(svgTexts(compile(wrap(GABLE), ON).svg)).toEqual([
        ...head,
        ...["Attic", "12.00", "8.00", "4.00", "16.00"],
        ...["TOTAL", "12.00", "8.00", "4.00", "16.00"],
      ]);
      expect(svgTexts(compile(wrap(RAISED), ON).svg)).toEqual([
        ...head,
        ...["Attic", "16.00", "8.00", "0.00", "20.00"],
        ...["TOTAL", "16.00", "8.00", "0.00", "20.00"],
      ]);
      expect(compile(wrap(GABLE)).svg).not.toContain(WOFLV_TABLE_LAYER);
    });
  }

  it("the drawing's figures are the fact's: describe --facts woflv gives the same numbers", () => {
    for (const [src, row] of [
      [GABLE, [12, 8, 4, 16]],
      [RAISED, [16, 8, 0, 20]],
    ] as const) {
      const f = describe(src, { facts: ["woflv"] }).woflv!;
      const r = f.rooms[0]!;
      expect([r.bands!.from_2_m2, r.bands!.from_1_to_2_m2, r.bands!.under_1_m2, r.counted_m2]).toEqual(row);
    }
  });
});

suite("the drawing law with the option on, over the woflv law's rows", () => {
  const drawn: string[] = [];
  for (const row of woflvLawRows(ROOT)) {
    it(`${row.name}: only the table is added, at each page's end; only the page grows; every cell is describe()'s`, () => {
      const world = row.dir ? makeNodeWorld(row.dir) : undefined;
      const opts = world ? { world, noCache: true } : { noCache: true };
      const off = compile(row.src, opts);
      const on = compile(row.src, { ...opts, ...ON });
      expect(on.diagnostics).toEqual(off.diagnostics);
      if (off.errors.length > 0) return;
      const a = pagesOf(on);
      const b = pagesOf(off);
      expect(a.length).toBe(b.length);
      const d = describe(row.src, { ...(world ? { world } : {}), facts: ["woflv"] });
      const resolved = resolvePlan(row.src, world ? { world } : {});
      b.forEach((p, i) => {
        const s = a[i]!.scene;
        const n = p.scene.nodes.length;
        const table = s.nodes.slice(n);
        expect(table.every((x) => x.layerName === WOFLV_TABLE_LAYER)).toBe(true);
        expect(s.nodes.slice(0, n)).toEqual(p.scene.nodes);
        expect(rest(s)).toEqual(rest(p.scene));

        // The cells: describe()'s figures, or a marker and its footnote.
        const fact = a[i]!.level === undefined ? d.woflv! : d.levels!.find((l) => l.level === a[i]!.level)!.woflv!;
        const ir = resolved.levels.find((l) => l.level === a[i]!.level)?.ir ?? resolved.ir!;
        const names = new Map(
          ir.elements.filter((e): e is RRoom => e.kind === "room").map((r) => [r.id, r.label ?? r.id]),
        );
        const want = expectedTexts(fact, names, sheetText(ir.sheetText?.entries), ir);
        if (!want) {
          expect(table).toEqual([]);
          expect(a[i]!.svg).toBe(p.svg);
          expect(s.width).toBe(p.scene.width);
          expect(s.height).toBe(p.scene.height);
          return;
        }
        drawn.push(row.name);
        expect(textsOf(table)).toEqual(want);
        const marks = want.filter((t) => /^\([a-z]\) /.test(t)).length;
        expect(table.length).toBeLessThanOrEqual(woflvTableUnits(fact.rooms.length, marks));

        // Clear of every node already on the page (a label pinned below the building among them), every other
        // table, the title block and the scale bar's band; on the page.
        const box = boxOf(table);
        for (const x of p.scene.nodes) {
          const ink = inkBox(x.prim);
          if (ink) expect(meets(box, ink)).toBe(false);
        }
        const c = s.chrome!;
        const t = c.tables;
        const others = t ? [t.schedule, t.openings, t.outdoor, t.legend, t.notes].filter((x) => !!x) : [];
        for (const o of others)
          expect(meets(box, { x0: o!.x0, y0: o!.y0, x1: o!.x0 + o!.w, y1: o!.y0 + o!.h })).toBe(false);
        const tb = c.titleBlock;
        if (tb) expect(meets(box, { x0: tb.x0, y0: tb.y0, x1: tb.x0 + tb.w, y1: tb.y0 + tb.h })).toBe(false);
        if (!c.scaleBar.hidden) {
          const sb = c.scaleBar;
          expect(meets(box, { x0: sb.x0, y0: sb.y0, x1: sb.x0 + sb.barLen, y1: chromeBandBottom(c) })).toBe(false);
        }
        const bd = s.bounds;
        const page = s.sheet
          ? s.sheet.page
          : { x: bd.minX - c.margin.left, y: bd.minY - c.margin.top, w: s.width, h: s.height };
        expect(box.x0 >= page.x && box.y0 >= page.y).toBe(true);
        expect(box.x1 <= page.x + page.w && box.y1 <= page.y + page.h).toBe(true);
        expect(s.width >= p.scene.width && s.height >= p.scene.height).toBe(true);

        // The SVG: every group without it is in it, byte for byte (the ROOM SCHEDULE and every other table among
        // them); cut the table's group out and it is the drawing without the option, on the grown page.
        const ga = groups(a[i]!.svg);
        for (const [id, g] of groups(p.svg)) expect(ga.get(id)).toBe(g);
        expect([...ga.keys()].filter((k) => !groups(p.svg).has(k))).toEqual([WOFLV_TABLE_LAYER]);
        expect(withoutTableGroup(a[i]!.svg)).toBe(renderSvg(onPageOf(p.scene, s), {}));
        // RM-D251: past the table, only the page's size, its white background and the area-basis footer at its
        // foot may differ, line for line.
        expect(pageLinesMoved(p.svg, a[i]!.svg).every((k) => k === "svg" || k === "background" || k === "footer")).toBe(
          true,
        );
      });
    }, 30_000);
  }

  it("the rows draw a table somewhere: the law is not vacuous", () => {
    expect(new Set(drawn).size).toBeGreaterThanOrEqual(30);
  });
});

suite("withheld cells: a marker each, and a footnote for each marker", () => {
  it("an L stair on the hall's floor: (d) in the hall's counted cell, the bedroom in its notch counted; the band totals printed, the counted total (t)", () => {
    const L = woflvLawRows(ROOT).find((r) => r.name === "inline:woflv-l-stair")!.src;
    const texts = svgTexts(compile(L, ON).svg);
    const hall = texts.indexOf("Hall");
    expect(texts.slice(hall, hall + 10)).toEqual([
      "Hall",
      "8.82",
      "5.95",
      "2.98",
      "(d)",
      "Bedroom",
      "2.83",
      "1.95",
      "0.98",
      "3.80",
    ]);
    expect(texts.slice(texts.indexOf("TOTAL"), texts.indexOf("TOTAL") + 5)).toEqual([
      "TOTAL",
      "11.65",
      "7.90",
      "3.95",
      "(t)",
    ]);
    expect(texts.slice(-2)).toEqual([WOFLV_NOTES.deduction, WOFLV_NOTES.rooms]);
  });

  it("rooms that overlap: their figures printed, every total (o)", () => {
    const src = woflvLawRows(ROOT).find((r) => r.name === "inline:woflv-overlap")!.src;
    const texts = svgTexts(compile(src, ON).svg);
    const at = texts.indexOf("TOTAL");
    expect(texts.slice(at - 10, at)).toEqual([
      "Attic",
      "12.00",
      "8.00",
      "4.00",
      "16.00",
      "Bath",
      "2.00",
      "2.00",
      "0.00",
      "3.00",
    ]);
    expect(texts.slice(at)).toEqual(["TOTAL", "(o)", "(o)", "(o)", "(o)", WOFLV_NOTES.overlap]);
  });
});

suite("placement, rooms left out, and the plan's own words", () => {
  it("a room's name pinned below the building: the table moves clear of it and of its area stamp", () => {
    for (const wrap of [(x: string) => x, PAPER]) {
      const src = wrap(GABLE.replace('label "Attic"', 'label "Attic" at (500,6400)'));
      const off = compile(src, { noCache: true }).scene!;
      const on = compile(src, { ...ON, noCache: true }).scene!;
      const box = boxOf(tableNodes(on));
      const pinned = off.nodes.filter(
        (n) => n.prim.t === "text" && (n.prim.value === "Attic" || n.prim.value.endsWith("m²")),
      );
      expect(pinned.length).toBe(2);
      for (const n of off.nodes) {
        const ink = inkBox(n.prim);
        if (ink) expect(meets(box, ink)).toBe(false);
      }
      expect(box.y0).toBeGreaterThan(Math.max(...pinned.map((n) => inkBox(n.prim)!.y1)));
    }
  });

  it("explains why a curved partition withholds every band, without inventing a counted area", () => {
    // The open semicircle and its two square caps lie wholly in the 12 m² full-height strip.
    // Its footprint is π (1.1² − 0.9²) / 2 + 2 × 0.1 × 0.2 m², leaving 23.33 m² net.
    const src = GABLE.replace("  room id=attic", `${BOW}\n  room id=attic`);
    const d = describe(src, { facts: ["woflv"] });
    expect(d.rooms[0]!.net_area_m2).toBe(23.33);
    expect(d.woflv!.rooms).toEqual([{ id: "attic", withheld: "coverage", withheld_by: ["curved-wall"] }]);
    expect(d.woflv!.totals).toEqual({});
    expect(svgTexts(compile(src, ON).svg).slice(6)).toEqual([
      ...["Attic", "(a)", "(a)", "(a)", "(a)"],
      ...["TOTAL", "(t)", "(t)", "(t)", "(t)"],
      "(a) headroom measurement cannot subtract a nearby curved wall from the height bands",
      WOFLV_NOTES.rooms,
    ]);
  });

  it("distinguishes touching the curved band from crossing it in either sweep direction", () => {
    for (const wall of [BOW, BOW.replace(" cw", " ccw")]) {
      const src = GABLE.replace("  room id=attic", `${wall}\n  room id=attic`).replace(
        "at (-100,-100) size 6200x4200",
        "at (0,0) size 1900x4000",
      );
      const touch = svgTexts(compile(src, ON).svg);
      expect(touch.slice(6, 11)).toEqual(["Attic", "1.60", "4.00", "2.00", "3.60"]);
      expect(touch).not.toContain(WOFLV_NOTES.curvedWall);
      const cross = svgTexts(compile(src.replace("1900x", "1901x"), ON).svg);
      expect(cross.slice(6, 11)).toEqual(["Attic", "(a)", "(a)", "(a)", "(a)"]);
      expect(cross).toContain(WOFLV_NOTES.curvedWall);
    }
  });

  it("separates curved walls from other coverage failures and explains each marker once", () => {
    const src = GABLE.replace(
      '  room id=attic at (-100,-100) size 6200x4200 label "Attic" uses bedroom',
      `${BOW}
  room id=a at (0,0) size 3000x4000 label "A" uses bedroom
  room id=b at (3000,0) size 1500x4000 label "B" uses bedroom
  room id=c circle at (5200,2000) radius 500 label "C" uses bedroom`,
    );
    const on = compile(src, ON);
    expect(svgTexts(on.svg).slice(6)).toEqual([
      ...["A", "(a)", "(a)", "(a)", "(a)"],
      ...["B", "(a)", "(a)", "(a)", "(a)"],
      ...["C", "(c)", "(c)", "(c)", "(c)"],
      ...["TOTAL", "(t)", "(t)", "(t)", "(t)"],
      WOFLV_NOTES.coverage,
      WOFLV_NOTES.curvedWall,
      WOFLV_NOTES.rooms,
    ]);
    expect(tableNodes(on.scene!).length).toBeLessThanOrEqual(woflvTableUnits(3, 3));
  });

  it("a round room under a lining, which the measurement leaves out: its row prints (c), every total (t); nothing else is said", () => {
    const src = GABLE.replace(
      "room id=attic at (-100,-100) size 6200x4200",
      "room id=attic circle at (3000,2000) radius 1800",
    );
    const f = describe(src, { facts: ["woflv"] }).woflv!;
    expect(f.rooms).toEqual([{ id: "attic", withheld: "coverage", withheld_by: ["curved-room"] }]);
    const on = compile(src, ON);
    expect(svgTexts(on.svg).slice(6)).toEqual([
      ...["Attic", "(c)", "(c)", "(c)", "(c)"],
      ...["TOTAL", "(t)", "(t)", "(t)", "(t)"],
      WOFLV_NOTES.coverage,
      WOFLV_NOTES.rooms,
    ]);
    expect(on.diagnostics).toEqual(compile(src).diagnostics);
  });

  it("a round room with no roof over it, and plans with round rooms and no lining: no table, every output as without the option", async () => {
    const ROUND = `plan "Round" {\n  units mm\n  room id=hall circle at (3000,2000) radius 1800 label "Hall"\n}\n`;
    expect(describe(ROUND, { facts: ["woflv"] }).woflv!.rooms).toEqual([
      { id: "hall", withheld: "coverage", withheld_by: ["curved-room"] },
    ]);
    const plans = [
      ROUND,
      ...["aquarium", "hexagon-pavilion", "library"].map((n) => readFileSync(join(ROOT, `examples/${n}.arch`), "utf8")),
    ];
    const { toPdf } = HAS_PDFKIT ? await import("../src/export/pdf.js") : { toPdf: undefined };
    for (const src of plans) {
      const off = compile(src, { noCache: true });
      const on = compile(src, { ...ON, noCache: true });
      expect(on.diagnostics).toEqual(off.diagnostics);
      const a = pagesOf(on);
      const b = pagesOf(off);
      expect(a.map((p) => p.svg)).toEqual(b.map((p) => p.svg));
      expect(a.map((p) => toDxf(p.scene))).toEqual(b.map((p) => toDxf(p.scene)));
      if (toPdf) {
        for (const [i, p] of a.entries())
          expect(Buffer.from(await toPdf(p.scene)).equals(Buffer.from(await toPdf(b[i]!.scene)))).toBe(true);
      }
    }
  }, 30_000);

  it("uses the plan's WoFlV caption and four headings only with the overlay on", () => {
    const plain = PAPER(TABLES(GABLE));
    const src = plain.replace(
      "  wall id=shell",
      `  sheet text {
    woflv_areas "LIVING AREA"
    woflv_from_2 "HIGH" woflv_1_to_2 "MID" woflv_under_1 "LOW" woflv_counted "COUNTED"
  }
  wall id=shell`,
    );
    const off = compile(src);
    expect(off.errors).toEqual([]);
    expect(off.svg).toBe(compile(plain).svg);
    const on = compile(src, ON);
    expect(svgTexts(on.svg)).toEqual([
      ...["LIVING AREA", "NAME", "HIGH", "MID", "LOW", "COUNTED"],
      ...["Attic", "12.00", "8.00", "4.00", "16.00"],
      ...["TOTAL", "12.00", "8.00", "4.00", "16.00"],
    ]);
    expect(groups(on.svg).get("A-ANNO")).toBe(groups(off.svg).get("A-ANNO"));
  });

  it("prints exactly the original page for explicit English defaults", () => {
    const src = GABLE.replace(
      "  units mm",
      `  units mm
  sheet text {
    woflv_areas "WoFlV AREAS (m²)"
    woflv_from_2 "FROM 2 m" woflv_1_to_2 "1–2 m" woflv_under_1 "UNDER 1 m" woflv_counted "COUNTED (WoFlV)"
  }`,
    );
    expect(compile(src, ON).svg).toBe(compile(GABLE, ON).svg);
  });

  it("keeps maximum-length square characters inside the frame and each column", () => {
    const word = "表".repeat(MAX_SHEET_WORD);
    const src = GABLE.replace(
      "  units mm",
      `  units mm
  sheet text {
    woflv_areas "${word}" woflv_from_2 "${word}" woflv_1_to_2 "${word}"
    woflv_under_1 "${word}" woflv_counted "${word}"
  }`,
    );
    const table = tableNodes(compile(src, ON).scene!);
    const box = boxOf(table);
    const rules = table.flatMap(({ prim: p }) => (p.t === "line" && p.a.x === p.b.x ? [p.a.x] : []));
    const words = table.flatMap(({ prim: p }) => (p.t === "text" && p.value === word ? [p] : []));
    expect(rules).toHaveLength(4);
    expect(words).toHaveLength(5);
    const title = words[0]!;
    expect(title.at.x + MAX_SHEET_WORD * title.size).toBeLessThan(box.x1);
    for (const [i, heading] of words.slice(1).entries()) {
      expect(heading.at.x - MAX_SHEET_WORD * heading.size).toBeGreaterThan(rules[i]!);
      expect(heading.at.x).toBeLessThan(rules[i + 1] ?? box.x1);
    }
  });

  it("the plan's `sheet text`: its NAME and TOTAL words and its decimal comma", () => {
    const src = GABLE.replace(
      "  units mm\n",
      '  units mm\n  schedule rooms\n  sheet text { decimal "," total "SUMME" name "RAUM" }\n',
    );
    const r = compile(src, ON);
    expect(svgTexts(r.svg)).toEqual([
      ...[WOFLV_CAPTION, "RAUM", "FROM 2 m", "1–2 m", "UNDER 1 m", "COUNTED (WoFlV)"],
      ...["Attic", "12,00", "8,00", "4,00", "16,00"],
      ...["SUMME", "12,00", "8,00", "4,00", "16,00"],
    ]);
    expect(groups(r.svg).get("A-ANNO")).toContain(">SUMME</text>");
  });
});

/** A DXF's records: each group-0 code and the pairs after it, as `[code, value]`. */
function dxfRecords(dxf: string): string[][][] {
  const lines = dxf.split("\n");
  const out: string[][][] = [];
  for (let i = 0; i + 1 < lines.length; i += 2) {
    if (lines[i] === "0") out.push([]);
    out[out.length - 1]?.push([lines[i]!, lines[i + 1]!]);
  }
  return out;
}
const groupAt = (r: string[][], code: string): string | undefined => r.find(([c]) => c === code)?.[1];

suite("RM-D241: the DXF's bookkeeping", () => {
  it("handles included: only $HANDSEED, the LAYER count and the new rows differ; the new rows are numbered after every other handle", () => {
    for (const src of [GABLE, RAISED, PAPER(GABLE), TABLES(GABLE), PAPER(TABLES(GABLE))]) {
      for (const overlays of [["woflv"], ["headroom", "woflv"]] as const) {
        const scene = compile(src, { overlays, noCache: true }).scene!;
        const on = toDxf(scene);
        const before = overlays.length > 1 ? (["headroom"] as const) : ([] as const);
        const off = toDxf(onPageOf(compile(src, { overlays: before, noCache: true }).scene!, scene));
        expect(dxfDeclaredLayers(off)).not.toContain(WOFLV_TABLE_LAYER);
        const added = (r: string[][]) =>
          groupAt(r, "8") === WOFLV_TABLE_LAYER ||
          (groupAt(r, "0") === "LAYER" && groupAt(r, "2") === WOFLV_TABLE_LAYER);
        const rows = dxfRecords(on);
        const fresh = rows.filter(added);
        expect(fresh.length).toBeGreaterThan(20);
        const seedText = (dxf: string) => {
          const lines = dxf.split("\n");
          return lines[lines.indexOf("$HANDSEED") + 2]!;
        };
        const seed = (dxf: string) => parseInt(seedText(dxf), 16);
        const layerCount = (r: string[][][]) =>
          Number(groupAt(r.find((x) => groupAt(x, "0") === "TABLE" && groupAt(x, "2") === "LAYER")!, "70"));
        expect(layerCount(rows)).toBe(layerCount(dxfRecords(off)) + 1);
        const flat = (r: string[][][]) => r.flat().map(([c, v]) => `${c}\n${v}`);
        const x = flat(rows.filter((r) => !added(r)));
        const y = flat(dxfRecords(off));
        expect(x.length).toBe(y.length);
        const moved = x.flatMap((v, i) => (v === y[i] ? [] : [`${y[i]!.split("\n")[1]} -> ${v.split("\n")[1]}`]));
        expect(moved).toEqual([
          `${seedText(off)} -> ${seedText(on)}`,
          `${layerCount(dxfRecords(off))} -> ${layerCount(rows)}`,
        ]);
        const handles = fresh.map((r) => parseInt(groupAt(r, "5")!, 16)).sort((p, q) => p - q);
        expect(handles).toEqual(handles.map((_, i) => seed(off) + i));
        expect(seed(on)).toBe(seed(off) + fresh.length);
        // The table's text reads as drawn (DXF spells a non-ASCII character `\U+XXXX`).
        const texts = fresh
          .filter((r) => groupAt(r, "0") === "TEXT")
          .map((r) =>
            groupAt(r, "1")!.replace(/\\U\+([0-9A-F]{4})/g, (_, h: string) => String.fromCodePoint(parseInt(h, 16))),
          );
        expect(texts).toEqual(textsOf(tableNodes(scene)));
      }
    }
  });
});

/** The optional `pdfkit` probe, once at collection time (see `test/roof.test.ts`). */
async function hasPdfkit(): Promise<boolean> {
  try {
    await import("pdfkit" as string);
    return true;
  } catch {
    return false;
  }
}
const HAS_PDFKIT = await hasPdfkit();

/** The page's operator stream: the inflated stream that sets the page transform. */
function pageOps(pdf: Uint8Array): string {
  const buf = Buffer.from(pdf);
  const text = buf.toString("latin1");
  const header = /\/Length (\d+)[^>]*>>\s*stream\r?\n/g;
  for (let m = header.exec(text); m; m = header.exec(text)) {
    const start = m.index + m[0].length;
    try {
      const s = inflateSync(buf.subarray(start, start + Number(m[1]))).toString("latin1");
      if (s.includes(" cm\n")) return s;
    } catch {
      /* an uncompressed stream */
    }
  }
  throw new Error("no page content stream found in the PDF");
}

suite("RM-D241: the PDF's operators", () => {
  it.skipIf(!HAS_PDFKIT && !process.env.CI)(
    "the operators without the option, on the grown page, then the table's run after everything else",
    async () => {
      if (!HAS_PDFKIT) throw new Error("optional dep pdfkit missing in CI — the install step is broken");
      const { toPdf } = await import("../src/export/pdf.js");
      for (const src of [GABLE, PAPER(GABLE), TABLES(GABLE), PAPER(TABLES(RAISED))]) {
        const scene = compile(src, { ...ON, noCache: true }).scene!;
        const on = pageOps(await toPdf(scene));
        const off = pageOps(await toPdf(onPageOf(compile(src, { noCache: true }).scene!, scene)));
        expect(off.endsWith("Q\n")).toBe(true);
        expect(on.endsWith("Q\n")).toBe(true);
        expect(on.startsWith(off.slice(0, -2))).toBe(true);
        const run = on.slice(off.length - 2, -2);
        // The frame, the rules and one text object per cell.
        expect(run.split("BT\n").length - 1).toBe(textsOf(tableNodes(scene)).length);
      }
    },
    30_000,
  );
});

suite("describe(), lint(), the memo and the playground", () => {
  it("describe() and lint() are the same after a table compile as before it", () => {
    clearCache();
    const d0 = JSON.stringify(describe(GABLE, { facts: ["woflv"] }));
    const l0 = JSON.stringify(lint(PAPER(GABLE)));
    compile(GABLE, ON);
    compile(PAPER(GABLE), ON);
    expect(JSON.stringify(describe(GABLE, { facts: ["woflv"] }))).toBe(d0);
    expect(JSON.stringify(lint(PAPER(GABLE)))).toBe(l0);
    clearCache();
  });

  it("the Scene lint() reads from the memo is the one without the table", () => {
    clearCache();
    // Ask the memo for the plain key first, so the compile below offers its Scene under it.
    const probe = resolvePlan(RAISED.replace('"Gable room"', '"Probe"')).ir!;
    memoScene(probe, {});
    const on = compile(GABLE, ON);
    expect(tableNodes(on.scene!).length).toBeGreaterThan(0);
    const kept = memoScene(resolvePlan(GABLE).ir!, {});
    expect(kept.nodes.some((n) => n.layerName === WOFLV_TABLE_LAYER)).toBe(false);
    const plain = compile(GABLE, { noCache: true }).scene!;
    expect(kept.nodes).toEqual(plain.nodes);
    expect([kept.width, kept.height]).toEqual([plain.width, plain.height]);
    const warm = lint(GABLE);
    clearCache();
    expect(warm).toEqual(lint(GABLE));
    clearCache();
  });

  it("the playground's cardless compile never draws it", async () => {
    const { compileWithoutErrorCard } = await import("../src/compile-memo.js");
    clearCache();
    const cardless = compileWithoutErrorCard(GABLE, { overlays: ["woflv", "headroom"] });
    expect(tableNodes(cardless.scene!)).toEqual([]);
    expect(cardless.svg).toBe(compile(GABLE).svg);
    clearCache();
  });

  it("`drawingOnly` draws no table, so none is printed: the drawing is the drawing without the option", () => {
    for (const src of [GABLE, PAPER(TABLES(GABLE))]) {
      const off = compile(src, { drawingOnly: true, noCache: true });
      const on = compile(src, { ...ON, drawingOnly: true, noCache: true });
      expect(on.svg).toBe(off.svg);
      expect(on.diagnostics).toEqual(off.diagnostics);
    }
  });

  it("with the headroom lines too: the lines, then the table, each as drawn alone", () => {
    for (const src of [GABLE, PAPER(TABLES(GABLE))]) {
      const both = compile(src, { overlays: ["headroom", "woflv"], noCache: true }).scene!;
      const lines = compile(src, { overlays: ["headroom"], noCache: true }).scene!;
      const table = compile(src, { ...ON, noCache: true }).scene!;
      expect(both.nodes.slice(0, lines.nodes.length)).toEqual(lines.nodes);
      expect(both.nodes.slice(lines.nodes.length)).toEqual(tableNodes(table));
      expect(lines.nodes.some((n) => n.layerName === HEADROOM_LAYER)).toBe(true);
      expect([both.width, both.height]).toEqual([table.width, table.height]);
    }
  });
});

suite("WoFlV table coordinates (RM9.175)", () => {
  // The roof ends at y + 4800. The table extends to y + 6786.8 after the drawing and chrome.
  const attic = (y: number) => `
  wall id=shell exterior thickness 200 { (-100,${y - 100}) (6100,${y - 100}) (6100,${y + 4100}) (-100,${y + 4100}) close }
  room id=attic at (-100,${y - 100}) size 6200x4200 label "Attic" uses bedroom
  roof overhang 500 ridge y pitch 45 eaves 600 ceiling 500`;
  const plan = (y: number) => `plan "Gable room" {
  units mm${attic(y)}
}`;
  const edge = plan(33_549_600);

  it("reports the farthest table coordinate at the plan header and returns no partial drawing", () => {
    expect(describe(edge, { facts: ["woflv"] }).woflv!.totals.counted_m2).toBe(16);
    expect(compile(edge).errors).toEqual([]);
    expect(compile(edge, { ...ON, drawingOnly: true }).errors).toEqual([]);
    const result = compile(edge, ON);
    expect(result.diagnostics).toMatchObject([
      {
        code: "E_OUT_OF_RANGE",
        severity: "error",
        span: { start: 0, end: 'plan "Gable room"'.length },
        message: expect.stringContaining(
          "The WoFlV area table reaches 33556386.8 mm, outside the modelling range of ±33554432 mm",
        ),
      },
    ]);
    expect(result.errors).toHaveLength(1);
    expect(result.svg).toBe("");
    expect(result.scene).toBeUndefined();
    expect(compile(edge, { ...ON, onError: "svg" }).svg).toContain("E_OUT_OF_RANGE");
  });

  it("accepts the table just inside the limit and refuses it one millimetre farther out", () => {
    const inside = compile(plan(33_547_645), ON);
    expect(inside.errors).toEqual([]);
    expect(svgTexts(inside.svg)).toContain("16.00");
    expect(compile(plan(33_547_646), ON).diagnostics.map((d) => d.code)).toEqual(["E_OUT_OF_RANGE"]);
  });

  it("the hint says what to do, and doing either clears the error", () => {
    const [d] = compile(edge, ON).diagnostics;
    expect(d!.hints).toHaveLength(1);
    expect(d!.hints![0]).toContain("move the plan nearer the origin, or compile it without the `woflv` overlay");
    expect(compile(plan(0), ON).errors).toEqual([]);
    expect(compile(edge).errors).toEqual([]);
  });

  it("the right edge is held too; the left and top ones are the drawing's own", () => {
    // Beside a room schedule, or wider than a narrow house, the table goes past the drawing's right edge.
    const at = (x: number, y: number, more = "") => `plan "Gable room" {
  units mm
  wall id=shell exterior thickness 200 { (${x - 100},${y - 100}) (${x + 6100},${y - 100}) (${x + 6100},${y + 4100}) (${x - 100},${y + 4100}) close }
  room id=attic at (${x - 100},${y - 100}) size 6200x4200 label "Attic" uses bedroom
  roof overhang 500 ridge y pitch 45 eaves 600 ceiling 500
${more}}`;
    const M = 33_554_432;
    // The roof's outline is 700 past the room's sides all round.
    const right = at(M - 6702, 0, "  schedule rooms\n");
    expect(compile(right).errors).toEqual([]);
    expect(compile(right, ON).diagnostics).toMatchObject([
      { code: "E_OUT_OF_RANGE", message: expect.stringMatching(/^The WoFlV area table reaches 335\d+(\.\d+)? mm/) },
    ]);
    // It starts at the page's left edge and stands below the drawing: there the plan itself is the first past the range.
    for (const [x, y] of [
      [-M + 702, 0],
      [0, -M + 702],
    ] as const)
      expect(compile(at(x, y), ON).errors).toEqual([]);
    for (const [x, y] of [
      [-M + 600, 0],
      [0, -M + 600],
    ] as const)
      expect(compile(at(x, y), ON).errors[0]!.message).toContain("The geometry of roof");
  });

  it("500 warnings before it do not hide it", () => {
    const doors = (n: number) => edge.replace(/}$/, `${"  door at (99999,99999) width 900\n".repeat(n)}}`);
    for (const n of [500, 501]) {
      const { diagnostics, svg } = compile(doors(n), ON);
      expect(diagnostics.filter((d) => d.severity === "error").map((d) => d.code)).toEqual(
        n > 500 ? ["E_OUT_OF_RANGE", "E_DIAGNOSTIC_LIMIT"] : ["E_OUT_OF_RANGE"],
      );
      expect(diagnostics.filter((d) => d.severity === "warning")).toHaveLength(Math.min(n, 500));
      expect(svg).toBe("");
    }
  }, 30_000);

  it("carries a later page's error through combined overlays and withholds the whole set", () => {
    const src = `plan "Gable room" {
  units mm
  level 1 "Ground" {${attic(0)}
  }
  level 2 "Upper" {${attic(33_549_600)}
  }
}`;
    expect(compile(src, { overlays: ["headroom"] }).pages).toHaveLength(2);
    const result = compile(src, { overlays: ["headroom", "woflv"] });
    expect(result.diagnostics.filter((d) => d.severity === "error")).toMatchObject([
      { code: "E_OUT_OF_RANGE", level: 2 },
    ]);
    expect(result.pages).toBeUndefined();
    expect(result.scene).toBeUndefined();
    expect(result.svg).toBe("");
  });

  it("fails CLI compilation with the range error in the JSON envelope", async () => {
    const result = await runArch(["compile", "-", "--overlay", "woflv", "--json"], { input: edge });
    expect(result.status).toBe(2);
    expect(JSON.parse(result.stdout)).toMatchObject({
      ok: false,
      diagnostics: [{ code: "E_OUT_OF_RANGE", severity: "error", line: 1, col: 1 }],
    });
  }, 30_000);
});

suite("storeys", () => {
  const TWO = `plan "Two" {
  units mm
  level 1 "Ground" height 1900 {
    wall id=shell exterior thickness 300 { (-150,-150) (5150,-150) (5150,4650) (-150,4650) close }
    room id=hall at (-150,-150) size 5300x4800 label "Hall" uses hall
    roof overhang 400 ridge y pitch 45 eaves 600 ceiling 800 slope 3/4 flat 2300
  }
  level 2 "Attic" slab 200 {
    wall id=shell exterior thickness 300 { (-150,-150) (5150,-150) (5150,4650) (-150,4650) close }
    room id=attic at (-150,-150) size 5300x4800 label "Bedroom" uses bedroom
    roof overhang 400 ridge y pitch 45 eaves 600 ceiling 800 slope 3/4 flat 2300
  }
}
`;

  it("each storey's page prints its own rooms, as describe() reports them per storey", () => {
    const r = compile(TWO, ON);
    const d = describe(TWO, { facts: ["woflv"] });
    expect(r.pages!.map((p) => p.level)).toEqual([1, 2]);
    for (const p of r.pages!) {
      const f = d.levels!.find((l) => l.level === p.level)!.woflv!;
      const texts = svgTexts(p.svg);
      const room = f.rooms[0]!;
      expect(texts[6]).toBe(p.level === 1 ? "Hall" : "Bedroom");
      expect(texts.slice(7, 10)).toEqual(
        [room.bands!.from_2_m2, room.bands!.from_1_to_2_m2, room.bands!.under_1_m2].map((x) => x.toFixed(2)),
      );
    }
  });

  it("shares an overridden caption across storeys but keeps the arc note on the affected page", () => {
    const src = TWO.replace("  units mm", '  units mm\n  sheet text { woflv_areas "FLOOR & AREA" }').replace(
      "    room id=attic",
      `${BOW}\n    room id=attic`,
    );
    const pages = compile(src, ON).pages!.map((p) => svgTexts(p.svg));
    expect(pages).toHaveLength(2);
    for (const page of pages) expect(page.slice(0, 6)).toEqual(["FLOOR &amp; AREA", "NAME", ...WOFLV_HEADINGS]);
    expect(pages[0]).not.toContain(WOFLV_NOTES.curvedWall);
    expect(pages[1]).toContain(WOFLV_NOTES.curvedWall);
  });

  it("no table where no lining reaches a room: the drawing is the drawing without the option", () => {
    for (const file of ["examples/studio.arch", "examples/two-storey.arch"]) {
      const src = readFileSync(join(ROOT, file), "utf8");
      const off = compile(src, { noCache: true });
      const on = compile(src, { ...ON, noCache: true });
      expect(pagesOf(on).map((p) => p.svg)).toEqual(pagesOf(off).map((p) => p.svg));
    }
  });
});

suite("the CLI", () => {
  it("`compile --overlay woflv` prints the table; without it the SVG has none", async () => {
    const on = await runArch(["compile", "-", "--overlay", "woflv", "-o", "-"], { input: GABLE });
    const off = await runArch(["compile", "-", "-o", "-"], { input: GABLE });
    expect(on.status).toBe(0);
    expect(svgTexts(on.stdout)).toContain("16.00");
    expect(off.stdout).not.toContain(WOFLV_TABLE_LAYER);
    expect(groups(on.stdout).get("A-WALL")).toBe(groups(off.stdout).get("A-WALL"));
  });

  it("`--overlay headroom,woflv` draws both, as does the flag given twice, in either order", async () => {
    const run = (...flags: string[]) => runArch(["compile", "-", ...flags, "-o", "-"], { input: GABLE });
    const list = await run("--overlay", "headroom,woflv");
    const twice = await run("--overlay", "woflv", "--overlay", "headroom");
    const swapped = await run("--overlay", " woflv , headroom,woflv");
    const lines = await run("--overlay", "headroom");
    expect(list.status).toBe(0);
    expect(list.stdout).toContain(HEADROOM_LAYER);
    expect(list.stdout).toContain(WOFLV_TABLE_LAYER);
    expect(lines.stdout).not.toContain(WOFLV_TABLE_LAYER);
    expect(twice.stdout).toBe(list.stdout);
    expect(swapped.stdout).toBe(list.stdout);
  });

  it("an unknown, empty or missing `--overlay` name exits 3, also beside a valid one", async () => {
    const typo = await runArch(["compile", "-", "--overlay", "headroom,headrom", "-o", "-"], { input: GABLE });
    expect(typo.status).toBe(3);
    expect(typo.stdout).toBe("");
    expect(typo.stderr).toContain('unknown --overlay name "headrom" (did you mean "headroom"?)');
    for (const argv of [
      ["compile", "-", "--overlay", "", "-o", "-"],
      ["compile", "-", "-o", "-", "--overlay"],
      ["compile", "-", "-o", "-", "--overlay", "woflv", "--overlay"],
      ["compile", "-", "--overlay", "woflv,", "-o", "-"],
      ["compile", "-", "--overlay", "woflv,,headroom", "-o", "-"],
    ]) {
      const r = await runArch(argv, { input: GABLE });
      expect(r.status).toBe(3);
      expect(r.stderr).toContain("--overlay needs a name");
    }
  });
});
