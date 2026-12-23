/**
 * The height of an `outdoor` surface's `steps` (card RM9.432): `describe()` reports it and `W_STAIR_RISER_TOO_HIGH`
 * judges it, both from here. Nothing is assumed: without a written `drop`, only steps that go `down` to a site
 * `ground` below the storey's floor have a height.
 */

import { datumElevationOf } from "./ir/side-tables.js";
import type { ResolvedPlan, ROutdoorSteps } from "./ir.js";
import { siteBlock } from "./site-block.js";

export interface StepsHeight {
  /** The whole height, in mm, always positive. */
  drop: number;
  from: "authored" | "ground";
  /** The level of the foot, in mm from the datum storey's floor. Absent on a storey whose own floor level the plan
   *  does not state: above or below the datum storey, where no height is written anywhere. */
  foot?: number;
}

export function stepsHeight(ir: ResolvedPlan, s: ROutdoorSteps): StepsHeight | undefined {
  const at = datumElevationOf(ir) ?? ir.elevation;
  const floor = ir._heightsAuthored || at === 0 ? at : undefined;
  const ground = siteBlock(ir)?.ground;
  if (s.drop !== undefined) {
    const foot = floor === undefined ? {} : { foot: s.dir === "down" ? floor - s.drop : floor + s.drop };
    return { drop: s.drop, from: "authored", ...foot };
  }
  if (s.dir === "up" || floor === undefined || ground === undefined || ground >= floor) return undefined;
  return { drop: floor - ground, from: "ground", foot: ground };
}
