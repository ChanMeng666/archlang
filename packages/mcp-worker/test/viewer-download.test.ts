/**
 * The viewer's two downloads: the drawing and the call's `.arch` original (`src/viewer/download.ts`,
 * `src/viewer/page.ts`).
 *
 * Every result here is the hosted Worker's own answer to a real `tools/call`, as `viewer-pairing.test.ts`
 * drives it, so the bytes, the hashes and the diagnostics are the tool's, not a mock's. The page runs in
 * jsdom with a fake host that records each `ui/download-file` request and answers it as the test says
 * (held, accepted, refused, rejected). The tests check the page and requests without timing them.
 *
 * Facts relied on, each held here against the real thing: `compile` echoes the drawing as `output`,
 * starting `<svg`; its `source_hash` is SHA-256 of the input's UTF-8 (so the original's name is the
 * start of the hash of the file's own bytes); the sanitiser removes nothing from a compiler drawing
 * (`keepsEverything`); the SDK's request and capability shapes are the ones the page sends and reads.
 *
 * What jsdom cannot show: a real host's confirmation dialog or its answer to a real download, a real
 * browser's `a[download]` (the click is captured, no file is written), a sandboxed frame refusing one
 * (the page never tries one in a frame, so this is a decision, not a measurement), and a real engine's
 * copy of a selection (the selection's text is read instead).
 */
import { createHash, webcrypto } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { McpUiDownloadFileRequestSchema, McpUiHostCapabilitiesSchema } from "@modelcontextprotocol/ext-apps";
import { compile } from "@chanmeng666/archlang";
import { JSDOM } from "jsdom";
import { afterEach, describe, expect, it } from "vitest";
import { makeWorker } from "../src/app.js";
import {
  fileName,
  hostContents,
  isTopLevel,
  keepsEverything,
  localSaver,
  type SaveFile,
} from "../src/viewer/download.js";
import { mountViewer, type Page, type ToolResultLike } from "../src/viewer/page.js";
import { svgElement } from "../src/viewer/svg-element.js";
import { resourcePaths } from "../scripts/resource-paths.mjs";

if (!(globalThis as { crypto?: unknown }).crypto) {
  Object.defineProperty(globalThis, "crypto", { value: webcrypto, configurable: true });
}

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, "..", "..", "..");
const read = (rel: string) => readFileSync(join(REPO, rel), "utf8");
const resources = Object.fromEntries(
  Object.entries(resourcePaths(read("packages/mcp/src/server.ts"))).map(([n, rel]) => [n, read(rel)]),
) as never;
const worker = makeWorker({ resources, viewerHtml: "<!doctype html>", version: "0.0.0-test", renderVersion: "t" });

let rpcId = 0;
async function call(name: string, args: Record<string, unknown>): Promise<ToolResultLike> {
  const res = await worker.fetch(
    new Request("https://mcp.test/mcp", {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
      body: JSON.stringify({ jsonrpc: "2.0", id: ++rpcId, method: "tools/call", params: { name, arguments: args } }),
    }),
    {} as Env,
    { waitUntil: () => {} } as unknown as ExecutionContext,
  );
  return ((await res.json()) as { result: ToolResultLike }).result;
}
const compileCall = (args: Record<string, unknown>) => call("compile", args);
const payloadOf = (r: ToolResultLike) => JSON.parse(r.content!.find((c) => c.type === "text")!.text!);
const sha = (text: string) => createHash("sha256").update(text, "utf8").digest("hex");

// Two storeys, a compile warning (it fails under strict), so lint and compile both list findings.
const SRC = [
  "# Two desks: the living room keeps its clear span.",
  'plan "Two desks" {',
  '  level 0 "Ground" {',
  '    room id=r_living at (0,0) size 4000x3000 label "Living"  # the long room',
  "    keep min clear r_living 2800",
  "  }",
  '  level 1 "Upper" {',
  '    room id=r_study at (0,0) size 4000x3000 label "Study"',
  "  }",
  "}",
  "",
].join("\n");
const BROKEN = 'plan "Broken" {\n  room at (0,0) size 4000x label "Oops"\n}\n';
// A plan with no finding at all, compile or lint: every room has a window and an entrance.
const CLEAN = [
  'plan "Clean" {',
  '  room id=hall at (0,0) size 2000x3000 label "Hall"',
  '  room id=living right-of hall size 4000x3000 label "Living"',
  "  wall exterior thickness 200 { (0,0) (6000,0) (6000,3000) (0,3000) close }",
  "  wall partition thickness 100 { (2000,0) (2000,3000) }",
  "  door on exterior at 1000 width 900",
  "  door between hall and living at center width 900",
  "  window on exterior at 3500 width 1200",
  "  window on exterior at 5000 width 1200",
  "}",
  "",
].join("\n");
// Two different drawings with no finding between them to confuse a name.
// A compile warning shows in the compile diagnostics themselves, with no lint to call.
const OVERLAP =
  'plan "Over" {\n  room at (0,0) size 4000x3000 label "A"\n  room at (2000,0) size 4000x3000 label "B"\n}\n';
