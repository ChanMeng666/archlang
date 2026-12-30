// One plan for nightly.yml and release-check.md. No install in the planner or the verdict job.
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const platforms = [
  { os: "ubuntu-latest", node: 18 },
  { os: "ubuntu-latest", node: 20 },
  { os: "ubuntu-latest", node: 22 },
  { os: "windows-latest", node: 22 },
];

export const total = 6;
export const shards = Array.from({ length: total }, (_, i) => i + 1);

export const tests = {
  include: platforms.flatMap((platform) => shards.map((shard) => ({ ...platform, shard, total }))),
};
export const drift = { include: platforms };

// A successful job with its work skipped is no proof. The REST jobs and `gh run view --json jobs`
// both carry step names and conclusions. Only the release reader waits for the verdict job itself.
export function failures(jobs, release = false) {
  const expected = new Map();
  for (const { os, node } of platforms) {
    const prefix = `Test ${os} / Node ${node} /`;
    for (let i = 1; i <= total; i++) expected.set(`${prefix} ${i}/${total}`, "Run test shard");
    expected.set(`${prefix} drift`, "Generated artifacts are in sync");
  }
  if (release) expected.set("Test matrix verdict", "Check every shard and drift job");
  const problems = [];
  for (const { name, conclusion, steps } of jobs) {
    if (!name.startsWith("Test ") || (!release && name === "Test matrix verdict")) continue;
    const step = expected.get(name);
    if (!step) problems.push(`${name}: unexpected or duplicate`);
    else if (conclusion !== "success") problems.push(`${name}: ${conclusion || "unfinished"}`);
    else if (!steps?.some((s) => s.name === step && s.conclusion === "success"))
      problems.push(`${name}: no successful "${step}" step`);
    expected.delete(name);
  }
  for (const name of expected.keys()) problems.push(`${name}: missing`);
  return problems;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  switch (process.argv[2]) {
    case "plan":
      console.log(`tests=${JSON.stringify(tests)}`);
      console.log(`drift=${JSON.stringify(drift)}`);
      break;
    case "check": {
      const problems = failures(JSON.parse(readFileSync(0, "utf8")).jobs, true);
      if (problems.length) {
        console.error(problems.join("\n"));
        process.exitCode = 1;
      } else
        console.log(`All ${tests.include.length} nightly shards, ${platforms.length} drift jobs and verdict passed.`);
      break;
    }
    default:
      console.error("usage: node scripts/nightly-matrix.mjs plan | check");
      process.exitCode = 2;
  }
}
