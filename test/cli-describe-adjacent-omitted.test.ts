/** `describe` (text) says when adjacency was left out (`adjacent_omitted`); a normal plan prints no such line. */
import { describe as suite, expect, it } from "vitest";
import { runArch } from "./helpers/cli.js";
import { overlappingCircles } from "./helpers/analysis-meter-law.js";

const LINE = /^adjacency left out for (\d+) of 300 room\(s\): the plan is too large to measure every pair$/m;

suite("describe text: adjacency left out", () => {
  it("states the fact on a plan whose adjacency ran out of budget", async () => {
    const r = await runArch(["describe", "-"], { input: overlappingCircles(300) });
    expect(r.status).toBe(0);
    const m = LINE.exec(r.stdout);
    expect(m).not.toBeNull();
    expect(Number(m![1])).toBeGreaterThan(0);
  }, 120_000);

  it("prints nothing of the kind on a normal plan", async () => {
    const src = 'plan "T" { units mm room id=a at (0,0) size 4000x3000 room id=b at (4000,0) size 3000x3000 }';
    const r = await runArch(["describe", "-"], { input: src });
    expect(r.stdout).toContain("adj: ");
    expect(r.stdout).not.toContain("adjacency left out");
  });
});
