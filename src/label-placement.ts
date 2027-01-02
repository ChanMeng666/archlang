/**
 * Obstacle-aware relocation of room labels — a **post-pass over the lowered Scene**.
 *
 * A room's label used to be placed at a purely geometric anchor (`roomLabelAnchor`:
 * the rectangle's centre, the circle's centre, the polygon's centroid or its pole of
 * inaccessibility) with **no knowledge of what else is drawn there**. That anchor is the
 * right answer for an empty room and the wrong one the moment a bed, a door swing, a
 * wall or a dimension number stands on it.
 *
 * ### Why this is a post-pass and not an element rule
 *
 * `RenderCtx` (`src/registry.ts`) hands an element its theme, sizes, bounds, `fmt` and
 * `openingsVoided` — and nothing about its siblings. That is deliberate: it is the
 * plugin contract for all eleven elements, and widening it so `room.render` could see
 * the rest of the drawing would make every element author reason about draw order.
 *
 * So the decision is made here instead, in `toScene`, **after** the walls are lowered and
 * **after** `dims auto` has been rendered. That ordering is the whole point: a dimension
 * number is not an element, it is text synthesized during lowering, and only a pass that
 * runs after it exists can keep a room label off it.
 *
 * ### Conservative by construction
 *
 * A label is relocated **only when its text box actually collides** — more than
 * {@link COLLIDE_MIN} of its own area buried in an obstacle or an already-placed label, or, for a
 * ground surface's label, a chain's line or one of the surface's own edge lines run through it.
 * A plan whose labels are clear is not searched at all and its bytes are unchanged,
 * which is the property every drawing shipped before this pass relies on. And it never moves
 * further off its own floor than its anchor stands, read at the width drawn (`inkWidth`): a
 * name wider than its room may slide along the room, off a piece, and cannot walk out through a
 * wall, which a flat {@link W_OUTSIDE} let the search trade for less overlap (#367). A room's label
 * this pass cannot clear goes to `fitLabels` (`src/label-fit.ts`), which runs next and may shrink
 * it, and whose leader step may then lead a label it still cannot clear off its floor (card AL3b,
 * ADR 0035); what is left over something after that is `W_ANNOTATION_OVERLAP`'s to report. That rule
 * never reports an `outdoor` surface's label as the text printed over something (it neither shrinks
 * nor wraps); it names one only as what a `dims auto` number is printed over (card SR7.71), or what a
 * chain's line or tick runs through (card SR7.74), where this pass found no clear ground for it. The
 * numbers are boxes among the obstacles; a chain's line encloses no area, so a surface's label reads
 * it by the rule's own line test instead (`offChains`, {@link ChainLines}, card SR7.74b), and is also
 * tried in each cell the chains, their figures and ticks leave across its ground's bounding box, since
 * their tiers stand a little more than a label's height apart, finer than the lattice below. The lines a
 * surface draws of its own (its outline's edges and its railings) are read by the same line test
 * (`edges`, card SR7.74k), apart from the score: a label one of them runs through moves only to a
 * place none does that is no more crowded by every other measure, and stays where no such place
 * is found. No rule reports them.
 *
 * ### Determinism, and the order of the source
 *
 * Candidates are visited in one fixed order — the incumbent anchor **first**, then a 7×7
 * lattice of bounding-box fractions — and only a **strictly** better score displaces the
 * incumbent. Same rule as {@link import("./geometry/polygon.js").polygonLabelPoint}: an exact
 * tie keeps the label where it was, or at the place visited first. Pure arithmetic, one pass, no
 * iteration to a tolerance, so the same plan always draws the same. What is not promised is
 * symmetry: the scores are compared exactly, so two places that a mirror of the room makes equal
 * in exact arithmetic can score a rounding error apart (the two bottom corners of a symmetric shed
 * differ by about 1e-13), and then the lower one wins. Which one that is depends on the rounding,
 * so a mirrored plan, or a change to a label's width, can move the label to the other twin.
 *
 * The labels take their turns in an order read off the plan, never the source's
 * ({@link plotOrder}: the anchor's y, then its x, read on a micrometre grid, then the texts, a
 * room's before a surface's, the texts' sizes, then the ring; the order `fitLabels` takes its turns
 * in), so the same rooms written in any order draw the same (card AL3a, label-crowding). Not yet in
 * a plan that draws `walls from rooms`: under `dims auto` its wall-thickness figures are stationed
 * before this pass, in an order of their own (card AL3f), and its derived walls reach this pass in
 * their own order, so the wall bands of two places a mirror makes equal can sum a rounding step
 * apart and the label settle on the other one (card AL3g). An authored label (`label "…" at (x,y)`) stands
 * in the way from the first turn. Every label placed claims its box, even one off its own floor that
 * `fitLabels` will shrink later, so a neighbour can be moved, and then shrunk, for a box that is
 * about to change (card AL3e, `case352`); that is kept, because two labels printed over each other are
 * worse. Before, the turns went by element order, and each placed label was an obstacle for the
 * next, so five corpus plans, written the other way round, drew differently.
 *
 * Prior art: planscript-rust's `best_area_label_candidate` / `label_score`
 * (`src/exporters.rs`, MIT) — the candidate lattice, the distance-from-centre preference
 * and the three-tier penalty ladder are its shape. Two deliberate departures: its
 * `min_by` keeps the first minimum among *sorted-by-score* equals where ours keeps the
 * incumbent outright, and its overlap penalties are raw pixel areas where ours are
 * **fractions of the label's own area** — ArchLang draws in millimetres over plans
 * spanning 7 m to 60 m, so a raw-area weight would mean something different on every
 * drawing. Its `estimate_text_width` is not borrowed: widths here go through the one
 * shared {@link textWidth}, the same estimate `W_DIM_OVERLAP` and the `dims auto` number
 * stagger measure with, so all three agree about what collides.
 *
 * It wraps a room name too wide for its room, then moves room labels off obstacles, after walls and
 * dims; `label-fit.ts` then shrinks what still does not fit, by the test `W_ANNOTATION_OVERLAP`
 * reads.
 */

import { distanceBetween, pointAt, rectangle } from "./algebra/coordinates.js";
import type { Point } from "./ast.js";
import type { CompileWork } from "./compile-work.js";
import { add, capReach, length, mul, segmentRectangle, segmentsOfWall, sub } from "./geometry.js";
import { arcSteps, arcTessellate } from "./geometry/arc.js";
import type { BBox } from "./geometry/rect.js";
import { overlap1d } from "./geometry/rect.js";
import { CELL_WALK_READS, fillReads, GridIndex, type GridBox } from "./geometry/grid-index.js";
import { chargeDraw, chargeLabelSetup, LabelStopSignal } from "./draw-meter.js";
import { convexMeet, pointInPolygon, polygonBounds, rectAreaOutside, rectInsidePolygon } from "./geometry/polygon.js";
import { ROOF_LAYER } from "./elements/roof.js";
import { OUTDOOR_LAYERS } from "./elements/outdoor.js";
import { LABEL_CLEAR, ROUTE_LAYERS, routeLabelPlaces, routeLabelPrim, routeWings } from "./elements/route.js";
import type { ResolvedPlan, RRoute } from "./ir.js";
import type { RenderSizes, SceneNode, ScenePrim } from "./scene.js";
import { textBases, textWidth } from "./text-metrics.js";
import {
  type Box,
  balancedLines,
  fewestLines,
  grow,
  inkExtent,
  LABEL_LINE_PITCH,
  textBox,
  textExtent,
} from "./text-layout.js";

/**
 * One labelled area and the node range it contributed to the Scene. `toScene` records it
 * while it lowers the elements — the exact, order-independent alternative to matching
 * text nodes back to their owner by coordinate (two areas can share an anchor).
 *
 * **It carries geometry, not an element.** An `outdoor` surface as well as a room
 * has a name and an area drawn the same way and wants the same treatment, and the pass
 * has no business knowing which of the two it is looking at: a label sits inside a ring,
 * at an anchor, and is sometimes the author's decision. Three fields, both element kinds,
 * no `switch`.
 */
export interface LabelGroup {
  /** The ring the label must stay wholly inside — a floor, or a piece of ground. */
  ring: Point[];
  /** Where the text was drawn, which is also candidate zero and wins every tie. */
  anchor: Point;
  /** An authored `label "…" at (x,y)` — the author's decision, never overruled. */
  fixed: boolean;
  /** The name may wrap onto several lines ({@link wrapLabels}) — a room's, not a surface's. */
  wrap?: true;
  /**
   * The label keeps off the `dims auto` chains' lines and ticks ({@link ChainLines}) — a
   * surface's, which stands on the ground those chains run across and which `W_ANNOTATION_OVERLAP`
   * reads against them (card SR7.74b); not a room's, whose floor lies inside the outer faces the
   * chains stand off.
   */
  offChains?: true;
  /**
   * The lines the surface draws of its own, its outline's edges and its railings (`edgeLines`,
   * `src/label-fit.ts`), which its label is kept off where a place clear of them is no more crowded
   * (card SR7.74k). Absent on a room's group, and on a surface that draws no line.
   */
  edges?: ChainLines;
  /** Index of the element's first node in the Scene's node list. */
  from: number;
  /** Index one past its last. */
  to: number;
}

