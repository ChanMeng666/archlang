/**
 * The one deterministic number → string formatter (round to N decimals, strip the
 * `-0`). Previously copy-pasted in scene-build, the SVG/DXF backends, the expression
 * evaluator and the source formatter — same shape, three precisions. Output strings
 * are byte-pinned by goldens/snapshots, so each call site keeps its exact historical
 * precision and non-finite behaviour.
 *
 * Invariant: the EXPRESSION language's number domain is closed — the lexer and the evaluator
 * (`E_NON_FINITE`, checked per operation) never admit a non-finite value — and so are the
 * derived quantities the resolver checks (`checkNumberDomain` in `ir.ts`: an element's extent,
 * a room's area, the total area). The resolver also holds every resolved coordinate and length
 * to {@link MODEL_RANGE_MM} and drops an element beyond it, so no backend or glyph ever forms a
 * product from an absurd magnitude. `fmt3`'s `"0"` for NaN/±Infinity is a byte-pinned backstop,
 * NOT a way to represent an overflow, and must not be removed.
 *
 * Also owns `MODEL_RANGE_MM`, `fmtSource` (a computed number as lexable source, on the 0.001 mm
 * lattice) and `plainDigits` (a literal without an exponent, for `arch fmt`); `ir/checks.ts`
 * `checkNumberDomain` (elements' `bounds()` and `measures()`) and `checkDrawnSizes` hold the resolved plan to the range once, after frames are carried, and an
 * element past it is reported once and dropped.
 */

import type { Diagnostic, Span } from "./diagnostics.js";

/**
 * The modelling range: every resolved coordinate and length of a plan lies within
 * ±2²⁵ mm (33,554,432 mm, about 33.5 km), the bound under which ADR 0020 measured plain-double
 * `orient2d` exact on integer coordinates. An element outside it is `E_OUT_OF_RANGE`
 * (`checkNumberDomain`, `src/ir/checks.ts`). Defined once; the docs and the catalogue quote it.
 */
export const MODEL_RANGE_MM = 33_554_432;

/*
 * The settings that are not coordinates or lengths, held to domains derived from the range.
 *
 * Two settings scale a DRAWN length without bound — a wall's hatch `scale` (the pattern tile)
 * and the theme `lineWeight` (every pen). They are not capped as inputs: the resolver measures
 * the tile and the pen on the drawing they belong to and refuses only one that leaves the
 * range (`checkDrawnSizes`, `src/ir/checks.ts`), so a coarse `scale 10` on a house is legal. The
 * three below are held as values, because no legitimate plan comes near them.
 */

/** The largest magnitude of an angle in degrees (`north`, a hatch `angle`): the range's own
 *  bound, read in degrees, so `deg × π / 180` and every sine and cosine of it stay finite
 *  (`north 1e308` overflowed to `Infinity` there and drew `x="NaN"`). */
export const MAX_ANGLE_DEG = MODEL_RANGE_MM;

/** The largest scale denominator a `paper` plan may declare: the sheet, in plan millimetres,
 *  stays within the range (`1:28220` on A0, `1:112977` on A4). */
export function maxScaleDenominator(sheetLongSideMm: number): number {
  return Math.floor(MODEL_RANGE_MM / sheetLongSideMm);
}

/** The one shape of an `E_OUT_OF_RANGE` diagnostic, for every value the range holds. */
export function outOfRangeDiagnostic(message: string, span: Span | undefined, file?: string): Diagnostic {
  return { severity: "error", message, code: "E_OUT_OF_RANGE", span, ...(file ? { file } : {}) };
}

/**
 * Round to an integer, a half going AWAY from zero: `roundAway(-x) === -roundAway(x)` for every x,
 * which `Math.round` (a half toward +∞: 0.5 → 1, −0.5 → −0) does not give. The rounding of the
 * grid snap and of every printed number (backlog M.9, RM-D135), so a plan and its mirror image snap
 * and print as mirror images. Away from a half it is `Math.round` bit for bit, `-0` included.
 */
