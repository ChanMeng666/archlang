/**
 * The plan of an `outdoor` surface's `steps` (card RM9.432): the flight outside the side it leaves, tread by tread.
 * A surface that carries steps is always a rectangle square to the page (the core refuses the clause on a polygon).
 * A leaf with no core value import. The heights are the core's (`OutdoorSteps.drop`); nothing here works one out.
 */
import type { Outdoor, OutdoorSteps, Polygon, Um } from "./types.js";

/** The strip from `near` to `far` (µm) out from the side of `surface` the steps leave, over its full width. */
function strip(surface: Polygon, side: OutdoorSteps["side"], near: Um, far: Um): Polygon {
  const xs = surface.outer.map((p) => p[0]);
  const ys = surface.outer.map((p) => p[1]);
  let [x0, y0, x1, y1] = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  if (side === "left") [x0, x1] = [x0 - far, x0 - near];
  else if (side === "right") [x0, x1] = [x1 + near, x1 + far];
  else if (side === "top") [y0, y1] = [y0 - far, y0 - near];
  else [y0, y1] = [y1 + near, y1 + far];
  return {
    outer: [
      [x0, y0],
      [x1, y0],
      [x1, y1],
      [x0, y1],
    ],
  };
}

/** The whole flight's plan, outside the surface. */
export const flightPlan = (surface: Polygon, s: OutdoorSteps): Polygon => strip(surface, s.side, 0, s.run);

/** The treads' plans, the one at the surface first: `risers - 1` of them, meeting at whole micrometres. */
export function treadPlans(surface: Polygon, s: OutdoorSteps): Polygon[] {
  const n = s.risers - 1;
  const at = (k: number): Um => Math.round((s.run * k) / n);
  return Array.from({ length: n }, (_, k) => strip(surface, s.side, at(k), at(k + 1)));
}

/** The surface and its steps as one rectangle: the flight is as wide as the side it leaves. */
export function withFlight(surface: Polygon, s: OutdoorSteps): Polygon {
  const all = [...surface.outer, ...flightPlan(surface, s).outer];
  const xs = all.map((p) => p[0]);
  const ys = all.map((p) => p[1]);
  const [x0, y0, x1, y1] = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  return {
    outer: [
      [x0, y0],
      [x1, y0],
      [x1, y1],
      [x0, y1],
    ],
  };
}

/** What a surface covers of the plan, its steps with it. */
export const outdoorReach = (o: Pick<Outdoor, "polygon" | "steps">): Polygon =>
  o.steps ? withFlight(o.polygon, o.steps) : o.polygon;
