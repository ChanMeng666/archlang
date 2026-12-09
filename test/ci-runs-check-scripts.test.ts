// `npm run check` is a local chain that CI never runs as a whole. A step of that chain that CI
// does not run some other way is checked by nothing, so each one is either run by a step of
// ci.yml or named here with the reason CI covers it otherwise (and that reason is itself asserted).
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/** Chained steps CI runs under another command: the reason, and the `run:` line that proves it. */
const COVERED_OTHERWISE: Record<string, { reason: string; runLine: RegExp }> = {
  lint: { reason: "CI runs `lint:ci` (the same Biome check, in CI mode)", runLine: /^npm run lint:ci$/ },
  test: { reason: "CI runs vitest as shard jobs", runLine: /^npx vitest run --shard=/ },
};

const read = (file: string) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");

/** The script names `npm run check` chains, in order (`npm test` is `test`). */
function chainedScripts(): string[] {
  const check = (JSON.parse(read("package.json")) as { scripts: Record<string, string> }).scripts.check ?? "";
  return check.split("&&").map((part) => {
    const m = /^\s*npm\s+(?:run\s+)?(\S+)\s*$/.exec(part);
    if (!m?.[1]) throw new Error(`package.json "check" has a step that is not \`npm run <script>\`: ${part.trim()}`);
    return m[1];
  });
}

/** ci.yml without comment lines. */
const code = (yml: string): string[] => yml.split("\n").filter((l) => !/^\s*#/.test(l));

/** Every command a non-comment `run:` line of ci.yml starts with. */
function runLines(lines: string[]): string[] {
  return lines.flatMap((l) => {
    const m = /^\s*(?:- )?run:\s*(.+?)\s*$/.exec(l);
    return m?.[1] ? [m[1]] : [];
  });
}

/** One job's lines (from `  <id>:` to the next two-space key), comments removed. */
function job(lines: string[], id: string): string[] {
  const start = lines.findIndex((l) => l === `  ${id}:`);
  if (start < 0) return [];
  const end = lines.findIndex((l, i) => i > start && /^ {2}\S/.test(l));
  return lines.slice(start, end < 0 ? undefined : end);
}

/** The lines of the step whose `run:` is `command`, from its `- ` line to the next step. */
function stepOf(jobLines: string[], command: string): string[] {
  const at = jobLines.findIndex((l) => new RegExp(`^\\s*run:\\s*${command}\\s*$`).test(l));
  if (at < 0) return [];
  let from = at;
  while (from > 0 && !/^ {6}- /.test(jobLines[from] as string)) from--;
  let to = at + 1;
  while (to < jobLines.length && !/^ {6}- /.test(jobLines[to] as string)) to++;
  return jobLines.slice(from, to);
}

describe("every step of `npm run check` runs in CI", () => {
  const lines = code(read(".github/workflows/ci.yml"));
  const runs = runLines(lines);
  const ran = new Set(runs.flatMap((r) => [...r.matchAll(/npm run ([A-Za-z0-9:_-]+)/g)].map((m) => m[1] as string)));

  it("is either a ci.yml step or allow-listed with a reason", () => {
    const orphans = chainedScripts().filter((s) => !ran.has(s) && !(s in COVERED_OTHERWISE));
    expect(orphans, `run these in ci.yml, or allow-list them with a reason: ${orphans.join(", ")}`).toEqual([]);
  });

  it("has no stale allow-list entry, and each reason is true", () => {
    const chained = new Set(chainedScripts());
    for (const [name, { runLine }] of Object.entries(COVERED_OTHERWISE)) {
      expect(chained.has(name), name).toBe(true);
      expect(
        runs.some((r) => runLine.test(r)),
        `${name}: no ci.yml run line matches ${runLine}`,
      ).toBe(true);
    }
  });

  it("runs check:no-npx-in-plugin on every code PR: no step `if`, a job gated only on `code`", () => {
    const checks = job(lines, "node-22-checks");
    const step = stepOf(checks, "npm run check:no-npx-in-plugin");
    expect(step.length, "node-22-checks has no non-comment `npm run check:no-npx-in-plugin` step").toBeGreaterThan(0);
    expect(
      step.filter((l) => /^\s+(?:- )?if:/.test(l)),
      "the step must not carry an `if`",
    ).toEqual([]);
    const jobIf = checks.find((l) => /^ {4}if:/.test(l)) ?? "";
    expect(jobIf).toContain("needs.changes.outputs.code != 'false'");
    expect(jobIf).not.toMatch(/docs|record/i);
  });
});