const CLEAN_B = CLEAN.replace("Clean", "Clean B").replace('label "Hall"', 'label "Lobby"');

const PAGE = readFileSync(new URL("../src/viewer/viewer.html", import.meta.url), "utf8");
const BODY = PAGE.slice(PAGE.indexOf("<body>") + 6, PAGE.indexOf("<script"));
const digest = (b: Uint8Array<ArrayBuffer>) => webcrypto.subtle.digest("SHA-256", b);
const settle = async () => {
  for (let i = 0; i < 4; i++) await new Promise<void>((r) => setImmediate(r));
};

// Under load, 1000 setImmediate turns can finish before Web Crypto's worker pool returns the SVG digest.
// Give the worker time between checks while lint stays on hold.
const until = async (cond: () => boolean, what: string) => {
  for (let i = 0; i < 1000 && !cond(); i++) await new Promise<void>((r) => setTimeout(r, 1));
  if (!cond()) throw new Error(`never happened: ${what}`);
};

type Answer = "ok" | "hold" | "refuse" | "reject";
interface DownloadRequest {
  contents: ReturnType<typeof hostContents>;
}
interface Rig {
  page: Page;
  win: JSDOM["window"];
  el: (id: string) => HTMLElement;
  /** Every `ui/download-file` request the page sent, in order. */
  requests: DownloadRequest[];
  /** What a top-level page's Blob route was handed. */
  local: SaveFile[];
  copied: string[];
  /** Release a held download: accepted, refused (`isError`) or rejected. */
  release: (i: number, how: "ok" | "refuse" | "reject") => void;
  /** Lint answers held back until released. */
  releaseLint: () => void;
  click: (id: string) => Promise<void>;
  /** The file a request carries. */
  file: (i: number) => { name: string; mime: string; text: string };
  names: () => { svg: string | undefined; arch: string | undefined };
  log: () => string;
}

const doms: JSDOM[] = [];
const held: Array<() => void> = [];
afterEach(async () => {
  // Work a test left running (a held lint answer, a result still being drawn) ends before its window closes.
  for (const release of held.splice(0)) release();
  await settle();
  for (const d of doms.splice(0)) d.window.close();
});

