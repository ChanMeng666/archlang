/**
 * The viewer page: a `compile` result drawn or shown as text, its diagnostics, and the call's own
 * input to copy, apart from the MCP App handshake (`viewer.ts`) so a test can drive it.
 *
 * A result is paired with the call's input by `pairing.ts`. Only a paired result shows the input
 * ("Copy as code" for `source`, "Copy as Plan JSON" for `plan_json`) and has its lint findings
 * fetched from that source. Every event that starts or ends a call (a complete or partial input, a
 * cancellation, a new call id from the host) first takes away everything the previous call left:
 * the drawing, the text, the findings and the input. An async step is dropped by a counter, never a
 * timer: a result whose hash was still being computed when a call started or ended, and a `lint`
 * answer or a clipboard refusal that arrives after the page showed something else.
 */
import { type CallInput, createSession, type Digest, type Unpaired } from "./pairing.js";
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
  level?: unknown;
  source_hash?: unknown;
}

/** A tool result as the host sends it (MCP `CallToolResult`, the parts read here). */
export interface ToolResultLike {
  content?: Array<{ type: string; text?: string }>;
}

/** What the page needs from the MCP App host. */
export interface PageHost {
  /** Whether the host lets the app call the server's tools (`serverTools` capability). */
  canCallTools(): boolean;
  callServerTool(p: { name: string; arguments: Record<string, unknown> }): Promise<ToolResultLike>;
}

export interface PageEnv {
  /** SHA-256 (Web Crypto). Without it a `source` input can never be confirmed, so it is never offered. */
  digest?: Digest;
  /** The clipboard; absent or refusing, the input is selected for the person to copy instead. */
  clipboard?: { writeText(text: string): Promise<void> };
}

/** The page's handlers, one per host notification. */
export interface Page {
  input(args: Record<string, unknown> | undefined): void;
  partialInput(): void;
  result(result: ToolResultLike): Promise<void>;
  cancelled(): void;
  /** The host context, initial or changed: a new `toolInfo.id` is a new call. */
  context(ctx: { toolInfo?: { id?: unknown } } | undefined): void;
  /** The paired input on show now, if any (what "Copy" copies). */
  readonly shown: CallInput | undefined;
}

const HINT = "Drag to pan, scroll or +/− to zoom, Fit to reset.";
const TEXT_HINT = "Text mode: select a label to copy it. Press Text again to pan.";

/** Why the input is not offered, in the reader's words. */
const NOT_OFFERED: Record<Unpaired, string> = {
  "no-input": "This result arrived without its call's input, so there is no source to copy here.",
  "two-inputs": "The call passed both source and plan_json, so which one was drawn cannot be confirmed here.",
  "no-hash": "This result does not carry its source's hash, so its source cannot be confirmed or copied here.",
  "wrong-hash": "This result's source_hash does not match the call's source, so the source is not offered.",
  "no-digest": "This page cannot compute SHA-256 here, so the call's source cannot be confirmed or copied.",
  "wrong-level": "This result is for another storey than the call asked for, so the call's input is not offered.",
  "wrong-format": "This result is in another format than the call asked for, so the call's input is not offered.",
  repeat:
    "A second result arrived for one Plan JSON input; without a hash it cannot be matched, so the input is not offered.",
};

