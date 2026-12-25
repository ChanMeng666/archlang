/**
 * **Paper size + operative drawing scale** — the sheet layer.
 *
 * Without a `paper` setting every drawn size is a fraction of the drawing's own
 * reference dimension (`refDim = max(drawW, drawH)`, see `scene-build.ts`). That is
 * self-similar and looks right at one building size, but it is not drafting: a 100 m
 * museum gets 3 m room labels, 280 mm wall strokes and 17 m page margins, because the
 * annotations grow with the building instead of staying fixed on the sheet.
 *
 * `paper A1 landscape` + `scale 1:200` flips that around, the way a drawing board
 * does: **every annotation size is a constant number of millimetres ON THE SHEET**,
 * multiplied by the scale denominator to land in plan millimetres. A 3.5 mm room label
 * is 3.5 mm of ink whether the building is 7 m or 100 m across; only how much building
 * fits on the sheet changes.
 *
 * This module owns that arithmetic, and nothing else:
 *
 * - {@link PAPER_SIZES} — the ISO 216 table (portrait mm), in ONE place.
 * - {@link SHEET_MM} — the paper-millimetre constant table (GB/T-style drafting
 *   practice): label heights, the heavy/thin pen pair, hatch pitch, page margin.
 * - {@link sizesFromPaper} — the second `RenderSizes` constructor. It produces the
 *   *same struct* the refDim path produces, so every downstream renderer is agnostic
 *   to which constructor ran.
 * - {@link fitsOnSheet} / {@link chooseScaleDenominator} — the closed-form fit test and
 *   the 4-candidate auto-fit, both pure functions of the building's outer-face extent.
 *
 * **The compatibility contract:** a plan with no `paper` never reaches this module.
 * The refDim formulas run unchanged and output is byte-identical (`scale` alone stays
 * annotation-only, exactly as before). `paper` is the opt-in that makes `scale`
 * operative.
 *
 * `drawingBounds` and `renderSizes` are shared by `scene-build.ts` and the resolver, so a size is
 * checked on the drawing that is drawn.
 */

import { chromeBandDepth, GAP_F, tableBandDepth } from "./chrome-layout.js";
import { axisReach } from "./axes.js";
import type { RenderSizes } from "./scene.js";
import type { AutoDimsMode, Point } from "./ast.js";
import type { Bounds } from "./geometry.js";
import { emptyBounds, extendBounds } from "./geometry.js";
import type { ResolvedElement } from "./ir.js";
import type { Registry } from "./registry.js";

import { PAPER_ORIENTATIONS, PAPER_SIZES } from "./grammar/tokens.js";
import type { PaperOrientation, PaperSize } from "./grammar/tokens.js";

// The paper vocabulary is grammar (the parser reads it), so it lives in `grammar/tokens.ts`;
// re-exported here, where the sheet that draws on it and every importer already look.
export { PAPER_ORIENTATIONS, PAPER_SIZES };
export type { PaperOrientation, PaperSize };

/** ISO 216 trimmed sizes in millimetres, PORTRAIT (short × long). One table, once. */
export const PAPER_MM: Record<PaperSize, { w: number; h: number }> = {
  A4: { w: 210, h: 297 },
  A3: { w: 297, h: 420 },
  A2: { w: 420, h: 594 },
  A1: { w: 594, h: 841 },
  A0: { w: 841, h: 1189 },
};

/** The sheet dimensions in millimetres with the orientation applied. */
export function paperMm(size: PaperSize, orientation: PaperOrientation): { w: number; h: number } {
  const p = PAPER_MM[size];
  return orientation === "landscape" ? { w: p.h, h: p.w } : { w: p.w, h: p.h };
}

/**
 * Drafting constants in **millimetres on the sheet** (GB/T 50001 / ISO 128 practice).
 * Multiplied by the scale denominator to reach plan millimetres. Tuned so a small
 * dwelling on `paper A4` + `scale 1:50` reads close to the historical refDim look
 * (a 7 m studio's 3.5 mm label lands at 175 plan mm where refDim gave 210), while a
 * 100 m building on `paper A1` + `scale 1:200` gets the SAME 3.5 mm of ink instead of
 * a 3 m label.
 */
