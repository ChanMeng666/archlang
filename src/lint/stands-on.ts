/**
 * Does an opening stand on a segment, for `src/lint/relational-clause.ts`.
 * Apart because the playground takes whole files (`src/compile-path.ts`, `src/describe-path.ts`), and no first render reads this.
 */

import type { Point } from "../chrome-layout.js";
import { EDGE_NOISE_MM, sameEdge } from "../edge-key.js";
import type { Run } from "../opening-relation.js";

/** Does `p` lie on the run? An opening's centre was put on its wall's line, which is its run's
 *  within float noise (`src/edge-key.ts`). */
export const standsOn = (p: Point, r: Run): boolean => {
  const [c, t] = r.vertical ? [p.x, p.y] : [p.y, p.x];
  return sameEdge(c, r.c) && r.r0 <= t + EDGE_NOISE_MM && t <= r.r1 + EDGE_NOISE_MM;
};
