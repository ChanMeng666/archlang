/**
 * Optional, offline smoke of the npm bin. From the repo root after npm ci:
 *   npm run mcp:build && node packages/mcp/scripts/smoke-stdio.mjs
 * Keep the same process alive across a source error and a successful compile.
 */
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync, readFileSync, realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { getDefaultEnvironment } from "@modelcontextprotocol/sdk/client/stdio.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";

const pkg = new URL("../", import.meta.url);
const root = new URL("../../", pkg);
const read = (dir, path) => readFileSync(new URL(path, dir), "utf8");
const canonical = (url) => realpathSync.native(fileURLToPath(url));
const client = new Client({ name: "archlang-stdio-smoke", version: "0" });
const options = { timeout: 5_000 };
const stderr = Buffer.alloc(1024);
let stderrBytes = 0;
let stage = "local build";
let failure;
// The SDK reports stray stdout here and can still resolve the next request.
function fail(error) {
  failure ??= `${stage}: ${error}`.slice(0, 300);
}
client.onerror = fail;

async function compile(source) {
  const call = await client.callTool({ name: "compile", arguments: { source } }, undefined, options);
  assert(!call.isError && call.content[0]?.type === "text", "expected a text result from compile");
  return JSON.parse(call.content[0].text);
}

function localBuild() {
  assert(process.argv.length === 2, "usage: node packages/mcp/scripts/smoke-stdio.mjs");
  assert(
    typeof import.meta.resolve === "function",
    "import.meta.resolve is unavailable. Use Node 18.19+ on 18.x, or Node 20.6 or later.",
  );
  const shim = JSON.parse(read(pkg, "package.json"));
  const core = JSON.parse(read(root, "package.json"));
  const bin = shim.bin?.["archlang-mcp"];
  assert(bin?.startsWith("dist/"), "expected the archlang-mcp bin in dist/");
  const entry = new URL(bin, pkg);
  const library = new URL(core.exports["."].import, root);
  assert(existsSync(entry) && existsSync(library), "missing bin or core, run npm run mcp:build");
  const resolved = canonical(import.meta.resolve(core.name));
  assert(resolved === canonical(library), "the shim must resolve this checkout's core");
  return { entry, shim };
}

async function smoke(transport, shim) {
  stage = "initialize";
  await client.connect(transport, options);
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

async function run() {
  const { entry, shim } = localBuild();
  // StdioClientTransport hides the exit status and may kill a stuck bin itself. Use the
  // SDK's stream transport with the child's pipes so we can observe shutdown through EOF.
  const child = spawn(process.execPath, [fileURLToPath(entry)], { env: getDefaultEnvironment(), windowsHide: true });
  const transport = new StdioServerTransport(child.stdout, child.stdin);
  child.on("error", fail);
  child.stdin.on("error", fail);
  child.stdout.on("error", fail);
  child.stderr.on("error", fail);
  child.stderr.on("data", (chunk) => {
    if (stderrBytes < stderr.length) chunk.copy(stderr, stderrBytes);
    stderrBytes += chunk.length;
  });
  // The SDK consumes complete lines. A partial line stays buffered even after a valid reply.
  let partial = false;
  child.stdout.on("data", (chunk) => {
    partial = chunk.at(-1) !== 0x0a;
  });
  const closed = new Promise((resolve) => {
    child.once("close", (code, signal) => {
      if (code !== 0) fail(signal ? `bin killed by ${signal}` : `bin exited with code ${code}`);
      if (partial) fail("unterminated stdout at EOF");
      // Reject an outstanding request immediately if the bin died mid-exchange.
      resolve(client.close());
    });
  });
  try {
    await smoke(transport, shim);
    stage = "shutdown";
  } catch (error) {
    fail(error);
  } finally {
    child.stdin.end();
    const timer = setTimeout(() => {
      fail("bin did not close within 2 s of stdin EOF");
      child.kill("SIGKILL");
      // A descendant can keep the pipes open even after the bin has exited.
      child.stdout.destroy();
      child.stderr.destroy();
    }, 2_000);
    await closed;
    clearTimeout(timer);
  }
}

await run().catch(fail);
if (failure) {
  console.error(`smoke-stdio: ${failure}`);
  if (stderrBytes) {
    const suffix = stderrBytes > stderr.length ? " (truncated)" : "";
    console.error(`bin stderr${suffix}: ${JSON.stringify(stderr.toString("utf8", 0, stderrBytes))}`);
  }
  process.exitCode = 1;
} else {
  console.log("smoke-stdio: OK (initialize, tools/list, source error, SVG, archlang://spec)");
}
