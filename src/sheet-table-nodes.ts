/**
 * Draw a sheet's laid-out tables. The resolver still measures them in sheet-tables.ts.
 * Keeping the primitives here lets a drawing with no tables leave their renderer unloaded.
 */
import { annotateScene } from "./scene-annotations.js";
import { pointAt } from "./algebra/coordinates.js";
import type { Point } from "./ast.js";
import {
  BOARDS_MATERIAL,
  boardsPatternId,
  boardsLegendFields,
  hatchTileSize,
  isGroundMaterial,
  isFloorPattern,
  hatchId,
  NEW_WORK_FILL,
} from "./hatches.js";
import { routeSegmentNodes, swatchArrow } from "./elements/route.js";
import { groundTintUnder } from "./elements/outdoor.js";
import { floorWash } from "./elements/room.js";
import { chargeDraw } from "./draw-meter.js";
import {
  openingTagFrames,
  tagFont,
  taggable,
  tagOf,
  doorHand,
  openingType,
  doorSizes,
  openingWidth,
  cellNamer,
  type OpeningRow,
  type DerivedWalls,
  type TagFrame,
} from "./opening-schedule.js";
import type { LabelGroup } from "./label-placement.js";
import { connectorConnection, connectorFaces, EXTERIOR_NODE, isOnHost } from "./analyze/connectors.js";
import { fronts, frontage, mainRoom } from "./analyze/frontage.js";
import { charge } from "./analyze/ring-charge.js";
import { DEFAULT_TOL } from "./analyze/rooms.js";
import { withStepMeter } from "./expr.js";
import { openAir } from "./vocabulary-match.js";
import type { Bounds, WallSegment } from "./geometry.js";
import type { RDoor, RWindow, ResolvedElement, ResolvedPlan, RFurniture, RRoom } from "./ir.js";
import type { WindowKind } from "./grammar/tokens.js";
import type { FloorPattern, GroundMaterial, HatchSpec } from "./hatches.js";
import { renderDoorPanels } from "./elements/door-panels.js";
import { windowEl } from "./elements/window.js";
import { weightWidth, type RenderSizes, type SceneNode } from "./scene.js";
import { dashedPattern } from "./elements/glyph-lib.js";
import type { Theme } from "./theme.js";
import { fixtureGlyph } from "./elements/fixtures-glyphs.js";
import { drainSwatch } from "./elements/shower-drain.js";
import { PLAIN_SHEET_TEXT, type SheetText } from "./sheet-text.js";
import { CORE_RATIO } from "./elements/wall-core-band.js";
import { rectRing } from "./geometry/polygon.js";
import { pushAll } from "./many.js";
import { keepOnPage } from "./sheet-edge.js";
import { cellOf, drawnLegend, legendEntries } from "./sheet-tables.js";
import type {
  LegendTableBox,
  NotesTableBox,
  OpeningTableBox,
  OutdoorTableBox,
  ScheduleRow,
  ScheduleTableBox,
  SheetTables,
  TableBox,
  TableColumn,
} from "./sheet-tables.js";

/** Index of the ROOM SCHEDULE's first value column (AREA); NET AREA follows it. */
const AREA_COL = 2;

/** A table cell's text anchor x within `[x0, x0+w]` for the given alignment. */
export function anchorX(x0: number, w: number, pad: number, align: TableColumn["align"]): number {
  if (align === "start") return x0 + pad;
  if (align === "end") return x0 + w - pad;
  return x0 + w / 2;
}

/** Scene-node helpers bound to one table's paint, so both tables draw identically. */
type Drawer = ReturnType<typeof drawer>;
export function drawer(theme: Theme, sizes: RenderSizes, out: SceneNode[]) {
  const ink = theme.annotation;
  const muted = theme.annotationMuted;
  return {
    /** The table frame (a closed loop — one DXF polyline, one SVG polygon), filled when given a `fill`. */
    frame(x0: number, y0: number, w: number, h: number, fill = "none"): void {
      out.push({
        layer: "annotations",
        prim: {
          t: "polygon",
          pts: rectRing({ x: x0, y: y0, w: w, h: h }),
        },
        paint: { fill, stroke: ink, width: sizes.thin },
        lineWeight: "thin",
      });
    },
    rule(a: Point, b: Point, hairline = false): void {
      out.push({
        layer: "annotations",
        prim: { t: "line", a, b },
        paint: { stroke: ink, width: weightWidth(hairline ? "extraThin" : "thin", sizes) },
        lineWeight: hairline ? "extraThin" : "thin",
      });
    },
    text(
      at: Point,
      value: string,
      size: number,
      anchor: "start" | "middle" | "end",
      opts: { weight?: number; muted?: boolean } = {},
    ): void {
      out.push({
        layer: "annotations",
        prim: {
          t: "text",
          at,
          value,
          size,
          anchor,
          baseline: "central",
          ...(opts.weight !== undefined ? { weight: opts.weight } : {}),
        },
        paint: { fill: opts.muted ? muted : ink },
      });
    },
  };
}

/** Weight for a caption / heading / total row (matching the room-name label weight). */
export const BOLD = 600;

