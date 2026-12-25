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
 * no use for this — a dimension legitimately runs corner to corner and so sits ON
 * the building's edges; the midpoint is what answers which side the offset threw it.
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

/** Does this dimension's drawn LINE (not its witness lines) read inside `box`,
 *  the room extents of the building it annotates? */
export function dimReadsInside(dm: DimLike, box: Bounds): boolean {
  const p = dimLineMid(dm);
  return (
    p.x > box.minX + DIM_INSIDE_EPS &&
    p.x < box.maxX - DIM_INSIDE_EPS &&
    p.y > box.minY + DIM_INSIDE_EPS &&
    p.y < box.maxY - DIM_INSIDE_EPS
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
