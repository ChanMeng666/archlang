/**
 * Helpers of the rows `describe()` writes.
 * Apart from `./shared.ts` because the playground's compiler chunk takes whole files (`src/compile-path.ts`), and the caption reads only that one.
 */
import { roundAway } from "../num-format.js";

/** Round a height to 0.001 mm, never to a negative zero. */
export const r3 = (n: number): number => roundAway(n * 1000) / 1000 + 0;

export function instanceOf(e: { _instance?: string; _component?: string }): {
  instance?: string;
  component?: string;
} {
  return e._instance === undefined ? {} : { instance: e._instance, component: e._component };
}
