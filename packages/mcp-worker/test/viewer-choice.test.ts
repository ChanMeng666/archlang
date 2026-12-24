/**
 * "Use this version" in the viewer (`src/viewer/choice.ts`, `src/viewer/page.ts`, card EMB.10).
 *
 * As in `viewer-pairing.test.ts`, every result is the hosted Worker's own answer to a real
 * `tools/call`, the page runs in jsdom, and a test plays the host. Cards of one tab share one
 * storage, which tells the other cards of a change as a browser does. The "next editor" of these
 * tests reads the plan out of the note or the copied request and nothing else.
 *
 * What jsdom cannot show: whether a real host puts the note in front of its model, keeps it, or
 * gives the frame a `sessionStorage` at all (without one the card says it cannot remember).
 */
import { webcrypto } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { JSDOM } from "jsdom";
import { afterEach, describe, expect, it } from "vitest";
import { makeWorker } from "../src/app.js";
import { KEY, readRemembered, requestText } from "../src/viewer/choice.js";
import { mountViewer, type Page, type ToolResultLike } from "../src/viewer/page.js";
import { resourcePaths } from "../scripts/resource-paths.mjs";

// Node 18 has no global `crypto`; give it Node's, as worker.test.ts does.
if (!(globalThis as { crypto?: unknown }).crypto) {
  Object.defineProperty(globalThis, "crypto", { value: webcrypto, configurable: true });
}

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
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
const payloadOf = (r: ToolResultLike) => JSON.parse(r.content!.find((c) => c.type === "text")!.text!);

/** A study beside a living room that keeps 2,500 mm clear; `x` is the partition's centreline. */
const plan = (x: number, chair = 0) => `plan "Two rooms" {
  let wall_x = ${x}  # the partition
  wall exterior thickness 200 { (0,0) (7000,0) (7000,4200) (0,4200) close }
  wall partition thickness 100 { (wall_x,0) (wall_x,4200) }
  room id=study at (0,0) size wall_x x 4200 label "Study" uses office
  room id=lounge at (wall_x,0) size 7000-wall_x x 4200 label "Living" uses living
  door id=d_study at (wall_x,3500) width 900 wall partition hinge left swing out
  door id=d_entry at (5500,4200) width 900 wall exterior hinge left swing in
  window id=w_study at (0,2100) width 1200 wall exterior
  window id=w_lounge at (7000,2100) width 1800 wall exterior
  furniture armchair id=chair at (5400,1200) size 800x800 rotate ${chair}
  keep min clear lounge 2500
}
`;
const A = plan(3000);
const A_TURNED = plan(3000, 180);
const B = plan(3250);

const PAGE = readFileSync(new URL("../src/viewer/viewer.html", import.meta.url), "utf8");
const BODY = PAGE.slice(PAGE.indexOf("<body>") + 6, PAGE.indexOf("<script"));
const digest = (b: Uint8Array<ArrayBuffer>) => webcrypto.subtle.digest("SHA-256", b);
const settle = async () => {
  for (let i = 0; i < 4; i++) await new Promise<void>((r) => setImmediate(r));
};

const doms: JSDOM[] = [];
afterEach(async () => {
  await settle();
  for (const d of doms.splice(0)) d.window.close();
});

/** One browser tab: a `sessionStorage` its cards share, and its clock (a second per reading). */
function openTab() {
  const data = new Map<string, string>();
  const cards: JSDOM["window"][] = [];
  let time = Date.UTC(2026, 11, 24, 10, 0, 0);
  const changed = (by: JSDOM["window"], key: string) => {
    for (const w of cards) if (w !== by) w.dispatchEvent(new w.StorageEvent("storage", { key }));
  };
  return {
    data,
    now: () => (time += 1000),
    storageFor(win: JSDOM["window"]) {
      cards.push(win);
      return {
        getItem: (k: string) => data.get(k) ?? null,
        setItem: (k: string, v: string) => {
          data.set(k, v);
          changed(win, k);
        },
        removeItem: (k: string) => {
          data.delete(k);
          changed(win, k);
        },
      };
    },
  };
}
type Tab = ReturnType<typeof openTab>;

interface Card {
  page: Page;
  el: (id: string) => HTMLElement;
  /** Every note handed to the host, in order. */
  notes: string[];
  copied: string[];
  saved: string[];
  answers: Array<{ take: () => void; refuse: () => void }>;
  click: (id: string) => Promise<void>;
  /** The host sends one call: its input, then its result. */
  show: (args: Record<string, unknown>) => Promise<void>;
  type: (words: string) => void;
  selection: () => string;
}

