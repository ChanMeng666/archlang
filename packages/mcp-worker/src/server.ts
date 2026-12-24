/**
 * The hosted server's `McpServer`: the stdio server's tool set and resources (one registry,
 * `packages/mcp/src/tools.ts`), plus what only a hosted, HTTP-reachable server has — the
 * `read_me` tool, the MCP App viewer that `compile` links to, and `/svg/` image URLs.
 *
 * Built fresh for every request: the Worker is stateless (no sessions, no sign-in), so nothing
 * outlives the request that created it.
 */
// The constants only: `./server` imports nothing at run time, where the package root would bundle
// the View's SDK client into the Worker.
import { RESOURCE_MIME_TYPE, RESOURCE_URI_META_KEY } from "@modelcontextprotocol/ext-apps/server";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import {
  INSTRUCTIONS,
  NO_PNG_FORMATS,
  type ResourceName,
  registerResources,
  registerTools,
  TOOL_ANNOTATIONS,
} from "../../mcp/src/tools.js";
import { hostedEntry } from "./hosted-fixes.js";
import {
  CHECK_PER_PERIOD,
  MAX_BATCH_MESSAGES,
  MCP_PER_PERIOD,
  RATE_PERIOD_SECONDS,
  SOURCE_CAP_BYTES,
  SVG_PER_PERIOD,
} from "./limits.js";

/** What the Worker serves that it cannot read at run time (it has no filesystem): bundled at build. */
export interface HostedAssets {
  /** The six `archlang://` resource texts, keyed by name. */
  resources: Readonly<Record<ResourceName, string>>;
  /** The viewer page, one self-contained HTML document. */
  viewerHtml: string;
  /** This Worker's version, for the MCP handshake. */
  version: string;
  /**
   * What decides the bytes of a drawing: the core's version plus a hash of the bundled core
   * (`1.42.1-3fa9c2d1`). It keys the edge cache and names the one immutable image path,
   * `/v/<renderVersion>/svg/<payload>`, so a core change can never serve an old drawing.
   */
  renderVersion: string;
}

/** The MCP App the `compile` tool's results open in (spec: `ui://` scheme, one HTML page). */
export const VIEWER_URI = "ui://archlang/viewer";

/**
 * Why this server has no `format:"png"`: there is no renderer in a Worker. `compile`'s schema here
 * offers no png and no `width` (`registerTools`' `pngUnavailable`), so a host never sees png as an
 * option and the SDK refuses a png call before the handler runs. This sentence is the line the
 * capabilities resource gives the hosted server.
 */
export const PNG_HOSTED =
  'format "png" is unavailable on the hosted server, which has no image renderer: use format "svg", or GET /svg/<payload> on the hosted server for an image URL.';

/** The hosted `compile`'s formats as `read_me` names them (`"svg", "txt" or "json"`), from the enum it registers. */
export const HOSTED_FORMATS = `${NO_PNG_FORMATS.slice(0, -1)
  .map((f) => `"${f}"`)
  .join(", ")} or "${NO_PNG_FORMATS[NO_PNG_FORMATS.length - 1]}"`;

