/**
 * Which storey a stair climbs to (card RM9.576), read from what the core says of it: `Stair.climb`, written
 * from the core's `stairClimbs` (`climbsTo`, `src/lint/shaft-neighbours.ts`: the figure `lint()` judges the
 * risers on and `describe --facts stairs` gives, and the one a door on a landing stands at). A storey between
 * that the core passes is passed here, so the climb is one flight of stairs over the whole height. Nothing here
 * works a climb out: a stair without the fact climbs to the next storey.
 */

import type { Level } from "../scene3d/types.js";

/** Per storey, by number, its index; and per storey the ids a climb from further down arrives with. */
interface Climbs {
  index: Map<number, number>;
  /** `arrivals[k]`: the ids of the stairs whose climb ends on `levels[k]`, each with the storey it starts on. */
  arrivals: Array<Map<string, number>>;
}

const read = new WeakMap<readonly Level[], Climbs>();

function climbsOf(levels: readonly Level[]): Climbs {
  let all = read.get(levels);
  if (!all) {
    const index = new Map(levels.map((lv, i) => [lv.level, i] as const));
    const arrivals = levels.map(() => new Map<string, number>());
    levels.forEach((lv, i) => {
      for (const s of lv.stairs) {
        const k = s.climb && index.get(s.climb.to);
        if (k !== undefined && k > i) arrivals[k]?.set(s.id, i);
      }
    });
    all = { index, arrivals };
    read.set(levels, all);
  }
  return all;
}

/** The index of the storey the stair `id` of `levels[at]` climbs to as the core reads it, or undefined. */
export function stopAbove(levels: readonly Level[], at: number, id: string): number | undefined {
  const climb = levels[at]?.stairs.find((s) => s.id === id)?.climb;
  const k = climb && climbsOf(levels).index.get(climb.to);
  return k !== undefined && k > at ? k : undefined;
}

/** Whether a climb of the stair `id` that starts under `levels[at]` arrives on `levels[at + 1]`. */
export function climbsFromLower(levels: readonly Level[], at: number, id: string): boolean {
  const from = climbsOf(levels).arrivals[at + 1]?.get(id);
  return from !== undefined && from < at;
}

/** The index of the storey a climb of the stair `id` arriving on `levels[k]` starts on, or undefined. */
export function climbFrom(levels: readonly Level[], k: number, id: string): number | undefined {
  return climbsOf(levels).arrivals[k]?.get(id);
}
