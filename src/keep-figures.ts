/** The operands and rounded difference shared by linear keeps and clear-span bands.
 * Kept off the drawing path, which never compares a keep. */
import { halfOf, lattice } from "./keep.js";
import { fmtHalfLattice, plainDigits } from "./num-format.js";

/** A centre line in half-lattice units: twice its value, on the lattice, so it is never rounded. */
export const halfOfCentre = (v: number): number => lattice(2 * v);
/**
 * A residual `a − b − c` in half-lattice units, the DIFFERENCE rounded once (R6 as amended by
 * PS4.3b): each value is read as an expression reads it (a datum snapped), the difference is taken
 * exactly as the numbers stand, and only then is it put on the lattice, sign-symmetric. Rounding
 * each value first and subtracting could put a residual of 0.001 mm on two values 0.0005 mm apart
 * on either side of a lattice tie, or hide one. A centre line on either side is compared at twice
 * the difference, so a half-lattice centre is never rounded.
 */
export function diffH(a: { raw: number; centre: boolean }, b: { raw: number; centre: boolean }, c = 0): number {
  const centre = a.centre || b.centre;
  const d = a.raw - b.raw - c;
  const scale = centre ? 2000 : 1000;
  // Conversion, two subtractions and scaling can put a decimal half on either
  // side of the tie. Use the error bound only to select the exact comparison.
  const error = 4 * Number.EPSILON * scale * (Math.abs(a.raw) + Math.abs(b.raw) + Math.abs(c));
  if (Math.abs((Math.abs(d * scale) % 1) - 0.5) <= error) {
    const ticks = decimalDifference(a.raw, b.raw, c, scale);
    return centre ? ticks : 2 * ticks;
  }
  return centre ? lattice(2 * d) : 2 * lattice(d);
}

/** Subtract the three resolved values in common decimal units before rounding.
 * Only the round-tripping digits of three doubles enter this calculation. */
export function decimalDifference(a: number, b: number, c = 0, scale?: number): number {
  const [ai, af = ""] = plainDigits(a).split(".");
  const [bi, bf = ""] = plainDigits(b).split(".");
  const [ci, cf = ""] = plainDigits(c).split(".");
  const places = Math.max(af.length, bf.length, cf.length);
  const units = (i: string, f: string) => BigInt(i + f.padEnd(places, "0"));
  const difference = units(ai!, af) - units(bi!, bf) - units(ci!, cf);
  // A clear span still has its minimum to subtract. Convert the decimal
  // difference once, without first rounding the two face coordinates.
  if (scale === undefined) return Number(`${difference}e-${places}`);
  const n = difference * BigInt(scale);
  const base = 10n ** BigInt(places);
  // BigInt division truncates towards zero.
  return Number((2n * n + (n < 0n ? -base : base)) / (2n * base));
}

/** Quote the operands on their usual ticks only if they explain the signed
 * residual. Otherwise show the resolved decimals that diffH subtracted, including
 * the requested offset. Two different ticks can give the wrong difference too. */
export function figures(a: { h: number; raw: number }, b: { h: number; raw: number }, h: number, offset = 0) {
  const want = halfOf(offset);
  const precise = a.h - b.h - want !== h || (a.h === b.h && a.raw !== b.raw);
  const show = (ticks: number, raw: number) => (precise ? plainDigits(raw) : fmtHalfLattice(ticks));
  return {
    actual: show(a.h, a.raw),
    reference: show(b.h, b.raw),
    apart: show(want, offset),
    distance: show(Math.abs(want), Math.abs(offset)),
    residual: precise ? "rounded residual" : "residual",
    rounded: precise ? " after rounding" : "",
  };
}
