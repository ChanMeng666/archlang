/**
 * The page's event sender (telemetry.ts, ruling RM-D86): the privacy guard, the compile debounce,
 * the first-edit events (card RM9.117, ruling RM-D216) and where the module may be loaded from
 * (never the view path, never `embed.html`).
 */
import { webcrypto } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { EditorState, type TransactionSpec } from "@codemirror/state";
import { describe, expect, it } from "vitest";
import { encodePlanHash } from "../../src/cli/share-codec.mjs";
import { exampleFile, readExampleRows, showcaseDigests } from "../scripts/example-rows.mjs";
import { bundledName, editOrigin, editorUpdate, firstEdits, isUserEdit, originOf } from "../src/first-edits.js";
import { SAMPLES } from "../src/samples.js";
import {
  COMPILE_IDLE_MS,
  COMPILE_REPEAT_MS,
  createPageEvents,
  type EventNavigator,
  mayCount,
} from "../src/telemetry.js";
import { EVENT_PATH } from "../worker/event-core.js";

// Node 18 has no global Web Crypto (`globalThis.crypto`); the page always does. As in source-digest.test.ts.
(globalThis as { crypto?: unknown }).crypto ??= webcrypto;

const SRC = resolve(dirname(fileURLToPath(import.meta.url)), "..", "src");

