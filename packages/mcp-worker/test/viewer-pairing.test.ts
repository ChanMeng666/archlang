/**
 * The viewer pairs a `compile` result with its call's input and offers that input to copy
 * (`src/viewer/pairing.ts`, `src/viewer/page.ts`, card EMB.5).
 *
 * Every result here is the hosted Worker's own answer to a real `tools/call` (`makeWorker`, as
 * `worker.test.ts` drives it), so the fields the pairing reads (`source_hash`, `level`, `format`)
 * are the tool's, not a mock's; the last describe pins those facts. The page runs in jsdom with
 * a fake host: the test plays the host's notifications in the order each case needs, and an
 * awaited promise (never a clock) decides what has happened.
 *
 * What jsdom cannot show: a real host's clipboard permission (the clipboard here is a stub that
 * accepts or refuses), a real engine's copy of a selection (the selection's text is read instead),
 * and whether a host's iframe is a secure context with Web Crypto (`e2e/viewer.spec.ts` runs the built
 * page in one that is not; with no SHA-256 at all nothing is offered, which the `no-digest` case holds).
 */
import { webcrypto } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { JSDOM } from "jsdom";
import { afterEach, describe, expect, it } from "vitest";
import { sha256 } from "../../../test/helpers/digest.js";
import { canonicalJson } from "../../mcp/src/canonical-json.js";
import { sha256Hex as toolHash } from "../../mcp/src/tools.js";
import { makeWorker } from "../src/app.js";
import { mountViewer, type Page, type ToolResultLike } from "../src/viewer/page.js";
import { pairWith, readInput, sha256Hex } from "../src/viewer/pairing.js";
import { resourcePaths } from "../scripts/resource-paths.mjs";

// Node 18 has no global `crypto` (the SDK's transport calls it); give it Node's, as worker.test.ts does.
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
/** One `tools/call` through the hosted Worker: the result exactly as a host would forward it. */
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
/** The result with its JSON payload edited (a hash taken away or changed). */
const edited = (r: ToolResultLike, f: (p: Record<string, unknown>) => void): ToolResultLike => {
  const p = payloadOf(r);
  f(p);
  return { content: [{ type: "text", text: JSON.stringify(p, null, 2) }] };
};

/** What a server from before RM9.548 answered a call with both inputs: the JSON drawn, both hashes in the reply. */
const drewTheJson = async (source: string, plan_json: unknown): Promise<ToolResultLike> => {
  const { source_hash } = payloadOf(await compileCall({ source }));
  return edited(await compileCall({ plan_json }), (p) => Object.assign(p, { source_hash }));
};

// A synthetic two-storey brief: comments, a `keep`, a trailing comment. Level 0 draws "Living",
// level 1 draws "Study", so the drawing on show names its storey.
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
const OTHER = 'plan "Other" {\n  room at (0,0) size 5000x3000 label "Workshop"\n}\n';
const BROKEN = 'plan "Broken" {\n  room at (0,0) size 4000x label "Oops"\n}\n';
const FIXED = 'plan "Broken" {\n  room at (0,0) size 4000x3000 label "Mended"\n}\n';
// A hall and a living room joined by a door: the circulation overlay draws a route on it.
const FLAT = [
  'plan "Flat" {',
  '  room id=hall at (0,0) size 2000x3000 label "Hall"',
  '  room id=living right-of hall size 4000x3000 label "Living"',
  "  wall exterior thickness 200 { (0,0) (6000,0) (6000,3000) (0,3000) close }",
  "  wall partition thickness 100 { (2000,0) (2000,3000) }",
  "  door on exterior at 1000 width 900",
  "  door between hall and living at center width 900",
  "}",
  "",
].join("\n");
const lf = (s: string) => s.replace(/\r\n?/g, "\n");

const PAGE = readFileSync(new URL("../src/viewer/viewer.html", import.meta.url), "utf8");
const BODY = PAGE.slice(PAGE.indexOf("<body>") + 6, PAGE.indexOf("<script"));
const digest = (b: Uint8Array<ArrayBuffer>) => webcrypto.subtle.digest("SHA-256", b);

