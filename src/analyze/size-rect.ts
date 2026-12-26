/**
 * The rectangle of an element that has a corner and a size.
 * Apart because the playground takes whole files (`src/compile-path.ts`), and no drawing reads it by this name.
 */
import type { Point } from "../ast.js";
import type { BBox } from "../geometry/rect.js";

/** Axis-aligned rectangle of a sized element. */
export function rectOf(e: { at: Point; size: { w: number; h: number } }): BBox {
  return { x: e.at.x, y: e.at.y, w: e.size.w, h: e.size.h };
}
