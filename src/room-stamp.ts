/** Printed room areas and the basis-note decision, shared by sheet fit and drawing. */

import type { RRoom } from "./ir/types.js";
import { roundArea } from "./num-format.js";
import { roomAreaMm2 } from "./analyze/rooms.js";

export function outlineStamp(room: RRoom): string {
  return roundArea(roomAreaMm2(room), 10).toFixed(1);
}

/** RenderCtx supplies net m² before rounding. Only the stamp fixes a trailing zero. */
export function roomStamp(room: RRoom, netM2: number | undefined): string {
  return netM2 === undefined ? outlineStamp(room) : roundArea(netM2, 10, "m2").toFixed(1);
}

/** A starred outline or a deduction visible at the stamp's precision needs the sheet legend. */
export function stampNeedsBasis(room: RRoom, netMm2: number | undefined): boolean {
  return netMm2 === undefined || roomStamp(room, netMm2 / 1_000_000) !== outlineStamp(room);
}