/**
 * Left edge of the schedule's column `i`: `x0` plus the widths up to and including `i`, less
 * column `i`'s own — the float order the table used for its one AREA column when that was the
 * last, kept so the TOTAL and SUBTOTAL cells sit exactly on their column's data cells.
 */
const colLeft = (t: ScheduleTableBox, i: number): number =>
  t.x0 + t.cols.slice(0, i + 1).reduce((s, c) => s + c.w, 0) - t.cols[i]!.w;

type ColumnTable = TableBox & { cols: TableColumn[] };

/** A rule across the table at `y`. */
const across = ({ x0, w }: TableBox, d: Drawer, y: number, hairline = false): void =>
  d.rule(pointAt(x0, y), pointAt(x0 + w, y), hairline);

/** A table begun: its frame, its caption merged across the first row, and the rule under it. */
function opened(t: TableBox, d: Drawer): Drawer {
  const { x0, y0, w, h, rowH, fs, pad } = t;
  d.frame(x0, y0, w, h);
  d.text(pointAt(x0 + pad, y0 + rowH * 0.5), t.caption, fs, "start", { weight: BOLD });
  across(t, d, y0 + rowH);
  return d;
}

/** A schedule's column headings and the rule under them. With `end`, each column but the first has its
 *  rule too, drawn after its heading, from the caption down to `end` of its index. */
function headingNodes(t: ColumnTable, d: Drawer, end?: (i: number) => number): void {
  const { x0, y0, rowH } = t;
  let x = x0;
  t.cols.forEach((c, i) => {
    const at = pointAt(anchorX(x, c.w, t.pad, c.align), y0 + rowH * 1.5);
    d.text(at, c.heading, t.fs * 0.8, c.align, { weight: BOLD, muted: true });
    if (end && i > 0) d.rule(pointAt(x, y0 + rowH), pointAt(x, end(i)), true);
    x += c.w;
  });
  across(t, d, y0 + rowH * 2);
}

/** A data row's cells, one a column, on the centre line `y`. */
function cellNodes(t: ColumnTable, d: Drawer, y: number, cells: readonly string[]): void {
  let x = t.x0;
  t.cols.forEach((c, i) => {
    d.text(pointAt(anchorX(x, c.w, t.pad, c.align), y), cells[i]!, t.fs, c.align);
    x += c.w;
  });
}

/** A room's cells, left to right. */
const roomCells = (r: ScheduleRow, text: SheetText): string[] => [
  r.no,
  r.name,
  cellOf(text)(r.area_m2),
  cellOf(text)(r.net_area_m2),
];

/**
 * A SUBTOTAL or TOTAL row on the centre line `y`: its word spans the NO. + NAME columns, the values
 * sit under AREA and NET AREA.
 */
function totalNodes(
  t: ScheduleTableBox,
  d: Drawer,
  text: SheetText,
  key: string,
  y: number,
  values: readonly (number | undefined)[],
  opts: { weight: number; muted?: boolean } = { weight: BOLD },
): void {
  d.text(pointAt(t.x0 + t.pad, y), text.word(key), t.fs, "start", opts);
  values.forEach((m2, k) => {
    const col = t.cols[AREA_COL + k]!;
    const x = anchorX(colLeft(t, AREA_COL + k), col.w, t.pad, col.align);
    d.text({ x, y }, cellOf(text)(m2), t.fs, col.align, opts);
  });
}

/**
 * The ROOM SCHEDULE table's primitives.
 *
 * Two shapes, one number set. With no zone groups this is the flat table, emitted exactly
 * as it always was (the ungrouped path below is untouched, which is what makes an unzoned
 * plan byte-identical); with groups it delegates to {@link groupedScheduleNodes}, whose
 * merged heading rows need column rules segmented per block rather than run full height.
 */
function scheduleNodes(t: ScheduleTableBox, theme: Theme, sizes: RenderSizes, text: SheetText, out: SceneNode[]): void {
  if (t.groups.length > 0) {
    groupedScheduleNodes(t, theme, sizes, text, out);
    return;
  }
  const d = opened(t, drawer(theme, sizes, out));
  const { y0, h, rowH } = t;

  // Row 0 caption (merged across all columns), row 1 the column headings.
  const rowMid = (i: number): number => y0 + rowH * (i + 0.5);

  // The TOTAL row is the last one; the merged caption row is the first. Column rules run
  // between the two so neither merged cell is cut in half — except the rules bounding the
  // AREA and NET AREA columns, which carry the totals' values and so run to the frame.
  const totalTop = y0 + h - rowH;
  headingNodes(t, d, (i) => (i >= AREA_COL ? y0 + h : totalTop));

  t.rows.forEach((r, i) => {
    cellNodes(t, d, rowMid(2 + i), roomCells(r, text));
    if (i > 0) across(t, d, y0 + rowH * (2 + i), true);
  });

  // TOTAL closes the table: the same numbers as `describe().totals.floor_area_m2` and
  // `.net_floor_area_m2`.
  across(t, d, totalTop);
  totalNodes(t, d, text, "total", totalTop + rowH / 2, [t.total_m2, t.net_total_m2]);
}

