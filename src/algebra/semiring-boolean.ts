/**
 * The semiring of plain reachability (`./semiring.ts` lists the three).
 * Apart because the playground takes whole files (`src/compile-path.ts`), and no drawing reads this.
 */
import type { OrderedSemiring } from "./semiring.js";

/** Reachability: is there a path at all? */
export const BOOLEAN: OrderedSemiring<boolean> = {
  zero: false,
  one: true,
  plus: (a, b) => a || b,
  times: (a, b) => a && b,
  compare: (a, b) => (a === b ? 0 : a ? -1 : 1),
};
