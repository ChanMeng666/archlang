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
 * - **A cross product keeps its sign only while it fits.** `orient2d` multiplies two differences. On
 *   whole units it is exact across the whole modelling range (ADR 0020). On this lattice each
 *   difference carries 10 more bits, so the two products are exact only while `|dx · dy|` stays under
 *   2⁵³ over the lattice squared: 2³³ square sixteenths, a 147 m by 147 m reach. A point the compiler
 *   halves (a centre line, a midpoint) sits on 1/2048, where the limit is 2³¹: 73.6 m by 73.6 m.
 *   Within the limit the sign is exact; the value is exact too when the difference also fits in 2⁵³
 *   steps. Past the limit a caller that reads the bare sign never gets the opposite sign and gets
 *   zero for a true zero, but can get zero for a non-zero value; that needs the point within about
 *   2⁻⁵² of the span from the line, some 10⁻⁸ mm at the full range, far under half a lattice step. A
 *   caller that compares the value with a tolerance can be moved either way by the same rounding. A
 *   predicate that needs more takes the `BigInt` path, as `src/terrain.ts` and
 *   `src/geometry/min-rect.ts` do.
 *
 * **A tolerance never goes through `planLen`.** Anything under half a lattice step, 0.000775 mm,
 * rounds to 0 there: `planLen(1e-6, SIXTEENTH_INCH)` is 0, and a probe distance or a vertex tolerance
 * of 0 silently changes a verdict or an area. A tolerance is compared, never added into a coordinate
 * that is kept, so it needs no lattice: it goes through {@link planTol} (a length) or
 * {@link planTol2} (an area, such as a bound on a cross product), which convert without rounding and
 * never return 0 for a non-zero value.
 *
 * **Convert once per compile.** A converted constant is a value of the plan: compute it once, where
 * the plan's unit is known, and pass it in. A conversion written inside a pair loop runs once per
 * pair.
 *
 * Only `+ − × ÷` and `Math.round`, which ECMA-262 specifies exactly (ADR 0022 § 2), so every engine
 * agrees on every bit.
 */

/**
 * A plan's unit of length: `num / den` of it make one millimetre. `lattice` is how many steps
 * `planLen` divides one unit into, a power of two, or 0 to convert without rounding. The modelling
 * range in the unit is `MODEL_RANGE_MM × num / den`; a verdict compares `mmOf(v)` with the range.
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
 * Not for a tolerance: a value under half a lattice step comes back 0 (use {@link planTol}).
 */
export function planLen(mm: number, unit: PlanUnit): number {
  if (unit === MILLIMETRE || (unit.num === unit.den && unit.lattice === 0)) return mm;
  if (unit.lattice === 0) return planTol(mm, unit);
  const steps = (Math.abs(mm) * (unit.num * unit.lattice)) / unit.den;
  // Past 2⁵³ a double is already an integer; `Math.round` would add nothing, and NaN stays NaN.
  const rounded = Math.round(steps) / unit.lattice;
  // Never `-0`: a negative value that rounds to nothing is 0, as `fmt3` prints it.
  return mm < 0 && rounded !== 0 ? -rounded : rounded;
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

/**
 * A millimetre tolerance in the plan's unit, unrounded: `mm × num / den`. For a value that is only
 * compared (a vertex tolerance, a probe distance, a slack), where {@link planLen} would return 0.
 */
export function planTol(mm: number, unit: PlanUnit): number {
  if (unit === MILLIMETRE || unit.num === unit.den) return mm;
  return (mm * unit.num) / unit.den;
}

/** A square-millimetre tolerance in the plan's square unit, unrounded: {@link planTol} twice. */
export function planTol2(mm2: number, unit: PlanUnit): number {
  if (unit === MILLIMETRE || unit.num === unit.den) return mm2;
  return (mm2 * (unit.num * unit.num)) / (unit.den * unit.den);
}
