/**
 * The height of an `outdoor` surface's `steps` (card RM9.432): `describe()` reports it and `W_STAIR_RISER_TOO_HIGH`
 * judges it, both from here. A surface is taken at its storey's floor, unless the foot of another flight reaches it
 * ({@link lowerLandings}): how low that one lies is not worked out. Nothing else is assumed: without a written `drop`,
 * only steps that go `down` from the floor to a site `ground` below it have a height.
 * Finding the lower landings is charged to the step meter before anything is sorted or read.
 */

import { datumElevationOf, lowerLandingsOf } from "./ir/side-tables.js";
import type { ResolvedPlan, ROutdoor, ROutdoorSteps } from "./ir.js";
import { siteBlock } from "./site-block.js";
export { lowerLandings } from "./lower-landings.js";

export interface StepsHeight {
  /** The whole height, in mm, always positive. */
  drop: number;
  from: "authored" | "ground";
  /** The level of the foot, in mm from the datum storey's floor. Absent where the level the steps start from is not
   *  known: on a surface another flight ends on, and on a storey above or below the datum storey in a plan that
   *  writes no height. */
  foot?: number;
}

/** Why steps have no height: nothing states one, or the `ground` does but where they start is not known. */
export type StepsHeightOmitted = "no-height" | "start-unknown";

export function stepsHeight(ir: ResolvedPlan, o: ROutdoor, s: ROutdoorSteps): StepsHeight | StepsHeightOmitted {
  const lower = lowerLandingsOf(ir)?.has(o);
  const at = datumElevationOf(ir) ?? ir.elevation;
  const floor = !lower && (ir._heightsAuthored || at === 0) ? at : undefined;
  const ground = siteBlock(ir)?.ground;
  if (s.drop !== undefined) {
    const foot = floor === undefined ? {} : { foot: s.dir === "down" ? floor - s.drop : floor + s.drop };
    return { drop: s.drop, from: "authored", ...foot };
  }
  if (s.dir === "up" || ground === undefined) return "no-height";
  if (lower) return "start-unknown";
  return floor === undefined || ground >= floor ? "no-height" : { drop: floor - ground, from: "ground", foot: ground };
}
