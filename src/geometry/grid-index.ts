/**
 * Uniform-grid bucket spatial index over axis-aligned boxes.
 *
 * Zero-dependency, deterministic. Items are bucketed into the grid cells their
 * bounding box overlaps; a query box returns the distinct items whose cells it
 * touches — a *superset* of the true overlappers (callers do the exact test).
 * This turns the compiler's O(n²) room-overlap scan and per-opening wall scan
 * into ~O(n) for the common case (well-distributed geometry), while remaining
 * exact: a box query of half-size `r` around a point is guaranteed to return
 * every item within distance `r` of that point, so callers can expand `r` until
 * a completeness bound is met and get the same answer as a full scan.
 */

import type { PackedCells } from "./packed-cells.js";

export interface GridBox {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

/**
 * The most cells ONE inserted box may occupy before it is kept in the shared
 * {@link GridIndex} overflow list instead of being bucketed cell by cell. A cell is sized
 * from the MEDIAN geometry, so a single extreme box (a 10^12 mm wall in a plan of 200 mm
 * walls) would otherwise be inserted into billions of cells and exhaust memory. No
 * ordinary plan comes near it: a 100 m wall at a 200 mm cell is 500 cells.
 */
export const MAX_CELLS_PER_BOX = 1 << 14;

/** Cell indices at or beyond this magnitude (2^52) are treated as unsteppable. Integers up to
 *  2^53 ARE exactly steppable by `cx++`; 2^52 is a conservative margin below that limit. */
const MAX_SAFE_CELL = 2 ** 52;

function unsafeCells(x0: number, x1: number, y0: number, y1: number): boolean {
  return (
    Math.abs(x0) >= MAX_SAFE_CELL ||
    Math.abs(x1) >= MAX_SAFE_CELL ||
    Math.abs(y0) >= MAX_SAFE_CELL ||
    Math.abs(y1) >= MAX_SAFE_CELL
  );
}

/**
 * The cells {@link GridIndex.insert} buckets `box` into at cell size `cellSize` (an index's own
 * `cellSize`), capped at {@link MAX_CELLS_PER_BOX}: the work an insert does, known before it is done.
 * It asks what `insert` asks, in the same order: a box with a NaN or infinite cell index counts as the
 * cap; then a finite inverted box, which is dropped, counts 0; then a box whose cell indices are past
 * stepping (2^52) or that spans more than the cap counts as the cap. A box counted as the cap goes to
 * the overflow list, which every later query reads.
 */
export function cellsSpanned(box: GridBox, cellSize: number): number {
  const x0 = Math.floor(box.minX / cellSize);
  const x1 = Math.floor(box.maxX / cellSize);
  const y0 = Math.floor(box.minY / cellSize);
  const y1 = Math.floor(box.maxY / cellSize);
  if (!(Number.isFinite(x0) && Number.isFinite(x1) && Number.isFinite(y0) && Number.isFinite(y1))) {
    return MAX_CELLS_PER_BOX;
  }
  if (x1 < x0 || y1 < y0) return 0;
  const n = (x1 - x0 + 1) * (y1 - y0 + 1);
  return unsafeCells(x0, x1, y0, y1) || !(n <= MAX_CELLS_PER_BOX) ? MAX_CELLS_PER_BOX : n;
}

/**
 * Whether {@link GridIndex.insert} puts `box` on the overflow list at cell size `cellSize`, rather than
 * bucketing it or dropping it: a NaN or infinite cell index, or (for a box that is not inverted) cell
 * indices past stepping or more than {@link MAX_CELLS_PER_BOX} cells. Asks what `insert` asks, in the
 * same order.
 */
export function overflows(box: GridBox, cellSize: number): boolean {
  const x0 = Math.floor(box.minX / cellSize);
  const x1 = Math.floor(box.maxX / cellSize);
  const y0 = Math.floor(box.minY / cellSize);
  const y1 = Math.floor(box.maxY / cellSize);
  if (!(Number.isFinite(x0) && Number.isFinite(x1) && Number.isFinite(y0) && Number.isFinite(y1))) return true;
  if (x1 < x0 || y1 < y0) return false;
  return unsafeCells(x0, x1, y0, y1) || !((x1 - x0 + 1) * (y1 - y0 + 1) <= MAX_CELLS_PER_BOX);
}

/**
 * The cells {@link GridIndex.insert} fills with `box` at cell size `cellSize`: {@link cellsSpanned}'s
 * count where the box is bucketed, and 1 where it goes to the overflow list (one entry). Every later
 * query visits that entry, and its own query walks a range its insert did not pay for
 * ({@link GridIndex.rangeCells}, or the fallback's reads through {@link GridIndex.forEach}'s `pay`), so
 * a caller charges those where they are made.
 */
export function cellsFilled(box: GridBox, cellSize: number): number {
  return overflows(box, cellSize) ? 1 : cellsSpanned(box, cellSize);
}

/** The first of `n` ascending keys that is at least `v`, or `n`. */
function firstAtLeast(n: number, key: (i: number) => number, v: number): number {
  let lo = 0;
  while (lo < n) {
    const mid = (lo + n) >> 1;
    if (key(mid) < v) lo = mid + 1;
    else n = mid;
  }
  return lo;
}

export class GridIndex<T> {
  readonly cellSize: number;
  /**
   * Buckets nested by column then row, rather than keyed by a `"cx:cy"` string.
   *
   * Purely an allocation decision, and a measured one: a long thin box (a 4 m wall face)
   * lands in dozens of cells, so a string key means dozens of string allocations per
   * insert. Building the wall-joinery layer's indices cost 55 ms of a 214 ms budget on
   * that alone. Iteration order is unchanged - it comes from the `cx`/`cy` loops, never
   * from the Map's own ordering.
   */
  private readonly buckets = new Map<number, Map<number, T[]>>();
  /** Populated buckets (rows across all columns) — what a huge query range is compared to. */
  private bucketCount = 0;
  /**
   * Items whose box spans more than {@link MAX_CELLS_PER_BOX} cells, or has a NaN or
   * infinite extent. Every query returns
   * all of them (after the bucketed items, in insertion order) — still a superset of the
   * true overlappers, so callers' exact tests keep the answer exact, and the index never
   * allocates more than O(1) per such item.
   */
  private readonly overflow: T[] = [];
  /**
   * Whether the fallback reports what it costs in reads ({@link populated}, card RM9.148) rather than
   * the key counts it always reported. The step meter's index ({@link costedOverlapIndex}) and the room
   * labels' (`BoxSums`; card RM9.183) price it: their counts are in reads of the same 10 ns scale. The
   * wall joinery's split weighs a reported read on a scale of its own (an eighth of a unit), and pricing
   * it would refuse plans its cap now admits, so an unpriced index keeps its keys in order between
   * queries and bisects them instead ({@link order}).
   */
  private readonly priced: boolean | undefined;
  /**
   * The unpriced fallback's columns in order, each with its rows' keys and buckets in order once read
   * (card RM9.183): sorted again only when a column or a row was added since, so a later query does what
   * its count pays for. Keys are only ever added, so a list as long as its map is up to date.
   */
  private order: { cx: number; col: Map<number, T[]>; rows: number[]; cells: T[][] }[] = [];

