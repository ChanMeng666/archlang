/**
 * Boundary intervals of straight-edged regions, shared by stair and lift checks and slab areas.
 * Group zero is the subject. Other groups cut their union out of it, by winding number.
 * The caller pays before each sweep. Keep clipping and area measurement off the default describe path.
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
export function yAt(e: SlabEdge, x: number): number {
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
export const covered = (w: readonly number[], cut: number): boolean => w[0] !== 0 && cut === 0;

/** Cross edge `e` upward: its group's winding moves by its direction; returns the change in how many cutters cover. */
export function step(w: number[], e: SlabEdge): number {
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
