/**
 * What the WoFlV table asks of the page chrome `chrome-layout.ts` lays out; what lint and `finish()` ask of a
 * title row is `title-fit.ts`.
 * Apart because the playground takes whole files (`src/compile-path.ts`, `src/describe-path.ts`), and no first render reads this.
 */
import { type ChromeLayout, SCALEBAR_LABEL_F } from "./chrome-layout.js";

/**
 * The bottom of the scale bar and title block band as `chrome` lays it out (beside the drawing, or
 * re-anchored to a sheet's corners): where {@link layoutChrome} starts the table row below it. Read by
 * the opt-in WoFlV table (`src/overlays/woflv-table.ts`) on a page that has no table row of its own.
 */
export function chromeBandBottom(chrome: ChromeLayout): number {
  const s = chrome.scaleBar;
  const scaleBottom = s.hidden ? s.y0 : s.y0 + s.hgt + s.fs * SCALEBAR_LABEL_F;
  return Math.max(scaleBottom, chrome.titleBlock ? chrome.titleBlock.y0 + chrome.titleBlock.h : s.y0);
}