/**
 * Clearance added around every obstacle, as a fraction of the room-label size. At the
 * default `roomFont` this is ≈0.45% of the drawing's reference dimension — the same
 * relative breathing room planscript-rust's 2–3 px gives on an 800 px canvas.
 */
export const CLEARANCE = 0.15;

/**
 * How much of a label's own area must be buried before the label is moved at all: 2% of
 * its own box. This is the **trigger**, and it is the only thing standing between a
 * shipped drawing and churn — a plan whose labels clear this bar is never searched and
 * keeps its exact bytes.
 *
 * Why 2%: {@link textWidth} is a deliberately generous estimate (over-estimating costs a
 * millimetre of clearance, under-estimating costs overprinted ink), so the outer few
 * percent of a label's box is the estimate's own slack, not glyphs. Below 2% there is
 * very likely no ink overlap at all, and moving the name would be a bigger change to the
 * drawing than the thing it claims to fix. Above it there is real overprint: every
 * relocation this threshold admits across the shipped examples is a room name sitting on
 * a furniture rectangle or inside a door's swing.
 *
 * The threshold decides only **whether** to move. Where to move is then the ordinary
 * continuous score, in which fully clear beats nearly clear — otherwise a label could
 * settle a hair off the bed it was told to get off.
 */
export const COLLIDE_MIN = 0.02;

/** Bounding-box fractions the candidate lattice samples, in visit order. */
export const FRACTIONS = [0.5, 0.35, 0.65, 0.2, 0.8, 0.1, 0.9] as const;

/** Score weight: the text box does not fit wholly on its own floor. */
const W_OUTSIDE = 100;
/** Score weight per unit of area-fraction buried in drawn geometry. */
const W_OBSTACLE = 250;
/** Score weight per unit of area-fraction buried in an already-placed room label. */
const W_PLACED = 10_000;
/** How far a candidate may be preferred away from the anchor (planscript's `·4`). */
export const W_DISTANCE = 4;
/**
 * Score weight per `dims auto` chain span run through one of the label's texts (card SR7.74b): as
 * bad as the text wholly buried in drawn geometry, since a line through a text is an overprint the
 * reader has to untangle all the same, and still well short of {@link W_PLACED}.
 */
const W_CHAIN = W_OBSTACLE;

/**
 * The `dims auto` chains as the label placer reads them (card SR7.74b), built by `chainLines`
 * (`src/label-fit.ts`) from the chains `toScene` drew and handed in by it, so this module reads the
 * one test `W_ANNOTATION_OVERLAP` reports a chain's line by and does not copy it.
 */
export interface ChainLines {
  /** How many chain spans run through a text as drawn: their line or a tick enters its ink box. */
  through(prim: TextPrim, inkW?: number): number;
  /**
   * Every chain span whose strokes meet `box`, in the order they are drawn: the extent of its
   * dimension line, and of each of its strokes (the line and the tick at either end).
   */
  near(box: BBox): readonly { line: BBox; strokes: readonly BBox[] }[];
}

/**
 * The most gaps one {@link gapCentres} call gives: between chains per axis, or runs along one gap.
 * The first ones in order along the axis are kept, so on a band with more (a long balcony under a
 * chain of many figures) only its left or top ones are tried (card SR7.74j).
 */
const MAX_CHAIN_GAPS = 8;

/**
 * Where a block `[lo, hi]` (its extent along one axis, as it is drawn now) is centred in each gap
 * the boxes' extents leave along that axis within `[from, to]`, as a shift of the block: the places
 * between two chains, or between a chain and an end of `[from, to]`, or along such a gap between
 * what stands in it, that the block fits in with room to spare. The caller passes the extent of the
 * ring's bounding box, not its outline (card SR7.74j): on a ground that does not fill its box (an L)
 * a place centred in a gap can stand off the ground, and the filters every place passes then drop
 * it. `across` gives the extent of a box along the axis, or `null` for a box that does not cut it.
 * In order along the axis, at most {@link MAX_CHAIN_GAPS}.
 */
function gapCentres(
  strokes: readonly BBox[],
  across: (b: BBox) => [number, number] | null,
  from: number,
  to: number,
  lo: number,
  hi: number,
): number[] {
  const cuts: [number, number][] = [];
  for (const b of strokes) {
    const c = across(b);
    if (c) cuts.push(c);
  }
  cuts.sort((p, q) => p[0] - q[0] || p[1] - q[1]);
  const out: number[] = [];
  let at = from;
  const gap = (end: number): void => {
    if (end - at > hi - lo && out.length < MAX_CHAIN_GAPS) out.push((at + end) / 2 - (lo + hi) / 2);
  };
  for (const [c0, c1] of cuts) {
    if (c0 > at) gap(Math.min(c0, to));
    if (c1 > at) at = c1;
    if (at >= to) return out;
  }
  gap(to);
  return out;
}

/**
 * A labelled area's text as this pass reads it: its box at the wider of the shared estimate and the
 * width it draws ({@link symbolExtent}, card AL3w), the width `fitLabels` and `W_ANNOTATION_OVERLAP`
 * read it at against a symbol. A short name of wide letters ("WC", "BEDROOM") draws past the
 * estimate; read at it, its ink could stand on a piece this pass never saw, and the fit would then
 * shrink a name that a full-size place one lattice step away holds clear. Every other text is its
 * {@link primBBox} exactly.
 */
export function labelBox(prim: ScenePrim, inkW?: number): BBox | null {
  const b = primBBox(prim);
  if (!b || prim.t !== "text" || prim.rotate !== undefined) return b;
  const w = inkW ?? inkExtent(prim).w;
  return w > b.w ? inkOf(b, w) : b;
}

/**
 * A drawn node as an obstacle to a label: its {@link primBBox}, but the line of wall thicknesses (card
 * RM9.621, the one text on the dimension layer that is `marginInk`) at the width it draws, since
 * `sheet text` may word it in Chinese, which draws past the estimate.
 */
export const obstacleBox = (n: SceneNode): BBox | null =>
  n.layer === "dims" && n.marginInk ? labelBox(n.prim) : primBBox(n.prim);

/** Bounding box of a point set (empty → null). */
function bboxOfPoints(pts: readonly Point[]): BBox | null {
  if (pts.length === 0) return null;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of pts) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  return rectangle(minX, minY, maxX - minX, maxY - minY);
}

/** Label texts in draw order, shared by wrapping, relocation and fitting. */
export function labelTextIndices(nodes: readonly SceneNode[], g: LabelGroup): number[] {
  const texts: number[] = [];
  for (let i = g.from; i < g.to; i++) {
    const n = nodes[i]!;
    if (n.layer === "labels" && n.prim.t === "text") texts.push(i);
  }
  return texts;
}

/** The rect grown by `d` on every side. */
export function inflate(b: BBox, d: number): BBox {
  return rectangle(b.x - d, b.y - d, b.w + 2 * d, b.h + 2 * d);
}

/** The smallest rect containing both. */
export function unionBBox(a: BBox, b: BBox): BBox {
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return rectangle(x, y, Math.max(a.x + a.w, b.x + b.w) - x, Math.max(a.y + a.h, b.y + b.h) - y);
}

/** The rect taken about its centre from the width estimate to `w`, the width drawn. */
function inkOf(b: BBox, w: number): BBox {
  return rectangle(b.x + (b.w - w) / 2, b.y, w, b.h);
}

/** The rect translated by (dx, dy). */
function shiftBBox(b: BBox, dx: number, dy: number): BBox {
  return rectangle(b.x + dx, b.y + dy, b.w, b.h);
}

/** Overlapping area of two axis-aligned rects (mm²; 0 when disjoint). */
export function overlapArea(a: BBox, b: BBox): number {
  return overlap1d(a.x, a.x + a.w, b.x, b.x + b.w) * overlap1d(a.y, a.y + a.h, b.y, b.y + b.h);
}

/**
 * Axis-aligned extent of one drawn primitive — what a label has to stay off — or `null`
 * for a primitive this pass deliberately does not treat as an obstacle.
 *
 * **A `line` is not an obstacle.** It encloses no area, so the area-overlap metric this
 * pass is built on cannot say anything true about one: all it can offer is the line's
 * bounding box, which for a diagonal is enormously bigger than the ink (the aquarium's
 * `R12000` leader boxes 8.5 × 8.5 m of empty cafe floor). Nothing is lost by declining,
 * because every line in a drawing is either backed by an area obstacle that IS measured
 * — a wall face by its wall band, a door leaf by its swing arc, a window pane by its
 * host wall — or is a hairline annotation (a dimension line, an axis datum) a room name
 * may legitimately cross.
 *
 * A `region`/`hatch` is the unioned wall solid, whose bounding box is the whole
 * building; those are never asked about here (the caller substitutes per-segment wall
 * rectangles instead). An `arc` is bounded by its endpoints, its centre and its
 * midpoint, which is exactly a door swing's quarter-disc box. Rotated text is boxed by
 * the exact axis-aligned extent of the turned rectangle.
 */