interface Rig {
  page: Page;
  win: JSDOM["window"];
  el: (id: string) => HTMLElement;
  /** The source sent to `lint` by the page, in order. */
  linted: string[];
  /** What the clipboard received. */
  copied: string[];
  /** Lint answers held back until released (the out-of-order case). */
  held: Array<() => void>;
  /** Resolves once the page has called `lint` and its answer is being held. */
  lintHeld: () => Promise<void>;
  copy: () => Promise<void>;
  canvasText: () => string;
}

const doms: JSDOM[] = [];
afterEach(() => {
  for (const d of doms.splice(0)) d.window.close();
});

function rig(opts: { clipboard?: "allow" | "deny" | "none"; digest?: boolean; holdLint?: boolean } = {}): Rig {
  const dom = new JSDOM(`<!doctype html><body>${BODY}</body>`);
  doms.push(dom);
  const win = dom.window;
  const linted: string[] = [];
  const copied: string[] = [];
  const held: Array<() => void> = [];
  const waiting: Array<() => void> = [];
  const clip = opts.clipboard ?? "allow";
  const page = mountViewer(
    win.document,
    {
      canCallTools: () => true,
      async callServerTool(p) {
        linted.push(p.arguments.source as string);
        const answer = call(p.name, p.arguments);
        if (opts.holdLint)
          await new Promise<void>((r) => {
            held.push(r);
            for (const w of waiting.splice(0)) w();
          });
        return answer;
      },
    },
    {
      ...(opts.digest === false ? {} : { digest }),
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
    },
  );
  const el = (id: string) => win.document.getElementById(id)!;
  return {
    page,
    win,
    el,
    linted,
    copied,
    held,
    lintHeld: () => (held.length > 0 ? Promise.resolve() : new Promise<void>((r) => waiting.push(r))),
    copy: async () => {
      el("copy").dispatchEvent(new win.MouseEvent("click", { bubbles: true }));
      // The handler awaits the clipboard; a macrotask runs after every microtask it queued.
      await new Promise<void>((r) => setImmediate(r));
    },
    canvasText: () => el("canvas").textContent ?? "",
  };
}

/** What a person can act on: the offered text, its label, and whether a drawing or text shows. */
const offered = (r: Rig) =>
  r.el("source").hidden
    ? undefined
    : {
        text: r.el("source-text").textContent,
        button: r.el("copy").textContent,
        title: r.el("source-title").textContent,
      };

