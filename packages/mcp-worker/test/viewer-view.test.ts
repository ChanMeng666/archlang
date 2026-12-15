/**
 * The MCP App viewer's framing and selection (`src/viewer/view.ts`, `viewer.html`).
 *
 * jsdom has no layout, so the stage's size is a value the test sets and a ResizeObserver stub plays
 * the browser's part: it calls back when the size changes, and nothing here waits on a clock.
 * What jsdom cannot show (a real engine honouring `user-select`) is held by the stylesheet check.
 */
import { readFileSync } from "node:fs";
import { JSDOM } from "jsdom";
import { afterEach, describe, expect, it } from "vitest";
import { svgElement } from "../src/viewer/svg-element.js";
import { createView } from "../src/viewer/view.js";

const PAGE = readFileSync(new URL("../src/viewer/viewer.html", import.meta.url), "utf8");
const between = (s: string, from: string, to: string) => {
  const a = s.indexOf(from) + from.length;
  return s.slice(a, s.indexOf(to, a));
};
const BODY = between(PAGE, "<body>", "<script");
// A4 landscape in millimetres: the compiler sizes a drawing by its viewBox alone.
const SHEET = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 420 297"><text x="10" y="20">Kitchen</text></svg>`;

interface Rig {
  win: DOMWindow;
  stage: HTMLElement;
  canvas: HTMLElement;
  svg: () => SVGSVGElement;
  view: ReturnType<typeof createView>;
  /** The card's size changes; the observer reports it, as a browser does after layout. */
  resize: (w: number, h: number) => void;
  transform: () => string;
}
type DOMWindow = JSDOM["window"];

const doms: JSDOM[] = [];
afterEach(() => {
  for (const d of doms.splice(0)) d.window.close();
});

function rig(size: [number, number], observer = true): Rig {
  const dom = new JSDOM(`<!doctype html><body>${BODY}</body>`);
  doms.push(dom);
  const win = dom.window;
  const callbacks: Array<() => void> = [];
  if (observer) {
    (win as unknown as { ResizeObserver: unknown }).ResizeObserver = class {
      constructor(cb: () => void) {
        callbacks.push(cb);
      }
      observe() {}
      disconnect() {}
    };
  }
  const stage = win.document.getElementById("stage")!;
  const canvas = win.document.getElementById("canvas")!;
  const dims = { w: size[0], h: size[1] };
  Object.defineProperty(stage, "clientWidth", { get: () => dims.w });
  Object.defineProperty(stage, "clientHeight", { get: () => dims.h });
  const view = createView({ stage, canvas });
  return {
    win,
    stage,
    canvas,
    view,
    svg: () => svgElement(SHEET, { parser: new win.DOMParser(), doc: win.document })!,
    resize(w, h) {
      dims.w = w;
      dims.h = h;
      for (const cb of callbacks) cb();
    },
    transform: () => canvas.style.transform,
  };
}

const pointer = (r: Rig, type: string, x: number, y: number, target: Element = r.stage) => {
  const e = new r.win.MouseEvent(type, { clientX: x, clientY: y, bubbles: true, cancelable: true });
  Object.defineProperty(e, "pointerId", { value: 1 });
  target.dispatchEvent(e);
  return e;
};
const drag = (r: Rig, dx: number, dy: number) => {
  pointer(r, "pointerdown", 100, 100);
  pointer(r, "pointermove", 100 + dx, 100 + dy);
  pointer(r, "pointerup", 100 + dx, 100 + dy);
};
const click = (r: Rig, id: string) =>
  r.win.document.getElementById(id)!.dispatchEvent(new r.win.MouseEvent("click", { bubbles: true }));

/** What Fit gives for a stage: the drawing at 95% of the tighter axis, centred. */
const fitted = (w: number, h: number) => {
  const scale = Math.min(w / 420, h / 297) * 0.95;
  return `translate(${(w - 420 * scale) / 2}px, ${(h - 297 * scale) / 2}px) scale(${scale})`;
};

