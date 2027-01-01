/**
 * The low end of a rising stair: what of it stands in the way at floor level, and what a person passes under.
 * The stair rules (`src/lint/rules/stairs.ts`) and the width a door from outside is left
 * (`src/analyze/entrance-left.ts`) read it here.
 */
import type { RectEdge } from "./fixture-orientation.js";
import type { BBox } from "./geometry/rect.js";
import { VERTEX_EPS } from "./geometry/polygon.js";
import type { RStair } from "./ir.js";
import { drawnTreads, landingRisers, risersBelow } from "./stair-rise.js";
import { flightsOf, isBlockStair, piecesOf, tailEdge, verticalRect } from "./vertical.js";
import { flightRun } from "./vertical-reach.js";

/** The clear headroom over a flight and its landings: Approved Document K (2013) 1.11 and
 *  Diagram 1.3, "at least 2m" [V]. What a person walking beside a rising flight passes under. */
export const STAIR_HEADROOM_MM = 2000;

/** What of a rising stair stands in the way, in risers: each flight climbs its own number of them evenly over
 *  its run, and the first `reach` risers of the climb stand in the way, with the landings below that height. */
export function lowByRisers(v: RStair, reach: number): Array<BBox | null> {
  const pieces = piecesOf(v);
  const treads = drawnTreads(v);
  const after = risersBelow(v);
  const over = landingRisers(v);
  return flightsOf(v).flatMap((flight, i) => {
    const run = flightRun(flight);
    const foot = i === 0 ? 0 : after[i - 1]! + over[i - 1]!;
    const deep = Math.min(run, (run * (reach - foot)) / (treads[i]! + 1));
    const low = deep > VERTEX_EPS ? lowEnd(verticalRect(flight), tailEdge(flight), deep) : null;
    if (i === (isBlockStair(v) ? v.landings.length : 0)) return [low];
    return [low, reach - after[i]! > VERTEX_EPS ? pieces[i * 2 + 1]! : null];
  });
}

/** The `reach` of `r` nearest edge `tail`, the end a flight rises from. */
export function lowEnd(r: BBox, tail: RectEdge, reach: number): BBox {
  switch (tail) {
    case "bottom":
      return { x: r.x, y: r.y + r.h - reach, w: r.w, h: reach };
    case "top":
      return { x: r.x, y: r.y, w: r.w, h: reach };
    case "right":
      return { x: r.x + r.w - reach, y: r.y, w: reach, h: r.h };
    case "left":
      return { x: r.x, y: r.y, w: reach, h: r.h };
  }
}