/**
 * The ZONE-GROUPED ROOM SCHEDULE: the same table, with each zone's rooms under a
 * merged heading row and closed by a SUBTOTAL row, before the TOTAL that closes the table.
 *
 * The subtotals **partition** the rooms (each room sits under its innermost zone exactly
 * once). Floor shared across wings counts once in the TOTAL.
 * Column rules are drawn per data block rather than full height, so no merged cell (the
 * caption, a group heading, a subtotal label) is ever cut in half.
 */
function groupedScheduleNodes(
  t: ScheduleTableBox,
  theme: Theme,
  sizes: RenderSizes,
  text: SheetText,
  out: SceneNode[],
): void {
  const d = opened(t, drawer(theme, sizes, out));
  const { x0, y0, h, rowH, fs, pad } = t;

  const rowTop = (i: number): number => y0 + rowH * i;
  const rowMid = (i: number): number => y0 + rowH * (i + 0.5);

  // Rows 0/1: the merged caption and the column headings (identical to the flat table).
  headingNodes(t, d);

  // One block per group: heading, its rows, its subtotal.
  let row = 2;
  let firstRow = 0;
  for (const g of t.groups) {
    if (row > 2) across(t, d, rowTop(row));
    const heading = g.path === undefined ? text.word("no_zone") : g.name;
    d.text(pointAt(x0 + pad, rowMid(row)), heading, fs, "start", { weight: BOLD, muted: true });
    row++;

    const dataTop = rowTop(row);
    for (let i = 0; i < g.count; i++) {
      const r = t.rows[firstRow + i]!;
      if (i > 0) across(t, d, rowTop(row), true);
      cellNodes(t, d, rowMid(row), roomCells(r, text));
      row++;
    }
    firstRow += g.count;

    // Column rules span only this block's data rows, so the merged heading/subtotal
    // rows above and below stay whole.
    const dataBottom = rowTop(row);
    let vx = x0;
    t.cols.forEach((c, i) => {
      if (i > 0) d.rule(pointAt(vx, dataTop), pointAt(vx, dataBottom), true);
      vx += c.w;
    });

    across(t, d, dataBottom, true);
    const sums = [g.subtotal_m2, g.net_subtotal_m2];
    totalNodes(t, d, text, "subtotal", rowMid(row), sums, { weight: BOLD, muted: true });
    row++;
  }

  // TOTAL closes the table — the same numbers as `describe().totals.floor_area_m2` and
  // `.net_floor_area_m2`, including floor shared between different groups.
  const totalTop = y0 + h - rowH;
  across(t, d, totalTop);
  totalNodes(t, d, text, "total", totalTop + rowH / 2, [t.total_m2, t.net_total_m2]);
}

/**
 * The themes the elements a legend swatch stands for are drawn in: a `style room { … }`,
 * `style outdoor { … }` or `style furniture { … }` block gives rooms, grounds or furniture a theme of their
 * own (`scene-build.ts`), and a swatch is drawn with the very theme its element is painted with.
 */
export interface SwatchThemes {
  room: Theme;
  outdoor: Theme;
  furniture: Theme;
}

/**
 * The colour a flat stand-in for the pattern `material` shows instead of the pattern (card RM8.7b),
 * or `undefined` to draw it as before. Read from the element that paints the colour under the
 * pattern, never from a table here: a room's real wash (`floorWash`: under `rendered`, the three
 * floor-only words) or a ground's tint where its kind keeps it (`groundTintUnder`: `sand` and
 * `soil`, under every theme). The legend swatch is drawn on that colour, in every backend. The PDF
 * (`src/export/pdf.ts`) draws every `floor`-pass pattern and every legend swatch as the SVG's own, but
 * for a wall material past its pattern limit, whose swatch is plain as its walls are. Where it falls
 * back to a flat stand-in (a pattern it cannot read back) it reads this too, and draws no fill for the
 * pattern rather than flattening it to `pocheBase` over the colour.
 */
export function tintUnderPattern(material: string, themes: Omit<SwatchThemes, "furniture">): string | undefined {
  return floorWash(themes.room, material) ?? groundTintUnder(themes.outdoor, material);
}

/**
 * The swatch box of the LEGEND's row `i` (0 = the first entry, under the caption): inset inside the
 * swatch column so adjacent rows never touch. Every swatch draws inside it.
 */
export function legendSwatchBox(t: LegendTableBox, i: number): { x: number; y: number; w: number; h: number } {
  const { x0, y0, rowH, pad, swatchW } = t;
  const inset = rowH * 0.2;
  const top = y0 + rowH * (1 + i);
  return { x: x0 + pad, y: top + inset, w: swatchW - pad * 2, h: rowH - inset * 2 };
}

