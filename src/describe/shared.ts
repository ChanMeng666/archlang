/**
 * The leaf helpers the per-kind summary builders share: {@link r2} and {@link r3} (round to 2 and 3 decimals) and
 * {@link instanceOf} (the spreadable instance stamp). Moved verbatim from `src/describe.ts`.
 *
 * Pure; imports nothing at runtime.
 */

import { roundAway } from "../num-format.js";

/** Round to 2 decimals, deterministically (avoids float drift in output). */
export const r2 = (n: number): number => roundAway(n * 100) / 100;

/** Round a height to 0.001 mm, never to a negative zero. */
export const r3 = (n: number): number => roundAway(n * 1000) / 1000 + 0;

export function instanceOf(e: { _instance?: string; _component?: string }): {
  instance?: string;
  component?: string;
} {
  return e._instance === undefined ? {} : { instance: e._instance, component: e._component };
}
