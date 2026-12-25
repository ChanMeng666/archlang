/**
 * The laws of the feet-and-inches notation (`src/feet-inches.ts`), each against integer arithmetic
 * in `BigInt` or against the lexer, never against a second float computation: what a drawing prints
 * reads back to the same count, a length and an area round once, a carry is never a second rounding,
 * and the source literal the module writes is one the lexer accepts.
 */

import { describe as suite, expect, it } from "vitest";
import {
  fmtArchScale,
  fmtFeetInches,
  fmtImperialLiteral,
  fmtSquareFeet,
  IMPERIAL_SCALE_DENOMINATORS,
  imperialToSixteenths,
  readArchScale,
  readFeetInches,
  roundSixteenths,
  SQ_SIXTEENTHS_PER_SQ_FOOT,
  squareFeet,
  squareFeetTotal,
} from "../src/feet-inches.js";
import { lexUnmemoised } from "../src/lexer.js";
import { imperialToMm, MODEL_RANGE_MM } from "../src/num-format.js";
import { planLen, SIXTEENTH_INCH } from "../src/plan-units.js";

/** A deterministic generator (mulberry32), so a failure reproduces. */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The modelling range in sixteenths: the largest length a plan can hold. */
const RANGE = Math.floor(planLen(MODEL_RANGE_MM, SIXTEENTH_INCH));