export const roundAway = (v: number): number => (v < 0 ? -Math.round(-v) : Math.round(v));

/**
 * Printed lengths and waste totals treat a miss of less than 0.000001 as a half.
 * Compare magnitudes to round ties away from zero. Form the open lower boundary
 * in millionths before dividing so e.g. 900.054999 itself stays below the tie.
 */
export function roundHundredths(n: number): number {
  const whole = Math.floor(Math.abs(n) * 100);
  const up = Math.abs(n) > (whole * 10_000 + 4_999) / 1_000_000;
  return (Math.sign(n) * (whole + Number(up))) / 100;
}

/** A dimension or schedule width in millimetres. Coordinates still use fmt2. */
export const fmtMm = (mm: number): string => String(roundHundredths(mm));

// Allow half of 0.0001 mm² at small scales. For larger rooms use a
// representative side length times the coordinate resolution at the model
// limit. This is a rounding tolerance, not a bound for every aspect ratio.
export const areaRoundoff = (mm2: number): number =>
  Math.max(0.00005, Math.sqrt(Math.abs(mm2)) * MODEL_RANGE_MM * Number.EPSILON);

/**
 * A measured area in m² at the requested scale (10 for a stamp, 100 for a row,
 * 1,000,000 for a whole-mm² limit). Divide raw mm² directly by the display unit:
 * 9,075,000 / 10,000 is exactly 907.5, while 9.075 * 100 falls just below it.
 */
export function roundArea(mm2: number, scale: 10 | 100 | 1_000_000 = 100): number {
  // Resolve near halves away from zero. Never move a whole-mm² limit.
  const measured = scale === 1_000_000 ? mm2 : mm2 + Math.sign(mm2) * areaRoundoff(mm2);
  return roundAway(measured / (1_000_000 / scale)) / scale;
}

/** A finite number as an exact decimal: `units / 10^scale`. */
export interface Dec {
  units: bigint;
  scale: number;
}

export const decOf = (n: number): Dec => {
  const [whole, fraction = ""] = plainDigits(n).split(".");
  return { units: BigInt(whole + fraction), scale: fraction.length };
};

const unitsAt = (d: Dec, scale: number) => d.units * 10n ** BigInt(scale - d.scale);

export const decAdd = (a: Dec, b: Dec): Dec => {
  const scale = Math.max(a.scale, b.scale);
  return { units: unitsAt(a, scale) + unitsAt(b, scale), scale };
};

export const decMul = (a: Dec, b: Dec): Dec => ({ units: a.units * b.units, scale: a.scale + b.scale });

export const decSub = (a: Dec, b: Dec): Dec => decAdd(a, { ...b, units: -b.units });

/** Two finite, non-negative numbers in the same decimal units. Only the round-tripping
 * digits of two doubles enter the integers, even for a much longer source literal. */
export function decimalPair(a: number, b: number): [bigint, bigint] {
  const x = decOf(a);
  const y = decOf(b);
  const scale = Math.max(x.scale, y.scale);
  return [unitsAt(x, scale), unitsAt(y, scale)];
}

/** Snap to the nearest grid multiple, ties away from zero. Only the diagnostic's
 * spelling check needs the unadjusted decimal to preserve the original quotation. */
