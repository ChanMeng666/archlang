/**
 * The buckets of a {@link GridIndex} (`./grid-index.ts`) held as numbers in typed arrays, for an index that
 * is filled first and asked afterwards: the wall joinery's (card RM9.1065). A bucket of its own array under
 * a map's key takes some hundred bytes; here a cell takes twelve and an entry four, and only the cells that
 * will be asked need be held ({@link PackedCells.ask}).
 *
 * An insert records its box's cell range and nothing else; the cells are laid out at the first question.
 * They are the same cells with the same entries in the same order as the maps hold.
 */

/** The first of `a[lo..hi)`, ascending, that is at least `v`, or `hi`. */
function firstFrom(a: Float64Array, lo: number, hi: number, v: number): number {
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (a[mid]! < v) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

const NO_CELLS = {
  cols: new Float64Array(0),
  colStart: new Int32Array(1),
  rows: new Float64Array(0),
  start: new Int32Array(1),
  ids: new Int32Array(0),
};

export class PackedCells {
  /** Four numbers an entry, in insertion order: its first and last column, its first and last row. */
  private readonly spans: number[] = [];
  /** The rows asked about in each column, when only those are held. */
  private asked: Map<number, number[]> | undefined;
  /** Whether a question met a cell nobody had asked to be held: from then on every populated cell is. */
  missed = false;
  /**
   * The cells laid out: the columns ascending, where each one's rows start, the rows ascending within a
   * column, where each cell's entries start, and the entries, each cell's in insertion order.
   */
  private cells: typeof NO_CELLS | undefined;

  /**
   * Hold this cell, and of the others only those asked for too. A question that meets any other cell is still
   * answered in full: every populated cell is then held, and {@link missed} says so. That costs the memory
   * asking saves and never a wrong answer, so a caller asks for every cell it will read.
   */
  ask(cx: number, cy: number): void {
    if (this.missed) return;
    this.asked ??= new Map();
    const rows = this.asked.get(cx);
    if (!rows) this.asked.set(cx, [cy]);
    else if (rows[rows.length - 1] !== cy) rows.push(cy);
    this.cells = undefined;
  }

  /** Put the next entry (they are numbered from 0) in every cell of this range, which is not inverted. */
  add(x0: number, x1: number, y0: number, y1: number): void {
    this.spans.push(x0, x1, y0, y1);
    this.cells = undefined;
  }

  /** The cells held: every populated one or, once any was asked for, every one asked for. */
  get size(): number {
    return this.laid().rows.length;
  }

  /** The entries held, over every cell. */
  get held(): number {
    return this.laid().ids.length;
  }

  /** The place of a cell among the cells held, which run from 0 to {@link size}, or -1. */
  at(cx: number, cy: number): number {
    const { cols, colStart, rows } = this.laid();
    const c = firstFrom(cols, 0, cols.length, cx);
    if (cols[c] !== cx) return -1;
    const r = firstFrom(rows, colStart[c]!, colStart[c + 1]!, cy);
    return r < colStart[c + 1]! && rows[r] === cy ? r : -1;
  }

  /**
   * Each cell of the range that holds an entry, in `(cx, cy)` order, as the part of `ids` its entries are.
   * `pay`, when given, is told what the unpriced fallback of `GridIndex` reads before any cell is visited:
   * the columns held, then the rows held in each column of the range.
   */
  each(
    x0: number,
    x1: number,
    y0: number,
    y1: number,
    visit: (ids: Int32Array, from: number, to: number) => void,
    pay?: (reads: number) => void,
  ): void {
    if (this.asked && this.misses(x0, x1, y0, y1)) {
      this.missed = true;
      this.asked = undefined;
      this.cells = undefined;
    }
    const { cols, colStart, rows, start, ids } = this.laid();
    const first = firstFrom(cols, 0, cols.length, x0);
    if (pay) {
      pay(cols.length);
      for (let c = first; c < cols.length && cols[c]! <= x1; c++) pay(colStart[c + 1]! - colStart[c]!);
    }
    for (let c = first; c < cols.length && cols[c]! <= x1; c++) {
      const end = colStart[c + 1]!;
      for (let r = firstFrom(rows, colStart[c]!, end, y0); r < end && rows[r]! <= y1; r++)
        if (start[r + 1]! > start[r]!) visit(ids, start[r]!, start[r + 1]!);
    }
  }

  /** Whether the range holds a cell that was not asked for. */
  private misses(x0: number, x1: number, y0: number, y1: number): boolean {
    if (x1 < x0 || y1 < y0) return false;
    if (x0 === x1 && y0 === y1) return this.at(x0, y0) < 0;
    const { cols, colStart, rows } = this.laid();
    let held = 0;
    for (let c = firstFrom(cols, 0, cols.length, x0); c < cols.length && cols[c]! <= x1; c++) {
      const end = colStart[c + 1]!;
      held += firstFrom(rows, colStart[c]!, end, y1 + 1) - firstFrom(rows, colStart[c]!, end, y0);
    }
    return (x1 - x0 + 1) * (y1 - y0 + 1) > held;
  }

  private laid(): typeof NO_CELLS {
    this.cells ??= this.lay();
    return this.cells;
  }

  private lay(): typeof NO_CELLS {
    const { spans } = this;
    const n = spans.length / 4;
    if (n === 0 && !this.asked) return NO_CELLS;
    const { cols, colStart, rows } = this.asked ? askedCells(this.asked) : filledCells(spans);
    // Every entry twice over its cells, in insertion order: counted, then put in place. `start` is kept one
    // ahead while the entries are put in, and ends up where each cell's entries start.
    const start = new Int32Array(rows.length + 2);
    const walk = (put: (r: number, i: number) => void): void => {
      for (let i = 0; i < n; i++) {
        const x1 = spans[4 * i + 1]!;
        const y0 = spans[4 * i + 2]!;
        const y1 = spans[4 * i + 3]!;
        for (let c = firstFrom(cols, 0, cols.length, spans[4 * i]!); c < cols.length && cols[c]! <= x1; c++) {
          const end = colStart[c + 1]!;
          for (let r = firstFrom(rows, colStart[c]!, end, y0); r < end && rows[r]! <= y1; r++) put(r, i);
        }
      }
    };
    walk((r) => {
      start[r + 2]!++;
    });
    for (let r = 2; r < start.length; r++) start[r]! += start[r - 1]!;
    const ids = new Int32Array(start[rows.length + 1]!);
    walk((r, i) => {
      ids[start[r + 1]!++] = i;
    });
    return { cols, colStart, rows, start, ids };
  }
}

type Layout = Pick<typeof NO_CELLS, "cols" | "colStart" | "rows">;

/** The cells asked for, each once. */
function askedCells(asked: ReadonlyMap<number, number[]>): Layout {
  const cols = Float64Array.from(asked.keys()).sort();
  const colStart = new Int32Array(cols.length + 1);
  const columns: Float64Array[] = [];
  let size = 0;
  cols.forEach((cx, c) => {
    const rows = Float64Array.from(asked.get(cx)!).sort();
    let k = 0;
    for (const cy of rows) if (k === 0 || rows[k - 1] !== cy) rows[k++] = cy;
    columns.push(rows.subarray(0, k));
    size += k;
    colStart[c + 1] = size;
  });
  const rows = new Float64Array(size);
  columns.forEach((column, c) => {
    rows.set(column, colStart[c]!);
  });
  return { cols, colStart, rows };
}

/** Every cell of the ranges in `spans`, each once. */
function filledCells(spans: readonly number[]): Layout {
  const order = Int32Array.from({ length: spans.length / 4 }, (_, i) => 4 * i);
  // The columns are the union of the ranges' own, which are runs: met by their starts, in order.
  const runs = (starts: Int32Array, lo: number, n: number, at: number, take: (from: number, to: number) => void) => {
    let next = Number.NEGATIVE_INFINITY;
    for (let k = lo; k < n; k++) {
      const from = Math.max(spans[starts[k]! + at]!, next);
      const to = spans[starts[k]! + at + 1]!;
      if (to < from) continue;
      take(from, to);
      next = to + 1;
    }
  };
  const by = (at: number) => (a: number, b: number) => spans[a + at]! - spans[b + at]!;
  order.sort(by(0));
  let size = 0;
  runs(order, 0, order.length, 0, (from, to) => {
    size += to - from + 1;
  });
  const cols = new Float64Array(size);
  size = 0;
  runs(order, 0, order.length, 0, (from, to) => {
    for (let cx = from; cx <= to; cx++) cols[size++] = cx;
  });
  // Each column's ranges, by their first row, then their rows as the columns were found.
  order.sort(by(2));
  const listStart = new Int32Array(cols.length + 2);
  const columnsOf = (i: number, put: (c: number) => void): void => {
    const c0 = firstFrom(cols, 0, cols.length, spans[i]!);
    for (let c = c0 + spans[i + 1]! - spans[i]!; c >= c0; c--) put(c);
  };
  for (const i of order)
    columnsOf(i, (c) => {
      listStart[c + 2]!++;
    });
  for (let c = 2; c < listStart.length; c++) listStart[c]! += listStart[c - 1]!;
  const lists = new Int32Array(listStart[cols.length + 1]!);
  for (const i of order)
    columnsOf(i, (c) => {
      lists[listStart[c + 1]!++] = i;
    });
  const colStart = new Int32Array(cols.length + 1);
  size = 0;
  const eachRun = (take: (from: number, to: number) => void): void => {
    for (let c = 0; c < cols.length; c++) {
      runs(lists, listStart[c]!, listStart[c + 1]!, 2, take);
      colStart[c + 1] = size;
    }
  };
  eachRun((from, to) => {
    size += to - from + 1;
  });
  const rows = new Float64Array(size);
  size = 0;
  eachRun((from, to) => {
    for (let cy = from; cy <= to; cy++) rows[size++] = cy;
  });
  return { cols, colStart, rows };
}
