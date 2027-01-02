/**
 * The opt-in WoFlV area table (card RM9.75; RM-D189, and RM-D250, a ruling the owner delegated to the
 * coordinator): `compile(src, { overlays: ["woflv"] })` prints, on each storey's page, a separate table
 * "WoFlV AREAS" at the end of the page's table row: per room (named as the ROOM SCHEDULE names it, its
 * label else its id) the floor from 2 m, from 1 m to under 2 m and under 1 m, and the area WoFlV §4
 * counts, then the storey's totals. It prints `describe(src, { facts: ["woflv"] })` and computes nothing of
 * its own: the figures are {@link woflvFacts} over the one headroom measurement, with the storey caps
 * {@link headroomCaps}, as `describe()` reads them. The caption, headings, TOTAL and decimal mark come
 * from the plan's `sheet text`.
 *
 * A withheld figure prints empty but for a short marker, and a footnote line under the table says what
 * each marker used means: `(u)` the room's use, `(d)` an unsettled WoFlV §3 deduction, `(c)`
 * its floor not all measured, `(a)` a nearby curved wall that the measurement cannot subtract,
 * `(b)` the step budget (before the room was measured, or, on a total, before
 * the overlap test could tell); on a total, `(o)` overlapping rooms, `(t)` a total that needs a withheld
 * figure (the fact's `totals_withheld`). A storey prints a table when a lining reaches one of its rooms:
 * one measured under it, or one the measurement had to leave out (a round room, a spent budget); the lining
 * of a roof carried up from a storey below counts (`src/analyze/carried-roof.ts`). A storey with no lining over
 * any room prints none. A room under such a roof's outer surface (`unlined`) has no finished lining: its row,
 * in a table other rooms print, withholds every figure as `(c)`.
 *
 * Nothing else moves but the page (RM-D251, the owner's: the table, the page's size, its background and the
 * area-basis footer at its foot may change; everything else stays byte-identical). The table's nodes are appended after every node of the page's Scene, once
 * the page is laid out, on the CAD layer {@link WOFLV_TABLE_LAYER}; the ROOM SCHEDULE and every other table
 * stay where and as they were. The table stands a table gap after the last table of the row at the row's
 * top, or, on a page with no table row, where the row would start (below the scale bar and title block);
 * where that would run into the scale bar or title block (a sheet's row stands above its corner band), it
 * stands right of them instead; and it moves down, a table gap at a time past whatever it would print
 * over, clear of every node already on the page (a label pinned below the building among them) and of
 * the band and the other tables. Only the page grows to hold it: the right and bottom margins of a page
 * without paper, the page rectangle of a sheet. `describe()` and `lint()` never learn the option, and the
 * Scene `lint()` reads is offered before the table is drawn.
 *
 * Bounded: one row per room, its cells clipped to their columns, and every primitive joins the drawing
 * budget's estimate ({@link woflvTableUnits}) before anything is drawn. A table whose box would reach past
 * `MODEL_RANGE_MM` reports `E_OUT_OF_RANGE` before any table nodes are appended.
 */

import { headroomCaps, type HeadroomMeasure, measureHeadroom } from "../analyze/headroom.js";
import { type WoflvFacts, woflvFacts } from "../analyze/woflv.js";
import { liningReaches } from "./headroom.js";
import { GAP_F } from "../chrome-layout.js";
import { chromeBandBottom } from "../chrome-rows.js";
import type { ResolvedPlan, RRoom } from "../ir.js";
import type { Diagnostic } from "../diagnostics.js";
import { farthest, outOfRange } from "../ir/checks.js";
import type { StoreyLayer } from "../pipeline.js";
import { primBBox } from "../label-placement.js";
import type { Scene, SceneNode } from "../scene.js";
import { SHEET_WORDS, type SheetText, sheetText } from "../sheet-text.js";
import { anchorX, BOLD, drawer } from "../sheet-table-nodes.js";
import {
  cellOf,
  charsIn,
  clip,
  COL_NAME,
  COL_NET,
  fitted,
  FONT,
  ROW_H,
  TABLE_GAP,
  type TableColumn,
} from "../sheet-tables.js";
import { inkWidth } from "../text-metrics.js";
import { maxOf } from "../many.js";
import { nameOrId } from "../element-name.js";

/** The CAD layer of the table: area (`AREA`), the WoFlV figures (`WOFL`). */
export const WOFLV_TABLE_LAYER = "A-AREA-WOFL";

/** NAME and TOTAL are shared with the room schedule. Only these words belong to this table alone. */
const BAND_KEYS = ["woflv_from_2", "woflv_1_to_2", "woflv_under_1", "woflv_counted"] as const;
export const WOFLV_CAPTION = SHEET_WORDS.woflv_areas;
export const WOFLV_HEADINGS = BAND_KEYS.map((key) => SHEET_WORDS[key]);

