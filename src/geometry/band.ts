/**
 * The **band** of a wall: its two faces, its corners and its caps, as exact edge loops.
 *
 * A wall's solid has always been available as an area (`segmentSolid` gives the
 * square-capped rectangle of a straight run and the tessellated ring of a curve), but
 * only per SEGMENT — which is why two segments of the same wall draw a face line
 * straight through their shared corner. This module produces the whole wall as one
 * closed boundary instead, mitred at every interior vertex, with true arcs where the
 * wall curves. `./joinery.ts` then intersects bands with each other to remove the lines
 * that fall inside a neighbouring wall.
 *
 * For a door crossing a joint, the step meter charges FOLLOW_WORK before each
 * segment visit in pastEnd, up to MAX_SEGMENTS_ACROSS in each direction.
 * Drawing the cut itself uses the drawing meter.
 *
 * ## The edge vocabulary
 *
 * An {@link EdgeLoop} is a closed sequence of {@link Edge}s — a straight `line` or a
 * true `arc` — where **consecutive edges share the same interned `Point` OBJECT**, not
 * merely equal coordinates. That identity is the whole point: the joinery layer chains
 * sub-edges by vertex key, and a corner that arrives from two directions as two
 * near-equal-but-distinct points is a corner the chainer cannot close. {@link PointInterner}
 * is the single place a positional tolerance is applied ({@link SNAP_MM}, via a
 * quantised key — see its comment for why that number and not a finer one); nothing
 * downstream compares coordinates with an epsilon of its own.
 *
 * ## The offset-sign convention, and how it is pinned
 *
 * A side is `σ ∈ {+1, −1}`, meaning `σ·h` along `perp(direction of travel)` — the
 * y-down screen rotation `../geometry.js`'s `normal()` applies. For a straight run that
 * is a plain translation. For an arc it is a CONCENTRIC offset, and the radius change
 * depends on which side of travel the centre is: travelling clockwise keeps the centre
 * on `+perp`, so moving along `+perp` moves TOWARD the centre. Hence
 *
 *     δ = −sign(sweep) · σ · h
 *
 * and the test that pins it is not an assertion about `δ` but about CONTINUITY: the
 * `σ = +1` face of a straight segment and of a tangent-continuous arc that follows it
 * must be one unbroken curve. Get the sign backwards and the two faces jump `2h` apart
 * at the join, which that test sees and a golden SVG would not.
 *
 * ## Mitre or bevel
 *
 * At an interior vertex the two adjacent faces on a side are extended to their meeting
 * point `M` (line–line, line–circle or circle–circle, all closed form in
 * `./intersect.js`; the nearest candidate to the original vertex wins). A mitre grows as
 * `1/sin(θ/2)`, so an acute joint shoots a needle out of the building: past
 * `MITER_LIMIT · h` — the same cap `scene.ts` puts on the stroke join, so the fill and
 * the stroke agree about where a spike stops — the corner is BEVELLED instead, keeping
 * both faces at their own offset endpoints and inserting a straight edge between them.
 * A tangent-continuous join mitres at a point that already IS both endpoints, so no
 * bevel edge appears; a zero-length bevel is dropped rather than emitted.
 *
 * ## Deliberate difference from `arcBandRing`
 *
 * `arcBandRing` caps a lone curved segment by MOVING its first and last tessellated
 * vertices out along the end tangents. That is a tessellation artifact — the first chord
 * then runs from the cap point to the second vertex, cutting the corner. Here the same
 * construction is expressed exactly: a straight cap TAIL of length `h` along the tangent,
 * then the full offset arc. The cap points are identical; the curve between them is a
 * real arc rather than a polyline whose first chord has been dragged. A lone STRAIGHT
 * segment, by contrast, reproduces `segmentRectangle`'s four points exactly — as a
 * cycle; see the orientation law on {@link wallBand} for why the direction is normalised.
 */

import { distanceBetween, midpointOf, pointAt, translated } from "../algebra/coordinates.js";
import type { Point } from "../ast.js";
import type { Arc, ArcOpeningSpan } from "./arc.js";
import { wallEndsOf } from "../ir/side-tables.js";
import {
  arcAngleOffset,
  arcExtremes,
  arcOffset,
  arcOpeningSpan,
  type JambForm,
  jambHalf,
  jambsFit,
  arcPointAt,
  arcTangentAt,
  arcTessellate,
  polarPoint,
} from "./arc.js";
import type { WallLike, WallSegment } from "../geometry.js";
import { chargeSteps } from "../expr.js";
import { distPointToWallSegment, mixedJambs, onWallReach, segBox, segmentLength, segmentsOfWall } from "../geometry.js";
import type { GridBox } from "./grid-index.js";
import { MITER_LIMIT } from "../scene.js";
import { chargeDraw } from "../draw-meter.js";
import type { Vec2 } from "./intersect.js";
import {
  arcParamSigned,
  circleCircle,
  cross2,
  dot2,
  lineCircleParams,
  meetLines,
  perp,
  rayCrossingArc,
  rayCrossingLine,
  reverseArc,
  sub2,
  unit2,
} from "./intersect.js";
import { cross3 } from "./polygon.js";
import { pushAll } from "../many.js";

/* ---------------------------------------------------------------------------
 * Edges and loops
 * ------------------------------------------------------------------------- */

/** One boundary edge: a straight run, or a true circular arc (exact signed sweep). */
export type Edge = { t: "line"; a: Point; b: Point } | { t: "arc"; arc: Arc };

/**
 * A closed boundary. The closing edge is present (edge `n−1` ends where edge `0`
 * starts); consecutive edges share the same interned `Point` object. A full circle is a
 * legal single-edge loop, with `a === b`.
 */
export type EdgeLoop = Edge[];

/** What an opening removes; `straight` when it follows an arc's wall onto a straight run, whose faces are lines beside the jambs. */
export type CutLoop = EdgeLoop & { straight?: true };

/** The point an edge starts at. */
export const edgeStart = (e: Edge): Point => (e.t === "line" ? e.a : e.arc.a);
/** The point an edge ends at. */
export const edgeEnd = (e: Edge): Point => (e.t === "line" ? e.b : e.arc.b);

/** Run length of an edge: arc length for a curve, never its chord. */
export const edgeLength = (e: Edge): number =>
  e.t === "arc" ? Math.abs(e.arc.r * e.arc.sweep) : distanceBetween(e.b, e.a);

/** The point halfway ALONG an edge (by arc length for a curve, not by chord). */
export function edgeMid(e: Edge): Point {
  if (e.t === "arc") return arcPointAt(e.arc, 0.5);
  return midpointOf(e.a, e.b);
}

/** Unit direction of travel at `p` along an edge — the chord for a line, the tangent for an arc. */
export function edgeTangentAt(e: Edge, p: Point): Vec2 {
  return e.t === "arc" ? arcTangentAt(e.arc, p) : unit2(sub2(e.b, e.a));
}

/** Is this edge degenerate (zero length, or a zero sweep)? */
export function edgeIsNull(e: Edge): boolean {
  if (e.t === "arc") return !(e.arc.r > 0) || e.arc.sweep === 0;
  return e.a === e.b || (e.a.x === e.b.x && e.a.y === e.b.y);
}

/** The edge reversed: a line's ends swapped, an arc's sweep negated. */
export function reverseEdge(e: Edge): Edge {
  if (e.t === "line") return { t: "line", a: e.b, b: e.a };
  const arc = e.arc;
  return {
    t: "arc",
    arc: { center: arc.center, r: arc.r, a: arc.b, b: arc.a, sweep: -arc.sweep, start: arc.start + arc.sweep },
  };
}

/** The loop traversed the other way round — every edge reversed, in reverse order. */
export const reverseLoop = (loop: EdgeLoop): EdgeLoop => loop.map(reverseEdge).reverse();

/* ---------------------------------------------------------------------------
 * Point interning
 * ------------------------------------------------------------------------- */

/**
 * Quantisation of the interner's key: **a hundredth of a millimetre** — exactly `fmt2`'s
 * own output resolution, so *two points that print identically are one point*.
 *
 * This number is a robustness decision, not a rounding preference, and it was MEASURED
 * rather than guessed. Coordinates run to `1e4` mm at building scale, so plain double
 * arithmetic is good to about `1e-8` mm, which would suggest a far finer key. But a
 * near-tangent or very oblique crossing amplifies that error by a SQUARE ROOT - the
 * intersection's discriminant is near zero, so its two roots separate by the square root
 * of it. Three configurations measured while building this layer produced, where geometry
 * has exactly ONE crossing, two points **1e-5 mm** apart (an arc whose radius barely
 * exceeded half its chord), **7e-4 mm** apart (a 240 mm run capping into a 120 mm curved
 * one) and **1e-3 mm** apart (a curved band grazing a straight one's corner). At any
 * finer key each of those is two vertices, and the split phase then emits a spurious edge
 * a fraction of a micron long between them - which leaves the boundary graph with an odd
 * vertex and the chainer with a chain that cannot close.
 *
 * `0.01` mm is the resolution the DRAWING itself has: every coordinate that reaches a
 * backend goes through `fmt2`, which rounds to two decimals. So nothing this fuses could
 * ever have been drawn as two distinct points. It is also four orders below the thinnest
 * feature architecture contains, and exact on integers (`Math.round(n * 100)` is exact
 * for every coordinate a plan can hold), so a rectilinear plan's vertices are untouched.
 */
