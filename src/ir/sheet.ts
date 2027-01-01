/**
 * The sheet, decided in `resolve()`: the two extents a fit is measured on, the storey as drawn
 * ({@link drawnView}), the `paper` + scale resolved into a {@link ResolvedSheet}, and its
 * reports (`W_SCALE_OVERFLOW`, `W_DRAWING_OVERFLOW`, and `E_OUT_OF_RANGE` for a scale that puts
 * the sheet past the modelling range).
 *
 * Invariant: arithmetic over the resolved extent, never a rendering, so `describe()` and
 * `toScene()` read one answer; the sheet changes annotation sizes, never geometry.
 * The step meter covers opening-tag placement on a cache miss and clear room
 * sizes when collecting the rooms and measuring each candidate scale. Extreme enlargements
 * also charge the extra bounds pass where the resolver's step meter is active.
 */

import { yieldedWalls } from "./side-tables.js";
import type { AutoDimsMode, PlanNode, Point, SheetTextNode } from "../ast.js";
import type { Diagnostic } from "../diagnostics.js";
import { fmt2, MODEL_RANGE_MM, maxScaleDenominator, outOfRangeDiagnostic, plainDigits } from "../num-format.js";
import type { Registry } from "../registry.js";
import { type Bounds, extendBounds, outerFaceBounds } from "../geometry.js";
import { roomLabelAnchor, roomStampPrim } from "../elements/room.js";
import { balancedLines, fewestLines, LABEL_AREA_DROP, LABEL_LINE_PITCH, LABEL_NAME_RISE } from "../text-layout.js";
import { reachPoints, textInkPoints, titleRows } from "../chrome-layout.js";
import type { DrawnAt, DrawnBeyond, DrawnExtent, ResolvedSheet, SheetFitInput } from "../sheet.js";
import {
  drawingBounds,
  drawingOverrun,
  NOTHING_BEYOND,
  paperMm,
  resolveSheetDrawn,
  resolveSheetScale,
  readScale,
  SHEET_MM,
  sizesAtScale,
  tableRowOverrun,
  usablePlanMm,
} from "../sheet.js";
import { sheetText } from "../sheet-text.js";
import { curveOnSheet, dimStrokes, dimTextPrim, synthCurveDims } from "../elements/dim.js";
import { routeLabelPrim } from "../elements/route.js";
import {
  chargeOpeningTagSetup,
  exteriorDoorCells,
  openingTagFrames,
  type PaperOpeningTags,
} from "../opening-schedule.js";
import { chargeSteps } from "../expr.js";
import { outdoorLabelAnchor } from "../elements/outdoor.js";
import { textWidth } from "../text-metrics.js";
import { stampNeedsBasis } from "../room-stamp.js";
import { type StampAreas, StampAreaPlan } from "../analyze/stamp-areas.js";
import { withNetAreaBudget } from "../analyze/net-area-memo.js";
import { measureRoomAreas, planTableRows, planTableWidth } from "../sheet-tables.js";
import { axisPrims, NO_REACH } from "../axes.js";
import { lotLinePages } from "../lot-line.js";
import { soilBands } from "../elements/wall-soil-band.js";
import type {
  RAxis,
  RDim,
  RZone,
  RWall,
  RRoom,
  RRoute,
  RFurniture,
  ROutdoor,
  ResolvedElement,
  ResolvedPlan,
} from "./types.js";

/** What both overflow reports say of the page. */
const NOT_CLIPPED = "Nothing is clipped: where the drawing needs the room, the page grows past the paper. ";

const sizeOf = (b: Bounds): { w: number; h: number } =>
  Number.isFinite(b.minX) ? { w: b.maxX - b.minX, h: b.maxY - b.minY } : { w: 0, h: 0 };

/** How far `outer` reaches past `inner` on each side. */
const past = (inner: Bounds, outer: Bounds): DrawnBeyond => ({
  top: inner.minY - outer.minY,
  right: outer.maxX - inner.maxX,
  bottom: outer.maxY - inner.maxY,
  left: inner.minX - outer.minX,
});

