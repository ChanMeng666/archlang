/**
 * The decimal reading of a plan (card RM9.616): its lengths as whole millionths of a millimetre.
 *
 * A length written `1638.4` is a decimal, and the double nearest it is not that number, so in doubles
 * `x - w + w` is not always `x`: rooms of decimal sizes placed `left-of` or `above` one another can miss the
 * edge they stand against. Every plan is read in doubles first, as it always was. Only one that is refused, and
 * has an edge that is no whole millionth, is read again here (`twoReadings`, `src/ir.ts`), and the second
 * reading stands only when it has no more errors. So no plan that compiles is read differently.
 *
 * There is no tolerance in it. Every number in this reading stands for a whole count of millionths and is the
 * double nearest that count over 10⁶, so two are equal exactly when their counts are:
 *
 * - a literal must be such a number to the bit, or the reading is given up ({@link inDecimals});
 * - `+ - * / %` give the exact result, and a product or a quotient that is no whole count gives the reading up,
 *   so `W / 3` is read as doubles or not at all ({@link decimalOp});
 * - a sum of coordinates is rounded to the millionth, which recovers the exact sum: within `MODEL_RANGE_MM` the
 *   doubles are under 10⁻⁸ mm off, far under half a step ({@link onDecimals});
 * - a position worked out otherwise (half of an odd count, a percentage of a wall) lands on the nearest
 *   millionth, as it would on a `grid`.
 *
 * Outside a reading every function here returns what the doubles give, bit for bit. Pure arithmetic: the caller
 * charges the step meter as it does in doubles, and `BigInt` is met only by operands that are not both integers.
 */

import { roundAway } from "./num-format.js";

const PER_MM = 1e6;
const PER_MM_BIG = 1_000_000n;

/** The reading under way; `off` once a number met has no whole count of millionths. */
let reading: { off: boolean } | undefined;

/** The rectangles a reading that stands resolved: their far edges are read as decimals ever after. */
const decimalRects = new WeakSet<object>();

const nearest = (v: number): number => roundAway(v * PER_MM) / PER_MM + 0;

/** Is `v` the double nearest a whole count of millionths? */
export const isDecimal = (v: number): boolean => Math.abs(v * PER_MM) <= Number.MAX_SAFE_INTEGER && nearest(v) === v;

/** `run` with the plan's numbers read as decimals, or `undefined` when one of them is not a whole count. */
export function inDecimals<T>(run: () => T): T | undefined {
  const outer = reading;
  const mine = { off: false };
  reading = mine;
  try {
    const got = run();
    return mine.off ? undefined : got;
  } finally {
    reading = outer;
  }
}

/** A number as the source gives it: in a reading, one that is no whole count of millionths gives it up. */
export function writtenDecimal(v: number): number {
  if (reading !== undefined && !isDecimal(v)) reading.off = true;
  return v;
}

/** A coordinate or length the compiler worked out: in a reading, the millionth it stands for. */
export const onDecimals = (v: number): number => (reading === undefined ? v : nearest(v));

/** `v`, the double `l op r` gives; in a reading, the exact result. */
export function decimalOp(op: string, l: number, r: number, v: number): number {
  if (reading === undefined || reading.off) return v;
  if (Number.isInteger(l) && Number.isInteger(r) && op !== "/") return writtenDecimal(v);
  if (!isDecimal(l) || !isDecimal(r) || !Number.isFinite(v)) {
    reading.off = true;
    return v;
  }
  const a = BigInt(roundAway(l * PER_MM));
  const b = BigInt(roundAway(r * PER_MM));
  let count: bigint;
  if (op === "+") count = a + b;
  else if (op === "-") count = a - b;
  else if (op === "%") count = a % b;
  else {
    const [num, den] = op === "*" ? [a * b, PER_MM_BIG] : [a * PER_MM_BIG, b];
    count = num / den;
    if (count * den !== num) reading.off = true;
  }
  return reading.off ? v : writtenDecimal(Number(count) / PER_MM);
}

/** What has a corner and a size. */
interface Rect {
  at: { x: number; y: number };
  size: { w: number; h: number };
}

/** A rectangle's right (`x`) and bottom (`y`) edges. What compares an edge with another reads this, never its
 *  own sum. */
export function farEdges(r: Rect): { x: number; y: number } {
  const x = r.at.x + r.size.w;
  const y = r.at.y + r.size.h;
  return reading !== undefined || decimalRects.has(r) ? { x: nearest(x), y: nearest(y) } : { x, y };
}

/** Record that `r` was resolved by a reading that stands. */
export function markDecimal(r: object): void {
  decimalRects.add(r);
}
