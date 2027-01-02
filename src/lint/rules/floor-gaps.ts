/**
 * Floor a piece cannot stand on: a storey's own `void`s, lift shafts and escalators (CR2 group D).
 *
 * A `void` is a hole in THIS storey's floor (a stairwell, an atrium, a double-height room): one on
 * the storey above is headroom here, one below is that storey's floor. A lift's shaft and an
 * escalator's footprint are floor no one stands on either. A stair is not a gap here: its flights
 * and landings are `W_FURNITURE_ON_STAIR`'s, read with headroom (`stairs.ts`). A `void` drawn over a
 * stair is still one, so a drawn stairwell can raise both codes.
 *
 * {@link floorGapsOf} is the one definition: `finish`'s furnish stage keeps every piece off the
 * same rectangles (`floorGaps`, `src/furnish.ts`), so it never proposes a position this rule
 * reports.
 */

import { drawnRuns, runsIn } from "../../drawn-runs.js";
import { rectOf } from "../../analyze/size-rect.js";
import { gapOwners } from "../../analyze/room-holding-most.js";
import type { Diagnostic } from "../../diagnostics.js";
import { type BBox, rectOverlapAmounts, rectsOverlap } from "../../geometry/rect.js";
import type { ResolvedElement, RVoid } from "../../ir.js";
import { isVertical, piecesOf, type RVertical } from "../../vertical.js";
import type { LintContext, LintRule } from "../context.js";
import { voidPieces } from "../../elements/void.js";
import { withStorey } from "../element-phrases.js";
import { mm } from "../measure.js";
import { pieceName } from "../../element-name.js";
import { islandOf } from "../../seating-stools.js";
import { clippedFootprintBounds } from "../../furniture-relation.js";
import { pairAllowance } from "../storey-allowance.js";

/** One rectangle of floor no piece stands on, and the element it belongs to. */
export interface FloorGap {
  readonly rect: BBox;
  readonly of: RVoid | RVertical;
}

/** A storey's voids, lift shafts and escalators, in source order, each by the pieces it covers. */
export function floorGapsOf(elements: readonly ResolvedElement[]): FloorGap[] {
  return elements.flatMap((e): FloorGap[] => {
    if (e.kind === "void")
      return voidPieces(e).map((p) => ({ rect: { x: p.at.x, y: p.at.y, w: p.size.w, h: p.size.h }, of: e }));
    return isVertical(e) && e.kind !== "stair" ? piecesOf(e).map((rect) => ({ rect, of: e })) : [];
  });
}

/** What a gap is, as a person says it, and what the piece covers of it. */
const WHAT: Readonly<Record<FloorGap["of"]["kind"], { noun: string; of: string }>> = {
  void: { noun: "a void", of: "the hole in this floor" },
  elevator: { noun: "a lift shaft", of: "the shaft" },
  escalator: { noun: "an escalator", of: "its footprint" },
  stair: { noun: "a stair", of: "its footprint" },
};

/**
 * `W_FURNITURE_ON_VOID`: a piece standing on a void, a lift shaft or an escalator of its own
 * storey. Whatever stands there is read, a rug as much as a wardrobe, as the stair rule reads a
 * stairwell: a hole has nothing to walk or stand on. One warning per piece and gap element, at the
 * first of its rectangles the piece covers by more than 1 mm both ways (`rectsOverlap`).
 *
 * A `void` is read whatever else stands on it. A stairwell drawn as a `stair` and a `void` on one
 * rectangle can therefore raise this code beside `W_FURNITURE_ON_STAIR`: the stair rule reads only
 * what its headroom, landing and budget rules let it, and a yield here would lose the warning from
 * both (red-team round 2 of CR2d).
 */
export const furnitureOnVoid: LintRule = {
  name: "furniture-on-void",
  family: "furniture",
  layer: "validity",
  category: "suspicious",
  stage: "fixtures",
  codes: ["W_FURNITURE_ON_VOID"],
  check(ctx: LintContext): Diagnostic[] {
    if (ctx.furniture.length === 0) return [];
    const gaps = floorGapsOf(ctx.ir.elements);
    if (gaps.length === 0) return [];
    const out: Diagnostic[] = [];
    // Measure each whole gap once however many pieces stand on it.
    const ownerOf = gapOwners(ctx.rooms, ctx.roomRects, ctx.building.planSteps);
    const roomOf = new Map<FloorGap["of"], (typeof ctx.rooms)[number] | undefined>();
    const pairs = pairAllowance(ctx.building.planSteps);
    pieces: for (const piece of ctx.furniture) {
      const foot = rectOf(piece);
      const seen = new Set<FloorGap["of"]>();
      for (const g of gaps) {
        if (seen.has(g.of) || !rectsOverlap(foot, g.rect)) continue;
        const { poly } = piece;
        const runs = drawnRuns(piece);
        const steps = poly ? 8 * poly.length : (runs?.length ?? 0);
        if (steps > 0 && !pairs.take(steps)) break pieces;
        const hit = runs ? runsIn(runs, g.rect) : poly ? clippedFootprintBounds(poly, g.rect) : foot;
        if (!hit || !rectsOverlap(hit, g.rect)) continue;
        seen.add(g.of);
        const r = g.rect;
        const centre = { x: r.x + r.w / 2, y: r.y + r.h / 2 };
        if (!roomOf.has(g.of)) {
          const { room, stop } = ownerOf(g.of);
          if (stop) ctx.skip(stop === "budget" ? "furniture-budget" : stop);
          roomOf.set(g.of, room);
        }
        const room = roomOf.get(g.of);
        // The span is quoted from the room's own left and top (CRF3), so the same plan drawn
        // somewhere else on the sheet reads the same hint: the part of this piece that lies
        // within the room's extent, so no figure is negative. With no room around the gap, or
        // with this piece outside the room's extent, there is nothing to measure from but the
        // sheet.
        const box = room ? ctx.roomRects.get(room.id) : undefined;
        const within = box
          ? {
              x0: Math.max(0, r.x - box.x),
              x1: Math.min(box.w, r.x + r.w - box.x),
              y0: Math.max(0, r.y - box.y),
              y1: Math.min(box.h, r.y + r.h - box.y),
            }
          : undefined;
        const span =
          room && within && within.x0 < within.x1 && within.y0 < within.y1
            ? `${mm(within.x0)}–${mm(within.x1)} mm from the left of ${ctx.nameOf(room)}, ${mm(within.y0)}–${mm(within.y1)} mm from its top`
            : `x ${mm(r.x)}–${mm(r.x + r.w)}, y ${mm(r.y)}–${mm(r.y + r.h)}`;
        const where = withStorey(room ? `in ${ctx.nameOf(room)}` : ctx.placeAt(centre), ctx);
        const what = WHAT[g.of.kind];
        const { ox, oy } = rectOverlapAmounts(hit, r);
        out.push({
          severity: "warning",
          code: "W_FURNITURE_ON_VOID",
          ...ctx.at(piece),
          message: `Furniture "${pieceName(piece)}" stands on ${what.noun} ${where}: it covers ${mm(ox)} × ${mm(oy)} mm of ${what.of}, and there is no floor there to stand on.`,
          hints: [
            `${piece._seat ? `Move ${islandOf(piece)} or seat another side of it,` : "Move or resize it"} so it clears \`${g.of.id}\` (${span}), or move the ${g.of.kind === "void" ? "void" : g.of.kind === "elevator" ? "lift" : "escalator"}.`,
          ],
        });
      }
    }
    for (const stop of pairs.refused) ctx.skip(stop === "budget" ? "furniture-budget" : stop);
    return out;
  },
};
