/**
 * **Wall joinery** — one boundary for a whole set of walls, with no line drawn inside
 * another wall's solid.
 *
 * ## What it replaces, and why it is one algorithm rather than three
 *
 * Until now a plan's poché came from one of three lowering paths, chosen by shape: an
 * axis-aligned grid union for orthogonal walls, a `clipper2-wasm` polygon boolean for
 * angled ones (only when the OPTIONAL dependency happened to be installed), and
 * per-segment rectangles with un-trimmed face lines for anything curved. Three paths
 * mean three sets of corner cases, an optional dependency that can move a drawing's
 * bytes, and a curved plan that draws its junctions wrong by construction.
 *
 * This is one path. It works on {@link EdgeLoop}s from `./band.ts`, so a straight run,
 * an oblique facade and a true arc are the same kind of thing; it is zero-dependency and
 * closed form, so a curved plan renders identically with and without clipper2; and it is
 * exact on rectilinear input, which `test/joinery-oracle.test.ts` checks against
 * `./union.ts` as an ORACLE (that module is kept for exactly that purpose).
 *
 * ## The algorithm, in four movements
 *
 * 1. **Split.** Every band edge and every opening-cut edge goes into one universe,
 *    tagged `(kind, wallIndex, loopIndex, edgeIndex)` — the canonical order, derived
 *    from the caller's own indices, so nothing depends on iteration order of a Map or on
 *    which pair happened to be tested first. Pairs are found through the shared
 *    {@link GridIndex} and each pair is intersected ONCE; both edges are split at the
 *    same INTERNED point object, so a junction is one vertex and not two that agree to
 *    fourteen decimal places.
 *
 * 2. **Classify.** Each sub-edge is probed just off either side of its own
 *    midpoint. A probe's *owner* is the thickest wall whose band contains it — or
 *    nothing, if any opening cut contains it. Thickest-wins is what makes a 100 mm
 *    partition on the same centreline as a 250 mm shell disappear INTO the shell rather
 *    than drawing its own faces inside it.
 *
 * 3. **Keep and direct.** An edge is on the OUTLINE iff exactly one side has an owner.
 *    It is on group `g`'s FILL iff exactly one side is owned by that group — so a
 *    thinner wall's end cap buried in a thicker wall of another material belongs to the
 *    thicker wall, and two groups' fills tile without overlapping. Every kept edge is
 *    directed so its solid side is on the right of travel (positive signed area,
 *    clockwise on screen — the sign `elements/roof.ts` and `geometry/polygon.ts` use).
 *
 * 4. **Chain.** Kept edges are walked into loops, taking the right-most turn at a vertex
 *    where several are unused so a pinch point yields simple loops rather than one
 *    figure-of-eight. Consecutive collinear lines and co-circular same-direction arcs
 *    merge; each loop is rotated to its lexicographically smallest vertex and the loops
 *    are sorted, so the output is a function of the input and not of the walk order.
 *
 * ## Determinism
 *
 * No `Math.random()`, no time, no Map-iteration-order dependence in any decision: every
 * ordering is either the caller's index tuple or a lexicographic sort of a quantised
 * key. `joinWalls` called twice on the same input is deep-equal, and permuting the
 * caller's arrays while keeping the `index` fields is a no-op — `test/joinery-oracle.test.ts`
 * asserts both.
 */

import type { Point } from "../ast.js";
import type { CompileWork } from "../compile-work.js";
import type { Arc } from "./arc.js";
import { arcPieces, arcPointAt, distPointToArc } from "./arc.js";
import { distPointToSegment } from "../geometry.js";
import { MITER_LIMIT } from "../scene.js";
import type { PathEdge, PathLoop, ScenePrim } from "../scene.js";
import type { GridBox } from "./grid-index.js";
import { GridIndex, MAX_CELLS_PER_BOX } from "./grid-index.js";
import {
  type Edge,
  type EdgeLoop,
  PointInterner,
  edgeEnd,
  edgeIsNull,
  edgeMid,
  edgeStart,
  edgeTangentAt,
  loopArea,
  loopBBox,
  loopWinding,
  pointKey,
  reverseEdge,
  SNAP_MM,
  tessellateLoops,
  unionBBox,
} from "./band.js";
import {
  type Vec2,
  arcParamSigned,
  circleCircle,
  cross2,
  dot2,
  lineCircleParams,
  lineLineParams,
  meetLines,
  parallel,
  perp,
  sub2,
  subArc,
  unit2,
} from "./intersect.js";

/* ---------------------------------------------------------------------------
 * Inputs
 * ------------------------------------------------------------------------- */

/** One wall, as plain data — no Scene, no theme, no resolved element. */
export interface JoineryWall {
  /** The caller's own index. It is the canonical tie-break, so it must be stable. */
  index: number;
  /** For diagnostics only; never read by a decision. */
  id: string;
  thickness: number;
  /** The hatch/material group whose fill this wall contributes to. */
  group: string;
  /**
   * A second, independent classification of the wall, read only when {@link joinWalls} is
   * asked for a {@link JoinerySplit} (an export that files walls on separate CAD layers).
   * Never read by a decision: ownership stays thickest-wins, so the outline and the fills
   * are the same with or without it.
   */
  face?: string;
  /** The wall's band, from `wallBand()`. */
  loops: EdgeLoop[];
  bbox: GridBox;
}

/** One opening's cut volume, from `openingCut()`. */
export interface JoineryCut {
  index: number;
  loop: EdgeLoop;
  bbox: GridBox;
}

/** What {@link joinWalls} produces: one outline, and one fill per requested group. */
export interface JoineryResult {
  outline: EdgeLoop[];
  fills: Array<{ group: string; loops: EdgeLoop[] }>;
  /** Present only when {@link joinWalls} was given `faces`. */
  split?: JoinerySplit;
}

/**
 * The same join, partitioned by each wall's {@link JoineryWall.face} — what a CAD export
 * needs to put exterior and interior walls on separate layers WITHOUT a second joinery.
 *
 * Both halves are read off the one classification the outline and fills come from, so a
 * split can only ever partition the drawing, never redraw it:
 *
 *  - `faces[f].runs` — the OUTLINE's edges whose solid side is face `f`'s: the owning wall's
 *    face, except that a tie between walls of equal thickness and the same group goes to
 *    the face listed first (see `faceAt`).
 *    The outline's own chains are cut wherever the owner's face changes, so a loop one face
 *    owns entirely comes out as that loop (merged and rotated exactly as the outline is), and
 *    a loop two faces share comes out as OPEN runs that together trace it. A chain the
 *    outline drops as dust is dropped here too.
 *  - `fills[g, f]` — group `g`'s fill restricted to face `f`: kept iff exactly one side is
 *    owned by that group and reads face `f`. The face is a function of the point, so the
 *    pairs tile group `g`'s fill without overlapping, as the groups tile the solid.
 */
export interface JoinerySplit {
  faces: Array<{ face: string; runs: EdgeLoop[] }>;
  fills: Array<{ group: string; face: string; loops: EdgeLoop[] }>;
}

/* ---------------------------------------------------------------------------
 * Tuning constants — all of them policy, all of them stated once
 * ------------------------------------------------------------------------- */

/**
 * A conservative reach for the per-wall spatial prefilter, as a multiple of the wall's
 * half-thickness.
 *
 * Every point of a band lies within `MITER_LIMIT · h` of the band's own boundary: a face
 * is `h` from the centreline, a square cap `√2 · h` from the end vertex, and a mitred
 * corner at most `MITER_LIMIT · h` from the vertex it turns about (past which `band.ts`
 * bevels). `1 + MITER_LIMIT` is that bound with slack, so a wall rejected by the filter
 * PROVABLY does not contain the point and never needs a winding test.
 */
const REACH_FACTOR = 1 + MITER_LIMIT;

/**
 * Loops smaller than this (mm²) are numerical dust and are dropped. A hundredth of a
 * square millimetre is a 0.1 x 0.1 mm square — an order below what `fmt2` can even print
 * and four orders below the smallest thing a plan draws.
 */
const MIN_LOOP_AREA = 1e-2;

/** Two directions closer than this in sine are collinear, for the merge pass. */
const MERGE_SIN = 1e-12;

/* ---------------------------------------------------------------------------
 * Phase 1 — one universe of tagged edges, split at every mutual crossing
 * ------------------------------------------------------------------------- */

/**
 * One walk of the chainer: the edges it visited, and whether it came back to where it
 * started. `closed: false` is a DEFECT REPORT, not a shape — see {@link finishLoops}.
 */
interface Chain {
  edges: EdgeLoop;
  closed: boolean;
}

/** An edge of the universe, with the tuple that gives it its canonical position. */
interface Tagged {
  /** `0` = a wall band edge, `1` = an opening cut edge. */
  kind: 0 | 1;
  /** The wall's or cut's `index`. */
  owner: number;
  loopIndex: number;
  edgeIndex: number;
  edge: Edge;
  bbox: GridBox;
  /** Split parameters in `(0, 1)`, with the interned point each one lands on. */
  splits: Array<{ t: number; p: Point }>;
}

