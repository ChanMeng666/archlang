/**
 * Annotation collisions on the drawn sheet (plan-soundness PS2.12): drafting advisories that read
 * the drawing itself, never the plan's facts, so `describe()`, Plan JSON and the SVG are untouched
 * by them. A third, `W_DIM_THICKNESS_UNPLACED` ({@link thicknessUnplaced}, card AL5), names a
 * wall-thickness figure the drawing left out because every place for it is over a room's label.
 *
 * `W_ANNOTATION_OVERLAP` — a number `dims auto` writes, or a room's name or area figure, printed
 * over a furniture, fixture or stair symbol or a piece's own label; a `dims auto` number printed over a room's name or
 * area figure, over a section mark (one of its strokes or its name, card SR7.71) or over an
 * `outdoor` surface's name or area figure; a `dims auto` chain span's dimension line, or a tick at
 * its end, drawn through a symbol, a section mark or an `outdoor` surface's name or area figure
 * (card SR7.74); a curve call-out's line (an `R` leader or a `φ` line), or a tick at its end, drawn
 * through a room's name or area figure (card SR7.74c); or a room's name or area figure printed over a
 * wall or a door's swing, or running off its own floor (#367). Each report also says, as data kept
 * beside it, which text is printed over what ({@link citeOverprint}, card AL6): the subject by kind (a
 * room's `room-label`, a `dim-*` figure, a chain span's or a curve call-out's `dim-line`) and every thing under it, with which of a label's texts (`parts`: its name, its
 * area figure) each hit involves, so a reader can tell the author's label from a figure the
 * `dims auto` chain drew, and the name from the area figure.
 *
 * `W_TITLE_OVERFLOW` — a title-block value wider than its row.
 *
 * ## What they read
 *
 * The positions are the drawn ones, from the code that draws them, never re-derived:
 *
 *  - the room labels where the Scene put them, AFTER `wrapLabels` and `relocateLabels` moved
 *    them off whatever they could, `fitLabels` shrank what still did not fit, and its leader step
 *    led what was still over something to clear floor nearby (`toScene`, `src/label-placement.ts`,
 *    `src/label-fit.ts`, card AL3b). A label the placer could clear is never reported; one it could
 *    not, or one the author pinned with `label … at (x,y)`, is. A label led off its floor is read
 *    on the floor it stands on (`drawnLeaders`, kept beside the Scene), so it does not "run out of
 *    the room"; and a text or a `dims auto` number that crosses a leader is over it;
 *  - the `dims auto` numbers the Scene was drawn with (`drawnAutoDims`, kept beside it by
 *    `toScene`) placed by {@link dimNumber} (the arithmetic `dim.render` letters them with), at
 *    the Scene's own `sizes`: every wall-thickness figure where card AL5's re-station left it (off
 *    every label, or not drawn), or, past that pass's count, where it was first drawn; and each
 *    chain span's dimension line and its two ticks, by {@link chainStrokes} (the strokes `dim.render`
 *    draws them with, card SR7.74);
 *  - each symbol's DRAWN shapes — the polygons, closed paths and circles its `render` emits —
 *    not its footprint box. A line encloses no area and an arc stroke is not ink a number sits
 *    in, so neither is measured (the label placer's own rule, `primBBox`);
 *  - the walls' poché, the `hatch` fill `lowerWallSet` drew (openings cut, joints mitred; a
 *    demolished wall has none), and each leaf's quarter-disc from {@link doorLeaves}, the helper
 *    the door draws with;
 *  - the title block's row geometry from {@link titleBlockMetrics}, the one formula the chrome
 *    is laid out and drawn with;
 *  - each section mark as `section.render` drew it (card SR7.71): its cut and look strokes, read
 *    as lines, and its name, read as text; and each `outdoor` surface's name and area figure where
 *    the label placer left them. `dims auto` hugs the building (card SR7.1), so a chain can land
 *    where an author put a section mark's end, and only this rule reads both. The label placer
 *    already steers an `outdoor` label off the numbers (they are obstacles to it) and off the chains'
 *    lines and ticks (by this rule's own line test, card SR7.74b), so one is reported only where that
 *    surface has no clear ground for it.
 *
 * Widths start from the one shared estimate, {@link textWidth} (`characters × size × 0.62`), through
 * {@link textExtent}: the same model the label placer, the `dims auto` stagger and
 * `W_DIM_OVERLAP` measure with. There is no font, canvas or Node API anywhere in it. A room's
 * name or area figure departs from it twice. Against the walls, the swings and the floor's edge it
 * is read at {@link inkExtent}, the width the text can draw in the PNG's Roboto or a browser's
 * Helvetica Bold, character by character: a label sits right up to them on every plan with a small
 * room, and the estimate's slack read a name with clear floor on both sides as buried in both
 * walls (`two-bed-min-area`'s "Bathroom"). Against a symbol or a piece's own label it is read at
 * {@link symbolExtent}, the wider of the estimate and that ink (card AL3w), since a short name of
 * wide letters draws past the estimate. `relocateLabels` and `fitLabels` read the same widths. A
 * `dims auto` number, and a room's label under one, are read at the estimate.
 *
 * ## What "over" means
 *
 * A text's box is the rectangle its estimated width and its size span about its anchor, turned
 * with the text. A room's name or area figure is boxed against a symbol or a piece's label at the
 * wider of that estimate and the width it draws ({@link symbolExtent}, card AL3w): the estimate is
 * generous for most text but short of the ink for a short run of wide letters, so "WC" read at it
 * stood clear of a basin it was printed over. The label fit reads the same width. It is over a symbol when the area it shares with one of the symbol's drawn
 * shapes is more than {@link COLLIDE_MIN} (2 %) of its own area — the threshold at which the
 * label placer itself decides a label is buried and must move. Below it the overlap is the
 * estimate's own slack, not ink. The shared area is exact: each drawn shape is clipped to the
 * text's convex box (Sutherland–Hodgman) and measured by the shoelace; a curved edge is walked
 * in {@link ARC_STEPS} chords. Per symbol the LARGEST single shape's share counts, so a bed's
 * outline and the pillows drawn inside it are not added twice.
 *
 * A rug (an `underlay` fixture) is not a symbol here: it is the floor finish, and a name on a rug
 * reads. A piece's own label (only an uncatalogued word draws one, inside its rectangle) is text,
 * not symbol ink: a room's name, area figure or `dims auto` number is over it when the area it
 * shares with the label's box is more than the same 2 % of its own (card AL4). The label lies
 * inside its piece's rectangle (`furnitureLabelPrim`), so a text over it is over the piece: it is
 * read only for a text already over the piece, whose message names the piece, and its overprint
 * lists a `furniture-label` after the `symbol`.
 *
 * A section mark's stroke is a line: a `dims auto` number is over it when the line enters the
 * number's box (the test a leader is read by), whatever the stroke's weight. Its name, and an
 * `outdoor` surface's name or area figure, is text: the number is over it when the two boxes share
 * more than the same 2 % of the number's area (the test a room's label is read by).
 *
 * A chain span's dimension line and its ticks are lines too (card SR7.74): one runs through a
 * symbol when it enters one of its drawn shapes, through a section mark when it crosses one of its
 * strokes or enters its name's box, and through an `outdoor` surface's name or area figure when it
 * enters that text's box. "Enters" is exact (`segmentRunsInto`, card SR7.74e): some stretch of the
 * stroke lies strictly inside the shape or box, so a line that only runs along an edge, or touches
 * a corner, does not, wherever the piece stands along it. Those two texts are boxed at the width they draw ({@link inkExtent}), not
 * the estimate: a line has no area to set against the estimate's slack, and the estimate's box
 * met a line that passed clear of the ink beside it. A wall-thickness figure's line is not read: it
 * spans its own wall, face to face, inside the poché a room's label is already read against. A
 * curve call-out's line (card SR7.74c), the `R` leader from an arc's centre to the arc's midpoint or
 * the `φ` line across a circle, and the tick at each end of it, runs over a floor by convention, as
 * its figure does: it is read against the rooms' names and area figures, boxed at the width they
 * draw, by the same exact test, in a report of its own, one per call-out; against nothing else (a
 * symbol, a wall, a door swing, a leader, a section mark, an `outdoor` surface's label or another
 * figure), which a line on a floor may cross in ordinary drafting. A witness line is not read: it starts on the facade point it measures, so it crosses
 * whatever stands against the facade there by construction. Nor is what a line may cross in
 * ordinary drafting: walls, openings, door swings, ground fills, another chain's lines or figures
 * (the chain layout's own business), and room labels and leaders, which stand on floors no chain
 * line reaches. One warning per span whose line runs through something, beside its figure's own.
 *
 * A door's swing is the area its leaf sweeps, not the leaf and the arc alone: they enclose nothing
 * this measure can see, and it is the area the label placer steers off. "Off its floor" is the
 * same 2 % of the text's box outside the room's ring, a wall's centreline where a wall bounds it.
 * A label pinned off its floor is `W_ROOM_LABEL_OUTSIDE`'s report: none of the three is repeated
 * for it.
 *
 * ## Why `W_DIM_INSIDE` was not widened to `dims auto` (the card's first proposal)
 *
 * Measured over the shipped examples before this rule was written: every `dims auto` number that
 * lands on a room floor (65 of them, on 21 of the 26 examples that use `dims auto`) is one of the
 * three call-outs the convention letters there — the wall-thickness figure written beside its
 * wall on the side with floor (`thicknessSideFlipped`, `scene-build.ts`), the `R` leader from an
 * arc's centre, the `φ` across a circle — and no chain number does, because a chain sits beyond
 * the outer face of every room. A "number on a floor" warning would therefore fire on every plan
 * that uses `dims auto all` or draws a curve, and its only remedy would be to give up the openings
 * chains. What makes such a number a defect is what it is printed OVER, which is this rule.
 *
 * ## Bounds
 *
 * Post-resolve and outside the evaluator, so nothing is charged to the step meter. The storey is
 * drawn once (`toScene`) only when it is within the drawing budget (`drawBudgetDiagnostic`, the
 * check `compile()` refuses a plan by), and its drawing is held to the drawing's meter, the room-label
 * relocation's cap among its counts (`MAX_LABEL_WORK`, `src/draw-meter.ts`, card RM9.152); otherwise
 * the rule files an `annotation-budget` skip. The
 * collision work is a count, {@link MAX_ANNOTATION_WORK}: one unit per (text, symbol) and
 * (number, label) pair whose boxes are compared, plus one per shape vertex clipped. Worst case
 * `numbers × symbols + labels × symbols + numbers × labels` pairs, plus `numbers × marks` for the
 * section marks' strokes and names and the `outdoor` labels' texts, and `call-outs × labels` for the
 * curve call-outs' lines (card SR7.74c: a call-out is an `R` or a `φ`, a label a room's name or area
 * figure), each clip linear in the shape's vertices and each line's passes over a text's four corners
 * charged before they are made (`segmentRunsInto`); past the count the storey is skipped, never
 * half-measured. A piece's own label
 * adds no pair: it is read only for a text already over its piece (four vertices, clipped and
 * counted), so a plan of labelled pieces is measured exactly as far as one without labels.
 *
 * The walls, swings and floors have a count of their own, the same size, so that measuring them can
 * never cost a plan a symbol report: one unit per (label, swing) pair and per label, plus one per
 * vertex clipped. Only a label within a wall's reach (a grid over the poché's edges and the wall
 * bands) clips the poché, whose one loop can run round the whole building. Worst case `labels × (swings + 1)` units plus `labels × poché vertices`, for a storey
 * whose every label touches a wall; past the count those three tests are dropped for the storey
 * with an `annotation-budget` note, and the symbol and `dims auto` reports stand.
 *
 * The chains' lines have a count of their own too, the same size (card SR7.74g), so that reading
 * them can never cost a storey the reports above: `chain spans × (symbols + marks)` units, one per
 * (span, symbol) and (span, mark text or stroke) pair, plus, for each symbol whose extent meets a
 * span's, its shape's vertices for each pass a stroke's test makes over it (`segmentRunsInto`:
 * one to cut the stroke where it meets the shape, one for each piece read), charged before the pass.
 * Past the count the lines' reports are dropped for the storey with a `chain-line-budget` note, and
 * every other report stands.
 *
 * The words of a finding cost no more than what found it: a door is named once, reading every room, and
 * doors × rooms is within the (label, swing) pairs. The room a figure stands in is looked up on a count of
 * its own ({@link roomFinder}); past it the figure is reported without that room.
 *
 * The title check is closed form: one comparison per title row.
 */