/**
 * The two extents a sheet is decided from.
 *
 * `building` measures the outer wall faces with square caps on straight segments,
 * including where two wall ends form a mitre or bevel in `describe().bbox_outer`.
 * It is the plan after the demolition, as `bbox_outer` is: a `status demolish` wall (RM9.571) is
 * drawn, so it is in `drawn`, and `leaving` is the walls alone with those in, which auto-fit holds too.
 * `drawn` adds every non-wall element's own registry `bounds()` (ground,
 * fences, roof eaves, a fixture pushed outside the shell, a stair landing) and the
 * `site … boundary` ring, which is a plan-level datum with no `ElementDef` of its own, then a
 * hand-written `dim`'s ink and the positioning `axes`, across their own direction (`across`).
 *
 * `drawn` therefore CONTAINS `building` by construction, which is what makes
 * `fits === false ⟹ grown === true` a fact rather than a coincidence.
 *
 * Both fit checks start with the same square caps from {@link outerFaceBounds}.
 * This runs in `resolve()`, before the renderer builds the wall joinery.
 */
export function sheetExtents(
  elements: readonly ResolvedElement[],
  walls: readonly RWall[],
  siteBoundary: readonly Point[] | undefined,
  registry: Registry,
  text: SheetTextNode | undefined,
  autoDims: AutoDimsMode | undefined,
  axes: readonly RAxis[] | undefined,
  openingScheduleSizes?: true,
  stampAreas?: StampAreas,
) {
  const rooms = elements.filter((e): e is RRoom => e.kind === "room");
  const rects = rooms.map((r) => ({ x: r.at.x, y: r.at.y, w: r.size.w, h: r.size.h }));
  const standing = walls.filter((w) => w.status !== "demolish");
  const ob = outerFaceBounds(standing, rects);
  const faces = standing.length < walls.length ? outerFaceBounds(walls, rects) : ob;
  const leaving: DrawnExtent[] =
    faces === ob ? [] : [{ ...sizeOf(faces), beyond: past(ob, faces), ink: NOTHING_BEYOND, across: NOTHING_BEYOND }];
  const db = { ...faces };
  for (const el of elements) {
    // Walls are already in `ob` on their outer faces; taking their band here would
    // measure the building with a second ruler.
    if (el.kind === "wall") continue;
    const def = registry.byKind.get(el.kind);
    if (!def) continue;
    for (const p of def.bounds(el)) extendBounds(db, p.x, p.y);
  }
  // A `retaining` wall's soil band (BW15.5) is drawn past its face: drawn, not the building.
  for (const w of walls) for (const b of soilBands(w)) for (const p of b.extent) extendBounds(db, p.x, p.y);
  for (const p of siteBoundary ?? []) extendBounds(db, p.x, p.y);
  // A hand-written `dim`'s `bounds()` are its two measured points, but its offset line, ticks and
  // number are drawn past them, into the page margin, which grows to hold them (`dimReach`,
  // `src/chrome-layout.ts`). Their size is the dimension font's, so they are measured at the
  // denominator being tested, with the strokes and number `render` draws and the points
  // `dimReach` reads them by, as `ink`: how far they reach past the rest of the drawing.
  // (`dims auto` chains are not elements; their band is reserved.) Its `R`/`φ` call-out on a
  // curve is drawn the same way, from the arc's centre, which can stand well past the building.
  const wording = sheetText(text?.entries);
  const dims = elements.filter((e): e is RDim => e.kind === "dim").map((dm) => curveOnSheet(dm, wording));
  // A shown route's label (RM9.79) is drawn beside its longest segment at the dimension font, and can
  // run past the route's points: measured at the denominator being tested, by the box `dimReach`
  // grows the page margin with (`textInkPoints`), as ink.
  const routes = elements.filter((e): e is RRoute => e.kind === "route" && e._shown === true && e.label !== undefined);
  if (autoDims && autoDims !== "walls") synthCurveDims({ walls: standing, elements, sheetText: text }, dims);
  const fmt = wording.mm;
  // Fit, its overflow diagnostic and the issued page all read this storey's placement
  // at the chosen denominator. A finish pass may also measure other denominators.
  let cachedTags: (PaperOpeningTags & { denom: number }) | undefined;
  const tagsAt = (denom: number): PaperOpeningTags | undefined => {
    if (!openingScheduleSizes || !Number.isFinite(db.minX)) return undefined;
    if (cachedTags?.denom !== denom) {
      chargeOpeningTagSetup(elements, walls);
      cachedTags = {
        denom,
        bounds: Number.isFinite(faces.minX) ? faces : db,
        frames: openingTagFrames(
          elements,
          sizesAtScale(denom, 1),
          (e) => yieldedWalls(registry.byKind.get(e.kind), e),
          wording,
          { work: { charge: chargeSteps } },
        ),
      };
    }
    return cachedTags;
  };
  const named = elements.filter((e): e is RRoom | ROutdoor => (e.kind === "room" || e.kind === "outdoor") && !!e.label);
  if (autoDims === "rooms clear") chargeSteps(rooms.length);
  const sized = autoDims === "rooms clear" ? rooms.filter((r) => r._clearSize) : undefined;
  const pins = rooms.filter((room) => room.labelAt !== undefined);
  // Only an outlying pin can make sheet fit depend on the note. Reuse this decision at every scale.
  let areaNote: boolean | undefined;
  let pageBounds: Bounds | undefined;
  const drawn = (denom: number, showLot = true): DrawnExtent => {
    // At extreme enlargements the physical page itself can overflow. Use the
    // renderer's bounds (including its empty frame) instead of square fit caps.
    // Reuse them when the overflow report reads the same page again.
    const physical = needsPageCheck(denom);
    let base = db;
    if (physical && (walls.length || !Number.isFinite(db.minX) || (!showLot && siteBoundary))) {
      if (!pageBounds) {
        chargeSteps(elements.length);
        pageBounds = drawingBounds(elements, showLot ? siteBoundary : undefined, registry);
      }
      base = pageBounds;
    }
    const b = { ...base };
    const sizes = sizesAtScale(denom, 1);
    let labelBottom = base.maxY;
    for (const room of pins) {
      const drop = room.label ? sizes.roomFont * LABEL_AREA_DROP : 0;
      const extra = room._clearSize ? sizes.areaFont * LABEL_LINE_PITCH * (room.label ? 1 : 0.5) : 0;
      labelBottom = Math.max(labelBottom, room.labelAt!.y + drop + sizes.areaFont / 2 + extra);
    }
    if (labelBottom > base.maxY && areaNote === undefined) {
      if (stampAreas) {
        const areas = stampAreas();
        areaNote = rooms.some((room) => stampNeedsBasis(room, areas.get(room.id)));
      } else {
        const areas = withNetAreaBudget(() => measureRoomAreas(rooms, standing));
        areaNote = rooms.some((room) => stampNeedsBasis(room, areas.get(room)));
      }
    }
    const ext = (x: number, y: number): void => extendBounds(b, x, y);
    if (sized) {
      chargeSteps(sized.length);
      for (const r of sized) textInkPoints(roomStampPrim(r, roomLabelAnchor(r), sizes, wording, ""), ext);
    }
    const names = { ...base };
    const extName = (x: number, y: number): void => extendBounds(names, x, y);
    for (const dm of dims) {
      const s = dimStrokes(dm, sizes);
      for (const l of [...s.witnesses, s.line, ...s.ticks]) reachPoints({ t: "line", ...l }, ext);
      const number = dimTextPrim(dm, sizes, fmt);
      reachPoints(number, ext);
      chargeSteps(number.value.length >> 6);
      textInkPoints(number, extName);
    }
    for (const r of routes) {
      const label = routeLabelPrim(r, sizes);
      if (label) textInkPoints(label, ext);
    }
    // `across`: an axis draws its line, bubble and label at its own position, which can stand past
    // the building (and the page grows to hold them: `layoutChrome` reads the `axes` pass). They are
    // read off the primitives `axesNodes` draws (`axisPrims`), ACROSS the axis only: along it, where
    // they stand depends on the margins the layout grows, and the fit reserves that (`axisReach`).
    // They are drawn, so they widen the drawn extent; the fit gives back what they hold past the
    // drawing as it does the ink (`drawingOverrun`). With nothing drawn at all there is no drawing
    // to stand past. Only the physical size check needs the default frame in that case.
    const inked = { ...b };
    const a = { ...base };
    // Like an axis across its direction, a tag can reach beyond the drawing but never pushes a bubble out.
    for (const { at, hw, hh } of tagsAt(denom)?.frames ?? []) {
      extendBounds(a, at.x - hw, at.y - hh);
      extendBounds(a, at.x + hw, at.y + hh);
    }
    if (Number.isFinite(base.minX)) {
      for (const ax of axes ?? [])
        for (const p of axisPrims(ax, base, sizes.dimFont, NO_REACH))
          reachPoints(p, (x, y) => (ax.axis === "x" ? extendBounds(a, x, base.minY) : extendBounds(a, base.minX, y)));
      ext(a.minX, a.minY);
      ext(a.maxX, a.maxY);
    }
    // The page also grows for text it would cut (`layoutChrome`): a written number, and the names drawn
    // on one line. Only what passes the sheet margin can, so any shorter text leaves the fit alone.
    for (const el of named) {
      const room = el.kind === "room";
      chargeSteps(el.label!.length >> 6);
      // A name too wide for its floor is lettered at the smallest size, unless it is pinned.
      const size = room && el.labelAt ? sizes.roomFont : sizes.furnFont;
      const at = room ? roomLabelAnchor(el) : outdoorLabelAnchor(el);
      if (!room || !foldable(el.label!, el.size, size))
        textInkPoints(
          {
            t: "text",
            at: { x: at.x, y: at.y - size * LABEL_NAME_RISE },
            value: el.label!,
            size,
            anchor: "middle",
            baseline: "central",
          },
          extName,
        );
    }
    const text = past(base, names);
    for (const k of ["top", "right", "bottom", "left"] as const) if (!(text[k] > sizes.margin)) text[k] = 0;
    ext(base.minX - text.left, base.minY - text.top);
    ext(base.maxX + text.right, base.maxY + text.bottom);
    // `beyond`: how far the rest of the drawing reaches past each outer face, where the `dims
    // auto` band stands on drawn ground rather than past it (`drawingOverrun`, `src/sheet.ts`).
    // In the usual fit, `db` grew from `ob`, and the ink and axes from `db`. With no building
    // `ob` is empty and a reach is infinite: no chain is drawn
    // without a building, so the whole band is given back. With nothing drawn either it is
    // NaN, and the drawn extent is 0 × 0, which no area overruns.
    if (physical && areaNote) b.maxY = Math.max(b.maxY, labelBottom);
    return {
      ...sizeOf(b),
      ...(areaNote && labelBottom > base.maxY ? { footerReach: labelBottom - base.maxY } : {}),
      beyond: past(ob, base),
      ink: past(base, inked),
      across: past(base, a),
      text,
    };
  };
  // The shared sheet sees all storeys together. Give its lot-line rule the same
  // elements the renderer sees, without retaining anything on the parsed plan.
  return { building: sizeOf(ob), leaving, drawn: Object.assign(drawn, { elements, siteBoundary }), tagsAt };
}

