// Run from the repository root after building all three packages. No sockets.
import { spawn, spawnSync } from "node:child_process";
import { createInterface } from "node:readline";
import { deflateRawSync } from "node:zlib";
import worker from "../packages/mcp-worker/dist/worker.js";

export const payload = (source) => deflateRawSync(Buffer.from(source)).toString("base64url");
export const message = (name, args, id = 1) => ({
  jsonrpc: "2.0",
  id,
  method: "tools/call",
  params: { name, arguments: args },
});
export function request(path, init = {}, env = {}) {
  return worker.fetch(new Request("https://local.invalid" + path, init), env, { waitUntil() {} });
}
export function post(path, body, type = "application/json", env = {}) {
  return request(
    path,
    {
      method: "POST",
      body,
      headers: { "content-type": type, accept: "application/json, text/event-stream" },
    },
    env,
  );
}
export const rpc = (msg, env) => post("/mcp", JSON.stringify(msg), "application/json", env);
function unpack(reply) {
  if (reply.error) return { rpcError: reply.error };
  const { content, isError } = reply.result;
  const raw = content.find((c) => c.type === "text").text;
  try {
    const result = JSON.parse(raw);
    if (isError) result.isError = true;
    return result;
  } catch {
    if (isError) return { schemaError: raw };
    throw new Error("Unexpected non-JSON result: " + raw.slice(0, 120));
  }
}
export async function hosted(name, args) {
  const res = await rpc(message(name, args));
  const reply = await res.json();
  if (!reply.result && !reply.error) throw new Error(JSON.stringify(reply).slice(0, 200));
  return unpack(reply);
}

// The actual executable, including the SDK's newline framing and schema validation.
// Keep one request in flight to bound memory at the stdio byte limit.
export async function withStdio(run) {
  const child = spawn(process.execPath, ["packages/mcp/dist/server.js"], {
    stdio: ["pipe", "pipe", "inherit"],
  });
  const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]();
  let id = 0;
  async function send(msg) {
    const timer = setTimeout(() => child.kill(), 20000);
    try {
      child.stdin.write(JSON.stringify(msg) + "\n");
      const line = await lines.next();
      if (line.done) throw new Error("stdio closed or timed out at id " + msg.id);
      const reply = JSON.parse(line.value);
      if (reply.id !== msg.id) throw new Error("Unexpected stdio id");
      return reply;
    } finally {
      clearTimeout(timer);
    }
  }
  try {
    const init = await send({
      jsonrpc: "2.0",
      id: ++id,
      method: "initialize",
      params: {
        protocolVersion: "2025-03-26",
        capabilities: {},
        clientInfo: { name: "local-review", version: "1" },
      },
    });
    if (!init.result) throw new Error("stdio initialization failed");
    child.stdin.write('{"jsonrpc":"2.0","method":"notifications/initialized"}\n');
    return await run(async (name, args) => unpack(await send(message(name, args, ++id))));
  } finally {
    child.stdin.end();
    child.kill();
  }
}

export function cli(command, source, ...flags) {
  const r = spawnSync(process.execPath, ["dist/cli.js", command, "-", ...flags], {
    input: source,
    encoding: "utf8",
    timeout: 15000,
    maxBuffer: 32 * 1024 * 1024,
  });
  if (r.error) throw r.error;
  if (r.signal) throw new Error("CLI signal " + r.signal);
  return { status: r.status, out: r.stdout, err: r.stderr };
}
export const cliJson = (command, source, ...flags) => JSON.parse(cli(command, source, "--json", ...flags).out);