import type { Point } from "../../ast.js";
import type { Diagnostic } from "../../diagnostics.js";
import { doorLeaves } from "../../geometry.js";
import { roomRing } from "../../geometry/room-ring.js";
import type { RDim, RDoor, ResolvedElement, ResolvedPlan, RFurniture, ROutdoor, RRoom, RSection } from "../../ir.js";
import type { ScenePrim } from "../../scene.js";
import { BUILTIN_RUNTIME } from "../../registry.js";
import type { DrawnAutoDims } from "../../scene-build.js";
import { autoDimensions, drawnAutoDims, drawnLeaders } from "../../scene-drawn.js";
import type { SharedScene } from "../../scene-memo.js";
import { meteredScene } from "../../scene-memo-read.js";
import { chainStrokes, type DimStroke, dimStrokes } from "../../elements/dim.js";
import { titleBlockMetrics, titleRows, titleRowStacks } from "../../chrome-layout.js";
import { stampedValueEnd, titleRowFits, titleValueEnd, titleValueFits, titleValueOutside } from "../../title-fit.js";
import { drawBudgetDiagnostic } from "../../draw-budget.js";
import {
  chainReadBox,
  type DrawnLeader,
  isSymbolElement,
  sectorOf,
  segmentEntersRing,
  segmentsCross,
  shapesOf,
  strokesEnter,
} from "../../label-fit.js";
import { COLLIDE_MIN, meanExtent, wallBands } from "../../label-placement.js";
import {
  type Box,
  boxesMeet,
  emptyBox,
  grow,
  inkExtent,
  symbolExtent,
  type TextBox,
  textBox,
} from "../../text-layout.js";
import { PLAIN_SHEET_TEXT, sheetText } from "../../sheet-text.js";
import { pointInRoomBox, roomBox } from "../../analyze.js";
import { nearby } from "../../analyze/room-index.js";
import { GridIndex } from "../../geometry/grid-index.js";
import { clippedArea, clippedSigned, distPointToSegment, pointInPolygon, VERTEX_EPS } from "../../geometry/polygon.js";
import { distPointToArc } from "../../geometry/arc.js";
import { loopWinding } from "../../geometry/band.js";
import { openingName, wallNamed } from "../element-phrases.js";
import type { LintContext, LintRule } from "../context.js";
import { dimNumber } from "../../annotation-settle.js";
import { clashReports } from "./annotation-clashes.js";
import { citeOverprint } from "../overprint-ref.js";
import type { LabelPart, OverprintItemJson, OverprintKind } from "../../diagnostic-json.js";
import { echoLabel, echoName, isCut, writtenLabel } from "../../element-name.js";

type TextPrim = Extract<ScenePrim, { t: "text" }>;

/**
 * The counted collision budget per storey: pair comparisons plus clipped vertices. A furnished
 * flat spends a few thousand; the largest shipped plan under fifty thousand. A million keeps the
 * worst case to tens of milliseconds while no real building comes near it.
 */
export const MAX_ANNOTATION_WORK = 1_000_000;

/** One drawn symbol: its element, its closed shapes, and their joint extent. */
export interface SymbolInk {
  el: ResolvedElement;
  shapes: Point[][];
  box: Box;
}

/** One text on the sheet: its turned box and its extent ({@link textBox}). */
type Text = TextBox;

/** A piece's own label as drawn (card AL4): the piece, the text and its turned box. */
interface FurnitureLabel {
  el: ResolvedElement;
  prim: TextPrim;
  text: Text;
}

/** A section mark as drawn (card SR7.71): its cut and look strokes, and its name at each end. */
export interface SectionMark {
  el: RSection;
  strokes: { a: Point; b: Point }[];
  names: Text[];
  /** Each name boxed at the width it draws ({@link inkExtent}): what a chain's line is read against (SR7.74). */
  nameInks: Text[];
}

/** One text of an `outdoor` surface's label as drawn (card SR7.71): its name, or its area figure. */
export interface GroundText {
  el: ROutdoor;
  prim: TextPrim;
  text: Text;
  /** The text boxed at the width it draws ({@link inkExtent}): what a chain's line is read against (SR7.74). */
  ink: Text;
  isName: boolean;
}

/** A `dims auto` chain span as its line is read (card SR7.74): what it carries, its strokes ({@link chainStrokes}) and their joint extent. */
export interface ChainSpanInk<N> {
  nb: N;
  strokes: readonly DimStroke[];
  box: Box;
}

/** What one chain span's line or ticks run through (card SR7.74). */
export interface ChainLineHit<N> {
  nb: N;
  hits: ResolvedElement[];
  marks: RSection[];
  ground: GroundText[];
}

/**
 * The chain spans whose dimension line, or the tick at either end of it, runs through a symbol, a
 * section mark or an `outdoor` surface's name or area figure (card SR7.74), in span order. A stroke
 * is a line, so it runs into a shape or a text's box or not ({@link strokesEnter}: some stretch of it
 * strictly inside, card SR7.74e), and it crosses a section mark's stroke where the two cross.
 *
 * Counted on its own (card SR7.74g), so that reading the lines can never cost a storey the rule's
 * other reports: `work` starts at `spans × (symbols + mark parts)`, a mark part being a section mark's
 * stroke or name or a ground surface's text, and each pass a stroke's test makes over a symbol's shape
 * whose extent meets the span's is charged before it is made. Once `work` passes `cap` the reading
 * stops and `spent` is true; the caller drops every report then, never a part of them.
 */
export function readChainLines<N>(
  lines: readonly ChainSpanInk<N>[],
  syms: readonly SymbolInk[],
  marks: readonly SectionMark[],
  groundTexts: readonly GroundText[],
  cap: number = MAX_ANNOTATION_WORK,
): { perLine: ChainLineHit<N>[]; spent: boolean; work: number } {
  let markParts = groundTexts.length;
  for (const m of marks) markParts += m.strokes.length + m.names.length;
  let work = lines.length * (syms.length + markParts);
  let spent = work > cap;
  /** Charge `n` units; false once the count is spent. */
  const spend = (n: number): boolean => {
    work += n;
    if (work > cap) spent = true;
    return !spent;
  };
  const perLine: ChainLineHit<N>[] = [];
  for (const ln of lines) {
    if (spent) break;
    const through = (ring: readonly Point[]): boolean => strokesEnter(ln.strokes, ring);
    const hits = syms
      .filter((s) => boxesMeet(ln.box, s.box) && s.shapes.some((sh) => strokesEnter(ln.strokes, sh, spend)))
      .map((s) => s.el);
    const onMarks = marks
      .filter(
        (m) =>
          m.strokes.some((ms) => ln.strokes.some((st) => segmentsCross(st.a, st.b, ms.a, ms.b))) ||
          m.nameInks.some((t) => through(t.rect)),
      )
      .map((m) => m.el);
    const onGround = groundTexts.filter((g) => through(g.ink.rect));
    if (hits.length + onMarks.length + onGround.length > 0)
      perLine.push({ nb: ln.nb, hits, marks: onMarks, ground: onGround });
  }
  return { perLine, spent, work };
}

