/**
 * The drawing's work counters of one compile, for the pinned work-count table.
 */
import { SHEET_RENDERERS } from "../../src/sheet-renderers.js";
import { EDIT_ADVICE } from "../../src/publish-fixes.js";
import { KEEP_MEASURES } from "../../src/keep-measure.js";
import type { SiteKeepReader } from "../../src/keep.js";
import { type CompileWork, newCompileWork } from "../../src/compile-work.js";
import type { CompileOptions } from "../../src/types.js";
import { compileUncachedWithoutErrorCard } from "../../src/pipeline.js";

/**
 * The drawing's work counters of one uncached {@link compileUncachedWithoutErrorCard} run over `source`
 * ({@link CompileWork}, summed over every storey drawn): counts of the geometric tests the
 * costliest drawing loops make, never a time. Read by the pinned work-count table
 * (`test/tables/work-counts.json`) only; `compile()` itself never reads them. Pure: a fresh set
 * of counters per call. An error draws nothing and counts nothing; `view` is ignored, as this
 * run is handed no axonometric drawer.
 *
 * @internal Not part of the package surface (`src/index.ts` does not export it).
 */
export function compileWork(source: string, opts: CompileOptions = {}, site?: SiteKeepReader): CompileWork {
  const work = newCompileWork();
  // The card (`onError: "svg"`, compile-uncached.ts) draws after the drawing and counts nothing,
  // and only `work` is returned, so the pipeline without it counts the same.
  compileUncachedWithoutErrorCard(
    source,
    opts,
    SHEET_RENDERERS,
    work,
    undefined,
    undefined,
    undefined,
    undefined,
    site,
    EDIT_ADVICE,
    KEEP_MEASURES,
  );
  return work;
}
