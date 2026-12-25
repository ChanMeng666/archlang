/**
 * When a hint may say to make a piece of furniture smaller (RM9.553). `W_DOORWAY_BLOCKED` and `W_FURN_CLEARANCE`
 * offered it by the shortfall alone, so a cabinet 300 mm deep was to be 300 mm shallower.
 */

import { defaultFootprint, requiresWall } from "../fixtures-catalog.js";
import type { RFurniture } from "../ir.js";
import { VERTEX_EPS } from "../geometry/polygon.js";

/** The least share of its catalogue size a piece may be cut to, and of its drawn size where the catalogue has none. */
const CATALOGUE_SHARE = 0.9;
const DRAWN_SHARE = 0.75;

/**
 * Is `f` still a usable piece `by` mm smaller across the page (`x`) or down it (`y`)? Never a fixture the
 * catalogue sizes that is built in on a wall (a WC, a counter, a hob): its maker sets the size.
 */
export function canShrink(f: Pick<RFurniture, "category" | "size" | "rotate">, axis: "x" | "y", by: number): boolean {
  const usual = defaultFootprint(f.category);
  if (usual && requiresWall(f.category)) return false;
  const now = axis === "x" ? f.size.w : f.size.h;
  const alongX = (f.rotate ?? 0) % 180 === 0;
  const least = usual ? CATALOGUE_SHARE * (alongX === (axis === "x") ? usual.along : usual.depth) : DRAWN_SHARE * now;
  return now - by + VERTEX_EPS >= least;
}
