/**
 * The viewer page: a `compile` result drawn or shown as text, its diagnostics, and the call's own
 * input to copy, apart from the MCP App handshake (`viewer.ts`) so a test can drive it.
 *
 * A result is paired with the call's input by `pairing.ts`. Only a paired result shows the call's
 * `source` ("Copy as code") and has its lint findings fetched from that source, or shows its
 * `plan_json` ("Copy Plan JSON"). `lint` takes only a source, so a Plan JSON call lists compile
 * diagnostics alone; it has no `.arch` original to save and no source for the next edit to start from.
 * A result that does not pair is shown with the reason, unless the current call already shows its
 * own result, which it never replaces. Every event that starts or ends a call (a complete or partial input, a
 * cancellation, a new call id from the host) first takes away everything the previous call left:
 * the drawing, the text, the findings and the input. An async step is dropped by a counter, never a
 * timer: a result whose hash was still being computed when a call started or ended, and a `lint`
 * answer or a clipboard refusal that arrives after the page showed something else.
 *
 * Two downloads (`download.ts` names the files and the routes): the drawing, and, for a paired result,
 * the call's `.arch` original. A click freezes one file (bytes, name, kind) and the request carries
 * that file, whatever the page shows by the time the host answers. Every request has one line in the
 * save log, which says only what was seen: "asking", then the host's word, never "saved". A request
 * still open when the page moves on stays in the log as an earlier drawing's; nothing else of that
 * drawing stays: the buttons, the by-hand text and the findings all belong to the drawing on show.
 *
 * "Use this version" (`choice.ts`) is the one thing that outlives a call: the choice, with its source,
 * stays whatever the page shows next, and only the person's clicks change it. Each such click may
 * hand the host one note for the model's context; nothing else on this page does, and no message is
 * ever sent.
 */
import {
  type Choice,
  cancelText,
  KEY,
  noteText,
  type Remembered,
  readRemembered,
  refOf,
  requestText,
  sameVersion,
  type VersionRef,
  writeRemembered,
} from "./choice.js";
import { createDisplay, type DisplayHost } from "./display.js";
import { type FileKind, fileName, hostContents, keepsEverything, MIME, type SaveFile } from "./download.js";
import { type CallInput, createSession, type Digest, sha256Hex, type Unpaired } from "./pairing.js";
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
  plan_json_hash?: unknown;
}

/** A tool result as the host sends it (MCP `CallToolResult`, the parts read here). */
export interface ToolResultLike {
  content?: Array<{ type: string; text?: string }>;
  isError?: boolean;
}

/** What the page needs from the MCP App host. */
export interface PageHost {
  /** Whether the host lets the app call the server's tools (`serverTools` capability). */
  canCallTools(): boolean;
  callServerTool(p: { name: string; arguments: Record<string, unknown> }): Promise<ToolResultLike>;
  /** Whether the host offers `downloadFile` (`hostCapabilities.downloadFile`); absent, it does not. */
  canDownload?(): boolean;
  /** `ui/download-file`: the host's word is `isError`; a rejection is a failure. */
  downloadFile?(p: { contents: ReturnType<typeof hostContents> }): Promise<{ isError?: boolean }>;
  /** `ui/request-display-mode`; the page asks only when the host context lists "fullscreen". */
  requestDisplayMode?: DisplayHost["request"];
  /** Whether the host takes text for the model's context (`hostCapabilities.updateModelContext`); absent, it does not. */
  canTakeContext?(): boolean;
  /** `ui/update-model-context`: replaces this card's earlier note; a rejection is a refusal or no answer. */
  updateContext?(text: string): Promise<unknown>;
}

export interface PageEnv {
  /** SHA-256 (Web Crypto, or `sha256.ts` where there is none). Without it no input can be confirmed or offered. */
  digest?: Digest;
  /** The clipboard; absent or refusing, the input is selected for the person to copy instead. */
  clipboard?: { writeText(text: string): Promise<void> };
  /** Present only in a top-level page: a Blob and an `a[download]` (`localSaver`). A framed page has none. */
  saveLocal?: (f: SaveFile) => void;
  /** This page is the top-level document: it may use the browser's Fullscreen API (`display.ts`). */
  topLevel?: boolean;
  /** The tab's `sessionStorage`; absent when the frame may not use it. It keeps a reference, never a plan. */
  store?: Pick<Storage, "getItem" | "setItem" | "removeItem">;
  /** The time of a click, epoch milliseconds. */
  now?: () => number;
}

