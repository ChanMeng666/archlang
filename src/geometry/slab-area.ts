/**
 * Exact areas and boundary intervals of straight-edged regions, by vertical slabs (the clear-height
 * fact, `src/analyze/headroom.ts`, card RM9.73).
 *
 * A region is given by directed edges, each tagged with the group it bounds: group 0 is the
 * subject, every other group a cutter. A point is COVERED when the subject's winding number there is
 * not zero and every cutter's is zero, so cutters that overlap are taken as their union, a ring with
 * a hole (a wall ring's two loops) subtracts only its solid, and a subject clipped by
 * Sutherland–Hodgman with zero-width bridges along the clip line measures true (the bridge's two
 * passes cancel).
 *
 * {@link slabAreas} cuts the plane at every vertex `x`, every crossing of two edges and every extra
 * break the caller gives (a clear-height threshold), so inside a slab no two edges cross and the
 * covered part is a stack of trapezoids, summed in closed form: no sampling, no tolerance, no
 * bounding box in a figure. {@link sideCover} reads the covered intervals of one vertical line from
 * just left or just right of it, so an edge lying ON the line belongs to neither side.
 *
 * Pure, synchronous and deterministic, and it charges nothing: its caller charges the step meter
 * before each call, by the counts {@link pairReads} and {@link slabReads} give.
 */

import type { Point } from "../ast.js";

/** One directed straight edge `a → b`, tagged with the group `g` it bounds (0: the subject). */
export interface SlabEdge {
  ax: number;
  ay: number;
  bx: number;
  by: number;
  g: number;
}

/**
 * `ring` clipped to the box `x0..x1` × `y0..y1` (Sutherland–Hodgman), for any simple ring, convex
 * or not. A cut point takes the box's coordinate exactly, so two pieces cut on one line share it.
 */
export function clipToBox(ring: readonly Point[], x0: number, y0: number, x1: number, y1: number): Point[] {
  let out: Point[] = [...ring];
  for (const [axis, v, keepAbove] of [
    ["x", x0, true],
    ["x", x1, false],
    ["y", y0, true],
    ["y", y1, false],
  ] as const) {
    const inp = out;
    out = [];
    const o = axis === "x" ? "y" : "x";
    const inside = (p: Point) => (keepAbove ? p[axis] >= v : p[axis] <= v);
    for (let i = 0; i < inp.length; i++) {
      const p = inp[i]!;
      const q = inp[(i + 1) % inp.length]!;
      if (inside(p)) out.push(p);
      if (inside(p) !== inside(q)) {
        const c = p[o] + ((q[o] - p[o]) * (v - p[axis])) / (q[axis] - p[axis]);
        out.push(axis === "x" ? { x: v, y: c } : { x: c, y: v });
      }
    }
  }
  return out;
}

/** Twice the signed area of a ring (shoelace). */
export function ringArea2(ring: readonly Point[]): number {
  let s = 0;
  for (let i = 0; i < ring.length; i++) {
    const p = ring[i]!;
    const q = ring[(i + 1) % ring.length]!;
    s += p.x * q.y - q.x * p.y;
  }
  return s;
}

/**
 * The edges of a subject (group 0) and its cutters (group `i + 1` is `cutters[i]`, one or more
 * rings); `swap` exchanges x and y, for slabs along y.
 */
export function edgesOf(
  subject: readonly Point[],
  cutters: readonly (readonly (readonly Point[])[])[],
  swap: boolean,
): SlabEdge[] {
  const out: SlabEdge[] = [];
  const push = (ring: readonly Point[], g: number) => {
    for (let i = 0; i < ring.length; i++) {
      const p = ring[i]!;
      const q = ring[(i + 1) % ring.length]!;
      if (p.x === q.x && p.y === q.y) continue;
      out.push(swap ? { ax: p.y, ay: p.x, bx: q.y, by: q.x, g } : { ax: p.x, ay: p.y, bx: q.x, by: q.y, g });
    }
  };
  push(subject, 0);
  for (const [i, rings] of cutters.entries()) for (const r of rings) push(r, i + 1);
  return out;
}

/** The reads {@link slabBreaks} makes over `e` edges: every pair once. */
export const pairReads = (e: number): number => e + (e * (e - 1)) / 2;

/** The reads {@link slabAreas} makes over `breaks` cuts and `e` edges (each slab scans and sorts its edges). */
export const slabReads = (breaks: number, e: number): number => 2 * breaks * e;

/** The height of `e` at `x` (an endpoint exactly when `x` is its coordinate). */
function yAt(e: SlabEdge, x: number): number {
  if (x === e.ax) return e.ay;
  if (x === e.bx) return e.by;
  return e.ay + ((e.by - e.ay) * (x - e.ax)) / (e.bx - e.ax);
}

