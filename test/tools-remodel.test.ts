/**
 * The remodel reconciliation recipe (`tools/remodel/`, card RM9.217): the two commands its README gives a reader
 * still pass on the plans in the repository, and the redirected report is JSON whose figures are the README's.
 */
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { describe as suite, expect, it } from "vitest";
import { ARCH_ARGV } from "./helpers/cli.js";

const [flag, loader, cli] = ARCH_ARGV as [string, string, string];
const PYTHON = process.platform === "win32" ? "python" : "python3";
const run = promisify(execFile);
const python = (script: string) =>
  run(PYTHON, [`tools/remodel/${script}`], {
    env: { ...process.env, ARCHLANG_CLI: cli, NODE_OPTIONS: `${flag} ${loader}` },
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
});