  /** Where the buckets are held instead, as numbers: an entry's is its place in {@link items}. Never priced. */
  private readonly packed: PackedCells | undefined;
  private readonly items: T[] = [];

  constructor(cellSize: number, priced?: boolean, packed?: PackedCells) {
    this.cellSize = cellSize > 0 ? cellSize : 1;
    this.priced = priced;
    this.packed = packed;
  }

  private idx(v: number): number {
    return Math.floor(v / this.cellSize);
  }

  /** Insert an item under every cell its bounding box overlaps. */
  insert(box: GridBox, item: T): void {
    const x0 = this.idx(box.minX);
    const x1 = this.idx(box.maxX);
    const y0 = this.idx(box.minY);
    const y1 = this.idx(box.maxY);
    // A NaN or infinite extent cannot be bucketed, but it is not nothing: a box reaching to
    // infinity (an `Infinity` ruleset depth) meets every query. It goes to the overflow list,
    // which every query returns, so a scan rewritten as a query still sees it and the caller's
    // exact test decides (it used to be dropped silently, a scan's answer lost, EH2.10 review).
    // A finite inverted box meets nothing and is still dropped.
    if (!(Number.isFinite(x0) && Number.isFinite(x1) && Number.isFinite(y0) && Number.isFinite(y1))) {
      this.overflow.push(item);
      return;
    }
    if (x1 < x0 || y1 < y0) return;
    // From 2^53 a cell index cannot be stepped (`cx++` stops changing it), so the cell
    // loop below would spin on one bucket until the array overflows. Indices from 2^52 up
    // (a conservative margin) make the box overflow however few cells it nominally spans.
    if (unsafeCells(x0, x1, y0, y1) || !((x1 - x0 + 1) * (y1 - y0 + 1) <= MAX_CELLS_PER_BOX)) {
      this.overflow.push(item);
      return;
    }
    if (this.packed) {
      this.packed.add(x0, x1, y0, y1);
      this.items.push(item);
      return;
    }
    for (let cx = x0; cx <= x1; cx++) {
      let col = this.buckets.get(cx);
      if (!col) {
        col = new Map();
        this.buckets.set(cx, col);
      }
      for (let cy = y0; cy <= y1; cy++) {
        const b = col.get(cy);
        if (b) b.push(item);
        else {
          col.set(cy, [item]);
          this.bucketCount++;
        }
      }
    }
  }