export function primBBox(prim: ScenePrim): BBox | null {
  switch (prim.t) {
    case "polygon":
      return bboxOfPoints(prim.pts);
    case "line":
      return null;
    case "region":
      return bboxOfPoints(prim.loops.flat());
    // A `path` is either the unioned wall solid — never asked about here, the caller
    // substitutes per-segment wall rectangles — or a fixture glyph's curved outline (a WC
    // bowl, a cushion, a tree canopy), which IS an obstacle like any furniture polygon.
    // Boxed by its vertices plus each arc's MIDPOINT, so a bulge between two vertices is
    // not lost.
    case "path": {
      const pts: Point[] = [];
      for (const lp of prim.loops) {
        let from = lp.start;
        pts.push(from);
        for (const e of lp.edges) {
          pts.push(e.to);
          if (e.t === "arc") {
            const mx = from.x + e.to.x - 2 * e.center.x;
            const my = from.y + e.to.y - 2 * e.center.y;
            const len = Math.hypot(mx, my);
            if (len > 0) pts.push(pointAt(e.center.x + (mx / len) * e.r, e.center.y + (my / len) * e.r));
          }
          from = e.to;
        }
      }
      return bboxOfPoints(pts);
    }
    case "hatch":
      return bboxOfPoints(prim.region.flat());
    case "circle":
      return rectangle(prim.center.x - prim.r, prim.center.y - prim.r, 2 * prim.r, 2 * prim.r);
    case "arc": {
      const ax = prim.start.x - prim.center.x;
      const ay = prim.start.y - prim.center.y;
      const bx = prim.end.x - prim.center.x;
      const by = prim.end.y - prim.center.y;
      const mx = ax + bx;
      const my = ay + by;
      const len = Math.hypot(mx, my);
      const mid: Point =
        len === 0 ? prim.start : pointAt(prim.center.x + (mx / len) * prim.r, prim.center.y + (my / len) * prim.r);
      return bboxOfPoints([prim.start, prim.end, prim.center, mid]);
    }
    case "text": {
      const { w, h } = textExtent(prim);
      const rot = ((prim.rotate ?? 0) * Math.PI) / 180;
      const c = Math.abs(Math.cos(rot));
      const s = Math.abs(Math.sin(rot));
      const bw = w * c + h * s;
      const bh = w * s + h * c;
      return rectangle(prim.at.x - bw / 2, prim.at.y - bh / 2, bw, bh);
    }
  }
}

/**
 * Boxes a label can be buried in, indexed so a query visits only the boxes it can touch.
 *
 * A query returns EXACTLY the float the plain loop `for (const b of boxes) sum +=
 * overlapArea(rect, b)` returns (that loop is kept verbatim as the oracle in
 * `test/label-placement-oracle.test.ts`): the same nonzero terms, added in the same index
 * order. Only terms that are exactly `+0` are skipped, and `s + 0 === s` for every partial
 * sum here (all terms are ≥ 0, so no sum is ever `-0`). A term is nonzero only when both
 * overlaps are, i.e. when the two boxes share an interior point, and then they share a grid
 * cell (`floor(v / cell)` is monotone). That argument needs finite numbers whose differences
 * stay finite (so that a zero factor never meets an infinite one): a box or query outside
 * {@link GRID_SAFE} is visited on every query, or answered by the plain loop.
 *
 * `pay`, when given, is told the reads each step costs before it is taken (card RM9.152): a box pushed,
 * the grid cells and columns a box fills ({@link fillReads}), each cell a query walks
 * ({@link CELL_WALK_READS}, as `costedOverlapIndex` pays one off the fallback; on the fallback, what the
 * priced index reports), each bucket's entries before they are
 * visited, and each term summed and the sort of the hits ({@link SUM_TERM_READS}). A `pay` that throws
 * stops the work there, before anything unpaid is read or allocated. Without it nothing is counted.
 *
 * Exported for that oracle only; not part of the public surface.
 */
export class BoxSums {
  readonly boxes: BBox[] = [];
  private readonly cell: number;
  private readonly pay: ((reads: number) => void) | undefined;
  /** Built on the first query that needs it (a small plan never does), then kept current. */
  private grid: GridIndex<number> | undefined;
  /** Boxes the grid cannot hold soundly: visited by every query. */
  private readonly loose: number[] = [];
  /** Scratch for a query's hits, reused (a typed array sorts numerically without a comparator). */
  private hits = new Int32Array(64);
  /** `seen[i] === stamp` when box `i` is already among this query's hits. */
  private seen = new Int32Array(64);
  private stamp = 0;

  constructor(cell: number, pay?: (reads: number) => void) {
    this.cell = cell;
    this.pay = pay;
  }

  push(b: BBox): void {
    this.pay?.(1 + (this.grid ? this.indexReads(b) : 0));
    this.boxes.push(b);
    if (this.grid) this.index(this.boxes.length - 1);
  }

  /** The reads indexing `b` costs: {@link fillReads}, or one for a loose box. */
  private indexReads(b: BBox): number {
    return gridSafe(b) ? fillReads(gridBox(b), this.cellSize()) : 1;
  }

  /** The cell the grid is built with (`GridIndex` takes a cell of at most 0 as 1). */
  private cellSize(): number {
    return this.cell > 0 ? this.cell : 1;
  }

  /** Pay for a query's walk of `q` before it is made: its cells (or, on the fallback, what the walk
   *  reports as it goes) and the loose boxes; each bucket's entries are paid before they are read. */
  private payWalk(q: GridBox): ((reads: number) => void) | undefined {
    const pay = this.pay;
    if (!pay) return undefined;
    if (!this.grid!.takesFallback(q)) pay(this.grid!.rangeCells(q) * CELL_WALK_READS);
    pay(this.loose.length);
    return pay;
  }

  private index(i: number): void {
    const b = this.boxes[i]!;
    if (gridSafe(b)) this.grid!.insert(gridBox(b), i);
    else this.loose.push(i);
  }

  /** `base` plus the overlap area of `rect` with every box from index `from` on, in index
   *  order — the plain loop's running sum continued from where it stood after `from` boxes. */
  sum(rect: BBox, from = 0, base = 0): number {
    const boxes = this.boxes;
    const pay = this.pay;
    let sum = base;
    // A short tail is cheaper to walk than to look up; either way the terms are the same.
    if (boxes.length - from <= DIRECT_TAIL || !gridSafe(rect)) {
      pay?.((boxes.length - from) * SUM_TERM_READS);
      for (let i = from; i < boxes.length; i++) sum += overlapArea(rect, boxes[i]!);
      return sum;
    }
    if (!this.grid) {
      if (pay) {
        // A read a box to count what it fills, then what the inserts fill (card RM9.184).
        pay(boxes.length);
        let fill = 0;
        for (const b of boxes) fill += this.indexReads(b);
        pay(fill);
      }
      this.grid = new GridIndex<number>(this.cell, true);
      for (let i = 0; i < boxes.length; i++) this.index(i);
    }
    let n = 0;
    let hits = this.hits;
    if (this.seen.length < boxes.length) {
      const length = Math.max(boxes.length, this.seen.length * 2);
      pay?.(length);
      const grown = new Int32Array(length);
      grown.set(this.seen);
      this.seen = grown;
    }
    const seen = this.seen;
    if (this.stamp === 0x7fffffff) {
      seen.fill(0);
      this.stamp = 0;
    }
    const stamp = ++this.stamp;
    const take = (i: number): void => {
      // A box in several of the cells is visited once per cell; it is summed once.
      if (i < from || seen[i] === stamp) return;
      seen[i] = stamp;
      if (n === hits.length) {
        const grown = new Int32Array(hits.length * 2);
        grown.set(hits);
        hits = grown;
      }
      hits[n++] = i;
    };
    const q: GridBox = gridBox(rect);
    const walk = this.payWalk(q);
    this.grid.forEachBucket(
      q,
      (bucket) => {
        walk?.(entryReads(bucket.length));
        for (const i of bucket) take(i);
      },
      walk,
    );
    for (const i of this.loose) take(i);
    this.hits = hits;
    pay?.(hitReads(n));
    for (const i of hits.subarray(0, n).sort()) sum += overlapArea(rect, boxes[i]!);
    return sum;
  }

  /**
   * Every box that shares interior with `rect` (a nonzero term of {@link sum}), in index order:
   * what a label is kept off along a row or a column between the chains (card SR7.74b). The grid
   * answers when {@link sum} has built it; the set is the plain scan's either way.
   */
  meeting(rect: BBox): BBox[] {
    const boxes = this.boxes;
    const pay = this.pay;
    if (!this.grid || !gridSafe(rect)) {
      pay?.(boxes.length * SUM_TERM_READS);
      return boxes.filter((b) => overlapArea(rect, b) > 0);
    }
    const q: GridBox = gridBox(rect);
    const walk = this.payWalk(q);
    const found = new Set<number>(this.loose);
    this.grid.forEachBucket(
      q,
      (bucket) => {
        walk?.(entryReads(bucket.length));
        for (const i of bucket) found.add(i);
      },
      walk,
    );
    pay?.(hitReads(found.size));
    return [...found].sort((p, q) => p - q).flatMap((i) => (overlapArea(rect, boxes[i]!) > 0 ? [boxes[i]!] : []));
  }
}

/** How many trailing boxes {@link BoxSums.sum} walks directly rather than through the grid. */
const DIRECT_TAIL = 32;