function rig(
  o: {
    /** The host offers `downloadFile` (default), or does not (a function may still exist; it must not be called). */
    capable?: boolean;
    answer?: Answer;
    /** A top-level page: the Blob route exists; "throw": it refuses. */
    local?: boolean | "throw";
    clipboard?: "allow" | "deny" | "none";
    digest?: boolean;
    holdLint?: boolean;
    tools?: boolean;
    /** Lint fails: the call is rejected (a timeout, a 429), or answers `isError`. */
    lint?: "reject" | "isError";
  } = {},
): Rig {
  const dom = new JSDOM(`<!doctype html><body>${BODY}</body>`);
  doms.push(dom);
  const win = dom.window;
  const requests: DownloadRequest[] = [];
  const local: SaveFile[] = [];
  const copied: string[] = [];
  const downloads: Array<{ ok: () => void; refuse: () => void; reject: () => void }> = [];
  const lintGates: Array<() => void> = [];
  held.push(() => {
    for (const r of lintGates.splice(0)) r();
  });
  const answer = o.answer ?? "ok";
  const clip = o.clipboard ?? "allow";
  const page = mountViewer(
    win.document,
    {
      canCallTools: () => o.tools !== false,
      async callServerTool(p) {
        if (o.lint === "reject") throw new Error("429");
        if (o.lint === "isError") return { isError: true, content: [{ type: "text", text: "rate limited" }] };
        const result = call(p.name, p.arguments);
        if (o.holdLint) await new Promise<void>((r) => lintGates.push(r));
        return result;
      },
      canDownload: () => o.capable !== false,
      async downloadFile(p) {
        requests.push(p);
        if (answer === "refuse") return { isError: true };
        if (answer === "reject") throw new Error("host said no");
        if (answer === "hold")
          return new Promise((resolveDownload, rejectDownload) => {
            downloads[requests.length - 1] = {
              ok: () => resolveDownload({}),
              refuse: () => resolveDownload({ isError: true }),
              reject: () => rejectDownload(new Error("host said no")),
            };
          });
        return {};
      },
    },
    {
      ...(o.digest === false ? {} : { digest }),
      ...(clip === "none"
        ? {}
        : {
            clipboard: {
              writeText: async (t: string) => {
                if (clip === "deny") throw new win.DOMException("Write permission denied.", "NotAllowedError");
                copied.push(t);
              },
            },
          }),
      ...(o.local
        ? {
            saveLocal: (f: SaveFile) => {
              if (o.local === "throw") throw new Error("blocked");
              local.push(f);
            },
          }
        : {}),
    },
  );
  const el = (id: string) => win.document.getElementById(id)!;
  const shownName = (kind: "svg" | "arch") => (el(`${kind}-row`).hidden ? undefined : el(`${kind}-name`).textContent!);
  return {
    page,
    win,
    el,
    requests,
    local,
    copied,
    release: (i, how) => downloads[i]![how === "ok" ? "ok" : how](),
    releaseLint: () => {
      for (const r of lintGates.splice(0)) r();
    },
    click: async (id) => {
      el(id).dispatchEvent(new win.MouseEvent("click", { bubbles: true }));
      await settle();
    },
    file: (i) => {
      const r = requests[i]!.contents[0]!.resource;
      return { name: r.uri.replace("file:///", ""), mime: r.mimeType, text: r.text };
    },
    names: () => ({ svg: shownName("svg"), arch: shownName("arch") }),
    log: () => el("save-log").textContent ?? "",
  };
}

/** One call as the host plays it: the input, then the result. */
async function show(r: Rig, args: Record<string, unknown>) {
  const res = await compileCall(args);
  r.page.input(args);
  await r.page.result(res);
  await settle();
  return payloadOf(res);
}

describe("the two files and their names", () => {
  it("each is named for its own bytes: the drawing by its SHA-256, the original by its source_hash", async () => {
    const r = rig();
    const p = await show(r, { source: CLEAN });
    expect(r.el("findings-list").textContent).toBe("None.");
    expect(r.names()).toEqual({
      svg: `archlang-plan-${sha(p.output).slice(0, 8)}.svg`,
      arch: `archlang-plan-${sha(CLEAN).slice(0, 8)}.arch`,
    });
    expect(p.source_hash.slice(0, 8)).toBe(sha(CLEAN).slice(0, 8));
    expect(r.el("save").hidden).toBe(false);
  });

  it("two drawings never share a name: other source, and one source drawn with another overlay", async () => {
    const a = rig();
    const b = rig();
    const c = rig();
    await show(a, { source: CLEAN });
    await show(b, { source: CLEAN_B });
    await show(c, { source: CLEAN, overlay: "circulation" });
    const [na, nb, nc] = [a.names(), b.names(), c.names()];
    expect(new Set([na.svg, nb.svg, nc.svg]).size).toBe(3);
    // The original is the same text in a and c: one name, though their drawings differ.
    expect(nc.arch).toBe(na.arch);
    expect(nb.arch).not.toBe(na.arch);
  });

  it("a storey is in the drawing's name, and not in the original's", async () => {
    const r = rig();
    await show(r, { source: SRC, level: 1 });
    expect(r.names().svg).toMatch(/^archlang-plan-[0-9a-f]{8}-L1-draft\.svg$/);
    expect(r.names().arch).toMatch(/^archlang-plan-[0-9a-f]{8}-draft\.arch$/);
  });

  it("fileName takes only a real SHA-256 for the hash part", () => {
    expect(fileName("svg", { hash: "x".repeat(64), draft: false })).toBe("archlang-plan.svg");
    expect(fileName("svg", { hash: "ABCDEF12".padEnd(64, "0"), draft: false })).toBe("archlang-plan.svg");
    expect(fileName("arch", { hash: "abcdef12".padEnd(64, "0"), level: 3, draft: true })).toBe(
      "archlang-plan-abcdef12-draft.arch",
    );
  });
});

