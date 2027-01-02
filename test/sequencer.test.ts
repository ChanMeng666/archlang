/** test/sequencer.ts: LPT shard balancing with a per-file overhead, and its stability property. */

import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
// @ts-expect-error — zero-dependency .mjs scripts without type declarations.
import { failures } from "../scripts/nightly-matrix.mjs";
// @ts-expect-error — zero-dependency .mjs script without type declarations.
import NightlyFilesReporter, { mergeReports } from "../scripts/nightly-reports.mjs";
// @ts-expect-error — zero-dependency .mjs script without type declarations.
import SlowTestsReporter from "../scripts/slow-tests-reporter.mjs";
import DurationsReporter, {
  durationsOf,
  type FileTiming,
  fileSeconds,
  OLD_NODE_FACTOR,
  oldNodeTimeouts,
} from "./durations-reporter.js";
import { withTmpDir } from "./helpers/tmp.js";
import DurationSequencer, {
  assignShards,
  type Durations,
  FILE_OVERHEAD_S,
  fileCost,
  medianOf,
  readDurations,
  shardCosts,
  startOrder,
} from "./sequencer.js";

vi.mock("node:fs", async (original) => {
  const fs = await original<typeof import("node:fs")>();
  return { ...fs, readFileSync: vi.fn(fs.readFileSync) };
});

const ROOT = resolve(__dirname, "..");
const TABLE = readDurations(new URL("./.ci.durations.json", import.meta.url));
/** The files vitest.config.ts's `include` collects, from the index. */
const SUITE = execFileSync("git", ["ls-files", "--", "*.test.ts"], { cwd: ROOT, encoding: "utf8" })
  .split(/\r?\n/)
  .filter((f) => /^(test\/|playground\/test\/|packages\/[^/]+\/test\/|editors\/vscode\/test\/)/.test(f));

const shardOf = (shards: string[][]) => new Map(shards.flatMap((s, i) => s.map((p) => [p, i] as const)));
const isPartition = (shards: string[][], paths: string[]) => {
  const all = shards.flat();
  return all.length === new Set(paths).size && new Set(all).size === all.length && paths.every((p) => all.includes(p));
};

