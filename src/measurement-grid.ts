/** Decision coordinates only. Like clear spans, use 0.000001 mm ticks.
 * Coordinate differences within MODEL_RANGE_MM fit exactly in a number.
 * Their products need bigint. The caller pays for the edges before reading them. */
import type { Point } from "./ast.js";
import { roundAway } from "./num-format.js";

export const measurementTick = (mm: number): number => roundAway(mm * 1e6);

/** Twice the signed triangle area, in square ticks relative to a common origin. */
export function gridCross(o: Point, a: Point, b: Point): bigint {
  const x = measurementTick(o.x);
  const y = measurementTick(o.y);
  return (
    BigInt(measurementTick(a.x) - x) * BigInt(measurementTick(b.y) - y) -
    BigInt(measurementTick(b.x) - x) * BigInt(measurementTick(a.y) - y)
  );
}

/** Twice the unsigned area. The first and last edges give zero at this origin. */
export function twiceGridArea(ring: readonly Point[]): bigint {
  let twice = 0n;
  for (let i = 2; i < ring.length; i++) twice += gridCross(ring[0]!, ring[i - 1]!, ring[i]!);
  return twice < 0n ? -twice : twice;
}
