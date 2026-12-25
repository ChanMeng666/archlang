/**
 * The transform of a placed instance, for a library caller.
 * Apart because the playground takes whole files (`src/compile-path.ts`, `src/describe-path.ts`), and no first render reads this.
 */

import { type D4, fromSpelling } from "../algebra/d4.js";
import type { InstanceSummary } from "../describe.js";

/**
 * The rigid map an instance applies, as ONE canonical value: the D4 element its
 * `(rotate, mirror)` spelling denotes (`src/algebra/d4.ts`). Two spellings of one map —
 * `mirror y` and `rotate 180 mirror x` — describe differently (the summary echoes what was
 * written) and have equal transforms, so compare instances with this, never by spelling.
 */
export function instanceTransform(i: Pick<InstanceSummary, "rotate" | "mirror">): D4 {
  return fromSpelling(i.rotate, i.mirror);
}
