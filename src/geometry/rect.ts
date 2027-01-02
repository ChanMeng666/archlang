/**
 * Shared axis-aligned rectangle math for the analysis/repair layer.
 *
 * The same point-in-rect / rect-overlap arithmetic used to be
 * re-implemented (with identical expressions) in lint, repair, resolve and the
 * occupancy flood-fill. It lives here once. Every helper is a pure expression —
 * callers rely on the exact float behaviour, so change nothing lightly: lint
 * warnings, repair pushes and the W_ROOM_OVERLAP check are all byte-pinned by
 * the test suite. How far a rectangle intrudes into a wall is `./wall-intrusion.ts`.
 */

/** A millimetre bounding box (origin top-left, +x right, +y down). */
export interface BBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Overlap length of two 1-D intervals (0 when disjoint). */
export function overlap1d(aLo: number, aHi: number, bLo: number, bHi: number): number {
  return Math.max(0, Math.min(aHi, bHi) - Math.max(aLo, bLo));
}

/**
 * Total length covered by a set of 1-D intervals after merging overlaps. Used by
 * every "how much of this edge is backed by a wall?" scan (perimeter gaps, fixture
 * wall-backing), so they all measure coverage the same way.
 */
export function mergedLength(intervals: Array<[number, number]>): number {
  if (intervals.length === 0) return 0;
  const sorted = [...intervals].sort((a, b) => a[0] - b[0]);
  let total = 0;
  let [cs, ce] = sorted[0]!;
  for (let i = 1; i < sorted.length; i++) {
    const [s, e] = sorted[i]!;
    if (s <= ce) ce = Math.max(ce, e);
    else {
      total += ce - cs;
      cs = s;
      ce = e;
    }
  }
  return total + (ce - cs);
}

/** Scale the start and extent separately. Authored thousandths and their sums are exact
 * integers throughout the model range. Keep finer inputs fractional. */
function microns(mm: number): number {
  const scaled = mm * 1000;
  const whole = Math.round(scaled);
  // A placement may add or reflect several coordinates. Allow 0.00002 µm
  // (about three ulps at the model limit) for those operations, including
  // cancellation back near zero. A 0.001 mm change is 50,000 times larger.
  return Math.abs(scaled - whole) <= 0.00002 ? whole : scaled;
}

const depthMm = (hi: number, lo: number): number => (hi - lo) / 1000;

function axisDepth(a: number, w: number, b: number, v: number): number {
  const x = microns(a);
  const y = microns(b);
  return depthMm(Math.min(x + microns(w), y + microns(v)), Math.max(x, y));
}

/** Signed per-axis overlap amounts of two rects (negative when separated). */
export function rectOverlapAmounts(a: BBox, b: BBox): { ox: number; oy: number } {
  return { ox: axisDepth(a.x, a.w, b.x, b.w), oy: axisDepth(a.y, a.h, b.y, b.h) };
}

/** Do two axis-aligned rects overlap by more than 1 mm on both axes? */
export function rectsOverlap(a: BBox, b: BBox): boolean {
  const { ox, oy } = rectOverlapAmounts(a, b);
  return ox > 1 && oy > 1;
}

/**
 * How many unordered pairs of `boxes` {@link rectsOverlap} holds for: the same number a double
 * loop over every pair counts, in O(n log n) — or `undefined` if a coordinate is not finite (the
 * argument below needs finite values; the caller then counts pairs itself).
 *
 * Use exactly the endpoints of axisDepth in microns. Subtraction and division by 1000
 * are monotone, even for fractional microns, so the depth is the least of the four
 * depthMm(hi, lo) values. All four must exceed 1. Discard boxes failing their own test
 * on either axis. Among the m survivors, Lx(A,B) = depthMm(hiA, xB) ≤ 1 implies xB > xA
 * (A passed its own test), so Lx cannot hold both ways. Pairs that fail on x are exactly
 * the ORDERED pairs with Lx, and by inclusion–exclusion
 *
 *   overlapping = C(m,2) − #Lx − #Ly + #(Lx(A,B) ∧ Ly(A,B)) + #(Lx(A,B) ∧ Ly(B,A))
 *
 * over ordered pairs (an unordered pair failing both axes has one x-order and one y-order).
 * `Lx(A,B)` falls as `hiA` grows and rises as `xB` grows, so for each A the B it holds for are a
 * suffix of the boxes sorted by `x` (found by binary search with the predicate itself, so ties
 * and rounding are the predicate's own), and `Ly(B,A)` a prefix of those sorted by `hi`. Each
 * term is then a one- or two-dimensional dominance count (a Fenwick tree over ranks).
 */
