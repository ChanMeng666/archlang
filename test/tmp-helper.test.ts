/**
 * `test/helpers/tmp.ts` hands out temp directories in their long, canonical form, and `importSource`
 * loads a module from any of them under Vite. A runner's `os.tmpdir()` can be an 8.3 short path
 * (`C:\Users\RUNNER~1\…`); `pathToFileURL` encodes its `~` as `%7E`, a space as `%20` and a
 * non-ASCII letter as `%C3%A9`, and vite-node strips `file:` without decoding them, so Vite failed
 * with "Failed to load url C:/Users/RUNNER%7E1/…/module.mjs" (every Windows shard after #1045).
 */

import { spawnSync } from "node:child_process";
import { mkdirSync, realpathSync, rmSync } from "node:fs";
import { join, sep } from "node:path";
import { describe, expect, it } from "vitest";
import { importSource, mkTmp } from "./helpers/tmp.js";

/**
 * The 8.3 short form of an existing Windows path, from cmd's `%~s` modifier (the long path when the
 * volume makes none), or why not when `cmd.exe` did not run or failed.
 */
function shortPathOf(path: string): { short: string } | { failed: string } {
  const r = spawnSync("cmd.exe", ["/d", "/c", `for %I in ("${path}") do @echo %~sI`], {
    encoding: "utf8",
    windowsVerbatimArguments: true,
  });
  if (r.status === 0) return { short: r.stdout.trim() };
  return { failed: `cmd.exe exited ${r.status} (${r.error?.message ?? r.stderr.trim()})` };
}

/** A visible skip locally, a failure under `CI`: the case must not go green having asserted nothing. */
function skipOrFail(ctx: { skip: () => void }, why: string): void {
  if (process.env.CI) expect.fail(why);
  console.warn(`SKIPPED: ${why}`);
  ctx.skip();
}

describe("test/helpers/tmp.ts", () => {
  it("mkTmp returns the directory's canonical path (realpathSync.native of itself)", () => {
    const dir = mkTmp("arch-tmp-helper-");
    try {
      expect(realpathSync.native(dir)).toBe(dir);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("importSource loads a module from a directory whose name has a space and a non-ASCII letter", async () => {
    const prefix = "arch tmp é-";
    const mod = await importSource<{ default: string }>("export default import.meta.url;\n", prefix);
    // The module really ran from such a directory (its URL percent-encodes both characters).
    expect(decodeURIComponent(mod.default)).toContain(`/${prefix}`);
  });

  it.runIf(process.platform === "win32")(
    "under an 8.3 short TEMP, mkTmp expands it and importSource still loads a module",
    async (ctx) => {
      const base = mkTmp("arch-tmp-helper-");
      const long = join(base, "a-directory-name-longer-than-eight-characters");
      mkdirSync(long);
      const got = shortPathOf(long);
      const saved = { TEMP: process.env.TEMP, TMP: process.env.TMP };
      try {
        if ("failed" in got) return skipOrFail(ctx, `no 8.3 short path for ${long}: ${got.failed}`);
        const short = got.short;
        // The volume generates no 8.3 names; a CI runner's does (its `os.tmpdir()` is one).
        if (short === long) return skipOrFail(ctx, `the volume of ${long} generates no 8.3 short names`);
        expect(short).toContain("~");
        process.env.TEMP = short;
        process.env.TMP = short;
        const dir = mkTmp("arch-tmp-helper-");
        // Its long parent proves the short segment was expanded; a `~` check would add nothing and
        // would fail on a real long name that contains `~`.
        expect(dir.startsWith(long + sep)).toBe(true);
        rmSync(dir, { recursive: true, force: true });
        const mod = await importSource<{ default: number }>("export default 7;\n");
        expect(mod.default).toBe(7);
      } finally {
        for (const [k, v] of Object.entries(saved)) {
          if (v === undefined) delete process.env[k];
          else process.env[k] = v;
        }
        rmSync(base, { recursive: true, force: true });
      }
    },
  );
});
