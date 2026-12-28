/**
 * Roof host queries for analysis and lint. Drawing constructs the ring without asking these.
 * The step meter charges the listed wall lookup before it runs.
 */
import type { RRoof, RWall } from "./ir/types.js";
import type { RoofSupport } from "./roof-ring.js";
import { chargeSteps } from "./expr.js";

export type { RoofSupport };
export const followsWalls = (r: RRoof): boolean => r._follows !== undefined || r._wallRing !== undefined;
export function followsWall(r: RRoof, id: string): boolean {
  if (!r._wallRing) return r._follows === id;
  chargeSteps(r._wallRing.ids.length);
  return r._wallRing.ids.includes(id);
}
export const supportOf = (r: RRoof, walls: ReadonlyMap<string, RWall>): RoofSupport | undefined =>
  r._wallRing ?? (r._follows === undefined ? undefined : walls.get(r._follows));
