/**
 * What a cut asks of many points at once (`cutUnder` in `slab.ts`), without reading every point for every point:
 * which side of a ring one is on, and which points lie near one or near an edge. Each gives the very answer the
 * plain scan gives, the order of the points included; only the points and edges that cannot matter are passed over.
 */
import type { Pt } from "../scene3d/types.js";
import { passes, where } from "./ring-side.js";

/** A ring with fewer edges than this is read whole. */
const SMALL_RING = 24;

/**
 * {@link where} for one ring, asked often. A point's side depends only on the edges whose heights (y) reach the
 * point's own, so the edges are filed by bands of y, about as many bands as the square root of their number.
 */
export function ringReader(ring: readonly Pt[]): (p: Pt) => boolean | null {
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [x, y] of ring) {
    x0 = Math.min(x0, x);
    y0 = Math.min(y0, y);
    x1 = Math.max(x1, x);
    y1 = Math.max(y1, y);
  }
  const outside = (p: Pt): boolean => !(p[0] >= x0 && p[0] <= x1 && p[1] >= y0 && p[1] <= y1);
  if (ring.length < SMALL_RING || !(y1 > y0)) return (p) => (outside(p) ? false : where(p, ring));
  const n = Math.ceil(Math.sqrt(ring.length));
  // Never falls as y grows, so an edge that reaches a height is filed in that height's band.
  const bandOf = (y: number): number => Math.min(n - 1, Math.floor(((y - y0) / (y1 - y0)) * n));
  const bands: Array<Array<readonly [Pt, Pt]>> = Array.from({ length: n }, () => []);
  ring.forEach((a, i) => {
    const b = ring[(i + ring.length - 1) % ring.length] as Pt;
    for (let k = bandOf(Math.min(a[1], b[1])); k <= bandOf(Math.max(a[1], b[1])); k++) bands[k]?.push([a, b]);
  });
  return (p) => {
    if (outside(p)) return false;
    let inside = false;
    for (const [a, b] of bands[bandOf(p[1])] as Array<readonly [Pt, Pt]>) {
      const past = passes(p, a, b);
      if (past === null) return null;
      if (past) inside = !inside;
    }
    return inside;
  };
}

/** Points in the order they came, none within `reach` of one before it once {@link snap} adds them. */
export class SnapPoints {
  private readonly cells = new Map<string, number[]>();
  private byX: number[] | undefined;
  private byY: number[] | undefined;

  constructor(
    private readonly points: Pt[],
    private readonly reach: number,
  ) {
    for (let i = 0; i < points.length; i++) this.file(i);
  }

  private file(i: number): void {
    const [x, y] = this.points[i] as Pt;
    const k = `${this.cell(x)},${this.cell(y)}`;
    const at = this.cells.get(k);
    if (at) at.push(i);
    else this.cells.set(k, [i]);
  }

  private cell(v: number): number {
    return Math.floor(v / (2 * this.reach));
  }

  /** The first point within `reach` of `p` along both axes, else `p` itself, now one of them. */
  snap(p: Pt): Pt {
    let first = Infinity;
    for (let i = this.cell(p[0] - this.reach); i <= this.cell(p[0] + this.reach); i++)
      for (let j = this.cell(p[1] - this.reach); j <= this.cell(p[1] + this.reach); j++)
        for (const k of this.cells.get(`${i},${j}`) ?? []) {
          const q = this.points[k] as Pt;
          if (k < first && Math.abs(q[0] - p[0]) <= this.reach && Math.abs(q[1] - p[1]) <= this.reach) first = k;
        }
    if (first < Infinity) return this.points[first] as Pt;
    this.points.push(p);
    this.file(this.points.length - 1);
    this.byX = this.byY = undefined;
    return p;
  }

  /** The points in the box of `a` and `b` grown by `off`, in the order they came. */
  near(a: Pt, b: Pt, off: number): Pt[] {
    this.byX ??= this.sorted(0);
    this.byY ??= this.sorted(1);
    const [xs, ys] = [
      this.within(this.byX, 0, Math.min(a[0], b[0]) - off, Math.max(a[0], b[0]) + off),
      this.within(this.byY, 1, Math.min(a[1], b[1]) - off, Math.max(a[1], b[1]) + off),
    ];
    const [by, axis] = xs[1] - xs[0] < ys[1] - ys[0] ? ([this.byX, 1] as const) : ([this.byY, 0] as const);
    const [from, to] = axis === 1 ? xs : ys;
    const [low, high] = [Math.min(a[axis], b[axis]) - off, Math.max(a[axis], b[axis]) + off];
    return by
      .slice(from, to)
      .filter((k) => {
        const v = (this.points[k] as Pt)[axis];
        return v >= low && v <= high;
      })
      .sort((i, j) => i - j)
      .map((k) => this.points[k] as Pt);
  }

  private sorted(axis: 0 | 1): number[] {
    const at = (k: number): number => (this.points[k] as Pt)[axis];
    return this.points.map((_, k) => k).sort((i, j) => at(i) - at(j));
  }

  /** Where in `by` the values from `low` to `high` start and end. */
  private within(by: readonly number[], axis: 0 | 1, low: number, high: number): [number, number] {
    const first = (past: (v: number) => boolean): number => {
      let [i, j] = [0, by.length];
      while (i < j) {
        const m = (i + j) >> 1;
        if (past((this.points[by[m] as number] as Pt)[axis])) j = m;
        else i = m + 1;
      }
      return i;
    };
    return [first((v) => v >= low), first((v) => v > high)];
  }
}

