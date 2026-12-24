/**
 * The floor a turning stair takes once its flights are widened, for the walk `W_PATH_TOO_NARROW` measures
 * again before it says a wider stair lets the walk clear (card RM9.491).
 *
 * The plan does not say which side a flight grows on, so the stair is read as standing on all the floor
 * either choice could take: the first flight, which a person boards, grows by what it lacks on both sides,
 * and every other piece by what the flights across that axis lack together, away from the first flight where
 * it stands beside it. A walk that clears this stair is not stopped by the one the author draws; one that
 * does not is left unproved, and the hint promises nothing.
 *
 * Charges the step meter two reads a piece before it makes them: linear in the stair's pieces, of which a
 * stair has at most a few; no loop over the storey.
 */

import { chargeSteps } from "../expr.js";
import type { RDoor, RStair, RStairPiece } from "../ir.js";
import { rectOfPiece } from "../stair-rise.js";

type Foot = NonNullable<RDoor["_foot"]>;

/** Stair `v`, boarded at `foot`, with every flight at least `want` across; `null` when it already is. */
export function widenedStair(v: RStair, foot: Foot, want: number): { stair: RStair; foot: Foot } | null {
  const { flights, landings } = v;
  if (!flights?.length || !landings) return null;
  chargeSteps(2 * (flights.length + landings.length));
  // What the flights across each axis lack, one stretch of the axis counted once however many flights share it.
  const lack = { x: 0, y: 0 };
  const seen = new Set<string>();
  for (const { at, size, tail } of flights) {
    const [axis, lo, across] =
      tail === "top" || tail === "bottom" ? (["x", at.x, size.w] as const) : (["y", at.y, size.h] as const);
    const key = `${axis}|${lo}|${across}`;
    if (seen.has(key)) continue;
    seen.add(key);
    lack[axis] += Math.max(0, want - across);
  }
  if (lack.x === 0 && lack.y === 0) return null;
  const footAxis = foot.edge === "top" || foot.edge === "bottom" ? "x" : "y";
  const own = rectOfPiece(foot);
  const grow = <P extends RStairPiece>(p: P): P => {
    const first = p.at.x === foot.at.x && p.at.y === foot.at.y;
    const r = rectOfPiece(p);
    const span = (axis: "x" | "y"): [number, number] => {
      const deep = axis === "x" ? "w" : "h";
      const [lo, hi] = [r[axis], r[axis] + r[deep]];
      if (first) {
        const by = axis === footAxis ? Math.max(0, want - r[deep]) : 0;
        return [lo - by, hi + by];
      }
      const beside = axis === footAxis;
      return [
        beside && lo >= own[axis] + own[deep] ? lo : lo - lack[axis],
        beside && hi <= own[axis] ? hi : hi + lack[axis],
      ];
    };
    const [[x0, x1], [y0, y1]] = [span("x"), span("y")];
    return { ...p, at: { x: x0, y: y0 }, size: { w: x1 - x0, h: y1 - y0 } };
  };
  // Read by its pieces alone, as every walk reads a turning stair: `at` and `size`, the box round them, stay.
  const stair = { ...v, width: Math.max(v.width, want), flights: flights.map(grow), landings: landings.map(grow) };
  return { stair, foot: { ...foot, ...grow({ at: foot.at, size: foot.size }) } };
}
