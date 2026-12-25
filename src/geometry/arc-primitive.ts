/**
 * An arc read back from a drawn Scene.
 * Apart because the playground takes whole files (`src/compile-path.ts`, `src/describe-path.ts`), and no first render reads this.
 */
import type { Point } from "../ast.js";
import type { Arc } from "./arc.js";

/**
 * Rebuild an {@link Arc} from an emitted `{t:"arc"}` scene primitive — the inverse of
 * {@link arcPieces}. Every piece that reaches a backend is a MINOR arc by construction,
 * so the magnitude is `2·asin(chord/2r)` and the SVG sweep flag gives the sign (1 =
 * clockwise as drawn). Used by the ASCII backend, which has to rasterize a curve as a
 * polyline; a backend with native arcs never needs it.
 */
export function arcFromPrimitive(p: { center: Point; r: number; start: Point; end: Point; sweep: 0 | 1 }): Arc {
  const half = Math.hypot(p.end.x - p.start.x, p.end.y - p.start.y) / 2;
  const mag = p.r > 0 ? 2 * Math.asin(Math.min(1, half / p.r)) : 0;
  return {
    center: p.center,
    r: p.r,
    a: p.start,
    b: p.end,
    sweep: (p.sweep === 1 ? 1 : -1) * mag,
    start: Math.atan2(p.start.y - p.center.y, p.start.x - p.center.x),
  };
}