describe("the bytes a click sends", () => {
  it("the host gets the compiler's own text and the call's own source, byte for byte, as embedded text", async () => {
    const r = rig();
    const p = await show(r, { source: CLEAN });
    const { svg, arch } = r.names();
    await r.click("save-svg");
    await r.click("save-arch");
    expect(r.requests).toHaveLength(2);
    expect(r.file(0)).toEqual({ name: svg, mime: "image/svg+xml", text: p.output });
    expect(r.file(1)).toEqual({ name: arch, mime: "text/plain", text: CLEAN });
    for (const q of r.requests) {
      expect(q.contents).toHaveLength(1);
      // An embedded resource, never a link to a URL: nothing holds the source outside the request.
      expect(q.contents[0]!.type).toBe("resource");
    }
    expect(sha(r.file(0).text).slice(0, 8)).toBe(svg!.slice("archlang-plan-".length).slice(0, 8));
  });

  it("a source with CRLF and a BOM is sent as it came, and draws what the plain source draws", async () => {
    // `compile()` reads past a leading U+FEFF (RM9.168): the drawing is the plain source's, and the
    // original is still the call's own text, named for its own hash.
    const text = `\uFEFF${CLEAN.replace(/\n/g, "\r\n")}`;
    const plain = rig();
    const pp = await show(plain, { source: CLEAN });
    const r = rig();
    const p = await show(r, { source: text });
    expect(p.output).not.toBe("");
    expect(p.output).toBe(pp.output);
    expect(r.names().svg).toBe(plain.names().svg);
    await r.click("save-arch");
    expect(r.file(0).text).toBe(text);
    expect(r.file(0).name).toBe(plain.names().arch!.replace(sha(CLEAN).slice(0, 8), sha(text).slice(0, 8)));
  });

  it("the request is the SDK's own shape, and the capability the page reads is the SDK's own field", () => {
    const f: SaveFile = { kind: "svg", name: "archlang-plan.svg", mime: "image/svg+xml", text: "<svg/>" };
    expect(
      McpUiDownloadFileRequestSchema.safeParse({ method: "ui/download-file", params: { contents: hostContents(f) } })
        .success,
    ).toBe(true);
    expect(McpUiHostCapabilitiesSchema.parse({ downloadFile: {} }).downloadFile).toEqual({});
    expect(McpUiHostCapabilitiesSchema.parse({}).downloadFile).toBeUndefined();
  });
});

describe("a request is not a save", () => {
  it("while the host has not answered the page says it is asking; when it answers, only what it said", async () => {
    const r = rig({ answer: "hold" });
    await show(r, { source: CLEAN });
    const name = r.names().svg!;
    await r.click("save-svg");
    expect(r.log()).toBe(`Asking the host to download ${name}…`);
    expect((r.el("save-svg") as HTMLButtonElement).disabled).toBe(true);
    r.release(0, "ok");
    await settle();
    expect(r.log()).toBe(
      `The host reported no error for ${name}. It does not say whether or where the file was written: check your downloads.`,
    );
    expect(r.log()).not.toMatch(/\bsaved\b/i);
    expect((r.el("save-svg") as HTMLButtonElement).disabled).toBe(false);
  });

  it("a refusal and a rejected request say nothing false, and leave the text to save by hand", async () => {
    for (const [answer, words] of [
      ["refuse", /did not download .* \(refused or cancelled\)\. Nothing was saved by this viewer\./],
      ["reject", /No answer from the host for .*; it may or may not have been saved\./],
    ] as const) {
      const r = rig({ answer });
      const p = await show(r, { source: CLEAN });
      const name = r.names().svg!;
      await r.click("save-svg");
      expect(r.log(), answer).toMatch(words);
      expect(r.log(), answer).not.toMatch(/reported no error/);
      // The current drawing's own text, selected, under the name it would have had.
      expect(r.el("manual").hidden, answer).toBe(false);
      expect(r.el("manual-title").textContent, answer).toContain(name);
      expect(r.el("manual-text").textContent, answer).toBe(p.output);
      expect(r.win.getSelection()!.toString(), answer).toBe(p.output);
    }
  });

  it("the browser route says it asked, and never that anything was kept", async () => {
    const r = rig({ capable: false, local: true });
    const p = await show(r, { source: CLEAN });
    await r.click("save-svg");
    expect(r.requests).toHaveLength(0);
    expect(r.local).toEqual([{ kind: "svg", name: r.names().svg, mime: "image/svg+xml", text: p.output }]);
    expect(r.log()).toMatch(/^Asked the browser to download archlang-plan-[0-9a-f]{8}\.svg\./);
    expect(r.log()).not.toMatch(/\bsaved\b/i);
    expect(r.el("manual").hidden).toBe(true);
  });

  it("a browser that refuses the download leaves the text to save by hand, not a claim", async () => {
    const r = rig({ capable: false, local: "throw" });
    const p = await show(r, { source: CLEAN });
    await r.click("save-svg");
    expect(r.log()).toContain("did not take the download");
    expect(r.el("manual-text").textContent).toBe(p.output);
  });

  it("a host that offers downloadFile wins over the browser route", async () => {
    const r = rig({ local: true });
    await show(r, { source: CLEAN });
    await r.click("save-svg");
    expect(r.requests).toHaveLength(1);
    expect(r.local).toHaveLength(0);
  });
});