/**
 * Can a room's name stand on its floor over several lines at `size`? The label passes then keep it
 * there (`wrapLabels`, `fitLabels`), far from any page edge. A name no form of which fits is drawn on
 * one line.
 */
function foldable(name: string, floor: { w: number; h: number }, size: number): boolean {
  const lines = balancedLines(name, fewestLines(name, size, floor.w));
  return (
    !!lines &&
    lines.length * size * LABEL_LINE_PITCH <= floor.h &&
    lines.every((line) => textWidth(line, size) <= floor.w)
  );
}

/**
 * The storey as the sheet draws it (preview-and-remodel B3a): {@link ResolvedPlan.drawn}'s
 * elements and walls, the `status demolish` walls included, in place of the plan after the
 * demolition. The SAME object when no wall is demolished, so every plan without the clause reads
 * exactly what it always did. Read by every drawing consumer (`toScene`, the drawing budget, the
 * sheet fit and `finish`), never by an analysis.
 */
export function drawnView(ir: ResolvedPlan): ResolvedPlan {
  return ir.drawn ? { ...ir, elements: ir.drawn.elements, walls: ir.drawn.walls } : ir;
}

/** Keep the usual four decimal places on existing sheets. Below 0.1, round to
 * six significant digits so an enlargement never stamps a zero denominator. */
