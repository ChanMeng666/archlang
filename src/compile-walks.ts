/**
 * `compileWithWalks`: `compileWithoutErrorCard` with the `circulation` overlay, for the playground's Paths
 * layer. Reached from `src/describe-path.ts` alone, whose chunk already holds the walks `describe()` measures,
 * so the compiler chunk, which the embed page loads and which never draws them, does not carry the drawer.
 *
 * @internal Not part of the package surface (`src/index.ts` does not export it).
 */
import { chunkOptions, memoised } from "./compile-memo.js";
import { circulationWalks } from "./overlays/circulation.js";
import { compileUncachedWithoutErrorCard } from "./pipeline.js";
import type { CompileOptions, CompileResult } from "./types.js";

/** `compileWithoutErrorCard`, with a `"circulation"` overlay drawn when asked for. Shares `compile()`'s memo. */
export function compileWithWalks(source: string, opts: CompileOptions = {}): CompileResult {
  return memoised(source, chunkOptions(opts, ["headroom", "woflv"]), (src, o) =>
    compileUncachedWithoutErrorCard(src, o, undefined, undefined, undefined, circulationWalks),
  );
}
