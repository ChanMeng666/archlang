/** `describe` (text) says when adjacency was left out (`adjacent_omitted`); a normal plan prints no such line. */
import { describe as suite, expect, it } from "vitest";
import { runArch } from "./helpers/cli.js";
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

  it("names the off-screen storey and how to inspect it, without repeating the lowest storey", async () => {
    const describe = (...flags: string[]) => runArch(["describe", "-", ...flags], { input: upperCircles });
    const all = await describe();
    expect(all.status).toBe(0);
    const line = all.stdout.split("\n").find((s) => s.startsWith("adjacency left out"));
    expect(line).toMatch(/^adjacency left out for [1-9]\d* of 300 room\(s\) on level 2: .*--level 2 /);
    expect(line).toContain("Use --level 2 to inspect it.");
    expect(line).not.toMatch(/playground/);
    expect((await describe("--level", "2")).stdout).toContain(line);
    expect((await describe("--level", "0")).stdout).not.toContain("adjacency left out");
  }, 30_000);

  it("prints nothing of the kind on a normal plan", async () => {
    const src = 'plan "T" { units mm room id=a at (0,0) size 4000x3000 room id=b at (4000,0) size 3000x3000 }';
    const r = await runArch(["describe", "-"], { input: src });
    expect(r.stdout).toContain("adj: ");
    expect(r.stdout).not.toContain("adjacency left out");
  });
});
