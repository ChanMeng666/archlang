/**
 * The MCP App viewer for `compile` results (spec: MCP Apps 2026-01-26, `@modelcontextprotocol/ext-apps`).
 *
 * The host pushes the call's arguments (`ui/notifications/tool-input`) and its result
 * (`ui/notifications/tool-result`). An SVG result is drawn with pan and zoom; the plan's lint
 * findings are fetched with the server's own `lint` tool when the host lets an app call tools, and
 * otherwise the result's compile diagnostics are listed. Anything that is not an SVG drawing (a
 * `txt`/`json` result, a refusal, an error) is shown as the text the model also received: the
 * result's `content` stays the text fallback the spec requires for every host.
 */
import { App } from "@modelcontextprotocol/ext-apps";
import { svgElement } from "./svg-element.js";
import { createView } from "./view.js";

interface DiagnosticJson {
  code?: string;
  severity: string;
  message: string;
  line?: number;
  col?: number;
}

interface CompilePayload {
  ok?: boolean;
  format?: string;
  output?: unknown;
  error?: string;
  diagnostics?: DiagnosticJson[];
}

const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
const status = $("status");
const stage = $("stage");
const canvas = $("canvas");
const findings = $("findings");
const findingsTitle = $("findings-title");
const findingsList = $("findings-list");
const fallback = $("fallback");

let lastSource: string | undefined;

const HINT = "Drag to pan, scroll or +/− to zoom, Fit to reset.";
const TEXT_HINT = "Text mode: select a label to copy it. Press Text again to pan.";
const view = createView({
  stage,
  canvas,
  onText: (on) => {
    status.textContent = on ? TEXT_HINT : HINT;
  },
});

// ---------------------------------------------------------------------------
// rendering
// ---------------------------------------------------------------------------

function listDiagnostics(title: string, ds: DiagnosticJson[]): void {
  findingsTitle.textContent = title;
  findingsList.replaceChildren();
  if (ds.length === 0) {
    const li = document.createElement("li");
    li.textContent = "None.";
    findingsList.append(li);
  }
  for (const d of ds) {
    const li = document.createElement("li");
    li.className = d.severity;
    const code = document.createElement("span");
    code.className = "code";
    code.textContent = d.code ?? d.severity;
    const where = d.line !== undefined ? ` (line ${d.line}, col ${d.col ?? 1})` : "";
    li.append(code, document.createTextNode(` ${d.message}${where}`));
    findingsList.append(li);
  }
  findings.hidden = false;
}

function showText(text: string, note: string): void {
  stage.hidden = true;
  fallback.textContent = text;
  fallback.hidden = false;
  status.textContent = note;
}

async function showLint(app: App, compileDiagnostics: DiagnosticJson[]): Promise<void> {
  const canCall = app.getHostCapabilities()?.serverTools !== undefined;
  if (lastSource === undefined || !canCall) {
    listDiagnostics("Compile diagnostics", compileDiagnostics);
    return;
  }
  try {
    const r = await app.callServerTool({ name: "lint", arguments: { source: lastSource } });
    const text = (r.content ?? []).find((c) => c.type === "text") as { text?: string } | undefined;
    const lint = JSON.parse(text?.text ?? "{}") as { diagnostics?: DiagnosticJson[] };
    listDiagnostics("Lint findings", [...compileDiagnostics, ...(lint.diagnostics ?? [])]);
  } catch {
    listDiagnostics("Compile diagnostics (lint unavailable)", compileDiagnostics);
  }
}

async function render(app: App, result: { content?: Array<{ type: string; text?: string }> }): Promise<void> {
  const text = result.content?.find((c) => c.type === "text")?.text ?? "";
  let payload: CompilePayload;
  try {
    payload = JSON.parse(text) as CompilePayload;
  } catch {
    showText(text, "The result is not a compile result; shown as text.");
    return;
  }
  const svg = typeof payload.output === "string" && payload.output.trimStart().startsWith("<svg") ? payload.output : "";
  const el = svg ? svgElement(svg) : undefined;
  if (!payload.ok || !el) {
    showText(
      typeof payload.output === "string" ? payload.output : JSON.stringify(payload, null, 2),
      payload.ok
        ? `Compiled to ${payload.format ?? "text"}; shown as text.`
        : (payload.error ?? "The plan did not compile."),
    );
    listDiagnostics("Compile diagnostics", payload.diagnostics ?? []);
    return;
  }
  fallback.hidden = true;
  view.show(el);
  status.textContent = view.text ? TEXT_HINT : HINT;
  await showLint(app, payload.diagnostics ?? []);
}

// ---------------------------------------------------------------------------
// the MCP App handshake
// ---------------------------------------------------------------------------

// The 1.7.5 behaviour: ext-apps 2.x turns on a WebMCP tool bridge by default, which this viewer,
// with no tools of its own, does not want. An options object replaces the default
// `{ autoResize: true }`, so it is written out.
const app = new App(
  { name: "archlang-viewer", version: __VIEWER_VERSION__ },
  {},
  { autoResize: true, webMcpBridge: false },
);
app.ontoolinput = (params) => {
  const source = (params.arguments as { source?: unknown } | undefined)?.source;
  lastSource = typeof source === "string" ? source : undefined;
};
app.ontoolresult = (result) => {
  void render(app, result as { content?: Array<{ type: string; text?: string }> });
};
app.connect().catch(() => {
  status.textContent = "This page is an MCP App: it shows a compile result inside a host that supports MCP Apps.";
});
