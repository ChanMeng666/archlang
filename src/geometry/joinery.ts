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
 * 2. **Classify** (`./joinery-classify.ts`). Each sub-edge is probed just off either side of its own
 *    midpoint. A probe's *owner* is the thickest wall whose band contains it — or
 *    nothing, if any opening cut contains it. Thickest-wins is what makes a 100 mm
 *    partition on the same centreline as a 250 mm shell disappear INTO the shell rather
 *    than drawing its own faces inside it.
 *
 * 3. **Keep and direct.** An edge is on the OUTLINE iff exactly one side has an owner.
 *    It is on group `g`'s FILL iff exactly one side is owned by that group — so a
 *    thinner wall's end cap buried in a thicker wall of another material belongs to the
 *    thicker wall, and two groups' fills tile without overlapping. (`./joinery-settle.ts` may set
 *    right an edge misread beside a sliver, in each pass by itself.) Every kept edge is
 *    directed so its solid side is on the right of travel (positive signed area,
 *    clockwise on screen — the sign `elements/roof.ts` and `geometry/polygon.ts` use).
 *
 * 4. **Chain.** (Where that leaves a loop open, `./joinery-settle.ts` first sets right the edges a
 *    sliver between two boundaries had misread.) Kept edges are walked into loops, taking the right-most turn at a vertex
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
import { chargeDraw } from "../draw-meter.js";
import type { Arc } from "./arc.js";
import { arcPieces, arcPointAt } from "./arc.js";
import type { PathEdge, PathLoop, ScenePrim } from "../scene.js";
import type { GridBox } from "./grid-index.js";
import { cellsFilled, GridIndex, overflows } from "./grid-index.js";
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
  sub2,
  subArc,
  unit2,
} from "./intersect.js";
import { classify, edgeBBox } from "./joinery-classify.js";
import type { Around, Owned } from "./joinery-keep.js";
import { SETTLE_WORK, type Way, settle } from "./joinery-settle.js";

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
 *    the face listed first (see `faceAt`, `./joinery-classify.ts`).
 *    The outline's own chains are cut wherever the owner's face changes, so a loop one face
 *    owns entirely comes out as that loop (merged and rotated exactly as the outline is), and
 *    a loop two faces share comes out as OPEN runs that together trace it. A chain the
 *    outline drops as dust is dropped here too.
 *  - `fills[g, f]` — group `g`'s fill restricted to face `f`: kept iff exactly one side is
 *    owned by that group and reads face `f`. The face is a function of the point, so the
 *    pairs tile group `g`'s fill without overlapping, as the groups tile the solid. Where
 *    `settle` (`./joinery-settle.ts`) set an edge right, they do so to within the sliver it lay by.
 */
export interface JoinerySplit {
  faces: Array<{ face: string; runs: EdgeLoop[] }>;
  fills: Array<{ group: string; face: string; loops: EdgeLoop[] }>;
}

/* ---------------------------------------------------------------------------
 * Tuning constants — all of them policy, all of them stated once
 * ------------------------------------------------------------------------- */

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
  /** Earlier arc with this exact box. Only the last needs a place in the split index. */
  previous?: number;
  indexedByLater?: boolean;
  /** This arc is cheaper to check once against each other edge than to put in every cell. */
  wide?: boolean;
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
export function keyMemo(intern?: PointInterner): KeyOf {
  const memo = new Map<Point, string>();
  return (p) => {
    let k = memo.get(p);
    if (k === undefined) {
      k = intern ? intern.key(p) : pointKey(p);
      memo.set(p, k);
    }
    return k;
  };
}

const byTag = (a: Tagged, b: Tagged): number =>
  a.kind - b.kind || a.owner - b.owner || a.loopIndex - b.loopIndex || a.edgeIndex - b.edgeIndex;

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

/** Would the grid return b for this grown query? Test the same inclusive cell ranges for
 * an arc kept out of the buckets. An overflow entry belongs to every query. */
