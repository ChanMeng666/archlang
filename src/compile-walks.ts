/**
 * `compileWithWalks`: `compileWithoutErrorCard` with the `circulation` overlay, for the playground's Paths
 * layer. Reached from `src/describe-path.ts` alone, whose chunk already holds the walks `describe()` measures,
 * so the compiler chunk, which the embed page loads and which never draws them, does not carry the drawer.
 *
 * @internal Not part of the package surface (`src/index.ts` does not export it).
 */
import { chunkOptions, memoised, unspoken } from "./compile-memo.js";
import { captionsIn } from "./describe/caption.js";
import type { SiteKeepReader } from "./keep.js";
import { KEEP_MEASURES } from "./keep-measure.js";
import { circulationWalks } from "./overlays/circulation.js";
import { compileUncachedWithoutErrorCard } from "./pipeline.js";
import type { CompileOptions, CompileResult } from "./types.js";

const WITH_IDS = captionsIn();

/** `compileWithoutErrorCard`, with a `"circulation"` overlay drawn when asked for. Shares `compile()`'s memo, under
 *  a key of its own where the spoken words it is not handed would tell ({@link unspoken}).
 *  `site` measures the plan's site keeps, as there. */
export function compileWithWalks(source: string, opts: CompileOptions = {}, site?: SiteKeepReader): CompileResult {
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
        WITH_IDS,
        site,
        KEEP_MEASURES,
      ),
    unspoken(opts, WITH_IDS),
    site,
  );
}
