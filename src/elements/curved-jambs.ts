/** Resolve the jamb direction and width limit of a doorway on a curved wall. */
import { fmt3 } from "../num-format.js";
import type { WallSegment } from "../geometry.js";
import type { ResolveCtx } from "../registry.js";
import { jambsFit } from "../geometry/arc.js";
import type { DoorNode } from "../ast.js";

/** Parallel jambs must cross the inner circle. Tangency leaves no wall beyond the jamb. */
export function doorwayJambs(host: WallSegment | null, width: number, ctx: ResolveCtx, span: DoorNode["span"]) {
  if (!host?.arc) return {};
  if (!jambsFit(host.arc, width, host.thickness, "parallel")) {
    const limit = 2 * host.arc.r - host.thickness;
    const step = ctx.grid || 1;
    const candidate = (Math.ceil(limit / step) - 1) * step;
    const max = ctx.snap(Number(fmt3(candidate))) >= limit ? candidate - step : candidate;
    ctx.diag({
      severity: "error",
      code: "E_ARC_DOORWAY_WIDTH",
      span,
      message:
        max > 0
          ? `Parallel jambs must cross the narrow wall face. Use \`width ${fmt3(max)}\` at most (mm).`
          : "No positive whole grid step fits this curved doorway. Increase the radius or reduce the wall thickness.",
    });
  }
  return { jambs: "parallel" as const };
}
