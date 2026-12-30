/**
 * Lowers a resolved plan (IR) to the backend-neutral {@link Scene}.
 *
 * This is the single place geometry is assembled: each element contributes
 * positioned primitives via its registry `render`, the whole wall set is joined into one
 * boundary by `wall-lowering.ts` (walls are the only element needing cross-STATEMENT
 * treatment, not merely cross-segment), and the page-level sizing
 * (reference dimension, derived font/stroke sizes, bounds) is computed once and
 * carried on the Scene for the backends. Pure & deterministic — no I/O, no time.
 *
 * `renderOrder()` draws `underlay` fixtures before the other furniture; `RenderCtx.floorAt`
 * (`registry.ts`) answers "inside the building?" from rooms and voids, the probe that puts a
 * window's sill on the side with no floor; `planTheme()` is the one theme cascade shared by the
 * drawing and the pipeline's `lineWeight` check.
 */

import { midpointOf, pointAt, translated } from "./algebra/coordinates.js";
import { yieldedWalls } from "./ir/side-tables.js";
import type { CompileOptions } from "./types.js";
import type { CompileWork } from "./compile-work.js";
import {
  drawnView,
  openingTagsOf,
  type ResolvedPlan,
  type ROutdoor,
  type RRoom,
  type RDim,
  type RDoor,
  type RFurniture,
  type RVoid,
} from "./ir.js";
import type { RenderCtx, Registry, Runtime } from "./registry.js";
import { BUILTIN_RUNTIME } from "./registry.js";
import {
  AREA_BASIS_NOTE,
  type RenderSizes,
  type Scene,
  type SceneNode,
  type ScenePart,
  type ScenePrim,
  type SceneSheet,
} from "./scene.js";
import type { Bounds, Vec, WallSegment } from "./geometry.js";
import { add, mul, normal, segmentsOfWall, sub, tangentDoorLeaves, unit } from "./geometry.js";
import type { Point } from "./ast.js";
import { labelField } from "./elements/drawing-facets.js";
import { boardsFieldsUsed, boardsLegendFields, floorMaterialsUsed, hatchedWalls, hatchesUsed } from "./hatches.js";
import { attachSceneWalls, lowerWallSet } from "./wall-lowering.js";
import { arcExtremes } from "./geometry/arc.js";
import { type KeptJoin, keepFor } from "./geometry/joinery-keep.js";
import { coreBandNodes } from "./elements/wall-core-band.js";
import { soilBandNodes } from "./elements/wall-soil-band.js";
import { openBoundaryIds } from "./opening-junctions.js";
import type { FacadeOpening, Side, SideGeom } from "./facade.js";
import {
  SIDES,
  TICK_TOL,
  cleanTicks,
  facadeAt,
  facadeOpenings,
  measureExtent,
  openingsBySide,
  sideGeoms,
  wallChainTicks,
  wallsMeetingFacade,
} from "./facade.js";
import {
  anchorChromeToSheet,
  dimReach,
  historicalNorth,
  layoutChrome,
  northArrowBox,
  type PageMargins,
  primInkInside,
  rectsOverlap,
} from "./chrome-layout.js";
import { northBearingDeg, sideOfNormal } from "./algebra/d4.js";
import { axesNodes } from "./axes.js";
import { PROPERTY_LAYER, siteBoundaryNodes } from "./site-boundary.js";
import { drawnLotLine } from "./lot-line.js";
import { groundMaterialsUsed, outdoorLabelAnchor, outdoorRing } from "./elements/outdoor.js";
import { roomLabelAnchor } from "./elements/room.js";
import { isUnderlay } from "./elements/fixtures-glyphs.js";
import { isVertical } from "./vertical.js";
import { clippedArea, rectRing } from "./geometry/polygon.js";
import { roomAreaMm2, roomCorners, roomRing } from "./geometry/room-ring.js";
import { CHAIN_BASE, CHAIN_STEP, DIM_TEXT_GAP, drawingBounds, renderSizes } from "./sheet.js";
import { inkWidth, textWidth } from "./text-metrics.js";
import { thicknessRows } from "./thickness-note.js";
import { type Box, boxesMeet, emptyBox, grow, LABEL_LINE_PITCH, type TextBox, textBox } from "./text-layout.js";
import { curveOnSheet, dimTextPrim, mkDim, synthCurveDims } from "./elements/dim.js";
import type { LabelGroup } from "./label-placement.js";
import type { ElementNodes } from "./label-fit.js";
import {
  chainLines,
  type DrawnLeader,
  edgeLines,
  fitLabels,
  fitWork,
  isSymbolElement,
  sectorOf,
  segmentEntersRing,
  shapesOf,
} from "./label-fit.js";
import {
  COLLIDE_MIN,
  labelBox,
  meanExtent,
  placeRouteLabels,
  relocateLabels,
  underLabels,
  wallBands,
  wrapLabels,
} from "./label-placement.js";
import { GridIndex } from "./geometry/grid-index.js";
import type { BBox } from "./geometry/rect.js";
import {
  drawnLegend,
  legendEntries,
  measureRoomAreas,
  outdoorSchedule,
  roomScheduleFromAreas,
} from "./sheet-tables.js";
import { openingRows, openingTagNodes } from "./opening-schedule.js";
import type { StoreyArrivals } from "./analyze/building-arrivals.js";
import type { CirculationWalks } from "./overlays/circulation.js";
import type { Captions } from "./describe/caption.js";
import type { RoomBox } from "./analyze.js";
import { pointInRoomBox, roomBox } from "./analyze.js";
import { onFace } from "./analyze/connectors.js";
import { type StampContext, stampNeedsBasis } from "./room-stamp.js";
import { storeyStampAreas } from "./analyze/stamp-areas.js";
import { withNetAreaBudget } from "./analyze/net-area-memo.js";
import { DEFAULT_THEME, THEMES, mergeTheme, sanitizeTheme, derivePoche } from "./theme.js";
import type { Theme } from "./theme.js";

/** Deterministic mm formatter for computed label text (round 2dp, strip zeros, no -0). */
import { fmtMm, roundArea } from "./num-format.js";
import { PLAIN_SHEET_TEXT, sheetText } from "./sheet-text.js";
import { maxOf, pushAll, spliceAll } from "./many.js";

/** Drawing bounds: each element contributes points via its registry `bounds`, and `lotLine`
 *  is the lot line this page draws ({@link drawnLotLine}). */
function planBounds(ir: ResolvedPlan, lotLine: readonly Point[] | undefined, registry: Registry): Bounds {
  return drawingBounds(ir.elements, lotLine, registry);
}

/** What {@link isUnderlayPiece} elements draw, by primitive. */
export const underlaid = new WeakSet<ScenePrim>();
const isUnderlayPiece = (el: ResolvedPlan["elements"][number]): boolean =>
  el.kind === "furniture" && isUnderlay((el as RFurniture).category);

/**
 * The order {@link drawScene} renders elements in: SOURCE order, except that every
 * {@link isUnderlay} fixture (a rug) is moved to just before the plan's first piece of
 * furniture — a stable partition of the furniture, underlays first, each half in source order.
 *
 * A rug is the floor finish the sofa and the coffee table stand ON, so it must paint under
 * them whichever was written first: the furniture pass draws its nodes in collection order, and
 * `furniture sofa …` then `furniture rug …` (`examples/garden-house.arch`) drew the rug's lines
 * straight across the sofa. Every element before the first piece of furniture is not furniture,
 * so it keeps its place; every other element keeps its relative order. Elements on other passes
 * are bucketed by pass in every backend, so only the furniture pass can see the move.
 *
 * A plan with no underlay gets `elements` itself back — the same array, so the same bytes.
 */
function renderOrder(elements: ResolvedPlan["elements"]): ResolvedPlan["elements"] {
  if (!elements.some(isUnderlayPiece)) return elements;
  const first = elements.findIndex((el) => el.kind === "furniture");
  const rest = elements.filter((el) => !isUnderlayPiece(el));
  return [...rest.slice(0, first), ...elements.filter(isUnderlayPiece), ...rest.slice(first)];
}

/** Resolve `theme <name>` to its colours: per-call registered themes win over built-in THEMES.
 *  Exported so the axonometric view (`src/view/iso.ts`) runs the SAME cascade rather than a
 *  second copy of it — a theme resolved two ways is two ways for a colour to be wrong. */
export function themeBaseLookup(name: string | undefined, runtime: Runtime): Partial<Theme> {
  if (!name) return {};
  const reg = runtime.themes?.find((t) => t.name === name);
  return reg ? reg.theme : (THEMES[name] ?? {});
}

/** No thickness a chain states: what every mode but `walls` passes {@link synthWallDims}. */
const NO_THICKNESSES: ReadonlySet<number> = new Set();

/**
 * Synthesize the dimension lines for `dims auto …` — the GB/T 50104 exterior
 * dimensioning convention: parallel CHAINS on the facades, all outside the
 * building, stepping outward from the wall faces (see {@link synthGbChains}; for
 * `walls`, {@link synthWallChains}). Each is a plain {@link RDim} with no `text`, so
 * the dim element formats the measured length itself — the same value a hand-written
 * `dim` would show.
 *
 * Every chain measures and stands off the BUILDING: its extent is the rooms' (or the
 * walls'), its band starts at the building's outer face, and `outdoor` ground, a `site`
 * and a fence take no part in either (card SR7.1). A site plan's chain crosses the
 * garden it stands in; it no longer runs past the far edge of the garden.
 *
 * `ir` is the plan after the demolition, never {@link drawnView} (RM9.544): a wall marked
 * `status demolish` is drawn, but it is no facade, no tick and no radius, so a chain agrees with
 * `dim faces` and `describe()`. It gets no thickness figure either: the figure would state a wall
 * the finished building does not have, among figures that all state walls it does. A figure of a wall
 * that stays still keeps off its dashes ({@link stationRuns} reads the walls as drawn).
 */
export function synthDims(
  ir: ResolvedPlan,
  sizes: RenderSizes,
  registry: Registry = BUILTIN_RUNTIME.registry,
  keepShared = false,
): LaidDims {
  const dims: RDim[] = [];
  let chained: ReadonlySet<Side>;
  // The thicknesses a walls chain already states: `walls` letters no figure for them.
  let stated: ReadonlySet<number> = NO_THICKNESSES;
  if (ir.autoDims === "walls") ({ sides: chained, stated } = synthWallChains(ir, sizes, dims));
  else {
    chained = synthGbChains(ir, sizes, dims);
    synthCurveDims(ir, dims, keepShared);
  }
  const thickness: ThicknessFigure[] = [];
  if (ir.autoDims === "walls" || ir.autoDims === "all")
    synthWallDims(ir, sizes, dims, registry, thickness, chained, stated);
  return { dims, thickness };
}

/** What {@link synthDims} lays out: the dimensions, and how each wall-thickness figure was placed. */
interface LaidDims {
  /** Every dimension, in drawing order: the chains, the curve call-outs, then the thickness figures. */
  dims: RDim[];
  /** One per thickness figure, in the order of the last `thickness.length` entries of {@link dims}. */
  thickness: ThicknessFigure[];
}

/** A straight, axis-aligned wall run a thickness figure can be lettered beside. */
interface ThicknessRun {
  a: Point;
  b: Point;
  n: Vec;
  t: number;
  len: number;
  seg: WallSegment;
}

/** How {@link synthWallDims} placed one thickness figure: what card AL5's re-station starts from. */
interface ThicknessFigure {
  /** The longest straight run of that thickness, the one the figure is lettered beside. */
  rep: ThicknessRun;
  /** Whether the figure is written on the `+n` side (`calloutFrom`). */
  plus: boolean;
  /** How far off the centreline the number reaches. */
  reach: number;
  /** The number, as the sheet writes it. */
  text: string;
  /** The facades that carry a chain: a figure is never written outside one of them. */
  chained: ReadonlySet<Side>;
}

/**
 * A wall thickness `dims auto` letters nowhere (card AL5): its figure met a room's name or area
 * figure where it would stand, and no other station is clear of everything already drawn there
 * (see {@link restationThickness}), so the figure is not drawn. `W_DIM_THICKNESS_UNPLACED`
 * reports it.
 */
export interface UnplacedThickness {
  /** The thickness, in mm. */
  thickness: number;
  /** The longest straight run of that thickness: the wall the figure is lettered on. */
  run: WallSegment;
  /** Whether a second straight run of that thickness was tried. */
  second: boolean;
  /** The ids of the rooms whose label the figure met where it first stood, in drawing order. */
  labelRooms: string[];
}

/** The `dims auto` dimensions a storey's Scene draws, and the thickness figures it leaves out (card AL5). */
export interface DrawnAutoDims {
  /** Every dimension `dims auto` drew, in drawing order: what `W_ANNOTATION_OVERLAP` reads. */
  dims: readonly RDim[];
  /** The wall thicknesses whose figure was not drawn: what `W_DIM_THICKNESS_UNPLACED` reads. */
  unplaced: readonly UnplacedThickness[];
}

/** Exact floor shapes already collected by drawScene. Kept beside the original Scene. */
export const AREA_ROOMS = new WeakMap<Scene, readonly RRoom[]>();
/** {@link DrawnAutoDims} beside the Scene that drew them: data kept off the Scene, so its bytes are unchanged. */
export const DRAWN_AUTO_DIMS = new WeakMap<object, DrawnAutoDims>();

