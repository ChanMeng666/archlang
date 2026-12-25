/**
 * The step counts only the pair rules and their fixes read.
 * Apart because the playground takes whole files (`src/compile-path.ts`, `src/describe-path.ts`), and no first render reads this.
 */

import { RING_READS_PER_STEP } from "../geometry/polygon.js";

/** The steps `reads` plain comparisons cost: 14 to a step, as the ring reads are charged. */
export const pairReads = (reads: number): number => Math.ceil(reads / RING_READS_PER_STEP);

/** The steps one reported overlap costs: a diagnostic is made and kept, where a pair apart is one comparison. */
export const PAIR_WARNING_STEPS = 20;
