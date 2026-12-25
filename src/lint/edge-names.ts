/**
 * How a rule names the leaves of an access edge.
 * Apart because the playground takes whole files (`src/compile-path.ts`, `src/describe-path.ts`), and no first render reads this.
 */

import type { AccessEdge } from "../analyze.js";
import { edgeIds } from "../analyze/door-pairs.js";

/** {@link edgeIds} as a hint names them, each written by `quote` (bare by default). */
export const edgeNames = (
  e: Pick<AccessEdge, "doorId" | "leaves">,
  quote: (id: string) => string = (id) => id,
): string => edgeIds(e).map(quote).join(" and ");