const KEY_SCALE = 1e2;

/**
 * The distance below which two points are the SAME vertex, in millimetres - the single
 * positional tolerance of the whole joinery layer.
 *
 * It is the cell size times **root 2, rounded up**, and that relation is load-bearing
 * rather than decorative: two points that share a key can be up to a cell DIAGONAL
 * apart, so a fuse radius smaller than the diagonal lets `pointKey` say "same" about two
 * points the interner kept distinct. Downstream that is not a rounding difference - the
 * chainer keys vertices by `pointKey`, so it read a 0.014 mm edge as a self-loop and
 * emitted it as a one-edge "loop" of its own. With this relation, **same key implies
 * same object**, and the two notions of identity cannot disagree.
 *
 * Exported so a consumer or a test DERIVES it rather than retyping it.
 */
export const SNAP_MM = 1.5 / KEY_SCALE;

/**
 * How many key cells either side of a point's own the interner scans: enough that EVERY point
 * within {@link SNAP_MM} is seen. Two coordinates `d` apart round to cells at most
 * `floor(d · KEY_SCALE) + 1` apart, so at `SNAP_MM = 0.015` and `0.01` mm cells that is 2. A ring
 * of 1 (the 3 x 3 block) missed a pair 0.005-0.015 mm apart whose roundings fell two cells apart,
 * which then never fused (RM8.1d).
 */
const SNAP_RING = Math.floor(SNAP_MM * KEY_SCALE) + 1;

/** Positional key of a point, at {@link SNAP_MM}, with `−0` normalised to `0`. */
export function pointKey(p: Point): string {
  const x = Math.round(p.x * KEY_SCALE);
  const y = Math.round(p.y * KEY_SCALE);
  return `${x === 0 ? 0 : x}|${y === 0 ? 0 : y}`;
}

/**
 * The single place a positional tolerance lives.
 *
 * Two points within the fuse radius (normally {@link SNAP_MM}) are the SAME vertex, and the first one registered
 * is the object every later caller gets back — so registration order is the canonical order,
 * and it is deterministic because the joinery layer registers in a fixed tag order.
 * Downstream code compares vertices by object identity or by the interner's key, never by
 * subtracting coordinates and picking an epsilon.
 */
export class PointInterner {
  // A finer split keeps the same relationship between cell size and fuse radius.
  constructor(private readonly precision = 1) {}

  get fuse(): number {
    return SNAP_MM / this.precision;
  }

  key(p: Point): string {
    return this.precision === 1 ? pointKey(p) : pointKey(pointAt(p.x * this.precision, p.y * this.precision));
  }

  /**
   * Registered points by CELL, each list in registration order. Keyed by the two integer
   * cell coordinates, nested, so a lookup allocates no string; `Map` compares with
   * SameValueZero, so `-0` and `0` are one cell, as they were under the old `"x|y"` text.
   */
  private readonly cells = new Map<number, Map<number, Array<{ p: Point; ord: number }>>>();
  private next = 0;

  /**
   * The canonical object for this position, registering it if it is new.
   *
   * The lookup scans the point's own cell **and every cell within {@link SNAP_RING}** of it
   * (a 5 x 5 block), not just its own. That is the difference between "rounds to the same
   * cell" and "is within `SNAP_MM`", and it is not a refinement — a cell-only lookup leaves
   * two points 0.0099 mm apart distinct whenever they straddle a cell boundary, which
   * measured out as a 0.01 mm sliver edge between two adjacent keys and a chain that could
   * not close; a 3 x 3 block left two points 0.005-0.015 mm apart distinct whenever their
   * roundings fell two cells apart. Among the candidates within `SNAP_MM` the
   * EARLIEST-registered wins, so the answer depends on the caller's registration order and
   * not on which neighbour the scan reached first. That is the earliest, not the NEAREST: the
   * wider block also changed which point some queries fuse to. With A = (0.0049, 0) registered
   * before B = (0.0205, 0), the query (0.015, 0) is within SNAP_MM of both; the 3 x 3 block
   * saw only B and returned it, the 5 x 5 block sees A too and returns A, the farther one.
   * Still deterministic, and no plan of the corpus moved (RM8.1d), but a plan with points that
   * close together can join differently than before.
   */
  get(p: Point): Point {
    const cx = Math.round(p.x * this.precision * KEY_SCALE);
    const cy = Math.round(p.y * this.precision * KEY_SCALE);
    let best: { p: Point; ord: number } | null = null;
    for (let dx = -SNAP_RING; dx <= SNAP_RING; dx++) {
      const col = this.cells.get(cx + dx);
      if (!col) continue;
      for (let dy = -SNAP_RING; dy <= SNAP_RING; dy++) {
        const list = col.get(cy + dy);
        if (!list) continue;
        for (const c of list) {
          if (distanceBetween(c.p, p) > this.fuse) continue;
          if (!best || c.ord < best.ord) best = c;
        }
      }
    }
    if (best) return best.p;
    // Normalise -0 on the way in so a stored point never carries one.
    const canon: Point = pointAt(p.x === 0 ? 0 : p.x, p.y === 0 ? 0 : p.y);
    let col = this.cells.get(cx);
    if (!col) {
      col = new Map();
      this.cells.set(cx, col);
    }
    const list = col.get(cy);
    const entry = { p: canon, ord: this.next++ };
    if (list) list.push(entry);
    else col.set(cy, [entry]);
    return canon;
  }

  /** How many distinct vertices have been registered (diagnostics and tests). */
  get size(): number {
    return this.next;
  }
}

/* ---------------------------------------------------------------------------
 * Loop measurements
 * ------------------------------------------------------------------------- */

/**
 * Exact signed area of a loop, **positive = clockwise on screen** (the sign convention
 * `polygon.ts`'s `polygonSignedArea2` and `elements/roof.ts` already use).
 *
 * Shoelace over the loop's vertices, plus for every arc edge the circular SEGMENT
 * between its chord and the curve: `(r²/2)(θ − sin θ)`, signed by the sweep. Because
 * `sin` is odd that collapses to `(r²/2)(sweep − sin sweep)` with no separate sign
 * bookkeeping, and it is exact — a full circle traversed clockwise contributes `+πr²`,
 * a drum of two semicircles the same. No tessellation is involved, so a curved band's
 * area does not depend on the tessellation step.
 */
export function loopArea(loop: EdgeLoop): number {
  if (!loop.length) return 0;
  const origin = edgeStart(loop[0]!);
  return loopAreaFrom(loop, origin.x, origin.y);
}

/** A local origin keeps small products accurate on distant rings. */
export function loopAreaFrom(loop: EdgeLoop, x: number, y: number): number {
  const origin = pointAt(x, y);
  let shoelace = 0;
  let bulge = 0;
  for (const e of loop) {
    shoelace += cross3(origin, edgeStart(e), edgeEnd(e));
    if (e.t === "arc") bulge += (e.arc.r * e.arc.r * (e.arc.sweep - Math.sin(e.arc.sweep))) / 2;
  }
  return shoelace / 2 + bulge;
}

/**
 * Nonzero winding number of `loop` about `p` — `0` means outside. Half-open crossing
 * rule (see `./intersect.js`), so a point level with a vertex is counted once.
 */
export function loopWinding(loop: EdgeLoop, p: Point): number {
  let n = 0;
  for (const e of loop) {
    n += e.t === "arc" ? rayCrossingArc(p, e.arc) : rayCrossingLine(p, e.a, e.b);
  }
  return n;
}

/** Is `p` inside the multi-loop region under the nonzero fill rule? */
export function loopsContain(loops: readonly EdgeLoop[], p: Point): boolean {
  let n = 0;
  for (const l of loops) n += loopWinding(l, p);
  return n !== 0;
}

/**
 * Bounding box of a loop. An arc contributes its closed-form {@link arcExtremes} — its
 * endpoints plus every axis extreme inside the sweep — so a bulge is never sized from
 * its tessellation.
 */
export function loopBBox(loop: EdgeLoop): GridBox {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  const take = (p: Point): void => {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  };
  for (const e of loop) {
    if (e.t === "arc") for (const p of arcExtremes(e.arc)) take(p);
    else {
      take(e.a);
      take(e.b);
    }
  }
  if (!Number.isFinite(minX)) return { minX: 0, minY: 0, maxX: 0, maxY: 0 };
  return { minX, minY, maxX, maxY };
}

