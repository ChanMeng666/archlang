/**
 * The clear spans of a storey's rooms, as an intent asserts them.
 * Apart because the playground takes whole files (`src/compile-path.ts`, `src/describe-path.ts`), and no first render reads this.
 */
import type { RRoom, ResolvedPlan } from "./ir.js";
import type { WallScan } from "./keep.js";
import { wallScan, clearSpan } from "./keep-clear.js";
import { mmNumber } from "./keep-mm.js";
import { fmt3 } from "./num-format.js";

/** Cache only the measurement, not the room's cut lists. A band must compare
 * its own bound to the unrounded interval, independently of any keep. */
export interface ClearReading {
  raw: number;
  measured: number;
  margin: (bound: number) => number;
}

/** A brief needs four actual bounding faces. A keep can also report the free interval
 *  up to a bare room edge, or one computed despite unread segments. Only the brief
 *  refuses those. Build the joined runs once per requested storey, on its caller's meter. */
export function storeyClearSpans(ir: ResolvedPlan) {
  let scan: WallScan | undefined;
  const bounded = (cuts: [number, number][], lo: number, hi: number) =>
    cuts.some(([a]) => a <= lo) && cuts.some(([, b]) => b >= hi);
  return (room: RRoom): ClearReading | string => {
    if (room.circle || room.poly) return "a clear span needs a rectangular size room, not a circle or polygon";
    scan ??= wallScan(ir);
    const s = clearSpan(room, scan);
    if (s.skipped)
      return `the wall scan skipped segments (skipped_walls: ${fmt3(s.skipped)}${s.why.not_spanning ? ", not spanning the room" : ""})`;
    if (!s.xCuts.length && !s.yCuts.length)
      return "no spanning walls reach inside the room's outline (a wall that only touches its edge is not read)";
    if (!bounded(s.xCuts, s.X0, s.X1) || !bounded(s.yCuts, s.Y0, s.Y1))
      return "the room is open on at least one side (no spanning wall there, or one that only touches the room's edge)";
    const { clear, measuredH, marginH } = s;
    return { raw: clear, measured: mmNumber(measuredH), margin: (bound) => mmNumber(marginH(bound)) };
  };
}
