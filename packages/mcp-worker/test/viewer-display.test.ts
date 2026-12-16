/**
 * Full screen in the viewer (card EMB.7: `src/viewer/display.ts`, wired by `page.ts`).
 *
 * The host is a stub that grants, refuses or rejects `ui/request-display-mode`; jsdom has no layout,
 * so the stage's size is a value the test sets and a ResizeObserver stub reports. Every wait is a
 * bounded event-loop turn (`setImmediate`), never a clock, and every window is closed after its page.
 */
import { readFileSync } from "node:fs";
import { JSDOM } from "jsdom";
import { afterEach, describe, expect, it } from "vitest";
import { mountViewer, type Page } from "../src/viewer/page.js";

const PAGE = readFileSync(new URL("../src/viewer/viewer.html", import.meta.url), "utf8");
const BODY = PAGE.slice(PAGE.indexOf("<body>") + 6, PAGE.indexOf("<script"));
const SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 200"><text x="10" y="20">Kitchen</text></svg>`;
const RESULT = { content: [{ type: "text", text: JSON.stringify({ ok: true, format: "svg", output: SVG }) }] };
const turn = () => new Promise<void>((r) => setImmediate(r));

const doms: JSDOM[] = [];
afterEach(() => {
  for (const d of doms.splice(0)) d.window.close();
});

type Answer = "grant" | "refuse" | "reject";
interface Opts {
  host?: boolean;
  topLevel?: boolean;
  /** The browser's own Fullscreen API exists (a top-level page). */
  native?: boolean;
  answer?: Answer;
}

async function rig(o: Opts = {}) {
  const dom = new JSDOM(`<!doctype html><body>${BODY}</body>`);
  doms.push(dom);
  const win = dom.window;
  const doc = win.document;
  const observers: Array<() => void> = [];
  (win as unknown as { ResizeObserver: unknown }).ResizeObserver = class {
    constructor(cb: () => void) {
      observers.push(cb);
    }
    observe() {}
    disconnect() {}
  };
  const stage = doc.getElementById("stage")!;
  const size = { w: 800, h: 400 };
  Object.defineProperty(stage, "clientWidth", { get: () => size.w });
  Object.defineProperty(stage, "clientHeight", { get: () => size.h });
  // The browser's Fullscreen API, as far as the page uses it.
  let fsEl: Element | null = null;
  const natives: string[] = [];
  if (o.native) {
    Object.defineProperty(doc, "fullscreenEnabled", { value: true });
    Object.defineProperty(doc, "fullscreenElement", { get: () => fsEl });
    (stage as unknown as { requestFullscreen: () => Promise<void> }).requestFullscreen = async () => {
      natives.push("enter");
      fsEl = stage;
      doc.dispatchEvent(new win.Event("fullscreenchange"));
    };
    (doc as unknown as { exitFullscreen: () => Promise<void> }).exitFullscreen = async () => {
      natives.push("exit");
      fsEl = null;
      doc.dispatchEvent(new win.Event("fullscreenchange"));
    };
  }
  const asked: string[] = [];
  const page: Page = mountViewer(
    doc,
    {
      canCallTools: () => false,
      callServerTool: async () => ({}),
      ...(o.host
        ? {
            requestDisplayMode: async (p: { mode: string }) => {
              asked.push(p.mode);
              if (o.answer === "reject") throw new Error("denied");
              return { mode: o.answer === "refuse" ? "inline" : p.mode };
            },
          }
        : {}),
    },
    { topLevel: o.topLevel === true },
  );
  const el = (id: string) => doc.getElementById(id)!;
  const click = async (id: string) => {
    el(id).dispatchEvent(new win.MouseEvent("click", { bubbles: true }));
    await turn();
  };
  const resize = (w: number, h: number) => {
    size.w = w;
    size.h = h;
    for (const cb of observers) cb();
  };
  await page.result(RESULT);
  return {
    win,
    doc,
    page,
    el,
    click,
    resize,
    asked,
    natives,
    stage,
    leaveNative: () => {
      fsEl = null;
      doc.dispatchEvent(new win.Event("fullscreenchange"));
    },
  };
}
const full = (r: Awaited<ReturnType<typeof rig>>) => r.el("full");
const transform = (r: Awaited<ReturnType<typeof rig>>) => r.el("canvas").style.transform;

describe("no capability: no no-op control", () => {
  it("a framed page whose host lists no fullscreen shows no button", async () => {
    const r = await rig({ host: true });
    r.page.context({ displayMode: "inline", availableDisplayModes: ["inline"] });
    expect(full(r).hidden).toBe(true);
    expect(r.doc.documentElement.dataset.display).toBeUndefined();
  });
  it("a framed page never uses the Fullscreen API, even where the browser has one", async () => {
    const r = await rig({ host: false, topLevel: false, native: true });
    expect(full(r).hidden).toBe(true);
  });
  it("a top-level page without the Fullscreen API shows none", async () => {
    const r = await rig({ topLevel: true, native: false });
    expect(full(r).hidden).toBe(true);
  });
});

