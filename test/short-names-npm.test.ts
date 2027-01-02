/** The npm packages `archlang-mcp` and `archlang-3d` start the real ones, in the folders npm and npx lay out. */

import { spawn } from "node:child_process";
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startedAsServer } from "../packages/mcp/src/server.js";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const windows = process.platform === "win32";
const version = (folder: string): string =>
  (JSON.parse(readFileSync(join(ROOT, "packages", folder, "package.json"), "utf8")) as { version: string }).version;

/** The two short-named packages as published (1.0.0): their `cli.js`, and the real package each starts. */
const SHORT = {
  "archlang-mcp": {
    real: "@chanmeng666/archlang-mcp",
    folder: "mcp",
    cli: '#!/usr/bin/env node\n// The server itself is @chanmeng666/archlang-mcp.\nimport "@chanmeng666/archlang-mcp/dist/server.js";\n',
  },
  "archlang-3d": {
    real: "@chanmeng666/archlang-3d",
    folder: "archlang-3d",
    cli: '#!/usr/bin/env node\n// The command itself is in @chanmeng666/archlang-3d.\nawait import(new URL("./cli.js", import.meta.resolve("@chanmeng666/archlang-3d")).href);\n',
  },
} as const;
type Name = keyof typeof SHORT;

const INITIALIZE = `${JSON.stringify({
  jsonrpc: "2.0",
  id: 1,
  method: "initialize",
  params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "t", version: "0" } },
})}\n`;

interface Run {
  code: number | null;
  out: string;
  err: string;
}

/**
 * `node <program> <args…>`, what a `bin` link's first line and npm's `.cmd` both run. The server ends when its
 * input does, so the input is closed after its reply; with no `input` it stays open, and the program must end by itself.
 */
function start(program: string, args: string[] = [], input?: string): Promise<Run> {
  return new Promise((done, fail) => {
    const child = spawn(process.execPath, [program, ...args]);
    const run: Run = { code: null, out: "", err: "" };
    child.stdout.setEncoding("utf8").on("data", (s: string) => {
      run.out += s;
      if (input && run.out.endsWith("\n")) child.stdin.end();
    });
    child.stderr.setEncoding("utf8").on("data", (s: string) => {
      run.err += s;
    });
    child.stdin.on("error", () => {}); // a program that ended without reading
    child.on("error", fail).on("close", (code) => done({ ...run, code }));
    if (input) child.stdin.write(input);
  });
}