/*
 * The reads of the room-label relocation (card RM9.152), each charged to the drawing's meter
 * (`chargeDraw`, count 3, `src/draw-meter.ts`) before the work it pays for, at the rate the step
 * meter's ring reads are (`RING_READS_PER_STEP`, `src/geometry/polygon.ts`: about 10 ns a read).
 * Set by measurement (one machine, bundled), so that no shape built to load one charge costs more
 * than that: 2,000 small rooms whose long names bury one another (the grid's entries and terms,
 * 8 to 9.5 ns a read), 400 overlapping round rooms and 225 overlapping rooms of 160 vertices (the floor
 * and fit tests, 10.9 and 7.5 ns), 240 labelled grounds under a facade's chains (8.1 ns), and a
 * 1,200-room generated building (7.6 ns). A small plan reads at 12 to 20 ns, its fixed costs
 * (closures, strings, the walls' bands) charged less finely, and counts under 550,000 reads a storey
 * in the corpus, a 271st of the cap. Counts.
 */
/** A term summed (`overlapArea`) or a box filtered by it, outside the grid. */
const SUM_TERM_READS = 1;
/** The reads a bucket of `n` entries a query visits is charged, before they are visited: half a read
 *  an entry (a stamp test and, for a new one, a store). */
const entryReads = (n: number): number => Math.ceil(n / 2);

/** The reads a query's `n` distinct hits are charged, before they are sorted and summed: a term each
 *  ({@link SUM_TERM_READS}) and an eighth of one for each of the sort's `n·⌈log2 n⌉` comparisons (a
 *  typed array's numeric sort). */
const hitReads = (n: number): number => n * SUM_TERM_READS + (n > 1 ? Math.ceil((n * Math.ceil(Math.log2(n))) / 8) : 0);
/** A place scored, besides its sums and its ring: the boxes, the score, the remembered probe. */
const SCORE_READS = 24;
/** Each vertex of the floor's ring a place's fit test reads (`rectInsidePolygon`: four corner
 *  tests and the ring's edges against the box's). */
const SCORE_RING_READS = 12;
/** A place's floor test, besides its ring (`pointInPolygon` and the clip `rectAreaOutside` builds). */
const FLOOR_READS = 24;
/** Each vertex of the floor's ring the floor test reads, the clip's copies among them. */
const FLOOR_RING_READS = 8;
/** Each number of a group's signature (its box, its anchor and its ring's vertices) printed. */
const SIG_READS = 8;
/** Each point of a wall read into its segments and its ends' reach (`segmentsOfWall`, `capReach`). */
const WALL_POINT_READS = 20;
/** Each piece of a wall's band built, boxed and grown ({@link wallBands}). */
const WALL_PIECE_READS = 80;
/** A comparison of {@link plotOrder}'s sort. */
const ORDER_READS = 8;

/** The reads sorting `c` items is charged: half a read for each of a merge sort's `c·⌈log2 c⌉`
 *  comparisons, as room adjacency charges its candidates' sort (`src/describe/adjacency.ts`). */
const sortReads = (c: number): number => (c > 1 ? Math.ceil((c * Math.ceil(Math.log2(c))) / 2) : 0);

/** The reads boxing a drawn primitive as an obstacle ({@link primBBox}) is charged: one, and one a point
 *  it reads. */
function primReads(prim: ScenePrim): number {
  switch (prim.t) {
    case "polygon":
      return 1 + prim.pts.length;
    case "region": {
      let n = 1;
      for (const lp of prim.loops) n += lp.length;
      return n;
    }
    case "path": {
      let n = 1;
      for (const lp of prim.loops) n += 2 + 2 * lp.edges.length;
      return n;
    }
    case "hatch": {
      let n = 1;
      for (const lp of prim.region) n += lp.length;
      return n;
    }
    default:
      return 1;
  }
}

/** The reads measuring a text is charged: one a character (`textWidth` reads each). */
const textChars = (prim: ScenePrim): number => (prim.t === "text" ? 1 + prim.value.length : 0);

/** A box as the grid reads it. */
export const gridBox = (b: BBox): GridBox => ({ minX: b.x, minY: b.y, maxX: b.x + b.w, maxY: b.y + b.h });

/** Charge `reads` of the room-label relocation to the drawing's meter, before the work. */
const payLabels = (reads: number): void => chargeDraw(3, reads);

/** Coordinates the grid argument in {@link BoxSums} holds for: finite, and small enough that
 *  the difference of two of them is finite too. */
const GRID_SAFE = 1e300;

function gridSafe(b: BBox): boolean {
  const x1 = b.x + b.w;
  const y1 = b.y + b.h;
  return (
    Math.abs(b.x) <= GRID_SAFE && Math.abs(b.y) <= GRID_SAFE && Math.abs(x1) <= GRID_SAFE && Math.abs(y1) <= GRID_SAFE
  );
}

/** Mean half-perimeter of the boxes (≥ 1): the grid's cell. Speed only — any cell gives the
 *  same sums. `pay`, when given, is told a read a box before any is read (card RM9.184). */
export function meanExtent(boxes: readonly BBox[], pay?: (reads: number) => void): number {
  pay?.(boxes.length);
  let s = 0;
  let n = 0;
  for (const b of boxes) {
    if (!gridSafe(b)) continue;
    s += (Math.abs(b.w) + Math.abs(b.h)) / 2;
    n++;
  }
  const m = n > 0 ? s / n : 1;
  return m >= 1 ? m : 1;
}

/** Fraction of `rect`'s own area that a raw overlap `sum` is (summed, so a doubly-covered
 *  patch counts twice — exactly what makes a crowded spot score worse than a busy one). */
function buried(rect: BBox, sum: number): number {
  const area = rect.w * rect.h;
  if (!(area > 0)) return 0;
  return sum / area;
}

/** How badly a text box is crowded: what it is buried in, weighted. Drawn geometry is bad;
 *  another room's already-placed name is 40× worse, because two names on top of each other
 *  is the one failure a reader cannot decode. */
function crowding(b: { obstacles: number; placed: number }): number {
  return W_OBSTACLE * b.obstacles + W_PLACED * b.placed;
}

/**
 * One place a label was tried, remembered across groups with the same signature (the same
 * text box, anchor and ring: a pile of identical rooms). Its obstacle sum is fixed, and its
 * placed-label sum is the plain loop's running sum over the first `placedN` placed labels,
 * so a later group continues it over the labels placed since instead of starting again.
 */
interface Probe {
  obstacles?: number;
  placed: number;
  placedN: number;
}

/** Bit-exact text of a number (`-0` kept apart from `0`). */
function numKey(v: number): string {
  return Object.is(v, -0) ? "-0" : String(v);
}

/**
 * Every wall segment's band, grown by `clear` — what a label must stay off of a wall.
 *
 * Per segment, from the IR: the lowered wall nodes are a UNIONED region whose bounding box
 * is the entire building — true, useless, and it would make every label in the plan read as
 * colliding. Shared by the wrap step and the relocation, so "fits between the walls" and
 * "collides with a wall" are measured against the very same boxes. `pay` is {@link wallQuads}'.
 */
export function wallBands(ir: ResolvedPlan, clear: number, pay?: (reads: number) => void): BBox[] {
  const bands: BBox[] = [];
  for (const q of wallQuads(ir, pay)) {
    const b = bboxOfPoints(q);
    if (b) bands.push(inflate(b, clear));
  }
  return bands;
}

/**
 * The walls' bands as the label passes of one drawing share them: {@link wallBands} with no clearance,
 * built by the first pass that asks and charged to it when it says how (`pay`). Each pass grows them by
 * its own clearance.
 */
export type LabelWalls = (pay?: (reads: number) => void) => readonly BBox[];

/** {@link LabelWalls} of `ir`. */
export function labelWalls(ir: ResolvedPlan): LabelWalls {
  let bands: readonly BBox[] | undefined;
  return (pay) => (bands ??= wallBands(ir, 0, pay));
}

/**
 * Every wall segment's band as the turned rectangle it is ({@link segmentRectangle}), in the order
 * {@link wallBands} boxes them; what a route's label is read against (`placeRouteLabels`).
 *
 * `pay`, when given, is told the reads each wall's points and each segment's pieces cost before they
 * are read or built (card RM9.184).
 */
export function wallQuads(ir: ResolvedPlan, pay?: (reads: number) => void): Point[][] {
  const quads: Point[][] = [];
  for (const w of ir.walls) {
    pay?.(WALL_POINT_READS * w.points.length);
    const reach = capReach(w);
    const half = w.thickness / 2;
    for (const s of segmentsOfWall(w)) {
      // Square at every end but a free one, which stops on its last point.
      const [back, on] = reach(s.index);
      pay?.(WALL_PIECE_READS * (s.arc ? arcSteps(s.arc) : 1));
      // A CURVED edge is banded along its own tessellation rather than boxed whole: one
      // box round a quarter arc would claim the entire square it turns through, most of
      // which is the room the label is trying to sit in.
      const run = s.arc ? arcTessellate(s.arc) : [s.a, s.b];
      const last = run.length - 2;
      for (let k = 0; k <= last; k++)
        quads.push(
          segmentRectangle(run[k]!, run[k + 1]!, s.thickness, [k === 0 ? back : half, k === last ? on : half]),
        );
    }
  }
  return quads;
}

