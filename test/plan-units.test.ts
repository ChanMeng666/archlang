/**
 * The laws of the unit seam (`src/plan-units.ts`), each against integer arithmetic in `BigInt`, never
 * against a second float computation. They are the feet-and-inches design's exactness check: what
 * the 1/1024 lattice keeps exact, and the measured edge of what it does not.
 */

import { describe as suite, expect, it } from "vitest";
import { MODEL_RANGE_MM } from "../src/num-format.js";
import {
  exactProductLimit,
  MILLIMETRE,
  mm2Of,
  mmOf,
  modelRange,
  planLen,
  type PlanUnit,
  SIXTEENTH_INCH,
  SIXTEENTH_LATTICE,
} from "../src/plan-units.js";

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

const U = SIXTEENTH_INCH;
/** The range in lattice steps: every coordinate of an imperial plan is an integer below this, over 1024. */
const RANGE_STEPS = Math.floor(modelRange(U) * SIXTEENTH_LATTICE);
const int = (r: () => number, max: number): number => Math.floor(r() * (max + 1));
const signed = (r: () => number, max: number): number => int(r, 2 * max) - max;
const sign = (v: number | bigint): number => (v > 0 ? 1 : v < 0 ? -1 : 0);

/** The lattice step count nearest `thousandths / 1000` mm, half away from zero, in integers. */
function nearestSteps(thousandths: number): number {
  const num = BigInt(thousandths) * BigInt(U.num * SIXTEENTH_LATTICE);
  const den = BigInt(U.den) * 1000n;
  return Number((2n * num + den) / (2n * den));
}

