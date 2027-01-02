/**
 * ArchLang MCP server — a thin stdio Model Context Protocol shim over the
 * `@chanmeng666/archlang` LIBRARY (never a subprocess of the CLI). Every tool
 * wraps one pure, exported function; the core stays zero-dependency — the MCP SDK
 * lives ONLY in this package.
 *
 * Positioning (ADR 0012): the agent-native `archlang` CLI remains the primary
 * interface — it costs nothing in an agent's context window until it is called,
 * whereas an MCP tool schema sits in the window permanently. This server exists so
 * MCP-speaking hosts can *discover* ArchLang through the registry; it is the
 * discoverability channel, not a replacement for the CLI.
 *
 * This file is the stdio host: it reads the six resources from disk and starts the stdio
 * transport. The tools themselves live in `tools.ts`, which the hosted HTTP Worker
 * (`packages/mcp-worker`) registers too.
 */
import { existsSync, readFileSync, realpathSync } from "node:fs";
import { basename, dirname, resolve } from "node:path";
import type { Readable, Writable } from "node:stream";
import { fileURLToPath } from "node:url";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  INSTRUCTIONS,
  JSON_PAGES_NEED_NEWER_CORE,
  type LinkUnavailable,
  PNG_NEEDS_NEWER_CORE,
  pngDependencyDiagnostic,
  type PlanLinksModule,
  registerResources,
  registerTools,
  STDIO_SOURCE_CAP_BYTES,
} from "./tools.js";

export {
  INSTRUCTIONS,
  JSON_PAGES_NEED_NEWER_CORE,
  type LinkUnavailable,
  PNG_NEEDS_NEWER_CORE,
  pngDependencyDiagnostic,
};

const HERE = dirname(fileURLToPath(import.meta.url));
// Repo root when the server runs from src/ (tests); irrelevant but harmless from dist/.
const REPO = resolve(HERE, "..", "..", "..");

/** Read a shipped resource: flat next to the built server (dist/), else the repo tree. */
function readResource(flat: string, repoRel: string): string {
  for (const p of [resolve(HERE, flat), resolve(REPO, repoRel)]) {
    if (existsSync(p)) return readFileSync(p, "utf8");
  }
  return `(${flat} not found — run \`npm run mcp:build\`)`;
}

/**
 * This shim's own version, for the MCP handshake — **derived, never retyped**. It was a
 * hardcoded literal through 0.2.1–0.2.2, so the published server introduced itself as
 * "0.2.0" and a host had no reliable way to tell which shim it was talking to. Mirrors the
 * core's `readVersion()` (`src/cli/io.ts`): `../package.json` resolves from both `dist/`
 * (the packed artifact — npm always includes package.json) and `src/` (the tests).
 */
function readShimField(pick: (pkg: any) => unknown, fallback: string): string {
  for (const rel of ["../package.json", "../../package.json"]) {
    const p = resolve(HERE, rel);
    if (existsSync(p)) {
      try {
        const v = pick(JSON.parse(readFileSync(p, "utf8")));
        if (typeof v === "string") return v;
      } catch {
        /* fall through to the next candidate */
      }
    }
  }
  return fallback;
}
export const SHIM_VERSION = readShimField((pkg) => pkg.version, "0.0.0");

/**
 * The core this shim was released against, from its own dependency range (`^1.x.y` → `1.x.y`).
 * The lockstep test holds that range to the core that first exports `./link`, so this is the
 * version to name when an older core is installed under the shim.
 */
const CORE_MIN = readShimField((pkg) => pkg.dependencies?.["@chanmeng666/archlang"], "").replace(/^[\^~]/, "");

/**
 * Load the share-link minter on first use, not at startup. The rest of the server needs only the
 * core's main entry, so a host that resolved an older core without `./link` keeps ten working
 * tools and gets this as data from `link`, instead of a server that dies at load.
 *
 * Two failures are data, told apart by Node's error code: `ERR_PACKAGE_PATH_NOT_EXPORTED` is a
 * core too old to export `./link` (the fix is a newer core), `ERR_MODULE_NOT_FOUND` is a core that
 * exports it but whose file is missing (the fix is a reinstall). Anything else is a bug and throws.
 */
export async function loadPlanLinks(
  importer: () => Promise<typeof import("@chanmeng666/archlang/link")> = () => import("@chanmeng666/archlang/link"),
): Promise<PlanLinksModule | LinkUnavailable> {
  let entry = "link";
  try {
    const link = await importer();
    entry = "share";
    const { SHARE_INFLATE_CAP_BYTES } = await import("@chanmeng666/archlang/share");
    return { ...link, SHARE_INFLATE_CAP_BYTES };
  } catch (e) {
    const { code } = e as { code?: unknown };
    if (code === "ERR_PACKAGE_PATH_NOT_EXPORTED") {
      const need = CORE_MIN ? ` >= ${CORE_MIN}` : ` with the ./${entry} export`;
      return {
        ok: false,
        error: `link needs @chanmeng666/archlang${need}; the installed core has no ./${entry} export`,
      };
    }
    if (code === "ERR_MODULE_NOT_FOUND") {
      // Node's loader message includes the absolute paths of both the module and its importer.
      return {
        ok: false,
        error: `link could not load @chanmeng666/archlang/${entry}; the core install looks incomplete, reinstall it`,
      };
    }
    throw e;
  }
}

