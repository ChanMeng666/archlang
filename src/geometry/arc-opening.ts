/**
 * Where an opening lands along a CURVED wall. Apart from `./arc-band.ts`, the band measurement only
 * `lint()` reads, because the playground's compiler chunk takes whole files (`src/compile-path.ts`)
 * and the resolver's search for a place on a wall (`src/host-spot.ts`) reads this one.
 */

import { type Arc, arcAngleOffset, arcContainsRay, type JambForm, jambHalf } from "./arc.js";

/**
 * The along-run interval (arc length from the arc's start) an opening centred at `at`
 * voids on this curve, or `null` when it is not on this arc at all — radially off the
 * band, or outside its sweep. Stations always walk the centreline. For
 * parallel jambs, project the chord at the requested radius back to those stations.
 */
export function arcOpeningVoid(
  arc: Arc,
  at: { x: number; y: number },
  width: number,
  thickness: number,
  jambs?: JambForm,
  narrow = false,
): [number, number] | null {
  const d = Math.hypot(at.x - arc.center.x, at.y - arc.center.y);
  if (Math.abs(d - arc.r) > thickness / 2 + 1) return null;
  if (!arcContainsRay(arc, at)) return null;
  const u = arcAngleOffset(arc, at) * arc.r;
  const hw =
    jambs === "parallel" ? jambHalf(arc, width, jambs, narrow ? arc.r - thickness / 2 : arc.r) * arc.r : width / 2;
  return [u - hw, u + hw];
}