/** The printed form: feet, inches 0 to 11 after feet, a reduced fraction with an odd numerator. */
const PRINTED = /^-?(?:(\d+)'-)?(?:(\d+)(?: (\d+)\/(\d+))?|(\d+)\/(\d+))"$/;
/** A foot or more always writes its whole inches: `1'-0 1/2"`, never `1'-1/2"`. */
const FEET_THEN_FRACTION = /'-\d+\//;

/** A printed figure taken apart with integers only, independent of `readFeetInches`. */
function countOf(text: string): bigint {
  const m = PRINTED.exec(text);
  if (!m) throw new Error(`not in the printed form: ${text}`);
  const feet = BigInt(m[1] ?? "0");
  const inches = BigInt(m[2] ?? "0");
  const num = BigInt(m[3] ?? m[5] ?? "0");
  const den = BigInt(m[4] ?? m[6] ?? "16");
  if (m[1] !== undefined && inches >= 12n) throw new Error(`inches not carried: ${text}`);
  if (FEET_THEN_FRACTION.test(text)) throw new Error(`no whole inches after feet: ${text}`);
  if (m[1] === "0") throw new Error(`zero feet: ${text}`);
  if (m[1] === undefined && m[2] !== undefined && inches >= 12n) throw new Error(`feet not carried: ${text}`);
  if (m[1] === undefined && m[2] === "0" && text !== '0"' && text !== '-0"') throw new Error(`zero inches: ${text}`);
  if (m[3] !== undefined || m[5] !== undefined) {
    if (num % 2n !== 1n) throw new Error(`fraction not reduced: ${text}`);
    if (![2n, 4n, 8n, 16n].includes(den) || num >= den) throw new Error(`bad fraction: ${text}`);
  }
  const n = feet * 192n + inches * 16n + (num * 16n) / den;
  return text.startsWith("-") ? -n : n;
}

suite("fmtFeetInches: the printed form", () => {
  it("prints each shape of the design's table", () => {
    const cases: Array<[number, string]> = [
      [0, '0"'],
      [1, '1/16"'],
      [8, '1/2"'],
      [12, '3/4"'],
      [15, '15/16"'],
      [16, '1"'],
      [96, '6"'],
      [124, '7 3/4"'],
      [191, '11 15/16"'],
      [192, `1'-0"`],
      [200, `1'-0 1/2"`],
      [2304, `12'-0"`],
      [2400, `12'-6"`],
      [2408, `12'-6 1/2"`],
      [2415, `12'-6 15/16"`],
      [2495, `12'-11 15/16"`],
      [2496, `13'-0"`],
    ];
    for (const [n, text] of cases) expect(fmtFeetInches(n), String(n)).toBe(text);
  });

  it("puts one leading minus on a negative length and never prints a negative zero", () => {
    expect(fmtFeetInches(-2400)).toBe(`-12'-6"`);
    expect(fmtFeetInches(-124)).toBe('-7 3/4"');
    expect(fmtFeetInches(-1)).toBe('-1/16"');
    expect(fmtFeetInches(-0)).toBe('0"');
    expect(fmtFeetInches(-0.4)).toBe('0"');
    expect(fmtFeetInches(Number.NaN)).toBe('0"');
    expect(fmtFeetInches(Number.POSITIVE_INFINITY)).toBe('0"');
  });

  it("rounds once, half away from zero, and a carry is not a second rounding", () => {
    // 11 31/32 in: half a sixteenth under a foot. One rounding takes it to 192 sixteenths.
    expect(fmtFeetInches(191.5)).toBe(`1'-0"`);
    expect(fmtFeetInches(-191.5)).toBe(`-1'-0"`);
    expect(fmtFeetInches(191.49)).toBe('11 15/16"');
    // 15.5 sixteenths carries the fraction into the inch, 2303.5 into the foot.
    expect(fmtFeetInches(15.5)).toBe('1"');
    expect(fmtFeetInches(2303.5)).toBe(`12'-0"`);
    expect(fmtFeetInches(0.5)).toBe('1/16"');
    expect(fmtFeetInches(-0.5)).toBe('-1/16"');
    expect(fmtFeetInches(0.49)).toBe('0"');
    // The control: rounding the inches and the fraction separately would print one of these.
    for (const v of [191.5, 2303.5, 15.5]) {
      const text = fmtFeetInches(v);
      expect(text).not.toMatch(/12"|16\/16|'-12/);
      expect(countOf(text)).toBe(BigInt(Math.round(v)));
    }
  });

  it("is odd: a mirrored length prints the mirrored figure", () => {
    const r = rng(11);
    for (let i = 0; i < 20_000; i++) {
      const v = r() * RANGE * (r() < 0.5 ? 1 : 0.001);
      const text = fmtFeetInches(v);
      expect(fmtFeetInches(-v)).toBe(text === '0"' ? text : `-${text}`);
    }
  });

  it("prints every whole count in the printed form with the count it was given: exhaustive to 60 ft", () => {
    for (let n = -11_520; n <= 11_520; n++) {
      const text = fmtFeetInches(n);
      if (countOf(text) !== BigInt(n)) throw new Error(`${n} printed ${text}`);
    }
  });

  it("does the same across the modelling range, on whole and fractional lengths", { timeout: 60_000 }, () => {
    const r = rng(12);
    for (let i = 0; i < 100_000; i++) {
      const whole = Math.floor(r() * (2 * RANGE + 1)) - RANGE;
      expect(countOf(fmtFeetInches(whole))).toBe(BigInt(whole));
      const v = whole + r() - 0.5;
      // Half away from zero, in integers: twice the value, floored, decides.
      const twice = BigInt(Math.floor(Math.abs(v) * 2));
      const want = (twice + 1n) / 2n;
      expect(countOf(fmtFeetInches(v))).toBe(v < 0 ? -want : want);
    }
    expect(fmtFeetInches(RANGE)).toBe(fmtFeetInches(RANGE + 0.25));
    expect(countOf(fmtFeetInches(RANGE))).toBe(BigInt(RANGE));
  });

  it("roundSixteenths agrees with the printed figure and returns no negative zero", { timeout: 60_000 }, () => {
    expect(Object.is(roundSixteenths(-0.2), 0)).toBe(true);
    expect(Object.is(roundSixteenths(-0), 0)).toBe(true);
    expect(roundSixteenths(2.5)).toBe(3);
    expect(roundSixteenths(-2.5)).toBe(-3);
    const r = rng(19);
    for (let i = 0; i < 20_000; i++) {
      const v = (r() - 0.5) * 2 * RANGE * (r() < 0.5 ? 1 : 0.0001);
      expect(countOf(fmtFeetInches(v))).toBe(BigInt(roundSixteenths(v)));
    }
    expect(roundSixteenths(2 ** 60)).toBe(2 ** 60);
  });
});

suite("readFeetInches: the notation read back", () => {
  it("reads every printed figure back to its count: exhaustive to 60 ft, sampled to the range", {
    timeout: 60_000,
  }, () => {
    for (let n = -11_520; n <= 11_520; n++) {
      const read = readFeetInches(fmtFeetInches(n));
      if (read?.sixteenths !== n) throw new Error(`${n} read back as ${read?.sixteenths}`);
    }
    const r = rng(13);
    for (let i = 0; i < 100_000; i++) {
      const n = Math.floor(r() * (2 * RANGE + 1)) - RANGE;
      expect(readFeetInches(fmtFeetInches(n))?.sixteenths).toBe(n);
    }
  });

  it("reprints a text unchanged exactly when it is in the printed form", () => {
    const loose: Array<[string, number, string]> = [
      [`12'`, 2304, `12'-0"`],
      [`12' 6"`, 2400, `12'-6"`],
      [`12'6"`, 2400, `12'-6"`],
      [`12'-6 2/4"`, 2408, `12'-6 1/2"`],
      [`0'-6"`, 96, '6"'],
      [`0'-0 3/4"`, 12, '3/4"'],
      [`12'-1/2"`, 2312, `12'-0 1/2"`],
      [`12'1/2"`, 2312, `12'-0 1/2"`],
      ['18"', 288, `1'-6"`],
      ['18 1/2"', 296, `1'-6 1/2"`],
      ['0 3/4"', 12, '3/4"'],
      ['8/16"', 8, '1/2"'],
      [`  12'-6"  `, 2400, `12'-6"`],
      [`-0'-0"`, 0, '0"'],
      ['-0"', 0, '0"'],
      [`007'-06"`, 1440, `7'-6"`],
    ];
    for (const [text, n, printed] of loose) {
      const read = readFeetInches(text);
      expect(read?.sixteenths, text).toBe(n);
      expect(Object.is(read?.sixteenths, -0), text).toBe(false);
      expect(fmtFeetInches(n), text).toBe(printed);
      expect(printed, text).not.toBe(text);
    }
  });

  it("gives the precision a text is written to", () => {
    expect(readFeetInches(`12'`)).toEqual({ sixteenths: 2304, step: 192 });
    expect(readFeetInches(`12'-6"`)).toEqual({ sixteenths: 2400, step: 16 });
    expect(readFeetInches('6"')).toEqual({ sixteenths: 96, step: 16 });
    expect(readFeetInches('6 1/2"')).toEqual({ sixteenths: 104, step: 8 });
    expect(readFeetInches('6 2/4"')).toEqual({ sixteenths: 104, step: 4 });
    expect(readFeetInches('3/16"')).toEqual({ sixteenths: 3, step: 1 });
    expect(readFeetInches(`-12'-6 1/8"`)).toEqual({ sixteenths: -2402, step: 2 });
  });

  it("does not read what is not a well-formed figure", () => {
    const refused = [
      "",
      " ",
      "-",
      "12",
      "4000",
      "12ft6in",
      "12 ft",
      "12'-",
      "12'-6",
      `12'-15"`,
      `12'-12"`,
      `12'-11 16/16"`,
      `12' - 6"`,
      `12'  6"`,
      `12'--6"`,
      `12'-6""`,
      `12''`,
      `12'6'`,
      `6"12'`,
      '6.5"',
      `12.5'`,
      `1,200'-0"`,
      '1/32"',
      '1/3"',
      '5/4"',
      '4/4"',
      '0/2"',
      '6  1/2"',
      '6-1/2"',
      "6 1/2",
      '/2"',
      '1/"',
      `+12'-6"`,
      `--12'-6"`,
      `- 12'-6"`,
      `12′-6″`,
      `12’-6”`,
      `12'-6" clear`,
      `~12'-6"`,
      `VARIES`,
      `${"9".repeat(40)}'`,
      `${"9".repeat(400)}"`,
    ];
    for (const text of refused) expect(readFeetInches(text), JSON.stringify(text)).toBeNull();
  });

  it("returns in linear time on a long text", { timeout: 30_000 }, () => {
    expect(readFeetInches(`${"1".repeat(200_000)}'-6"`)).toBeNull();
    expect(readFeetInches(`12'${" ".repeat(200_000)}6"`)).toBeNull();
    expect(readFeetInches(`${"1/".repeat(100_000)}2"`)).toBeNull();
    // A long run of digits with no closing mark, after feet and alone.
    expect(readFeetInches(`12'-${"1".repeat(200_000)}`)).toBeNull();
    expect(readFeetInches("1".repeat(200_000))).toBeNull();
    expect(readFeetInches(`${"1".repeat(100_000)} ${"1".repeat(100_000)}/2`)).toBeNull();
    expect(readArchScale(`${"=".repeat(200_000)}`)).toBeNull();
    expect(readArchScale(`${"1 ".repeat(100_000)}= 1'`)).toBeNull();
  });
});

suite("square feet: one rounding", () => {
  const SQFT = BigInt(SQ_SIXTEENTHS_PER_SQ_FOOT);

  it("keeps the exact half the route through square metres loses", () => {
    // 7 ft by 6 ft 6 in: 45.5 sq ft exactly.
    const area = 1344 * 1248;
    expect(squareFeet(area)).toBe(46);
    expect(fmtSquareFeet(area)).toBe("46");
    expect(squareFeet(area - 1)).toBe(45);
    expect(squareFeet(-area)).toBe(-46);
    // The control: through millimetres and square metres the half comes out below 45.5.
    const m2 = (area * (127 / 80) * (127 / 80)) / 1e6;
    expect(m2 / 0.09290304).toBeLessThan(45.5);
  });

  it("agrees with integer arithmetic on rectangles across the range, halves included", { timeout: 60_000 }, () => {
    const r = rng(14);
    for (let i = 0; i < 100_000; i++) {
      // Sides in half sixteenths, so the area is a whole number of quarter square sixteenths.
      const w2 = Math.floor(r() * 2 * RANGE) + 1;
      const h2 = Math.floor(r() * 2 * 20_000) + 1;
      const area = (w2 / 2) * (h2 / 2);
      const quarters = BigInt(w2) * BigInt(h2);
      const want = (quarters * 2n + 4n * SQFT) / (8n * SQFT);
      expect(squareFeet(area)).toBe(Number(want));
    }
  });

  it("returns no negative zero and 0 for a non-finite area", () => {
    expect(Object.is(squareFeet(-1), 0)).toBe(true);
    expect(Object.is(squareFeet(-0), 0)).toBe(true);
    expect(squareFeet(Number.NaN)).toBe(0);
    expect(squareFeet(Number.NEGATIVE_INFINITY)).toBe(0);
    expect(fmtSquareFeet(0)).toBe("0");
  });

  it("totals the unrounded areas and rounds the sum once", () => {
    // Three rooms of 45.4 sq ft print 45 each; the total is 136, not 135.
    const room = Math.round(45.4 * SQ_SIXTEENTHS_PER_SQ_FOOT);
    expect(squareFeet(room)).toBe(45);
    expect(squareFeetTotal([room, room, room])).toBe(136);
    expect(squareFeet(room) * 3).toBe(135);
    // Two rooms of 45.5 print 46 each; the total is 91, not 92.
    const half = 1344 * 1248;
    expect(squareFeetTotal([half, half])).toBe(91);
    expect(squareFeetTotal([])).toBe(0);
  });

  it("totals in any order to the same figure, against integers", () => {
    const r = rng(15);
    for (let round = 0; round < 200; round++) {
      const sides = Array.from({ length: 40 }, () => [Math.floor(r() * 9000) + 1, Math.floor(r() * 9000) + 1]);
      const areas = sides.map(([w2, h2]) => (w2! / 2) * (h2! / 2));
      const quarters = sides.reduce((s, [w2, h2]) => s + BigInt(w2!) * BigInt(h2!), 0n);
      const want = Number((quarters * 2n + 4n * SQFT) / (8n * SQFT));
      expect(squareFeetTotal(areas)).toBe(want);
      expect(squareFeetTotal([...areas].reverse())).toBe(want);
      expect(squareFeetTotal([...areas].sort((a, b) => a - b))).toBe(want);
    }
  });
});

suite("the architectural scale", () => {
  it("writes the three scales an imperial sheet fits itself to", () => {
    expect(IMPERIAL_SCALE_DENOMINATORS.map(fmtArchScale)).toEqual([`1/4" = 1'-0"`, `1/8" = 1'-0"`, `1/16" = 1'-0"`]);
  });

  it("writes every scale that is a whole number of sixteenths to the foot, and no other", () => {
    expect(fmtArchScale(1)).toBe(`12" = 1'-0"`);
    expect(fmtArchScale(2)).toBe(`6" = 1'-0"`);
    expect(fmtArchScale(4)).toBe(`3" = 1'-0"`);
    expect(fmtArchScale(8)).toBe(`1 1/2" = 1'-0"`);
    expect(fmtArchScale(12)).toBe(`1" = 1'-0"`);
    expect(fmtArchScale(16)).toBe(`3/4" = 1'-0"`);
    expect(fmtArchScale(24)).toBe(`1/2" = 1'-0"`);
    expect(fmtArchScale(32)).toBe(`3/8" = 1'-0"`);
    expect(fmtArchScale(64)).toBe(`3/16" = 1'-0"`);
    for (const d of [0, -48, 5, 50, 100, 128, 200, 384, 500, 47.5, 0.5, Number.NaN, Number.POSITIVE_INFINITY])
      expect(fmtArchScale(d), String(d)).toBeNull();
  });

  it("reads back every scale it writes", () => {
    let written = 0;
    for (let d = 1; d <= 400; d++) {
      const text = fmtArchScale(d);
      if (text === null) continue;
      written++;
      expect(readArchScale(text), text).toBe(d);
    }
    expect(written).toBe(14); // the divisors of 192
  });

  it("reads a scale written another way and refuses what is not one", () => {
    expect(readArchScale(`1/4"=1'-0"`)).toBe(48);
    expect(readArchScale(`1/4" = 1'`)).toBe(48);
    expect(readArchScale(`1" = 10'`)).toBe(120);
    expect(readArchScale(`1'-0" = 1'-0"`)).toBe(1);
    for (const text of [
      "1:48",
      `1/4"`,
      `1/4" = `,
      ` = 1'-0"`,
      `1/4" = 1'-0" = 1'-0"`,
      `0" = 1'-0"`,
      `1/4" = 0"`,
      `-1/4" = 1'-0"`,
      `5" = 1'-0"`,
      `1/4"  =  1'-0"`,
    ])
      expect(readArchScale(text), text).toBeNull();
  });
});

suite("the source literal", () => {
  /** The feet and inches digit strings of a literal this module writes. */
  function parts(literal: string): [string, string] {
    const m = /^(?:(\d+(?:\.\d+)?)ft)?(?:(\d+(?:\.\d+)?)in)?$/.exec(literal);
    if (!m) throw new Error(`not a literal: ${literal}`);
    return [m[1] ?? "", m[2] ?? ""];
  }

  it("reads the design's literals exactly, from the digits", () => {
    expect(imperialToSixteenths("12", "")).toEqual({ sixteenths: 2304, exact: true });
    expect(imperialToSixteenths("", "6")).toEqual({ sixteenths: 96, exact: true });
    expect(imperialToSixteenths("12", "6")).toEqual({ sixteenths: 2400, exact: true });
    expect(imperialToSixteenths("1.5", "")).toEqual({ sixteenths: 288, exact: true });
    // The parts are padded to the same number of places: without it 1.5 ft and 6 in would be 298.
    expect(imperialToSixteenths("1.5", "6")).toEqual({ sixteenths: 384, exact: true });
    expect(imperialToSixteenths("6", "1.5")).toEqual({ sixteenths: 1176, exact: true });
    expect(imperialToSixteenths("", "0.5")).toEqual({ sixteenths: 8, exact: true });
    expect(imperialToSixteenths("", ".0625")).toEqual({ sixteenths: 1, exact: true });
    expect(imperialToSixteenths("", "6.50")).toEqual({ sixteenths: 104, exact: true });
    expect(imperialToSixteenths("", "1.9375")).toEqual({ sixteenths: 31, exact: true });
    expect(imperialToSixteenths("0", "0")).toEqual({ sixteenths: 0, exact: true });
    expect(imperialToSixteenths("", "")).toEqual({ sixteenths: 0, exact: true });
  });

  it("marks a literal off the sixteenth and gives the nearest one, a half going up", () => {
    expect(imperialToSixteenths("", "0.03")).toEqual({ sixteenths: 0, exact: false });
    expect(imperialToSixteenths("", "0.04")).toEqual({ sixteenths: 1, exact: false });
    expect(imperialToSixteenths("", "0.03125")).toEqual({ sixteenths: 1, exact: false }); // 1/32: the half
    expect(imperialToSixteenths("", "0.031249")).toEqual({ sixteenths: 0, exact: false });
    expect(imperialToSixteenths("0.1", "")).toEqual({ sixteenths: 19, exact: false }); // 19.2
    expect(imperialToSixteenths("", "0.1")).toEqual({ sixteenths: 2, exact: false }); // 1.6
    // The same decimal, with the feet and the inches adding up to a whole sixteenth.
    expect(imperialToSixteenths("0.01", "0.005")).toEqual({ sixteenths: 2, exact: true }); // 0.125 in
  });

  it("two 12 ft lengths and one 24 ft length are the same count, where the millimetres differ", () => {
    const twelve = imperialToSixteenths("12", "").sixteenths;
    expect(twelve + twelve).toBe(imperialToSixteenths("24", "").sixteenths);
    expect(imperialToMm("12", "") + imperialToMm("12", "")).not.toBe(imperialToMm("24", ""));
    // The design's counterexample: 11 ft 7 in and 9 ft 5 in against 21 ft.
    expect(imperialToSixteenths("11", "7").sixteenths + imperialToSixteenths("9", "5").sixteenths).toBe(
      imperialToSixteenths("21", "").sixteenths,
    );
  });

  it("agrees with integer arithmetic on random literals", { timeout: 60_000 }, () => {
    const r = rng(16);
    for (let i = 0; i < 50_000; i++) {
      const places = Math.floor(r() * 6);
      const ft = Math.floor(r() * 10 ** (places + 3));
      const inch = Math.floor(r() * 10 ** (places + 2));
      const dec = (v: number, p: number): string => {
        const s = String(v).padStart(p + 1, "0");
        return p === 0 ? s : `${s.slice(0, s.length - p)}.${s.slice(s.length - p)}`;
      };
      const fp = Math.floor(r() * (places + 1));
      const got = imperialToSixteenths(dec(ft, fp), dec(inch, places));
      // sixteenths × 10^places, in integers.
      const scale = 10n ** BigInt(places);
      const scaled = (BigInt(ft) * 10n ** BigInt(places - fp) * 12n + BigInt(inch)) * 16n;
      expect(got.exact).toBe(scaled % scale === 0n);
      expect(got.sixteenths).toBe(Number((scaled * 2n + scale) / (2n * scale)));
    }
  });

  it("writes a literal that reads back to the same count: exhaustive to 60 ft, sampled to the range", () => {
    const check = (n: number): void => {
      const literal = fmtImperialLiteral(n);
      if (literal === null) throw new Error(`${n} was not written`);
      if (n === 0) {
        expect(literal).toBe("0");
        return;
      }
      const read = imperialToSixteenths(...parts(literal));
      if (read.sixteenths !== n || !read.exact) throw new Error(`${n} written ${literal}, read ${read.sixteenths}`);
    };
    for (let n = 0; n <= 11_520; n++) check(n);
    const r = rng(17);
    for (let i = 0; i < 100_000; i++) check(Math.floor(r() * (RANGE + 1)));
    expect(fmtImperialLiteral(2400)).toBe("12ft6in");
    expect(fmtImperialLiteral(2304)).toBe("12ft");
    expect(fmtImperialLiteral(104)).toBe("6.5in");
    expect(fmtImperialLiteral(2305)).toBe("12ft0.0625in");
    expect(fmtImperialLiteral(31)).toBe("1.9375in");
  });

  it("says a count past 2^53 is not exact, with or without decimals", () => {
    expect(imperialToSixteenths("46912496118442", "").exact).toBe(true); // the last whole foot under 2^53
    expect(imperialToSixteenths("46912496118443", "").exact).toBe(false);
    expect(imperialToSixteenths("46912496118443", "0.5").exact).toBe(false);
    expect(imperialToSixteenths("9".repeat(400), "")).toEqual({ sixteenths: Number.POSITIVE_INFINITY, exact: false });
  });

  it("writes nothing for a count a literal cannot state", () => {
    for (const n of [-1, 0.5, 2400.25, 2 ** 53, Number.NaN, Number.POSITIVE_INFINITY])
      expect(fmtImperialLiteral(n), String(n)).toBeNull();
    expect(fmtImperialLiteral(-0)).toBe("0");
  });

  it("writes a literal the lexer reads as one number with today's millimetres: eight named counts and 2,000 sampled to 200,000", () => {
    const r = rng(18);
    const counts = [
      1,
      31,
      104,
      191,
      192,
      2305,
      2400,
      RANGE,
      ...Array.from({ length: 2000 }, () => Math.floor(r() * 200_000) + 1),
    ];
    for (const n of counts) {
      const literal = fmtImperialLiteral(n)!;
      const { tokens, errors } = lexUnmemoised(literal);
      expect(errors, literal).toEqual([]);
      expect(
        tokens.map((t) => t.type),
        literal,
      ).toEqual(["number", "eof"]);
      expect(tokens[0]!.num, literal).toBe(imperialToMm(...parts(literal)));
    }
  });
});
