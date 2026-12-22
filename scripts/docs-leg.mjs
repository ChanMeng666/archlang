#!/usr/bin/env node
// Does vitest collect every suite the docs leg lists? Run by ci.yml's `node-22` job on a record-only
// PR, between `vitest list --filesOnly --json=<file> <suites…>` and `vitest run <suites…>`. vitest
// fails only when NO filter matches, and a tracked suite outside `test.include` is silently not run,
// so each listed path or prefix must name at least one tracked `*.test.ts`, and vitest's own list must
// hold every one of them. Zero dependencies.
//   node scripts/docs-leg.mjs <vitest list json> <suite path or prefix>…   exit 0 all collected, 1 not
import { execFileSync } from "node:child_process";
import { readFileSync, realpathSync } from "node:fs";
import { relative } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * `{ problems, matched }`: `matched` the tracked test files the suites name (a suite is a path or a
 * path prefix, as the docs leg passes it); `problems` one line per suite that names no tracked test
 * file and per named file vitest did not collect. `tracked` and `collected` are repo-relative paths
 * with forward slashes.
 */
export function uncollected(suites, tracked, collected) {
  const listed = new Set(collected);
  const problems = [];
  const matched = new Set();
  for (const suite of suites) {
    const files = tracked.filter((f) => f.startsWith(suite) && f.endsWith(".test.ts"));
    if (files.length === 0) problems.push(`'${suite}' names no tracked test file; update the list in ci.yml.`);
    for (const f of files) {
      matched.add(f);
      if (!listed.has(f)) problems.push(`'${f}' (listed as '${suite}') is tracked but vitest does not collect it.`);
    }
  }
  return { problems, matched: [...matched] };
}

/** Repo-relative, forward-slashed paths from a `vitest list --filesOnly --json` file. */
export function collectedFiles(json, root) {
  return json.map((e) => relative(root, e.file).split("\\").join("/"));
}

function main(argv) {
  const [listFile, ...suites] = argv;
  if (!listFile || suites.length === 0) {
    console.error("usage: node scripts/docs-leg.mjs <vitest list json> <suite>…");
    return 2;
  }
  const root = process.cwd();
  const collected = collectedFiles(JSON.parse(readFileSync(listFile, "utf8")), root);
  const tracked = execFileSync("git", ["ls-files", "-z"], { encoding: "utf8", maxBuffer: 1 << 26 })
    .split("\0")
    .filter(Boolean);
  const { problems, matched } = uncollected(suites, tracked, collected);
  for (const p of problems) console.log(`::error::Docs leg: ${p}`);
  console.log(
    `Docs leg: ${suites.length} listed suites name ${matched.length} tracked test files; vitest collects ${collected.length}.`,
  );
  return problems.length === 0 ? 0 : 1;
}

// Compare real paths: started through a junction or symlink, argv[1] keeps the link path.
const isEntry = (() => {
  try {
    return realpathSync(fileURLToPath(import.meta.url)) === realpathSync(process.argv[1] ?? "");
  } catch {
    return false;
  }
})();
if (isEntry) process.exitCode = main(process.argv.slice(2));