/** Why a cell is withheld, as the table marks it. */
type Mark =
  "use" | "deduction" | "coverage" | "curvedWall" | "floorOffset" | "budgetRoom" | "overlap" | "budget" | "rooms";

/** The marker each reason prints; the two budget reasons share one. */
export const WOFLV_MARKERS: Readonly<Record<Mark, string>> = {
  use: "(u)",
  deduction: "(d)",
  coverage: "(c)",
  curvedWall: "(a)",
  floorOffset: "(f)",
  budgetRoom: "(b)",
  overlap: "(o)",
  budget: "(b)",
  rooms: "(t)",
};

/** The footnote lines, by what they explain. */
export const WOFLV_NOTES = {
  use: "(u) use not known to be an ordinary room of the dwelling",
  deduction: "(d) WoFlV §3 may deduct a stair, fireplace, column, lift or escalator on this floor",
  coverage: "(c) floor not all measured under the roof lining",
  curvedWall: "(a) headroom measurement cannot subtract a nearby curved wall from the height bands",
  floorOffset: "(f) the room's floor is not the storey's, which the heights are measured from",
  budgetRoom: "(b) the step budget ran out before the room was measured",
  budget: "(b) the step budget stopped the overlap test before it could tell whether rooms overlap",
  budgetBoth:
    "(b) the step budget stopped the overlap test before it could tell whether rooms overlap, and ran out before a room so marked was measured",
  overlap: "(o) rooms overlap: a total would count their floor twice",
  rooms: "(t) total withheld: a room's figure above is withheld",
} as const;

/** The footnote lines the markers used call for, in the order the table prints them. */
function notesFor(used: ReadonlySet<Mark>, enclosure: boolean, objects: boolean): string[] {
  const out: string[] = [];
  for (const m of ["use", "deduction", "coverage", "curvedWall", "floorOffset"] as const)
    if (used.has(m))
      out.push(
        m === "deduction" && enclosure
          ? objects
            ? WOFLV_NOTES.deduction + ". Check closed wall rings too"
            : "(d) check WoFlV §3 deductions for closed wall rings"
          : WOFLV_NOTES[m],
      );
  const room = used.has("budgetRoom");
  const total = used.has("budget");
  if (room || total)
    out.push(room && total ? WOFLV_NOTES.budgetBoth : room ? WOFLV_NOTES.budgetRoom : WOFLV_NOTES.budget);
  for (const m of ["overlap", "rooms"] as const) if (used.has(m)) out.push(WOFLV_NOTES[m]);
  return out;
}

/** A storey's table as cells: the headings, the rows of rooms, the totals and the footnotes, each a drawn string. */
interface Cells {
  caption: string;
  headings: string[];
  rooms: string[][];
  total: string[];
  notes: string[];
}

/**
 * Does a lining reach a room of the storey? One measured under it (it has bands), or one the measurement
 * left out (a round room, a spent budget) that a roof's ceiling lining on the storey reaches: decided from
 * the storey's own linings, as `W_HEADROOM_NOT_DRAWN` names such a room, since the measurement reads a round
 * room before it reads any lining; under a carried roof the measurement says which surface it is. Past a spent
 * budget it says so only by a box, so there the storey's own linings are asked too.
 * A storey with no lining over any room prints no table.
 */
function lined(f: WoflvFacts, measured: readonly HeadroomMeasure[], ir: ResolvedPlan): boolean {
  const rooms = new Map(ir.elements.filter((e): e is RRoom => e.kind === "room").map((r) => [r.id, r] as const));
  const reaches = liningReaches(ir);
  return f.rooms.some((r, i) => {
    const { carried, omitted } = measured[i]!;
    if (carried === "lined" || (carried && omitted !== "budget")) return carried === "lined";
    if (r.bands) return true;
    // An outline over the room is no lining either.
    if (
      r.withheld !== "coverage" ||
      r.withheld_by?.some(
        (w) => w === "no-lining" || w === "roof-demolished" || w === "roof-outline" || w === "roof-not-carried",
      )
    )
      return false;
    const room = rooms.get(r.id);
    return room !== undefined && reaches(room);
  });
}

