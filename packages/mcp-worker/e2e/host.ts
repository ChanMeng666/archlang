/**
 * A small MCP Apps host for the viewer's browser tests: one page with the viewer in a sandboxed frame,
 * as a chat client embeds it, speaking the protocol's JSON-RPC over `postMessage`
 * (`@modelcontextprotocol/ext-apps`, 2026-01-26). The viewer is the page the built Worker serves for
 * `ui://` and every result is that Worker's answer to a real `tools/call`: nothing here retypes either.
 */
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import type { FrameLocator, Page } from "@playwright/test";

const WORKER = join(dirname(fileURLToPath(import.meta.url)), "..", "dist", "worker.js");

type Fetch = (req: Request, env: object, ctx: object) => Promise<Response>;
let fetching: Promise<Fetch> | undefined;
function worker(): Promise<Fetch> {
  fetching ??= (async () => {
    if (!existsSync(WORKER)) throw new Error("dist/worker.js is missing: run `npm run mcp-worker:build` first");
    const mod = (await import(pathToFileURL(WORKER).href)) as { default: { fetch: Fetch } };
    return mod.default.fetch.bind(mod.default);
  })();
  return fetching;
}

async function rpc<T>(method: string, params: object): Promise<T> {
  const res = await (await worker())(
    new Request("https://mcp.test/mcp", {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    }),
    {},
    { waitUntil: () => {} },
  );
  const body = (await res.json()) as { result?: T };
  if (body.result === undefined) throw new Error(`${method}: ${JSON.stringify(body)}`);
  return body.result;
}

export interface ToolResult {
  content: Array<{ type: string; text: string }>;
}
export const callTool = (name: string, args: Record<string, unknown>) =>
  rpc<ToolResult>("tools/call", { name, arguments: args });
export const payloadOf = (r: ToolResult) => JSON.parse(r.content[0]!.text) as Record<string, unknown>;

async function viewerHtml(): Promise<string> {
  const { resources } = await rpc<{ resources: Array<{ name: string; uri: string }> }>("resources/list", {});
  const uri = resources.find((r) => r.name === "viewer")!.uri;
  const { contents } = await rpc<{ contents: Array<{ text: string }> }>("resources/read", { uri });
  return contents[0]!.text;
}

/** The host page's own script: the handshake, what the test asks it to send, and a log of what the viewer asked. */
function hostScript(capabilities: object): void {
  const frame = document.querySelector("iframe")!;
  const asked: Array<{ id: number; method: string; params: unknown }> = [];
  const post = (m: object) => frame.contentWindow!.postMessage({ jsonrpc: "2.0", ...m }, "*");
  const w = window as unknown as HostWindow;
  w.asked = asked;
  w.notify = (method, params) => post({ method, params });
  w.answer = (id, result) => post({ id, result });
  w.ready = new Promise<void>((resolve) => {
    addEventListener("message", (e: MessageEvent) => {
      if (e.source !== frame.contentWindow) return;
      const m = e.data as { id?: number; method?: string; params?: { protocolVersion?: string } };
      if (m.method === "ui/initialize")
        post({
          id: m.id,
          result: {
            protocolVersion: m.params?.protocolVersion,
            hostInfo: { name: "test-host", version: "0" },
            hostCapabilities: capabilities,
            hostContext: {},
          },
        });
      else if (m.method === "ui/notifications/initialized") resolve();
      else if (m.id !== undefined && m.method !== undefined)
        asked.push({ id: m.id, method: m.method, params: m.params });
    });
  });
}
interface HostWindow {
  asked: Array<{ id: number; method: string; params: unknown }>;
  notify(method: string, params: object): void;
  answer(id: number, result: object): void;
  ready: Promise<void>;
}

export interface Host {
  viewer: FrameLocator;
  /** One call as a host plays it: the input, then the result (the Worker's own). `sent` is what the viewer gets as input. */
  show(args: Record<string, unknown>, sent?: Record<string, unknown>): Promise<Record<string, unknown>>;
  /** Wait for the viewer's request of this method; its id and parameters. */
  asked(method: string): Promise<{ id: number; params: unknown }>;
  answer(id: number, result: object): Promise<void>;
}

/**
 * Open the host page with the viewer in its frame. `secure: false` serves both from an `http:` origin,
 * where a browser offers no Web Crypto. `lint` calls are answered by the Worker, as a host proxies them.
 */
export async function openHost(
  page: Page,
  o: { secure?: boolean; capabilities?: object; width?: number } = {},
): Promise<Host> {
  const origin = `${o.secure === false ? "http" : "https"}://host.test`;
  const html = await viewerHtml();
  const capabilities = { serverTools: {}, ...o.capabilities };
  const hostHtml = `<!doctype html><title>host</title><link rel="icon" href="data:,"><body style="margin:0">
    <iframe sandbox="allow-scripts" src="${origin}/viewer" style="border:0;width:${o.width ?? 900}px;height:700px"></iframe>
    <script>(${hostScript.toString()})(${JSON.stringify(capabilities)})</script>`;
  await page.route(`${origin}/**`, (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/") return route.fulfill({ contentType: "text/html", body: hostHtml });
    if (path === "/viewer") return route.fulfill({ contentType: "text/html", body: html });
    return route.fulfill({ status: 404, body: "" });
  });
  await page.goto(`${origin}/`);
  await page.evaluate(() => (window as unknown as HostWindow).ready);

  const answer = (id: number, result: object) =>
    page.evaluate(([i, r]) => (window as unknown as HostWindow).answer(i, r), [id, result] as const);
  let seen = 0;
  async function asked(method: string) {
    const at = await page.waitForFunction(
      ([m, from]) => (window as unknown as HostWindow).asked.findIndex((a, i) => i >= from && a.method === m) + 1,
      [method, seen] as const,
    );
    const i = (await at.jsonValue()) - 1;
    seen = i + 1;
    return page.evaluate((n) => (window as unknown as HostWindow).asked[n]!, i);
  }
  return {
    viewer: page.frameLocator("iframe"),
    asked,
    answer,
    async show(args, sent = args) {
      const result = await callTool("compile", args);
      const notify = (method: string, params: object) =>
        page.evaluate(([m, p]) => (window as unknown as HostWindow).notify(m, p), [method, params] as const);
      await notify("ui/notifications/tool-input", { arguments: sent });
      await notify("ui/notifications/tool-result", result);
      // A failed compile shows its diagnostics directly and never asks the host for lint.
      const payload = payloadOf(result);
      if (typeof args.source === "string" && payload.ok) {
        const lint = await asked("tools/call");
        const p = lint.params as { name: string; arguments: Record<string, unknown> };
        await answer(lint.id, await callTool(p.name, p.arguments));
      }
      return payload;
    },
  };
}
