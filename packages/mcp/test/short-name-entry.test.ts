/** The server starts as its own command and as the short name `archlang-mcp`'s, and never when code imports it. */

import { spawn } from "node:child_process";
import { cpSync, mkdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { mkTmp } from "../../../test/helpers/tmp.js";
import { isEntry } from "../src/entry.js";
import { printedAnswer } from "../src/server.js";

const ROOT = fileURLToPath(new URL("../../../", import.meta.url));
const windows = process.platform === "win32";

const INITIALIZE = `${JSON.stringify({
  jsonrpc: "2.0",
  id: 1,
  method: "initialize",
  params: { protocolVersion: "2025-03-26", capabilities: {}, clientInfo: { name: "test", version: "1" } },
})}\n`;

describe("the MCP server's entry check, in real processes", { timeout: 60_000 }, () => {
  /** A global install: the short name's package, and the real one in its own `node_modules`. */
  let prefix: string;
  let short: string;
  let server: string;
  const write = (file: string, text: string) => {
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, text);
    return file;
  };

  beforeAll(async () => {
    prefix = mkTmp("short-name-entry-");
    short = join(prefix, "lib", "node_modules", "archlang-mcp");
    cpSync(join(ROOT, "short-names", "archlang-mcp"), short, { recursive: true });
    const real = join(short, "node_modules", "@chanmeng666", "archlang-mcp");
    server = join(real, "dist", "server.js");
    write(join(real, "package.json"), '{ "name": "@chanmeng666/archlang-mcp", "version": "0.0.1", "type": "module" }');
    await build({
      entryPoints: [join(ROOT, "packages", "mcp", "src", "server.ts")],
      outfile: server,
      bundle: true,
      platform: "node",
      format: "esm",
      target: "node18",
      alias: {
        "@chanmeng666/archlang/link": join(ROOT, "src", "cli", "link.ts"),
        "@chanmeng666/archlang/share": join(ROOT, "src", "share.ts"),
        "@chanmeng666/archlang": join(ROOT, "src", "index.ts"),
      },
      external: ["@resvg/resvg-js", "pdfkit", "clipper2-wasm"],
      banner: { js: 'import { createRequire as __cr } from "node:module"; const require = __cr(import.meta.url);' },
      logLevel: "error",
    });
  }, 60_000);
  afterAll(() => rmSync(prefix, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));

  /** Starts a command, sends one `initialize`, and returns what it printed once it ends. */
  function ask(command: string, args: string[], verbatim = false): Promise<{ out: string; err: string; code: number }> {
    return new Promise((done, fail) => {
      const child = spawn(command, args, { windowsVerbatimArguments: verbatim, timeout: 30_000 });
      let out = "";
      let err = "";
      child.stdout.setEncoding("utf8").on("data", (t) => {
        out += t;
        // One answer is enough; a closed standard input ends the server.
        if (out.includes("\n")) child.stdin.end();
      });
      child.stderr.setEncoding("utf8").on("data", (t) => {
        err += t;
      });
      child.on("error", fail);
      child.on("close", (code) => done({ out, err, code: code ?? -1 }));
      // A process that only imported the server has ended by now, or will: its pipe may be closed.
      child.stdin.on("error", () => {});
      child.stdin.write(INITIALIZE);
    });
  }
  const answers = (r: { out: string; err: string; code: number }) => {
    expect(r.out, r.err).toContain('"id":1');
    expect(r.out.trim().split("\n")).toHaveLength(1);
    expect(JSON.parse(r.out).result.serverInfo).toEqual({ name: "archlang", version: "0.0.1" });
    expect(r.code).toBe(0);
  };
  const silent = (r: { out: string; err: string; code: number }) => expect(r).toEqual({ out: "", err: "", code: 0 });

  it("starts for the published cli.js of `archlang-mcp`, run by its path", async () => {
    answers(await ask(process.execPath, [join(short, "cli.js")]));
  });

  it.skipIf(windows)("starts through the links a global install makes, to the file and to the folder", async () => {
    const bin = join(prefix, "bin");
    mkdirSync(bin);
    symlinkSync("../lib/node_modules/archlang-mcp/cli.js", join(bin, "archlang-mcp"));
    answers(await ask(process.execPath, [join(bin, "archlang-mcp")]));
    symlinkSync(short, join(prefix, "linked"));
    answers(await ask(process.execPath, [join(prefix, "linked", "cli.js")]));
  });

  it.runIf(windows)("starts through the .cmd file npm writes on Windows", async () => {
    // The line npm's cmd-shim ends with; `%~dp0` is the folder of the .cmd file, with its backslash.
    const target = "%~dp0lib\\node_modules\\archlang-mcp\\cli.js";
    const cmd = write(join(prefix, "archlang-mcp.cmd"), `@ECHO off\r\n"${process.execPath}"  "${target}" %*\r\n`);
    answers(await ask(process.env.ComSpec ?? "cmd.exe", ["/d", "/s", "/c", `""${cmd}""`], true));
  });

  it("answers --help, -h, --version and -V and ends, as its own command and as the short name's", async () => {
    // Their standard input stays open: `ask` closes it at a first line, and by then the answer is out.
    for (const script of [server, join(short, "cli.js")]) {
      const [help, h, version, v] = await Promise.all(
        ["--help", "-h", "--version", "-V"].map((flag) => ask(process.execPath, [script, flag])),
      );
      expect(help).toEqual({ out: printedAnswer(["--help"])?.replace(/ \d.*/, " 0.0.1"), err: "", code: 0 });
      expect(h).toEqual(help);
      expect(version).toEqual({ out: "0.0.1\n", err: "", code: 0 });
      expect(v).toEqual(version);
    }
  });

  it("still starts as its own command", async () => {
    answers(await ask(process.execPath, [server]));
  });

  it("starts once for a cli.js that names the server as the script before it imports it", async () => {
    const at = join(prefix, "later");
    write(join(at, "package.json"), '{ "name": "archlang-mcp", "type": "module" }');
    const href = JSON.stringify(pathToFileURL(server).href);
    write(join(at, "cli.js"), `process.argv[1] = ${JSON.stringify(server)};\nawait import(${href});\n`);
    answers(await ask(process.execPath, [join(at, "cli.js")]));
  });

  it("never starts when other code imports it, whatever its file or folder is called", async () => {
    const href = JSON.stringify(pathToFileURL(server).href);
    const code = `const m = await import(${href});\nif (typeof m.createServer !== "function") throw new Error("not the server");\n`;
    const scripts = [
      // An application's own script, and its own cli.js.
      ["app", '{ "name": "my-app", "type": "module" }', "main.js"],
      ["app-cli", '{ "name": "my-app", "type": "module" }', "cli.js"],
      // A folder with the short name that holds another package, and the real package's scope.
      ["archlang-mcp", '{ "name": "@me/archlang-mcp", "type": "module" }', "cli.js"],
      // No name, another kind of JSON.
      ["nameless", '{ "type": "module" }', "cli.js"],
      // The short name's package, but not its command.
      ["short-other", '{ "name": "archlang-mcp", "type": "module" }', "other.js"],
    ] as const;
    const runs = scripts.map(([folder, manifest, file]) => {
      write(join(prefix, "imports", folder, "package.json"), manifest);
      return ask(process.execPath, [write(join(prefix, "imports", folder, file), code)]);
    });
    // No package.json beside it at all, so in the spelling that CommonJS takes.
    const bare = code.replace("const m = await", "(async () => { const m = await").concat("})();\n");
    runs.push(ask(process.execPath, [write(join(prefix, "imports", "bare", "cli.js"), bare)]));
    for (const r of await Promise.all(runs)) silent(r);
    // `node -e` and a module on standard input have no script at all.
    silent(await ask(process.execPath, ["--input-type=module", "-e", code]));
  });
});

describe("isEntry", () => {
  it("reads anything it cannot resolve or parse as an import", () => {
    const dir = mkTmp("is-entry-");
    try {
      const self = join(dir, "server.js");
      const script = join(dir, "cli.js");
      expect(isEntry(undefined, self)).toBe(false);
      expect(isEntry(script, self)).toBe(false);
      writeFileSync(self, "");
      writeFileSync(script, "");
      expect(isEntry(self, self)).toBe(true);
      expect(isEntry(script, self)).toBe(false);
      for (const text of ["", "{", "null", "[]", '"archlang-mcp"', '{ "name": ["archlang-mcp"] }', "{}"]) {
        writeFileSync(join(dir, "package.json"), text);
        expect(isEntry(script, self), text).toBe(false);
      }
      writeFileSync(join(dir, "package.json"), '{ "name": "archlang-mcp" }');
      expect(isEntry(script, self)).toBe(true);
      expect(isEntry(join(dir, "package.json"), self)).toBe(false);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