describe("viewer framing", () => {
  it("frames the plan on the first connect, as the Fit button does", () => {
    const r = rig([760, 420]);
    r.view.show(r.svg());
    const auto = r.transform();
    expect(auto).toBe(fitted(760, 420));
    click(r, "fit");
    expect(r.transform()).toBe(auto);
    expect(r.view.auto).toBe(true);
  });

  it("frames a result that arrives before the card has a size, once the size is known", () => {
    const r = rig([0, 0]);
    r.view.show(r.svg());
    // Nothing was framed against an empty stage (it would have clamped to the scale floor).
    expect(r.transform()).toBe("");
    expect(r.view.state.scale).toBe(1);
    r.resize(760, 420);
    expect(r.transform()).toBe(fitted(760, 420));
  });

  it("reframes when the card shrinks from 760 to 420 px", () => {
    const r = rig([760, 420]);
    r.view.show(r.svg());
    r.resize(420, 420);
    expect(r.transform()).toBe(fitted(420, 420));
    click(r, "fit");
    expect(r.transform()).toBe(fitted(420, 420));
  });

  it("frames again on a reconnect: a later result in a stage that was resized or panned", () => {
    const r = rig([760, 420]);
    r.view.show(r.svg());
    drag(r, 40, 25);
    expect(r.view.auto).toBe(false);
    r.resize(420, 420);
    // The host delivers the result again after reconnecting.
    r.view.show(r.svg());
    expect(r.view.auto).toBe(true);
    expect(r.transform()).toBe(fitted(420, 420));
  });

  it("frames a reconnect whose card was hidden: no size yet, then the observer's first size", () => {
    const r = rig([760, 420]);
    r.view.show(r.svg());
    r.resize(0, 0);
    r.view.show(r.svg());
    r.resize(420, 420);
    expect(r.transform()).toBe(fitted(420, 420));
  });

  it("keeps the user's pan across a resize, until Fit restores auto", () => {
    const r = rig([760, 420]);
    r.view.show(r.svg());
    drag(r, 40, 25);
    const panned = r.transform();
    expect(panned).not.toBe(fitted(760, 420));
    r.resize(420, 420);
    expect(r.transform()).toBe(panned);
    click(r, "fit");
    expect(r.view.auto).toBe(true);
    expect(r.transform()).toBe(fitted(420, 420));
    r.resize(760, 420);
    expect(r.transform()).toBe(fitted(760, 420));
  });

  it("keeps the user's zoom (wheel, button, key) until Fit", () => {
    for (const zoom of [
      (r: Rig) =>
        r.stage.dispatchEvent(new r.win.WheelEvent("wheel", { deltaY: -200, bubbles: true, cancelable: true })),
      (r: Rig) => click(r, "zoom-in"),
      (r: Rig) => r.stage.dispatchEvent(new r.win.KeyboardEvent("keydown", { key: "+", bubbles: true })),
    ]) {
      const r = rig([760, 420]);
      r.view.show(r.svg());
      zoom(r);
      const zoomed = r.transform();
      expect(zoomed).not.toBe(fitted(760, 420));
      expect(r.view.auto).toBe(false);
      r.resize(420, 420);
      expect(r.transform()).toBe(zoomed);
      r.stage.dispatchEvent(new r.win.KeyboardEvent("keydown", { key: "0", bubbles: true }));
      expect(r.transform()).toBe(fitted(420, 420));
    }
  });

  it("a click without movement leaves the framing automatic", () => {
    const r = rig([760, 420]);
    r.view.show(r.svg());
    drag(r, 0, 0);
    expect(r.view.auto).toBe(true);
  });

  it("still frames a result in a host with no ResizeObserver, when the size is already known", () => {
    const r = rig([760, 420], false);
    r.view.show(r.svg());
    expect(r.transform()).toBe(fitted(760, 420));
  });
});

describe("viewer selection", () => {
  const label = (r: Rig) => r.canvas.querySelector("text")!;
  const select = (r: Rig) => r.win.getSelection()!.selectAllChildren(label(r));

  it("leaves nothing selected after a drag, and clears a selection left from before", () => {
    const r = rig([760, 420]);
    r.view.show(r.svg());
    select(r);
    expect(r.win.getSelection()!.rangeCount).toBe(1);
    pointer(r, "pointerdown", 100, 100, label(r));
    expect(r.win.getSelection()!.rangeCount).toBe(0);
    pointer(r, "pointermove", 160, 130);
    pointer(r, "pointerup", 160, 130);
    expect(r.win.getSelection()!.toString()).toBe("");
    expect(r.win.getSelection()!.rangeCount).toBe(0);
  });

  it("refuses selectstart on the stage, so an engine that ignores user-select still cannot select", () => {
    const r = rig([760, 420]);
    r.view.show(r.svg());
    const e = new r.win.Event("selectstart", { bubbles: true, cancelable: true });
    label(r).dispatchEvent(e);
    expect(e.defaultPrevented).toBe(true);
  });

  it("drops a selection when a new result replaces the drawing", () => {
    const r = rig([760, 420]);
    r.view.show(r.svg());
    select(r);
    r.view.show(r.svg());
    expect(r.win.getSelection()!.rangeCount).toBe(0);
  });

  it("offers the Text button as the explicit way to copy a label: selectable, no pan", () => {
    const r = rig([760, 420]);
    r.view.show(r.svg());
    click(r, "text");
    expect(r.win.document.getElementById("text")!.getAttribute("aria-pressed")).toBe("true");
    expect(r.stage.dataset.text).toBe("on");
    const e = new r.win.Event("selectstart", { bubbles: true, cancelable: true });
    label(r).dispatchEvent(e);
    expect(e.defaultPrevented).toBe(false);
    select(r);
    drag(r, 40, 25);
    expect(r.view.auto).toBe(true);
    expect(r.win.getSelection()!.rangeCount).toBe(1);
    click(r, "text");
    expect(r.stage.dataset.text).toBe("off");
    drag(r, 40, 25);
    expect(r.view.auto).toBe(false);
  });

  it("is declared in the stylesheet: the stage selects nothing, and Text mode selects", () => {
    const css = between(PAGE, "<style>", "</style>");
    const rule = (sel: string) => between(css, `${sel} {`, "}");
    expect(rule("#stage")).toMatch(/(?<!-)user-select:\s*none/);
    expect(rule("#stage")).toMatch(/-webkit-user-select:\s*none/);
    expect(rule('#stage[data-text="on"]')).toMatch(/(?<!-)user-select:\s*text/);
  });
});
