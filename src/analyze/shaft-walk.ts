/**
 * Where a storey a shaft reaches is walked from: the access graph with the arriving runs, and not its
 * balcony doors, as the way in. Apart from `circulation.ts` (card RM9.500), whose facts no drawing
 * reads: the circulation overlay, which every compile loads, needs only this one
 * (`test/compile-path-off.test.ts` holds the import graph to that).
 */

import type { RRoom, ResolvedPlan } from "../ir.js";
import type { ArrivingRun } from "../vertical-reach.js";
import type { AccessGraph } from "../analyze.js";
import { storeyWalkEdges } from "./building-ground.js";
import { landedOn } from "./nav-grid.js";

/**
 * The access graph to walk a storey from when `arrivals` are ITS arriving runs (`arrivalRuns`,
 * `src/vertical.ts`), which exist only for a storey a shaft reaches and no door from the ground
 * does (PS0.3). Every exterior door such a storey has opens onto a balcony: a slab off a room,
 * not a way anyone arrives. When a run lands in a room there, the walk starts from the runs and
 * those doors are no entrance to it: `access` with no entrances, every edge kept (a balcony is
 * still walked through), so {@link computeCirculation} walks from the runs. `access` itself
 * otherwise, so a storey no shaft lands on is walked exactly as before.
 *
 * The callers that hand a storey its own arrivals apply this (`describe()`, the circulation
 * rules, `repair`, the circulation overlay); {@link computeCirculation} itself still walks a
 * storey with an entrance from its entrances, whatever runs it is given.
 *
 * Walked through and not from, each balcony is its own node (`storeyWalkEdges`, RM1.3b): with
 * the storey `ir`, a door onto balcony A no longer joins a door onto balcony B. The edges are the
 * walk's own and are never reported.
 */
export function walkedFromShafts(
  access: AccessGraph,
  arrivals: readonly ArrivingRun[],
  rooms: readonly RRoom[],
  ir?: ResolvedPlan,
): AccessGraph {
  if (!access.hasEntrance || landedOn(arrivals, rooms).length === 0) return access;
  const edges = ir ? [...storeyWalkEdges(access.edges, ir, false)] : access.edges;
  return { ...access, edges, entrances: [], hasEntrance: false };
}
