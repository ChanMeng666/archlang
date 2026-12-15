/**
 * The opt-in WoFlV area table (card RM9.75, owner rulings RM-D189 and RM-D250):
 * `compile(src, { overlays: ["woflv"] })` prints, on each storey's page, a separate table "WoFlV AREAS"
 * at the end of the page's table row: per room (named as the ROOM SCHEDULE names it, its label else its
 * id) the floor from 2 m, from 1 m to under 2 m and under 1 m, and the area WoFlV §4 counts, then the
 * storey's totals. It prints `describe(src, { facts: ["woflv"] })` and computes nothing of its own: the
 * figures are {@link woflvFacts} over the one headroom measurement, with the storey caps
 * {@link headroomCaps}, as `describe()` reads them.
 *
 * A withheld figure prints empty but for a short marker, and a footnote line under the table says what
 * each marker used means: `(u)` the room's use, `(d)` something WoFlV §3 may deduct on its floor, `(c)`
 * its floor not all measured; on a total, `(o)` overlapping rooms, `(b)` an overlap test the step budget
 * stopped, `(t)` a total that needs a withheld figure (the fact's `totals_withheld`). A storey with no room
 * measured under a lining prints no table.
 *
 * Nothing else moves (RM-D250). The table's nodes are appended after every node of the page's Scene, once
 * the page is laid out, on the CAD layer {@link WOFLV_TABLE_LAYER}; the ROOM SCHEDULE and every other table
 * stay where and as they were. The table stands a table gap after the last table of the row at the row's
 * top, or, on a page with no table row, where the row would start (below the scale bar and title block);
 * where that would run into the scale bar or title block (a sheet's row stands above its corner band), it
 * stands right of them instead. Only the page grows to hold it: the right and bottom margins of a page
 * without paper, the page rectangle of a sheet. `describe()` and `lint()` never learn the option, and the
 * Scene `lint()` reads is offered before the table is drawn.
 *
 * Bounded: one row per room, its cells clipped to their columns, and every primitive joins the drawing
 * budget's estimate ({@link woflvTableUnits}) before anything is drawn. A table whose box would reach past
 * `MODEL_RANGE_MM` is not drawn.
 */

import { headroomCaps, measureHeadroom } from "../analyze/headroom.js";
import { type WoflvFacts, woflvFacts } from "../analyze/woflv.js";
import { chromeBandBottom, GAP_F } from "../chrome-layout.js";
import type { ResolvedPlan, RRoom } from "../ir.js";
import { MODEL_RANGE_MM } from "../num-format.js";
import type { StoreyLayer } from "../pipeline.js";
import type { Scene, SceneNode } from "../scene.js";
import { sheetText } from "../sheet-text.js";
import {
  anchorX,
  BOLD,
  cellOf,
  charsIn,
  clip,
  COL_NAME,
  COL_NET,
  drawer,
  FONT,
  ROW_H,
  TABLE_GAP,
  type TableColumn,
} from "../sheet-tables.js";
import { inkWidth } from "../text-metrics.js";

/** The CAD layer of the table: area (`AREA`), the WoFlV figures (`WOFL`). */
export const WOFLV_TABLE_LAYER = "A-AREA-WOFL";

/** The caption, the headings and the footnotes, in the order the table prints them. */
export const WOFLV_CAPTION = "WoFlV AREAS (m²)";
export const WOFLV_HEADINGS = ["ROOM", "from 2 m", "1–2 m", "under 1 m", "counted (WoFlV)"] as const;
const TOTAL = "TOTAL";

/** The markers a withheld cell prints, and the footnote each adds under the table. */
export const WOFLV_MARKS = {
  use: ["(u)", "(u) use not known to be an ordinary room of the dwelling"],
  deduction: ["(d)", "(d) WoFlV §3 may deduct a stair, fireplace, column, lift or escalator on this floor"],
  coverage: ["(c)", "(c) floor not all measured under the roof lining"],
  overlap: ["(o)", "(o) rooms overlap: a total would count their floor twice"],
  budget: ["(b)", "(b) the step budget ran out before the overlap test: totals withheld"],
  rooms: ["(t)", "(t) total withheld: a room's figure above is withheld"],
} as const;
type Mark = keyof typeof WOFLV_MARKS;
const MARK_ORDER: readonly Mark[] = ["use", "deduction", "coverage", "overlap", "budget", "rooms"];

/** A storey's table as cells: the rows of rooms, the totals and the markers used, each a drawn string. */
interface Cells {
  rooms: string[][];
  total: string[];
  marks: Mark[];
}

