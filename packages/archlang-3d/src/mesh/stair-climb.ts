/**
 * Which storey a stair climbs to (card RM9.576): the nearest one above that draws a stair of its id. A storey
 * between that draws none is passed, so the climb is one flight of stairs over the whole height, as the core
 * reads it (`climbRise`, `src/lint/shaft-neighbours.ts`: the figure `lint()` judges the risers on and
 * `describe --facts stairs` gives, and the one a door on a landing stands at). The height is the difference
 * of the two storeys' `elevation`, which is the core's own sum of the storey heights between them.
 *
 * Scene3D carries stairs alone. Where a lift or an escalator of the same id stands on a storey between, the
 * core stops the climb there, and this reading does not: the core warns about such an id (`W_STAIR_UNMATCHED`).
 */

import type { Level } from "../scene3d/types.js";

/** Per storey, the ids of its stairs, each with whether one of that id is `dir up`: read once a building. */
const drawn = new WeakMap<readonly Level[], Array<Map<string, boolean>>>();

function stops(levels: readonly Level[]): Array<Map<string, boolean>> {
  let all = drawn.get(levels);
  if (!all) {
    all = levels.map((lv) => {
      const ids = new Map<string, boolean>();
      for (const s of lv.stairs) ids.set(s.id, ids.get(s.id) === true || s.dir === "up");
      return ids;
    });
    drawn.set(levels, all);
  }
  return all;
}

/** The index of the nearest storey above `levels[at]` that draws a stair `id`, or undefined. */
export function stopAbove(levels: readonly Level[], at: number, id: string): number | undefined {
  const all = stops(levels);
  for (let i = at + 1; i < all.length; i++) if (all[i]?.has(id)) return i;
  return undefined;
}

/**
 * Whether the `dir down` stair `id` of `levels[at + 1]` is the head of a climb that starts under `levels[at]`:
 * that storey draws no stair of the id, and the nearest one below that does draws it `dir up`.
 */
export function climbsFromLower(levels: readonly Level[], at: number, id: string): boolean {
  const all = stops(levels);
  for (let i = at; i >= 0; i--) {
    const up = all[i]?.get(id);
    if (up !== undefined) return i < at && up;
  }
  return false;
}