function sharesCell(query: GridBox, b: GridBox, size: number): boolean {
  return (
    (Math.floor(query.minX / size) <= Math.floor(b.maxX / size) &&
      Math.floor(query.maxX / size) >= Math.floor(b.minX / size) &&
      Math.floor(query.minY / size) <= Math.floor(b.maxY / size) &&
      Math.floor(query.maxY / size) >= Math.floor(b.minY / size)) ||
    overflows(b, size)
  );
}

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

/** A crossing exactly at a registered endpoint already has its canonical object. When
 * that point was registered no earlier point matched its coordinates within the fuse
 * radius, and later registrations cannot win against it. Even a tiny difference must
 * still go through the interner: a different, earlier neighbour may win there. */
function exactEnd(e: Edge, p: Point): Point | undefined {
  const a = edgeStart(e);
  if (a.x === p.x && a.y === p.y) return a;
  const b = edgeEnd(e);
  return b.x === p.x && b.y === p.y ? b : undefined;
}

/** Register a split unless the interned point is one of the edge's own endpoints. */
function addSplit(t: Tagged, p: Point, seen: Map<Tagged, Set<Point>>): void {
  // Compared by OBJECT IDENTITY, not by key. `p` is already interned and so are the
  // edge's own endpoints, so two points at the same position ARE the same object - and
  // building a key string here instead costs three string allocations on the hottest
  // path in the layer (the pair scan calls this twice per candidate crossing).
  if (p === edgeStart(t.edge) || p === edgeEnd(t.edge)) return;
  const param = paramOf(t.edge, p);
  if (!(param > 0 && param < 1)) return;
  // A point already registered is not registered twice. A few splits are scanned; past
  // {@link SCAN_SPLITS} the edge's points are kept in a set, since scanning them all for each new
  // one costs the square of an edge's crossings (card RM9.130: an edge crossed 900 times scanned
  // 1.45 billion entries). The same question, and the splits are pushed in the same order.
  let set: Set<Point> | undefined;
  if (t.splits.length < SCAN_SPLITS) {
    for (const s of t.splits) if (s.p === p) return;
  } else {
    set = seen.get(t);
    if (set === undefined) {
      set = new Set(t.splits.map((s) => s.p));
      seen.set(t, set);
    }
    if (set.has(p)) return;
  }
  // Only a new interior split makes another sub-arc and curve key. Pay before retaining it.
  if (t.edge.t === "arc") chargeDraw(2, ARC_SPLIT_WORK);
  set?.add(p);
  t.splits.push({ t: param, p });
}

/** The splits an edge scans before it keeps their points in a set ({@link addSplit}). */
const SCAN_SPLITS = 16;

/** In split units (about 1 µs each). On 300 overlapping semicircles of radius 1 m, grouping
 * alone took about 4 µs per extra arc, besides building the arc and recording its split. */
const ARC_SPLIT_WORK = 5;

/**
 * The universe's sub-edges after every mutual crossing has been cut in. Each candidate pair the
 * grid index hands the scan is counted into `work.joinerySplitTests` when a counter is given
 * (`src/compile-work.ts`); nothing returned depends on it.
 *
 * The work is charged to the drawing's meter as the joinery's split count (`src/draw-meter.ts`, card
 * RM9.130), each before it is done: one unit for each index cell an edge's box fills, before any is
 * filled (one for an edge the index keeps in its overflow list instead); an eighth of one, rounded
 * up per query, for each cell, key or entry a query reads past its own cells, each before its read
 * (see below); an eighth per candidate, rounded up, before collecting it; and one for each
 * pair whose boxes meet, before it is intersected. An arc's direct walk also pays an eighth per
 * entry it reads, even on a second visit in another shared cell (RM9.182). A straight edge still
 * pays nothing for visits inside its own range beyond the candidates they yield. Checking a wide
 * arc for a shared cell costs an eighth per entry read, in place of filling and walking its cells.
 */
