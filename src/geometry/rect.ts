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

/** Signed per-axis overlap amounts of two rects (negative when separated). */
export function rectOverlapAmounts(a: BBox, b: BBox): { ox: number; oy: number } {
  const ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const oy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return { ox, oy };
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
 * The derivation, float for float. With `hi = x + w` (the same sum `rectOverlapAmounts`
 * forms), `ox = fl(min(hiA, hiB) − max(xA, xB))`. Rounding is monotone, so `ox` is the least of
 * the four `fl(hi − lo)` and `ox > 1` holds exactly when all four do. Two of them are the boxes'
 * own widths: a box with `fl(hi − x) ≤ 1` (likewise in y) overlaps nothing, so only the m boxes
 * that pass both are counted. For those, "A ends within 1 of B's start", `Lx(A,B) =
 * !(fl(hiA − xB) > 1)`, cannot hold both ways: `fl(r) ≤ 1` means `r ≤ 1 + 2⁻⁵³` and `fl(r) > 1`
 * means `r > 1 + 2⁻⁵³`, and the two cross differences sum to the two own widths. So the pairs
 * that fail on x are exactly the ORDERED pairs with `Lx`, and by inclusion–exclusion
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
    const x1 = b.x + b.w;
    const y1 = b.y + b.h;
    if (!(Number.isFinite(b.x) && Number.isFinite(b.y) && Number.isFinite(x1) && Number.isFinite(y1))) return undefined;
    if (!(x1 - b.x > 1 && y1 - b.y > 1)) continue;
    lx.push(b.x);
    hx.push(x1);
    ly.push(b.y);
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
    cutX[a] = firstTrue(sortedLx, (l) => !(ha - l > 1));
    cutY[a] = firstTrue(sortedLy, (l) => !(va - l > 1));
    cutHy[a] = firstTrue(sortedHy, (h) => h - la > 1);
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

/** Is the point inside the rect (closed bounds — edges count as inside)? */
export function pointInRect(px: number, py: number, r: BBox): boolean {
  return px >= r.x && px <= r.x + r.w && py >= r.y && py <= r.y + r.h;
}

/**
 * The clear-landing rectangle straddling a door or cased opening on its (orthogonal) host
 * wall — the straight walk-through approach, `depth` mm on each side, measured from the
 * wall's FACE on that side (plan-soundness PS2.54): jamb to jamb along the wall, and across it
 * from `depth` past one face to `depth` past the other, the wall's own body between. A person
 * standing in a doorway stands past the face, so the face is the datum, as it is for
 * `W_LEAF_ACROSS_DOORWAY`'s approach; a host with no `thickness` reads as a line. Null when the
 * opening has no host or the host is angled. Shared by the `W_DOORWAY_BLOCKED` lint rule, the
 * placement check behind every quoted position, `finish`'s furnish stage and the repair
 * corrector, so what repair clears and furnish keeps clear is exactly what lint flags.
 */
export function doorLandingRect(
  d: {
    at: { x: number; y: number };
    width: number;
    host?: { a: { x: number; y: number }; b: { x: number; y: number }; thickness?: number } | null;
  },
  depth: number,
): BBox | null {
  const seg = d.host;
  if (!seg) return null;
  const horiz = seg.a.y === seg.b.y;
  const vert = seg.a.x === seg.b.x;
  if (horiz === vert) return null;
  const halfW = d.width / 2;
  const reach = depth + (seg.thickness ?? 0) / 2;
  return horiz
    ? { x: d.at.x - halfW, y: d.at.y - reach, w: d.width, h: reach * 2 }
    : { x: d.at.x - reach, y: d.at.y - halfW, w: reach * 2, h: d.width };
}

/**
 * A doorway's width (mm): the widest cased opening judged as a door is (plan-soundness PS2.11e,
 * the coordinator's ruling on PR #283), and the clear stretch a wider one must keep: a broad
 * doorway's width.
 */
export const DOORWAY_WIDTH_MM = 1200;

/** What {@link openingBlock} finds in a cased opening's approach. */
export interface OpeningBlock {
  /** The landing ({@link doorLandingRect}). */
  landing: BBox;
  /** Indices into the rects passed, in their order, of those whose footprint overlaps it. */
  inside: number[];
  /** The longest stretch (mm) of the opening's span, jamb to jamb, that none of them covers. */
  stretch: number;
  /** Is the opening blocked: any piece inside when it is at most {@link DOORWAY_WIDTH_MM} wide,
   *  else a clear stretch under {@link DOORWAY_WIDTH_MM}? */
  blocked: boolean;
}

/**
 * Is a cased opening blocked by the footprints `rects` (plan-soundness PS2.11e)? An opening up to
 * a doorway's width ({@link DOORWAY_WIDTH_MM}) is judged as a door is: any piece in its landing
 * blocks it. A wider one, an open-plan join or the full shared edge `open between` derives, is
 * blocked only when the pieces in its landing leave no doorway's width of it clear: the longest
 * stretch of its span (along the wall, jamb to jamb) that none of them covers, each read where it
 * stands across the span. `null` when the opening has no landing (no host, or an angled one).
 * Shared by `W_DOORWAY_BLOCKED`, the placement check and the repair corrector, so what each clears
 * is what the rule reads.
 */
export function openingBlock(
  o: Parameters<typeof doorLandingRect>[0],
  depth: number,
  rects: readonly BBox[],
): OpeningBlock | null {
  const landing = doorLandingRect(o, depth);
  if (!landing) return null;
  const inside: number[] = [];
  rects.forEach((r, i) => {
    if (rectsOverlap(landing, r)) inside.push(i);
  });
  // The host is orthogonal (a landing exists only then): the span runs along x or y.
  const horiz = o.host!.a.y === o.host!.b.y;
  const lo = (horiz ? o.at.x : o.at.y) - o.width / 2;
  const hi = lo + o.width;
  const covers = inside
    .map((i) => {
      const r = rects[i]!;
      const a = horiz ? r.x : r.y;
      const b = a + (horiz ? r.w : r.h);
      return [Math.max(lo, a), Math.min(hi, b)] as [number, number];
    })
    .filter(([a, b]) => b > a)
    .sort((p, q) => p[0] - q[0]);
  let stretch = 0;
  let at = lo;
  for (const [a, b] of covers) {
    stretch = Math.max(stretch, a - at);
    at = Math.max(at, b);
  }
  stretch = Math.max(stretch, hi - at);
  const blocked = inside.length > 0 && (o.width <= DOORWAY_WIDTH_MM || stretch < DOORWAY_WIDTH_MM);
  return { landing, inside, stretch, blocked };
}
