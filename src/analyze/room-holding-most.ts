/**
 * Which room a void or a shaft is in, for `describe()` and `lint()`.
 * Apart because the playground's compiler chunk takes whole files (`src/compile-path.ts`), and no drawing reads this.
 */
import type { BBox } from "../geometry/rect.js";
import { type RoomBox, pointInRoomBox } from "./rooms.js";

/**
 * The room that holds most of `pieces` (rectangles that together are one shape: a void's cells, a
 * shaft's footprint), or `undefined` when no room holds any. Each piece votes its area for every
 * room whose floor holds its centre, and the largest total wins. Nothing in the count reads an
 * order (CRF2): a centre on a party line is on both floors and votes for both, a room's votes are
 * added smallest first, so the total is the same whichever piece a frame lists first, and of two
 * rooms with equal totals the one whose id sorts first wins, wherever each is written.
 * `describe()`'s `voids[].room` and `W_FURNITURE_ON_VOID`'s room are both this.
 */
export function roomHoldingMost<R extends { id: string }>(
  pieces: readonly BBox[],
  rooms: readonly R[],
  boxOf: (room: R) => RoomBox | undefined,
): R | undefined {
  const votes = new Map<string, number[]>();
  for (const p of pieces) {
    const c = { x: p.x + p.w / 2, y: p.y + p.h / 2 };
    for (const r of rooms) {
      const b = boxOf(r);
      if (b === undefined || !pointInRoomBox(c, b)) continue;
      const cast = votes.get(r.id);
      if (cast) cast.push(p.w * p.h);
      else votes.set(r.id, [p.w * p.h]);
    }
  }
  let best: R | undefined;
  let bestTotal = 0;
  for (const r of rooms) {
    const cast = votes.get(r.id);
    if (!cast) continue;
    let total = 0;
    for (const a of cast.sort((x, y) => x - y)) total += a;
    if (total > bestTotal || (total === bestTotal && best !== undefined && r.id < best.id)) {
      best = r;
      bestTotal = total;
    }
  }
  return best;
}