/**
 * {@link pointKey} of a point, built at most once per point OBJECT for one `joinWalls` call.
 *
 * Every vertex the later phases key is an interned object, and each is keyed many times
 * over - by the grouping, by `sameDirection`, by the chainer, by the canonical rotation and
 * the final sort. A key is two roundings, two integer-to-text conversions and a
 * concatenation, and a freshly built string must be hashed again by every `Map` it meets;
 * the memo returns the SAME string, already hashed. It is a cache and not a decision:
 * `pointKey` is a total function of the coordinates and points are never mutated, so the
 * text is identical either way (`test/joinery-split-oracle.test.ts`). It is per call - a
 * `Map` owned by `joinWalls` - so nothing outlives the call.
 */
export type KeyOf = (p: Point) => string;

/** A fresh per-call {@link KeyOf}. Exported for `test/joinery-split-oracle.test.ts` only. */
export function keyMemo(): KeyOf {
  const memo = new Map<Point, string>();
  return (p) => {
    let k = memo.get(p);
    if (k === undefined) {
      k = pointKey(p);
      memo.set(p, k);
    }
    return k;
  };
}

const byTag = (a: Tagged, b: Tagged): number =>
  a.kind - b.kind || a.owner - b.owner || a.loopIndex - b.loopIndex || a.edgeIndex - b.edgeIndex;

/** A single edge's bounding box (arc bulges included, closed form). */
const edgeBBox = (e: Edge): GridBox => loopBBox([e]);

/** Is `p` inside a box grown by the interner's own fusing distance? */
const inGrownBox = (p: Point, b: GridBox): boolean =>
  p.x >= b.minX - SNAP_MM && p.x <= b.maxX + SNAP_MM && p.y >= b.minY - SNAP_MM && p.y <= b.maxY + SNAP_MM;

/**
 * Do two boxes come within the interner's fusing distance of each other? Grown by `SNAP_MM`
 * like {@link inGrownBox}: an edge ending a few µm short of another (a wall offset by less
 * than `SNAP_MM`) has a crossing the interner fuses onto its endpoint, and a strict overlap
 * test rejected that pair before the crossing was found - one face split, the other not, so
 * the chain could not close and a wall lost a piece (RM8.1d).
 */
const boxesOverlap = (a: GridBox, b: GridBox): boolean =>
  a.minX <= b.maxX + SNAP_MM && b.minX <= a.maxX + SNAP_MM && a.minY <= b.maxY + SNAP_MM && b.minY <= a.maxY + SNAP_MM;

/** A point's parameter along an edge: the projection for a line, the angle for an arc. */
function paramOf(e: Edge, p: Point): number {
  if (e.t === "arc") return arcParamSigned(e.arc, p);
  const d = sub2(e.b, e.a);
  const len2 = dot2(d, d);
  if (len2 === 0) return 0;
  return dot2(sub2(p, e.a), d) / len2;
}

/**
 * Every candidate crossing point of two edges, as raw (un-interned) points.
 *
 * Exported for `test/joinery-split-oracle.test.ts` only, which runs it against the form it
 * had before the axis-aligned shortcut below and compares the bits.
 */
export function crossPoints(a: Edge, b: Edge): Point[] {
  if (a.t === "line" && b.t === "line") {
    const d = sub2(a.b, a.a);
    const e = sub2(b.b, b.a);
    // A vertical x horizontal pair, answered before `parallel` - the general path's own
    // answer, reached without two square roots. For such a pair `parallel` is always false
    // (the cross product is the product of the two non-zero lengths, so the sine is 1 - or
    // NaN on an overflow, which also reads as not parallel), and `meetLines` then takes this
    // same pair of tests on this same `d`/`e` and returns this same point with no arithmetic
    // at all. Pinned bit for bit by `test/joinery-split-oracle.test.ts`.
    if (d.x === 0 && d.y !== 0 && e.y === 0 && e.x !== 0) return [{ x: a.a.x, y: b.a.y }];
    if (d.y === 0 && d.x !== 0 && e.x === 0 && e.y !== 0) return [{ x: b.a.x, y: a.a.y }];
    if (parallel(d, e)) {
      // Collinear (not merely parallel): split each at the other's interior endpoints.
      // Two disjoint parallel runs share no point and fall out of the interval test below.
      if (!parallel(d, sub2(b.a, a.a))) return [];
      return [b.a, b.b, a.a, a.b];
    }
    const m = meetLines(a.a, d, b.a, e);
    return m ? [m] : [];
  }
  if (a.t === "line" && b.t === "arc") return lineArcPoints(a, b.arc);
  if (a.t === "arc" && b.t === "line") return lineArcPoints(b, a.arc);
  if (a.t === "arc" && b.t === "arc") {
    const p = a.arc;
    const q = b.arc;
    const concentric =
      Math.hypot(p.center.x - q.center.x, p.center.y - q.center.y) < 1e-9 && Math.abs(p.r - q.r) < 1e-9;
    // Two runs of the SAME circle cross nowhere and overlap everywhere; the honest split
    // is at each other's endpoints, exactly as for a collinear pair of lines.
    if (concentric) return [q.a, q.b, p.a, p.b];
    return circleCircle(p.center, p.r, q.center, q.r);
  }
  return [];
}

function lineArcPoints(line: { a: Point; b: Point }, arc: Arc): Point[] {
  const d = sub2(line.b, line.a);
  return lineCircleParams(line.a, d, arc.center, arc.r).map((s) => ({
    x: line.a.x + s * d.x,
    y: line.a.y + s * d.y,
  }));
}

/**
 * Register a split of `e` at `p`, unless `p` is one of `e`'s own endpoints.
 *
 * The endpoint test is by interned KEY, not by distance — the interner is the single
 * place a positional tolerance lives, and a second epsilon here is a second opinion
 * about how many vertices a junction has.
 */
function addSplit(t: Tagged, p: Point): void {
  // Compared by OBJECT IDENTITY, not by key. `p` is already interned and so are the
  // edge's own endpoints, so two points at the same position ARE the same object - and
  // building a key string here instead costs three string allocations on the hottest
  // path in the layer (the pair scan calls this twice per candidate crossing).
  if (p === edgeStart(t.edge) || p === edgeEnd(t.edge)) return;
  const param = paramOf(t.edge, p);
  if (!(param > 0 && param < 1)) return;
  for (const s of t.splits) if (s.p === p) return;
  t.splits.push({ t: param, p });
}

/**
 * The universe's sub-edges after every mutual crossing has been cut in. Each candidate pair the
 * grid index hands the scan is counted into `work.joinerySplitTests` when a counter is given
 * (`src/compile-work.ts`); nothing returned depends on it.
 */
function splitAll(universe: Tagged[], intern: PointInterner, work: CompileWork | undefined): Tagged[] {
  const index = new GridIndex<number>(spanCell(universe.map((t) => t.bbox)));
  for (let i = 0; i < universe.length; i++) index.insert(universe[i]!.bbox, i);

  // One reused candidate buffer and a stamp array, so the pair scan allocates NOTHING per
  // edge. `forEach` visits an item once per shared cell; the stamp collapses those
  // repeats without a `Set`, and the sort restores the canonical (index) order the
  // interner's first-registration-wins rule depends on.
  const stamp = new Int32Array(universe.length).fill(-1);
  const candidates: number[] = [];
  const grown: GridBox = { minX: 0, minY: 0, maxX: 0, maxY: 0 };
  for (let i = 0; i < universe.length; i++) {
    const a = universe[i]!;
    candidates.length = 0;
    // Queried grown by `SNAP_MM`, as `boxesOverlap` tests: a pair a µm apart on either side of
    // a cell boundary shares no cell, so the strict box never handed it over (RM8.1d).
    grown.minX = a.bbox.minX - SNAP_MM;
    grown.minY = a.bbox.minY - SNAP_MM;
    grown.maxX = a.bbox.maxX + SNAP_MM;
    grown.maxY = a.bbox.maxY + SNAP_MM;
    index.forEach(grown, (j) => {
      if (j <= i || stamp[j] === i) return;
      stamp[j] = i;
      candidates.push(j);
    });
    candidates.sort((x, y) => x - y);
    if (work) work.joinerySplitTests += candidates.length;
    for (const j of candidates) {
      const b = universe[j]!;
      if (!boxesOverlap(a.bbox, b.bbox)) continue;
      for (const raw of crossPoints(a.edge, b.edge)) {
        // Reject before INTERNING. `crossPoints` answers for the infinite line and the
        // whole circle, so most candidates lie off both edges - and interning is the
        // expensive step (it fuses against a neighbourhood, not a single cell). A box
        // test grown by `SNAP_MM` is conservative: a candidate the interner could still
        // fuse onto an endpoint is inside it.
        if (!inGrownBox(raw, a.bbox) || !inGrownBox(raw, b.bbox)) continue;
        const p = intern.get(raw);
        addSplit(a, p);
        addSplit(b, p);
      }
    }
  }

  const out: Tagged[] = [];
  for (const t of universe) {
    if (t.splits.length === 0) {
      out.push(t);
      continue;
    }
    t.splits.sort((x, y) => x.t - y.t);
    const stops = [{ t: 0, p: edgeStart(t.edge) }, ...t.splits, { t: 1, p: edgeEnd(t.edge) }];
    for (let k = 0; k < stops.length - 1; k++) {
      const from = stops[k]!;
      const to = stops[k + 1]!;
      if (from.p === to.p) continue;
      const sub: Edge =
        t.edge.t === "line"
          ? { t: "line", a: from.p, b: to.p }
          : { t: "arc", arc: { ...subArc(t.edge.arc, from.t, to.t), a: from.p, b: to.p } };
      if (edgeIsNull(sub)) continue;
      out.push({ ...t, edge: sub, bbox: edgeBBox(sub), splits: [] });
    }
  }
  return out;
}

