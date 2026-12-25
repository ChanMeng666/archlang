/**
 * A keep's half-lattice count as the number a fact carries.
 * Apart because the playground takes whole files (`src/compile-path.ts`), and no drawing reads one.
 */
import { fmtHalfLattice } from "./num-format.js";

/** A half-lattice count as the JSON number of its exact decimal. */
export const mmNumber = (h: number): number => Number(fmtHalfLattice(h));
