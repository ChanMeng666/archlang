/**
 * The leaf helpers the per-kind summary builders share: {@link r2} and `r3` (round to 2 and 3 decimals) and
 * `instanceOf` (the spreadable instance stamp). Moved verbatim from `src/describe.ts`.
 *
 * Pure; imports nothing at runtime.
 */

import { roundAway } from "../num-format.js";

/** Round to 2 decimals, deterministically (avoids float drift in output). */
export const r2 = (n: number): number => roundAway(n * 100) / 100;
