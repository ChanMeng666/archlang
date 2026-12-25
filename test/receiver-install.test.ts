/**
 * The offline receiver check: a stand-in host that is right passes every step, and each fault, one
 * edit away from it, fails at its own step with a message that names it. A declaration omitted from
 * both the preview and the real tarball is caught too.
 */
import { spawnSync } from "node:child_process";
import { chmodSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { delimiter, join, resolve } from "node:path";
import { afterAll, beforeAll, expect, it } from "vitest";
import { npmPrinted, packedList } from "./helpers/npm-pack.js";
import { mkTmp, withTmpDir } from "./helpers/tmp.js";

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
        timeout: 25_000, // a synchronous call holds the test's own limit off
      });
      expect(r.status, r.stderr).toBe(0);
      return r.stdout;
    }
    write("preview.json", pack("./host", "--dry-run"));
    const [host, compiler] = packedList<{ filename: string }>(pack("./host", "./compiler"));
    const script = resolve("tools/extend-without-fork/receiver_install.mjs");
    const r = spawnSync(process.execPath, [script, host!.filename, "preview.json", "1.0.0", compiler!.filename], {
      cwd,
      encoding: "utf8",
      timeout: 55_000,
    });
    expect(r.status, r.stderr).toBe(1);
    expect(r.stdout).toContain("root and peer resolve one host");
    expect(r.stderr).toContain("missing declaration ./absent.d.mts");
  });
}, 60000);

const HOST = "@chanmeng666/archlang";
const SCRIPT = resolve("tools/extend-without-fork/receiver_install.mjs");
const windows = process.platform === "win32";

/** The stand-in host's command: the four answers the check asks of the real one. */
const CLI = `#!/usr/bin/env node
import { readFileSync } from "node:fs";
const [command, file] = process.argv.slice(2);
if (command === "--version") console.log("1.0.0");
else {
  const source = readFileSync(file === "-" ? 0 : file, "utf8");
  if (command === "compile") {
    console.error("error[E_PARSE]");
    process.exitCode = 2;
  } else {
    const w = Number(/size (\\d+)x/.exec(source)?.[1] ?? 0);
    const rooms = source.startsWith("studio") ? [1, 2, 3, 4] : [{ area_m2: (w * 3000) / 1e6 }];
    console.log(JSON.stringify({ rooms }));
  }
}
`;
const FILES: Readonly<Record<string, string>> = {
  "index.mjs": "export function describe() {}",
  "index.d.mts": "export function describe(source: string): { ok: boolean };",
  "cli.mjs": CLI,
  "examples/studio.arch": "studio",
};
const MANIFEST = {
  name: HOST,
  version: "1.0.0",
  exports: { ".": { types: "./index.d.mts", import: "./index.mjs" } },
  bin: { archlang: "cli.mjs" } as Record<string, string> | undefined,
  files: ["*.mjs", "*.d.mts", "examples"],
};
/** It answers `tsc -p . --listFiles` with the declaration the check looks for. */
const TSC = `const { resolve } = require("node:path");
console.log(resolve("node_modules/${HOST}/index.d.mts").replaceAll("\\\\", "/"));`;

/** Code to run right after the real npm's `install` or `uninstall`, in the receiver's own folder. */
type Tamper = { after: "install" | "uninstall"; code: string };
type Fault = {
  files?: Record<string, string>;
  manifest?: Partial<typeof MANIFEST>;
  noTsc?: boolean;
  tamper?: Tamper;
  /** The preview file, from npm's two entries: npm 10's array of the host alone, unless said. */
  preview?: (host: object, compiler: object) => unknown;
};

let root: string;
beforeAll(() => {
  root = mkTmp();
});
afterAll(() => rmSync(root, { recursive: true, force: true }));

function receive(name: string, { files, manifest, noTsc, tamper, preview = (host) => [host] }: Fault) {
  const cwd = join(root, name);
  const write = (file: string, text: string) => {
    mkdirSync(join(cwd, file, ".."), { recursive: true });
    writeFileSync(join(cwd, file), text);
  };
  for (const [f, text] of Object.entries({ ...FILES, ...files })) write("host/" + f, text);
  write("host/package.json", JSON.stringify({ ...MANIFEST, ...manifest }));
  write("compiler/package.json", JSON.stringify({ name: "typescript", version: "1.0.0" }));
  write(noTsc ? "compiler/readme.txt" : "compiler/bin/tsc", TSC);
  const r = spawnSync("npm", ["pack", "--offline", "--ignore-scripts", "--json", "./host", "./compiler"], {
    cwd,
    shell: windows,
    encoding: "utf8",
    timeout: 25_000,
  });
  expect(r.status, r.stderr).toBe(0);
  const [host, compiler] = packedList<{ filename: string }>(r.stdout);
  write("preview.json", JSON.stringify(preview(host!, compiler!)));

  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^path$/i.test(k)));
  let path = process.env.PATH!;
  if (tamper) {
    // An `npm` in front of the real one, which goes on to change what the real one left.
    write("shim/after.mjs", tamper.code);
    write(
      "shim/npm.mjs",
      `import { spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";
const args = process.argv.slice(2);
const r = spawnSync("npm", args, { stdio: "inherit", shell: ${windows}, env: { ...process.env, PATH: ${JSON.stringify(path)} } });
if (r.status === 0 && args[0] === "${tamper.after}") await import(pathToFileURL(${JSON.stringify(join(cwd, "shim/after.mjs"))}));
process.exitCode = r.status ?? 1;`,
    );
    const shim = join(cwd, "shim/npm.mjs");
    write("shim/npm", `#!/bin/sh\nexec "${process.execPath}" "${shim}" "$@"\n`);
    write("shim/npm.cmd", `@"${process.execPath}" "${shim}" %*\r\n`);
    chmodSync(join(cwd, "shim/npm"), 0o755);
    path = join(cwd, "shim") + delimiter + path;
  }
  return spawnSync(process.execPath, [SCRIPT, host!.filename, "preview.json", "1.0.0", compiler!.filename], {
    cwd,
    encoding: "utf8",
    env: { ...env, PATH: path },
    timeout: 55_000,
  });
}

