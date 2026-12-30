/** The stair elevations script on both source packages. The pack suite also runs it on both builds. */
import { execFile } from "node:child_process";
import { copyFileSync } from "node:fs";
import { join } from "node:path";
import { promisify } from "node:util";
import { build } from "esbuild";
import { expect, it } from "vitest";
import { withTmpDir } from "./helpers/tmp.js";

it("keeps the four wall readings and refuses the crowded section (RM9.668)", async () => {
  await withTmpDir(async (dir) => {
    // A shard has neither dist/. Bundle the unchanged script and keep its relative fixture beside it.
    const outfile = join(dir, "check.mjs");
    await build({
      entryPoints: ["tools/stair-elevations/check.mjs"],
      alias: {
        "@chanmeng666/archlang": "./src/index.ts",
        "@chanmeng666/archlang-3d": "./packages/archlang-3d/src/index.ts",
      },
      bundle: true,
      external: ["@resvg/resvg-js"], // Optional native PNG encoder, unused here.
      format: "esm",
      platform: "node",
      outfile,
    });
    copyFileSync("tools/stair-elevations/stair.arch", join(dir, "stair.arch"));
    const { stdout } = await promisify(execFile)(process.execPath, [outfile]);
    expect(stdout.match(/^L-2\/n .*$/gm)).toEqual([
      "L-2/n  wall top 2800 -> -2800  mesh wall top at corners -3000",
      "L-2/n  wall top 3080 -> -2520  mesh wall top at corners -2720",
      "L-2/n  wall top 3080 -> -2800  mesh wall top at corners -3000",
      "L-2/n  wall top 5600 -> 0  mesh wall top at corners -200",
    ]);
    expect(stdout).toContain("crowded  section A budget-omitted (E3D_VIEW_TOO_LARGE)");
  });
}, 15_000);
