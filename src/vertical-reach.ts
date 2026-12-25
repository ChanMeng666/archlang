/**
 * Where a stair's flights turn and which storeys are entered from below, for `lint()` and `describe()`.
 * Apart because the playground's compiler chunk takes whole files (`src/compile-path.ts`), and no compile reads this.
 */
import type { RDoor, RStair } from "./ir.js";
import { isBlockStair, endRun, flightsOf, runAxis, travelVector } from "./vertical.js";
import { escalatorTravels } from "./vertical-links.js";
import type { RVertical, RBlockStair, StairTurn } from "./vertical.js";
import type { VerticalLevelInput, VerticalConnection } from "./vertical-links.js";

/** Does a flight of `v` write its `risers`? False on every stair that leaves them to its run. */
export const writesRisers = (v: RVertical): boolean => isBlockStair(v) && v.flights.some((f) => f.risers !== undefined);

/** A flight's length along its run. */
export function flightRun(f: RVertical): number {
  return runAxis(f) === "y" ? f.size.h : f.size.w;
}

/** The turn from climbing flight `a` to climbing flight `b`: read from carried geometry, so a
 *  reflection swaps left and right, and from two travels that a stop coming down reverses together,
 *  so it is the same fact on every storey. */
function turnBetween(a: RVertical, b: RVertical): StairTurn {
  const u = travelVector(a);
  const v = travelVector(b);
  const cross = u.x * v.y - u.y * v.x;
  if (cross !== 0) return cross > 0 ? "right" : "left";
  return u.x * v.x + u.y * v.y > 0 ? "none" : "half";
}

/** The quarter turns from climbing flight `a` to climbing flight `b` of one stop, to the right positive. A half
 *  turn goes to the side the second flight lies on. */
function quartersBetween(a: RStair, b: RStair): number {
  const turn = turnBetween(a, b);
  if (turn !== "half") return turn === "right" ? 1 : turn === "left" ? -1 : 0;
  const u = travelVector(a);
  const side =
    u.x * (b.at.y + b.size.h / 2 - a.at.y - a.size.h / 2) - u.y * (b.at.x + b.size.w / 2 - a.at.x - a.size.w / 2);
  // A stop coming down travels against the climb.
  return 2 * Math.sign(a.dir === "up" ? side : -side);
}

/**
 * Block stair `v`'s turn at each landing, climbing, and over the whole of it (`whole`): how its last flight climbs
 * from its first, or the way it is stepped off where it ends on winders. Where the two run square to each other the
 * side is the one the climb turned to in all, so a stair round a square well with three left turns is `left`, though
 * its last flight lies to the right of its first (RM9.568). A full round is `none`: the two run the same way.
 */
export function stairTurns(v: RBlockStair): { landings: StairTurn[]; whole: StairTurn } {
  const end = endRun(v);
  const fs = end ? [...flightsOf(v), end] : flightsOf(v);
  const ends = turnBetween(fs[0]!, fs[fs.length - 1]!);
  const quarters = v.landings.reduce((n, _, i) => n + quartersBetween(fs[i]!, fs[i + 1]!), 0);
  return {
    landings: v.landings.map((_, i) => turnBetween(fs[i]!, fs[i + 1]!)),
    whole: ends === "half" || ends === "none" || quarters === 0 ? ends : quarters > 0 ? "right" : "left",
  };
}

/**
 * The storeys a shaft arrives on from a storey below that has a door from the ground of its own
 * (`hasWayIn`: a main-entrance candidate, `src/analyze/entrance.ts`). A basement with no
 * such door does not make the floor above it an upper storey; a walk-out basement does. A shaft
 * arrives only the way it carries: a storey joined to the one below by an escalator that runs down
 * (`dir down` at both its stops) is not entered by it ({@link escalatorTravels}, RM1.3e).
 * Otherwise identity only, like `verticalConnections`. Such a storey names no main
 * entrance (`src/analyze/entrance.ts`, basis `upper-storey`): an exterior door up there opens
 * onto a deck, a terrace or a balcony, not the ground. This is the identity fact; where a person
 * arrives on a storey with no door from the ground at all is its arrival rooms (PS0.3).
 */
export function levelsEnteredFromBelow(
  levels: readonly VerticalLevelInput[],
  connections: readonly VerticalConnection[],
  hasWayIn: (level: number) => boolean,
): ReadonlySet<number> {
  const out = new Set<number>();
  // Asked once per storey: the answer builds that storey's access graph.
  const known = new Map<number, boolean>();
  const wayIn = (level: number): boolean => {
    const seen = known.get(level);
    if (seen !== undefined) return seen;
    const v = hasWayIn(level);
    known.set(level, v);
    return v;
  };
  for (const c of connections) {
    const travel = escalatorTravels(levels, c);
    // Climbing the stops in level order: is anyone who came in at a lower one still aboard here?
    let aboard = false;
    c.levels.forEach((l, i) => {
      if (i > 0 && travel?.[i - 1] === "down") aboard = false;
      if (aboard) out.add(l);
      aboard ||= wayIn(l);
    });
  }
  return out;
}

/** Do two doors stand on one level: both on the storey's floor, or both on one landing of one stair
 *  (`door … on <stair>.landing`)? Leaves on different levels are not compared, nor is what stands on
 *  the floor with a door that has an `on`. */
export const sameStanding = (a: Pick<RDoor, "on">, b: Pick<RDoor, "on">): boolean =>
  a.on?.stair === b.on?.stair && a.on?.landing === b.on?.landing;
