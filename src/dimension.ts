/**
 * The dimension a number is proven to have (AF10 step 2): how many lengths were multiplied to
 * make it. Carried on the number {@link Value} that arithmetic allocates in any case (its `d`),
 * so tracking it allocates nothing and costs no evaluation step.
 *
 * Only what is proven is tracked. The proofs start from three places: a literal written with a
 * unit (`4m`, `12ft`: a length), a room-edge datum (`hall.right`: a length) and what counts (a
 * range's items, `len(…)`: a count). A bare number proves nothing: `3000` may be a length, a
 * count or an area, so a product or quotient with one is unknown. A sum is the exception: a bare
 * number added to a length or an area can only be one itself.
 *
 * A dimension is a small integer, so it needs no object: the exponent of length (`-4`…`4`;
 * `0` is a ratio, `1` a length, `2` an area, `3` a volume), {@link DIM_COUNT} for a count, or a
 * {@link isMixed mixed} code for a sum or difference of two different dimensions. `undefined`
 * is "not proven", and every operation on it stays `undefined`.
 */
export type Dim = number;

export const DIM_RATIO: Dim = 0;
export const DIM_LENGTH: Dim = 1;
export const DIM_AREA: Dim = 2;
/** A count: a range's item, `len(…)`. A plain number, as a ratio is, but one that counts. */
export const DIM_COUNT: Dim = 50;
/** Exponents past this are not tracked (the product is "not proven"). */
const MAX_EXP = 4;
const MIXED = 100;
const SPAN = 2 * MAX_EXP + 1;

/** A sum or difference of two different dimensions: never a quantity, whatever reads it. */
export const isMixed = (d: Dim): boolean => d >= MIXED;
/** The exponent of length of a dimension that is not mixed (a count is a plain number: 0). */
export const exponentOf = (d: Dim): number => (d === DIM_COUNT ? 0 : d);
const mixedOf = (a: number, b: number): Dim => MIXED + (a + MAX_EXP) * SPAN + (b + MAX_EXP);
/** The two exponents a mixed dimension was made of, in the order written. */
export const mixedParts = (d: Dim): [number, number] => [
  Math.floor((d - MIXED) / SPAN) - MAX_EXP,
  ((d - MIXED) % SPAN) - MAX_EXP,
];

/** `a * b` (`sign` 1) or `a / b` (`sign` -1): the exponents add; unknown unless both are proven. */
export function dimProduct(a: Dim | undefined, b: Dim | undefined, sign: 1 | -1): Dim | undefined {
  if (a === undefined || b === undefined || isMixed(a) || isMixed(b)) return undefined;
  if (a === DIM_COUNT && b === DIM_COUNT) return sign === 1 ? DIM_COUNT : DIM_RATIO;
  const e = exponentOf(a) + sign * exponentOf(b);
  return Math.abs(e) > MAX_EXP ? undefined : e;
}

/**
 * `a + b`, `a - b`, `a % b`, and each further argument of `min`/`max`: both sides are one
 * quantity. Two proven dimensions that differ make a mixed one. Beside an unproven side, a length
 * or a higher power stands (the bare number can only be one too); a ratio or a count does not
 * (`100 + i` is as likely `i` millimetres), and a count beside a length is read the same way.
 */
export function dimSum(a: Dim | undefined, b: Dim | undefined): Dim | undefined {
  // A count beside anything but a count proves no more than a bare number does (`W + i`).
  if (a !== b) {
    if (a === DIM_COUNT) a = undefined;
    if (b === DIM_COUNT) b = undefined;
  }
  if (a === undefined || b === undefined) {
    const k = a ?? b;
    return k !== undefined && (isMixed(k) || exponentOf(k) >= 1) ? k : undefined;
  }
  if (isMixed(a)) return a;
  if (isMixed(b)) return b;
  return a === b ? a : mixedOf(a, b);
}

/** `sqrt(a)`: half the exponent when it is even (the side of an area is a length). */
export function dimSqrt(a: Dim | undefined): Dim | undefined {
  if (a === undefined || isMixed(a) || a === DIM_COUNT || a % 2 !== 0) return undefined;
  return a / 2;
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

/** A proven dimension in words, for a message: `an area (a length times a length)`. */
export function dimName(d: Dim): string {
  if (d === DIM_COUNT) return "a count (a plain number)";
  if (!isMixed(d)) return POWER(d);
  const [a, b] = mixedParts(d);
  const short = (e: number): string => POWER(e).replace(/ \(.*$/, "");
  return `a sum or difference of ${short(a)} and ${short(b)}`;
}