/**
 * How a LEGEND swatch frames each ground pattern: `focus` is the point of the tile (as fractions
 * of its width and height) put at the swatch's centre, and `zoom` the scale the tile is drawn at
 * inside the swatch.
 *
 * A ground pattern's module is a real-world one (a 600 mm slab, a 150 mm board, turf tufts a
 * few per square metre), so its tile is bigger than a legend swatch, and a swatch that simply
 * shows whatever falls inside it at the drawing's origin is often blank: the slab grid missed
 * both joints. Each row below picks the window that shows the pattern's own marks — the slab
 * joints crossing, two boards and a butt joint — and shrinks the tile only where no window at
 * full size reads as the material (the waves, and the three scatters below). The plan's own
 * surfaces are untouched: this is read by the legend alone, and a wall material is never
 * re-framed.
 *
 * A SCATTER (turf tufts, gravel, the tarmac speckle) reads as its material only by showing
 * several marks, and its `zoom` follows from its own tile. A swatch is 3.267 × 1.7 hatch
 * modules on a sheet (`sheet-tables.ts`: the swatch column less its padding, by 0.6 of a row),
 * so a tile `t` modules square carrying `n` marks puts `n × 5.553 / (zoom × t)²` of them in a
 * swatch, and `zoom = √(n × 5.553 / (t² × N))` shows `N`:
 *
 *   - `gravel`  n = 16, t = 5,   N = 8 → 0.667
 *   - `tarmac`  n = 5,  t = 2.6, N = 8 → 0.717
 *   - `grass`   n = 4,  t = 6,   N = 6 → 0.321 (the fewest that read as turf: a tuft is three
 *     strokes, and at N = 8 they close up into a tick)
 *
 * `test/outdoor.test.ts` counts the marks each swatch holds, on a sheet and off one. The two
 * newer ground scatters and the floor-only patterns (card RM8.7) show their marks at full size —
 * a swatch holds about nineteen `sand` grains, nine `carpeting` dots, four `soil` cells, a run of
 * `timber` blocks — except `stone`, whose 5 × 3-module tile is shrunk to show its three courses.
 */
const GROUND_SWATCH_FRAME: Readonly<
  Record<GroundMaterial | FloorPattern, { zoom: number; focus: readonly [number, number] }>
> = {
  grass: { zoom: 0.32, focus: [0.5, 0.5] },
  planting: { zoom: 1, focus: [0.5, 0.5] },
  paving: { zoom: 1, focus: [0.5, 0.5] },
  deck: { zoom: 1, focus: [0.6, 0.5] },
  gravel: { zoom: 0.67, focus: [0.5, 0.5] },
  water: { zoom: 0.55, focus: [0.5, 0.5] },
  tarmac: { zoom: 0.72, focus: [0.5, 0.5] },
  sand: { zoom: 1, focus: [0.5, 0.5] },
  soil: { zoom: 1, focus: [0.5, 0.5] },
  timber: { zoom: 1, focus: [0.5, 0.5] },
  carpeting: { zoom: 1, focus: [0.5, 0.5] },
  stone: { zoom: 0.6, focus: [0.5, 0.5] },
};

/**
 * The pattern `origin` and `zoom` a legend swatch centred at `centre` fills a ground material or a
 * floor-only pattern with (see {@link GROUND_SWATCH_FRAME}) — or `null` for a wall material, whose
 * swatch keeps the drawing's own anchoring.
 */
function groundSwatchFrame(
  spec: HatchSpec,
  gap: number,
  centre: { x: number; y: number },
): { origin: { x: number; y: number }; zoom: number } | null {
  if (!isGroundMaterial(spec.material) && !isFloorPattern(spec.material)) return null;
  const f = GROUND_SWATCH_FRAME[spec.material];
  const t = hatchTileSize(spec, gap);
  return {
    origin: { x: centre.x - f.zoom * f.focus[0] * t.w, y: centre.y - f.zoom * f.focus[1] * t.h },
    zoom: f.zoom,
  };
}

/** A `glazed_sliding` door's symbol in a legend swatch, on a wall as deep as the box. */
function doorSwatch(
  box: { x: number; y: number; w: number; h: number },
  theme: Theme,
  sizes: RenderSizes,
): SceneNode[] {
  const at = pointAt(box.x + box.w / 2, box.y + box.h / 2);
  const dr = { at, width: box.w, doorKind: "glazed_sliding", slide: "right" } as RDoor;
  return renderDoorPanels(dr, { theme, sizes, dir: pointAt(1, 0), thickness: box.h });
}

/** A kind's symbol in a legend swatch: the drawing's own nodes, on a wall as deep as the box, with
 *  no cover (there is no wall to carry across) and no sill (no plan to read the outside from). */
function windowSwatch(
  kind: WindowKind,
  box: { x: number; y: number; w: number; h: number },
  theme: Theme,
  sizes: RenderSizes,
): SceneNode[] {
  const y = box.y + box.h / 2;
  const host: WallSegment = {
    a: pointAt(box.x, y),
    b: pointAt(box.x + box.w, y),
    thickness: box.h,
    category: "",
    wallId: "",
    index: 0,
  };
  const at = pointAt(box.x + box.w / 2, y);
  const el: RWindow = { kind: "window", id: "", at, width: box.w, host, windowKind: kind, sill: 0, head: 0 };
  return windowEl.render(el, { theme, sizes, bounds: { minX: 0, minY: 0, maxX: 0, maxY: 0 }, fmt: String }).slice(1);
}

