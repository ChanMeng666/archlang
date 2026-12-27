/**
 * `compileWithWalks`: `compileWithoutErrorCard` with the `circulation` overlay, for the playground's Paths
 * layer. Reached from `src/describe-path.ts` alone, whose chunk already holds the walks `describe()` measures,
 * so the compiler chunk, which the embed page loads and which never draws them, does not carry the drawer.
 *
 * @internal Not part of the package surface (`src/index.ts` does not export it).
 */
import { chunkOptions, memoised, unspoken } from "./compile-memo.js";
import { captionsIn } from "./describe/caption.js";
import { SPOKEN } from "./describe/spoken.js";
import type { SiteKeepReader } from "./keep.js";
import { KEEP_MEASURES } from "./keep-measure.js";
import { circulationWalks } from "./overlays/circulation.js";
import { compileUncachedWithoutErrorCard } from "./pipeline.js";
import type { CompileOptions, CompileResult } from "./types.js";

/** The playground loads these words with its describe chunk, for both the plan and Paths. */
export const playgroundCaptions = () => captionsIn(SPOKEN);
const IN_WORDS = playgroundCaptions();

/** `compileWithoutErrorCard`, with a `"circulation"` overlay drawn when asked for. Shares `compile()`'s memo
 *  when both have the same words ({@link unspoken}).
 *  `site` measures the plan's site keeps, as there. */
export function compileWithWalks(source: string, opts: CompileOptions = {}, site?: SiteKeepReader): CompileResult {
  const captions = opts.accessible ? IN_WORDS : undefined;
  return memoised(
    source,
    chunkOptions(opts, ["headroom", "woflv"]),
    (src, o) =>
      compileUncachedWithoutErrorCard(
        src,
        o,
        undefined,
        undefined,
        undefined,
        circulationWalks,
        captions,
        site,
        KEEP_MEASURES,
      ),
    unspoken(opts, captions),
    site,
  );
}