describe("assignShards", () => {
  it("is LPT over recorded seconds plus FILE_OVERHEAD_S, ties by path, to the lowest lightest shard", () => {
    expect(FILE_OVERHEAD_S).toBe(2);
    expect(fileCost(0)).toBe(2);
    const table: Durations = {
      "a.test.ts": 10,
      "b.test.ts": 6,
      "c.test.ts": 5,
      "d.test.ts": 0,
      "e.test.ts": 0,
      "f.test.ts": 0,
    };
    // Costs 12, 8, 7, 2, 2, 2: a→0 (12), b→1 (8), c→1 (15), d→0 (14), e→0 (16), f→1 (17).
    expect(assignShards(Object.keys(table).reverse(), table, 2)).toEqual([
      ["a.test.ts", "d.test.ts", "e.test.ts"],
      ["b.test.ts", "c.test.ts", "f.test.ts"],
    ]);
  });

  it("spreads files recorded at 0 s over every shard (TP6: they all landed in one)", () => {
    const table: Durations = { "heavy-1.test.ts": 100, "heavy-2.test.ts": 90, "heavy-3.test.ts": 80 };
    const zeros = Array.from({ length: 120 }, (_, i) => `zero-${String(i).padStart(3, "0")}.test.ts`);
    for (const z of zeros) table[z] = 0;
    const shards = assignShards(Object.keys(table), table, 3);
    for (const s of shards) expect(s.filter((p) => p.startsWith("zero-")).length).toBeGreaterThanOrEqual(30);
  });

  it("on the real table: a partition, the lightest files in every shard, loads within the last file's cost", () => {
    // TP6's files recorded at 0 s now record their collect time; the lightest ones must still spread.
    const isLight = (p: string) => p in TABLE && TABLE[p]! <= 0.5;
    const zeros = SUITE.filter(isLight);
    expect(zeros.length).toBeGreaterThan(20);
    // Every file counted as the sequencer counts it, the files the table lacks at its median.
    const cost = (p: string) => fileCost(p in TABLE ? TABLE[p]! : medianOf(TABLE));
    for (const n of [3, 5, 7]) {
      const shards = assignShards(SUITE, TABLE, n);
      expect(isPartition(shards, SUITE), `N=${n}`).toBe(true);
      for (const s of shards) expect(s.filter(isLight).length).toBeGreaterThanOrEqual(Math.floor(zeros.length / n / 2));
      const costs = shardCosts(shards, TABLE);
      expect(
        costs.reduce((a, b) => a + b, 0),
        `N=${n}`,
      ).toBeCloseTo(
        SUITE.reduce((a, p) => a + cost(p), 0),
        6,
      );
      // Greedy-to-lightest, both passes: the heaviest shard was the lightest when it took its last file, so
      // no shard is lighter than it by more than that file (a light one, the files going longest first).
      const heaviest = costs.indexOf(Math.max(...costs));
      const last = shards[heaviest]!.at(-1)!;
      expect(Math.max(...costs) - Math.min(...costs), `N=${n}`).toBeLessThanOrEqual(cost(last) + 1e-9);
      // And a balance alarm: a file outweighing a shard's share, or a broken pass, shows here first.
      expect(Math.max(...costs) / Math.min(...costs), `N=${n}`).toBeLessThan(1.05);
    }
  });

  it("puts a file the table lacks on the lightest shard at the table's median, after every recorded file", () => {
    // The #794 pole: an unrecorded file used to be hashed onto a shard regardless of its load.
    const table: Durations = { "heavy.test.ts": 100, "light.test.ts": 10 };
    expect(assignShards(["heavy.test.ts", "light.test.ts", "new.test.ts"], table, 2)).toEqual([
      ["heavy.test.ts"],
      ["light.test.ts", "new.test.ts"],
    ]);
    // Many unrecorded files spread like recorded ones.
    const many = Array.from({ length: 40 }, (_, i) => `u-${String(i).padStart(2, "0")}.test.ts`);
    const shards = assignShards([...many, "heavy.test.ts"], { "heavy.test.ts": 30, "x.test.ts": 1 }, 4);
    const costs = shardCosts(shards, { "heavy.test.ts": 30, "x.test.ts": 1 });
    expect(Math.max(...costs) - Math.min(...costs)).toBeLessThanOrEqual(fileCost(30));
    for (const s of shards.slice(1)) expect(s.length).toBeGreaterThan(5);
  });

  it("medianOf: the middle usable entry (mean of the two middles), 0 for an empty table", () => {
    expect(medianOf({ a: 1, b: 9, c: 3 })).toBe(3);
    expect(medianOf({ a: 1, b: 9, c: 3, d: 5 })).toBe(4);
    expect(medianOf({})).toBe(0);
    expect(medianOf({ a: 2, b: Number.NaN, c: -1, d: "7" as unknown as number })).toBe(2);
  });

  it("does not depend on the order or duplicates of its input", () => {
    const paths = [...SUITE.slice(0, 80), "test/zz-unrecorded.test.ts"];
    expect(assignShards([...paths].reverse().concat(paths.slice(0, 5)), TABLE, 4)).toEqual(
      assignShards(paths, TABLE, 4),
    );
  });

  it("stability: adding, removing or renaming a file the table lacks never moves a recorded file", () => {
    const recordedFiles = SUITE.filter((p) => p in TABLE);
    const base = recordedFiles.concat(["test/zz-unrecorded-a.test.ts", "test/zz-unrecorded-c.test.ts"]);
    for (const n of [3, 5, 7]) {
      const before = shardOf(assignShards(base, TABLE, n));
      const variants: [string[], string][] = [
        [[...base, "test/zz-unrecorded-b.test.ts"], "test/zz-unrecorded-b.test.ts"],
        [base.filter((p) => p !== "test/zz-unrecorded-c.test.ts"), "test/zz-unrecorded-c.test.ts"],
        [
          base.map((p) => (p === "test/zz-unrecorded-c.test.ts" ? "test/zz-unrecorded-d.test.ts" : p)),
          "test/zz-unrecorded-c.test.ts",
        ],
      ];
      for (const [v, changed] of variants) {
        const after = shardOf(assignShards(v, TABLE, n));
        for (const p of recordedFiles) expect(after.get(p), `${p} moved at N=${n}`).toBe(before.get(p));
        // Files the table lacks that sort before the changed one keep their shard too; later ones may move.
        for (const [p, i] of after) if (!(p in TABLE) && p < changed && before.has(p)) expect(i, p).toBe(before.get(p));
      }
    }
  });

  it("treats an entry that is not a finite number ≥ 0 as missing", () => {
    const table = {
      "x.test.ts": 3,
      "nan.test.ts": Number.NaN,
      "neg.test.ts": -1,
      "str.test.ts": "7" as unknown as number,
    };
    const paths = ["str.test.ts", "neg.test.ts", "absent.test.ts", "nan.test.ts", "x.test.ts"];
    // x first (5), then the rest in path order at the median 3 (+2) onto the lightest shard.
    expect(assignShards(paths, table, 5)).toEqual([
      ["x.test.ts"],
      ["absent.test.ts"],
      ["nan.test.ts"],
      ["neg.test.ts"],
      ["str.test.ts"],
    ]);
  });
});
describe("ci.yml's vitest shard jobs", () => {
  const yml = readFileSync(resolve(ROOT, ".github/workflows/ci.yml"), "utf8").replace(/\r\n/g, "\n");
  // Each job's block: from its `  <id>:` line to the next.
  const blocks = yml
    .slice(yml.indexOf("\njobs:\n"))
    .split(/\n(?= {2}[A-Za-z0-9_-]+:\n)/)
    .slice(1);
  const sharded = blocks.filter((b) => b.includes("npx vitest run --shard="));

  it("run shards 1..N of N, and the leg's extra steps only on shard N", () => {
    expect(sharded.length).toBeGreaterThanOrEqual(4);
    for (const b of sharded) {
      const id = b.slice(2, b.indexOf(":"));
      const n = Number(/--shard=\$\{\{ matrix\.shard \}\}\/(\d+)/.exec(b)?.[1]);
      expect(n, id).toBeGreaterThan(1);
      const list = /\n {8}shard: \[([^\]]*)\]/
        .exec(b)?.[1]
        ?.split(",")
        .map((s) => Number(s.trim()));
      expect(list, id).toEqual(Array.from({ length: n }, (_, i) => i + 1));
      for (const m of b.matchAll(/if: matrix\.shard == (\d+)/g)) expect(Number(m[1]), id).toBe(n);
    }
  });

  it.each([
    ["node-18-tests", "node18-"],
    ["windows-tests", "windows-"],
    ["node-22-tests", ""],
  ])("%s records its own timings and only the upload may fail", (id, prefix) => {
    const job = blocks.find((b) => b.startsWith(`  ${id}:`))!;
    const steps = job.split(/^ {6}- /m);
    const test = steps.find((s) => s.startsWith("name: Test\n"));
    const upload = steps.find((s) => s.includes("uses: actions/upload-artifact@"));
    const name = `${prefix}test-durations-${expression("matrix.shard")}`;
    expect(test).toContain(`TEST_DURATIONS_OUT: ${name}.json\n`);
    expect(test).toContain(
      `run: npx vitest run --shard=${expression("matrix.shard")}/7 --reporter=default --reporter=github-actions --reporter=./test/durations-reporter.ts\n`,
    );
    expect(upload).toContain(`name: ${name}\n`);
    expect(upload).toContain(`path: ${name}.json\n`);
    expect(upload).toContain("if: always()\n");
    expect(upload).toContain("continue-on-error: true\n");
    expect(steps.filter((s) => s.includes("continue-on-error"))).toEqual([upload]);
  });

  it("the Node 22 shards and nightly's duration leg record with test/durations-reporter.ts, never a JSON report", () => {
    const reporter = "--reporter=./test/durations-reporter.ts";
    const node22 = blocks.find((b) => b.startsWith("  node-22-tests:"));
    expect(node22).toContain(reporter);
    // Naming reporters drops vitest's own `github-actions` one, so the shards name it.
    expect(node22).toContain("--reporter=github-actions");
    const out = `test-durations-${expression("matrix.shard")}.json`;
    expect(node22).toContain(`TEST_DURATIONS_OUT: ${out}`);
    expect(node22).toContain(`path: ${out}`);
    const shard = nightlyJob("full-matrix");
    expect(shard).toContain(reporter);
    expect(shard).toContain("--reporter=github-actions");
    expect(shard).toContain(`TEST_DURATIONS_OUT: ${expression("runner.temp")}/${out}`);
    expect(shard).not.toContain("--reporter=json");
  });
});

