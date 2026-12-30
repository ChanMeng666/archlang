/**
 * The hosted server's `McpServer`: the stdio server's tool set and resources (one registry,
 * `packages/mcp/src/tools.ts`), plus what only a hosted, HTTP-reachable server has — the
 * `read_me` tool, the MCP App viewer that `compile` links to, `/svg/` image URLs and `/dxf/` file
 * downloads, which its `link` names.
 *
 * Built fresh for every request: the Worker is stateless (no sessions, no sign-in), so handlers
 * and request state stay local to the request. Only the registry’s schemas are shared.
 */
// The constants only: `./server` imports nothing at run time, where the package root would bundle
// the View's SDK client into the Worker.
import { RESOURCE_MIME_TYPE, RESOURCE_URI_META_KEY } from "@modelcontextprotocol/ext-apps/server";
import { SHARE_INFLATE_CAP_BYTES } from "@chanmeng666/archlang/share";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import {
  INSTRUCTIONS,
  NO_PNG_FORMATS,
  type ResourceName,
  registerResources,
  registerTools,
  TOOL_ANNOTATIONS,
  STDIO_SOURCE_CAP_BYTES,
} from "../../mcp/src/tools.js";
import { hostedEntry } from "./hosted-fixes.js";
import {
  CHECK_PER_PERIOD,
  MAX_BATCH_MESSAGES,
  MCP_PER_PERIOD,
  RATE_PERIOD_SECONDS,
  SOURCE_CAP_BYTES,
  SVG_PER_PERIOD,
  WHILE_PROOF_WORK,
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

/**
 * What `read_me` says of this server's version: only what the build baked into it. Without it (or with
 * an empty value) the page says unknown, never a version read from npm or a working tree.
 */
export type ServerVersions = Partial<Pick<HostedAssets, "version" | "renderVersion">>;

/** The `read_me` tool's text: what this server is, how to use it, and what it keeps. */
export function readMe(origin: string, versions: ServerVersions = {}): string {
  return [
    "# ArchLang, hosted",
    "",
    "ArchLang is a small language for floor plans: write `.arch` text, compile it to an SVG drawing, and check it with the same tools a person would use.",
    "",
    INSTRUCTIONS,
    "",
    "## With tools alone",
    "",
    "A host that cannot read `archlang://` resources can still do all of this by calling tools.",
    "",
    `- Version: server ${versions.version || "unknown"}, compiler build ${versions.renderVersion || "unknown"} (the core version it was built from, then a hash of the built code). Report these as they stand. An npm release or a repository can be older or newer than this server, so neither tells you its version.`,
    '- Create: `reference` with topics ["rules", "start"], write the plan, then `compile`, `describe`, and `validate` with `strict: true`.',
    "- Change one room's width: `edit`, with the plan's text as `source` and the `source_hash` that any call on that text returned as `expected_hash`. It returns the new text with the comparison `impact` makes, or a refusal and no text.",
    "- Any other change: write the new text yourself, then call `impact` with the old text as `against` and the new as `source`. In both, `lock` names the ids that must not change; without `lock` nothing is held. No tool saves anything: keep the old text until the new one is accepted, and going back is using the old text.",
    "- Read one room of a large plan: `describe` with its id as `room` (several with commas), and `level` when it is not on the lowest storey. The reply keeps that room, the doors, windows, openings and furniture that belong to it, and every diagnostic of the plan. Its `scope` names what was left out, what is still the whole storey's, and the call that returns the rest. `select` keeps only the top-level fields you name (`diagnostics` always stays); a wrong name is answered with the list. `describe` never runs `lint`: call it for blocked doorways and printed labels, and do not read an empty `diagnostics` as their absence.",
    "- A figure or a requirement is missing: look in the brief, the plan's text (its comments and `notes`) and the `keeps` that `describe` lists before you ask, and do not ask again for what they give. `edit` takes a width between wall centrelines; a clear width is smaller by half of each side wall. If nothing says which one is meant, ask.",
    '- Check a brief: pass it to `validate` as `intent`, for example `{ "rooms": 3, "roomsInclude": [{ "concept": "bedroom", "areaM2": { "min": 12, "source": "at least 12 m²" }, "windows": { "min": 1 } }] }`. A key it does not know is refused by name in `intentErrors`. In the reply, `intent.scope` says what was checked and what could not be measured.',
    "- A tool named here is not in your list: your host may hold an older list. Say which one is missing and what that leaves unchecked. Without `edit`, change the number in the text and use `impact`. Without `impact`, compare `describe` of both texts, and say that no lock was checked. Without `validate`, use `compile` and `lint`, and read each keep's `holds` from `describe`. With `lint` alone, do not say that the plan compiles, holds its keeps or meets the brief.",
    "- Before you hand a plan over: on the final text, `validate` with `strict: true` (and the `intent`), `describe` for each keep's `holds`, and, after a change, `impact` against the text you started from. Then report the version above, what was checked, and what is still unknown.",
    "",
    "## This server",
    "",
    `- The same tools as the npm server (\`@chanmeng666/archlang-mcp\`), over Streamable HTTP at ${origin}/mcp. No sign-in, no sessions: every request stands alone.`,
    `- Any tool argument (a source, \`plan_json\`, an intent) larger than ${SOURCE_CAP_BYTES / 1024} KB is refused with \`E_INPUT_TOO_LARGE\` before anything is compiled, and a JSON-RPC batch may contain at most ${MAX_BATCH_MESSAGES} messages. Each accepted MCP message is charged separately, so an address that sends more than ${MCP_PER_PERIOD} messages to /mcp (or asks for ${SVG_PER_PERIOD} new images and DXF files, counted together) in ${RATE_PERIOD_SECONDS} s gets \`E_RATE_LIMITED\`. The CLI has no such limits; the npm server takes up to ${STDIO_SOURCE_CAP_BYTES / 1024 / 1024} MiB of plan text and has no rate limit.`,
    `- \`compile\` draws format ${HOSTED_FORMATS} here; this server has no image renderer, so for an image use the URL below.`,
    "- Check `link` before offering a file. A plan with errors or Playground library imports gets no `dxf`. For library imports, `link` returns a `warning` even when `ok` is true. Neither /svg/ nor /dxf/ can read those modules. Give the person the `playground` or `embed` link instead.",
    `- An image URL for a plan with a \`dxf\` field: take the text after \`#z=\` in its \`embed\` URL, and GET ${origin}/svg/<that text>. It answers \`image/svg+xml\`, the same bytes \`compile\` returns, fresh for five minutes: when the compiler changes, the drawing at that URL follows it. Its \`Content-Location\` names the pinned copy, \`/v/<render version>/svg/<payload>\`, which keeps the same bytes and may be cached until the next release of this server; after that it redirects to the unpinned URL. Unlike a playground link, whose plan stays in the \`#\` fragment and never reaches a server, an /svg/ URL sends the plan to this server in its path.`,
    `- A DXF file of a plan: when \`link\` returns \`dxf\`, give the person its \`dxf.url\`, ${origin}/dxf/<the same text>. It downloads \`floorplan.dxf\`, the bytes the command-line tool writes for the plan with the same compiler, cached and pinned as the image is. \`dxf.storeys\` says how many storeys the plan has: \`dxf.url\` is the lowest, and each level in \`dxf.levels\` has its own file at ${origin}/dxf/L<level>/<the same text>, saved as \`floorplan.L<level>.dxf\`. Only safe integer levels appear in \`dxf.levels\`. Like an /svg/ URL, a /dxf/ URL sends the plan to this server in its path. This server writes no PDF and no PNG: for those give the person the \`playground\` URL, where they export the file.`,
    `- A plan checked without MCP: POST it to ${origin}/check, as \`{ "source": "...", "profile": "..." }\` with \`content-type: application/json\` or as the plain body (\`?profile=\` and \`?strict=1\` in the query). It answers the same JSON as the command-line tool's lint report for that plan, with the same caps, and ${CHECK_PER_PERIOD} requests in ${RATE_PERIOD_SECONDS} s per address. Imports are not read (each is \`E_IMPORT_NOT_FOUND\`). It is lint alone: its \`ok\` does not say that the plan compiles clean (the errors and warnings only compiling raises, such as overlapping rooms or the drawing budget, are not in the report), holds its \`keep\` conditions or meets a brief (no intent is read). For those, call the \`validate\` tool with \`strict: true\`, and the brief as its \`intent\`: it reports a broken hard keep (the default grade, \`W_KEEP_VIOLATED\`) but not a soft or an advisory one, so read each keep's \`holds\` from \`describe\`, for a keep of any grade. A door the brief wants between two rooms, or a room that cannot be reached, is advice only: \`validate\` can answer \`ok: true\` and still list it, so read \`intent.violations\` as well. Each report says so in its \`x-archlang-check-scope\` header.`,
    "- In MCP Apps, `compile` shows the drawing and diagnostics with pan, zoom, Fit, Full screen where available and Download SVG (or text to save by hand). When `source_hash` confirms the call's `source`, the viewer offers lint, Copy as code and Download .arch original. When `plan_json_hash` confirms the call's `plan_json`, it offers Copy Plan JSON. Press `Use this version` on a confirmed drawing to choose its source for the next edit only. The viewer adds the source to the chat's context if supported, without sending a message. You can also copy the request. Other hosts get the result as text.",
    "- The server keeps no source and no request body, and logs neither. It stores only the rendered SVG of each /svg/ URL and the DXF file of each /dxf/ URL, in Cloudflare's edge cache. Each MCP call is counted by its method and tool name, and each /check by its profile name, from fixed lists; a `compile`, `describe`, `lint` or `validate` call is also counted by its outcome (ok, error or refused) and the catalogued diagnostic codes its result raised (at most 20, such as `E_PARSE`), never a message, position, label or id. Nothing else is recorded.",
  ].join("\n");
}

/** Build the server for one request. `origin` is where this Worker answers (for `read_me`). */
export function createHostedServer(origin: string, assets: HostedAssets): McpServer {
  const server = new McpServer({ name: "archlang", version: assets.version }, { instructions: INSTRUCTIONS });

  registerTools(server, {
    loadLinks: async () => ({ ...(await import("@chanmeng666/archlang/link")), SHARE_INFLATE_CAP_BYTES }),
    pngUnavailable: true,
    dxfOrigin: origin,
    argumentCapBytes: SOURCE_CAP_BYTES,
    whileProofWork: WHILE_PROOF_WORK,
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
        "Shows `compile` drawings with pan, zoom, Fit, optional full screen, diagnostics and SVG download. When `source_hash` confirms the call's `source`, it offers lint, Copy as code and Download .arch original; when `plan_json_hash` confirms its `plan_json`, Copy Plan JSON. On a confirmed drawing, 'Use this version' selects that source for the next edit only. Text-only hosts get JSON.",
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
        "Explain this hosted ArchLang server in one page: its version, how to create, change and check a plan with tools alone, the size cap, what is unavailable, image URLs, and what it keeps (nothing). Call it first when unsure.",
      inputSchema: {},
    },
    async () => ({ content: [{ type: "text" as const, text: readMe(origin, assets) }] }),
  );

  return server;
}