/** The rows `facts` prints, or undefined for a storey where no lining reaches a room. */
function cellsOf(
  facts: WoflvFacts,
  measured: readonly HeadroomMeasure[],
  ir: ResolvedPlan,
  text: SheetText,
): Cells | undefined {
  if (!lined(facts, measured, ir)) return undefined;
  const num = cellOf(text);
  const names = new Map(
    ir.elements.filter((e): e is RRoom => e.kind === "room").map((r) => [r.id, nameOrId(r)] as const),
  );
  const used = new Set<Mark>();
  let enclosure = false;
  let objects = false;
  const mark = (m: Mark): string => {
    used.add(m);
    return WOFLV_MARKERS[m];
  };
  const rooms = facts.rooms.map((r, i) => {
    // Bands under a roof's outer surface are upper limits, whatever else its counted area is withheld for.
    const unlined = r.bands !== undefined && measured[i]!.carried === "unlined";
    // Only coverage names a single measurement reason. Deduction entries are arbitrary element ids.
    let why: Mark | undefined = r.withheld;
    if (!unlined && why === "coverage") {
      const reason = r.withheld_by?.[0];
      if (reason === "budget") why = "budgetRoom";
      if (reason === "curved-wall") why = "curvedWall";
      if (reason === "floor-offset") why = "floorOffset";
    }
    if (why === "deduction") {
      const rings = new Set(measured[i]!.enclosures?.map((e) => e.id));
      for (const id of r.withheld_by!) {
        if (rings.has(id)) enclosure = true;
        else objects = true;
      }
    }
    return [
      clip(names.get(r.id) ?? r.id, charsIn(COL_NAME)),
      ...(r.bands && !unlined
        ? [num(r.bands.from_2_m2), num(r.bands.from_1_to_2_m2), num(r.bands.under_1_m2)]
        : [mark(why ?? "coverage"), mark(why ?? "coverage"), mark(why ?? "coverage")]),
      r.counted_m2 !== undefined ? num(r.counted_m2) : mark(why!),
    ];
  });
  const t = facts.totals;
  // `totals_withheld` is present whenever a total is absent (`src/analyze/woflv.ts`).
  const missing = (): string => mark(facts.totals_withheld!);
  const total = [
    clip(text.word("total"), charsIn(COL_NAME)),
    t.from_2_m2 !== undefined ? num(t.from_2_m2) : missing(),
    t.from_1_to_2_m2 !== undefined ? num(t.from_1_to_2_m2) : missing(),
    t.under_1_m2 !== undefined ? num(t.under_1_m2) : missing(),
    t.counted_m2 !== undefined ? num(t.counted_m2) : missing(),
  ];
  return {
    caption: text.word("woflv_areas"),
    headings: [text.word("name"), ...BAND_KEYS.map((key) => text.word(key))],
    rooms,
    total,
    notes: notesFor(used, enclosure, objects),
  };
}

/** Rows: the caption, the headings, one per room, the TOTAL and one per footnote. */
const rowCount = (c: Cells): number => 3 + c.rooms.length + c.notes.length;

/**
 * The primitives a storey's table draws at most: the frame, the caption and its rule, five headings,
 * four column rules and the headings' rule; per room five cells and a rule; the TOTAL's rule, label and
 * four values; the footnotes' rule and one line each.
 */
export const woflvTableUnits = (rooms: number, notes: number): number => 13 + 6 * rooms + 6 + 1 + notes;

/** The draw {@link StoreyLayer} of `overlays: ["woflv"]`. */
export const woflvTableLayer: StoreyLayer = (storeys, span) => {
  const irs = storeys.map((s) => s.ir);
  // `describe()`'s own figures: the one measurement, under the same storey caps.
  const measured = measureHeadroom(irs, headroomCaps(irs));
  const facts = woflvFacts(irs, measured);
  const cells = facts.map((f, i) => cellsOf(f, measured[i]!, irs[i]!, sheetText(irs[i]!.sheetText?.entries)));
  const units = cells.reduce((n, c) => n + (c ? woflvTableUnits(c.rooms.length, c.notes.length) : 0), 0);
  return {
    units,
    diagnostics: [],
    draw: (i, scene, onError) => {
      const c = cells[i];
      if (!c) return;
      const far = drawTable(c, scene);
      if (far === undefined) return;
      const error: Diagnostic = {
        ...outOfRange("The WoFlV area table", far, span),
        hints: [
          "The table stands beside or below the drawing and is what leaves the range, not the plan: move the plan nearer the origin, or compile it without the `woflv` overlay",
        ],
      };
      const level = storeys[i]!.level;
      onError?.(level === undefined ? error : { ...error, level });
    },
  };
};

/** Lay out the table after the other tables. Return the offending coordinate on failure,
 *  otherwise draw the table and grow the page to hold it. */
