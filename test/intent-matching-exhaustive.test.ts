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
});
