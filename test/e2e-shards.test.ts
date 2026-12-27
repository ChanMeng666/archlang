/** ci.yml's Playwright shard jobs name every spec of their site exactly once, by explicit lists. */

import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = resolve(__dirname, "..");
const yml = readFileSync(resolve(ROOT, ".github/workflows/ci.yml"), "utf8").replace(/\r\n/g, "\n");

/** A job's block in ci.yml: from its `  <id>:` line to the next job's. */
function jobBlock(id: string): string {
  const start = yml.indexOf(`\n  ${id}:\n`);
  if (start < 0) throw new Error(`ci.yml has no job ${id}`);
  const rest = yml.slice(start + 1);
  const next = rest.slice(1).search(/\n {2}[A-Za-z0-9_-]+:\n/);
  return next < 0 ? rest : rest.slice(0, next + 1);
}

/** The `specs` of each `matrix.include` entry, by shard, a folded (`>-`) value joined. */
function shardSpecs(block: string): Map<number, string[]> {
  const out = new Map<number, string[]>();
  let shard: number | undefined;
  let folding = false;
  for (const line of block.split("\n")) {
    const entry = /^ {10}- shard: (\d+)$/.exec(line);
    if (entry?.[1]) {
      shard = Number(entry[1]);
      out.set(shard, []);
      folding = false;
      continue;
    }
    const specs = /^ {12}specs: (.*)$/.exec(line);
    if (specs?.[1] !== undefined && shard !== undefined) {
      folding = specs[1] === ">-";
      if (!folding) out.get(shard)!.push(...specs[1].split(/\s+/).filter(Boolean));
      continue;
    }
    if (folding && shard !== undefined && /^ {14}\S/.test(line)) out.get(shard)!.push(...line.trim().split(/\s+/));
    else folding = false;
  }
  return out;
}

/**
 * Every file Playwright would collect under a config's `testDir`, as `e2e/…` paths: its default
 * `testMatch` (any `.spec` or `.test` file ending `.js`, `.ts`, `.cjs`, `.mjs`, `.cts` or `.mts`,
 * with an optional `x`), walked recursively into subfolders. A config that overrides
 * `testMatch` or `testIgnore`, or moves `testDir`, fails here until this follows it.
 */
const TEST_FILE = /\.(spec|test)\.(c|m)?[jt]sx?$/;
function collected(site: string): string[] {
  const config = readFileSync(resolve(ROOT, site, "playwright.config.ts"), "utf8");
  expect(config, `${site}: testMatch/testIgnore override`).not.toMatch(/\btest(Match|Ignore)\s*:/);
  expect(
    [...config.matchAll(/\btestDir:\s*"([^"]+)"/g)].map((m) => m[1]),
    `${site}: testDir`,
  ).toEqual(["./e2e"]);
  const out: string[] = [];
  const walk = (dir: string, rel: string) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.isDirectory()) walk(join(dir, entry.name), `${rel}/${entry.name}`);
      else if (TEST_FILE.test(entry.name)) out.push(`${rel}/${entry.name}`);
    }
  };
  walk(resolve(ROOT, site, "e2e"), "e2e");
  return out.sort();
}

// The only allowed failure is the flaky case upload. Include job-level keys and
// unnamed steps in the scan, and check the action and path as well as its name.
function onlyFlakyUploadIsLenient(block: string): boolean {
  const lenient = block.split(/^ {6}- /m).filter((step) => step.includes("continue-on-error"));
  const [upload] = lenient;
  return (
    lenient.length === 1 &&
    upload !== undefined &&
    upload.startsWith("name: Upload flaky cases\n") &&
    upload.split("continue-on-error").length === 2 &&
    upload.includes("\n        continue-on-error: true\n") &&
    upload.includes("\n        uses: actions/upload-artifact@") &&
    upload.includes(["\n          path: $", "{{ runner.temp }}/flaky.json\n"].join("")) &&
    !upload.includes("\n        run:")
  );
}