/**
 * Carry {@link drawnAutoDims} from a Scene to a copy of it (`src/scene-memo.ts`), through `copy`, so
 * the copy shares no object with the Scene a caller holds.
 */
export function carryDrawnAutoDims(from: object, to: object, copy: (laid: DrawnAutoDims) => DrawnAutoDims): void {
  const laid = DRAWN_AUTO_DIMS.get(from);
  if (laid) DRAWN_AUTO_DIMS.set(to, copy(laid));
}

/** {@link drawnLeaders} beside the Scene that drew them: data kept off the Scene, so its bytes are unchanged. */
export const DRAWN_LEADERS = new WeakMap<object, readonly DrawnLeader[]>();

/** Carry {@link drawnLeaders} from a Scene to a copy of it (`src/scene-memo.ts`), through `copy`. */
export function carryDrawnLeaders(
  from: object,
  to: object,
  copy: (led: readonly DrawnLeader[]) => readonly DrawnLeader[],
): void {
  const led = DRAWN_LEADERS.get(from);
  if (led) DRAWN_LEADERS.set(to, copy(led));
}

/**
 * How many dimensions `dims auto` will draw on this storey, for the drawing budget
 * (`src/draw-budget.ts`): the same {@link synthDims} the drawing calls. The pens only move
 * a chain outward or flip a number's side, never add or remove a dimension, so any pens do;
 * likewise the registry (furniture footprints) only moves a call-out's station, so the
 * built-in one does. Card AL5's re-station only moves a thickness figure or leaves it out,
 * never adds one, so the count bounds what is drawn.
 */
export function autoDimCount(ir: ResolvedPlan): number {
  return ir.autoDims ? synthDims(ir, renderSizes(ir.sheet, 1000, 1000, 1)).dims.length : 0;
}

/** A point on a side's chain baseline, at along-axis coordinate `v`. */
const sidePt = (s: SideGeom, v: number): Point => (s.axis === "h" ? pointAt(v, s.outer) : pointAt(s.outer, v));

/** Where the extension (witness) line for a tick at `v` STARTS: on the facade itself,
 *  not on the chain's straight baseline (which is where {@link sidePt} measures). */
const witnessPt = (s: SideGeom, v: number): Point => {
  const cross = facadeAt(s.profile, s.out, v) ?? s.outer;
  return s.axis === "h" ? pointAt(v, cross) : pointAt(cross, v);
};

/** Chain slots, in multiples of `dimFont` outward from the wall face. Fixed per
 *  chain (not packed), so omitting a chain leaves its slot empty instead of
 *  reflowing the others — the openings chain is always the innermost. The two
 *  constants live in `src/sheet.ts` because the sheet fit test must reserve exactly
 *  the band these chains occupy. */
const chainOffset = (sizes: RenderSizes, slot: number): number => sizes.dimFont * (CHAIN_BASE + slot * CHAIN_STEP);

/**
 * Does this chain's NUMBERS crowd, and should they therefore stagger?
 *
 * Chain TIERING (which slot a chain sits in) and number CROWDING are different problems:
 * three chains can be correctly tiered into three slots and still be unreadable, because
 * every number in one of them is wider than the bay it labels. Twelve 200 mm bays cannot
 * each hold a ~300 mm-wide "200" — the values overprint their neighbours while the lines
 * themselves are perfectly staged. The GB/T 50104 / ISO 129 answer is to stagger the
 * values: put every other one on the far side of the dimension line.
 *
 * **The rule.** Each value is centred on its own span, so two neighbours' centres are
 * `(wᵢ + wᵢ₊₁) / 2` apart and their facing half-widths sum to `(Wᵢ + Wᵢ₊₁) / 2`. The pair
 * is crowded when what is left is less than the clear gap {@link DIM_TEXT_GAP}:
 *
 * ```
 *   Wᵢ + Wᵢ₊₁ + 2·gap  >  wᵢ + wᵢ₊₁
 * ```
 *
 * `W` is the shared closed-form {@link textWidth} estimate over the exact string
 * `dim.render` will draw — the same helper `W_DIM_OVERLAP` measures with, so the lint rule
 * and this decision can never disagree about what collides. There are no text metrics in
 * `src/` and there is no font to measure.
 *
 * **Whole chain, or none.** One crowded PAIR staggers the WHOLE chain. Staggering only the
 * offending pairs would leave an irregular two-row pattern that reads worse than either
 * row alone, and can re-collide downstream (pushing `i` down leaves `i+1` up against
 * `i+2`). Alternating from one end is the drafting convention and is what makes the
 * same-side neighbours two bays apart instead of one.
 *
 * **Determinism.** Which numbers move is settled by INDEX PARITY, not by geometry: span 0
 * keeps the outward side, span 1 flips, span 2 keeps, and so on from the chain's `from`
 * end. No float comparison chooses a winner; the only float comparison is the crowding
 * predicate itself, which is strict (`>`) so an exact fit is NOT crowded and a chain that
 * already fits emits byte-identical geometry.
 *
 * A one-span chain (the `overall` chain, always) has no adjacent pair and can never crowd.
 */
function staggerChain(ticks: readonly number[], dimFont: number): boolean {
  if (ticks.length < 3) return false;
  const gap = DIM_TEXT_GAP * dimFont;
  // Width of the value each span will be labelled with, in tick order. `dims auto` never
  // writes a `text` override, so the label is the measured length through the same `fmtMm`
  // the render context hands `dim.render` as its `fmt`.
  const w = ticks.slice(1).map((t, i) => Math.abs(t - ticks[i]!));
  const width = w.map((len) => textWidth(fmtMm(len), dimFont));
  for (let i = 0; i + 1 < w.length; i++) {
    if (width[i]! + width[i + 1]! + 2 * gap > w[i]! + w[i + 1]!) return true;
  }
  return false;
}

/** Emit one chain: a dim per span between consecutive ticks, all at one offset. */
function emitChain(side: SideGeom, ticks: readonly number[], offset: number, dimFont: number, dims: RDim[]): void {
  if (ticks.length < 2) return;
  // Only a crowded chain staggers, so a plan whose numbers already fit carries no `stagger`
  // flag at all and renders byte-for-byte as it always did.
  const stagger = staggerChain(ticks, dimFont);
  for (let i = 0; i + 1 < ticks.length; i++) {
    const a = ticks[i]!;
    const b = ticks[i + 1]!;
    const [from, to] = side.sign > 0 ? [a, b] : [b, a];
    dims.push({
      ...mkDim(sidePt(side, from), sidePt(side, to), offset),
      // The measured endpoints stay on the chain baseline (so the dimension line, its
      // ticks and its text are untouched); only the witness lines reach back to the
      // wall, which on a stepped or angled facade is not under the baseline at all.
      witness: { from: witnessPt(side, from), to: witnessPt(side, to) },
      // Alternate spans put their number on the inner side of the line. Parity runs from
      // the chain's tick order, which `cleanTicks` has already sorted ascending — so the
      // pattern does not depend on which facade this is or which way `side.sign` points.
      ...(stagger && i % 2 === 1 ? { stagger: true } : {}),
    });
  }
}

/**
 * With no straight walls, check whether each end of an overall span reaches
 * the curved wall band. A straight room edge reaching the end takes priority,
 * even at the tip of a half-annulus.
 * An unrelated arc outside the measured span supplies neither end.
 */
function arcBoundsSpan(g: SideGeom, across: SideGeom, rooms: readonly RRoom[]): boolean {
  if (!rooms.length) return true;
  const along = g.axis === "h" ? "x" : "y";
  const cross = along === "x" ? "y" : "x";
  const onArc = (at: number) => {
    // Reconstructing the far end as origin + size can round a translated corner.
    const atEnd = (v: number) => Math.abs(v - at) <= 1e-9;
    for (const r of rooms) {
      if (r.circle) continue;
      if (r.edges) {
        if (
          r.edges.some(
            (e) => e.t === "line" && (atEnd(e.a[along]) || atEnd(e.b[along])) && (e.a.x !== e.b.x || e.a.y !== e.b.y),
          )
        )
          return false;
      } else if (atEnd(r.at[along]) || atEnd(r.at[along] + (along === "x" ? r.size.w : r.size.h))) return false;
    }
    return g.profile.curves.some(({ arc, half }) =>
      arcExtremes(arc).some(
        (p) => Math.abs(p[along] - at) <= half + TICK_TOL && p[cross] >= across.lo && p[cross] <= across.hi,
      ),
    );
  };
  return onArc(g.lo) || onArc(g.hi);
}

/**
 * `dims auto` — GB/T 50104 exterior dimensioning: up to three parallel chains per
 * facade, ALL outside the building and all measured from the outer wall faces,
 * stepping outward from the wall.
 *
 * 1. **openings** (innermost) — a tick at every opening edge on that facade, so the
 *    chain reads corner · pier · opening · pier · corner. Skipped on a facade with
 *    no openings.
 * 2. **centerline / axis** — when the plan declares **positioning axes** on this
 *    facade's direction (`axes { x at … }` for bottom/top, `y at …` for left/right),
 *    the ticks are those axis positions: the GB/T *axis* chain proper (轴线间距), the
 *    number a structural engineer reads. Without declared axes on that direction it
 *    falls back to the sorted unique room-boundary coordinates projected on that axis
 *    — the partition axes, the classic "4000 · 3000" room chain. This is what
 *    `dims auto rooms` emits on its own, and it replaced the old per-room dims,
 *    which measured room rectangles (short by half a wall thickness at each end) and
 *    fell back to drawing INSIDE any room that touched no perimeter. Either way the
 *    chain stays OUTSIDE the building at the same slot offset: declaring axes changes
 *    only WHERE THE TICKS FALL, never the chain's position or reference faces.
 * 3. **overall** (outermost) — one span, outer face to outer face.
 *
 * Bottom + left always carry chains (the reading convention); top and right only when
 * an openings chain is actually being drawn there (`dims auto all` AND that facade has
 * openings of its own) — so `dims auto rooms`/`overall` stay two-sided, and a fully
 * dimensioned plan reads all four facades. Presentation only: never
 * touches the IR, describe() or lint(), and the page margins grow from the emitted
 * geometry via `dimReach`, so nothing clips.
 *
 * **The building, never the ground (card SR7.1).** `measureExtent` is the rooms' (or the
 * walls') extent and every slot is offset from the building's outer face, so `outdoor`
 * ground decides neither what a chain says nor where it stands. (Until SR7.1 the band was
 * pushed past the furthest ground beyond each facade, so on a site plan every witness
 * line ran across the lawn, the pool or the river to a chain at the lot's edge.)
 *
 * Returns the facades a chain was drawn on.
 */
function synthGbChains(ir: ResolvedPlan, sizes: RenderSizes, dims: RDim[]): Set<Side> {
  const sides = new Set<Side>();
  const ext = measureExtent(ir);
  if (!ext) return sides;
  const mode = ir.autoDims;
  const wantOpenings = mode === "all";
  const wantAxis = mode === "rooms" || mode === "rooms clear" || mode === "all";

  const geoms = sideGeoms(ir, ext);
  // A straight run can appear in just one profile. Mixed outlines keep their chains.
  const h = geoms.bottom.profile;
  const v = geoms.left.profile;
  const arcsOnly = h.curves.length > 0 && h.segs.length === 0 && v.segs.length === 0;
  const wantOverall = mode === "overall" || mode === "all";
  const onSide = openingsBySide(facadeOpenings(ir), geoms);
  const rooms = ir.elements.filter((el): el is RRoom => el.kind === "room");

  for (const side of SIDES) {
    const g = geoms[side];
    // Opening edges on this facade: its probed wall line, or any leg of its outline.
    const mine = onSide[side];
    // Top/right are only dimensioned when an openings chain will be drawn there.
    if ((side === "top" || side === "right") && !(wantOpenings && mine.length > 0)) continue;
    const before = dims.length;
    const slotAt = (slot: number): number => chainOffset(sizes, slot);

    if (wantOpenings && mine.length > 0) {
      const edges = mine.flatMap((op) => [op.along - op.width / 2, op.along + op.width / 2]);
      emitChain(g, cleanTicks([g.lo, ...edges, g.hi], g.lo, g.hi), slotAt(0), sizes.dimFont, dims);
    }
    if (wantAxis) {
      // Declared axes on this direction win: the middle chain becomes the true GB/T
      // axis chain. The fallback is per-DIRECTION, so a plan that declares only `x`
      // axes still gets the room-boundary chain on its vertical facades.
      const declared = (ir.axes ?? []).filter((a) => a.axis === (g.axis === "h" ? "x" : "y")).map((a) => a.pos);
      const ticks =
        declared.length > 0
          ? declared
          : rooms.flatMap((r) =>
              // Only authored corners are partition ticks. A circle has none, and
              // samples along a curved edge only describe the shape for drawing.
              roomCorners(r).map((p) => (g.axis === "h" ? p.x : p.y)),
            );
      emitChain(g, cleanTicks(ticks, g.lo, g.hi), slotAt(1), sizes.dimFont, dims);
    }
    if (wantOverall && !(arcsOnly && arcBoundsSpan(g, g.axis === "h" ? geoms.left : geoms.bottom, rooms))) {
      emitChain(g, [g.lo, g.hi], slotAt(2), sizes.dimFont, dims);
    }
    if (dims.length > before) sides.add(side);
  }
  return sides;
}

