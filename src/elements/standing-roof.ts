/**
 * Which roofs stand overhead, for the clear-height readers.
 * Apart because the playground takes whole files (`src/compile-path.ts`, `src/describe-path.ts`), and no first render reads this.
 */
import type { ResolvedElement, RRoof } from "../ir.js";

/** Only these roofs can stand overhead, even as outlines. Keep every roof in the resolved
 * plan for drawing and for the windows that come out with it. */
export function standingRoof(e: ResolvedElement): e is RRoof {
  return e.kind === "roof" && e.status !== "demolish";
}
