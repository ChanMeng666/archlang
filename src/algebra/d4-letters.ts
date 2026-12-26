/**
 * The square's symmetries on sides and compass letters.
 * Apart because the playground takes whole files (`src/compile-path.ts`), and only `describe()` and lint read this.
 */
import {
  type D4,
  LETTER_SIDE,
  type Letter,
  MATRICES,
  SIDE_LETTER,
  SIDE_NORMAL,
  type Side,
  at,
  sideOfNormal,
} from "./d4.js";

/** The half-turn `R²` — the map that sends every side and letter to its opposite. */
export const D4_HALF_TURN: D4 = at(2, 0);

/** The page letter `l` becomes under `g`. */
export function actOnLetter(g: D4, l: Letter): Letter {
  return SIDE_LETTER[actOnSide(g, LETTER_SIDE[l])];
}

/** The side `s` becomes under `g`: its normal pushed through the matrix, read back. */
export function actOnSide(g: D4, s: Side): Side {
  return sideOfNormal(applyVec(g, SIDE_NORMAL[s]))!;
}

/** Act on a vector by the element's matrix. */
export function applyVec(g: D4, v: { x: number; y: number }): { x: number; y: number } {
  const [a, b, c, d] = MATRICES[4 * g.f + g.k]!;
  return { x: a * v.x + b * v.y, y: c * v.x + d * v.y };
}