function card(
  tab: Tab = openTab(),
  o: {
    context?: "take" | "refuse" | "hold" | "none";
    clipboard?: "deny";
    digest?: false;
    store?: "none" | "throws";
  } = {},
): Card {
  const dom = new JSDOM(`<!doctype html><body>${BODY}</body>`);
  doms.push(dom);
  const win = dom.window;
  const notes: string[] = [];
  const copied: string[] = [];
  const saved: string[] = [];
  const answers: Card["answers"] = [];
  const refuse = () => {
    throw new Error("blocked");
  };
  const page = mountViewer(
    win.document,
    {
      canCallTools: () => false,
      callServerTool: async () => ({}),
      canDownload: () => true,
      async downloadFile(p) {
        saved.push(p.contents[0]!.resource.text);
        return {};
      },
      canTakeContext: () => o.context !== "none",
      async updateContext(text) {
        notes.push(text);
        if (o.context === "refuse") throw new Error("the host refused");
        if (o.context === "hold")
          await new Promise<void>((take, no) => answers.push({ take, refuse: () => no(new Error("late refusal")) }));
      },
    },
    {
      ...(o.digest === false ? {} : { digest }),
      clipboard: {
        writeText: async (t) => {
          if (o.clipboard === "deny") throw new Error("NotAllowedError");
          copied.push(t);
        },
      },
      now: tab.now,
      ...(o.store === "none"
        ? {}
        : {
            store:
              o.store === "throws" ? { getItem: refuse, setItem: refuse, removeItem: refuse } : tab.storageFor(win),
          }),
    },
  );
  const el = (id: string) => win.document.getElementById(id)!;
  return {
    page,
    el,
    notes,
    copied,
    saved,
    answers,
    async click(id) {
      el(id).dispatchEvent(new win.MouseEvent("click", { bubbles: true }));
      await settle();
    },
    async show(args) {
      page.input(args);
      await page.result(await call("compile", args));
    },
    type(words) {
      (el("next-change") as HTMLTextAreaElement).value = words;
      el("next-change").dispatchEvent(new win.Event("input", { bubbles: true }));
    },
    selection: () => win.getSelection()?.toString() ?? "",
  };
}