/* ---------------------------------------------------------------------------
 * Phase 2 — who owns each side
 *
 * The question is: for a sub-edge, which wall's material lies just off it on each side?
 *
 * **The offset is DERIVED from the geometry, never a constant.** An earlier version
 * stepped a fixed tenth of a millimetre; that is unsound wherever another boundary runs
 * closer than the step, because the step then lands past it and reports that band's
 * answer instead. It showed as an ODD vertex in the boundary graph — one sub-edge kept,
 * the one beside it dropped — and therefore as a chain that could not close. The offset
 * used here is
 *
 *     δ = min( nearest OTHER boundary / 2 , this edge's own span / 4 )
 *
 * so by construction nothing can be crossed on the way out, and the reading is the exact
 * limit value. The split phase is what makes the first term meaningful: after it, no
 * other boundary crosses this sub-edge's interior, so the distance from the midpoint to
 * every non-coincident edge is strictly positive.
 *
 * **Why not a purely analytic rule.** It is tempting to skip the offset entirely: the
 * split guarantees that every other band is either disjoint from the sub-edge (one
 * winding test at the midpoint answers both sides) or COINCIDENT with it (its material
 * side is then read off that edge's own direction, since `band.ts` orients every loop
 * material-on-`+perp`). That is sound for other bands, but it is NOT sound for the
 * sub-edge's OWN band, because a band may overlap itself — an acute corner between a bulging arc and a straight run
 * buries part of its own boundary inside its own solid, and there the true windings are
 * 2 and 1 rather than 1 and 0, so the edge must be dropped and the analytic rule keeps
 * it. (Nor can the winding be decomposed into "everything else, plus one for the
 * material side": ray casting is not local. Square loop, midpoint on the top edge — the
 * other three edges already contribute 1, so the decomposition reports 2 and 1 where the
 * truth is 1 and 0.) The offset asks the whole question at once and cannot disagree with
 * itself.
 *
 * The COINCIDENCE grouping is still what the phase is built on, for two reasons: it
 * deduplicates a face two walls share into one emitted edge, and it collapses N
 * coincident sub-edges into one pair of readings instead of N.
 * ------------------------------------------------------------------------- */

/** A sub-edge's owner on one side: the thickest wall whose material is there, or `null`. */
type Owner = JoineryWall | null;

/** Nonzero winding over a wall's whole band (its outer loop and any hole). */
function bandContains(w: JoineryWall, p: Point): boolean {
  let n = 0;
  for (const l of w.loops) n += loopWinding(l, p);
  return n !== 0;
}

/**
 * Owner priority: **thickest wins**, ties broken by the lower `index` - applied by
 * scanning a {@link byOwnership}-sorted candidate list and taking the first hit.
 *
 * That single rule is what makes a 100 mm partition drawn along the same centreline as a
 * 250 mm shell vanish into the shell instead of drawing two faces inside its poche - and
 * it is a rule about the WALLS, not about draw order, so it cannot be changed by
 * reordering statements.
 */
/** Thickest first, ties by index — the order a candidate list is scanned in. */
const byOwnership = (a: JoineryWall, b: JoineryWall): number => b.thickness - a.thickness || a.index - b.index;

/**
 * The walls a probe point may belong to, as {@link ownerAt} and {@link faceAt} ask them: `walls`
 * thickest-first ({@link byOwnership}), and `covers(i, p)`, whether `walls[i]` is one of the
 * walls NEAR the group's midpoint (some band edge of it within its reach) AND its band contains
 * `p`. Those are the two filters the classification always applied, one after the other: a wall
 * list built from the near walls, then a winding test. `covers` applies them lazily and in the
 * order that skips the most work (see `joinWalls`), and both are pure, so asking them in another
 * order cannot change an answer.
 */
interface Near {
  walls: readonly JoineryWall[];
  covers: (i: number, p: Point) => boolean;
}

/**
 * The wall a point belongs to, or `null` when it is in open air or inside an opening.
 * `near.walls` arrives thickest-first, so the FIRST band that covers the point is the
 * answer and the rest need no winding test — which matters, because the winding walk is
 * this layer's hottest loop.
 *
 * A cut wins over every wall: a doorway is a hole, and a hole is not owned. Whether ANY
 * cut contains the point is all that is asked of the cuts, so they are walked straight
 * out of the index's cells: a cut met in two cells is asked twice and answers the same,
 * and the order they come in cannot change an "any". (That walk used to go through
 * `queryBox`, which builds a `Set` and an array per probe only to de-duplicate them.)
 * Each cut edge wound is counted into `work.joineryWindingReads` when a counter is given.
 */
function ownerAt(p: Point, near: Near, cuts: GridIndex<JoineryCut>, work: CompileWork | undefined): Owner {
  let inCut = false;
  cuts.forEach({ minX: p.x, minY: p.y, maxX: p.x, maxY: p.y }, (c) => {
    if (inCut) return;
    if (work) work.joineryWindingReads += c.loop.length;
    if (loopWinding(c.loop, p) !== 0) inCut = true;
  });
  if (inCut) return null;
  for (let i = 0; i < near.walls.length; i++) if (near.covers(i, p)) return near.walls[i]!;
  return null;
}

/** One edge group, read on both sides: the owner, and (only for a split) that side's face. */
interface Classified {
  edge: Edge;
  plus: Owner;
  minus: Owner;
  plusFace?: string;
  minusFace?: string;
}

/** Run length of an edge — arc length for a curve, never its chord. */
const edgeLength = (e: Edge): number =>
  e.t === "arc" ? Math.abs(e.arc.r * e.arc.sweep) : Math.hypot(e.b.x - e.a.x, e.b.y - e.a.y);

/** Distance from a point to an edge — exact for both kinds, never sampled. */
const edgeDist = (p: Point, e: Edge): number =>
  e.t === "arc" ? distPointToArc(p, e.arc) : distPointToSegment(p, edgeStart(e), edgeEnd(e));

/**
 * A set of sub-edges that are geometrically the same curve — the unit everything after
 * the split works on.
 *
 * Grouping by {@link undirectedKey} is the deduplication: a face two walls share is one
 * group, classified once and emitted once. The representative is the member with the
 * smallest tag, so the group's direction is a function of the caller's own indices.
 *
 * (Each group used to carry the set of walls and cuts coincident with it, and the side
 * each one's material lay on. Nothing ever read it - classification probes both sides
 * of `rep` instead, for the reason the phase header gives - so it was dropped as dead
 * work; the probes, and therefore the output, never depended on it.)
 */
export interface EdgeGroup {
  rep: Edge;
  mid: Point;
}

/**
 * An edge's two endpoint keys in code-unit order - the order `Array.prototype.sort()`
 * gives strings, without allocating an array to sort.
 */
function endKeys(e: Edge, key: KeyOf): [string, string] {
  const ks = key(edgeStart(e));
  const ke = key(edgeEnd(e));
  return ks < ke ? [ks, ke] : [ke, ks];
}

/**
 * Canonical UNDIRECTED key of a sub-edge — the identity two coincident edges from two
 * different walls share, so a face drawn twice is emitted once.
 *
 * The two endpoint keys are sorted, so direction does not enter. An arc adds its centre,
 * radius, |sweep| **and its own MIDPOINT**, and the midpoint is the load-bearing part:
 * two arcs can share both endpoints and be different curves, and the sharpest case is
 * the one `examples/aquarium.arch` actually draws — a drum written as two semicircles
 * has, on each face, two arcs with the same endpoints, the same centre, the same radius
 * and the same |sweep|, differing only in which way round they go. A key without the
 * midpoint deduplicates one of them away and leaves half a circle where the drawing has
 * a whole one.
 */
function undirectedKey(e: Edge, key: KeyOf): string {
  const [k1, k2] = endKeys(e, key);
  if (e.t === "line") return `L|${k1}|${k2}`;
  // The midpoint is a fresh object every time, so it is keyed directly, not memoised.
  const mid = pointKey(arcPointAt(e.arc, 0.5));
  return `A|${k1}|${k2}|${mid}|${key(e.arc.center)}|${Math.round(e.arc.r * 1e6)}|${Math.round(Math.abs(e.arc.sweep) * 1e9)}`;
}

