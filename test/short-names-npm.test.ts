/** The short npm names (short-names/) only start the package they name, and stay out of the workspaces. */

import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, it } from "vitest";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const DIR = join(ROOT, "short-names");
const json = (file: string) => JSON.parse(readFileSync(file, "utf8"));

/** Each short name: the one dependency, and the file of it that is its command. */
const NAMES: Record<string, { dep: string; range: string; command: string }> = {
  "arch-lang": { dep: "@chanmeng666/archlang", range: "^1.90.0", command: "dist/cli.js" },
  "archlang-3d": { dep: "@chanmeng666/archlang-3d", range: ">=0.23.0 <1", command: "dist/cli.js" },
  "archlang-mcp": { dep: "@chanmeng666/archlang-mcp", range: ">=0.2.81 <1", command: "dist/server.js" },
};
const SOURCE: Record<string, string> = {
  "arch-lang": "package.json",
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

describe.each(Object.entries(NAMES))("%s", (name, { dep, range, command }) => {
  const pkg = json(join(DIR, name, "package.json"));

  it("depends on the real package alone, runs no install script and carries the licence", () => {
    expect(pkg.name).toBe(name);
    expect(pkg.dependencies).toEqual({ [dep]: range });
    expect(pkg.scripts).toBeUndefined();
    expect(readFileSync(join(DIR, name, "LICENSE"), "utf8")).toBe(readFileSync(join(ROOT, "LICENSE"), "utf8"));
    const real = json(join(ROOT, SOURCE[name] as string));
    expect(real.name).toBe(dep);
    expect(Object.values(real.bin)).toContain(command);
  });

  it("starts the real command as the process's own script, with its arguments and exit code", () => {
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
    // Only the MCP server asks whether it is the script; the other two run when loaded.
    expect(JSON.parse(r.stdout)).toEqual({ script: name === "archlang-mcp", args: ["平 面.arch", "--json"] });
    if (pkg.exports) {
      const code = `import(${JSON.stringify(name)}).then((m) => console.log(m.real))`;
      const api = spawnSync(process.execPath, ["-e", code], { cwd: home, encoding: "utf8", timeout: 20_000 });
      expect(api.stdout.trim(), api.stderr).toBe("true");
    }
  }, 30_000);
});
