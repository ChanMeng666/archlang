/** The stair elevations script on both source packages. The pack suite also runs it on both builds. */
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import { format } from "node:util";
import { build } from "esbuild";
import { beforeAll, expect, it, vi } from "vitest";
import { withTmpDir } from "./helpers/tmp.js";

let checks: { readings(): void; refusal(): void };

beforeAll(async () => {
  checks = await withTmpDir(async (dir) => {
    // A shard has neither dist/. Build one source bundle for both checks.
    const outfile = join(dir, "check.cjs");
    await build({
      entryPoints: ["tools/stair-elevations/check.mjs"],
      plugins: [
        {
          name: "stair-checks",
          setup(builder) {
            builder.onLoad({ filter: /[/\\]stair-elevations[/\\]check\.mjs$/ }, ({ path }) => {
              const script = readFileSync(path, "utf8");
              // Keep all statements, including the comparison between plans. Only the last section
              // is independent. The script reads its own fixture and accepts no arguments.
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
              return { contents, loader: "js", resolveDir: dirname(path) };
            });
          },
        },
      ],
      alias: {
        "@chanmeng666/archlang": "./src/index.ts",
        "@chanmeng666/archlang-3d": "./packages/archlang-3d/src/index.ts",
      },
      define: {
        "import.meta.url": JSON.stringify(pathToFileURL("tools/stair-elevations/check.mjs").href),
        "process.argv": JSON.stringify([process.execPath, "tools/stair-elevations/check.mjs"]),
      },
      bundle: true,
      external: ["@resvg/resvg-js"],
      format: "cjs",
      platform: "node",
      outfile,
    });
    return createRequire(import.meta.url)(outfile) as typeof checks;
  });
}, 4_000);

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
}, 4_000);

it("refuses the crowded section (RM9.668)", () => {
  expect(output(checks.refusal)).toContain("crowded  section A budget-omitted (E3D_VIEW_TOO_LARGE)");
}, 7_000);