/** Build the fully-configured ArchLang MCP server (tools + resources). */
export function createServer(): McpServer {
  const server = new McpServer({ name: "archlang", version: SHIM_VERSION }, { instructions: INSTRUCTIONS });
  // Resources: the static context artifacts, read once at server start.
  const resources = {
    spec: readResource("spec.llm.md", "spec.llm.md"),
    context: readResource("llms-full.mcp.txt", "llms-full.mcp.txt"),
    schema: readResource("plan.schema.json", "schemas/plan.schema.json"),
    grammar: readResource("archlang.gbnf", "grammars/archlang.gbnf"),
    "intent-schema": readResource("intent.schema.json", "schemas/intent.schema.json"),
    capabilities: readResource("capabilities.md", "packages/mcp/capabilities.md"),
  };
  // `reference` cuts the spec into topics: the text the `archlang://spec` resource serves.
  registerTools(server, {
    loadLinks: () => loadPlanLinks(),
    spec: resources.spec,
    argumentCapBytes: STDIO_SOURCE_CAP_BYTES,
  });
  registerResources(server, resources);
  return server;
}

/**
 * The longest JSON-RPC message the stdio transport reads: 16 MiB. Past its limit (10 MiB unless set)
 * the SDK closes the connection and answers nothing, so the limit must stand above
 * {@link STDIO_SOURCE_CAP_BYTES} for an over-cap source to be refused by name. One plan of
 * ordinary text at the cap always fits: JSON writes a quote, a backslash or a line end as two bytes, and a host that escapes
 * non-ASCII text writes it at up to three times its UTF-8. `impact`'s two plans can pass the limit when
 * both are near the cap and heavily escaped (up to six times the cap together).
 */
export const STDIO_MESSAGE_CAP_BYTES = 4 * STDIO_SOURCE_CAP_BYTES;

/** The stdio transport the bin serves on, over this process's streams unless a test passes its own. */
export function stdioTransport(stdin?: Readable, stdout?: Writable): StdioServerTransport {
  return new StdioServerTransport(stdin, stdout, { maxBufferSize: STDIO_MESSAGE_CAP_BYTES });
}

const HELP = `ArchLang MCP server ${SHIM_VERSION}

An MCP client, such as Claude or Cursor, starts this program and talks to it over standard input
and output. Run by hand it prints nothing and waits for a client.

Claude Code:
  claude mcp add archlang -- npx -y @chanmeng666/archlang-mcp

A client that reads a JSON configuration with "mcpServers" (Claude Desktop, Cursor):
  {
    "mcpServers": {
      "archlang": {
        "command": "npx",
        "args": ["-y", "@chanmeng666/archlang-mcp"]
      }
    }
  }

Options:
  -h, --help   print this text
  --version    print the version

Documentation: https://archlang.uk/mcp
`;

/** What the bin prints instead of serving: for `--help`, `-h` or `--version` as its first argument, else nothing. */
export function printedAnswer(argv: readonly string[]): string | undefined {
  if (argv[0] === "--help" || argv[0] === "-h") return HELP;
  if (argv[0] === "--version") return `${SHIM_VERSION}\n`;
  return undefined;
}

/** Start the server over stdio (the bin entry), unless the arguments only ask about it. */
async function main(): Promise<void> {
  const answer = printedAnswer(process.argv.slice(2));
  if (answer !== undefined) {
    process.stdout.write(answer);
    return;
  }
  await createServer().connect(stdioTransport());
}

/**
 * Whether the program Node was started with (`argv1`, `process.argv[1]`) is this server: this file itself, or the
 * `cli.js` of the short-named npm package `archlang-mcp`, whose one line imports this file.
 *
 * Both packages declare the command `archlang-mcp`. `npx archlang-mcp` installs them side by side and its
 * `.bin/archlang-mcp` is this package's, so this file is the program. `npm i -g archlang-mcp` links only the
 * package it was asked for, so the program is that `cli.js` and this file is a module it imports.
 *
 * Nothing else starts it: a test, a script or a host that imports this file is another program. The short name is
 * read from the `package.json` beside `cli.js`, not from the folder, which a package manager may name as it likes.
 * Links are resolved first, so a `bin` link or a linked prefix matches too; npm's `.cmd` on Windows names the real path.
 */
export function startedAsServer(argv1: string | undefined, self = fileURLToPath(import.meta.url)): boolean {
  if (argv1 === undefined) return false;
  try {
    const program = realpathSync(argv1);
    if (program === realpathSync(self)) return true;
    if (basename(program) !== "cli.js") return false;
    return JSON.parse(readFileSync(resolve(dirname(program), "package.json"), "utf8"))?.name === "archlang-mcp";
  } catch {
    return false;
  }
}
if (startedAsServer(process.argv[1])) void main();