const from = (c: Card) => c.el("next-from").textContent ?? "";
const says = (c: Card) => c.el("next-says").textContent ?? "";
/** What the next editor starts from: the plan in the text it was given. */
const planIn = (text: string) => /^(`{3,})arch\n([\s\S]*?)^\1$/m.exec(text)?.[2];
/** The next edit as a model would make it, on the plan it was handed and on nothing else. */
const movePartition = (text: string, x: number) => (planIn(text) ?? "").replace(/wall_x = \d+/, `wall_x = ${x}`);

describe("choosing the version the next edit starts from", () => {
  it("nothing is chosen by a result, a later one, a preview, a zoom, a cancelled call or a reconnect", async () => {
    const tab = openTab();
    const c = card(tab);
    await c.show({ source: A });
    await c.show({ source: B });
    for (const id of ["zoom-in", "zoom-out", "fit", "text", "text", "full"]) await c.click(id);
    c.page.context({ toolInfo: { id: "call-1" }, displayMode: "fullscreen" });
    c.page.context({ toolInfo: { id: "call-2" } });
    await c.show({ source: B });
    c.page.partialInput();
    c.page.cancelled();
    await c.show({ source: B });
    expect(c.page.choice).toBeUndefined();
    expect(c.notes).toEqual([]);
    expect(tab.data.size).toBe(0);
    expect(from(c)).toBe("No version is chosen for the next edit.");
    expect(c.el("use").textContent).toBe("Use this version");
    expect(c.el("next-copy").hidden).toBe(true);
  });

  it("B is looked at, A is chosen, B comes late: the plan on show, the copy, the file and the next edit are A's", async () => {
    const c = card();
    await c.show({ source: B });
    c.page.context({ toolInfo: { id: "call-a" } });
    await c.show({ source: A });
    await c.click("use");
    expect(c.el("use").getAttribute("aria-pressed")).toBe("true");
    await c.click("copy");
    await c.click("save-arch");
    expect(c.copied).toEqual([A]);
    expect(c.saved).toEqual([A]);
    expect(c.notes).toHaveLength(1);
    expect(planIn(c.notes[0]!)).toBe(A);
    expect(c.notes[0]).toContain("Tool call: call-a");
    expect(c.notes[0]).toContain(`Source SHA-256: ${c.page.choice?.ref.hash}`);

    // B again, in the same card: another call, and its result late.
    c.page.context({ toolInfo: { id: "call-b" } });
    await c.show({ source: B });
    expect(c.page.shown?.text).toBe(B);
    expect(c.page.choice?.source).toBe(A);
    expect(c.el("use").getAttribute("aria-pressed")).toBe("false");
    expect(from(c)).toContain("not from what this card shows now");
    c.type("Make the study 250 mm wider.");
    await c.click("copy-request");
    await c.click("copy-chosen");
    expect(planIn(c.copied[1]!)).toBe(A);
    expect(c.copied[1]).toContain("Change: Make the study 250 mm wider.");
    expect(c.copied[2]).toBe(A);
    expect(c.notes).toHaveLength(1);
  });

  it("a double click is one note; choosing again after an answer replaces the note, same version, later time", async () => {
    const c = card(openTab(), { context: "hold" });
    await c.show({ source: A });
    await c.click("use");
    await c.click("use");
    expect(c.notes).toHaveLength(1);
    c.answers[0]!.take();
    await settle();
    expect(says(c)).toContain("The host took a note of your choice; no message was sent.");
    await c.click("use");
    expect(c.notes).toHaveLength(2);
    const chosenAt = (n: string) => Date.parse(/^Chosen: .*, (\S+)$/m.exec(n)![1]!);
    expect(planIn(c.notes[1]!)).toBe(A);
    expect(chosenAt(c.notes[1]!)).toBeGreaterThan(chosenAt(c.notes[0]!));
  });

  it("an answer for an earlier choice says nothing about the newer one", async () => {
    const c = card(openTab(), { context: "hold" });
    await c.show({ source: A });
    await c.click("use");
    await c.show({ source: B });
    await c.click("use");
    c.answers[1]!.take();
    await settle();
    const now = says(c);
    c.answers[0]!.refuse();
    await settle();
    expect(says(c)).toBe(now);
    expect(c.page.choice?.source).toBe(B);
  });

  it("cancel: nothing is chosen, the host is told so, and an earlier choice does not come back", async () => {
    const tab = openTab();
    const [a, b] = [card(tab), card(tab)];
    await a.show({ source: A });
    await b.show({ source: B });
    await a.click("use");
    await b.click("use");
    // One choice in the tab: A's card gave way to B's, and says so.
    expect(a.page.choice).toBeUndefined();
    expect(from(a)).toMatch(/^Another version was chosen in this tab/);
    await b.click("unuse");
    for (const c of [a, b]) {
      expect(c.page.choice).toBeUndefined();
      expect(from(c)).toBe("No version is chosen for the next edit.");
      expect(c.el("next-copy").hidden).toBe(true);
    }
    expect(tab.data.size).toBe(0);
    // A's own note is still at the host: the cancellation is later than it and says it no longer holds.
    const cancelled = b.notes[1]!;
    expect(cancelled).toContain("no version is chosen");
    expect(cancelled).toContain("Earlier notes from an ArchLang viewer no longer hold.");
    expect(planIn(cancelled)).toBeUndefined();
    const time = (n: string) => Date.parse(/\d{4}-\d\d-\d\dT[\d:.]+Z/.exec(n)![0]);
    expect(time(cancelled)).toBeGreaterThan(time(a.notes[0]!));
    // A card opened now has nothing to confirm.
    const again = card(tab);
    await again.show({ source: A });
    expect(from(again)).toBe("No version is chosen for the next edit.");
  });

  it("a cancellation the host did not confirm is said to be unconfirmed", async () => {
    const c = card(openTab(), { context: "refuse" });
    await c.show({ source: A });
    await c.click("use");
    await c.click("unuse");
    expect(says(c)).toContain("may still hold the earlier note");
    expect(c.page.choice).toBeUndefined();
  });
});

describe("a host that takes no note", () => {
  for (const context of ["none", "refuse"] as const)
    it(`${context}: the choice stands, with a request and the original to copy`, async () => {
      const c = card(openTab(), { context });
      await c.show({ source: A, overlays: ["woflv", "circulation"] });
      await c.click("use");
      expect(c.notes).toHaveLength(context === "none" ? 0 : 1);
      expect(says(c)).toContain(context === "none" ? "This host takes no note" : "The host did not confirm the note");
      expect(says(c)).toContain("Copy the request below");
      expect(c.el("next-copy").hidden).toBe(false);
      await c.click("copy-request");
      expect(c.copied[0]).toContain("Change: (write here what should change)");
      expect(c.copied[0]).toContain("Drawn with: overlay circulation, woflv");
      expect(c.copied[0]).toContain("still unknown, say so and ask");
      expect(planIn(c.copied[0]!)).toBe(A);
      await c.click("copy-chosen");
      expect(c.copied[1]).toBe(A);
    });

  it("no clipboard either: each text is shown selected", async () => {
    const c = card(openTab(), { context: "none", clipboard: "deny" });
    await c.show({ source: A });
    await c.click("use");
    await c.click("copy-chosen");
    expect(c.selection()).toBe(A);
    expect(says(c)).toContain("the original source is selected below");
    await c.click("copy-request");
    expect(planIn(c.selection())).toBe(A);
    expect((c.el("next-more") as HTMLDetailsElement).open).toBe(true);
  });

  it("a source with fences of its own, CRLF and no last newline stays whole inside the request", async () => {
    const odd = '# a note\r\n```\r\n````arch\r\nplan "x" {}';
    const text = requestText({ ref: { hash: "0".repeat(64), overlays: [] }, source: odd, at: 1 }, "");
    expect(planIn(text)).toBe(`${odd}\n`);
  });
});

