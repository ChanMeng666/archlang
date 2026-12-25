/**
 * Feet and inches as text: the notation a drawing prints (`12'-6 1/2"`), the reading of that
 * notation, square feet, the architectural scale (`1/4" = 1'-0"`) and the source literal
 * (`12ft6in`), all over one integer, the count of sixteenths of an inch ({@link SIXTEENTH_INCH},
 * `src/plan-units.ts`).
 *
 * Nothing in the compiler calls this module yet: no syntax selects feet and inches, every plan is in
 * millimetres, and no output changes. It is the display and source half of ADR 0037, written and
 * pinned before the setting that will use it.
 *
 * **Round once.** A length is rounded to a whole sixteenth once, half away from zero
 * ({@link roundSixteenths}), and every figure after that is integer arithmetic on the count: `%` and
 * a division that is exact because the remainder was taken off first. So a carry is never a second
 * rounding: 11 31/32 in is 192 sixteenths, which prints `1'-0"`, never `12"` or `0'-12"`. An area is
 * rounded once to a whole square foot the same way ({@link squareFeet}), and a total is the sum of
 * the unrounded areas rounded once ({@link squareFeetTotal}), never a sum of rounded figures.
 *
 * The arithmetic is `+ − × ÷ %` and `Math.round` on doubles, which ECMA-262 specifies exactly
 * (ADR 0022 § 2); the rest is string work (digit strings, two anchored regular expressions,
 * `Number` and `parseFloat` on digit runs), which the standard also fixes. No transcendental
 * function and nothing of the host's, so every engine agrees on every byte.
 */

import { plainDigits } from "./num-format.js";

/*
 * Two digit-string helpers, the same as the private pair `imperialToMm` uses in `src/num-format.ts`.
 * They are repeated here so that module is not edited: while nothing calls this one, the built core
 * stays byte for byte what it was. The step that wires the setting in shares one pair.
 */

/** The decimal digit string `d` (no sign, no dot) times the small non-negative integer `k`. Linear. */
function mulDigits(d: string, k: number): string {
  const out: number[] = [];
  let carry = 0;
  for (let i = d.length - 1; i >= 0; i--) {
    const v = (d.charCodeAt(i) - 48) * k + carry;
    out.push(v % 10);
    carry = Math.floor(v / 10);
  }
  for (; carry > 0; carry = Math.floor(carry / 10)) out.push(carry % 10);
  return out.reverse().join("");
}

/** The sum of two decimal digit strings (no sign, no dot). Linear. */
function addDigits(a: string, b: string): string {
  const out: number[] = [];
  let carry = 0;
  for (let i = a.length - 1, j = b.length - 1; i >= 0 || j >= 0; i--, j--) {
    const v = (i >= 0 ? a.charCodeAt(i) - 48 : 0) + (j >= 0 ? b.charCodeAt(j) - 48 : 0) + carry;
    out.push(v % 10);
    carry = v >= 10 ? 1 : 0;
  }
  if (carry > 0) out.push(1);
  return out.reverse().join("");
}

/** Sixteenths of an inch in one inch and in one foot. */
export const SIXTEENTHS_PER_INCH = 16;
export const SIXTEENTHS_PER_FOOT = 192;

/** Square sixteenths in one square foot: 192². */
export const SQ_SIXTEENTHS_PER_SQ_FOOT = 36_864;

/**
 * The scale denominators an imperial sheet picks from when it fits itself: 1/4, 1/8 and 1/16 inch to
 * the foot. A plan may still declare any other scale.
 */
export const IMPERIAL_SCALE_DENOMINATORS = [48, 96, 192] as const;

/**
 * A length in sixteenths rounded to a whole sixteenth, half away from zero, so a mirrored length
 * rounds to the mirrored figure. Never `-0`. A non-finite value is 0: the number domain is closed
 * upstream (`E_NON_FINITE`, `E_OUT_OF_RANGE`), and this is the same backstop `fmt3` keeps.
 */
export function roundSixteenths(v: number): number {
  if (!Number.isFinite(v)) return 0;
  const r = Math.round(Math.abs(v));
  return v < 0 && r !== 0 ? -r : r;
}

/**
 * A non-negative whole count of sixteenths as inches only: `7 3/4"`, `3/4"`, `18"`, `0"`. After feet
 * (`afterFeet`) the whole inches are always written, so a bare fraction keeps its zero: `0 1/2"`.
 */
