/**
 * The coverage run's relaxed limits (card RM9.591): every written limit is multiplied, once, in every form the
 * suite writes one in; a test over the relaxed limit still fails; and no other command loads the relaxed config.
 */
import { execFileSync, spawnSync } from "node:child_process";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";
import { COVERAGE_TIMEOUT_FACTOR, scaleHook, scaleTestApi } from "./setup/coverage-timeouts.js";
import { withTmpDir } from "./helpers/tmp.js";

const ROOT = resolve(__dirname, "..");
const read = (f: string) => readFileSync(join(ROOT, f), "utf8");

describe("scaleTestApi", () => {
  /** A stand-in for `it` that records its calls, with the members Vitest's has. */
  const recorder = () => {
    const calls: unknown[][] = [];
    const api = (...args: unknown[]): void => void calls.push(args);
    api.only = api;
    api.skipIf = (_: unknown) => api;
    api.each =
      (...table: unknown[]) =>
      (...args: unknown[]) => {
        calls.push(["table", ...table]);
        // Vitest's `.each` registers through the function itself: that call must not be multiplied again.
        api(...args);
      };
    return { calls, api };
  };
  const body = () => {};

  it("multiplies the limit wherever it is written, and nothing else", () => {
    const { calls, api } = recorder();
    const t = scaleTestApi(api, 4);
    t("a", body, 100);
    t("b", { timeout: 100, retry: 2 }, body);
    t("c", body, { timeout: 100 });
    t("d", body);
    t("e", { retry: 2 }, body);
    t.only("f", body, 100);
    t.skipIf(false)("g", body, 100);
    expect(calls).toEqual([
      ["a", body, 400],
      ["b", { timeout: 400, retry: 2 }, body],
      ["c", body, { timeout: 400 }],
      ["d", body],
      ["e", { retry: 2 }, body],
      ["f", body, 400],
      ["g", body, 400],
    ]);
  });

  it("leaves an `.each` table alone and multiplies its limit once", () => {
    const { calls, api } = recorder();
    scaleTestApi(api, 4).each([1, 2], 7, { timeout: 9 })("a", body, 100);
    expect(calls).toEqual([
      ["table", [1, 2], 7, { timeout: 9 }],
      ["a", body, 400],
    ]);
  });

  it("multiplies a hook's limit, and leaves its default to the config", () => {
    const calls: unknown[][] = [];
    const hook = scaleHook((...args: unknown[]) => void calls.push(args), 4);
    hook(body, 100);
    hook(body);
    expect(calls).toEqual([
      [body, 400],
      [body, undefined],
    ]);
  });
});

describe("the coverage config", () => {
  it("runs a test past its written limit, fails one past the relaxed limit, and hands back the real timer", async () => {
    await withTmpDir((dir) => {
      const cfg = join(ROOT, "vitest.coverage.config.ts").replaceAll("\\", "/");
      writeFileSync(
        join(dir, "vitest.config.ts"),
        `import cov from ${JSON.stringify(cfg)};\n` +
          `export default { ...cov, root: ${JSON.stringify(ROOT)}, test: { ...cov.test, dir: ${JSON.stringify(dir)}, include: ["**/*.test.ts"], globalSetup: [] } };\n`,
      );
      // Limits of 1 s, so a loaded machine cannot fail the ones that pass.
      writeFileSync(
        join(dir, "a.test.ts"),
        `import { beforeAll, describe, expect, it } from "vitest";
const busy = (ms) => { const t = performance.now(); while (performance.now() - t < ms); };
beforeAll(() => busy(1100), 1000);
it("number", () => busy(1100), 1000);
it("options", { timeout: 1000 }, () => busy(1100));
it.each([[1, 2]])("each %i", (a, b) => { busy(1100); expect(b).toBe(a + 1); }, 1000);
describe("suite", { timeout: 1000 }, () => { it("inherits", () => busy(1100)); });
it("the timer is Node's own", () => expect(String(setTimeout)).toContain("new Timeout"));
it("over", () => busy(500), 100);
`,
      );
      const r = spawnSync(
        process.execPath,
        [
          join(ROOT, "node_modules/vitest/vitest.mjs"),
          "run",
          "--config",
          join(dir, "vitest.config.ts"),
          "--reporter=json",
          `--outputFile=${join(dir, "out.json")}`,
          "--reporter=default",
        ],
        { cwd: ROOT, encoding: "utf8" },
      );
      const json = JSON.parse(readFileSync(join(dir, "out.json"), "utf8"));
      const tests = json.testResults[0].assertionResults as {
        title: string;
        status: string;
      }[];
      expect(tests.map((t) => [t.title, t.status])).toEqual([
        ["number", "passed"],
        ["options", "passed"],
        ["each 1", "passed"],
        ["inherits", "passed"],
        ["the timer is Node's own", "passed"],
        ["over", "failed"],
      ]);
      expect(`${r.stdout}${r.stderr}`).toContain(`timed out in ${100 * COVERAGE_TIMEOUT_FACTOR}ms`);
    });
  }, 60_000);

  it("the worker's preload multiplies a wait of exactly 60 s, which is still the one Vitest's messages use", () => {
    const stub = "globalThis.setTimeout = (_, ms) => ms";
    const worker = `${pathToFileURL(join(ROOT, "test/setup/coverage-worker.mjs")).href}?factor=4`;
    const out = execFileSync(
      process.execPath,
      [
        "--input-type=module",
        "-e",
        `${stub}; await import(${JSON.stringify(worker)}); console.log(JSON.stringify([60000, 59999, 60001, 0].map((ms) => setTimeout(null, ms))))`,
      ],
      { encoding: "utf8" },
    );
    expect(JSON.parse(out)).toEqual([240_000, 59_999, 60_001, 0]);
    // A Vitest that waits another time, or offers a setting, makes the preload dead: this says so.
    const chunks = join(ROOT, "node_modules/vitest/dist/chunks");
    const waits = readdirSync(chunks).filter((f) =>
      readFileSync(join(chunks, f), "utf8").includes("DEFAULT_TIMEOUT = 6e4"),
    );
    expect(waits.length).toBeGreaterThan(0);
  });

  it("is what `test:coverage` loads, and no other script or workflow", () => {
    const { scripts } = JSON.parse(read("package.json")) as { scripts: Record<string, string> };
    const named = Object.keys(scripts).filter((k) => scripts[k]!.includes("vitest.coverage.config"));
    expect(named).toEqual(["test:coverage"]);
    const flows = readdirSync(join(ROOT, ".github/workflows")).filter((f) =>
      /vitest\.coverage\.config|run test:coverage/.test(read(`.github/workflows/${f}`)),
    );
    expect(flows).toEqual(["nightly.yml"]);
    // PR CI's limits: the ordinary config sets none of its own.
    expect(read("vitest.config.ts")).not.toMatch(/^\s*(?:test|hook)Timeout\s*:/m);
  });
});