const expression = (value: string) => `\${{ ${value} }}`;
const nightly = readFileSync(resolve(ROOT, ".github/workflows/nightly.yml"), "utf8").replaceAll("\r\n", "\n");
const nightlyJob = (id: string) => {
  const block = nightly.split(`\n  ${id}:\n`)[1]?.split(/\n {2}[\w-]+:\n/)[0];
  if (!block) throw new Error(`Missing nightly job ${id}`);
  return block
    .split("\n")
    .filter((line) => !/^\s*#/.test(line))
    .join("\n");
};

describe("nightly.yml's full matrix", () => {
  const shard = nightlyJob("full-matrix");
  const merge = nightlyJob("test-reports");
  const script = resolve(ROOT, "scripts/nightly-matrix.mjs");
  const os = expression("matrix.os");
  const node = expression("matrix.node");
  const index = expression("matrix.shard");
  const fraction = `${index}/${expression("matrix.total")}`;
  const platforms = [
    { os: "ubuntu-latest", node: 18, total: 4 },
    { os: "ubuntu-latest", node: 20, total: 4 },
    { os: "ubuntu-latest", node: 22, total: 4 },
    { os: "windows-latest", node: 22, total: 6 },
  ];
  const ubuntu = [1, 2, 3, 4];
  const windows = [1, 2, 3, 4, 5, 6];
  const expected = platforms.flatMap((p) =>
    (p.os === "windows-latest" ? windows : ubuntu).map((shard) => ({ ...p, shard })),
  );
  const success = (name: string, ...steps: string[]) => ({
    name,
    conclusion: "success",
    steps: steps.map((name) => ({ name, conclusion: "success" })),
  });
  const driftStep = "Generated artifacts are in sync";
  const jobs = expected.map(({ os, node, shard, total }) =>
    success(`Test ${os} / Node ${node} / ${shard}/${total}`, "Run test shard", ...(shard === total ? [driftStep] : [])),
  );
  const verdict = success("Test matrix verdict", "Check every shard and drift step");

  it("plans 1..N of N per platform and runs drift on the last shard even after a test failure", () => {
    const plan = nightlyJob("test-plan");
    expect(plan).toContain('run: node scripts/nightly-matrix.mjs plan >> "$GITHUB_OUTPUT"');
    const output = execFileSync(process.execPath, [script, "plan"], { encoding: "utf8" }).trim();
    expect(output).toMatch(/^tests=/);
    expect(JSON.parse(output.slice("tests=".length))).toEqual({ include: expected });
    expect(plan).toContain(`tests: ${expression("steps.plan.outputs.tests")}`);
    expect(shard).toContain("needs: test-plan");
    expect(shard).toContain(`runs-on: ${os}`);
    expect(shard).toContain(`node-version: ${node}`);
    expect(shard).toContain("fail-fast: false");
    expect(shard).toContain(`matrix: ${expression("fromJSON(needs.test-plan.outputs.tests)")}`);
    expect(shard).toContain(`name: Test ${os} / Node ${node} / ${fraction}`);
    expect(shard).toContain("- name: Run test shard");
    expect(shard).toContain(`npx vitest run --shard=${fraction}\n`);
    const guard = expression("!cancelled() && matrix.shard == matrix.total");
    expect(shard).toContain(`- name: ${driftStep}\n        if: ${guard}\n        run: npm run check:drift`);
    expect(shard.indexOf(driftStep)).toBeGreaterThan(shard.indexOf("- name: Run test shard"));
    expect(nightly.match(/run: npm run check:drift/g)).toHaveLength(1);
    expect(nightly).not.toContain("matrix-drift");
    for (const job of ["coverage", "mutants"]) expect(nightlyJob(job)).not.toMatch(/^ {4}needs:/m);
  }, 5_000);

  it("keeps artifacts advisory and waits for the entire test matrix, even after a failure", () => {
    const steps = shard.split("\n      - ");
    const upload = steps.find((s) => s.startsWith("name: Upload the shard report"));
    const count = `${expression("runner.temp")}/test-files-${os}-${node}-${index}.json`;
    expect(shard).toContain(`TEST_FILES_OUT: ${count}`);
    expect(shard).toContain("--reporter=default --reporter=github-actions --reporter=./scripts/nightly-reports.mjs");
    expect(upload).toContain("if: always()");
    expect(upload).toContain(`name: nightly-part-${os}-${node}-${index}`);
    const prefix = expression("matrix.os == 'windows-latest' && 'near-limit' || 'test-durations'");
    expect(upload).toContain(
      `path: |\n            ${count}\n            ${expression("runner.temp")}/${prefix}-${index}.json`,
    );
    expect(steps.filter((s) => s.includes("continue-on-error"))).toEqual([upload]);
    expect(upload).toContain("continue-on-error: true");
    expect(shard).toContain(`NEAR_LIMIT_OUT: ${expression("runner.temp")}/near-limit-${index}.json`);
    expect(shard).toContain("matrix.os == 'windows-latest' && '--reporter=./scripts/slow-tests-reporter.mjs'");
    expect(shard).toContain("matrix.node == 22 && '--reporter=./test/durations-reporter.ts'");
    expect(merge).toContain("needs: [test-plan, full-matrix]\n    if: always()");
    expect(merge).toContain("pattern: nightly-part-*\n          path: nightly-parts\n          merge-multiple: true");
    expect(merge).toContain("run: node scripts/nightly-reports.mjs");
    expect(merge).toContain("name: test-durations\n          path: test-durations.json");
    expect(merge).toContain("name: Upload the regenerated durations\n        continue-on-error: true");
    expect(merge).toContain(`name: ${verdict.name}`);
    const check = merge.split(`- name: ${verdict.steps[0]!.name}\n`)[1];
    expect(check).toContain("if: always()");
    expect(check).toContain("failures(jobs)");
    expect(check).toContain("if (problems.length) core.setFailed");
    expect(check).not.toContain("continue-on-error");
    const report = nightlyJob("report");
    expect(report).toMatch(/needs: \[[^\n]*test-plan, full-matrix, test-reports/);
    expect(report).toContain("job.result !== 'skipped' || matrixJobs.includes(name)");
    expect(report).toContain("matrixJobs.some(name => needs[name]?.result !== 'success')");
  });

  it("blocks nightly and release for any missing, failed, cancelled or skipped shard", () => {
    expect(failures(jobs)).toEqual([]);
    for (const job of jobs) {
      const others = jobs.filter((j) => j !== job);
      for (const bad of [
        others,
        [...jobs, job],
        [...others, { ...job, steps: [{ ...job.steps[0], conclusion: "skipped" }, ...job.steps.slice(1)] }],
        ...["failure", "skipped", "cancelled", null].map((conclusion) => [...others, { ...job, conclusion }]),
      ]) {
        expect(failures(bad)).toEqual([expect.stringContaining(job.name)]);
        expect(failures([...bad, verdict], true)).toEqual([expect.stringContaining(job.name)]);
      }
    }
  });

  it("rejects a wrong denominator and a missing, skipped or failed final drift step on each platform", () => {
    const last = jobs.filter((job) => job.steps.length === 2);
    expect(last).toHaveLength(4);
    for (const job of last) {
      const others = jobs.filter((j) => j !== job);
      const [test, drift] = job.steps;
      for (const changed of [
        { ...job, name: job.name.replace(/\/\d+$/, "/9") },
        { ...job, steps: [test] },
        ...["skipped", "failure", "cancelled"].map((conclusion) => ({
          ...job,
          steps: [test, { ...drift, conclusion }],
        })),
      ]) {
        const bad = [...others, changed];
        expect(failures(bad)).toContainEqual(expect.stringContaining(job.name));
        expect(failures([...bad, verdict], true)).toContainEqual(expect.stringContaining(job.name));
      }
    }
  });

  it("checks release input including the verdict and ignores unrelated failures", () => {
    const checklist = readFileSync(resolve(ROOT, ".claude/commands/release-check.md"), "utf8");
    expect(checklist).toContain("--json jobs | node scripts/nightly-matrix.mjs check");
    const check = (jobs: unknown[]) =>
      spawnSync(process.execPath, [script, "check"], {
        input: JSON.stringify({ jobs }),
        encoding: "utf8",
      });
    const passed = [...jobs, verdict, { name: "Secret scan", conclusion: "failure" }];
    expect(check(passed).status).toBe(0);
    expect(check(jobs).status).toBe(1);
    const red = check([{ ...jobs[0], conclusion: "failure" }, ...passed.slice(1)]);
    expect(red.status).toBe(1);
    expect(red.stderr).toContain(`${jobs[0]!.name}: failure`);
  }, 5_000);

  it("totals all four platforms, merges four timing maps and sorts Windows rows at both original thresholds", async () => {
    await withTmpDir((dir) => {
      const parts = join(dir, "nightly-parts");
      mkdirSync(parts);
      const file = (i: number) => join(parts, `near-limit-${i}.json`);
      const summary = join(dir, "summary.md");
      const durations: Record<string, number> = {};
      try {
        vi.stubEnv("SLOW_TESTS_OUT", "");
        vi.stubEnv("NEAR_LIMIT_SUMMARY", "");
        // Distinct counts on all four platforms, independent of timings or test cases per file.
        for (const { os, node, shard } of expected) {
          vi.stubEnv("TEST_FILES_OUT", join(parts, `test-files-${os}-${node}-${shard}.json`));
          const files = Array.from({ length: node + shard }, () => ({ tasks: [] }));
          new NightlyFilesReporter().onFinished(files);
        }
        for (const i of ubuntu) {
          const path = `test/${i}.test.ts`;
          const filepath = join(dir, path);
          durations[path] = i;
          vi.stubEnv("TEST_DURATIONS_OUT", join(parts, `test-durations-${i}.json`));
          const timing = new DurationsReporter();
          timing.onInit({ config: { root: dir } } as never);
          timing.onFinished([{ filepath, collectDuration: 1000 * i }] as never);
        }
        for (const i of windows) {
          const filepath = join(dir, `test/${i}.test.ts`);
          vi.stubEnv("NEAR_LIMIT_OUT", file(i));
          const reporter = new SlowTestsReporter();
          reporter.onInit({ config: { root: dir, testTimeout: 5000 } });
          const ms = [6999, 7000, 9000, 2500, 2501, 3200][i - 1];
          const limit = i <= 3 ? { timeout: 10_000 } : { timeout: 5000 };
          const task = { name: "case", type: "test", ...limit, result: { duration: ms } };
          reporter.onFinished([{ filepath, tasks: [task] }]);
        }
        execFileSync(process.execPath, [resolve(ROOT, "scripts/nightly-reports.mjs")], {
          cwd: dir,
          env: { ...process.env, GITHUB_STEP_SUMMARY: summary },
        });
        expect(JSON.parse(readFileSync(join(dir, "test-durations.json"), "utf8"))).toEqual(durations);
        const report = readFileSync(summary, "utf8");
        expect(report).toContain("ubuntu-latest / Node 18: 82 files, 4/4 shards");
        expect(report).toContain("ubuntu-latest / Node 20: 90 files, 4/4 shards");
        expect(report).toContain("ubuntu-latest / Node 22: 98 files, 4/4 shards");
        expect(report).toContain("windows-latest / Node 22: 153 files, 6/6 shards");
        expect(report).not.toContain("partial");
        expect(report).toContain("test-durations: 4/4 shards");
        expect(report).toContain("near-limit: 6/6 shards");
        expect(report).toContain("70 % or more of their own limit: 2");
        expect(report).toContain("90 % of 10 s: `test/3.test.ts > case`\n- 70 % of 10 s: `test/2.test.ts > case`");
        expect(report).toContain("over 2.5 s: 2. `test/6.test.ts > case` (3.2 s); `test/5.test.ts > case` (2.5 s)");
      } finally {
        vi.unstubAllEnvs();
      }
    });
  }, 5_000);

  // RM9.841: a total that is short or does not match is said out loud, not left for a reader to compare.
  it("warns when the file totals are incomplete, differ by platform or miss a timing", async () => {
    await withTmpDir((dir) => {
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
      const parts = join(dir, "nightly-parts");
      mkdirSync(parts);
      const count = (os: string, node: number, shard: number, files: number) =>
        writeFileSync(join(parts, `test-files-${os}-${node}-${shard}.json`), String(files));
      // 12 files everywhere: 3 a shard of 4, 2 a shard of 6.
      for (const { os, node, total, shard } of expected) count(os, node, shard, 12 / total);
      const timings = (i: number, files: number) =>
        writeFileSync(
          join(parts, `test-durations-${i}.json`),
          JSON.stringify(Object.fromEntries(Array.from({ length: files }, (_, k) => [`test/${i}-${k}.test.ts`, 1]))),
        );
      for (const i of ubuntu) timings(i, 3);
      // What the workflow's own command prints on the run's page.
      const printed = () =>
        execFileSync(process.execPath, [resolve(ROOT, "scripts/nightly-reports.mjs")], {
          cwd: dir,
          env: { ...process.env, GITHUB_STEP_SUMMARY: join(dir, "summary.md") },
          encoding: "utf8",
          stdio: ["ignore", "pipe", "ignore"],
        });
      try {
        const clean = mergeReports(parts);
        expect(clean.alerts).toEqual([]);
        expect(clean.summary).not.toContain("Check the file totals");
        expect(printed()).toBe("");

        timings(4, 2);
        expect(mergeReports(parts).alerts).toEqual(["Ubuntu Node 22 ran 12 files but test-durations.json has 11"]);
        timings(4, 3);

        count("windows-latest", 22, 6, 1);
        const differ =
          "File totals differ: ubuntu-latest / Node 18 12, ubuntu-latest / Node 20 12, ubuntu-latest / Node 22 12, windows-latest / Node 22 11";
        const odd = mergeReports(parts);
        expect(odd.alerts).toEqual([differ]);
        expect(odd.summary).toContain(`**Check the file totals:**\n\n- ${differ}\n`);
        expect(printed()).toBe(`::warning title=Nightly test files::${differ}\n`);

        // A short platform is named as short, and its partial sum is compared with no other.
        rmSync(join(parts, "test-files-windows-latest-22-6.json"));
        expect(mergeReports(parts).alerts).toEqual([
          "windows-latest / Node 22: the file total is incomplete, 5/6 shards (partial, missing shards: 6)",
        ]);
      } finally {
        warn.mockRestore();
      }
    });
  }, 10_000);

  it("names each missing part, keeps the other report and withholds a partial or duplicate map", async () => {
    await withTmpDir((dir) => {
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
      try {
        const duration = (i: number, path = i) =>
          writeFileSync(join(dir, `test-durations-${i}.json`), JSON.stringify({ [`test/${path}.test.ts`]: i }));
        for (const i of ubuntu) if (i !== 2 && i !== 4) duration(i);
        for (const i of windows) {
          if (i !== 4) writeFileSync(join(dir, `near-limit-${i}.json`), JSON.stringify({ near: [], byDefault: [] }));
        }
        writeFileSync(join(dir, "test-files-ubuntu-latest-18-1.json"), "123");
        writeFileSync(join(dir, "test-files-ubuntu-latest-18-2.json"), "-1");
        writeFileSync(join(dir, "test-files-ubuntu-latest-18-4.json"), "122");
        const partial = mergeReports(dir);
        expect(partial.summary).toContain(
          "ubuntu-latest / Node 18: 245 files, 2/4 shards (partial, missing shards: 2, 3)",
        );
        expect(partial.summary).toContain(
          "windows-latest / Node 22: 0 files, 0/6 shards (partial, missing shards: 1, 2, 3, 4, 5, 6)",
        );
        expect(partial.summary).toContain("test-durations: 2/4 shards (partial, missing shards: 2, 4)");
        expect(partial.summary).toContain("near-limit: 5/6 shards (partial, missing shards: 4)");
        expect(partial.table).toBeUndefined();
        duration(2);
        duration(4, 1);
        expect(mergeReports(dir).table).toBeUndefined();
        duration(4);
        expect(Object.keys(mergeReports(dir).table)).toHaveLength(ubuntu.length);
        const fourth = join(dir, "near-limit-4.json");
        writeFileSync(fourth, JSON.stringify({ near: [null], byDefault: [] }));
        const malformed = mergeReports(dir);
        expect(malformed.summary).toContain("near-limit: 5/6 shards (partial, missing shards: 4)");
        expect(malformed.table).toBeDefined();
        const row = { file: "a.test.ts", test: "例".repeat(60_000), ms: 4000, limit: 5000 };
        writeFileSync(fourth, JSON.stringify({ near: Array(6).fill(row), byDefault: [] }));
        const large = mergeReports(dir).summary;
        expect(Buffer.byteLength(large)).toBeLessThanOrEqual(1024 * 1024);
        expect(large).toContain("Windows totals: 6 near limit");
        expect(large).not.toContain("\uFFFD");
      } finally {
        warn.mockRestore();
      }
    });
  });
});

describe("test/durations-reporter.ts", () => {
  const file = (over: Partial<FileTiming>): FileTiming => ({
    filepath: join(ROOT, "test", "x.test.ts"),
    prepareDuration: 300,
    environmentLoad: 20,
    setupDuration: 80,
    collectDuration: 4_000,
    result: { duration: 1_550 },
    ...over,
  });

  it("counts prepare, environment, setup, collect and the run, in seconds to 0.1", () => {
    expect(fileSeconds(file({}))).toBe(6);
    expect(fileSeconds(file({ collectDuration: 4_040 }))).toBe(6);
    expect(fileSeconds(file({ collectDuration: 4_140 }))).toBe(6.1);
    // Collect alone is a file's cost when it has no tests to run.
    expect(
      fileSeconds(
        file({ prepareDuration: undefined, environmentLoad: undefined, setupDuration: 0, result: undefined }),
      ),
    ).toBe(4);
    // A field that is missing, negative or not finite counts 0.
    expect(fileSeconds(file({ prepareDuration: -5, environmentLoad: Number.NaN, result: {} }))).toBe(4.1);
  });

  it("gives no row to a file that never finished collecting, or one vitest did not run", () => {
    expect(fileSeconds(file({ collectDuration: undefined }))).toBeUndefined();
    expect(fileSeconds(file({ collectDuration: Number.POSITIVE_INFINITY }))).toBeUndefined();
    expect(fileSeconds(file({ local: true }))).toBeUndefined();
  });

  it("keys rows by the repo-relative path with `/`, sorted, the table's format", () => {
    const files = [
      file({ filepath: join(ROOT, "test", "b.test.ts") }),
      file({ filepath: join(ROOT, "packages", "mcp", "test", "a.test.ts"), collectDuration: 1_050 }),
      file({ filepath: join(ROOT, "test", "broken.test.ts"), collectDuration: undefined }),
    ];
    const table = durationsOf(files, ROOT);
    expect(Object.keys(table)).toEqual(["packages/mcp/test/a.test.ts", "test/b.test.ts"]);
    expect(table).toEqual({ "packages/mcp/test/a.test.ts": 3, "test/b.test.ts": 6 });
  });

  it("says what Node 22 takes for a file whose test timed out on an older Node, and nothing otherwise (TR59)", () => {
    const timedOut = (name: string, ms: number, duration = ms, what = "Test") => ({
      name,
      result: { duration, errors: [{ message: `${what} timed out in ${ms}ms.\nIf this is a long-running test, …` }] },
    });
    const at = (path: string, ...tasks: object[]) => ({ name: path, filepath: join(ROOT, path), tasks }) as never;
    const files = [
      at("test/a.test.ts", { name: "a group", tasks: [timedOut("slow there", 30_000), { name: "fine" }] }),
      at("test/b.test.ts", timedOut("returned late", 5_000, 61_000)),
      at("test/c.test.ts", timedOut("always long", 30_000)),
      at("test/d.test.ts", timedOut("new", 5_000, 5_000, "Hook")),
      at("test/e.test.ts", { name: "wrong", result: { errors: [{ message: "expected 1 to be 2" }] } }),
    ];
    const recorded = { "test/a.test.ts": 3, "test/b.test.ts": 3, "test/c.test.ts": 20, "test/e.test.ts": 1 };
    const lines = oldNodeTimeouts(files, ROOT, recorded, "v18.20.8");
    expect(lines).toHaveLength(4);
    expect(lines[0]).toBe(
      "test/a.test.ts > a group > slow there: over 30.0 s on Node 18. Node 22 is recorded at 3 s for the whole file. " +
        "At least 10 times slower: likely code that Node 18 runs slowly, not a flaky runner.",
    );
    expect(lines[1]).toContain(
      "over 61.0 s on Node 18. Node 22 is recorded at 3 s for the whole file. At least 20 times",
    );
    expect(lines[2]).toContain("a busy runner can explain it");
    expect(lines[3]).toContain("No Node 22 time is recorded for this file");
    expect(oldNodeTimeouts(files, ROOT, recorded, "v20.19.0")).toHaveLength(4);
    expect(oldNodeTimeouts(files, ROOT, recorded, "v22.12.0")).toEqual([]);
    expect(30 / 20).toBeLessThan(OLD_NODE_FACTOR);
    // Both old legs run the reporter.
    const yml = readFileSync(resolve(ROOT, ".github/workflows/ci.yml"), "utf8").replaceAll("\r\n", "\n");
    for (const id of ["node-18-tests", "node-20-tests"]) {
      const job = yml.split(`\n  ${id}:\n`)[1]!.split(/\n {2}[\w-]+:\n/)[0];
      expect(job, id).toContain("--reporter=github-actions --reporter=./test/durations-reporter.ts\n");
    }
  });

  it("writes the map to TEST_DURATIONS_OUT, relative to the run's root", () => {
    const dir = mkdtempSync(join(tmpdir(), "durations-reporter-"));
    const before = process.env.TEST_DURATIONS_OUT;
    try {
      process.env.TEST_DURATIONS_OUT = join(dir, "out.json");
      const r = new DurationsReporter();
      r.onInit({ config: { root: ROOT } } as never);
      r.onFinished([file({ filepath: join(ROOT, "test", "y.test.ts") })] as never);
      expect(JSON.parse(readFileSync(join(dir, "out.json"), "utf8"))).toEqual({ "test/y.test.ts": 6 });
    } finally {
      if (before === undefined) delete process.env.TEST_DURATIONS_OUT;
      else process.env.TEST_DURATIONS_OUT = before;
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

// Keep simulated shards out of the real runner's startup log.
function captureShardLogs() {
  const log = vi.spyOn(console, "log").mockImplementation(() => {});
  return () => {
    log.mockRestore();
    vi.mocked(readFileSync).mockReset();
  };
}

describe("DurationSequencer.shard()", () => {
  beforeEach(captureShardLogs);

  it("gives every collected file to exactly one shard index, N=3, 4, 5, 6 and 7", async () => {
    const files = SUITE.map((p) => ({ moduleId: resolve(ROOT, p) }));
    for (const count of [3, 4, 5, 6, 7]) {
      const seen: string[] = [];
      for (let index = 1; index <= count; index++) {
        const sequencer = new DurationSequencer({ config: { root: ROOT, shard: { index, count } } } as never);
        const mine = await sequencer.shard(files as never);
        seen.push(...mine.map((f) => f.moduleId));
      }
      expect(seen.length, `N=${count}`).toBe(files.length);
      expect(new Set(seen).size, `N=${count}`).toBe(files.length);
    }
  });
});

describe("startOrder and DurationSequencer.sort()", () => {
  beforeEach(captureShardLogs);

  it("starts the longest recorded file first, a file the table lacks at its median, ties by path", () => {
    const table: Durations = { "a.test.ts": 1, "b.test.ts": 9, "c.test.ts": 3, "d.test.ts": 3, "e.test.ts": 5 };
    // Median 3: the unrecorded `z` ties with c and d and sorts after them by path.
    expect(
      startOrder(["z.test.ts", "d.test.ts", "a.test.ts", "c.test.ts", "e.test.ts", "b.test.ts", "a.test.ts"], table),
    ).toEqual(["b.test.ts", "e.test.ts", "c.test.ts", "d.test.ts", "z.test.ts", "a.test.ts"]);
  });

  const checkShards = async (table: Durations, platform?: NodeJS.Platform, node?: string) => {
    const files = SUITE.map((p) => ({ moduleId: resolve(ROOT, p) }));
    const shards = assignShards(SUITE, table, 7);
    const seen: string[] = [];
    for (let index = 1; index <= 7; index++) {
      const ctx = { config: { root: ROOT, shard: { index, count: 7 } } };
      const sequencer = new DurationSequencer(ctx as never, platform, node);
      const mine = await sequencer.shard(files as never);
      const sorted = await sequencer.sort(mine);
      const got = sorted.map((f) => f.moduleId.slice(ROOT.length + 1).replaceAll("\\", "/"));
      expect(got, `index ${index}`).toEqual(startOrder(shards[index - 1]!, table));
      seen.push(...got);
    }
    expect(seen.sort()).toEqual([...SUITE].sort());
  };

  it("shard() then sort(), as vitest calls them: each index runs its own files, in startOrder", async () => {
    const suffix = process.platform === "win32" ? ".windows" : process.versions.node.startsWith("18.") ? ".node18" : "";
    await checkShards(readDurations(resolve(ROOT, `test/.ci.durations${suffix}.json`)));
  });

  it.each([
    ["win32", "22.12.0", ".windows"],
    ["win32", "18.20.8", ".windows"],
    ["linux", "18.20.8", ".node18"],
    ["linux", "20.18.0", ""],
    ["linux", "22.18.0", ""],
  ] as const)(
    "%s Node %s uses the same table on all seven shards and runs each file once",
    async (platform, node, suffix) => {
      const table = JSON.parse(readFileSync(resolve(ROOT, `test/.ci.durations${suffix}.json`), "utf8"));
      await checkShards(table, platform, node);
      const rows = Object.keys(table).length;
      expect(vi.mocked(console.log).mock.calls).toEqual(
        Array.from({ length: 7 }, (_, i) => [`Shard ${i + 1}/7 uses .ci.durations${suffix}.json (${rows} rows)`]),
      );
    },
  );

  it("falls back to the default table only when a platform table is unavailable or unreadable", async () => {
    await withTmpDir((dir) => {
      const file = join(dir, "platform.json");
      const fallback = join(dir, "default.json");
      const base = { "test/a.test.ts": 42 };
      writeFileSync(fallback, JSON.stringify(base));
      expect(readDurations(file, fallback)).toEqual(base);
      for (const bad of ["{", "null", "[]", "42", '{"bad":-1}']) {
        writeFileSync(file, bad);
        expect(readDurations(file, fallback)).toEqual(base);
      }
      const partial = { "test/新.test.ts": 0 };
      writeFileSync(file, JSON.stringify(partial));
      expect(readDurations(file, fallback)).toEqual(partial);
      writeFileSync(file, "{");
      writeFileSync(fallback, "{");
      expect(readDurations(file, fallback)).toEqual({});
    });
  });

  it("fails the shard on a busy timing file, including a busy fallback", () => {
    const ctx = { config: { root: ROOT, shard: { index: 1, count: 7 } } };
    const construct = () => new DurationSequencer(ctx as never, "win32", "22.0.0");
    const busy = Object.assign(new Error("timing file is busy"), { code: "EBUSY" });
    const fail = () => {
      throw busy;
    };
    vi.mocked(readFileSync).mockImplementationOnce(fail);
    expect(construct).toThrow(busy);
    vi.mocked(readFileSync)
      .mockImplementationOnce(() => {
        throw Object.assign(new Error("missing"), { code: "ENOENT" });
      })
      .mockImplementationOnce(fail);
    expect(construct).toThrow(busy);
  });

  it("uses and reports the default table when the platform file is missing at construction", async () => {
    const ctx = { config: { root: ROOT, shard: { index: 1, count: 7 } } };
    const files = SUITE.map((p) => ({ moduleId: resolve(ROOT, p) }));
    vi.mocked(readFileSync).mockImplementationOnce(() => {
      throw Object.assign(new Error("missing"), { code: "ENOENT" });
    });
    const sequencer = new DurationSequencer(ctx as never, "win32", "22.0.0");
    const sorted = await sequencer.sort(await sequencer.shard(files as never));
    const expected = startOrder(assignShards(SUITE, TABLE, 7)[0]!, TABLE);
    expect(sorted.map((f) => f.moduleId)).toEqual(expected.map((p) => resolve(ROOT, p)));
    expect(vi.mocked(console.log).mock.calls).toEqual([
      [`Shard 1/7 uses .ci.durations.json (${Object.keys(TABLE).length} rows)`],
    ]);
  });

  it("without --shard leaves the order to vitest's default", async () => {
    const files = ["test/b.test.ts", "test/a.test.ts"].map((p) => ({
      moduleId: resolve(ROOT, p),
      project: { name: "" },
    }));
    // No cached results or stats: vitest's default keeps the input order.
    const cache = { getFileTestResults: () => undefined, getFileStats: () => undefined };
    const sequencer = new DurationSequencer({ config: { root: ROOT }, cache } as never);
    expect(await sequencer.shard(files as never)).toEqual(files);
    const got = await sequencer.sort(files as never);
    expect(got.map((f) => f.moduleId)).toEqual(files.map((f) => f.moduleId));
    expect(console.log).not.toHaveBeenCalled();
  });
});
