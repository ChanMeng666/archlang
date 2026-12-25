/**
 * Generate `packages/mcp/capabilities.md`, the `archlang://capabilities` resource: every tool both
 * servers serve and the tools only the hosted one adds, every CLI command no tool serves, the export
 * formats, what ArchLang does not do, the limits, and the authoring loop. Run with
 * `npm run gen:mcp-capabilities`. Both servers serve the same text.
 *
 * Nothing in it is retyped. The shared tools are `tools/list` of a server built by `registerTools`
 * (`../src/tools.ts`), in registration order, with each tool's title, annotations and `compile`'s
 * format enum; the hosted-only tools are what `tools/list` of `createHostedServer`
 * (`packages/mcp-worker/src/server.ts`) adds to them, with their own titles and descriptions; the
 * CLI half is `buildManifest()` (`src/manifest.ts`) and `EXPORT_FORMATS`; the budgets are the
 * error catalogue's `*_LIMIT` codes with their messages, and the hosted caps are the Worker's own
 * constants (`packages/mcp-worker/src/limits.ts`), its CPU limit (`limits.cpu_ms` in its
 * `wrangler.jsonc`) and the npm server's `STDIO_SOURCE_CAP_BYTES`, its png sentence, its own `compile` format enum
 * and `server.json`'s remote; the
 * loop is the numbered lines of `INSTRUCTIONS`; the two guide links are the docs pages' own H1s, at
 * the route `docs-site/sync-docs.mjs`'s `PAGES` table gives them under the root package's
 * `homepage`; the codes `fix` resolves are `fixableCodes()` (`src/fixable-codes.ts`), a table of the
 * fix producers, held to their source by a test (`test/fixable-codes.test.ts`), with each two-tier
 * row's `when`. Only the headings and the sentences that join the lists are written here.
 *
 * The page is loaded into an assistant's context, so it describes and never instructs: it names
 * the command-line tool and its commands, and where its install page is, but never tells the
 * assistant to run a shell command, the CLI or npx (MCP Directory review); a budget or a code is
 * pointed to the `explain` tool.
 *
 * The generator runs from source under tsx with `tsconfig.gen.json`, which maps the core's package
 * name (and its `./share` subpath, which the Worker's limits read) to the core's source (as
 * `vitest.config.ts` does), so it needs no `npm run build`.
 * `packages/mcp/test/capabilities.test.ts` regenerates it in memory and compares it with the
 * committed file; `check:drift` runs it too.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  type Applicability,
  buildManifest,
  ERROR_CATALOG,
  EXPORT_FORMATS,
  LINT_CATEGORIES,
  LINT_CATEGORY_MEANINGS,
  LINT_CODE_CATEGORIES,
} from "@chanmeng666/archlang";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { MCP_PER_PERIOD, RATE_PERIOD_SECONDS, SOURCE_CAP_BYTES } from "../../mcp-worker/src/limits.js";
import { createHostedServer, PNG_HOSTED } from "../../mcp-worker/src/server.js";
import { type FixStage, fixableCodes } from "../../../src/fixable-codes.js";
import {
  INSTRUCTIONS,
  LINK_DXF_SENTENCE,
  RESOURCE_DEFS,
  type ResourceName,
  registerTools,
  STDIO_SOURCE_CAP_BYTES,
} from "../src/tools.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, "..", "..", "..");
/** The committed artifact, repo-relative. */
export const CAPABILITIES_PATH = "packages/mcp/capabilities.md";
/** The two guides the resource points to (card RM5.1): reading an image, and editing one room. */
export const GUIDES = ["docs/from-an-image.md", "docs/edit-one-room.md"] as const;

const read = (rel: string): string => readFileSync(resolve(REPO, rel), "utf8").replace(/\r\n/g, "\n");