const SITES = [
  { job: "e2e-playground-chromium", site: "playground" },
  { job: "e2e-docs-shard", site: "docs-site" },
];

describe.each([...SITES.map(({ job }) => job), "e2e-playground-engines"])("%s failure handling", (job) => {
  const block = jobBlock(job);
  it("permits only the flaky artifact upload to fail", () => {
    expect(onlyFlakyUploadIsLenient(block)).toBe(true);
    expect(onlyFlakyUploadIsLenient(block.replaceAll("flaky.json", "other.json"))).toBe(false);
    expect(onlyFlakyUploadIsLenient(block.replaceAll("actions/upload-artifact@", "actions/checkout@"))).toBe(false);
    expect(onlyFlakyUploadIsLenient(block.replaceAll("    steps:", "    continue-on-error: true\n    steps:"))).toBe(
      false,
    );
  });

  it("rejects a lenient Playwright step even if the upload stays lenient", () => {
    const steps = block.split(/^ {6}- /m);
    const runs = steps.filter((s) => s.includes("npx playwright test "));
    expect(runs.length).toBeGreaterThan(0);
    for (const step of runs) {
      const lines = step.split("\n");
      lines.splice(1, 0, "        continue-on-error: true");
      expect(onlyFlakyUploadIsLenient(block.replace(step, lines.join("\n")))).toBe(false);
    }
  });
});