/**
 * The walls `dims auto` dimensions: every wall of the storey except an `open between` boundary
 * voided over its whole clear span ({@link openBoundaryIds}). Such a boundary is a wall only in
 * the data: the drawing shows no wall there, so no walls-chain tick and no thickness figure may
 * stand on it. A plan with none gets `ir.walls` itself back, so its layout is unchanged.
 */
function dimensionedWalls(ir: ResolvedPlan): ResolvedPlan["walls"] {
  const open = openBoundaryIds(ir.walls);
  return open.size === 0 ? ir.walls : ir.walls.filter((w) => !open.has(w.id));
}

/**
 * `dims auto walls` — one WALLS chain on each of the four facades, in the innermost slot: the
 * two outer corners and both faces of every wall that meets that facade
 * ({@link wallChainTicks}; never a boundary {@link dimensionedWalls} leaves out), so it reads each
 * wall's thickness and the clear run between two
 * walls along that face of the building. Like every chain it measures and stands off the
 * building alone (card SR7.1). A facade no wall meets carries none. The thickness figures
 * {@link synthWallDims} letters follow, one per distinct thickness that no chain drawn here
 * already states (`stated`); a facade that carries a chain keeps them off its band, so they
 * stand on the floor side there.
 *
 * A chain STATES a thickness when one of its spans runs face to face across a wall of that
 * thickness: both of the wall's faces are ticks of the chain as drawn, one after the other, at
 * exactly the coordinates {@link wallChainTicks} pushed (a face {@link cleanTicks} merged into a
 * neighbouring tick states nothing). That figure would only repeat the chain's own number.
 *
 * Returns the facades a chain was drawn on, and the thicknesses the drawn chains state.
 */
function synthWallChains(
  ir: ResolvedPlan,
  sizes: RenderSizes,
  dims: RDim[],
): { sides: Set<Side>; stated: Set<number> } {
  const sides = new Set<Side>();
  const stated = new Set<number>();
  const ext = measureExtent(ir);
  if (!ext) return { sides, stated };
  const geoms = sideGeoms(ir, ext);
  const walls = dimensionedWalls(ir);
  for (const side of SIDES) {
    const g = geoms[side];
    const ticks = wallChainTicks(walls, g);
    if (!ticks) continue;
    const before = dims.length;
    emitChain(g, ticks, chainOffset(sizes, 0), sizes.dimFont, dims);
    if (dims.length === before) continue;
    sides.add(side);
    for (const { v, thickness } of wallsMeetingFacade(walls, g)) {
      const h = thickness / 2;
      const i = ticks.indexOf(v - h);
      if (i >= 0 && ticks[i + 1] === v + h) stated.add(thickness);
    }
  }
  return { sides, stated };
}

/**
 * Which side of a wall segment a thickness call-out's NUMBER should be written on.
 *
 * The number cannot fit between the two faces of a 100 mm partition, so `dim.render`
 * writes it past the far station instead — which makes the endpoint ORDER decide which
 * side of the wall it lands on.
 *
 * **An exterior wall is lettered outside (card SR7.38).** When one side has floor under it
 * and the other has none at all, the wall is the building's skin, and its thickness is read
 * across it from outside, as a drafter writes it, unless the facade it faces carries a
 * `dims auto` chain (`chained`): that band holds the chains' lines and numbers, and a
 * figure there would overprint them, so it is written on the floor side instead. Which
 * facade a side faces is read off the wall's own normal (an axis direction: the call-out
 * runs are axis-aligned), never off a bounding box.
 *
 * **Otherwise the side that has floor under it**: a partition between two rooms, or a skin
 * whose outside a chain holds. The side is derived from the SHAPE, not from a bounding box
 * or a winding order (a plan is free to wind its shell either way, and a partition's `n` is
 * whatever its two written points imply). Probe one wall thickness clear of each face at
 * three fixed stations along the segment and count the rooms found: more floor wins, a tie
 * keeps the historical order. Closed form — three samples, no search — and it reads the
 * room's own ring through {@link pointInRoomBox}, never the wall boolean union.
 *
 * Returns `true` when the number belongs on the `+n` side.
 */
function thicknessSide(
  a: Point,
  b: Point,
  n: Vec,
  t: number,
  rooms: readonly RoomBox[],
  chained: ReadonlySet<Side>,
): boolean {
  if (rooms.length === 0) return false;
  const { plus, minus } = floorBeside(a, b, n, t, rooms);
  const out = plus === 0 && minus > 0 ? n : minus === 0 && plus > 0 ? mul(n, -1) : null;
  const facing = out && sideOfNormal(out);
  if (facing && !chained.has(facing)) return out === n;
  return plus > minus;
}

/** {@link thicknessSide}'s probe: at how many of three stations each side of the run has floor. */
function floorBeside(
  a: Point,
  b: Point,
  n: Vec,
  t: number,
  rooms: readonly RoomBox[],
): { plus: number; minus: number } {
  const reach = mul(n, t * 1.5); // half the wall, then one whole thickness clear of the face
  let plus = 0;
  let minus = 0;
  for (const f of [0.25, 0.5, 0.75]) {
    const p = pointAt(a.x + (b.x - a.x) * f, a.y + (b.y - a.y) * f);
    if (rooms.some((r) => pointInRoomBox(add(p, reach), r))) plus++;
    if (rooms.some((r) => pointInRoomBox(sub(p, reach), r))) minus++;
  }
  return { plus, minus };
}

/** An axis-aligned wall segment reduced to its drawn BAND: the rectangle the poché fills. */
function segmentBand(s: WallSegment): Bounds {
  const h = s.thickness / 2;
  const horiz = s.a.y === s.b.y;
  return {
    minX: Math.min(s.a.x, s.b.x) - (horiz ? 0 : h),
    maxX: Math.max(s.a.x, s.b.x) + (horiz ? 0 : h),
    minY: Math.min(s.a.y, s.b.y) - (horiz ? h : 0),
    maxY: Math.max(s.a.y, s.b.y) + (horiz ? h : 0),
  };
}

/**
 * WHERE along its wall a thickness call-out is taken: a station clear of every other wall
 * and, where the wall allows it, of the openings on it and the furniture beside it.
 *
 * The segment midpoint is the obvious station and the wrong one — on a shell it is very
 * often exactly where a partition tees in, which is the common case. The
 * number is written past the wall face, so a wall crossing there puts the digits straight
 * back into poché, this time somebody else's.
 *
 * Every wall band that comes within the number's reach of this segment's centreline blocks
 * the run it covers, widened by a cap height at each end so the digits clear it rather than
 * touch it. Two more things block a run the same way, each read from its own shape:
 *
 *  - every OPENING on this wall line (`openings`) — its extent along the wall is its centre
 *    ± half its width, from the opening model. The dimension's ticks would cross the jambs
 *    and its number would sit in the doorway or across the door's swing (which spans the
 *    same run);
 *  - every piece of FURNITURE, and every stair, lift or escalator, whose footprint reaches
 *    into the band the number occupies —
 *    from the wall face out to `reach`, on the side the number is written (`side`, the unit
 *    normal {@link thicknessSide} chose). The footprint is the polygon the element's
 *    own `bounds()` reports; its vertices are projected onto the wall axis for the run it
 *    blocks and onto the normal for the reach test, so a piece on the far side of the wall
 *    cannot collide with the number and blocks nothing.
 *
 * Walls and the rest are NOT equals: a number in poché is unreadable, a number in a doorway
 * is only untidy. So the station is chosen in tiers, each the midpoint of a widest free run
 * (closed form — sort the intervals once, take the maximum):
 *
 *  1. the widest run clear of WALLS, when that station is also clear of every opening and
 *     piece of furniture — so a call-out that collides with nothing never moves;
 *  2. otherwise the widest run clear of walls, openings and furniture;
 *  3. otherwise (nothing is clear of all three) the widest run clear of walls alone, which
 *     keeps the number out of poché at the cost of a doorway or a fixture;
 *  4. otherwise (walls cross the segment end to end) the segment midpoint — a call-out has
 *     to go somewhere.
 *
 * Card AL5's re-station hands it `boxes`, everything else already drawn beside the wall (the labels,
 * tags, bubbles, swings, symbols and other figures {@link restationThickness} collects), as blockers
 * too: a box that reaches into the band the number is written in blocks the run it spans, as a piece
 * of furniture does. Tiers 3 and 4 are then not taken, and there is `null` instead: a figure moved
 * off a label is never moved into poché, a doorway or a symbol.
 */
function thicknessStation(
  rep: { a: Point; b: Point; t: number },
  ir: ResolvedPlan,
  reach: number,
  pad: number,
  side: Vec,
  openings: readonly FacadeOpening[],
  registry: Registry,
  boxes?: readonly Box[],
): Point | null {
  const { lo, hi, mid, blocked, extra, stand, at } = stationRuns(rep, ir, reach, pad, side, openings, registry);
  boxes?.forEach(stand);
  // Tier 1: the wall-clear station, kept when nothing else stands on it.
  const wallClear = widestFreeRun(lo, hi, blocked);
  if (wallClear === null) return boxes ? null : mid; // tier 4 — no run is clear of walls, so none is clear of all
  if (!extra.some((e) => e.lo < wallClear && wallClear < e.hi)) return at(wallClear);
  // Tier 2: clear of everything; tier 3: clear of walls alone.
  const allClear = widestFreeRun(lo, hi, [...blocked, ...extra]);
  return boxes && allClear === null ? null : at(allClear ?? wallClear);
}

/**
 * What a station along `rep` is chosen from ({@link thicknessStation}): the run `[lo, hi]` along
 * the wall, the parts of it crossing walls take (`blocked`) and the parts openings, furniture and
 * stairs take (`extra`), what adds the run a box takes to `extra` when it reaches into the band across
 * the wall the number is written in (`stand`), and the point at a distance along the wall.
 */
function stationRuns(
  rep: { a: Point; b: Point; t: number },
  ir: ResolvedPlan,
  reach: number,
  pad: number,
  side: Vec,
  openings: readonly FacadeOpening[],
  registry: Registry,
): {
  lo: number;
  hi: number;
  mid: Point;
  blocked: { lo: number; hi: number }[];
  extra: { lo: number; hi: number }[];
  stand: (box: Box) => void;
  at: (v: number) => Point;
} {
  const horiz = rep.a.y === rep.b.y;
  const lo = horiz ? Math.min(rep.a.x, rep.b.x) : Math.min(rep.a.y, rep.b.y);
  const hi = horiz ? Math.max(rep.a.x, rep.b.x) : Math.max(rep.a.y, rep.b.y);
  const c = horiz ? rep.a.y : rep.a.x;
  const mid = midpointOf(rep.a, rep.b);

  /** Take the run from `aLo` to `aHi`, widened by `pad` and clipped to the segment. */
  const block = (taken: { lo: number; hi: number }[], aLo: number, aHi: number): void => {
    if (aHi + pad > lo && aLo - pad < hi) taken.push({ lo: Math.max(lo, aLo - pad), hi: Math.min(hi, aHi + pad) });
  };
  const blocked: { lo: number; hi: number }[] = [];
  // The walls as drawn: a demolished wall's dashes cross the number as a standing wall's poché does.
  for (const w of drawnView(ir).walls) {
    for (const s of segmentsOfWall(w)) {
      if (s.arc) continue;
      // Only a PERPENDICULAR wall can be escaped by moving along this one. A parallel
      // band (this segment's own, or a wall running beside it) covers the same run
      // wherever the station goes, so blocking on it would say nothing and could veto
      // every station on the wall.
      const sHoriz = s.a.y === s.b.y && s.a.x !== s.b.x;
      const sVert = s.a.x === s.b.x && s.a.y !== s.b.y;
      if (!(horiz ? sVert : sHoriz)) continue;
      const band = segmentBand(s);
      const crossLo = horiz ? band.minY : band.minX;
      const crossHi = horiz ? band.maxY : band.maxX;
      // Only a band the number could actually reach into counts.
      if (crossHi < c - reach || crossLo > c + reach) continue;
      block(blocked, horiz ? band.minX : band.minY, horiz ? band.maxX : band.maxY);
    }
  }
  // Openings and furniture: the runs a doorway or a fixture takes.
  const extra: { lo: number; hi: number }[] = [];
  const axis = horiz ? "h" : "v";
  for (const op of openings) {
    if (op.axis !== axis || op.line !== c) continue;
    block(extra, op.along - op.width / 2, op.along + op.width / 2);
  }
  // The band across the wall the number is written in: from the face to its far end.
  const out = horiz ? side.y : side.x;
  const face = c + out * (rep.t / 2);
  const tip = c + out * reach;
  const bandLo = Math.min(face, tip);
  const bandHi = Math.max(face, tip);
  const stand = (box: Box): void => {
    const [aLo, aHi, xLo, xHi] = horiz
      ? [box.minX, box.maxX, box.minY, box.maxY]
      : [box.minY, box.maxY, box.minX, box.maxX];
    if (xHi > bandLo && xLo < bandHi) block(extra, aLo, aHi);
  };
  // The footprint is whatever this compile's registry says the element covers, so a plugin that
  // replaces the kind is honoured; a footprint with a non-finite vertex (a plugin piece
  // resolved without a position or size) is not a footprint and blocks nothing. A STAIR, lift
  // or escalator blocks the same way a piece of furniture does: its treads are drawn symbol
  // ink a number cannot be read over (plan-soundness PS2.12, `W_ANNOTATION_OVERLAP`; the
  // "300" printed over the townhouse stair on every storey was the case).
  for (const el of ir.elements) {
    if (el.kind !== "furniture" && !isVertical(el)) continue;
    const def = registry.byKind.get(el.kind);
    if (!def) continue;
    const box = extentOfRing(def.bounds(el));
    if (Object.values(box).every(Number.isFinite)) stand(box);
  }

  const at = (v: number): Point => (horiz ? pointAt(v, c) : pointAt(c, v));
  return { lo, hi, mid, blocked, extra, stand, at };
}

