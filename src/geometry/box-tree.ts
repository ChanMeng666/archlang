/**
 * A packed tree of boxes, for small queries over long thin boxes that stand close together, such as the
 * walls of a storey asked what touches a wall end. A uniform grid (`./grid-index.ts`) sets one cell for
 * every box, so thousands of long walls a few millimetres apart fill its cells and each query reads
 * hundreds of them. Here the boxes are sorted into strips by x and by y within each, and grouped
 * {@link FAN} at a time, level upon level, so a query goes only into the groups it overlaps.
 *
 * Work is counted, never timed, in the reads `RING_READS_PER_STEP` is calibrated to, and paid before it is
 * done: the two sorts, one read a box grouped, and {@link FAN} for each group looked into. The order of what a query
 * yields depends on the boxes alone.
 */

import { boxesMeet, type GridBox } from "./grid-index.js";

/** Boxes, or groups of them, in one group. */
const FAN = 8;

/** Calls back with the index of each box that meets `q`, until `hit` answers true; answers whether one did. */
export type BoxTree = (q: GridBox, hit: (index: number) => boolean) => boolean;

export function costedBoxTree(boxes: readonly GridBox[], pay: (reads: number) => void): BoxTree {
  const n = boxes.length;
  if (n === 0) return () => false;
  pay(2 * n * (1 + Math.ceil(Math.log2(n))));
  const x = (i: number): number => boxes[i]!.minX + boxes[i]!.maxX;
  const y = (i: number): number => boxes[i]!.minY + boxes[i]!.maxY;
  const byX = boxes.map((_, i) => i).sort((a, b) => x(a) - x(b) || a - b);
  const strip = FAN * Math.ceil(Math.sqrt(n / FAN));
  const order: number[] = [];
  for (let i = 0; i < n; i += strip) {
    for (const k of byX.slice(i, i + strip).sort((a, b) => y(a) - y(b) || a - b)) order.push(k);
  }

  // `levels[0]` holds the boxes in order; each entry of a level above bounds FAN entries of the one below.
  const levels: GridBox[][] = [order.map((i) => boxes[i]!)];
  while (levels[levels.length - 1]!.length > FAN) {
    const under = levels[levels.length - 1]!;
    pay(under.length);
    const over: GridBox[] = [];
    for (let i = 0; i < under.length; i += FAN) {
      const g = { ...under[i]! };
      for (const b of under.slice(i + 1, i + FAN)) {
        g.minX = Math.min(g.minX, b.minX);
        g.minY = Math.min(g.minY, b.minY);
        g.maxX = Math.max(g.maxX, b.maxX);
        g.maxY = Math.max(g.maxY, b.maxY);
      }
      over.push(g);
    }
    levels.push(over);
  }

  const into = (level: number, from: number, q: GridBox, hit: (index: number) => boolean): boolean => {
    pay(FAN);
    const at = levels[level]!;
    for (let i = from; i < Math.min(from + FAN, at.length); i++) {
      if (!boxesMeet(at[i]!, q)) continue;
      if (level === 0 ? hit(order[i]!) : into(level - 1, i * FAN, q, hit)) return true;
    }
    return false;
  };
  return (q, hit) => into(levels.length - 1, 0, q, hit);
}