/**
 * The edges grouped by {@link undirectedKey}, in order of each group's first member, which
 * is its representative.
 *
 * A LINE's key is `L|k1|k2`, and since a point key holds exactly one `|` (an integer's text
 * never contains one), two line keys are equal exactly when their `(k1, k2)` pairs are. So
 * lines are grouped through two nested maps on the memoised, already hashed endpoint keys
 * and the concatenated key is never built: the same partition, without a fresh string to
 * hash per sub-edge. An arc's key carries its curve as well and is used whole; it starts
 * `A|`, so it never equals a line's and the two kinds can live in separate maps.
 *
 * Exported for `test/joinery-split-oracle.test.ts` only, which runs it against the single
 * string-keyed map it replaced and compares the groups.
 */
export function groupEdges(edges: readonly Edge[], key: KeyOf): EdgeGroup[] {
  const groups: EdgeGroup[] = [];
  const lineGroups = new Map<string, Map<string, EdgeGroup>>();
  const arcGroups = new Map<string, EdgeGroup>();
  for (const e of edges) {
    let row: Map<string, EdgeGroup>;
    let k: string;
    if (e.t === "line") {
      const [k1, k2] = endKeys(e, key);
      let r = lineGroups.get(k1);
      if (!r) {
        r = new Map();
        lineGroups.set(k1, r);
      }
      row = r;
      k = k2;
    } else {
      row = arcGroups;
      k = undirectedKey(e, key);
    }
    if (!row.has(k)) {
      const g = { rep: e, mid: edgeMid(e) };
      row.set(k, g);
      groups.push(g);
    }
  }
  return groups;
}

/**
 * A box no point that the classification measures or winds on some edges lies outside, and the
 * `slack` every test against it adds; `null` when a coordinate is not finite, and such a box
 * never prunes anything.
 *
 * An ARC counts as its whole circle plus its two ends. `distPointToArc` and the winding test
 * both read points of the circle that the arc's own extremes need not bound: an interned end
 * sits up to `SNAP_MM` off the circle, so the sweep they measure from is not quite the one the
 * ends span. The slack covers the floating-point error of what is compared with the box:
 * `SNAP_MM`, plus a millionth of the magnitudes involved, which is far above both the rounding
 * of a distance or a ray crossing at any coordinate and the square-root error of an arc's ray
 * crossing near its tangent (about `r · 3e-8`).
 */
interface Reach extends GridBox {
  slack: number;
}

/** The {@link Reach} of some edges. */
function reachBox(edges: readonly Edge[]): Reach | null {
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  let size = 0;
  // `Math.min`/`Math.max`, not a comparison: they carry a NaN through, and a NaN box is `null`.
  const take = (x: number, y: number): void => {
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x);
    maxY = Math.max(maxY, y);
  };
  for (const e of edges) {
    if (e.t === "line") {
      take(e.a.x, e.a.y);
      take(e.b.x, e.b.y);
      continue;
    }
    const { center: c, a, b } = e.arc;
    const r = Math.abs(e.arc.r);
    take(c.x - r, c.y - r);
    take(c.x + r, c.y + r);
    take(a.x, a.y);
    take(b.x, b.y);
    size = Math.max(size, r);
  }
  if (!(Number.isFinite(minX) && Number.isFinite(minY) && Number.isFinite(maxX) && Number.isFinite(maxY))) return null;
  size += Math.max(-minX, -minY, maxX, maxY, 0);
  return { minX, minY, maxX, maxY, slack: SNAP_MM + 1e-6 * size };
}

/** The union of some {@link Reach}es; `null` when one is. */
function unionReach(boxes: readonly (Reach | null)[]): Reach | null {
  const out = { ...boxes[0]! };
  for (const b of boxes) {
    if (b === null) return null;
    out.minX = Math.min(out.minX, b.minX);
    out.minY = Math.min(out.minY, b.minY);
    out.maxX = Math.max(out.maxX, b.maxX);
    out.maxY = Math.max(out.maxY, b.maxY);
    out.slack = Math.max(out.slack, b.slack);
  }
  return out;
}

/** The slack a test of `p` against `b` adds: the box's own, plus a millionth of `p`'s magnitude. */
const slackAt = (b: Reach, p: Point): number => b.slack + 1e-6 * (Math.abs(p.x) + Math.abs(p.y));

/**
 * PROVABLY every edge in `b` is more than `r` from `p`: some axis gap to the box exceeds `r` plus
 * the slack, and an edge lies inside its box. False whenever anything is NaN, so a NaN is read.
 */
function far(b: Reach | null, p: Point, r: number): boolean {
  if (b === null) return false;
  const s = r + slackAt(b, p);
  return b.minX - p.x > s || p.x - b.maxX > s || b.minY - p.y > s || p.y - b.maxY > s;
}

/**
 * PROVABLY a winding test of `p` against the loops in `b` counts 0 (`loopWinding`, which casts a
 * `+x` ray): `p` lies above or below every edge, so no edge straddles the ray's line (a straight
 * edge's test compares the very coordinates the box was built from), or right of every edge, so
 * no crossing lies on the ray. Left of the box is NOT read: the crossings there cancel only as a
 * whole loop, and a skipped near-tangent arc crossing could break that.
 */
function cannotWind(b: Reach | null, p: Point): boolean {
  if (b === null) return false;
  const s = slackAt(b, p);
  return p.y < b.minY - s || p.y > b.maxY + s || p.x > b.maxX + s;
}

/**
 * Cell size for the fine index behind `dmin` ({@link classify}): {@link pointCell}'s, doubled until the
 * boxes occupy at most {@link FINE_CELLS_PER_BOX} cells each on average, counted as `GridIndex.insert`
 * buckets them. The queries are points, so the finest cell is best, but a band's tiny bevel pieces can
 * make the median so small that each long face lands in thousands of cells; the cap keeps building the
 * index linear in the edges. Each doubling is one pass over the boxes, and the doubling ends at the
 * latest once the largest box spans two cells a side.
 */
function fineCell(boxes: readonly GridBox[]): number {
  let cell = pointCell(boxes);
  for (;;) {
    let total = 0;
    for (const b of boxes) {
      const cols = Math.floor(b.maxX / cell) - Math.floor(b.minX / cell) + 1;
      const rows = Math.floor(b.maxY / cell) - Math.floor(b.minY / cell) + 1;
      total += Math.min(cols * rows, MAX_CELLS_PER_BOX);
    }
    if (!(total > FINE_CELLS_PER_BOX * boxes.length)) return cell;
    cell *= 2;
  }
}

/** The average cells per box {@link fineCell} allows. */
const FINE_CELLS_PER_BOX = 8;

/**
 * Phase 2 itself: each edge group's two readings (see the phase header), and a face for each when
 * `faces` is given. `walls` and `cuts` come sorted by `index`.
 *
 * ## What a group reads, and what it may skip (card RM9.123)
 *
 * A group reads two things off the wall index's CELL that holds its midpoint (`wallIndex`, whose
 * boxes are each band edge's box grown by the wall's reach): the walls NEAR the midpoint (a band
 * edge of the wall within its reach, the candidates a probe may belong to), and `dmin`, the nearest
 * boundary at least `SNAP_MM` away, of which only `min(cap, dmin / 2)` is ever used. Reading every
 * entry of the cell for both was sub-edges x band-edges when bands overlap: a cell of 200 overlapping
 * walls handed each group all of their 20,000 edges. Each read is now asked only where it can matter,
 * and every skip is PROVEN not to change the answer:
 *
 *  - `dmin` changes the result only through an edge nearer than `2 · cap`, so it reads only the cell's
 *    entries a second, fine index (each edge's own {@link reachBox}) puts within that, and the cuts
 *    whose box comes that near. Restricted to the cell's own entries (`inCell`), so the set it could
 *    read is still the cell's, as before.
 *  - A probe asks the cell's walls in the same order (thickest first), and a wall can be its owner only
 *    if its band contains the probe ({@link cannotWind} rules most out with no read) and it is near the
 *    midpoint: asked once per group and wall, reading the wall's entries in the cell only until one is
 *    within reach, and skipping the entries (and whole walls) whose box is beyond it.
 *
 * So the walls a probe could pick and the offset it is read at are the ones the full scan produced,
 * and the output is byte-identical (`test/joinery-classify.test.ts` holds this against the full scan).
 * The work is counted (`src/compile-work.ts`): into `work.joineryClassifyReads` each entry a cell hands
 * over, each edge the fine index or a near-test hands over (read or pruned), each cut asked and each cut
 * edge measured; into `work.joineryWindingReads` each wall asked about a probe and each edge a winding
 * test walks (`ownerAt` adds the cut edges it winds).
 *
 * Two walls that share an `index` share a slot, and the full scan kept the first one met; reading
 * lazily cannot tell which that was, so such an input (no caller makes one) takes the full scan.
 */