/** The union of several boxes (an empty list gives a zero box at the origin). */
export function unionBBox(boxes: readonly GridBox[]): GridBox {
  if (boxes.length === 0) return { minX: 0, minY: 0, maxX: 0, maxY: 0 };
  let { minX, minY, maxX, maxY } = boxes[0]!;
  for (const b of boxes) {
    if (b.minX < minX) minX = b.minX;
    if (b.minY < minY) minY = b.minY;
    if (b.maxX > maxX) maxX = b.maxX;
    if (b.maxY > maxY) maxY = b.maxY;
  }
  return { minX, minY, maxX, maxY };
}

/**
 * A loop as a plain polygon — arcs tessellated through the ONE tessellator in
 * `./arc.js`, so a band's polygonal form has the same vertex-count rule as every other
 * curve in the compiler. Shared endpoints are emitted once.
 */
export function tessellateLoop(loop: EdgeLoop): Point[] {
  const out: Point[] = [];
  for (const e of loop) {
    if (e.t === "arc") {
      const pts = arcTessellate(e.arc);
      for (let i = 0; i < pts.length - 1; i++) out.push(pts[i]!);
    } else {
      out.push(e.a);
    }
  }
  return out;
}

/** {@link tessellateLoop} over a list of loops. */
export const tessellateLoops = (loops: readonly EdgeLoop[]): Point[][] => loops.map(tessellateLoop);

/* ---------------------------------------------------------------------------
 * Building a wall's band
 * ------------------------------------------------------------------------- */

/**
 * An open end's face where another wall's end meets it (`./corners.ts`): the points the wall's `+σ`
 * and `−σ` faces run to in place of a square cap, and what the end passes through on its way from
 * the one to the other (a bevelled corner's), if anything. `free` when nothing meets the end and it
 * stops on its own end point (`./free-ends.ts`).
 */
export interface WallEndFace {
  plus: Point;
  minus: Point;
  via?: readonly Point[];
  /** Present for an end flush on its station. False at a connected face step, or where three ends meet on it. */
  free?: boolean;
  /** On a free end of a wall measured by its `face` whose side lies against another wall: it stands loose nowhere. */
  leans?: boolean;
}

/**
 * The ends of one wall that another wall's end meets or that nothing does; an end not listed is capped square.
 * `kept` names those capped for a wall that is not joined with this one: one of the storey below, or a standing
 * wall beside a demolished one (`./free-ends.ts`).
 */
export interface WallEnds {
  start?: WallEndFace;
  end?: WallEndFace;
  kept?: { start?: true; end?: true };
}

/** What {@link wallBand} needs of a resolved wall — id and category are not read. */
export interface BandWall {
  thickness: number;
  points: readonly Point[];
  arcs?: ReadonlyArray<Arc | undefined>;
  closed: boolean;
}

/** One offset FACE, before it is joined to its neighbours. */
export type Face = { t: "line"; a: Point; b: Point; d: Vec2 } | { t: "arc"; arc: Arc };

/**
 * What {@link wallBand} hands back through its `faces` argument: the segments that have a band,
 * and each one's `+σ` and `−σ` face, index for index. Read after the call, a face's ends are
 * vertices of the drawn band (mitred, bevelled or capped), not of a square-capped rectangle.
 */
export interface BandFaces {
  segs?: readonly WallSegment[];
  plus?: readonly Face[];
  minus?: readonly Face[];
}

const asWallLike = (w: BandWall): WallLike => ({
  id: "",
  category: "",
  thickness: w.thickness,
  points: [...w.points],
  closed: w.closed,
  ...(w.arcs ? { arcs: w.arcs } : {}),
});

export const faceStart = (f: Face): Point => (f.t === "line" ? f.a : f.arc.a);
export const faceEnd = (f: Face): Point => (f.t === "line" ? f.b : f.arc.b);
const faceToEdge = (f: Face): Edge => (f.t === "line" ? { t: "line", a: f.a, b: f.b } : { t: "arc", arc: f.arc });

/**
 * The offset of one wall segment on side `σ`.
 *
 * For an arc the delta is `−sign(sweep)·σ·h` — see the header for the derivation, and
 * `test/band.test.ts`'s tangent-continuity case for the pin.
 */
export function offsetFace(seg: { a: Point; b: Point; arc?: Arc }, sigma: 1 | -1, h: number): Face {
  if (seg.arc) {
    const delta = -Math.sign(seg.arc.sweep) * sigma * h;
    return { t: "arc", arc: arcOffset(seg.arc, delta) };
  }
  const d = unit2(sub2(seg.b, seg.a));
  const n = perp(d);
  return {
    t: "line",
    a: pointAt(seg.a.x + sigma * h * n.x, seg.a.y + sigma * h * n.y),
    b: pointAt(seg.b.x + sigma * h * n.x, seg.b.y + sigma * h * n.y),
    d,
  };
}

/** Candidate meeting points of two faces' supporting geometry (infinite line / full circle). */
function faceMeetCandidates(prev: Face, next: Face): Point[] {
  if (prev.t === "line" && next.t === "line") {
    const m = meetLines(prev.a, prev.d, next.a, next.d);
    return m ? [m] : [];
  }
  if (prev.t === "line" && next.t === "arc") {
    return lineCircleParams(prev.a, prev.d, next.arc.center, next.arc.r).map((s) =>
      pointAt(prev.a.x + s * prev.d.x, prev.a.y + s * prev.d.y),
    );
  }
  if (prev.t === "arc" && next.t === "line") {
    return lineCircleParams(next.a, next.d, prev.arc.center, prev.arc.r).map((s) =>
      pointAt(next.a.x + s * next.d.x, next.a.y + s * next.d.y),
    );
  }
  if (prev.t === "arc" && next.t === "arc") {
    return circleCircle(prev.arc.center, prev.arc.r, next.arc.center, next.arc.r);
  }
  return [];
}

const FULL_TURN = 2 * Math.PI;

/** Can an arc face be re-cut to `t` of its sweep? (`any` below leaves it out, for a corner already allowed.) */
const canRecut = (t: number): boolean => t > -0.5 && t < 1.5;

/** An arc face re-cut so it ENDS at `M` (which must lie on its circle). */
function retargetArcEnd(arc: Arc, M: Point, any = false): Arc | null {
  const t = arcParamSigned(arc, M, 1);
  if (!any && !canRecut(t)) return null;
  return { center: arc.center, r: arc.r, a: arc.a, b: M, sweep: arc.sweep * t, start: arc.start };
}

/** An arc face re-cut so it STARTS at `M` (which must lie on its circle). */
function retargetArcStart(arc: Arc, M: Point, any = false): Arc | null {
  const t = arcParamSigned(arc, M, 0);
  if (!any && !canRecut(1 - t)) return null;
  return { center: arc.center, r: arc.r, a: M, b: arc.b, sweep: arc.sweep * (1 - t), start: arc.start + arc.sweep * t };
}

/**
 * Join `faces[i]` to `faces[i+1]` at original vertex `V`, in place.
 *
 * Returns `true` when the pair was mitred (they now share `M`), `false` when it must be
 * bevelled — the caller then inserts a straight edge between the two face endpoints.
 */
function joinAt(faces: Face[], i: number, j: number, V: Point, h: number, any = false): boolean {
  const prev = faces[i]!;
  const next = faces[j]!;
  const candidates = faceMeetCandidates(prev, next);
  if (candidates.length === 0) return false;
  let M = candidates[0]!;
  let best = distanceBetween(M, V);
  for (const c of candidates.slice(1)) {
    const d = distanceBetween(c, V);
    if (d < best) {
      best = d;
      M = c;
    }
  }
  // The mitre cap: a joint's point grows as 1/sin(θ/2), so an acute corner would shoot a
  // needle out of the building. Same limit the stroke join uses, so fill and stroke agree.
  if (!(best <= MITER_LIMIT * h)) return false;
  const newPrev: Face | null = prev.t === "line" ? { ...prev, b: M } : mapArcFace(retargetArcEnd(prev.arc, M, any));
  const newNext: Face | null = next.t === "line" ? { ...next, a: M } : mapArcFace(retargetArcStart(next.arc, M, any));
  if (!newPrev || !newNext) return false;
  faces[i] = newPrev;
  faces[j] = newNext;
  return true;
}

/**
 * The corners of one side that a curve cannot be mitred at: where its face would be re-cut too far, or be
 * carried round to a full turn or more, over itself. Each corner is weighed on the faces as they are before
 * any corner is cut, and a face's two ends together, so a wall draws the same from either
 * end: of two corners that carry a face round too far, the one that reaches further goes, or both where they
 * reach as far. One given up for nothing, since the other of the two went for another curve, stays ({@link putBack}).
 */