/**
 * The midpoint of the widest run of `[lo, hi]` left free by `blocked` (each interval already
 * clipped to the segment), or `null` when the intervals cover it end to end. Sorts a copy, so
 * the caller's list keeps its order; on equal widths the first run wins.
 */
function widestFreeRun(lo: number, hi: number, blocked: readonly { lo: number; hi: number }[]): number | null {
  const sorted = [...blocked].sort((p, q) => p.lo - q.lo || p.hi - q.hi);
  let bestLen = 0;
  let bestAt = 0;
  let cursor = lo;
  const consider = (from: number, to: number): void => {
    if (to - from > bestLen) {
      bestLen = to - from;
      bestAt = (from + to) / 2;
    }
  };
  for (const b of sorted) {
    consider(cursor, b.lo);
    cursor = Math.max(cursor, b.hi);
  }
  consider(cursor, hi);
  return bestLen > 0 ? bestAt : null;
}

/** One thickness call-out per distinct wall thickness (deduped so eight identical
 *  partitions show "100" once, not eight times), except a thickness in `stated`: under
 *  `dims auto walls`, one a drawn walls chain already reads ({@link synthWallChains}), whose
 *  figure would only repeat it on a room floor. For each thickness, the longest
 *  axis-aligned segment carrying it, on a wall the drawing shows ({@link dimensionedWalls}),
 *  is the representative — most room for a clean
 *  annotation, chosen deterministically (max length, then source order). The dim
 *  runs face-to-face across the wall with the measured thickness as its text; its zero
 *  offset keeps it on the wall, and because the number is far wider than the wall the
 *  dim element writes it past the far station (`outsideStations` in `elements/dim.ts`).
 *  That makes two derived positions, and both come from the shape rather than a box:
 *  {@link thicknessStation} picks WHERE along the wall (a run no other wall crosses and,
 *  where one exists, no opening or furniture footprint either) and
 *  {@link thicknessSide} picks WHICH SIDE (outside a skin whose facade carries no chain,
 *  else the one with floor under it, never the band a chain holds). Presentation
 *  only — never expands bounds
 *  meaningfully (faces sit ½-thickness off a centerline already inside the plan).
 *
 *  How each figure was placed is recorded in `thickness`, for card AL5's re-station
 *  ({@link restationThickness}), which runs once the room labels stand where they will. */
function synthWallDims(
  ir: ResolvedPlan,
  sizes: RenderSizes,
  dims: RDim[],
  registry: Registry,
  thickness: ThicknessFigure[],
  chained: ReadonlySet<Side>,
  stated: ReadonlySet<number>,
): void {
  const repByThickness = new Map<number, ThicknessRun>();
  for (const w of dimensionedWalls(ir)) {
    for (const s of segmentsOfWall(w)) {
      if (s.arc) continue; // a curve's thickness call-out would sit on its chord, not on it
      const d = sub(s.b, s.a);
      if (d.x !== 0 && d.y !== 0) continue; // orthogonal segments only
      const len = Math.hypot(d.x, d.y);
      if (len <= 0) continue;
      const prev = repByThickness.get(s.thickness);
      if (prev && prev.len >= len) continue;
      const dir = unit(d);
      repByThickness.set(s.thickness, {
        a: s.a,
        b: s.b,
        n: normal(dir),
        t: s.thickness,
        len,
        seg: s,
      });
    }
  }
  const rooms = ir.elements.filter((el): el is RRoom => el.kind === "room").map(roomBox);
  const openings = repByThickness.size > 0 ? facadeOpenings(ir) : [];
  const { mm } = sheetText(ir.sheetText?.entries);
  for (const t of [...repByThickness.keys()].sort((a, c) => a - c)) {
    // `dims auto walls`: a thickness a drawn walls chain already reads gets no figure of its own.
    if (stated.has(t)) continue;
    const rep = repByThickness.get(t)!;
    // How far off the centreline the number reaches, and how tall it is — the same two
    // numbers `outsideStations` places it with, so the clear run asked for is the clear
    // run actually used.
    const text = mm(rep.t);
    const reach = rep.t / 2 + DIM_TEXT_GAP * sizes.dimFont + textWidth(text, sizes.dimFont);
    // The endpoints keep their historical order (which is what fixes the number's reading
    // direction); the SIDE the number is written on is `calloutFrom`, so a flip moves the
    // text and nothing else. It is decided first because the station avoids what stands on
    // that side.
    const onPlusSide = thicknessSide(rep.a, rep.b, rep.n, rep.t, rooms, chained);
    const at = thicknessStation(
      rep,
      ir,
      reach,
      sizes.dimFont,
      onPlusSide ? rep.n : mul(rep.n, -1),
      openings,
      registry,
    )!;
    dims.push(figureAt(rep, at, onPlusSide, text));
    thickness.push({ rep, plus: onPlusSide, reach, text, chained });
  }
}

/** The thickness figure of run `r` at `at`, its number on the side of `r.n` when `plus`. */
function figureAt(r: { n: Point; t: number }, at: Point, plus: boolean, text: string): RDim {
  const half = mul(r.n, r.t / 2);
  return {
    ...mkDim(add(at, half), translated(at, half, -1), 0, text),
    ...(plus ? { calloutFrom: true } : {}),
  };
}

/** The most rows the wall-thickness line is broken into: the ink of one figure (`dim`'s `drawCost`),
 *  so a storey that writes it never draws more than the figures it replaces. */
const NOTE_ROWS = 6;

/**
 * Card RM9.621: where the number of a wall-thickness figure would stand on a room's floor, the line
 * of words that lists every wall thickness of the storey instead (`src/thickness-note.ts`), as one
 * text outside the bottom chains. `undefined` when it has no clear place: the figures then stay.
 *
 * It stands under the outermost chain, measured from the bottom facade's outer face, else under the
 * whole drawing (a garden); where those are taken, or would make the page outgrow its paper, on the
 * overall dimension's own row, one row left of its number. It starts at the building's corner, else
 * just past the first axis line there; a row runs no further than the next axis line or the
 * drawing's edge. Prefer every placement with whole groups to breaking between figures.
 * `holds` answers for a place: clear of what is drawn, and for the first four on the paper.
 *
 * Work: at most six places, each read once against the walls, the axes and everything drawn.
 */
function thicknessBand(
  ir: ResolvedPlan,
  sizes: RenderSizes,
  b: Bounds,
  fill: string,
  holds: (line: SceneNode, box: BBox, own: boolean) => boolean,
): SceneNode | undefined {
  const text = sheetText(ir.sheetText?.entries);
  const walls = dimensionedWalls(ir);
  const { lo, hi, outer } = sideGeoms(ir, measureExtent(ir)!).bottom;
  const f = sizes.dimFont;
  const chain = outer + chainOffset(sizes, ir.autoDims === "all" ? 2 : 0);
  const under = chain + 2 * f;
  /** A row's width: the estimate the lint reads it at, or the ink where that is wider (CJK). */
  const wide = (row: string): number => Math.max(textWidth(row, f), inkWidth(row, f));
  /** The first axis line right of `x`, else the drawing's right edge. */
  const after = (x: number): number =>
    (ir.axes ?? []).reduce((m, a) => (a.axis === "x" && a.pos > x ? Math.min(m, a.pos) : m), Math.max(hi, b.maxX));
  let fallback: SceneNode | undefined;
  for (const y of [under, Math.max(under, b.maxY + 1.6 * f), chain + 0.7 * f]) {
    for (const start of [lo, after(lo - f)]) {
      const own = y < under;
      const x = start + 0.6 * f; // clear of the overall row's tick, or of the axis line
      const room = after(x - 0.4 * f) - 0.2 * f - x;
      let wrapped = false;
      const rows = thicknessRows(walls, text, wide, room, () => {
        wrapped = true;
      });
      if ((wrapped && fallback) || rows.length > (own ? 1 : NOTE_ROWS)) continue;
      const pitch = f * LABEL_LINE_PITCH;
      const w = maxOf(rows.map(wide));
      const prim: Extract<ScenePrim, { t: "text" }> = {
        t: "text",
        at: pointAt(x + w / 2, y + ((rows.length - 1) * pitch) / 2),
        value: rows.join(" "),
        size: f,
        anchor: "middle", // what the label passes box every text by
        baseline: "central",
        ...(rows.length > 1 ? { block: { lines: rows, pitch } } : {}),
      };
      const box = bboxOf(textBox(prim, w).box);
      const line: SceneNode = { layer: "dims", prim, paint: { fill }, marginInk: true };
      if (w <= room && holds(line, box, own)) {
        if (!wrapped) return line;
        fallback ??= line;
      }
    }
  }
  return fallback;
}

/** An edge of the closed `ring` runs through `box`. */
const ringMeets = (ring: readonly Point[], box: BBox): boolean =>
  ring.some((a, i) => primInkInside({ t: "line", a, b: ring[(i + 1) % ring.length]! }, box));

/**
 * What `n` draws meets `box`. On a floor (a room's, a lawn's, a patio's) that is a line or a stroked
 * edge, never the fill inside it. A text counts at the width it draws ({@link labelBox}).
 */
function inkMeets({ layer, prim, paint }: SceneNode, box: BBox): boolean {
  if (layer === "floor" && prim.t !== "line") {
    if (!paint.stroke || paint.stroke === "none") return false;
    if (prim.t === "polygon") return ringMeets(prim.pts, box);
  }
  return prim.t === "text" ? rectsOverlap(labelBox(prim)!, box) : primInkInside(prim, box);
}

/** One thickness figure as drawn before card AL5's re-station: how it was placed, its dimension, its node range. */
interface DrawnFigure {
  fig: ThicknessFigure;
  dm: RDim;
  from: number;
  to: number;
}

/** Something drawn that a re-stationed thickness figure must stand clear of: its extent, and the closed ring whose area counts. */
interface Ink {
  box: Box;
  ring: readonly Point[];
}

/**
 * Card AL5: move every wall-thickness figure printed over a room's name or area figure to a place
 * clear of everything already drawn there, or leave it out.
 *
 * Runs after the label passes, on the storey as drawn so far. A figure is moved only when it meets a
 * room's label by `W_ANNOTATION_OVERLAP`'s own test (the label's turned box covers more than
 * {@link COLLIDE_MIN} of the figure's); every other figure keeps its station and its bytes. A moved
 * figure's candidates, in order:
 *
 *  1. the same wall and side, the station tiers re-run with everything below as blockers
 *     ({@link thicknessStation});
 *  2. the next-longest straight run of that thickness ({@link nextLongestRun}), on the side
 *     {@link thicknessSide} picks for it;
 *  3. the other side of each, only where floor stands under the station (probed as
 *     {@link thicknessSide} probes), so never the band a chain holds outside an exterior wall.
 *
 * A candidate is taken only when the figure there is clear of everything already drawn, by ONE
 * test: no text's turned box (a room's name or area figure, an opening tag, an axis bubble's
 * letter, a furniture label, another dimension's number) and no closed shape (a symbol, a tag's or
 * a bubble's ring, a window, a stair), no door leaf's swept sector and no wall band covers more
 * than {@link COLLIDE_MIN} of the figure's box; nor does any other thickness figure where it now
 * stands. Not counted, as the label passes do not count them: the floors, the poché (its bands are
 * counted), the roof outline, the ground, the lot line, a rug, and a line or an arc stroke, which
 * enclose no area. When no candidate is clear the figure is not drawn, and is returned in
 * `unplaced` for `W_DIM_THICKNESS_UNPLACED`.
 *
 * Bounded by a count, never time: the work left of the storey's label-fit count ({@link fitWork}
 * less what `fitLabels` spent), one unit per node, label or drawn thing read and per ring vertex
 * clipped, and per wall segment, opening and element a station search reads. It is charged before
 * the work it counts. Past it the pass stops where it stands: the figure in hand and every one after
 * it keep the stations they were drawn at, so a figure over a label is still drawn there (never
 * left out). `W_ANNOTATION_OVERLAP` reports such a figure only while its own count
 * (`MAX_ANNOTATION_WORK`) lasts; on a storey past that count too, as before this pass existed, it
 * is not reported (the rule files an `annotation-budget` skip instead).
 */
