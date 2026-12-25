/**
 * What lint, `finish()` and the WoFlV table ask of the page chrome `chrome-layout.ts` lays out.
 * Apart because the playground takes whole files (`src/compile-path.ts`, `src/describe-path.ts`), and no first render reads this.
 */
import { SCALEBAR_LABEL_F, titleBlockMetrics, type ChromeLayout } from "./chrome-layout.js";
import { inkWidth } from "./text-metrics.js";

/**
 * Do a row's CAPTION and value fit the row together, as `W_TITLE_OVERFLOW` judges a row whose
 * caption `sheet text` writes: both on the faces' advances ({@link inkWidth}), the caption at
 * `0.8 * fs`, against the row between the two side pads.
 */
export function titleRowFits(caption: string, value: string): boolean {
  const { w, fs, pad } = titleBlockMetrics(1);
  return !(inkWidth(caption, fs * 0.8) + inkWidth(value, fs) > w - 2 * pad);
}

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
