// Simulate an incomplete local installation in this process only (Node >=22.15).
// Node supplies the real module resolution error. No package files are moved.
import { strict as assert } from "node:assert";
import { registerHooks } from "node:module";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { createServer } from "../packages/mcp/dist/server.js";
const client = new Client({ name: "local-install-check", version: "1" });
const server = createServer();
const [a, b] = InMemoryTransport.createLinkedPair();
await Promise.all([server.connect(a), client.connect(b)]);
const hook = registerHooks({
  resolve(name, context, next) {
    return next(name === "@chanmeng666/archlang/link" ? "./absent-link.js" : name, context);
  },
});
try {
  const response = await client.callTool({ name: "link", arguments: { source: 'plan "P" {}' } });
  const data = JSON.parse(response.content[0].text);
  const localPath = data.error?.includes(process.cwd());
  console.log({ ok: data.ok, kind: data.error_kind, localPath, importer: data.error?.includes("dist/server.js") });
  assert.equal(data.error_kind, "environment");
  assert(localPath);
} finally {
  hook.deregister();
  await client.close();
  await server.close();
}