/** The LEGEND table's primitives — each row a real swatch beside its name. */
function legendNodes(
  t: LegendTableBox,
  theme: Theme,
  sizes: RenderSizes,
  out: SceneNode[],
  themes: SwatchThemes,
): void {
  const d = opened(t, drawer(theme, sizes, out));
  const { x0, y0, rowH, fs, pad, swatchW } = t;
  const retagged = (glyph: readonly SceneNode[]): void => {
    pushAll(
      out,
      glyph.map((n) => ({ ...n, layer: "annotations" as const })),
    );
  };

  t.entries.forEach((e, i) => {
    const top = y0 + rowH * (1 + i);
    if (i > 0) across(t, d, top, true);
    const box = legendSwatchBox(t, i);
    const loop: Point[] = rectRing(box);
    if (e.kind === "material" && e.hatch) {
      // Fill with the very pattern the walls use (the id is already in `scene.hatches`,
      // so the SVG `<defs>` carries it and the DXF gets a real HATCH entity).
      const hp = e.hatch;
      // A GROUND pattern's tile is bigger than the swatch, so the swatch re-frames it to show
      // the pattern's own marks (`groundSwatchFrame`); a wall material keeps the drawing's
      // anchoring, byte for byte.
      const frame = groundSwatchFrame(hp, sizes.hatchGap, pointAt(box.x + box.w / 2, box.y + box.h / 2));
      // Under the pattern, the colour its element is drawn on (`tintUnderPattern`): the swatch's
      // frame takes it as its fill and is drawn first, so the swatch stays one loop in a DXF.
      const tint = tintUnderPattern(hp.material, themes);
      if (tint !== undefined) d.frame(box.x, box.y, box.w, box.h, tint);
      out.push({
        layer: "annotations",
        prim: {
          t: "hatch",
          region: [loop],
          material: hp.material,
          scale: hp.scale,
          angle: hp.angle,
          ...(frame ? { origin: frame.origin, zoom: frame.zoom } : {}),
        },
        paint: { fill: `url(#${hatchId(hp)})`, fillRule: "nonzero" },
      });
      if (tint === undefined) d.frame(box.x, box.y, box.w, box.h);
    } else if (e.kind === "boards" && e.boards) {
      // The seams of the pattern a room of this field draws with, re-framed (as a ground swatch is)
      // so a board is centred in the swatch and three boards span it, never magnified: no second
      // pattern is made. The frame's origin `o` and zoom `z` put the field's origin on the centre.
      const f = e.boards.field;
      const z = Math.min(1, box.w / (3 * (f.width + f.joint)));
      out.push({
        layer: "annotations",
        prim: {
          t: "hatch",
          region: [loop],
          material: BOARDS_MATERIAL,
          scale: 1,
          angle: f.angle,
          origin: pointAt(box.x + box.w / 2 - z * f.origin.x, box.y + box.h / 2 - z * f.origin.y),
          ...(z !== 1 ? { zoom: z } : {}),
          boards: f,
        },
        paint: { fill: `url(#${boardsPatternId(f)})`, fillRule: "nonzero" },
      });
      d.frame(box.x, box.y, box.w, box.h);
    } else if (e.kind === "fixture" && e.category) {
      // The real plan symbol, drawn into the swatch box and re-tagged onto the annotation
      // pass — so the legend can never drift from what the drawing actually paints.
      const glyph = e.drain
        ? drainSwatch(box, themes.furniture, sizes)
        : fixtureGlyph(e.category, box, themes.furniture, sizes);
      if (glyph) retagged(glyph);
      else d.frame(box.x, box.y, box.w, box.h);
    } else if (e.kind === "opening") {
      // As a fixture's: the drawing's own symbol, re-tagged onto the annotation pass.
      const glyph = e.windowKind ? windowSwatch(e.windowKind, box, theme, sizes) : doorSwatch(box, theme, sizes);
      retagged(glyph);
    } else if (e.kind === "route" && e.routeKind) {
      // The route's own line across the swatch, as `route.render` draws a segment: the pen, the
      // dash, and for a kind that carries one an arrowhead, sized down to fit the swatch
      // (`swatchArrow`). On the annotation layer, like the table.
      const y = box.y + box.h / 2;
      const arrow = swatchArrow(sizes, box.w, box.h);
      pushAll(out, routeSegmentNodes(e.routeKind, pointAt(box.x, y), pointAt(box.x + box.w, y), theme, sizes, arrow));
    } else if (e.kind === "roof_window") {
      // The footprint the plan draws (`roof-window.ts`): a thin dashed rectangle in the roof's ink,
      // set in from the swatch's edges.
      const ix = box.w / 4;
      const iy = box.h / 6;
      out.push({
        layer: "annotations",
        prim: {
          t: "polygon",
          pts: [
            pointAt(box.x + ix, box.y + iy),
            pointAt(box.x + box.w - ix, box.y + iy),
            pointAt(box.x + box.w - ix, box.y + box.h - iy),
            pointAt(box.x + ix, box.y + box.h - iy),
          ],
        },
        lineType: "dashed",
        lineWeight: "thin",
        paint: {
          fill: "none",
          stroke: theme.annotationMuted,
          width: weightWidth("thin", sizes),
          dash: dashedPattern(sizes),
        },
      });
    } else if (e.kind === "demolished") {
      // A wall drawn as the plan draws a demolished one: its outline in the wall pen, dashed,
      // with no poché (`toScene`'s second `lowerWallSet` call).
      out.push({
        layer: "annotations",
        prim: { t: "polygon", pts: loop },
        paint: { fill: "none", stroke: e.pen ?? theme.wallStroke, width: sizes.wallStroke },
        lineType: "dashed",
      });
    } else if (e.kind === "load_bearing") {
      // A wall as the plan draws an annotated one: its outline, and the core band along its middle.
      const half = (box.h * CORE_RATIO) / 2;
      const mid = box.y + box.h / 2;
      d.frame(box.x, box.y, box.w, box.h);
      out.push({
        layer: "annotations",
        prim: {
          t: "polygon",
          pts: [
            pointAt(box.x, mid - half),
            pointAt(box.x + box.w, mid - half),
            pointAt(box.x + box.w, mid + half),
            pointAt(box.x, mid + half),
          ],
        },
        paint: { fill: e.pen ?? theme.wallStroke },
      });
    } else if (e.kind === "new") {
      // A wall drawn as the plan draws a new one: filled solid in the wall pen, outlined in it
      // (`lowerWallSet`'s new-work fill); in a DXF, a SOLID HATCH on the annotation layer.
      out.push({
        layer: "annotations",
        prim: { t: "hatch", region: [loop], material: NEW_WORK_FILL.material, scale: 1, angle: 0 },
        paint: { fill: e.pen ?? theme.wallStroke, fillRule: "nonzero" },
      });
      d.frame(box.x, box.y, box.w, box.h);
    } else if (e.kind === "zone") {
      // The colour alone: the pattern over it on the plan has a row of its own.
      d.frame(box.x, box.y, box.w, box.h, e.fill);
    }
    d.text(pointAt(x0 + swatchW + pad, top + rowH * 0.5), e.name, fs, "start");
  });
}