function classify(
  groups: readonly EdgeGroup[],
  walls: readonly JoineryWall[],
  cuts: readonly JoineryCut[],
  faces: readonly string[] | undefined,
  work: CompileWork | undefined,
  offsets?: number[],
): Classified[] {
  let reads = 0;
  let winds = 0;
  // Spatial index over each wall's BAND EDGES, so the containment question reaches only
  // the walls actually near the point. Indexing the wall's whole bbox instead is what
  // made this the hot loop: a closed ring's band bbox is the WHOLE BUILDING, so every
  // midpoint wound every wall in the plan.
  const reachOf = (w: JoineryWall): number => (w.thickness / 2) * REACH_FACTOR;
  const edgeBoxes: GridBox[] = [];
  const entries: Array<{ wall: JoineryWall; edge: Edge; reach: number; slot: number }> = [];
  // One SLOT per distinct wall `index`, so a group can de-duplicate candidate walls by
  // index with a stamp array instead of a `Set` per group. Keyed by the index VALUE, as the
  // `Set` was, so two walls that shared an index would still collapse to the first one met.
  const slotOf = new Map<number, number>();
  for (const w of walls) {
    const reach = reachOf(w);
    let slot = slotOf.get(w.index);
    if (slot === undefined) {
      slot = slotOf.size;
      slotOf.set(w.index, slot);
    }
    for (const l of w.loops) {
      for (const e of l) {
        const b = edgeBBox(e);
        // Grown by the offset ceiling too: a wall that covers the PROBE must be a
        // candidate, and the probe sits up to `SNAP_MM * 4` off the midpoint queried.
        const g = reach + SNAP_MM * 4;
        const box = { minX: b.minX - g, minY: b.minY - g, maxX: b.maxX + g, maxY: b.maxY + g };
        edgeBoxes.push(box);
        entries.push({ wall: w, edge: e, reach: g, slot });
      }
    }
  }
  // Sized by `pointCell`, because the queries here are single POINTS: a fine cell keeps
  // the candidate list per probe short, and the distance test that follows is what stops
  // a winding walk. Coarsening it to `spanCell` was measured and is 50% slower overall.
  const wallIndex = new GridIndex<number>(pointCell(edgeBoxes));
  for (let i = 0; i < entries.length; i++) wallIndex.insert(edgeBoxes[i]!, i);
  const cutIndex = new GridIndex<JoineryCut>(pointCell(cuts.map((c) => c.bbox)));
  for (const c of cuts) cutIndex.insert(c.bbox, c);

  const pointBox = (p: Point): GridBox => ({ minX: p.x, minY: p.y, maxX: p.x, maxY: p.y });
  const bandSize = (w: JoineryWall): number => w.loops.reduce((n, l) => n + l.length, 0);

  /** Group `gi`'s readings, given its offset ceiling, its `dmin` and its candidate walls. */
  const readGroup = (gi: number, cap: number, dmin: number, near: Near): Classified => {
    const g = groups[gi]!;
    // A floor keeps a pathologically close neighbour from collapsing the step to zero.
    const d = Math.max(Math.min(cap, dmin / 2), 1e-9);
    if (offsets) offsets[gi] = d;
    const n = perp(edgeTangentAt(g.rep, g.mid));
    const read = (sign: 1 | -1): Owner => {
      const p = { x: g.mid.x + sign * n.x * d, y: g.mid.y + sign * n.y * d };
      return ownerAt(p, near, cutIndex, work);
    };
    const plus = read(1);
    const minus = read(-1);
    if (!faces) return { edge: g.rep, plus, minus };
    // A split also asks which FACE the solid on each side belongs to (`faceAt`), at the
    // very probe point the owner was read at.
    const face = (sign: 1 | -1, owner: Owner): string | undefined => {
      const p = { x: g.mid.x + sign * n.x * d, y: g.mid.y + sign * n.y * d };
      return faceAt(p, owner, near, faces);
    };
    return { edge: g.rep, plus, minus, plusFace: face(1, plus), minusFace: face(-1, minus) };
  };

  /**
   * The ceiling is deliberately SMALL - four times the interner's own fusing distance,
   * or a quarter of the edge if that is smaller. It does not need to be the largest
   * safe step, only a safe one, and a large ceiling makes the search box large too.
   */
  const capOf = (g: EdgeGroup): number => {
    let cap = Math.min(edgeLength(g.rep) / 4, SNAP_MM * 4);
    if (g.rep.t === "arc") cap = Math.min(cap, g.rep.arc.r / 4);
    return cap;
  };

  const out = new Array<Classified>(groups.length);
  if (slotOf.size !== walls.length) {
    // The full scan, kept for walls that share an index (see above).
    const seen = new Int32Array(slotOf.size).fill(-1);
    groups.forEach((g, gi) => {
      const mid = g.mid;
      const near: JoineryWall[] = [];
      let dmin = Number.POSITIVE_INFINITY;
      wallIndex.forEach(pointBox(mid), (i) => {
        const en = entries[i]!;
        reads++;
        const d = edgeDist(mid, en.edge);
        if (d >= SNAP_MM && d < dmin) dmin = d;
        if (d > en.reach || seen[en.slot] === gi) return;
        seen[en.slot] = gi;
        near.push(en.wall);
      });
      cutIndex.forEach(pointBox(mid), (c) => {
        reads += 1 + c.loop.length;
        for (const e of c.loop) {
          const d = edgeDist(mid, e);
          if (d >= SNAP_MM && d < dmin) dmin = d;
        }
      });
      near.sort(byOwnership);
      const covers = (i: number, p: Point): boolean => {
        winds += 1 + bandSize(near[i]!);
        return bandContains(near[i]!, p);
      };
      out[gi] = readGroup(gi, capOf(g), dmin, { walls: near, covers });
    });
    if (work) {
      work.joineryClassifyReads += reads;
      work.joineryWindingReads += winds;
    }
    return out;
  }

  // Indices are distinct, so slot `s` is `walls[s]`.
  const own = entries.map((en) => reachBox([en.edge]));
  const bandBoxes = walls.map((w) => reachBox(w.loops.flat()));
  const bandSizes = walls.map(bandSize);
  const rank = new Int32Array(walls.length);
  const owning = [...walls.keys()].sort((a, b) => byOwnership(walls[a]!, walls[b]!));
  for (let k = 0; k < owning.length; k++) rank[owning[k]!] = k;
  const cutReach = new Map(cuts.map((c) => [c, reachBox(c.loop)]));
  // The fine index behind `dmin`: each edge's own box, a non-finite one in every query's answer.
  const fine = new GridIndex<number>(fineCell(own.filter((b): b is Reach => b !== null)));
  let fineSlack = 0;
  own.forEach((b, i) => {
    fine.insert(b ?? { minX: Number.NaN, minY: Number.NaN, maxX: Number.NaN, maxY: Number.NaN }, i);
    if (b) fineSlack = Math.max(fineSlack, b.slack);
  });

  // The groups by the wall-index cell their midpoint is in: a cell is read once for all of them.
  // `Math.floor(v / cellSize)` is the index's own cell rule, so a cell here is the one it visits.
  const size = wallIndex.cellSize;
  const cells = new Map<number, Map<number, number[]>>();
  groups.forEach((g, gi) => {
    const cx = Math.floor(g.mid.x / size);
    const cy = Math.floor(g.mid.y / size);
    let col = cells.get(cx);
    if (!col) {
      col = new Map();
      cells.set(cx, col);
    }
    const list = col.get(cy);
    if (list) list.push(gi);
    else col.set(cy, [gi]);
  });

  const inCell = new Int32Array(entries.length).fill(-1);
  const slotIn = new Int32Array(walls.length).fill(-1);
  const slotPos = new Int32Array(walls.length);
  // `known[s] === stamp` once the current group has asked whether wall `s` is near; `isNear[s]` is the answer.
  const known = new Int32Array(walls.length).fill(-1);
  const isNear = new Uint8Array(walls.length);
  let cell = 0;
  let stamp = 0;
  for (const col of cells.values()) {
    for (const members of col.values()) {
      cell++;
      // The entries the full scan read for every group here, in its order: the cell, then overflow.
      const slots: number[] = [];
      const lists: number[][] = [];
      wallIndex.forEach(pointBox(groups[members[0]!]!.mid), (i) => {
        reads++;
        inCell[i] = cell;
        const s = entries[i]!.slot;
        if (slotIn[s] !== cell) {
          slotIn[s] = cell;
          slotPos[s] = slots.length;
          slots.push(s);
          lists.push([]);
        }
        lists[slotPos[s]!]!.push(i);
      });
      // The cell's walls thickest first, the order the full scan sorted its candidates into.
      const order = slots.map((_, k) => k).sort((a, b) => rank[slots[a]!]! - rank[slots[b]!]!);
      const cellSlots = order.map((k) => slots[k]!);
      const cellLists = order.map((k) => lists[k]!);
      const cellBoxes = cellLists.map((list) => unionReach(list.map((i) => own[i]!)));
      const cellWalls = cellSlots.map((s) => walls[s]!);

      for (const gi of members) {
        const g = groups[gi]!;
        const mid = g.mid;
        const cap = capOf(g);
        const r = 2 * cap;
        const q = stamp++;
        let dmin = Number.POSITIVE_INFINITY;
        const s = r + fineSlack + 2e-6 * (Math.abs(mid.x) + Math.abs(mid.y));
        fine.forEach({ minX: mid.x - s, minY: mid.y - s, maxX: mid.x + s, maxY: mid.y + s }, (i) => {
          reads++;
          if (inCell[i] !== cell || far(own[i]!, mid, r)) return;
          const d = edgeDist(mid, entries[i]!.edge);
          if (d >= SNAP_MM && d < dmin) dmin = d;
        });
        cutIndex.forEach(pointBox(mid), (c) => {
          reads++;
          if (far(cutReach.get(c)!, mid, r)) return;
          reads += c.loop.length;
          for (const e of c.loop) {
            const d = edgeDist(mid, e);
            if (d >= SNAP_MM && d < dmin) dmin = d;
          }
        });
        const covers = (k: number, p: Point): boolean => {
          winds++;
          const w = cellSlots[k]!;
          if (cannotWind(bandBoxes[w]!, p)) return false;
          if (known[w] !== q) {
            known[w] = q;
            isNear[w] = 0;
            const list = cellLists[k]!;
            const reach = entries[list[0]!]!.reach;
            if (!far(cellBoxes[k]!, mid, reach)) {
              for (const i of list) {
                reads++;
                if (far(own[i]!, mid, reach)) continue;
                if (!(edgeDist(mid, entries[i]!.edge) > reach)) {
                  isNear[w] = 1;
                  break;
                }
              }
            }
          }
          if (isNear[w] === 0) return false;
          winds += bandSizes[w]!;
          return bandContains(walls[w]!, p);
        };
        out[gi] = readGroup(gi, cap, dmin, { walls: cellWalls, covers });
      }
    }
  }
  if (work) {
    work.joineryClassifyReads += reads;
    work.joineryWindingReads += winds;
  }
  return out;
}

