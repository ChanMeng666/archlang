/**
 * The remodel reconciliation recipe (`tools/remodel/`, card RM9.217): the commands its README gives a reader
 * still pass on the plans in the repository, and the redirected report is JSON whose figures are the README's.
 */
import { execFile } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { build } from "esbuild";
import { afterAll, beforeAll, describe as suite, expect, it } from "vitest";

// One bundle of the CLI's source: the three scripts start it about 390 times, `check_status.py` some 370 of
// them, and `dist/` may not be built.
const dir = mkdtempSync(join(tmpdir(), "remodel-cli-"));
const cli = join(dir, "cli.mjs");
beforeAll(async () => {
  await build({
    entryPoints: ["src/cli.ts"],
    bundle: true,
    platform: "node",
    format: "esm",
    packages: "external",
    outfile: cli,
    logLevel: "silent",
  });
}, 30_000);
afterAll(() => rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));

const PYTHON = process.platform === "win32" ? "python" : "python3";
const run = promisify(execFile);
const python = (script: string, ...args: string[]) =>
  run(PYTHON, [`tools/remodel/${script}`, ...args], {
    env: { ...process.env, ARCHLANG_CLI: cli },
    maxBuffer: 1 << 26,
  });

/** Python is optional on a contributor's machine; CI has it, so a missing one fails there. */
const HAS_PYTHON = await run(PYTHON, ["--version"]).then(
  () => true,
  () => false,
);

suite.skipIf(!HAS_PYTHON && !process.env.CI)("tools/remodel", () => {
  it("reconcile.py writes ASCII JSON with the README's centreline totals", async () => {
    const { stdout } = await python("reconcile.py");
    expect([...stdout].every((c) => c.charCodeAt(0) < 128)).toBe(true);
    const storey = JSON.parse(stdout).report[""];
    expect(storey.before_centreline_mm).toEqual({ existing: 67600, new: 0, demolish: 0 });
    expect(storey.after_centreline_mm).toEqual({ existing: 57000, new: 4000, demolish: 10600 });
  }, 120_000);

  it("check.py accepts the reordered, two-storey and legacy deliveries and rejects the damaged ones", async () => {
    const { stdout } = await python("check.py");
    expect(stdout).toContain("Rejected five corruptions.");
  }, 120_000);

  // In four shares: all 76 in one test passed its limit on a slow Windows runner (card TR62). Together they are every
  // case, each once, which the test after them reads off the cases each share says it checked.
  const checked: string[] = [];
  it.each([1, 2, 3, 4])(
    "check_status.py derives every hand-written record, the design note's table included (RM9.606), part %i of 4",
    async (part) => {
      const { stdout } = await python("check_status.py", "--part", `${part}/4`);
      checked.push(...[...stdout.matchAll(/^case \d+: .+$/gm)].map((m) => m[0].trim()));
      expect(stdout).toContain("Derived 19 of 76 pairs of plans as written by hand.");
      expect(stdout.includes("Refused four tolerances and two broken answers.")).toBe(part === 1);
    },
    120_000,
  );

  it("the four shares of check_status.py are its 76 cases, each once", () => {
    const numbers = checked.map((line) => Number(line.slice("case ".length, line.indexOf(":"))));
    expect(numbers.sort((a, b) => a - b)).toEqual(Array.from({ length: 76 }, (_, i) => i + 1));
    expect(new Set(checked.map((line) => line.slice(line.indexOf(":")))).size).toBe(76);
  });

  it("check_status.py refuses a share that is not one", async () => {
    for (const args of [["--part"], ["--part", "0/4"], ["--part", "5/4"], ["--part", "1/99"], ["--case", "1/4"]])
      await expect(python("check_status.py", ...args), args.join(" ")).rejects.toThrow("usage: check_status.py");
  }, 30_000);
});