/**
 * The x-interval of `ring` along the horizontal line at `y` that contains `x` — or `null`
 * when `x` is not on the ring's floor there. Half-open crossings (`(a.y > y) !== (b.y > y)`),
 * the same rule `pointInPolygon` counts with, so a horizontal edge never counts twice.
 */
function chordAt(ring: readonly Point[], x: number, y: number): [number, number] | null {
  const xs: number[] = [];
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]!;
    const b = ring[(i + 1) % ring.length]!;
    if (a.y > y !== b.y > y) xs.push(a.x + ((y - a.y) * (b.x - a.x)) / (b.y - a.y));
  }
  xs.sort((p, q) => p - q);
  for (let i = 0; i + 1 < xs.length; i += 2) if (xs[i]! <= x && x <= xs[i + 1]!) return [xs[i]!, xs[i + 1]!];
  return null;
}

/**
 * The wall-free run, along the strip a line of text `h` tall centred on `y` occupies, that
 * contains `x` — `[lo, hi]`, or `null` when there is none. The floor is the intersection of
 * the ring's chords along the strip's top, middle and bottom (exact for a rectangle, and for
 * any ring whose sides are straight across the strip); a wall band crossing the strip cuts
 * the run, and one standing on `x` itself leaves none.
 */
function freeRun(
  ring: readonly Point[],
  bands: GridIndex<BBox>,
  x: number,
  y: number,
  h: number,
): [number, number] | null {
  const y0 = y - h / 2;
  const y1 = y + h / 2;
  let lo = -Infinity;
  let hi = Infinity;
  for (const yy of [y0, y, y1]) {
    const c = chordAt(ring, x, yy);
    if (!c) return null;
    lo = Math.max(lo, c[0]);
    hi = Math.min(hi, c[1]);
  }
  let blocked = false;
  bands.forEach({ minX: lo, minY: y0, maxX: hi, maxY: y1 }, (b) => {
    if (!(b.y < y1 && b.y + b.h > y0)) return;
    const bx1 = b.x + b.w;
    if (bx1 <= x) lo = Math.max(lo, bx1);
    else if (b.x >= x) hi = Math.min(hi, b.x);
    else blocked = true;
  });
  return blocked || !(hi > lo) ? null : [lo, hi];
}

/** The length of a run (0 for none). */
const runLength = (r: [number, number] | null): number => (r ? r[1] - r[0] : 0);

/** A text `w` wide centred on `x` lies within the run. */
const centredIn = (r: [number, number] | null, x: number, w: number): boolean =>
  r !== null && x - w / 2 >= r[0] && x + w / 2 <= r[1];

/** How many line counts past the fewest the wrap step tries before it keeps one line. */
export const WRAP_TRIES = 3;

/** A break can only remove spaces, so restore every word with all its original clusters.
 *  Even a mark immediately after a removed space belongs to the following word. */
export function labelLines(value: string, n: number, bases = textBases(value)): string[] | null {
  const lines = balancedLines(bases, n);
  if (!lines || bases === value) return lines;
  const words = value.matchAll(/[^ ]+/g);
  return lines.map((line) => line.replaceAll(/[^ ]+/g, () => words.next().value![0]));
}

/**
 * Wrap a room's name onto several lines when it does not fit its room on one and a
 * wrapped form does — the step `toScene` runs just before {@link relocateLabels}.
 *
 * Only a group marked `wrap` (a room's) with a name is considered, and only its TWO text
 * nodes are touched: the name (first) and the area figure (second), the order `room.render`
 * emits them in. "Fits" is measured by {@link freeRun} — on the room's own floor, clear of the
 * wall bands the relocation itself steers by — at the drawing's label size:
 *
 * - **The one-line name fits** its row's run (anywhere along it: the relocation slides a label
 *   along its row) → nothing is touched, so its bytes are exactly as before.
 * - Otherwise the fewest-line balanced breaks ({@link fewestLines}, {@link balancedLines})
 *   are tried, up to {@link WRAP_TRIES} line counts. A form fits when every line fits its
 *   own row's run centred where it is drawn, and the area figure, now under the last line, is
 *   no worse off than it was under the one-line name: it still fits if it did, and its run is
 *   no shorter if it did not (so it is never pushed into a wall).
 * - **No wrapped form fits** → nothing is touched: a label that overflows on one line is
 *   not made worse by stacking it.
 *
 * A wrapped name keeps its `at` (the middle of its lines is where the one-line name was
 * centred) and gains a `block`; the area figure moves down by half the added height, so it
 * stays one line-gap under the last line. A `label … at (x,y)` group wraps the same way
 * about its pinned anchor. The name as data never changes — only the drawn lines.
 *
 * The walls' bands, shared with the relocation (`walls`), are charged here when this step builds them
 * (card RM9.184); where `compile()`'s count stops there, no name is wrapped, and the relocation moves none.
 */
export function wrapLabels(
  nodes: SceneNode[],
  groups: readonly LabelGroup[],
  ir: ResolvedPlan,
  sizes: RenderSizes,
  walls: LabelWalls = labelWalls(ir),
): void {
  try {
    wrap(nodes, groups, sizes, walls);
  } catch (e) {
    if (!(e instanceof LabelStopSignal)) throw e;
  }
}

function wrap(nodes: SceneNode[], groups: readonly LabelGroup[], sizes: RenderSizes, walls: LabelWalls): void {
  let bands: GridIndex<BBox> | undefined;
  for (const g of groups) {
    if (!g.wrap) continue;
    const texts = labelTextIndices(nodes, g);
    if (texts.length !== 2) continue;
    const nameNode = nodes[texts[0]!]!;
    const areaNode = nodes[texts[1]!]!;
    const name = nameNode.prim;
    const area = areaNode.prim;
    if (name.t !== "text" || area.t !== "text" || name.block || name.rotate !== undefined) continue;
    if (!bands) {
      const clear = sizes.roomFont * CLEARANCE;
      const list = walls(chargeLabelSetup).map((b) => inflate(b, clear));
      bands = new GridIndex<BBox>(meanExtent(list));
      for (const b of list) bands.insert({ minX: b.x, minY: b.y, maxX: b.x + b.w, maxY: b.y + b.h }, b);
    }
    const x = name.at.x;
    const run = (y: number, h: number): [number, number] | null => freeRun(g.ring, bands!, x, y, h);
    const row = run(name.at.y, name.size);
    // Fits on one line (or stands on no floor at all, which no wrap can mend): untouched.
    if (!row || textWidth(name.value, name.size) <= runLength(row)) continue;

    const pitch = name.size * LABEL_LINE_PITCH;
    const { w: areaW, h: areaH } = textExtent(area);
    const areaRow = run(area.at.y, areaH);
    const areaFitted = centredIn(areaRow, x, areaW);
    // The widest a line centred on the anchor can be on the one-line row: where to start counting.
    const bases = textBases(name.value);
    const first = Math.max(2, fewestLines(bases, name.size, 2 * Math.min(x - row[0], row[1] - x)));
    for (let n = first; n < first + WRAP_TRIES; n++) {
      const lines = labelLines(name.value, n, bases);
      if (!lines) break;
      const mid = (n - 1) / 2;
      const fits = lines.every((line, i) =>
        centredIn(run(name.at.y + (i - mid) * pitch, name.size), x, textWidth(line, name.size)),
      );
      if (!fits) continue;
      const drop = mid * pitch;
      const areaRun = run(area.at.y + drop, areaH);
      if (areaFitted ? !centredIn(areaRun, x, areaW) : runLength(areaRun) < runLength(areaRow)) continue;
      nodes[texts[0]!] = { ...nameNode, prim: { ...name, block: { lines, pitch } } };
      nodes[texts[1]!] = { ...areaNode, prim: { ...area, at: pointAt(area.at.x, area.at.y + drop) } };
      break;
    }
  }
}

/**
 * What a label stands on rather than collides with: the floor and the walls, whose unioned
 * region boxes the whole building (the caller measures walls by {@link wallBands}), a roof and
 * the ground. A roof outline is the same trap as the wall region: its bounding box is the whole
 * building plus the eaves, so treating it as an obstacle would bury every label in the plan at
 * once and set the relocation pass loose on all of them. It is also nothing a label collides
 * WITH: an overhang is drawn above the plane the names are written on.
 *
 * The same argument, for the same reason, for the ground. A `fence` node's bounding box is its
 * whole run, often the entire site, and a balcony's rail ticks sit outside the building; neither
 * is something a room name can collide with. The surfaces themselves ride the `floor` pass; the
 * last test catches the rails and the fences, which ride `furniture`. The one TEXT the ground draws
 * there, the `DN` of an `outdoor` surface's steps, is not skipped: it is read like a stair's.
 *
 * A shown `route` (RM9.79) is read the same way, its label included: it is an overlay on the
 * drawing, and showing it must not move a room's name (`show` moves no `lint()` fact but the
 * sheet fit's).
 *
 * Note what is NOT skipped: an `outdoor` LABEL, which rides `labels` like a room's. Two names
 * printed on top of each other is exactly the collision this pass exists for, so a room label
 * does move off a terrace's name.
 */
export function underLabels(n: SceneNode): boolean {
  if (n.layer === "floor" || n.layer === "wallFill" || n.layer === "wallFace") return true;
  if (n.layerName === ROOF_LAYER) return true;
  if (n.layerName !== undefined && ROUTE_LAYERS.includes(n.layerName)) return true;
  return (
    n.layer !== "labels" && n.prim.t !== "text" && n.layerName !== undefined && OUTDOOR_LAYERS.includes(n.layerName)
  );
}

