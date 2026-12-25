/**
 * The ring offsets of a wall-derived `roof overhang … edges` are on the step meter (card RM9.322): the support
 * ring's, and the outline's again when points in the middle of a straight wall went. The charges are read as they
 * are made, in order, so the test holds where each stands: after the wall's exact corners, before the faces.
 */
import { describe, expect, it, vi } from "vitest";

const charged = vi.hoisted(() => ({ steps: [] as number[] }));
vi.mock("../src/expr.js", async (original) => {
  const real = await original<typeof import("../src/expr.js")>();
  return {
    ...real,
    chargeSteps: (n: number) => {
      charged.steps.push(n);
      real.chargeSteps(n);
    },
  };
});

import { RING_READS_PER_STEP } from "../src/geometry/polygon.js";
import { resolvePlan } from "../src/index.js";
import { clearResolveCache } from "../src/ir.js";

// Seven corners, whole millimetres, convex: no other count in the plan is 7, 28 or 14.
const CORNERS = [
  [0, 0],
  [5000, -2000],
  [10000, 0],
  [12000, 5000],
  [9000, 10000],
  [3000, 11000],
  [-1000, 6000],
] as const;
/** The wall's points, with `k` more exactly in line along its first side. */
const ring = (k: number) =>
  [
    CORNERS[0],
    ...Array.from({ length: k }, (_, i) => [(5000 * (i + 1)) / (k + 1), (-2000 * (i + 1)) / (k + 1)] as const),
    ...CORNERS.slice(1),
  ]
    .map(([x, y]) => `(${x},${y})`)
    .join(" ");
const plan = (k: number, roof: string) => `plan "Steps" {
  units mm
  wall id=w exterior thickness 200 { ${ring(k)} close }
  ${roof}
}`;
function chargesOf(src: string): number[] {
  clearResolveCache();
  charged.steps = [];
  const r = resolvePlan(src);
  expect(r.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  return [...charged.steps];
}
/** The charges from the wall's exact corners (4 a written point) up to the faces' own first charge. */
function between(steps: readonly number[], written: number): number[] {
  // deriveEdgeFaces opens with ceil(E · (E − 1) · n / RING_READS_PER_STEP) on the 7 corners, all eaves.
  const faces = Math.max(1, Math.ceil((7 * 6 * 7) / RING_READS_PER_STEP));
  // The last charge of that size: a wall of as many points may be charged the same sum before the roof is read.
  const from = steps.lastIndexOf(4 * written);
  expect(from).toBeGreaterThanOrEqual(0);
  const to = steps.indexOf(faces, from + 1);
  expect(to).toBeGreaterThan(from);
  return steps.slice(from + 1, to);
}

describe("the ring offsets of a wall-derived roof on the step meter (RM9.322)", () => {
  it("the support ring: one step a corner, after the exact corners and before the faces", () => {
    const steps = chargesOf(plan(0, `roof overhang 400 wall w edges ${"eave ".repeat(7)}pitch 20`));
    expect(between(steps, 7)).toEqual([7]);
  });

  it.each([1, 2, 5])("%i points in the middle of a wall: the outline is offset again, and charged with it", (k) => {
    // The corners are still 7: both offsets are made on them, and charged together before either.
    const steps = chargesOf(plan(k, `roof overhang 400 wall w edges ${"eave ".repeat(7 + k)}pitch 20`));
    expect(between(steps, 7 + k)).toEqual([14]);
  });

  it("with a lining the inner ring's offset is charged as before, once", () => {
    const tail = "pitch 20 eaves 1250 ceiling 1200";
    const bare = chargesOf(plan(0, `roof overhang 400 wall w edges ${"eave ".repeat(7)}pitch 20 eaves 1250`));
    const lined = chargesOf(plan(0, `roof overhang 400 wall w edges ${"eave ".repeat(7)}${tail}`));
    expect(between(lined, 7)).toEqual([7]);
    expect(lined.length).toBeGreaterThan(bare.length);
  });

  it("a `roof polygon` has no wall to offset: its turns are read at 4 steps a point and nothing more", () => {
    const outline = CORNERS.map(([x, y]) => `(${x},${y})`).join(" ");
    const steps = chargesOf(plan(0, `roof polygon ${outline} edges ${"eave ".repeat(7)}pitch 20`));
    expect(between(steps, 7)).toEqual([]);
  });
});