export function fmtDenom(d: number): string {
  if (d < 0.1) return plainDigits(Number(d.toPrecision(6)));
  return Number.isInteger(d) ? String(d) : String(Number(d.toFixed(4)));
}

/**
 * The axes whose reach across the drawing a storey's sheet measures (`sheetExtents`): the storey's
 * own, unless resolving it has already reported an error. A plan with an error draws nothing (the
 * drawing budget is skipped for the same reason, `src/pipeline.ts`), and what an error dropped (an
 * import that failed, a `place` of the component it held, a body skipped for reading the error
 * value) can leave the axes standing outside what is left: a `W_DRAWING_OVERFLOW` from that alone
 * would be a follow-on of the error, which AF3 forbids. Everything else the sheet measures is as
 * it was.
 */
export function axesMeasured(
  axes: readonly RAxis[] | undefined,
  diagnostics: readonly Diagnostic[],
): readonly RAxis[] | undefined {
  return diagnostics.some((d) => d.severity === "error") ? undefined : axes;
}

/** Which of the plan's positioning axes are drawn (`SheetFitInput.axes`); nothing when none is. */
export function axesDrawn(axes: readonly RAxis[] | undefined): Pick<SheetFitInput, "axes"> {
  return axes?.length ? { axes: { x: axes.some((a) => a.axis === "x"), y: axes.some((a) => a.axis === "y") } } : {};
}

