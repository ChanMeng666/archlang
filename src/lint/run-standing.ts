/**
 * What the stair and door rules ask of a run.
 * Apart because the playground takes whole files (`src/compile-path.ts`, `src/describe-path.ts`), and no first render reads this.
 */

import type { RDoor } from "../ir.js";
import { type RVertical, isBlockStair } from "../vertical.js";

/** Do two doors stand on one level: both on the storey's floor, or both on one landing of one stair
 *  (`door … on <stair>.landing`)? Leaves on different levels are not compared, nor is what stands on
 *  the floor with a door that has an `on`. */
export const sameStanding = (a: Pick<RDoor, "on">, b: Pick<RDoor, "on">): boolean =>
  a.on?.stair === b.on?.stair && a.on?.landing === b.on?.landing;

/** Does a flight of `v` write its `risers`? False on every stair that leaves them to its run. */
export const writesRisers = (v: RVertical): boolean => isBlockStair(v) && v.flights.some((f) => f.risers !== undefined);
