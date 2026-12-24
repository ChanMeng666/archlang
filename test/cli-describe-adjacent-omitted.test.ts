/** `describe` (text) says when adjacency was left out (`adjacent_omitted`); a normal plan prints no such line. */
import { describe as suite, expect, it } from "vitest";
import { runArch } from "./helpers/cli.js";
import { yieldToEventLoop } from "./helpers/event-loop.js";
import { overlappingCircles, upperCircles } from "./helpers/analysis-meter-law.js";

const LINE =
  /^adjacency left out for (\d+) of 300 room\(s\): the plan is too large to measure every pair\. Simplify the plan to measure more pairs\.$/m;

suite("describe text: adjacency left out", () => {
  it("states the fact on a plan whose adjacency ran out of budget", async () => {
    const r = await runArch(["describe", "-"], { input: overlappingCircles(300) });
    expect(r.status).toBe(0);
    const m = LINE.exec(r.stdout);
    expect(m).not.toBeNull();
    expect(Number(m![1])).toBeGreaterThan(0);
  }, 120_000);

  // All three views measure the same 300 rooms. Only the first two need a direct comparison.
  const describe = (...flags: string[]) => runArch(["describe", "-", ...flags], { input: upperCircles });

  it("names the off-screen storey and prints the same note when selected", async () => {
    const all = await describe();
    expect(all.status).toBe(0);
    const line = all.stdout.split("\n").find((s) => s.startsWith("adjacency left out"));
    expect(line).toMatch(/^adjacency left out for [1-9]\d* of 300 room\(s\) on level 2: .*--level 2 /);
    expect(line).toContain("Use --level 2 to inspect it.");
    expect(line).not.toMatch(/playground/);
    await yieldToEventLoop();
    const upper = await describe("--level", "2");
    expect(upper.status).toBe(0);
    expect(upper.stdout).toContain(line);
  }, 30_000);

  it("omits the upper storey's note when only the lowest storey is selected", async () => {
    const lower = await describe("--level", "0");
    expect(lower.status).toBe(0);
    expect(lower.stdout).toContain("lobby");
    expect(lower.stdout).not.toContain("adjacency left out");
  }, 30_000);

  it("prints nothing of the kind on a normal plan", async () => {
    const src = 'plan "T" { units mm room id=a at (0,0) size 4000x3000 room id=b at (4000,0) size 3000x3000 }';
    const r = await runArch(["describe", "-"], { input: src });
    expect(r.stdout).toContain("adj: ");
    expect(r.stdout).not.toContain("adjacency left out");
  });
});