/**
 * The slab cuts strictly inside `lo..hi`, with `lo` and `hi`: every vertex `x`, every proper crossing
 * of two edges and every one of `extra`, sorted and distinct.
 */
export function slabBreaks(edges: readonly SlabEdge[], lo: number, hi: number, extra: readonly number[]): number[] {
  const xs = [lo, hi, ...extra];
  for (const e of edges) xs.push(e.ax, e.bx);
  for (let i = 0; i < edges.length; i++) {
    const p = edges[i]!;
    const rx = p.bx - p.ax;
    const ry = p.by - p.ay;
    for (let j = i + 1; j < edges.length; j++) {
      const q = edges[j]!;
      const sx = q.bx - q.ax;
      const sy = q.by - q.ay;
      const d = rx * sy - ry * sx;
      if (d === 0) continue;
      const wx = q.ax - p.ax;
      const wy = q.ay - p.ay;
      const t = (wx * sy - wy * sx) / d;
      const u = (wx * ry - wy * rx) / d;
      if (t > 0 && t < 1 && u > 0 && u < 1) xs.push(p.ax + t * rx);
    }
  }
  const inRange = xs.filter((x) => x >= lo && x <= hi).sort((a, b) => a - b);
  return inRange.filter((x, i) => i === 0 || x !== inRange[i - 1]);
}

/** Whether the windings `w` cover a point: the subject's is not zero and no cutter's is. */
const covered = (w: readonly number[], cut: number): boolean => w[0] !== 0 && cut === 0;

/**
 * The covered area of every slab of `xs`, added to `out[band(mid)]` (`mid`: the slab's middle `x`).
 * `groups` is the number of groups the edges carry.
 */
export function slabAreas(
  edges: readonly SlabEdge[],
  groups: number,
  xs: readonly number[],
  band: (mid: number) => number,
  out: number[],
): void {
  for (let s = 0; s + 1 < xs.length; s++) {
    const xa = xs[s]!;
    const xb = xs[s + 1]!;
    const live: { ya: number; yb: number; e: SlabEdge }[] = [];
    for (const e of edges) {
      if (Math.min(e.ax, e.bx) <= xa && Math.max(e.ax, e.bx) >= xb) live.push({ ya: yAt(e, xa), yb: yAt(e, xb), e });
    }
    live.sort((p, q) => p.ya + p.yb - (q.ya + q.yb));
    const w = new Array<number>(groups).fill(0);
    let cut = 0;
    let area = 0;
    for (let i = 0; i + 1 < live.length; i++) {
      cut += step(w, live[i]!.e);
      if (covered(w, cut)) area += live[i + 1]!.ya - live[i]!.ya + (live[i + 1]!.yb - live[i]!.yb);
    }
    if (area !== 0) out[band((xa + xb) / 2)]! += ((xb - xa) * area) / 2;
  }
}

/** Cross edge `e` upward: its group's winding moves by its direction; returns the change in how many cutters cover. */
function step(w: number[], e: SlabEdge): number {
  const before = w[e.g]!;
  w[e.g] = before + (e.bx > e.ax ? 1 : -1);
  if (e.g === 0) return 0;
  return (w[e.g] !== 0 ? 1 : 0) - (before !== 0 ? 1 : 0);
}

/**
 * The covered intervals `[y0, y1]` of the vertical line `x = c` as seen from just left (`side` −1)
 * or just right (+1) of it, ascending and merged. An edge on the line itself is on neither side.
 */
export function sideCover(edges: readonly SlabEdge[], groups: number, c: number, side: -1 | 1): [number, number][] {
  const live: { y: number; e: SlabEdge }[] = [];
  for (const e of edges) {
    const lo = Math.min(e.ax, e.bx);
    const hi = Math.max(e.ax, e.bx);
    if (side < 0 ? lo < c && hi >= c : lo <= c && hi > c) live.push({ y: yAt(e, c), e });
  }
  live.sort((p, q) => p.y - q.y);
  const w = new Array<number>(groups).fill(0);
  let cut = 0;
  const out: [number, number][] = [];
  for (let i = 0; i + 1 < live.length; i++) {
    cut += step(w, live[i]!.e);
    const a = live[i]!.y;
    const b = live[i + 1]!.y;
    if (b > a && covered(w, cut)) {
      const last = out[out.length - 1];
      if (last && last[1] === a) last[1] = b;
      else out.push([a, b]);
    }
  }
  return out;
}

/** The intersection of two ascending lists of disjoint intervals. */
export function meetIntervals(a: readonly [number, number][], b: readonly [number, number][]): [number, number][] {
  const out: [number, number][] = [];
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    const lo = Math.max(a[i]![0], b[j]![0]);
    const hi = Math.min(a[i]![1], b[j]![1]);
    if (hi > lo) out.push([lo, hi]);
    if (a[i]![1] < b[j]![1]) i++;
    else j++;
  }
  return out;
}
