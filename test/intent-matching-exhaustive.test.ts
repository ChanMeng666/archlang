/** RM9.684b, the larger sample: seeded briefs judged against every assignment of their rooms. */
import { expect, it } from "vitest";
import { compare } from "./helpers/intent-matching.js";

it.each([1, 2, 3, 4])("seed %i: 200 briefs agree with every assignment, in any order", { timeout: 30_000 }, (seed) => {
  const seen = compare(seed, 200);
  expect(seen.wrong).toEqual([]);
  expect(seen.fewer).toBeLessThanOrEqual(1);
  expect(seen.passing).toBeGreaterThan(50);
  expect(seen.failing).toBeGreaterThan(50);
  expect(seen.gained).toBeGreaterThan(8);
  expect(seen.max0.count).toBeGreaterThan(0);
  expect(seen.max0.windows).toBeGreaterThan(0);
  expect(seen.max0.fixtures).toBeGreaterThan(0);
  expect(seen.max0.fewer).toBeLessThanOrEqual(1);
  expect(seen.max0.passing).toBeGreaterThan(15);
  expect(seen.max0.failing).toBeGreaterThan(100);
  expect(seen.max0.countPassing).toBeGreaterThan(0);
});
