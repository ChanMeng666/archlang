/** `archlang-mcp --help`, `-h` and `--version` answer and end; anything else is the stdio server, unchanged. */

import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";
import { printedAnswer } from "../src/server.js";

const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as {
  name: string;
  version: string;
  homepage: string;
};
const README = readFileSync(new URL("../README.md", import.meta.url), "utf8");
const TSX = pathToFileURL(createRequire(import.meta.url).resolve("tsx")).href;
const SERVER = fileURLToPath(new URL("../src/server.ts", import.meta.url));

const INITIALIZE = JSON.stringify({
  jsonrpc: "2.0",
  id: 1,
  method: "initialize",
  params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "t", version: "0" } },
});

/** The bin as its own process. Its stdin stays open until it has printed a line, so an answer cannot be the input's end. */
function bin(args: string[], input = ""): Promise<{ code: number | null; out: string; err: string }> {
  return new Promise((done, fail) => {
    const child = spawn(process.execPath, ["--import", TSX, SERVER, ...args]);
    let out = "";
    let err = "";
    child.stdout.setEncoding("utf8").on("data", (s: string) => {
      out += s;
      // A server ends when its input does; an answer must end by itself, so its input is left open.
      if (input && out.endsWith("\n")) child.stdin.end();
    });
    child.stderr.setEncoding("utf8").on("data", (s: string) => {
      err += s;
    });
    child.on("error", fail).on("close", (code) => done({ code, out, err }));
    if (input) child.stdin.write(`${input}\n`);
  });
}

describe("archlang-mcp answers about itself", { timeout: 30_000 }, () => {
  it("--help and -h say what it is, how to configure it and where to read on", () => {
    const help = printedAnswer(["--help"]) ?? "";
    expect(printedAnswer(["-h"])).toBe(help);
    expect(help).toContain("waits for a client");
    expect(help).toContain(pkg.homepage);
    expect(help).toContain(pkg.version);
    // The two ways to configure it are the README's own.
    const command = /^ {2}(claude mcp add .+)$/m.exec(help)?.[1];
    expect(README).toContain(`\n${command}\n`);
    const json = JSON.parse(/^ {2}\{\n[\s\S]+?^ {2}\}$/m.exec(help)?.[0] ?? "null");
    expect(json).toEqual({ mcpServers: { archlang: { command: "npx", args: ["-y", pkg.name] } } });
    expect(README.replace(/\s+/g, "")).toContain(JSON.stringify(json));
  });

  it("the process prints it, or the version, and ends with 0 though its input stays open", async () => {
    const [help, version] = await Promise.all([bin(["--help"]), bin(["--version"])]);
    expect(help).toEqual({ code: 0, out: printedAnswer(["--help"]), err: "" });
    expect(version).toEqual({ code: 0, out: `${pkg.version}\n`, err: "" });
  });

  it("no argument, or any other, is the server: stdout is the one reply and nothing else", async () => {
    for (const argv of [[], ["--verbose"], ["help"], ["--stdio", "--help"]])
      expect(printedAnswer(argv)).toBeUndefined();
    const [plain, other] = await Promise.all([bin([], INITIALIZE), bin(["--verbose"], INITIALIZE)]);
    expect(other).toEqual(plain);
    expect([plain.code, plain.err]).toEqual([0, ""]);
    const lines = plain.out.split("\n");
    expect(lines).toHaveLength(2);
    expect(JSON.parse(lines[0]!)).toMatchObject({ id: 1, result: { serverInfo: { version: pkg.version } } });
  });
});