  /** The overflow list's length: what every query visits after its range. */
  get overflowSize(): number {
    return this.overflow.length;
  }

  /**
   * Whether {@link forEach} answers `box` from {@link populated} (every populated bucket's key read and
   * sorted) rather than walking its cell range: a range of more cells than the index has buckets, give
   * or take 64, or past stepping.
   */
  takesFallback(box: GridBox): boolean {
    return this.sparse(this.idx(box.minX), this.idx(box.maxX), this.idx(box.minY), this.idx(box.maxY));
  }

  /**
   * The cells {@link forEach} walks for `box` when it does not take the fallback ({@link takesFallback}):
   * each cell of the range, whose entries it then visits (not counted here); 0 for an inverted range.
   * Known before it walks. On the fallback the walk is not this; `forEach`'s `pay` reports it as it goes.
   */
  rangeCells(box: GridBox): number {
    const x0 = this.idx(box.minX);
    const x1 = this.idx(box.maxX);
    const y0 = this.idx(box.minY);
    const y1 = this.idx(box.maxY);
    return x1 < x0 || y1 < y0 ? 0 : (x1 - x0 + 1) * (y1 - y0 + 1);
  }

  /**
   * Every item in every cell `box` touches, in deterministic order and **without
   * allocating** - cells in `(cx, cy)` order, items in insertion order. An item in
   * several touched cells is visited once PER CELL, so the callback must tolerate
   * repeats; `queryBox` is the de-duplicating wrapper.
   *
   * This exists because the de-duplication is the expensive part. A pair scan asks this
   * once per edge and rejects almost every candidate on a bounding box, so building a
   * `Set` and an array of the candidates first costs more than the scan does - measured
   * as the dominant cost of the wall-joinery split phase.
   *
   * On the fallback, `pay` (when given) is told what each read will cost before it is made: the
   * column keys before they are read, each column in range before its row keys are read (and on a
   * priced index the sorts and rows in range too, as {@link populated} says), and each bucket's length
   * before its items are visited. A `pay` that throws stops the
   * walk there, so nothing is read or allocated that was not paid for. It is never called otherwise.
   */
  forEach(box: GridBox, visit: (item: T) => void, pay?: (reads: number) => void): void {
    const x0 = this.idx(box.minX);
    const x1 = this.idx(box.maxX);
    const y0 = this.idx(box.minY);
    const y1 = this.idx(box.maxY);
    if (this.packed) {
      const { items } = this;
      const told = this.sparse(x0, x1, y0, y1) ? pay : undefined;
      this.packed.each(
        x0,
        x1,
        y0,
        y1,
        (ids, from, to) => {
          told?.(to - from);
          for (let k = from; k < to; k++) visit(items[ids[k]!]!);
        },
        told,
      );
    } else if (this.sparse(x0, x1, y0, y1)) {
      for (const b of this.populated(x0, x1, y0, y1, pay)) {
        pay?.(b.length);
        for (const item of b) visit(item);
      }
    } else if (y0 <= y1) {
      // A range inverted on one axis holds no cell ({@link rangeCells} counts 0): walk no column of it.
      for (let cx = x0; cx <= x1; cx++) {
        const col = this.buckets.get(cx);
        if (!col) continue;
        for (let cy = y0; cy <= y1; cy++) {
          const b = col.get(cy);
          if (!b) continue;
          for (const item of b) visit(item);
        }
      }
    }
    for (const item of this.overflow) visit(item);
  }