/**
 * The DOOR & WINDOW SCHEDULE's primitives: frame, caption, column headings, then one row per
 * tagged opening. Column rules run from the headings to the frame (no merged row below them).
 * At most `13 + 6 × rows` primitives — the drawing budget's count.
 */
function openingTableNodes(t: OpeningTableBox, theme: Theme, sizes: RenderSizes, out: SceneNode[]): void {
  const d = opened(t, drawer(theme, sizes, out));
  const { y0, h, rowH } = t;
  const rowMid = (i: number): number => y0 + rowH * (i + 0.5);
  headingNodes(t, d, () => y0 + h);
  t.rows.forEach((r, i) => {
    cellNodes(t, d, rowMid(2 + i), [
      r.tag,
      r.rooms,
      r.width,
      ...(t.sizes ?? []).map((k) => r[k] ?? "-"),
      r.type,
      r.hand,
    ]);
    if (i > 0) across(t, d, y0 + rowH * (2 + i), true);
  });
}

/**
 * The outdoor and fixture schedules share a last-column total. Column rules run per block so no
 * merged cell (the caption, a zone heading, a SUBTOTAL or the TOTAL label) is cut; the AREA rule runs on
 * through each SUBTOTAL and the TOTAL, whose values sit under it. At most `15 + 4 × rows + 7 × groups`
 * primitives for outdoor, 18 + 5 per row for fixtures (one extra column and no groups).
 */
function blockTableNodes(
  t: OutdoorTableBox,
  theme: Theme,
  sizes: RenderSizes,
  text: SheetText,
  out: SceneNode[],
): void {
  const d = opened(t, drawer(theme, sizes, out));
  const { x0, y0, h, rowH, fs, pad } = t;
  const rowTop = (i: number): number => y0 + rowH * i;
  const rowMid = (i: number): number => y0 + rowH * (i + 0.5);
  const lefts: number[] = [];
  let cx = x0;
  for (const c of t.cols) {
    lefts.push(cx);
    d.text(pointAt(anchorX(cx, c.w, pad, c.align), rowMid(1)), c.heading, fs * 0.8, c.align, {
      weight: BOLD,
      muted: true,
    });
    cx += c.w;
  }
  for (let i = 1; i < lefts.length; i++) d.rule(pointAt(lefts[i]!, rowTop(1)), pointAt(lefts[i]!, rowTop(2)), true);
  across(t, d, rowTop(2));

  const areaCol = t.cols.length - 1;
  const area = t.cols[areaCol]!;
  const areaX = anchorX(lefts[areaCol]!, area.w, pad, area.align);
  let row = 2;
  t.blocks.forEach((b, bi) => {
    if (bi > 0) across(t, d, rowTop(row));
    if (b.heading !== undefined) {
      d.text(pointAt(x0 + pad, rowMid(row)), b.heading, fs, "start", { weight: BOLD, muted: true });
      row++;
    }
    const dataTop = rowTop(row);
    b.cells.forEach((cells, i) => {
      if (i > 0) across(t, d, rowTop(row), true);
      cellNodes(t, d, rowMid(row), cells);
      row++;
    });
    const dataBottom = rowTop(row);
    if (b.cells.length > 0) {
      for (let i = 1; i < areaCol; i++) d.rule(pointAt(lefts[i]!, dataTop), pointAt(lefts[i]!, dataBottom), true);
      const areaBottom = b.subtotal !== undefined ? rowTop(row + 1) : dataBottom;
      d.rule(pointAt(lefts[areaCol]!, dataTop), pointAt(lefts[areaCol]!, areaBottom), true);
    }
    if (b.subtotal !== undefined) {
      across(t, d, dataBottom, true);
      d.text(pointAt(x0 + pad, rowMid(row)), text.word("subtotal"), fs, "start", { weight: BOLD, muted: true });
      d.text(pointAt(areaX, rowMid(row)), b.subtotal, fs, area.align, { weight: BOLD, muted: true });
      row++;
    }
  });

  // TOTAL closes the table: the label over NAME and KIND, the sum under AREA.
  const totalTop = y0 + h - rowH;
  across(t, d, totalTop);
  d.rule(pointAt(lefts[areaCol]!, totalTop), pointAt(lefts[areaCol]!, y0 + h), true);
  d.text(pointAt(x0 + pad, totalTop + rowH / 2), text.word("total"), fs, "start", { weight: BOLD });
  d.text(pointAt(areaX, totalTop + rowH / 2), t.total, fs, area.align, { weight: BOLD });
}