export const SHEET_MM = {
  /** Room name text height. */
  roomLabel: 3.5,
  /** Room area text height (the smaller second line). */
  areaText: 2.5,
  /** Dimension text height. */
  dimText: 2.5,
  /** Furniture / fixture label text height. */
  furnLabel: 2,
  /** The heavy pen: cut wall outlines (`lineWeight: "heavy"`). */
  heavy: 0.5,
  /** The thin pen: dimensions, witness lines, glazing, chrome rules. */
  thin: 0.18,
  /** Poché hatch pitch. */
  hatchGap: 1.2,
  /** Page margin on every side (before the annotation bands grow it). */
  margin: 15,
  /**
   * The annotation REFERENCE length: how much sheet the historical `refDim * <fraction>`
   * chrome formulas are read against in paper mode. `refDim = 100 mm × denominator`
   * turns every one of those tuned fractions into a plain drafting millimetre — the
   * scale bar's `refDim * 0.014` bar height becomes 1.4 mm, the north arrow's
   * `refDim * 0.045` radius 4.5 mm, the dimension tick's `refDim * 0.012` 1.2 mm — so
   * the chrome and the tick marks are paper-sized for free, with no second code path.
   */
  ref: 100,
} as const;

/**
 * Dimension-chain slot geometry, in multiples of the dimension font: the openings
 * chain sits at `CHAIN_BASE`, each further chain `CHAIN_STEP` beyond it. Fixed per
 * chain (not packed), so omitting a chain leaves its slot empty instead of reflowing
 * the others. Lives here rather than in `scene-build.ts` because the sheet fit test
 * must reserve exactly the band those chains occupy — one source, no retyping.
 */
export const CHAIN_BASE = 1.2;
export const CHAIN_STEP = 2.2;
/** Chains a `dims auto all` facade can carry (openings · axis · overall). */
export const CHAIN_SLOTS = 3;
/**
 * How far the outermost dimension chain reaches past a facade, in dimension-font
 * multiples: the last chain's offset, plus the text's own offset off that line
 * (`dimFont * 0.7`, see `elements/dim.ts`), plus the half-box `dimReach` inflates a
 * text anchor by (`dimFont * 1`).
 */
export const DIM_BAND_FONTS = chainReach(CHAIN_SLOTS - 1);

/** How far a chain in `slot` reaches past its facade, in dimension fonts (see {@link DIM_BAND_FONTS}). */
function chainReach(slot: number): number {
  return CHAIN_BASE + slot * CHAIN_STEP + 0.7 + 1;
}

/**
 * How deep, in sheet mm, the `dims auto` chains stand past the building's outer faces:
 * `[bottom and left, top and right]` (`synthDims`, `scene-build.ts`). `walls` draws one
 * chain, in the innermost slot, on every facade; `rooms` its axis chain and `overall` its
 * overall one, on the bottom and the left only; `all` (and `true`) all three, and on the top
 * and the right too (where a facade carries openings, but its wall-thickness figures can stand
 * outside one that does not).
 */
export function chainBand(mode: boolean | AutoDimsMode): [number, number] {
  if (!mode) return [0, 0];
  const d = chainReach(mode === "walls" ? 0 : mode === "rooms" ? 1 : CHAIN_SLOTS - 1) * SHEET_MM.dimText;
  return [d, mode === "overall" || mode === "rooms" ? 0 : d];
}

/** The dimension band reserved on each dimensioned side, in sheet mm. */
export const DIM_BAND_MM = DIM_BAND_FONTS * SHEET_MM.dimText;

/**
 * Clear gap a dimension NUMBER must keep from its neighbour in the same chain, in
 * dimension-font multiples. Below it the chain is crowded and its numbers stagger — see
 * `staggerChain` in `scene-build.ts`.
 *
 * Defined in `text-metrics.ts` (with the width estimate it is always compared against) and
 * re-exported here, where it is read alongside the chain-slot geometry: an ELEMENT module
 * needs it too, and `sheet.ts` reaches the element registry through `chrome-layout.ts`, so
 * importing it from here would close a load-time cycle.
 *
 * `DIM_BAND_FONTS` above deliberately does NOT move for the stagger: a staggered number is
 * flipped to the INNER side of its own dimension line (`dimFont * 0.7` back instead of
 * forward), so a chain's outward reach is unchanged and the band stays exactly as deep as
 * this file reserves. That inner side is free by construction — `CHAIN_STEP` is 2.2, which
 * is two 0.7 standoffs plus two half cap-heights plus clearance, i.e. the step was already
 * sized for text on both sides of the gap between two chains.
 */
export { DIM_TEXT_GAP } from "./text-metrics.js";