function restationThickness(
  ir: ResolvedPlan,
  sizes: RenderSizes,
  registry: Registry,
  nodes: readonly SceneNode[],
  drawn: readonly ElementNodes[],
  figures: readonly DrawnFigure[],
  budget: number,
  leaders: readonly DrawnLeader[] = [],
): { dims: (RDim | null)[]; changed: boolean; unplaced: UnplacedThickness[] } {
  const out: (RDim | null)[] = figures.map((f) => f.dm);
  const unplaced: UnplacedThickness[] = [];
  let changed = false;
  let work = 0;
  /** Charge `n` units before the work they count; false once the count is spent. */
  const spend = (n: number): boolean => {
    work += n;
    return work <= budget;
  };
  const result = () => ({ dims: out, changed, unplaced });
  const { mm } = sheetText(ir.sheetText?.entries);
  const boxOfFigure = (dm: RDim): TextBox => textBox(dimTextPrim(dm, sizes, mm));

  // The room labels where the label passes left them: `W_ANNOTATION_OVERLAP`'s subjects.
  if (!spend(nodes.length + figures.length)) return result();
  const labels: { room: string; box: TextBox }[] = [];
  for (const { el, from, to } of drawn) {
    if (el.kind !== "room") continue;
    for (let i = from; i < to; i++) {
      const prim = nodes[i]!.prim;
      if (prim.t === "text") labels.push({ room: el.id, box: textBox(prim) });
    }
  }
  if (labels.length === 0) return result();
  const labelGrid = new GridIndex<number>(meanExtent(labels.map((l) => bboxOf(l.box.box))));
  for (let i = 0; i < labels.length; i++) labelGrid.insert(labels[i]!.box.box, i);
  const figBoxes: (TextBox | null)[] = figures.map((f) => boxOfFigure(f.dm));
  const over = (c: TextBox, ring: readonly Point[], box: Box): boolean =>
    boxesMeet(c.box, box) && clippedArea(ring, c.rect) > COLLIDE_MIN * c.area;

  let inks: GridIndex<Ink> | undefined;
  let rooms: RoomBox[] = [];
  let openings: readonly FacadeOpening[] = [];
  let stationCost = 0;
  for (let k = 0; k < figures.length; k++) {
    const f = figures[k]!;
    const at = figBoxes[k]!;
    // Which rooms' labels the figure is printed over, in drawing order.
    const near = labelGrid.queryBox(at.box);
    if (!spend(near.length * 5)) break;
    const met: string[] = [];
    for (const i of near.sort((p, q) => p - q)) {
      const l = labels[i]!;
      if (over(at, l.box.rect, l.box.box) && !met.includes(l.room)) met.push(l.room);
    }
    if (met.length === 0) continue;

    // Everything drawn so far that a figure must stay off, read once.
    if (!inks) {
      const own = new Uint8Array(nodes.length);
      for (const g of figures) own.fill(1, g.from, g.to);
      // A rug is floor finish, as the rule and the label passes read it.
      for (const { el, from, to } of drawn) if (el.kind === "furniture" && !isSymbolElement(el)) own.fill(1, from, to);
      const all: Ink[] = [];
      const ink = (ring: Point[]): number => all.push({ box: extentOfRing(ring), ring });
      for (let i = 0; i < nodes.length; i++) {
        const n = nodes[i]!;
        if (own[i] || underLabels(n) || n.layerName === PROPERTY_LAYER) continue;
        if (n.prim.t === "text") ink(textBox(n.prim).rect);
        else shapesOf(n.prim).forEach(ink);
      }
      for (const el of ir.elements) {
        if (el.kind !== "door") continue;
        // The tangent leaves on a curve, as every annotation pass reads them (`tangentDoorLeaves`,
        // Ruling B of #1019; card ARC1c), so no thickness figure moves with card ARC1b.
        for (const leaf of tangentDoorLeaves(el as RDoor)) ink(sectorOf(leaf));
      }
      for (const b of wallBands(drawnView(ir), 0)) ink(rectRing(b));
      let vertices = 0;
      for (const ink of all) vertices += ink.ring.length;
      if (!spend(all.length + vertices)) break;
      inks = new GridIndex<Ink>(meanExtent(all.map((ink) => bboxOf(ink.box))));
      for (const ink of all) inks.insert(ink.box, ink);
      rooms = ir.elements.filter((el): el is RRoom => el.kind === "room").map(roomBox);
      openings = facadeOpenings(ir);
      let segments = 0;
      for (const w of drawnView(ir).walls) segments += Math.max(0, w.points.length - 1) + (w.closed ? 1 : 0);
      stationCost = segments + openings.length + ir.elements.length;
    }
    const grid = inks;

    /** Is the figure at `c` clear of everything drawn and of every other figure? `null` once the count is spent. */
    const clearAt = (c: TextBox): boolean | null => {
      const under = grid.queryBox(c.box);
      if (!spend(under.length)) return null;
      for (const ink of under) {
        if (!boxesMeet(c.box, ink.box)) continue;
        if (!spend(ink.ring.length)) return null;
        if (over(c, ink.ring, ink.box)) return false;
      }
      for (let j = 0; j < figBoxes.length; j++) {
        const o = figBoxes[j];
        if (j === k || !o) continue;
        if (!spend(1)) return null;
        if (over(c, o.rect, o.box)) return false;
      }
      // A label's leader (card AL3b): a line, so no ink above holds it.
      for (const l of leaders) {
        if (!spend(c.rect.length)) return null;
        if (segmentEntersRing(l.a, l.b, c.rect)) return false;
      }
      return true;
    };

    const rep = f.fig.rep;
    if (!spend(stationCost)) break;
    const second = nextLongestRun(ir, rep.seg);
    const runs = second ? [rep, second] : [rep];
    const sides = runs.map((r) => thicknessSide(r.a, r.b, r.n, r.t, rooms, f.fig.chained));
    const tries = [
      ...runs.map((r, i) => ({ r, plus: sides[i]!, picked: true })),
      ...runs.map((r, i) => ({ r, plus: !sides[i]!, picked: false })),
    ];
    let moved: RDim | undefined;
    let stopped = false;
    for (const { r, plus, picked } of tries) {
      const side = plus ? r.n : mul(r.n, -1);
      // What stands beside the run, within the number's reach either side of it.
      const region: Box = {
        minX: Math.min(r.a.x, r.b.x) - f.fig.reach,
        maxX: Math.max(r.a.x, r.b.x) + f.fig.reach,
        minY: Math.min(r.a.y, r.b.y) - f.fig.reach,
        maxY: Math.max(r.a.y, r.b.y) + f.fig.reach,
      };
      const beside = grid.queryBox(region);
      if (!spend(stationCost + beside.length + figBoxes.length + rooms.length)) {
        stopped = true;
        break;
      }
      const boxes: Box[] = beside.map((ink) => ink.box);
      for (let j = 0; j < figBoxes.length; j++) if (j !== k && figBoxes[j]) boxes.push(figBoxes[j]!.box);
      const station = thicknessStation(r, ir, f.fig.reach, sizes.dimFont, side, openings, registry, boxes);
      if (station === null) continue;
      // The other side only where it has floor, probed as `thicknessSide` probes it.
      if (!picked && !rooms.some((room) => pointInRoomBox(translated(station, side, r.t * 1.5), room))) continue;
      const cand = figureAt(r, station, plus, f.fig.text);
      const clear = clearAt(boxOfFigure(cand));
      if (clear === null) {
        stopped = true;
        break;
      }
      if (!clear) continue;
      moved = cand;
      break;
    }
    // Past the count: this figure and every one after it keep the stations they were drawn at.
    if (stopped) break;
    changed = true;
    if (moved) {
      out[k] = moved;
      figBoxes[k] = boxOfFigure(moved);
    } else {
      out[k] = null;
      figBoxes[k] = null;
      unplaced.push({ thickness: rep.t, run: rep.seg, second: second !== undefined, labelRooms: met });
    }
  }
  return result();
}

/** A box as the label passes' `BBox` (corner and size), for their grid sizing. */
const bboxOf = (b: Box): BBox => ({ x: b.minX, y: b.minY, w: b.maxX - b.minX, h: b.maxY - b.minY });

/** The extent of a ring. */
function extentOfRing(ring: readonly Point[]): Box {
  const b = emptyBox();
  for (const p of ring) grow(b, p);
  return b;
}

/**
 * The next-longest straight, axis-aligned run of `rep`'s thickness after `rep` itself (card AL5),
 * on the same terms {@link synthWallDims} picks `rep` by: max length, then source order. `undefined`
 * when the thickness has no other such run.
 */
function nextLongestRun(ir: ResolvedPlan, rep: WallSegment): ThicknessRun | undefined {
  let best: ThicknessRun | undefined;
  for (const w of dimensionedWalls(ir)) {
    for (const s of segmentsOfWall(w)) {
      if (s.arc || s.thickness !== rep.thickness) continue;
      if (s.wallId === rep.wallId && s.index === rep.index) continue;
      const d = sub(s.b, s.a);
      if (d.x !== 0 && d.y !== 0) continue;
      const len = Math.hypot(d.x, d.y);
      if (len <= 0 || (best && best.len >= len)) continue;
      best = { a: s.a, b: s.b, n: normal(unit(d)), t: s.thickness, len, seg: s };
    }
  }
  return best;
}

/** Shared empty map for the non-annotate path — no allocation on the default compile. */
const EMPTY_LABELS: ReadonlyMap<string, string> = new Map();

/** Room id → its authored label, for the rooms that have one. Annotate mode only. */
function roomLabelIndex(ir: ResolvedPlan): ReadonlyMap<string, string> {
  const m = new Map<string, string>();
  for (const el of ir.elements) {
    if (el.kind !== "room") continue;
    const label = (el as RRoom).label;
    if (label !== undefined && label !== "") m.set(el.id, label);
  }
  return m;
}

/**
 * The element's human NAME for {@link SceneNode.elementLabel} — what a consumer should
 * call this thing when it cannot show the drawing.
 *
 * The authored `label` always wins, because it is the exact string the drawing itself
 * prints. Furniture and ground surfaces fall back to their `category` / `surface`: an
 * uncatalogued `furniture hammock …` draws no text at all (iron law — a catalogued
 * fixture symbol ignores its `label`), so the catalogue word is the only name the
 * compiler knows, and it is a truer answer than none. `data-arch-label` carries it
 * **verbatim**, the snake_case of the catalogue included, because that attribute answers
 * "what does the plan call this" and the catalogue spelling IS the answer.
 *
 * `derived` records which of the two it was, and exists for exactly one reader: the
 * composed `aria-label`, which is a SENTENCE read aloud and so capitalises a catalogue
 * word ("Furniture Bed") while leaving an authored one exactly as the author cased it. A
 * consumer that wants the raw word still has `data-arch-label`.
 *
 * A door, window or cased opening is named NOTHING. The language gives them no label,
 * so this returns `undefined` and the attribute is simply absent rather than invented.
 */
function elementLabelOf(el: ResolvedPlan["elements"][number]): { label: string; derived: boolean } | undefined {
  const authored = (el as { label?: unknown }).label;
  if (typeof authored === "string" && authored !== "") return { label: authored, derived: false };
  // Which field names an unlabelled element is a per-kind row of `KIND_FACETS.label`.
  const field = labelField(el.kind);
  switch (field) {
    case "category":
      return { label: (el as RFurniture).category, derived: true };
    case "surface":
      return { label: (el as ROutdoor).surface, derived: true };
    case null:
      return undefined;
    default: {
      const unhandled: never = field;
      return unhandled;
    }
  }
}

/**
 * The plan's theme cascade below per-element `style` (`preStyle`) and the page theme with
 * `CompileOptions.theme` on top (`theme`, sanitized once). One function, so the drawing and
 * the pipeline's check of a `lineWeight` passed through the API read the same pen.
 */
export function planTheme(ir: ResolvedPlan, opts: CompileOptions, runtime: Runtime): { preStyle: Theme; theme: Theme } {
  const base = themeBaseLookup(ir.themeBase, runtime);
  const themeFromLayer = ir.themeFrom ? derivePoche(ir.themeFrom) : undefined;
  const preStyle = mergeTheme(DEFAULT_THEME, base, themeFromLayer, ir.theme);
  const theme = sanitizeTheme(mergeTheme(preStyle, opts.theme));
  return { preStyle, theme };
}

/**
 * `toScene` (`src/scene-plain.ts`), counting the drawing's geometric work into `work` when given (the joinery's
 * split candidates and the label places scored, `src/compile-work.ts`). An out-parameter only:
 * the Scene is the same with or without it. Read by `compileWork()` (`src/pipeline.ts`).
 *
 * @internal Not part of the package surface (`src/index.ts` does not export it).
 */
