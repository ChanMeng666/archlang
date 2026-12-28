/** Choose the precision of an area quoted against a limit in lint and intent messages. */
import { fmt2 } from "./num-format.js";

/** Show the measurement if the displayed hundredths would hide its distance from a
 * limit or contradict the verdict. A total may be a sum of printed rows. */
export function areaNeedsPrecision(printed: number, measured: number, min: number, max = Infinity): boolean {
  return (
    (printed >= min && printed <= max) !== (measured >= min && measured <= max) ||
    printed === Number(fmt2(min)) ||
    printed === Number(fmt2(max))
  );
}