/** The scale denominators auto-fit may choose from, finest first. */
export const AUTO_SCALE_DENOMINATORS = [50, 100, 200, 500] as const;

/** A `paper A1 [landscape|portrait]` declaration, as authored. */
export interface PaperSpec {
  size: PaperSize;
  orientation: PaperOrientation;
}

/**
 * The resolved sheet: the declared paper plus the **operative** scale denominator
 * (authored, or chosen by auto-fit) and whether the building actually fits at it.
 * Computed once in `resolve()` — see {@link resolveSheetSpec} — so `describe()`,
 * `toScene()` and the diagnostics all read one answer.
 */
export interface ResolvedSheet extends PaperSpec {
  /** Sheet width/height in mm, orientation applied. */
  widthMm: number;
  heightMm: number;
  /** The operative scale denominator (`1:<denom>`). */
  denom: number;
  /** True when the denominator came from auto-fit rather than a `scale` statement. */
  auto: boolean;
  /**
   * Does the building's outer-face extent (the walls that stay) fit the sheet at this denominator, and every page's
   * margin-table row fit across it beside the margin the building asks for ({@link tableRowOverrun})?
   */
  fits: boolean;
  /**
   * Does **everything the plan draws** fit that same drawing area?
   *
   * {@link fits} is a claim about the BUILDING, and deliberately stays one: it is what
   * auto-fit chooses a denominator against and what `W_SCALE_OVERFLOW` reports. But a plan
   * draws more than its building — an `outdoor` surface, a `fence`, a `site … boundary`,
   * a `roof` eaves line, a hand-written `dim`'s line and number (measured at the scale in
   * force, as the page margin measures them), an axis set past the building — and none of that is in the building's outer-face extent, so
   * none of it can make `fits` say no. Without this, a 4 × 3 m cottage with a 40 m yard
   * reports `fits: true` on a page 57% taller than the A4 it declares, with no diagnostic.
   *
   * **Same ruler, different extent.** This is the fit rule again ({@link drawingOverrun}),
   * on the extent of everything drawn, with one correction: the `dims auto` band is
   * reserved only where the drawing does not already hold it. The chains stand off the
   * building's outer faces, so where ground reaches past a facade the band lies on that
   * ground, inside the drawn extent, and reserving it again beyond the ground counted it
   * twice. `fits === false` still implies `drawingFits === false`, and the interesting
   * case is the other one — `fits` true, `drawingFits` false, which raises
   * `W_DRAWING_OVERFLOW`. A margin-table row that hand-dimension ink or an axis drawn left of
   * the building pushes past the paper is such a case too ({@link tableRowOverrun} with `ink`).
   *
   * **It is still not "the page grew", and must never be renamed to suggest it is.** It is
   * decided without a Scene, against the drawing area the layout will leave (the margins it
   * grows around the chains, the axis bubbles, the title block and the tables:
   * {@link drawingOverrun}), so where that model is exact the two agree —
   * `test/fixtures/storeys-eaves-overflow.arch`'s eaves overrun by 1050 plan mm at 1:75 and its
   * upper page comes out 1050 mm taller — but it is not exact everywhere: the sheet reserves the
   * `dims auto` band along a facade no chain runs along (a curved one, or a top or right one
   * with no opening under `dims auto all`) and the deepest storey's margin-table row on every
   * storey, so it can quote more than the page grows, or warn on a page that came out
   * paper-sized. The measured page fact is `SceneSheet.grown` (`src/scene.ts`), which
   * needs a laid-out Scene and therefore cannot exist here; `describe()` never builds one.
   *
   * Reporting the residual rather than widening `fits` is deliberate. Feeding ground into
   * the fit extent would change which denominator auto-fit picks on every site plan and
   * raise `W_SCALE_OVERFLOW` on drawings that are perfectly issuable today — a
   * false-positive generator. See {@link resolveSheetSpec}.
   */
  drawingFits: boolean;
}

