/**
 * `compile()`'s result memo, and `compileWithoutErrorCard`, the compile the playground's compiler
 * chunk serves. Split out of `compile.ts` (card 3.19) so that `src/compile-path.ts` reaches the memo
 * and the pipeline without the `onError: "svg"` error card: `compile()` itself (`compile.ts`) draws
 * the card through `compileUncached` (`compile-uncached.ts`), and esbuild splits shared code by the
 * files each build entry reaches, so a file the entry imports must not import the card. The memo's
 * body is the one `compile()` held, byte for byte, with the pipeline run handed in. `clearCache()`
 * (`src/index.ts`) empties it through `clearCompileCache()`.
 */
import { compileUncachedWithoutErrorCard } from "./pipeline.js";
import { idToken } from "./identity.js";
import type { Captions } from "./describe/caption.js";
import { memoisedBySiteKeeps, type SiteKeepReader } from "./keep.js";
import type { CompileOptions, CompileResult } from "./types.js";

/** Small LRU-ish memo cache keyed by source+options. Bounded to 64 entries. */
const cache = new Map<string, CompileResult>();
const CACHE_MAX = 64;

/**
 * `compile()` without the error card (card 3.19): `opts.onError` is ignored, so a plan with an
 * error has `svg === ""`; and without the headroom lines (RM9.74) or the WoFlV table (RM9.75): a
 * `"headroom"` or `"woflv"` overlay is dropped, as no page of the playground asks for either; and without the walks: a
 * `"circulation"` overlay is dropped too, which the playground's Paths layer draws with `compileWithWalks`
 * (`src/compile-walks.ts`); and without the
 * deprecated axonometric (RM9.447): `opts.view` is dropped for the same reason, so the floor plan is
 * drawn; and without plugins (card RM9.598): `opts.plugins` is dropped, as no page of the playground hands any,
 * so a plugin's keyword is an unknown one, and the chunk does not carry the checks of their results; and without the words an accessible drawing is read aloud in (card RM7.1,
 * `src/describe/spoken.ts`): with `accessible` the `<desc>` is what `captions` writes, `describe()`'s caption
 * with its ids (`captionsIn()`), and with `annotate` too no `dims auto` figure is named, as before that card.
 * Only `describe()`'s chunk holds `captions` (RM9.510): the playground hands them in for its a11y switch, and
 * without them an accessible drawing's `<desc>` is empty. Every other field, and every result of a plan without an error, that overlay or `view`, is `compile()`'s. Not part of the package surface (`src/index.ts` does not export it): the
 * playground's compiler chunk serves it (`src/compile-path.ts`) so that chunk does not carry the
 * card's renderer and the catalogue's fix column, and the playground's embed, the one caller that
 * shows the card, draws it with `renderErrorSvg`, which a broken plan loads (`playground/src/embed.ts`).
 * `site`, when given, measures the plan's site keeps (`siteKeepReader`, `src/keep-site.ts`; ADR 0038):
 * the playground hands it in once it has loaded it. Without it a site keep is read by nothing: its
 * row says `not-loaded`, and written `hard` it is reported as not checked, never as holding.
 * It shares `compile()`'s memo: its key always reads `onError` as unset, the key under which
 * `compile()` draws no card either.
 *
 * @internal
 */
export function compileWithoutErrorCard(
  source: string,
  opts: CompileOptions = {},
  site?: SiteKeepReader,
  captions?: Captions,
): CompileResult {
  return memoised(
    source,
    chunkOptions(opts, ["circulation", "headroom", "woflv"]),
    (s, o) => compileUncachedWithoutErrorCard(s, o, undefined, undefined, undefined, undefined, captions, site),
    unspoken(opts, captions),
    site,
  );
}

/**
 * The memo tag of a compile no spoken words are handed to (card RM7.1, `src/describe/spoken.ts`): an accessible
 * or annotated result of it is not `compile()`'s and takes a key of its own, and so does an accessible one with
 * no `captions` at all.
 */
export const unspoken = (opts: CompileOptions, captions: Captions | undefined): string =>
  opts.accessible && !captions ? "uncaptioned" : opts.accessible || opts.annotate ? "unspoken" : "";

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
    opts.plugins?.map(idToken) ?? null,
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
  // The reader joins the key only for a result that read a site keep: any other plan has one
  // result, the same object from `compile()` and from `compileWithoutErrorCard`.
  return memoisedBySiteKeeps(cache, CACHE_MAX, key, site, () => uncached(source, opts));
}

/** Empty the compile result memo (the first step of `clearCache()`, `src/index.ts`). */
export function clearCompileCache(): void {
  cache.clear();
}
