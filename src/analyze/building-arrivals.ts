/**
 * The runs a person arrives by on each storey of a building: what `compile()` hands the circulation
 * overlay of each page. Apart from `src/describe/verticals.ts` (card RM9.500), the building report
 * only `describe()` writes.
 */

import type { ResolvedLevel } from "../ir.js";
import { buildingGround } from "./building-ground.js";
import { type ArrivingRun, arrivalRuns, verticalConnections } from "../vertical-reach.js";

/** How a person arrives on one storey of a building, for the circulation overlay. */
export interface StoreyArrivals {
  /** On a storey a shaft reaches and no door from the ground does, the runs a person arrives by. */
  runs: readonly ArrivingRun[];
  /** Its doors over the roof of a storey below that are no way in (`buildingGround().notWayIn`). */
  notWayIn?: ReadonlyMap<string, number>;
}

/**
 * Per storey, the runs a person arrives by ({@link arrivalRuns}, on the same `buildingGround` and
 * `buildingRoomReach` predicates {@link buildVerticalReport} hands it) and the doors that are no way in: what
 * `compile()` gives the circulation overlay of each page, so the drawing walks a storey from where
 * `describe().circulation` measures it (M.4).
 */
export function buildingArrivals(levels: readonly ResolvedLevel[], tol: number): ReadonlyMap<number, StoreyArrivals> {
  const inputs = levels.map((l) => ({ level: l.level, ir: l.ir }));
  if (levels.length < 2) return new Map();
  const { grounded, roomReach, notWayIn } = buildingGround(inputs, tol);
  const runs =
    verticalConnections(inputs).length > 0
      ? arrivalRuns(inputs, grounded, roomReach)
      : new Map<number, readonly ArrivingRun[]>();
  return new Map(levels.map((l) => [l.level, { runs: runs.get(l.level) ?? [], notWayIn: notWayIn(l.level) }]));
}