describe("a host with no file capability", () => {
  it("nothing is sent and nothing is attempted: the file's text is shown selected, under its name", async () => {
    // The host object still has a `downloadFile` method; the capability is what decides.
    const r = rig({ capable: false, clipboard: "none" });
    const p = await show(r, { source: CLEAN });
    expect(r.el("save-svg").textContent).toBe("Show SVG to save by hand");
    expect(r.el("save-arch").textContent).toBe("Show .arch original to save by hand");
    expect(r.el("save-help").textContent).toMatch(/gives the viewer no file save/);
    await r.click("save-svg");
    expect(r.requests).toHaveLength(0);
    expect(r.local).toHaveLength(0);
    expect(r.el("manual-title").textContent).toContain(r.names().svg!);
    expect(r.el("manual-text").textContent).toBe(p.output);
    expect(r.win.getSelection()!.toString()).toBe(p.output);
    expect(r.log()).toMatch(/is selected below: press Ctrl\+C/);
    await r.click("save-arch");
    expect(r.el("manual-text").textContent).toBe(CLEAN);
    expect(r.el("manual-title").textContent).toContain(r.names().arch!);
  });

  it("with the clipboard it copies as well, and says that and no more; a refused clipboard selects instead", async () => {
    const r = rig({ capable: false });
    await show(r, { source: CLEAN });
    await r.click("save-arch");
    expect(r.copied).toEqual([CLEAN]);
    expect(r.log()).toBe(`Copied the text of ${r.names().arch}: paste it into a file with that name.`);
    const d = rig({ capable: false, clipboard: "deny" });
    await show(d, { source: CLEAN });
    await d.click("save-arch");
    expect(d.copied).toEqual([]);
    expect(d.log()).toMatch(/is selected below/);
    expect(d.win.getSelection()!.toString()).toBe(CLEAN);
  });

  it("the by-hand text belongs to its drawing: the next call takes it away", async () => {
    const r = rig({ capable: false });
    await show(r, { source: CLEAN });
    await r.click("save-svg");
    expect(r.el("manual").hidden).toBe(false);
    r.page.input({ source: CLEAN_B });
    expect(r.el("manual").hidden).toBe(true);
    expect(r.el("manual-text").textContent).toBe("");
    expect(r.el("save").hidden).toBe(true);
    expect(r.log()).toBe("");
  });
});

