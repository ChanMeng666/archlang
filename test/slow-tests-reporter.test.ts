/**
 * `check:quick` fails a branch's own test that is slow and takes vitest's default limit (RM9.591), or takes half or
 * more of a limit it was given (RM9.629): Windows runners
 * are several times slower, PR CI runs few Windows tests, and `main` went red on such a test twice in a day.
 */
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, readFileSync, realpathSync, symlinkSync, unlinkSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { beforeEach, describe, expect, it, vi } from "vitest";
// @ts-expect-error — the Vitest runner is an .mjs script with no type declarations.
import CoverageHooks from "../scripts/coverage-hooks.mjs";
import SlowTestsReporter, {
  defaultLimitReport,
  nearLimitReport,
  OWN_LIMIT_SHARE,
  SLOW_MS,
  slowTestsReport,
  // @ts-expect-error — a zero-dep .mjs script with no type declarations.
} from "../scripts/slow-tests-reporter.mjs";
import { withTmpDir } from "./helpers/tmp.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

// Neither a fixture reporter nor its child process may write to the enclosing Windows shard's part.
beforeEach(() => {
  vi.stubEnv("NEAR_LIMIT_OUT", "");
  return () => {
    vi.unstubAllEnvs();
  };
});

/** Run the real reporters and workers, isolated from this worker's Vitest configuration. */
function runChild(dir: string, ...flags: string[]) {
  const out = join(dir, "out.json");
  const count = join(dir, "files.json");
  const summary = join(dir, "summary.md");
  writeFileSync(summary, "before\n");
  writeFileSync(join(dir, "package.json"), `{ "type": "module" }\n`);
  writeFileSync(join(dir, "vitest.config.mjs"), "export default {};\n");
  for (const script of ["slow-tests-reporter.mjs", "coverage-hooks.mjs", "nightly-reports.mjs", "nightly-matrix.mjs"])
    copyFileSync(join(ROOT, "scripts", script), join(dir, script));
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(?:VITEST|TEST$|NODE_ENV$)/.test(k)));
  symlinkSync(join(ROOT, "node_modules"), join(dir, "node_modules"), "junction");
  try {
    const r = spawnSync(
      process.execPath,
      [
        join(ROOT, "node_modules/vitest/vitest.mjs"),
        "run",
        "--reporter=default",
        "--reporter=./nightly-reports.mjs",
        "--reporter=./slow-tests-reporter.mjs",
        ...flags,
      ],
      {
        cwd: dir,
        encoding: "utf8",
        timeout: 110_000,
        env: { ...env, TEST_FILES_OUT: count, SLOW_TESTS_OUT: out, NEAR_LIMIT_SUMMARY: summary },
      },
    );
    expect(r.status, r.stdout + r.stderr).toBe(0);
  } finally {
    // The link first: a recursive delete must not follow it.
    unlinkSync(join(dir, "node_modules"));
  }
  const rows = JSON.parse(readFileSync(out, "utf8")) as { file: string; test: string; ms: number; limit?: number }[];
  return { rows, said: readFileSync(summary, "utf8"), files: JSON.parse(readFileSync(count, "utf8")) };
}