/** The page's handlers, one per host notification. */
export interface Page {
  input(args: Record<string, unknown> | undefined): void;
  partialInput(): void;
  result(result: ToolResultLike): Promise<void>;
  cancelled(): void;
  /** A new `toolInfo.id` starts a call unless it could belong to an anonymous input still pairing. */
  context(
    ctx: { toolInfo?: { id?: unknown }; displayMode?: string; availableDisplayModes?: string[] } | undefined,
  ): void;
  /** The paired input on show now, if any (what "Copy" copies). */
  readonly shown: CallInput | undefined;
  /** The version the person chose in this card, if any. */
  readonly choice: Choice | undefined;
}

const HINT = "Drag to pan, scroll or +/− to zoom, Fit to reset.";
const TEXT_HINT = "Text mode: select a label to copy it. Press Text again to pan.";

/** Why the input is not offered, in the reader's words. */
const NOT_OFFERED: Record<Unpaired, string> = {
  "no-input": "This result arrived without its call's input, so there is no source to copy here.",
  "two-inputs": "The call passed both source and plan_json, so which one was drawn cannot be confirmed here.",
  "no-hash": "This result does not carry its source's hash, so its source cannot be confirmed or copied here.",
  "wrong-hash": "This result's source_hash does not match the call's source, so the source is not offered.",
  "other-input": "This result was drawn from a Plan JSON, not from the call's source, so the source is not offered.",
  "no-digest": "This page cannot compute SHA-256 here, so the call's source cannot be confirmed or copied.",
  "wrong-level": "This result is for another storey than the call asked for, so the call's input is not offered.",
  "wrong-format": "This result is in another format than the call asked for, so the call's input is not offered.",
  answered:
    "This call already has its result; a later one for the same source (a call with other options) is not this call's.",
};

/** For a call with both inputs whose result is not a drawing: the tool refuses it now (card RM9.548). */
const TWO_INPUTS_UNDRAWN =
  "The call passed both source and plan_json and nothing was drawn, so neither is offered here.";

/** The same, for a call that passed `plan_json`, where the words above name a source. */
const PLAN_JSON_NOT_OFFERED: Partial<Record<Unpaired, string>> = {
  "no-hash": "This result does not carry its Plan JSON's hash, so its input cannot be confirmed or copied here.",
  "wrong-hash": "This result's plan_json_hash does not match the call's Plan JSON, so the input is not offered.",
  "no-digest": "This page cannot compute SHA-256 here, so the call's Plan JSON cannot be confirmed or copied.",
  answered:
    "This call already has its result; a later one for the same Plan JSON (a call with other options) is not this call's.",
};

