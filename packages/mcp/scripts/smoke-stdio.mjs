/**
 * Optional, offline smoke of the npm bin. From the repo root after npm ci:
 *   npm run mcp:build && node packages/mcp/scripts/smoke-stdio.mjs
 * Keep the same process alive across a source error and a successful compile.
 */
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const pkg = new URL("../", import.meta.url);
const root = new URL("../../", pkg);
const read = (dir, path) => readFileSync(new URL(path, dir), "utf8");
const client = new Client({ name: "archlang-stdio-smoke", version: "0" });
const options = { timeout: 5_000 };
let stage = "local build";
let protocolError;
// The SDK reports stray stdout here and can still resolve the next request.
client.onerror = (error) => {
  protocolError ??= `${stage}: ${error}`;
};

async function compile(source) {
  const call = await client.callTool({ name: "compile", arguments: { source } }, undefined, options);
  assert(!call.isError && call.content[0]?.type === "text", "expected a text result from compile");
  return JSON.parse(call.content[0].text);
}

async function smoke() {
  assert(process.argv.length === 2, "usage: node packages/mcp/scripts/smoke-stdio.mjs");
  const shim = JSON.parse(read(pkg, "package.json"));
  const core = JSON.parse(read(root, "package.json"));
  const bin = shim.bin?.["archlang-mcp"];
  assert(bin?.startsWith("dist/"), "expected the archlang-mcp bin in dist/");
  const entry = new URL(bin, pkg);
  const library = new URL(core.exports["."].import, root);
  assert(existsSync(entry) && existsSync(library), "missing bin or core, run npm run mcp:build");
  assert(import.meta.resolve(core.name) === library.href, "the shim must resolve this checkout's core");

  stage = "initialize";
  await client.connect(
    new StdioClientTransport({ command: process.execPath, args: [fileURLToPath(entry)], stderr: "ignore" }),
    options,
  );
  const info = client.getServerVersion();
  assert(info?.name === "archlang" && info.version === shim.version, "wrong server name or package version");

  stage = "tools/list";
  const { tools } = await client.listTools({}, options);
  assert(
    tools.some((tool) => tool.name === "compile"),
    "compile is missing",
  );

  stage = "tools/call compile (incomplete plan)";
  const bad = await compile('plan "Smoke" {');
  assert(bad.ok === false && bad.error_kind === "source" && !("output" in bad), "expected a source error");
  assert(
    bad.diagnostics.some((d) => d.code === "E_PARSE"),
    "missing E_PARSE diagnostic",
  );

  stage = "tools/call compile (valid plan)";
  const good = await compile('plan "Smoke" {\n  room at (0,0) size 4000x3000 label "书房"\n}\n');
  assert(good.ok === true && good.format === "svg", "expected a successful SVG compile");
  assert(good.output.startsWith("<svg") && good.output.includes(">书房</text>"), "missing labelled room in SVG");

  stage = "resources/read archlang://spec";
  const uri = "archlang://spec";
  const { contents } = await client.readResource({ uri }, options);
  // The server falls back to the source tree when a copy is missing. Require the built file too.
  const builtSpec = new URL("dist/spec.llm.md", pkg);
  assert(existsSync(builtSpec), "missing built spec, run npm run mcp:build");
  const spec = readFileSync(builtSpec, "utf8");
  assert(spec.length > 0 && contents[0]?.uri === uri && contents[0].text === spec, "expected the built spec");
}

try {
  await smoke().finally(() => client.close());
  assert(!protocolError, "invalid stdio");
  console.log("smoke-stdio: OK (initialize, tools/list, source error, SVG, archlang://spec)");
} catch (error) {
  const message = protocolError ?? `${stage}: ${error}`;
  console.error(`smoke-stdio: ${message.slice(0, 300)}`);
  process.exitCode = 1;
}
