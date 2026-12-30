/** The stair elevations script on both source packages. The pack suite also runs it on both builds. */
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { format } from "node:util";
import { build } from "esbuild";
import { beforeAll, expect, it, vi } from "vitest";
import { withTmpDir } from "./helpers/tmp.js";

let checks: { readings(): void; refusal(): void };

beforeAll(async () => {
  const entry = fileURLToPath(new URL("../tools/stair-elevations/check.mjs", import.meta.url));
  const script = readFileSync(entry, "utf8");
  // Keep the entire script, including the comparison between the three plans. Only the final
  // section is independent. Wrap the two bodies so each runs once against the same loaded code.
  const first = script.indexOf("\nconst climb = ");
  const last = script.indexOf("\nconst crowded = ");
  if (first < 0 || last <= first) throw new Error("Missing stair check boundary");
  const contents = [
    script.slice(0, first),
    "export function readings() {",
    script.slice(first, last),
    "}\nexport function refusal() {",
    script.slice(last),
    "}",
  ].join("\n");

  checks = await withTmpDir(async (dir) => {
    // A shard has neither dist/. Load one native bundle in this worker, with the script's own
    // location and argv so it reads the real fixture and takes the no-arguments path.
    const outfile = join(dir, "check.cjs");
    await build({
      stdin: { contents, sourcefile: entry, resolveDir: process.cwd() },
      alias: {
        "@chanmeng666/archlang": "./src/index.ts",
        "@chanmeng666/archlang-3d": "./packages/archlang-3d/src/index.ts",
      },
      define: {
        "import.meta.url": JSON.stringify(pathToFileURL(entry).href),
        "process.argv": JSON.stringify([process.execPath, entry]),
      },
      bundle: true,
      external: ["@resvg/resvg-js"],
      format: "cjs",
      platform: "node",
      outfile,
    });
    return createRequire(import.meta.url)(outfile) as typeof checks;
  });
});

function output(run: () => void): string {
  const log = vi.spyOn(console, "log").mockImplementation(() => {});
  try {
    run();
    return log.mock.calls.map((args) => format(...args)).join("\n");
  } finally {
    log.mockRestore();
  }
}

it("keeps the four wall readings (RM9.668)", () => {
  expect(output(checks.readings).match(/^L-2\/n .*$/gm)).toEqual([
    "L-2/n  wall top 2800 -> -2800  mesh wall top at corners -3000",
    "L-2/n  wall top 3080 -> -2520  mesh wall top at corners -2720",
    "L-2/n  wall top 3080 -> -2800  mesh wall top at corners -3000",
    "L-2/n  wall top 5600 -> 0  mesh wall top at corners -200",
  ]);
}, 15_000);

it("refuses the crowded section (RM9.668)", () => {
  expect(output(checks.refusal)).toContain("crowded  section A budget-omitted (E3D_VIEW_TOO_LARGE)");
}, 15_000);