/** A navigator that records what it was asked to send, and a clock the test moves by hand. */
function harness(nav: Partial<EventNavigator> = {}) {
  const sent: Array<{ url: string; body: unknown }> = [];
  const navigator: EventNavigator = {
    sendBeacon: (url: string, data?: string) => {
      sent.push({ url, body: JSON.parse(data ?? "null") });
      return true;
    },
    ...nav,
  };
  let t = 0;
  const timers = new Map<number, { at: number; run: () => void }>();
  let next = 1;
  const events = createPageEvents({
    nav: navigator,
    now: () => t,
    setTimer: (run, ms) => {
      const h = next++;
      timers.set(h, { at: t + ms, run });
      return h;
    },
    clearTimer: (h) => void timers.delete(h as number),
  });
  /** Move the clock on by `ms`, running each timer that falls due. */
  const advance = (ms: number) => {
    const end = t + ms;
    for (;;) {
      const due = [...timers].filter(([, v]) => v.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
      if (!due) break;
      timers.delete(due[0]);
      t = due[1].at;
      due[1].run();
    }
    t = end;
  };
  return { events, sent, advance, pending: () => timers.size };
}

/** What a harness has sent, as the bodies. */
const bodies = (h: ReturnType<typeof harness>) => h.sent.map((s) => s.body);

describe("the guard: nothing is sent when the browser asks, or cannot beacon", () => {
  const beacon = () => true;
  it("sends only with sendBeacon, and never under GPC, DNT or an automated browser", () => {
    expect(mayCount({ sendBeacon: beacon })).toBe(true);
    expect(mayCount(undefined)).toBe(false);
    expect(mayCount({})).toBe(false); // no sendBeacon: no fallback
    expect(mayCount({ sendBeacon: beacon, globalPrivacyControl: true })).toBe(false);
    expect(mayCount({ sendBeacon: beacon, doNotTrack: "1" })).toBe(false);
    expect(mayCount({ sendBeacon: beacon, webdriver: true })).toBe(false);
    expect(mayCount({ sendBeacon: beacon, globalPrivacyControl: false, doNotTrack: "0" })).toBe(true);
    expect(mayCount({ sendBeacon: beacon, doNotTrack: "unspecified" })).toBe(true);
  });

  it("under GPC or DNT neither a count nor a compile is sent, and no timer is even set", () => {
    for (const nav of [{ globalPrivacyControl: true }, { doNotTrack: "1" }, { webdriver: true }]) {
      const h = harness(nav);
      h.events.count({ e: "view_3d" });
      h.events.compiled("error", ["E_PARSE"]);
      expect(h.pending()).toBe(0);
      h.advance(60_000);
      expect(h.sent).toEqual([]);
    }
  });

  it("a beacon that throws is dropped, and the page goes on", () => {
    const h = harness({
      sendBeacon: () => {
        throw new TypeError("refused");
      },
    });
    expect(() => h.events.count({ e: "view_3d" })).not.toThrow();
  });

  it("sends the event as JSON to the Worker's path", () => {
    const h = harness();
    h.events.count({ e: "export", fmt: "png" });
    expect(h.sent).toEqual([{ url: EVENT_PATH, body: { e: "export", fmt: "png" } }]);
  });
});

describe("the compile debounce: once the editor is still, once per outcome and codes per window", () => {
  it("sends nothing during a burst, then the last compile once the editor is still", () => {
    const h = harness();
    for (let i = 0; i < 20; i++) {
      h.events.compiled(i % 2 ? "ok" : "error", i % 2 ? [] : ["E_PARSE"]);
      h.advance(COMPILE_IDLE_MS / 4); // typing: never still for long enough
    }
    expect(h.sent).toEqual([]);
    h.events.compiled("error", ["W_ROOM_OVERLAP", "E_PARSE", "E_PARSE", undefined, "not a code"]);
    h.advance(COMPILE_IDLE_MS - 1);
    expect(h.sent).toEqual([]);
    h.advance(1);
    expect(h.sent.map((s) => s.body)).toEqual([
      { e: "compile", outcome: "error", codes: ["E_PARSE", "W_ROOM_OVERLAP"] },
    ]);
  });

  it("the same outcome and codes again within the window: not sent; a different one is", () => {
    const h = harness();
    const still = () => h.advance(COMPILE_IDLE_MS);
    h.events.compiled("ok", ["W_ROOM_OVERLAP"]);
    still();
    h.events.compiled("ok", ["W_ROOM_OVERLAP"]);
    still();
    h.events.compiled("error", ["E_PARSE"]);
    still();
    expect(h.sent.map((s) => (s.body as { outcome: string }).outcome)).toEqual(["ok", "error"]);
    // Past the window, from the first send: the same pair counts again.
    h.advance(COMPILE_REPEAT_MS);
    h.events.compiled("ok", ["W_ROOM_OVERLAP"]);
    still();
    expect(h.sent).toHaveLength(3);
  });

  it("caps the codes at twenty, sorted", () => {
    const h = harness();
    const codes = Array.from({ length: 30 }, (_, i) => `W_CODE_${String(i).padStart(2, "0")}`).reverse();
    h.events.compiled("ok", codes);
    h.advance(COMPILE_IDLE_MS);
    const sent = (h.sent[0]!.body as { codes: string[] }).codes;
    expect(sent).toHaveLength(20);
    expect(sent).toEqual([...sent].sort());
    expect(sent[0]).toBe("W_CODE_00");
  });
});

describe("first edits (card RM9.117): example_open and edit_ok, each at most once a page load", () => {
  // A plan as a visitor gets it: a shared link's text, with a label in it, and the link's token.
  const PLAN = SAMPLES[0]!.source;
  const LABEL = "Living / Kitchen";
  const TOKEN = encodePlanHash(PLAN);
  const EDITED = PLAN.replace("size 4500x5400", "size 4600x5400");
  const firstUse = (b: unknown) => ["example_open", "edit_ok"].includes((b as { e: string }).e);

  /** One page load: the editor opens on the link's plan, the user types, the compiles land. */
  function session(h: ReturnType<typeof harness>) {
    const ev = h.events;
    ev.opened("share");
    ev.compiled("ok", []);
    ev.checked(true, PLAN, PLAN); // the plan as opened compiles: no edit yet, no edit_ok
    ev.opened("first-room"); // a plan picked later: example_open was sent already
    const n = ev.edited(PLAN)!; // the first keystroke
    expect(ev.edited(EDITED)).toBeUndefined(); // later keystrokes change nothing
    ev.checked(true, PLAN, EDITED); // a compile of the text before the edit lands late
    ev.checked(false, "plan {", EDITED); // a half-typed text that does not compile
    ev.checked(true, PLAN.slice(1), EDITED); // a compile of a text the editor no longer holds
    ev.editFrom(n, "share");
    ev.checked(true, EDITED, EDITED); // the first good compile of what the editor holds
    ev.compiled("ok", ["W_ROOM_OVERLAP"]);
    ev.checked(true, EDITED, EDITED);
    ev.editFrom(n, "example");
    expect(ev.edited(EDITED)).toBeUndefined(); // sent: nothing arms again this load
    h.advance(60_000);
  }

  it("a synthetic session sends exactly one example_open and one edit_ok", () => {
    const h = harness();
    session(h);
    expect(bodies(h).filter(firstUse)).toEqual([
      { e: "example_open", from: "share" },
      { e: "edit_ok", from: "share" },
    ]);
    expect(h.sent.every((s) => s.url === EVENT_PATH)).toBe(true);
  });

  it("a compile without an edit never sends edit_ok, however many land", () => {
    const h = harness();
    h.events.opened("laneway-house");
    for (let i = 0; i < 5; i++) h.events.checked(true, PLAN, PLAN);
    h.events.editFrom(1, "example"); // no edit was made: nothing to report
    h.events.checked(true, PLAN, PLAN);
    expect(bodies(h)).toEqual([{ e: "example_open", from: "laneway-house" }]);
  });

  it("only a good compile of the text the editor holds counts: nothing is sent while only a failing or a stale one has landed", () => {
    // A failing compile of the edited text (the `ok` guard).
    const f = harness();
    const n = f.events.edited(PLAN)!;
    f.events.checked(false, EDITED, EDITED);
    f.events.editFrom(n, "example");
    expect(f.sent).toEqual([]);
    f.events.checked(true, EDITED, EDITED);
    expect(bodies(f)).toEqual([{ e: "edit_ok", from: "example" }]);
    // A good compile of a text the editor no longer holds (the `source === current` guard).
    const s = harness();
    const m = s.events.edited(PLAN)!;
    s.events.checked(true, EDITED, `${EDITED}\n`);
    s.events.editFrom(m, "example");
    expect(s.sent).toEqual([]);
    // An edit undone back to the text before it (the `before` guard).
    const u = harness();
    const k = u.events.edited(PLAN)!;
    u.events.checked(true, PLAN, PLAN);
    u.events.editFrom(k, "blank");
    expect(u.sent).toEqual([]);
  });

  it("a good compile before the origin is known waits for it; a stale origin is ignored", () => {
    const h = harness();
    const n = h.events.edited(PLAN)!;
    h.events.checked(true, EDITED, EDITED);
    expect(h.sent).toEqual([]);
    h.events.editFrom(n + 1, "share"); // not this edit's
    expect(h.sent).toEqual([]);
    h.events.editFrom(n, "example");
    expect(bodies(h)).toEqual([{ e: "edit_ok", from: "example" }]);
  });

  it("a document set from outside after the edit takes it back; the next user edit counts from the new text", () => {
    const h = harness();
    const n = h.events.edited(PLAN)!;
    h.events.replaced(); // a plan picked, a knob let go, Finish
    h.events.checked(true, EDITED, EDITED); // the replaced text compiles: not the user's edit
    h.events.editFrom(n, "share"); // the taken-back edit's origin arrives late
    expect(h.sent).toEqual([]);
    const m = h.events.edited(EDITED)!; // the user types in the new plan
    expect(m).not.toBe(n);
    h.events.checked(true, `${EDITED}x`, `${EDITED}x`);
    h.events.editFrom(m, "blank");
    expect(bodies(h)).toEqual([{ e: "edit_ok", from: "blank" }]);
    h.events.replaced();
    expect(h.events.edited(PLAN)).toBeUndefined(); // at most once a load
  });

  it("the payloads carry the event and one word: no source, label or share token", () => {
    const h = harness();
    session(h);
    for (const { body } of h.sent.filter((s) => firstUse(s.body))) {
      expect(Object.keys(body as object).sort()).toEqual(["e", "from"]);
      const text = JSON.stringify(body);
      for (const secret of [PLAN, EDITED, LABEL, TOKEN, TOKEN.slice(0, 12)]) expect(text).not.toContain(secret);
    }
  });

  it("under GPC, DNT or an automated browser the whole session sends nothing", () => {
    for (const nav of [{ globalPrivacyControl: true }, { doNotTrack: "1" }, { webdriver: true }]) {
      const h = harness(nav);
      session(h);
      expect(h.sent, JSON.stringify(nav)).toEqual([]);
    }
  });

  it("a user edit is typing, paste, drop, delete, a completion or a line moved; a set document or Undo is not", () => {
    const state = EditorState.create({ doc: PLAN });
    const change = { changes: { from: 0, insert: "x" } };
    for (const userEvent of [
      "input.type",
      "input.paste",
      "input.drop",
      "input.complete",
      "delete.backward",
      "move.line",
    ])
      expect(isUserEdit(state.update({ ...change, userEvent })), userEvent).toBe(true);
    for (const userEvent of [undefined, "undo", "redo", "select"])
      expect(isUserEdit(state.update({ ...change, userEvent })), String(userEvent)).toBe(false);
  });

  it("where a plan came from: a bundled plan by its name, the link's plan as share, else nothing", async () => {
    const rows = readExampleRows(".") as { name: string }[];
    const builtIns = showcaseDigests(".", rows) as Record<string, string>;
    const file = (name: string) => readFileSync(exampleFile(".", name) as string, "utf8").replace(/\r?\n/g, "\r\n");
    // A top-level example by its text (whatever its line ends), a sample by its name, a showcase
    // plan by its fingerprint (its source chunk not loaded), a stranger's text by nothing.
    expect(await bundledName(file("laneway-house"), undefined)).toBe("laneway-house");
    expect(await bundledName(PLAN, undefined)).toBe(SAMPLES[0]!.name);
    const showcase = Object.keys(builtIns)[0]!;
    expect(await bundledName(file(showcase), builtIns)).toBe(showcase);
    expect(await bundledName(EDITED, builtIns)).toBeUndefined();

    expect(originOf(EDITED, undefined, EDITED.replace(/\n/g, "\r\n"))).toBe("share");
    expect(originOf(PLAN, "flat-one-fix", PLAN)).toBe("flat-one-fix"); // a link to a bundled plan opens it
    expect(originOf(EDITED, undefined, PLAN)).toBeUndefined();
    expect(originOf(EDITED, undefined, null)).toBeUndefined();
    expect([editOrigin("laneway-house"), editOrigin("share"), editOrigin(undefined)]).toEqual([
      "example",
      "share",
      "blank",
    ]);
  });
});

/**
 * Edit mode's wiring (first-edits.ts) driven as edit mode drives it, over a real CodeMirror state
 * and the real sender: each change goes through `editorUpdate` (the editor's update listener), a
 * document set from outside dispatches with no user event and then calls `replaced`, as
 * `replaceDoc`/`setDoc` do. edit-mode.ts itself cannot load in Node: it imports editor-setup.ts,
 * whose language support loads the compiler's Vite door (`./compiler.js`).
 */
describe("first edits, wired: the editor's updates, set documents and compiles into the sender", () => {
  const LINKED = SAMPLES[0]!.source.replace("size 4500x5400", "size 4700x5400"); // someone's plan
  const lanewayHouse = readFileSync(exampleFile(".", "laneway-house") as string, "utf8").replace(/\r\n?/g, "\n");

  function editor(doc: string, linkSrc: string | null) {
    const h = harness();
    const lookups: Promise<unknown>[] = [];
    const nameOf: typeof bundledName = (text, builtIns) => {
      const p = bundledName(text, builtIns);
      lookups.push(p);
      return p;
    };
    const firsts = firstEdits(h.events, linkSrc, undefined, nameOf);
    let state = EditorState.create({ doc });
    const docs: string[] = [];
    const dispatch = (spec: TransactionSpec) => {
      const tr = state.update(spec);
      editorUpdate(
        { docChanged: tr.docChanged, transactions: [tr], startState: state, state: tr.state },
        (text) => docs.push(text),
        firsts.userEdit,
      );
      state = tr.state;
    };
    firsts.holds(doc);
    return {
      h,
      docs,
      text: () => state.doc.toString(),
      /** The user types `insert` at the end. */
      type: (insert: string, userEvent = "input.type") =>
        dispatch({ changes: { from: state.doc.length, insert }, userEvent }),
      /** A document set from outside (`replaceDoc`/`setDoc`): no user event, then `replaced`. */
      set: (src: string) => {
        dispatch({ changes: { from: 0, to: state.doc.length, insert: src } });
        firsts.replaced(src);
      },
      /** A compile of `source` lands while the editor holds what it holds now. */
      lands: (source: string, ok = true) => firsts.compiled(ok, source, state.doc.toString()),
      /** Every lookup asked so far, and the ones they started, answered. */
      settle: async () => {
        for (let n = -1; n !== lookups.length; ) {
          n = lookups.length;
          await Promise.allSettled(lookups);
          await new Promise((r) => setTimeout(r, 0));
        }
      },
    };
  }

  it("a user's edit arms edit_ok through the update listener; Undo and a set document do not", async () => {
    const ed = editor(LINKED, LINKED);
    ed.type("\n", "undo"); // Undo or Redo changes the text but is no user's edit
    ed.lands(ed.text());
    ed.set(`${LINKED}\n\n`); // nor is a document set from outside
    ed.lands(ed.text());
    await ed.settle();
    expect(bodies(ed.h)).toEqual([{ e: "example_open", from: "share" }]);
    expect(ed.docs).toHaveLength(2); // the listener told both changes all the same
    ed.type("\n");
    ed.lands(ed.text());
    await ed.settle();
    expect(bodies(ed.h)).toEqual([
      { e: "example_open", from: "share" },
      { e: "edit_ok", from: "blank" }, // typed into a set document: neither bundled nor the link's
    ]);
  });

  it("an example picked after the first keystroke: its compile is no edit_ok; typing in it is, from example", async () => {
    const ed = editor(LINKED, LINKED);
    ed.type(" "); // the first keystroke in the shared plan
    ed.set(lanewayHouse); // a gallery pick before that edit's compile lands
    ed.lands(lanewayHouse); // the example compiles: not the user's edit
    await ed.settle();
    expect(bodies(ed.h)).toEqual([{ e: "example_open", from: "share" }]);
    ed.type("\n");
    ed.lands(ed.text());
    await ed.settle();
    expect(bodies(ed.h)).toEqual([
      { e: "example_open", from: "share" },
      { e: "edit_ok", from: "example" },
    ]);
  });

  it("a knob let go after the first keystroke: its compile is no edit_ok; typing after it is, from blank", async () => {
    const ed = editor(lanewayHouse, null);
    ed.type(" ");
    const knobbed = `${ed.text()}\n`; // the knob's text: the edit and the knob's new number
    ed.set(knobbed); // `setDoc` on release
    ed.lands(knobbed);
    await ed.settle();
    expect(bodies(ed.h)).toEqual([{ e: "example_open", from: "laneway-house" }]);
    ed.type("x", "input.paste");
    ed.lands(ed.text(), false); // a paste that does not compile
    ed.lands(ed.text().slice(0, -1)); // the knob's text, landing late
    await ed.settle();
    expect(bodies(ed.h)).toHaveLength(1);
    ed.type("\n", "delete.backward");
    ed.lands(ed.text());
    await ed.settle();
    expect(bodies(ed.h)).toEqual([
      { e: "example_open", from: "laneway-house" },
      { e: "edit_ok", from: "blank" },
    ]);
  });

  it("example_open names the first document it was asked about, whichever lookup answers first", async () => {
    const h = harness();
    const slow = (ms: number, v: string | undefined) => new Promise<string | undefined>((r) => setTimeout(r, ms, v));
    const firsts = firstEdits(h.events, null, undefined, (text) =>
      text === "a" ? slow(30, "laneway-house") : slow(0, "first-room"),
    );
    firsts.holds("a");
    firsts.replaced("b");
    await new Promise((r) => setTimeout(r, 80));
    expect(bodies(h)).toEqual([{ e: "example_open", from: "laneway-house" }]);
  });
});

describe("where the sender loads: never the view path, never the embed", () => {
  /** A relative specifier from `file`, as the source file it names (`.ts`, else `.js`), or null. */
  function resolveSpec(file: string, spec: string): string | null {
    const bare = spec.replace(/\.js$/, "");
    for (const ext of [".ts", ".js"]) {
      const p = join(dirname(file), bare + ext);
      try {
        readFileSync(p);
        return p;
      } catch {
        /* try the next extension */
      }
    }
    return null;
  }

  /**
   * The import closure of a source module over relative specifiers: `import … from`,
   * `export … from` and bare `import "…"` (a type-only statement is erased at build and loads
   * nothing), and with `lazy` every `import("…")` too, the chunks a page may load later. A
   * `typeof import("…")` type is followed as well under `lazy`, which can only make the walk wider.
   */
  function closure(entry: string, lazy: boolean): Set<string> {
    const seen = new Set<string>();
    const stack = [resolve(SRC, entry)];
    while (stack.length > 0) {
      const file = stack.pop()!;
      if (seen.has(file)) continue;
      seen.add(file);
      const text = readFileSync(file, "utf8");
      const specs: string[] = [];
      for (const m of text.matchAll(/\bfrom\s+"(\.{1,2}\/[^"]+)"/g)) {
        // The statement this `from` ends: a type-only one is erased at build and loads nothing.
        const at = Math.max(text.lastIndexOf("import ", m.index), text.lastIndexOf("export ", m.index));
        if (at < 0 || /^(?:import|export) type /.test(text.slice(at, at + 12))) continue;
        specs.push(m[1]!);
      }
      for (const m of text.matchAll(/^\s*import\s+"(\.{1,2}\/[^"]+\.(?:ts|js))"/gm)) specs.push(m[1]!);
      if (lazy) for (const m of text.matchAll(/\bimport\(\s*"(\.{1,2}\/[^"]+)"\s*\)/g)) specs.push(m[1]!);
      for (const spec of specs) {
        const p = resolveSpec(file, spec);
        if (p) stack.push(p);
      }
    }
    return seen;
  }
  const isSender = (f: string) => /[\\/]telemetry\.ts$/.test(f) || /[\\/]contribute\.ts$/.test(f);

  it("main.ts (the view path) reaches it only through import()", () => {
    const eager = [...closure("main.ts", false)];
    expect(eager.length).toBeGreaterThan(5);
    expect(eager.filter(isSender)).toEqual([]);
    // The lazy walk does reach it: the walker sees import(), so the embed's test below can fail.
    expect([...closure("main.ts", true)].filter(isSender).length).toBeGreaterThan(0);
  });

  it("embed.ts (other people's pages) never reaches it, statically or lazily", () => {
    const reach = [...closure("embed.ts", true)];
    expect(reach.length).toBeGreaterThan(1);
    expect(reach.filter(isSender)).toEqual([]);
    for (const f of reach) expect(readFileSync(f, "utf8"), f).not.toMatch(/sendBeacon|\/api\/event/);
  });

  it("only telemetry.ts sends", () => {
    for (const f of [
      "main.ts",
      "actions.ts",
      "edit-mode.ts",
      "contribute.ts",
      "embed.ts",
      "share.ts",
      "first-edits.ts",
    ])
      expect(readFileSync(join(SRC, f), "utf8"), f).not.toContain("sendBeacon(");
  });
});