describe("host fullscreen", () => {
  it("asks for fullscreen when the host lists it, and trusts the mode granted", async () => {
    const r = await rig({ host: true });
    r.page.context({ displayMode: "inline", availableDisplayModes: ["inline", "fullscreen"] });
    expect(full(r).hidden).toBe(false);
    expect(full(r).textContent).toBe("Full screen");
    await r.click("full");
    expect(r.asked).toEqual(["fullscreen"]);
    expect(r.doc.documentElement.dataset.display).toBe("fullscreen");
    expect(full(r).textContent).toBe("Exit");
    expect(full(r).getAttribute("aria-label")).toBe("Exit full screen");
    await r.click("full");
    expect(r.asked).toEqual(["fullscreen", "inline"]);
    expect(r.doc.documentElement.dataset.display).toBeUndefined();
    expect(full(r).textContent).toBe("Full screen");
  });

  it("a refusal keeps the plan in the frame, says so, and leaves zoom and Fit working", async () => {
    const r = await rig({ host: true, answer: "refuse" });
    r.page.context({ displayMode: "inline", availableDisplayModes: ["inline", "fullscreen"] });
    await r.click("full");
    expect(r.doc.documentElement.dataset.display).toBeUndefined();
    expect(full(r).textContent).toBe("Full screen");
    expect(r.el("status").textContent).toContain("kept the plan where it was");
    const before = transform(r);
    await r.click("zoom-in");
    expect(transform(r)).not.toBe(before);
    await r.click("fit");
    expect(transform(r)).toBe(before);
  });

  it("a rejected request is a refusal, not a state change", async () => {
    const r = await rig({ host: true, answer: "reject" });
    r.page.context({ availableDisplayModes: ["inline", "fullscreen"] });
    await r.click("full");
    expect(r.doc.documentElement.dataset.display).toBeUndefined();
    expect(r.el("status").textContent).toContain("refused");
  });

  it("Esc asks the host to leave fullscreen, and only while the host granted it", async () => {
    const r = await rig({ host: true });
    r.page.context({ displayMode: "inline", availableDisplayModes: ["inline", "fullscreen"] });
    const esc = () => r.doc.dispatchEvent(new r.win.KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    esc();
    await turn();
    expect(r.asked).toEqual([]);
    await r.click("full");
    esc();
    await turn();
    expect(r.asked).toEqual(["fullscreen", "inline"]);
    expect(r.doc.documentElement.dataset.display).toBeUndefined();
  });

  it("the host can change the mode itself (a context change) and the button follows", async () => {
    const r = await rig({ host: true });
    r.page.context({ displayMode: "inline", availableDisplayModes: ["inline", "fullscreen"] });
    r.page.context({ displayMode: "fullscreen" });
    expect(full(r).textContent).toBe("Exit");
    r.page.context({ displayMode: "inline" });
    expect(full(r).textContent).toBe("Full screen");
  });

  it("returns focus to the button after the person's own request, never after a host-driven change", async () => {
    const r = await rig({ host: true });
    r.page.context({ availableDisplayModes: ["inline", "fullscreen"] });
    full(r).focus();
    await r.click("full");
    expect(r.doc.activeElement).toBe(full(r));
    r.doc.getElementById("stage")!.focus();
    r.page.context({ displayMode: "inline" });
    expect(r.doc.activeElement).toBe(r.stage);
    // Focus the person put elsewhere is not taken back.
    r.el("copy").focus();
    await r.click("full");
    expect(r.doc.activeElement).toBe(r.el("copy"));
  });
});

describe("the view across a mode change", () => {
  it("AUTO refits the available size; the same plan stays", async () => {
    const r = await rig({ host: true });
    r.page.context({ availableDisplayModes: ["inline", "fullscreen"] });
    const inline = transform(r);
    await r.click("full");
    r.resize(1600, 900); // the host's fullscreen frame
    const big = transform(r);
    expect(big).not.toBe(inline);
    r.resize(320, 700); // narrow column, rotated
    expect(transform(r)).not.toBe(big);
    r.resize(800, 400); // back
    expect(transform(r)).toBe(inline);
    expect(r.el("canvas").textContent).toContain("Kitchen");
  });

  it("MANUAL keeps its pan and zoom through enter, resize, rotation and return", async () => {
    const r = await rig({ host: true });
    r.page.context({ availableDisplayModes: ["inline", "fullscreen"] });
    await r.click("zoom-in");
    const manual = transform(r);
    await r.click("full");
    r.resize(1600, 900);
    r.resize(320, 700);
    r.page.context({ displayMode: "inline" });
    r.resize(800, 400);
    expect(transform(r)).toBe(manual);
    expect(transform(r)).not.toContain("translate(0px, 0px) scale(1)");
    await r.click("fit"); // Fit is AUTO again
    r.resize(1000, 500);
    expect(transform(r)).not.toBe(manual);
  });

  it("a status message does not move focus", async () => {
    const r = await rig({ host: true });
    r.el("stage").focus();
    r.page.context({ availableDisplayModes: ["inline", "fullscreen"] });
    r.page.partialInput();
    expect(r.doc.activeElement).toBe(r.stage);
  });
});

describe("a top-level page", () => {
  it("uses the Fullscreen API by capability, and Esc (the browser leaving) restores focus", async () => {
    const r = await rig({ topLevel: true, native: true });
    expect(full(r).hidden).toBe(false);
    full(r).focus();
    await r.click("full");
    expect(r.natives).toEqual(["enter"]);
    expect(full(r).textContent).toBe("Exit");
    r.doc.body.focus();
    r.leaveNative(); // Esc: the browser leaves without asking the page
    expect(full(r).textContent).toBe("Full screen");
    expect(r.doc.activeElement).toBe(full(r));
    await r.click("full");
    await r.click("full");
    expect(r.natives).toEqual(["enter", "enter", "exit"]);
  });

  it("a refused requestFullscreen says so and changes nothing", async () => {
    const r = await rig({ topLevel: true, native: true });
    (r.stage as unknown as { requestFullscreen: () => Promise<void> }).requestFullscreen = async () => {
      throw new Error("NotAllowed");
    };
    await r.click("full");
    expect(full(r).textContent).toBe("Full screen");
    expect(r.el("status").textContent).toContain("refused");
  });
});
