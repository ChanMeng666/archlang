/**
 * `compileWithWalks`: `compileWithoutErrorCard` with the `circulation` overlay, for the playground's Paths
 * layer. Reached from `src/describe-path.ts` alone, whose chunk already holds the walks `describe()` measures,
 * so the compiler chunk, which the embed page loads and which never draws them, does not carry the drawer.
 *
 * @internal Not part of the package surface (`src/index.ts` does not export it).
 */
import { SHEET_RENDERERS } from "./sheet-renderers.js";
import { chunkOptions, memoised } from "./compile-drawing.js";
import { captionsIn } from "./describe/caption.js";
import { SPOKEN } from "./describe/spoken.js";
import type { SiteKeepReader } from "./keep.js";
import { EDIT_ADVICE, type EditAdvice } from "./publish-fixes.js";
import { KEEP_MEASURES } from "./keep-measure.js";
import { circulationWalks } from "./overlays/circulation.js";
import { compileUncachedWithoutErrorCard } from "./pipeline.js";
import type { CompileOptions, CompileResult } from "./types.js";

/** The playground loads these words with its describe chunk, for both the plan and Paths. */
export const playgroundCaptions = () => captionsIn(SPOKEN);
const IN_WORDS = playgroundCaptions();

/** `compileWithoutErrorCard`, with a `"circulation"` overlay drawn when asked for. Uses the same spoken
 *  captions and memo as `compile()`.
 *  `site` measures the plan's site keeps, as there. `advice` checks its edits. */
export function compileWithWalks(
  source: string,
  opts: CompileOptions = {},
  site?: SiteKeepReader,
  advice: EditAdvice = EDIT_ADVICE,
): CompileResult {
  return memoised(
    source,
    chunkOptions(opts, ["headroom", "woflv"]),
    (src, o) =>
      compileUncachedWithoutErrorCard(
        src,
        o,
        SHEET_RENDERERS,
        undefined,
        undefined,
        undefined,
        circulationWalks,
        IN_WORDS,
        site,
        advice,
        KEEP_MEASURES,
      ),
    advice.attachPosFix.key,
    site,
  );
}