/** What both rules here read off one storey's drawing: its annotated Scene and the `dims auto` layout it was drawn with. */
interface DrawnStorey {
  scene: SharedScene;
  layout: DrawnAutoDims;
  /** The labels the drawing led off their floors (card AL3b). */
  leaders: readonly DrawnLeader[];
}

/** The storey's {@link DrawnStorey} per `lint()` run (one context per storey), `null` past the drawing budget. */
const drawnByRun = new WeakMap<LintContext, DrawnStorey | null>();

/**
 * The storey as drawn, read once per `lint()` run and shared by `W_ANNOTATION_OVERLAP` and
 * `W_DIM_THICKNESS_UNPLACED`: one Scene memo read however many of the two rules ask. The
 * `dims auto` numbers are the ones the Scene was drawn with ({@link drawnAutoDims}: every
 * wall-thickness figure where card AL5's re-station left it, and the ones it left out), never laid
 * out again here, so the lint reads the drawing's own decision, on the drawing's own view of the
 * storey. `null` when the storey is past the drawing budget, or its drawing past the caps of the
 * drawing's meter that `compile()` holds a storey and a plan to (`meteredScene`, card RM9.130); each
 * rule then files its own `annotation-budget` skip.
 */
function drawnStorey(ctx: LintContext): DrawnStorey | null {
  const known = drawnByRun.get(ctx);
  if (known !== undefined) return known;
  const { ir } = ctx;
  // The compile's runtime, so a plugin's element is measured and drawn by its own def (AF27).
  const runtime = ctx.runtime ?? BUILTIN_RUNTIME;
  const registry = runtime.registry;
  let out: DrawnStorey | null = null;
  if (drawBudgetDiagnostic([{ ir }], registry, undefined) === undefined) {
    // The compile's own Scene when it drew this storey annotated (the playground's render).
    const scene = meteredScene(ir, { annotate: true }, runtime, ctx.building.drawn ?? [0, 0, 0, 0]);
    // Every Scene `toScene` draws carries its layout, and the memo's copy carries it over; the
    // fallback (the layout before the labels) is for a Scene from elsewhere, which none is.
    if (scene) {
      const layout = drawnAutoDims(scene) ?? { dims: autoDimensions(ir, scene.sizes, registry), unplaced: [] };
      out = { scene, layout, leaders: drawnLeaders(scene) ?? [] };
    }
  }
  drawnByRun.set(ctx, out);
  return out;
}

/** Each room's label as an overprint names it: the first name drawn for it, else its first text.
 *
 *  @internal Exported for the test that holds it against a scan of the labels. */
export function labelTexts(
  labels: readonly { room: RRoom; prim: { value: string }; isName: boolean }[],
): Map<RRoom, string> {
  const out = new Map<RRoom, string>();
  for (const l of labels) if (l.isName && !out.has(l.room)) out.set(l.room, l.prim.value);
  for (const l of labels) if (!out.has(l.room)) out.set(l.room, l.prim.value);
  return out;
}

/**
 * The first of `rooms` whose floor holds a point, or `undefined`. Counted: one unit per room a lookup may
 * read, and one per vertex of a floor whose box holds the point, each before it is read. A lookup that would
 * pass `cap`, over all the lookups made, answers `undefined`.
 *
 * @internal Exported for the test that holds it against a scan of the rooms.
 */
export function roomFinder(rooms: readonly RRoom[], cap = MAX_ANNOTATION_WORK): (p: Point) => RRoom | undefined {
  let boxes: Box[] | undefined;
  let work = 0;
  return (p) => {
    work += rooms.length;
    if (work > cap) return undefined;
    boxes ??= rooms.map((r) => {
      const box = emptyBox();
      for (const v of roomRing(r)) grow(box, v);
      return box;
    });
    for (let i = 0; i < rooms.length; i++) {
      const box = boxes[i]!;
      // A box only narrows the floors read, so it stands clear of the floor test's own slack.
      if (p.x < box.minX - 1 || p.x > box.maxX + 1 || p.y < box.minY - 1 || p.y > box.maxY + 1) continue;
      const room = rooms[i]!;
      work += room.poly?.length ?? 4;
      if (work > cap) return undefined;
      if (pointInRoomBox(p, roomBox(room))) return room;
    }
    return undefined;
  };
}

