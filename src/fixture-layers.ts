/**
 * The furniture a walk goes round.
 * Apart because the playground takes whole files (`src/compile-path.ts`), and only a drawing with an overlay reads this.
 */
import { isUnderlay } from "./fixtures-catalog.js";

/** Names an author gives to what lies on the floor and is stepped on, beside the catalogue's underlays. */
const UNDERFOOT: ReadonlySet<string> = new Set(["mat", "doormat"]);

/**
 * The pieces a walkability grid must treat as obstacles — everything that is not an
 * {@link isUnderlay} and is not a mat.
 *
 * Lives here, beside the flag, rather than in either grid: `analyze/nav-grid.ts`'s
 * whole-plan nav grid and `analyze/occupancy.ts`'s per-room flood fill both need it, and two
 * copies of "is a rug an obstacle?" is exactly the shape of drift this repository keeps
 * finding. Generic over the element type so this module keeps importing nothing.
 *
 * An **overhead** piece is deliberately NOT dropped here: a body is taller than a wall unit's
 * underside, so a hood and a wall cabinet obstruct a walk exactly as the base units below them
 * do (see {@link FixtureSpec.overhead}). That asymmetry is the point of the two flags being
 * separate, and it is what lets every caller of the nav grid — the main pass, the
 * furniture-free control, and the body-radius ladder that re-runs it — read one predicate and
 * agree.
 */
export function solidFurniture<T extends { category: string }>(furniture: readonly T[]): T[] {
  return furniture.filter((f) => !isUnderlay(f.category) && !UNDERFOOT.has(f.category));
}
