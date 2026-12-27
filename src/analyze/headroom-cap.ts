/** The upper bound for room and stair headroom, in mm, or why it cannot be measured. */

import type { ResolvedPlan } from "../ir.js";
import { ceilingOf } from "../ir/side-table-reads.js";

export type HeadroomCap = number | "slab-above-too-thick" | undefined;

/**
 * A written level or plan height bounds a missing clear height only under another floor.
 * A carried roof and a stair also respect a written clear on the top storey.
 */
export function headroomCap(ir: ResolvedPlan, hasAbove: boolean): HeadroomCap {
  const ceiling = ceilingOf(ir);
  if (ceiling?.omitted === "slab-above-too-thick") return ceiling.omitted;
  return ceiling?.clearHeight ?? (hasAbove && ir._heightWritten ? ir.storeyHeight : undefined);
}