/** A text primitive. */
type TextPrim = Extract<ScenePrim, { t: "text" }>;

/** The tests {@link placeRouteLabels} may make over a whole plan, shared out by storey. */
export const MAX_ROUTE_LABEL_WORK = 1_000_000;

/**
 * Move each shown route's label (RM9.114) off the walls and the rooms' and `outdoor` surfaces'
 * names and area figures, as they finally stand. Every test reads turned rectangles, never their
 * boxes: the label's ink rectangle, grown by `LABEL_CLEAR` all round, against each wall band's
 * rectangle ({@link wallQuads}) and each name's ink rectangle. When the label where `routeLabelPrim`
 * puts it meets one of them, it takes the first of its later places ({@link routeLabelPlaces}, a
 * fixed list) whose grown rectangle meets none of them, crosses no shown route's line (its segments,
 * not its arrowheads) and no other route's arrowhead wing ({@link routeWings}, RM9.122 (3): a wing
 * reaches past the clearance kept from a line), meets no other route's label where it stands, and
 * whose ink box stays inside `bounds` (the drawing's extent) grown by the first place's ink: what the page margin and
 * the sheet fit already hold, so a move grows neither. A label already clear is not touched, so its
 * plan keeps its bytes; one with no clear place stays where it was. Every test, and every later
 * place, is counted against the storey's share of {@link MAX_ROUTE_LABEL_WORK} before it is made;
 * each label's rectangle is built once, so beyond the count the pass does a fixed amount per
 * label. Once the count runs out no place reads clear and no later place is built, so every label
 * left stays where it is. Replaces the
 * label's node, never edits it. Reported by no lint rule: `show route` is a drawing switch, and
 * `lint()` is the same whether a route is shown or not (`test/route-byte-identity.test.ts`).
 */
export function placeRouteLabels(
  nodes: SceneNode[],
  drawn: readonly { el: { kind: string }; to: number }[],
  ir: ResolvedPlan,
  sizes: RenderSizes,
  bounds: Box,
): void {
  let work = MAX_ROUTE_LABEL_WORK / (ir._storeyCount ?? 1);
  const g = LABEL_CLEAR * sizes.dimFont;
  const routes = drawn.filter((d) => d.el.kind === "route") as { el: RRoute; to: number }[];
  // A route that draws a label draws it last.
  const labelled = routes.filter((d) => routeLabelPrim(d.el, sizes));
  if (!labelled[0]) return;
  /** A text's ink rectangle (`w` its ink width), turned with it, grown by `d` all round. */
  const quad = (p: TextPrim, d = 0, w = inkExtent(p).w): Point[] => {
    const c = textBox(p, w).rect;
    const u = mul(sub(c[1]!, c[0]!), d / length(sub(c[1]!, c[0]!)));
    const v = mul(sub(c[3]!, c[0]!), d / length(sub(c[3]!, c[0]!)));
    return c.map((k, i) => add(add(k, i % 3 ? u : mul(u, -1)), i < 2 ? mul(v, -1) : v));
  };
  const meets = (q: Point[], all: Point[][], skip?: number): boolean =>
    all.some((o, i) => i !== skip && (--work < 0 || convexMeet(q, o)));
  const blocks = wallQuads(ir);
  for (const n of nodes) if (n.layer === "labels" && n.prim.t === "text") blocks.push(quad(n.prim));
  const lines = routes.flatMap(({ el }) => (el._shown ? el.points.slice(1).map((b, i) => [el.points[i]!, b]) : []));
  // The other routes' arrowhead wings, which reach half a text height off their lines, past the
  // clearance a label keeps from a line (RM9.122 (3)); a route's own are left out, as its strokes are.
  const wings: Point[][] = [];
  const wingOf: RRoute[] = [];
  for (const { el } of routes)
    for (const w of routeWings(el, sizes)) {
      wings.push(w);
      wingOf.push(el);
    }
  /** Does `q` meet a wing of a route other than `own`? Every wing read is counted, its own included. */
  const meetsWing = (q: Point[], own: RRoute): boolean =>
    wings.some((o, k) => --work < 0 || (wingOf[k] !== own && convexMeet(q, o)));
  // Each label's rectangle where it stands, built once and replaced when it moves.
  const marks = labelled.map((d) => quad(nodes[d.to - 1]!.prim as TextPrim));
  for (const [i, { el, to }] of labelled.entries()) {
    const node = nodes[to - 1]!;
    const today = node.prim as TextPrim;
    // Every place has the same text, so one ink width serves them all.
    const w = inkExtent(today).w;
    if (!meets(quad(today, g, w), blocks) || work < 0) continue;
    const t = textBox(today, w).box;
    const hull = { ...bounds };
    grow(hull, pointAt(t.minX, t.minY));
    grow(hull, pointAt(t.maxX, t.maxY));
    const places = routeLabelPlaces(el, sizes);
    places.next();
    // Each later place is counted before it is built.
    while (--work >= 0) {
      const { value: p, done } = places.next();
      if (done) break;
      const b = textBox(p, w).box;
      if (b.minX < hull.minX || b.minY < hull.minY || b.maxX > hull.maxX || b.maxY > hull.maxY) continue;
      const q = quad(p, g, w);
      if (!meets(q, blocks) && !meets(q, lines) && !meetsWing(q, el) && !meets(q, marks, i)) {
        nodes[to - 1] = { ...node, prim: p };
        marks[i] = quad(p, 0, w);
        break;
      }
    }
  }
}

/**
 * Move each labelled area's name + area text off whatever is drawn under it.
 *
 * Mutates `nodes` in place (replacing, never editing, the text nodes it moves), which is
 * safe: every node in the list was freshly built by this `toScene` call. Groups are
 * visited in {@link plotOrder}, never element order, and each placed label becomes an obstacle
 * for the next, so two labels can never be relocated onto each other; an authored label is one from
 * the first turn. An `outdoor` surface takes its turn among the rooms, by the same order.
 *
 * `work`, when given, counts every place scored (`labelRelocations`, `src/compile-work.ts`); an
 * out-parameter only.
 *
 * Every read is charged to the drawing's meter before it is made (`chargeDraw`, count 3,
 * `MAX_LABEL_WORK`, `src/draw-meter.ts`; card RM9.152): the nodes and texts read to set up, each place
 * scored and its fit on the floor, each floor test, each sum's grid cells, entries and terms
 * ({@link BoxSums}), each chain or edge span read (`src/label-fit.ts`) and the gaps the chains leave.
 * The walls' bands, the boxes' mean extents and the spans' index are charged before they are built,
 * past a fixed number of free reads a storey (`chargeLabelSetup`, card RM9.184).
 * `lint()`'s own drawing stops at the cap, and its annotation rules skip the storey. `compile()`'s
 * relocation stops there (card RM9.178): the meter throws a `LabelStopSignal` before the read that
 * would cross it, caught here, so every label not yet moved stays where it is drawn, its default
 * spot, and the rest of the drawing is drawn as before. Labels take their turns in {@link plotOrder},
 * and a group's texts move only once its turn is paid for in full, so which labels moved depends on
 * the plan alone. A count, never a time.
 *
 * `chains`, when given, counts the `dims auto` chain spans run through a text (card SR7.74b). A
 * group marked `offChains` then also moves when a chain's line or tick runs through one of its
 * texts where it is drawn, and each place it tries pays {@link W_CHAIN} per span through each text
 * there, so a place clear of every chain is found when the lattice, or a cell the chains leave on
 * its ground (see the search below), holds one. A line is not an area,
 * so it is no box among the obstacles (see {@link primBBox}); it is read by the line test itself, on
 * each text as it would be drawn there. Every other group scores exactly as without it.
 *
 * A group's `edges` (a surface's own outline and railings, card SR7.74k) are read by the same line
 * test, never scored: when one runs through a text where the search left the label, or where it is
 * drawn when nothing else moved it, the label moves to the best-scored place none runs through that
 * is no more crowded (see the relief below), if there is one. A group without `edges` places as
 * without them.
 */
export function relocateLabels(
  nodes: SceneNode[],
  groups: readonly LabelGroup[],
  ir: ResolvedPlan,
  sizes: RenderSizes,
  work?: CompileWork,
  chains?: ChainLines,
  walls: LabelWalls = labelWalls(ir),
): void {
  try {
    relocate(nodes, groups, walls, sizes, work, chains);
  } catch (e) {
    if (!(e instanceof LabelStopSignal)) throw e;
  }
}