  /**
   * {@link forEach}, a bucket at a time: every populated cell `box` touches, in the same `(cx, cy)`
   * order, then the overflow list when it holds any item, each handed whole, so a caller under a
   * counted budget pays for a bucket's entries before it reads them without a charge per entry. The
   * items, read bucket by bucket, are exactly `forEach`'s, in its order. `pay` is told what `forEach`
   * tells it on the fallback, and nothing otherwise.
   */
  forEachBucket(box: GridBox, visit: (bucket: readonly T[]) => void, pay?: (reads: number) => void): void {
    const x0 = this.idx(box.minX);
    const x1 = this.idx(box.maxX);
    const y0 = this.idx(box.minY);
    const y1 = this.idx(box.maxY);
    if (this.packed) {
      const { items } = this;
      this.packed.each(
        x0,
        x1,
        y0,
        y1,
        (ids, from, to) => visit(Array.from(ids.subarray(from, to), (i) => items[i]!)),
        this.sparse(x0, x1, y0, y1) ? pay : undefined,
      );
    } else if (this.sparse(x0, x1, y0, y1)) {
      for (const b of this.populated(x0, x1, y0, y1, pay)) visit(b);
    } else if (y0 <= y1) {
      // A range inverted on one axis holds no cell ({@link rangeCells} counts 0): walk no column of it.
      for (let cx = x0; cx <= x1; cx++) {
        const col = this.buckets.get(cx);
        if (!col) continue;
        for (let cy = y0; cy <= y1; cy++) {
          const b = col.get(cy);
          if (b) visit(b);
        }
      }
    }
    if (this.overflow.length > 0) visit(this.overflow);
  }

  /**
   * What {@link forEachBucket} hands over on a packed index whose items are numbers inserted in ascending
   * order, each bucket read backwards and only down to `after`, which is not visited. `read`, when given, is
   * told of each entry before it is read, the one it stops at among them.
   */
  forEachLater(this: GridIndex<number>, box: GridBox, after: number, visit: (item: number) => void, read?: () => void) {
    const { items, overflow } = this;
    this.packed!.each(
      this.idx(box.minX),
      this.idx(box.maxX),
      this.idx(box.minY),
      this.idx(box.maxY),
      (ids, from, to) => {
        for (let k = to - 1; k >= from; k--) {
          read?.();
          const item = items[ids[k]!]!;
          if (item <= after) break;
          visit(item);
        }
      },
    );
    for (let k = overflow.length - 1; k >= 0; k--) {
      read?.();
      if (overflow[k]! <= after) break;
      visit(overflow[k]!);
    }
  }

