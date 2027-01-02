/** `npm i -g archlang-3d`: the short name's command, from its own folder with the real package inside, is the 3D CLI. */

import { spawnSync } from "node:child_process";
import { copyFileSync, cpSync, mkdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { mkTmp } from "../../../test/helpers/tmp.js";
import { buildManifest } from "../src/cli/manifest.js";

const ROOT = fileURLToPath(new URL("../../../", import.meta.url));

describe("archlang-3d installed globally", { timeout: 30_000 }, () => {
  let prefix: string;
  let command: string;

  beforeAll(async () => {
    prefix = mkTmp("short-3d-");
    const short = join(prefix, "lib", "node_modules", "archlang-3d");
    cpSync(join(ROOT, "short-names", "archlang-3d"), short, { recursive: true });
    const real = join(short, "node_modules", "@chanmeng666", "archlang-3d");
    mkdirSync(join(real, "dist"), { recursive: true });
    copyFileSync(join(ROOT, "packages/archlang-3d/package.json"), join(real, "package.json"));
    // The short cli.js only asks where the main entry is; loading it would be a mistake.
    writeFileSync(join(real, "dist/index.js"), 'throw new Error("loaded");\n');
    await build({
      entryPoints: [join(ROOT, "packages/archlang-3d/src/cli/main.ts")],
      outfile: join(real, "dist/cli.js"),
      bundle: true,
      platform: "node",
      format: "esm",
      target: "node20",
      alias: { "@chanmeng666/archlang": join(ROOT, "src/index.ts") },
      external: ["@resvg/resvg-js", "pdfkit", "clipper2-wasm", "playwright-core", "esbuild", "gltf-validator"],
      define: { __ARCHLANG3D_BUILT__: "true" },
      banner: { js: 'import { createRequire as __cr } from "node:module"; const require = __cr(import.meta.url);' },
      logLevel: "error",
    });
    command = join(short, "cli.js");
    // The link npm makes for the command. On Windows its .cmd file names cli.js itself.
    if (process.platform !== "win32") {
      const link = join(prefix, "bin", "archlang-3d");
      mkdirSync(dirname(link));
      symlinkSync("../lib/node_modules/archlang-3d/cli.js", link);
      command = link;
    }
  }, 30_000);
  afterAll(() => rmSync(prefix, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));

  it("runs, and passes its arguments and the exit code", () => {
    const run = (...args: string[]) => {
      const r = spawnSync(process.execPath, [command, ...args], { encoding: "utf8", timeout: 20_000 });
      return { code: r.status, out: r.stdout, err: r.stderr };
    };
    expect(run("--version")).toEqual({ code: 0, out: `${buildManifest().version}\n`, err: "" });
    expect(run("build", "--help")).toMatchObject({
      code: 0,
      out: expect.stringMatching(/^archlang3d build: /),
      err: "",
    });
    expect(run()).toMatchObject({ code: 3, out: "", err: expect.stringMatching(/^archlang3d: no command/) });
  });
});