/** The overprints of a room's label, and of a `dims auto` figure or line on what is not another figure. */
const labelAndSymbolOverlap = {
  name: "annotation-overlap",
  family: "annotation",
  layer: "drafting",
  category: "style",
  stage: "drafting",
  codes: ["W_ANNOTATION_OVERLAP"],
  check(ctx: LintContext, count: { past?: boolean } = {}): Diagnostic[] {
    const skip = (): void => {
      count.past = true;
      ctx.skip("annotation-budget");
    };
    const { ir } = ctx;
    const hasSymbols = ir.elements.some(isSymbolElement);
    const hasMarks = ir.elements.some(
      (el) => el.kind === "section" || (el.kind === "outdoor" && (el as ROutdoor).label !== undefined),
    );
    const rooms = ctx.rooms;
    // Nothing can collide: no room to letter, and no `dims auto` number to sit on a symbol, a
    // section mark or a ground surface's label.
    if (rooms.length === 0 && !(ir.autoDims && (hasSymbols || hasMarks))) return [];
    const drawn = drawnStorey(ctx);
    if (drawn === null) {
      skip();
      return [];
    }
    const { scene } = drawn;

    // Symbols, grouped by the element that drew them, in drawing order.
    const byId = new Map<string, ResolvedElement>();
    for (const el of ir.elements) if (isSymbolElement(el)) byId.set(el.id, el);
    const symbols = new Map<string, SymbolInk>();
    // The pieces' own labels, by piece (card AL4). A label lies inside its piece's rectangle, so a
    // text can be over it only where it is over the piece: each is read only for a text already
    // over its piece, and costs no pair of its own.
    const pieceLabels = new Map<string, FurnitureLabel[]>();
    // Room labels: each room's name and area figure as drawn, boxed three ways: `text` at the
    // estimate (against a `dims auto` number), `ink` at the width it draws (against the walls, the
    // swings and the floor's edge), `symbol` at the wider of the two (against a symbol or a piece's
    // label, card AL3w; the label fit reads the same width).
    const labels: { room: RRoom; prim: TextPrim; text: Text; ink: Text; symbol: Text; isName: boolean }[] = [];
    const roomById = new Map(rooms.map((r) => [r.id, r] as const));
    const named = new Set<RRoom>();
    // The section marks and the ground surfaces' labels, as drawn (card SR7.71): read only against
    // a `dims auto` number, in drawing order.
    const markById = new Map<string, RSection>();
    const groundById = new Map<string, ROutdoor>();
    for (const el of ir.elements) {
      if (el.kind === "section") markById.set(el.id, el as RSection);
      else if (el.kind === "outdoor") groundById.set(el.id, el as ROutdoor);
    }
    const marks = new Map<string, SectionMark>();
    const groundTexts: GroundText[] = [];
    const groundNamed = new Set<ROutdoor>();
    // The walls' poche as drawn (openings cut, joints mitred); a demolished wall draws none.
    const walls: Point[][][] = [];
    for (const n of scene.nodes) {
      if (n.layer === "wallFill" && n.prim.t === "hatch") walls.push(n.prim.region);
      if (n.elementId === undefined) continue;
      if (n.elementKind === "section") {
        const el = markById.get(n.elementId);
        if (!el || (n.prim.t !== "line" && n.prim.t !== "text")) continue;
        let m = marks.get(el.id);
        if (!m) {
          m = { el, strokes: [], names: [], nameInks: [] };
          marks.set(el.id, m);
        }
        if (n.prim.t === "line") m.strokes.push({ a: n.prim.a, b: n.prim.b });
        else {
          m.names.push(textBox(n.prim));
          m.nameInks.push(chainReadBox(n.prim));
        }
        continue;
      }
      if (n.elementKind === "outdoor" && n.layer === "labels" && n.prim.t === "text") {
        const el = groundById.get(n.elementId);
        if (!el) continue;
        // `outdoor.render` draws the name first, then the area figure, and only for a labelled surface; the `DN` of
        // its steps is a symbol's word, on another pass.
        const isName = !groundNamed.has(el);
        groundNamed.add(el);
        groundTexts.push({
          el,
          prim: n.prim,
          text: textBox(n.prim),
          ink: chainReadBox(n.prim),
          isName,
        });
        continue;
      }
      if (n.elementKind === "room" && n.prim.t === "text") {
        const room = roomById.get(n.elementId);
        if (!room) continue;
        // `room.render` draws the name first (only when the room has one), then the area figure.
        const isName = !!room.label && !named.has(room);
        named.add(room);
        const inkW = inkExtent(n.prim).w;
        labels.push({
          room,
          prim: n.prim,
          text: textBox(n.prim),
          ink: textBox(n.prim, inkW),
          symbol: textBox(n.prim, symbolExtent(n.prim, inkW).w),
          isName,
        });
        continue;
      }
      const el = byId.get(n.elementId);
      if (!el || el.kind !== n.elementKind) continue;
      if (el.kind === "furniture" && n.prim.t === "text") {
        const own = pieceLabels.get(el.id) ?? [];
        own.push({ el, prim: n.prim, text: textBox(n.prim) });
        pieceLabels.set(el.id, own);
        continue;
      }
      const shapes = shapesOf(n.prim);
      if (shapes.length === 0) continue;
      let s = symbols.get(el.id);
      if (!s) {
        s = { el, shapes: [], box: emptyBox() };
        symbols.set(el.id, s);
      }
      for (const sh of shapes) {
        s.shapes.push(sh);
        for (const p of sh) grow(s.box, p);
      }
    }
    // What the sheet draws decides what collides; a message quotes it in English all the same.
    const wording = sheetText(ctx.ir.sheetText?.entries);
    const plainArea = (drawn: string): string => {
      if (wording === PLAIN_SHEET_TEXT) return drawn;
      const end = drawn.indexOf(" m²");
      const stamp = `${wording.plain(drawn.slice(0, end))} m²`;
      if (drawn.endsWith(" m²*")) return `${stamp}*`;
      return drawn.length > end + " m²".length ? `${stamp} ${PLAIN_SHEET_TEXT.word("net")}` : stamp;
    };
    // The `dims auto` numbers, as drawn: laid out with the labels' boxes, so a thickness figure the
    // drawing moved off a label, or left out, is read where it is drawn, or not at all (card AL5).
    const numbers = drawn.layout.dims.map((dm) => {
      const prim = dimNumber(dm, scene.sizes, wording.mm);
      return { dm, prim, text: textBox(prim) };
    });
    // Each chain span's dimension line and its two ticks, as drawn (card SR7.74): the strokes
    // `dim.render` draws them with ({@link chainStrokes}), and their joint extent. Only a chain's: a
    // zero-offset call-out's line lies on the wall it measures or across the curve, by convention.
    // The label placer keeps an `outdoor` surface's label off the same strokes, by the same test
    // (`chainLines`, card SR7.74b), so what is reported here is what it found no clear place for.
    const lines = numbers.flatMap((nb) => {
      const strokes = chainStrokes(nb.dm, scene.sizes);
      if (!strokes) return [];
      const box = emptyBox();
      for (const st of strokes) {
        grow(box, st.a);
        grow(box, st.b);
      }
      return [{ nb, strokes, box }];
    });
    // Each curve call-out's line and its two ticks, as drawn (card SR7.74c): the `R` leader from an
    // arc's centre to its midpoint and the `φ` line across a circle run over a floor, where a room's
    // name and area figure stand, so they are read against those two texts, boxed at the width they
    // draw (a chain's line is read against a text the same way). A wall-thickness figure's line spans
    // its own wall face to face, inside the poché a room's label is already read against.
    const callouts = numbers.flatMap((nb) => {
      const kind = callOutKind(nb.dm);
      if (kind !== "radius" && kind !== "diameter") return [];
      const drawnStrokes = dimStrokes(nb.dm, scene.sizes);
      const strokes = [drawnStrokes.line, ...drawnStrokes.ticks];
      const box = emptyBox();
      for (const st of strokes) {
        grow(box, st.a);
        grow(box, st.b);
      }
      return [{ nb, kind, strokes, box }];
    });

    const syms = [...symbols.values()];
    const swings = ctx.doors.flatMap((door) =>
      doorLeaves(door).map((leaf) => {
        const ring = sectorOf(leaf);
        const box = emptyBox();
        for (const p of ring) grow(box, p);
        return { door, ring, box };
      }),
    );
    // The labels led off their floors (card AL3b): which floor each stands on, and the lines.
    const leaders = drawn.leaders.flatMap((l) => {
      const room = roomById.get(l.room);
      const host = l.host === undefined ? undefined : roomById.get(l.host);
      return room && (host || l.host === undefined) ? [{ ...l, ledRoom: room, host }] : [];
    });
    /** The floor the room's label stands on: none for one led out of every room, whose leader says whose it is (RM9.950). */
    const floorOf = (room: RRoom): RRoom | undefined => {
      const led = leaders.find((l) => l.ledRoom === room);
      return led ? led.host : room;
    };
    const markList = [...marks.values()];
    let markParts = groundTexts.length;
    for (const m of markList) markParts += m.strokes.length + m.names.length;
    const pairs =
      (numbers.length + labels.length) * (syms.length + leaders.length) +
      numbers.length * labels.length +
      numbers.length * markParts +
      callouts.length * labels.length;
    if (pairs > MAX_ANNOTATION_WORK) {
      skip();
      return [];
    }
    let work = pairs;
    let spent = false;
    /** The share of `t`'s box a symbol's largest shape covers, charged before it is clipped. */
    const share = (t: Text, shapes: readonly Point[][]): number => {
      let best = 0;
      for (const sh of shapes) {
        work += sh.length;
        if (work > MAX_ANNOTATION_WORK) {
          spent = true;
          return 0;
        }
        best = Math.max(best, clippedArea(sh, t.rect));
      }
      return best;
    };
    const over = (t: Text, shapes: readonly Point[][], box: Box): boolean =>
      boxesMeet(t.box, box) && share(t, shapes) > COLLIDE_MIN * t.area;

    // The walls, swings and floors, on their own count (see Bounds).
    let fabricWork = labels.length * (swings.length + 1);
    const nearSwing = nearby(swings.map((s) => s.box));
    /** Charge `n` units of fabric work; false once the count is spent. */
    const charge = (n: number): boolean => {
      fabricWork += n;
      return fabricWork <= MAX_ANNOTATION_WORK;
    };
    /** The area of `t` a set of loops covers, holes subtracting: one fill of wall poche. */
    const inkOf = (t: Text, loops: readonly Point[][]): number => {
      let sum = 0;
      for (const loop of loops) if (charge(loop.length)) sum += clippedSigned(loop, t.rect);
      return Math.abs(sum);
    };
    const reach = wallReach(ir, walls);
    const nearWall = (t: Text): boolean => {
      let near = false;
      reach?.forEach(t.box, (b) => {
        near ||= boxesMeet(t.box, b);
      });
      return near;
    };
    const overWall = (t: Text): boolean => nearWall(t) && walls.some((w) => inkOf(t, w) > COLLIDE_MIN * t.area);
    const overSwing = (t: Text, s: (typeof swings)[number]): boolean =>
      boxesMeet(t.box, s.box) && charge(s.ring.length) && clippedArea(s.ring, t.rect) > COLLIDE_MIN * t.area;
    /** `t` stands more than the trigger outside `room`'s floor. */
    const leaves = (t: Text, room: RRoom): boolean => {
      const ring = roomRing(room);
      return t.area - inkOf(t, [ring]) > COLLIDE_MIN * t.area;
    };

    const out: Diagnostic[] = [];

    // A room's name or area figure over a symbol, a wall or a door's swing, or off its floor:
    // one warning per room.
    interface RoomHit {
      name: boolean;
      area: string | null;
      hits: ResolvedElement[];
      wall: boolean;
      doors: RDoor[];
      outside: boolean;
      /** The pieces' own labels it is printed over (card AL4). */
      furnitureLabels: FurnitureLabel[];
      /** The name itself, not only the area figure, is over a wall or off the floor. */
      nameTight: boolean;
      /** Which of the label's texts each thing is under, as each hit was found (AL6). */
      parts: Map<UnderKey, Set<LabelPart>>;
      /** The rooms whose leader it is printed over (card AL3b). */
      leaders: RRoom[];
    }
    const perRoom = new Map<RRoom, RoomHit>();
    const hitOn = (l: (typeof labels)[number]): RoomHit => {
      let e = perRoom.get(l.room);
      if (!e) {
        e = {
          name: false,
          area: null,
          hits: [],
          wall: false,
          doors: [],
          outside: false,
          furnitureLabels: [],
          nameTight: false,
          parts: new Map(),
          leaders: [],
        };
        perRoom.set(l.room, e);
      }
      if (l.isName) e.name = true;
      else e.area = plainArea(l.prim.value);
      return e;
    };
    /** Record that `l`, one of its room's two texts, is printed over `under`. */
    const mark = (e: RoomHit, under: UnderKey, l: (typeof labels)[number]): void => {
      const found = e.parts.get(under) ?? new Set<LabelPart>();
      found.add(l.isName ? "name" : "area");
      e.parts.set(under, found);
    };
    /** A room's label as an overprint names it: its name as drawn, or its area figure when it has none. */
    const textOf = labelTexts(labels);
    const labelText = (room: RRoom): string => textOf.get(room)!;
    /** A door's words, once a door however many labels stand in its swing: they read every room of the storey.
     *  Paid for already: every room prints a figure and every door has a swing, so doors × rooms is within the
     *  (label, swing) pairs counted first. */
    const doorWords = new Map<RDoor, string>();
    const doorName = (d: RDoor): string => {
      let words = doorWords.get(d);
      if (words === undefined) {
        words = openingName(ctx, d);
        doorWords.set(d, words);
      }
      return words;
    };
    for (const l of labels) {
      for (const s of syms) {
        if (!over(l.symbol, s.shapes, s.box)) continue;
        const e = hitOn(l);
        if (!e.parts.has(s.el)) e.hits.push(s.el);
        mark(e, s.el, l);
        // The piece's own label, read only now that the text is over the piece.
        for (const fl of pieceLabels.get(s.el.id) ?? []) {
          if (!over(l.symbol, [fl.text.rect], fl.text.box)) continue;
          if (!e.furnitureLabels.includes(fl)) e.furnitureLabels.push(fl);
          mark(e, fl, l);
        }
      }
      // Another room's leader under it (card AL3b): a line, so it crosses the text's box or not.
      for (const ld of leaders) {
        if (ld.ledRoom === l.room || !segmentEntersRing(ld.a, ld.b, l.text.rect)) continue;
        const e = hitOn(l);
        if (!e.leaders.includes(ld.ledRoom)) e.leaders.push(ld.ledRoom);
        mark(e, ld.ledRoom, l);
      }
    }
    // Measured whole or not at all, and merged only once it is known to be whole. A label pinned off
    // its floor is `W_ROOM_LABEL_OUTSIDE`'s report, whatever it landed on.
    const fabric: { l: (typeof labels)[number]; doors: RDoor[]; wall: boolean; outside: boolean }[] = [];
    for (const l of labels) {
      // Past the count nothing measured here is reported, so nothing more is measured.
      if (fabricWork > MAX_ANNOTATION_WORK) break;
      if (l.room.labelAt && !pointInRoomFloor(l.room.labelAt, l.room)) continue;
      const doors = nearSwing(l.ink.box)
        .map((i) => swings[i]!)
        .filter((s) => overSwing(l.ink, s))
        .map((s) => s.door);
      const wall = overWall(l.ink);
      const floor = floorOf(l.room);
      const outside = floor !== undefined && leaves(l.ink, floor);
      if (doors.length > 0 || wall || outside) fabric.push({ l, doors, wall, outside });
    }
    if (fabricWork > MAX_ANNOTATION_WORK) skip();
    else
      for (const f of fabric) {
        const e = hitOn(f.l);
        for (const d of f.doors) {
          if (!e.parts.has(d)) e.doors.push(d);
          mark(e, d, f.l);
        }
        e.wall ||= f.wall;
        e.outside ||= f.outside;
        if (f.l.isName) e.nameTight ||= f.wall || f.outside;
        if (f.wall) mark(e, "wall", f.l);
        if (f.outside) mark(e, "floor-edge", f.l);
      }

    // A `dims auto` number over a symbol, a room's label, a section mark or a ground surface's
    // label: one warning per number.
    const perNumber: {
      dm: RDim;
      value: string;
      drawn: string;
      at: Point;
      hits: ResolvedElement[];
      furnitureLabels: FurnitureLabel[];
      over: typeof labels;
      /** The rooms whose leader it crosses (card AL3b). */
      leaders: RRoom[];
      /** The section marks it is printed over: a stroke crosses it, or it is over the name (SR7.71). */
      marks: RSection[];
      /** The ground surfaces' texts it is printed over (SR7.71). */
      ground: GroundText[];
    }[] = [];
    for (const nb of numbers) {
      const hits: ResolvedElement[] = [];
      const onTexts: FurnitureLabel[] = [];
      const onLabels: typeof labels = [];
      for (const s of syms) {
        if (!over(nb.text, s.shapes, s.box)) continue;
        hits.push(s.el);
        for (const fl of pieceLabels.get(s.el.id) ?? [])
          if (over(nb.text, [fl.text.rect], fl.text.box)) onTexts.push(fl);
      }
      for (const l of labels) if (over(nb.text, [l.text.rect], l.text.box)) onLabels.push(l);
      const onLeaders = leaders.filter((ld) => segmentEntersRing(ld.a, ld.b, nb.text.rect)).map((ld) => ld.ledRoom);
      const onMarks = markList
        .filter(
          (m) =>
            m.strokes.some((st) => segmentEntersRing(st.a, st.b, nb.text.rect)) ||
            m.names.some((t) => over(nb.text, [t.rect], t.box)),
        )
        .map((m) => m.el);
      const onGround = groundTexts.filter((g) => over(nb.text, [g.text.rect], g.text.box));
      if (hits.length + onLabels.length + onLeaders.length + onMarks.length + onGround.length > 0)
        perNumber.push({
          dm: nb.dm,
          value: wording.plain(nb.prim.value),
          drawn: nb.prim.value,
          at: nb.prim.at,
          hits,
          furnitureLabels: onTexts,
          over: onLabels,
          leaders: onLeaders,
          marks: onMarks,
          ground: onGround,
        });
    }
    // A curve call-out's line through a room's name or area figure (card SR7.74c): one warning per
    // call-out. Each pass a stroke's test makes over a text's four corners is charged before it is made.
    /** Charge `n` units of the collision count; false once it is spent. */
    const spend = (n: number): boolean => {
      work += n;
      if (work > MAX_ANNOTATION_WORK) spent = true;
      return !spent;
    };
    const perCallout: { nb: (typeof numbers)[number]; kind: "radius" | "diameter"; over: typeof labels }[] = [];
    for (const co of callouts) {
      const onLabels = labels.filter(
        (l) => boxesMeet(co.box, l.ink.box) && strokesEnter(co.strokes, l.ink.rect, spend),
      );
      if (onLabels.length > 0) perCallout.push({ nb: co.nb, kind: co.kind, over: onLabels });
    }
    if (spent) {
      skip();
      return [];
    }
    // A chain span's line or ticks through a symbol, a section mark or a ground surface's label (card
    // SR7.74), on a count of its own (card SR7.74g).
    const read = readChainLines(lines, syms, markList, groundTexts);
    // Measured whole or not at all: past their own count, the lines' reports are dropped with a note.
    if (read.spent) ctx.skip("chain-line-budget");
    const perLine = read.spent ? [] : read.perLine;

    for (const [room, e] of perRoom) {
      const name = echoLabel(room);
      const both = e.name && e.area !== null;
      const subject = both
        ? `The name "${name}" and the area figure (${e.area})`
        : e.name
          ? `The name "${name}"`
          : name !== undefined
            ? `The area figure (${e.area}) of "${name}"`
            : `The area figure (${e.area}) of ${ctx.nameOf(room)}`;
      const things = listOf([
        ...e.hits.map(symbolWord),
        ...(e.wall ? ["a wall"] : []),
        ...e.doors.map((d) => `the swing of ${doorName(d)}`),
        ...e.leaders.map((r) => `the leader of ${ctx.nameOf(r)}`),
      ]);
      const printed = things === "" ? "" : `${both ? "are" : "is"} printed over ${things}`;
      const off = e.outside ? `${printed === "" ? "" : " and "}${both ? "run" : "runs"} out of the room` : "";
      const onlySymbols = !e.wall && e.doors.length === 0 && !e.outside && e.leaders.length === 0;
      const after = onlySymbols
        ? "so the label and the symbol overprint each other on the drawing."
        : printed === ""
          ? "so part of the label is drawn off its own floor."
          : "so the label and what is under it overprint each other on the drawing.";
      // The hint names each element by the id an agent edits it by (never the message).
      const movable = [...e.hits.map(symbolWithId), ...e.doors.map(doorWithId)];
      const byId = listOf(movable);
      const pinned = room.labelAt !== undefined;
      const moveOr = movable.length > 0 ? `, or move ${byId}` : "";
      const tight = e.wall || e.outside;
      const clearPoint = `\`${labelClause(room)} at (x,y)\``;
      // AL6: the same report as data, beside the warning (`overprint-ref.ts`): the room's label, and
      // each thing under it with the texts of the label that thing is under (`parts`), as found.
      const about: OverprintItemJson & { text: string } = { kind: "room-label", room: room.id, text: labelText(room) };
      const parts = (k: UnderKey): LabelPart[] => partsOf(e.parts.get(k));
      const under: OverprintItemJson[] = [
        ...e.hits.map((el): OverprintItemJson => ({ ...symbolItem(el), parts: parts(el) })),
        ...e.furnitureLabels.map((fl): OverprintItemJson => ({ ...furnitureLabelItem(fl), parts: parts(fl) })),
        ...(e.wall ? [{ kind: "wall", parts: parts("wall") } as const] : []),
        ...e.doors.map((d): OverprintItemJson => ({ kind: "door-swing", id: d.id, parts: parts(d) })),
        ...(e.outside ? [{ kind: "floor-edge", room: room.id, parts: parts("floor-edge") } as const] : []),
        ...e.leaders.map((r): OverprintItemJson => ({ kind: "leader", room: r.id, parts: parts(r) })),
      ];
      const warning: Diagnostic = {
        severity: "warning",
        code: "W_ANNOTATION_OVERLAP",
        ...ctx.at(room),
        message: `${subject} ${printed}${off}, ${after}`,
        hints: [
          pinned
            ? `The label of ${roomRef(ctx, room)} is pinned by ${clearPoint}: ${orList([
                "move that point to a clear part of the floor",
                ...(e.nameTight ? ["shorten the name"] : []),
                ...(tight ? ["widen the room"] : []),
                ...(movable.length > 0 ? [`move ${byId}`] : []),
              ])}.`
            : name === undefined
              ? tight || e.doors.length > 0
                ? `${movable.length > 0 ? `Move ${byId} clear of the figure, enlarge the room` : "Enlarge the room"}, or name it and give its label a clear point with \`label "…" at (x,y)\` if the floor has one.`
                : `Move ${byId} off the middle of the floor, or name the room and give its label a clear point with \`label "…" at (x,y)\`.`
              : `The label placer did not find a clear place for the label on the floor of ${roomRef(ctx, room)}, down to its smallest lettering. ${
                  e.nameTight
                    ? `Shorten the name or widen the room, or give it a clear point with ${clearPoint} if the floor has one`
                    : tight
                      ? `Widen the room, or give the label a clear point with ${clearPoint} if the floor has one`
                      : `Give it a clear point with ${clearPoint}`
                }${moveOr}.`,
        ],
      };
      out.push(citeOverprint(warning, { subject: about, over: under }));
    }

    const roomAt = roomFinder(rooms);
    for (const nb of perNumber) {
      const kind = callOutKind(nb.dm);
      const floor = roomAt(nb.at);
      // Where the pieces under it are: the room the number stands in, said only of pieces. A label
      // names its own room (its name, or "of" the room), and a figure beside a wall can stand in the
      // room next to the label it covers (AL6). After the whole list when every label under it is
      // that room's own, as before; right after the pieces when a label is another room's.
      const where = floor && nb.hits.length > 0 ? ` in ${ctx.nameOf(floor)}` : "";
      const pieces = nb.hits.map(symbolWord);
      const labelWords = nb.over.map((l) =>
        l.isName
          ? `the name "${echoName(l.prim.value)}"`
          : `the area figure (${plainArea(l.prim.value)}) of ${ctx.nameOf(l.room)}`,
      );
      // A section mark or a ground surface's text is in no room: "in" goes right after the pieces.
      const mixed = where !== "" && (nb.over.some((l) => l.room !== floor) || nb.marks.length + nb.ground.length > 0);
      const leaderWords = nb.leaders.map((r) => `the leader of ${ctx.nameOf(r)}`);
      // Quote the name the reader sees on the section mark. The editor gets the full id in overprint.
      const markWords = nb.marks.map((m) => `the mark of section "${echoName(m.name)}"`);
      const groundWords = nb.ground.map((g) =>
        g.isName
          ? `the name "${echoName(g.prim.value)}" of the ${g.el.surface}`
          : `the area figure (${plainArea(g.prim.value)}) of ${groundWord(g.el)}`,
      );
      const things = mixed
        ? listOf([`${listOf(pieces)}${where}`, ...labelWords, ...leaderWords, ...markWords, ...groundWords])
        : listOf([...pieces, ...labelWords, ...leaderWords, ...markWords, ...groundWords]);
      const tail = mixed ? "" : where;
      const pinnedLabel = nb.over.find((l) => l.room.labelAt !== undefined);
      const subject = {
        thickness: `The wall-thickness figure ${nb.value} mm`,
        radius: `The radius call-out ${nb.value} mm`,
        diameter: `The diameter call-out ${nb.value} mm`,
        chain: `The figure ${nb.value} mm`,
      }[kind];
      const labelled = nb.over[0]?.room ?? nb.leaders[0];
      const firstMove = pinnedLabel
        ? `Move the \`${labelClause(pinnedLabel.room)} at (x,y)\` point of ${roomRef(ctx, pinnedLabel.room)} clear of it`
        : nb.hits.length > 0
          ? `Move ${listOf(nb.hits.map(symbolWithId))} clear of it`
          : labelled !== undefined
            ? `Give the label of ${roomRef(ctx, labelled)} a clear point with \`label "…" at (x,y)\``
            : undefined;
      // SR7.71: a section mark's ends are the author's to place, a ground label's place the placer's.
      // Beyond the chains, not just past this figure: an end moved just past one figure can land on
      // the overall chain's line or figure further out (SR7.71b).
      const markMoves = nb.marks.map(
        (m) =>
          `lengthen section ${m.name} so that its ends, where its strokes and name are drawn, stand beyond the chains`,
      );
      const grounds = [...new Set(nb.ground.map((g) => g.el))];
      // SR7.71c: a shorter name can clear a number over the name (alone or with the area figure), never
      // one over the area figure alone, which keeps its width.
      const clearGround =
        "so that it has clear ground beside the chain for its label (the label placer moves it there when it can";
      const groundMoves = grounds.map((g) =>
        !nb.ground.some((t) => t.el === g && t.isName)
          ? `move or resize ${groundWord(g)} ${clearGround}; a shorter name leaves its area figure as wide)`
          : `shorten the name of ${groundWord(g)}, or move or resize it ${clearGround})`,
      );
      const moves = [...(firstMove !== undefined ? [firstMove] : []), ...markMoves, ...groundMoves];
      const move = moves.length > 0 ? `${moves[0]![0]!.toUpperCase()}${listOf(moves).slice(1)}` : "";
      const why = {
        thickness:
          "A thickness no chain states is labelled once, on the longest straight wall of that thickness, at a run no crossing wall, opening, piece of furniture or stair stands on. This wall has no such run.",
        radius: "The `R` call-out is lettered halfway along the line from the arc's centre to its midpoint.",
        diameter: "The `φ` call-out is lettered at the circle's centre.",
        chain: "A chain number sits outside the building's outer faces.",
      }[kind];
      const anchor =
        pinnedLabel?.room ?? nb.hits[0] ?? nb.over[0]?.room ?? nb.leaders[0] ?? nb.marks[0] ?? nb.ground[0]!.el;
      const figure: OverprintItemJson & { text: string } = {
        kind: FIGURE_KIND[kind],
        ...(floor ? { room: floor.id } : {}),
        text: nb.drawn,
      };
      // One entry per room whose label it covers, with the texts of that label it covers.
      const covered = new Map<RRoom, Set<LabelPart>>();
      for (const l of nb.over) {
        const found = covered.get(l.room) ?? new Set<LabelPart>();
        found.add(l.isName ? "name" : "area");
        covered.set(l.room, found);
      }
      const under: OverprintItemJson[] = [
        ...nb.hits.map(symbolItem),
        ...nb.furnitureLabels.map(furnitureLabelItem),
        ...[...covered].map(
          ([r, found]): OverprintItemJson => ({
            kind: "room-label",
            room: r.id,
            text: labelText(r),
            parts: partsOf(found),
          }),
        ),
        ...nb.leaders.map((r): OverprintItemJson => ({ kind: "leader", room: r.id })),
        // A mark by its name, the id `describe()` lists it by (its element id is an auto-id).
        ...nb.marks.map((m): OverprintItemJson => ({ kind: "section-mark", id: m.name })),
        // One entry per ground surface whose label it covers, with the texts of that label it covers.
        ...grounds.map(
          (g): OverprintItemJson => ({
            kind: "outdoor-label",
            id: g.id,
            text: g.label!,
            parts: LABEL_PARTS.filter((p) => nb.ground.some((t) => t.el === g && t.isName === (p === "name"))),
          }),
        ),
      ];
      const warning: Diagnostic = {
        severity: "warning",
        code: "W_ANNOTATION_OVERLAP",
        ...ctx.at(anchor),
        message: `${subject} is printed over ${things}${tail}.`,
        hints: [
          `${why} ${move}${kind === "thickness" ? ", or draw with `dims auto rooms` and state that thickness with a hand `dim` (`offset 0`, face to face) where it reads clear" : ""}.`,
        ],
      };
      out.push(citeOverprint(warning, { subject: figure, over: under }));
    }

    // SR7.74: a chain span's line, named by the figure it carries.
    for (const ln of perLine) {
      const grounds = [...new Set(ln.ground.map((g) => g.el))];
      const things = listOf([
        ...ln.hits.map(symbolWord),
        ...ln.marks.map((m) => `the mark of section "${echoName(m.name)}"`),
        ...ln.ground.map((g) =>
          g.isName
            ? `the name "${echoName(g.prim.value)}" of the ${g.el.surface}`
            : `the area figure (${plainArea(g.prim.value)}) of ${groundWord(g.el)}`,
        ),
      ]);
      const moves = [
        ...(ln.hits.length > 0 ? [`move ${listOf(ln.hits.map(symbolWithId))} clear of that line`] : []),
        ...ln.marks.map(
          (m) =>
            `lengthen section ${m.name} so that its ends, where its strokes and name are drawn, stand beyond the chains`,
        ),
        ...grounds.map((g) => `move or resize ${groundWord(g)} so that its label stands clear of that line`),
      ];
      const move = listOf(moves);
      const under: OverprintItemJson[] = [
        ...ln.hits.map(symbolItem),
        ...ln.marks.map((m): OverprintItemJson => ({ kind: "section-mark", id: m.name })),
        ...grounds.map(
          (g): OverprintItemJson => ({
            kind: "outdoor-label",
            id: g.id,
            text: g.label!,
            parts: LABEL_PARTS.filter((p) => ln.ground.some((t) => t.el === g && t.isName === (p === "name"))),
          }),
        ),
      ];
      const warning: Diagnostic = {
        severity: "warning",
        code: "W_ANNOTATION_OVERLAP",
        ...ctx.at(ln.hits[0] ?? ln.marks[0] ?? ln.ground[0]!.el),
        message: `The dimension line for ${wording.plain(ln.nb.prim.value)} mm runs through ${things}.`,
        hints: [
          `A chain's dimension line runs outside the building's outer faces, the whole length of its span. ${move[0]!.toUpperCase()}${move.slice(1)}.`,
        ],
      };
      out.push(citeOverprint(warning, { subject: { kind: "dim-line", text: ln.nb.prim.value }, over: under }));
    }

    // SR7.74c: a curve call-out's line, named by the figure it carries.
    for (const co of perCallout) {
      const things = listOf(
        co.over.map((l) =>
          l.isName
            ? `the name "${echoName(l.prim.value)}"`
            : `the area figure (${plainArea(l.prim.value)}) of ${ctx.nameOf(l.room)}`,
        ),
      );
      const value = wording.plain(co.nb.prim.value);
      const subject =
        co.kind === "radius"
          ? `The line of the radius call-out ${value} mm`
          : `The line of the diameter call-out ${value} mm`;
      // One entry per room whose label it runs through, with the texts of that label it runs through.
      const covered = new Map<RRoom, Set<LabelPart>>();
      for (const l of co.over) {
        const found = covered.get(l.room) ?? new Set<LabelPart>();
        found.add(l.isName ? "name" : "area");
        covered.set(l.room, found);
      }
      const labelled = [...covered.keys()];
      const moves = labelled.map((r) =>
        r.labelAt !== undefined
          ? `move the \`${labelClause(r)} at (x,y)\` point of ${roomRef(ctx, r)} clear of it`
          : `give the label of ${roomRef(ctx, r)} a clear point with \`label "…" at (x,y)\``,
      );
      const move = listOf(moves);
      const why =
        co.kind === "radius"
          ? "The `R` call-out's line runs from the arc's centre to the arc's midpoint."
          : "The `φ` call-out's line runs across the circle through its centre.";
      const under: OverprintItemJson[] = [...covered].map(
        ([r, found]): OverprintItemJson => ({
          kind: "room-label",
          room: r.id,
          text: labelText(r),
          parts: partsOf(found),
        }),
      );
      const warning: Diagnostic = {
        severity: "warning",
        code: "W_ANNOTATION_OVERLAP",
        ...ctx.at(labelled.find((r) => r.labelAt !== undefined) ?? labelled[0]!),
        message: `${subject} runs through ${things}.`,
        hints: [`${why} ${move[0]!.toUpperCase()}${move.slice(1)}.`],
      };
      out.push(citeOverprint(warning, { subject: { kind: "dim-line", text: co.nb.prim.value }, over: under }));
    }
    return out;
  },
} satisfies LintRule;

