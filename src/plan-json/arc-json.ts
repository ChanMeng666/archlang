/**
 * A solved arc as the `.arch` clause that re-solves it ({@link WallArcJson}): the one mapping Plan
 * JSON's wall points and `describe --facts walls` share. Moved verbatim from `src/plan-json/to-json.ts`.
 *
 * Pure; imports nothing at runtime.
 */

import type { Arc } from "../geometry/arc.js";
import type { WallArcJson } from "./types.js";

/**
 * A solved arc as the `.arch` clause that re-solves it, read off the arc, never the AST: an arc
 * carried through a reflecting `place` has turned the other way. `sweep > 0` is clockwise on the
 * sheet (`geometry/arc.ts`), and past half a turn is `major`.
 */
export function arcJson(a: Arc): WallArcJson {
  return { radius: a.r, dir: a.sweep > 0 ? "cw" : "ccw", ...(Math.abs(a.sweep) > Math.PI ? { major: true } : {}) };
}
