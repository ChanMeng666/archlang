/** Printed room areas and the basis-note decision, shared by sheet fit and drawing. */

import type { RRoom } from "./ir/types.js";
import { fmtTenthsOf2dp, roundArea } from "./num-format.js";
import { roomAreaMm2 } from "./analyze/rooms.js";

/** The built-in renderer can read the original measurement. RenderCtx.netAreaOf stays in m². */
export interface StampContext {
  netMm2?(room: RRoom): number | undefined;
}

/** ADR 0027: only a deduction goes through the schedule's hundredths. */
export function roomStamp(room: RRoom, netMm2?: number): string {
  const outline = roomAreaMm2(room);
  return netMm2 === undefined || netMm2 === outline
    ? roundArea(outline, 10).toFixed(1)
    : fmtTenthsOf2dp(roundArea(netMm2));
}

/** A starred outline or a deduction visible at the stamp's precision needs the sheet legend. */
export function stampNeedsBasis(room: RRoom, netMm2: number | undefined): boolean {
  return netMm2 === undefined || roomStamp(room, netMm2) !== roomStamp(room);
}
