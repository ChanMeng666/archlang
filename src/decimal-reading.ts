/**
 * The decimal reading of a plan (card RM9.616): its lengths as whole millionths of a millimetre.
 *
 * A length written `1638.4` is a decimal, and the double nearest it is not that number, so in doubles
 * `x - w + w` is not always `x`: rooms of decimal sizes placed `left-of` or `above` one another can miss the
 * edge they stand against. Every plan is read in doubles first, as it always was. Only one that is refused, and
 * has an edge that is no whole millionth, is read again here (`twoReadings`, `src/ir.ts`), and the second
 * reading stands when it is completed. So no plan that compiles is read differently.
 *
 * There is no tolerance in it. Every number in this reading stands for a whole count of millionths and is the
 * double nearest that count over 10⁶, so two are equal exactly when their counts are:
 *
 * - a literal must be such a number to the bit, or the reading is given up ({@link inDecimals});
 * - `+ - * / %` give the exact result, and a product or a quotient that is no whole count gives the reading up,
 *   so `W / 3` is read as doubles or not at all ({@link decimalOp});
 * - a sum of coordinates, or half of one, is a whole count of half millionths. Within `MODEL_RANGE_MM` the
 *   doubles are under 10⁻⁸ mm off that count and the next one is 5 × 10⁻⁷ mm away, so it is recovered, not
 *   chosen. An odd count has no decimal here: a coordinate that takes one gives the reading up
 *   ({@link onDecimals}), and a room's centre keeps its half until a statement reads it ({@link centreLine});
 * - a position that is no such sum (a share of a wall, a point on an arc) stays the double it is.
 *
 * The reading belongs to one resolution. Every entry that resolves a plan starts in doubles and puts the reading
 * back after ({@link inDoubles}), so a plugin that compiles a plan of its own gets what it gets anywhere else.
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

/** Further than this from a whole count of half millionths, a number is no sum of decimals (mm). */
const SUM_NOISE_MM = 1e-8;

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

/** `run` with the plan's numbers read as doubles, whatever reading it is called in. */
export function inDoubles<T>(run: () => T): T {
  const outer = reading;
  reading = undefined;
  try {
    return run();
  } finally {
    reading = outer;
  }
}

/** A number as the source gives it: in a reading, one that is no whole count of millionths gives it up. */
export function writtenDecimal(v: number): number {
  if (reading !== undefined && !isDecimal(v)) reading.off = true;
  return v;
}

/** The double nearest the whole count of half millionths `v` stands for; `undefined` when it is no such sum. */
function halfCount(v: number): { v: number; odd: boolean } | undefined {
  const n = roundAway(v * 2 * PER_MM);
  const at = n / (2 * PER_MM) + 0;
  return Math.abs(v - at) > SUM_NOISE_MM ? undefined : { v: at, odd: n % 2 !== 0 };
}

/** A coordinate or length the compiler worked out: in a reading, the decimal it stands for. Half of an odd count
 *  is none, and gives the reading up. */
export function onDecimals(v: number): number {
  if (reading === undefined) return v;
  const got = halfCount(v);
  if (got === undefined) return v;
  if (got.odd) reading.off = true;
  return got.v;
}

/** A room's centre line, `v` in doubles: in a reading, exact to the half millionth. It is no coordinate until a
 *  statement reads it, and one that does gives the reading up where the half is odd. */
export const centreLine = (v: number): number => (reading === undefined ? v : (halfCount(v)?.v ?? v));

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

/** A rectangle's right (`x`) and bottom (`y`) edges while its plan is resolved. What compares an edge with another
 *  reads this, never its own sum. */
export const farEdges = (r: Rect): { x: number; y: number } => ({
  x: onDecimals(r.at.x + r.size.w),
  y: onDecimals(r.at.y + r.size.h),
});

/** {@link farEdges} of a rectangle of a resolved plan, by the reading that resolved it. */
export function resolvedFarEdges(r: Rect): { x: number; y: number } {
  const x = r.at.x + r.size.w;
  const y = r.at.y + r.size.h;
  return decimalRects.has(r) ? { x: nearest(x), y: nearest(y) } : { x, y };
}

/** Record that `r` was resolved by a reading that stands. */
export function markDecimal(r: object): void {
  decimalRects.add(r);
}
