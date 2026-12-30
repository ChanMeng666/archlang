// One plan for nightly.yml and release-check.md. No install in the planner or the verdict job.
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

export const ubuntu22 = { os: "ubuntu-latest", node: 22, total: 4 };
export const windows22 = { os: "windows-latest", node: 22, total: 6 };
export const platforms = [
  { os: "ubuntu-latest", node: 18, total: 4 },
  { os: "ubuntu-latest", node: 20, total: 4 },
  ubuntu22,
  windows22,
];

export const tests = {
  include: platforms.flatMap((platform) =>
    Array.from({ length: platform.total }, (_, i) => ({ ...platform, shard: i + 1 })),
  ),
};

// A successful job with its work skipped is no proof. The REST jobs and `gh run view --json jobs`
// both carry step names and conclusions. Only the release reader waits for the verdict job itself.
export function failures(jobs, release = false) {
  const expected = new Map();
  for (const { os, node, total } of platforms) {
    const prefix = `Test ${os} / Node ${node} /`;
    for (let i = 1; i <= total; i++) {
      const steps = ["Run test shard"];
      if (i === total) steps.push("Generated artifacts are in sync");
      expected.set(`${prefix} ${i}/${total}`, steps);
    }
  }
  if (release) expected.set("Test matrix verdict", ["Check every shard and drift step"]);
  const problems = [];
  for (const { name, conclusion, steps } of jobs) {
    if (!name.startsWith("Test ") || (!release && name === "Test matrix verdict")) continue;
    const required = expected.get(name);
    if (!required) problems.push(`${name}: unexpected or duplicate`);
    else if (conclusion !== "success") problems.push(`${name}: ${conclusion || "unfinished"}`);
    else {
      for (const step of required) {
        if (!steps?.some((s) => s.name === step && s.conclusion === "success"))
          problems.push(`${name}: no successful "${step}" step`);
      }
    }
    expected.delete(name);
  }
  for (const name of expected.keys()) problems.push(`${name}: missing`);
  return problems;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  switch (process.argv[2]) {
    case "plan":
      console.log(`tests=${JSON.stringify(tests)}`);
      break;
    case "check": {
      const problems = failures(JSON.parse(readFileSync(0, "utf8")).jobs, true);
      if (problems.length) {
        console.error(problems.join("\n"));
        process.exitCode = 1;
      } else
        console.log(`All ${tests.include.length} nightly shards, ${platforms.length} drift steps and verdict passed.`);
      break;
    }
    default:
      console.error("usage: node scripts/nightly-matrix.mjs plan | check");
      process.exitCode = 2;
  }
}