describe("a request in flight when the drawing changes", () => {
  it("A to B: the request carries A's bytes and name, the page offers B's, and A's answer is labelled an earlier drawing's", async () => {
    const r = rig({ answer: "hold" });
    const a = await show(r, { source: CLEAN });
    const aName = r.names().svg!;
    await r.click("save-svg");
    const b = await show(r, { source: CLEAN_B });
    const bName = r.names().svg!;
    expect(bName).not.toBe(aName);
    // Only the open request of the earlier drawing survives in the log, and it says whose it is.
    expect(r.log()).toBe(`Earlier drawing: Asking the host to download ${aName}…`);
    // B's button is its own: enabled, though A's request is still open.
    expect((r.el("save-svg") as HTMLButtonElement).disabled).toBe(false);
    r.release(0, "ok");
    await settle();
    expect(r.log()).toBe(
      `Earlier drawing: The host reported no error for ${aName}. It does not say whether or where the file was written: check your downloads.`,
    );
    expect(r.file(0)).toEqual({ name: aName, mime: "image/svg+xml", text: a.output });
    await r.click("save-svg");
    expect(r.file(1)).toEqual({ name: bName, mime: "image/svg+xml", text: b.output });
    expect(r.names().svg).toBe(bName);
  });

  it("A's request fails after the switch: the failure is A's, and nothing of A is left to take for B", async () => {
    const r = rig({ answer: "hold" });
    await show(r, { source: CLEAN });
    const aName = r.names().svg!;
    await r.click("save-svg");
    await show(r, { source: CLEAN_B });
    r.release(0, "refuse");
    await settle();
    expect(r.log()).toContain(`Earlier drawing: The host did not download ${aName}`);
    expect(r.el("manual").hidden).toBe(true);
    expect(r.el("manual-text").textContent).toBe("");
    expect(r.win.getSelection()!.rangeCount).toBe(0);
  });

  it("a second click on the same file while its request is open sends nothing more", async () => {
    const r = rig({ answer: "hold" });
    await show(r, { source: CLEAN });
    await r.click("save-svg");
    await r.click("save-svg");
    expect(r.requests).toHaveLength(1);
    // The other file is its own request.
    await r.click("save-arch");
    expect(r.requests).toHaveLength(2);
  });

  it("between a new call's input and its result nothing is offered, and a click does nothing", async () => {
    const r = rig();
    await show(r, { source: CLEAN });
    r.page.input({ source: CLEAN_B });
    expect(r.names()).toEqual({ svg: undefined, arch: undefined });
    await r.click("save-svg");
    await r.click("save-arch");
    expect(r.requests).toHaveLength(0);
  });

  it("two results in reverse order: the files are the later call's, and the late result adds none", async () => {
    const r = rig();
    const [a, b] = await Promise.all([compileCall({ source: CLEAN }), compileCall({ source: CLEAN_B })]);
    r.page.input({ source: CLEAN });
    r.page.input({ source: CLEAN_B });
    await r.page.result(b);
    await r.page.result(a);
    await settle();
    expect(r.names().arch).toBe(`archlang-plan-${sha(CLEAN_B).slice(0, 8)}.arch`);
    await r.click("save-svg");
    expect(r.file(0).text).toBe(payloadOf(b).output);
  });
});

describe("two drawings side by side", () => {
  it("each page sends its own bytes under its own name, whatever the other does", async () => {
    const a = rig({ answer: "hold" });
    const b = rig({ answer: "hold" });
    const pa = await show(a, { source: CLEAN });
    const pb = await show(b, { source: CLEAN_B });
    expect(a.names().svg).not.toBe(b.names().svg);
    expect(a.names().arch).not.toBe(b.names().arch);
    await a.click("save-svg");
    await b.click("save-arch");
    await b.click("save-svg");
    expect(a.requests).toHaveLength(1);
    expect(a.file(0)).toEqual({ name: a.names().svg, mime: "image/svg+xml", text: pa.output });
    expect(b.file(0).text).toBe(CLEAN_B);
    expect(b.file(1).text).toBe(pb.output);
    // B's answer does not touch A's log or buttons.
    b.release(0, "refuse");
    b.release(1, "ok");
    await settle();
    expect(a.log()).toBe(`Asking the host to download ${a.names().svg}…`);
    expect((a.el("save-svg") as HTMLButtonElement).disabled).toBe(true);
  });
});

describe("draft state and the findings", () => {
  it("a drawing with findings is named draft, and its findings stay on the page", async () => {
    const r = rig();
    await show(r, { source: SRC });
    expect(r.el("findings").hidden).toBe(false);
    expect(r.el("findings-list").textContent).not.toBe("None.");
    expect(r.names().svg).toMatch(/-draft\.svg$/);
    expect(r.names().arch).toMatch(/-draft\.arch$/);
    expect(r.el("save-help").textContent).toMatch(/findings? (is|are) listed above, so the files are named draft/);
    await r.click("save-svg");
    expect(r.file(0).name).toBe(r.names().svg);
    expect(r.el("findings").hidden).toBe(false);
  });

  it("a click while the lint is still loading is named draft; the name it was sent under stays, the page's follows the lint", async () => {
    const r = rig({ holdLint: true });
    const res = await compileCall({ source: CLEAN });
    r.page.input({ source: CLEAN });
    const done = r.page.result(res);
    await until(() => r.names().svg !== undefined, "the drawing's file name appears while lint is held");
    expect(r.names().svg).toMatch(/-draft\.svg$/);
    expect(r.el("save-help").textContent).toMatch(/has not confirmed the findings are empty/);
    await r.click("save-svg");
    const sent = r.file(0).name;
    expect(sent).toMatch(/-draft\.svg$/);
    r.releaseLint();
    await done;
    await settle();
    expect(r.el("findings-list").textContent).toBe("None.");
    expect(r.names().svg).toBe(sent.replace("-draft", ""));
    expect(r.file(0).name).toBe(sent);
  });

  it("a host that cannot call tools lists the compile diagnostics, and every file is a draft, lint having not answered", async () => {
    const clean = rig({ tools: false });
    await show(clean, { source: CLEAN });
    expect(clean.el("findings-title").textContent).toBe("Compile diagnostics");
    // Lint could not run, so even a clean compile is not proven clean: a draft.
    expect(clean.names().svg).toMatch(/-draft\.svg$/);
    const warned = rig({ tools: false });
    await show(warned, { source: OVERLAP });
    expect(warned.el("findings-list").textContent).toContain("W_ROOM_OVERLAP");
    expect(warned.names().svg).toMatch(/-draft\.svg$/);
  });
});

