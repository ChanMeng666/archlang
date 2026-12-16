import { describe, expect, it } from "vitest";
import { describe as describePlan } from "archlang";
import { adjacencyOmittedNote } from "../src/describe-panel.js";
import { overlappingCircles } from "../../test/helpers/analysis-meter-law.js";

describe("adjacencyOmittedNote", () => {
  it("states that adjacency was left out when the budget ran out", () => {
    const facts = describePlan(overlappingCircles(300));
    expect(adjacencyOmittedNote(facts)).toMatch(
      /^adjacency left out for \d+ of 300 room\(s\): the plan is too large to measure every pair$/,
    );
  }, 120_000);

  it("is empty on a normal plan", () => {
    const facts = describePlan('plan "T" { units mm room id=a at (0,0) size 4000x3000 }');
    expect(adjacencyOmittedNote(facts)).toBe("");
  });
});
