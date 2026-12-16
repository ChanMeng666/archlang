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
    expect(yml).toContain(
      "if: ${{ github.ref == 'refs/heads/main' && github.actor == github.repository_owner }}",
    );
    expect(yml).toContain("    environment: eval\n");
    expect(yml).toMatch(
      /uses: actions\/checkout@[^\n]+\n        with:\n          ref: \$\{\{ github\.sha \}\}\n          persist-credentials: false/,
    );
  });

  it("scopes the API key to the eval step", () => {
    const secretSteps = steps.filter((step) =>
      step.includes("OPENAI_API_KEY: ${{ secrets.OPENAI_API_KEY }}"),
    );
    expect(secretSteps).toHaveLength(1);
    expect(secretSteps[0]).toContain(`name: ${evalStepName}`);
    expect(yml.split("\n    steps:\n", 1)[0]).not.toMatch(/^\s+OPENAI_API_KEY:/m);
  });

  it("does not interpolate dispatch inputs into the shell", () => {
    const evalStep = steps.find((step) => step.includes(`name: ${evalStepName}`));
    expect(evalStep).toBeDefined();
    const run = evalStep!.slice(evalStep!.indexOf("\n        run:"));
    expect(run).not.toContain("${{ inputs.");
  });
});
