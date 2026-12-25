/**
 * The laws of the unit seam (`src/plan-units.ts`), each against integer arithmetic in `BigInt`, never
 * against a second float computation. They are the feet-and-inches design's exactness check: what
 * the 1/1024 lattice keeps exact, and the measured edge of what it does not.
 */

import { describe as suite, expect, it } from "vitest";
import { MODEL_RANGE_MM } from "../src/num-format.js";
import type { DoorSwing } from "../src/geometry.js";
import { cross3 } from "../src/geometry/polygon.js";
import { swingsCollide } from "../src/geometry/swing-overlap.js";
import {
  MILLIMETRE,
  mm2Of,
  mmOf,
  planLen,
  type PlanUnit,
  planTol,
  planTol2,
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

const int = (r: () => number, max: number): number => Math.floor(r() * (max + 1));
const signed = (r: () => number, max: number): number => int(r, 2 * max) - max;
const sign = (v: number | bigint): number => (v > 0 ? 1 : v < 0 ? -1 : 0);

/** The lattice step count nearest `thousandths / 1000` mm, half away from zero, in integers. */
function nearestSteps(thousandths: number): number {
  const num = BigInt(thousandths) * BigInt(U.num * SIXTEENTH_LATTICE);
  const den = BigInt(U.den) * 1000n;
  return Number((2n * num + den) / (2n * den));
}

/** The modelling range in a unit, unrounded. */
const modelRange = (unit: PlanUnit): number => (MODEL_RANGE_MM * unit.num) / unit.den;
/** The largest `|dx · dy|`, in square units, whose product of two differences of values on `1 / steps` is exact. */
const exactProductLimit = (steps: number): number => 2 ** 53 / (steps * steps);

/** `orient2d` as the compiler writes it: `cross3` of `src/geometry/polygon.ts`, on plain doubles. */
const orient = (ax: number, ay: number, bx: number, by: number, cx: number, cy: number): number =>
  cross3({ x: ax, y: ay }, { x: bx, y: by }, { x: cx, y: cy });
const RANGE_STEPS = Math.floor(modelRange(U) * SIXTEENTH_LATTICE);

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
  it("planLen(mmOf(v)) is v for sampled lattice values across the range, and for its last one", {
    timeout: 60_000,
  }, () => {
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

  it("the known limit: a halved constant is on 1/2048 and does not come back", () => {
    // 900 mm is 580,535 steps, an odd count, so half of it is not a lattice value.
    expect(planLen(900, U) * SIXTEENTH_LATTICE).toBe(580_535);
    const half = planLen(900, U) / 2;
    const back = planLen(mmOf(half, U), U);
    expect(back).not.toBe(half);
    expect(Math.abs(back - half)).toBe(1 / (2 * SIXTEENTH_LATTICE));
  });

  it("mmOf of a whole sixteenth is n × 127, an exact integer, divided once: the double nearest the true millimetres", () => {
    const r = rng(5);
    for (let i = 0; i < 20_000; i++) {
      const n = int(r, Math.floor(modelRange(U)));
      // The product is under 2⁵³, so it is exact, and IEEE division rounds the one quotient correctly.
      expect(BigInt(n * 127)).toBe(BigInt(n) * 127n);
      expect(mmOf(n, U)).toBe(Number(BigInt(n) * 127n) / 80);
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
  type Six = [number, number, number, number, number, number];
  const asUnits = (p: readonly number[], steps = SIXTEENTH_LATTICE): Six => p.map((s) => s / steps) as Six;

  it("the limit is 2⁵³ on whole units, 2³³ square sixteenths on the lattice (147 m) and 2³¹ on halved points (73.6 m)", () => {
    expect(exactProductLimit(1)).toBe(2 ** 53);
    expect(exactProductLimit(SIXTEENTH_LATTICE)).toBe(2 ** 33);
    expect(exactProductLimit(2 * SIXTEENTH_LATTICE)).toBe(2 ** 31);
    const sideMm = (steps: number): number => mmOf(Math.sqrt(exactProductLimit(steps)), U);
    expect(sideMm(SIXTEENTH_LATTICE)).toBeGreaterThan(147_000);
    expect(sideMm(SIXTEENTH_LATTICE)).toBeLessThan(147_200);
    expect(sideMm(2 * SIXTEENTH_LATTICE)).toBeGreaterThan(73_500);
    expect(sideMm(2 * SIXTEENTH_LATTICE)).toBeLessThan(73_600);
  });

  it("whole sixteenths: the value is exact across the whole modelling range (ADR 0020's bound carries over)", {
    timeout: 60_000,
  }, () => {
    const r = rng(7);
    const R = Math.floor(modelRange(U));
    for (let i = 0; i < 100_000; i++) {
      const p = Array.from({ length: 6 }, () => signed(r, R));
      expect(BigInt(orient(...(p as Six)))).toBe(orientExact(p));
    }
  });

  it.each([
    ["lattice points", SIXTEENTH_LATTICE],
    ["halved lattice points (1/2048)", 2 * SIXTEENTH_LATTICE],
  ] as const)(
    "%s: while both products fit the sign is exact, and the value too when the difference fits",
    { timeout: 60_000 },
    (_, steps) => {
      const r = rng(8);
      const range = Math.floor(modelRange(U) * steps);
      let tried = 0;
      let nearLimit = 0;
      let valueChecked = 0;
      while (tried < 100_000) {
        // A triangle of reach up to 2²⁷ steps anywhere in the range: products up to 2⁵⁴, so the filter bites.
        const reach = 2 ** (4 + int(r, 23));
        const ox = signed(r, range - reach);
        const oy = signed(r, range - reach);
        const p = [ox, oy, ox + signed(r, reach), oy + signed(r, reach), ox + signed(r, reach), oy + signed(r, reach)];
        const [ax, ay, bx, by, cx, cy] = p as Six;
        const p1 = Math.abs((bx - ax) * (cy - ay));
        const p2 = Math.abs((by - ay) * (cx - ax));
        if (p1 > LIMIT_STEPS || p2 > LIMIT_STEPS) continue;
        tried++;
        if (Math.max(p1, p2) > 2 ** 52) nearLimit++;
        const exact = orientExact(p);
        const got = orient(...asUnits(p, steps)) * steps * steps;
        expect(sign(got)).toBe(sign(exact));
        if (exact <= BigInt(LIMIT_STEPS) && exact >= -BigInt(LIMIT_STEPS)) {
          valueChecked++;
          expect(BigInt(got)).toBe(exact);
        }
      }
      // The last binade under the limit was sampled, and so was the value law.
      expect(nearLimit).toBeGreaterThan(100);
      expect(valueChecked).toBeGreaterThan(90_000);
    },
  );

  it("within the limit the value can still be inexact when the difference does not fit: the sign holds", () => {
    // b = (a, −(a − 2)), c = (a + 1, a) with a just under √2⁵³: both products fit, and their sum
    // 2a² − a − 2 is odd and above 2⁵³, so no double holds it.
    const a = 94_906_265;
    const p = [0, 0, a, -(a - 2), a + 1, a];
    const exact = orientExact(p);
    expect(a * a).toBeLessThan(LIMIT_STEPS);
    expect(exact).toBe(2n * BigInt(a) * BigInt(a) - BigInt(a) - 2n);
    expect(exact > BigInt(LIMIT_STEPS)).toBe(true);
    expect(BigInt(orient(...asUnits(p)) * SIXTEENTH_LATTICE * SIXTEENTH_LATTICE)).not.toBe(exact);
    expect(sign(orient(...asUnits(p)))).toBe(sign(exact));
  });

  it("past the limit a non-zero value can be computed as zero: the pinned counterexample, inside the range", () => {
    // In steps: b = (2³⁴ + 1, 2³⁴), c = (2³⁴ + 2, 2³⁴ + 1). The determinant is exactly 1 step².
    const k = 2 ** 34;
    const p = [0, 0, k + 1, k, k + 2, k + 1];
    expect(orientExact(p)).toBe(1n);
    expect(Math.max(...p)).toBeLessThanOrEqual(RANGE_STEPS);
    expect(orient(...asUnits(p))).toBe(0);
    // How far c is from the line a–b: one step² over |b|, about 4 × 10⁻¹¹ of a step. Nothing a plan measures.
    expect(1 / Math.hypot(k + 1, k)).toBeLessThan(1e-10);
  });

  it("past the limit a bare sign is never the opposite, and a true zero is always zero", { timeout: 60_000 }, () => {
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

  it("past the limit a caller that compares with a tolerance can be moved either way", () => {
    // The counterexample's true value is 1 step²; a caller asking `> 0.5` gets false for a true yes,
    // and one asking `< 0.5` gets true for a true no. So "one-sided" holds for the bare sign only.
    const k = 2 ** 34;
    const got = orient(...asUnits([0, 0, k + 1, k, k + 2, k + 1])) * SIXTEENTH_LATTICE * SIXTEENTH_LATTICE;
    expect(got > 0.5).toBe(false);
    expect(got < 0.5).toBe(true);
  });
});

suite("plan units: a tolerance does not go through the lattice", () => {
  it("the known limit: planLen turns anything under half a step into 0, in both signs", () => {
    expect(planLen(1e-6, U)).toBe(0);
    expect(planLen(1e-4, U)).toBe(0);
    expect(planLen(-1e-4, U)).toBe(0);
    expect(planLen(0.00077, U)).toBe(0);
    expect(planLen(0.00078, U)).toBe(1 / SIXTEENTH_LATTICE);
  });

  it("a floor a length is compared with goes through planLen: through planTol it sits above the default it bounds", () => {
    // A 305 mm landing placed from the constant, against a 305 mm minimum: equal only on the same path.
    expect(planLen(305, U)).toBe(192.1259765625);
    const placed = planLen(305, U);
    const floor = planLen(305, U);
    expect(placed >= floor).toBe(true);
    expect(placed >= planTol(305, U)).toBe(false);
    expect(planLen(900, U)).toBeLessThan(planTol(900, U));
  });

  it("planTol and planTol2 convert without rounding, and the allowances in use never become 0", () => {
    for (const mm of [1e-9, 1e-6, 1e-4, 1e-3, 0.5, -1e-6]) {
      expect(planTol(mm, U)).toBe((mm * 80) / 127);
      expect(planTol(mm, U)).not.toBe(0);
      expect(planTol2(mm, U)).toBe((mm * 6400) / 16129);
      expect(planTol2(mm, U)).not.toBe(0);
      expect(Object.is(planTol(mm, MILLIMETRE), mm)).toBe(true);
      expect(Object.is(planTol2(mm, MILLIMETRE), mm)).toBe(true);
    }
    // Not "never 0 for a non-zero value": the smallest double does underflow.
    expect(planTol2(5e-324, U)).toBe(0);
    expect(mmOf(planTol(1e-6, U), U)).toBeCloseTo(1e-6, 20);
    expect(mm2Of(planTol2(1e-6, U), U)).toBeCloseTo(1e-6, 20);
  });
});

suite("plan units: the door-swing test on lattice coordinates", () => {
  /**
   * Two quarter-discs of radius R on one wall line, hinged at x = 0 and x = 2R + gap, opening the
   * same way, so they face each other across x = R: a gap of one lattice step is clear, a single
   * point of contact is clear, and an overlap of one step collides (ADR 0022 § 1). This one
   * configuration is all that is pinned as exact; the test below shows the general claim is false.
   */
  const pair = (ox: number, oy: number, R: number, gap: number): [DoorSwing, DoorSwing] => [
    { hinge: { x: ox, y: oy }, farJamb: { x: ox + R, y: oy }, leafEnd: { x: ox, y: oy + R }, radius: R, sweep: 0 },
    {
      hinge: { x: ox + 2 * R + gap, y: oy },
      farJamb: { x: ox + R + gap, y: oy },
      leafEnd: { x: ox + 2 * R + gap, y: oy + R },
      radius: R,
      sweep: 1,
    },
  ];
  const step = 1 / SIXTEENTH_LATTICE;

  it("two leaves on one wall line: one step of gap, contact and overlap read the same at every position in the range", () => {
    const r = rng(11);
    // A 900 mm leaf, and one with a lattice fraction in its radius.
    for (const R of [planLen(900, U), planLen(826, U) + step / 2]) {
      const far = Math.floor(modelRange(U)) - 3 * Math.ceil(R);
      const origins: [number, number][] = [
        [0, 0],
        [far, far],
        [-far, -far],
        [far, -far],
      ];
      for (let i = 0; i < 2_000; i++)
        origins.push([signed(r, far * SIXTEENTH_LATTICE) * step, signed(r, far * SIXTEENTH_LATTICE) * step]);
      for (const [ox, oy] of origins) {
        const verdict = (gap: number): boolean[] => {
          const [a, b] = pair(ox, oy, R, gap);
          return [swingsCollide(a, b, 0), swingsCollide(b, a, 0)];
        };
        expect(verdict(step), `gap at ${ox},${oy}`).toEqual([false, false]);
        expect(verdict(0), `contact at ${ox},${oy}`).toEqual([false, false]);
        expect(verdict(-step), `overlap at ${ox},${oy}`).toEqual([true, true]);
      }
    }
  });

  it("the known limit: arcs that meet off the axes are read within VERTEX_EPS, so a real overlap can read as clear", () => {
    // In steps. a: hinge (0,0), radius 580,644, opening toward +x, +y. b: hinge (1,161,288, 1,524),
    // radius 580,645, opening toward −x, −y. The hinges are closer than the radii's sum by about
    // 4 × 10⁻⁷ of a step, so the discs overlap, on the line between the hinges, inside both wedges.
    const [ra, rb, bx, by] = [580_644, 580_645, 1_161_288, 1_524];
    const between = BigInt(bx) * BigInt(bx) + BigInt(by) * BigInt(by);
    const reach = BigInt(ra + rb) * BigInt(ra + rb);
    expect(between < reach).toBe(true);
    expect(reach - between).toBe(1n);
    const u = (n: number): number => n * step;
    const a: DoorSwing = {
      hinge: { x: 0, y: 0 },
      farJamb: { x: u(ra), y: 0 },
      leafEnd: { x: 0, y: u(ra) },
      radius: u(ra),
      sweep: 0,
    };
    const b: DoorSwing = {
      hinge: { x: u(bx), y: u(by) },
      farJamb: { x: u(bx - rb), y: u(by) },
      leafEnd: { x: u(bx), y: u(by - rb) },
      radius: u(rb),
      sweep: 0,
    };
    expect(swingsCollide(a, b, 0)).toBe(false);
    expect(swingsCollide(b, a, 0)).toBe(false);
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

  it("a second test unit with a lattice catches what the first cannot: a small tolerance sent through planLen", () => {
    // Without a lattice a mis-routed tolerance converts exactly and no output moves. With one it is 0.
    const COARSE: PlanUnit = { num: 4, den: 1, lattice: 1 };
    expect(planLen(1e-4, QUARTER)).toBe(4e-4);
    expect(planLen(1e-4, COARSE)).toBe(0);
    expect(planLen(0.1, COARSE)).toBe(0);
    expect(planTol(1e-4, COARSE)).toBe(4e-4);
    // A length on the unit's lattice still converts exactly, so the scaled plan stays comparable.
    expect(planLen(200, COARSE)).toBe(800);
    expect(mmOf(planLen(200.25, COARSE), COARSE)).toBe(200.25);
  });
});