/* ---------------------------------------------------------------------------
 * Phase 4 — chaining kept edges into loops
 * ------------------------------------------------------------------------- */

/** Unit direction of travel LEAVING an edge's start / ARRIVING at its end. */
const outDir = (e: Edge): Vec2 => edgeTangentAt(e, edgeStart(e));
const inDir = (e: Edge): Vec2 => edgeTangentAt(e, edgeEnd(e));

/** Signed turn from `a` to `b`, in `(−π, π]`. Positive = clockwise on screen. */
const turn = (a: Vec2, b: Vec2): number => Math.atan2(cross2(a, b), dot2(a, b));

/**
 * Walk directed edges into closed loops.
 *
 * At a vertex where several unused edges leave, the RIGHT-most turn is taken. That is
 * what makes a pinch point — two parts of the solid meeting at a single vertex — come
 * apart into two simple loops instead of one self-touching figure of eight, and it is
 * the curved analogue of the left-most-turn rule `./union.ts` uses on its rectilinear
 * grid (the two differ only because the two walks carry opposite orientations).
 *
 * Start vertices are visited in sorted key order and each vertex's outgoing list is
 * sorted by undirected key, so the loop set — and the order it comes out in — is a
 * function of the edges alone.
 */
function chainLoops(edges: readonly Edge[], key: KeyOf): Chain[] {
  const outgoing = new Map<string, number[]>();
  for (let i = 0; i < edges.length; i++) {
    const k = key(edgeStart(edges[i]!));
    const list = outgoing.get(k);
    if (list) list.push(i);
    else outgoing.set(k, [i]);
  }
  // Each edge's undirected key, computed at most ONCE and only for edges that share a start
  // vertex with another (a lone edge is never compared). It is derived from the edge as
  // passed, not borrowed from the grouping pass: a reversed edge's arc midpoint is a fresh
  // floating-point evaluation that can round to a different key.
  const keyOf = new Array<string | undefined>(edges.length);
  const undirected = (i: number): string => (keyOf[i] ??= undirectedKey(edges[i]!, key));
  for (const list of outgoing.values()) {
    if (list.length < 2) continue;
    list.sort((a, b) => {
      const ka = undirected(a);
      const kb = undirected(b);
      return ka < kb ? -1 : ka > kb ? 1 : a - b;
    });
  }

  const used = new Array<boolean>(edges.length).fill(false);
  const startKeys = [...outgoing.keys()].sort();
  const loops: Chain[] = [];

  const takeNext = (vertexKey: string, arriving: Vec2 | null): number | null => {
    const list = outgoing.get(vertexKey);
    if (!list) return null;
    const free = list.filter((i) => !used[i]);
    if (free.length === 0) return null;
    if (free.length === 1 || !arriving) return free[0]!;
    let best = free[0]!;
    let bestTurn = -Infinity;
    for (const i of free) {
      const t = turn(arriving, outDir(edges[i]!));
      if (t > bestTurn) {
        bestTurn = t;
        best = i;
      }
    }
    return best;
  };

  for (const start of startKeys) {
    for (const seed of outgoing.get(start) ?? []) {
      if (used[seed]) continue;
      const loop: EdgeLoop = [];
      let cur: number | null = seed;
      let arriving: Vec2 | null = null;
      let closed = false;
      while (cur !== null) {
        used[cur] = true;
        const e = edges[cur]!;
        loop.push(e);
        const endKey = key(edgeEnd(e));
        if (endKey === start) {
          closed = true;
          break;
        }
        arriving = inDir(e);
        cur = takeNext(endKey, arriving);
      }
      if (loop.length > 0) loops.push({ edges: loop, closed });
    }
  }
  return loops;
}

/** Are two consecutive edges the same straight line, running the same way? */
function mergeableLines(a: Edge, b: Edge): boolean {
  if (a.t !== "line" || b.t !== "line") return false;
  const d1 = sub2(a.b, a.a);
  const d2 = sub2(b.b, b.a);
  const l1 = Math.hypot(d1.x, d1.y);
  const l2 = Math.hypot(d2.x, d2.y);
  if (l1 === 0 || l2 === 0) return false;
  return Math.abs(cross2(d1, d2)) / (l1 * l2) < MERGE_SIN && dot2(d1, d2) > 0;
}

/** Are two consecutive edges arcs of the SAME circle, turning the same way? */
function mergeableArcs(a: Edge, b: Edge, key: KeyOf): boolean {
  if (a.t !== "arc" || b.t !== "arc") return false;
  return (
    key(a.arc.center) === key(b.arc.center) &&
    Math.abs(a.arc.r - b.arc.r) < 1e-9 &&
    Math.sign(a.arc.sweep) === Math.sign(b.arc.sweep)
  );
}

/** The two edges as one. Caller has checked they are mergeable and consecutive. */
function mergeEdges(a: Edge, b: Edge): Edge {
  if (a.t === "line" && b.t === "line") return { t: "line", a: a.a, b: b.b };
  if (a.t === "arc" && b.t === "arc") {
    return {
      t: "arc",
      arc: { ...a.arc, b: b.arc.b, sweep: a.arc.sweep + b.arc.sweep },
    };
  }
  return a;
}

/**
 * Collapse consecutive collinear lines and co-circular same-direction arcs, cyclically.
 *
 * A joined wall's straight facade arrives here as one sub-edge per crossing it survived,
 * and a reader is entitled to one line. The wrap-around pass matters as much as the
 * inner one: without it a facade that happens to have been chained starting in its
 * middle keeps a seam at an arbitrary point, and the loop's byte output would depend on
 * where the walk began.
 */
function mergeInner(loop: EdgeLoop, key: KeyOf): EdgeLoop {
  if (loop.length < 2) return loop;
  const out: EdgeLoop = [];
  for (const e of loop) {
    const prev = out[out.length - 1];
    if (prev && (mergeableLines(prev, e) || mergeableArcs(prev, e, key))) out[out.length - 1] = mergeEdges(prev, e);
    else out.push(e);
  }
  return out;
}

/** {@link mergeInner}, plus the wrap-around join. Only valid on a CLOSED chain. */
function mergeRuns(loop: EdgeLoop, key: KeyOf): EdgeLoop {
  const out = mergeInner(loop, key);
  // Wrap-around: the last edge may continue into the first.
  while (out.length > 2) {
    const last = out[out.length - 1]!;
    const first = out[0]!;
    if (!mergeableLines(last, first) && !mergeableArcs(last, first, key)) break;
    // A full circle must not be merged away into a zero-sweep nothing: two half-turns of
    // the same circle ARE the loop, and joining them leaves one edge with no room to be
    // both the start and the end of itself.
    if (last.t === "arc" && first.t === "arc" && Math.abs(last.arc.sweep + first.arc.sweep) >= Math.PI * 2 - 1e-9) {
      break;
    }
    out[0] = mergeEdges(last, first);
    out.pop();
  }
  return out;
}