/** The NOTES table's primitives: frame, caption, a rule, then each line's number and text.
 *  At most `3 + 2 × lines`. */
function notesNodes(t: NotesTableBox, theme: Theme, sizes: RenderSizes, out: SceneNode[]): void {
  const d = opened(t, drawer(theme, sizes, out));
  const { x0, y0, rowH, fs, pad, noW } = t;
  t.lines.forEach((l, i) => {
    const y = y0 + rowH * (1.5 + i);
    if (l.no !== "") d.text(pointAt(x0 + noW - pad, y), l.no, fs, "end");
    d.text(pointAt(x0 + noW, y), l.text, fs, "start");
  });
}

/**
 * Lower the laid-out tables to Scene primitives on the `annotations` pass (the last pass,
 * so a table always reads on top). Every backend that walks `RENDER_PASSES` gets them for
 * free; nothing is emitted when no table is present. Emitted left to right, as laid out.
 */
export function sheetTableNodes(
  t: SheetTables,
  theme: Theme,
  sizes: RenderSizes,
  text: SheetText,
  swatchThemes: SwatchThemes,
): SceneNode[] {
  const out: SceneNode[] = [];
  if (t.schedule) scheduleNodes(t.schedule, theme, sizes, text, out);
  if (t.openings) openingTableNodes(t.openings, theme, sizes, out);
  if (t.outdoor) blockTableNodes(t.outdoor, theme, sizes, text, out);
  if (t.fixtures) blockTableNodes(t.fixtures, theme, sizes, text, out);
  if (t.legend) legendNodes(t.legend, theme, sizes, out, swatchThemes);
  if (t.notes) notesNodes(t.notes, theme, sizes, out);
  return out;
}

/** Derive the schedule rows for one storey: doors first, then windows, each in element order. */
export function openingRows(elements: readonly ResolvedElement[], text: SheetText = PLAIN_SHEET_TEXT): OpeningRow[] {
  const { doors, windows } = taggable(elements);
  const { roomRects, named } = cellNamer(elements, text);
  // Only door rows name the exterior. A window's row names the room `describe()` gives it (`mainRoom`) and the
  // room across the wall, chosen the same way, in the order the rooms are written in. Centred on a gap between
  // two rooms that take the same length of it, with none across, it names both: neither holds its centre.
  const rooms = elements.filter((e): e is RRoom => e.kind === "room");
  const openAirRooms = new Set(rooms.filter((r) => openAir(r, "daylight")).map((r) => r.id));
  const main = (w: RWindow, ids: readonly string[]) =>
    mainRoom(w, ids, roomRects, DEFAULT_TOL, (id) => openAirRooms.has(id));
  const windowRooms = (w: RWindow): readonly string[] => {
    const served = [...roomRects.keys()].filter((id) => fronts(w, id, roomRects, DEFAULT_TOL));
    const first = main(w, served);
    if (first === undefined ? w.host?.arc || !isOnHost(w) : !isOnHost(w)) {
      const { between } = connectorConnection(w, roomRects, DEFAULT_TOL, "probe", charge);
      return first === undefined || between.includes(first) ? between.filter((id) => id !== EXTERIOR_NODE) : [first];
    }
    if (first === undefined) return [];
    const [minus, plus] = frontage(w, roomRects, DEFAULT_TOL);
    const [near, across, k] = (minus.get(first) ?? 0) > (plus.get(first) ?? 0) ? [minus, plus, 0] : [plus, minus, 1];
    let second = main(
      w,
      served.filter((id) => across.has(id)),
    );
    if (second === undefined) {
      const even = served.filter(
        (id) =>
          id !== first &&
          openAirRooms.has(id) === openAirRooms.has(first) &&
          Math.abs((near.get(id) ?? 0) - near.get(first)!) <= 1,
      );
      if (even.length > 0 && connectorFaces(w, roomRects, charge, DEFAULT_TOL)![k]!.holders.length === 0)
        second = main(w, even);
    }
    return served.filter((id) => id === first || id === second);
  };
  // Past the step count no window of the storey has a room, as in `describe()`.
  const read = withStepMeter(0, () => windows.map(windowRooms));
  const windowCells = "value" in read ? read.value : windows.map(() => []);
  const rows: OpeningRow[] = [];
  const addRow = (e: RDoor | RWindow, tag: string, joins: readonly string[]): void => {
    rows.push({
      tag,
      kind: e.kind,
      id: e.id,
      rooms: named(joins),
      width: openingWidth(e.width),
      ...doorSizes(e),
      type: openingType(e),
      hand: e.kind === "door" ? (doorHand(e) ?? "-") : "-",
    });
  };
  doors.forEach((d, i) => {
    addRow(d, tagOf("D", i, doors.length), connectorConnection(d, roomRects, DEFAULT_TOL).between);
  });
  windows.forEach((w, i) => {
    addRow(w, tagOf("W", i, windows.length), windowCells[i]!);
  });
  return rows;
}

