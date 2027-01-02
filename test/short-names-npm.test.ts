/** The short npm names (short-names/) only start the package they name, and stay out of the workspaces. */

import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, it } from "vitest";
import { sha256 } from "./helpers/digest.js";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const DIR = join(ROOT, "short-names");
const json = (file: string) => JSON.parse(readFileSync(file, "utf8"));

/**
 * Each short name: its dependencies, the file of the real package that is its command, and the files of the version
 * on npm, by SHA-256. They were read out of the published tarballs, `archlang-mcp` 1.0.0 (shasum
 * 7b2d4711ee5379ad6c39f400dcbfd66994a6af7b) and `archlang-3d` 1.0.0 (fe427fe60eae1ce92e1e0ab095ab6ca42ca77304).
 * npm never takes a version twice, so a change here needs a new version.
 */
const NAMES: Record<
  string,
  { dep: string; dependencies: Record<string, string>; command: string; version: string; files: Record<string, string> }
> = {
  "archlang-3d": {
    dep: "@chanmeng666/archlang-3d",
    dependencies: { "@chanmeng666/archlang-3d": ">=0.23.0 <1", "@chanmeng666/archlang": "^1.90.0" },
    command: "dist/cli.js",
    version: "1.0.0",
    files: {
      LICENSE: "92feb88cd2dd3f85d529911af818afb04f657c1fdc998c3ecb93fb832b083953",
      "README.md": "d2840fe4dd368ab8b35693d5348009b80f390e9297792b9cb6e317e52f591be0",
      "cli.js": "e3dc853601970e4e6a56a74a976a8c53723f26a1779a1825796855f70ff48d76",
      "index.d.ts": "f006b01973db87a2281cbaddd0edc52ba0ce3a9ac33a5b6fd42268af9060aae0",
      "index.js": "f006b01973db87a2281cbaddd0edc52ba0ce3a9ac33a5b6fd42268af9060aae0",
      "package.json": "86a8a947b7ab59ab88d368f35c842f0d02ea554c674ec75f572157eaa28e0c18",
    },
  },
  "archlang-mcp": {
    dep: "@chanmeng666/archlang-mcp",
    dependencies: { "@chanmeng666/archlang-mcp": ">=0.2.81 <1" },
    command: "dist/server.js",
    version: "1.0.0",
    files: {
      LICENSE: "92feb88cd2dd3f85d529911af818afb04f657c1fdc998c3ecb93fb832b083953",
      "README.md": "a90587bc6b39bf2548bab4a7f0337e593420765380dac14f49ffde8d496ebaf5",
      "cli.js": "f9a9abcf513fea89832c15c9feaed6d68ba22c0a75f2d34940465e3e4686c132",
      "package.json": "80e06af861e67f9432ec543eaf1738aefd78f43b4da66c9aaf242229af8795cd",
    },
  },
};
const SOURCE: Record<string, string> = {
  "archlang-3d": "packages/archlang-3d/package.json",
  "archlang-mcp": "packages/mcp/package.json",
};

const temps: string[] = [];
afterAll(() => {
  for (const d of temps) rmSync(d, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
});

it("every npm package in short-names/ is listed here, and none is a workspace", () => {
  const found = readdirSync(DIR, { withFileTypes: true }).filter((e) => e.isDirectory() && e.name !== "pypi");
  expect(found.map((e) => e.name).sort()).toEqual(Object.keys(NAMES));
  expect(json(join(ROOT, "package.json")).workspaces.join(" ")).not.toContain("short-names");
});

describe.each(Object.entries(NAMES))("%s", (name, { dep, dependencies, command, version, files }) => {
  const pkg = json(join(DIR, name, "package.json"));

  it("holds the files of the version on npm, byte for byte", () => {
    expect(pkg.version).toBe(version);
    const here = readdirSync(join(DIR, name)).sort();
    expect(
      Object.fromEntries(here.map((f) => [f, sha256(readFileSync(join(DIR, name, f)))])),
      "raise the version in package.json, then pin the new files here",
    ).toEqual(files);
  });

  it("depends on the real packages alone, runs no install script and carries the licence", () => {
    expect(pkg.name).toBe(name);
    expect(pkg.dependencies).toEqual(dependencies);
    expect(pkg.scripts).toBeUndefined();
    expect(readFileSync(join(DIR, name, "LICENSE"), "utf8")).toBe(readFileSync(join(ROOT, "LICENSE"), "utf8"));
    const real = json(join(ROOT, SOURCE[name] as string));
    expect(real.name).toBe(dep);
    expect(Object.values(real.bin)).toContain(command);
  });

  it("loads the real command, with its arguments and exit code", () => {
    const home = mkdtempSync(join(tmpdir(), "short-names-npm-"));
    temps.push(home);
    const at = join(home, "node_modules", name);
    cpSync(join(DIR, name), at, { recursive: true });
    const real = join(home, "node_modules", dep);
    const write = (file: string, text: string) => {
      mkdirSync(dirname(join(real, file)), { recursive: true });
      writeFileSync(join(real, file), text);
    };
    // The real manifest's entry points, so a path its `exports` closes fails here too.
    const { main, exports } = json(join(ROOT, SOURCE[name] as string));
    write("package.json", JSON.stringify({ name: dep, version: "1.0.0", type: "module", main, exports }));
    if (main) write(main, "export const real = true;\n");
    write(
      command,
      `import { fileURLToPath } from "node:url";
import { realpathSync } from "node:fs";
const script = realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
console.log(JSON.stringify({ script, args: process.argv.slice(2) }));
process.exitCode = 7;
`,
    );
    const r = spawnSync(process.execPath, [join(at, pkg.bin[name]), "平 面.arch", "--json"], {
      encoding: "utf8",
      timeout: 20_000,
    });
    expect(r.status, r.stderr).toBe(7);
    // The real MCP server starts only when it is the process's own script. Version 1.0.0 does not make it that, so a
    // global install of `archlang-mcp` does nothing (short-names/README.md). The 3D command runs when loaded.
    expect(JSON.parse(r.stdout)).toEqual({ script: false, args: ["平 面.arch", "--json"] });
    if (pkg.exports) {
      const code = `import(${JSON.stringify(name)}).then((m) => console.log(m.real))`;
      const api = spawnSync(process.execPath, ["-e", code], { cwd: home, encoding: "utf8", timeout: 20_000 });
      expect(api.stdout.trim(), api.stderr).toBe("true");
    }
  }, 30_000);
});
