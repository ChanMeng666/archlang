/**
 * The MCP App viewer for `compile` results (spec: MCP Apps 2026-01-26, `@modelcontextprotocol/ext-apps`).
 *
 * The host pushes the call's arguments (`ui/notifications/tool-input`) and its result
 * (`ui/notifications/tool-result`). An SVG result is drawn with pan and zoom; the plan's lint
 * findings are fetched with the server's own `lint` tool when the host lets an app call tools, and
 * otherwise the result's compile diagnostics are listed. Anything that is not an SVG drawing (a
 * `txt`/`json` result, a refusal, an error) is shown as the text the model also received: the
 * result's `content` stays the text fallback the spec requires for every host. The call's input is
 * offered for copying only when the result is provably that call's (`pairing.ts`); the page itself
 * is `page.ts`, and this file is only the handshake. The page's two downloads go through the host's
 * `downloadFile` when it offers one (`download.ts`). "Use this version" (`choice.ts`) gives the host a
 * note for the model's context on the person's click, when the host takes one; no message is ever sent.
 */
import { App } from "@modelcontextprotocol/ext-apps";
import { DOWNLOAD_ANSWER_MS, isTopLevel, localSaver } from "./download.js";
import { mountViewer, type ToolResultLike } from "./page.js";
import { sha256 } from "./sha256.js";

// The 1.7.5 behaviour: ext-apps 2.x turns on a WebMCP tool bridge by default, which this viewer,
// with no tools of its own, does not want. An options object replaces the default
// `{ autoResize: true }`, so it is written out.
const app = new App(
  { name: "archlang-viewer", version: __VIEWER_VERSION__ },
  { availableDisplayModes: ["inline", "fullscreen"] },
  { autoResize: true, webMcpBridge: false },
);
const subtle = globalThis.crypto?.subtle;
/** A frame without `allow-same-origin` throws on the property itself. */
const tabStorage = (): Storage | undefined => {
  try {
    return globalThis.sessionStorage ?? undefined;
  } catch {
    return undefined;
  }
};
const store = tabStorage();
const page = mountViewer(
  document,
  {
    canCallTools: () => app.getHostCapabilities()?.serverTools !== undefined,
    callServerTool: (p) => app.callServerTool(p) as Promise<ToolResultLike>,
    // The SDK's downloadFile does not check the capability; the page asks for it here, and only then calls.
    canDownload: () => app.getHostCapabilities()?.downloadFile !== undefined,
    downloadFile: (p) => app.downloadFile(p, { timeout: DOWNLOAD_ANSWER_MS }),
    requestDisplayMode: (p) => app.requestDisplayMode(p),
    // The capability lists the content kinds the host takes; an empty one names no limit.
    canTakeContext: () => {
      const takes = app.getHostCapabilities()?.updateModelContext;
      return takes !== undefined && (takes.text !== undefined || Object.keys(takes).length === 0);
    },
    updateContext: (text) => app.updateModelContext({ content: [{ type: "text", text }] }),
  },
  {
    // Web Crypto needs a secure context; elsewhere the page computes the same hash itself (`sha256.ts`).
    digest: subtle ? (bytes) => subtle.digest("SHA-256", bytes) : sha256,
    ...(navigator.clipboard ? { clipboard: navigator.clipboard } : {}),
    // A framed page cannot tell whether its sandbox allows downloads, so only a top-level page tries one.
    ...(isTopLevel(window) ? { saveLocal: localSaver(document) } : {}),
    topLevel: isTopLevel(window),
    ...(store ? { store } : {}),
  },
);
app.ontoolinputpartial = () => page.partialInput();
app.ontoolinput = (params) => page.input(params.arguments);
app.ontoolresult = (result) => {
  void page.result(result as ToolResultLike);
};
app.ontoolcancelled = () => page.cancelled();
app.onhostcontextchanged = (ctx) => page.context(ctx as Parameters<typeof page.context>[0]);
app
  .connect()
  .then(() => page.context(app.getHostContext() as Parameters<typeof page.context>[0]))
  .catch(() => {
    const status = document.getElementById("status");
    if (status)
      status.textContent = "This page is an MCP App: it shows a compile result inside a host that supports MCP Apps.";
  });
