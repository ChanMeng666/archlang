/**
 * Each run's neighbouring stops, storey by storey ({@link shaftNeighbours}), and the climb of a `dir up` stair
 * read from them: how far up it goes ({@link climbRise}) and whether it goes anywhere at all (`endsHere`, `./shaft-climbs.ts`).
 *
 * One reading for `lint()` (`BuildingContext.shaftNeighbours`) and for `describe --facts stairs`, so the riser
 * the fact gives is the riser the stair rules judge.
 */

import { atMicron } from "../datum.js";
import type { ResolvedPlan, RStair } from "../ir.js";
import { type RVertical, verticalsOf } from "../vertical.js";

/** One neighbouring stop of a shaft: the storey and the run as drawn there. */
export interface ShaftStop {
  level: number;
  run: RVertical;
}

/** A stop above, with the height between the two floors. */
export interface ShaftStopAbove extends ShaftStop {
  /** From this storey's floor to that one's, mm: the storey height, or the sum of them where the shaft passes a
   *  storey that does not draw it. */
  rise: number;
  /** The first and the last storey between the two, which do not draw the run. Absent on the next storey up. */
  skips?: { first: number; last: number };
}

/** A run's neighbouring stops ({@link shaftNeighbours}). */
export interface ShaftNeighbours {
  /** The run itself, where the stop above lies past storeys that do not draw it. */
  here?: RVertical;
  below?: ShaftStop;
  above?: ShaftStopAbove;
  /** One statement (a component's, called on each) draws this stop and another of the shaft, so an edit to it
   *  changes both. */
  shared?: true;
}

/** What {@link shaftNeighbours} reads of one storey. */
export interface NeighbourStorey {
  level: number;
  ir: ResolvedPlan;
}

/**
 * For each of `levels` (ascending), by run id, the nearest storey below and the nearest above that draw that id.
 * Identity only, by the first run of an id on a storey, as `verticalConnections` reads it. An id with one stop has
 * no entry. One pass over the runs, however many storeys a shaft passes.
 */
export function shaftNeighbours(levels: readonly NeighbourStorey[]): Array<Map<string, ShaftNeighbours>> {
  const out = levels.map(() => new Map<string, ShaftNeighbours>());
  const last = new Map<string, { i: number; run: RVertical }>();
  // The first storey each statement draws a run on.
  const written = new Map<string, number>();
  const of = (i: number, id: string): ShaftNeighbours => {
    const n = out[i]!.get(id) ?? {};
    out[i]!.set(id, n);
    return n;
  };
  levels.forEach(({ level, ir }, i) => {
    for (const run of verticalsOf(ir)) {
      const from = last.get(run.id);
      if (from?.i === i) continue;
      last.set(run.id, { i, run });
      const at = run.span && `${run.span.start}-${run.span.end} ${run._file ?? ""} ${run.id}`;
      const first = at ? written.get(at) : undefined;
      if (first !== undefined) {
        of(first, run.id).shared = true;
        of(i, run.id).shared = true;
      } else if (at) written.set(at, i);
      if (!from) continue;
      if (i !== from.i + 1) of(from.i, run.id).here = from.run;
      const low = levels[from.i]!;
      of(i, run.id).below = { level: low.level, run: from.run };
      of(from.i, run.id).above =
        i === from.i + 1
          ? { level, run, rise: low.ir.storeyHeight }
          : {
              level,
              run,
              rise: atMicron(ir.elevation - low.ir.elevation),
              skips: { first: levels[from.i + 1]!.level, last: levels[i - 1]!.level },
            };
    }
  });
  return out;
}

/** The stop above that the `dir up` stair `v` climbs to, or undefined: none, or one that is no stair. */
export const climbsTo = (v: RVertical, near: ShaftNeighbours | undefined): ShaftStopAbove | undefined =>
  v.kind === "stair" && v.dir === "up" && near?.above?.run.kind === "stair" ? near.above : undefined;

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

/** How far up `v` climbs from the storey `ir`, mm: to its next stop, else the storey height. */
export const climbRise = (v: RVertical, ir: ResolvedPlan, near: ShaftNeighbours | undefined): number =>
  climbsTo(v, near)?.rise ?? ir.storeyHeight;