/** {@link relocateLabels}, unwound by a `LabelStopSignal` when `compile()`'s relocation reaches its cap. */
function relocate(
  nodes: SceneNode[],
  groups: readonly LabelGroup[],
  walls: LabelWalls,
  sizes: RenderSizes,
  work?: CompileWork,
  chains?: ChainLines,
): void {
  if (groups.length === 0) return;
  const clear = sizes.roomFont * CLEARANCE;
  const pay = payLabels;
  // Every read below is charged before it is made (card RM9.152): here the groups' nodes, read three
  // times over (their own set, their texts' boxes, the plot order's keys), and every node of the
  // drawing; each node boxed as an obstacle and each text measured is charged as it is read.
  pay(groups.length);
  let groupNodes = 0;
  for (const g of groups) groupNodes += Math.max(0, g.to - g.from);
  pay(3 * groupNodes + nodes.length);

  // Nodes a room contributed are not obstacles to their own room; the label text is
  // tracked as a sequentially-placed rect below, and the floor fill is what the label
  // sits ON.
  const own = new Set<number>();
  for (const g of groups) for (let i = g.from; i < g.to; i++) own.add(i);

  // Walls come from the IR, per segment (`wallBands`).
  const obstacleList: BBox[] = walls(chargeLabelSetup).map((b) => inflate(b, clear));
  // Everything else that is already drawn: furniture and its labels, door leaves and
  // swings, window panes, opening covers, stair/elevator symbols, axis bubbles and —
  // the reason this pass runs where it does — the `dims auto` numbers. `floor` is what
  // a label sits on, and the wall passes were handled above.
  for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i]!;
    // The word of a surface's own steps (`DN`) stands where it is drawn, so the surface's name keeps off it too.
    if (own.has(i) && !(n.layer === "furniture" && n.prim.t === "text")) continue;
    if (underLabels(n)) continue;
    pay(primReads(n.prim));
    const b = obstacleBox(n);
    if (b) obstacleList.push(inflate(b, clear));
  }

  const obstacles = new BoxSums(meanExtent(obstacleList, chargeLabelSetup), pay);
  for (const b of obstacleList) obstacles.push(b);
  // The placed labels' grid is sized from the label texts as drawn now (speed only).
  const labelBoxes: BBox[] = [];
  for (const g of groups) {
    for (let i = g.from; i < g.to; i++) {
      const n = nodes[i]!;
      if (n.layer === "labels") pay(textChars(n.prim));
      const b = n.layer === "labels" && n.prim.t === "text" ? labelBox(n.prim) : null;
      if (b) labelBoxes.push(b);
    }
  }
  const placed = new BoxSums(meanExtent(labelBoxes, chargeLabelSetup), pay);
  const probes = new Map<string, Probe[]>();
  /** The fractions of `rect` buried in obstacles and in placed labels, the placed sum
   *  continued from where `probe` last stood. */
  const crowd = (rect: BBox, probe: Probe): { obstacles: number; placed: number } => {
    probe.obstacles ??= obstacles.sum(rect);
    probe.placed = placed.sum(rect, probe.placedN, probe.placed);
    probe.placedN = placed.boxes.length;
    return { obstacles: buried(rect, probe.obstacles), placed: buried(rect, probe.placed) };
  };
  pay(sortReads(groups.length) * ORDER_READS);
  const order = plotOrder(nodes, groups);
  // An authored label (`label "…" at (x,y)`) never moves, so it stands where it is drawn from the
  // first turn: a label that takes its turn before it must not be placed over it (card AL3a).
  for (const g of order) {
    if (!g.fixed) continue;
    let rect: BBox | null = null;
    pay(1 + g.to - g.from);
    for (let i = g.from; i < g.to; i++) {
      const n = nodes[i]!;
      if (n.layer === "labels") pay(textChars(n.prim));
      const b = n.layer === "labels" && n.prim.t === "text" ? labelBox(n.prim) : null;
      if (b) rect = rect ? unionBBox(rect, b) : b;
    }
    if (rect) placed.push(rect);
  }
  for (const g of order) {
    pay(1 + Math.max(0, g.to - g.from));
    const texts = labelTextIndices(nodes, g);
    if (texts.length === 0) continue;
    let rect0: BBox | null = null;
    // Pay for the text before measuring it. Moving the anchor cannot change either width.
    const measured: { prim: TextPrim; width: number }[] = [];
    let inkW = 0;
    let chars = 0;
    for (const i of texts) chars += textChars(nodes[i]!.prim);
    pay(chars);
    for (const i of texts) {
      const prim = nodes[i]!.prim;
      if (prim.t !== "text") continue;
      const width = inkExtent(prim).w;
      measured.push({ prim, width });
      inkW = Math.max(inkW, width);
      const b = labelBox(prim, width);
      if (b) rect0 = rect0 ? unionBBox(rect0, b) : b;
    }
    if (!rect0) continue;

    // An explicit `label "…" at (x,y)` is the author's decision and is never overruled —
    // it is also the anchor `W_ROOM_LABEL_OUTSIDE` reports on, so moving it would make
    // that diagnostic describe a position nothing is drawn at. (`outdoor` has no such
    // clause, so its groups are never `fixed`; the field is the room's.) It was placed before the
    // first turn.
    if (g.fixed) continue;

    const { ring, anchor } = g;
    pay((6 + 2 * ring.length) * SIG_READS);
    // Probe 1 is the trigger and the incumbent, the same box read once (card RM9.183), 2 + k the k-th
    // lattice point.
    let sig = `${numKey(rect0.x)},${numKey(rect0.y)},${numKey(rect0.w)},${numKey(rect0.h)}|${numKey(anchor.x)},${numKey(anchor.y)}|`;
    for (const p of ring) sig += `${numKey(p.x)},${numKey(p.y)};`;
    let mine = probes.get(sig);
    if (!mine) {
      mine = [];
      probes.set(sig, mine);
    }
    const probe = (k: number): Probe => (mine[k] ??= { placed: 0, placedN: 0 });

    // The chain spans through the group's texts moved by (dx, dy), each text moved as the move
    // below draws it, so the place read is the place drawn (card SR7.74b).
    const lines = g.offChains ? chains : undefined;
    /** The spans of `reader` through the group's texts moved by (dx, dy). */
    const through = (reader: ChainLines, dx: number, dy: number): number => {
      let n = 0;
      pay(texts.length);
      for (const { prim, width } of measured) {
        const moved = dx === 0 && dy === 0 ? prim : { ...prim, at: pointAt(prim.at.x + dx, prim.at.y + dy) };
        n += reader.through(moved, width);
      }
      return n;
    };
    const crossed = (dx: number, dy: number): number => through(lines!, dx, dy);
    // The surface's own edge lines through its texts (card SR7.74k): read apart from the score, so
    // they move a label only to a place clear of them that is no more crowded (the relief below).
    const edges = g.edges;
    const onEdges = (dx: number, dy: number): number => through(edges!, dx, dy);

    const trigger = crowd(rect0, probe(1));
    // Whether the lattice (and the chain gaps) are searched: the label is buried or a chain runs
    // through it. A label clear of both but crossed by its own edge lines is only given the relief.
    const searched = !(trigger.obstacles + trigger.placed <= COLLIDE_MIN && (!lines || crossed(0, 0) === 0));
    if (!searched && (!edges || onEdges(0, 0) === 0)) {
      placed.push(rect0);
      continue;
    }

    pay(ring.length + texts.length + chars);
    const bb = polygonBounds(ring);
    const diag = Math.max(1, Math.hypot(bb.w, bb.h));
    const rectAt = (p: Point): BBox => shiftBBox(rect0, p.x - anchor.x, p.y - anchor.y);
    const score = (p: Point, preference: number, pr: Probe): number => {
      if (work) work.labelRelocations++;
      pay(SCORE_READS + SCORE_RING_READS * ring.length);
      const rect = rectAt(p);
      const c = crowd(rect, pr);
      const outside = rectInsidePolygon(rect, ring) ? 0 : W_OUTSIDE;
      const s = preference + outside + crowding(c);
      lastCrowd = outside + crowding(c);
      if (!lines) return s;
      lastCrossed = crossed(p.x - anchor.x, p.y - anchor.y);
      lastClear = lastCrossed === 0 && c.obstacles + c.placed <= COLLIDE_MIN;
      lastCrowd += W_CHAIN * lastCrossed;
      return s + W_CHAIN * lastCrossed;
    };
    /** The chain spans through the texts at the place {@link score} read last, and whether that
     *  place is clear (no chain through it, and under the trigger's share buried). */
    let lastCrossed = 0;
    let lastClear = false;
    /** How crowded the place {@link score} read last is: its score but the distance preference. */
    let lastCrowd = 0;
    const preferenceAt = (p: Point): number => 1 + (distanceBetween(p, anchor) / diag) * W_DISTANCE;

    // The incumbent is candidate zero and carries preference 0, so it wins every tie.
    let best = anchor;
    let bestScore = score(anchor, 0, probe(1));
    const anchorCrossed = lastCrossed;
    let bestCrossed = lastCrossed;
    let bestClear = lastClear;
    let bestCrowd = lastCrowd;
    // How far off its floor the label already stands, the most a place may be. The slack is for
    // the clip's own rounding: two places the same distance off must read as equal. Every text
    // of a group is centred on one line, so the widest text is the block's width.
    const inkRect = inkOf(rect0, inkW);
    const offFloor = rectAreaOutside(inkRect, ring) + inkRect.w * inkRect.h * 1e-9;
    /** The place passes the filters every candidate does: on the ring, and no further off it than the label stands. */
    const onFloor = (p: Point): boolean => {
      pay(FLOOR_READS + FLOOR_RING_READS * ring.length);
      return pointInPolygon(p.x, p.y, ring) && !(rectAreaOutside(inkOf(rectAt(p), inkW), ring) > offFloor);
    };
    /**
     * Where the block is centred in each cell the given line spans leave across the ring's extent
     * (`bb`, its bounding box, not its outline): in each gap between two horizontal lines (or a
     * line and the extent's edge), centred in each run along it that no obstacle, placed label or
     * stroke of the spans stands in; and the same down each gap between two vertical lines. At most
     * {@link MAX_CHAIN_GAPS} gaps per axis and runs per gap, the first ones in order along the axis.
     */
    const cellPlaces = (spans: readonly { line: BBox; strokes: readonly BBox[] }[]): Point[] => {
      let strokeCount = 0;
      for (const s of spans) strokeCount += s.strokes.length;
      pay(spans.length + strokeCount);
      const strokes = spans.flatMap((s) => s.strokes);
      const across = (band: BBox, alongX: boolean): ((b: BBox) => [number, number] | null) =>
        alongX
          ? (b) => (b.y < band.y + band.h && b.y + b.h > band.y ? [b.x, b.x + b.w] : null)
          : (b) => (b.x < band.x + band.w && b.x + b.w > band.x ? [b.y, b.y + b.h] : null);
      const inBand = (band: BBox): BBox[] => {
        const met = [...obstacles.meeting(band), ...placed.meeting(band)];
        pay(met.length + strokes.length);
        return [...met, ...strokes];
      };
      const places: Point[] = [];
      pay(2 * spans.length + sortReads(spans.length));
      const rows = gapCentres(
        spans.map((s) => s.line),
        (b) => (b.w >= b.h ? [b.y, b.y + b.h] : null),
        bb.y,
        bb.y + bb.h,
        rect0.y,
        rect0.y + rect0.h,
      );
      for (const dy of rows) {
        const band: BBox = rectangle(bb.x, rect0.y + dy, bb.w, rect0.h);
        const inside = inBand(band);
        pay(2 * inside.length + sortReads(inside.length));
        const runs = gapCentres(inside, across(band, true), bb.x, bb.x + bb.w, rect0.x, rect0.x + rect0.w);
        for (const dx of runs) places.push(pointAt(anchor.x + dx, anchor.y + dy));
      }
      pay(2 * spans.length + sortReads(spans.length));
      const columns = gapCentres(
        spans.map((s) => s.line),
        (b) => (b.h > b.w ? [b.x, b.x + b.w] : null),
        bb.x,
        bb.x + bb.w,
        rect0.x,
        rect0.x + rect0.w,
      );
      for (const dx of columns) {
        const band: BBox = rectangle(rect0.x + dx, bb.y, rect0.w, bb.h);
        const inside = inBand(band);
        pay(2 * inside.length + sortReads(inside.length));
        const runs = gapCentres(inside, across(band, false), bb.y, bb.y + bb.h, rect0.y, rect0.y + rect0.h);
        for (const dy of runs) places.push(pointAt(anchor.x + dx, anchor.y + dy));
      }
      return places;
    };
    if (searched) {
      let k = 2;
      for (const fy of FRACTIONS) {
        for (const fx of FRACTIONS) {
          const p: Point = pointAt(bb.x + bb.w * fx, bb.y + bb.h * fy);
          const slot = k++;
          if (!onFloor(p)) continue;
          const s = score(p, preferenceAt(p), probe(slot));
          if (s < bestScore) {
            bestScore = s;
            best = p;
            bestCrossed = lastCrossed;
            bestClear = lastClear;
            bestCrowd = lastCrowd;
          }
        }
      }
      // A label a chain runs through, where it is drawn or at the best place so far, that the
      // lattice left without a clear place (card SR7.74b). The chains stand in tiers a little more
      // than a label's height apart, finer than the lattice's step, and their figures and ticks
      // stand in the gaps between, so the label is also tried in each cell they leave
      // ({@link cellPlaces}), by the same filters and the same score as the lattice.
      if (lines && (anchorCrossed > 0 || bestCrossed > 0) && !bestClear) {
        // These places depend on the labels placed so far, so they are not one group's places for
        // another with its signature: each is summed afresh, never from a remembered probe.
        for (const p of cellPlaces(lines.near(bb))) {
          if (!onFloor(p)) continue;
          const s = score(p, preferenceAt(p), { placed: 0, placedN: 0 });
          if (s < bestScore) {
            bestScore = s;
            best = p;
            bestCrowd = lastCrowd;
          }
        }
      }
    }
    // The relief (card SR7.74k): a surface's own edge lines (its outline, its railings) still run
    // through its label where the search left it. The label moves to the best-scored place, of the
    // incumbent, the lattice and the cells the chains and its own lines leave together, that no
    // edge line runs through and that is no more crowded than where it stands: no worse by the
    // score but the distance preference (buried in what is drawn and in placed labels, off its
    // floor, crossed by chains). With none, it stays.
    if (edges && onEdges(best.x - anchor.x, best.y - anchor.y) > 0) {
      const limit = bestCrowd;
      let relief: Point | undefined;
      let reliefScore = Infinity;
      const tryPlace = (p: Point, preference: number, pr: Probe): void => {
        const s = score(p, preference, pr);
        if (!(lastCrowd <= limit && s < reliefScore) || onEdges(p.x - anchor.x, p.y - anchor.y) !== 0) return;
        relief = p;
        reliefScore = s;
      };
      tryPlace(anchor, 0, probe(1));
      let k = 2;
      for (const fy of FRACTIONS) {
        for (const fx of FRACTIONS) {
          const p: Point = pointAt(bb.x + bb.w * fx, bb.y + bb.h * fy);
          const slot = k++;
          if (onFloor(p)) tryPlace(p, preferenceAt(p), probe(slot));
        }
      }
      for (const p of cellPlaces([...(lines ? lines.near(bb) : []), ...edges.near(bb)]))
        if (onFloor(p)) tryPlace(p, preferenceAt(p), { placed: 0, placedN: 0 });
      if (relief) best = relief;
    }

    const dx = best.x - anchor.x;
    const dy = best.y - anchor.y;
    // The last charge of the turn, before the texts move: past the cap they stay where they are drawn.
    placed.push(shiftBBox(rect0, dx, dy));
    if (dx !== 0 || dy !== 0) {
      for (const i of texts) {
        const n = nodes[i]!;
        if (n.prim.t !== "text") continue;
        nodes[i] = { ...n, prim: { ...n.prim, at: pointAt(n.prim.at.x + dx, n.prim.at.y + dy) } };
      }
    }
  }
}

