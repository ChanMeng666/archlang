/** Resolve the jamb direction and width limit of a doorway on a curved wall. */
import { type DoorSizes, sizesToMatch } from "../door-sizes.js";
import { fmt3 } from "../num-format.js";
import type { WallSegment } from "../geometry.js";
import type { ParseCtx, ResolveCtx } from "../registry.js";
import { jambsFit } from "../geometry/arc.js";
import { ownStatement } from "../fix-producers.js";
import type { DoorNode, OpeningNode } from "../ast.js";

// Keep the token location off the AST, just as for id references. Editing
// only the literal preserves the surrounding clauses, comments and expressions.
const literalWidths = new WeakMap<object, NonNullable<DoorNode["span"]>>();
export function readDoorwayWidth(ctx: ParseCtx, read = (parser: ParseCtx) => parser.parseExpr()) {
  const start = ctx.peek().start;
  const width = read(ctx);
  if (width.t === "num") literalWidths.set(width, ctx.spanFrom(start));
  return width;
}

/** Parallel jambs must cross the inner circle. Tangency leaves no wall beyond the jamb. */
export function doorwayJambs(
  host: WallSegment | null,
  width: number,
  ctx: ResolveCtx,
  node: DoorNode | OpeningNode,
  sizes: DoorSizes = {},
) {
  if (!host?.arc) return {};
  if (!jambsFit(host.arc, width, host.thickness, "parallel")) {
    // Keep the old radial cut in the demolition drawing. The standing
    // opening is re-hosted and checked separately on its replacement.
    if (ctx.walls.some((w) => w.id === host.wallId && w.status === "demolish")) return { jambs: "radial" as const };
    const limit = 2 * host.arc.r - host.thickness;
    const step = ctx.grid || 1;
    const candidate = (Math.ceil(limit / step) - 1) * step;
    const max = ctx.snap(Number(fmt3(candidate))) >= limit ? candidate - step : candidate;
    const literal = literalWidths.get(node.width);
    // A width the door's own sizes do not fit in is no fix by itself: the message says what comes down with it.
    const match = sizesToMatch(sizes, { width: max });
    ctx.diag({
      severity: "error",
      code: "E_ARC_DOORWAY_WIDTH",
      span: node.span,
      ...(max > 0 && literal && !match && ownStatement(ctx)
        ? {
            fixes: [
              {
                title: `reduce width to ${fmt3(max)} mm`,
                applicability: "machine-applicable" as const,
                fixId: "arc-doorway-width",
                edits: [{ span: literal, newText: fmt3(max) }],
              },
            ],
          }
        : {}),
      message:
        max > 0
          ? `Doorway "${ctx.id}": parallel jambs must cross the narrow wall face. Use \`width ${fmt3(max)}\` at most (mm)${match}.`
          : `Doorway "${ctx.id}": no positive whole grid step fits. Increase the radius or reduce the wall thickness.`,
    });
  }
  return { jambs: "parallel" as const };
}
