/**
 * The facings an intent states by words that depend on the site.
 * Apart because the playground takes whole files (`src/compile-path.ts`, `src/describe-path.ts`), and no first render reads this.
 */

import type { SymbolicFacing, SiteFacts, CompassLetter } from "./site.js";

/** The derived names an intent may assert INSTEAD of a bare letter, in schema order.
 *  Every one of them resolves through {@link SiteFacts}, so this list is exactly the
 *  {@link SiteFacts} keys that hold a letter. */
export const SYMBOLIC_FACINGS = ["street", "back", "equator_side", "sunrise_side", "sunset_side"] as const;

/** Resolve a symbolic facing to the letter this plan's site gives it. */
export function resolveSymbolicFacing(name: SymbolicFacing, facts: SiteFacts): CompassLetter {
  return facts[name];
}
