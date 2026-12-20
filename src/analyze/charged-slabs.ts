/**
 * The exact slab reads of `src/geometry/slab-area.ts`, each charged to the step meter right before it
 * runs ({@link RING_READS_PER_STEP} reads to a step): what the clear-height measurement
 * (`src/analyze/headroom.ts`) and the carried roof (`src/analyze/carried-roof.ts`) measure floor with.
 */

import type { Point } from "../ast.js";
import { chargeSteps } from "../expr.js";
import { RING_READS_PER_STEP } from "../geometry/polygon.js";
import { edgesOf, pairReads, type SlabEdge, slabAreas, slabBreaks, slabReads } from "../geometry/slab-area.js";

/** Charge `reads` ring reads. */
export const charge = (reads: number): void => chargeSteps(Math.ceil(reads / RING_READS_PER_STEP));

/** The covered floor's edges of one subject with the cutters, charged before they are built. */
export function edges(
  subject: readonly Point[],
  cutters: readonly (readonly (readonly Point[])[])[],
  swap: boolean,
): SlabEdge[] {
  charge(subject.length + cutters.reduce((n, c) => n + c.reduce((m, r) => m + r.length, 0), 0));
  return edgesOf(subject, cutters, swap);
}

/** The covered area of `e` across `lo..hi`, cut at `extra`, into `out` by `band`. */
export function area(
  e: SlabEdge[],
  groups: number,
  lo: number,
  hi: number,
  extra: number[],
  band: (u: number) => number,
  out: number[],
) {
  charge(pairReads(e.length));
  const xs = slabBreaks(e, lo, hi, extra);
  charge(slabReads(xs.length, e.length));
  slabAreas(e, groups, xs, band, out);
}
