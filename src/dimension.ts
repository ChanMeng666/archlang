/**
 * The dimension a number is proven to have (AF10 step 2): how many lengths were multiplied to
 * make it. Carried on the number {@link Value} that arithmetic allocates in any case (its `d`),
 * so tracking it allocates nothing and costs no evaluation step.
 *
 * Only what is proven is tracked. The proofs start from three places: a literal written with a
 * unit (`4m`, `12ft`: a length), a room-edge datum (`hall.right`: a length) and what counts (a
 * range's items, `len(…)`). A bare number proves nothing: `3000` may be a length, a count or an
 * area, so a product or quotient with one is unknown. A sum is the exception: a bare number added
 * to a length or an area can only be one itself.
 *
 * What counts is not known to be a plain number: `for x in 0..4000` may mean `x` millimetres. So a
 * count is the RANGE of exponents 0 to 1, and a dimension is a range in general: `i * W` is a
 * length or an area (quiet where a length is read), `i * W * D` an area or a volume (never a
 * length). A slot reports only when the exponent it reads lies outside the whole range.
 *
 * A dimension is a small integer, so it needs no object: a range of exponents of length within
 * `-4`…`4` (`0` a ratio, `1` a length, `2` an area, `3` a volume), or a {@link isMixed mixed} code
 * for a sum or difference of two dimensions that cannot be one. `undefined` is "not proven", and
 * every operation on it stays `undefined`.
 *
 * A stated limit: a sum is read two values at a time, in the order written, and a bare number
 * beside a ratio or a count proves nothing, so `W / D + 100 + W` loses the ratio before the length
 * arrives and is quiet, where `W / D + W + 100` is reported. Only a report is ever missed; the
 * order never makes one. `min` and `max` see all their arguments at once and join the proven ones
 * first (`dimOfAll`, `src/builtins.ts`).
 */
export type Dim = number;

/** Exponents past this are not tracked (the result is "not proven"). */
const MAX_EXP = 4;
const SPAN = 2 * MAX_EXP + 1;
const MIXED = SPAN * SPAN;

/** The range of exponents `lo`…`hi`, or undefined when it leaves the tracked exponents. */
const range = (lo: number, hi: number): Dim | undefined =>
  lo < -MAX_EXP || hi > MAX_EXP ? undefined : (lo + MAX_EXP) * SPAN + (hi + MAX_EXP);
const loOf = (d: Dim): number => Math.floor(d / SPAN) - MAX_EXP;
const hiOf = (d: Dim): number => (d % SPAN) - MAX_EXP;

export const DIM_RATIO: Dim = range(0, 0)!;
export const DIM_LENGTH: Dim = range(1, 1)!;
export const DIM_AREA: Dim = range(2, 2)!;
/** What counts (a range's item, `len(…)`): a plain number, or the same number of millimetres. */
export const DIM_COUNT: Dim = range(0, 1)!;

/** A sum or difference of two dimensions that cannot be one: never a quantity, whatever reads it. */
export const isMixed = (d: Dim): boolean => d >= MIXED;
/** Whether a dimension that is not mixed may have the exponent `e` (1 a length, 0 a plain number). */
export const mayBe = (d: Dim, e: number): boolean => !isMixed(d) && loOf(d) <= e && e <= hiOf(d);
/** Whether a dimension that is not mixed is at least an area: two or more lengths multiplied. */
export const atLeastArea = (d: Dim): boolean => !isMixed(d) && loOf(d) >= 2;

/** `a * b` (`sign` 1) or `a / b` (`sign` -1): the exponents add; unknown unless both are proven. */
export function dimProduct(a: Dim | undefined, b: Dim | undefined, sign: 1 | -1): Dim | undefined {
  if (a === undefined || b === undefined || isMixed(a) || isMixed(b)) return undefined;
  return sign === 1 ? range(loOf(a) + loOf(b), hiOf(a) + hiOf(b)) : range(loOf(a) - hiOf(b), hiOf(a) - loOf(b));
}

/**
 * `a + b`, `a - b`, `a % b`, and each further argument of `min`/`max`: both sides are one
 * quantity, so the result is what both may be. Two proven dimensions with nothing in common make
 * a mixed one. Beside an unproven side, what is at least a length stands (the bare number can only
 * be one too); a ratio or a count does not (`100 + i` is as likely `i` millimetres).
 */
export function dimSum(a: Dim | undefined, b: Dim | undefined): Dim | undefined {
  if (a === undefined || b === undefined) {
    const k = a ?? b;
    return k !== undefined && (isMixed(k) || loOf(k) >= 1) ? k : undefined;
  }
  if (isMixed(a)) return a;
  if (isMixed(b)) return b;
  const lo = Math.max(loOf(a), loOf(b));
  const hi = Math.min(hiOf(a), hiOf(b));
  // Nothing in common: named by the two exponents nearest each other.
  if (lo > hi) return MIXED + (lo === loOf(a) ? range(loOf(a), hiOf(b))! : range(hiOf(a), loOf(b))!);
  return range(lo, hi);
}

/** `sqrt(a)`: half of each exponent when both are even (the side of an area is a length). */
export function dimSqrt(a: Dim | undefined): Dim | undefined {
  if (a === undefined || isMixed(a) || loOf(a) % 2 !== 0 || hiOf(a) % 2 !== 0) return undefined;
  return range(loOf(a) / 2, hiOf(a) / 2);
}

const POWER = (e: number): string =>
  e === 0
    ? "a ratio (a plain number)"
    : e === 1
      ? "a length"
      : e === 2
        ? "an area (a length times a length)"
        : e === 3
          ? "a volume (three lengths multiplied)"
          : e > 0
            ? `${e} lengths multiplied`
            : e === -1
              ? "a number per length"
              : `a number divided by ${-e} lengths`;
const short = (e: number): string => POWER(e).replace(/ \(.*$/, "");

/** A proven dimension in words, for a message: `an area (a length times a length)`. */
export function dimName(d: Dim): string {
  if (isMixed(d)) {
    // The two exponents are stored as one range code, in the order written.
    const parts = d - MIXED;
    return `a sum or difference of ${short(loOf(parts))} and ${short(hiOf(parts))}`;
  }
  const lo = loOf(d);
  const hi = hiOf(d);
  if (lo === hi) return POWER(lo);
  if (lo === 0 && hi === 1) return "a count";
  // A range comes only from a count (a plain number, or that many millimetres).
  return hi === lo + 1 ? `${short(lo)} or ${short(hi)}` : `anything from ${short(lo)} to ${short(hi)}`;
}
