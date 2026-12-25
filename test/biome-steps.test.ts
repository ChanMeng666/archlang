/**
 * `check:quick`'s biome steps go on when biome is handed only paths it skips (backlog SR.8, RM0.11 (2)).
 *
 * A lockfile-only branch, or one that changed only a generated file `biome.jsonc` excludes, used to stop
 * the gate at "No files were processed in the specified paths", before tsc, drift and the tests. The steps
 * now pass `--no-errors-on-unmatched` (`scripts/biome-steps.mjs`). These cases run biome itself: the
 * flag lets those paths through and still fails a file with a real finding.
 */
import { spawnSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { withTmpDir } from "./helpers/tmp.js";
// @ts-expect-error — a zero-dep .mjs script with no type declarations.
import { BIOME_CHUNK_CHARS, biomeSteps } from "../scripts/biome-steps.mjs";

type Step = { name: string; cmd: string; args: string[] };
const ROOT = resolve(fileURLToPath(new URL("..", import.meta.url)));
const BIOME = join(ROOT, "node_modules", "@biomejs", "biome", "bin", "biome");

/** Runs one step's biome arguments (without `npx`) in `cwd`; the exit status. */
function run(step: Step, cwd: string): number | null {
  const [, ...args] = step.args; // drop "biome"; no shell here, so the Windows quotes come off
  return spawnSync(process.execPath, [BIOME, ...args.map((a) => a.replace(/^"|"$/g, ""))], { cwd, encoding: "utf8" })
    .status;
}

describe("check:quick's biome steps", () => {
  it("pass --no-errors-on-unmatched, and --write only under --fix", () => {
    const [plain] = biomeSteps(["a.ts"], { win32: false }) as Step[];
    expect(plain?.args).toEqual(["biome", "check", "--no-errors-on-unmatched", "a.ts"]);
    const [fix] = biomeSteps(["a.ts"], { fix: true, win32: false }) as Step[];
    expect(fix?.args).toEqual(["biome", "check", "--no-errors-on-unmatched", "--write", "a.ts"]);
    expect(biomeSteps([], { win32: false })).toEqual([]);
  });

  it("chunk under cmd.exe's line limit and quote a path with a space on Windows only", () => {
    const files = Array.from({ length: 400 }, (_, i) => `src/some/fairly/long/module-path-${i}.ts`);
    const steps = biomeSteps(files, { win32: false }) as Step[];
    expect(steps.length).toBeGreaterThan(1);
    expect(steps.flatMap((s) => s.args.slice(3))).toEqual(files);
    for (const s of steps) expect(s.args.slice(3).join(" ").length).toBeLessThan(BIOME_CHUNK_CHARS);
    expect((biomeSteps(["a b.ts"], { win32: true }) as Step[])[0]?.args.at(-1)).toBe('"a b.ts"');
    expect((biomeSteps(["a b.ts"], { win32: false }) as Step[])[0]?.args.at(-1)).toBe("a b.ts");
    expect((biomeSteps(["a%b%.ts", "a^b.ts", "a&b.ts"], { win32: true }) as Step[])[0]?.args.slice(3)).toEqual([
      '"a%b%.ts"',
      '"a^b.ts"',
      '"a&b.ts"',
    ]);
  });

  it("let a lockfile-only or excluded-file-only change through, here", { timeout: 60_000 }, () => {
    for (const only of [["package-lock.json"], ["src/context-size.ts"]]) {
      for (const step of biomeSteps(only) as Step[]) expect(run(step, ROOT), only.join()).toBe(0);
    }
  });

  it("still fail on a real finding beside a skipped path", async () => {
    await withTmpDir((dir) => {
      writeFileSync(join(dir, "biome.json"), "{}\n");
      writeFileSync(join(dir, "package-lock.json"), "{}\n");
      writeFileSync(join(dir, "bad.js"), "var  a=1;;\n");
      writeFileSync(join(dir, "good.js"), "export const a = 1;\n");
      const [skippedOnly] = biomeSteps(["package-lock.json"]) as Step[];
      expect(run(skippedOnly as Step, dir)).toBe(0);
      const [withGood] = biomeSteps(["good.js", "package-lock.json"]) as Step[];
      expect(run(withGood as Step, dir)).toBe(0);
      const [withBad] = biomeSteps(["bad.js", "package-lock.json"]) as Step[];
      expect(run(withBad as Step, dir)).not.toBe(0);
    }, "biome-steps-");
  });
});
