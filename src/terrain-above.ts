/**
 * How far the ground stands above a level, as `describe()` prints it (`./terrain.ts` reads the ground).
 * Apart because the playground's compiler chunk takes whole files (`src/compile-path.ts`), and no drawing reads this.
 */
import type { Ratio } from "./terrain.js";
import { dyadic, round3 } from "./terrain-numbers.js";

/** `max(0, ground_max − elevation)`, from the exact maximum and the elevation's exact binary value,
 *  rounded once (half to even, to 0.001 mm). */
export const embedmentOf = (max: Ratio, elevation: number): number => Math.max(0, groundAbove(max, elevation));

/** `ground − level`, signed, exact and rounded once as {@link embedmentOf}. */
export function groundAbove(ground: Ratio, level: number): number {
  const e = dyadic(level);
  const scale = 1n << BigInt(e.k);
  return round3({ n: ground.n * scale - e.m * ground.d, d: ground.d * scale });
}
