/** Exact arithmetic shared by the site reader and the height facts. */
import type { Ratio } from "./terrain.js";

/** One double's bits, read without allocating per call. */
const BITS = new DataView(new ArrayBuffer(8));
const ctz32 = (x: number): number => 31 - Math.clz32(x & -x);

/**
 * The fewest binary fraction digits of `v`: the least `k` with `v · 2^k` an integer. Read off the
 * bits (the exponent, less the significand's trailing zeros), so it costs the same for `0.5` as for
 * `2⁻¹⁰⁷⁴` and allocates nothing: the charge is sized from it before any BigInt is made.
 */
export function fractionBits(v: number): number {
  if (Number.isInteger(v)) return 0;
  BITS.setFloat64(0, v);
  const hi = BITS.getUint32(0);
  const lo = BITS.getUint32(4);
  const biased = (hi >>> 20) & 0x7ff;
  // The 53-bit significand's top word (the hidden bit unless subnormal); not an integer, so not 0.
  const top = (hi & 0xfffff) | (biased === 0 ? 0 : 0x100000);
  const zeros = lo !== 0 ? ctz32(lo) : 32 + ctz32(top);
  return (biased === 0 ? 1074 : 1075 - biased) - zeros;
}

/** A double as `m / 2^k`, exactly (every finite double is one): `|m| < 2⁵³`, so scaling by powers
 *  of two is exact, in two factors where `2^k` alone would overflow. */
export function dyadic(v: number): { m: bigint; k: number } {
  const k = fractionBits(v);
  const first = Math.min(k, 1000);
  return { m: BigInt(v * 2 ** first * 2 ** (k - first)), k };
}

/** `n / d` to the nearest 0.001, ties to even, in BigInt, then the double nearest that. */
export function round3(r: Ratio): number {
  const num = r.n * 1000n;
  let q = num / r.d;
  let rem = num % r.d;
  if (rem < 0n) {
    q -= 1n;
    rem += r.d;
  }
  const twice = 2n * rem;
  if (twice > r.d || (twice === r.d && (q & 1n) === 1n)) q += 1n;
  return Number(q) / 1000;
}