export const annotationOverlap: LintRule = {
  ...labelAndSymbolOverlap,
  check(ctx: LintContext): Diagnostic[] {
    const count: { past?: boolean } = {};
    const found = labelAndSymbolOverlap.check(ctx, count);
    // What the drawing could not clear among its own numbers and tags (card RM9.713). A storey past the
    // count above is left whole, and its one note is filed.
    if (count.past || (!ctx.ir.autoDims && !ctx.ir.openingSchedule)) return found;
    const drawn = drawnStorey(ctx);
    const clashes = drawn && clashReports(ctx, drawn.scene, drawn.layout.dims);
    if (!clashes) ctx.skip("annotation-budget");
    return clashes ? [...found, ...clashes] : found;
  },
};

/**
 * `W_TITLE_OVERFLOW` — a title-block value wider than its row. The block is laid out at a fixed
 * fraction of the drawing's reference dimension ({@link titleBlockMetrics}) and does not wrap or
 * shrink a value, so a value whose estimated width exceeds the row between the two side pads
 * starts left of its own caption (which sits at the left pad) and prints over it, and past the
 * frame when it exceeds the row less one pad. Both widths scale with the drawing, so the test is
 * a character count and holds on every sheet and at every scale. A CJK character counts at the whole
 * em it draws ({@link titleValueWidth}), so the row holds fewer of them; from 17 to 25 the row is
 * stacked ({@link titleRowStacks}) and the value runs past its edge, not over its caption.
 *
 * Deliberately the value against the ROW, not the value plus its caption: the shared estimate is
 * generous for mixed-case text (0.62 em per character against about 0.5 em for the bundled face),
 * and adding the caption to it would report a 21-character value that the drawn block sets with
 * room to spare. A value the estimate passes is reported too when the width it draws leaves the frame
 * ({@link titleValueOutside}), as a run of capitals does. The authored rows are judged once per plan,
 * on the lowest storey of a multi-storey plan, whose pages repeat them. The `LEVEL` row is each
 * page's own, so it is judged on every storey, at its `level`, and the words `sheet text` writes for
 * a plan with no paper (`not_to_scale`) at that block. Those two are judged by the letters they draw
 * alone ({@link stampedValueEnd}), which is how the drawing decides to stack them.
 *
 * A caption the plan's `sheet text` writes is no longer the short word the sum above leaves out, so a
 * row with one is judged as drawn: caption and value together, on the faces' advances, against the row.
 * Every row has that caption's span to report at, the stamped two included. The message names the row
 * by its English caption, as every lint message stays English. A value over its row is that row's one
 * report: past the row on its own, the value is what needs shortening, whatever the caption writes.
 */
