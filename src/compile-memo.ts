/**
 * `compileWithoutErrorCard`, `compile()` without the `onError: "svg"` error card: what the playground's
 * compiler chunk serves (`compileDrawing`, `src/compile-drawing.ts`) once it is handed what measures a
 * plan's keeps. Split out of `compile.ts` (card 3.19) so that no file `src/compile-path.ts` reaches holds the card: `compile()` itself (`compile.ts`) draws
 * the card through `compileUncached` (`compile-uncached.ts`), and esbuild splits shared code by the
 * files each build entry reaches, so a file the entry imports must not import the card. The memo's
 * body is the one `compile()` held, byte for byte, with the pipeline run handed in; it is in
 * `src/compile-drawing.ts`, which the embed page's compile shares (card RM9.627). `clearCache()`
 * (`src/index.ts`) empties it through `clearCompileCache()`.
 */
import { compileDrawing } from "./compile-drawing.js";
import type { Captions } from "./describe/caption.js";
import type { SiteKeepReader } from "./keep.js";
import { KEEP_MEASURES } from "./keep-measure.js";
import type { CompileOptions, CompileResult } from "./types.js";

export { chunkOptions, clearCompileCache, memoised, unspoken } from "./compile-drawing.js";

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
 * playground's compiler chunk serves `compileDrawing`, which it wraps, so that chunk does not carry the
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
  return compileDrawing(source, opts, site, captions, KEEP_MEASURES);
}
