/** A bed backed onto a low window (RM9.347). Placement hints use the same test in placementClear. */
import { rectOf } from "../../analyze/size-rect.js";
import type { Diagnostic } from "../../diagnostics.js";
import { fmtWritten } from "../../num-format.js";
import { bedHead, windowBehindHead } from "../clearance-measure.js";
import type { LintRule } from "../context.js";
import { PAIR_WARNING_STEPS } from "../pair-steps.js";
import { cite } from "../rule-ref.js";
import { pairAllowance } from "../storey-allowance.js";
import { filePairSkips } from "./furniture.js";

export const bedHeadAtWindow: LintRule = {
  name: "bed-head-at-window",
  family: "furniture",
  layer: "validity",
  category: "suspicious",
  stage: "fixtures",
  codes: ["W_BED_HEAD_AT_WINDOW"],
  check(ctx) {
    const high = ctx.rules.bedHeadSillMm;
    if (high === null || ctx.windows.length === 0) return [];
    const pairs = pairAllowance(ctx.building.planSteps);
    const out: Diagnostic[] = [];
    beds: for (const f of ctx.furniture) {
      if (!pairs.take(1)) break;
      const head = bedHead(f.category, rectOf(f), f.rotate);
      if (!head) continue;
      for (const w of ctx.windows) {
        if (!pairs.take(1)) break beds;
        if (!windowBehindHead(head, w, high)) continue;
        if (!pairs.take(PAIR_WARNING_STEPS)) break beds;
        // Replace an explicit sill only. Introducing a plan's first height
        // can turn on unrelated checks, including stair pitch. One window
        // must clear the whole headboard and still have room for glass.
        const raise =
          w._sillAuthored && ctx.windows.length === 1 && high < w.head
            ? ` If a high window suits the room, use \`sill ${fmtWritten(high, (v) => v)}\` instead.`
            : "";
        out.push(
          cite(ctx.rules, "bedHeadSillMm", {
            severity: "warning",
            code: "W_BED_HEAD_AT_WINDOW",
            ...ctx.at(f),
            message: `The head of the bed is against a window with a sill ${fmtWritten(w.sill, (v) => v)} mm above the floor.`,
            hints: [`Move the bed so its whole headboard rests against a solid stretch of wall.${raise}`],
          }),
        );
        break;
      }
    }
    filePairSkips(ctx.skip, pairs);
    return out;
  },
};
