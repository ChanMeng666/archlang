/**
 * Wall joinery, where the kept edges leave a loop open: the few that were misread are set right, and the
 * edges are chained again.
 *
 * The classification (`./joinery-classify.ts`) takes a boundary nearer than `SNAP_MM` for the edge it is
 * reading, and steps over it. Two straight faces that near are fused into one, so that is right. A curve
 * landing almost along a face, or a wall a hair off parallel, is not fused: a sliver is left between the
 * two, and an edge beside it can be kept or dropped wrongly. As many kept edges must arrive at a vertex as
 * leave it, so an open chain shows where: at an END, where one more arrives, and a START, where one more
 * leaves.
 *
 * Each end is led to its nearest start over the edges that were in doubt: a dropped one on the way is
 * kept, and one kept against the way is dropped. So every line is still a boundary of a wall or a cut,
 * never an invented one, and an edge read with certainty is never changed. An end no such edge leads on
 * from stays open, as it was computed.
 *
 * It cannot tell a whole second outline from a right one: a wall drawn again about 0.015 to 0.02 mm out,
 * square on, keeps both outlines, and is drawn twice.
 *
 * It runs only where a chain came back open, so a pass whose chains all close is untouched.
 */

import { chargeDraw } from "../draw-meter.js";
import { type Edge, SNAP_MM, edgeEnd, edgeLength, edgeStart } from "./band.js";
import type { KeyOf } from "./joinery.js";

/**
 * How far an edge's reading is in doubt. `STEPPED_OVER`: a boundary lay nearer than `SNAP_MM`, so the probe
 * passed it. `NEAR`: one lay within twice that, which is how far joining can move a vertex (once as its band
 * is built, again as the bands are joined), so it may have changed sides, but the probe did stop short of it.
 */
export type Doubt = typeof CERTAIN | typeof NEAR | typeof STEPPED_OVER;
export const CERTAIN = 0;
export const NEAR = 1;
export const STEPPED_OVER = 2;

/** The doubt a boundary at distance `d` from an edge's midpoint leaves. One under it is taken for the edge itself. */
export const doubtAt = (d: number): Doubt =>
  !(d > 1e-7 && d < 2 * SNAP_MM) ? CERTAIN : d < SNAP_MM ? STEPPED_OVER : NEAR;

/**
 * What a millimetre of a `NEAR` edge costs against one of a `STEPPED_OVER` edge. Of two walls drawn over
 * each other the short end caps can be `NEAR` and the long faces `STEPPED_OVER`: the faces are the misread
 * ones, however long, and keeping the caps would draw the wall twice.
 */
const NEAR_COST = 1e6;

/** How an edge is kept: as it runs (`1`), reversed (`-1`) or not at all. */
export type Way = -1 | 0 | 1;

/**
 * The most work one `joinWalls` call may spend here, in the units of `MAX_JOINERY_WORK`
 * (`src/draw-meter.ts`), which it is charged to as well. Not every caller has that meter. Each open pass takes
 * its share, the outline first: a pile of walls drawn over each other can use it up, or very many open fills
 * at once. What is still open then stays open, as it was computed.
 */
export const SETTLE_WORK = 1_000_000;

/** An edge in doubt, from a vertex to another; walked the way it runs (`1`) or against it. */
interface Link {
  i: number;
  way: -1 | 1;
  to: string;
}

/**
 * Sets `ways[i]`, how `edges[i].edge` is kept, right where that closes a loop. `budget.left` is what may
 * still be spent. Returns whether any changed. See the module header.
 */
