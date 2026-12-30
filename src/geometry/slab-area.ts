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
import { covered, type SlabEdge, step, yAt } from "./slab-intervals.js";

export { edgesOf, pairReads, sideCover, type SlabEdge, slabBreaks, slabReads } from "./slab-intervals.js";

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