/** The rows `facts` prints, or undefined for a storey with no room measured under a lining. */
function cellsOf(facts: WoflvFacts, ir: ResolvedPlan, num: (m2: number) => string): Cells | undefined {
  if (!facts.rooms.some((r) => r.bands)) return undefined;
  const names = new Map(
    ir.elements.filter((e): e is RRoom => e.kind === "room").map((r) => [r.id, r.label ?? r.id] as const),
  );
  const used = new Set<Mark>();
  const mark = (m: Mark): string => {
    used.add(m);
    return WOFLV_MARKS[m][0];
  };
  const rooms = facts.rooms.map((r) => [
    clip(names.get(r.id) ?? r.id, charsIn(COL_NAME)),
    ...(r.bands
      ? [num(r.bands.from_2_m2), num(r.bands.from_1_to_2_m2), num(r.bands.under_1_m2)]
      : [mark("coverage"), mark("coverage"), mark("coverage")]),
    r.counted_m2 !== undefined ? num(r.counted_m2) : mark(r.withheld!),
  ]);
  const t = facts.totals;
  // `totals_withheld` is present whenever a total is absent (`src/analyze/woflv.ts`).
  const missing = (): string => mark(facts.totals_withheld!);
  const total = [
    TOTAL,
    t.from_2_m2 !== undefined ? num(t.from_2_m2) : missing(),
    t.from_1_to_2_m2 !== undefined ? num(t.from_1_to_2_m2) : missing(),
    t.under_1_m2 !== undefined ? num(t.under_1_m2) : missing(),
    t.counted_m2 !== undefined ? num(t.counted_m2) : missing(),
  ];
  return { rooms, total, marks: MARK_ORDER.filter((m) => used.has(m)) };
}

/** Rows: the caption, the headings, one per room, the TOTAL and one per footnote. */
const rowCount = (c: Cells): number => 3 + c.rooms.length + c.marks.length;

/**
 * The primitives a storey's table draws at most: the frame, the caption and its rule, five headings,
 * four column rules and the headings' rule; per room five cells and a rule; the TOTAL's rule, label and
 * four values; the footnotes' rule and one line each.
 */
export const woflvTableUnits = (rooms: number, marks: number): number => 13 + 6 * rooms + 6 + 1 + marks;

/** The draw {@link StoreyLayer} of `overlays: ["woflv"]`. */
export const woflvTableLayer: StoreyLayer = (storeys) => {
  const irs = storeys.map((s) => s.ir);
  // `describe()`'s own figures: the one measurement, under the same storey caps.
  const facts = woflvFacts(irs, measureHeadroom(irs, headroomCaps(irs)));
  const cells = facts.map((f, i) => cellsOf(f, irs[i]!, cellOf(sheetText(irs[i]!.sheetText?.entries))));
  const units = cells.reduce((n, c) => n + (c ? woflvTableUnits(c.rooms.length, c.marks.length) : 0), 0);
  return {
    units,
    diagnostics: [],
    draw: (i, scene) => {
      const c = cells[i];
      if (c) drawTable(c, scene);
    },
  };
};

