/**
 * Boxes filed in a tree of boxes, for plans with very many of one thing (card RM9.570): the things of each box of
 * the tree are put in order across its longer side and divided in two halves by count, the first half of them and
 * the rest (not at the middle of the side), until a box holds few. `plan-index.ts` files by a square grid over
 * everything, which reads a whole row when the things stand in one (thousands of doors along a wall, the corners of
 * one long outline); a tree divides where the things are. What is found is what a plain scan finds, in its order.
 *
 * Nothing here is counted against an allowance. Filing `n` things reads each about log2(n) times, and a question
 * reads the boxes it overlaps and the things in them; `BoxTree` files again at every doubling, twice `n` in all.
 * Its readers are bounded by what they file: the points of one polygon's rings (`holesApart`, itself not counted,
 * before and after the card), a storey's openings and trim pieces (`openings.ts`) and a storey's floors
 * (`floorOverlaps`), each of which the core's limits on elements and points bound. What they then do with what
 * is found (`ringReader`, `overlapArea`) is as uncounted as it was. Only `edge-points.ts` counts its reads, against
 * `MAX_CAP_SPLIT_WORK`, because a question there can read every vertex.
 */

/** `x0 y0 x1 y1`, as `Rect` in `slab.ts`. */
export type Box = readonly [number, number, number, number];

/** A box of the tree with this many things or fewer is not divided again. */
const LEAF = 8;
/** Fewer things than this are read one by one. */
const SMALL = 24;

/** Box `k` of the tree holds the things `order[from[k] … to[k])`; its two halves are `kids[k]` and the next, 0 for none. */
export interface Filed {
  order: number[];
  from: number[];
  to: number[];
  kids: number[];
  x0: number[];
  y0: number[];
  x1: number[];
  y1: number[];
}

/**
 * Things `0 … n - 1` filed by their boxes. A half always comes after the box it halves. With `turns` a box is
 * divided across the side its parent was not, where it has any length that way, and not across its longer one: no
 * straight line then passes through more than about √n of the boxes, however long and thin the whole is.
 */
export function fileBoxes(n: number, box: (i: number) => Box, turns = false): Filed {
  const order = Array.from({ length: n }, (_, i) => i);
  const f: Filed = { order, from: [0], to: [n], kids: [], x0: [], y0: [], x1: [], y1: [] };
  /** The side each box was made by dividing across: 0 for x, 1 for y. */
  const across = [1];
  for (let k = 0; k < f.from.length; k++) {
    const [lo, hi] = [f.from[k] as number, f.to[k] as number];
    let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
    for (let j = lo; j < hi; j++) {
      const b = box(order[j] as number);
      x0 = Math.min(x0, b[0]);
      y0 = Math.min(y0, b[1]);
      x1 = Math.max(x1, b[2]);
      y1 = Math.max(y1, b[3]);
    }
    f.x0[k] = x0;
    f.y0[k] = y0;
    f.x1[k] = x1;
    f.y1[k] = y1;
    f.kids[k] = 0;
    if (hi - lo <= LEAF) continue;
    const longer = x1 - x0 >= y1 - y0 ? 0 : 1;
    const turn = 1 - (across[k] as number);
    const axis = turns && (turn === 0 ? x1 > x0 : y1 > y0) ? turn : longer;
    const mid = (i: number): number => {
      const b = box(i);
      return (b[axis] as number) + (b[axis + 2] as number);
    };
    const part = order.slice(lo, hi).sort((i, j) => mid(i) - mid(j) || i - j);
    for (let j = lo; j < hi; j++) order[j] = part[j - lo] as number;
    const half = (lo + hi) >> 1;
    f.kids[k] = f.from.length;
    f.from.push(lo, half);
    across.push(axis, axis);
    f.to.push(half, hi);
  }
  return f;
}

/** Whether two boxes share more than an edge. */
const overlap = (a: Box, b: Box): boolean => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];

/**
 * Things with a box, one added after another, and which of them overlap a box, in the order they came: `BoxIndex` of
 * `plan-index.ts` without an allowance, for a reader that refuses nothing. They are filed again whenever as many have
 * come since the last time as there were then; the newer ones are read one by one.
 */
export class BoxTree<T extends { box: Box }> {
  private readonly items: T[] = [];
  private filed = 0;
  private tree: Filed | undefined;

  add(item: T): void {
    this.items.push(item);
  }

  near(box: Box): T[] {
    const { items } = this;
    if (items.length - this.filed >= Math.max(SMALL, this.filed)) {
      this.tree = fileBoxes(items.length, (i) => (items[i] as T).box);
      this.filed = items.length;
    }
    const found: number[] = [];
    const t = this.tree;
    if (t) {
      const stack = [0];
      while (stack.length > 0) {
        const k = stack.pop() as number;
        if (!overlap([t.x0[k] as number, t.y0[k] as number, t.x1[k] as number, t.y1[k] as number], box)) continue;
        const kid = t.kids[k] as number;
        if (kid > 0) stack.push(kid, kid + 1);
        else
          for (let j = t.from[k] as number; j < (t.to[k] as number); j++) {
            const i = t.order[j] as number;
            if (overlap((items[i] as T).box, box)) found.push(i);
          }
      }
      found.sort((a, b) => a - b);
    }
    for (let i = this.filed; i < items.length; i++) if (overlap((items[i] as T).box, box)) found.push(i);
    return found.map((i) => items[i] as T);
  }
}
