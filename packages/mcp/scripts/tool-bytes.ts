/**
 * Report the bytes each MCP server sends every session before any tool runs: the `instructions`
 * of `initialize` and, per tool, its description, input schema and whole `tools/list` entry, for the
 * stdio server (`createServer`, `../src/server.ts`) and the hosted one (`createHostedServer`,
 * `packages/mcp-worker/src/server.ts`). Card AF44 step 1.
 *
 * Run it with
 * `npx tsx --tsconfig packages/mcp/scripts/tsconfig.gen.json packages/mcp/scripts/tool-bytes.ts`;
 * it prints a Markdown report and writes nothing. `packages/mcp/test/tool-bytes.test.ts` holds the
 * totals to a baseline that only goes down. Nothing here is retyped: the tool lists are the servers'
 * own `initialize` and `tools/list` answers over the SDK's in-memory transport, and a byte is a UTF-8
 * byte of the text or of the entry's JSON, as a host receives it.
 */
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { createServer } from "../src/server.js";
import { hostedServer } from "./gen-capabilities.js";

const bytes = (s: string): number => Buffer.byteLength(s, "utf8");

/** One tool's share of a `tools/list` answer. */
export interface ToolBytes {
  name: string;
  description: number;
  inputSchema: number;
  /** The whole entry: name, title, description, schemas, annotations and `_meta`. */
  entry: number;
}

/** What one server sends before any tool call. */
export interface ServerBytes {
  server: "stdio" | "hosted";
  instructions: number;
  tools: ToolBytes[];
  /** The sum of every tool entry. */
  toolsTotal: number;
}

async function measure(server: ServerBytes["server"]): Promise<ServerBytes> {
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  await (server === "stdio" ? createServer() : hostedServer()).connect(serverSide);
  const client = new Client({ name: "tool-bytes", version: "0.0.0" });
  await client.connect(clientSide);
  const instructions = client.getInstructions() ?? "";
  const { tools: listed } = await client.listTools();
  await client.close();
  const tools = listed.map((t) => ({
    name: t.name,
    description: bytes(t.description ?? ""),
    inputSchema: bytes(JSON.stringify(t.inputSchema)),
    entry: bytes(JSON.stringify(t)),
  }));
  return { server, instructions: bytes(instructions), tools, toolsTotal: tools.reduce((n, t) => n + t.entry, 0) };
}

/** Both servers' per-session bytes. */
export async function measureToolBytes(): Promise<ServerBytes[]> {
  return [await measure("stdio"), await measure("hosted")];
}

/** The report, as Markdown. */
export function renderReport(servers: readonly ServerBytes[]): string {
  const out: string[] = ["# MCP bytes per session", ""];
  for (const s of servers) {
    out.push(
      `## ${s.server}: ${s.tools.length} tools, ${s.toolsTotal} bytes of tools/list, ${s.instructions} bytes of instructions`,
      "",
      "| tool | description | input schema | entry |",
      "|---|---:|---:|---:|",
      ...s.tools.map((t) => `| \`${t.name}\` | ${t.description} | ${t.inputSchema} | ${t.entry} |`),
      "",
    );
  }
  return out.join("\n");
}

if (process.argv[1]?.replace(/\\/g, "/").endsWith("packages/mcp/scripts/tool-bytes.ts"))
  process.stdout.write(renderReport(await measureToolBytes()));
