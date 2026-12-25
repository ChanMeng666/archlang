/**
 * The two places a length changes unit: {@link planLen} takes a millimetre constant into a plan's
 * unit, and {@link mmOf} takes a plan's number back out to millimetres. Between them a plan's
 * geometry is in one unit and never converts.
 *
 * Every plan is in millimetres today ({@link MILLIMETRE}), for which both functions return their
 * argument itself, so routing a constant or a reported number through them moves no byte. No syntax
 * selects another unit and nothing in the compiler calls these yet.
 *
 * {@link SIXTEENTH_INCH} is the unit the feet-and-inches design gives an imperial plan. A millimetre
 * constant is not a whole number of sixteenths (1 mm is 80/127 of one), so `planLen` rounds it to
 * the unit's lattice, 1/1024 of a sixteenth. What that buys, and where it stops:
 *
 * - **Sums are exact and do not depend on their order.** A lattice value within the modelling range
 *   is an integer below 2³⁵ over 1024, so a sum of up to 2¹⁷ of them is exact in a double. Without
 *   the lattice, `a + b + c` of converted constants depends on the order of addition.
 * - **A constant moves by at most half a lattice step**, under 0.0008 mm. For a constant written with
 *   up to three decimals of a millimetre, the result is the lattice value nearest the true quotient.
 * - **Out and back is the identity:** `planLen(mmOf(v, u), u) === v` for every lattice value `v`
 *   within the range, whole sixteenths included.
 * - **A cross product is exact only while it fits.** `orient2d` multiplies two differences. On whole
 *   units it is exact across the whole modelling range (ADR 0020). On this lattice each difference
 *   carries 10 more bits, so the products are exact only while `|dx · dy|` stays under
 *   {@link exactProductLimit}: 2³³ square sixteenths, a 147 m by 147 m reach. Past it the computed
 *   sign is still never the opposite of the true one, and a true zero is still computed as zero; the
 *   one failure is a non-zero value computed as zero (three points read as collinear when they are
 *   off by less than the rounding). A predicate that needs more than that must take the `BigInt`
 *   path, as `src/terrain.ts` does for points that are not whole units.
 *
 * Only `+ − × ÷` and `Math.round`, which ECMA-262 specifies exactly (ADR 0022 § 2), so every engine
 * agrees on every bit.
 */

import { MODEL_RANGE_MM } from "./num-format.js";

/**
 * A plan's unit of length: `num / den` of it make one millimetre. `lattice` is how many steps
 * `planLen` divides one unit into, a power of two, or 0 to convert without rounding.
 */
export interface PlanUnit {
  readonly num: number;
  readonly den: number;
  readonly lattice: number;
}

/** The millimetre: every plan's unit today. Both conversions are the identity. */
export const MILLIMETRE: PlanUnit = { num: 1, den: 1, lattice: 0 };

/** Lattice steps in one sixteenth of an inch. */
export const SIXTEENTH_LATTICE = 1024;

/** The sixteenth of an inch: 1 in is 25.4 mm exactly, so 1 mm is 80/127 of a sixteenth. */
export const SIXTEENTH_INCH: PlanUnit = { num: 80, den: 127, lattice: SIXTEENTH_LATTICE };

/**
 * A millimetre constant in the plan's unit. The identity for {@link MILLIMETRE} (the same double,
 * `-0` and non-finite values included). Otherwise `mm × num / den`, rounded half away from zero to
 * the unit's lattice, so `planLen(-x) === -planLen(x)` and a mirrored plan gets mirrored constants.
 */
export function planLen(mm: number, unit: PlanUnit): number {
  if (unit === MILLIMETRE || (unit.num === unit.den && unit.lattice === 0)) return mm;
  if (unit.lattice === 0) return (mm * unit.num) / unit.den;
  const steps = (Math.abs(mm) * (unit.num * unit.lattice)) / unit.den;
  // Past 2⁵³ a double is already an integer; `Math.round` would add nothing, and NaN stays NaN.
  const rounded = Math.round(steps) / unit.lattice;
  return mm < 0 ? -rounded : rounded;
}

/** A number of the plan, in millimetres. The identity for {@link MILLIMETRE}; else `v × den / num`. */
export function mmOf(v: number, unit: PlanUnit): number {
  if (unit === MILLIMETRE || unit.num === unit.den) return v;
  return (v * unit.den) / unit.num;
}

/** An area of the plan, in square millimetres: `mmOf` applied twice. */
export function mm2Of(area: number, unit: PlanUnit): number {
  if (unit === MILLIMETRE || unit.num === unit.den) return area;
  return (area * (unit.den * unit.den)) / (unit.num * unit.num);
}

/** The modelling range (`MODEL_RANGE_MM`) in the plan's unit, unrounded: compare `mmOf(v)` with the
 *  range itself where a verdict is needed; this is for stating bounds. */
export function modelRange(unit: PlanUnit): number {
  return (MODEL_RANGE_MM * unit.num) / unit.den;
}

/**
 * The largest `|dx · dy|`, in square units, for which a product of two differences of lattice values
 * is exact in a double: 2⁵³ over the lattice squared. For whole units that is 2⁵³; for
 * {@link SIXTEENTH_INCH} it is 2³³.
 */
export function exactProductLimit(unit: PlanUnit): number {
  const steps = unit.lattice === 0 ? 1 : unit.lattice;
  return 2 ** 53 / (steps * steps);
}