describe("pairing a result with its call", () => {
  it("offers a source call's own text, by its hash, labelled as code, and lints that source", async () => {
    const r = rig();
    r.page.input({ source: SRC });
    await r.page.result(await compileCall({ source: SRC }));
    expect(offered(r)).toEqual({ text: SRC, button: "Copy as code", title: "This call's .arch source" });
    expect(r.page.shown?.text).toBe(SRC);
    expect(r.linted).toEqual([SRC]);
    expect(r.el("findings-title").textContent).toBe("Lint findings");
    expect(r.el("note").hidden).toBe(true);
  });

  it("shows each unhosted door once by name alongside independent lint findings", async () => {
    const source = `plan "Door" {
  wall id=w exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }
  room id=r at (0,0) size 6000x4000 label "Living" uses living
  door id=d at (3000,4000) width 900 wall nosuch
  door id=e at (1000,0) width 900 wall nosuch
}`;
    const r = rig();
    r.page.input({ source });
    await r.page.result(await compileCall({ source }));
    expect(r.linted).toEqual([source]);
    const findings = Array.from(r.el("findings-list").querySelectorAll("li"), (li) => li.textContent!);
    expect(findings.filter((s) => s.startsWith("W_DOOR_OFF_WALL"))).toEqual([
      expect.stringContaining('Door "d"'),
      expect.stringContaining('Door "e"'),
    ]);
    expect(findings.some((s) => s.startsWith("W_NO_ENTRANCE"))).toBe(true);
  });

  it("two results in reverse order: the later call's result stays, the late one changes nothing", async () => {
    // The host sends A's input, then B's, then B's result, then A's late one.
    const r = rig();
    const [a, b] = await Promise.all([compileCall({ source: OTHER }), compileCall({ source: SRC })]);
    r.page.input({ source: OTHER });
    r.page.input({ source: SRC });
    await r.page.result(b);
    await r.page.result(a);
    expect(offered(r)?.text).toBe(SRC);
    expect(r.canvasText()).toContain("Living");
    expect(r.canvasText()).not.toContain("Workshop");
    expect(r.el("note").textContent).toMatch(/does not match this call was ignored/);
    expect(r.linted).toEqual([SRC]);

    // And in call order but delivered before the hash of the first is known: both arrive at once.
    const r2 = rig();
    r2.page.input({ source: OTHER });
    r2.page.input({ source: SRC });
    await Promise.all([r2.page.result(a), r2.page.result(b)]);
    expect(offered(r2)?.text).toBe(SRC);
    expect(r2.canvasText()).toContain("Living");
  });

  it("a lint answer that arrives after the next call's result never replaces that result's findings", async () => {
    const r = rig({ holdLint: true });
    r.page.input({ source: SRC });
    const first = r.page.result(await compileCall({ source: SRC }));
    await r.lintHeld(); // its lint call is now waiting
    r.page.input({ source: BROKEN });
    await r.page.result(await compileCall({ source: BROKEN }));
    const brokenFindings = r.el("findings-list").textContent;
    expect(brokenFindings).toContain("E_PARSE");
    // SRC's lint answers late.
    for (const release of r.held.splice(0)) release();
    await first;
    expect(r.el("findings-list").textContent).toBe(brokenFindings);
    expect(r.el("findings-title").textContent).toBe("Compile diagnostics");
  });

  it("a result whose hash was still being computed when the next call began is dropped", async () => {
    const r = rig();
    const a = await compileCall({ source: OTHER });
    r.page.input({ source: OTHER });
    const late = r.page.result(a);
    r.page.input({ source: SRC });
    await late;
    expect(offered(r)).toBeUndefined();
    expect(r.el("stage").hidden).toBe(true);
    expect(r.el("status").textContent).toBe("Waiting for this call's result.");
  });

  it("same source, another storey: one hash, so the storey decides; the call's level is checked both ways", async () => {
    const r = rig();
    const [l0, l1, none] = await Promise.all([
      compileCall({ source: SRC, level: 0 }),
      compileCall({ source: SRC, level: 1 }),
      compileCall({ source: SRC }),
    ]);
    expect(payloadOf(l0).source_hash).toBe(payloadOf(l1).source_hash);
    // A level-1 result for a level-0 call is not that call's.
    r.page.input({ source: SRC, level: 0 });
    await r.page.result(l1);
    expect(offered(r)).toBeUndefined();
    expect(r.el("note").textContent).toMatch(/another storey/);
    await r.page.result(l0);
    expect(offered(r)?.text).toBe(SRC);
    expect(r.canvasText()).toContain("Living");
    // Reverse order across two calls: level 1 asked last, level 0's result late.
    r.page.input({ source: SRC, level: 0 });
    r.page.input({ source: SRC, level: 1 });
    await r.page.result(l1);
    await r.page.result(l0);
    expect(r.page.shown?.level).toBe(1);
    expect(r.canvasText()).toContain("Study");
    expect(r.canvasText()).not.toContain("Living");
    // A call with no level is answered with no `level`; a result that names one is another call's.
    r.page.input({ source: SRC });
    await r.page.result(l0);
    expect(offered(r)).toBeUndefined();
    await r.page.result(none);
    expect(r.page.shown).toMatchObject({ text: SRC, format: "svg" });
    expect(r.page.shown?.level).toBeUndefined();
  });

  it("a result with no input offers nothing, and never reads a source out of the drawing", async () => {
    const r = rig();
    await r.page.result(await compileCall({ source: SRC }));
    expect(r.canvasText()).toContain("Living"); // the drawing shows,
    expect(offered(r)).toBeUndefined(); // but there is nothing to copy,
    expect(r.el("source-text").textContent).toBe("");
    expect(r.el("note").textContent).toMatch(/without its call's input/);
    expect(r.linted).toEqual([]); // and no source to lint.
    expect(r.el("findings-title").textContent).toBe("Compile diagnostics");
    // An input with neither `source` nor `plan_json` is no input.
    r.page.input({ format: "svg" });
    await r.page.result(await compileCall({ source: SRC }));
    expect(offered(r)).toBeUndefined();
  });

  it("a wrong or missing hash, or no way to compute one, offers nothing and lints nothing", async () => {
    const real = await compileCall({ source: SRC });
    const otherHash = await toolHash(`${SRC} `);
    const cases: Array<[string, ToolResultLike, boolean, RegExp]> = [
      ["wrong hash", edited(real, (p) => (p.source_hash = otherHash)), true, /does not match the call's source/],
      [
        "upper-case hash",
        edited(real, (p) => (p.source_hash = String(p.source_hash).toUpperCase())),
        true,
        /does not match/,
      ],
      ["no hash", edited(real, (p) => delete p.source_hash), true, /does not carry its source's hash/],
      ["no digest", real, false, /cannot compute SHA-256/],
    ];
    for (const [name, result, withDigest, note] of cases) {
      const r = rig({ digest: withDigest });
      r.page.input({ source: SRC });
      await r.page.result(result);
      expect(offered(r), name).toBeUndefined();
      expect(r.el("note").textContent, name).toMatch(note);
      expect(r.linted, name).toEqual([]);
      expect(r.canvasText(), name).toContain("Living");
    }
  });

  it("a Plan JSON input is offered by its plan_json_hash: the copied text has that hash and compiles to the drawing", async () => {
    const workshop = payloadOf(await compileCall({ source: OTHER, format: "json" })).output as Record<string, unknown>;
    // The host hands the viewer the arguments with the keys in another order than the server got them.
    const reordered = Object.fromEntries(Object.entries(workshop).reverse());
    expect(JSON.stringify(reordered)).not.toBe(JSON.stringify(workshop));
    const result = await compileCall({ plan_json: workshop });
    for (const seen of [workshop, reordered]) {
      const r = rig();
      r.page.input({ plan_json: seen });
      await r.page.result(result);
      expect(offered(r)).toMatchObject({ button: "Copy Plan JSON", title: "This call's Plan JSON" });
      expect(r.el("note").hidden).toBe(true);
      await r.copy();
      expect(r.el("note").textContent).toBe("Copied the call's Plan JSON.");
      const copied = r.copied[0]!;
      expect(copied).toBe(offered(r)!.text);
      expect(sha256(copied)).toBe(payloadOf(result).plan_json_hash);
      expect(JSON.parse(copied)).toEqual(workshop);
      const again = payloadOf(await compileCall({ plan_json: JSON.parse(copied) }));
      expect(again.output).toBe(payloadOf(result).output);
      // It is no `.arch` source: nothing is linted, saved as an original or offered as the next edit's start.
      expect(r.linted).toEqual([]);
      expect(r.el("findings-title").textContent).toBe("Compile diagnostics");
      expect(r.el("arch-row").hidden).toBe(true);
      expect(r.el("use").hidden).toBe(true);
    }
    // A clipboard that refuses: the same text, selected.
    const denied = rig({ clipboard: "deny" });
    denied.page.input({ plan_json: workshop });
    await denied.page.result(result);
    await denied.copy();
    expect(denied.win.getSelection()!.toString()).toBe(offered(denied)!.text);
    expect(denied.el("note").textContent).toMatch(/the Plan JSON is selected below/);
    // The next call is a source call again: its own title and button.
    denied.page.input({ source: OTHER });
    await denied.page.result(await compileCall({ source: OTHER }));
    expect(offered(denied)).toMatchObject({ button: "Copy as code", title: "This call's .arch source", text: OTHER });
  });

  it("a Plan JSON result that is not the call's offers nothing, whatever the order", async () => {
    const workshop = payloadOf(await compileCall({ source: OTHER, format: "json" })).output as Record<string, unknown>;
    const mended = payloadOf(await compileCall({ source: FIXED, format: "json" })).output as Record<string, unknown>;
    const [p0, p1] = await Promise.all([compileCall({ plan_json: workshop }), compileCall({ plan_json: mended })]);
    /** Nothing to copy, and a click on Copy copies nothing. */
    const nothingOffered = async (r: Rig, step: string) => {
      expect(offered(r), step).toBeUndefined();
      expect(r.page.shown, step).toBeUndefined();
      await r.copy();
      expect(r.copied, step).toEqual([]);
    };
    // The reverse-order case: P0's input, P1's input, P0's result, P1's result.
    const r = rig();
    r.page.input({ plan_json: workshop });
    r.page.input({ plan_json: mended });
    await nothingOffered(r, "inputs");
    await r.page.result(p0);
    await nothingOffered(r, "P0's result");
    expect(r.canvasText()).toContain("Workshop"); // shown, as a result that is not this call's
    expect(r.el("note").textContent).toMatch(/plan_json_hash does not match the call's Plan JSON/);
    await r.page.result(p1);
    expect(r.canvasText()).toContain("Mended");
    expect(JSON.parse(offered(r)!.text!)).toEqual(mended);
    await r.page.result(p0); // late again: P1's own result stays
    expect(r.canvasText()).toContain("Mended");
    expect(r.el("note").textContent).toMatch(/was ignored/);
    // A source call's result for the same drawing carries another hash, and an older server's carries none.
    const cases: Array<[ToolResultLike, boolean, RegExp]> = [
      [await compileCall({ source: OTHER }), true, /does not carry its Plan JSON's hash/],
      [edited(p0, (p) => delete p.plan_json_hash), true, /does not carry its Plan JSON's hash/],
      [p0, false, /cannot compute SHA-256 here, so the call's Plan JSON/],
    ];
    for (const [result, withDigest, note] of cases) {
      const c = rig({ digest: withDigest });
      c.page.input({ plan_json: workshop });
      await c.page.result(result);
      await nothingOffered(c, String(note));
      expect(c.canvasText(), String(note)).toContain("Workshop");
      expect(c.el("note").textContent).toMatch(note);
    }
    // Both inputs at once: `compile` refuses the call (RM9.548), and neither is offered.
    const refused = await compileCall({ source: OTHER, plan_json: workshop });
    expect(payloadOf(refused)).toMatchObject({ ok: false, error_kind: "arguments" });
    const r2 = rig();
    r2.page.input({ source: OTHER, plan_json: workshop });
    await r2.page.result(refused);
    await nothingOffered(r2, "both inputs, refused");
    expect(r2.canvasText()).not.toContain("Workshop");
    expect(r2.el("status").textContent).toBe("pass `source` or `plan_json`, not both");
    expect(r2.el("note").textContent).toMatch(/both source and plan_json and nothing was drawn/);
    // A server from before that drew the JSON, so the source is not the drawing's either.
    const r3 = rig();
    r3.page.input({ source: OTHER, plan_json: workshop });
    await r3.page.result(await drewTheJson(OTHER, workshop));
    await nothingOffered(r3, "both inputs");
    expect(r3.el("note").textContent).toMatch(/both source and plan_json/);
  });

  it("a late result of a call with both inputs never offers the source the next call sent, though its hash matches", async () => {
    // One source in both calls; the first also passed a Plan JSON, which is what it drew.
    const mended = payloadOf(await compileCall({ source: FIXED, format: "json" })).output as Record<string, unknown>;
    const both = await drewTheJson(OTHER, mended);
    const own = await compileCall({ source: OTHER });
    expect(payloadOf(both).source_hash).toBe(payloadOf(own).source_hash);
    const r = rig();
    r.page.input({ source: OTHER });
    await r.page.result(both);
    expect(r.canvasText()).toContain("Mended"); // drawn, and not from OTHER
    expect(offered(r)).toBeUndefined();
    expect(r.linted).toEqual([]);
    expect(r.el("use").hidden).toBe(true);
    expect(r.el("note").textContent).toMatch(/drawn from a Plan JSON, not from the call's source/);
    // The call is still waiting: its own result pairs, and the other, later still, changes nothing.
    await r.page.result(own);
    expect(offered(r)?.text).toBe(OTHER);
    await r.page.result(both);
    expect(r.canvasText()).toContain("Workshop");
    expect(offered(r)?.text).toBe(OTHER);
  });

  it("one call, one result: a later result that also pairs (an earlier call with another overlay) never replaces it", async () => {
    const r = rig();
    const a = { source: FLAT, overlay: "circulation" };
    const b = { source: FLAT };
    const [ra, rb] = await Promise.all([compileCall(a), compileCall(b)]);
    // The two drawings differ, and nothing in the results tells them apart but the drawing.
    expect(payloadOf(ra).output).not.toBe(payloadOf(rb).output);
    expect(payloadOf(ra).source_hash).toBe(payloadOf(rb).source_hash);
    r.page.input(a);
    r.page.input(b);
    await r.page.result(rb);
    const shownB = r.el("canvas").innerHTML;
    expect(offered(r)?.text).toBe(FLAT);
    await r.page.result(ra); // A's result, late
    expect(r.el("canvas").innerHTML).toBe(shownB);
    expect(offered(r)?.text).toBe(FLAT);
    expect(r.el("note").textContent).toMatch(/ignored\. This call already has its result/);
    expect(r.linted).toEqual([FLAT]);
  });
});

describe("copying the call's source", () => {
  for (const [name, text] of [
    ["LF", SRC],
    ["CRLF", SRC.replace(/\n/g, "\r\n")],
    // `compile()` reads past a leading U+FEFF (RM9.168), so a BOM'd source draws too.
    ["BOM and CRLF", `\uFEFF${SRC.replace(/\n/g, "\r\n")}`],
  ] as const) {
    it(`${name}: the clipboard gets the input exactly, comments and keep included, and it recompiles to the same SVG`, async () => {
      const r = rig();
      const args = { source: text, level: 1 };
      const shown = await compileCall(args);
      expect(payloadOf(shown).ok).toBe(true);
      r.page.input(args);
      await r.page.result(shown);
      await r.copy();
      expect(r.copied).toHaveLength(1);
      const clip = r.copied[0]!;
      expect(clip).toBe(text);
      expect(lf(clip)).toBe(lf(text));
      expect(clip).toContain("# the long room");
      expect(clip).toContain("keep min clear r_living 2800");
      expect(r.el("note").textContent).toBe("Copied the call's source.");
      // The clipboard's raw text, compiled with the same options, draws what the viewer showed.
      const again = payloadOf(await compileCall({ ...args, source: clip }));
      expect(again.output).toBe(payloadOf(shown).output);
      expect(again.source_hash).toBe(payloadOf(shown).source_hash);
    });
  }

  for (const clipboard of ["deny", "none"] as const) {
    it(`clipboard ${clipboard === "deny" ? "refused" : "absent"}: the source is opened and selected instead`, async () => {
      const r = rig({ clipboard });
      r.page.input({ source: SRC });
      await r.page.result(await compileCall({ source: SRC }));
      expect((r.el("source-more") as HTMLDetailsElement).open).toBe(false);
      await r.copy();
      expect(r.copied).toEqual([]);
      expect((r.el("source-more") as HTMLDetailsElement).open).toBe(true);
      const sel = r.win.getSelection()!;
      expect(sel.anchorNode === r.el("source-text") || r.el("source-text").contains(sel.anchorNode)).toBe(true);
      expect(lf(sel.toString())).toBe(lf(SRC));
      expect(r.el("note").textContent).toMatch(/did not allow copying; the source is selected/);
    });
  }
});

describe("what a new call, an error or a reconnect leaves behind: nothing", () => {
  it("an error, then a retry: each input replaces the last, and the old source is never offered again", async () => {
    const r = rig();
    r.page.input({ source: SRC });
    await r.page.result(await compileCall({ source: SRC }));
    expect(offered(r)?.text).toBe(SRC);
    // The next call's input alone takes the old drawing, findings and source away.
    r.page.input({ source: BROKEN });
    expect(offered(r)).toBeUndefined();
    expect(r.page.shown).toBeUndefined();
    expect(r.el("stage").hidden).toBe(true);
    expect(r.el("canvas").childElementCount).toBe(0);
    expect(r.el("findings").hidden).toBe(true);
    // Its error result is that call's: the diagnostics show, with the failed source to copy.
    await r.page.result(await compileCall({ source: BROKEN }));
    expect(r.el("fallback").hidden).toBe(false);
    expect(r.el("findings-list").textContent).toContain("E_PARSE");
    expect(offered(r)?.text).toBe(BROKEN);
    // The retry.
    r.page.input({ source: FIXED });
    await r.page.result(await compileCall({ source: FIXED }));
    expect(offered(r)?.text).toBe(FIXED);
    expect(r.el("fallback").hidden).toBe(true);
    expect(r.canvasText()).toContain("Mended");
    expect(r.linted).toEqual([SRC, FIXED]);
    await r.copy();
    expect(r.copied).toEqual([FIXED]);
  });

  it("an error result that does not carry the call's hash (a refusal before the tool ran) offers nothing", async () => {
    const r = rig();
    r.page.input({ source: SRC });
    await r.page.result(await compileCall({ source: SRC }));
    r.page.input({ source: OTHER });
    const refusal = { content: [{ type: "text", text: JSON.stringify({ ok: false, diagnostics: [] }) }] };
    await r.page.result(refusal);
    expect(offered(r)).toBeUndefined();
    expect(r.el("fallback").hidden).toBe(false);
  });

  it("a cancelled call, and a reconnect to another call, clear everything; a result re-sent alone offers nothing", async () => {
    for (const end of [
      (p: Page) => p.cancelled(),
      (p: Page) => p.context({ toolInfo: { id: 8 } }),
      (p: Page) => p.partialInput(),
    ]) {
      const r = rig();
      r.page.context({ toolInfo: { id: 7 } });
      r.page.input({ source: SRC });
      const res = await compileCall({ source: SRC });
      await r.page.result(res);
      expect(offered(r)?.text).toBe(SRC);
      end(r.page);
      expect(offered(r)).toBeUndefined();
      expect(r.el("stage").hidden).toBe(true);
      expect(r.el("findings").hidden).toBe(true);
      await r.page.result(res);
      expect(offered(r)).toBeUndefined();
      // The host re-sends the call's input and result: paired again.
      r.page.input({ source: SRC });
      await r.page.result(res);
      expect(offered(r)?.text).toBe(SRC);
    }
    // The same call id again (a context update about something else) keeps the call.
    const r = rig();
    r.page.context({ toolInfo: { id: 7 } });
    r.page.input({ source: SRC });
    await r.page.result(await compileCall({ source: SRC }));
    r.page.context({ toolInfo: { id: 7 } });
    r.page.context({});
    expect(offered(r)?.text).toBe(SRC);
  });

  it("a copy refused after the page moved on selects nothing of the old call", async () => {
    let refuse: (() => void) | undefined;
    const dom = new JSDOM(`<!doctype html><body>${BODY}</body>`);
    doms.push(dom);
    const doc = dom.window.document;
    // A clipboard whose refusal comes after the next call began.
    const page = mountViewer(
      doc,
      { canCallTools: () => false, callServerTool: async () => ({}) },
      {
        digest,
        clipboard: {
          writeText: () =>
            new Promise<void>((_, reject) => {
              refuse = () => reject(new Error("NotAllowedError"));
            }),
        },
      },
    );
    page.input({ source: SRC });
    await page.result(await compileCall({ source: SRC }));
    doc.getElementById("copy")!.dispatchEvent(new dom.window.MouseEvent("click"));
    expect(refuse).toBeDefined();
    page.input({ source: OTHER });
    refuse!();
    await new Promise<void>((res) => setImmediate(res));
    expect(dom.window.getSelection()!.rangeCount).toBe(0);
    expect((doc.getElementById("source-more") as HTMLDetailsElement).open).toBe(false);
    expect(doc.getElementById("source-text")!.textContent).toBe("");
    expect(doc.getElementById("note")!.hidden).toBe(true);
  });
});

/**
 * The facts the pairing rests on, read from the real tool: if one moves, the viewer would pair
 * the wrong result or none, and this goes red first.
 */
describe("the tool's results, as the pairing reads them", () => {
  it("source_hash is SHA-256 of the input's UTF-8 as sent, lowercase hex, equal to the viewer's own", async () => {
    // A lone surrogate is not UTF-8: both sides' TextEncoder write it as U+FFFD (EF BF BD).
    for (const text of [
      SRC,
      `\uFEFF${SRC.replace(/\n/g, "\r\n")}`,
      'plan "Café ☕ 𝔸" {}\n',
      "",
      'plan "\uD800x" {}\n',
    ]) {
      const mine = await sha256Hex(text, digest);
      expect(mine).toBe(await toolHash(text));
      expect(mine).toMatch(/^[0-9a-f]{64}$/);
      expect(payloadOf(await compileCall({ source: text })).source_hash).toBe(mine);
    }
  });

  it("every compile result of a source call carries source_hash, ok or not; a plan_json call's carries plan_json_hash", async () => {
    expect(payloadOf(await compileCall({ source: BROKEN })).source_hash).toBe(await toolHash(BROKEN));
    const strict = payloadOf(await compileCall({ source: SRC, strict: true }));
    expect(strict.ok).toBe(false);
    expect(strict.source_hash).toBe(await toolHash(SRC));
    const json = payloadOf(await compileCall({ source: OTHER, format: "json" })).output;
    const fromJson = payloadOf(await compileCall({ plan_json: json }));
    expect("source_hash" in fromJson).toBe(false);
    expect(fromJson.plan_json_hash).toBe(await toolHash(canonicalJson(json)));
  });

  it("an ok result echoes `level` exactly when the call passed one, and `format` always", async () => {
    const withLevel = payloadOf(await compileCall({ source: SRC, level: 1 }));
    expect(withLevel).toMatchObject({ ok: true, level: 1, format: "svg" });
    const without = payloadOf(await compileCall({ source: SRC }));
    expect(without.ok).toBe(true);
    expect("level" in without).toBe(false);
    expect(payloadOf(await compileCall({ source: SRC, format: "txt" })).format).toBe("txt");
    // A refused level carries the plan's levels, not a `level`.
    const refused = payloadOf(await compileCall({ source: SRC, level: 5 }));
    expect(refused).toMatchObject({ ok: false, levels: [0, 1] });
    expect("level" in refused).toBe(false);
  });

  it("readInput and pairWith, at the edges", () => {
    expect(readInput(undefined)).toBeUndefined();
    expect(readInput({ source: 3 })).toBeUndefined();
    expect(readInput({ plan_json: [1] })).toBeUndefined();
    expect(readInput({ source: "x", level: 1.5 })).toEqual({ text: "x", format: "svg" });
    expect(readInput({ source: "x", plan_json: {} })).toBe("two-inputs");
    expect(readInput({ plan_json: { b: 1, a: [2] }, level: 1, overlay: "woflv" })).toEqual({
      text: '{"a":[2],"b":1}',
      planJson: true,
      format: "svg",
      level: 1,
      overlays: ["woflv"],
    });
    // Each kind of input reads its own hash: a source's never confirms Plan JSON, nor the other way.
    const json = { text: "x", planJson: true as const, format: "svg" };
    expect(pairWith(json, "h", { ok: true, source_hash: "h" })).toEqual({ ok: false, why: "no-hash" });
    expect(pairWith(json, "h", { ok: true, plan_json_hash: "h" })).toEqual({ ok: true, input: json });
    expect(pairWith({ text: "x", format: "svg" }, "h", { ok: true, plan_json_hash: "h" })).toMatchObject({ ok: false });
    const input = { text: "x", format: "svg" };
    expect(pairWith(input, "h", { ok: true, source_hash: "h", format: "txt" })).toEqual({
      ok: false,
      why: "wrong-format",
    });
    expect(pairWith(input, "h", { ok: true, source_hash: "h", format: "svg" })).toEqual({ ok: true, input });
  });
});
