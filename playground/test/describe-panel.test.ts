import { describe, expect, it } from "vitest";
import { describe as describePlan, describeLevel } from "archlang";
import { adjacencyOmittedNote, renderDescribe } from "../src/describe-panel.js";
import { overlappingCircles, upperCircles } from "../../test/helpers/analysis-meter-law.js";

describe("adjacencyOmittedNote", () => {
  it("states that adjacency was left out when the budget ran out", () => {
    const facts = describePlan(overlappingCircles(300));
    expect(adjacencyOmittedNote(facts)).toMatch(
      /^adjacency left out for \d+ of 300 room\(s\): the plan is too large to measure every pair\. Simplify the plan to measure more pairs\.$/,
    );
  }, 120_000);

  it("shows omissions on another storey even when the panel displays only the lowest", () => {
    const whole = describePlan(upperCircles);
    const lowest = describeLevel(whole, 0);
    expect(adjacencyOmittedNote(lowest)).toBe("");
    const panel = { innerHTML: "" } as HTMLElement;
    renderDescribe(panel, lowest, true, whole);
    expect(panel.innerHTML).toContain(adjacencyOmittedNote(whole));
    expect(panel.innerHTML).toContain("on level 2:");
    expect(panel.innerHTML).toContain("Select level 2 in the playground or use --level 2");
    expect(panel.innerHTML).not.toContain("on level 0:");
  }, 30_000);

  it("is empty on a normal plan", () => {
    const facts = describePlan('plan "T" { units mm room id=a at (0,0) size 4000x3000 }');
    expect(adjacencyOmittedNote(facts)).toBe("");
  });
});