  /**
   * True when walking the range cell by cell would visit far more cells than exist —
   * a query box that is huge next to the cell size. The range is then answered from the
   * populated buckets instead ({@link populated}), which yields the same buckets in the
   * same `(cx, cy)` order, so the answer is the same and only the cost is bounded.
   * (Only OVERFLOW boxes weaken this: they come back after the bucketed items and may be a
   * looser superset than a cell walk would give, so callers must filter exactly. Joinery's
   * `dmin` (`classify`) counts a cell's overflow entries among those it may read, as the scan
   * before it did — bounded, and no corpus plan has a box near {@link MAX_CELLS_PER_BOX}.)
   */
  private sparse(x0: number, x1: number, y0: number, y1: number): boolean {
    return unsafeCells(x0, x1, y0, y1) || !((x1 - x0 + 1) * (y1 - y0 + 1) <= (this.packed?.size ?? this.bucketCount) + 64);
  }

  /**
   * The populated buckets inside the cell range, in `(cx, cy)` order. `pay`, when given, is told each
   * read before it is made (see {@link forEach}). Unpriced: the column count before the column keys are
   * read, and each in-range column's row count before its rows are; the keys come from {@link order}, and
   * a later query finds both ranges by bisection, so it reads no more than the count it reports.
   *
   * Priced ({@link priced}, card RM9.148), in reads of the 10 ns a read is calibrated to
   * (`RING_READS_PER_STEP`, `src/geometry/polygon.ts`), each the worst measured as `CELL_WALK_READS` is
   * (over a million buckets inserted in random order, where most lookups miss the cache):
   *  - 3 a key, as a key list (the columns, or a column's rows) is copied and filtered: 5 to 35 ns;
   *  - 3 a comparison of each sort, counting `c·⌈log2 c⌉` for `c` keys: 13 to 31 ns;
   *  - 120 a column in range besides its keys, a lookup and three arrays: 210 to 580 ns over up to
   *    100,000 one-row columns, 1,170 ns over a million;
   *  - 40 a row in range besides its key, a lookup and the bucket handed on: 50 to 160 ns, 270 ns in one
   *    column of a million rows.
   * Each part is paid before it is done: the column keys, then their sort, then each column and its
   * row keys, then that column's sort and rows. The numbers are written in place, not named: names
   * would ship in the playground's embed path, which has no bytes to spare.
   */
  private populated(x0: number, x1: number, y0: number, y1: number, pay?: (reads: number) => void): T[][] {
    const out: T[][] = [];
    if (!this.priced) {
      const sorted = (m: Map<number, unknown>): number[] => [...m.keys()].sort((a, b) => a - b);
      pay?.(this.buckets.size);
      if (this.order.length !== this.buckets.size)
        this.order = sorted(this.buckets).map((cx) => ({ cx, col: this.buckets.get(cx)!, rows: [], cells: [] }));
      for (let k = firstAtLeast(this.order.length, (i) => this.order[i]!.cx, x0); k < this.order.length; k++) {
        const c = this.order[k]!;
        if (c.cx > x1) break;
        pay?.(c.col.size);
        if (c.rows.length !== c.col.size) {
          c.rows = sorted(c.col);
          c.cells = c.rows.map((cy) => c.col.get(cy)!);
        }
        if (Number.isNaN(y0)) continue; // no row is in such a range, and the bisection would start at the first
        const rows = c.rows;
        for (let i = firstAtLeast(rows.length, (j) => rows[j]!, y0); i < rows.length && rows[i]! <= y1; i++)
          out.push(c.cells[i]!);
      }
      return out;
    }
    pay?.(this.buckets.size * 3);
    const cols = [...this.buckets.keys()].filter((cx) => cx >= x0 && cx <= x1);
    pay?.(cols.length * Math.ceil(Math.log2(cols.length || 1)) * 3);
    cols.sort((a, b) => a - b);
    for (const cx of cols) {
      const col = this.buckets.get(cx)!;
      pay?.(120 + col.size * 3);
      const rows = [...col.keys()].filter((cy) => cy >= y0 && cy <= y1);
      pay?.(rows.length * (40 + Math.ceil(Math.log2(rows.length || 1)) * 3));
      rows.sort((a, b) => a - b);
      for (const cy of rows) out.push(col.get(cy)!);
    }
    return out;
  }