export function mountViewer(doc: Document, host: PageHost, env: PageEnv = {}): Page {
  const win = doc.defaultView as Window & typeof globalThis;
  const $ = <T extends HTMLElement>(id: string): T => doc.getElementById(id) as T;
  const status = $("status");
  const note = $("note");
  const stage = $("stage");
  const canvas = $("canvas");
  const findings = $("findings");
  const findingsTitle = $("findings-title");
  const findingsList = $("findings-list");
  const fallback = $("fallback");
  const source = $("source");
  const sourceTitle = $("source-title");
  const sourceMore = $<HTMLDetailsElement>("source-more");
  const sourceText = $("source-text");
  const copy = $<HTMLButtonElement>("copy");

  const session = createSession(env.digest);
  /** Bumped when a call starts or ends: a result still being paired across it is dropped. */
  let epoch = 0;
  /** Bumped by every display and reset: a `lint` answer or a copy outcome for an older one is dropped. */
  let display = 0;
  let shown: CallInput | undefined;
  let callId: { id: unknown } | undefined;

  const view = createView({
    stage,
    canvas,
    onText: (on) => {
      status.textContent = on ? TEXT_HINT : HINT;
    },
  });

  // -------------------------------------------------------------------------
  // rendering
  // -------------------------------------------------------------------------

  function listDiagnostics(title: string, ds: DiagnosticJson[]): void {
    findingsTitle.textContent = title;
    findingsList.replaceChildren();
    if (ds.length === 0) {
      const li = doc.createElement("li");
      li.textContent = "None.";
      findingsList.append(li);
    }
    for (const d of ds) {
      const li = doc.createElement("li");
      li.className = d.severity;
      const code = doc.createElement("span");
      code.className = "code";
      code.textContent = d.code ?? d.severity;
      const where = d.line !== undefined ? ` (line ${d.line}, col ${d.col ?? 1})` : "";
      li.append(code, doc.createTextNode(` ${d.message}${where}`));
      findingsList.append(li);
    }
    findings.hidden = false;
  }

  function showText(text: string, statusText: string): void {
    view.clear();
    fallback.textContent = text;
    fallback.hidden = false;
    status.textContent = statusText;
  }

  /** The paired input, or nothing; `why` words what is not offered. */
  function showInput(input: CallInput | undefined, why?: string): void {
    shown = input;
    note.textContent = why ?? "";
    note.hidden = why === undefined;
    if (!input) {
      source.hidden = true;
      sourceText.textContent = "";
      sourceMore.open = false;
      return;
    }
    const json = input.kind === "plan-json";
    sourceTitle.textContent = json ? "This call's input, as Plan JSON (not .arch source)" : "This call's .arch source";
    copy.textContent = json ? "Copy as Plan JSON" : "Copy as code";
    sourceText.textContent = input.text;
    sourceText.dataset.format = json ? "plan-json" : "arch";
    sourceMore.open = false;
    source.hidden = false;
  }

  /** Everything the previous call left: drawing, text, findings, input. */
  function reset(statusText: string): void {
    epoch++;
    display++;
    view.clear();
    fallback.hidden = true;
    fallback.textContent = "";
    findings.hidden = true;
    findingsList.replaceChildren();
    showInput(undefined);
    status.textContent = statusText;
  }

  async function showLint(input: CallInput | undefined, compileDiagnostics: DiagnosticJson[], at: number) {
    if (input?.kind !== "arch" || !host.canCallTools()) {
      listDiagnostics("Compile diagnostics", compileDiagnostics);
      return;
    }
    try {
      const r = await host.callServerTool({ name: "lint", arguments: { source: input.text } });
      if (at !== display) return; // the page shows something else now
      const text = (r.content ?? []).find((c) => c.type === "text") as { text?: string } | undefined;
      const lint = JSON.parse(text?.text ?? "{}") as { diagnostics?: DiagnosticJson[] };
      listDiagnostics("Lint findings", [...compileDiagnostics, ...(lint.diagnostics ?? [])]);
    } catch {
      if (at !== display) return;
      listDiagnostics("Compile diagnostics (lint unavailable)", compileDiagnostics);
    }
  }

  async function render(result: ToolResultLike): Promise<void> {
    const at = epoch;
    const text = result.content?.find((c) => c.type === "text")?.text ?? "";
    let payload: CompilePayload | undefined;
    try {
      const v = JSON.parse(text) as unknown;
      if (v !== null && typeof v === "object" && !Array.isArray(v)) payload = v as CompilePayload;
    } catch {
      payload = undefined;
    }
    const pairing = await session.pair(payload ?? {});
    if (at !== epoch || !pairing.current) return; // a call started or ended while the hash was computed
    const input = pairing.ok ? pairing.input : undefined;
    // A result that is not this call's never replaces one that is: a late or foreign result is ignored.
    if (!pairing.ok && shown && session.isCurrent(shown)) {
      note.textContent = `A result that does not match this call was ignored. ${NOT_OFFERED[pairing.why]}`;
      note.hidden = false;
      return;
    }
    const why = pairing.ok ? undefined : NOT_OFFERED[pairing.why];
    const shownAt = ++display;
    if (!payload) {
      showText(text, "The result is not a compile result; shown as text.");
      findings.hidden = true;
      showInput(input, why);
      return;
    }
    const svg =
      typeof payload.output === "string" && payload.output.trimStart().startsWith("<svg") ? payload.output : "";
    const el = svg ? svgElement(svg, { parser: new win.DOMParser(), doc }) : undefined;
    if (!payload.ok || !el) {
      showText(
        typeof payload.output === "string" ? payload.output : JSON.stringify(payload, null, 2),
        payload.ok
          ? `Compiled to ${payload.format ?? "text"}; shown as text.`
          : (payload.error ?? "The plan did not compile."),
      );
      listDiagnostics("Compile diagnostics", payload.diagnostics ?? []);
      showInput(input, why);
      return;
    }
    fallback.hidden = true;
    view.show(el);
    status.textContent = view.text ? TEXT_HINT : HINT;
    showInput(input, why);
    await showLint(input, payload.diagnostics ?? [], shownAt);
  }

  // -------------------------------------------------------------------------
  // copy
  // -------------------------------------------------------------------------

  /** Select the input's text, opened, for the person to copy with the keyboard or the menu. */
  function selectInput(): void {
    sourceMore.open = true;
    win.getSelection()?.selectAllChildren(sourceText);
  }

  copy.addEventListener("click", async () => {
    const input = shown;
    if (!input) return;
    const at = display;
    const label = input.kind === "plan-json" ? "Plan JSON" : "source";
    try {
      if (!env.clipboard) throw new Error("no clipboard");
      await env.clipboard.writeText(input.text);
      if (at !== display) return;
      note.textContent = `Copied the call's ${label}.`;
    } catch {
      if (at !== display) return;
      selectInput();
      note.textContent = `This host did not allow copying; the ${label} is selected below: press Ctrl+C (⌘C on a Mac).`;
    }
    note.hidden = false;
  });

  return {
    input(args) {
      reset("Waiting for this call's result.");
      session.input(args);
    },
    partialInput() {
      reset("Receiving the call's input.");
      session.clear();
    },
    result: render,
    cancelled() {
      reset("The call was cancelled.");
      session.clear();
    },
    context(ctx) {
      const id = ctx?.toolInfo?.id;
      if (id === undefined) return;
      if (callId !== undefined && callId.id !== id) {
        reset("Waiting for a compile result.");
        session.clear();
      }
      callId = { id };
    },
    get shown() {
      return shown;
    },
  };
}
