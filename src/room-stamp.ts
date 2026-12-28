/** Printed room areas and the basis-note decision, shared by sheet fit and drawing. */

import type { RRoom } from "./ir/types.js";
import { roundArea } from "./num-format.js";
import { roomAreaMm2 } from "./analyze/rooms.js";

/** The built-in renderer can read the original measurement. RenderCtx.netAreaOf stays in m². */
export interface StampContext {
  netMm2?(room: RRoom): number | undefined;
}

/** ADR 0027: stamp the measured area directly, before the schedule rounds it to hundredths. */
export function roomStamp(room: RRoom, netMm2?: number): string {
  return roundArea(netMm2 ?? roomAreaMm2(room), 10).toFixed(1);
}

/** A starred outline or a deduction visible at the stamp's precision needs the sheet legend. */
export function stampNeedsBasis(room: RRoom, netMm2: number | undefined): boolean {
  return netMm2 === undefined || roomStamp(room, netMm2) !== roomStamp(room);
}
