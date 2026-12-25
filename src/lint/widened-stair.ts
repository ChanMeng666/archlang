/**
 * The floor a turning stair takes once its flights are widened, for the walk `W_PATH_TOO_NARROW` measures
 * again before it says a wider stair lets the walk clear (card RM9.491).
 *
 * The plan does not say which side a flight grows on, so the stair is read as standing on all the floor
 * either choice could take: the first flight, which a person boards, grows by what it lacks on both sides,
 * and every other piece by what the flights beside each other lack together, away from the first flight where
 * it stands beside it. That holds where every flight to widen runs along the first. One that runs across it
 * pushes the landing out, and the foot with it, by an amount and to a place the plan does not give: such a
 * stair is `"unproved"`, and the hint promises nothing.
 *
 * Reads only the pieces of one stair, of which it has at most a few, once per re-measure
 * (`MAX_ATTRIBUTION_MEASURES`); there is no loop over the storey, so nothing here is metered.
 */

import type { RDoor, RStair, RStairPiece } from "../ir.js";
import { verticalRect } from "../vertical.js";

type Foot = NonNullable<RDoor["_foot"]>;

/** Stair `v`, boarded at `foot`, with every flight at least `want` across; `null` when it already is, and
 *  `"unproved"` when where it would stand cannot be told. */
export function widenedStair(v: RStair, foot: Foot, want: number): { stair: RStair; foot: Foot } | "unproved" | null {
  const { flights, landings } = v;
  if (!flights?.length || !landings) return null;
  // The axis the first flight is wide along.
  const axis = foot.edge === "top" || foot.edge === "bottom" ? "x" : "y";
  const deep = axis === "x" ? "w" : "h";
  // What the flights lack, one stretch of the axis counted once however many flights share it.
  let lack = 0;
  const seen = new Set<string>();
  for (const { at, size, tail } of flights) {
    const along = tail === "top" || tail === "bottom" ? "x" : "y";
    const short = Math.max(0, want - size[along === "x" ? "w" : "h"]);
    if (along !== axis) {
      if (short > 0) return "unproved";
      continue;
    }
    const key = `${at[axis]}|${size[deep]}`;
    if (!seen.has(key)) lack += short;
    seen.add(key);
  }
  if (lack === 0) return null;
  const own = verticalRect(foot);
  const grow = <P extends RStairPiece>(p: P): P => {
    const r = verticalRect(p);
    let [lo, hi] = [r[axis], r[axis] + r[deep]];
    if (p.at.x === foot.at.x && p.at.y === foot.at.y) {
      const by = Math.max(0, want - r[deep]);
      [lo, hi] = [lo - by, hi + by];
    } else {
      // Beside the first flight, the edge toward it stays.
      const [after, before] = [lo >= own[axis] + own[deep], hi <= own[axis]];
      [lo, hi] = [after ? lo : lo - lack, before ? hi : hi + lack];
    }
    return { ...p, at: { ...p.at, [axis]: lo }, size: { ...p.size, [deep]: hi - lo } };
  };
  // Read by its pieces alone, as every walk reads a turning stair: `at` and `size`, the box round them, stay.
  const stair = { ...v, width: Math.max(v.width, want), flights: flights.map(grow), landings: landings.map(grow) };
  return { stair, foot: { ...foot, ...grow({ at: foot.at, size: foot.size }) } };
}
