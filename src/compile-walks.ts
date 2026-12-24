/**
 * `compileWithWalks`, the playground's Paths layer (RM9.469): `compile(source, { overlays: ["circulation"] })`
 * without the error card and `view`, as {@link compileWithoutErrorCard} is `compile()` without them.
 * `src/describe-path.ts` serves it, since the page that draws the layer also describes the plan; the
 * embed page draws no walk, so its compile (`src/compile-path.ts`) does not reach the overlay.
 */
import { memoised } from "./compile-memo.js";
import { circulationOverlayNodes } from "./overlays/circulation.js";
import { compileUncachedWithoutErrorCard } from "./pipeline.js";
import type { CompileOptions, CompileResult } from "./types.js";

/** @internal Not part of the package surface (`src/index.ts` does not export it). */
export function compileWithWalks(source: string, opts: CompileOptions = {}): CompileResult {
  const walked: CompileOptions = { ...opts, onError: undefined, view: undefined, overlays: ["circulation"] };
  return memoised(source, walked, (s, o) =>
    compileUncachedWithoutErrorCard(s, o, undefined, undefined, undefined, circulationOverlayNodes),
  );
}