/** `x0 y0 x1 y1`, as `Rect` in `slab.ts`. */
type Box = readonly [number, number, number, number];
/** Whether two boxes share more than an edge. */
const overlap = (a: Box, b: Box): boolean => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];

/** Whether `n` more reads are allowed; asked before they are made. */
type Pay = (n: number) => boolean;

/** A grid of `n` by `n` cells over `room`: the cells a box touches, how many they are, and each in turn. */
function gridOver(
  room: Box,
  n: number,
): { count: (b: Box) => number; each: (b: Box, visit: (k: number) => void) => void } {
  // Never falls as v grows, so two boxes that overlap share a cell.
  const cell = (v: number, axis: 0 | 1): number => {
    const [lo, hi] = [room[axis], room[axis + 2] as number];
    return hi > lo ? Math.max(0, Math.min(n - 1, Math.floor(((v - lo) / (hi - lo)) * n))) : 0;
  };
  return {
    count: (b) => (cell(b[2], 0) - cell(b[0], 0) + 1) * (cell(b[3], 1) - cell(b[1], 1) + 1),
    each: (b, visit) => {
      const [i0, i1, j1] = [cell(b[0], 0), cell(b[2], 0), cell(b[3], 1)];
      for (let j = cell(b[1], 1); j <= j1; j++) for (let i = i0; i <= i1; i++) visit(j * n + i);
    },
  };
}

/**
 * Which of `rects` overlap a box, in the order they came, asked often from within `room`. They are filed by the cells
 * of a grid over `room`, about as many cells as rectangles, so an answer reads only what lies near the box. All that is
 * read is paid for first; the answer is `undefined` once `pay` refuses.
 */
export function rectReader<T extends Box>(rects: readonly T[], room: Box, pay: Pay): (box: Box) => T[] | undefined {
  if (!pay(rects.length)) return () => undefined;
  const here = rects.filter((r) => overlap(r, room));
  if (here.length < SMALL_RING) return (box) => (pay(here.length) ? here.filter((r) => overlap(r, box)) : undefined);
  const n = Math.ceil(Math.sqrt(here.length));
  const grid = gridOver(room, n);
  const cells: number[][] = Array.from({ length: n * n }, () => []);
  for (const [k, r] of here.entries()) {
    if (!pay(grid.count(r))) return () => undefined;
    grid.each(r, (at) => cells[at]?.push(k));
  }
  return (box) => {
    let paid = pay(grid.count(box));
    const found = new Set<number>();
    if (paid)
      grid.each(box, (at) => {
        const cell = cells[at] as number[];
        paid &&= pay(cell.length);
        if (paid) for (const k of cell) if (overlap(here[k] as T, box)) found.add(k);
      });
    return paid ? [...found].sort((a, b) => a - b).map((k) => here[k] as T) : undefined;
  };
}

/** What putting one found thing in its order costs, against reading a box. Measured. */
const FOUND_WORK = 8;

/** What would be filed in more cells than this is kept apart and read for every box. */
const WIDE_CELLS = 64;

/**
 * Things with a box, one added after another, and which of them overlap a box, in the order they came. They are filed
 * again, by a grid over them all, whenever as many have come since the last time as there were then; the newer ones are
 * read one by one.
 */
export class BoxIndex<T extends { box: Box }> {
  private readonly items: T[] = [];
  private filed = 0;
  private wide: number[] = [];
  private cells: number[][] = [];
  private grid = gridOver([0, 0, 0, 0], 1);

  constructor(private readonly pay: Pay) {}

  add(item: T): void {
    this.items.push(item);
  }

  /** Files everything there is, `false` when it cannot be paid for. */
  private file(): boolean {
    const { items, pay } = this;
    if (!pay(items.length)) return false;
    let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
    for (const { box } of items) {
      x0 = Math.min(x0, box[0]);
      y0 = Math.min(y0, box[1]);
      x1 = Math.max(x1, box[2]);
      y1 = Math.max(y1, box[3]);
    }
    const n = Math.ceil(Math.sqrt(items.length));
    this.grid = gridOver([x0, y0, x1, y1], n);
    this.cells = Array.from({ length: n * n }, () => []);
    this.wide = [];
    for (const [k, { box }] of items.entries()) {
      const count = this.grid.count(box);
      if (count > WIDE_CELLS) this.wide.push(k);
      else if (!pay(count)) return false;
      else this.grid.each(box, (at) => this.cells[at]?.push(k));
    }
    this.filed = items.length;
    return true;
  }

  /** What overlaps `box`, `undefined` when it cannot be paid for. */
  near(box: Box): T[] | undefined {
    const { items, pay } = this;
    if (items.length - this.filed >= Math.max(SMALL_RING, this.filed) && !this.file()) return undefined;
    let paid = pay(this.wide.length + items.length - this.filed);
    if (!paid) return undefined;
    const found = new Set<number>();
    const read = (k: number): void => {
      if (overlap((items[k] as T).box, box)) found.add(k);
    };
    this.wide.forEach(read);
    for (let k = this.filed; k < items.length; k++) read(k);
    if (this.filed > 0) {
      paid = pay(this.grid.count(box));
      if (paid)
        this.grid.each(box, (at) => {
          const cell = this.cells[at] as number[];
          paid &&= pay(cell.length);
          if (paid) cell.forEach(read);
        });
    }
    if (!paid || !pay(FOUND_WORK * found.size)) return undefined;
    return [...found].sort((a, b) => a - b).map((k) => items[k] as T);
  }
}