export function snapToGrid(v: number, grid: number, mode?: "written"): number {
  if (!(grid > 0)) return v;
  const q = v / grid;
  const magnitude = Math.abs(q);
  // A computed midpoint can fall just short. Use mm, not a fraction of the grid.
  // Allow for division error in this filter only, then decide the strict boundary in decimal.
  // Below drawing precision a tolerance can reach the next midpoint even from a grid tick.
  const tolerance = mode === "written" || grid < 0.001 ? 0 : 1e-6;
  if (!Number.isInteger(q) && Math.abs((magnitude % 1) - 0.5) <= tolerance / grid + 2 * Number.EPSILON * magnitude) {
    const x = decOf(Math.abs(v));
    const y = decOf(grid);
    const scale = Math.max(6, x.scale, y.scale);
    const n = unitsAt(x, scale);
    const step = unitsAt(y, scale);
    const remainder = n % step;
    const shortfall = step - 2n * remainder;
    const up = remainder !== 0n && (shortfall <= 0n || (tolerance > 0 && shortfall < 2n * 10n ** BigInt(scale - 6)));
    const ticks = Number(n / step + (up ? 1n : 0n));
    return (v < 0 ? -ticks : ticks) * grid;
  }
  return roundAway(q) * grid;
}

/**
 * Build a formatter that rounds via `scale` (100 → 2 dp, 1000 → 3 dp, …) and never
 * emits `-0`. `zeroNonFinite` maps NaN/±Infinity to `"0"` — the expression-evaluator
 * and source-formatter behaviour (geometry backends never see non-finite input).
 */
export function makeNumFmt(scale: number, zeroNonFinite = false): (n: number) => string {
  return (n: number): string => {
    if (zeroNonFinite && !Number.isFinite(n)) return "0";
    let r = roundAway(n * scale) / scale;
    // A FINITE n whose scaled value overflows (|n| above ~1e305) is already an integer — every
    // double past 2^52 is — so rounding is a no-op: keep n rather than print `Infinity`.
    if (!Number.isFinite(r) && Number.isFinite(n)) r = n;
    return Object.is(r, -0) ? "0" : String(r);
  };
}

/** A positive opening width in mm, printed in cm to two decimals. The hundredths
 * digit of the mm value decides the tie before unit conversion or rounding. A width
 * under 0.05 mm, which would round to `0`, prints as {@link WIDTH_CM_FLOOR}: a drawn
 * figure never says a real opening has no width. */
export function fmtWidthCm(mm: number): string {
  const [whole, fraction = ""] = plainDigits(mm).split(".");
  const tenths = Number(whole) * 10 + Number(fraction[0] ?? 0);
  const hundredthsCm = tenths + Number((fraction[1] ?? "0") >= "5");
  return hundredthsCm === 0 ? WIDTH_CM_FLOOR : String(hundredthsCm / 100);
}

/** What {@link fmtWidthCm} prints for a width below its resolution: under 0.01 cm. */
export const WIDTH_CM_FLOOR = "<0.01";

/**
 * The decimal mark a DRAWN number is printed with: `.` unless the plan's `sheet text` says `decimal ","`.
 * It comes from the source, never from the host: no `Intl`, no `toLocaleString`.
 */
export type DecimalMark = "." | ",";

/**
 * A number already printed by the formatter its site always used, with the plan's decimal mark. The one
 * place a comma enters a number, and only drawn text comes here: `describe()`, `lint()`, Plan JSON and
 * every coordinate keep their point. `.` returns its argument, so a plan with no mark keeps its bytes.
 */
export const drawnDecimal = (printed: string, mark: DecimalMark): string =>
  mark === "." ? printed : printed.replace(/\./g, mark);

/**
 * {@link drawnDecimal} undone, for a lint message that quotes a figure the sheet drew. Exact on a drawn
 * number, which holds no mark but its own. `.` returns its argument.
 */
export const plainDecimal = (drawn: string, mark: DecimalMark): string =>
  mark === "." ? drawn : drawn.replace(/,/g, ".");

/** 0 dp — whole millimetres, where a lint rule compares the value it prints. */
export const fmt0 = makeNumFmt(1);
/** 2 dp — Scene labels and SVG coordinates. */
export const fmt2 = makeNumFmt(100);
/** 3 dp, non-finite → "0" — expression stringification and the source formatter. */
export const fmt3 = makeNumFmt(1000, true);

