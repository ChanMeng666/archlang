/**
 * Each room's `adjacent` list for `describe()`: {@link roomAdjacency}, which asks
 * `roomsAdjacent` of only the pairs that can touch, and the all-pairs definition it falls back
 * to (first moved from `src/describe.ts`, since rewritten to charge the step meter: the same
 * pairs, tested in the same order).
 *
 * Invariant: the fast path returns the same strings in the same order as the definition
 * (`test/room-adjacency-oracle.test.ts`).
 *
 * Both charge the step meter room by room, BEFORE the room's work: its scan for candidates (each
 * bound or key read, {@link RING_READS_PER_STEP} reads to a step), then the sort of its
 * candidates and their pair tests (a pair of rectangles {@link ADJACENCY_RECT_PAIR_READS} read; a
 * pair with a ring side its edge pairs, {@link ADJACENCY_EDGE_PAIRS_PER_STEP} to a step).
 * Overlapping round rooms are quadratic in rooms and in their 48 edges: 300 of them took
 * `describe()` 10 s. Outside a meter nothing is counted, as before; `describe()` runs it under a
 * storey meter and a whole-plan total ({@link meteredAdjacency}).
 */

import type { RRoom } from "../ir.js";
import type { RoomBox } from "../analyze.js";
import { roomsAdjacent } from "../analyze/room-kinds.js";
import { chargeSteps, MAX_EVAL_STEPS } from "../expr.js";
import { drawStorey, type PlanSteps, type StepStop } from "../lint/plan-steps.js";
import { RING_READS_PER_STEP } from "../geometry/polygon.js";

/**
 * Edge pairs of a ring adjacency test (one or more ring segments per exact edge) one
 * evaluation step pays for, against the 140 ns a step is calibrated to (`RING_READS_PER_STEP`,
 * `src/geometry/polygon.ts`). It charges round rooms above that rate, never below: 60 and 95
 * overlapping circles measured 49 and 92 ns a step. A count.
 */
export const ADJACENCY_EDGE_PAIRS_PER_STEP = 4;

/**
 * Reads one rectangle pair's test (`roomsAdjacent`'s closed form, with the candidate loop around
 * it) is charged, at {@link RING_READS_PER_STEP} reads a step. Set with the sort's charge so
 * rows and columns of overlapping rectangles, whose every room has thousands of candidates, are
 * charged near the calibrated 140 ns a step: 3,000 rooms in two rows measured 148 ns, in two
 * columns 127 ns, in two rows that never touch 117 ns (median of seven, one machine). A count.
 */
export const ADJACENCY_RECT_PAIR_READS = 1;

/** The reads sorting `c` candidates is charged: half a read for each of the `c·⌈log2 c⌉`
 *  comparisons a merge sort's bound allows (a comparison is one subtraction). */
const sortReads = (c: number): number => (c > 1 ? Math.ceil((c * Math.ceil(Math.log2(c))) / 2) : 0);

/** The charged ring size also covers the exact edges of a curved room. */
const ringLength = (b: RoomBox): number => (b.poly ? b.poly.length : 4);

/** Charge `reads` cheap reads and `edgePairs` ring edge pairs, before the work they pay for. */
function charge(reads: number, edgePairs: number): void {
  chargeSteps(Math.ceil(reads / RING_READS_PER_STEP) + Math.ceil(edgePairs / ADJACENCY_EDGE_PAIRS_PER_STEP));
}

/** Charge room `b`'s pair tests against `cand` (indexes into `boxes`; `self` is skipped), and
 *  `reads` more (the sort of `cand`, on the fast path). */
function chargePairs(
  b: RoomBox,
  self: string,
  cand: readonly number[],
  boxes: readonly RoomBox[],
  ids: readonly string[],
  reads: number,
): void {
  let edgePairs = 0;
  for (const j of cand) {
    if (ids[j] === self) continue;
    const o = boxes[j]!;
    if (b.poly || o.poly) edgePairs += ringLength(b) * ringLength(o);
    else reads += ADJACENCY_RECT_PAIR_READS;
  }
  charge(reads, edgePairs);
}

