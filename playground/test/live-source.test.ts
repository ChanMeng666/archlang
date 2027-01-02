import { describe, expect, it } from "vitest";
import { type LiveTarget, type LiveWindow, listenForLiveSource, READY, SOURCE } from "../src/live-source.js";

/** A framed window: its parent records what it is sent, `send` delivers a message to the playground. */
function framed() {
  const posted: unknown[] = [];
  const parent = { postMessage: (message: unknown) => void posted.push(message) };
  let listener: ((e: MessageEvent) => void) | undefined;
  const win: LiveWindow = {
    parent,
    addEventListener: (_type, fn) => {
      listener = fn;
    },
  };
  const send = (data: unknown, { from = parent as unknown, origin = "http://localhost:8000" } = {}) =>
    listener?.({ data, source: from, origin } as MessageEvent);
  return { win, posted, send, listening: () => listener !== undefined };
}

/** A playground that records what it is asked to do with a plan. */
function playground(up = true) {
  const calls: string[] = [];
  let text = "built-in sample";
  let ready = up;
  const target: LiveTarget = {
    ready: async () => ready,
    current: () => text,
    open: (source) => {
      calls.push(`open ${source}`);
      text = source;
    },
    edit: (source) => {
      calls.push(`edit ${source}`);
      text = source;
    },
  };
  const setReady = (on: boolean) => {
    ready = on;
  };
  return { target, calls, setReady };
}

/** Let the queued plans apply. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("listenForLiveSource (a local page that frames the playground sends it the plan)", () => {
  it("tells the parent page it listens, and does nothing when not framed", () => {
    const f = framed();
    listenForLiveSource(f.win, playground().target);
    expect(f.posted).toEqual([{ type: READY }]);

    let added = false;
    const alone = {
      postMessage: () => {},
      addEventListener: () => {
        added = true;
      },
    };
    (alone as { parent?: unknown }).parent = alone;
    listenForLiveSource(alone as unknown as LiveWindow, playground().target);
    expect(added).toBe(false);
  });

  it("ignores another window, a host that is not local and a message that carries no text", async () => {
    const f = framed();
    const p = playground();
    listenForLiveSource(f.win, p.target);
    f.send({ type: SOURCE, source: "a" }, { from: {} });
    f.send({ type: SOURCE, source: "b" }, { origin: "https://example.org" });
    f.send({ type: SOURCE, source: "c" }, { origin: "not a url" });
    f.send({ type: SOURCE, source: 42 });
    f.send({ type: "other", source: "d" });
    f.send(null);
    await settle();
    expect(p.calls).toEqual([]);
  });

  it("hears the loopback hosts", async () => {
    for (const origin of ["http://localhost:8000", "http://127.0.0.1:8000", "http://[::1]:8000"]) {
      const f = framed();
      const p = playground();
      listenForLiveSource(f.win, p.target);
      f.send({ type: SOURCE, source: "plan" }, { origin });
      await settle();
      expect(p.calls, origin).toEqual(["open plan"]);
    }
  });

  it("opens the first plan fitted, takes a later one as an edit, and the same text again not at all", async () => {
    const f = framed();
    const p = playground();
    listenForLiveSource(f.win, p.target);
    f.send({ type: SOURCE, source: "one" });
    f.send({ type: SOURCE, source: "two" });
    f.send({ type: SOURCE, source: "two" });
    await settle();
    expect(p.calls).toEqual(["open one", "edit two"]);
  });

  it("reads Windows line ends as the editor does, so an unchanged file is no edit", async () => {
    const f = framed();
    const p = playground();
    listenForLiveSource(f.win, p.target);
    f.send({ type: SOURCE, source: "a\r\nb\rc" });
    f.send({ type: SOURCE, source: "a\r\nb\rc" });
    await settle();
    expect(p.calls).toEqual(["open a\nb\nc"]);
  });

  it("applies nothing while the compiler is not loaded, and opens the next plan once it is", async () => {
    const f = framed();
    const p = playground(false);
    listenForLiveSource(f.win, p.target);
    f.send({ type: SOURCE, source: "one" });
    await settle();
    expect(p.calls).toEqual([]);
    p.setReady(true);
    f.send({ type: SOURCE, source: "two" });
    await settle();
    expect(p.calls).toEqual(["open two"]);
  });
});
