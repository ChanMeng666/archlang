/**
 * What a cut asks of many points at once (`cutUnder` in `slab.ts`), without reading every point for every point:
 * which side of a ring one is on, and which points lie near one or near an edge. Each gives the very answer the
 * plain scan gives, the order of the points included; only the points and edges that cannot matter are passed over.
 */
import type { Pt } from "../scene3d/types.js";
import { passes, where } from "./extrude.js";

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

/**
 * Which of `rects` overlap a box, in the order they came, asked often from within `room`. They are filed by the cells
 * of a grid over `room`, about as many cells as rectangles, so an answer reads only what lies near the box.
 */
export function rectReader<T extends Box>(rects: readonly T[], room: Box): (box: Box) => T[] {
  const here = rects.filter((r) => overlap(r, room));
  if (here.length < SMALL_RING) return (box) => here.filter((r) => overlap(r, box));
  const n = Math.ceil(Math.sqrt(here.length));
  // Never falls as v grows, so two boxes that overlap share a cell.
  const cell = (v: number, axis: 0 | 1): number => {
    const [lo, hi] = [room[axis], room[axis + 2] as number];
    return Math.max(0, Math.min(n - 1, Math.floor(((v - lo) / (hi - lo)) * n)));
  };
  const cells: number[][] = Array.from({ length: n * n }, () => []);
  const over = (b: Box, visit: (at: number[]) => void): void => {
    const [i0, i1] = [cell(b[0], 0), cell(b[2], 0)];
    for (let j = cell(b[1], 1); j <= cell(b[3], 1); j++)
      for (let i = i0; i <= i1; i++) visit(cells[j * n + i] as number[]);
  };
  here.forEach((r, k) => {
    over(r, (at) => {
      at.push(k);
    });
  });
  return (box) => {
    const found = new Set<number>();
    over(box, (at) => {
      for (const k of at) if (overlap(here[k] as T, box)) found.add(k);
    });
    return [...found].sort((a, b) => a - b).map((k) => here[k] as T);
  };
}