/**
 * Resolve the plan's `paper` declaration into a {@link ResolvedSheet}, and raise the
 * advisory `W_SCALE_OVERFLOW` when the building does not fit the sheet at the scale in
 * force. Returns undefined for a plan with no `paper` — the historical
 * reference-dimension sizing path, byte-for-byte unchanged.
 *
 * Fit uses the building's outer wall faces with square caps on straight segments,
 * measured against the sheet minus its margins, the `dims auto` chain
 * bands and positioning-axis bubbles, the bottom chrome band and the margin-table row
 * `schedule rooms` / `legend` occupy below it — the one rule in `src/sheet.ts`.
 *
 * An authored `scale` is never overridden: an overflow is reported and the drawing is
 * never clipped (the page grows to contain it — scene-build), because silently re-scaling
 * a drawing out from under the scale in its own title block would be a lie.
 */
export function resolveSheet(
  ast: PlanNode,
  elements: ResolvedElement[],
  walls: RWall[],
  diagnostics: Diagnostic[],
  zones: readonly RZone[] | undefined,
  siteBoundary: readonly Point[] | undefined,
  registry: Registry,
  axes: readonly RAxis[] | undefined,
  fixtureTable: ResolvedPlan["fixtureTable"],
  zoneFills?: ResolvedPlan["_zoneFills"],
) {
  if (!ast.paper) return undefined;
  const stampAreas = ast.schedule ? undefined : new StampAreaPlan().register(elements, walls);
  const {
    building: extent,
    leaving,
    drawn,
    tagsAt,
  } = sheetExtents(
    elements,
    walls,
    siteBoundary,
    registry,
    ast.sheetText,
    ast.autoDims,
    axesMeasured(axes, diagnostics),
    ast.openingScheduleSizes,
    stampAreas,
  );
  // The page's margin-table row is as wide as its tables side by side, which the paper's width has
  // to hold too (`tableRowOverrun`); measured once, in sheet mm, as `toScene()` lays it out.
  // The exterior doors' ROOM(S) cells under the allowance of a building of one storey.
  const row = tableRowOf(
    { ...ast, elements, walls, zones, _zoneFills: zoneFills, ...(fixtureTable ? { fixtureTable } : {}) },
    1,
  );
  const at = withTableRows([drawn], [row.width]);
  // A sheet always carries a SCALE row (the effective scale is stamped in below), so the
  // row count is scale-independent — pass a placeholder so the band reserved for the
  // title block does not depend on which denominator we are testing.
  const fit: SheetFitInput = {
    extent,
    autoDims: ast.autoDims ?? false,
    titleRows: ast.hide?.title ? 0 : titleRows(ast.title, "1:1").length,
    ...(ast.hide?.scale ? { scaleBarHidden: true } : {}),
    // The margin tables occupy a second band below the chrome, and it has to be reserved
    // here or the page can be issued taller than the paper it declares. Counted from the
    // same derivation `toScene()` draws them with (`planTableRows`), never re-derived.
    ...axesDrawn(axes),
    tableRows: row.rows,
  };
  const sheet = resolveSheetDrawn(resolveSheetScale(ast.paper, scaleInRange(ast, diagnostics), fit, leaving), fit, at);
  // Exactly one of the two, never both. The drawn extent CONTAINS the building, so
  // `fits === false` implies `drawingFits === false`, and the second warning would repeat
  // the first on every plan it already covers — noise, and `W_SCALE_OVERFLOW` already names
  // the same remedies. What `W_DRAWING_OVERFLOW` reports is the case nothing else could
  // see: the building fits and the drawing still does not.
  if (!sheet.fits) diagnostics.push(scaleOverflowDiagnostic(ast, sheet, fit, at));
  else if (!sheet.drawingFits) diagnostics.push(drawingOverflowDiagnostic(ast, sheet, fit, at));
  return { sheet, openingTags: tagsAt(sheet.denom), stampAreas };
}