/** Lay the table out at the end of the page's table row, draw it, and grow the page to hold it. */
function drawTable(c: Cells, scene: Scene): void {
  const chrome = scene.chrome;
  if (!chrome) return;
  const { refDim } = scene.sizes;
  const rowH = refDim * ROW_H;
  const fs = refDim * FONT;
  const cols: TableColumn[] = [
    { heading: WOFLV_HEADINGS[0], w: refDim * COL_NAME, align: "start" },
    ...WOFLV_HEADINGS.slice(1).map(
      (heading): TableColumn => ({
        heading,
        w: Math.max(refDim * COL_NET, inkWidth(heading, fs * 0.8) + fs),
        align: "end",
      }),
    ),
  ];
  const notes = c.marks.map((m) => WOFLV_MARKS[m][1]);
  const w = Math.max(
    cols.reduce((s, col) => s + col.w, 0),
    ...[WOFLV_CAPTION, ...notes].map((s) => inkWidth(s, fs) + 2 * fs),
  );
  cols[0]!.w += w - cols.reduce((s, col) => s + col.w, 0);
  const h = rowH * rowCount(c);
  const pad = w * 0.02;

  // Where: after the last table of the row, at its top; else where the row would start.
  const gap = refDim * TABLE_GAP;
  const t = chrome.tables;
  const boxes = t ? [t.schedule, t.openings, t.outdoor, t.legend, t.notes].filter((b) => !!b) : [];
  let x = boxes.length > 0 ? Math.max(...boxes.map((b) => b!.x0 + b!.w)) + gap : scene.bounds.minX;
  const y = t ? t.top : chromeBandBottom(chrome) + refDim * GAP_F;
  // Clear of the scale bar and title block band: a sheet's row stands above it.
  const bandTop = chrome.scaleBar.y0;
  const bandBottom = chromeBandBottom(chrome);
  const s = chrome.scaleBar;
  const bandLeft = s.hidden ? (chrome.titleBlock?.x0 ?? s.x0) : s.x0;
  const bandRight = chrome.titleBlock ? chrome.titleBlock.x0 + chrome.titleBlock.w : s.x0 + s.barLen + 4 * s.fs;
  if (bandBottom > bandTop && y < bandBottom && y + h > bandTop && x < bandRight && x + w > bandLeft)
    x = bandRight + gap;
  if (![x, y, x + w, y + h].every((v) => Math.abs(v) <= MODEL_RANGE_MM)) return;

  const out: SceneNode[] = [];
  const d = drawer(scene.theme, scene.sizes, out);
  d.frame(x, y, w, h);
  const rowMid = (i: number): number => y + rowH * (i + 0.5);
  d.text({ x: x + pad, y: rowMid(0) }, WOFLV_CAPTION, fs, "start", { weight: BOLD });
  d.rule({ x, y: y + rowH }, { x: x + w, y: y + rowH });
  const totalRow = 2 + c.rooms.length;
  const totalBottom = y + rowH * (totalRow + 1);
  let cx = x;
  cols.forEach((col, i) => {
    d.text({ x: anchorX(cx, col.w, pad, col.align), y: rowMid(1) }, col.heading, fs * 0.8, col.align, {
      weight: BOLD,
      muted: true,
    });
    if (i > 0) d.rule({ x: cx, y: y + rowH }, { x: cx, y: totalBottom }, true);
    cx += col.w;
  });
  d.rule({ x, y: y + rowH * 2 }, { x: x + w, y: y + rowH * 2 });
  const row = (cells: readonly string[], at: number, bold: boolean): void => {
    let left = x;
    cols.forEach((col, ci) => {
      d.text(
        { x: anchorX(left, col.w, pad, col.align), y: rowMid(at) },
        cells[ci]!,
        fs,
        col.align,
        bold ? { weight: BOLD } : {},
      );
      left += col.w;
    });
  };
  c.rooms.forEach((cells, i) => {
    if (i > 0) d.rule({ x, y: y + rowH * (2 + i) }, { x: x + w, y: y + rowH * (2 + i) }, true);
    row(cells, 2 + i, false);
  });
  d.rule({ x, y: y + rowH * totalRow }, { x: x + w, y: y + rowH * totalRow });
  row(c.total, totalRow, true);
  if (notes.length > 0) {
    d.rule({ x, y: totalBottom }, { x: x + w, y: totalBottom });
    notes.forEach((n, k) => {
      d.text({ x: x + pad, y: rowMid(totalRow + 1 + k) }, n, fs * 0.8, "start", { muted: true });
    });
  }
  for (const n of out) scene.nodes.push({ ...n, layerName: WOFLV_TABLE_LAYER });

  // The page grows to hold the table, and nothing on it moves.
  const right = x + w;
  const bottom = y + h;
  const b = scene.bounds;
  if (scene.sheet) {
    const page = scene.sheet.page;
    const edge = scene.sizes.margin;
    const pw = Math.max(page.w, right + edge - page.x);
    const ph = Math.max(page.h, bottom + edge - page.y);
    if (pw !== page.w || ph !== page.h) {
      scene.sheet = { ...scene.sheet, page: { ...page, w: pw, h: ph }, grown: true };
      scene.width = pw;
      scene.height = ph;
    }
    return;
  }
  const m = chrome.margin;
  const pageGap = refDim * GAP_F;
  const mr = Math.max(m.right, right - b.maxX + pageGap);
  const mb = Math.max(m.bottom, bottom - b.maxY + pageGap);
  if (mr !== m.right || mb !== m.bottom) {
    scene.chrome = { ...chrome, margin: { ...m, right: mr, bottom: mb } };
    scene.width = b.maxX - b.minX + m.left + mr;
    scene.height = b.maxY - b.minY + m.top + mb;
  }
}
