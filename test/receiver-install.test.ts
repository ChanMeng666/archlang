/** An offline receiver must catch a declaration omitted from both the preview and the real tarball. */
import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { expect, it } from "vitest";
import { withTmpDir } from "./helpers/tmp.js";

it("names the missing declaration even when npm's list agrees and the root loads", async () => {
  await withTmpDir((cwd) => {
    const write = (file: string, text: string) => writeFileSync(join(cwd, file), text);
    mkdirSync(join(cwd, "host"));
    write("host/index.mjs", "export function describe() {}");
    write("host/absent.d.mts", "export function describe(): void;");
    write(
      "host/package.json",
      JSON.stringify({
        name: "@chanmeng666/archlang",
        version: "1.0.0",
        exports: { ".": { types: "./absent.d.mts", import: "./index.mjs" } },
        files: ["index.mjs"],
      }),
    );
    // No compiler is needed to detect a missing file. A later failure to run tsc must fail this test.
    mkdirSync(join(cwd, "compiler"));
    write("compiler/package.json", JSON.stringify({ name: "typescript", version: "1.0.0" }));
    function pack(...args: string[]) {
      const r = spawnSync("npm", ["pack", "--offline", "--ignore-scripts", "--json", ...args], {
        cwd,
        shell: process.platform === "win32",
        encoding: "utf8",
      });
      expect(r.status, r.stderr).toBe(0);
      return r.stdout;
    }
    write("preview.json", pack("./host", "--dry-run"));
    const [host, compiler] = JSON.parse(pack("./host", "./compiler"));
    const script = resolve("tools/extend-without-fork/receiver_install.mjs");
    const r = spawnSync(process.execPath, [script, host.filename, "preview.json", "1.0.0", compiler.filename], {
      cwd,
      encoding: "utf8",
    });
    expect(r.status, r.stderr).toBe(1);
    expect(r.stdout).toContain("root and peer resolve one host");
    expect(r.stderr).toContain("missing declaration ./absent.d.mts");
  });
}, 60000);