describe("the short npm names", { timeout: 30_000 }, () => {
  let dir: string;
  const built = (name: Name) => join(dir, "built", name);

  const write = (file: string, text: string) => {
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, text);
  };
  /** The real package under `modules`, its `dist/` bundled from this checkout's sources. */
  const putReal = (name: Name, modules: string) => {
    const to = join(modules, SHORT[name].real);
    mkdirSync(join(to, "dist"), { recursive: true });
    copyFileSync(join(ROOT, "packages", SHORT[name].folder, "package.json"), join(to, "package.json"));
    for (const f of name === "archlang-mcp" ? ["server.js"] : ["cli.js", "index.js"])
      copyFileSync(join(built(name), f), join(to, "dist", f));
    return to;
  };
  const putShort = (name: Name, modules: string) => {
    const to = join(modules, name);
    write(
      join(to, "package.json"),
      JSON.stringify({ name, version: "1.0.0", type: "module", bin: { [name]: "cli.js" } }),
    );
    write(join(to, "cli.js"), SHORT[name].cli);
    return to;
  };
  /** The link npm makes for a command. Windows has a `.cmd` that names the file instead, so there the file itself. */
  const bin = (link: string, target: string) => {
    if (windows) return target;
    mkdirSync(dirname(link), { recursive: true });
    symlinkSync(target, link);
    return link;
  };
  /** `npm i -g <name>`: only the package asked for is linked, and what it depends on is inside it. */
  const installGlobally = (name: Name) => {
    const prefix = mkdtempSync(join(dir, "global-"));
    const short = putShort(name, join(prefix, "lib/node_modules"));
    const real = putReal(name, join(short, "node_modules"));
    return { prefix, short, real, command: bin(join(prefix, "bin", name), join(short, "cli.js")) };
  };

  beforeAll(async () => {
    dir = realpathSync.native(mkdtempSync(join(tmpdir(), "short-npm-")));
    const src = (p: string) => join(ROOT, p);
    const common = {
      bundle: true,
      platform: "node",
      format: "esm",
      target: "node18",
      external: [
        "@resvg/resvg-js",
        "pdfkit",
        "svg-to-pdfkit",
        "clipper2-js",
        "playwright-core",
        "esbuild",
        "gltf-validator",
      ],
      alias: {
        "@chanmeng666/archlang/link": src("src/cli/link.ts"),
        "@chanmeng666/archlang/share": src("src/share.ts"),
        "@chanmeng666/archlang": src("src/index.ts"),
      },
      define: { __ARCHLANG3D_BUILT__: "true" },
      banner: { js: 'import { createRequire as __cr } from "node:module"; const require = __cr(import.meta.url);' },
      logLevel: "error",
    } as const;
    await Promise.all([
      build({
        ...common,
        entryPoints: [src("packages/mcp/src/server.ts")],
        outfile: join(built("archlang-mcp"), "server.js"),
      }),
      build({
        ...common,
        entryPoints: [src("packages/archlang-3d/src/cli/main.ts")],
        outfile: join(built("archlang-3d"), "cli.js"),
      }),
    ]);
    // `archlang-3d`'s cli.js only asks where the main entry is, and never loads it.
    write(join(built("archlang-3d"), "index.js"), 'throw new Error("loaded");\n');
  }, 30_000);
  afterAll(() => rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));

  it("archlang-mcp, installed globally, is the server, and answers --help and --version", async () => {
    const { command } = installGlobally("archlang-mcp");
    const [served, other, help, short, v] = await Promise.all([
      start(command, [], INITIALIZE),
      start(command, ["--verbose"], INITIALIZE),
      start(command, ["--help"]),
      start(command, ["-h"]),
      start(command, ["--version"]),
    ]);
    expect([served.code, served.err]).toEqual([0, ""]);
    const lines = served.out.split("\n");
    expect(lines, "the one reply, and nothing else on stdout").toHaveLength(2);
    expect(JSON.parse(lines[0]!)).toMatchObject({ id: 1, result: { serverInfo: { version: version("mcp") } } });
    expect(other).toEqual(served);
    expect(help).toMatchObject({ code: 0, err: "", out: expect.stringMatching(/^ArchLang MCP server /) });
    expect(short).toEqual(help);
    expect(v).toEqual({ code: 0, err: "", out: `${version("mcp")}\n` });
  });

  it("archlang-mcp, side by side as npx and a project install it, is the server by either command", async () => {
    const modules = join(mkdtempSync(join(dir, "npx-")), "node_modules");
    const short = putShort("archlang-mcp", modules);
    const real = putReal("archlang-mcp", modules);
    const runs = await Promise.all([
      start(bin(join(modules, ".bin/archlang-mcp"), join(real, "dist/server.js")), [], INITIALIZE),
      start(bin(join(modules, ".bin/short"), join(short, "cli.js")), [], INITIALIZE),
    ]);
    for (const r of runs) expect(r).toMatchObject({ code: 0, err: "", out: expect.stringContaining('"serverInfo"') });
  });

  it("a program that imports the server as a library does not start it", async () => {
    const { short, real } = installGlobally("archlang-mcp");
    const says =
      'import { createServer } from "@chanmeng666/archlang-mcp/dist/server.js";\nconsole.log(typeof createServer);\n';
    const app = mkdtempSync(join(dir, "app-"));
    putReal("archlang-mcp", join(app, "node_modules"));
    write(join(app, "package.json"), JSON.stringify({ name: "my-app", type: "module" }));
    write(join(app, "cli.js"), says); // the short package's file name, in another package
    write(join(short, "other.js"), says); // the short package, but not its command
    const [a, b] = await Promise.all([
      start(join(app, "cli.js"), ["--help"]),
      start(join(short, "other.js"), ["--help"]),
    ]);
    expect(a).toEqual({ code: 0, out: "function\n", err: "" });
    expect(b).toEqual(a);

    const self = join(real, "dist/server.js");
    expect(startedAsServer(self, self)).toBe(true);
    expect(startedAsServer(join(short, "cli.js"), self)).toBe(true);
    for (const no of [undefined, join(app, "cli.js"), join(app, "gone.js"), dir])
      expect(startedAsServer(no, self)).toBe(false);
    write(join(app, "package.json"), "null");
    expect(startedAsServer(join(app, "cli.js"), self)).toBe(false);
  });

  it("archlang-3d, installed globally, is the 3D command", async () => {
    const { command } = installGlobally("archlang-3d");
    const [v, help, none] = await Promise.all([
      start(command, ["--version"]),
      start(command, ["build", "--help"]),
      start(command),
    ]);
    expect(v).toEqual({ code: 0, err: "", out: `${version("archlang-3d")}\n` });
    expect(help).toMatchObject({ code: 0, err: "", out: expect.stringMatching(/^archlang3d build: /) });
    expect(none).toMatchObject({ code: 3, out: "", err: expect.stringMatching(/^archlang3d: no command/) });
  });
});