/**
 * Twice the largest locked plan (two storeys of 91 round rooms, 9,440,340 steps), rounded
 * up to whole storey budgets. This also fits the ten-storey headroom stress plan (17,896,410
 * steps for 49,990 separate rooms). The largest shipped plan used 5,310 (library-pavilion).
 */
export const MAX_ADJACENCY_PLAN_STEPS = 4 * MAX_EVAL_STEPS;

/**
 * Measure rooms in order under the storey's meter and, on a multi-storey plan, the remaining
 * total. Only a finished list goes into `rows`. A refused charge leaves room for cheaper work
 * on a later storey, just as it does for lint.
 */
export function meteredAdjacency(
  roomEls: readonly RRoom[],
  roomRects: ReadonlyMap<string, RoomBox>,
  tol: number,
  plan?: PlanSteps,
): Adjacency {
  const rows: string[][] = [];
  const before = plan?.left ?? 0;
  const run = drawStorey(plan, 0, () => adjacencyRows(roomEls, roomRects, tol, rows));
  // Count the actual debit across storeys, so a refused charge cannot count the same remaining
  // steps repeatedly. A single storey's tally still counts a stopped run as its full budget.
  return { rows, stop: run.stop, steps: plan ? before - plan.left : run.spent };
}

/** What {@link meteredAdjacency} measured of one storey. */
export interface Adjacency {
  /** Room `i`'s `adjacent` list, for every room the meter reached (element order). */
  rows: string[][];
  /** Which budget prevented the next room's list from being measured. */
  stop?: StepStop;
  /** The steps the meter counted, at most `MAX_EVAL_STEPS`. */
  steps: number;
}

/**
 * Each room's `adjacent` list: the ids of the other rooms that {@link roomsAdjacent} says
 * share an edge with it, in element order. The definition is the loop over every ordered
 * pair ({@link adjacencyAllPairs}); this asks the same predicate of the same boxes, only of
 * fewer pairs, so the lists are the same strings in the same order
 * (`test/room-adjacency-oracle.test.ts`).
 *
 * A pair the predicate can accept is never skipped. Two rectangles side by side touch only when
 * one's edge coordinate (`x`, `x + w`, `y`, `y + h`) lies within `tol` of the facing edge of the
 * other, so each rectangle asks four sorted key lists for the keys within `tol` of its own,
 * widened by far more than the rounding of `|a − b| <= tol`. Two that overlap can instead have
 * the SAME side in common (both tops on one line): those are read from the rectangles whose extent
 * on one axis reaches this one's ({@link spanIndex}). A pair with a polygon (or
 * circle) side touches only along a shared run of edges, so their ring bounds, widened by
 * `tol` and far more than the slope and rounding allowance of `roomsAdjacent`, intersect.
 * A pile of coincident rectangles shares every edge, so each of its pairs is asked and paid for
 * as a pair of rings is.
 *
 * A non-finite or negative `tol`, or a non-finite coordinate, takes the definition.
 */
export function roomAdjacency(
  roomEls: readonly RRoom[],
  roomRects: ReadonlyMap<string, RoomBox>,
  tol: number,
): string[][] {
  const out: string[][] = [];
  adjacencyRows(roomEls, roomRects, tol, out);
  return out;
}

/** {@link roomAdjacency}, each room's list pushed onto `out` as it is finished, so a step-limit
 *  crossing (the meter's `StepLimitSignal`, thrown through) leaves every finished row in place. */
