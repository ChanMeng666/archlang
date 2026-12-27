/**
 * The package's `e2e` script passes its arguments to both vitest passes (card RM8.8b item 6). npm
 * appends a script's arguments to the script's LAST command, so a script `A && B` filters B only:
 * `npm -w packages/archlang-3d run e2e -- e2e/glb.e2e.ts` ran every e2e file in A. The script is
 * one command, `tsx scripts/e2e.ts`, and the runner gives each pass the filters that select its files.
 */
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { e2eFiles, e2ePasses, FRAME_BUDGET, PASSES } from "../scripts/e2e.js";

const PKG = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const script = (JSON.parse(readFileSync(resolve(PKG, "package.json"), "utf8")) as { scripts: Record<string, string> })
  .scripts.e2e as string;
const FILES = e2eFiles(PKG);

describe("the e2e script (card RM8.8b item 6)", () => {
  it("is one command, so npm's appended arguments reach the runner and not only a last pass", () => {
    expect(script.split(/&&|\|\||;/).length).toBe(1);
    expect(script).toBe("tsx scripts/e2e.ts");
  });

  it("with no argument: every other file, then the frame budget alone", () => {
    expect(FILES).toContain(FRAME_BUDGET);
    expect(e2ePasses([], FILES)).toEqual([
      ["run", "--config", "vitest.e2e.config.ts", "--exclude", FRAME_BUDGET],
      ["run", "--config", "vitest.e2e.config.ts", FRAME_BUDGET],
    ]);
  });

  it("a file filter reaches the first pass and skips the frame budget's", () => {
    expect(e2ePasses(["e2e/glb.e2e.ts"], FILES)).toEqual([
      ["run", "--config", "vitest.e2e.config.ts", "--exclude", FRAME_BUDGET, "e2e/glb.e2e.ts"],
    ]);
    // From the repository root, with Windows separators, and with an option.
    expect(e2ePasses(["--reporter=verbose", "packages\\archlang-3d\\e2e\\keyframes.e2e.ts"], FILES)).toEqual([
      [
        "run",
        "--config",
        "vitest.e2e.config.ts",
        "--exclude",
        FRAME_BUDGET,
        "--reporter=verbose",
        "e2e/keyframes.e2e.ts",
      ],
    ]);
  });

  it("passes a test name verbatim to both passes, even when it looks like a file filter", () => {
    const name = String.raw`exports\s+each storey`;
    expect(e2ePasses(["-t", name], FILES)).toEqual([
      ["run", "--config", "vitest.e2e.config.ts", "--exclude", FRAME_BUDGET, "-t", name],
      ["run", "--config", "vitest.e2e.config.ts", "-t", name, FRAME_BUDGET],
    ]);
    for (const flag of ["-t", "--testNamePattern", "--test-name-pattern"]) {
      expect(e2ePasses(["e2e/glb", flag, "frame-budget"], FILES)).toEqual([
        ["run", "--config", "vitest.e2e.config.ts", "--exclude", FRAME_BUDGET, flag, "frame-budget", "e2e/glb"],
      ]);
    }
  });

  it("matches partial paths from the repository root and sends package paths to vitest", () => {
    expect(e2ePasses(["-t", "exports", "./packages/archlang-3d/e2e/glb"], FILES)).toEqual([
      ["run", "--config", "vitest.e2e.config.ts", "--exclude", FRAME_BUDGET, "-t", "exports", "e2e/glb"],
    ]);
    expect(e2ePasses(["packages\\archlang-3d\\e2e\\frame-bud", "--testNamePattern=glb"], FILES)).toEqual([
      ["run", "--config", "vitest.e2e.config.ts", "--testNamePattern=glb", FRAME_BUDGET],
    ]);
    expect(e2ePasses(["packages/archlang-3d/e2e/"], FILES)).toEqual([
      ["run", "--config", "vitest.e2e.config.ts", "--exclude", FRAME_BUDGET, "e2e/"],
      ["run", "--config", "vitest.e2e.config.ts", FRAME_BUDGET],
    ]);
    expect(e2ePasses(["--pass=suite", "packages/archlang-3d/e2e/frame-bud", "-t", "glb"], FILES)).toEqual([]);
    expect(e2ePasses(["packages/elsewhere/e2e/glb"], FILES)).toEqual([]);
    expect(e2ePasses(["--testNamePattern=-roof", "--pass=suite", "packages/archlang-3d/e2e/glb"], FILES)).toEqual([
      ["run", "--config", "vitest.e2e.config.ts", "--exclude", FRAME_BUDGET, "--testNamePattern=-roof", "e2e/glb"],
    ]);
  });

  it("rejects a missing test name before vitest can take a file filter for the name", () => {
    expect(() => e2ePasses(["glb", "-t"], FILES)).toThrow("-t needs a test name pattern");
    expect(() => e2ePasses(["-t=", "glb"], FILES)).toThrow("-t needs a test name pattern");
    expect(() => e2ePasses(["--testNamePattern", "--pass=suite"], FILES)).toThrow("needs a test name pattern");
  });

  it("the frame budget's filter runs its pass alone; a filter selecting both runs both", () => {
    expect(e2ePasses(["frame-budget"], FILES)).toEqual([["run", "--config", "vitest.e2e.config.ts", FRAME_BUDGET]]);
    expect(e2ePasses(["e2e/"], FILES)).toEqual([
      ["run", "--config", "vitest.e2e.config.ts", "--exclude", FRAME_BUDGET, "e2e/"],
      ["run", "--config", "vitest.e2e.config.ts", FRAME_BUDGET],
    ]);
  });

  it("a filter that selects nothing runs nothing", () => {
    expect(e2ePasses(["no-such-file"], FILES)).toEqual([]);
  });

  it("--pass= picks a pass by name and never reaches vitest; the passes together are the bare run", () => {
    const [suite, budget] = e2ePasses([], FILES);
    expect(PASSES).toEqual(["suite", "frame-budget"]);
    expect(e2ePasses(["--pass=suite"], FILES)).toEqual([suite]);
    expect(e2ePasses(["--pass=frame-budget"], FILES)).toEqual([budget]);
    expect(e2ePasses(["--pass=frame-budget", "--pass=suite"], FILES)).toEqual([suite, budget]);
    expect(PASSES.flatMap((p) => e2ePasses([`--pass=${p}`], FILES))).toEqual(e2ePasses([], FILES));
    // With a filter and an option, the option still reaches the pass and the --pass does not.
    expect(e2ePasses(["--pass=suite", "--reporter=verbose", "e2e/glb.e2e.ts"], FILES)).toEqual([
      ["run", "--config", "vitest.e2e.config.ts", "--exclude", FRAME_BUDGET, "--reporter=verbose", "e2e/glb.e2e.ts"],
    ]);
    expect(e2ePasses(["--pass=suite", "frame-budget"], FILES)).toEqual([]);
    expect(e2ePasses(["--pass=nope"], FILES)).toEqual([]);
  });

  it("CI runs one check-3d job per pass, through the runner", () => {
    const ci = readFileSync(resolve(PKG, "../../.github/workflows/ci.yml"), "utf8");
    expect(ci).toContain(`        pass: [${PASSES.join(", ")}]`);
    expect(ci).toContain(["run: npm -w packages/archlang-3d run e2e -- --pass=$", "{{ matrix.pass }}"].join(""));
  });
});
