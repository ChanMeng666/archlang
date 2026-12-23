/**
 * The height of an `outdoor` surface's `steps` (card RM9.432): `describe()` reports it and `W_STAIR_RISER_TOO_HIGH`
 * judges it, both from here. A surface is taken at its storey's floor, unless the foot of another flight reaches it
 * ({@link lowerLandings}): how low that one lies is not worked out. Nothing else is assumed: without a written `drop`,
 * only steps that go `down` from the floor to a site `ground` below it have a height.
 * Finding the lower landings is charged to the step meter before anything is sorted or read.
 */

import { stepsFoot } from "./elements/outdoor-steps.js";
import { chargeSteps } from "./expr.js";
import { RING_READS_PER_STEP } from "./geometry/polygon.js";
import { datumElevationOf, lowerLandingsOf } from "./ir/side-tables.js";
import type { ResolvedElement, ResolvedPlan, ROutdoor, ROutdoorSteps } from "./ir.js";
import { sortSteps } from "./room-tiling.js";
import { siteBlock } from "./site-block.js";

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

/**
 * The surfaces with `steps` that the foot of another surface's steps touches or lies on, on one storey. The foot may
 * miss by half a `grid` (1 mm at least): a surface is snapped to the grid and a `going` is not, so a landing written
 * at the foot can lie that far from it.
 *
 * Each foot reads only the surfaces that start within its reach along x, found by halving in a sorted list; the sort
 * and those reads are charged to the step meter before they are made.
 */
export function lowerLandings(elements: readonly ResolvedElement[], grid: number): Set<ROutdoor> {
  const found = new Set<ROutdoor>();
  const own = elements.filter((e): e is ROutdoor => e.kind === "outdoor" && (e as ROutdoor).steps !== undefined);
  if (own.length < 2) return found;
  chargeSteps(sortSteps(own.length));
  own.sort((a, b) => a.at.x - b.at.x);
  const widest = own.reduce((w, o) => Math.max(w, o.size.w), 0);
  const slack = Math.max(1, grid / 2);
  /** How many surfaces start left of `x`. */
  const before = (x: number): number => {
    let lo = 0;
    let hi = own.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (own[mid]!.at.x < x) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  };
  for (const a of own) {
    const foot = stepsFoot(a);
    if (!foot) continue;
    const [p, q] = foot;
    const from = before(p.x - slack - widest);
    const to = before(q.x + slack + 1);
    chargeSteps(1 + Math.ceil((to - from) / RING_READS_PER_STEP));
    for (let i = from; i < to; i++) {
      const { at, size } = own[i]!;
      if (
        at.x <= q.x + slack &&
        p.x - slack <= at.x + size.w &&
        at.y <= q.y + slack &&
        p.y - slack <= at.y + size.h &&
        own[i] !== a
      )
        found.add(own[i]!);
    }
  }
  return found;
}