export const titleOverflow: LintRule = {
  name: "title-overflow",
  family: "annotation",
  layer: "drafting",
  category: "style",
  stage: "drafting",
  codes: ["W_TITLE_OVERFLOW"],
  check(ctx: LintContext): Diagnostic[] {
    const { title, sheetText: block, level, levelName, scale } = ctx.ir;
    if (ctx.ir.hide?.title) return [];
    // An upper page repeats the lowest one's rows, all but its own LEVEL.
    const upper = ctx.building.multiStorey && !ctx.building.lowestStorey;
    const stamp = level !== undefined ? { level, ...(levelName !== undefined ? { name: levelName } : {}) } : undefined;
    const english = titleRows(title, scale, stamp, undefined, !!ctx.ir.sheet);
    const drawn = titleRows(title, scale, stamp, sheetText(block?.entries), !!ctx.ir.sheet);
    const authored = titleRows(title, undefined).length;
    const out: Diagnostic[] = [];
    for (const [i, row] of drawn.entries()) {
      const caption = english[i]!.k;
      const storey = stamp && i === drawn.length - 1;
      if (upper && !storey) continue;
      // What the plan wrote the value with. A printed scale or an unnamed storey's number is no one's wording.
      const at = storey
        ? levelName !== undefined && { span: ctx.ir._levelSpan }
        : i < authored
          ? title
          : !ctx.ir.sheet && block;
      // A stamped row is judged as the drawing sets it, by its letters: a storey name of 26 narrow ones fits.
      const own = i < authored;
      if (!at || (own ? titleValueFits(row.v) : stampedValueEnd(row.v) >= row.v.length)) {
        if (!block || row.k === caption || titleRowFits(row.k, row.v)) continue;
        out.push({
          severity: "warning",
          code: "W_TITLE_OVERFLOW",
          ...ctx.at(block),
          message: `The title block's ${caption} row is narrower than the caption \`sheet text\` writes for it and its value together: the two print over each other.`,
          hints: ["Shorten the caption or the value: the title block neither wraps nor shrinks either."],
        });
        continue;
      }
      const outside = own ? titleValueOutside(row.v) : stampedValueEnd(row.v, 1) < row.v.length;
      // How many of this value's own characters the row holds: about 25 Latin, 16 Chinese.
      const holds = own ? titleValueEnd(row.v) : stampedValueEnd(row.v);
      // The LEVEL row stamps the storey's number before its name, and only the name is the author's.
      const name = storey ? levelName! : row.v;
      const most = holds - (row.v.length - name.length);
      out.push({
        severity: "warning",
        code: "W_TITLE_OVERFLOW",
        ...ctx.at(at),
        message: `The title block's ${caption} value is ${row.v.length} characters, wider than its row, which holds about ${holds} at the size the value is drawn: it ${
          titleRowStacks(row, caption, own)
            ? `runs ${outside ? "out of" : "past the margin inside"} the block's frame`
            : `prints over the ${caption} caption${outside ? " and runs out of the block's frame" : ""}`
        }.`,
        hints: [
          `Shorten "${name}" to ${most} characters or fewer — the title block neither wraps nor shrinks a value — and move the rest to a \`notes "…"\` line.`,
        ],
      });
    }
    return out;
  },
};