describe("a source that cannot be confirmed cannot be chosen", () => {
  it("Plan JSON, a missing or wrong hash, no SHA-256, a failed compile, a text result", async () => {
    const real = await call("compile", { source: A });
    const json = payloadOf(
      await call("compile", { source: 'plan "J" { room at (0,0) size 4000x3000 }', format: "json" }),
    );
    const withHash = (h?: string): ToolResultLike => {
      const { source_hash: _, ...p } = payloadOf(real);
      return { content: [{ type: "text", text: JSON.stringify(h === undefined ? p : { ...p, source_hash: h }) }] };
    };
    const broken = { source: 'plan "Broken" {' };
    const cases: Array<[string, Card, Record<string, unknown>, ToolResultLike]> = [
      ["plan_json", card(), { plan_json: json.output }, await call("compile", { plan_json: json.output })],
      ["no hash", card(), { source: A }, withHash()],
      ["wrong hash", card(), { source: A }, withHash("0".repeat(64))],
      ["no digest", card(openTab(), { digest: false }), { source: A }, real],
      ["failed", card(), broken, await call("compile", broken)],
      ["txt", card(), { source: A, format: "txt" }, await call("compile", { source: A, format: "txt" })],
    ];
    for (const [name, c, args, result] of cases) {
      c.page.input(args);
      await c.page.result(result);
      expect(c.el("use").hidden, name).toBe(true);
      await c.click("use");
      expect(c.page.choice, name).toBeUndefined();
      expect(c.notes, name).toEqual([]);
    }
  });

  it("the chosen source is out of reach in another card: it asks, and offers no other plan as that one", async () => {
    const tab = openTab();
    const a = card(tab);
    await a.show({ source: A });
    await a.click("use");
    const b = card(tab);
    b.page.input({ source: B });
    await b.page.result({ content: [{ type: "text", text: "no access" }] });
    expect(from(b)).toContain("Its source is not in this card. Which version should the next edit start from?");
    expect(b.el("use").hidden).toBe(true);
    expect(b.el("next-copy").hidden).toBe(true);
    await b.click("copy-request");
    await b.click("copy-chosen");
    expect(b.copied).toEqual([]);
  });
});