function adjacencyRows(
  roomEls: readonly RRoom[],
  roomRects: ReadonlyMap<string, RoomBox>,
  tol: number,
  out: string[][],
): void {
  const boxes = roomEls.map((r) => roomRects.get(r.id)!);
  const ids = roomEls.map((r) => r.id);
  const n = boxes.length;
  // Curved rooms carry the exact extent of their arcs. Keep the vertex bounds for straight polygons.
  const minX = new Float64Array(n);
  const minY = new Float64Array(n);
  const maxX = new Float64Array(n);
  const maxY = new Float64Array(n);
  let finite = tol >= 0 && tol < Number.POSITIVE_INFINITY;
  let reach = 0;
  for (let i = 0; i < n && finite; i++) {
    const b = boxes[i]!;
    const pts = (!b.edges && b.poly) || [
      { x: b.x, y: b.y },
      { x: b.x + b.w, y: b.y + b.h },
    ];
    let x0 = Number.POSITIVE_INFINITY;
    let y0 = Number.POSITIVE_INFINITY;
    let x1 = Number.NEGATIVE_INFINITY;
    let y1 = Number.NEGATIVE_INFINITY;
    for (const p of pts) {
      if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) finite = false;
      x0 = Math.min(x0, p.x);
      y0 = Math.min(y0, p.y);
      x1 = Math.max(x1, p.x);
      y1 = Math.max(y1, p.y);
    }
    if (pts.length === 0) finite = false;
    minX[i] = x0;
    minY[i] = y0;
    maxX[i] = x1;
    maxY[i] = y1;
    reach = Math.max(reach, Math.abs(x0), Math.abs(y0), Math.abs(x1), Math.abs(y1), x1 - x0 + (y1 - y0));
  }
  if (!finite) {
    adjacencyAllPairs(roomEls, boxes, tol, out);
    return;
  }

  // A ring pair's margin: `tol`, plus `roomsAdjacent`'s parallel allowance (|sin| ≤ 1e-9
  // over an edge no longer than `reach`) and its rounding, each covered a thousandfold.
  const ringMargin = tol + 1e-6 * reach + 1e-6;
  const near = (i: number, j: number): boolean =>
    minX[j]! - ringMargin <= maxX[i]! &&
    minX[i]! - ringMargin <= maxX[j]! &&
    minY[j]! - ringMargin <= maxY[i]! &&
    minY[i]! - ringMargin <= maxY[j]!;

  const rects: number[] = [];
  const rings: number[] = [];
  for (let i = 0; i < n; i++) (boxes[i]!.poly ? rings : rects).push(i);
  // The rectangles sorted by each edge coordinate, exactly as `roomsAdjacent` computes it.
  const keyed = (key: (b: RoomBox) => number): { keys: Float64Array; ids: Int32Array } => {
    const order = rects.map((i) => ({ i, k: key(boxes[i]!) })).sort((p, q) => p.k - q.k || p.i - q.i);
    return { keys: Float64Array.from(order, (o) => o.k), ids: Int32Array.from(order, (o) => o.i) };
  };
  const left = keyed((b) => b.x);
  const right = keyed((b) => b.x + b.w);
  const top = keyed((b) => b.y);
  const bottom = keyed((b) => b.y + b.h);

  const across = spanIndex(rects, minX, maxX);
  const down = spanIndex(rects, minY, maxY);
  /** Can the two have the same side on one line? Widened as the key windows are. */
  const alike = (p: number, q: number): boolean => Math.abs(p - q) <= tol + (Math.abs(p) + tol) * 2 ** -40;

  const seen = new Int32Array(n).fill(-1);
  for (let i = 0; i < n; i++) {
    const cand: number[] = [];
    let beside = -1;
    const take = (j: number): void => {
      if (seen[j] !== i) {
        seen[j] = i;
        cand.push(j);
      }
    };
    const b = boxes[i]!;
    if (b.poly) {
      charge(n, 0);
      for (let j = 0; j < n; j++) if (near(i, j)) take(j);
    } else {
      // Every key k with |v − k| <= tol, widened by 2^-40 of the magnitudes: the rounding of
      // that subtraction and of these bounds is below 2^-50 of them. Each list's keys in that
      // window, `[a, z)`, found first so the scan is charged before it reads them.
      const window = (list: { keys: Float64Array; ids: Int32Array }, v: number): [number, number] => {
        const w = tol + (Math.abs(v) + tol) * 2 ** -40;
        const lo = v - w;
        const hi = v + w;
        const first = (past: (k: number) => boolean): number => {
          let a = 0;
          let z = list.keys.length;
          while (a < z) {
            const m = (a + z) >>> 1;
            if (past(list.keys[m]!)) z = m;
            else a = m + 1;
          }
          return a;
        };
        return [first((k) => !(k < lo)), first((k) => !(k <= hi))];
      };
      const lists = [left, right, top, bottom];
      const wins = [window(left, b.x + b.w), window(right, b.x), window(top, b.y + b.h), window(bottom, b.y)];
      // The rectangles that can overlap this one, by whichever axis leaves fewer to read.
      const [x, y] = [
        across(minX[i]! - ringMargin, maxX[i]! + ringMargin),
        down(minY[i]! - ringMargin, maxY[i]! + ringMargin),
      ];
      const over = x.to - x.from <= y.to - y.from ? x : y;
      const reads = Math.max(0, over.to - over.from - FREE_SPAN_READS);
      charge(rings.length + reads + wins.reduce((t, [a, z]) => t + Math.max(0, z - a), 0), 0);
      wins.forEach(([a, z], l) => {
        for (let k = a; k < z; k++) take(lists[l]!.ids[k]!);
      });
      beside = cand.length;
      for (let k = over.from; k < over.to; k++) {
        const j = over.ids[k]!;
        if (seen[j] === i || !near(i, j)) continue;
        const o = boxes[j]!;
        if (alike(b.x, o.x) || alike(b.x + b.w, o.x + o.w) || alike(b.y, o.y) || alike(b.y + b.h, o.y + o.h)) take(j);
      }
      beside = cand.length - beside;
      for (const j of rings) if (near(i, j)) take(j);
    }
    const id = roomEls[i]!.id;
    // A pair found only by a side they have in common costs what it costs as two rings.
    if (beside > 0) charge(0, beside * ringLength(b) ** 2);
    chargePairs(b, id, cand, boxes, ids, sortReads(cand.length));
    cand.sort((p, q) => p - q);
    const adjacent: string[] = [];
    for (const j of cand) {
      const other = roomEls[j]!;
      if (other.id === id) continue;
      if (roomsAdjacent(b, boxes[j]!, tol)) adjacent.push(other.id);
    }
    out.push(adjacent);
  }
}