function cutOff(offset: readonly Face[], segs: readonly WallSegment[], joins: number, h: number): Set<number> {
  const out = new Set<number>();
  const n = segs.length;
  /** How much further round (radians) corner `k` takes the curves before and after it: under 0 where it cuts back. */
  const reach = new Map<number, [number, number]>();
  for (let k = 0; k < joins; k++) {
    const was = [offset[k]!, offset[(k + 1) % n]!];
    if (was[0]!.t === "line" && was[1]!.t === "line") continue;
    const now = [...was];
    if (joinAt(now, 0, 1, segs[k]!.b, h)) reach.set(k, [further(was[0]!, now[0]!), further(was[1]!, now[1]!)]);
    else out.add(k);
  }
  // In rounds: every curve still carried too far names its corners on what the round began with, and they all go
  // together, so which curve is read first changes nothing. A round after the first reads only curves that lost one.
  const was = new Map(reach);
  let look = new Set(offset.flatMap((f, i) => (f.t === "arc" ? [i] : [])));
  while (look.size > 0) {
    const gone = new Set<number>();
    for (const i of look) {
      const f = offset[i]!;
      if (f.t !== "arc") continue;
      const before = (i + n - 1) % n; // the corner at its start (an open run's first face has none)
      const start = reach.get(before)?.[1] ?? 0;
      const end = reach.get(i)?.[0] ?? 0;
      if (Math.abs(f.arc.sweep) + start + end < FULL_TURN) continue;
      if (start > end - 1e-9 && reach.has(before)) gone.add(before);
      if (end > start - 1e-9 && reach.has(i)) gone.add(i);
    }
    look = new Set();
    for (const k of gone) {
      reach.delete(k);
      out.add(k);
      // Both faces of a corner given up may now reach further than they did: they are looked at again.
      look.add(k).add((k + 1) % n);
    }
  }
  return putBack(out, offset, reach, was);
}

/**
 * `out` less the corners given up only for a neighbour that was given up as well: cut now, they carry no curve round
 * too far. The one that reaches least goes first, and of two alike that cannot both be back, neither is. So it is
 * settled by the shape alone, and in one pass: a corner put back only takes room from the others.
 */
function putBack(
  out: Set<number>,
  offset: readonly Face[],
  kept: Map<number, [number, number]>,
  reach: ReadonlyMap<number, [number, number]>,
): Set<number> {
  const n = offset.length;
  const fits = (i: number): boolean => {
    const f = offset[i]!;
    const turn = (kept.get((i + n - 1) % n)?.[1] ?? 0) + (kept.get(i)?.[0] ?? 0);
    return f.t !== "arc" || Math.abs(f.arc.sweep) + turn < FULL_TURN;
  };
  const fitsBeside = (k: number): boolean => fits(k) && fits((k + 1) % n);
  const least = [...out]
    .flatMap((k) => {
      const r = reach.get(k);
      return r ? [{ k, r, most: Math.max(r[0], r[1]) }] : [];
    })
    .sort((a, b) => a.most - b.most);
  for (let i = 0; i < least.length; ) {
    // Those that reach as far as the one before are tried together.
    let j = i + 1;
    while (j < least.length && least[j]!.most - least[j - 1]!.most <= 1e-9) j++;
    const alone = least.slice(i, j).filter(({ k, r }) => {
      kept.set(k, r);
      const fit = fitsBeside(k);
      kept.delete(k);
      return fit;
    });
    for (const { k, r } of alone) kept.set(k, r);
    const both = alone.filter(({ k }) => fitsBeside(k));
    for (const { k } of alone) kept.delete(k);
    for (const { k, r } of both) {
      kept.set(k, r);
      out.delete(k);
    }
    i = j;
  }
  return out;
}

/** How much further round (radians) the arc face `now` runs than `was`; 0 for a line. */
const further = (was: Face, now: Face): number =>
  was.t === "arc" && now.t === "arc" ? (now.arc.sweep - was.arc.sweep) * Math.sign(was.arc.sweep) : 0;

/** One side of a wall: its faces, and where two of them do not share a corner, what runs between them. */
interface Side {
  faces: Face[];
  /** By the first face's index: the points a bevel passes through (none: straight across). */
  bevels: Map<number, readonly Point[]>;
}

/** The cosine of the turn from which a corner counts as turning back: a right angle, and 1 degree for rounding. */
const TURNS_BACK = -Math.sin(Math.PI / 180);

/** The most corners on one side of a wall, each between two short straights that turn back, drawn face by face. */
const MAX_TURNS_BACK = 32;

/**
 * The corners of one side whose two faces must not be cut back to each other. On the INSIDE of a corner a
 * mitre takes off what the two segments both cover. Where one of them does not reach over all of it (a
 * curve tighter than its wall, a segment shorter than its wall is thick), it takes off solid as well. Those
 * corners keep both faces whole and join them by way of the vertex: each segment then bounds its own solid,
 * and the nonzero rule fills the two together.
 */
function overrun(
  segs: readonly WallSegment[],
  offset: readonly Face[],
  side: Side,
  joins: number,
  sigma: 1 | -1,
): Set<number> {
  const out = new Set<number>();
  const inside = new Set<number>();
  const back: number[] = [];
  for (let i = 0; i < joins; i++) {
    const j = (i + 1) % segs.length;
    const [prev, next] = [segs[i]!, segs[j]!];
    const [into, from] = [travelAt(prev, prev.b), travelAt(next, next.a)];
    if (!(sigma * cross2(into, from) > 1e-9)) continue;
    inside.add(i);
    const mitred = !side.bevels.has(i);
    const M = mitred ? [faceEnd(side.faces[i]!)] : [];
    const curved = prev.arc || next.arc;
    const short = [
      ![...M, faceStart(offset[j]!)].every((p) => reaches(prev, "end", p)),
      ![...M, faceEnd(offset[i]!)].every((p) => reaches(next, "start", p)),
    ];
    // Where two straights both fall short, the mitre stays: without it a wall of many tiny steps would be drawn
    // face by face, each crossing all the others. In a ring too narrow for its wall, `runsBack` below takes them.
    if (curved ? short[0] || short[1] || !mitred : short[0] !== short[1]) out.add(i);
    else if (!curved && short[0] && dot2(into, from) < TURNS_BACK) back.push(i);
  }
  // A few corners where the wall turns back on itself are drawn that way after all; a long saw edge keeps its mitres.
  if (back.length <= MAX_TURNS_BACK) for (const i of back) out.add(i);
  // Cut back from both its ends past its own middle, a face runs backwards: neither cut stands.
  side.faces.forEach((f, i) => {
    if (!(joins === segs.length || segs[i]!.arc) || !runsBack(f, offset[i]!)) return;
    for (const k of [i, (i + segs.length - 1) % segs.length]) if (inside.has(k)) out.add(k);
  });
  return out;
}

/** Unit direction of travel along a segment at its end `p`. */
const travelAt = (s: WallSegment, p: Point): Vec2 => (s.arc ? arcTangentAt(s.arc, p) : unit2(sub2(s.b, s.a)));

/** Does a segment, from its end at a corner, run on as far as `p`? A curve is asked for no more than half a turn. */
function reaches(s: WallSegment, which: "start" | "end", p: Point): boolean {
  const arc = s.arc;
  if (arc) {
    const off = arcAngleOffset(which === "start" ? arc : reverseArc(arc), p);
    return off <= Math.min(Math.abs(arc.sweep), Math.PI) + 1e-9 || off > 2 * Math.PI - 1e-9;
  }
  const d = unit2(sub2(s.b, s.a));
  const run = which === "start" ? dot2(sub2(p, s.a), d) : dot2(sub2(s.b, p), d);
  return run <= edgeLength({ t: "line", a: s.a, b: s.b }) + 1e-9;
}

/** Has a face been cut back so far that it runs the other way of the offset it came from? */
const runsBack = (f: Face, from: Face): boolean =>
  f.t === "line" ? dot2(sub2(f.b, f.a), f.d) < 0 : from.t === "arc" && f.arc.sweep * from.arc.sweep < 0;

const mapArcFace = (arc: Arc | null): Face | null => (arc ? { t: "arc", arc } : null);

/** The straight edges from `a` to `b` by way of `via`. */
function through(a: Point, via: readonly Point[] | undefined, b: Point): Edge[] {
  const pts = [a, ...(via ?? []), b];
  return pts.slice(1).map((p, i) => ({ t: "line", a: pts[i]!, b: p }));
}

/** Push a point `d` mm along `t` (the square cap at an open end). */
const along = (p: Point, t: Vec2, d: number): Point => translated(p, t, d);