export function countOverlappingRectPairs(boxes: readonly BBox[]): number | undefined {
  const lx: number[] = [];
  const hx: number[] = [];
  const ly: number[] = [];
  const hy: number[] = [];
  for (const b of boxes) {
    const x = microns(b.x);
    const y = microns(b.y);
    const x1 = x + microns(b.w);
    const y1 = y + microns(b.h);
    if (!(Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(x1) && Number.isFinite(y1))) return undefined;
    if (!(depthMm(x1, x) > 1 && depthMm(y1, y) > 1)) continue;
    lx.push(x);
    hx.push(x1);
    ly.push(y);
    hy.push(y1);
  }
  const m = lx.length;
  // Ranks: position in the order of a key (ties in any fixed order — the predicates depend on
  // values only, so equal values always fall on the same side of a cut).
  const order = (key: number[]): number[] => {
    const idx = Array.from({ length: m }, (_, i) => i);
    idx.sort((a, b) => key[a]! - key[b]!);
    return idx;
  };
  const byLx = order(lx);
  const byLy = order(ly);
  const byHy = order(hy);
  const sortedLx = byLx.map((i) => lx[i]!);
  const sortedLy = byLy.map((i) => ly[i]!);
  const sortedHy = byHy.map((i) => hy[i]!);
  const rankLy = new Array<number>(m);
  const rankHy = new Array<number>(m);
  byLy.forEach((i, r) => {
    rankLy[i] = r;
  });
  byHy.forEach((i, r) => {
    rankHy[i] = r;
  });
  /** First index of `sorted` where `holds` turns true (it is false then true along `sorted`). */
  const firstTrue = (sorted: number[], holds: (v: number) => boolean): number => {
    let lo = 0;
    let hi = sorted.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (holds(sorted[mid]!)) hi = mid;
      else lo = mid + 1;
    }
    return lo;
  };
  // Per box A: B with Lx(A,B) are byLx[cutX..]; with Ly(A,B) are ranks rankLy ≥ cutY; with
  // Ly(B,A) are ranks rankHy < cutHy.
  const cutX = new Array<number>(m);
  const cutY = new Array<number>(m);
  const cutHy = new Array<number>(m);
  let notX = 0;
  let notY = 0;
  for (let a = 0; a < m; a++) {
    const ha = hx[a]!;
    const va = hy[a]!;
    const la = ly[a]!;
    cutX[a] = firstTrue(sortedLx, (l) => !(depthMm(ha, l) > 1));
    cutY[a] = firstTrue(sortedLy, (l) => !(depthMm(va, l) > 1));
    cutHy[a] = firstTrue(sortedHy, (h) => depthMm(h, la) > 1);
    notX += m - cutX[a]!;
    notY += m - cutY[a]!;
  }
  // Two-dimensional counts: sweep the boxes A by cutX descending, adding each B whose x-rank
  // is at least the cut, then count the added B by their y-rank.
  const queries = Array.from({ length: m }, (_, i) => i).sort((a, b) => cutX[b]! - cutX[a]!);
  const treeLy = new Array<number>(m + 1).fill(0);
  const treeHy = new Array<number>(m + 1).fill(0);
  const add = (tree: number[], r: number): void => {
    for (let i = r + 1; i <= m; i += i & -i) tree[i]!++;
  };
  /** How many added ranks are below `r`. */
  const below = (tree: number[], r: number): number => {
    let s = 0;
    for (let i = r; i > 0; i -= i & -i) s += tree[i]!;
    return s;
  };
  let next = m - 1;
  let added = 0;
  let both = 0;
  for (const a of queries) {
    while (next >= cutX[a]!) {
      const b = byLx[next--]!;
      add(treeLy, rankLy[b]!);
      add(treeHy, rankHy[b]!);
      added++;
    }
    both += added - below(treeLy, cutY[a]!);
    both += below(treeHy, cutHy[a]!);
  }
  return (m * (m - 1)) / 2 - notX - notY + both;
}

/** Closed bounds, optionally extended by the edge tolerance of the shape inside. */
export function pointInRect(px: number, py: number, r: BBox, pad = 0): boolean {
  return px >= r.x - pad && px <= r.x + r.w + pad && py >= r.y - pad && py <= r.y + r.h + pad;
}

/** What `openingBlock` finds in a cased opening's approach. */
export interface OpeningBlock {
  /** The landing (`doorLandingRect`). */
  landing: BBox;
  /** Indices into the rects passed, in their order, of those whose footprint overlaps it. */
  inside: number[];
  /** The longest stretch (mm) of the opening's span, jamb to jamb, that none of them covers. */
  stretch: number;
  /** Is the opening blocked: any piece inside when it is at most `DOORWAY_WIDTH_MM` wide,
   *  else a clear stretch under `DOORWAY_WIDTH_MM`? */
  blocked: boolean;
}

/**
 * A doorway's width (mm): the widest cased opening judged as a door is (plan-soundness PS2.11e,
 * the coordinator's ruling on PR #283), and the clear stretch a wider one must keep: a broad
 * doorway's width. Here because the edits a compile offers read it too (`src/wall-advice.ts`).
 */
export const DOORWAY_WIDTH_MM = 1200;
