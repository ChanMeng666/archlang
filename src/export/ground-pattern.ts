/**
 * Which drawing patterns are a ground surface's, for the PDF.
 * Apart because the playground takes whole files (`src/compile-path.ts`, `src/describe-path.ts`), and no first render reads this.
 */

import { OUTDOOR_KINDS } from "../ast.js";
import { GROUND } from "../elements/outdoor.js";
import type { SceneNode } from "../scene.js";

/**
 * Is `node` an `outdoor` surface's own pattern on the plan? The built-in `render` always draws that
 * hatch over the surface's tint (see "Tint UNDER hatch" in `../elements/outdoor.ts`), on the `floor` pass and the kind's
 * CAD layer, so the PDF draws it as the SVG's pattern over that tint, and where it cannot (an ink or
 * markup it cannot read) leaves its fill out and the tint shows, rather than covering it with a
 * flat poché base. Read off the node's shape, not its author: an
 * extension element that draws a ground material on a ground layer on the `floor` pass is taken for
 * one too, so it must paint its own tint under it. A legend swatch is not one (the `annotations`
 * pass), nor a room's `floor paving` (no ground CAD layer).
 */
export function isGroundSurfacePattern(node: SceneNode): boolean {
  const { prim } = node;
  if (node.layer !== "floor" || prim.t !== "hatch") return false;
  return OUTDOOR_KINDS.some((k) => GROUND[k].material === prim.material && GROUND[k].layer === node.layerName);
}
