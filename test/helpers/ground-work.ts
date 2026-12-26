/** The counted work `src/analyze/ground-walk.ts` spends on one source, and what it says of the door `back`. */

import { storeyGroundOf } from "../../src/analyze/ground-walk.js";
import { takeGroundWork } from "../../src/analyze/ground-walk.js";
import { resolvePlan } from "../../src/index.js";

export function closedGroundWork(src: string): { work: number; closed: string | undefined } {
  const { ir } = resolvePlan(src);
  takeGroundWork();
  // Just outside the back door of `test/ground-walk.test.ts`'s house.
  const closed = storeyGroundOf(ir!).closedAt({ x: 6000, y: 5200 });
  return { work: takeGroundWork(), closed };
}