export function drawScene(
  plan: ResolvedPlan,
  opts: CompileOptions,
  runtime: Runtime,
  work: CompileWork | undefined,
  sheetTableNodes: typeof import("./sheet-table-nodes.js").sheetTableNodes,
  /** How this storey is reached, for the circulation overlay alone (`compile()` reads it off the
   *  whole building when that overlay is asked for; M.4). Nothing else reads it. */
  arrivals: StoreyArrivals | undefined = undefined,
  /** An accessible page's `<desc>` on a plan of two or more storeys, which reads the whole
   *  building (`levelCaptions`, RM9.2); absent, the storey's own caption. */
  caption?: string,
  /** What draws the circulation overlay; without it `overlays: ["circulation"]` draws nothing. */
  walks?: CirculationWalks,
  /** What writes an accessible drawing's caption (`src/describe/caption.ts`), handed in by whoever
   *  compiles with `accessible`; absent, the drawing has none and no `dims auto` figure is named. */
  captions?: Captions,
  /** Whether the walls' joins are kept for a DXF of this Scene (`src/geometry/joinery-keep.ts`), as
   *  `compile()` asks; `lint()`'s own drawing is never exported. */
  keepJoins = false,
): Scene {
  // The storey as drawn (B3a): every wall, a `status demolish` one included, which is lowered in
  // a call of its own and drawn dashed (B3b). What the sheet MEASURES (the room schedule's net
  // area, the circulation overlay) reads `plan`, the plan after the demolition, as describe() does.
  const ir = drawnView(plan);
  const registry = runtime.registry;

  // Theme cascade (later wins): default → named base → plan `theme{}` overrides →
  // opt-in `theme from` poché → [per-element `style`] → CompileOptions.theme. The
  // `theme from` layer only exists when written, so existing plans are unaffected.
  // `preStyle` holds everything below `style`/`opts.theme`; sanitize is applied
  // exactly once per produced theme (no double-escaping), and `opts.theme` is the
  // last layer in BOTH paths so it always wins — even over a per-element style.
  const { preStyle, theme } = planTheme(ir, opts, runtime);
  const wording = sheetText(ir.sheetText?.entries);

  // Per-element styled themes (`style <kind> { … }`), each sanitized once. Absent
  // styles → every element reuses `theme` (identity) → byte-identical output.
  const styledByKind = new Map<string, Theme>();
  if (ir.styles) {
    for (const kind of Object.keys(ir.styles)) {
      styledByKind.set(kind, sanitizeTheme(mergeTheme(preStyle, ir.styles[kind], opts.theme)));
    }
  }

  const lw = theme.lineWeight;

  // The lot line this page draws (`drawnLotLine`, card SR7.2): read off `plan`, the resolved
  // storey itself, which is what the decision is recorded against (`ir` may be its drawn view).
  const lotLine = drawnLotLine(plan);
  const b = planBounds(ir, lotLine, registry);
  const drawW = b.maxX - b.minX;
  const drawH = b.maxY - b.minY;

  // Two RenderSizes constructors, one struct (so nothing below branches):
  //
  //  • No `paper` — the historical path. Every size is a fraction of the drawing's own
  //    reference dimension. Self-similar, and BYTE-IDENTICAL to every release before
  //    the sheet layer: this arithmetic must never change.
  //  • With `paper` — `sizesFromPaper` (src/sheet.ts): every size a fixed number of
  //    millimetres ON THE SHEET × the scale denominator, so a 100 m building gets the
  //    same 3.5 mm room label a 7 m one does. `refDim` becomes 100 mm of sheet × the
  //    denominator, which makes the `refDim * <fraction>` chrome/tick formulas
  //    downstream read as plain drafting millimetres with no second code path.
  //    (Both constructors are `renderSizes` in src/sheet.ts, which the resolver also reads to
  //    hold the drawn hatch tile and pen to the modelling range.)
  const sizes: RenderSizes = renderSizes(ir.sheet, drawW, drawH, lw);
  const refDim = sizes.refDim;

  // Collect non-wall elements (source order, underlays first among the furniture — see
  // `renderOrder`), then lower walls — the canonical op
  // order, so layer-bucketing in a backend reproduces the canonical draw order.
  // Each kind gets its styled theme when `style <kind>` applies, else the base ctx.
  // Will the wall lowering below actually void the wall solid at every opening? ALWAYS:
  // `lowerWallSet` cuts every opening on every host — straight, angled and curved alike —
  // so the floor runs continuously through each passage and only the capped jambs are
  // drawn. `RenderCtx.openingsVoided` stays, and stays true, because the interface is
  // append-only and a hand-built `RenderCtx` must keep its safe opaque default.
  // A near probe can lie between the chords and the true curved floor.
  // A `void` (a stair well, a double-height space) counts too: it has no floor on THIS
  // storey, but it is inside the building, so a window onto one does not look outside.
  const floorBoxes = ir.elements
    .filter((el): el is RRoom | RVoid => el.kind === "room" || el.kind === "void")
    .map(roomBox);
  const floorAt = (p: Point, exact = false): boolean => floorBoxes.some((r) => onFace(p, r, exact));
  const drawnRooms = ir.elements.filter((e): e is RRoom => e.kind === "room");
  // Scheduled stamps reuse the table figures. Only additional stamp work uses the building-wide total.
  const rooms = plan.elements.filter((e): e is RRoom => e.kind === "room");
  const areas = plan.schedule ? withNetAreaBudget(() => measureRoomAreas(rooms, plan.walls)) : undefined;
  const stampAreas = areas ? undefined : storeyStampAreas(plan)();
  const netMm2 = (room: RRoom | undefined) => room && (areas ? areas.get(room) : stampAreas?.get(room.id));
  let stampNeedsNote = false;
  const roomsById = new Map(rooms.map((r) => [r.id, r]));
  const curvedCovers = new Map<string, SceneNode>();
  const baseCtx: RenderCtx & StampContext = {
    netMm2,
    theme,
    sizes,
    bounds: b,
    fmt: wording.mm,
    openingsVoided: true,
    floorAt,
    netAreaOf(id) {
      const mm2 = netMm2(roomsById.get(id));
      return mm2 === undefined ? undefined : mm2 / 1_000_000;
    },
    areaSuffixOf(id) {
      const room = roomsById.get(id);
      const mm2 = netMm2(room);
      stampNeedsNote ||= !room || stampNeedsBasis(room, mm2);
      if (!room || mm2 === undefined) return "*";
      // The explicit schedule names a deduction when its two displayed cells differ.
      const named = ir.scheduleNet && roundArea(mm2) !== roundArea(roomAreaMm2(room));
      return named ? ` ${wording.word("net")}` : "";
    },
    ...(wording !== PLAIN_SHEET_TEXT ? { text: wording } : {}),
    ...(ir._zoneFills ? { groundFillOf: (zone: string) => ir._zoneFills!.tints.get(zone) } : {}),
  };
  const ctxFor = (kind: string): RenderCtx => {
    const st = styledByKind.get(kind);
    return st ? { ...baseCtx, theme: st } : baseCtx;
  };
  const nodes: SceneNode[] = [];
  const outdoorEls = ir.elements.filter((e): e is ROutdoor => e.kind === "outdoor");
  // Which nodes each LABELLED AREA contributed, so the label post-pass at the end can
  // find its text without matching coordinates back to elements (two areas can share an
  // anchor). Rooms and `outdoor` surfaces: a terrace's name and area are
  // drawn exactly like a room's and want the same treatment, and the pass is written
  // against a ring + an anchor rather than against either element type.
  const labelGroups: LabelGroup[] = [];
  const drawnElements: ElementNodes[] = [];
  // The `dims auto` chains, kept apart: `drawnElements` is what the label fit reads, and a chain is
  // no element of the plan. Read only by `attachSceneParts`.
  const autoDims: ElementNodes[] = [];
  // Annotate-only lookups, built once. `roomLabels` answers "which room is this piece of
  // furniture in, and what is that room called" without a second scan per element;
  // `primaried` enforces the ONE-primary-per-id law across the whole scene rather than
  // per render group, so two groups that somehow share an id still yield one primary.
  const roomLabels = opts.annotate ? roomLabelIndex(ir) : EMPTY_LABELS;
  const primaried = new Set<string>();
  /** How many unnamed rooms have been seen, so the next one can be told from them. */
  let unnamedRooms = 0;
  for (const item of renderOrder(ir.elements)) {
    const el = item.kind === "dim" ? curveOnSheet(item, wording) : item;
    if (el.kind === "wall") continue;
    const def = registry.byKind.get(el.kind);
    if (!def) continue;
    const groupStart = nodes.length;
    // Only when `annotate` is requested (ADR 0007): carry the element's source
    // span onto every primitive it renders, so the SVG pass can map a drawn
    // element back to its source. Off by default → the Scene IR is byte-identical
    // to before. Purely metadata — never read by geometry/describe/lint. Walls are
    // unioned across statements, so their per-node span is ambiguous → left unset.
    const rendered = def.render(el, ctxFor(el.kind));
    if (isUnderlayPiece(el)) for (const n of rendered) underlaid.add(n.prim);
    if (opts.annotate) {
      const span = (el as { span?: SceneNode["span"] }).span;
      const named = elementLabelOf(el);
      const label = named?.label;
      // A room the plan never named gets a POSITION instead, so several of them are still
      // told apart by ear ("Room 1", "Room 2"). Dense and in element order, which is the
      // order the floor polygons reach the document. It is deliberately NOT written to
      // `data-arch-label`: that attribute is what the PLAN calls the element, and the plan
      // calls this one nothing — the ordinal is a naming device for the accessibility
      // tree, and `aria-label` is where naming devices belong.
      const ordinal = el.kind === "room" && label === undefined ? ++unnamedRooms : undefined;
      // The owning room's NAME, not its id — and only for furniture, which is the one
      // element a reader cannot place from its own name ("Bed" — which bed?).
      const roomLabel = el.kind === "furniture" ? roomLabels.get((el as RFurniture).room ?? "") : undefined;
      // The ONE interactive shape: the first primitive that is not TEXT. A room's floor
      // polygon comes first in its own render, a fixture's symbol outline likewise — and
      // a drawn name must never be the focusable node, because a label DESCRIBES a
      // control rather than being one.
      const primary = primaried.has(el.id) ? -1 : rendered.findIndex((n) => n.prim.t !== "text");
      if (primary >= 0) primaried.add(el.id);
      pushAll(
        nodes,
        rendered.map((n, i) => ({
          ...n,
          elementId: el.id,
          elementKind: el.kind,
          span: n.span !== undefined ? n.span : span,
          ...(label !== undefined ? { elementLabel: label } : {}),
          ...(named?.derived ? { elementLabelDerived: true as const } : {}),
          ...(ordinal !== undefined ? { elementOrdinal: ordinal } : {}),
          ...(roomLabel !== undefined ? { elementRoomLabel: roomLabel } : {}),
          ...(i === primary ? { elementPrimary: true as const } : {}),
        })),
      );
    } else {
      pushAll(nodes, rendered);
    }
    const cover = nodes[groupStart];
    if ((el.kind === "door" || el.kind === "opening") && el.jambs === "parallel" && cover?.prim.t === "path")
      curvedCovers.set(el.id, cover);
    drawnElements.push({ el, from: groupStart, to: nodes.length });
    // Pushed in ELEMENT order, so a plan with no ground produces exactly the group list
    // (and therefore the bytes) it would with no ground support at all.
    if (el.kind === "room") {
      const r = el as RRoom;
      labelGroups.push({
        ring: roomRing(r),
        anchor: roomLabelAnchor(r),
        fixed: r.labelAt !== undefined,
        wrap: true,
        from: groupStart,
        to: nodes.length,
      });
    } else if (el.kind === "outdoor" && (el as ROutdoor).label !== undefined) {
      // Only a LABELLED surface: an unlabelled one draws no text, so it has nothing to
      // relocate and an empty group would only cost a scan. `outdoor` has no
      // `label … at (x,y)` clause, so it is never `fixed`. The lines it draws of its own, its
      // outline's edges and its railings, are read by the relocation as its label's (card SR7.74k).
      const o = el as ROutdoor;
      const edges = edgeLines(nodes, groupStart, nodes.length, work);
      labelGroups.push({
        ring: outdoorRing(o),
        anchor: outdoorLabelAnchor(o),
        fixed: false,
        offChains: true,
        ...(edges ? { edges } : {}),
        from: groupStart,
        to: nodes.length,
      });
    }
  }
  // Card ARC-W1: an opening on a curved wall is DRAWN on the curve, while every annotation pass
  // below (the opening tags, the label wrap, relocation and fit, the thickness figures'
  // re-station, the chrome layout and the north arrow) reads the drawing it was built on: the
  // tangent drawing and the door leaves swung along the tangent (`ElementDef.annotationFootprint`,
  // `tangentDoorLeaves`; frozen until card ARC1c, though the model hangs a leaf on the cut). Swapped in
  // here, node for node, and the drawing put back once those passes are done.
  const drawnBack = swapInFootprints(nodes, drawnElements, registry, ctxFor);
  // TWO hatch lists, deliberately.
  //
  // `wallHatches` is what the wall lowering groups and orders its fills by, and it must
  // stay exactly `hatchesUsed(walls)` — feeding it ground materials no wall uses would
  // add empty groups to a pass whose node order is pinned by every visual golden.
  //
  // `hatches` is what the SCENE carries: the list the SVG backend emits one `<pattern>`
  // per, and the list the legend draws one row per. Ground materials must be in it, or
  // every ground fill is a DANGLING `url(#…)` — the reference present, the pattern never
  // emitted, the surface invisible in every viewer. That is the specific trap this
  // feature was warned about, and it is why the two lists are separate rather than one.
  //
  // A remodel (B3b) lowers its walls in TWO calls: the `status demolish` walls on their own,
  // with no hatches, as one dashed outline, then the standing walls exactly as the plan after the
  // demolition has them (`plan.walls`: their joints, faces and poché are the finished building's,
  // and a door the analysis re-hosted from a demolished wall onto a standing one is cut through
  // that one too). Both lists keep source order. Only the standing walls' materials enter either
  // hatch list: a demolished wall draws no poché. A plan with no demolished wall makes the one
  // call it always made.
  //
  // The dashed outline goes on the `wallFill` pass, ahead of the standing walls' poché: where a
  // demolished partition ran into a standing wall, its outline lies inside that wall's band, and
  // the poché painted over it is what stops the dashes at the standing wall's face. No pass is
  // added or reordered (D4); the node is simply drawn beneath the fabric that stays.
  //
  // A `status new` wall is lowered with the standing walls, in the same call and in source order,
  // but its fill is the solid wall pen rather than its material's hatch (card SR7.32,
  // `lowerWallSet`): so only the OTHER standing walls' materials enter either hatch list, and the
  // legend adds a `new` row. Who owns a junction of a new and an existing wall is read off their
  // geometry (`remodelJoints`): the wall that runs through a square T, and each wall its own length
  // at an in-line joint. A plan with no new wall has the same lists it always had.
  const standing = ir.drawn ? plan.walls : ir.walls;
  const demolished = ir.drawn ? ir.walls.filter((w) => w.status === "demolish") : [];
  const hatched = hatchedWalls(standing);
  const fresh = hatched.length < standing.length;
  const wallHatches = hatchesUsed(hatched);
  // `style wall { fill | hatch }` draws the walls' patterns in the walls' styled poché ink. A wall
  // pattern's id is never a ground's or a floor's (a floor of a wall material is `bare`, its own
  // id), so only the walls and their legend swatches move. A `style wall` that sets neither keeps
  // the drawing's poché ink, so no ink is attached and the scene and its bytes are unchanged.
  const wallTheme = styledByKind.get("wall");
  const wallInk =
    wallTheme && (wallTheme.pocheBase !== theme.pocheBase || wallTheme.pocheHatch !== theme.pocheHatch)
      ? { base: wallTheme.pocheBase, line: wallTheme.pocheHatch }
      : undefined;
  const ground = groundMaterialsUsed(outdoorEls);
  const floors = floorMaterialsUsed(drawnRooms);
  const hatches = hatchesUsed(hatched, ground, floors, wallInk);
  // `floor boards` fields: their patterns are laid in plan mm, apart from `hatches`.
  const boardFields = boardsFieldsUsed(drawnRooms);
  // A demolished `load_bearing` wall's band (RM9.63) is its core alone, drawn before every wall: under
  // the standing walls' fills, so it never reads as a mark on a wall that stands on the same line.
  // Ahead of the dashed outline and on a layer of its own because the SVG groups a pass by layer in
  // order of first appearance: after the outline it would be one group painted over all the walls.
  const demolishedBand = coreBandNodes(demolished, ctxFor("wall"), work, true);
  pushAll(nodes, demolishedBand);
  // Both calls' joins, for an export (`Scene.walls`).
  const keptJoins: KeptJoin[] | undefined = keepJoins ? [] : undefined;
  for (const pushed of lowerWallSet(demolished, [], ctxFor("wall"), "dashed", work, keptJoins)) {
    nodes.push({ ...pushed, layer: "wallFill" });
  }
  pushAll(nodes, lowerWallSet(standing, wallHatches, ctxFor("wall"), undefined, work, keptJoins, curvedCovers));
  // A `retaining` wall's soil band (BW15.5), every marked wall in source order but a demolished one,
  // which holds no soil (RM-D210). Its pattern is in the scene's list, so the SVG defines it, but not
  // in the legend's: the band has no legend row (RM-D205).
  const retaining = ir.walls.filter((w) => w.retaining !== undefined && w.status !== "demolish");
  for (const w of retaining) pushAll(nodes, soilBandNodes(w, ctxFor("wall"), work));
  // The `load_bearing` walls' core band (RM9.63) over every standing wall's fill and face: an
  // annotation's mark, which no measurement reads. The same walls and cuts as the faces above. A
  // plan with none pushes nothing.
  const coreBands = [...demolishedBand, ...coreBandNodes(standing, ctxFor("wall"), work)];
  pushAll(nodes, coreBands.slice(demolishedBand.length));
  const sceneHatches = retaining.length > 0 ? hatchesUsed(hatched, [...ground, "soil"], floors, wallInk) : hatches;

  // Opt-in sheet tables (`schedule rooms` / `legend`) — derived closed-form from the plan
  // (see `sheet-tables.ts`). Computed before chrome layout because the table heights are
  // what grow the bottom margin; a plan that opts into neither passes null and every
  // margin below reduces to the previous arithmetic, so its bytes are unchanged.
  // `drawingOnly` (CompileOptions): the drawing without its sheet furniture. The title block, the
  // storey stamp, the tables and notes and the paper page are all left out, so the page is the
  // content box a plan without `paper` gets; absent, every expression below is what it was.
  const furnished = opts.drawingOnly !== true;
  const areaNote = furnished && stampNeedsNote;
  // The `demolished` and `new` swatches are walls as drawn: in a `style wall { stroke }` pen, in
  // that pen (`ctxFor("wall")`). With no such style no entry carries a pen, so its bytes are unchanged.
  const wallPen = styledByKind.get("wall")?.wallStroke;
  // A plain `legend` lists what the drawing needs explained and no fixture symbol; `legend all`
  // lists the fixtures too (SR7.34). `drawnLegend` drops a plain legend with nothing to list.
  const legendAll = ir.legendAll === true;
  const legendData =
    furnished && ir.legend
      ? drawnLegend(
          legendEntries(
            hatches,
            ir.elements.filter((e): e is RFurniture => e.kind === "furniture"),
            demolished.length > 0,
            ir.elements,
            wording,
            fresh,
            legendAll,
            boardsLegendFields(drawnRooms),
            coreBands.length > 0,
            ir._zoneFills?.rows,
          ).map((e) =>
            (e.kind === "demolished" || e.kind === "new" || e.kind === "load_bearing") &&
            wallPen !== undefined &&
            wallPen !== theme.wallStroke
              ? { ...e, pen: wallPen }
              : e,
          ),
          legendAll,
        )
      : null;

  const chromeOf = (drawn: readonly SceneNode[]) =>
    layoutChrome({
      bounds: b,
      refDim,
      baseMargin: sizes.margin,
      areaNote,
      nodes: drawn,
      title: furnished ? ir.title : undefined,
      scale: furnished ? ir.scale : undefined,
      hasPaper: !!ir.sheet,
      schedule: furnished && areas ? roomScheduleFromAreas(rooms, ir.zones, areas, plan._roomUnions) : null,
      legend: legendData,
      ...(furnished && ir.openingSchedule ? { openings: openingRows(ir.elements, wording) } : {}),
      ...(furnished && ir.outdoorSchedule ? { outdoor: outdoorSchedule(ir.elements, ir.zones) } : {}),
      ...(furnished && ir.fixtureTable ? { fixtures: ir.fixtureTable } : {}),
      ...(furnished && ir.notes ? { notes: ir.notes } : {}),
      ...(wording !== PLAIN_SHEET_TEXT ? { text: wording } : {}),
      ...(ir.hide ? { hide: ir.hide } : {}),
      // Multi-storey: stamp the page with its storey, so a drawing SET is readable (a plan
      // with no `level` block passes nothing and its chrome is byte-identical).
      ...(furnished && ir.level !== undefined
        ? { level: { level: ir.level, ...(ir.levelName !== undefined ? { name: ir.levelName } : {}) } }
        : {}),
    });

  /** The laid-out content under these page margins. */
  const contentOf = (m: PageMargins) => ({
    x: b.minX - m.left,
    y: b.minY - m.top,
    w: drawW + m.left + m.right,
    h: drawH + m.top + m.bottom,
  });
  /** The paper, in plan mm; none without a sheet. */
  const paper = furnished &&
    ir.sheet && { w: ir.sheet.widthMm * ir.sheet.denom, h: ir.sheet.heightMm * ir.sheet.denom };

  // Positioning axes (定位轴线) — the author-declared datum grid. Drawn AFTER the dims
  // so the bubbles can be placed outside whatever dimension chains exist on each side
  // (measured on the `dims` pass alone — the axis nodes we are about to add must not
  // push themselves further out). `layoutChrome` below then sees both bands, so the page
  // grows to contain the bubbles. No `axes` block → nothing emitted, output unchanged.
  const drawAxes = (to: SceneNode[]): void => {
    if (ir.axes) pushAll(to, axesNodes(ir.axes, b, sizes, theme, dimReach(b, to, ["dims"])));
  };

  // `dims auto …` — synthesize dimension strings (presentation only; never touches
  // the IR, bounds, describe() or lint()). Every chain sits OUTSIDE the building,
  // stepping outward from the wall faces; the page margins grow to contain them
  // through `dimReach` below.
  // How each wall-thickness figure was placed, for card AL5's re-station after the label passes.
  let thicknessLaid: ThicknessFigure[] = [];
  // The chains as drawn, which an `outdoor` surface's label keeps off (card SR7.74b). Only the
  // thickness figures are re-stationed after the labels, and they are no chain, so these are the
  // chains `W_ANNOTATION_OVERLAP` reads.
  let chains: ReturnType<typeof chainLines>;
  const dimDef = registry.byKind.get("dim");
  // Draws the wall-thickness figures again, one entry of `dims` for each and `null` for one left out.
  // They are the last dimensions drawn, so their nodes are one run at the end of `autoDims`.
  const redrawFigures = (dims: readonly (RDim | null)[]): void => {
    const first = autoDims.length - dims.length;
    const { from } = autoDims[first]!;
    const to = autoDims[autoDims.length - 1]!.to;
    const redrawn: SceneNode[] = [];
    const entries: ElementNodes[] = [];
    for (const dm of dims) {
      if (!dm) continue;
      const at = from + redrawn.length;
      for (const pushed of dimDef!.render(dm, ctxFor("dim"))) redrawn.push(pushed);
      entries.push({ el: dm, from: at, to: from + redrawn.length });
    }
    spliceAll(nodes, from, to - from, redrawn);
    spliceAll(autoDims, first, dims.length, entries);
  };
  if (ir.autoDims && dimDef) {
    const dimCtx = ctxFor("dim");
    const laid = synthDims(plan, sizes, runtime.registry, true);
    thicknessLaid = laid.thickness;
    chains = chainLines(laid.dims, sizes, work);
    for (const dm of laid.dims) {
      const from = nodes.length;
      // A shared curve already has its nodes and CAD part in drawnElements. Its empty
      // range keeps the surviving line in place for overlap lint without drawing twice.
      if (!dm._curve) pushAll(nodes, dimDef.render(dm, dimCtx));
      autoDims.push({ el: dm, from, to: nodes.length });
    }
    // The figures outside every room, `null` for one whose number is on a room's floor: those give
    // way to the line of words, when it has a place (card RM9.621).
    const boxes = thicknessLaid.length > 0 ? rooms.map(roomBox) : [];
    const outside = laid.dims.slice(laid.dims.length - thicknessLaid.length).map((dm) => {
      const { at } = dimTextPrim(dm, sizes, wording.mm);
      return boxes.some((r) => pointInRoomBox(at, r)) ? null : dm;
    });
    if (outside.includes(null)) {
      const line = thicknessBand(plan, sizes, b, dimCtx.theme.dim, (more, box, own) => {
        const drawn = [...nodes, more];
        drawAxes(drawn);
        // Nothing drawn may touch it but a floor's own fill, which the chains cross too: no axis line
        // or bubble, where the words leave them, and no edge of the lot.
        if (drawn.some((n) => n !== more && inkMeets(n, box)) || (lotLine && ringMeets(lotLine, box))) return false;
        // A page that would outgrow its paper with the line below the chains does not get it there.
        if (own || !paper) return true;
        const page = contentOf(chromeOf(drawn).margin);
        return page.w <= paper.w && page.h <= paper.h;
      });
      if (line) {
        redrawFigures(outside);
        thicknessLaid = thicknessLaid.filter((_, i) => outside[i]);
        nodes.push(line);
      }
    }
  }
  drawAxes(nodes);

  // The lot line, after the axes so the two datum conventions read in a stable order, and
  // before the label pass. The label passes do NOT skip `C-PROP`: `underLabels`
  // (`label-placement.ts`) leaves it in, so `relocateLabels` and `fitLabels` read the lot
  // line's box as an obstacle over every label on the page. Nothing is emitted for a plan with
  // no `boundary`, so every existing drawing is byte-identical; on a multi-storey plan only the
  // pages `drawnLotLine` names draw it (the storeys with ground, else the lowest).
  if (lotLine) pushAll(nodes, siteBoundaryNodes(lotLine, theme, sizes));

  // `schedule openings` — a tag beside every door and window (`opening-schedule.ts`), placed
  // from each opening's own wall. Before the label pass, so a room name moves off a tag
  // rather than sitting on it — except a name pinned with `label … at`, which never moves,
  // so the tags keep off it instead. Nothing is emitted without the opt-in.
  if (ir.openingSchedule)
    pushAll(
      nodes,
      openingTagNodes(
        ir.elements,
        theme,
        sizes,
        nodes,
        (e) => yieldedWalls(runtime.registry.byKind.get(e.kind), e),
        pinnedLabelNodes(nodes, labelGroups),
        ir.openingScheduleSizes ? wording : undefined,
        ir.sheet && ir.openingScheduleSizes ? (openingTagsOf(plan) ?? { bounds: b }) : undefined,
      ),
    );

  // Obstacle-aware area labels (`src/label-placement.ts`). It has to run HERE — after the
  // walls are lowered and after `dims auto` has emitted its numbers — because a dimension
  // value is not an element and no element could ever see one. Purely a translation of
  // already-emitted `labels` text: it adds no node, removes none, and only moves a label
  // whose box is genuinely buried, so a plan whose labels are already clear keeps its
  // exact previous bytes. It runs before the sheet tables and the opt-in overlays, so
  // neither can influence where a label lands.
  //
  // First, a room name too wide for its room on one line is wrapped onto several, when a
  // wrapped form fits (`wrapLabels`) — so the relocation below moves, and steers every later
  // label around, the block as it is actually drawn. A name that fits is not touched.
  //
  // Then a room's label the two could not clear shrinks (`fitLabels`), which changes the
  // lettering of that label alone, so it is measured after every other label has landed. It
  // reads the storey after the demolition, as `W_ANNOTATION_OVERLAP` does.
  wrapLabels(nodes, labelGroups, ir, sizes);
  relocateLabels(nodes, labelGroups, ir, sizes, work, chains);
  // A label the fit could not clear may leave its floor, with a leader (card AL3b), on a count of
  // its own; what it led is kept beside the Scene for the rule.
  const leaders: DrawnLeader[] = [];
  const fitSpent = fitLabels(nodes, labelGroups, drawnElements, plan, sizes, leaders, work);

  // A wall-thickness figure `dims auto` wrote over a room's name or area figure, as the labels
  // finally stand, moves to a place clear of everything drawn so far, or is not drawn (card AL5,
  // `restationThickness`), on what is left of the label passes' count. Only when one moved or was
  // left out are the thickness figures' nodes drawn again (`redrawFigures`), so every other plan keeps
  // its bytes. What it decided is kept beside the Scene (`drawnAutoDims`) for the lint.
  let unplacedThickness: UnplacedThickness[] = [];
  const firstFigure = autoDims.length - thicknessLaid.length;
  if (thicknessLaid.length > 0) {
    const figures = thicknessLaid.map((fig, i): DrawnFigure => {
      const e = autoDims[firstFigure + i]!;
      return { fig, dm: e.el as RDim, from: e.from, to: e.to };
    });
    const placed = restationThickness(
      plan,
      sizes,
      runtime.registry,
      nodes,
      drawnElements,
      figures,
      fitWork(plan) - fitSpent,
      leaders,
    );
    if (placed.changed) {
      redrawFigures(placed.dims);
      unplacedThickness = placed.unplaced;
    }
  }

  // A shown route's label moves off the walls and the labels as they finally stand (RM9.114), last,
  // so nothing above reads where it went; a plan with no labelled route shown is untouched.
  placeRouteLabels(nodes, drawnElements, ir, sizes, b);

  // Page chrome (scale bar + title block) sits below the dimension band; the page
  // margins grow per-side so neither the chrome nor any dimension clips (shared with
  // the SVG/PDF backends via the one layoutChrome source).
  let chrome = chromeOf(nodes);
  let m = chrome.margin;

  // The page. Without a sheet it is the content box (drawing + grown margins) — the
  // historical page, byte-for-byte. With a sheet it is the PAPER (paper mm × the scale
  // denominator) and the content box is centred on it; if the laid-out content is
  // bigger than the sheet (an authored scale we warned about with `W_SCALE_OVERFLOW`)
  // the page grows to contain it, so a drawing is never clipped to make a sheet fit.
  let content = contentOf(m);
  let sheet: SceneSheet | undefined;
  if (ir.sheet && paper) {
    const pageW = Math.max(paper.w, content.w);
    const pageH = Math.max(paper.h, content.h);
    const page = {
      x: content.x + (content.w - pageW) / 2,
      y: content.y + (content.h - pageH) / 2,
      w: pageW,
      h: pageH,
    };
    const grown = pageW > paper.w || pageH > paper.h;
    sheet = { ...ir.sheet, page, grown };
    // On a sheet the bottom chrome belongs in the sheet's corners, not beside the plan —
    // but only when the corner band is provably clear of the drawing (see the helper).
    chrome = anchorChromeToSheet(chrome, page, sizes.margin, content.y + content.h, refDim);
  }

  // The sheet tables are ordinary `annotations`-pass primitives, so every backend that
  // walks RENDER_PASSES draws them from this one lowering (unlike the title block, whose
  // geometry each backend still redraws). Lowered AFTER any sheet re-anchoring above, so
  // they are drawn wherever the final chrome layout put them; like the overlays below,
  // they are outside the dimension reach and shift nothing.
  if (chrome.tables) {
    // A legend swatch's tint is read with the theme its element is drawn with (`SwatchThemes`).
    const swatchThemes = { room: ctxFor("room").theme, outdoor: ctxFor("outdoor").theme };
    pushAll(nodes, sheetTableNodes(chrome.tables, theme, sizes, wording, swatchThemes));
  }

  // The north arrow (card AL1): its historical spot when that is clear of the dimension and
  // axis bands, else a clear spot beyond them (`northArrowBox`). Placed once the page is
  // known and everything but the opt-in overlays is drawn, so it keeps off all of it and an
  // overlay never moves it. Off a sheet, and only when no spot has room, the top and right
  // margins grow for it, so the content box is re-taken; a sheet's page never grows.
  if (!ir.hide?.north) {
    const placed = northArrowBox({
      bounds: b,
      refDim,
      baseMargin: sizes.margin,
      nodes,
      deg: northBearingDeg(ir.north),
      word: wording.has("north") ? wording.word("north") : "N",
      page: sheet ? sheet.page : content,
      margin: m,
      sheet: sheet !== undefined,
      chrome,
    });
    // Recorded only when the arrow stands somewhere else than it always stood: one left there
    // (its spot clear, or a sheet with no room elsewhere) keeps its Scene's bytes too, and the
    // backends draw an absent `north` at `historicalNorth`.
    const was = historicalNorth(b, sizes.margin, refDim);
    if (placed.north.cx !== was.cx || placed.north.cy !== was.cy)
      chrome = { ...chrome, margin: placed.margin, north: placed.north };
    if (placed.margin !== m) {
      m = placed.margin;
      content = contentOf(m);
    }
    // `drawingOnly` on a plan with `paper`: the sizes are the sheet's, so the arrow (placed for the
    // sheet's margins) can stand past the content box, which is now the page. Grow the margins to
    // hold its ink, so the page never cuts the arrow off. A plan without `paper` lays its page out
    // exactly as the default does.
    if (!furnished && ir.sheet) {
      const ink = placed.north.box;
      const held: PageMargins = {
        top: Math.max(m.top, b.minY - ink.y),
        right: Math.max(m.right, ink.x + ink.w - b.maxX),
        bottom: Math.max(m.bottom, ink.y + ink.h - b.maxY),
        left: Math.max(m.left, b.minX - ink.x),
      };
      if (held.top !== m.top || held.right !== m.right || held.bottom !== m.bottom || held.left !== m.left) {
        m = held;
        chrome = { ...chrome, margin: m };
        content = contentOf(m);
      }
    }
  }

  // The annotation passes are done: the drawing goes back where its footprint stood (card ARC-W1).
  // Node for node, in place: a splice per opening would move every node after it each time.
  for (const { from, drawn } of drawnBack) for (const [i, node] of drawn.entries()) nodes[from + i] = node;

  // Opt-in diagnostic overlays (ADR 0008): appended AFTER all nodes and after chrome
  // layout, so the default Scene (no overlays) is byte-identical and the overlay never
  // shifts the page or chrome. Off by default — never on the shipped-SVG path.
  if (walks && opts.overlays?.includes("circulation")) {
    // The walks describe() measures: the plan after the demolition (B3b).
    pushAll(nodes, walks.nodes(plan, theme, sizes, arrivals));
  }

  // Annotate only: the figure of each `dims auto` dimension carries what it says in words (backlog
  // A.1). It belongs to no element, so nothing above named it. Read after every pass that moves
  // or redraws those nodes, on the ranges `attachSceneParts` reads; a node is replaced, never
  // written to, and each is visited once, so this adds no more work than the nodes it reads.
  if (opts.annotate) captions?.dims?.(nodes, autoDims);

  const scene: Scene = {
    width: sheet ? sheet.page.w : content.w,
    height: sheet ? sheet.page.h : content.h,
    bounds: b,
    nodes,
    ...(areaNote ? { [AREA_BASIS_NOTE]: wording.word("area_basis") } : {}),
    theme,
    sizes,
    north: ir.north,
    ...(wording.has("north") ? { northLabel: wording.word("north") } : {}),
    ...(ir.hide?.north ? { northHidden: true as const } : {}),
    // Kept under `drawingOnly` too: they are the plan's facts, and the backends lay a title block
    // out from them only when a Scene has no `chrome`, which `toScene` always sets.
    scale: ir.scale,
    title: ir.title,
    name: ir.name,
    hatches: sceneHatches,
    ...(boardFields.length > 0 ? { boards: boardFields } : {}),
    chrome,
    ...(sheet ? { sheet } : {}),
    // Opt-in accessibility metadata (ADR 0007 pattern): carry the accessible
    // <title>/<desc> text onto the Scene only when asked, so the SVG backend can emit
    // them. An explicit `accTitle`/`accDescr` (plan-level keywords) overrides the
    // derived pair — the plan name for the title, and for the desc describe()'s caption with
    // its ids said in words (`captionForPlan`). Off by default → the Scene is byte-identical. Never read by geometry.
    ...(opts.accessible
      ? { name: ir.accTitle ?? ir.name, caption: ir.accDescr ?? caption ?? captions?.storey(plan) }
      : {}),
  };
  // Export metadata for the DXF wall-layer split (`Scene.walls`): the walls each lowering call
  // above was handed, in its order (the standing walls, then the demolished ones), projected
  // lazily. No backend draws it.
  attachSceneWalls(scene, demolished.length > 0 ? [...standing, ...demolished] : ir.walls);
  if (keptJoins) keepFor(scene, keptJoins);
  if (rooms.length) AREA_ROOMS.set(scene, rooms);
  attachSceneParts(scene, drawnElements, autoDims, registry);
  DRAWN_AUTO_DIMS.set(scene, { dims: autoDims.map((e) => e.el as RDim), unplaced: unplacedThickness });
  DRAWN_LEADERS.set(scene, leaders);
  return scene;
}

