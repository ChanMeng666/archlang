/**
 * `compile()`'s result memo, and `compileDrawing`, the compile a page that shows only the drawing runs (the
 * playground's embed page): `compileWithoutErrorCard` (`src/compile-memo.ts`) without what measures a plan's
 * keeps (`src/keep-measure.ts`), which move nothing.
 * Apart because the playground's compiler chunk takes whole files (`src/compile-path.ts`; card RM9.627): a file
 * that entry reaches must not import the measures.
 */
import { compileUncachedWithoutErrorCard } from "./pipeline.js";
import { idToken } from "./identity.js";
import type { Captions } from "./describe/caption.js";
import { memoisedBySiteKeeps, type SiteKeepReader } from "./keep.js";
import type { SheetRenderers } from "./sheet-renderers.js";
import type { EditAdvice } from "./publish-fixes.js";
import type { KeepMeasures } from "./keep-measure.js";
import type { CompileOptions, CompileResult } from "./types.js";

/** Small LRU-ish memo cache keyed by source+options. Bounded to 64 entries. */
const cache = new Map<string, CompileResult>();
const CACHE_MAX = 64;

// Only an unannotated indoor drawing with no table and no `dims auto`, and no text past its page's edge, can omit
// the renderers. A missing dependency must not turn a partial drawing into a result or a memo hit.
function unavailable(): never {
  throw new Error("compileDrawing requires the sheet renderers for this plan");
}
const indoor: SheetRenderers = {
  sheetTableNodes: unavailable,
  startGroundOrder: unavailable,
  annotateScene: unavailable,
  annotateSvg: unavailable,
  accessibleSvg: unavailable,
  openingTagNodes: unavailable,
  place: unavailable,
  openingRows: unavailable,
  keepOnPage: unavailable,
  sceneLegend: unavailable,
};

/**
 * `compileWithoutErrorCard` (`src/compile-memo.ts`, which says what each argument does), but for `keeps`
 * (`KEEP_MEASURES`, `src/keep-measure.ts`): with none, the plan's keeps are not measured. The drawing is the
 * same, a keep moves nothing; but each `hard` keep is reported as not checked, and an error only the
 * measure finds (a keep naming no element, `E_KEEP_TARGET`; one that cannot be measured, `E_KEEP_MEASURE`) is
 * not raised. So a page compiles a source that writes a keep with `compileWithoutErrorCard`, once it has it.
 * A result with no measures has a memo key of its own. Pass the sheet renderers for
 * any annotated or accessible drawing, and any plan that may draw a table or an outdoor layer, that writes
 * `dims auto`, whose numbers `place` clears off one another, or that holds a name or a `dim … text` too long for its
 * page, which `keepOnPage` moves or wraps. No word of the source shows that last one: it is found as the plan is drawn.
 * The embed displays only messages, and omits `advice`. Every caller showing
 * edits supplies EDIT_ADVICE, or WALL_ADVICE (`src/wall-advice.ts`). These choices are part of the memo key.
 *
 * With less to work out, the embed also counts fewer evaluation steps than `compile()`: looking for an edit is charged
 * to the same budget, at most `ADVICE_STEPS` (`src/expr.ts`) in each pass over the plan. A building on `paper` has two,
 * the sheet's probes and the drawn pass, and a plan read again as decimals (`twoReadings`, `src/ir.ts`) has its passes
 * again. So near the limit the embed can draw a plan that `compile()` refuses with `E_STEP_LIMIT`. Left as it is: to
 * count alike, the embed would have to load and run a search whose answer it never shows (card RM9.822).
 *
 * @internal
 */
export function compileDrawing(
  source: string,
  opts: CompileOptions = {},
  site?: SiteKeepReader,
  captions?: Captions,
  keeps?: KeepMeasures,
  renderers: SheetRenderers = indoor,
  advice?: EditAdvice,
): CompileResult & { windowsUnchecked?: boolean } {
  return memoised(
    source,
    chunkOptions(opts, ["circulation", "headroom", "woflv"]),
    (s, o) =>
      compileUncachedWithoutErrorCard(
        s,
        o,
        renderers,
        undefined,
        undefined,
        undefined,
        undefined,
        captions,
        site,
        advice,
        keeps,
      ),
    (advice?.attachPosFix.key ?? "preview ") + (keeps ? "" : "unmeasured ") + unspoken(opts, captions),
    site,
  );
}

/**
 * The memo tag of a compile no spoken words are handed to (card RM7.1, `src/describe/spoken.ts`): an accessible
 * or annotated result of it is not `compile()`'s and takes a key of its own, and so does an accessible one with
 * no `captions` at all.
 */
export const unspoken = (opts: CompileOptions, captions: Captions | undefined): string =>
  opts.accessible && !captions
    ? "uncaptioned"
    : (opts.accessible || opts.annotate) && !captions?.dims
      ? "unspoken"
      : "";

/** `opts` without what a playground chunk cannot draw: the error card, the axonometric, a plugin's elements and the overlays in `without`. */
export function chunkOptions(
  opts: CompileOptions,
  without: ReadonlyArray<NonNullable<CompileOptions["overlays"]>[number]>,
): CompileOptions {
  return opts.onError === undefined &&
    opts.view === undefined &&
    opts.plugins === undefined &&
    !opts.overlays?.some((o) => without.includes(o))
    ? opts
    : {
        ...opts,
        onError: undefined,
        view: undefined,
        plugins: undefined,
        overlays: opts.overlays?.filter((o) => !without.includes(o)),
      };
}

/** `compile()`'s memo around `uncached`, the one pipeline run it caches (`src/pipeline.ts`). */
export function memoised(
  source: string,
  opts: CompileOptions,
  uncached: (source: string, opts: CompileOptions) => CompileResult,
  /** Set when `uncached` answers these options differently from `compile()`: a key of its own. */
  tag = "",
  site?: SiteKeepReader,
): CompileResult {
  // The key includes plugin/theme/backend/hatch identity so distinct extension
  // sets never share a cache entry. Trusted, JSON-serializable `theme`/`width`
  // are embedded directly; object plugins get a stable process-local id token
  // (reused object → hit; different object → safe miss). Trailing tokens are 0
  // when absent, preserving the legacy key shape for plain compiles.
  const key = JSON.stringify([
    source,
    opts.width ?? null,
    opts.theme ?? null,
    // What is no array is refused (`withPluginInput`), and every such value with the same words but one.
    Array.isArray(opts.plugins)
      ? opts.plugins.map((p) => idToken(p) || String(p === null || typeof p))
      : (opts.plugins ?? null) && typeof opts.plugins,
    idToken(opts.themes),
    idToken(opts.backend),
    idToken(opts.hatches),
    idToken(opts.world),
    opts.annotate ?? null,
    opts.overlays ?? null,
    opts.onError ?? null,
    opts.accessible ?? null,
    opts.view ?? null,
    // Appended only when set, so every other key keeps its shape.
    ...(opts.drawingOnly ? ["drawingOnly"] : []),
    ...(tag ? [tag] : []),
  ]);
  if (opts.noCache) return uncached(source, opts);
  // The reader joins the key only for a result that read a site keep or survey: any other plan has one
  // result, the same object from `compile()` and from `compileWithoutErrorCard`.
  return memoisedBySiteKeeps(cache, CACHE_MAX, key, site, () => uncached(source, opts));
}

/** Empty the compile result memo (the first step of `clearCache()`, `src/index.ts`). */
export function clearCompileCache(): void {
  cache.clear();
}