function inchesText(n: number, afterFeet = false): string {
  let num = n % SIXTEENTHS_PER_INCH;
  const whole = (n - num) / SIXTEENTHS_PER_INCH;
  if (num === 0) return `${plainDigits(whole)}"`;
  let den = SIXTEENTHS_PER_INCH;
  while (num % 2 === 0) {
    num /= 2;
    den /= 2;
  }
  const fraction = `${plainDigits(num)}/${plainDigits(den)}"`;
  return whole === 0 && !afterFeet ? fraction : `${plainDigits(whole)} ${fraction}`;
}

/**
 * A length in sixteenths as a drawing prints it, to the nearest sixteenth ({@link roundSixteenths}):
 *
 * - a foot or more: feet, a hyphen, then inches 0 to 11 with a reduced fraction: `12'-6"`,
 *   `12'-6 1/2"`, `12'-0"`, `12'-0 1/2"`;
 * - under a foot: inches only: `7 3/4"`, `6"`;
 * - under an inch: the fraction only: `3/4"`;
 * - nothing: `0"`.
 *
 * A negative length carries one leading `-` for the whole figure (`-12'-6"` is minus twelve feet
 * six). {@link readFeetInches} reads every string this prints back to the same count, for a count
 * within 2⁵³; the modelling range is about 2.1 × 10⁷ sixteenths. Past 2⁵³ the figure is still
 * printed, from a double that is already a whole number, and the reader returns `null` for it.
 */
export function fmtFeetInches(sixteenths: number): string {
  const n = roundSixteenths(sixteenths);
  const a = Math.abs(n);
  const inches = a % SIXTEENTHS_PER_FOOT;
  const feet = (a - inches) / SIXTEENTHS_PER_FOOT;
  const body = feet === 0 ? inchesText(a) : `${plainDigits(feet)}'-${inchesText(inches, true)}`;
  return n < 0 ? `-${body}` : body;
}

/** A feet-and-inches text read as a length: the count, and the precision it was written to. */
export interface FeetInchesReading {
  /** The written length in sixteenths of an inch: a whole number. */
  readonly sixteenths: number;
  /**
   * One unit in the last written place, in sixteenths: 192 for feet alone (`12'`), 16 for whole
   * inches, and `16 / d` for a fraction written over `d` (`1/2"` is 8, `3/16"` is 1).
   */
  readonly step: number;
}

const INCHES = /^(?:(\d+)(?: (\d+)\/(\d+))?|(\d+)\/(\d+))"$/;
const FEET = /^(\d+)'(?:[- ]?(.+))?$/;

/** The inches part of a text (`6"`, `6 1/2"`, `1/2"`), or `null`. */
function readInches(text: string): FeetInchesReading | null {
  const m = INCHES.exec(text);
  if (!m) return null;
  const whole = Number(m[1] ?? "0");
  const numText = m[2] ?? m[4];
  if (numText === undefined) return { sixteenths: whole * SIXTEENTHS_PER_INCH, step: SIXTEENTHS_PER_INCH };
  const num = Number(numText);
  const den = Number(m[3] ?? m[5]);
  // A proper fraction over 2, 4, 8 or 16; `2/4` is read (it states a length), `5/3` and `1/32` are not.
  if (!(den === 2 || den === 4 || den === 8 || den === 16) || num <= 0 || num >= den) return null;
  const step = SIXTEENTHS_PER_INCH / den;
  return { sixteenths: whole * SIXTEENTHS_PER_INCH + num * step, step };
}

/**
 * A text read as a length in feet and inches, or `null` when it is not one.
 *
 * Read, as the whole text (surrounding spaces allowed): what {@link fmtFeetInches} prints, and the
 * same figure written a little differently: feet alone (`12'`); the feet and inches joined by a
 * hyphen, one space or nothing (`12'-6"`, `12' 6"`, `12'6"`); a zero-foot lead (`0'-6"`); a fraction
 * not reduced (`6 2/4"`) or with no zero before it after feet (`12'-1/2"`); leading zeros
 * (`007'-06"`); inches past a foot when no feet are written (`18"`); and one leading `-`, with no
 * space after it, for a negative length.
 *
 * **A sign is the caller's to judge.** A text with a leading `-` comes back with a negative count,
 * `-0"` as 0. A check of a dimension's text against its measured span, which is never negative,
 * should treat a negative reading as "no claim to check", as it treats `null`, and not as a
 * mismatch: this function reads the figure and does not know what it is compared with.
 *
 * Not read, because it is not a well-formed figure or not one this notation can state exactly:
 * inches of 12 or more after feet (`12'-15"`), a fraction that is not proper or not over 2, 4, 8 or
 * 16 (`1/32"`, `5/4"`), a decimal (`6.5"`), a grouped number (`1,200'`), a unit word (`12 ft`), the
 * typographic primes, and a count past 2⁵³. A caller that checks a text against a length treats
 * `null` as "no claim to check".
 *
 * `fmtFeetInches(r.sixteenths) === text` exactly when the text is in the printed form.
 */