/** The margin-table row one storey will draw, from its statements, elements and walls as
 *  drawn (`p`): how many rows deep, which a shared sheet reserves the maximum of (the
 *  second thing after the extent), and how wide (sheet mm), which is measured on the storey's own
 *  page, its exterior doors' cells under its share of the building's allowance (`exteriorDoorCells`). */
export function tableRowOf(
  p: Pick<
    ResolvedPlan,
    | "schedule"
    | "legend"
    | "legendAll"
    | "openingSchedule"
    | "outdoorSchedule"
    | "fixtureTable"
    | "notes"
    | "sheetText"
    | "elements"
    | "walls"
    | "_zoneFills"
  > & { zones?: readonly RZone[] | undefined },
  storeys: number,
): { rows: number; width: number } {
  const { elements } = p;
  const tables = {
    ...p,
    rooms: elements.filter((e): e is RRoom => e.kind === "room"),
    furniture: elements.filter((e): e is RFurniture => e.kind === "furniture"),
    outdoor: elements.filter((e): e is ROutdoor => e.kind === "outdoor"),
    text: sheetText(p.sheetText?.entries),
  };
  return {
    rows: planTableRows(tables),
    width: planTableWidth({ ...tables, exteriorCells: exteriorDoorCells(tables, storeys) }, SHEET_MM.ref),
  };
}

/**
 * Each storey's drawn extent with the width of the margin-table row its page draws (sheet mm, in
 * storey order; `0` for a page that draws none, which is left off so the extent is as it was).
 */
export function withTableRows(
  drawn: readonly ReturnType<typeof sheetExtents>["drawn"][],
  widths: readonly number[],
): DrawnAt {
  let lots: boolean[] | undefined;
  return (denom) => {
    // Fit normally reserves the site on every storey. Physical sizes need the
    // actual pages: an upper storey without a lot may even use the empty frame.
    if (!lots && drawn.length > 1 && drawn[0]?.siteBoundary && needsPageCheck(denom)) {
      chargeSteps(2 * drawn.length);
      lots = lotLinePages(drawn);
    }
    return drawn.map((d, i) => {
      const extent = d(denom, lots?.[i]);
      return widths[i] ? { ...extent, tableWidth: widths[i] } : extent;
    });
  };
}

/** Refuse an unusable written ratio before the sheet is sized. Without `paper`,
 * a scale is a title-block annotation only. Keep a rejected scale (null)
 * distinct from an omitted one (undefined) throughout the two fit passes. */
export function scaleInRange(ast: PlanNode, diagnostics: Diagnostic[]): string | undefined | null {
  if (!ast.paper || ast.scale === undefined) return ast.scale;
  const ratio = readScale(ast.scale);
  if (!ratio) {
    diagnostics.push({
      severity: "error",
      code: "E_NON_FINITE",
      message: `\`scale ${ast.scale}\` needs a finite, positive ratio on paper`,
      span: ast.scaleSpan,
    });
    return null;
  }
  const { w, h } = paperMm(ast.paper.size, ast.paper.orientation);
  const longSide = Math.max(w, h);
  const max = maxScaleDenominator(longSide);
  if (ratio.right <= ratio.left * BigInt(max)) return ast.scale;
  // Show the same unit numerator as the ceiling. A near miss must not
  // appear to equal the ceiling after rounding the quotient for display.
  const rounded = Number(ratio.denom.toFixed(1));
  const normalized =
    ast.scale.startsWith("1:") || ratio.denom <= max
      ? ""
      : ` (about 1:${plainDigits(rounded > max ? rounded : ratio.denom)})`;
  const overflow = Number.isFinite(ratio.denom * longSide) ? "" : " (the sheet length is beyond the numeric range)";
  diagnostics.push(
    outOfRangeDiagnostic(
      `\`scale ${ast.scale}\`${normalized} exceeds the maximum denominator of ${max} on ${ast.paper.size}${overflow}`,
      ast.scaleSpan,
    ),
  );
  return null;
}

/** Two opposite coordinates and an offset past each can span four model ranges.
 * Paper-sized margins stay finite. Only a grown page can overflow in physical mm. */
const needsPageCheck = (denom: number): boolean => !Number.isFinite((4 * MODEL_RANGE_MM) / denom);

/** Both overflow paths read every drawn page at the shared scale. Replace the
 * advisory with one error at the declaration if even one size cannot be printed. */
