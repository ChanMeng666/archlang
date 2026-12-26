/**
 * The climbs that pass a storey which does not draw them, read by lint's storeys (`src/lint/storeys.ts`).
 * Apart because the playground takes whole files (`src/compile-path.ts`), and no drawing reads this (card RM9.627).
 */
import type { RStair } from "../ir.js";
import { climbsTo, type NeighbourStorey, type ShaftNeighbours, type ShaftStopAbove } from "./shaft-neighbours.js";

/** A stair's climb past storeys that do not draw it (card RM9.608). */
export interface PassingClimb {
  /** The run on the storey the climb starts from, and that storey. */
  run: RStair;
  from: number;
  /** That storey's elevation, mm: how high the climb is at a storey it passes is read from it. */
  elevation: number;
  to: ShaftStopAbove & { skips: { first: number; last: number } };
}

/** The climbs of a plan that pass a storey, from the lowest storey up: one pass over the runs with a neighbour. */
export function passingClimbs(
  levels: readonly NeighbourStorey[],
  near: ReadonlyArray<ReadonlyMap<string, ShaftNeighbours>>,
): PassingClimb[] {
  return levels.flatMap(({ level, ir }, i) =>
    [...near[i]!.values()].flatMap((n): PassingClimb[] => {
      const run = n.above?.skips && n.here;
      const to = run && climbsTo(run, n);
      return run?.kind === "stair" && to?.skips
        ? [{ run, from: level, elevation: ir.elevation, to: { ...to, skips: to.skips } }]
        : [];
    }),
  );
}