export function readFeetInches(text: string): FeetInchesReading | null {
  const t = text.trim();
  const negative = t.startsWith("-");
  const body = negative ? t.slice(1) : t;
  let reading: FeetInchesReading | null;
  const f = FEET.exec(body);
  if (f) {
    const feet = Number(f[1]) * SIXTEENTHS_PER_FOOT;
    if (f[2] === undefined) reading = { sixteenths: feet, step: SIXTEENTHS_PER_FOOT };
    else {
      const inches = readInches(f[2]);
      if (!inches || inches.sixteenths >= SIXTEENTHS_PER_FOOT) return null;
      reading = { sixteenths: feet + inches.sixteenths, step: inches.step };
    }
  } else reading = readInches(body);
  if (!reading || !Number.isSafeInteger(reading.sixteenths)) return null;
  return negative && reading.sixteenths !== 0 ? { sixteenths: -reading.sixteenths, step: reading.step } : reading;
}

/**
 * An area in square sixteenths as whole square feet, rounded once, half away from zero. The
 * remainder is taken off before the division, so the division is exact and a half (a 7 ft by
 * 6 ft 6 in room is 45.5 sq ft) always rounds the same way; the route through square metres does
 * not keep that half. Never `-0`; a non-finite area is 0, as in {@link roundSixteenths}.
 */
export function squareFeet(area: number): number {
  if (!Number.isFinite(area)) return 0;
  const a = Math.abs(area);
  const rem = a % SQ_SIXTEENTHS_PER_SQ_FOOT;
  const whole = (a - rem) / SQ_SIXTEENTHS_PER_SQ_FOOT + (rem * 2 >= SQ_SIXTEENTHS_PER_SQ_FOOT ? 1 : 0);
  return area < 0 && whole !== 0 ? -whole : whole;
}

/**
 * The total of several areas in whole square feet: the areas are added unrounded, in the order
 * given, and the sum is rounded once. Three rooms of 45.4 sq ft total 136, not the 135 their three
 * printed figures add up to. The sum is exact, and so independent of the order, while every area is
 * a multiple of one power of two and the total stays under 2⁵³ of it, which holds for rooms whose
 * corners are whole or half sixteenths.
 */
export function squareFeetTotal(areas: readonly number[]): number {
  let sum = 0;
  for (const a of areas) sum += a;
  return squareFeet(sum);
}

/** {@link squareFeet} as digits, with no unit word: `"46"`. */
export function fmtSquareFeet(area: number): string {
  return plainDigits(squareFeet(area));
}

/**
 * A scale `1:denom` as inches to the foot, `1/4" = 1'-0"` for 1:48, or `null` when one foot on the
 * ground is not a whole number of sixteenths on paper (1:50, 1:100, 1:128), which a caller prints
 * as `1:denom`. So is an enlargement or any other denominator that is not a whole number. The paper
 * side is inches only, so full size is `12" = 1'-0"` and 1:8 is `1 1/2" = 1'-0"`.
 */
export function fmtArchScale(denom: number): string | null {
  if (!Number.isInteger(denom) || denom <= 0 || SIXTEENTHS_PER_FOOT % denom !== 0) return null;
  return `${inchesText(SIXTEENTHS_PER_FOOT / denom)} = 1'-0"`;
}

/**
 * The denominator of a scale written as two lengths around `=` (`1/4" = 1'-0"` is 48,
 * `1" = 10'` is 120), or `null` when either side is not a positive length {@link readFeetInches}
 * reads or the ratio is not a whole number. One space, or none, on each side of the `=`.
 */