function splitAll(universe: Tagged[], intern: PointInterner, work: CompileWork | undefined): Edge[] {
  // Pay the first slot per edge before building the index. Coincident arc boxes share all their
  // cells: link them newest first, keeping the last index in each bucket. This is only a spatial
  // shortcut. Even two different curves with the same box get their own exact intersection tests.
  chargeDraw(2, universe.length);
  const index = new GridIndex<number>(spanCell(universe.map((t) => t.bbox)));
  const last = new Map<string, number>();
  let extra = 0;
  for (const [i, t] of universe.entries()) {
    const cells = cellsFilled(t.bbox, index.cellSize);
    if (t.edge.t === "arc") {
      // Nested arcs can share thousands of cells without sharing a point. If even inserting
      // this box costs more than one check per edge, keep it in a separate ordered list.
      t.wide = cells > universe.length;
      const b = t.bbox;
      const key = `${b.minX}|${b.minY}|${b.maxX}|${b.maxY}`;
      const prev = last.get(key);
      last.set(key, i);
      if (prev !== undefined) {
        universe[prev]!.indexedByLater = true;
        t.previous = prev;
        continue;
      }
    }
    if (!t.wide) extra += cells - 1;
  }
  chargeDraw(2, extra);
  const wide: number[] = [];
  for (const [i, t] of universe.entries()) {
    if (t.indexedByLater) continue;
    if (t.wide) wide.push(i);
    else index.insert(t.bbox, i);
  }

  // Reuse one candidate buffer. An item can appear in every shared cell. The stamp collapses those
  // repeats without a `Set`, and the sort restores the canonical (index) order the
  // interner's first-registration-wins rule depends on.
  const stamp = new Int32Array(universe.length).fill(-1);
  const seen = new Map<Tagged, Set<Point>>();
  const candidates: number[] = [];
  const grown: GridBox = { minX: 0, minY: 0, maxX: 0, maxY: 0 };
  // A query's walk is charged in eighths, rounded up: `pay` adds reads and charges whatever whole
  // units the running total has newly reached, so a query pays ceil(reads / 8) in all, every unit of
  // it before the read that brings it due. Integers throughout (exact below 2^53).
  let eighths = 0;
  let paid = 0;
  const pay = (reads: number): void => {
    eighths += reads;
    const due = Math.ceil(eighths / 8) - paid;
    if (due > 0) {
      paid += due;
      chargeDraw(2, due);
    }
  };
  for (let i = 0; i < universe.length; i++) {
    const a = universe[i]!;
    candidates.length = 0;
    // Queried grown by `SNAP_MM`, as `boxesOverlap` tests: a pair a µm apart on either side of
    // a cell boundary shares no cell, so the strict box never handed it over (RM8.1d).
    grown.minX = a.bbox.minX - SNAP_MM;
    grown.minY = a.bbox.minY - SNAP_MM;
    grown.maxX = a.bbox.maxX + SNAP_MM;
    grown.maxY = a.bbox.maxY + SNAP_MM;
    // The walk, an eighth a read, rounded up per query, each charged before the read it pays for. An
    // edge's own cells were charged as it was inserted, and its grown box walks at most a ring of cells
    // more. Overflow and shared boxes didn't pay for a range at insertion. On the fallback
    // `forEach` reports key reads and bucket visits to `pay`. Its overflow list is separate.
    eighths = 0;
    paid = 0;
    const collect = (j: number): void => {
      if (j <= i || stamp[j] === i) return;
      stamp[j] = i;
      // One unit buys the next eight distinct candidates, including the first, before the push.
      for (let k = j; k > i; k = universe[k]!.previous ?? -1) {
        if (candidates.length % 8 === 0) chargeDraw(2, 1);
        candidates.push(k);
      }
    };
    // A wide arc checks later edges in the universe. A bucketed edge checks just the later
    // wide arcs here. Only the last index of each shared box expands its chain in collect().
    // Use the grid's cell test so the candidate pairs (including near misses) stay identical.
    const end = a.wide ? universe.length : wide.length;
    const start = a.wide ? i + 1 : 0;
    for (let k = end - 1; k >= start; k--) {
      pay(1);
      const j = a.wide ? k : wide[k]!;
      if (j <= i) break;
      const b = universe[j]!;
      if (!b.indexedByLater && sharesCell(grown, b.bbox, index.cellSize)) collect(j);
    }
    if (!a.wide) {
      const fallback = index.takesFallback(grown);
      if (!fallback && (a.indexedByLater || overflows(a.bbox, index.cellSize))) pay(index.rangeCells(grown));
      if (!fallback && a.edge.t === "arc") {
        // A semicircle's box can cover hundreds of cells set by its short end caps. Read each
        // bucket (including overflow) backwards: indices increase on insertion, so once we reach
        // i all remaining pairs were already handled. Pay only for entries actually visited.
        index.forEachBucket(grown, (bucket) => {
          for (let k = bucket.length - 1; k >= 0; k--) {
            pay(1);
            const j = bucket[k]!;
            if (j <= i) break;
            collect(j);
          }
        });
      } else if (fallback) {
        pay(index.overflowSize);
        index.forEach(grown, collect, pay);
      } else {
        // A straight edge's own range: the same buckets, each read backwards and only down to `i`,
        // since the earlier indices' pairs were handled when those edges asked. The candidates are the
        // same set, sorted below, and the charges the same counts: what a pair that shares many cells
        // costs in visits is halved, and nothing is paid here that was not before (card RM9.135).
        pay(index.overflowSize);
        index.forEachBucket(grown, (bucket) => {
          for (let k = bucket.length - 1; k >= 0; k--) {
            const j = bucket[k]!;
            if (j <= i) break;
            collect(j);
          }
        });
      }
    }
    candidates.sort((x, y) => x - y);
    if (work) work.joinerySplitTests += candidates.length;
    for (const j of candidates) {
      const b = universe[j]!;
      if (!boxesOverlap(a.bbox, b.bbox)) continue;
      chargeDraw(2, 1);
      for (const raw of crossPoints(a.edge, b.edge)) {
        // Reject before INTERNING. `crossPoints` answers for the infinite line and the
        // whole circle, so most candidates lie off both edges - and interning is the
        // expensive step (it fuses against a neighbourhood, not a single cell). A box
        // test grown by `SNAP_MM` is conservative: a candidate the interner could still
        // fuse onto an endpoint is inside it.
        if (!inGrownBox(raw, a.bbox) || !inGrownBox(raw, b.bbox)) continue;
        const p = exactEnd(a.edge, raw) ?? exactEnd(b.edge, raw) ?? intern.get(raw);
        addSplit(a, p, seen);
        addSplit(b, p, seen);
      }
    }
  }

  // Only the edges go on to grouping. Rebuilding tags and bounding boxes here would compute
  // all four axis extremes of every new arc for a box nobody reads.
  const out: Edge[] = [];
  for (const t of universe) {
    if (t.splits.length === 0) {
      out.push(t.edge);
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
      out.push(sub);
    }
  }
  return out;
}