  /**
   * Distinct items whose cells intersect `box`, in deterministic order (cells
   * scanned in (cx,cy) order, items in insertion order, de-duplicated). A
   * superset of items truly overlapping `box`.
   */
  queryBox(box: GridBox): T[] {
    // {@link forEach}'s visits, the first of each item kept: the same cells in the same order, then the
    // overflow list.
    const seen = new Set<T>();
    const out: T[] = [];
    this.forEach(box, (item) => {
      if (!seen.has(item)) {
        seen.add(item);
        out.push(item);
      }
    });
    return out;
  }
}

/** Do two closed boxes meet (share at least a point)? */
export const boxesMeet = (a: GridBox, b: GridBox): boolean =>
  a.minX <= b.maxX && b.minX <= a.maxX && a.minY <= b.maxY && b.minY <= a.maxY;

/**
 * A query over `boxes` answering, for a box, the POSITIONS in `boxes` of every box that meets
 * it ({@link boxesMeet}, closed), in ascending position order: the order a full scan over
 * `boxes` visits them, so a scan rewritten as a query keeps its order. A `null` entry is never
 * returned, nor a finite inverted box for a finite query (it meets nothing). A box with a NaN or
 * infinite coordinate is returned for EVERY query, and every box for a query with one: `boxesMeet`
 * cannot be trusted on them, so the caller's exact test decides, as in a scan. The cell is the
 * median finite box extent. A caller whose exact test is implied by its boxes meeting gets the
 * full scan's answer.
 */
export function overlapIndex(boxes: readonly (GridBox | null)[]): (q: GridBox) => number[] {
  const { index, all } = buildOverlapIndex(boxes);
  return (q) => {
    if (!finiteBox(q)) return [...all];
    return index
      .queryBox(q)
      .filter((i) => !finiteBox(boxes[i]!) || boxesMeet(boxes[i]!, q))
      .sort((a, b) => a - b);
  };
}

/** The index {@link overlapIndex} reads: cell the median finite box extent, every box inserted.
 *  `beforeInsert`, when given, is told the index's cell size once it is chosen, before any insert;
 *  `priced` prices its fallback ({@link GridIndex}'s constructor). */
function buildOverlapIndex(
  boxes: readonly (GridBox | null)[],
  beforeInsert?: (cellSize: number) => void,
  priced?: boolean,
): { index: GridIndex<number>; all: number[] } {
  const sizes = boxes
    .filter((b): b is GridBox => b !== null)
    .map((b) => Math.max(b.maxX - b.minX, b.maxY - b.minY))
    .filter((s) => s > 0 && Number.isFinite(s))
    .sort((a, b) => a - b);
  const index = new GridIndex<number>(sizes.length > 0 ? sizes[sizes.length >> 1]! : 1, priced);
  beforeInsert?.(index.cellSize);
  const all: number[] = [];
  boxes.forEach((b, i) => {
    if (b === null) return;
    index.insert(b, i);
    all.push(i);
  });
  return { index, all };
}

/** Reads one cell an insert fills is paid as by {@link costedOverlapIndex}: two map lookups, and
 *  often a bucket allocated. Measured near 160 ns a cell, against the 10 ns a read is calibrated to
 *  (`RING_READS_PER_STEP`, `src/geometry/polygon.ts`). A count. */
export const CELL_FILL_READS = 16;

/** Reads one column of an insert's range is paid besides its cells ({@link fillReads}, card RM9.183): a
 *  column not filled before is a map of its own. Measured over up to a million cells, a one-row box
 *  takes 140 to 670 ns a cell in new columns and 50 to 300 ns in ones already there. A count. */
const COLUMN_FILL_READS = 36;

/** The reads inserting `box` at cell size `cellSize` is paid: {@link CELL_FILL_READS} a cell it fills
 *  ({@link cellsFilled}) and {@link COLUMN_FILL_READS} a column; the overflow list has no column. */
export function fillReads(box: GridBox, cellSize: number): number {
  const cells = cellsFilled(box, cellSize);
  const columns =
    cells > 0 && !overflows(box, cellSize) ? Math.floor(box.maxX / cellSize) - Math.floor(box.minX / cellSize) + 1 : 0;
  return cells * CELL_FILL_READS + columns * COLUMN_FILL_READS;
}

/** Reads one cell a query walks is paid as by {@link costedOverlapIndex} (card RM9.147): a row
 *  lookup in its column, and a column lookup per column. Measured 10 to 60 ns a cell over a small
 *  index, and 150 to 185 ns over one of a million or more buckets, where each lookup misses the
 *  cache (a run's query across 16,000 one-row columns: 182 ns); the worst, against the 10 ns a read
 *  is calibrated to (`RING_READS_PER_STEP`, `src/geometry/polygon.ts`). A count. */
export const CELL_WALK_READS = 18;

/**
 * {@link overlapIndex} with its work paid for, each read told to `pay` BEFORE it is made, for a
 * caller under a counted budget (`pay` may throw to stop it, and nothing unpaid is then read or
 * allocated). Building: one read per box for its extent and the sort of the extents
 * (`c·⌈log2 c⌉` comparisons), then {@link CELL_FILL_READS} for each cell of each box's
 * {@link cellsFilled} at the chosen cell or, with `columns`, its {@link fillReads} (its columns as
 * well), before it is inserted. Only the enclosure rules ask for `columns` (card RM9.183, owner ruling
 * RM-D438): the other callers' budgets were set without them, and a plan they admit would be refused. Each query: {@link CELL_WALK_READS}
 * for each cell of its range ({@link GridIndex.rangeCells}) or, on the fallback, what
 * {@link GridIndex.forEach}'s own `pay` reports, priced (its key reads and sorts, each column and row
 * in range; card RM9.148); one read per entry visited, paid a batch of
 * `batch` ahead; the overflow list; then the matches' filter and sort. Every answer is
 * {@link overlapIndex}'s: the same positions, ascending.
 */
export function costedOverlapIndex(
  boxes: readonly (GridBox | null)[],
  pay: (reads: number) => void,
  { batch = 16, columns = false }: { batch?: number; columns?: boolean } = {},
): (q: GridBox) => number[] {
  const n = boxes.length;
  pay(n + (n > 1 ? n * Math.ceil(Math.log2(n)) : 0));
  const { index, all } = buildOverlapIndex(
    boxes,
    (cellSize) => {
      // One read per box to count its cells, then every cell the inserts fill.
      pay(n);
      let fill = 0;
      for (const b of boxes)
        if (b !== null) fill += columns ? fillReads(b, cellSize) : cellsFilled(b, cellSize) * CELL_FILL_READS;
      pay(fill);
    },
    true,
  );
  return (q) => {
    if (!finiteBox(q)) {
      pay(all.length);
      return [...all];
    }
    if (!index.takesFallback(q)) pay(index.rangeCells(q) * CELL_WALK_READS);
    pay(index.overflowSize);
    const seen = new Set<number>();
    const found: number[] = [];
    let paid = 0;
    index.forEach(
      q,
      (i) => {
        if (paid === 0) {
          pay(batch);
          paid = batch;
        }
        paid--;
        if (seen.has(i)) return;
        seen.add(i);
        found.push(i);
      },
      pay,
    );
    const c = found.length;
    pay(c + (c > 1 ? c * Math.ceil(Math.log2(c)) : 0));
    return found.filter((i) => !finiteBox(boxes[i]!) || boxesMeet(boxes[i]!, q)).sort((a, b) => a - b);
  };
}

/** Are all four of a box's coordinates finite? */
const finiteBox = (b: GridBox): boolean =>
  Number.isFinite(b.minX) && Number.isFinite(b.minY) && Number.isFinite(b.maxX) && Number.isFinite(b.maxY);
