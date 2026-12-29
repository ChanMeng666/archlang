import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";

export function random(seed) {
  return (n) => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return Math.floor((seed / 2 ** 32) * n);
  };
}
export const plan = (body) => 'plan "P" {\n' + body + "\n}\n";
export const read = (name) => readFileSync("report/" + name, "utf8");
export function cli(args, input) {
  const cmd = [...args.split(" "), "--json"];
  const { status, stdout, stderr } = spawnSync(process.execPath, ["dist/cli.js", ...cmd], { encoding: "utf8", input });
  assert.ok([0, 2].includes(status), stderr || String(status));
  const data = JSON.parse(stdout);
  console.log(["node dist/cli.js", ...cmd].join(" "), "exit", status);
  if (process.argv.includes("--full")) console.log(stdout, stderr);
  return data;
}

// One row per distinct generated source. Replays and edited controls do not add rows.
const allSources = new Map();
export function totals() {
  const affected = [...allSources.values()].filter((keys) => keys.size);
  return {
    plans: allSources.size,
    affected: affected.length,
    newFindings: affected.filter((keys) => [...keys].some((key) => key !== "I")).length,
    knownOnly: affected.filter((keys) => keys.size === 1 && keys.has("I")).length,
  };
}
export function counter() {
  const seen = new Set(),
    problems = {};
  let affected = 0;
  return {
    add(source, ...issues) {
      assert(!seen.has(source), source);
      seen.add(source);
      const keys = new Set(issues.filter(Boolean));
      assert(!allSources.has(source), "Repeated across campaigns: " + source);
      allSources.set(source, keys);
      if (keys.size) affected++;
      for (const key of keys) problems[key] = (problems[key] ?? 0) + 1;
    },
    result() {
      return { plans: seen.size, affected, problems };
    },
  };
}