/* ---------------------------------------------------------------------------
 * Phase 2 — who owns each side: the edge groups it reads, here; the classification itself
 * is `./joinery-classify.ts`
 * ------------------------------------------------------------------------- */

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
export function chainLoops(edges: readonly Edge[], key: KeyOf): Chain[] {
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

/** Scale for separating intersections of nearly coincident retraced faces. */
export const RETRACE_PRECISION = 10_000;

/**
 * Join a set of wall bands into one outline plus one fill region per material group.
 *
 * Pure: no I/O, no clock, no randomness, and no dependence on the ORDER of the `walls`
 * or `cuts` arrays — every decision keys off their `index` fields. See the module header
 * for the four movements. `work`, when given, counts the split phase's candidate pairs and
 * the classification's reads (`src/compile-work.ts`); an out-parameter only. `around`, when given,
 * stands round the split and the classification, to keep what they made or answer from it
 * (`./joinery-keep.ts`); it changes no result.
 */
export function joinWalls(
  walls: readonly JoineryWall[],
  cuts: readonly JoineryCut[],
  groups: readonly string[],
  faces?: readonly string[],
  work?: CompileWork,
  retraced = false,
  around: Around = (split) => split(),
): JoineryResult {
  const empty: JoineryResult = { outline: [], fills: groups.map((group) => ({ group, loops: [] })) };
  if (walls.length === 0) return empty;

  // Intersections between distinct retraced faces can sit within a normal
  // snap of a corner. Keep them distinct to a millionth of a millimetre,
  // with matching keys and probe distances throughout the join.
  const intern = new PointInterner(retraced ? RETRACE_PRECISION : 1);

  const universe: Tagged[] = [];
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
  const addLoop = (loop: EdgeLoop, kind: 0 | 1, owner: number, loopIndex: number): void => {
    let first: Point | undefined;
    let previous: Point | undefined;
    for (let i = 0; i < loop.length; i++) {
      const e = loop[i]!;
      if (edgeIsNull(e)) {
        previous = undefined;
        continue;
      }
      // Bands and cuts share the very same input object at consecutive ends. A repeated
      // query must return its first answer, even when that was a snap to another vertex.
      // Check identity at the seam too: callers need not supply a closed loop.
      const start = edgeStart(e);
      const end = edgeEnd(e);
      const a = previous && start === edgeEnd(loop[i - 1]!) ? previous : intern.get(start);
      if (i === 0) first = a;
      const b = first && end === edgeStart(loop[0]!) ? first : intern.get(end);
      previous = b;
      const edge: Edge = e.t === "line" ? { t: "line", a, b } : { t: "arc", arc: { ...e.arc, a, b } };
      universe.push({ kind, owner, loopIndex, edgeIndex: i, edge, bbox: edgeBBox(edge), splits: [] });
    }
  };

  // Canonical universe: wall band edges first (by wall index, then loop, then edge),
  // then opening cuts. The tuple is the caller's, so a permuted input is a no-op.
  const wallsSorted = [...walls].sort((a, b) => a.index - b.index);
  const cutsSorted = [...cuts].sort((a, b) => a.index - b.index);
  for (const w of wallsSorted) {
    for (let li = 0; li < w.loops.length; li++) addLoop(w.loops[li]!, 0, w.index, li);
  }
  for (const c of cutsSorted) addLoop(c.loop, 1, c.index, 0);
  universe.sort(byTag);
  if (universe.length === 0) return empty;

  const key = keyMemo(intern);
  const classified = around(
    () => {
      const pieces = splitAll(universe, intern, work);
      // GROUP the sub-edges by canonical key. This is the deduplication (a face two walls
      // share is emitted once) and it happens BEFORE classification, so N coincident sub-edges
      // cost one pair of readings rather than N.
      const edgeGroups = groupEdges(pieces, key);
      return classify(edgeGroups, wallsSorted, cutsSorted, faces, work, intern.fuse);
    },
    wallsSorted,
    cutsSorted,
    intern.fuse,
  );

  // Shared by every pass below.
  const budget = { left: SETTLE_WORK };
  // The face of each kept edge's solid side, keyed by the edge OBJECT the chainer is handed and hands back. A
  // split is its one reader, and it reads the outline's edges alone: a later pass keeps the same object only
  // the way the outline did, with the same face, and reverses into an object of its own. Without faces it
  // holds `undefined` for each, which nothing reads.
  const faceOfEdge = new Map<Edge, string | undefined>();
  /**
   * The chains of the edges with material on exactly one side, each run with that side on +perp. `counts`
   * says of a side's owner and face whether it counts in this pass. Where a chain is left open, `settle` sets
   * right the edges a sliver had misread and they are chained again. `of`: the edges to read, when not all.
   */
  const chain = (
    counts: (owner: Owned["plus"], face?: string) => boolean,
    of: readonly Owned[] = classified,
  ): Chain[] => {
    const ways = of.map((c): Way => {
      const plus = counts(c.plus, c.plusFace);
      return plus === counts(c.minus, c.minusFace) ? 0 : plus ? 1 : -1;
    });
    const run = (): Chain[] => {
      const kept: Edge[] = [];
      of.forEach((c, i) => {
        const way = ways[i]!;
        if (way === 0) return;
        const e = way === 1 ? c.edge : reverseEdge(c.edge);
        kept.push(e);
        faceOfEdge.set(e, way === 1 ? c.plusFace : c.minusFace);
      });
      return chainLoops(kept, key);
    };
    const chains = run();
    if (chains.every((c) => c.closed)) return chains;
    // `settle` reads every edge and is charged for each, so an open pass over a few is made again over all.
    return of !== classified ? chain(counts) : settle(ways, of, key, budget) ? run() : chains;
  };

  // OUTLINE: exactly one side owned. Directed so the solid is on the +perp side, which is
  // the clockwise-positive orientation this codebase uses for "material inside". No
  // dedupe pass is needed — the groups ARE the deduplication.
  const outlineChains = chain((owner) => owner !== null);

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
    const chains = chain((owner) => owner?.group === group);
    return { group, loops: finishLoops(chains, key) };
  });

  if (!faces) return { outline, fills };

  // SPLIT (see `JoinerySplit`). Fills: the same keep-and-direct rule as a group's fill,
  // with "owned by that group" narrowed to "owned by that group, on that face".
  const splitFills: JoinerySplit["fills"] = [];
  // A face's pass keeps only edges with that face on a side, so it is handed those alone, in their order:
  // with one face a wall (the 3D preview's ownership) every edge is then read twice, not once a wall.
  const beside = new Map<string | undefined, Owned[]>();
  for (const c of classified)
    for (const f of new Set([c.plusFace, c.minusFace]))
      beside
        .set(f, beside.get(f) ?? [])
        .get(f)!
        .push(c);
  // Counted once, so that only a face beside every owned edge is asked whether it owns them all.
  const ownedEdges = classified.filter((c) => c.plus || c.minus).length;
  for (const group of groups) {
    for (const face of faces) {
      const counts = (owner: Owned["plus"], f?: string): boolean => owner?.group === group && f === face;
      // As a group's fill above: where this one owns all that is owned (every wall of one class), its loops are
      // the outline's. Only where nothing was settled, since what `settle` may still spend differs by pass.
      const asOutline =
        budget.left === SETTLE_WORK &&
        beside.get(face)?.length === ownedEdges &&
        classified.every(
          (c) =>
            counts(c.plus, c.plusFace) === (c.plus !== null) && counts(c.minus, c.minusFace) === (c.minus !== null),
        );
      splitFills.push({
        group,
        face,
        loops: asOutline ? outline.map((l) => l.slice()) : finishLoops(chain(counts, beside.get(face) ?? []), key),
      });
    }
  }
  // An edge `settle` kept with air on both sides has no face of its own: it takes its neighbour's.
  for (const { edges } of outlineChains) {
    let near = edges.map((e) => faceOfEdge.get(e)).find((f) => f !== undefined) ?? faces[0]!;
    for (const e of edges) {
      near = faceOfEdge.get(e) ?? near;
      faceOfEdge.set(e, near);
    }
  }
  const edgeFace = (e: Edge): string => faceOfEdge.get(e)!;
  return { outline, fills, split: { faces: faceRuns(outlineChains, edgeFace, faces, key), fills: splitFills } };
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
 * finer `pointCell` rule (`./joinery-classify.ts`) cost 40% MORE here. A POINT query is the opposite case,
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
