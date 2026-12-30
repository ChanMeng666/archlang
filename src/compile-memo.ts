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
import { SHEET_RENDERERS } from "./sheet-renderers.js";
import { EDIT_ADVICE } from "./publish-fixes.js";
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
 * so a plugin's keyword is an unknown one, and the chunk does not carry the checks of their results.
 * The playground hands in the spoken caption and dimension labels from the describe chunk
 * (`src/describe-path.ts`). An annotated Scene carries the dimension labels. Without the chunk,
 * an accessible drawing has no fallback for its `<desc>`. Every other field, and every result of a plan without an error, that overlay or `view`, is `compile()`'s. Not part of the package surface (`src/index.ts` does not export it): the
 * playground's compiler chunk serves `compileDrawing`, which it wraps, so that chunk does not carry the
 * card's renderer and the catalogue's fix column, and the playground's embed, the one caller that
 * shows the card, draws it with `renderErrorSvg`, which a broken plan loads (`playground/src/embed.ts`).
 * `site`, when given, measures the plan's site keeps and terrain (`siteKeepReader`, `src/keep-site.ts`; ADR 0038):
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
  return compileDrawing(source, opts, site, captions, KEEP_MEASURES, SHEET_RENDERERS, EDIT_ADVICE);
}