function nonFinitePage(ast: PlanNode, denom: number, drawn: readonly DrawnExtent[]): Diagnostic | undefined {
  if (!needsPageCheck(denom) || drawn.every((d) => Number.isFinite(d.w / denom) && Number.isFinite(d.h / denom)))
    return undefined;
  return {
    severity: "error",
    code: "E_NON_FINITE",
    message: `\`scale ${ast.scale}\` puts the physical page size beyond the numeric range`,
    span: ast.scaleSpan,
  };
}

/**
 * The sentence quoting a page's margin-table row that runs past the paper (`tableRowOverrun`), in
 * sheet mm, or `""`. Without `ink` beside the margin the building asks for (`W_SCALE_OVERFLOW`),
 * with it beside the page's whole left margin (`W_DRAWING_OVERFLOW`).
 */
function rowQuote(sheet: ResolvedSheet, fit: SheetFitInput, drawn: readonly DrawnExtent[], ink?: boolean): string {
  const o = tableRowOverrun(sheet.widthMm, sheet.heightMm, sheet.denom, fit, drawn, ink);
  return o
    ? `the margin tables measure ${fmt2(o.w / sheet.denom)} mm across on the sheet, against ` +
        `${fmt2(o.room / sheet.denom)} mm of paper beside the left margin. `
    : "";
}

/**
 * The advisory `W_SCALE_OVERFLOW`, built in one place so the single-storey path and the
 * multi-storey shared-sheet pass word it identically.
 *
 * It quotes BOTH numbers — the building and the drawing area it is measured against — so
 * the verdict is checkable rather than asserted, and so a reader can see when the sheet
 * FURNITURE is what consumed the room (a schedule and a legend take a real band, and
 * adding one can raise this with no change to the plan's geometry at all).
 *
 * It says nothing is clipped and the page grows past the paper where the drawing needs it, and
 * no more. The page keeps its margins: it is the paper or the laid-out content box, whichever
 * is larger (`scene-build.ts`). It can grow by less than the overrun quoted, or not at all,
 * where the fit reserves room the page does not draw: a `dims auto` band no chain runs along,
 * or another storey's deeper margin tables (every storey reserves the deepest, `src/ir.ts`).
 * It can also grow by more, since what is drawn beyond the building (ground below it, say)
 * grows the page too. How much it grows is `SceneSheet.grown`'s question, which needs a
 * laid-out Scene.
 */
export function scaleOverflowDiagnostic(
  ast: PlanNode,
  sheet: ResolvedSheet,
  fit: SheetFitInput,
  drawnAt: DrawnAt,
): Diagnostic {
  const { extent } = fit;
  const usable = usablePlanMm(sheet.widthMm, sheet.heightMm, sheet.denom, fit);
  const paper = `The drawing does not fit ${sheet.size} ${sheet.orientation} at 1:${fmtDenom(sheet.denom)} — `;
  const drawn = drawnAt(sheet.denom);
  const error = nonFinitePage(ast, sheet.denom, drawn);
  if (error) return error;
  const row = rowQuote(sheet, fit, drawn);
  return {
    severity: "warning",
    code: "W_SCALE_OVERFLOW",
    message:
      extent.w <= usable.w && extent.h <= usable.h
        ? `${paper}${row}${NOT_CLIPPED}Use a larger sheet or one fewer margin table.`
        : paper +
          `the building measures ${Math.round(extent.w)}×${Math.round(extent.h)} mm on its outer faces, ` +
          `against ${Math.round(usable.w)}×${Math.round(usable.h)} mm of drawing area once the margins, ` +
          `dimension bands, title block and margin tables are taken out. ` +
          row +
          NOT_CLIPPED +
          `Use a larger sheet, a coarser scale, or one fewer margin table.`,
    span: ast.scaleSpan ?? ast.paperSpan,
  };
}