/** If both spans of the centreline are smaller than the thickness, even a disc of
 *  half the thickness cannot fit inside the ring. Include the bulge of every arc. */
function narrowerThanWall(segs: readonly WallSegment[], thickness: number): boolean {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const s of segs) {
    const b = segBox(s);
    minX = Math.min(minX, b.minX);
    minY = Math.min(minY, b.minY);
    maxX = Math.max(maxX, b.maxX);
    maxY = Math.max(maxY, b.maxY);
    if (maxX - minX >= thickness || maxY - minY >= thickness) return false;
  }
  return true;
}

/**
 * The band of one wall as closed edge loops.
 *
 * An OPEN wall gives exactly one loop: the `σ = +1` faces out, an end cap, the `σ = −1`
 * faces back, a start cap. A CLOSED ring normally gives an outer loop and a hole.
 *
 * **Every returned loop obeys the ORIENTATION LAW: the wall's material lies on the
 * `+perp` side of travel** (outer loops positive, holes negative). That is not
 * cosmetic — it is what lets `./joinery.ts` decide which side of an edge is solid
 * ANALYTICALLY, with no epsilon probe at all, so a near-tangent neighbouring band can
 * never flip the answer on one sub-edge and not on the one beside it. Which SIDE of a
 * closed ring is the outer one is decided by exact signed area, never by a fixed `σ`:
 * a ring written clockwise puts `σ = +1` inside, and one written counter-clockwise puts
 * it outside.
 *
 * The one visible cost: `segmentRectangle`'s own four-point order runs counter-clockwise
 * on screen, so a lone straight segment's loop is that same four-point CYCLE traversed
 * the other way round rather than that exact array.
 *
 * A wall of non-positive thickness, or with fewer than one non-degenerate segment,
 * produces no loops rather than an empty or inverted one.
 *
 * On a segment shorter than the wall is thick, or a curve tighter than it, a mitre on the inside of
 * a corner can cut off solid the other segment does not cover. Such a corner keeps both faces whole
 * instead and passes through its vertex ({@link overrun}), and the nonzero winding rule over-covers
 * the overlap — which is what a drawing wants: the poché is solid there, rather than carrying a hole
 * the wall does not have.
 *
 * `ends` is what the wall's neighbours make of its two ends (`./corners.ts`, `./free-ends.ts`), a resolved wall's own
 * unless the caller has worked out others: every reader of a wall's band gets the same corner.
 */
export function wallBand(
  w: BandWall,
  intern: PointInterner,
  faces?: BandFaces,
  ends: WallEnds | null | undefined = wallEndsOf(w),
): EdgeLoop[] {
  const h = w.thickness / 2;
  if (!(h > 0)) return [];
  const all = segmentsOfWall(asWallLike(w));
  const segs = all.filter((s) => (s.arc ? s.arc.sweep !== 0 && s.arc.r > 0 : s.a.x !== s.b.x || s.a.y !== s.b.y));
  if (segs.length === 0) return [];
  // Is the run actually a CYCLE? **Not "did the author write `close`"**, and not a
  // segment count: `examples/aquarium.arch`'s drum is two semicircular arcs plus a
  // zero-length closing segment, so a `points.length > 2` or `segs.length >= 3` rule
  // would call a closed circle an open run and cap it. The honest test is whether what
  // SURVIVED filtering ends where it began.
  //
  // The `close` keyword is what makes `segmentsOfWall` ADD a final segment back to the
  // first point; it is not, and must not be, the test for whether the result is a ring.
  // A polyline whose last point IS its first needs no such segment and is already a
  // cycle — and for a curve that is the ONLY spelling there is, because there is no
  // close-an-arc form: a closed curve is written as the two halves it is
  // (`examples/hexagon-pavilion.arch`'s 1200 mm drum, whose own header says so). Reading
  // `w.closed` here capped that drum twice at its seam, each cap standing `h` proud of
  // the curving face along the end tangent — a 100 mm step, 1200 mm tall, on ONE side of
  // an otherwise symmetric ring, because the seam is at 3 o'clock and nothing marks it
  // at 9 o'clock. Nothing about that is specific to arcs: a straight polyline written
  // back to its own first point was mitred at every vertex except that one.
  const first = segs[0]!;
  const last = segs[segs.length - 1]!;
  const cyclic = segs.length >= 2 && pointKey(last.b) === pointKey(first.a);

  const joins = cyclic ? segs.length : segs.length - 1;
  const build = (sigma: 1 | -1): Side => {
    const offset = segs.map((s) => offsetFace(s, sigma, h));
    const cut = cutOff(offset, segs, joins, h);
    const mitre = (over: ReadonlySet<number>): Side => {
      const faces = [...offset];
      const bevels = new Map<number, readonly Point[]>();
      for (let i = 0; i < joins; i++) {
        const j = (i + 1) % segs.length;
        const V = segs[j]!.a;
        if (over.has(i)) bevels.set(i, [V]);
        else if (cut.has(i) || !joinAt(faces, i, j, V, h, true)) bevels.set(i, []);
      }
      return { faces, bevels };
    };
    const side = mitre(new Set());
    const over = overrun(segs, offset, side, joins, sigma);
    return over.size > 0 ? mitre(over) : side;
  };

  const plus = build(1);
  const minus = build(-1);
  // The arrays themselves: the caps below replace their end faces in place.
  if (faces) Object.assign(faces, { segs, plus: plus.faces, minus: minus.faces });

  const finish = (edges: Edge[]): EdgeLoop => internLoop(edges, intern);

  if (cyclic) {
    const outEdges = sideLoopEdges(plus.faces, plus.bevels);
    const inEdges = reverseLoop(sideLoopEdges(minus.faces, minus.bevels));
    const a = finish(outEdges);
    const b = finish(inEdges);
    if (a.length === 0 || b.length === 0) return [a, b].filter((l) => l.length > 0);
    // Outer = the larger area, forced positive, so nonzero filling gives a wall ring a real
    // hole however the author wound the wall.
    const [outer, hole] = Math.abs(loopArea(a)) >= Math.abs(loopArea(b)) ? [a, b] : [b, a];
    // If BOTH spans invert, the inner loop has the winding of a real hole again.
    if (narrowerThanWall(segs, w.thickness)) return [loopArea(outer) > 0 ? outer : reverseLoop(outer)];
    // Both turn over together, since the inner loop runs the other way of itself. Where the ring is so
    // narrow that its inner face turned inside out it runs the outer's way: it is solid, not a hole.
    return loopArea(outer) > 0 ? [outer, hole] : [reverseLoop(outer), reverseLoop(hole)];
  }

  // Open run: extend the two end faces by h along their own tangents (the square cap
  // `segmentRectangle` and `arcBandRing` both apply), then stitch +σ out and −σ back.
  // BOTH caps are applied before the run is read: `capEnd` MUTATES a line face in place
  // (that is what keeps a lone straight segment to exactly four points), so reading the
  // run between the two calls would emit the un-extended face and lose the far cap.
  // An end another wall's end meets stops on the corner's face instead (`./corners.ts`), and one that
  // nothing meets on its own end point (`./free-ends.ts`).
  const sideRun = (side: Side, at: "plus" | "minus"): Edge[] => {
    const head = capEnd(side.faces, "start", h, first.arc, ends?.start?.[at]);
    const tail = capEnd(side.faces, "end", h, last.arc, ends?.end?.[at]);
    return [...head, ...sideRunEdges(side.faces, side.bevels), ...tail];
  };
  const plusEdges = sideRun(plus, "plus");
  const minusEdges = sideRun(minus, "minus");
  const back = reverseLoop(minusEdges);
  const endCap = through(edgeEnd(plusEdges[plusEdges.length - 1]!), ends?.end?.via, edgeStart(back[0]!));
  const startVia = ends?.start?.via && [...ends.start.via].reverse();
  const startCap = through(edgeEnd(back[back.length - 1]!), startVia, edgeStart(plusEdges[0]!));
  const loop = finish([...plusEdges, ...endCap, ...back, ...startCap]);
  if (loop.length === 0) return [];
  // Normalised POSITIVE, like the closed ring's outer loop - see the header's
  // orientation law. `segmentRectangle`'s own vertex order is counter-clockwise on
  // screen, so a lone straight segment's loop is that same four-point cycle traversed
  // the other way round.
  return [loopArea(loop) > 0 ? loop : reverseLoop(loop)];
}

/**
 * The cap tail at one open end.
 *
 * A LINE face is simply extended — its own endpoint moves — so a lone straight segment
 * reproduces `segmentRectangle`'s four points exactly and adds no fifth edge. An ARC
 * face cannot be extended along itself, so the cap becomes a short straight tail of
 * length `h` along the end tangent: the same two cap POINTS `arcBandRing` computes, with
 * a real arc between them instead of a dragged first chord. Where the inner face has
 * shrunk to the centre it has no tangent, and the wall's own `curve` gives it.
 *
 * `to` is where the face runs instead when another wall's end meets this one (always on a line face:
 * `./corners.ts` joins straight ends only) or when nothing does (`./free-ends.ts`): a curve's face then
 * already ends there.
 */
