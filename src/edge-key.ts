/**
 * When two edges are one line (card RM9.595).
 *
 * A room holds a corner and a size, so its far edge is a sum, and `x - w + w` is not always `x` in
 * doubles: a room placed `left-of` another can miss the edge it stands against by one step of the
 * number. Nothing about the room is wrong, so nothing is stored on it and no position moves. What
 * compares two edges does so here instead: edges within {@link EDGE_NOISE_MM} are one.
 *
 * Two readings of the one rule: {@link sameEdge} for a pair, and {@link lineKey} for a set that has to be
 * sorted, linked or looked up, where every value of a line must be the same number. A key's line is
 * within the tolerance of every value it stands for, so {@link sameEdge} agrees with it.
 *
 * Step meter: {@link lineKey} charges for its sort, and only when two edges have to be brought together.
 */

import { chargeSteps } from "./expr.js";

/** Two edges no further apart than this are one line (mm): far above the noise of a sum of coordinates in
 *  `MODEL_RANGE_MM`, far below any length a plan means. */
export const EDGE_NOISE_MM = 1e-6;

/** Are two edges one line? */
export const sameEdge = (a: number, b: number): boolean => a === b || Math.abs(a - b) <= EDGE_NOISE_MM;

/** Do two spans overlap by a length, and not only by the noise of their ends? */
export const overlapsAlong = (lo0: number, hi0: number, lo1: number, hi1: number): boolean =>
  Math.min(hi0, hi1) - Math.max(lo0, lo1) > EDGE_NOISE_MM;

/** The number a value's line goes by; a value on no line is itself. */
export type LineKey = (v: number) => number;

/** The key of a set with no two edges to bring together: every value is its own. */
export const ownLine: LineKey = (v) => v;

/** Is some pair of different values within the tolerance? One pass, by cells as wide as the tolerance: two
 *  values in one cell are, and two in neighbouring cells may be. */
function anyClose(near: readonly number[], far: readonly number[]): boolean {
  const first = new Map<number, number>();
  const meets = (v: number): boolean => {
    const cell = Math.floor(v / EDGE_NOISE_MM);
    for (let c = cell - 1; c <= cell + 1; c++) {
      const u = first.get(c);
      if (u !== undefined && u !== v && sameEdge(u, v)) return true;
    }
    if (!first.has(cell)) first.set(cell, v);
    return false;
  };
  return near.some(meets) || far.some(meets);
}

/**
 * The key of a set of edges on one axis. A line goes by its least written edge (`near`: a stored
 * position), or where none is on it by its least value; `far` are the edges that are sums. Where no two
 * different values are that close, which is almost every plan, it is {@link ownLine}.
 *
 * The caller has charged at least one step per rectangle or segment whose edges it hands over, which pays
 * for the one pass that looks for such a pair. Only a set that has one is sorted, and pays for it here.
 */
export function lineKey(near: readonly number[], far: readonly number[]): LineKey {
  if (!anyClose(near, far)) return ownLine;
  const m = near.length + far.length;
  chargeSteps(Math.ceil(m * Math.log2(m)) + m);
  const all: Array<readonly [v: number, written: boolean]> = [];
  for (const v of near) all.push([v, true]);
  for (const v of far) all.push([v, false]);
  all.sort((a, b) => a[0] - b[0]);
  /** Each line that more than one value stands on: its least value, and the one it goes by. */
  const lines: Array<{ lo: number; hi: number; at: number }> = [];
  for (let i = 0; i < all.length; ) {
    const lo = all[i]![0];
    let at: number | undefined;
    let hi = lo;
    for (; i < all.length && all[i]![0] - lo <= EDGE_NOISE_MM; i++) {
      hi = all[i]![0];
      if (all[i]![1]) at ??= hi;
    }
    if (hi !== lo) lines.push({ lo, hi, at: at ?? lo });
  }
  return (v) => {
    let a = 0;
    let b = lines.length;
    while (a < b) {
      const mid = (a + b) >> 1;
      if (lines[mid]!.hi < v) a = mid + 1;
      else b = mid;
    }
    const line = lines[a];
    return line && line.lo <= v ? line.at : v;
  };
}
