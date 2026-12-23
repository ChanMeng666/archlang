/** Paid eval workflows run trusted main code, and only their eval step receives the API key. */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = resolve(__dirname, "..");
const WORKFLOWS = [
  ["eval-g1.yml", "Generate intents"],
  ["eval-live.yml", "Run the live eval"],
  ["eval-l2.yml", "Run the L2 eval"],
] as const;

describe.each(WORKFLOWS)("%s protects the paid API key", (file, evalStepName) => {
  const yml = readFileSync(resolve(ROOT, ".github/workflows", file), "utf8").replace(/\r\n/g, "\n");
  const steps = yml.split(/\n {6}- /).slice(1);

  it("accepts only owner dispatches from main", () => {
    expect(yml).toMatch(
      /\n {2}[a-z0-9-]+:\n {4}name: [^\n]+\n {4}if: \$\{\{ github\.ref == 'refs\/heads\/main' && github\.actor == github\.repository_owner \}\}\n/,
    );
    expect(yml).toContain("    environment: eval\n");
    expect(yml).toMatch(
      /uses: actions\/checkout@[^\n]+\n {8}with:\n {10}ref: \$\{\{ github\.sha \}\}\n {10}persist-credentials: false/,
    );
  });

  it("scopes the API key to the eval step", () => {
    const secretSteps = steps.filter((step) => step.includes("OPENAI_API_KEY: ${{ secrets.OPENAI_API_KEY }}"));
    expect(secretSteps).toHaveLength(1);
    expect(secretSteps[0]).toContain(`name: ${evalStepName}`);
    expect(yml.split("\n    steps:\n", 1)[0]).not.toMatch(/^\s+OPENAI_API_KEY:/m);
  });

  it("passes no expression into any shell script: dispatch inputs reach `run:` only through env", () => {
    const runs = steps.flatMap((step) => {
      const lines = step.split("\n");
      const at = lines.findIndex((line, i) => /^ {8}run:/.test(line) || (i === 0 && line.startsWith("run:")));
      if (at === -1) return [];
      const end = lines.findIndex((line, i) => i > at && line.trim() !== "" && !/^ {9}/.test(line));
      return [lines.slice(at, end === -1 ? undefined : end).join("\n")];
    });
    expect(runs.length).toBeGreaterThan(1);
    for (const run of runs) expect(run).not.toMatch(/\$\{\{/);
    const evalStep = steps.find((step) => step.includes(`name: ${evalStepName}`));
    expect(evalStep).toMatch(/\n {10}EVAL_MAX: \$\{\{ inputs\.max \}\}\n/);
  });
});