interface ListedTool {
  name: string;
  title?: string;
  description?: string;
  annotations?: { readOnlyHint?: boolean; openWorldHint?: boolean; destructiveHint?: boolean };
  inputSchema: { properties?: Record<string, { enum?: unknown[]; description?: string }> };
}

/** `tools/list` of a server, as a host sees it. */
export async function listToolsOf(server: McpServer): Promise<ListedTool[]> {
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  await server.connect(serverSide);
  const client = new Client({ name: "gen-capabilities", version: "0.0.0" });
  await client.connect(clientSide);
  const { tools } = await client.listTools();
  await client.close();
  return tools as unknown as ListedTool[];
}

/** The shared registry: what both servers register through `registerTools`. */
export function sharedServer(): McpServer {
  const server = new McpServer({ name: "archlang", version: "0.0.0" });
  registerTools(server, { loadLinks: async () => ({ ok: false, error: "not loaded by the generator" }) });
  return server;
}

/** The hosted server's endpoint: the registry entry's one remote. */
export function hostedUrl(): string {
  const remotes = (JSON.parse(read("packages/mcp/server.json")) as { remotes?: Array<{ url: string }> }).remotes;
  const url = remotes?.[0]?.url;
  if (!url) throw new Error("packages/mcp/server.json declares no remote");
  return url;
}

/** The CPU time the platform allows one request to the hosted server, in seconds (`limits.cpu_ms`). */
export function hostedCpuSeconds(): number {
  // `//` line comments removed; none sits inside a string.
  const config = JSON.parse(read("packages/mcp-worker/wrangler.jsonc").replace(/^\s*\/\/.*$/gm, "")) as {
    limits?: { cpu_ms?: unknown };
  };
  const ms = config.limits?.cpu_ms;
  if (typeof ms !== "number") throw new Error("packages/mcp-worker/wrangler.jsonc sets no limits.cpu_ms");
  return ms / 1000;
}

/** The hosted Worker's server, with placeholder assets: only its tool list is read. */
export function hostedServer(): McpServer {
  const resources = Object.fromEntries(RESOURCE_DEFS.map(([name]) => [name, ""])) as Record<ResourceName, string>;
  return createHostedServer(new URL(hostedUrl()).origin, {
    resources,
    viewerHtml: "",
    version: "0.0.0",
    renderVersion: "0",
  });
}

/** A catalogued code, refused when the catalogue does not have it (never a typed-in code). */
function catalogued(code: string): string {
  if (!(code in ERROR_CATALOG)) throw new Error(`${code} is not in the error catalogue`);
  return code;
}

/** A docs page's public URL and H1, from the docs site's `PAGES` table and the page itself. */
function guide(rel: string): { title: string; url: string } {
  const sync = read("docs-site/sync-docs.mjs");
  const row = new RegExp(`\\[\\s*"${rel.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}"\\s*,\\s*"([^"]+)\\.md"\\s*\\]`).exec(
    sync,
  );
  if (!row) throw new Error(`${rel} has no row in the PAGES table of docs-site/sync-docs.mjs`);
  const title = /^# (.+)$/m.exec(read(rel))?.[1];
  if (!title) throw new Error(`${rel} has no H1`);
  const home = (JSON.parse(read("package.json")) as { homepage: string }).homepage.replace(/\/$/, "");
  return { title, url: `${home}/${row[1]}` };
}

