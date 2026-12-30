/** Numeric helpers shared by the drawing and the plan summary. */
import { roundAway, roundHundredths } from "../num-format.js";

/** Round to 2 decimals, deterministically (avoids float drift in output). */
export const r2 = (n: number): number => roundAway(n * 100) / 100;

/** Add the displayed outdoor rows so the schedule and summary agree. */
export const outdoorAreaTotal = (rows: readonly { area_m2: number }[]): number =>
  roundHundredths(rows.reduce((sum, row) => sum + row.area_m2, 0));
