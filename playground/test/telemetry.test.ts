/**
 * The page's event sender (telemetry.ts, ruling RM-D86): the privacy guard, the compile debounce,
 * the first-edit events (card RM9.117, ruling RM-D216), what the counts can and cannot answer
 * (card RM9.223, `count-readings.ts`, the table in docs/hosting-and-domains.md) and where the module may be loaded from
 * (never the view path, never `embed.html`).
 */
import { webcrypto } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { history, isolateHistory, redo, undo } from "@codemirror/commands";
import { EditorState, type Transaction, type TransactionSpec } from "@codemirror/state";
import { describe, expect, it } from "vitest";
import { encodePlanHash } from "../../src/cli/share-codec.mjs";
import { exampleFile, readExampleRows, showcaseDigests } from "../scripts/example-rows.mjs";
import {
  bundledName,
  editOrigin,
  editorUpdate,
  firstEdits,
  isUserEdit,
  originOf,
  setFromOutside,
  setFromOutsideHistory,
} from "../src/first-edits.js";
import { SAMPLES } from "../src/samples.js";
import {
  COMPILE_IDLE_MS,
  COMPILE_REPEAT_MS,
  createPageEvents,
  type EventNavigator,
  mayCount,
} from "../src/telemetry.js";
import { EVENT_NAMES, EVENT_PATH, eventPoint, readEvent } from "../worker/event-core.js";
import { landingClass, landingPoint } from "../worker/landing-core.js";
import { loadRatio, misread, type Point, pointsOf, type Source, type Step, UNANSWERABLE } from "./count-readings.js";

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

  it("a reindented line is a user edit (CodeMirror's `indent` event, card RM9.120)", () => {
    const state = EditorState.create({ doc: PLAN });
    const change = { changes: { from: 0, insert: "  " } };
    for (const userEvent of ["indent", "input.indent", "delete.dedent"])
      expect(isUserEdit(state.update({ ...change, userEvent })), userEvent).toBe(true);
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
 * with the editor's real history (`history()` and `setFromOutsideHistory`, as editor-setup.ts
 * builds it) and the real sender: each change goes through `editorUpdate` (the editor's update
 * listener), a document set from outside dispatches with no user event, as its own history step
 * with the `setFromOutside` mark, and then calls `replaced`, as `replaceDoc`/`setDoc` do; Undo and
 * Redo are CodeMirror's own commands. edit-mode.ts itself cannot load in Node: it imports
 * editor-setup.ts, whose language support loads the compiler's Vite door (`./compiler.js`).
 */
describe("first edits, wired: the editor's updates, set documents and compiles into the sender", () => {
  const LINKED = SAMPLES[0]!.source.replace("size 4500x5400", "size 4700x5400"); // someone's plan
  const lanewayHouse = readFileSync(exampleFile(".", "laneway-house") as string, "utf8").replace(/\r\n?/g, "\n");

  function editor(
    doc: string,
    linkSrc: string | null,
    lookup: typeof bundledName = bundledName,
    nav: Partial<EventNavigator> = {},
  ) {
    const h = harness(nav);
    const lookups: Promise<unknown>[] = [];
    const nameOf: typeof bundledName = (text, builtIns) => {
      const p = lookup(text, builtIns);
      lookups.push(p);
      return p;
    };
    const firsts = firstEdits(h.events, linkSrc, undefined, nameOf);
    let state = EditorState.create({ doc, extensions: [history(), setFromOutsideHistory] });
    const docs: string[] = [];
    const apply = (tr: Transaction) => {
      editorUpdate(
        { docChanged: tr.docChanged, transactions: [tr], startState: state, state: tr.state },
        (text) => docs.push(text),
        firsts.userEdit,
        firsts.replaced,
      );
      state = tr.state;
    };
    const dispatch = (spec: TransactionSpec) => apply(state.update(spec));
    /** CodeMirror's Undo or Redo command, run on the editor as Ctrl+Z / Ctrl+Y run it. */
    const command = (run: typeof undo) => run({ state, dispatch: apply });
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
        dispatch({
          changes: { from: 0, to: state.doc.length, insert: src },
          annotations: isolateHistory.of("full"),
          effects: setFromOutside.of(null),
        });
        firsts.replaced(src);
      },
      undo: () => command(undo),
      redo: () => command(redo),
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

  it("Undo across a set document is a set document: a link's plan, an example, a keystroke, Undo twice sends no edit_ok (card RM9.120)", async () => {
    // The review's reproduction: a shared plan opened, an example picked, one keystroke that does
    // not compile, Ctrl+Z twice back to the shared plan, which compiles.
    const ed = editor(LINKED, LINKED);
    await ed.settle();
    ed.set(lanewayHouse); // a gallery pick
    await ed.settle();
    ed.type("x");
    ed.lands(ed.text(), false);
    expect(ed.undo()).toBe(true); // the keystroke
    expect(ed.undo()).toBe(true); // the gallery pick
    expect(ed.text()).toBe(LINKED);
    ed.lands(ed.text());
    await ed.settle();
    expect(bodies(ed.h)).toEqual([{ e: "example_open", from: "share" }]);
    // Redo brings the pick and then the keystroke back: neither is a user's edit, so nothing arms
    // (whether Redo across the pick is told as a set document is the next test's: here nothing is
    // armed by then, since arming an edit clears the redo branch).
    expect(ed.redo()).toBe(true);
    expect(ed.text()).toBe(lanewayHouse);
    expect(ed.redo()).toBe(true);
    ed.lands(ed.text());
    await ed.settle();
    expect(bodies(ed.h)).toEqual([{ e: "example_open", from: "share" }]);
    // The next keystroke counts from the text it was typed in.
    ed.type("\n");
    ed.lands(ed.text());
    await ed.settle();
    expect(bodies(ed.h)).toEqual([
      { e: "example_open", from: "share" },
      { e: "edit_ok", from: "blank" },
    ]);
  });

  it("the history keeps the set-document mark: Undo and Redo across a set document each tell it, with the text", () => {
    let state = EditorState.create({ doc: LINKED, extensions: [history(), setFromOutsideHistory] });
    const told: string[] = [];
    const apply = (tr: Transaction) => {
      editorUpdate(
        { docChanged: tr.docChanged, transactions: [tr], startState: state, state: tr.state },
        () => undefined,
        undefined,
        (text) => told.push(text),
      );
      state = tr.state;
    };
    apply(
      state.update({
        changes: { from: 0, to: state.doc.length, insert: lanewayHouse },
        annotations: isolateHistory.of("full"),
        effects: setFromOutside.of(null),
      }),
    );
    expect(told).toEqual([]); // the set itself is edit mode's to tell (`replaced` after the dispatch)
    apply(state.update({ changes: { from: state.doc.length, insert: "x" }, userEvent: "input.type" }));
    const run = (cmd: typeof undo) => cmd({ state, dispatch: apply });
    expect(run(undo)).toBe(true); // the keystroke: not across the set
    expect(told).toEqual([]);
    expect(run(undo)).toBe(true); // across the set
    expect(run(redo)).toBe(true); // across it again
    expect(run(redo)).toBe(true); // the keystroke
    expect(run(undo)).toBe(true); // the keystroke
    expect(run(undo)).toBe(true); // across the set a second time
    expect(told).toEqual([LINKED, lanewayHouse, LINKED]);
  });

  it("an edit whose origin lookup gave up sends no edit_ok, as its document sent no example_open (card RM9.120)", async () => {
    const h = harness();
    // The lookup answers, but only after the give-up time.
    const late = () => new Promise<string | undefined>((r) => setTimeout(r, 60, "laneway-house"));
    const firsts = firstEdits(h.events, null, undefined, late, 20);
    firsts.holds("a");
    firsts.userEdit(() => "a");
    firsts.compiled(true, "a\n", "a\n");
    await new Promise((r) => setTimeout(r, 120));
    expect(bodies(h)).toEqual([]);
  });

  it("Undo inside the user's own typing is neither: the armed edit stays and its good compile counts", async () => {
    const ed = editor(lanewayHouse, null);
    await ed.settle(); // example_open has gone
    ed.type("\n"); // arms, from laneway-house
    ed.type("x", "input.paste"); // its own history step
    ed.lands(ed.text(), false);
    expect(ed.undo()).toBe(true); // the paste, not across any set document
    expect(ed.text()).toBe(`${lanewayHouse}\n`);
    ed.lands(ed.text());
    await ed.settle();
    expect(bodies(ed.h)).toEqual([
      { e: "example_open", from: "laneway-house" },
      { e: "edit_ok", from: "example" },
    ]);
  });

  it("a set document after the edit's good compile, before its origin is known, keeps that edit (card RM9.120)", async () => {
    let answer: () => void = () => undefined;
    const held = new Promise<void>((r) => {
      answer = r;
    });
    // Once the editor has opened, the lookup of the example's text answers only when the test says so.
    let holding = false;
    const lookup: typeof bundledName = async (text, builtIns) => {
      if (holding && text === lanewayHouse) await held;
      return bundledName(text, builtIns);
    };
    const ed = editor(lanewayHouse, null, lookup);
    await ed.settle();
    expect(bodies(ed.h)).toEqual([{ e: "example_open", from: "laneway-house" }]);
    holding = true;
    ed.type("\n"); // arms; where it started is still being looked up
    ed.lands(ed.text()); // the edit compiles
    ed.set(SAMPLES[1]!.source); // a plan picked before the lookup answers
    ed.lands(SAMPLES[1]!.source);
    await new Promise((r) => setTimeout(r, 10));
    expect(bodies(ed.h)).toHaveLength(1); // no edit_ok while where the edit started is unknown
    answer();
    await ed.settle();
    expect(bodies(ed.h)).toEqual([
      { e: "example_open", from: "laneway-house" },
      { e: "edit_ok", from: "example" },
    ]);
    // Once a load: an edit of the picked plan sends nothing more.
    ed.type("\n");
    ed.lands(ed.text());
    await ed.settle();
    expect(bodies(ed.h)).toHaveLength(2);
  });

  it("a keystroke copies the text before it only while it could arm edit_ok (card RM9.120)", () => {
    /** An update whose `startState` counts how often its text is read. */
    const keystroke = () => {
      let reads = 0;
      const doc = (text: string) => ({ toString: () => text });
      const u = {
        docChanged: true,
        transactions: [
          EditorState.create({ doc: "a" }).update({ changes: { from: 0, insert: "b" }, userEvent: "input.type" }),
        ],
        startState: {
          doc: {
            toString: () => {
              reads++;
              return lanewayHouse;
            },
          },
        },
        state: { doc: doc(`b${lanewayHouse}`) },
      };
      return { u, reads: () => reads };
    };
    const strokes = (h: ReturnType<typeof harness>, n: number) => {
      const firsts = firstEdits(h.events, null, undefined, async () => "laneway-house");
      let reads = 0;
      for (let i = 0; i < n; i++) {
        const k = keystroke();
        editorUpdate(k.u, () => undefined, firsts.userEdit, firsts.replaced);
        reads += k.reads();
      }
      return { firsts, reads };
    };
    // Under GPC, DNT or an automated browser: never.
    for (const nav of [{ globalPrivacyControl: true }, { doNotTrack: "1" }, { webdriver: true }])
      expect(strokes(harness(nav), 50).reads, JSON.stringify(nav)).toBe(0);
    // Otherwise only the first keystroke, which arms; none while it is armed.
    const h = harness();
    expect(strokes(h, 50).reads).toBe(1);
    // After edit_ok has gone: never again.
    const done = harness();
    const n = done.events.edited(lanewayHouse)!;
    done.events.checked(true, `b${lanewayHouse}`, `b${lanewayHouse}`);
    done.events.editFrom(n, "example");
    expect(bodies(done)).toEqual([{ e: "edit_ok", from: "example" }]);
    done.events.replaced();
    expect(strokes(done, 50).reads).toBe(0);
  });

  it("a lookup that never answers holds back no later document: example_open names the next (card RM9.120)", async () => {
    const h = harness();
    const firsts = firstEdits(
      h.events,
      null,
      undefined,
      (text) => (text === "a" ? new Promise<string | undefined>(() => undefined) : Promise.resolve("laneway-house")),
      20,
    );
    firsts.holds("a"); // its chunk never loads
    firsts.replaced("b");
    await new Promise((r) => setTimeout(r, 80));
    expect(bodies(h)).toEqual([{ e: "example_open", from: "laneway-house" }]);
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

  describe("what the counts can and cannot answer (card RM9.223): synthetic loads, replayed", () => {
    const DAY = "2026-01-05";
    const DRAFT = `${LINKED}\n# a saved draft\n`; // neither bundled nor the link's
    const FIRST_ROOM = SAMPLES[0]!.source;

    /** One page load, each step kept with the points the Worker would store for what it sent. */
    async function load(name: string, doc: string, linkSrc: string | null, nav: Partial<EventNavigator> = {}) {
      const ed = editor(doc, linkSrc, bundledName, nav);
      const steps: Step[] = [];
      let seen = 0;
      const step = async (did: Step["did"], act: () => void = () => undefined) => {
        act();
        await ed.settle();
        const points = bodies(ed.h)
          .slice(seen)
          .map((body): Point => {
            const ev = readEvent(body, (c) => c === "E_PARSE");
            expect(ev, `the Worker takes ${JSON.stringify(body)}`).not.toBeNull();
            return { dataset: "EVENTS", blobs: eventPoint(ev!, DAY).blobs };
          });
        seen = ed.h.sent.length;
        steps.push({ load: name, did, points });
      };
      await step("open");
      return {
        steps,
        type: (insert: string) => step("type", () => ed.type(insert)),
        set: (src: string) => step("set", () => ed.set(src)),
        undo: () => step("undo", () => void ed.undo()),
        /** The editor's text compiles, and the page is then still for long enough to count it. */
        compile: (ok = true) =>
          step("compile", () => {
            ed.lands(ed.text(), ok);
            ed.h.events.compiled(ok ? "ok" : "error", ok ? [] : ["E_PARSE"]);
            ed.h.advance(COMPILE_IDLE_MS);
          }),
      };
    }
    type Load = Awaited<ReturnType<typeof load>>;
    /** A listed link followed by a browser: the one point its redirect writes. */
    const landing = (name: string): Step => ({
      load: name,
      did: "land",
      points: [
        { dataset: "LANDINGS", blobs: landingPoint("readme", landingClass("Mozilla/5.0", "navigate"), DAY).blobs },
      ],
    });
    /** A first edit that compiles. */
    const edit = async (l: Load) => {
      await l.type("\n");
      await l.compile();
    };
    /** What each step sent, as `event word`, in order. */
    const sentBy = (steps: readonly Step[]) =>
      steps.map((s) => [s.did, ...s.points.map((p) => `${p.blobs[0]} ${p.blobs[1]}`)].join(": "));

    it("an example, a shared plan and a draft each send their own open and edit; a draft has no open", async () => {
      const example = await load("a", lanewayHouse, null);
      const share = await load("b", LINKED, LINKED);
      const draft = await load("c", DRAFT, null);
      const empty = await load("d", "", null);
      for (const l of [example, share, draft, empty]) await edit(l);
      const after = (open: string[], from: Source) => [
        ["open", ...open].join(": "),
        "type",
        `compile: edit_ok ${from}: compile ok`,
      ];
      expect(sentBy(example.steps)).toEqual(after(["example_open laneway-house"], "example"));
      expect(sentBy(share.steps)).toEqual(after(["example_open share"], "share"));
      expect(sentBy(draft.steps)).toEqual(after([], "blank"));
      expect(sentBy(empty.steps)).toEqual(after([], "blank"));
    });

    it("another plan in the same page, a failure put right and an Undo send no second open and one edit", async () => {
      const swapped = await load("a", LINKED, LINKED);
      await swapped.set(lanewayHouse);
      await edit(swapped);
      expect(sentBy(swapped.steps)).toEqual([
        "open: example_open share",
        "set",
        "type",
        "compile: edit_ok example: compile ok",
      ]);

      const fixed = await load("b", lanewayHouse, null);
      await fixed.type("x");
      await fixed.compile(false);
      await fixed.type("\n");
      await fixed.compile();
      await edit(fixed); // a second working edit: the same outcome within the window, nothing sent
      expect(sentBy(fixed.steps)).toEqual([
        "open: example_open laneway-house",
        "type",
        "compile: compile error",
        "type",
        "compile: edit_ok example: compile ok",
        "type",
        "compile",
      ]);

      const undone = await load("c", lanewayHouse, null);
      await undone.type("x");
      await undone.compile(false);
      await undone.undo(); // back to the plan as opened: it compiles, and nothing was edited
      await undone.compile();
      expect(sentBy(undone.steps)).toEqual([
        "open: example_open laneway-house",
        "type",
        "compile: compile error",
        "undo",
        "compile: compile ok",
      ]);
    });

    it("a browser that asks not to be counted leaves no point at any step", async () => {
      for (const nav of [{ globalPrivacyControl: true }, { doNotTrack: "1" }]) {
        const l = await load("a", LINKED, LINKED, nav);
        await l.set(lanewayHouse);
        await edit(l);
        expect(pointsOf(l.steps), JSON.stringify(nav)).toEqual([]);
        expect(loadRatio(pointsOf(l.steps), "share")).toBe("missing"); // not a load that failed
      }
    });

    it("each source's ratio is over its own opens; blank, and any source with no opens, is missing", async () => {
      const loads: Step[] = [];
      // Three example loads, one of them edited; two shared, both edited; four drafts, all edited.
      for (const [doc, link, edited] of [
        [lanewayHouse, null, true],
        [lanewayHouse, null, false],
        [FIRST_ROOM, null, false],
        [LINKED, LINKED, true],
        [LINKED, LINKED, true],
        ...Array.from({ length: 4 }, () => [DRAFT, null, true] as const),
      ] as const) {
        const l = await load(String(loads.length), doc, link);
        if (edited) await edit(l);
        loads.push(...l.steps);
      }
      const points = pointsOf(loads);
      expect(loadRatio(points, "example")).toBe(1 / 3);
      expect(loadRatio(points, "share")).toBe(1);
      expect(loadRatio(points, "blank")).toBe("missing");
      // Opened and never edited is a measured 0; never opened is a gap.
      const opened = pointsOf((await load("z", lanewayHouse, null)).steps);
      expect(loadRatio(opened, "example")).toBe(0);
      expect(loadRatio(opened, "share")).toBe("missing");
      expect(loadRatio([], "example")).toBe("missing");
    });

    it("two loads are no return visit: one person twice and two people once leave the same points", async () => {
      const visit = async (who: string) => {
        const l = await load(who, LINKED, LINKED);
        await edit(l);
        return l.steps;
      };
      const onePerson = [...(await visit("ann-1")), ...(await visit("ann-2"))];
      const twoPeople = [...(await visit("ann-1")), ...(await visit("bob-1"))];
      expect(pointsOf(onePerson)).toEqual(pointsOf(twoPeople));
      expect(pointsOf(onePerson).filter((p) => p.blobs[0] === "edit_ok")).toHaveLength(2); // the "return"
      // The step at fault is the second load's opening, whoever it was.
      expect(misread("return", onePerson)?.step).toBe(3);
      expect(onePerson[3]).toMatchObject({ load: "ann-2", did: "open" });
      expect(misread("return", twoPeople)?.step).toBe(3);
      expect(misread("return", onePerson.slice(0, 3))).toBeNull(); // one load: nothing was joined
    });

    it("an open and a later edit are no funnel once the plan was changed in between", async () => {
      // A link opened, an example picked, the example edited: one source's ratio passes 1, the other's is 0.
      const stays = await load("a", lanewayHouse, null);
      await edit(stays);
      const switches = await load("b", LINKED, LINKED);
      await switches.set(lanewayHouse);
      await edit(switches);
      const both = pointsOf([...stays.steps, ...switches.steps]);
      expect(loadRatio(both, "example")).toBe(2);
      expect(loadRatio(both, "share")).toBe(0);
      expect(misread("funnel", switches.steps)?.step).toBe(1);
      expect(switches.steps[1]).toEqual({ load: "b", did: "set", points: [] }); // the counts never see it
      expect(misread("funnel", stays.steps)).toBeNull();
      // From one example to another even the words agree: the same points as staying with the first.
      const another = await load("c", lanewayHouse, null);
      await another.set(FIRST_ROOM);
      await edit(another);
      expect(pointsOf(another.steps)).toEqual(pointsOf(stays.steps));
      expect(misread("funnel", another.steps)?.step).toBe(1);
      // One load's open with another load's edit is no funnel either.
      const looked = await load("d", lanewayHouse, null);
      const drafted = await load("e", DRAFT, null);
      await edit(drafted);
      expect(misread("funnel", [...looked.steps, ...drafted.steps])?.step).toBe(1);
    });

    it("a followed link is no delivery: the landing is the same whether a plan was edited or the page left", async () => {
      const l = await load("a", lanewayHouse, null);
      await edit(l);
      const worked = [landing("a"), ...l.steps];
      const left: Step[] = [landing("a"), { load: "a", did: "leave", points: [] }];
      const landings = (steps: readonly Step[]) => pointsOf(steps).filter((p) => p.dataset === "LANDINGS");
      expect(landings(worked)).toEqual([{ dataset: "LANDINGS", blobs: ["readme", "human", DAY] }]);
      expect(landings(left)).toEqual(landings(worked));
      expect(misread("delivery", worked)?.step).toBe(0);
      expect(misread("delivery", left)?.step).toBe(0);
      expect(misread("delivery", l.steps)).toBeNull(); // no landing is being read
    });

    it("the published table reads every event the page may send, and says No to exactly those three", () => {
      const doc = readFileSync("docs/hosting-and-domains.md", "utf8").replace(/\r\n?/g, "\n");
      const from = doc.indexOf("| Question | Counts read |");
      expect(from).toBeGreaterThan(0);
      const rows = doc
        .slice(from, doc.indexOf("\n\n", from))
        .split("\n")
        .slice(2)
        .map((line) =>
          line
            .split("|")
            .slice(1, -1)
            .map((cell) => cell.trim()),
        );
      for (const row of rows) expect(row, row[0]).toHaveLength(4);
      const no = rows.filter((row) => row[2] === "No");
      expect(no.map((row) => row[0])).toEqual(Object.values(UNANSWERABLE));
      expect(no.map((row) => row[1])).toEqual(["none", "none", "none"]);
      const read = new Set(rows.flatMap((row) => row[1]!.split("`").filter((_, i) => i % 2 === 1)));
      expect([...read].sort()).toEqual([...EVENT_NAMES, "landing"].sort());
    });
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
      "share-write.ts",
      "first-edits.ts",
    ])
      expect(readFileSync(join(SRC, f), "utf8"), f).not.toContain("sendBeacon(");
  });
});