/** What the fit test needs to know about a plan besides its size. */
export interface SheetFitInput {
  /** The building's extent on its OUTER wall faces, in plan mm. */
  extent: { w: number; h: number };
  /**
   * The `dims auto` mode, or whether it is on: each side its chains stand on then reserves
   * their band ({@link chainBand}); `true` reserves the deepest band on all four sides.
   */
  autoDims: boolean | AutoDimsMode;
  /** How many rows the title block will carry (0 = none drawn). */
  titleRows: number;
  /** `scale … hidden`: no scale bar in the bottom band. */
  scaleBarHidden?: boolean;
  /**
   * How many rows the MARGIN-TABLE band will carry — the taller of the `schedule rooms`
   * and `legend` tables, `0` when the plan opted into neither. Counted by
   * {@link import("./sheet-tables.js").tableBandRows}.
   *
   * Required, not optional, on purpose: a table invisible to this rule lets a plan be
   * issued taller than its own declared paper with `sheet.fits === true`. A caller that
   * cannot forget the field cannot introduce that.
   */
  tableRows: number;
  /**
   * Does the plan draw `x` positioning axes (bubbles below the drawing, the line's lead above
   * it) and `y` ones (bubbles left, lead right)? Absent: none. The bubbles stand past the
   * dimensions, and the page margin grows to hold them, so the fit reserves them too.
   */
  axes?: { x: boolean; y: boolean };
}

/**
 * How far everything one storey draws reaches past the building's OUTER faces on each
 * side, in plan mm (never negative): the ground, fences, lot line and eaves beyond each
 * facade. Measured by `sheetExtents` (`src/ir/sheet.ts`) on the same outer-face extent
 * `fits` reads.
 */
