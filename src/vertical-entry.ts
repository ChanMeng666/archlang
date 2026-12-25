/**
 * The sides a run is entered across, for the walks (`src/vertical-links.ts`).
 * Apart because the playground takes whole files (`src/compile-path.ts`), and no drawing reads them.
 */
import type { RectEdge } from "./fixture-orientation.js";
import { oppositeSide } from "./algebra/d4.js";
import { type RVertical, tailEdge } from "./vertical.js";

/**
 * The footprint edge(s) a run is entered across — the arrow's tail for a stair, BOTH
 * narrow ends for an escalator (you step on at one end and off at the other), the south
 * edge for a lift car (its conventional side: `liftSidesAmong` reads the one with floor in
 * front). These are the sides on which the nav grid's body-radius halo is suppressed, so the landing you cross to reach the run stays walkable.
 */
export function entryEdges(v: RVertical): RectEdge[] {
  const tail = tailEdge(v);
  if (v.kind === "escalator") return [tail, oppositeSide(tail)];
  return [tail];
}