describe("the slow tests vitest reports", () => {
  it("are those over the line with no limit of their own, read from vitest's tasks and not from the text", async () => {
    await withTmpDir((given) => {
      const dir = realpathSync.native(given);
      mkdirSync(join(dir, "test"));
      const put = (f: string, text: string) => writeFileSync(join(dir, f), text);
      const head =
        `import { describe, it, vi } from "vitest";\n` +
        `const slow = () => new Promise((done) => setTimeout(done, ${SLOW_MS + 200}));\n`;
      put(
        "test/a.test.ts",
        `${head}describe.concurrent("group", () => {
  it("no limit", slow);
  it("quick", () => {});
  it("the default written out", slow, 5000);
  it("a number", slow, 60_000);
  it("near its own", slow, 2200);
  it("past half of its own", () => new Promise((done) => setTimeout(done, 3300)), 6000);
  it("an option", { timeout: 60_000 }, slow);
  it("none at all", slow, 0);
  it.each([1])("row %i: { timeout: 60_000 } is only its name", slow);
  it.each([1])("row %i with a limit", slow, 60_000);
  it.skip("skipped", slow);
});
describe.concurrent("limited group", { timeout: 60_000 }, () => {
  describe("inner", () => {
    it("inherits", slow);
  });
});\n`,
      );
      put("test/b.test.ts", `${head}vi.setConfig({ testTimeout: 60_000 });\nit("the file's own", slow);\n`);
      const { rows, said, files } = runChild(dir);
      expect(files).toBe(2);
      expect(rows.map((r) => [r.file, r.test])).toEqual([
        ["test/a.test.ts", "group > no limit"],
        ["test/a.test.ts", "group > the default written out"],
        ["test/a.test.ts", "group > near its own"],
        ["test/a.test.ts", "group > past half of its own"],
        ["test/a.test.ts", "group > row 1: { timeout: 60_000 } is only its name"],
      ]);
      expect(rows.map((r) => r.limit)).toEqual([undefined, undefined, 2200, 6000, undefined]);
      // The nightly's section, after what the summary held: the one test near its limit, and the run stayed green.
      expect(said).toMatch(/^before\n.* limit: 1\n\n- \d+ % of 2\.2 s: `test\/a\.test\.ts > group > near its own`\n/);
      expect(said).toContain("On the default limit and over 2.5 s: 0\n");
      for (const r of rows) expect(r.ms).toBeGreaterThan(SLOW_MS);
    });
  }, 120_000);

  it("coverage times a body, beforeAll and afterEach without charging teardown to a quick body", async () => {
    await withTmpDir((given) => {
      const dir = realpathSync.native(given);
      mkdirSync(join(dir, "test"));
      writeFileSync(
        join(dir, "test/coverage.test.ts"),
        `import { afterEach, beforeAll, describe, it } from "vitest";
const slow = () => new Promise((done) => setTimeout(done, 3300));
beforeAll(slow, 6000);
it("slow body", slow, 6000);
describe("teardown", () => {
  afterEach(slow, 6000);
  it("quick body", () => {}, 6000);
});
`,
      );
      const { said, files } = runChild(dir, "--coverage", "--testTimeout=30000", "--reporter=blob");
      expect(files).toBe(1);
      expect(said).toContain("Tests and hooks at 50 % or more of their own limit: 3");
      expect(said).toContain("of 6 s: `test/coverage.test.ts > beforeAll`");
      expect(said).toContain("of 6 s: `test/coverage.test.ts > slow body`");
      expect(said).toContain("of 6 s: `test/coverage.test.ts > teardown > quick body > afterEach`");
      // Vitest includes the slow afterEach in result.duration. Without body timing this is a fourth row.
      expect(said).not.toContain("quick body`");
    });
  }, 120_000);

  it("a report that cannot be written says why and throws nothing: a green run stays green", async () => {
    await withTmpDir((dir) => {
      // A directory is no file to write to.
      vi.stubEnv("SLOW_TESTS_OUT", dir);
      vi.stubEnv("NEAR_LIMIT_SUMMARY", dir);
      const said = vi.spyOn(console, "error").mockImplementation(() => {});
      try {
        new SlowTestsReporter().onFinished([]);
        expect(said.mock.calls.map(([line]) => String(line))).toEqual([
          expect.stringMatching(/SLOW_TESTS_OUT was not written: E[A-Z]+/),
          expect.stringMatching(/NEAR_LIMIT_SUMMARY was not written: E[A-Z]+/),
          expect.stringMatching(/NEAR_LIMIT_SUMMARY was not written: E[A-Z]+/),
        ]);
      } finally {
        said.mockRestore();
        vi.unstubAllEnvs();
      }
    });
  });

  it("the nightly's line names the tests on the default limit past half of it, and is left out under another", async () => {
    await withTmpDir((dir) => {
      const summary = join(dir, "summary.md");
      vi.stubEnv("SLOW_TESTS_OUT", "");
      vi.stubEnv("NEAR_LIMIT_SUMMARY", summary);
      const task = (name: string, duration: number, timeout: number) => ({
        name,
        type: "test",
        timeout,
        result: { duration },
      });
      const tasks = [task("a", 2600, 5000), task("b", 3400, 5000), task("c", 2400, 5000), task("d", 9000, 60_000)];
      try {
        for (const testTimeout of [5000, 30_000]) {
          writeFileSync(summary, "");
          const reporter = new SlowTestsReporter();
          reporter.onInit({ config: { root: dir, testTimeout } });
          reporter.onFinished([{ filepath: join(dir, "x.test.ts"), tasks }] as never);
          const line = "On the default limit and over 2.5 s: 2. `x.test.ts > b` (3.4 s); `x.test.ts > a` (2.6 s)\n";
          expect(readFileSync(summary, "utf8").includes(line), String(testTimeout)).toBe(testTimeout === 5000);
        }
      } finally {
        vi.unstubAllEnvs();
      }
    });
    expect(defaultLimitReport([])).toBe("On the default limit and over 2.5 s: 0\n\n");
  });

  it("coverage uses half of each actual limit, including file and nested hooks, with no default-limit line", async () => {
    await withTmpDir((dir) => {
      const summary = join(dir, "summary.md");
      vi.stubEnv("SLOW_TESTS_OUT", "");
      vi.stubEnv("NEAR_LIMIT_SUMMARY", summary);
      try {
        const project = { config: { runner: undefined } };
        const reporter = new SlowTestsReporter();
        reporter.onInit({
          config: { root: dir, testTimeout: 30_000, coverage: { enabled: true } },
          projects: [project],
        });
        expect(project.config.runner).toMatch(/coverage-hooks\.mjs$/);
        const task = (name: string, duration: number, timeout: number) => ({
          name,
          type: "test",
          timeout,
          result: { duration },
        });
        const group = {
          type: "suite",
          name: "outer",
          meta: { nearHooks: [{ name: "afterAll", ms: 15_000, limit: 20_000 }] },
          tasks: [
            task("on the boundary", 15_000, 30_000),
            task("under", 14_999, 30_000),
            { ...task("under with slow setup", 29_000, 30_000), meta: { bodyMs: 10 } },
            task("own limit", 2000, 4000),
            task("unlimited", 60_000, 0),
          ],
        };
        const file = {
          filepath: join(dir, "a.test.ts"),
          meta: { nearHooks: [{ name: "beforeAll", ms: 5000, limit: 10_000 }] },
          tasks: [group],
        };
        reporter.onFinished([file] as never);
        const text = readFileSync(summary, "utf8");
        expect(text).toContain("Tests and hooks at 50 % or more of their own limit: 4");
        expect(text).toContain("75 % of 20 s: `a.test.ts > outer > afterAll`");
        expect(text).toContain("50 % of 10 s: `a.test.ts > beforeAll`");
        expect(text).toContain("50 % of 30 s: `a.test.ts > outer > on the boundary`");
        expect(text).toContain("50 % of 4 s: `a.test.ts > outer > own limit`");
        expect(text).not.toMatch(/under|unlimited|default limit/);
      } finally {
        vi.unstubAllEnvs();
      }
    });
  });

  it("times each hook independently and preserves its cleanup, metadata and errors", async () => {
    const runner = Object.create(CoverageHooks.prototype);
    const suite = { meta: {} };
    const task = { meta: {} };
    const cleanup = () => {};
    const key = Symbol("cleanup timeout");
    let tick = 0;
    const first = Object.assign(
      () => {
        runner._currentTaskTimeout = 2000;
        tick += 1000;
        runner._currentTaskTimeout = undefined; // Vitest clears the limit before a synchronous return
        return cleanup;
      },
      { [key]: 2000 },
    );
    const second = () => {
      tick += 5000; // unlimited, so no write
    };
    const each = async (_ctx: { task: typeof task }) => {
      runner._currentTaskTimeout = 10_000;
      tick += 4999;
      throw new Error("hook failure");
    };
    const hooks = { beforeAll: [first, second], afterEach: [each] };
    runner.timeHooks(suite, hooks, () => tick);
    expect(await hooks.beforeAll[0]!()).toBe(cleanup);
    expect(Reflect.get(hooks.beforeAll[0]!, key)).toBe(2000);
    await hooks.beforeAll[1]!();
    expect(suite.meta).toEqual({ nearHooks: [{ name: "beforeAll #1", ms: 1000, limit: 2000 }] });
    await expect(hooks.afterEach[0]!({ task })).rejects.toThrow("hook failure");
    expect(task.meta).toEqual({});
  });

  it("shows how many rows would overflow the Actions step summary, in UTF-8 bytes", () => {
    const row = { file: "a.test.ts", test: "名".repeat(60_000), ms: 5000, limit: 10_000 };
    const text = nearLimitReport(Array(10).fill(row), true);
    expect(Buffer.byteLength(text)).toBeLessThan(1024 * 1024);
    expect(text).toContain("5 more beyond the step summary limit");
  });

  it("the nightly's list puts the nearest to its limit first", () => {
    const row = (file: string, ms: number, limit: number) => ({ file, test: "x", ms, limit });
    const text = nearLimitReport([row("a.test.ts", 45_000, 60_000), row("b.test.ts", 5363, 5000)]) as string;
    expect(text).toContain("limit: 2\n\n- 107 % of 5 s: `b.test.ts > x`\n- 75 % of 60 s: `a.test.ts > x`\n");
  });

  it("a test that takes half or more of the limit it was given is a row with that limit, on the line too (RM9.629)", async () => {
    await withTmpDir((dir) => {
      const out = join(dir, "out.json");
      vi.stubEnv("SLOW_TESTS_OUT", out);
      vi.stubEnv("NEAR_LIMIT_SUMMARY", "");
      const task = (name: string, duration: number, timeout: number) => ({
        name,
        type: "test",
        timeout,
        result: { duration },
      });
      const tasks = [
        // #2507's test: 18.9 s of 30 s on Linux, 36.2 s on the train's Windows leg.
        task("walled courts", 18_900, 30_000),
        task("on the line", 15_000, 30_000),
        task("under it", 14_999, 30_000),
        task("quick, on a short limit", 600, 1000),
        task("no limit at all", 60_000, 0),
        task("an endless one", 60_000, Number.POSITIVE_INFINITY),
        task("the default", 2600, 5000),
      ];
      try {
        const reporter = new SlowTestsReporter();
        reporter.onInit({ config: { root: dir, testTimeout: 5000 } });
        reporter.onFinished([{ filepath: join(dir, "x.test.ts"), tasks }] as never);
      } finally {
        vi.unstubAllEnvs();
      }
      const rows = JSON.parse(readFileSync(out, "utf8")) as { test: string; limit?: number }[];
      expect(rows.map((r) => [r.test, r.limit])).toEqual([
        ["walled courts", 30_000],
        ["on the line", 30_000],
        ["quick, on a short limit", 1000],
        ["the default", undefined],
      ]);
    });
    // Windows took 1.8 times Linux's time at the 95th percentile, so a test under the line passes there up to
    // that ratio, not always: the 99th percentile was 2.37.
    expect(OWN_LIMIT_SHARE * 1.8).toBeLessThan(1);
  });

  it("says the share of its limit such a test used, and to shrink it before raising the limit (RM9.629)", () => {
    const near = { file: "test/w.test.ts", test: "x", ms: 18_900, limit: 30_000 };
    const text = slowTestsReport([near]) as string;
    expect(text).toContain("test/w.test.ts > x (18.9 s of its 30 s limit, 63 %)");
    expect(text.indexOf("make each do less")).toBeGreaterThan(0);
    expect(text.indexOf("make each do less")).toBeLessThan(text.indexOf("Raise a limit only"));
    expect(text).not.toContain("Give each its own limit");
    const both = slowTestsReport([{ file: "test/d.test.ts", test: "y", ms: 1700 }, near]) as string;
    for (const part of ["y (1.7 s)", "Give each its own limit", "63 %"]) expect(both).toContain(part);
  });

  it("names file, test and time, and the limit to write; nothing for no row", () => {
    const text = slowTestsReport([{ file: "test/a.test.ts", test: "group > x", ms: 2345.6 }]) as string;
    expect(text).toContain("test/a.test.ts > group > x (2.3 s)");
    expect(text).toContain("{ timeout: 60_000 }");
    expect(text).toContain("docs/testing.md");
    expect(slowTestsReport([])).toBeUndefined();
  });
});
