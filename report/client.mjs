// A minimal stdio MCP client (no SDK): the local server only, newline-delimited JSON-RPC.
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
const SERVER = process.env.ARCH_MCP ?? fileURLToPath(new URL("../packages/mcp/dist/server.js", import.meta.url));
export async function connect() {
  const p = spawn(process.execPath, [SERVER], { stdio: ["pipe", "pipe", "inherit"] });
  const waiting = new Map();
  let buf = "",
    next = 1;
  p.stdout.setEncoding("utf8");
  p.stdout.on("data", (d) => {
    buf += d;
    for (let i = buf.indexOf("\n"); i >= 0; i = buf.indexOf("\n")) {
      const m = JSON.parse(buf.slice(0, i));
      buf = buf.slice(i + 1);
      waiting.get(m.id)?.(m);
      waiting.delete(m.id);
    }
  });
  const rpc = (method, params) =>
    new Promise((ok) => {
      const id = next++;
      waiting.set(id, ok);
      p.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id, method, params })}\n`);
    });
  const init = await rpc("initialize", {
    protocolVersion: "2025-06-18",
    capabilities: {},
    clientInfo: { name: "probe", version: "0" },
  });
  p.stdin.write('{"jsonrpc":"2.0","method":"notifications/initialized"}\n');
  let calls = 0;
  return {
    init: init.result,
    rpc,
    get calls() {
      return calls;
    },
    /** The parsed JSON of a tool's text block (or the raw result when it is not JSON). */
    async call(name, args) {
      calls++;
      const r = await rpc("tools/call", { name, arguments: args });
      if (r.error) return { rpc_error: r.error };
      const t = r.result.content?.find((c) => c.type === "text")?.text;
      try {
        const j = JSON.parse(t);
        if (r.result.isError) j.isError = true;
        return j;
      } catch {
        return { text: t, raw: r.result };
      }
    },
    close() {
      p.stdin.end();
      p.kill();
    },
  };
}