/** A node every annotation pass reads as nothing: on the `floor` pass (under the labels), with no point. */
const FOOTPRINT_FILLER: SceneNode = { layer: "floor", prim: { t: "polygon", pts: [] }, paint: {} };

/**
 * Put each element's annotation footprint (`ElementDef.annotationFootprint`, card ARC-W1) in place of
 * the nodes it drew, node for node: the footprint's nodes first, each carrying the annotate metadata
 * of the drawn node it stands in for, then {@link FOOTPRINT_FILLER}s to the drawing's length, so every
 * index the label groups and element ranges hold stays true. Returns what to put back. An element
 * with no footprint, or one longer than its drawing, keeps its drawing. Nothing on a straight wall has
 * a footprint, so such a plan passes through untouched.
 */
function swapInFootprints(
  nodes: SceneNode[],
  drawn: readonly ElementNodes[],
  registry: Registry,
  ctxFor: (kind: string) => RenderCtx,
): { from: number; drawn: SceneNode[] }[] {
  const back: { from: number; drawn: SceneNode[] }[] = [];
  for (const { el, from, to } of drawn) {
    const foot = registry.byKind.get(el.kind)?.annotationFootprint?.(el, ctxFor(el.kind));
    if (!foot || foot.length > to - from) continue;
    const mine = nodes.slice(from, to);
    for (let i = 0; i < mine.length; i++) {
      const was = mine[i]!;
      const { layer: _l, prim: _p, paint: _q, lineWeight: _w, lineType: _t, layerName: _n, ...meta } = was;
      nodes[from + i] = i < foot.length ? { ...foot[i]!, ...meta } : FOOTPRINT_FILLER;
    }
    back.push({ from, drawn: mine });
  }
  return back;
}

/**
 * {@link Scene.parts}, projected lazily from the node ranges the drawing already recorded, and
 * non-enumerable, so the Scene as data is the Scene it always was. No element's nodes are touched:
 * a part only says which of them belong together.
 */
function attachSceneParts(
  scene: Scene,
  drawn: readonly ElementNodes[],
  autoDims: readonly ElementNodes[],
  registry: Registry,
): void {
  let parts: ScenePart[] | undefined;
  Object.defineProperty(scene, "parts", {
    enumerable: false,
    configurable: true,
    get(): ScenePart[] {
      parts ??= [...drawn, ...autoDims].flatMap(({ el, from, to }, index) => {
        const part = to > from ? registry.byKind.get(el.kind)?.cadPart?.(el) : undefined;
        // Thickness figures carry their formatted text through layout and lint. Only
        // CAD should measure whole millimetres again when the witnesses move. An
        // authored numeric override belongs to drawn, never to autoDims.
        if (index >= drawn.length && part?.t === "dimension" && part.text && /^\d+$/.test(part.text)) {
          const { text: _text, ...measured } = part;
          return [{ ...measured, from, to }];
        }
        return part ? [{ ...part, from, to }] : [];
      });
      return parts;
    },
  });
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