/** The first sentence of a page's first paragraph after its H1. */
function firstSentence(rel: string): string {
  const body = read(rel)
    .split("\n# ")[0]!
    .replace(/^# .+\n+/, "");
  const para = body.split(/\n\s*\n/)[0]!.replace(/\s*\n\s*/g, " ");
  const m = /^.+?[.!?](?=\s|$)/.exec(para);
  if (!m) throw new Error(`${rel}: no first sentence`);
  return m[0];
}

const ids = (xs: readonly string[], separator = ", "): string => xs.map((x) => `\`${x}\``).join(separator);

/** What each applicability means to `fix`, joined to its group of codes. */
const APPLIES: Record<Applicability, (unsafe: string) => string> = {
  "machine-applicable": () => "applied by default",
  "maybe-incorrect": (unsafe) => `applied only with ${unsafe}`,
  "has-placeholders": () => "never applied (the edit holds a `<…>` to fill in)",
  unspecified: () => "never applied",
};

/** The stages whose fixes the `fix` tool reads: all of them, as `archlang fix` does. A code whose
 *  stage is not here is marked CLI. */
const TOOL_STAGES: readonly FixStage[] = ["compile", "lint", "fix"];

/** The "What `fix` resolves" lines: every code a fix producer declares, by applicability. */
function fixLines(fixTool: ListedTool | undefined, invoke: string, fixFlags: readonly string[]): string[] {
  if (!fixTool) throw new Error("no `fix` tool: reword the section on what it resolves");
  if (!fixTool.inputSchema.properties?.unsafe) throw new Error("the `fix` tool has no `unsafe` argument");
  if (!fixFlags.includes("--unsafe")) throw new Error(`\`${invoke} fix\` has no --unsafe flag`);
  const unsafe = `\`unsafe:true\` (\`${invoke} fix --unsafe\`)`;
  const groups = fixableCodes();
  if (groups.length === 0) throw new Error("no fix producer declares a code");
  const note = (c: { stage: FixStage; when?: string }): string => {
    const parts = [...(TOOL_STAGES.includes(c.stage) ? [] : ["CLI"]), ...(c.when !== undefined ? [c.when] : [])];
    return parts.length > 0 ? ` (${parts.join("; ")})` : "";
  };
  return [
    `\`fix\` resolves the codes below; any other code is edited by hand (the \`explain\` tool says how). The \`fix\` tool reads \`compile\`'s and \`lint\`'s diagnostics, as \`${invoke} fix\` does, and proves the same \`while\` rewrites. A code in two groups says when its edit takes each.`,
    "",
    ...groups.map(
      (g) =>
        `- \`${g.applicability}\`, ${APPLIES[g.applicability](unsafe)}: ${g.codes
          .map((c) => `\`${c.code}\`${note(c)}`)
          .join(", ")}`,
    ),
  ];
}

/** The resource's exact text (LF, one trailing newline). */
export async function renderCapabilities(): Promise<string> {
  const tools = await listToolsOf(sharedServer());
  const hosted = await listToolsOf(hostedServer());
  const manifest = buildManifest("0.0.0");
  const invoke = manifest.invoke;
  const toolNames = new Set(tools.map((t) => t.name));
  const hostedOnly = hosted.filter((t) => !toolNames.has(t.name));
  const missing = tools.filter((t) => !hosted.some((h) => h.name === t.name));
  if (missing.length > 0) throw new Error(`the hosted server lacks ${missing.map((t) => t.name).join(", ")}`);

  // Where a DXF download comes from over MCP: read from the two `link` definitions, never assumed.
  const describesDxf = (list: typeof tools) =>
    list.find((t) => t.name === "link")?.description?.includes(LINK_DXF_SENTENCE) === true;
  if (!describesDxf(hosted) || describesDxf(tools))
    throw new Error("only the hosted `link` is expected to describe a DXF download: reword the dxf line");

  const compile = tools.find((t) => t.name === "compile");
  const viaCompile = (compile?.inputSchema.properties?.format?.enum ?? []).map(String);
  if (viaCompile.length === 0) throw new Error("compile declares no format enum");
  // The hosted server's `compile` offers only what it can draw: read its own enum, never assume it.
  const hostedCompile = hosted.find((t) => t.name === "compile");
  const strict = compile?.inputSchema.properties?.strict?.description;
  if (!strict || hostedCompile?.inputSchema.properties?.strict?.description !== strict)
    throw new Error("both compile tools must describe their strict argument");
  const viaHosted = (hostedCompile?.inputSchema.properties?.format?.enum ?? []).map(String);
  if (viaHosted.length === 0) throw new Error("the hosted compile declares no format enum");
  const npmOnly = viaCompile.filter((id) => !viaHosted.includes(id));
  if (viaHosted.some((id) => !viaCompile.includes(id)))
    throw new Error("the hosted compile offers a format the npm server lacks: reword the formats line");
  if (npmOnly.some((id) => id !== "png"))
    throw new Error(`only png is missing on the hosted server, not ${ids(npmOnly)}: reword the formats line`);
  if (!tools.some((t) => t.name === "explain")) throw new Error("no `explain` tool: reword the lines that point to it");
  const cliGuide = guide("docs/cli-reference.md");
  const corePkg = (JSON.parse(read("package.json")) as { name: string }).name;
  const outsideMcp = EXPORT_FORMATS.map((f) => f.id).filter((id) => !viaCompile.includes(id));
  const optional = EXPORT_FORMATS.filter((f) => !f.zeroDep);

  const readOnly = hosted.every(
    (t) =>
      t.annotations?.readOnlyHint === true &&
      t.annotations.destructiveHint === false &&
      t.annotations.openWorldHint === false,
  );
  if (!readOnly) throw new Error("a tool is no longer read-only and closed-world: reword the line that says so");

  const fixFlags = manifest.commands.find((c) => c.name === "fix")?.flags.map((f) => f.flag) ?? [];
  const fixes = fixLines(
    tools.find((t) => t.name === "fix"),
    invoke,
    fixFlags,
  );

  const loop = INSTRUCTIONS.split("\n").filter((l) => /^\d+\. /.test(l));
  if (loop.length === 0) throw new Error("INSTRUCTIONS has no numbered loop");

  const [image, oneRoom] = GUIDES.map(guide) as [{ title: string; url: string }, { title: string; url: string }];

  // Every budget and cap the catalogue names a `*_LIMIT` code for, with its message.
  const budgets = Object.keys(ERROR_CATALOG)
    .filter((c) => /^[EW]_\w+_LIMIT$/.test(c))
    .sort();
  if (budgets.length === 0) throw new Error("the error catalogue has no *_LIMIT code");

  const lines = [
    "# What ArchLang can and cannot do",
    "",
    "ArchLang compiles `.arch` text to floor-plan drawings and checks them. This page is generated from the tool list both MCP servers serve and the CLI manifest.",
    "",
    `## Tools on both servers (${tools.length})`,
    "",
    ...tools.map((t) => `- \`${t.name}\`: ${t.title ?? ""}`.trimEnd()),
    "",
    ...(hostedOnly.length > 0
      ? [
          `The hosted server (${hostedUrl()}) adds:`,
          "",
          ...hostedOnly.map((t) => `- \`${t.name}\`: ${t.title ?? ""}. ${t.description ?? ""}`.trimEnd()),
          "",
        ]
      : []),
    "## The loop",
    "",
    ...loop,
    "",
    `- ${image.title}: ${image.url}`,
    `- ${oneRoom.title}: ${oneRoom.url}`,
    "",
    "## What `fix` resolves",
    "",
    ...fixes,
    "",
    "## Lint confidence categories",
    "",
    "Each `lint` warning code has one, declared by its rule; `explain` returns it as `category`. A diagnostic does not carry it.",
    "",
    ...LINT_CATEGORIES.map((k) => {
      const n = Object.values(LINT_CODE_CATEGORIES).filter((v) => v === k).length;
      return `- \`${k}\` (${n} codes): ${LINT_CATEGORY_MEANINGS[k]}`;
    }),
    "",
    "## Export formats",
    "",
    ...EXPORT_FORMATS.map((f) => {
      const dependency = f.zeroDep ? "no dependency" : `needs the optional \`${f.optionalDep}\``;
      if (viaCompile.includes(f.id)) return `- \`${f.id}\`: ${dependency}`;
      if (f.id === "dxf")
        return `- \`${f.id}\`: CLI, library (\`toDxf()\`), playground download, or a hosted download URL (the hosted server's \`link\` returns it as \`dxf.url\`; the npm server's does not), ${dependency}`;
      if (f.id === "pdf")
        return `- \`${f.id}\`: vector PDF from the CLI or Node.js library (\`toPdf()\`) ${dependency}. The playground download is the same vector PDF, made in the browser; a plan with text its one font lacks (CJK) is saved there as a picture.`;
      throw new Error(`Describe the export paths for ${f.id} outside MCP`);
    }),
    "",
    npmOnly.length === 0
      ? `\`compile\` returns ${ids(viaCompile)}${viaCompile.includes("png") ? " (`png` only where its optional renderer is installed)" : ""}.`
      : `\`compile\` returns ${ids(viaCompile)} on the npm server (\`png\` only where its optional renderer is installed), and ${ids(viaHosted)} on the hosted server.`,
    "",
    `\`compile\` also accepts \`strict\`. ${strict}`,
    "",
    "## What it does not do",
    "",
    `- ${firstSentence(GUIDES[0])} Text is the only input; the first guide above says how an assistant that sees images writes the text.`,
    `- No tool writes a file or reaches anything outside the server: each returns text${viaCompile.includes("png") ? " (or, for `png`, an image)" : ""}.`,
    ...(outsideMcp.length > 0 ? [`- The MCP \`compile\` tool does not return ${ids(outsideMcp, " or ")}.`] : []),
    ...(optional.length > 0
      ? [
          `- In Node.js, ${ids(
            optional.map((f) => f.id),
            " and ",
          )} each need an optional dependency the zero-dependency core does not install.`,
        ]
      : []),
    `- ${PNG_HOSTED.charAt(0).toUpperCase()}${PNG_HOSTED.slice(1)}`,
    "",
    "## Limits",
    "",
    "- The compiler's work is counted, never timed: past a budget it stops with a catalogued code, and the `explain` tool gives its numbers:",
    ...budgets.map((c) => `  - \`${c}\`: ${ERROR_CATALOG[c]!.message}`),
    `- The hosted server refuses any one tool argument over ${SOURCE_CAP_BYTES / 1024} KB with \`${catalogued("E_INPUT_TOO_LARGE")}\` before compiling anything, and an address that sends more than ${MCP_PER_PERIOD} requests in ${RATE_PERIOD_SECONDS} s gets \`${catalogued("E_RATE_LIMITED")}\`. The npm server refuses a plan argument over ${STDIO_SOURCE_CAP_BYTES / 1024 / 1024} MiB the same way, before parsing it, and has no request cap. The CLI has neither.`,
    `- The platform the hosted server runs on limits a request to about ${hostedCpuSeconds()} s of CPU time and can end one that goes over with an error of its own, not a catalogued code. The npm server and the CLI have no such limit.`,
    "",
    "## CLI commands no tool serves",
    "",
    `The command-line tool \`${invoke}\` (the npm package \`${corePkg}\`, installed separately; ${cliGuide.title}: ${cliGuide.url}) also has these commands, which no MCP tool serves:`,
    "",
    ...manifest.commands.filter((c) => !toolNames.has(c.name)).map((c) => `- \`${invoke} ${c.name}\`: ${c.summary}`),
    "",
  ];
  return lines.join("\n");
}

async function main(): Promise<void> {
  const text = await renderCapabilities();
  writeFileSync(resolve(REPO, CAPABILITIES_PATH), text);
  process.stdout.write(`✓ generated ${CAPABILITIES_PATH} (${Buffer.byteLength(text)} bytes)\n`);
}

// Only write when run directly (the drift test imports `renderCapabilities`).
if (process.argv[1]?.replace(/\\/g, "/").endsWith("packages/mcp/scripts/gen-capabilities.ts")) await main();
