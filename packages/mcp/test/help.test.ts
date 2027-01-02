/** `archlang-mcp --help`, `-h` and `--version` have an answer, nothing else does. As a process: `packages/mcp/test/short-name-entry.test.ts`. */

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { printedAnswer } from "../src/server.js";

const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as {
  name: string;
  version: string;
  homepage: string;
};
const README = readFileSync(new URL("../README.md", import.meta.url), "utf8");
describe("archlang-mcp answers about itself", () => {
  it("--help and -h say what it is, how to configure it and where to read on", () => {
    const help = printedAnswer(["--help"]) ?? "";
    expect(printedAnswer(["-h"])).toBe(help);
    expect(printedAnswer(["-V"])).toBe(`${pkg.version}\n`);
    expect(printedAnswer(["--version"])).toBe(`${pkg.version}\n`);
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

  it("no argument, or any other, is left to the server", () => {
    for (const argv of [[], ["--verbose"], ["help"], ["--stdio", "--help"]])
      expect(printedAnswer(argv)).toBeUndefined();
  });
});