describe("a file is final only when lint answered and found nothing", () => {
  it("a rejected lint call and an isError lint answer name the files draft, the findings stay compile-only", async () => {
    for (const lint of ["reject", "isError"] as const) {
      const r = rig({ lint });
      await show(r, { source: CLEAN });
      expect(r.el("findings-title").textContent, lint).toBe("Compile diagnostics (lint unavailable)");
      expect(r.names().svg, lint).toMatch(/-draft\.svg$/);
      expect(r.names().arch, lint).toMatch(/-draft\.arch$/);
    }
  });

  it("a lint that answers with nothing keeps the files final", async () => {
    const r = rig();
    await show(r, { source: CLEAN });
    expect(r.names().svg).not.toMatch(/draft/);
    expect(r.names().arch).not.toMatch(/draft/);
  });

  it("a result that does not pair offers no original", async () => {
    const r = rig();
    const res = await compileCall({ source: CLEAN });
    r.page.input({ source: CLEAN_B });
    await r.page.result(res);
    await settle();
    expect(r.el("arch-row").hidden).toBe(true);
    expect(r.names().arch).toBeUndefined();
  });
});

describe("failures leave no drawing to take", () => {
  it("a strict failure after a good drawing: no SVG is offered, the old drawing is gone, the original is, as a draft", async () => {
    const r = rig();
    await show(r, { source: CLEAN });
    expect(r.names().svg).toBeDefined();
    const p = await show(r, { source: SRC, strict: true });
    expect(p.ok).toBe(false);
    expect(r.names().svg).toBeUndefined();
    expect(r.el("stage").hidden).toBe(true);
    expect(r.names().arch).toMatch(/-draft\.arch$/);
    await r.click("save-svg");
    expect(r.requests).toHaveLength(0);
    await r.click("save-arch");
    expect(r.file(0).text).toBe(SRC);
  });

  it("an error result offers no drawing, and a result that is not JSON offers none", async () => {
    const r = rig();
    await show(r, { source: BROKEN });
    expect(r.names().svg).toBeUndefined();
    expect(r.names().arch).toMatch(/-draft\.arch$/);
    const t = rig();
    t.page.input({ source: CLEAN });
    await t.page.result({ content: [{ type: "text", text: "not json" }] });
    expect(t.names()).toEqual({ svg: undefined, arch: undefined });
    expect(t.el("save").hidden).toBe(true);
  });

  it("a drawing the sanitiser had to change is not offered as a file: its bytes would not be what is on show", async () => {
    const r = rig();
    const output =
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><script>alert(1)</script><rect width="5" height="5"/></svg>';
    await r.page.result({ content: [{ type: "text", text: JSON.stringify({ ok: true, format: "svg", output }) }] });
    expect(r.el("canvas").querySelector("rect")).not.toBeNull(); // shown, cleaned
    expect(r.names().svg).toBeUndefined();
    expect(r.el("save-help").textContent).toMatch(/no SVG is offered/);
  });

  it("without Web Crypto the drawing is offered with no hash in its name, and no original is", async () => {
    const r = rig({ digest: false });
    const p = await show(r, { source: CLEAN });
    expect(r.names()).toEqual({ svg: "archlang-plan-draft.svg", arch: undefined });
    await r.click("save-svg");
    expect(r.file(0)).toEqual({ name: "archlang-plan-draft.svg", mime: "image/svg+xml", text: p.output });
  });
});

