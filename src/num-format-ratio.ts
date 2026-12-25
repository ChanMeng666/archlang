/**
 * How a ratio is printed (`keep site coverage`, `keep site far`, ADR 0038).
 * Apart from `./num-format.ts` because the playground's compiler chunk takes whole files (`src/compile-path.ts`), and no drawing prints one.
 */

/**
 * An integer count `q` of 0.000001 as its exact decimal, built from the integer's digits with no
 * division, as `fmtHalfLattice` (`./num-format.ts`) is: `207400 → "0.2074"`, `-1 → "-0.000001"`, `0 → "0"`.
 * A non-integer is a caller bug and throws.
 */
export function fmtMillionths(q: number): string {
  if (!Number.isSafeInteger(q)) throw new RangeError(`fmtMillionths: ${q} is not an integer count`);
  const a = Math.abs(q);
  const whole = Math.floor(a / 1e6);
  const frac = String(a % 1e6)
    .padStart(6, "0")
    .replace(/0+$/, "");
  const body = frac === "" ? String(whole) : `${whole}.${frac}`;
  return q < 0 ? `-${body}` : body;
}

/**
 * An integer count `q` of 0.000001 as a percentage, exact: `207400 → "20.74"`, `1 → "0.0001"`.
 */
export function fmtMillionthsPercent(q: number): string {
  if (!Number.isSafeInteger(q)) throw new RangeError(`fmtMillionthsPercent: ${q} is not an integer count`);
  const a = Math.abs(q);
  const whole = Math.floor(a / 1e4);
  const frac = String(a % 1e4)
    .padStart(4, "0")
    .replace(/0+$/, "");
  const body = frac === "" ? String(whole) : `${whole}.${frac}`;
  return q < 0 ? `-${body}` : body;
}