/** Quote an out-of-range value without rounding it back onto the legal boundary. */
export function fmtOutOfRange(n: number, limit = MODEL_RANGE_MM): string {
  const rounded = fmt3(n);
  return Math.abs(Number(rounded)) <= limit ? plainDigits(n) : rounded;
}

/** 4 dp — DXF coordinates. */
export const fmt4 = makeNumFmt(1e4);

/**
 * {@link fmt3} for SOURCE text that a tool computes — for example, dimensions and offsets
 * inserted by `finish` or an importer. What it prints is
 * lexable, and a value on the 0.001 mm lattice reads back as the same double; a value off the
 * lattice reads back rounded to it (that rounding is deliberate for a computed value, whose
 * last digits are float noise):
 *
 * - while `|n| × 1000 ≤ 2⁵³` it is `fmt3` exactly (3 dp, the historical bytes);
 * - above that, `fmt3`'s `Math.round(n × 1000) / 1000` can move the value itself (an integer
 *   near 10²¹ came back 10⁵ off), so the value is printed as `String(n)` — the shortest
 *   decimal that reads back as `n` — with an exponent (1e21 and above) expanded into zeros,
 *   because the lexer has no exponent form and `1e+24` would not re-parse.
 *
 * For an existing literal, retain its spelling or print its value losslessly with `plainDigits`.
 */
export function fmtSource(n: number): string {
  if (!Number.isFinite(n) || Math.abs(n) * 1000 <= 2 ** 53) return fmt3(n);
  return plainDigits(n);
}

/**
 * `n` as a message quotes a value the author wrote: {@link fmt3} when that reads back as `n`, else
 * the shortest decimal that does ({@link plainDigits}). So `2749.9999` is never shown as `2750`
 * (RM1.4: a value `grid` moved, quoted as written). Float noise is dropped ({@link fmtMessage})
 * only when shortening preserves both the written decimal comparison and the tick drawn.
 */
export function fmtWritten(n: number, grid?: number): string {
  const s = fmt3(n);
  if (Number(s) === n) return s;
  const short = Number(fmtMessage(n));
  if (grid && short !== n) {
    if (snapToGrid(short, grid, "written") !== snapToGrid(n, grid, "written")) return plainDigits(n);
    if (snapToGrid(short, grid) !== snapToGrid(n, grid)) return plainDigits(n);
  }
  return plainDigits(short);
}

/**
 * A number as a diagnostic's message prints it (RM9.4): `String(n)`, except that a non-integer in
 * [1e-6, 1e21) whose `String(n)` has more than 15 significant digits prints its 15-digit form. 15 is
 * the most digits every decimal keeps through a double (DBL_DIG), so a value with a short form (a
 * literal the author wrote, `2749.9999`) prints as it did, and only the noise a float sum or product
 * leaves in the 16th and 17th digits is dropped: `12 * 304.8` prints `3657.6`, not
 * `3657.6000000000004`. An integer (`2 ** 53`), a value outside that range, and a non-finite one
 * print exactly as `String(n)`.
 */
export function fmtMessage(n: number): string {
  const a = Math.abs(n);
  return Number.isInteger(n) || !(a >= 1e-6 && a < 1e21) ? String(n) : String(Number(n.toPrecision(15)));
}

/** `n` read back from {@link fmtMessage}: the float noise of a computed ratio dropped, so `tan(45°)` is exactly 1. */
export const atDblDig = (n: number): number => Number(fmtMessage(n));

/**
 * `String(n)` — the shortest decimal that reads back as `n` — with a positive exponent
 * expanded into zeros (`1e+24` → a 1 and 24 zeros), so the lexer, which has no exponent form,
 * reads it back as the same double; a negative exponent (below 1e-6) likewise expanded into
 * leading zeros (`1e-9` → `0.000000001`). From 1e-6 to below 1e21 it is `String(n)` unchanged.
 */
