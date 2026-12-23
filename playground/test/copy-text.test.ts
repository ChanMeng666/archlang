import { describe, expect, it } from "vitest";
import { copyText, TextNotReady } from "../src/copy-text.js";

/** A clipboard that records each call the moment it is made, and resolves a write with its text. */
function harness(over: { refuse?: boolean; hang?: boolean } = {}) {
  const calls: string[] = [];
  const written: string[] = [];
  const settle = async (text: () => Promise<string> | string) => {
    if (over.hang) return new Promise<void>(() => {});
    if (over.refuse) throw new DOMException("denied", "NotAllowedError");
    written.push(await text());
  };
  class Item {
    constructor(readonly data: Record<string, Promise<Blob>>) {}
  }
  const clipboard = {
    writeText: (t: string) => {
      calls.push("writeText");
      return settle(() => t);
    },
    write: (items: unknown[]) => {
      calls.push("write");
      return settle(async () => (await (items[0] as Item).data["text/plain"]!).text());
    },
  };
  return { calls, written, clipboard, Item: Item as never };
}

/** A promise settled by hand. */
function later() {
  let resolve!: (t: string) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<string>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe("copyText (Copy for LLM, card RM9.447)", () => {
  it("writes a text that is here with writeText, in the calling task", async () => {
    const h = harness();
    const done = copyText("plan", h.clipboard, h.Item);
    expect(h.calls).toEqual(["writeText"]);
    await done;
    expect(h.written).toEqual(["plan"]);
  });

  it("starts the write in the calling task while the text is still to come", async () => {
    const h = harness();
    const text = later();
    const done = copyText(text.promise, h.clipboard, h.Item);
    // The press is fresh only here: a write after the wait is what Safari refuses.
    expect(h.calls).toEqual(["write"]);
    expect(h.written).toEqual([]);
    text.resolve("plan");
    await done;
    expect(h.written).toEqual(["plan"]);
    expect(h.calls).toEqual(["write"]);
  });

  it("says the text did not come, even when the browser never settles its own write", async () => {
    for (const hang of [false, true]) {
      const h = harness({ hang });
      const text = later();
      const done = copyText(text.promise, h.clipboard, h.Item);
      const cause = new TypeError("Failed to fetch dynamically imported module");
      text.reject(cause);
      const err = await done.then(
        () => undefined,
        (e: unknown) => e,
      );
      expect(err).toBeInstanceOf(TextNotReady);
      expect((err as TextNotReady).cause).toBe(cause);
      expect(h.written).toEqual([]);
    }
  });

  it("passes on a refused write, which is no missing text", async () => {
    for (const text of ["plan", Promise.resolve("plan")]) {
      const h = harness({ refuse: true });
      const err = await copyText(text, h.clipboard, h.Item).then(
        () => undefined,
        (e: unknown) => e,
      );
      expect((err as DOMException).name).toBe("NotAllowedError");
      expect(err).not.toBeInstanceOf(TextNotReady);
    }
  });

  it("writes after the wait where an item cannot hold a promise, or there are no items", async () => {
    class Old {
      constructor() {
        throw new TypeError("not a Blob");
      }
    }
    for (const Item of [Old as never, null as never]) {
      const h = harness();
      await copyText(Promise.resolve("plan"), h.clipboard, Item);
      expect(h.calls).toEqual(["writeText"]);
      expect(h.written).toEqual(["plan"]);
    }
  });
});
