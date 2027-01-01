/** A bed backed onto a low window (RM9.347). The step meter pays for the room
 * scan before the first slide search. The pair allowance covers the hosts,
 * comparisons, room labels and deferred hints. */
import { an } from "../../article.js";
import { rectOf } from "../../analyze/size-rect.js";
import type { Diagnostic } from "../../diagnostics.js";
import { chargeSteps } from "../../expr.js";
import { fmtWritten } from "../../num-format.js";
import { bedHead, windowBehindHead } from "../clearance-measure.js";
import type { LintRule } from "../context.js";
import { meteredFixtureCheck } from "../fixture-paste.js";
import { pasted } from "../measure.js";
import { PAIR_WARNING_STEPS, pairReads } from "../pair-steps.js";
import { cite } from "../rule-ref.js";
import { pairAllowance } from "../storey-allowance.js";
import { slideSearch } from "./clearances.js";
import { transposedFootprint } from "./footprint.js";
import { filePairSkips } from "./furniture.js";
import { inRoomPhrase } from "./furniture-relations.js";

export const bedHeadAtWindow: LintRule = {
  name: "bed-head-at-window",
  family: "furniture",
  layer: "validity",
  category: "suspicious",
  stage: "fixtures",
  codes: ["W_BED_HEAD_AT_WINDOW"],
  check: meteredFixtureCheck("bed heads at windows", (ctx, offer) => {
    const high = ctx.rules.bedHeadSillMm;
    if (high === null || ctx.windows.length === 0) return [];
    const pairs = pairAllowance(ctx.building.planSteps);
    const out: Diagnostic[] = [];
    let slide: ReturnType<typeof slideSearch> | undefined;
    let roomSteps: number | undefined;
    beds: for (const f of ctx.furniture) {
      if (!pairs.take(1)) break;
      const head = bedHead(f.category, rectOf(f), f.rotate);
      if (!head || transposedFootprint(f)) continue;
      // Read the hosts once, including those after the first match. File each
      // unsupported shape just once, regardless of the number of beds.
      if (roomSteps === undefined) {
        if (!pairs.take(ctx.windows.length + ctx.rooms.length)) break;
        let curved = false;
        let angled = false;
        for (const w of ctx.windows) {
          const s = w.host;
          if (s?.category !== "exterior" || w.sill >= high) continue;
          if (s.arc) curved = true;
          else if (s.a.x !== s.b.x && s.a.y !== s.b.y) angled = true;
        }
        if (curved) ctx.skip("curved-window-host");
        if (angled) ctx.skip("oblique-window-host");
        roomSteps = pairReads(ctx.rooms.reduce((n, r) => n + 2 + (r.poly?.length ?? 4), 0));
      }
      for (const w of ctx.windows) {
        if (!pairs.take(1)) break beds;
        const covered = windowBehindHead(head, w, high);
        if (covered === 0) continue;
        if (!pairs.take(PAIR_WARNING_STEPS + roomSteps)) break beds;
        const where = inRoomPhrase(f, ctx);
        const fallback = "Move the bed so its whole headboard rests against a solid stretch of wall.";
        out.push(
          cite(ctx.rules, "bedHeadSillMm", {
            severity: "warning",
            code: "W_BED_HEAD_AT_WINDOW",
            ...ctx.at(f),
            message: `The head of the bed${where} overlaps ${pasted(covered)} mm of ${an(fmtWritten(w.width))} mm window with a sill ${fmtWritten(w.sill)} mm above the floor.`,
            hints: offer(fallback, () => {
              if (!slide) {
                chargeSteps(ctx.rooms.length);
                slide = slideSearch(ctx);
              }
              // Express the whole head, not just its overlap, in the directed
              // host frame. The two offsets swap on a reversed run.
              const s = w.host!;
              const axis = head.u.x === 0 ? "x" : "y";
              const sign = Math.sign(s.b[axis] - s.a[axis]);
              const d = axis === "x" ? { x: sign, y: 0 } : { x: 0, y: sign };
              const a = (head.lo - w.at[axis]) * sign;
              const b = (head.hi - w.at[axis]) * sign;
              const move = slide(f, { w, d }, { lo: Math.min(a, b), hi: Math.max(a, b) });
              return move ? `To clear the headboard, ${move}.` : fallback;
            }),
          }),
        );
        break;
      }
    }
    filePairSkips(ctx.skip, pairs);
    return out;
  }),
};