/** Each measured frame draws two primitives. A sized door uses a shallow box so its
 * longer text does not extend a circle into the doorway. */
export function openingTagNodes(
  elements: readonly ResolvedElement[],
  theme: Theme,
  sizes: RenderSizes,
  drawn: readonly SceneNode[] = [],
  derivedWallsOf: DerivedWalls = () => undefined,
  groups: readonly LabelGroup[] = [],
  widthText?: SheetText,
  paper?: { bounds: Bounds; frames?: readonly TagFrame[] },
): SceneNode[] {
  const pinned = pinnedLabelNodes(drawn, groups);
  // The drawing's placements are charged to its meter (`src/draw-meter.ts`) before each test.
  const work = { charge: (n: number) => chargeDraw(1, n) };
  const sheet =
    widthText && paper
      ? {
          bounds: paper.bounds,
          frames: paper.frames ?? openingTagFrames(elements, sizes, derivedWallsOf, widthText, { work }),
        }
      : undefined;
  const frames = openingTagFrames(elements, sizes, derivedWallsOf, widthText, { drawn, pinned, sheet, work });
  const out: SceneNode[] = [];
  for (const { at, hw, hh, value, circle } of frames) {
    out.push({
      layer: "annotations",
      ...(widthText ? { sizedTagFrame: true as const } : {}),
      prim: circle
        ? { t: "circle", center: at, r: hw }
        : {
            t: "polygon",
            pts: [
              pointAt(at.x - hw, at.y - hh),
              pointAt(at.x + hw, at.y - hh),
              pointAt(at.x + hw, at.y + hh),
              pointAt(at.x - hw, at.y + hh),
            ],
          },
      paint: { fill: theme.bg, stroke: theme.annotation, width: sizes.thin },
      lineWeight: "thin",
    });
    out.push({
      layer: "annotations",
      prim: { t: "text", at, value, size: tagFont(sizes), anchor: "middle", baseline: "central" },
      paint: { fill: theme.annotation },
    });
  }
  return out;
}

/** The text nodes of every room label pinned with `label "…" at (x,y)` — the names the label pass never moves. */
function pinnedLabelNodes(nodes: readonly SceneNode[], groups: readonly LabelGroup[]): Set<SceneNode> {
  const out = new Set<SceneNode>();
  for (const g of groups) {
    if (!g.fixed) continue;
    for (let i = g.from; i < g.to; i++) if (nodes[i]!.layer === "labels") out.add(nodes[i]!);
  }
  return out;
}

/** Legend swatches follow the walls as drawn, including their styled pen. */
export function sceneLegend(
  ir: ResolvedPlan,
  hatches: readonly HatchSpec[],
  drawnRooms: RRoom[],
  wording: SheetText,
  demolished: boolean,
  fresh: boolean,
  loadBearing: boolean,
  theme: Theme,
  wallPen?: string,
) {
  // The `demolished` and `new` swatches are walls as drawn: in a `style wall { stroke }` pen, in
  // that pen (`ctxFor("wall")`). With no such style no entry carries a pen, so its bytes are unchanged.
  // A plain `legend` lists what the drawing needs explained and no fixture symbol; `legend all`
  // lists the fixtures too (SR7.34). `drawnLegend` drops a plain legend with nothing to list.
  const legendAll = ir.legendAll === true;
  return drawnLegend(
    legendEntries(
      hatches,
      ir.elements.filter((e): e is RFurniture => e.kind === "furniture"),
      demolished,
      ir.elements,
      wording,
      fresh,
      legendAll,
      boardsLegendFields(drawnRooms),
      loadBearing,
      ir._zoneFills?.rows,
    ).map((e) =>
      (e.kind === "demolished" || e.kind === "new" || e.kind === "load_bearing") &&
      wallPen !== undefined &&
      wallPen !== theme.wallStroke
        ? { ...e, pen: wallPen }
        : e,
    ),
    legendAll,
  );
}

/** Scene construction, also for readers that never serialize SVG. Each adds `place`, `settleAnnotations`
 *  (`src/annotation-settle.ts`), itself: named here, the build would keep it in one file with the tables, and the
 *  playground's first drawing needs it without them (`playground/vite.config.js`, card RM9.713). */
export const SCENE_RENDERERS = {
  sceneLegend,
  openingRows,
  openingTagNodes,
  sheetTableNodes,
  annotateScene,
  keepOnPage,
};
