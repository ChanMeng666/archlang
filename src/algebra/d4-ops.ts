/**
 * The operations of the square's symmetry group that only lint and the symmetry fact use.
 * Apart because the playground takes whole files (`src/compile-path.ts`, `src/describe-path.ts`), and no first render reads this.
 */
import { type QuarterTurn, type D4, at, backVectorOfDeg, degOfBackVector } from "./d4.js";
import { applyVec } from "./d4-letters.js";

/** The inverse: a rotation turns back; every reflection is its own inverse. */
export function inverse(g: D4): D4 {
  return g.f ? g : at(((4 - g.k) % 4) as QuarterTurn, 0);
}

/** `+1` for a rotation, `−1` for a reflection. */
export function det(g: D4): 1 | -1 {
  return g.f ? -1 : 1;
}

/** The quarter-turn a fixture turned `d` faces after `g`: its back vector pushed through. */
export function actOnQuarterTurn(g: D4, d: number | undefined): 0 | 90 | 180 | 270 {
  return degOfBackVector(applyVec(g, backVectorOfDeg(d ?? 0)));
}

/**
 * The product `g · h` — apply `h` first, then `g`. In normal form, from
 * `Fx · R^b = R^(−b) · Fx`: `R^a Fx^f · R^b Fx^e = R^(a ± b) · Fx^(f ⊕ e)`.
 */
export function compose(g: D4, h: D4): D4 {
  const b = g.f ? (4 - h.k) % 4 : h.k;
  return at(((g.k + b) % 4) as QuarterTurn, (g.f ^ h.f) as 0 | 1);
}