function capEnd(faces: Face[], which: "start" | "end", h: number, curve: Arc | undefined, to?: Point): Edge[] {
  const idx = which === "start" ? 0 : faces.length - 1;
  const f = faces[idx]!;
  if (f.t === "line") {
    if (which === "start") faces[idx] = { ...f, a: to ?? along(f.a, f.d, -h) };
    else faces[idx] = { ...f, b: to ?? along(f.b, f.d, h) };
    return [];
  }
  if (to) return [];
  const own = f.arc.r > 0 || !curve ? f.arc : curve;
  if (which === "start") {
    const t = arcTangentAt(own, own.a);
    return [{ t: "line", a: along(f.arc.a, t, -h), b: f.arc.a }];
  }
  const t = arcTangentAt(own, own.b);
  return [{ t: "line", a: f.arc.b, b: along(f.arc.b, t, h) }];
}

/** The faces of one side of an OPEN run, with a bevel edge wherever the mitre was refused. */
function sideRunEdges(faces: Face[], bevels: Side["bevels"]): Edge[] {
  const out: Edge[] = [];
  for (let i = 0; i < faces.length; i++) {
    out.push(faceToEdge(faces[i]!));
    const via = bevels.get(i);
    if (i < faces.length - 1 && via) pushAll(out, through(faceEnd(faces[i]!), via, faceStart(faces[i + 1]!)));
  }
  return out;
}

/** The faces of one side of a CLOSED ring, including the bevel at the wrap-around join. */
function sideLoopEdges(faces: Face[], bevels: Side["bevels"]): Edge[] {
  const out: Edge[] = [];
  for (let i = 0; i < faces.length; i++) {
    out.push(faceToEdge(faces[i]!));
    const via = bevels.get(i);
    if (via) pushAll(out, through(faceEnd(faces[i]!), via, faceStart(faces[(i + 1) % faces.length]!)));
  }
  return out;
}

/**
 * Give every junction of a closed edge sequence its canonical interned `Point`, and drop
 * the edges that collapse to nothing once fused. Each edge's END becomes the NEXT edge's
 * interned START, so the loop closes on object identity rather than on coordinates that
 * agree to within an ulp.
 */
function internLoop(edges: Edge[], intern: PointInterner): EdgeLoop {
  if (edges.length === 0) return [];
  const starts = edges.map((e) => intern.get(edgeStart(e)));
  const out: EdgeLoop = [];
  for (let i = 0; i < edges.length; i++) {
    const e = edges[i]!;
    const a = starts[i]!;
    const b = starts[(i + 1) % edges.length]!;
    const joined: Edge = e.t === "line" ? { t: "line", a, b } : { t: "arc", arc: { ...e.arc, a, b } };
    if (!edgeIsNull(joined)) out.push(joined);
  }
  return out;
}

/* ---------------------------------------------------------------------------
 * Opening cuts
 * ------------------------------------------------------------------------- */

/**
 * An opening this near its wall's line is on it. Half the fuse radius, not the radius itself: at
 * exactly `SNAP_MM` the cut's corner and the face's are apart by that plus rounding, so the interner
 * keeps both and the skin stays.
 */
export const ON_LINE_MM = SNAP_MM / 2;

/**
 * Where on the line of its host an opening stands whose own point is beside it: across the wall and
 * not along it, so on a curve at the same angle. `null` where the point is on the line already (within
 * {@link ON_LINE_MM}) or the host has no direction to measure across. The point {@link openingCut}
 * centres its hole on, and the one every other reader of the opening is given (`settleOnLine`, `src/ir/groups.ts`).
 */
export function openingOnLine(at: Point, host: { a: Point; b: Point; arc?: Arc }): Point | null {
  const { arc } = host;
  if (arc) {
    const dx = at.x - arc.center.x;
    const dy = at.y - arc.center.y;
    const d = Math.hypot(dx, dy);
    if (!(d > 0) || Math.abs(d - arc.r) <= ON_LINE_MM) return null;
    return pointAt(arc.center.x + (dx * arc.r) / d, arc.center.y + (dy * arc.r) / d);
  }
  const dir = unit2(sub2(host.b, host.a));
  if (dir.x === 0 && dir.y === 0) return null;
  const n = perp(dir);
  const off = (at.x - host.a.x) * n.x + (at.y - host.a.y) * n.y;
  return Math.abs(off) > ON_LINE_MM ? pointAt(at.x - n.x * off, at.y - n.y * off) : null;
}

/**
 * {@link openingOnLine} for an opening as its statement places it; `null` where it stays at `from`. `named`
 * is one its statement hosts (`on <wall> at …`, `between A and B`): it goes to the line from any distance,
 * as its cut does, and one written `at (x,y)` only from within {@link onWallReach}.
 */
export function settledPoint(from: Point, host: WallSegment, named: boolean): Point | null {
  if (!named && distPointToWallSegment(from, host) > onWallReach(host.thickness)) return null;
  return openingOnLine(from, host);
}

/**
 * Where a hosted opening stands once `settleOnLine` (`src/ir/groups.ts`) has put it on its wall's line, or stands
 * already: for a reader that runs before that, as the modelling-range check does.
 */
export function standingPoint(o: { at: Point; host?: WallSegment | null; _placement?: string }): Point {
  const named = o._placement !== undefined && o._placement !== "absolute";
  return (o.host && settledPoint(o.at, o.host, named)) ?? o.at;
}

/** What {@link openingCut} needs of a resolved opening. */
export interface CutOpening {
  at: Point;
  width: number;
  /** The wall segment it is hosted on, where that is not left to the nearest one within reach. */
  seg?: number;
  /** Jamb direction on a curved host. */
  jambs?: JambForm;
}

/**
 * The volume a door/window/opening removes from its host wall, as one closed loop.
 *
 * The host is the nearest segment over ALL of the wall's segments, curves included,
 * measured by `distPointToWallSegment` — the same nearest-host rule every other consumer
 * uses, so an opening cannot be attributed to one segment by the renderer and another by
 * `describe()`.
 *
 * The loop obeys the same ORIENTATION LAW as a band's: the cut's interior is on the
 * `+perp` side of travel. Its two long edges lie EXACTLY on the host wall's faces (both
 * span the full `± thickness/2`), so the joinery layer sees them as coincident with
 * those faces and reads which side is void from this orientation — which is why the law
 * has to hold here too, not only for bands.
 *
 * On a STRAIGHT host it is the rotated rectangle spanning `width` along the segment and
 * the full wall thickness across it, centred on the WALL's line and not on the opening's own
 * point: an opening 1 mm off the line is still on the wall for every other reader, and a cut
 * 1 mm out would leave a 1 mm skin of wall across the doorway (card RM8.8d). An opening written
 * at a point past {@link onWallReach} (`W_DOOR_OFF_WALL` and its kin) keeps its own point. One the
 * author hosted by name goes to its segment's line from any distance ({@link CutOpening.seg}). On a curved host a window spans its
 * width along the centreline between radial jambs. Parallel jambs span a chord of
 * that width on each face. An opening past the same reach of it has no cut.
 *
 * `breadth` is how far across the wall the volume reaches, the wall's thickness unless a caller
 * wants a thinner one in the same place (the glass in a window's hole).
 */
export function openingCut(
  w: BandWall,
  op: CutOpening,
  intern: PointInterner,
  breadth: number = w.thickness,
): CutLoop | null {
  return cutAt(w, op, intern, breadth, onWallReach(w.thickness));
}

/** {@link openingCut}'s volume centred on `block.at` itself, wherever that stands beside the wall: the
 *  pieces of a crossing's block (`freeCrossingCuts`, `src/wall-lowering.ts`), placed off the line on purpose. */
export const blockCut = (w: BandWall, block: CutOpening, intern: PointInterner): EdgeLoop | null =>
  cutAt(w, block, intern, w.thickness, 0);