/** The `read_me` tool's text: what this server is, how to use it, and what it keeps. */
export function readMe(origin: string): string {
  return [
    "# ArchLang, hosted",
    "",
    "ArchLang is a small language for floor plans: write `.arch` text, compile it to an SVG drawing, and check it with the same tools a person would use.",
    "",
    INSTRUCTIONS,
    "",
    "## This server",
    "",
    `- The same tools as the npm server (\`@chanmeng666/archlang-mcp\`), over Streamable HTTP at ${origin}/mcp. No sign-in, no sessions: every request stands alone.`,
    `- Any tool argument (a source, \`plan_json\`, an intent) larger than ${SOURCE_CAP_BYTES / 1024} KB is refused with \`E_INPUT_TOO_LARGE\` before anything is compiled, and a JSON-RPC batch may contain at most ${MAX_BATCH_MESSAGES} messages. Each accepted MCP message is charged separately, so an address that sends more than ${MCP_PER_PERIOD} messages to /mcp (or ${SVG_PER_PERIOD} new images) in ${RATE_PERIOD_SECONDS} s gets \`E_RATE_LIMITED\`. The CLI and the npm server have neither limit.`,
    `- \`compile\` draws format ${HOSTED_FORMATS} here; this server has no image renderer, so for an image use the URL below.`,
    `- An image URL for a plan: call \`link\`, take the text after \`#z=\` in its \`embed\` URL, and GET ${origin}/svg/<that text>. It answers \`image/svg+xml\`, the same bytes \`compile\` returns, fresh for five minutes: when the compiler changes, the drawing at that URL follows it. Its \`Content-Location\` names the pinned copy, \`/v/<render version>/svg/<payload>\`, which keeps the same bytes and may be cached until the next release of this server; after that it redirects to the unpinned URL. Unlike a playground link, whose plan stays in the \`#\` fragment and never reaches a server, an /svg/ URL sends the plan to this server in its path.`,
    `- A plan checked without MCP: POST it to ${origin}/check, as \`{ "source": "...", "profile": "..." }\` with \`content-type: application/json\` or as the plain body (\`?profile=\` and \`?strict=1\` in the query). It answers the same JSON as the command-line tool's lint report for that plan, with the same caps, and ${CHECK_PER_PERIOD} requests in ${RATE_PERIOD_SECONDS} s per address. Imports are not read (each is \`E_IMPORT_NOT_FOUND\`). It is lint alone: its \`ok\` does not say that the plan compiles clean (the errors and warnings only compiling raises, such as overlapping rooms or the drawing budget, are not in the report), holds its \`keep\` conditions or meets a brief (no intent is read). For those, call the \`validate\` tool with \`strict: true\`, and the brief as its \`intent\`: it reports a broken hard keep (the default grade, \`W_KEEP_VIOLATED\`) but not a soft or an advisory one, so read each keep's \`holds\` from \`describe\`, for a keep of any grade. A door the brief wants between two rooms, or a room that cannot be reached, is advice only: \`validate\` can answer \`ok: true\` and still list it, so read \`intent.violations\` as well. Each report says so in its \`x-archlang-check-scope\` header.`,
    `- Hosts that support MCP Apps show \`compile\` results in a viewer: the drawing with pan, zoom and Fit (and a Full screen button where the host offers fullscreen, or a top-level page the browser's Fullscreen API), its diagnostics, and, when the result's \`source_hash\` confirms it is that call's \`source\`, the lint findings and Copy as code and Download .arch original buttons for that source; the drawing also has a Download SVG button, where the host or page can save a file, and otherwise its text is shown to save by hand. Every other host gets the same result as text.`,
    "- The server keeps no source and no request body, and logs neither. It stores only the rendered SVG of each /svg/ URL, in Cloudflare's edge cache. Each MCP call is counted by its method and tool name, and each /check by its profile name, from fixed lists; a `compile`, `describe`, `lint` or `validate` call is also counted by its outcome (ok, error or refused) and the catalogued diagnostic codes its result raised (at most 20, such as `E_PARSE`), never a message, position, label or id. Nothing else is recorded.",
  ].join("\n");
}

/** Build the server for one request. `origin` is where this Worker answers (for `read_me`). */
export function createHostedServer(origin: string, assets: HostedAssets): McpServer {
  const server = new McpServer({ name: "archlang", version: assets.version }, { instructions: INSTRUCTIONS });

  registerTools(server, {
    loadLinks: () => import("@chanmeng666/archlang/link"),
    pngUnavailable: true,
    argumentCapBytes: SOURCE_CAP_BYTES,
    explainEntry: hostedEntry,
    // `reference` cuts the bundled spec, the text `archlang://spec` serves.
    spec: assets.resources.spec,
    // As `registerAppTool` (ext-apps) writes it: the current key and the deprecated flat one.
    compileMeta: { ui: { resourceUri: VIEWER_URI }, [RESOURCE_URI_META_KEY]: VIEWER_URI },
  });
  registerResources(server, assets.resources);

  // What ext-apps' `registerAppResource` does, written out: its 2.x helper is typed against the
  // SDK 2.x `McpServer` (`@modelcontextprotocol/server`), and this server is the SDK 1.x one that
  // `registerTools` shares with the stdio shim. The MIME type comes first, as in the helper.
  server.registerResource(
    "viewer",
    VIEWER_URI,
    {
      mimeType: RESOURCE_MIME_TYPE,
      title: "ArchLang plan viewer",
      description:
        "Shows a `compile` result: the drawing with pan, zoom and Fit (full screen where the host or browser grants it), and its diagnostics; when the result's `source_hash` confirms the call's `source`, also the lint findings, Copy as code and Download .arch original; the drawing downloads as SVG. Text-only hosts read the same result as JSON.",
    },
    async () => ({
      contents: [
        {
          uri: VIEWER_URI,
          mimeType: RESOURCE_MIME_TYPE,
          text: assets.viewerHtml,
          // Asks the host for the Permission Policy `clipboard-write` (MCP Apps `McpUiResourcePermissions`),
          // for the viewer's "Copy as code"; a host may refuse it, and the viewer then selects the text instead.
          _meta: { ui: { prefersBorder: true, permissions: { clipboardWrite: {} } } },
        },
      ],
    }),
  );

  server.registerTool(
    "read_me",
    {
      title: "How to use this server",
      annotations: { ...TOOL_ANNOTATIONS, title: "How to use this server" },
      description:
        "Explain this hosted ArchLang server in one short page: the authoring loop, the size cap, what is unavailable here, how to get an image URL for a plan, and what the server keeps (nothing). Call it first when unsure.",
      inputSchema: {},
    },
    async () => ({ content: [{ type: "text" as const, text: readMe(origin) }] }),
  );

  return server;
}
