/**
 * Each run's neighbouring stops, storey by storey ({@link shaftNeighbours}), and the climb of a `dir up` stair
 * read from them: how far up it goes ({@link climbRise}) and whether it goes anywhere at all ({@link endsHere}).
 *
 * One reading for `lint()` (`BuildingContext.shaftNeighbours`) and for `describe --facts stairs`, so the riser
 * the fact gives is the riser the stair rules judge.
 */

import { atMicron } from "../datum.js";
import type { ResolvedPlan } from "../ir.js";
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

/** How far up `v` climbs from the storey `ir`, mm: to its next stop, else the storey height. */
export const climbRise = (v: RVertical, ir: ResolvedPlan, near: ShaftNeighbours | undefined): number =>
  climbsTo(v, near)?.rise ?? ir.storeyHeight;

/** How far a `dir up` stair climbs ({@link stairClimbs}): the storey it arrives on and the height to it, mm. */
export interface StairClimb {
  to: number;
  rise: number;
}

/**
 * Per storey of `levels` (ascending), by id, the climb of the `dir up` stair that has a stair for its next stop
 * above: {@link climbsTo} for a reader outside the core (the 3D preview), so it builds the climb `lint()` judges
 * and a door on a landing stands on. A stair with no entry climbs its own storey.
 */
export function stairClimbs(levels: readonly NeighbourStorey[]): Array<Map<string, StairClimb>> {
  const near = shaftNeighbours(levels);
  return levels.map(({ ir }, i) => {
    const out = new Map<string, StairClimb>();
    // The first run of an id on a storey is its stop there, as `shaftNeighbours` reads it.
    const seen = new Set<string>();
    for (const v of verticalsOf(ir)) {
      const to = seen.has(v.id) ? undefined : climbsTo(v, near[i]!.get(v.id));
      seen.add(v.id);
      if (to) out.set(v.id, { to: to.level, rise: to.rise });
    }
    return out;
  });
}

/**
 * Is `v` a stair drawn `dir up` on the last stop of its shaft: it comes up from a storey below, and no storey above
 * draws it? Nothing drawn is climbed from here, so no check measures that climb. A stair drawn on one storey alone
 * is not one: it is `W_STAIR_UNMATCHED`, and it climbs its storey.
 */
export const endsHere = (v: RVertical, near: ShaftNeighbours | undefined): boolean =>
  v.kind === "stair" && v.dir === "up" && near?.below?.run.kind === "stair" && near.above === undefined;