describe("what is remembered", () => {
  it("a card opened again keeps the record, sends nothing, and asks for a click before it goes on", async () => {
    const tab = openTab();
    const first = card(tab);
    await first.show({ source: A });
    await first.click("use");
    first.type("Move the partition.");
    const record = tab.data.get(KEY)!;
    for (const line of [...A.split("\n"), "Move the partition."])
      if (line.trim().length > 3) expect(record).not.toContain(line.trim());

    // Another conversation in this tab looks the same to the viewer: it must not claim the choice.
    const again = card(tab);
    await again.show({ source: A });
    expect(again.page.choice).toBeUndefined();
    expect(again.el("use").getAttribute("aria-pressed")).toBe("false");
    expect(from(again)).toContain("cannot tell whether that was in this conversation");
    expect(again.notes).toEqual([]);
    expect(tab.data.get(KEY)).toBe(record);
    await again.click("use");
    expect(planIn(again.notes[0]!)).toBe(A);

    // Another tab, or a browser that dropped the record: nothing is chosen, and nothing is made up.
    const elsewhere = card();
    await elsewhere.show({ source: A });
    expect(from(elsewhere)).toBe("No version is chosen for the next edit.");
  });

  it("the same source at another storey or with another overlay is another version", async () => {
    const storeys =
      'plan "S" {\n  level 0 { room at (0,0) size 4000x3000 }\n  level 1 { room at (0,0) size 4000x3000 }\n}\n';
    const c = card();
    await c.show({ source: storeys, level: 1 });
    await c.click("use");
    expect(c.notes[0]).toContain("Drawn with: level 1");
    for (const args of [{ level: 0 }, {}, { level: 1, overlay: "circulation" }]) {
      await c.show({ source: storeys, ...args });
      expect(c.el("use").getAttribute("aria-pressed"), JSON.stringify(args)).toBe("false");
    }
    await c.show({ source: storeys, level: 1 });
    expect(c.el("use").getAttribute("aria-pressed")).toBe("true");
  });

  it("a damaged record is nothing remembered, and none of it reaches the page", async () => {
    const good = { v: 1, ref: { hash: "a".repeat(64), overlays: [] }, at: 1 };
    expect(readRemembered(JSON.stringify(good))).toEqual({ ref: good.ref, at: 1 });
    const bad = [
      "",
      "{",
      "null",
      "[]",
      JSON.stringify({ ...good, v: 2 }),
      JSON.stringify({ v: 1, at: 1 }),
      JSON.stringify({ ...good, at: undefined }),
      JSON.stringify({ ...good, at: "yesterday" }),
      JSON.stringify({ ...good, at: 9e15 }),
      JSON.stringify({ ...good, ref: { ...good.ref, hash: "a" } }),
      JSON.stringify({ ...good, ref: { ...good.ref, hash: undefined } }),
      JSON.stringify({ ...good, ref: { ...good.ref, level: "1" } }),
      JSON.stringify({ ...good, ref: { ...good.ref, overlays: undefined } }),
      JSON.stringify({ ...good, ref: { ...good.ref, overlays: ["<b>x</b>"] } }),
    ];
    for (const text of bad) {
      const tab = openTab();
      tab.data.set(KEY, text);
      const c = card(tab);
      await c.show({ source: A });
      expect(from(c), text).toBe("No version is chosen for the next edit.");
      await c.click("use"); // and it can be replaced
      expect(readRemembered(tab.data.get(KEY)), text).toBeDefined();
    }
  });

  it("no storage, or one that refuses: the choice works and the card says it will not be remembered", async () => {
    for (const store of ["none", "throws"] as const) {
      const c = card(openTab(), { store });
      await c.show({ source: A });
      await c.click("use");
      expect(c.page.choice?.source).toBe(A);
      expect(says(c)).toContain("cannot remember the choice");
      await c.click("unuse");
      expect(c.page.choice).toBeUndefined();
    }
  });
});

describe("the plans of the card", () => {
  it("both plans meet the brief: the chosen armchair direction survives cancel, repeat and reload, in either order", async () => {
    const chairs = await Promise.all(
      [A, A_TURNED].map(async (source) => {
        expect(payloadOf(await call("validate", { source, strict: true })).ok).toBe(true);
        return payloadOf(await call("describe", { source })).furniture;
      }),
    );
    expect(chairs[0]).not.toEqual(chairs[1]);
    for (const order of [
      [A, A_TURNED],
      [A_TURNED, A],
    ])
      for (const want of order) {
        const tab = openTab();
        const cards = [card(tab), card(tab)];
        for (const [i, source] of order.entries()) await cards[i]!.show({ source });
        const own = cards[order.indexOf(want)]!;
        await own.click("use");
        await own.click("unuse");
        await own.click("use");
        await own.click("use");
        // Reload: both cards are opened again, the other one last.
        const reopened = card(tab);
        await reopened.show({ source: want });
        await card(tab).show({ source: order.find((s) => s !== want)! });
        await reopened.click("use");
        const child = movePartition(reopened.notes.at(-1)!, 3100);
        expect(child).toBe(want.replace("wall_x = 3000", "wall_x = 3100"));
      }
  });

  it("4,300 to 3,950 to 4,100 mm: each round starts from the plan chosen for it, not from the first or the last", async () => {
    const width = async (source: string) =>
      payloadOf(await call("describe", { source })).rooms.find((r: { id: string }) => r.id === "study").bbox
        .w as number;
    const c = card();
    let source = plan(4300);
    const moves: number[] = [];
    for (const x of [3950, 4100]) {
      await c.show({ source });
      await c.click("use");
      await c.show({ source: plan(3000) }); // another candidate is looked at after the choice
      const parent = planIn(c.notes.at(-1)!)!;
      source = movePartition(c.notes.at(-1)!, x);
      moves.push((await width(source)) - (await width(parent)));
    }
    expect(moves).toEqual([-350, 150]);
    expect(c.notes).toHaveLength(2);
  });
});
