/**
 * Ring readings no drawing takes.
 * Apart because the playground's compiler chunk takes whole files (`src/compile-path.ts`), and no compile reads this.
 */
import type { Point } from "../ast.js";
import { RING_READS_PER_STEP, overlapWindow, containmentReads, ringBoxesMiss } from "./polygon.js";

/** How many points {@link ringWithArcs} samples inside each arc. */
const SUMMARY_ARC_SAMPLES = 8;

/**
 * A floor ring from `describe()`'s written vertices (`floor_polygon`) and its curves
 * (`floor_arcs`, card ARC2): each arc's interior sampled at {@link SUMMARY_ARC_SAMPLES} − 1
 * evenly spaced points after the vertex it leaves from, so a position read off the shape (a
 * naming point, a hit test) follows the curve, not its chord. With no arcs, the vertices as given.
 */
export function ringWithArcs(
  vertices: readonly Point[],
  arcs?: readonly { from: Point; center: Point; r: number; sweep: number }[],
): readonly Point[] {
  if (!arcs || arcs.length === 0) return vertices;
  const out: Point[] = [];
  for (const v of vertices) {
    out.push(v);
    const arc = arcs.find((a) => a.from.x === v.x && a.from.y === v.y);
    if (!arc) continue;
    const start = Math.atan2(arc.from.y - arc.center.y, arc.from.x - arc.center.x);
    for (let i = 1; i < SUMMARY_ARC_SAMPLES; i++) {
      const th = start + (arc.sweep * i) / SUMMARY_ARC_SAMPLES;
      out.push({ x: arc.center.x + arc.r * Math.cos(th), y: arc.center.y + arc.r * Math.sin(th) });
    }
  }
  return out;
}

/**
 * The most steps `polygonsOverlap` spends on a pair, and 0 when the box test rejects it. For
 * a caller outside a resolution, where nothing is counted: it adds this up and decides first.
 */
export function polygonsOverlapCost(a: readonly Point[], b: readonly Point[], eps = 1): number {
  if (ringBoxesMiss(a, b, eps)) return 0;
  const [wa, wb] = overlapWindow(a, b, eps);
  const steps = (reads: number): number => Math.ceil(reads / RING_READS_PER_STEP);
  return steps(a.length + b.length) + steps(wa.edges.length * wb.edges.length) + steps(containmentReads(a, b, wa, wb));
}