export function plainDigits(n: number): string {
  const s = String(n);
  const m = /^(-?)(\d)(?:\.(\d+))?e([+-])(\d+)$/.exec(s);
  if (!m) return s;
  const frac = m[3] ?? "";
  if (m[4] === "-") return `${m[1]}0.${"0".repeat(Number(m[5]) - 1)}${m[2]}${frac}`;
  return `${m[1]}${m[2]}${frac}${"0".repeat(Number(m[5]) - frac.length)}`;
}

/** The decimal digit string `d` (no sign, no dot) times the small non-negative integer `k`.
 *  Linear in the length (digits gathered in an array), so a long literal costs its length. */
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

/** The sum of two decimal digit strings (no sign, no dot). */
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

/**
 * An imperial length literal (`12ft`, `6in`, `12ft6in`) in whole millimetres: `feet` and `inches`
 * are the literal's raw decimal digit strings (`"12"`, `"6"`, `"0.5"`, `".5"`; `""` for an absent
 * part), converted EXACTLY (1 in = 25.4 mm, 1 ft = 12 in) and rounded half away from zero to an
 * integer, the direction ADR 0022's lattice rounding takes. The arithmetic is on the digit strings
 * (×12, +, ×254, then a decimal shift), never a float multiply, so `1ft1in` is 330 (330.2) and
 * `0.5in` is 13 (12.7) on every host. A literal is never negative (negation is the unary
 * operator), so "away from zero" is "up on a half" here, and `-0.5in` is `-(13)`: symmetric.
 * A value beyond the doubles comes back `Infinity`; the lexer turns that into `E_NON_FINITE`.
 */
export function imperialToMm(feet: string, inches: string): number {
  const split = (s: string): [string, string] => {
    const dot = s.indexOf(".");
    return dot === -1 ? [s, ""] : [s.slice(0, dot), s.slice(dot + 1)];
  };
  const [fi, ff] = split(feet);
  const [ii, iff] = split(inches);
  const places = Math.max(ff.length, iff.length);
  // Each part scaled by 10^places, as an integer digit string.
  const ftScaled = `${fi}${ff.padEnd(places, "0")}` || "0";
  const inScaled = `${ii}${iff.padEnd(places, "0")}` || "0";
  // mm × 10^(places+1) = (12·ft + in) × 254.
  const scaledMm = mulDigits(addDigits(mulDigits(ftScaled, 12), inScaled), 254);
  const shift = places + 1;
  const padded = scaledMm.padStart(shift + 1, "0");
  let whole = padded.slice(0, padded.length - shift);
  // Half away from zero: the first dropped digit alone decides (a 5 followed by anything, zeros
  // included, is at or above the half).
  if (padded.charCodeAt(padded.length - shift) >= 53) whole = addDigits(whole, "1");
  return parseFloat(whole);
}

/**
 * An integer count `h` of half-lattice units (0.0005 mm: the 0.001 mm lattice of ADR 0022, doubled
 * so a centre line is never rounded) as its exact decimal in mm, built from the integer's digits
 * with no division, so no float sits upstream of the bytes (the `keep` residuals, ADR 0033).
 * `-1_000_000 → "-500"`, `1 → "0.0005"`, `0 → "0"`. A non-integer is a caller bug and throws.
 */
export function fmtHalfLattice(h: number): string {
  if (!Number.isSafeInteger(h)) throw new RangeError(`fmtHalfLattice: ${h} is not an integer count`);
  const q = Math.abs(h) * 5;
  const whole = Math.floor(q / 10000);
  const frac = String(q % 10000)
    .padStart(4, "0")
    .replace(/0+$/, "");
  const body = frac === "" ? String(whole) : `${whole}.${frac}`;
  return h < 0 ? `-${body}` : body;
}

/** Six decimals: a ratio's own lattice (`keep site coverage`, `keep site far`, ADR 0038). */
export const fmt6 = makeNumFmt(1e6);
