/** The work the lint rules spend on furniture outlines, one allowance a storey, and the reads it pays for. */

import { footprintOutline } from "../drawn-runs.js";
import { rectOf } from "../analyze/size-rect.js";
import { clippedFootprintBounds } from "../furniture-relation.js";
import { type BBox, rectsOverlap } from "../geometry/rect.js";
import type { RFurniture } from "../ir.js";
import { clipSteps, outlineSpans } from "../outline-reads.js";
import type { LintContext } from "./context.js";
import { pairAllowance, type StoreyAllowance } from "./storey-allowance.js";

/** Kept by the storey's wall list, which every copy of its context shares. */
const STEPS = new WeakMap<object, StoreyAllowance>();

/** Did an outline go unread? What was asked of it is then not known to be clear. */
export const outlinesUnread = (ctx: LintContext): boolean => !!STEPS.get(ctx.wallSegs)?.stop;

/** Take `steps` for reading an outline. Once one is refused they all are, and the rule asking says so. */
export const takeOutline =
  (ctx: LintContext) =>
  (steps: number): boolean => {
    let all = STEPS.get(ctx.wallSegs);
    if (!all) {
      all = pairAllowance(ctx.building.planSteps);
      STEPS.set(ctx.wallSegs, all);
    }
    if (!all.stop && all.take(steps)) return true;
    ctx.skip(all.stop === "budget" ? "furniture-budget" : all.stop!);
    return false;
  };

/** What of `f` stands in `r`: a rectangle whole, an outline by its part there; `null` when nothing does. */
export function partIn(ctx: LintContext, f: RFurniture, r: BBox): BBox | null {
  const box = rectOf(f);
  if (!rectsOverlap(r, box)) return null;
  const poly = footprintOutline(f);
  if (!poly) return box;
  const part = takeOutline(ctx)(clipSteps(poly)) ? clippedFootprintBounds(poly, r) : null;
  return part && rectsOverlap(r, part) ? part : null;
}

/** The rectangles `pieces` cover in `r`, each with its piece: a rectangle's own, and an outline's stretches along `axis`. */
export const partsAlong = (
  ctx: LintContext,
  pieces: readonly RFurniture[],
  r: BBox,
  axis: "x" | "y",
): { piece: RFurniture; rect: BBox }[] =>
  pieces.flatMap((piece) => {
    const box = rectOf(piece);
    const poly = footprintOutline(piece);
    const rects = !poly ? [box] : rectsOverlap(r, box) ? (outlineSpans(poly, r, axis, takeOutline(ctx)) ?? []) : [];
    return rects.map((rect) => ({ piece, rect }));
  });
