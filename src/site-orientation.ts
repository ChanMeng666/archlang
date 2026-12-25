/**
 * The equator side the orientation rules read of a `site`.
 * Apart because the playground takes whole files (`src/compile-path.ts`, `src/describe-path.ts`), and no first render reads this.
 */
import type { Hemisphere, SiteNode, SiteNodeWithoutStreet } from "./ast.js";
import { type CompassLetter, equatorSide } from "./site.js";

/**
 * The equator side a `site` block gives the orientation rules, read inside the compiler only:
 * from its `street` block's `hemisphere` (defaulted to `north`), or from a `hemisphere` written
 * without a `street` (RM-D144). `undefined` for a block with neither, which has no orientation,
 * so {@link equatorSide} never meets an unset hemisphere (it reads anything but `north` as the
 * southern hemisphere).
 */
export function siteOrientation(
  site: SiteNode | SiteNodeWithoutStreet | undefined,
): { equator_side: CompassLetter; hemisphere: Hemisphere } | undefined {
  const hemisphere = site?.hemisphere;
  if (hemisphere === undefined) return undefined;
  return { equator_side: equatorSide(hemisphere), hemisphere };
}
