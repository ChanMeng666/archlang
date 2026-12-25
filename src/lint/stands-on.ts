/**
 * Does an opening stand on a segment, for `src/lint/relational-clause.ts`.
 * Apart because the playground takes whole files (`src/compile-path.ts`, `src/describe-path.ts`), and no first render reads this.
 */

import type { Point } from "../chrome-layout.js";
import type { Run } from "../opening-relation.js";

/** Does `p` lie on the run? Exactly: an opening's centre was put on its run's line. */
export const standsOn = (p: Point, r: Run): boolean => {
  const [c, t] = r.vertical ? [p.x, p.y] : [p.y, p.x];
  return c === r.c && r.r0 <= t && t <= r.r1;
};
