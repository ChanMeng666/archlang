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
    const max = (Math.ceil(limit / step) - 1) * step;
    ctx.diag({
      severity: "error",
      code: "E_ARC_DOORWAY_WIDTH",
      span,
      message:
        max > 0
          ? `Parallel jambs must cross the narrow wall face. Use width ${max} mm at most.`
          : "No positive whole grid step fits this curved doorway. Increase the radius or reduce the wall thickness.",
    });
  }
  return { jambs: "parallel" as const };
}