export function mountViewer(doc: Document, host: PageHost, env: PageEnv = {}): Page {
  const win = doc.defaultView as Window & typeof globalThis;
  const $ = <T extends HTMLElement>(id: string): T => doc.getElementById(id) as T;
  const status = $("status");
  const note = $("note");
  const stage = $("stage");
  const canvas = $("canvas");
  const screenNote = $("screen-note");
  const findings = $("findings");
  const findingsTitle = $("findings-title");
  const findingsList = $("findings-list");
  const fallback = $("fallback");
  const source = $("source");
  const sourceMore = $<HTMLDetailsElement>("source-more");
  const sourceText = $("source-text");
  const sourceTitle = $("source-title");
  const copy = $<HTMLButtonElement>("copy");
  const save = $("save");
  const saveHelp = $("save-help");
  const saveLog = $("save-log");
  const manual = $<HTMLDetailsElement>("manual");
  const manualTitle = $("manual-title");
  const manualText = $("manual-text");
  const rows = {
    svg: { row: $("svg-row"), button: $<HTMLButtonElement>("save-svg"), name: $("svg-name") },
    arch: { row: $("arch-row"), button: $<HTMLButtonElement>("save-arch"), name: $("arch-name") },
  };

  const next = $("next");
  const use = $<HTMLButtonElement>("use");
  const unuse = $<HTMLButtonElement>("unuse");
  const nextFrom = $("next-from");
  const nextSays = $("next-says");
  const nextElsewhere = $("next-elsewhere");
  const nextCopy = $("next-copy");
  const nextChange = $<HTMLTextAreaElement>("next-change");
  const nextMore = $<HTMLDetailsElement>("next-more");
  const nextTitle = $("next-title");
  const nextText = $("next-text");

  const session = createSession(env.digest);
  /** Bumped when a call starts or ends: a result still being paired across it is dropped. */
  let epoch = 0;
  /** Bumped by every display and reset: a `lint` answer or a copy outcome for an older one is dropped. */
  let display = 0;
  let shown: CallInput | undefined;
  // Only an ID received before an input can label it. An anonymous input is still a current call.
  let lastCallId: unknown;
  let pendingCall: string | undefined;
  let currentCall: string | undefined;
  // Cancellation and partial input clear the drawing, but an id for the old input can still arrive.
  // "refused": a result with no hash came, a refusal of this input or a late one of an earlier call.
  // "doubted": then an id came, so either this input still gets its result or the next call has begun.
  let anonymousInput: "waiting" | "answered" | "refused" | "doubted" | undefined;

  /** The drawing on show, as a file: the compiler's text, ready once its hash is known (or cannot be). */
  let drawing: { text: string; level?: number; hash?: string; ready: boolean } | undefined;
  /** The paired result's `source_hash`: SHA-256 of `shown.text`, as `pairing.ts` checked; a Plan JSON call has none. */
  let sourceHash: string | undefined;
  /** Whether the findings on the page are the final list, and how many it holds (errors and warnings alike). */
  let findingsKnown = false;
  let unresolved = 0;
  /** Why the drawing is not offered as a file, when it is not. */
  let saveWhy = "";
  /** `<display>:<kind>`: a host request that has not answered. */
  const inflight = new Set<string>();
  /** One line per save request. */
  const log: Array<{ li: HTMLElement; base: string; display: number; pending: boolean }> = [];

  const view = createView({
    stage,
    canvas,
    onText: (on) => {
      status.textContent = on ? TEXT_HINT : HINT;
    },
  });

  const screen = createDisplay({
    doc,
    stage,
    button: $<HTMLButtonElement>("full"),
    ...(host.requestDisplayMode ? { host: { request: host.requestDisplayMode } } : {}),
    topLevel: env.topLevel === true,
    say: (m) => {
      screenNote.textContent = m;
      screenNote.hidden = m === "";
    },
    token: () => display,
  });

  // -------------------------------------------------------------------------
  // rendering
  // -------------------------------------------------------------------------

  function listDiagnostics(title: string, ds: DiagnosticJson[], final = false): void {
    findingsTitle.textContent = title;
    findingsList.replaceChildren();
    findingsKnown = final;
    unresolved = ds.length;
    refreshSave();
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
    drawing = undefined;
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
    } else {
      sourceTitle.textContent = input.planJson ? "This call's Plan JSON" : "This call's .arch source";
      copy.textContent = input.planJson ? "Copy Plan JSON" : "Copy as code";
      sourceText.textContent = input.text;
      sourceMore.open = false;
      source.hidden = false;
    }
    refreshSave();
  }

  /** Everything the previous call left: drawing, text, findings, input. */
  function reset(statusText: string): void {
    epoch++;
    currentCall = undefined;
    bumpDisplay();
    view.clear();
    screenNote.textContent = "";
    screenNote.hidden = true;
    fallback.hidden = true;
    fallback.textContent = "";
    findings.hidden = true;
    findingsList.replaceChildren();
    showInput(undefined);
    status.textContent = statusText;
  }

  async function showLint(input: CallInput | undefined, compileDiagnostics: DiagnosticJson[], at: number) {
    // `final` only when lint itself answered without `isError`: anything else leaves the findings unproven.
    if (!input || input.planJson || !host.canCallTools()) {
      listDiagnostics("Compile diagnostics", compileDiagnostics);
      return;
    }
    try {
      const r = await host.callServerTool({ name: "lint", arguments: { source: input.text } });
      if (at !== display) return; // the page shows something else now
      if (r.isError) {
        listDiagnostics("Compile diagnostics (lint unavailable)", compileDiagnostics);
        return;
      }
      const text = (r.content ?? []).find((c) => c.type === "text") as { text?: string } | undefined;
      const lint = JSON.parse(text?.text ?? "{}") as { diagnostics?: DiagnosticJson[] };
      // Standalone lint repeats the off-wall warnings already in this drawing's compile result.
      const findings = (lint.diagnostics ?? []).filter((d) => !/^W_(DOOR|WINDOW|OPENING)_OFF_WALL$/.test(d.code ?? ""));
      listDiagnostics("Lint findings", [...compileDiagnostics, ...findings], true);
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
    // Every result of the tool carries a hash of its input; a call refused before the tool ran (a rate
    // limit) has none, so nothing says which call it answers: the input is kept, only no longer sure to
    // get a result (`context` below). Two inputs get an answer but never a paired one. A foreign result
    // (another input's hash, a wrong level or format) must still leave the real input waiting.
    const signed = typeof payload?.source_hash === "string" || typeof payload?.plan_json_hash === "string";
    if (signed && (pairing.ok || pairing.why === "two-inputs")) {
      // The input was not refused after all, so the id that came since was its own late one, not the next call's.
      if (anonymousInput === "doubted") {
        pendingCall = undefined;
        anonymousInput = undefined;
      } else if (anonymousInput) anonymousInput = "answered";
    } else if (!signed && anonymousInput === "waiting") anonymousInput = "refused";
    const input = pairing.ok ? pairing.input : undefined;
    const notOffered = (w: Unpaired) =>
      w === "two-inputs" && payload?.ok === false
        ? TWO_INPUTS_UNDRAWN
        : ((pairing.planJson ? PLAN_JSON_NOT_OFFERED[w] : undefined) ?? NOT_OFFERED[w]);
    // A result that is not this call's never replaces one that is: a late or foreign result is ignored.
    if (!pairing.ok && shown && session.isCurrent(shown)) {
      note.textContent = `A result that does not match this call was ignored. ${notOffered(pairing.why)}`;
      note.hidden = false;
      return;
    }
    const why = pairing.ok ? undefined : notOffered(pairing.why);
    bumpDisplay();
    const shownAt = display;
    sourceHash = input && !input.planJson && typeof payload?.source_hash === "string" ? payload.source_hash : undefined;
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
    const file: NonNullable<typeof drawing> = {
      text: svg,
      ...(Number.isInteger(payload.level) ? { level: payload.level as number } : {}),
      ready: false,
    };
    drawing = file;
    saveWhy = keepsEverything(svg, el, new win.DOMParser())
      ? ""
      : "The drawing was changed to show it here, so a file of it would not match what is on screen: no SVG is offered.";
    const hashed = saveWhy
      ? Promise.resolve()
      : sha256Hex(svg, env.digest).then((hash) => {
          if (drawing !== file) return; // the page moved on while the hash was computed
          if (hash !== undefined) file.hash = hash;
          file.ready = true;
          refreshSave();
        });
    refreshSave();
    await showLint(input, payload.diagnostics ?? [], shownAt);
    await hashed;
  }

  // -------------------------------------------------------------------------
  // save
  // -------------------------------------------------------------------------

  /** A new drawing, or none: everything that belonged to the last one goes, a request still open stays in the log. */
  function bumpDisplay(): void {
    display++;
    drawing = undefined;
    sourceHash = undefined;
    findingsKnown = false;
    unresolved = 0;
    saveWhy = "";
    manual.hidden = true;
    manual.open = false;
    manualText.textContent = "";
    for (const e of log.splice(0).filter((l) => l.pending)) {
      log.push(e);
      paint(e);
    }
    for (const li of Array.from(saveLog.children)) if (!log.some((e) => e.li === li)) li.remove();
    refreshSave();
  }

  function paint(e: (typeof log)[number]): void {
    e.li.textContent = (e.display === display ? "" : "Earlier drawing: ") + e.base;
  }

  function say(base: string, pending = false): (typeof log)[number] {
    const e = { li: doc.createElement("li"), base, display, pending };
    paint(e);
    log.push(e);
    saveLog.append(e.li);
    refreshSave();
    return e;
  }

  function routeNow(): "host" | "local" | "manual" {
    if (host.canDownload?.() && host.downloadFile) return "host";
    return env.saveLocal ? "local" : "manual";
  }

  /** The file a click would take now: its bytes and its name, from what is on show. */
  function fileFor(kind: FileKind): SaveFile | undefined {
    const draft = !findingsKnown || unresolved > 0;
    if (kind === "svg") {
      if (!drawing?.ready) return undefined;
      const name = fileName("svg", {
        draft,
        ...(drawing.hash !== undefined ? { hash: drawing.hash } : {}),
        ...(drawing.level !== undefined ? { level: drawing.level } : {}),
      });
      return { kind, name, mime: MIME.svg, text: drawing.text };
    }
    if (!shown || sourceHash === undefined) return undefined;
    return { kind, name: fileName("arch", { hash: sourceHash, draft }), mime: MIME.arch, text: shown.text };
  }

  function refreshSave(): void {
    const route = routeNow();
    let offered = false;
    for (const kind of ["svg", "arch"] as const) {
      const f = fileFor(kind);
      const r = rows[kind];
      r.row.hidden = !f;
      if (!f) continue;
      offered = true;
      r.name.textContent = f.name;
      const what = kind === "svg" ? "SVG" : ".arch original";
      r.button.textContent = route === "manual" ? `Show ${what} to save by hand` : `Download ${what}`;
      r.button.disabled = inflight.has(`${display}:${kind}`);
    }
    const help: string[] = [];
    if (saveWhy) help.push(saveWhy);
    if (offered && route === "manual")
      help.push(
        "This host gives the viewer no file save. The button shows the file's text, selected: paste it into a file with the name shown.",
      );
    if (offered) {
      if (!findingsKnown) help.push("Lint has not confirmed the findings are empty, so the files are named draft.");
      else if (unresolved > 0)
        help.push(
          `${unresolved} finding${unresolved === 1 ? " is" : "s are"} listed above, so the files are named draft.`,
        );
    }
    saveHelp.textContent = help.join(" ");
    saveHelp.hidden = help.length === 0;
    save.hidden = !offered && help.length === 0 && log.length === 0;
    refreshNext();
  }

  /** Select the pre's original text for a keyboard or menu copy. */
  function selectForCopy(block: HTMLElement): void {
    const selection = win.getSelection();
    const text = block.firstChild;
    const value = text?.nodeValue;
    if (text && value?.endsWith("\n")) {
      // Chromium drops the last newline on copy unless the final empty line has a box.
      // Give it one, but keep it outside the selection, even on a repeated click.
      if (!text.nextSibling) block.append(doc.createElement("br"));
      selection?.setBaseAndExtent(text, 0, text, value.length);
    } else selection?.selectAllChildren(block);
  }

  /** The file's text, selected, with its name: the way to save where the page cannot. */
  async function showManual(f: SaveFile, at: number): Promise<void> {
    manualTitle.textContent = `Text of ${f.name}: save it as a file with exactly this name`;
    manualText.textContent = f.text;
    manual.hidden = false;
    manual.open = true;
    selectForCopy(manualText);
    try {
      if (!env.clipboard) throw new Error("no clipboard");
      await env.clipboard.writeText(f.text);
      if (at === display) say(`Copied the text of ${f.name}: paste it into a file with that name.`);
    } catch {
      if (at === display)
        say(
          `The text of ${f.name} is selected below: press Ctrl+C (⌘C on a Mac), then paste it into a file with that name.`,
        );
    }
  }

  async function saveFile(kind: FileKind): Promise<void> {
    const f = fileFor(kind);
    if (!f) return;
    const at = display;
    const key = `${at}:${kind}`;
    if (inflight.has(key)) return;
    const route = routeNow();
    if (route === "manual") return showManual(f, at);
    if (route === "local") {
      try {
        env.saveLocal?.(f);
        say(
          `Asked the browser to download ${f.name}. Whether and where it is kept is the browser's choice: check your downloads.`,
        );
      } catch {
        say(`The browser did not take the download of ${f.name}; nothing was saved.`);
        await showManual(f, at);
      }
      return;
    }
    inflight.add(key);
    const line = say(`Asking the host to download ${f.name}…`, true);
    refreshSave();
    let base: string;
    let failed = false;
    try {
      const r = await host.downloadFile?.({ contents: hostContents(f) });
      if (r?.isError) {
        failed = true;
        base = `The host did not download ${f.name} (refused or cancelled). Nothing was saved by this viewer.`;
      } else {
        base = `The host reported no error for ${f.name}. It does not say whether or where the file was written: check your downloads.`;
      }
    } catch {
      failed = true;
      base = `No answer from the host for ${f.name}; it may or may not have been saved. The file's text is shown below to save by hand.`;
    }
    inflight.delete(key);
    line.pending = false;
    line.base = base;
    paint(line);
    refreshSave();
    // The by-hand text is for the drawing on show: a failure for an earlier one leaves nothing behind.
    if (failed && at === display) await showManual(f, at);
  }

  rows.svg.button.addEventListener("click", () => void saveFile("svg"));
  rows.arch.button.addEventListener("click", () => void saveFile("arch"));

  // -------------------------------------------------------------------------
  // copy
  // -------------------------------------------------------------------------

  /** Select the input's text, opened, for the person to copy with the keyboard or the menu. */
  function selectInput(): void {
    sourceMore.open = true;
    selectForCopy(sourceText);
  }

  copy.addEventListener("click", async () => {
    const input = shown;
    if (!input) return;
    const at = display;
    try {
      if (!env.clipboard) throw new Error("no clipboard");
      await env.clipboard.writeText(input.text);
      if (at !== display) return;
      note.textContent = `Copied the call's ${input.planJson ? "Plan JSON" : "source"}.`;
    } catch {
      if (at !== display) return;
      selectInput();
      note.textContent = `This host did not allow copying; the ${input.planJson ? "Plan JSON" : "source"} is selected below: press Ctrl+C (⌘C on a Mac).`;
    }
    note.hidden = false;
  });

  // -------------------------------------------------------------------------
  // the next edit
  // -------------------------------------------------------------------------

  const now = env.now ?? Date.now;
  /** Only a click here can change this choice. The tab cannot identify the chat that holds its note. */
  let choice: Choice | undefined;
  /** What the tab remembers from another card, or from this one before it was opened again: never a choice by itself. */
  let remembered: Remembered | undefined;
  /** Whether this card could write the choice when it was made. */
  let kept = false;
  /** The host was handed a note from this card, or the tab remembers a click in one: it may hold an earlier choice still. */
  let mayHold = false;
  /** Bumped by every click that changes the choice: an answer for an older one says nothing. */
  let turn = 0;
  /** The host has not answered the note of the current choice. */
  let telling = false;
  let cancellationAdvice: Text | undefined;

  // An older card's cancellation must leave a newer reminder byte-for-byte intact.
  // Keep just the cancellation time alongside it until the next reminder is written.
  const cancelKey = KEY + ".cancelled-at";

  function stored(key = KEY): Remembered | undefined {
    try {
      const record = readRemembered(env.store?.getItem(key));
      // Even a hidden record can have left a note in the chat.
      if (record) mayHold = true;
      return record;
    } catch {
      return undefined;
    }
  }

  // Two live cards that saw the same click can recognise its immediate successor.
  // A fresh card has no such history, so it hides future reminders.
  function nextTime(time: number): number {
    return Math.max(time, (remembered?.at ?? 0) + 1, (choice?.at ?? 0) + 1);
  }

  function reminder(record: Remembered | undefined, time = now()): Remembered | undefined {
    return record && record.at <= nextTime(time) ? record : undefined;
  }

  function clickTime() {
    const time = now();
    // A storage event may still be queued. Order notes after every valid click,
    // including one made before a clock correction, even if its reminder is hidden.
    const record = stored();
    const last = Math.max(record?.at ?? 0, stored(cancelKey)?.at ?? 0);
    // Stay within ECMAScript's TimeClip range even for a record at its upper endpoint.
    const when = Math.min(8.64e15, Math.max(nextTime(time), last + 1));
    return { when, latest: reminder(record, time) };
  }

  function forget(key: string): void {
    try {
      env.store?.removeItem(key);
    } catch {
      // The host may deny storage.
    }
  }

  function remember(r: Remembered, key = KEY): boolean {
    try {
      if (!env.store) return false;
      env.store.setItem(key, writeRemembered(r));
      if (key === KEY) forget(cancelKey);
      return true;
    } catch {
      // A failed reminder write must not leave the earlier choice on offer.
      if (key === KEY) forget(KEY);
      return false;
    }
  }

  /** The version on show, when it is drawn and its source is confirmed: the only one that can be chosen. */
  function versionOnShow(): { ref: VersionRef; source: string } | undefined {
    return drawing && shown && sourceHash !== undefined
      ? { ref: refOf(shown, sourceHash), source: shown.text }
      : undefined;
  }

  function showRequest(): void {
    nextTitle.textContent = "Show the request";
    nextText.textContent = choice ? requestText(choice, nextChange.value) : "";
  }

  function refreshNext(): void {
    const on = versionOnShow();
    const chosen = on !== undefined && choice !== undefined && sameVersion(on.ref, choice.ref);
    use.hidden = !on;
    // Not a toggle: pressing it again renews the choice, and only "Cancel the choice" takes it back.
    if (chosen) use.setAttribute("aria-current", "true");
    else use.removeAttribute("aria-current");
    // Even an exact match in this tab cannot identify the chat that holds the note.
    unuse.hidden = !choice;
    nextCopy.hidden = !choice;
    let from = "No version is chosen on this card for the next edit.";
    if (choice)
      from =
        (chosen
          ? "You chose this version for your next edit."
          : "For your next edit you chose an earlier version, not the one this card shows now.") +
        " The choice is for that one edit: after it, choose again." +
        " Only the latest choice or cancellation accepted in this chat counts." +
        (kept ? "" : " Other cards cannot see this choice. The chat may still use it after this card closes.");
    else if (on && remembered?.ref && sameVersion(on.ref, remembered.ref)) {
      const when = new Date(remembered.at).toLocaleString();
      from =
        `This version was chosen in this browser tab (${when}). This card cannot tell whether that was in this conversation.` +
        " This chat may still go by this version. Press “Use this version” to confirm it." +
        " To take it back, press “Use this version” and then “Cancel the choice”.";
    }
    nextFrom.textContent = from;
    // What was last said (a cancellation the chat may not have taken) stays readable with nothing to choose.
    next.hidden = !on && !choice && nextSays.textContent === "";
  }

  /** Hand the host one note, on a click. "none" when it takes none, "failed" when it refused or did not answer. */
  async function tell(text: string): Promise<"taken" | "none" | "failed"> {
    if (!host.canTakeContext?.() || !host.updateContext) return "none";
    mayHold = true;
    try {
      await host.updateContext(text);
      return "taken";
    } catch {
      return "failed";
    }
  }

  async function choose(): Promise<void> {
    const on = versionOnShow();
    if (!on) return;
    // A second click while the host is still being told is the same click.
    if (telling && choice && sameVersion(choice.ref, on.ref)) return;
    const at = ++turn;
    const { when } = clickTime();
    choice = { ...on, at: when, ...(currentCall !== undefined ? { call: currentCall } : {}) };
    cancellationAdvice = undefined;
    remembered = undefined;
    nextElsewhere.textContent = "";
    kept = remember({ ref: choice.ref, at: choice.at });
    telling = true;
    const earlier = mayHold;
    nextSays.textContent = "Passing your choice to the chat…";
    showRequest();
    refreshNext();
    const told = await tell(noteText(choice));
    if (at !== turn) return; // the person has chosen again or cancelled
    telling = false;
    nextSays.textContent =
      told === "taken"
        ? "The chat accepted your choice. No message was sent. If this is still your choice, write what should change in your next message. Copy the request below if the answer starts from another version."
        : told === "none"
          ? "This chat cannot take your choice from here. Copy the request below if you still want this version."
          : `The chat did not confirm your choice. Copy the request below if you still want this version.${earlier ? " The chat may still go by an earlier choice; the request says that it replaces it." : ""}`;
  }

  async function cancelChoice(): Promise<void> {
    if (!choice) return;
    const at = ++turn;
    const { when, latest } = clickTime();
    const later = latest && latest.at > choice.at ? latest : undefined;
    remember({ at: when }, later ? cancelKey : KEY);
    choice = undefined;
    remembered = { at: when };
    nextElsewhere.textContent = "";
    telling = false;
    nextChange.value = "";
    nextMore.open = false;
    showRequest();
    nextSays.textContent = "Choice cancelled on this card.";
    const focused = doc.activeElement === unuse || doc.activeElement === doc.body;
    refreshNext();
    // The button that was pressed is gone: its place goes to the one beside it, or to the sentence above.
    if (focused) (use.hidden ? nextFrom : use).focus({ preventScroll: true });
    const told = await tell(cancelText(when));
    if (at !== turn || told === "none") return;
    if (told === "failed")
      nextSays.textContent +=
        " The chat did not confirm it and may still go by an earlier choice. If you have not chosen again, say in your next message that no version is chosen.";
    else if (later?.ref && remembered.at === when && stored()?.at === later.at) {
      // This sentence applies only to the record we preserved. The host's reply and
      // the storage event for a newer click can arrive in either order.
      cancellationAdvice = doc.createTextNode(
        " If the later choice recorded in this tab was made in this chat, it is cancelled there too.",
      );
      nextSays.append(cancellationAdvice);
    }
  }

  /** Copy one text of the choice; refused, it is shown selected. */
  async function copyNext(what: "request" | "source"): Promise<void> {
    if (!choice) return;
    const at = turn;
    const text = what === "source" ? choice.source : requestText(choice, nextChange.value);
    const name = what === "source" ? "original source" : "request";
    let copied = true;
    try {
      if (!env.clipboard) throw new Error("no clipboard");
      await env.clipboard.writeText(text);
    } catch {
      copied = false;
    }
    if (at !== turn) return;
    if (copied) {
      nextSays.textContent = `Copied the ${name}.`;
      return;
    }
    nextTitle.textContent = `The ${name}`;
    nextText.textContent = text;
    nextMore.open = true;
    selectForCopy(nextText);
    nextSays.textContent = `This host did not allow copying; the ${name} is selected below: press Ctrl+C (⌘C on a Mac).`;
  }

  // The second click of a double click, and the clicks of a key held down, are not a second decision.
  for (const [button, act] of [
    [use, choose],
    [unuse, cancelChoice],
  ] as const) {
    button.addEventListener("click", (e) => {
      if (e.detail <= 1) void act();
    });
    button.addEventListener("keydown", (e) => {
      if (e.repeat && (e.key === "Enter" || e.key === " ")) e.preventDefault();
    });
  }
  nextChange.addEventListener("input", showRequest);
  $("copy-request").addEventListener("click", () => void copyNext("request"));
  $("copy-chosen").addEventListener("click", () => void copyNext("source"));
  // An event can come from a different chat. Keep the local choice, controls and host response
  // (including a refusal still on its way). Only the reminder or the separate live region changes.
  win.addEventListener("storage", (e) => {
    if (e.key !== KEY || e.storageArea !== env.store) return;
    const latest = reminder(stored());
    if (!latest || latest.at <= (remembered?.at ?? choice?.at ?? 0)) return;
    remembered = latest;
    cancellationAdvice?.remove();
    cancellationAdvice = undefined;
    if (choice) {
      nextElsewhere.textContent = latest.ref
        ? "This tab recorded a later choice. It may be from another chat."
        : "This tab recorded a later cancellation. It may be from another chat.";
    } else refreshNext();
  });
  remembered = reminder(stored());
  refreshNext();

  return {
    input(args) {
      reset("Waiting for this call's result.");
      currentCall = pendingCall;
      anonymousInput = currentCall === undefined ? "waiting" : undefined;
      pendingCall = undefined;
      session.input(args);
    },
    partialInput() {
      reset("Receiving the call's input.");
      session.clear();
    },
    result: render,
    cancelled() {
      pendingCall = undefined;
      reset("The call was cancelled.");
      session.clear();
    },
    context(ctx) {
      screen.context(ctx);
      const id = ctx?.toolInfo?.id;
      if (id === undefined) {
        if (ctx?.toolInfo !== undefined) pendingCall = undefined;
        return;
      }
      if (id === lastCallId) return;
      const first = lastCallId === undefined;
      lastCallId = id;
      // A late id can follow a previous named call, or arrive after the anonymous
      // input was interrupted. Never clear an input still pairing or lend its id to the next one.
      const ambiguous =
        anonymousInput === "waiting" || (first && (anonymousInput === "answered" || anonymousInput === "refused"));
      // After a refusal the id may be the next call's, or this input's own if the refusal was another
      // call's: the display starts over, and the input stays until its result or the next input comes.
      const refused = anonymousInput === "refused";
      anonymousInput = refused && !ambiguous ? "doubted" : undefined;
      if (ambiguous) return;
      if (!first) {
        reset("Waiting for a compile result.");
        if (!refused) session.clear();
      }
      // Never coerce host objects or let a string add prose to the note or the copied request.
      if (typeof id === "string" && /^[\w.:-]{1,128}$/.test(id)) pendingCall = id;
      else pendingCall = Number.isSafeInteger(id) ? String(id) : undefined;
    },
    get shown() {
      return shown;
    },
    get choice() {
      return choice;
    },
  };
}