/** Rotate a loop so it begins at its lexicographically smallest vertex key. */
function canonicalRotation(loop: EdgeLoop, key: KeyOf): EdgeLoop {
  if (loop.length < 2) return loop;
  let at = 0;
  let best = key(edgeStart(loop[0]!));
  for (let i = 1; i < loop.length; i++) {
    const k = key(edgeStart(loop[i]!));
    if (k < best) {
      best = k;
      at = i;
    }
  }
  return at === 0 ? loop : [...loop.slice(at), ...loop.slice(0, at)];
}

/**
 * Merge, rotate, drop dust, and sort — the one place a loop set becomes canonical.
 *
 * **An UNCLOSED chain is normalised differently, and that is load-bearing.** A boundary
 * is a closed 1-manifold, so a chain that dead-ends means the classification was
 * inconsistent — a real defect, and one the properties in `test/joinery-oracle.test.ts`
 * are there to catch. What must not happen is this pass hiding it: the wrap-around merge
 * assumes the last edge continues into the first, and applied to a dead-end chain it
 * FABRICATES an edge spanning from the tail's start to the head's end — a face line
 * across ground neither wall occupies, which then reads as a boundary with air on both
 * sides. (Measured: a chain that had lost its `(3991, −155) → (10000, −155)` face came
 * back carrying an invented `(3991, −155) → (3155, −155)` instead.) The same goes for
 * the canonical rotation, which is only meaningful on a cycle. So an unclosed chain is
 * passed through with its inner merges only, exactly as computed.
 */
function finishLoops(chains: Chain[], key: KeyOf): EdgeLoop[] {
  const out = chains
    .map((c) => (c.closed ? canonicalRotation(mergeRuns(c.edges, key), key) : mergeInner(c.edges, key)))
    .filter((l) => l.length > 0 && Math.abs(loopArea(l)) >= MIN_LOOP_AREA);
  out.sort((a, b) => {
    const ka = key(edgeStart(a[0]!));
    const kb = key(edgeStart(b[0]!));
    return ka < kb ? -1 : ka > kb ? 1 : Math.abs(loopArea(b)) - Math.abs(loopArea(a));
  });
  return out;
}

/* ---------------------------------------------------------------------------
 * The join
 * ------------------------------------------------------------------------- */

/**
 * What {@link joinWalls} hands a `trace`: the classification's input and its answer, with the
 * offset each group's probes were read at. For `test/joinery-classify-oracle.test.ts` only, which
 * holds it against the full scan it replaced.
 */
export interface ClassifyTrace {
  groups: readonly EdgeGroup[];
  walls: readonly JoineryWall[];
  cuts: readonly JoineryCut[];
  faces: readonly string[] | undefined;
  classified: ReadonlyArray<{
    plus: JoineryWall | null;
    minus: JoineryWall | null;
    plusFace?: string;
    minusFace?: string;
  }>;
  offsets: readonly number[];
}

/**
 * Join a set of wall bands into one outline plus one fill region per material group.
 *
 * Pure: no I/O, no clock, no randomness, and no dependence on the ORDER of the `walls`
 * or `cuts` arrays — every decision keys off their `index` fields. See the module header
 * for the four movements. `work`, when given, counts the split phase's candidate pairs and
 * the classification's reads (`src/compile-work.ts`); an out-parameter only, as is `trace`.
 */
export function joinWalls(
  walls: readonly JoineryWall[],
  cuts: readonly JoineryCut[],
  groups: readonly string[],
  faces?: readonly string[],
  work?: CompileWork,
  trace?: (t: ClassifyTrace) => void,
): JoineryResult {
  const empty: JoineryResult = { outline: [], fills: groups.map((group) => ({ group, loops: [] })) };
  if (walls.length === 0) return empty;

  const intern = new PointInterner();

  /**
   * Re-intern an incoming edge's endpoints through THIS call's interner.
   *
   * The caller built its bands and cuts with an interner of its own, and `joinWalls`
   * cannot assume it was the same one. Without this the two are separate authorities: a
   * band vertex and a split point at the identical position are different OBJECTS, so
   * every identity test in the layer silently answers "different" - `addSplit` then
   * registers a split AT an endpoint and emits a sub-edge a hundredth of a millimetre
   * long, which surfaces as a one-edge "loop" of its own in the output. One interner per
   * call, seeded from the input, is the whole fix; it also frees the caller from having
   * to share one.
   */
  const renorm = (e: Edge): Edge =>
    e.t === "line"
      ? { t: "line", a: intern.get(e.a), b: intern.get(e.b) }
      : { t: "arc", arc: { ...e.arc, a: intern.get(e.arc.a), b: intern.get(e.arc.b) } };

  // Canonical universe: wall band edges first (by wall index, then loop, then edge),
  // then opening cuts. The tuple is the caller's, so a permuted input is a no-op.
  const universe: Tagged[] = [];
  const wallsSorted = [...walls].sort((a, b) => a.index - b.index);
  const cutsSorted = [...cuts].sort((a, b) => a.index - b.index);
  for (const w of wallsSorted) {
    for (let li = 0; li < w.loops.length; li++) {
      const loop = w.loops[li]!;
      for (let ei = 0; ei < loop.length; ei++) {
        const e = loop[ei]!;
        if (edgeIsNull(e)) continue;
        const edge = renorm(e);
        universe.push({
          kind: 0,
          owner: w.index,
          loopIndex: li,
          edgeIndex: ei,
          edge,
          bbox: edgeBBox(edge),
          splits: [],
        });
      }
    }
  }
  for (const c of cutsSorted) {
    for (let ei = 0; ei < c.loop.length; ei++) {
      const e = c.loop[ei]!;
      if (edgeIsNull(e)) continue;
      const edge = renorm(e);
      universe.push({ kind: 1, owner: c.index, loopIndex: 0, edgeIndex: ei, edge, bbox: edgeBBox(edge), splits: [] });
    }
  }
  universe.sort(byTag);
  if (universe.length === 0) return empty;

  const pieces = splitAll(universe, intern, work);
  const key = keyMemo();

  // GROUP the sub-edges by canonical key. This is the deduplication (a face two walls
  // share is emitted once) and it happens BEFORE classification, so N coincident sub-edges
  // cost one pair of readings rather than N.
  const edgeGroups = groupEdges(
    pieces.map((t) => t.edge),
    key,
  );

  const offsets: number[] = [];
  const classified = classify(edgeGroups, wallsSorted, cutsSorted, faces, work, trace && offsets);
  trace?.({ groups: edgeGroups, walls: wallsSorted, cuts: cutsSorted, faces, classified, offsets });

  // OUTLINE: exactly one side owned. Directed so the solid is on the +perp side, which is
  // the clockwise-positive orientation this codebase uses for "material inside". No
  // dedupe pass is needed — the groups ARE the deduplication.
  const outlineEdges: Edge[] = [];
  // The face of each kept edge's solid side — recorded only for a split, which is the one
  // reader. Keyed by the edge OBJECT the chainer is handed and hands back.
  const faceOfEdge = faces ? new Map<Edge, string>() : null;
  for (const c of classified) {
    const inPlus = c.plus !== null;
    const inMinus = c.minus !== null;
    if (inPlus === inMinus) continue;
    const kept = inPlus ? c.edge : reverseEdge(c.edge);
    outlineEdges.push(kept);
    faceOfEdge?.set(kept, (inPlus ? c.plusFace : c.minusFace)!);
  }

  const outlineChains = chainLoops(outlineEdges, key);
  const outline = finishLoops(outlineChains, key);

  // FILL of group g: exactly one side owned BY THAT GROUP. A thinner wall's cap buried in
  // a thicker wall of another material therefore belongs to the thicker one, and two
  // groups' fills tile without overlapping.
  const fills = groups.map((group) => {
    // When every side of every edge reads the same for "owned by `group`" as for "owned",
    // this pass keeps and directs exactly the edges the outline pass did, in the same
    // order (a reversed one as a fresh but equal object), and chaining reads only the
    // edges' values. So the outline's loops ARE this fill - the common case of a
    // single-material plan, which no longer chains the same edges twice. The arrays are
    // copied so the two results share none; the edges were always shared.
    const asOutline = classified.every(
      (c) => (c.plus?.group === group) === (c.plus !== null) && (c.minus?.group === group) === (c.minus !== null),
    );
    if (asOutline) return { group, loops: outline.map((l) => l.slice()) };
    const kept: Edge[] = [];
    for (const c of classified) {
      const inPlus = c.plus?.group === group;
      const inMinus = c.minus?.group === group;
      if (inPlus === inMinus) continue;
      kept.push(inPlus ? c.edge : reverseEdge(c.edge));
    }
    return { group, loops: finishLoops(chainLoops(kept, key), key) };
  });

  if (!faces || !faceOfEdge) return { outline, fills };

  // SPLIT (see `JoinerySplit`). Fills: the same keep-and-direct rule as a group's fill,
  // with "owned by that group" narrowed to "owned by that group, on that face".
  const splitFills: JoinerySplit["fills"] = [];
  for (const group of groups) {
    for (const face of faces) {
      const kept: Edge[] = [];
      for (const c of classified) {
        const inPlus = c.plus?.group === group && c.plusFace === face;
        const inMinus = c.minus?.group === group && c.minusFace === face;
        if (inPlus === inMinus) continue;
        kept.push(inPlus ? c.edge : reverseEdge(c.edge));
      }
      splitFills.push({ group, face, loops: finishLoops(chainLoops(kept, key), key) });
    }
  }
  const edgeFace = (e: Edge): string => faceOfEdge.get(e)!;
  return { outline, fills, split: { faces: faceRuns(outlineChains, edgeFace, faces, key), fills: splitFills } };
}