export function readArchScale(text: string): number | null {
  const t = text.trim();
  const eq = t.indexOf("=");
  if (eq === -1 || t.indexOf("=", eq + 1) !== -1) return null;
  const left = t.slice(0, t.charAt(eq - 1) === " " ? eq - 1 : eq);
  const right = t.slice(t.charAt(eq + 1) === " " ? eq + 2 : eq + 1);
  // `readFeetInches` allows spaces round a text; around the `=` only the one space is.
  if (left !== left.trimEnd() || right !== right.trimStart()) return null;
  const paper = readFeetInches(left);
  const ground = readFeetInches(right);
  if (!paper || !ground || paper.sixteenths <= 0 || ground.sixteenths <= 0) return null;
  return ground.sixteenths % paper.sixteenths === 0 ? ground.sixteenths / paper.sixteenths : null;
}

/** An imperial source literal read as sixteenths: the count, and whether the literal states it exactly. */
export interface SixteenthsOfLiteral {
  /** The literal in sixteenths, rounded half away from zero to a whole one when it is not exact. */
  readonly sixteenths: number;
  /** Whether the literal is a whole number of sixteenths as written (`0.5in` is; `0.03in` is not). */
  readonly exact: boolean;
}

/**
 * An imperial length literal (`12ft`, `6in`, `12ft6in`) in sixteenths of an inch. `feet` and
 * `inches` are the literal's raw decimal digit strings, as {@link imperialToMm} takes them (`""` for
 * an absent part). The arithmetic is on the digit strings (×12, +, ×16, then a decimal shift), never
 * a float multiply, so `exact` is decided on the written digits: `12ft` is 2304, `0.5in` is 8,
 * `1.5ft` is 288, and `0.03in` is 0 and not exact. An inexact literal comes back as the nearest
 * whole sixteenth, a half going up, for a caller that offers it as a correction. Linear in the
 * digits written. `exact` is `false` for a count past 2⁵³, which a double may not hold (the
 * modelling range is far below it); a count beyond the doubles comes back `Infinity`.
 */
export function imperialToSixteenths(feet: string, inches: string): SixteenthsOfLiteral {
  const split = (s: string): [string, string] => {
    const dot = s.indexOf(".");
    return dot === -1 ? [s, ""] : [s.slice(0, dot), s.slice(dot + 1)];
  };
  const [fi, ff] = split(feet);
  const [ii, iff] = split(inches);
  const places = Math.max(ff.length, iff.length);
  const ftScaled = `${fi}${ff.padEnd(places, "0")}` || "0";
  const inScaled = `${ii}${iff.padEnd(places, "0")}` || "0";
  // sixteenths × 10^places = (12·ft + in) × 16.
  const scaled = mulDigits(addDigits(mulDigits(ftScaled, 12), inScaled), SIXTEENTHS_PER_INCH);
  if (places === 0) {
    const n = parseFloat(scaled);
    return { sixteenths: n, exact: Number.isSafeInteger(n) };
  }
  const padded = scaled.padStart(places + 1, "0");
  const cut = padded.length - places;
  let exact = true;
  for (let i = cut; i < padded.length && exact; i++) exact = padded.charCodeAt(i) === 48;
  let whole = padded.slice(0, cut);
  if (padded.charCodeAt(cut) >= 53) whole = addDigits(whole, "1");
  const n = parseFloat(whole);
  return { sixteenths: n, exact: exact && Number.isSafeInteger(n) };
}

/**
 * A whole, non-negative count of sixteenths as a source literal the lexer reads: `12ft6in`, `12ft`,
 * `6.5in`, `12ft0.0625in`, and `0` for nothing. Feet are written from one foot up, and the inches as
 * an exact decimal (a sixteenth is 0.0625, so four places at most). `null` for a negative count (a
 * literal has no sign; negation is the unary operator), a fraction of a sixteenth, or a count past
 * 2⁵³. {@link imperialToSixteenths} reads every literal this writes back to the same count, exactly.
 */
export function fmtImperialLiteral(sixteenths: number): string | null {
  if (!Number.isSafeInteger(sixteenths) || sixteenths < 0) return null;
  if (sixteenths === 0) return "0";
  const rem = sixteenths % SIXTEENTHS_PER_FOOT;
  const feet = (sixteenths - rem) / SIXTEENTHS_PER_FOOT;
  // rem / 16 is under 12 with at most four decimals: an exact double that prints in full.
  const inches = rem === 0 ? "" : `${plainDigits(rem / SIXTEENTHS_PER_INCH)}in`;
  return feet === 0 ? inches : `${plainDigits(feet)}ft${inches}`;
}