/**
 * `W_DIM_THICKNESS_UNPLACED` — a wall thickness `dims auto walls|all` letters nowhere (card AL5).
 * Its figure would have stood over a room's name or area figure, as the labels finally stand, and
 * the drawing found no other station clear of them: not on the same wall with the labels as
 * blockers, not on the next-longest straight run of that thickness, not on the other side of
 * either where floor stands under it (`synthWallDims`, `src/scene-build.ts`). So the drawing leaves
 * the figure out, and this says which.
 *
 * It reads what the drawing decided, never deciding again: the figures the storey's Scene left out
 * (`drawnAutoDims`), read once per storey and shared with `W_ANNOTATION_OVERLAP`
 * ({@link drawnStorey}), so a `lint()` run reads the Scene memo once per storey whichever of the
 * two rules asks, and the two and the drawing cannot disagree (on a remodel too: the drawing's view
 * of the storey, its demolished walls included, is the one read). Drafting only, as
 * `W_ANNOTATION_OVERLAP` is: the plan's facts are untouched. Bounded as that rule is: the storey is
 * drawn only within the drawing budget, else the rule files an `annotation-budget` skip.
 */
export const thicknessUnplaced: LintRule = {
  name: "thickness-unplaced",
  family: "annotation",
  layer: "drafting",
  category: "style",
  stage: "drafting",
  codes: ["W_DIM_THICKNESS_UNPLACED"],
  check(ctx: LintContext): Diagnostic[] {
    const { ir } = ctx;
    if ((ir.autoDims !== "walls" && ir.autoDims !== "all") || ctx.rooms.length === 0) return [];
    const drawn = drawnStorey(ctx);
    if (drawn === null) {
      ctx.skip("annotation-budget");
      return [];
    }
    const wording = sheetText(ir.sheetText?.entries);
    const out: Diagnostic[] = [];
    for (const u of drawn.layout.unplaced) {
      const wall = ir.walls.find((w) => w.id === u.run.wallId);
      // Never skipped: the run is one of the drawn walls, so it is found; were it not, the report stands without a span.
      const value = wording.plain(wording.mm(u.thickness));
      const where = wallNamed(ctx, u.run);
      const runs = u.second
        ? `neither ${where}, the longest straight wall of that thickness, nor the next longest has any`
        : `${where}, the only straight wall of that thickness, has no`;
      const named = wall?._idAuthored === true ? ` (\`${wall.id}\`)` : "";
      const under = u.labelRooms.map((id) => ctx.rooms.find((r) => r.id === id)).filter((r): r is RRoom => !!r);
      const labelsOf = under.length > 0 ? listOf(under.map((r) => `the label of ${ctx.nameOf(r)}`)) : "a room's label";
      // A pinned label is moved by its point; any other is given one (the placer did not clear it).
      const remedies = [
        ...under.map((r) =>
          r.labelAt !== undefined
            ? `move the \`${labelClause(r)} at (x,y)\` point of ${roomRef(ctx, r)} clear of it`
            : `give the label of ${roomRef(ctx, r)} a clear point with \`label "…" at (x,y)\``,
        ),
        `move what stands along that wall${named}`,
      ];
      const first = orList(remedies);
      out.push({
        severity: "warning",
        code: "W_DIM_THICKNESS_UNPLACED",
        ...(wall ? ctx.at(wall) : {}),
        message: `The wall-thickness figure ${value} mm is not drawn: where it would stand it is printed over ${labelsOf}, and ${runs} other place for it, on a side with floor, clear of everything drawn there (labels, tags, symbols, walls, door swings and other figures).`,
        hints: [
          `${first.charAt(0).toUpperCase()}${first.slice(1)}; or draw with \`dims auto rooms\` and state the ${value} thickness with a hand \`dim\` (\`offset 0\`, face to face) where it reads clear.`,
        ],
      });
    }
    return out;
  },
};