/**
 * Entries one rectangle may read from {@link spanIndex} at no charge: a count so small that the sorts
 * before it already cost more, so a storey of ordinary size is charged what it always was. The
 * rest are charged as the key lists are, before they are read.
 */
const FREE_SPAN_READS = 64;

/**
 * The rectangles `ids` by their extent on one axis. The query answers `[lo, hi]` with a slice of them,
 * sorted by their lower end, that holds every one whose extent meets it: those starting by `hi`,
 * from the first that any extent up to there still reaches `lo`. Two binary searches, no reads.
 */
function spanIndex(
  ids: readonly number[],
  min: Float64Array,
  max: Float64Array,
): (lo: number, hi: number) => { ids: readonly number[]; from: number; to: number } {
  const order = [...ids].sort((p, q) => min[p]! - min[q]! || p - q);
  const reach = new Float64Array(order.length);
  let far = Number.NEGATIVE_INFINITY;
  order.forEach((i, k) => {
    far = Math.max(far, max[i]!);
    reach[k] = far;
  });
  const first = (past: (k: number) => boolean): number => {
    let a = 0;
    let z = order.length;
    while (a < z) {
      const m = (a + z) >>> 1;
      if (past(m)) z = m;
      else a = m + 1;
    }
    return a;
  };
  return (lo, hi) => {
    const to = first((k) => min[order[k]!]! > hi);
    return {
      ids: order,
      from: Math.min(
        to,
        first((k) => reach[k]! >= lo),
      ),
      to,
    };
  };
}

/** {@link roomAdjacency} by its definition: {@link roomsAdjacent} over every ordered pair, each
 *  room's pairs charged before they are tested, as the fast path charges them. */
function adjacencyAllPairs(roomEls: readonly RRoom[], boxes: readonly RoomBox[], tol: number, out: string[][]): void {
  const ids = roomEls.map((r) => r.id);
  const all = boxes.map((_, j) => j);
  for (let i = 0; i < roomEls.length; i++) {
    const r = roomEls[i]!;
    const rect = boxes[i]!;
    chargePairs(rect, r.id, all, boxes, ids, 0);
    const adjacent: string[] = [];
    for (let j = 0; j < roomEls.length; j++) {
      const other = roomEls[j]!;
      if (other.id === r.id) continue;
      if (roomsAdjacent(rect, boxes[j]!, tol)) adjacent.push(other.id);
    }
    out.push(adjacent);
  }
}
