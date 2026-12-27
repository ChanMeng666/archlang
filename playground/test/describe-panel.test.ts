import { describe, expect, it } from "vitest";
import { describe as describePlan, describeLevel } from "archlang";
import { adjacencyOmittedNote, renderDescribe } from "../src/describe-panel.js";
import { overlappingCircles, upperCircles } from "../../test/helpers/analysis-meter-law.js";

it("warns once about ground access on another storey, even with no entrance on the selected floor", () => {
  const whole = describePlan(`plan "Two" {
    level 0 { room at (0,0) size 3000x3000 }
    level 2 { room at (0,0) size 5000x4000 }
  }`);
  expect(whole.ok).toBe(true);
  const panel = { innerHTML: "" } as HTMLElement;
  const lower = describeLevel(whole, 0);
  renderDescribe(panel, lower, true, whole);
  expect(panel.innerHTML).not.toContain("street or path check");
  whole.levels![1]!.access.closed_ground_omitted = "budget";
  renderDescribe(panel, lower, true, whole);
  expect(panel.innerHTML).toContain("No way in from outside");
  expect(panel.innerHTML.match(/Access on level 2: the street or path check/g)).toHaveLength(1);
  expect(panel.innerHTML).toContain("even behind a barrier");
  whole.levels![0]!.access.closed_ground_omitted = "budget";
  renderDescribe(panel, lower, true, whole);
  expect(panel.innerHTML).toContain("Access on level 0 and 1 other storey:");
});

describe("adjacencyOmittedNote", () => {
  it("states that adjacency was left out when the budget ran out", () => {
    const facts = describePlan(overlappingCircles(300));
    expect(adjacencyOmittedNote(facts, "playground")).toMatch(
      /^adjacency left out for \d+ of 300 room\(s\): the plan is too large to measure every pair\. Simplify the plan to measure more pairs\.$/,
    );
  }, 120_000);

  it("shows omissions on another storey even when the panel displays only the lowest", () => {
    const whole = describePlan(upperCircles);
    const lowest = describeLevel(whole, 0);
    expect(adjacencyOmittedNote(lowest, "playground")).toBe("");
    const panel = { innerHTML: "" } as HTMLElement;
    renderDescribe(panel, lowest, true, whole);
    expect(panel.innerHTML).toContain(adjacencyOmittedNote(whole, "playground"));
    expect(panel.innerHTML).toContain("on level 2:");
    // Each reader is told what it can do, and nothing of the other (RM9.458).
    expect(panel.innerHTML).toContain("Select level 2 to inspect it.");
    expect(panel.innerHTML).not.toContain("--level");
    expect(adjacencyOmittedNote(whole, "cli")).toContain("Use --level 2 to inspect it.");
    expect(panel.innerHTML).not.toContain("on level 0:");
  }, 30_000);

  it("sends nobody to a storey the whole plan's total left out, which reads the same there (RM9.458)", () => {
    const rooms = (...omitted: Array<"budget" | "plan-budget" | undefined>) =>
      omitted.map((adjacent_omitted) => (adjacent_omitted ? { adjacent_omitted } : {}));
    for (const reader of ["cli", "playground"] as const) {
      const note = (...o: Parameters<typeof rooms>) =>
        adjacencyOmittedNote({ rooms: [], levels: [{ level: 3, rooms: rooms(...o) }] }, reader);
      expect(note("plan-budget", undefined)).toBe(
        "adjacency left out for 1 of 2 room(s) on level 3: the storeys together are too large to measure every pair. Simplify the plan to measure more pairs.",
      );
      // One room its own storey's budget left out is still measured further there.
      expect(note("plan-budget", "budget")).toMatch(/(Use --level|Select level) 3 to inspect it\./);
    }
  });

  it("is empty on a normal plan", () => {
    const facts = describePlan('plan "T" { units mm room id=a at (0,0) size 4000x3000 }');
    expect(adjacencyOmittedNote(facts, "playground")).toBe("");
  });

  it("with no way in, says so of a plan whose one outside door opens onto closed ground too (RM1.3e)", () => {
    const facts = describePlan(`plan "H" {
  units mm
  wall id=shell exterior thickness 200 { (0,0) (8000,0) (8000,5000) (0,5000) close }
  room id=hall at (0,0) size 8000x5000 label "Hall"
  outdoor id=drive driveway at (-2000,-6000) size 12000x5900
  outdoor id=lawn lawn at (0,5100) size 8000x5000
  fence { (0,5000) (0,10100) (8000,10100) (8000,5000) }
  door id=back on shell at 15000 width 900
}`);
    expect(facts.access.edges[0]!.closedGround).toBe("lawn");
    const panel = { innerHTML: "" } as HTMLElement;
    renderDescribe(panel, facts, true, facts);
    expect(panel.innerHTML).toContain("No way in from outside");
  });
});