/** The volume; on a straight host its centre is brought onto the wall's line from up to `reach` away. */
function cutAt(w: BandWall, op: CutOpening, intern: PointInterner, breadth: number, reach: number): CutLoop | null {
  const h = breadth / 2;
  if (!(h > 0) || !(op.width > 0)) return null;
  const segs = segmentsOfWall(asWallLike(w));
  let host: (typeof segs)[number] | null = null;
  let best = Infinity;
  if (op.seg !== undefined && segs[op.seg]) {
    host = segs[op.seg]!;
    best = 0;
  } else {
    for (const s of segs) {
      const d = distPointToWallSegment(op.at, s);
      if (d < best) {
        best = d;
        host = s;
      }
    }
  }
  if (!host) return null;
  const hw = op.width / 2;

  if (!host.arc) {
    const dir = unit2(sub2(host.b, host.a));
    // A zero-length host has no direction (`unit2` gives `(0,0)`), every corner would
    // coincide, and `internLoop` would return an EMPTY loop — which is truthy, so a caller
    // would carry a 0-edge cut. A segment with no length has no hole in it.
    if (dir.x === 0 && dir.y === 0) return null;
    const n = perp(dir);
    // A point put on an oblique wall is off it by its own rounding, and moving that would change
    // bytes and nothing drawn. The rest moves: see `ON_LINE_MM`.
    const off = (op.at.x - host.a.x) * n.x + (op.at.y - host.a.y) * n.y;
    const r = best <= reach && Math.abs(off) > ON_LINE_MM ? off : 0;
    // A hole off the wall is no part of it, and follows no other segment of it.
    const path = best <= reach ? segs : [host];
    return cutThrough(
      path,
      host,
      { center: op.at, r, dir: 1, thc: 0, half: hw, d: dir },
      h,
      w.thickness / 2,
      hw,
      intern,
    );
  }

  // Off the wall by the straight wall's own measure: `W_DOOR_OFF_WALL` and its kin report it, and it
  // cuts nothing. The sector would else be cut from any distance (card RM9.520). A block has no reach.
  if (reach > 0 && best > reach) return null;
  const arc = host.arc;
  if (!(arc.r > h)) return null; // a hole through the centre is not a doorway
  // The span every drawing of the opening reads too (`arcOpeningSpan`), so its jambs stand here.
  if (!jambsFit(arc, op.width, w.thickness, op.jambs)) return null;
  const span = arcOpeningSpan(arc, op.at, op.width);
  return cutThrough(segs, host, span, h, w.thickness / 2, op.jambs === "parallel" ? hw : 0, intern);
}

/** The host a cut is measured from: a curve's span, or on a straight run (`d`, its unit direction) the
 *  opening's centre, a `turn` being a length along the run and a radius a distance to the left of it. */
type CutHost = Pick<ArcOpeningSpan, "center" | "r" | "dir" | "thc" | "half"> & { d?: Vec2 };

/** The point `turn` ahead of the opening's centre on the host's face at `r`. */
const onFace = ({ center, thc, d }: CutHost, turn: number, r: number): Point =>
  d ? pointAt(center.x + d.x * turn + d.y * r, center.y + d.y * turn - d.x * r) : polarPoint(center, thc + turn, r);

// Do not index the walls, flatten the run or spend steps on doors which
// stop short of a joint. Trials at a different width can still get there.
interface DoorRun {
  host: WallSegment;
  segments(host: WallSegment): readonly WallSegment[];
}

/** Give each door its own reader for the two finite jambs of cutThrough. Follow at most the cut's
 * bounded neighbourhood, including for a proposed move or width. Cache the first
 * (resolved) position only, so lint trials cannot grow the cache or displace it. */
export function bindDoorRun(host: WallSegment, segments: DoorRun["segments"]): void {
  const run = { host, segments };
  let saved: { x: number; y: number; width: number; form?: JambForm; result: [Point, Point] | null } | undefined;
  mixedJambs.set(host, (at, width, form) => {
    if (saved && saved.x === at.x && saved.y === at.y && saved.width === width && saved.form === form)
      return saved.result && [{ ...saved.result[0] }, { ...saved.result[1] }];
    const result = mixedCut(run, at, width, form);
    saved ??= { x: at.x, y: at.y, width, form, result };
    return result && [{ ...result[0] }, { ...result[1] }];
  });
}

function mixedCut(run: DoorRun, at: Point, width: number, form?: JambForm): [Point, Point] | null {
  const { host } = run;
  const { arc, index, thickness } = host;
  const h = thickness / 2;
  if (!(h > 0 && width > 0) || distPointToWallSegment(at, host) > onWallReach(thickness)) return null;
  if (arc && (!(arc.r > h) || !jambsFit(arc, width, thickness, form))) return null;
  const half = width / 2;
  const span: CutHost = arc
    ? arcOpeningSpan(arc, at, width)
    : { center: at, r: 0, dir: 1, thc: 0, half, d: unit2(sub2(host.b, host.a)) };
  const offset = !arc || form === "parallel" ? half : 0;
  let mixed = false;
  const jamb = (step: 1 | -1) => {
    const [outer, inner] = pastEnd(run, index, step, span, h, h, offset);
    const dir = span.dir * step;
    // On the original radius retain the centreline intersection, not the
    // midpoint of the two concentric faces (different for parallel jambs).
    if (!outer.tail.length && !inner.tail.length)
      return onFace(span, dir * (arc ? jambHalf(arc, width, form) : half), span.r);
    mixed = true;
    const end = (f: CutFace, r: number) =>
      f.tail.length ? edgeEnd(f.tail[f.tail.length - 1]!) : onFace(span, dir * f.turn, r);
    const a = end(outer, span.r + h);
    const b = end(inner, span.r - h);
    // A jamb crossing from a line or a different circle can end on an arc. Intersect
    // that centreline with the finite jamb. At a mitre the two faces can
    // belong to different segments, in which case use the reveal midpoint.
    const axis = outer.axis;
    if (axis && axis === inner.axis) {
      const d = sub2(b, a);
      const t = lineCircleParams(a, d, axis.center, axis.r).find((v) => v >= 0 && v <= 1);
      if (t !== undefined) return along(a, d, t);
    }
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  };
  const a = jamb(-1);
  const b = jamb(1);
  return mixed && (a.x !== b.x || a.y !== b.y) ? [a, b] : null;
}

/** The volume from jamb to jamb between the wall's own faces. */
function cutThrough(
  segs: readonly WallSegment[],
  host: WallSegment,
  span: CutHost,
  h: number,
  hw: number,
  offset: number,
  intern: PointInterner,
): CutLoop {
  const i = segs.indexOf(host);
  const [outer1, inner1] = pastEnd(segs, i, 1, span, h, hw, offset);
  const [outer0, inner0] = pastEnd(segs, i, -1, span, h, hw, offset);
  const out = cutFace(span, span.r + h, 1, outer0, outer1);
  const back = cutFace(span, span.r - h, -1, inner1, inner0);
  const jamb = (a: Edge[], b: Edge[]): Edge => ({ t: "line", a: edgeEnd(a[a.length - 1]!), b: edgeStart(b[0]!) });
  const loop: CutLoop = positive(internLoop([...out, jamb(out, back), ...back, jamb(back, out)], intern));
  if ([outer0, inner0, outer1, inner1].some((f) => f.bent)) loop.straight = true;
  return loop;
}

/** One face of a cut, from the opening's centre out to a jamb: `turn` along the host's own face
 *  (radians on a curve), then along the faces of the segments after it. */
interface CutFace {
  turn: number;
  tail: Edge[];
  /** The jamb stands on or past a straight run. */
  bent?: boolean;
  /** The centreline of the last curve followed, for a door hinge. */
  axis?: Arc;
}

/** The face at radius `r` from the jamb `from` ends at to the one `to` does, with the run (`way` 1) or against it. */
function cutFace(span: CutHost, r: number, way: 1 | -1, from: CutFace, to: CutFace): Edge[] {
  const { center, thc } = span;
  const dir = span.dir * way;
  const start = thc - dir * from.turn;
  const sweep = dir * (from.turn + to.turn);
  const a = onFace(span, -dir * from.turn, r);
  const b = onFace(span, dir * to.turn, r);
  return [
    ...reverseLoop(from.tail),
    span.d ? { t: "line", a, b } : { t: "arc", arc: { center, r, a, b, sweep, start } },
    ...to.tail,
  ];
}

/** The most segments a cut is followed over past one end of its host: more than any opening crosses, and few enough
 *  that many wide openings on a wall of tiny arcs cost each a fixed amount. */
const MAX_SEGMENTS_ACROSS = 32;

/** Joinery work charged per segment of a mixed cut (`src/draw-meter.ts`). */
const FOLLOW_WORK = 8;

/**
 * The outer and the inner face of a cut from the opening's centre to its jamb ahead (`step` −1: behind).
 *
 * The jamb direction comes from the host. Where the opening runs past its arc's end onto an arc of another
 * circle (card RM9.628) or a straight run, or from a straight run onto an arc (card RM9.666a), the cut follows
 * the faces the wall has there, so none of the wall stays across the hole. It stays the host's own where no
 * curve meets the opening, at a corner of over 45°, where the jamb's line does not cross both faces of the
 * segments after the host, and past {@link MAX_SEGMENTS_ACROSS}.
 */