export function settle(
  ways: Way[],
  edges: readonly { edge: Edge; doubt: Doubt }[],
  key: KeyOf,
  budget: { left: number },
): boolean {
  /** Pays for `n` units of work before they are done, or says there is not enough left. */
  const spend = (n: number): boolean => {
    if (n > budget.left) return false;
    budget.left -= n;
    chargeDraw(0, n);
    return true;
  };
  if (!spend(edges.length)) return false;
  let changed = false;

  const leaving = new Map<string, number>();
  const count = (k: string, n: number): void => {
    leaving.set(k, (leaving.get(k) ?? 0) + n);
  };
  const links = new Map<string, Link[]>();
  const link = (from: string, l: Link): void => {
    const list = links.get(from);
    if (list) list.push(l);
    else links.set(from, [l]);
  };
  edges.forEach(({ edge, doubt }, i) => {
    const way = ways[i]!;
    if (way === 0 && doubt === CERTAIN) return;
    const a = key(edgeStart(edge));
    const b = key(edgeEnd(edge));
    count(a, way);
    count(b, -way);
    if (doubt === CERTAIN) return;
    link(a, { i, way: 1, to: b });
    link(b, { i, way: -1, to: a });
  });

  /**
   * The nearest start to any of `ends`, walking out from all of them at once: the vertices of the way back
   * to its end, each with the link that led onto it. `null` when none can be reached or paid for.
   */
  const nearest = (ends: readonly string[]): { start: string; onto: Map<string, Link & { from: string }> } | null => {
    if (!spend(ends.length)) return null;
    const cost = new Map<string, number>();
    for (const k of ends) if (leaving.get(k)! < 0) cost.set(k, 0);
    const onto = new Map<string, Link & { from: string }>();
    const done = new Set<string>();
    while (cost.size > 0) {
      if (!spend(cost.size)) return null;
      let v = "";
      let least = Number.POSITIVE_INFINITY;
      for (const [k, c] of cost) {
        if (c < least) {
          v = k;
          least = c;
        }
      }
      if (leaving.get(v)! > 0) return { start: v, onto };
      cost.delete(v);
      done.add(v);
      const out = links.get(v)!;
      if (!spend(out.length)) return null;
      for (const l of out) {
        if (ways[l.i] === l.way || done.has(l.to)) continue;
        const { edge, doubt } = edges[l.i]!;
        const c = least + edgeLength(edge) * (doubt === NEAR ? NEAR_COST : 1);
        if (c < (cost.get(l.to) ?? Number.POSITIVE_INFINITY)) {
          cost.set(l.to, c);
          onto.set(l.to, { ...l, from: v });
        }
      }
    }
    return null;
  };

  // One cluster at a time: the vertices that edges in doubt join up. Faults far apart are then no dearer
  // together than each alone. Sorted, so the answer does not hang on the order the chains were walked in.
  // A key per endpoint at most. Reserve the sort by that fixed comparison depth so disjoint
  // copies of a fault cost exactly a multiple of one copy, regardless of their input order.
  if (!spend(links.size * (1 + Math.ceil(Math.log2(2 * SETTLE_WORK))))) return false;
  const met = new Set<string>();
  for (const first of [...links.keys()].sort()) {
    if (met.has(first)) continue;
    met.add(first);
    const cluster = [first];
    for (const v of cluster) {
      const adjacent = links.get(v)!;
      if (!spend(1 + adjacent.length)) return changed;
      for (const { to } of adjacent) {
        if (met.has(to)) continue;
        met.add(to);
        cluster.push(to);
      }
    }
    if (!spend(cluster.length)) return changed;
    const ends = cluster.filter((k) => leaving.get(k)! < 0);
    if (!spend(ends.length * Math.ceil(Math.log2(ends.length + 1)))) return changed;
    ends.sort();
    if (ends.length === 0) continue;
    for (let found = nearest(ends); found; found = nearest(ends)) {
      // Reserve the whole path before the first edit. Each link has its own entry in onto.
      // The first repair also requires a second pass over the edges to chain them again.
      if (!spend(found.onto.size + (changed ? 0 : edges.length))) return changed;
      changed = true;
      count(found.start, -1);
      let v = found.start;
      for (let l = found.onto.get(v); l; l = found.onto.get(v)) {
        ways[l.i] = (ways[l.i]! + l.way) as Way;
        v = l.from;
      }
      count(v, 1);
    }
  }
  return changed;
}