/**
 * The face of the solid at probe point `p`, whose owner is `owner` (`null`: open air).
 *
 * The owner's own face, unless the point is a TIE: another wall of the SAME thickness and
 * the SAME group also covers it. Then the face listed first in `faces` wins — so a caller
 * that lists its exterior class first gives every equal-thickness junction square to the
 * envelope, whatever the statement order or the category's spelling. The tie is only ever
 * re-decided inside one group, so it cannot move a group's fill (which is all the drawing
 * reads): it re-files geometry, never redraws it. Precondition: every wall's face is listed
 * (`classifyWallSet` checks it).
 */
function faceAt(p: Point, owner: Owner, near: Near, faces: readonly string[]): string | undefined {
  if (owner === null) return undefined;
  const rank = (w: JoineryWall): number => faces.indexOf(w.face ?? "");
  let best = owner;
  let bestRank = rank(owner);
  for (let i = 0; i < near.walls.length; i++) {
    const w = near.walls[i]!;
    if (w === owner || w.thickness !== owner.thickness || w.group !== owner.group) continue;
    const r = rank(w);
    if (r < bestRank && near.covers(i, p)) {
      best = w;
      bestRank = r;
    }
  }
  return best.face ?? "";
}

/**
 * The outline's chains cut into per-face runs (see {@link JoinerySplit}).
 *
 * A chain is kept or dropped by the very test {@link finishLoops} applies to it, so a run
 * never traces a loop the outline does not have. A chain one face owns throughout is that
 * loop, finished the same way; a closed chain shared by several faces is first rotated to
 * begin at a change of face (so no run straddles the seam where the walk happened to start),
 * then cut at every change, and each run merged as an open chain is. `faceOf` is asked of
 * the chainer's own edge objects only, never of a merged one. Runs are listed per face in
 * start-vertex order (then end vertex), a function of the edges alone.
 */
function faceRuns(
  chains: readonly Chain[],
  faceOf: (e: Edge) => string,
  faces: readonly string[],
  key: KeyOf,
): JoinerySplit["faces"] {
  const out = new Map<string, EdgeLoop[]>(faces.map((f) => [f, []]));
  const runsOf = (face: string): EdgeLoop[] => out.get(face)!;
  for (const c of chains) {
    const finished = c.closed ? canonicalRotation(mergeRuns(c.edges, key), key) : mergeInner(c.edges, key);
    if (finished.length === 0 || Math.abs(loopArea(finished)) < MIN_LOOP_AREA) continue;
    const edges = c.edges;
    const first = faceOf(edges[0]!);
    if (edges.every((e) => faceOf(e) === first)) {
      runsOf(first).push(finished);
      continue;
    }
    const n = edges.length;
    const start = c.closed ? edges.findIndex((e, i) => faceOf(e) !== faceOf(edges[(i + n - 1) % n]!)) : 0;
    const seq = [...edges.slice(start), ...edges.slice(0, start)];
    let run: Edge[] = [];
    let runFace = faceOf(seq[0]!);
    for (const e of seq) {
      const f = faceOf(e);
      if (f !== runFace) {
        runsOf(runFace).push(mergeInner(run, key));
        run = [];
        runFace = f;
      }
      run.push(e);
    }
    runsOf(runFace).push(mergeInner(run, key));
  }
  return faces.map((face) => {
    const runs = out.get(face)!;
    runs.sort((a, b) => {
      const sa = key(edgeStart(a[0]!));
      const sb = key(edgeStart(b[0]!));
      if (sa !== sb) return sa < sb ? -1 : 1;
      const ea = key(edgeEnd(a[a.length - 1]!));
      const eb = key(edgeEnd(b[b.length - 1]!));
      return ea < eb ? -1 : ea > eb ? 1 : 0;
    });
    return { face, runs };
  });
}

/**
 * Cell size for the EDGE-pair index: the median LONGER extent.
 *
 * A pair scan queries with a whole edge's box, so a cell smaller than an edge only makes
 * the same edge appear in more buckets — measured on `bench/`'s opening-heavy set, the
 * finer {@link pointCell} rule cost 40% MORE here. A POINT query is the opposite case,
 * which is why the two indices size their cells differently.
 *
 * Exported for `test/joinery-split.test.ts` only, which asserts the cell size its cell-boundary
 * case relies on.
 */
export function spanCell(boxes: readonly GridBox[]): number {
  if (boxes.length === 0) return 1;
  const ext = boxes.map((b) => Math.max(b.maxX - b.minX, b.maxY - b.minY)).sort((a, b) => a - b);
  const m = ext[Math.floor(ext.length / 2)]!;
  return m > 0 ? m : 1;
}

/**
 * Cell size for a POINT-query index (the wall and cut lookups behind `ownerAt`), from
 * the median box.
 *
 * Not the median LONGER extent, which is the obvious choice and is wrong for a point
 * query: a wall band is a long thin sliver (a 4.2 m run is 200 x 4200), so sizing cells
 * by the longer side gives cells metres across and drops a whole row of walls into one
 * bucket — every probe then winds every one of them.
 *
 * `max(shorter, longer / 8)` gives a cell on the scale of the geometry's own THICKNESS,
 * so a probe's cell holds only the walls actually near it. The `/ 8` floor keeps a
 * zero-thickness sliver from collapsing the cell to nothing.
 *
 * Exported for `test/joinery-classify-oracle.test.ts` only, whose full scan must see the cells the
 * classification sees.
 */
export function pointCell(boxes: readonly GridBox[]): number {
  if (boxes.length === 0) return 1;
  const ext = boxes
    .map((b) => {
      const w = b.maxX - b.minX;
      const h = b.maxY - b.minY;
      return Math.max(Math.min(w, h), Math.max(w, h) / 8);
    })
    .sort((a, b) => a - b);
  const m = ext[Math.floor(ext.length / 2)]!;
  return m > 0 ? m : 1;
}

/** The union box of a wall's band loops — the caller's `bbox`, computed here for it. */
export const bandBBox = (loops: readonly EdgeLoop[]): GridBox => unionBBox(loops.map(loopBBox));

/* ---------------------------------------------------------------------------
 * Emission
 * ------------------------------------------------------------------------- */

/**
 * Loops → the Scene primitive that carries them.
 *
 * An ALL-STRAIGHT set becomes a `region`, the primitive every backend serializes —
 * which is what keeps a rectilinear plan's bytes independent of curve support.
 * A set with any curve becomes a `path`, with each arc cut into unambiguously MINOR
 * pieces by the same `arcPieces` rule the `arc` primitive uses, because neither
 * primitive carries a large-arc flag.
 */
export function emitLoops(loops: readonly EdgeLoop[]): ScenePrim {
  const anyArc = loops.some((l) => l.some((e) => e.t === "arc"));
  if (!anyArc) {
    return { t: "region", loops: loops.map((l) => l.map((e) => edgeStart(e))) };
  }
  return { t: "path", loops: loops.map(toPathLoop) };
}

/**
 * One edge chain as a `path` loop: a line per straight edge, each arc cut into
 * unambiguously MINOR pieces. Walked edge by edge from `start`, so it serves an OPEN run
 * (a {@link JoinerySplit} face run) as well as a closed loop, whose closing edge is present.
 */
export function toPathLoop(l: EdgeLoop): PathLoop {
  const edges: PathEdge[] = [];
  for (const e of l) {
    if (e.t === "line") edges.push({ t: "line", to: e.b });
    else {
      for (const piece of arcPieces(e.arc)) {
        edges.push({ t: "arc", to: piece.end, center: piece.center, r: piece.r, sweep: piece.sweep });
      }
    }
  }
  return { start: edgeStart(l[0]!), edges };
}

/** Loops → plain polygons, for a hatch fill (arcs tessellated once, shared ends dropped).
 *  Public from the package root (ADR 0031); the arc step is not part of the promise. */
export const loopsToPolygons = (loops: readonly EdgeLoop[]): Point[][] => tessellateLoops(loops);

/** Re-exported so a caller can build a `JoineryWall` without importing two modules. */
export { unit2, lineLineParams };