function pastEnd(
  source: readonly WallSegment[] | DoorRun,
  i: number,
  step: 1 | -1,
  span: CutHost,
  h: number,
  hw: number,
  offset: number,
): readonly [CutFace, CutFace] {
  const measuring = "host" in source;
  const host = measuring ? source.host : source[i]!;
  const { center, thc, d: straight } = span;
  const own = (r: number): CutFace => ({
    turn: offset && !straight ? jambHalf(host.arc!, 2 * offset, "parallel", r) : span.half,
    tail: [],
  });
  const fallback = [own(span.r + h), own(span.r - h)] as const;
  const half = fallback[1].turn;
  const dir = span.dir * step;
  const run: WallSegment[] = [];
  /** How far along the host `p` is past the opening's centre, on a curve taken nearest to `about`. */
  const past = (p: Point, about: number): number => {
    if (straight) return dot2(sub2(p, center), straight) * dir;
    const d = (Math.atan2(p.y - center.y, p.x - center.x) - thc) * dir - about;
    return about + d - FULL_TURN * Math.round(d / FULL_TURN);
  };
  const end = past(step > 0 ? host.b : host.a, host.arc ? Math.abs(host.arc.sweep) / 2 : 0);
  /** Millimetres along the wall's line in one turn along the host. */
  const mm = straight ? 1 : span.r;
  // What is left of the opening past the host's end. The segments it runs over are read, and the one after them.
  let left = (half - end) * mm;
  // At the sharpest corner a cut follows (45°) the inner face stops `tan 22.5°` of half the thickness short of the
  // joint, so a jamb that near to it has the next segment's wall in front of it already.
  const near = hw * (Math.SQRT2 - 1);
  if (left + near <= ON_LINE_MM) return fallback;
  const segs = measuring ? source.segments(host) : source;
  if (!segs[i]) return fallback;
  const n = segs.length;
  const ring = pointKey(segs[n - 1]!.b) === pointKey(segs[0]!.a);
  // A thinner volume (the glass in the hole) goes the way the hole does, which the wall's own faces decide.
  if (h !== hw && pastEnd(segs, i, step, span, hw, hw, offset).every((f) => f.tail.length === 0)) return fallback;
  let open = false; // does the wall end past the last segment read?
  let mixed = false; // has a straight run met a curve?
  for (let k = i, count = 0, more = true; more; k += step, count++) {
    if (count >= MAX_SEGMENTS_ACROSS) return fallback;
    if (measuring) chargeSteps(FOLLOW_WORK);
    if (ring) k = (k + n) % n;
    const s = segs[k];
    if (!s) open = true;
    if (!s || (k === i && run.length > 0)) break;
    if (!s.arc && pointKey(s.a) === pointKey(s.b)) continue; // the closing segment of a ring drawn back to its start
    const next = step > 0 ? s : { ...s, a: s.b, b: s.a, arc: s.arc && reverseArc(s.arc) };
    const prev = run.at(-1);
    if (prev) {
      // At a sharp corner the joint itself can replace a jamb in the reveal.
      // Keep the host cut where the transverse component dominates the forward one.
      const [u, v] = [travelAt(prev, prev.b), travelAt(next, next.a)];
      const c = dot2(u, v);
      const sharp = c < Math.SQRT1_2;
      if (sharp && (mixed ? left > 0 : next.arc)) return fallback;
      mixed ||= !sharp && !prev.arc !== !next.arc;
      // A segment shorter than the corner takes off its inner face (`hw · tan(θ/2)`) is folded over by the band,
      // where the joinery loses its place along the cut.
      if (mixed && Math.min(segmentLength(prev), segmentLength(s)) * (1 + c) < hw * Math.abs(cross2(u, v)))
        return fallback;
      if (sharp) {
        // The jamb stands before it: the last segment is cut square, as a wall is beside any corner.
        open = mixed;
        break;
      }
      if (run.length < 2 && left <= ON_LINE_MM && !mixed) return fallback;
      more = left > (mixed ? -near : 0);
      left -= segmentLength(s);
    }
    run.push(next);
  }
  if (mixed) {
    if (!measuring) chargeDraw(0, FOLLOW_WORK * run.length);
  } else if (straight) return fallback;

  const band: BandFaces = {};
  const points = [run[0]!.a, ...run.map((s) => s.b)];
  const arcs = run.map((s) => s.arc);
  wallBand({ thickness: 2 * h, points, arcs, closed: false }, new PointInterner(), band, null);
  if (!band.plus?.length || !band.minus?.length) return fallback;
  // Parallel jambs translate the centre normal along the tangent. Radial ones rotate it.
  const line = straight
    ? pointAt(straight.y, -straight.x)
    : polarPoint(pointAt(0, 0), offset ? thc : thc + dir * half, 1);
  const origin = pointAt(center.x - dir * offset * line.y, center.y + dir * offset * line.x);
  let other = false; // does a jamb stand past a joint with a straight run, or an arc of another circle?
  const follow = (faces: readonly Face[]): CutFace | null => {
    let last = faceEnd(faces[0]!);
    const turn = past(last, end);
    const local = own(straight ? 0 : (faces[0] as { arc: Arc }).arc.r);
    // A jamb on the joint itself leaves nothing to follow.
    if (turn >= local.turn - (mixed ? ON_LINE_MM / mm : 0)) return local;
    const tail: Edge[] = [];
    let bent = !!straight; // is a straight run among the segments so far?
    let joined = true;
    for (let k = 1; k < faces.length; k++) {
      const f = faces[k]!;
      const a = faceStart(f);
      const arc = f.t === "arc" && f.arc;
      const way = (f as { d: Vec2 }).d;
      /** How squarely the wall runs through the jamb at `p`, 1 being straight through it. */
      const ahead = (p: Point): number => dir * cross2(line, arc ? arcTangentAt(arc, p) : way);
      bent ||= !arc;
      other ||= straight ? !!arc : !arc || distanceBetween(arc.center, center) > ON_LINE_MM;
      joined &&= pointKey(last) === pointKey(a);
      // Turned back, or a corner the band keeps both faces whole at: they cross there, and so would the cut.
      if (bent && (ahead(a) <= 0 || !joined)) return null;
      const at = faceEnd(f);
      let off = arc ? Math.abs(arc.sweep) : dot2(sub2(at, a), way);
      let met: Point | undefined;
      let away = 0; // how far across the host's line the jamb's own line meets this face
      // Past the end of the wall its last segment is followed on, as the host's own is.
      if (open && k === faces.length - 1) off = arc ? Math.max(Math.PI, off) : Infinity;
      for (const d of arc
        ? lineCircleParams(origin, line, arc.center, arc.r)
        : [cross2(sub2(a, origin), way) / cross2(line, way)]) {
        // Take the first crossing in the direction of travel.
        if (!straight && d <= 0) continue;
        const p = along(origin, line, d);
        const o = arc ? arcAngleOffset(arc, p) : dot2(sub2(p, a), way);
        // A crossing at the face's own start may read as a whole turn on.
        const from = arc && o > FULL_TURN - 1e-9 ? 0 : o;
        if (from >= 0 && from <= off) [off, met, away] = [from, p, straight ? d : Math.hypot(d, offset)];
      }
      if (arc && (met ? off : Math.abs(arc.sweep)) > Math.PI / 2) return null;
      tail.push(
        { t: "line", a: last, b: a },
        arc
          ? { t: "arc", arc: met ? { ...arc, b: met, sweep: Math.sign(arc.sweep) * off } : arc }
          : { t: "line", a, b: met ?? at },
      );
      last = at;
      if (!met) continue;
      // Never skip a distant first crossing and cut the far side of a tower.
      const far = Math.abs(away - span.r) > 3 * hw;
      if (bent) {
        // At a slant the jamb takes more of the wall than the opening's width: twice at 60°, and a radial one,
        // which leans the other way as well, no further than 45°.
        if (offset ? far && ahead(met) < 0.5 : ahead(met) < Math.SQRT1_2) return null;
      } else if (far) {
        // A tangent S can leave the host annulus well before reaching the
        // jamb. Follow its near side while it still advances across the cut.
        const [prev, next] = [run[k - 1]!, run[k]!];
        if (dot2(travelAt(prev, prev.b), travelAt(next, next.a)) < 1 - 1e-8 || ahead(met) <= 0) return null;
      }
      return { turn, tail, bent, axis: run[k]?.arc };
    }
    return null;
  };
  const [plus, minus] = [follow(band.plus), follow(band.minus)];
  if (!plus || !minus || !other) return fallback;
  return dir < 0 ? [plus, minus] : [minus, plus];
}

/**
 * The loop oriented so its interior is on the `+perp` side of travel — the same
 * orientation law {@link wallBand} normalises its band loops to, so a cut and a band
 * can be asked the same question in the same way.
 */
const positive = (loop: EdgeLoop): EdgeLoop => (loopArea(loop) >= 0 ? loop : reverseLoop(loop));
