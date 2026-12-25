/**
 * Which side of the building a dimension line reads on, for `lint()`.
 * Apart because the playground's compiler chunk takes whole files (`src/compile-path.ts`), and no compile reads this.
 */
import type { Point } from "../ast.js";
import { sub, add, mul, unit, normal } from "../geometry.js";
import type { Bounds, DimLike } from "../geometry.js";

/**
 * Midpoint of the line a `dim` actually DRAWS: the midpoint of what it measures,
 * pushed `offset` along the LEFT normal of from→to. The endpoints themselves are
 * no use for which side the offset threw it — a dimension legitimately runs corner to
 * corner and so sits ON the building's edges.
 */
export function dimLineMid(dm: DimLike): Point {
  const off = mul(normal(unit(sub(dm.to, dm.from))), dm.offset);
  return add({ x: (dm.from.x + dm.to.x) / 2, y: (dm.from.y + dm.to.y) / 2 }, off);
}

/** The same dimension with its two endpoints exchanged — exactly what the
 *  `W_DIM_INSIDE` fix writes, expressed as geometry so it can be evaluated
 *  BEFORE the fix is offered. Reversing from→to negates the left normal, so the
 *  drawn line mirrors across the measured segment. */
export const dimSwapped = (dm: DimLike): DimLike => ({ from: dm.to, to: dm.from, offset: dm.offset });

/** Margin (mm) the drawn line must clear the room-extents box by to count as outside. */
const DIM_INSIDE_EPS = 1;

/** The building a dimension annotates: the box of its room extents, and whether a point stands on a
 *  room's floor or in a wall. The box alone also holds the notch of an L-shaped house and a courtyard. */
export interface DimBuilding {
  box: Bounds;
  holds(p: Point): boolean;
}

/** Does this dimension's drawn LINE (not its witness lines) read inside the building it annotates: its
 *  middle, a quarter or an eighth point past the box's edges, and on a floor or in a wall? A line from one
 *  wing of a U-shaped house to the other has its middle in the court and its ends on the two floors; the
 *  eighths read wings narrower than a quarter of it. */
export function dimReadsInside(dm: DimLike, { box, holds }: DimBuilding): boolean {
  const mid = dimLineMid(dm);
  const along = (t: number): Point => add(mid, mul(sub(dm.to, dm.from), t));
  return [0, -0.25, 0.25, -0.375, 0.375]
    .map(along)
    .some(
      (p) =>
        p.x > box.minX + DIM_INSIDE_EPS &&
        p.x < box.maxX - DIM_INSIDE_EPS &&
        p.y > box.minY + DIM_INSIDE_EPS &&
        p.y < box.maxY - DIM_INSIDE_EPS &&
        holds(p),
    );
}

/**
 * Start/end angles (in degrees) of the **minor** arc from `start` to `end` about
 * `center`, in CAD orientation (Y up, counter-clockwise positive — the opposite
 * of the screen's Y-down space these points live in). Returned ordered so the
 * swept arc is the shorter one. Backends that emit native arcs (e.g. DXF `ARC`)
 * use this so the trig lives here, not in the serializer.
 */
export function minorArcDegrees(center: Point, start: Point, end: Point): [number, number] {
  const deg = (p: Point): number => (Math.atan2(-(p.y - center.y), p.x - center.x) * 180) / Math.PI;
  const a1 = deg(start);
  const a2 = deg(end);
  const ccw = (((a2 - a1) % 360) + 360) % 360;
  return ccw <= 180 ? [a1, a2] : [a2, a1];
}
