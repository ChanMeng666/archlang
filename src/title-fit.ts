/**
 * Does a title-block row hold its text? What `W_TITLE_OVERFLOW` reports and `finish` keeps to. Apart from
 * `chrome-layout.ts`, whose geometry it reads, because no drawing asks it: the compile path carries none
 * of it.
 */

import { titleBlockMetrics } from "./chrome-layout.js";
import { cellCount, clusterCut, EM_PER_CHAR, fitEnd, inkWidth } from "./text-metrics.js";

/**
 * The width a title-block VALUE is judged at, at font size `fs`: the shared estimate, with a CJK
 * character at the whole em it draws ({@link cellCount}).
 */
export const titleValueWidth = (value: string, fs: number): number => cellCount(value) * fs * EM_PER_CHAR;

/** The safe prefix the overflow hint recommends, in the same units as the source. */
export function titleValueEnd(value: string): number {
  const { w, fs, pad } = titleBlockMetrics(1);
  return clusterCut(value, fitEnd(value, 0, (w - 2 * pad) / (fs * EM_PER_CHAR)));
}

/**
 * Does a title-block VALUE fit its row, as `W_TITLE_OVERFLOW` judges it: its estimated width
 * ({@link titleValueWidth}) at the value's size, against the row between the two side pads.
 * Both scale with the drawing, so it is read at a reference dimension of 1 and holds on every
 * sheet. The rule asks this, and so does `finish` before it writes a title (`src/finish.ts`), so
 * the two can never disagree about how long a value may be.
 */
export function titleValueFits(value: string): boolean {
  const { w, fs, pad } = titleBlockMetrics(1);
  return !(titleValueWidth(value, fs) > w - 2 * pad);
}

/**
 * Do a row's CAPTION and value fit the row together, as `W_TITLE_OVERFLOW` judges a row whose
 * caption `sheet text` writes: both on the faces' advances ({@link inkWidth}), the caption at
 * `0.8 * fs`, against the row between the two side pads.
 */
export function titleRowFits(caption: string, value: string): boolean {
  const { w, fs, pad } = titleBlockMetrics(1);
  return !(inkWidth(caption, fs * 0.8) + inkWidth(value, fs) > w - 2 * pad);
}