describe.each(SITES)("$job", ({ job, site }) => {
  const block = jobBlock(job);
  const shards = shardSpecs(block);
  const specs = collected(site);

  it("names every test file Playwright collects for the site exactly once, over shards 1..N", () => {
    const listed = [...shards.values()].flat();
    expect(listed.length).toBeGreaterThan(0);
    expect([...listed].sort()).toEqual(specs);
    expect(new Set(listed).size).toBe(listed.length);
    for (const s of shards.values()) expect(s.length).toBeGreaterThan(0);
    expect([...shards.keys()]).toEqual(Array.from({ length: shards.size }, (_, i) => i + 1));
  });

  it("runs its shard's list right after the config, then only `--opt=value` options; no --shard", () => {
    // `--project` (and other list options) are variadic: a spec right after one is read as its value.
    const runs = block.split("\n").filter((l) => /^ {8}run: npx playwright test\b/.test(l));
    expect(runs).toHaveLength(1);
    const shape = new RegExp(
      `^ {8}run: npx playwright test -c ${site} \\$\\{\\{ matrix\\.specs \\}\\}(?: --[a-z-]+=\\S+)*$`,
    );
    expect(runs[0]).toMatch(shape);
    expect(block).not.toContain("--shard=");
    expect(block).toContain(["/", shards.size, "\n"].join(""));
  });

  it("leaves out no tagged case but the playground's `@alone`, which one shard runs whole, one at a time", () => {
    const run = block.split("\n").find((l) => /^ {8}run: npx playwright test\b/.test(l)) ?? "";
    const left = [...run.matchAll(/--grep(?:-invert)?=(\S+)/g)].map((m) => m[0]);
    if (site !== "playground") {
      expect(left).toEqual([]);
      expect(block).not.toContain("@alone");
      return;
    }
    expect(left).toEqual(["--grep-invert=@alone"]);
    const step = /- name: Run the @alone specs[^\n]*\n([\s\S]*?)\n\n/.exec(block)?.[1] ?? "";
    const cond =
      / if: \$\{\{ !cancelled\(\) && env\.FULL_CI == 'true' && steps\.specs\.outcome != 'skipped' && matrix\.shard == (\d+) \}\}\n/;
    const shard = Number(cond.exec(step)?.[1]);
    expect(shards.has(shard)).toBe(true);
    // The whole command: a spec list or a second worker here would lose a case, or the quiet it needs.
    expect(/run: >-\n([\s\S]*)$/.exec(step)?.[1]?.trim().split(/\s+/).join(" ").replace("$", "")).toBe(
      "npx playwright test -c playground --project=chromium --grep=@alone --workers=1 " +
        "--output={{ github.workspace }}/playground/test-results-alone",
    );
    // Its failures are seen: nothing swallows them, and the flaky reader and the upload know its folders.
    expect(onlyFlakyUploadIsLenient(block)).toBe(true);
    expect(block).toContain(`matrix.shard == ${shard} && 'playground/test-results-alone/results.json'`);
    for (const dir of ["test-results-alone", "playwright-report-alone"])
      expect(block).toContain(`\n            playground/${dir}\n`);
    // A case that reads the browser's long tasks is judged by the clock, so its own tag says `@alone`;
    // the reading stays in the case, not in a helper, where this could not see it.
    let clocked = 0;
    for (const file of readdirSync(resolve(ROOT, site, "e2e"), { recursive: true, encoding: "utf8" }).filter((f) =>
      f.endsWith(".ts"),
    )) {
      const src = readFileSync(resolve(ROOT, site, "e2e", file), "utf8");
      for (const c of src
        .split(/\n(?= *test(?:\.(?:only|skip|fixme|fail))?\()/)
        .filter((c) => /longtask/i.test(c) && c.includes("observe("))) {
        clocked++;
        expect(c.split("async (")[0], `${file}: a long-task case without its own @alone tag`).toMatch(/tag: "@alone"/);
      }
    }
    expect(clocked).toBeGreaterThanOrEqual(2);
  });

  it("no listed path is a substring of another's (a filter matches by substring)", () => {
    for (const a of specs) for (const b of specs) if (a !== b) expect(b.includes(a), `${a} in ${b}`).toBe(false);
  });
});

/**
 * The hosted MCP viewer's specs (`packages/mcp-worker/e2e`, card RM9.165) run whole, in one step of one
 * Playground Chromium shard, so the required `Playground E2E (Playwright)` check gates on them.
 */
describe("the MCP viewer specs", () => {
  const block = jobBlock("e2e-playground-chromium");
  const step = (name: string) => {
    const start = block.indexOf(`- name: ${name}\n`);
    expect(start, `no step "${name}"`).toBeGreaterThan(0);
    return block.slice(start, block.indexOf("\n\n", start));
  };

  it("run whole in one shard, on the Worker that shard built, and their results are read", () => {
    expect(collected("packages/mcp-worker").length).toBeGreaterThan(0);
    const build = step("Build hosted MCP Worker");
    const shard = Number(/matrix\.shard == (\d+)/.exec(build)?.[1]);
    expect(shardSpecs(block).has(shard)).toBe(true);
    expect(build).toContain("run: npm run mcp-worker:build:only");
    const run = step("Run the MCP viewer specs");
    // Both run after a red playground spec; the Worker is built after them, so a broken build hides none.
    const guard = "!cancelled() && env.FULL_CI == 'true' && steps.specs.outcome != 'skipped' && ";
    expect(build).toContain(`{{ ${guard}matrix.shard == ${shard} }}\n`);
    expect(build).toContain("id: mcp-worker\n");
    expect(run).toContain(`{{ ${guard}steps.mcp-worker.outcome == 'success' && matrix.shard == ${shard} }}\n`);
    expect(block.indexOf("- name: Run E2E specs\n")).toBeLessThan(block.indexOf(build));
    // The whole command: a spec list or a `--grep` here would leave a case out.
    expect(run.split("run: >-\n")[1]?.trim()).toBe("npx playwright test -c packages/mcp-worker --project=chromium");
    expect(block.indexOf(build)).toBeLessThan(block.indexOf(run));
    expect(step("Flaky tests")).toContain(
      `matrix.shard == ${shard} && 'packages/mcp-worker/test-results/results.json'`,
    );
    for (const dir of ["test-results", "playwright-report"])
      expect(block).toContain(`\n            packages/mcp-worker/${dir}\n`);
  });
});
