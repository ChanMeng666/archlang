/** AF115 compares per-unit growth within each family and stage using a fake clock. */
import { describe, expect, it } from "vitest";
import { pairScan } from "./fixtures/time-per-step.js";
// @ts-expect-error — the .mjs script has no type declarations.
import { compare, families } from "../scripts/time-per-step.mjs";

function flagged(chargePairs: boolean) {
  const { now, measure } = pairScan(chargePairs);
  // n² ticks / n outer steps gives exactly n ticks per step when the inner loop is free.
  const cases = { growth: [2, 4, 8], exact: [2, 4, 6], spike: [2, 16, 4], flat: [40, 40, 40] };
  return compare(cases, now, { measure }).flagged;
}

describe("time per step", () => {
  it("flags only the unpaid scan above 3× at the last size", () => {
    expect(flagged(false)).toEqual(["growth/pairs"]);
  });

  it("clears the same scan when every pair is charged", () => {
    expect(flagged(true)).toEqual([]);
  });

  it("counts all storeys in each real stage, including both analysis tallies", () => {
    // One fake tick per call. Read the same floor repeated eight then two times
    // in reverse size order: the work per call falls fourfold, so its inverse rises.
    const [two, eight] = families().MULTI_STOREY;
    let ticks = 0;
    // A deterministic tick has no startup noise. One visit per size is sufficient.
    const result = compare({ floors: [eight, two, two] }, () => ++ticks, { warmups: 0, rounds: 1 });
    expect(result.flagged).toEqual(["floors/resolve", "floors/compile", "floors/describe", "floors/lint"]);
  });
});
