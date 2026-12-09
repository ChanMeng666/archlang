import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// `npm run check` is a local chain that CI never runs as a whole. A step of that chain that CI
// does not run some other way is checked by nothing, so each one is either run by a step of
// ci.yml or named here with the reason CI covers it otherwise.
const NOT_A_CI_STEP: Record<string, string> = {
  lint: "CI runs `lint:ci` (the same Biome check, in CI mode)",
  test: "CI runs vitest as its own shard jobs",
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

/** Every `npm run <script>` a ci.yml line invokes. */
function ciRuns(yml: string): Set<string> {
  const out = new Set<string>();
  for (const m of yml.matchAll(/npm run ([A-Za-z0-9:_-]+)/g)) out.add(m[1] as string);
  return out;
}

describe("every step of `npm run check` runs in CI", () => {
  const ran = ciRuns(read(".github/workflows/ci.yml"));

  it("is either a ci.yml step or allow-listed with a reason", () => {
    const orphans = chainedScripts().filter((s) => !ran.has(s) && !(s in NOT_A_CI_STEP));
    expect(orphans, `run these in ci.yml, or allow-list them with a reason: ${orphans.join(", ")}`).toEqual([]);
  });

  it("has no stale allow-list entry", () => {
    const chained = new Set(chainedScripts());
    for (const name of Object.keys(NOT_A_CI_STEP)) expect(chained.has(name), name).toBe(true);
  });
});
