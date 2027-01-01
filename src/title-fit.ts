/**
 * Does a title-block row hold its text? What `W_TITLE_OVERFLOW` reports and `finish` keeps to. Apart from
 * `chrome-layout.ts`, whose geometry it reads, because no drawing asks it: the compile path carries none
 * of it.
 */

import { titleBlockMetrics } from "./chrome-layout.js";
import { cellCount, clusterCut, EM_PER_CHAR, fitEnd, inkEnd, inkWidth } from "./text-metrics.js";

/**
 * The width a title-block VALUE is judged at, at font size `fs`: the shared estimate, with a CJK
 * character at the whole em it draws ({@link cellCount}).
 */
export const titleValueWidth = (value: string, fs: number): number => cellCount(value) * fs * EM_PER_CHAR;

/** The safe prefix the overflow hint recommends, in the same units as the source: what both tests of
 *  {@link titleValueFits} hold. */
export function titleValueEnd(value: string): number {
  const { w, fs, pad } = titleBlockMetrics(1);
  return Math.min(
    clusterCut(value, fitEnd(value, 0, (w - 2 * pad) / (fs * EM_PER_CHAR))),
    inkEnd(value, (w - pad) / fs),
  );
}

/**
 * How many of a stamped row's characters draw within the row: between its two side pads, or with
 * `pads` 1 within the block's frame. The layout stacks such a row by its letters' widths whatever
 * their count, so the shared estimate, which is generous for small letters, does not judge it.
 */
export function stampedValueEnd(value: string, pads = 2): number {
  const { w, fs, pad } = titleBlockMetrics(1);
  return inkEnd(value, (w - pads * pad) / fs);
}

/**
 * Does a title-block VALUE fit its row, as `W_TITLE_OVERFLOW` judges it: its estimated width
 * ({@link titleValueWidth}) at the value's size, against the row between the two side pads, and the
 * width it draws ({@link titleValueOutside}) against the block's frame, which a run of capitals the
 * estimate passes can still leave.
 * Both scale with the drawing, so it is read at a reference dimension of 1 and holds on every
 * sheet. The rule asks this, and so does `finish` before it writes a title (`src/finish.ts`), so
 * the two can never disagree about how long a value may be.
 */
export function titleValueFits(value: string): boolean {
  const { w, fs, pad } = titleBlockMetrics(1);
  return !(titleValueWidth(value, fs) > w - 2 * pad || titleValueOutside(value));
}

/** Does a title-block VALUE, right-aligned at the right pad, start left of the block's frame? */
export function titleValueOutside(value: string): boolean {
  const { w, fs, pad } = titleBlockMetrics(1);
  return titleValueWidth(value, fs) > w - pad || inkEnd(value, (w - pad) / fs) < value.length;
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
