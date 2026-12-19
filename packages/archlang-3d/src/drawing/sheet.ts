/**
 * The sheet of a drawing (card DS13): a scale off the core's own ladder and a paper off its own table. It
 * knows nothing of what is drawn: the caller says how much room its drawing takes at a scale.
 */
import { AUTO_SCALE_DENOMINATORS, paperMm, type PaperSize } from "@chanmeng666/archlang";
import { MARGIN } from "./style.js";

export interface Sheet {
  /** `1:<denom>`. */
  denom: number;
  /** The page (mm). */
  w: number;
  h: number;
  /** Absent on a page grown to hold a drawing no paper holds. */
  paper?: string;
}

const HAND: readonly PaperSize[] = ["A4", "A3"];
const LARGE: readonly PaperSize[] = ["A2", "A1", "A0"];

/**
 * The finest scale at which the drawing fits an A4 or an A3, on the smaller of the two; failing every scale,
 * the smallest larger paper at the coarsest; failing that, a page as large as the drawing. `room` is what the
 * drawing takes (mm) at a scale, its text in rows no wider than `width`.
 */
export function chooseSheet(room: (denom: number, width: number) => { w: number; h: number }): Sheet {
  const at = (denom: number, sizes: readonly PaperSize[]): Sheet | undefined => {
    for (const size of sizes)
      for (const turn of ["landscape", "portrait"] as const) {
        const { w, h } = paperMm(size, turn);
        const need = room(denom, w - 2 * MARGIN);
        if (need.w <= w - 2 * MARGIN && need.h <= h - 2 * MARGIN) return { denom, w, h, paper: `${size} ${turn}` };
      }
    return undefined;
  };
  for (const denom of AUTO_SCALE_DENOMINATORS) {
    const s = at(denom, HAND);
    if (s) return s;
  }
  const denom = AUTO_SCALE_DENOMINATORS[AUTO_SCALE_DENOMINATORS.length - 1] as number;
  const large = at(denom, LARGE);
  if (large) return large;
  const width = paperMm("A0", "landscape").w - 2 * MARGIN;
  const need = room(denom, width);
  return { denom, w: Math.ceil(Math.max(need.w, width)) + 2 * MARGIN, h: Math.ceil(need.h) + 2 * MARGIN };
}
