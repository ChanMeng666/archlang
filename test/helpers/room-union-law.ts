/** Historical describe projection for laws predating RM9.67. Their inline
 * overlap rows draw no total. Run the normal summary on its original row-sum
 * path and restore the cached storeys before the next compiler surface reads. */
import { resolvePlan } from "../../src/resolve-full.js";
import type { ResolvedPlan } from "../../src/ir/types.js";
import type { DescribeOptions } from "../../src/describe.js";
import { describe } from "../../src/describe-full.js";

export function describeWithRowSums(src: string, opts?: DescribeOptions): ReturnType<typeof describe> {
  const { ir, levels } = resolvePlan(src, opts);
  const saved = new Map<ResolvedPlan, NonNullable<ResolvedPlan["_roomUnions"]>>();
  for (const storey of new Set([ir, ...levels.map((l) => l.ir)])) {
    if (storey?._roomUnions) {
      saved.set(storey, storey._roomUnions);
      delete storey._roomUnions;
    }
  }
  try {
    return describe(src, opts);
  } finally {
    for (const [storey, unions] of saved) storey._roomUnions = unions;
  }
}