function drawTable(c: Cells, scene: Scene): number | undefined {
  const chrome = scene.chrome;
  if (!chrome) return;
  const { refDim } = scene.sizes;
  const rowH = refDim * ROW_H;
  const fs = refDim * FONT;
  // Allow a full em for characters outside the measured alphabets in a translated table.
  const translated = c.caption !== WOFLV_CAPTION || WOFLV_HEADINGS.some((h, i) => h !== c.headings[i + 1]);
  const otherEm = translated ? 1 : undefined;
  const holds = (heading: string, least: number): number => Math.max(least, inkWidth(heading, fs * 0.8, otherEm) + fs);
  const cols: TableColumn[] = [
    { heading: c.headings[0]!, w: holds(c.headings[0]!, refDim * COL_NAME), align: "start" },
    ...c.headings
      .slice(1)
      .map((heading): TableColumn => ({ heading, w: holds(heading, refDim * COL_NET), align: "end" })),
  ];
  const notes = c.notes;
  const w = Math.max(
    cols.reduce((s, col) => s + col.w, 0),
    maxOf([c.caption, ...notes].map((s) => inkWidth(s, fs, otherEm) + 2 * fs)),
  );
  cols[0]!.w += w - cols.reduce((s, col) => s + col.w, 0);
  const h = rowH * rowCount(c);
  // Several long headings can make 2% of the table wider than the spare em in a column.
  // Keep the original placement when the table uses its original words.
  const pad = translated ? Math.min(w * 0.02, fs / 2) : w * 0.02;

  // Where: after the last table of the row, at its top; else where the row would start.
  const gap = refDim * TABLE_GAP;
  const t = chrome.tables;
  const boxes = t ? [t.schedule, t.openings, t.outdoor, t.legend, t.notes].filter((b) => !!b) : [];
  let x = boxes.length > 0 ? maxOf(boxes.map((b) => b!.x0 + b!.w)) + gap : scene.bounds.minX;
  let y = t ? t.top : chromeBandBottom(chrome) + refDim * GAP_F;
  // Clear of the scale bar and title block band: a sheet's row stands above it.
  const bandTop = chrome.scaleBar.y0;
  const bandBottom = chromeBandBottom(chrome);
  const s = chrome.scaleBar;
  const bandLeft = s.hidden ? (chrome.titleBlock?.x0 ?? s.x0) : s.x0;
  const bandRight = chrome.titleBlock ? chrome.titleBlock.x0 + chrome.titleBlock.w : s.x0 + s.barLen + 4 * s.fs;
  if (bandBottom > bandTop && y < bandBottom && y + h > bandTop && x < bandRight && x + w > bandLeft)
    x = bandRight + gap;
  // Clear of everything already on the page: every node (a label pinned below the building among them),
  // the band and the other tables. The table only moves down, past the lowest thing it meets, until it
  // meets nothing; each pass moves it below one more box, so it stops.
  const ink: Box[] = [];
  for (const n of scene.nodes) {
    const b = nodeBox(n.prim);
    if (b && b.x1 > x && b.x0 < x + w) ink.push(b);
  }
  if (bandBottom > bandTop) ink.push({ x0: bandLeft, y0: bandTop, x1: bandRight, y1: bandBottom });
  for (const b of boxes) ink.push({ x0: b!.x0, y0: b!.y0, x1: b!.x0 + b!.w, y1: b!.y0 + b!.h });
  for (let moved = true; moved; ) {
    moved = false;
    let below = y;
    for (const b of ink) if (b.x1 > x && b.x0 < x + w && b.y1 > y && b.y0 < y + h) below = Math.max(below, b.y1 + gap);
    if (below > y) {
      y = below;
      moved = true;
    }
  }
  const far = farthest([x, y, x + w, y + h]);
  if (far !== undefined) return far;

  const out: SceneNode[] = [];
  const d = drawer(scene.theme, scene.sizes, out);
  d.frame(x, y, w, h);
  const rowMid = (i: number): number => y + rowH * (i + 0.5);
  d.text({ x: x + pad, y: rowMid(0) }, c.caption, fs, "start", { weight: BOLD });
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
        ci ? cells[ci]! : fitted(cells[0]!, col.w, pad, fs),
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

/** An axis-aligned box. */
interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** The box a primitive's ink fills: its {@link primBBox}, a line's two ends. */
function nodeBox(p: SceneNode["prim"]): Box | undefined {
  if (p.t === "line") {
    return {
      x0: Math.min(p.a.x, p.b.x),
      y0: Math.min(p.a.y, p.b.y),
      x1: Math.max(p.a.x, p.b.x),
      y1: Math.max(p.a.y, p.b.y),
    };
  }
  const b = primBBox(p);
  return b ? { x0: b.x, y0: b.y, x1: b.x + b.w, y1: b.y + b.h } : undefined;
}