/** `orient2d` as the compiler writes it: plain doubles. */
const orient = (ax: number, ay: number, bx: number, by: number, cx: number, cy: number): number =>
  (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
/** The same on the integer step counts, exactly. */
const orientExact = (p: readonly number[]): bigint => {
  const [ax, ay, bx, by, cx, cy] = p.map(BigInt) as [bigint, bigint, bigint, bigint, bigint, bigint];
  return (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
};

suite("plan units: a millimetre plan converts nothing", () => {
  it("planLen, mmOf and mm2Of return the very double they were given", () => {
    for (const v of [
      0,
      -0,
      1,
      0.35,
      199.99999999999997,
      0.1 + 0.2,
      -3657.6000000000004,
      MODEL_RANGE_MM,
      1e300,
      Infinity,
      -Infinity,
      NaN,
    ]) {
      expect(Object.is(planLen(v, MILLIMETRE), v)).toBe(true);
      expect(Object.is(mmOf(v, MILLIMETRE), v)).toBe(true);
      expect(Object.is(mm2Of(v, MILLIMETRE), v)).toBe(true);
    }
  });

  it("a unit equal to the millimetre under another object is still the identity", () => {
    const same: PlanUnit = { num: 1, den: 1, lattice: 0 };
    expect(Object.is(planLen(-0, same), -0)).toBe(true);
    expect(planLen(0.1 + 0.2, same)).toBe(0.1 + 0.2);
    expect(mmOf(0.1 + 0.2, same)).toBe(0.1 + 0.2);
  });
});

suite("plan units: a millimetre constant in sixteenths of an inch", () => {
  it("is the lattice value nearest the true quotient, for every constant of up to three decimals up to 200 mm", () => {
    let wrong = 0;
    for (let t = 0; t <= 200_000; t++) if (planLen(t / 1000, U) * SIXTEENTH_LATTICE !== nearestSteps(t)) wrong++;
    expect(wrong).toBe(0);
  });

  it("and for sampled three-decimal constants across the whole modelling range, the ends included", () => {
    const r = rng(1);
    const top = MODEL_RANGE_MM * 1000;
    const samples = [top, top - 1, top - 500, 3175, 1587, 1588, ...Array.from({ length: 50_000 }, () => int(r, top))];
    for (const t of samples) expect(planLen(t / 1000, U) * SIXTEENTH_LATTICE, String(t)).toBe(nearestSteps(t));
  });

  it("moves a constant by at most half a lattice step, under 0.0008 mm", () => {
    const r = rng(2);
    const half = U.den / U.num / SIXTEENTH_LATTICE / 2;
    expect(half).toBeLessThan(0.0008);
    let worst = 0;
    for (let i = 0; i < 50_000; i++) {
      const mm = int(r, 5_000_000) / 1000;
      worst = Math.max(worst, Math.abs(mmOf(planLen(mm, U), U) - mm));
    }
    expect(worst).toBeLessThanOrEqual(half + 1e-9);
    // The bound is reached, so it is the rounding's own and not slack.
    expect(worst).toBeGreaterThan(half * 0.99);
  });

  it("is odd: planLen(-x) is -planLen(x), so a mirrored plan gets mirrored constants", () => {
    const r = rng(3);
    for (let i = 0; i < 20_000; i++) {
      const mm = int(r, 5_000_000) / 1000;
      expect(planLen(-mm, U)).toBe(-planLen(mm, U));
    }
    expect(Object.is(planLen(-0, U), 0)).toBe(true);
  });

  it("keeps the exact conversions exact: 25.4 mm is 16, 3.175 mm is 2, 304.8 mm is 192", () => {
    expect(planLen(25.4, U)).toBe(16);
    expect(planLen(3.175, U)).toBe(2);
    expect(planLen(304.8, U)).toBe(192);
    expect(mmOf(16, U)).toBe(25.4);
    expect(mmOf(192, U)).toBe(304.8);
  });

  it("a non-finite value stays non-finite and is never turned into a number", () => {
    expect(planLen(NaN, U)).toBeNaN();
    expect(planLen(Infinity, U)).toBe(Infinity);
    expect(planLen(-Infinity, U)).toBe(-Infinity);
    expect(mmOf(NaN, U)).toBeNaN();
  });
});

suite("plan units: out to millimetres and back", () => {
  it("planLen(mmOf(v)) is v for sampled lattice values across the range, and for its last one", () => {
    const r = rng(4);
    for (const steps of [
      RANGE_STEPS,
      RANGE_STEPS - 1,
      1,
      1023,
      1025,
      ...Array.from({ length: 100_000 }, () => int(r, RANGE_STEPS)),
    ]) {
      const v = steps / SIXTEENTH_LATTICE;
      expect(planLen(mmOf(v, U), U), String(steps)).toBe(v);
      expect(planLen(mmOf(-v, U), U)).toBe(-v);
    }
  });

  it("and for every whole sixteenth up to 2,000,000, the authored lengths (the Plan JSON round trip)", () => {
    let wrong = 0;
    for (let n = 0; n <= 2_000_000; n++) if (planLen(mmOf(n, U), U) !== n) wrong++;
    expect(wrong).toBe(0);
  });

  it("mmOf of a whole sixteenth is the double nearest n × 127 / 80", () => {
    const r = rng(5);
    for (let i = 0; i < 20_000; i++) {
      const n = int(r, Math.floor(modelRange(U)));
      // n × 127 is an integer under 2⁵³, and 1/80 of it has at most four decimals: compare as text.
      const exact = (BigInt(n) * 127n * 10000n) / 80n;
      expect(Math.round(mmOf(n, U) * 10000)).toBe(Number(exact));
    }
  });

  it("an area goes out through the square of the factor", () => {
    expect(mm2Of(16 * 16, U)).toBe(25.4 * 25.4);
    expect(mm2Of(36_864, U)).toBeCloseTo(304.8 * 304.8, 6);
  });
});

suite("plan units: sums on the lattice", () => {
  const shuffled = <T>(r: () => number, xs: readonly T[]): T[] => {
    const a = [...xs];
    for (let i = a.length - 1; i > 0; i--) {
      const j = int(r, i);
      [a[i], a[j]] = [a[j]!, a[i]!];
    }
    return a;
  };

  it("are exact and the same in every order: 1,000 converted constants, 200 orders", () => {
    const r = rng(6);
    const mm = Array.from({ length: 1000 }, () => signed(r, 3_000_000) / 1000);
    const values = mm.map((v) => planLen(v, U));
    const exact = values.reduce((s, v) => s + BigInt(v * SIXTEENTH_LATTICE), 0n);
    for (let k = 0; k < 200; k++) {
      const sum = shuffled(r, values).reduce((s, v) => s + v, 0);
      expect(BigInt(sum * SIXTEENTH_LATTICE)).toBe(exact);
    }
  });

  it("stay exact at the range's edge: 2¹⁷ values of the largest magnitude", () => {
    const v = RANGE_STEPS / SIXTEENTH_LATTICE;
    let sum = 0;
    for (let i = 0; i < 2 ** 17; i++) sum += v;
    expect(BigInt(sum * SIXTEENTH_LATTICE)).toBe(BigInt(RANGE_STEPS) * 2n ** 17n);
  });

  it("the control: without the lattice the same constants sum differently in different orders", () => {
    const r = rng(6);
    const bare: PlanUnit = { num: 80, den: 127, lattice: 0 };
    const values = Array.from({ length: 1000 }, () => planLen(signed(r, 3_000_000) / 1000, bare));
    const sums = new Set<number>();
    for (let k = 0; k < 200; k++) sums.add(shuffled(r, values).reduce((s, v) => s + v, 0));
    expect(sums.size).toBeGreaterThan(1);
  });
});

suite("plan units: orient2d on the lattice", () => {
  const LIMIT_STEPS = 2 ** 53;
  const asUnits = (p: readonly number[]): [number, number, number, number, number, number] =>
    p.map((s) => s / SIXTEENTH_LATTICE) as [number, number, number, number, number, number];

  it("the limit is 2⁵³ on whole units and 2³³ square sixteenths on the lattice: a 147 m square", () => {
    expect(exactProductLimit(MILLIMETRE)).toBe(2 ** 53);
    expect(exactProductLimit(U)).toBe(2 ** 33);
    const sideMm = mmOf(Math.sqrt(exactProductLimit(U)), U);
    expect(sideMm).toBeGreaterThan(147_000);
    expect(sideMm).toBeLessThan(147_200);
  });

  it("whole sixteenths: exact across the whole modelling range (ADR 0020's bound carries over)", () => {
    const r = rng(7);
    const R = Math.floor(modelRange(U));
    for (let i = 0; i < 100_000; i++) {
      const p = Array.from({ length: 6 }, () => signed(r, R));
      expect(BigInt(orient(...(p as [number, number, number, number, number, number])))).toBe(orientExact(p));
    }
  });

  it("lattice points: exact whenever both products stay within the limit, at any position in the range", () => {
    const r = rng(8);
    let tried = 0;
    while (tried < 100_000) {
      // A triangle of reach up to 2²⁶ steps (64,000 sixteenths, 101 m) anywhere in the range.
      const reach = 2 ** (4 + int(r, 22));
      const ox = signed(r, RANGE_STEPS - reach);
      const oy = signed(r, RANGE_STEPS - reach);
      const p = [ox, oy, ox + signed(r, reach), oy + signed(r, reach), ox + signed(r, reach), oy + signed(r, reach)];
      const [ax, ay, bx, by, cx, cy] = p as [number, number, number, number, number, number];
      if (Math.abs((bx - ax) * (cy - ay)) > LIMIT_STEPS || Math.abs((by - ay) * (cx - ax)) > LIMIT_STEPS) continue;
      tried++;
      // The float result, in square units, times 1024² is the exact integer determinant.
      expect(BigInt(orient(...asUnits(p)) * SIXTEENTH_LATTICE * SIXTEENTH_LATTICE)).toBe(orientExact(p));
    }
  });

  it("past the limit a non-zero value can be computed as zero: the pinned counterexample, inside the range", () => {
    // In steps: b = (2³⁴ + 1, 2³⁴), c = (2³⁴ + 2, 2³⁴ + 1). The determinant is exactly 1 step².
    const k = 2 ** 34;
    const p = [0, 0, k + 1, k, k + 2, k + 1];
    expect(orientExact(p)).toBe(1n);
    expect(Math.max(...p)).toBeLessThanOrEqual(RANGE_STEPS);
    expect(orient(...asUnits(p))).toBe(0);
  });

  it("past the limit the sign is never the opposite, and a true zero is always zero", () => {
    const r = rng(9);
    let falseZero = 0;
    for (let i = 0; i < 200_000; i++) {
      // Two long vectors a few steps apart in direction: b = (K + u, K + v), c = b + (1 + s, 1 + t).
      const K = 2 ** (30 + int(r, 4));
      const bx = K + int(r, 3);
      const by = K + int(r, 3);
      const s = int(r, 3);
      const p = [0, 0, bx, by, bx + 1 + s, by + 1 + (r() < 0.5 ? s : int(r, 3))];
      const exact = sign(orientExact(p));
      const got = sign(orient(...asUnits(p)));
      if (got !== exact) {
        expect(got).toBe(0);
        falseZero++;
      }
      if (exact === 0) expect(got).toBe(0);
    }
    // The failure is real on this family, so the two assertions above were exercised.
    expect(falseZero).toBeGreaterThan(0);
  });
});

suite("plan units: a power-of-two test unit converts without rounding", () => {
  const QUARTER: PlanUnit = { num: 4, den: 1, lattice: 0 };

  it("in and out are exact inverses on every double tried, so a plan in it is the millimetre plan scaled", () => {
    const r = rng(10);
    for (let i = 0; i < 20_000; i++) {
      const mm = (r() - 0.5) * 2 * MODEL_RANGE_MM;
      expect(planLen(mm, QUARTER)).toBe(mm * 4);
      expect(mmOf(planLen(mm, QUARTER), QUARTER)).toBe(mm);
      expect(mm2Of(planLen(mm, QUARTER) * planLen(mm, QUARTER), QUARTER)).toBe(mm * mm);
    }
  });

  it("a constant converted twice is caught: the result is off by the factor, not by a rounding", () => {
    expect(planLen(planLen(300, QUARTER), QUARTER)).toBe(4800);
    expect(mmOf(planLen(planLen(300, QUARTER), QUARTER), QUARTER)).not.toBe(300);
    expect(mmOf(300, QUARTER)).not.toBe(300);
  });
});
