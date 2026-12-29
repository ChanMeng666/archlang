/**
 * How a ratio is printed (`keep site coverage`, `keep site far`, ADR 0038).
 * Apart from `./num-format.ts` because the playground's compiler chunk takes whole files (`src/compile-path.ts`), and no drawing prints one.
 */

/** Format integer ticks directly, including counts larger than a safe number.
 * The JSON rows use numbers, while the message keeps every digit of a bigint. */
function digits(q: number | bigint, places: number): string {
  const n = BigInt(q);
  const s = (n < 0n ? -n : n).toString().padStart(places + 1, "0");
  const frac = s.slice(-places).replace(/0+$/, "");
  return (n < 0n ? "-" : "") + s.slice(0, -places) + (frac ? `.${frac}` : "");
}

/** A count of 0.000001 as a decimal: 207400 → "0.2074". */
export const fmtMillionths = (q: number | bigint): string => digits(q, 6);

/** A count of 0.000001 as a percentage: 207400 → "20.74". */
export const fmtMillionthsPercent = (q: number | bigint): string => digits(q, 4);