export interface DrawnBeyond {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

/** Nothing drawn past the building: what a caller that knows only the drawn SIZE passes. */
export const NOTHING_BEYOND: DrawnBeyond = { top: 0, right: 0, bottom: 0, left: 0 };

/** The extent of everything one storey draws, and how far it reaches past the building. */
export interface DrawnExtent {
  w: number;
  h: number;
  /** How far the drawing reaches past each outer face of the building (hand-dimension ink aside). */
  beyond: DrawnBeyond;
  /** Lowest pinned room stamp past the drawing. The area note needs the bottom gap under it. */
  footerReach?: number;
  /** How far hand-written `dim` ink (line, ticks, number) reaches past the rest of the drawing. */
  ink: DrawnBeyond;
  /**
   * Independent reach past the rest of the drawing: sized opening frames and the positioning axes
   * ACROSS their own direction. For the axes this counts an `x` axis's line, bubble and label to the left and right, a `y`
   * axis's above and below. An axis set past the building stands there, and the page grows to
   * hold it, so it is part of `w`/`h`, and {@link drawingOverrun} gives it back as it does the
   * ink. Along an axis the line's lead and the bubble are reserved instead ({@link axisReach}),
   * because the layout places them past the drawing and its dimensions.
   */
  across: DrawnBeyond;
  /**
   * How wide this page's margin-table row is, in sheet mm: its tables side by side, as
   * {@link import("./sheet-tables.js").planTableWidth} counts them. Absent or `0`: the page draws
   * none, and no width is asked of the paper ({@link tableRowOverrun}).
   */
  tableWidth?: number;
}

/** Every storey's {@link DrawnExtent} at a scale denominator (a hand `dim`'s ticks and number scale with it). */
export type DrawnAt = (denom: number) => readonly DrawnExtent[];

/** Nothing drawn past the building: what the building's own fit reads. */
const NOTHING_DRAWN: Omit<DrawnExtent, "w" | "h"> = {
  beyond: NOTHING_BEYOND,
  ink: NOTHING_BEYOND,
  across: NOTHING_BEYOND,
};

/**
 * The drawable area of the sheet in **plan millimetres** at `denom`: the paper less, on
 * each side, the margin the page layout gives that side around the building and its
 * `dims auto` chains, and below the building the bottom chrome (scale bar / title block)
 * and the margin-table row too (see {@link drawingOverrun}, which this is with nothing
 * drawn past the building). Never negative. The plan’s `axes` bubbles are reserved too when
 * `input` carries them (the first member of the union is the published parameter type).
 *
 * This is the ONE fit rule. It is a closed-form function of the IR (no rendered
 * geometry), so `resolve()` can decide the scale, raise `W_SCALE_OVERFLOW` and stamp
 * `describe().sheet.fits` without building a Scene — and `toScene()` never re-derives
 * a second, subtly different answer.
 *
 * Every band the layout draws — the table row included — must be reserved here, because
 * everything in this module is a promise about the bytes: a band the layout draws and the
 * rule does not reserve is a page taller than its own `paper` with `fits === true` on it.
 * And no more than the layout draws: a margin reserved on top of a band the layout lets
 * stand in that margin is a warning on a page that came out paper-sized.
 */
export function usablePlanMm(
  widthMm: number,
  heightMm: number,
  denom: number,
  input:
    | Pick<SheetFitInput, "autoDims" | "titleRows" | "tableRows" | "scaleBarHidden">
    | Pick<SheetFitInput, "autoDims" | "titleRows" | "tableRows" | "scaleBarHidden" | "axes">,
): { w: number; h: number } {
  const a = drawingArea(widthMm, heightMm, denom, input, NOTHING_DRAWN);
  return { w: Math.max(0, a.w), h: Math.max(0, a.h) };
}

/** Does the building fit the sheet at this denominator? (See {@link usablePlanMm}.) */
export function fitsOnSheet(widthMm: number, heightMm: number, denom: number, input: SheetFitInput): boolean {
  const u = usablePlanMm(widthMm, heightMm, denom, input);
  return input.extent.w <= u.w && input.extent.h <= u.h;
}

/**
 * The drawing area one storey's DRAWN extent is measured against, in plan mm: the paper
 * less, on each side, the page margin the layout grows there (`layoutChrome`,
 * `src/chrome-layout.ts`), less what of the hand-dimension ink and the axes the drawn extent
 * already counts.
 *
 * The layout grows a side's margin from the sheet margin to what stands past the drawing
 * plus a gap, `max(margin, reach + gap)`; the bottom one to `max(margin, reach + chrome +
 * tables)`, with two gaps for the chrome when none is drawn. What stands past the drawing:
 *
 * - the `dims auto` chains, at most {@link DIM_BAND_MM} past the building's outer face
 *   (where they stand: `chainOffset` in `scene-build.ts`, from the same
 *   {@link CHAIN_BASE}/{@link CHAIN_STEP}), less what of that the drawing already reaches
 *   (`beyond`: ground, eaves, a fence, the lot line past that face);
 * - hand-written `dim` ink (`ink`: line, ticks, number past the rest of the drawing);
 * - the positioning axes ({@link axisReach}): past the dimensions, the bubbles on the
 *   bottom (`x` axes) and the left (`y` axes); the line's lead on the top and the right;
 * - an axis standing past the rest of the drawing across its own direction (`across`: an `x`
 *   axis set left or right of the building, a `y` one above or below). The layout measures it
 *   from the drawing as it measures the chains, not past them, and places the bubbles past the
 *   dimensions alone, so it does not stack on either: the side takes the larger.
 *
 * Each side's margin is reached first and the two sides summed, so a mirrored plan sums the
 * same two numbers. A plan with no building reaches infinitely far past its (absent) outer
 * faces and draws no chain; one that draws nothing at all has NaN reaches and a 0 × 0 drawn
 * extent, and `0 > NaN` is false, so it never overruns (and no NaN is ever quoted).
 */
function drawingArea(
  widthMm: number,
  heightMm: number,
  denom: number,
  input: Pick<SheetFitInput, "autoDims" | "titleRows" | "tableRows" | "scaleBarHidden" | "axes">,
  d: Omit<DrawnExtent, "w" | "h">,
): { w: number; h: number; tables: number } {
  const ref = SHEET_MM.ref * denom;
  const gap = ref * GAP_F;
  const [lo, hi] = chainBand(input.autoDims);
  const margin = SHEET_MM.margin * denom;
  const below =
    (chromeBandDepth(ref, input.titleRows, input.scaleBarHidden) || 2 * gap) + tableBandDepth(ref, input.tableRows);
  const ax = axisReach(SHEET_MM.dimText * denom);
  const x = input.axes?.x === true;
  const y = input.axes?.y === true;
  const { beyond: b, ink: i, across: c } = d;
  // What the drawn extent already holds past the drawing on a side is its ink or an axis across,
  // whichever reaches further, and is given back. With no axis across (`0`) this is the rule as
  // it was, value for value: every other term is >= 0 or NaN, and `Math.max` with 0 keeps either.
  const side = (
    band: number,
    reach: number,
    ink: number,
    across: number,
    tag: number,
    lead: number,
    under: number,
  ): number => {
    band *= denom;
    return (
      Math.max(margin, Math.max(Math.max(band - Math.min(band, reach), ink) + tag, lead, across) + under) -
      Math.max(ink, across)
    );
  };
  const left = side(lo, b.left, i.left, c.left, y ? ax.tag : 0, 0, gap);
  return {
    w: widthMm * denom - (left + side(hi, b.right, i.right, c.right, 0, y ? ax.lead : 0, gap)),
    h:
      heightMm * denom -
      (side(hi, b.top, i.top, c.top, 0, x ? ax.lead : 0, gap) +
        Math.max(
          side(lo, b.bottom, i.bottom, c.bottom, x ? ax.tag : 0, 0, below),
          d.footerReach === undefined ? 0 : d.footerReach + 1.5 * gap - Math.max(i.bottom, c.bottom),
        )),
    // The margin-table row starts at the drawing's left edge, which the ink or an axis across given
    // back above stands past, and the right margin grows to hold it and a gap (`layoutChrome`): the
    // width it has is the paper less the page's whole left margin and that gap.
    tables: widthMm * denom - (left + Math.max(i.left, c.left) + gap),
  };
}

/**
 * Does any storey's DRAWN extent overrun its drawing area ({@link drawingArea})? `undefined`
 * when everything drawn fits; otherwise, on each axis, the drawn extent and drawing area of
 * the storey that overruns it the most (the first on a tie; on an axis nothing overruns, the
 * storey that comes closest) — what `W_DRAWING_OVERFLOW` quotes. With one storey that is its
 * extent and area. `input.extent` (the building) is not read. `d − a > 0` is `d > a`
 * exactly: a float difference rounds to zero only when it is zero.
 */
export function drawingOverrun(
  widthMm: number,
  heightMm: number,
  denom: number,
  input: SheetFitInput,
  drawn: readonly DrawnExtent[],
): { drawn: { w: number; h: number }; area: { w: number; h: number } } | undefined {
  const worst = { w: -Infinity, h: -Infinity };
  const out = { drawn: { w: 0, h: 0 }, area: { w: 0, h: 0 } };
  for (const d of drawn) {
    const area = drawingArea(widthMm, heightMm, denom, input, d);
    for (const k of ["w", "h"] as const)
      if (d[k] - area[k] > worst[k]) {
        worst[k] = d[k] - area[k];
        out.drawn[k] = d[k];
        out.area[k] = area[k];
      }
  }
  return worst.w > 0 || worst.h > 0 ? out : undefined;
}

/**
 * Does any page's margin-table row run past the paper's right edge? `undefined` when every row
 * fits; otherwise the row's width and the width it has, in plan mm, on the page it overruns most.
 *
 * Each page draws its own row ({@link DrawnExtent.tableWidth}), from its drawing's left edge, and
 * the page's right margin grows to hold it (`layoutChrome`, `src/chrome-layout.ts`): the row has the
 * paper's width less the page's left margin and a gap. Without `ink` the margin is the one the
 * building, its `dims auto` chains, the axis bubbles and the ground drawn past it ask for
 * ({@link drawingArea} with no hand-dimension ink and no axis across): every one of them is a fixed
 * size on the sheet or shrinks on it at a coarser scale, as the row does not, so no coarser scale
 * holds the row better and this decides {@link ResolvedSheet.fits} at the scale the building chose.
 * With `ink` the margin is the page's whole left margin, hand-dimension ink and axes across
 * included, which a coarser scale does shrink: that decides {@link ResolvedSheet.drawingFits}
 * ({@link resolveSheetDrawn}).
 */
export function tableRowOverrun(
  widthMm: number,
  heightMm: number,
  denom: number,
  input: Pick<SheetFitInput, "autoDims" | "titleRows" | "tableRows" | "scaleBarHidden" | "axes">,
  drawn: readonly DrawnExtent[],
  ink?: boolean,
): { w: number; room: number } | undefined {
  let worst: { w: number; room: number } | undefined;
  for (const d of drawn) {
    if (!d.tableWidth) continue;
    const w = d.tableWidth * denom;
    const room = drawingArea(
      widthMm,
      heightMm,
      denom,
      input,
      ink ? d : { ...d, ...NOTHING_DRAWN, beyond: d.beyond },
    ).tables;
    // `w - room > 0` is `w > room` exactly; a NaN room (a page that draws nothing) never overruns.
    if (w - room > 0 && (worst === undefined || w - room > worst.w - worst.room)) worst = { w, room };
  }
  return worst;
}

/**
 * Auto-fit: the **finest** scale that still fits, from the fixed candidate list
 * {@link AUTO_SCALE_DENOMINATORS} (a smaller denominator draws the building bigger).
 * Closed form — four fit tests, no search. When even the coarsest candidate overflows
 * it returns that coarsest one with `fits: false`, so the drawing is still produced
 * (and `W_SCALE_OVERFLOW` explains why it is tight).
 */
export function chooseScaleDenominator(
  widthMm: number,
  heightMm: number,
  input: SheetFitInput,
): { denom: number; fits: boolean } {
  for (const denom of AUTO_SCALE_DENOMINATORS) {
    if (fitsOnSheet(widthMm, heightMm, denom, input)) return { denom, fits: true };
  }
  return { denom: AUTO_SCALE_DENOMINATORS[AUTO_SCALE_DENOMINATORS.length - 1]!, fits: false };
}

/** Parse `"1:50"` → 50. Returns null for anything that is not `<n>:<n>` with n > 0. */
export function scaleDenominator(scale: string | undefined): number | null {
  if (scale === undefined) return null;
  const m = /^(\d+(?:\.\d+)?):(\d+(?:\.\d+)?)$/.exec(scale);
  if (!m) return null;
  const a = Number(m[1]);
  const b = Number(m[2]);
  if (!(a > 0) || !(b > 0)) return null;
  return b / a;
}

/**
 * Resolve a declared `paper` (+ optional `scale`) against a plan's extent: pick the
 * operative denominator and record whether it fits.
 *
 * An authored `scale` is **never overridden** — a drawing is issued at the scale the
 * author put in the title block. If it does not fit, the caller raises the advisory
 * `W_SCALE_OVERFLOW` and the page grows to contain the drawing.
 *
 * `drawn` is the extent of everything the plan DRAWS — the building, plus the ground,
 * fences, lot line and eaves the building extent does not contain. It decides
 * {@link ResolvedSheet.drawingFits} and **nothing else**: the denominator, `fits` and
 * `W_SCALE_OVERFLOW` are all measured on `input.extent` exactly as before, so widening
 * what a page reports cannot move what a page IS. It is a positional parameter rather
 * than a field on {@link SheetFitInput} for that reason — the fit test must not be able
 * to reach it — and it is required rather than optional for the reason `tableRows` is
 * (see there): a caller that can forget it is how the gap opened.
 *
 * This public form knows only the drawn SIZE, not how far it reaches past the building,
 * so it gives no `dims auto` band back ({@link NOTHING_BEYOND}). `resolve()` calls
 * {@link resolveSheetDrawn} with each storey's measured reach.
 */
export function resolveSheetSpec(
  paper: PaperSpec,
  scale: string | undefined,
  input: SheetFitInput,
  drawn: { w: number; h: number },
): ResolvedSheet {
  return resolveSheetDrawn(resolveSheetScale(paper, scale, input), input, () => [
    { w: drawn.w, h: drawn.h, beyond: NOTHING_BEYOND, ink: NOTHING_BEYOND, across: NOTHING_BEYOND },
  ]);
}

/**
 * Decide the building's paper scale before measuring scale-dependent ink on its pages. `leaving`:
 * the walls of each storey with its `status demolish` ones, which are not the building but have to
 * stay on the paper (RM9.571), so an auto-fitted scale is coarsened until they do.
 */
export function resolveSheetScale(
  paper: PaperSpec,
  scale: string | undefined,
  input: SheetFitInput,
  leaving: readonly DrawnExtent[] = [],
): Omit<ResolvedSheet, "drawingFits"> {
  const { w: widthMm, h: heightMm } = paperMm(paper.size, paper.orientation);
  const declared = scaleDenominator(scale);
  let { denom, fits } =
    declared !== null
      ? { denom: declared, fits: fitsOnSheet(widthMm, heightMm, declared, input) }
      : chooseScaleDenominator(widthMm, heightMm, input);
  if (declared === null)
    for (const d of AUTO_SCALE_DENOMINATORS)
      if (d > denom && drawingOverrun(widthMm, heightMm, denom, input, leaving)) denom = d;
  return { ...paper, widthMm, heightMm, denom, auto: declared === null, fits };
}

/** Measure each storey's drawn reach at the chosen scale, giving back the auto-dimension
 * band where the drawing already holds it, and each page's margin-table row against the paper. */
export function resolveSheetDrawn(
  sheet: Omit<ResolvedSheet, "drawingFits">,
  input: SheetFitInput,
  drawnAt: DrawnAt,
): ResolvedSheet {
  const { widthMm, heightMm, denom } = sheet;
  const drawn = drawnAt(denom);
  // A page whose margin-table row runs past the paper beside the building's own margin does not fit
  // it, whatever the building does (`tableRowOverrun`); the scale stays the one chosen, since no
  // coarser scale holds the row better there.
  const fits = sheet.fits && !tableRowOverrun(widthMm, heightMm, denom, input, drawn);
  // `fits &&` states the invariant rather than leaning on float rounding: the drawn extent
  // contains the building and the band given back is never more than the drawing holds, so
  // a building that does not fit is a drawing that does not. A row pushed off the paper by the
  // hand-dimension ink or an axis drawn left of the building is the drawing's overrun.
  const drawingFits =
    fits &&
    !drawingOverrun(widthMm, heightMm, denom, input, drawn) &&
    !tableRowOverrun(widthMm, heightMm, denom, input, drawn, true);
  return { ...sheet, fits, drawingFits };
}

/**
 * The second {@link RenderSizes} constructor: every size a fixed number of sheet
 * millimetres × the scale denominator. Same struct as the refDim path, so nothing
 * downstream branches on which one ran.
 *
 * `lineWeight` is the theme's pen multiplier, applied to the strokes only (exactly as
 * the refDim path applies it), so `theme { lineWeight: … }` keeps working.
 */
export function sizesFromPaper(sheet: ResolvedSheet, lineWeight: number): RenderSizes {
  return sizesAtScale(sheet.denom, lineWeight);
}

/** {@link sizesFromPaper} at a scale denominator alone; at `1` its sizes are paper millimetres
 *  (the DXF's lineweights read its pens there, `src/export/dxf.ts`). */
export function sizesAtScale(d: number, lineWeight: number): RenderSizes {
  return {
    refDim: SHEET_MM.ref * d,
    wallStroke: SHEET_MM.heavy * d * lineWeight,
    thin: SHEET_MM.thin * d * lineWeight,
    roomFont: SHEET_MM.roomLabel * d,
    areaFont: SHEET_MM.areaText * d,
    dimFont: SHEET_MM.dimText * d,
    furnFont: SHEET_MM.furnLabel * d,
    margin: SHEET_MM.margin * d,
    hatchGap: SHEET_MM.hatchGap * d,
  };
}

/**
 * The extent a drawing is sized from: every element's `bounds()` and the lot line the caller
 * passes, or a default 1000 mm frame when nothing draws. Moved verbatim from `scene-build.ts`'s
 * `planBounds` so the resolver measures the drawing exactly as `toScene()` will size it: a caller
 * measuring one page passes the lot line that page draws (`drawnLotLine`, `src/lot-line.ts`, as
 * `toScene()` and the drawn-size checks do), which on a storey with no lot line is none.
 */
export function drawingBounds(
  elements: readonly ResolvedElement[],
  siteBoundary: readonly Point[] | undefined,
  registry: Registry,
): Bounds {
  const b = emptyBounds();
  for (const el of elements) {
    const def = registry.byKind.get(el.kind);
    if (!def) continue;
    for (const p of def.bounds(el)) extendBounds(b, p.x, p.y);
  }
  // The lot line is a plan-level DATUM, not an element, so it has no `ElementDef.bounds`
  // to contribute through — but it is drawn, and a drawn thing outside the page is a
  // clipped drawing. Absent on every plan that declares no `boundary`, so the extent
  // (and therefore every derived size) is unchanged for them.
  for (const p of siteBoundary ?? []) extendBounds(b, p.x, p.y);
  if (!Number.isFinite(b.minX)) {
    // Nothing to draw; provide a default frame.
    return { minX: 0, minY: 0, maxX: 1000, maxY: 1000 };
  }
  return b;
}

/**
 * The drawing's {@link RenderSizes}: with a sheet, {@link sizesFromPaper}; without one, the
 * historical refDim path — every size a fraction of the larger side of the drawn extent.
 * Moved verbatim from `toScene()` (`scene-build.ts`), whose bytes it decides; the resolver
 * reads the same function to hold the drawn hatch tile and pen to the modelling range.
 */
export function renderSizes(sheet: ResolvedSheet | undefined, drawW: number, drawH: number, lw: number): RenderSizes {
  const refDim = sheet ? SHEET_MM.ref * sheet.denom : Math.max(drawW, drawH, 1);
  return sheet
    ? sizesFromPaper(sheet, lw)
    : {
        refDim,
        wallStroke: refDim * 0.0028 * lw,
        thin: refDim * 0.0016 * lw,
        roomFont: refDim * 0.03,
        areaFont: refDim * 0.022,
        dimFont: refDim * 0.02,
        furnFont: refDim * 0.017,
        margin: refDim * 0.17,
        hatchGap: refDim * 0.013,
      };
}