describe("the compiler's drawings, as the file check reads them", () => {
  const dom = new JSDOM("<!doctype html><body></body>");
  const env = { parser: new dom.window.DOMParser(), doc: dom.window.document };
  const check = (text: string) => {
    const el = svgElement(text, env);
    return el !== undefined && keepsEverything(text, el, env.parser);
  };

  it("holds for real output: examples, a paper sheet, labels with quotes, ampersands and angle brackets", {
    timeout: 60_000,
  }, () => {
    const names = ["studio", "hillside-villa", "terrace-row", "two-storey", "museum", "townhouse", "furnished-flat"];
    for (const n of names) {
      const r = compile(read(`examples/${n}.arch`), { noCache: true });
      expect(typeof r.svg, n).toBe("string");
      expect(check(r.svg!), n).toBe(true);
    }
    const odd =
      'plan "O\'Neil & <Co>" {\n  room at (0,0) size 4000x3000 label "Cook\'s <&> \\"room\\" href= on=1 data: &#39;"\n}\n';
    const r = compile(odd, { noCache: true });
    expect(r.svg).toBeTruthy();
    expect(check(r.svg!)).toBe(true);
  });

  it("fails for anything the sanitiser would change, or that is not exactly an svg document", () => {
    const base = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10">';
    expect(check(`${base}<rect width="5" height="5"/></svg>`)).toBe(true);
    expect(check(`${base}<script>1</script><rect/></svg>`)).toBe(false);
    expect(check(`${base}<rect onclick="1" width="5"/></svg>`)).toBe(false);
    expect(check(`${base}<a href="javascript:1"><rect/></a></svg>`)).toBe(false);
    // Leading whitespace is trimmed before the page draws it, so the check does the same.
    expect(check(` ${base}<rect/></svg>`)).toBe(true);
    expect(check(`${base}<rect/>`)).toBe(false);
    // Text a file would carry and the page never shows (RM9.166): inside the root, nested, or after it.
    expect(check(`${base}<!-- note --><rect/></svg>`)).toBe(false);
    expect(check(`${base}<g><rect/><!----></g></svg>`)).toBe(false);
    expect(check(`${base}<rect/></svg><!-- after -->`)).toBe(false);
    expect(check(`${base}<?note x?><rect/></svg>`)).toBe(false);
    // The sanitiser keeps a CDATA section's text, so the drawing is the same.
    expect(check(`${base}<text><![CDATA[A & B]]></text></svg>`)).toBe(true);
    // A label that only looks like a comment is text.
    expect(check(`${base}<text>&lt;!-- A --&gt;</text></svg>`)).toBe(true);
  });
});

describe("the browser route, and where it is tried", () => {
  it("a Blob and a download link with the frozen name; the previous Blob URL is released at the next save", () => {
    const dom = new JSDOM("<!doctype html><body></body>");
    const win = dom.window as unknown as Window & typeof globalThis;
    const made: Blob[] = [];
    const revoked: string[] = [];
    win.URL.createObjectURL = ((b: Blob) => {
      made.push(b);
      return `blob:test/${made.length}`;
    }) as typeof URL.createObjectURL;
    win.URL.revokeObjectURL = (u: string) => {
      revoked.push(u);
    };
    const clicks: Array<{ download: string; href: string; attached: boolean }> = [];
    win.HTMLAnchorElement.prototype.click = function (this: HTMLAnchorElement) {
      clicks.push({ download: this.download, href: this.href, attached: this.isConnected });
    };
    const save = localSaver(win.document);
    save({ kind: "svg", name: "a.svg", mime: "image/svg+xml", text: "<svg/>" });
    save({ kind: "arch", name: "b.arch", mime: "text/plain", text: "plan" });
    expect(clicks).toEqual([
      { download: "a.svg", href: "blob:test/1", attached: true },
      { download: "b.arch", href: "blob:test/2", attached: true },
    ]);
    expect(revoked).toEqual(["blob:test/1"]);
    expect(made.map((b) => b.type)).toEqual(["image/svg+xml", "text/plain"]);
    expect(win.document.querySelector("a")).toBeNull();
    win.close();
  });

  it("only a top-level document is a place for it", () => {
    const top = new JSDOM("<!doctype html><body></body>").window as unknown as Window;
    expect(isTopLevel(top)).toBe(true);
    const parent = new JSDOM("<!doctype html><body><iframe></iframe></body>").window;
    const framed = parent.document.querySelector("iframe")!.contentWindow as unknown as Window;
    expect(isTopLevel(framed)).toBe(false);
  });
});

describe("no outside service, no source in a URL", () => {
  it("the viewer's save code makes no request of its own and holds no address", () => {
    for (const f of ["download.ts", "page.ts", "viewer.ts"]) {
      const text = readFileSync(new URL(`../src/viewer/${f}`, import.meta.url), "utf8");
      expect(text, f).not.toMatch(/\bfetch\(|XMLHttpRequest|sendBeacon|WebSocket|https?:\/\//);
      expect(text, f).not.toMatch(/resource_link/);
    }
  });
});