/**
 * The advisory `W_DRAWING_OVERFLOW` — the residual `W_SCALE_OVERFLOW` cannot see.
 *
 * Same ruler, different subject. `W_SCALE_OVERFLOW` measures the BUILDING against the
 * sheet's drawing area; this measures **everything the plan draws** against that same
 * area, except that the `dims auto` band is not reserved where the drawing already holds it
 * (`drawingOverrun`, `src/sheet.ts`), because a plan draws more than the building's outer-face
 * extent contains (ground, fences, a lot line, eaves, `status demolish` walls, hand-written dimensions), and none of it
 * can make the fit test say no; nor can a positioning axis set past the building, whose line,
 * bubble and label stand at its position. Only what is drawn beyond the outer
 * faces can overrun: where it
 * reaches past a face it gives the `dims auto` band back and can push the axis
 * bubbles and the title block out, by as much as it reaches past that band (with no `dims auto`
 * on that side, by its whole reach; `examples/showcase/studio-office.arch`'s hand dimensions
 * push its axis bubbles 875 mm down, and its page 110 mm past the paper). So the message names that, not a list
 * of element kinds that goes stale. It quotes, on each axis, the drawn extent and drawing area
 * of the storey that overruns that axis the most (with one storey, its own), and the
 * OVERFLOW ITSELF, so a reader can tell a millimetre of eaves from a 40 m yard — the two want
 * different answers. A plan with no building (no room and no wall that stays on any storey, only ground, say)
 * has nothing the fit test measures, so it is told that, not that its building fits and the overrun
 * lies beyond the building's faces.
 *
 * **It does not promise the page grows by the overflow it quotes**: the fit reserves what the
 * page layout places around the drawing, but also room the page does not draw: a `dims auto`
 * band along a facade no chain runs along, and on every storey of a multi-storey plan the
 * deepest storey's margin tables, so the page can grow by less, or not at all; it never grows by giving up a
 * margin (the page is the paper or the laid-out content box, margins included, whichever is
 * larger), which is why the message says only that the page grows where the drawing needs it.
 * `test/fixtures/storeys-eaves-overflow.arch`'s eaves overrun by 1050 mm down and its upper
 * page grows exactly that. The measured page fact is `SceneSheet.grown`, which needs a
 * laid-out Scene.
 *
 * It carries no machine-applicable fix, for the reason `W_SCALE_OVERFLOW` carries none:
 * every remedy rewrites a decision the author made (which paper, which scale, how much
 * ground to draw), and picking one for them is exactly the invisible architect ADR 0005
 * refuses. Unlike `W_SCALE_OVERFLOW` there is not even a defensible default — a coarser
 * scale shrinks a building the author had already sized correctly for the sheet.
 */
export function drawingOverflowDiagnostic(
  ast: PlanNode,
  sheet: ResolvedSheet,
  fit: SheetFitInput,
  drawnAt: DrawnAt,
): Diagnostic {
  // Raised only when `drawingFits` is false and `fits` true: a storey overruns, or else a page's
  // margin-table row, pushed past the paper by what is drawn left of the building, is quoted.
  const drawn = drawnAt(sheet.denom);
  const error = nonFinitePage(ast, sheet.denom, drawn);
  if (error) return error;
  const o = drawingOverrun(sheet.widthMm, sheet.heightMm, sheet.denom, fit, drawn);
  const over = (d: number, u: number): string => (d > u ? `${Math.round(d - u)} mm` : "none");
  const measured = o
    ? `everything drawn measures ${Math.round(o.drawn.w)}×${Math.round(o.drawn.h)} mm ` +
      `against ${Math.round(o.area.w)}×${Math.round(o.area.h)} mm of drawing area, over by ` +
      `${over(o.drawn.w, o.area.w)} across and ${over(o.drawn.h, o.area.h)} down. `
    : rowQuote(sheet, fit, drawn, true);
  const paper = `${sheet.size} ${sheet.orientation} at 1:${fmtDenom(sheet.denom)}`;
  // No storey has a room or a wall that stays (only ground, say): the building's outer-face extent is 0 × 0
  // (`sheetExtents`), so there is no building to fit, and nothing is drawn "beyond" it.
  const noBuilding = fit.extent.w === 0 && fit.extent.h === 0;
  return {
    severity: "warning",
    code: "W_DRAWING_OVERFLOW",
    message:
      (noBuilding
        ? `The plan has no room and no wall that stays, and the DRAWING does not fit ${paper} — ${measured}` +
          `The fit test measures only a building's outer faces, and here it has nothing to measure`
        : `The BUILDING fits ${paper}, but the whole DRAWING does not — ${measured}` +
          `The overrun comes from what is drawn beyond the building's outer faces, which the fit test does ` +
          `not measure`) +
      `, so \`sheet.fits\` is still true. ${NOT_CLIPPED}` +
      `Use a larger sheet, a coarser scale, or draw less${noBuilding ? "" : " beyond the building"}.` +
      // Lettering keeps its size on paper, so a coarser scale does not shorten it.
      (drawn.some(({ text: t }) => t && t.top + t.right + t.bottom + t.left > 0)
        ? " Shorten the name or dimension text that runs past the sheet margin: it is as long at any scale."
        : ""),
    span: ast.paperSpan ?? ast.scaleSpan,
  };
}
