/** Printed room areas and the basis-note decision, shared by sheet fit and drawing. */

import type { RRoom } from "./ir/types.js";
import { fmtTenthsOf2dp } from "./num-format.js";
import { roomAreaMm2 } from "./analyze/rooms.js";

/**
 * The outline figure. The rectangle keeps its OWN expression, written out rather than routed through one
 * helper: its `(w/1000)*(h/1000)` differs from an `area/1e6` rewrite by an ulp, and an ulp at a `.x5`
 * boundary flips `toFixed(1)`, so a "tidier" single expression would silently move an existing drawing's
 * bytes. A circle is πR², exact, never the 48-gon the grid layer uses. A circle and a polygon (its
 * shoelace) read the exact area through the room-ring seam (`roomAreaMm2`).
 */
export function outlineStamp(room: RRoom): string {
  return room.circle || room.poly
    ? (roomAreaMm2(room) / 1_000_000).toFixed(1)
    : ((room.size.w / 1000) * (room.size.h / 1000)).toFixed(1);
}

export function roomStamp(room: RRoom, netM2: number | undefined): string {
  return netM2 === undefined || netM2 === roomAreaMm2(room) / 1_000_000 ? outlineStamp(room) : fmtTenthsOf2dp(netM2);
}

/** A starred outline or a deduction visible at the stamp's precision needs the sheet legend. */
export function stampNeedsBasis(room: RRoom, netMm2: number | undefined): boolean {
  return netMm2 === undefined || roomStamp(room, netMm2 / 1_000_000) !== outlineStamp(room);
}