/**
 * The groups in the order the relocation takes them: by the anchor's y, then its x (the order
 * `fitLabels` takes its turns in), each read on a micrometre grid ({@link snap}), then the texts as
 * drawn, then a room's label before a surface's, then the texts' sizes, then the ring vertex by
 * vertex, then an authored label after a placed one. Read off the plan, never the source, so the same
 * rooms written in any order take the same turns. Only two groups alike in all of that, which draw
 * the same texts at the same size at the same place in the same ring, keep their element order
 * between them (the sort is stable).
 * Exported for the relocation's oracle (`test/label-placement-oracle.test.ts`), which takes its turns
 * the same way.
 */
export function plotOrder(nodes: readonly SceneNode[], groups: readonly LabelGroup[]): LabelGroup[] {
  const keyed = groups.map((g) => {
    const texts: string[] = [];
    const sizes: number[] = [];
    for (let i = g.from; i < g.to; i++) {
      const prim = nodes[i]!.prim;
      if (nodes[i]!.layer === "labels" && prim.t === "text") {
        texts.push(prim.value);
        sizes.push(prim.size);
      }
    }
    return { g, texts, sizes };
  });
  keyed.sort((a, b) => {
    const pa = a.g.anchor;
    const pb = b.g.anchor;
    return (
      snap(pa.y) - snap(pb.y) ||
      snap(pa.x) - snap(pb.x) ||
      strings(a.texts, b.texts) ||
      Number(!a.g.wrap) - Number(!b.g.wrap) ||
      numbers(a.sizes, b.sizes) ||
      ring(a.g.ring, b.g.ring) ||
      Number(a.g.fixed) - Number(b.g.fixed)
    );
  });
  return keyed.map((k) => k.g);
}

/**
 * A coordinate on a micrometre grid, for ordering only: two points the same in exact arithmetic
 * can be computed a rounding error apart (a label point of a ring moved by a decimal offset), and
 * must sort as equal so the next key decides, the same on every copy of the plan.
 */
const snap = (v: number): number => Math.round(v * 1e3);

/** Two lists of numbers, element by element, then by length. */
function numbers(a: readonly number[], b: readonly number[]): number {
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    const d = a[i]! - b[i]!;
    if (d !== 0) return d;
  }
  return a.length - b.length;
}

/** Two lists of strings, element by element by code unit, then by length. */
function strings(a: readonly string[], b: readonly string[]): number {
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    if (a[i]! < b[i]!) return -1;
    if (a[i]! > b[i]!) return 1;
  }
  return a.length - b.length;
}

/** Two rings, vertex by vertex (x, then y), then by length. */
function ring(a: readonly Point[], b: readonly Point[]): number {
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    const d = snap(a[i]!.x) - snap(b[i]!.x) || snap(a[i]!.y) - snap(b[i]!.y);
    if (d !== 0) return d;
  }
  return a.length - b.length;
}