it("passes a host that is right, to the last line", () => {
  const r = receive("right", {});
  expect(r.status, r.stderr).toBe(0);
  expect(r.stderr).toBe("");
  expect(r.stdout.trimEnd().split("\n").at(-1)).toBe("uninstalled: no packages, shims or resolvable host");
}, 60_000);

it("passes with the preview npm 12 writes, an object keyed by package name", () => {
  const r = receive("npm-12-preview", { preview: (host) => ({ [HOST]: host }) });
  expect(r.status, r.stderr).toBe(0);
  expect(r.stdout.trimEnd().split("\n").at(-1)).toBe("uninstalled: no packages, shims or resolvable host");
}, 60_000);

it("refuses a preview of two packages in either shape", () => {
  const two: Array<[string, Fault["preview"]]> = [
    ["array", (host, compiler) => [host, compiler]],
    ["object", (host, compiler) => ({ [HOST]: host, typescript: compiler })],
  ];
  for (const [shape, preview] of two) {
    const r = receive(`two-packages-${shape}`, { preview });
    expect(r.status, shape).toBe(1);
    expect(r.stderr, shape).toContain("expected a single npm pack preview");
  }
}, 60_000);

it("refuses the error npm prints in place of a preview, and says what it read", () => {
  const r = receive("npm-error-preview", { preview: () => JSON.parse(npmPrinted("pack-error.npm-12")) });
  expect(r.status).toBe(1);
  expect(r.stderr).toContain("the preview is not an npm pack file list");
  expect(r.stderr).toContain("ENOENT");
  expect(r.stderr).not.toContain("TypeError");
}, 60_000);

/** Each fault: the last step that still passed, and what the message must name. */
const FAULTS: ReadonlyArray<[name: string, fault: Fault, passed: string, message: string]> = [
  ["no bin key", { manifest: { bin: undefined } }, "strict consumer passed", "missing bin.archlang"],
  [
    "no executable",
    { manifest: { files: ["index.mjs", "*.d.mts", "examples"], bin: { archlang: "./gone.mjs" } } },
    "strict consumer passed",
    "missing executable ./gone.mjs, named by bin.archlang",
  ],
  ["no tsc", { noTsc: true }, "root and peer resolve one host", "has no bin/tsc"],
  ["wrong version", { files: { "cli.mjs": CLI.replace('"1.0.0"', '"9.9.9"') } }, "strict consumer passed", "9.9.9"],
  [
    "bad plan accepted",
    { files: { "cli.mjs": CLI.replace("exitCode = 2", "exitCode = 0") } },
    "strict consumer passed",
    "exited 0, expected 2",
  ],
  [
    "linked peer",
    {
      tamper: {
        after: "install",
        code: `import { renameSync, symlinkSync } from "node:fs";
import { resolve } from "node:path";
renameSync("node_modules/sample-peer", "moved-peer");
symlinkSync(resolve("moved-peer"), "node_modules/sample-peer", "junction");`,
      },
    },
    "match preview",
    "linked install",
  ],
  [
    "second host in the lockfile",
    {
      tamper: {
        after: "install",
        code: `import { readFileSync, writeFileSync } from "node:fs";
const lock = JSON.parse(readFileSync("package-lock.json", "utf8"));
lock.packages["node_modules/sample-peer/node_modules/${HOST}"] = lock.packages["node_modules/${HOST}"];
writeFileSync("package-lock.json", JSON.stringify(lock));`,
      },
    },
    "match preview",
    `sample-peer/node_modules/${HOST}`,
  ],
  [
    "second host on disk",
    {
      tamper: {
        after: "install",
        code: `import { cpSync } from "node:fs";
cpSync("node_modules/${HOST}", "node_modules/sample-peer/node_modules/${HOST}", { recursive: true });`,
      },
    },
    "match preview",
    "exited 1, expected 0",
  ],
  [
    "leftover after uninstall",
    {
      tamper: {
        after: "uninstall",
        code: `import { mkdirSync } from "node:fs";
mkdirSync("node_modules/left-behind", { recursive: true });`,
      },
    },
    "studio.arch 4 rooms",
    "left-behind",
  ],
];

for (const [name, fault, passed, message] of FAULTS)
  it(`fails on ${name}, and says so`, () => {
    const r = receive(name.replaceAll(" ", "-"), fault);
    expect(r.status, r.stderr).toBe(1);
    // It got as far as the step before, so this fault alone stopped it.
    expect(r.stdout.trimEnd().split("\n").at(-1)).toContain(passed);
    expect(r.stderr).toContain(message);
    expect(r.stderr).not.toContain("ENOENT");
  }, 60_000);
