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
// A drawing with no `paper`: sized by its viewBox alone (the viewer gives the element that size).
const SHEET = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 420 297"><text x="10" y="20">Kitchen</text></svg>`;

interface Rig {
  win: DOMWindow;
  stage: HTMLElement;
  canvas: HTMLElement;
  svg: (text?: string) => SVGSVGElement;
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

function rig(size: [number, number], observer = true, onText?: (on: boolean) => void): Rig {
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
  const view = createView({ stage, canvas, onText });
  return {
    win,
    stage,
    canvas,
    view,
    svg: (text = SHEET) => svgElement(text, { parser: new win.DOMParser(), doc: win.document })!,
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

/**
 * A `paper A3` drawing as the compiler writes it: millimetre `width`/`height`, a viewBox for the whole
 * page, and the plan on AIA layers beside the sheet's own furniture on `A-ANNO`.
 */
const PAPER = `<svg xmlns="http://www.w3.org/2000/svg" width="420mm" height="297mm" viewBox="-13500 -6910 42000 29700">
<rect x="-13500" y="-6910" width="42000" height="29700" fill="#ffffff"/>
<g id="A-WALL"><path d="M 0 0 L 15000 0"/></g>
<g id="A-ANNO-TEXT"><text x="1000" y="500">Dining</text></g>
<g id="A-ANNO"><text x="-13000" y="-6000">TITLE BLOCK</text></g></svg>`;
const NO_PAPER = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 420 297"><g id="A-WALL"><path d="M 0 0 L 100 0"/></g></svg>`;
/** The boxes a browser's getBBox would give the layers: the plan, its labels, and a sheet-wide furniture layer. */
const BOXES: Record<string, { x: number; y: number; width: number; height: number }> = {
  "A-WALL": { x: 0, y: 0, width: 15000, height: 10000 },
  "A-ANNO-TEXT": { x: 1000, y: 500, width: 2000, height: 300 },
  "A-ANNO": { x: -13500, y: -6910, width: 42000, height: 29700 },
};
const measuring = (r: Rig, how: "boxes" | "throws" = "boxes") =>
  Object.defineProperty(r.win.Element.prototype, "getBBox", {
    configurable: true,
    value(this: Element) {
      if (how === "throws") throw new Error("not rendered");
      return BOXES[this.id] ?? { x: 0, y: 0, width: 0, height: 0 };
    },
  });
const MM = 96 / 25.4;
const nums = (t: string) => (t.match(/-?\d+(?:\.\d+)?(?:e[+-]?\d+)?/gi) ?? []).map(Number);

describe("viewer framing of a paper sheet", () => {
  // The page in the element's CSS pixels, and the plan (0,0)-(15000,10000) inside it.
  const pageW = 420 * MM;
  const pageH = 297 * MM;
  const plan = {
    x: (13500 / 42000) * pageW,
    y: (6910 / 29700) * pageH,
    w: (15000 / 42000) * pageW,
    h: (10000 / 29700) * pageH,
  };

  it("frames the plan, not the A3 sheet around it, and ignores the sheet's own furniture", () => {
    const r = rig([760, 420]);
    measuring(r);
    r.view.show(r.svg(PAPER));
    const [tx, ty, scale] = nums(r.transform()) as [number, number, number];
    expect(scale).toBeCloseTo(Math.min(760 / plan.w, 420 / plan.h) * 0.95, 9);
    // The whole sheet would have fitted at about a third of that.
    expect(scale).toBeGreaterThan(2.5 * Math.min(760 / pageW, 420 / pageH));
    // The plan sits in the middle of the card.
    expect(tx + (plan.x + plan.w / 2) * scale).toBeCloseTo(380, 6);
    expect(ty + (plan.y + plan.h / 2) * scale).toBeCloseTo(210, 6);
  });

  it("auto framing equals the Fit button on a sheet, and follows the card when it shrinks", () => {
    const r = rig([760, 420]);
    measuring(r);
    r.view.show(r.svg(PAPER));
    const auto = r.transform();
    click(r, "fit");
    expect(r.transform()).toBe(auto);
    r.resize(420, 420);
    const shrunk = r.transform();
    expect(shrunk).not.toBe(auto);
    click(r, "fit");
    expect(r.transform()).toBe(shrunk);
    expect(nums(shrunk)[2]).toBeCloseTo(Math.min(420 / plan.w, 420 / plan.h) * 0.95, 9);
  });

  it("frames a drawing with no paper whole, as before, even where layers can be measured", () => {
    const r = rig([760, 420]);
    measuring(r);
    r.view.show(r.svg(NO_PAPER));
    expect(r.transform()).toBe(fitted(760, 420));
  });

  it("frames the sheet whole, in pixels, where a layer cannot be measured (no getBBox, or it throws)", () => {
    for (const how of ["none", "throws"] as const) {
      const r = rig([760, 420]);
      if (how === "throws") measuring(r, "throws");
      r.view.show(r.svg(PAPER));
      // 420mm is 1587 px, not 420: a length's unit is read, not dropped.
      const [tx, ty, scale] = nums(r.transform()) as [number, number, number];
      expect(scale).toBeCloseTo(Math.min(760 / pageW, 420 / pageH) * 0.95, 9);
      expect(tx).toBeCloseTo((760 - pageW * scale) / 2, 6);
      expect(ty).toBeCloseTo((420 - pageH * scale) / 2, 6);
    }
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

  it("clears a selection when Fit is pressed or Text is turned off", () => {
    const r = rig([760, 420]);
    r.view.show(r.svg());
    click(r, "text");
    select(r);
    click(r, "fit");
    expect(r.win.getSelection()!.rangeCount).toBe(0);
    select(r);
    expect(r.win.getSelection()!.rangeCount).toBe(1);
    click(r, "text");
    expect(r.win.getSelection()!.rangeCount).toBe(0);
  });

  it("tells the page when text mode turns on and off", () => {
    const seen: boolean[] = [];
    const r = rig([760, 420], true, (on) => seen.push(on));
    r.view.show(r.svg());
    expect(r.view.text).toBe(false);
    click(r, "text");
    expect(r.view.text).toBe(true);
    click(r, "text");
    expect(seen).toEqual([true, false]);
    expect(r.view.text).toBe(false);
  });

  it("is declared in the stylesheet: the stage selects nothing, and Text mode selects", () => {
    const css = between(PAGE, "<style>", "</style>");
    const rule = (sel: string) => between(css, `${sel} {`, "}");
    expect(rule("#stage")).toMatch(/(?<!-)user-select:\s*none/);
    expect(rule("#stage")).toMatch(/-webkit-user-select:\s*none/);
    expect(rule('#stage[data-text="on"]')).toMatch(/(?<!-)user-select:\s*text/);
    // The pressed Text button reads as pressed.
    expect(rule('.tools button[aria-pressed="true"]')).toMatch(/background:/);
  });
});