/** Which call-out a `dims auto` number is. A chain span is the only one with an offset; the
 *  thickness figure is digits, the curve call-outs start with their symbol. */
function callOutKind(dm: RDim): "thickness" | "radius" | "diameter" | "chain" {
  if (dm.offset !== 0) return "chain";
  const t = dm.text ?? "";
  if (/^\d/.test(t)) return "thickness";
  return t.startsWith("R") ? "radius" : "diameter";
}

/** A `dims auto` call-out's overprint kind (AL6). */
const FIGURE_KIND: Readonly<Record<ReturnType<typeof callOutKind>, OverprintKind>> = {
  thickness: "dim-thickness",
  radius: "dim-radius",
  diameter: "dim-diameter",
  chain: "dim-chain",
};

/** A drawn symbol in an overprint: its kind and the id `describe()` lists it by (AL6). */
const symbolItem = (el: ResolvedElement): OverprintItemJson => ({ kind: "symbol", id: el.id });

/** A piece's own label in an overprint: its kind, its piece's id and the text as drawn (card AL4). */
const furnitureLabelItem = (fl: FurnitureLabel): OverprintItemJson => ({
  kind: "furniture-label",
  id: fl.el.id,
  text: fl.prim.value,
});

/** What a room's label can be printed over: a symbol's element, a piece's label, a door, a wall, its
 *  floor's edge, or the leader of a room (card AL3b), keyed by that room. */
type UnderKey = ResolvedElement | FurnitureLabel | RDoor | "wall" | "floor-edge";

/** The texts of a room's label, in the order it draws them (AL6). */
const LABEL_PARTS: readonly LabelPart[] = ["name", "area"];

/** `found` in drawing order: the name, then the area figure. */
const partsOf = (found: ReadonlySet<LabelPart> | undefined): LabelPart[] =>
  LABEL_PARTS.filter((p) => found?.has(p) === true);

/** A symbol as a person names it: the piece's category (or its own label), or the run's kind. */
function symbolWord(el: ResolvedElement): string {
  if (el.kind === "furniture") {
    const f = el as RFurniture;
    const word = f.category.replace(/_/g, " ");
    const label = writtenLabel(f);
    return label !== undefined && label.toLowerCase() !== word ? `the ${word} "${echoName(label)}"` : `the ${word}`;
  }
  return el.kind === "elevator" ? "the lift" : `the ${el.kind}`;
}

/** A symbol with the id an agent edits it by, for a hint: the bed, then its id in backticks. */
const symbolWithId = (el: ResolvedElement): string =>
  idAuthored(el) ? `${symbolWord(el)} (\`${el.id}\`)` : symbolWord(el);

/**
 * A ground surface for a hint (SR7.71): the deck "Terrace", by its kind and the label it prints.
 * No id: an assigned one is no handle to edit by ({@link idAuthored}), and the label names the surface.
 */
const groundWord = (g: ROutdoor): string => (g.label ? `the ${g.surface} "${echoLabel(g)}"` : `the ${g.surface}`);

/**
 * Did the author write this element's `id=`? Only then is the id quoted in a hint: an assigned
 * auto-id (`furniture_3`, `room_2`) shifts when a statement is inserted before it, so it is no
 * handle to edit by, and the hint keeps the kind word instead ("the basin").
 */
const idAuthored = (el: ResolvedElement): boolean => (el as { _idAuthored?: boolean })._idAuthored === true;

/**
 * The room's `label` clause for a hint to copy: as written, or `label "…"`, the placeholder, where the
 * room has none or its name is too long to quote. A cut name copied back would rename the room.
 */
const labelClause = (r: RRoom): string => `label "${isCut(r) ? "…" : (r.label ?? "…")}"`;

/** A room as a hint names it: by its authored id, else as the message does. */
const roomRef = (ctx: LintContext, r: RRoom): string => (idAuthored(r) ? `room \`${r.id}\`` : ctx.nameOf(r));

/**
 * What can reach a wall's poché: a grid over the poché's own edges, for a label that crosses one
 * (a mitre's tip stands past every band), and the wall bands, for a label wholly inside a wall.
 * `undefined` for a storey that draws no poché.
 */
function wallReach(ir: ResolvedPlan, walls: readonly (readonly Point[][])[]): GridIndex<Box> | undefined {
  if (walls.length === 0) return undefined;
  const bands = wallBands(ir, 0);
  for (const fill of walls) {
    for (const loop of fill) {
      for (let i = 0; i < loop.length; i++) {
        const p = loop[i]!;
        const q = loop[(i + 1) % loop.length]!;
        const x = Math.min(p.x, q.x);
        const y = Math.min(p.y, q.y);
        bands.push({ x, y, w: Math.abs(p.x - q.x), h: Math.abs(p.y - q.y) });
      }
    }
  }
  const grid = new GridIndex<Box>(meanExtent(bands));
  for (const b of bands) {
    const box = { minX: b.x, minY: b.y, maxX: b.x + b.w, maxY: b.y + b.h };
    grid.insert(box, box);
  }
  return grid;
}

/** A door with the id an agent edits it by, for a hint. */
const doorWithId = (d: RDoor): string => (idAuthored(d) ? `the door (\`${d.id}\`)` : "the door");

/** Is `p` on `room`'s floor? A round room's floor is its circle, as `W_ROOM_LABEL_OUTSIDE` reads
 *  it, never the 48-gon: a pin in the sliver between them is on the floor. */
const pointInRoomFloor = (p: Point, room: RRoom): boolean =>
  room.circle
    ? Math.hypot(p.x - room.circle.c.x, p.y - room.circle.c.y) <= room.circle.r
    : room.edges
      ? // An arc-edged ring (card ARC2): its exact edges' winding, boundary inside as a ring's.
        loopWinding(room.edges, p) !== 0 ||
        room.edges.some(
          (e) => (e.t === "arc" ? distPointToArc(p, e.arc) : distPointToSegment(p, e.a, e.b)) <= VERTEX_EPS,
        )
      : room.poly
        ? pointInPolygon(p.x, p.y, room.poly)
        : pointInRoomBox(p, roomBox(room));

/** Report the plan-level scale declaration once, even for a set of storeys. */
export const scaleWithoutPaper: LintRule = {
  name: "scale-without-paper",
  family: "annotation",
  layer: "drafting",
  category: "style",
  stage: "drafting",
  codes: ["W_SCALE_WITHOUT_PAPER"],
  check({ ir, building, at }) {
    if (!ir.scaleSpan || (building.multiStorey && !building.lowestStorey)) return [];
    return [
      {
        severity: "warning",
        code: "W_SCALE_WITHOUT_PAPER",
        ...at({ span: ir.scaleSpan }),
        message: `The plan declares scale ${ir.scale} without paper. The drawing does not print at that scale.`,
      },
    ];
  },
};

/** "a", "a and b", "a, b and c" — first-hit order, duplicates dropped. */
function listOf(words: readonly string[]): string {
  const ws = [...new Set(words)];
  return ws.length <= 1 ? (ws[0] ?? "") : `${ws.slice(0, -1).join(", ")} and ${ws[ws.length - 1]}`;
}

/** "a", "a, or b", "a, b, or c": a hint's choices. */
const orList = (words: readonly string[]): string =>
  words.length <= 1 ? (words[0] ?? "") : `${words.slice(0, -1).join(", ")}, or ${words[words.length - 1]}`;
