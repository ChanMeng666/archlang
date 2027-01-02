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
import { compile } from "../../../src/index.js";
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

  it("updates the zoom limit after a pan without moving the view on resize", () => {
    // A 900 px card shrinks to 320 px, with 12 px padding and a 1 px border on each side.
    const r = rig([874, 420]);
    const svg = r.svg(compile('plan "W" { room id=r at (0,0) size 1200000x100000 }', { noCache: true }).svg);
    r.view.show(svg);
    const width = () => Number(svg.getAttribute("width")) * r.view.state.scale;
    expect(width()).toBeCloseTo(830.3, 6);
    drag(r, 10, 8);
    const panned = r.transform();
    r.resize(294, 420);
    expect(r.view.auto).toBe(false);
    expect(r.transform()).toBe(panned);
    for (let i = 0; i < 8; i++) click(r, "zoom-out");
    expect(width()).toBeCloseTo(223.44, 6); // One step below Fit in the narrower stage.

    // The view is now below the wider card's floor. Zoom out must never zoom in.
    const zoomed = r.transform();
    r.resize(874, 420);
    expect(r.transform()).toBe(zoomed);
    click(r, "zoom-out");
    expect(width()).toBeCloseTo(223.44, 6);
    click(r, "zoom-in");
    expect(width()).toBeCloseTo(279.3, 6);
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
 * A `paper A3` drawing as the compiler writes it (`aiaLayer()`, `src/scene.ts`; the structure of the
 * real output is held by the last describe of this file): millimetre `width`/`height`, a viewBox for
 * the whole page, and
 *  - the drawn layers as top-level `<g id>`: the walls, the room labels, the dimensions (which lie
 *    outside the walls);
 *  - `A-ANNO`, which holds the schedules and legend and also the plan's own marks: a section mark that
 *    crosses the plan, an opening tag inside it, and a room schedule off to the side of it;
 *  - the sheet's chrome (north arrow, title block) as top-level `<g>` with NO id, and a bare `<text>`.
 * jsdom has no layout, so every element's box is its \`data-box\` ("x,y,w,h", drawing units).
 */
const PAPER = `<svg xmlns="http://www.w3.org/2000/svg" width="420mm" height="297mm" viewBox="-13500 -6910 42000 29700">
<rect x="-13500" y="-6910" width="42000" height="29700" fill="#ffffff"/>
<g id="A-WALL" data-box="0,0,15000,10000"><path d="M 0 0 L 15000 0"/></g>
<g id="A-ANNO-TEXT" data-box="1000,500,2000,300"><text x="1000" y="500">Dining</text></g>
<g id="A-ANNO-DIMS" data-box="-800,-900,16600,12000"><line x1="-800" y1="-900" x2="15800" y2="-900"/></g>
<g id="A-ANNO">
<line data-box="4000,-2500,200,14500" x1="4000" y1="-2500" x2="4200" y2="12000"/>
<text data-box="6000,100,300,200" x="6000" y="200">D01</text>
<polygon data-box="-13000,12500,6150,4400" points="-13000,12500 -6850,12500 -6850,16900 -13000,16900"/>
<text data-box="-12900,12600,2000,300" x="-12900" y="12700">ROOM SCHEDULE</text>
</g>
<g data-box="20000,-6000,3000,3000"><text x="21000" y="-5000">N</text></g>
<g data-box="-13500,19000,42000,4000"><text x="-13000" y="20000">PROJECT</text></g>
<text data-box="-13500,22500,10000,300" x="-13500" y="22600">Sheet note</text>
</svg>`;
const NO_PAPER = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 420 297"><g id="A-WALL" data-box="0,0,100,10"><path d="M 0 0 L 100 0"/></g></svg>`;
type Box = { x: number; y: number; w: number; h: number };
const measuring = (r: Rig, how: "boxes" | "throws" = "boxes") =>
  Object.defineProperty(r.win.Element.prototype, "getBBox", {
    configurable: true,
    value(this: Element) {
      if (how === "throws") throw new Error("not rendered");
      const [x = 0, y = 0, width = 0, height = 0] = (this.getAttribute("data-box") ?? "").split(",").map(Number);
      return { x, y, width, height };
    },
  });
const MM = 96 / 25.4;
const nums = (t: string) => (t.match(/-?\d+(?:\.\d+)?(?:e[+-]?\d+)?/gi) ?? []).map(Number);

describe("viewer framing of a paper sheet", () => {
  // The page in the element's CSS pixels.
  const pageW = 420 * MM;
  const pageH = 297 * MM;
  /** A drawing-units box in the element's pixels. */
  const px = (b: Box): Box => ({
    x: ((b.x + 13500) / 42000) * pageW,
    y: ((b.y + 6910) / 29700) * pageH,
    w: (b.w / 42000) * pageW,
    h: (b.h / 29700) * pageH,
  });
  /** The frame Fit gives a stage `w` by `h` for a plan box: it fills the card and sits in its middle. */
  const expectFramed = (r: Rig, plan: Box, w = 760, h = 420) => {
    const p = px(plan);
    const [tx, ty, scale] = nums(r.transform()) as [number, number, number];
    expect(scale).toBeCloseTo(Math.min(w / p.w, h / p.h) * 0.95, 9);
    expect(tx + (p.x + p.w / 2) * scale).toBeCloseTo(w / 2, 6);
    expect(ty + (p.y + p.h / 2) * scale).toBeCloseTo(h / 2, 6);
    return scale;
  };
  // The layers (walls 0..15000 x 0..10000, dimensions -800..15800 x -900..11100), widened by the
  // section mark that crosses the plan to y -2500..12000. The schedule, the unnamed chrome groups
  // and the bare note measure far outside it and count for nothing.
  const PLAN = { x: -800, y: -2500, w: 16600, h: 14500 };

  it("frames the plan, not the A3 sheet around it", () => {
    const r = rig([760, 420]);
    measuring(r);
    r.view.show(r.svg(PAPER));
    const scale = expectFramed(r, PLAN);
    // The whole sheet would have fitted at about half of that.
    expect(scale).toBeGreaterThan(1.5 * Math.min(760 / pageW, 420 / pageH));
  });

  it("counts a layer outside the walls (the dimensions) and an A-ANNO mark that crosses the plan, not the schedule beside it", () => {
    const r = rig([760, 420]);
    measuring(r);
    // Without the section mark the plan ends at the dimensions' box, y -900..11100.
    r.view.show(r.svg(PAPER.replace(/<line data-box="4000[^>]*>/, "")));
    expectFramed(r, { x: -800, y: -900, w: 16600, h: 12000 });
    // Without the dimensions it is the walls and the mark (y -2500..12000).
    const r2 = rig([760, 420]);
    measuring(r2);
    r2.view.show(r2.svg(PAPER.replace(/<g id="A-ANNO-DIMS"[^>]*>/, '<g id="gone">')));
    expectFramed(r2, { x: 0, y: -2500, w: 15000, h: 14500 });
  });

  it("counts a layer by its id, whatever it is called: the site layers frame the lot, an id-less group never does", () => {
    const r = rig([760, 420]);
    measuring(r);
    const site = `<g id="C-PROP" data-box="-3000,-3000,21000,16000"><path d="M 0 0"/></g>`;
    const lot = `<g id="L-SITE" data-box="-4000,-1000,200,300"/>`;
    r.view.show(r.svg(PAPER.replace('<g id="A-WALL"', `${site}${lot}<g id="A-WALL"`)));
    expectFramed(r, { x: -4000, y: -3000, w: 22000, h: 16000 });
  });

  it("does not count an id-less group or bare text however far out, nor the whole-sheet box of A-ANNO", () => {
    const r = rig([760, 420]);
    measuring(r);
    const far = `<g data-box="-50000,-50000,100000,100000"><path d="M 0 0"/></g><text data-box="90000,90000,5,5">x</text>`;
    r.view.show(
      r.svg(
        PAPER.replace("</svg>", `${far}</svg>`).replace(
          '<g id="A-ANNO">',
          '<g id="A-ANNO" data-box="-13500,-6910,42000,29700">',
        ),
      ),
    );
    expectFramed(r, PLAN);
  });

  it("takes a further group of a layer for that layer: a schedule in A-ANNO-2 does not frame the whole sheet", () => {
    const further = PAPER.replace("<svg ", '<svg xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape" ')
      .replace('<g id="A-ANNO">', '<g id="A-ANNO" inkscape:groupmode="layer" inkscape:label="A-ANNO">')
      .replace(
        /<polygon data-box="-13000/,
        '</g>\n<g id="A-ANNO-2" data-box="-13000,12500,6150,4400" inkscape:groupmode="layer" inkscape:label="A-ANNO">$&',
      );
    const r = rig([760, 420]);
    measuring(r);
    r.view.show(r.svg(further));
    expect(r.stage.querySelector("#A-ANNO-2"), "the group reached the page").not.toBeNull();
    expectFramed(r, PLAN);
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
    expectFramed(r, PLAN, 420, 420);
  });

  it("frames a drawing with no paper whole, as before, even where layers can be measured", () => {
    const r = rig([760, 420]);
    measuring(r);
    r.view.show(r.svg(NO_PAPER));
    expect(r.transform()).toBe(fitted(760, 420));
  });

  it("frames the sheet whole, in pixels, where nothing can be measured (no getBBox, or it throws)", () => {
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

  it("skips a layer that cannot be measured and frames the rest", () => {
    const r = rig([760, 420]);
    measuring(r);
    // An empty box (a layer with nothing drawn) is skipped, not read as the point (0,0).
    r.view.show(
      r.svg(
        PAPER.replace('<g id="A-ANNO-TEXT" data-box="1000,500,2000,300">', '<g id="A-ANNO-TEXT" data-box="0,0,0,0">'),
      ),
    );
    expectFramed(r, PLAN);
  });
});

/**
 * The structure the framing rule reads, in the compiler's real output on a `paper` sheet: if a
 * compiler change moves sheet furniture into an id'd layer, or the plan's marks out of `A-ANNO`, the
 * rule would crop or swell the frame, and this goes red first.
 */
describe("the compiler's paper sheets, as the framing rule reads them", () => {
  const EXAMPLES: Array<[string, string[]]> = [
    ["bungalow", ["ROOM SCHEDULE", "PROJECT"]],
    ["sheet-notes", ["ROOM SCHEDULE", "NOTES", "PROJECT"]],
    ["garden-house", ["ROOM SCHEDULE", "LEGEND", "PROJECT"]],
  ];
  for (const [name, chrome] of EXAMPLES) {
    it(`${name}: sheet furniture lives only in A-ANNO or id-less groups; every counted layer is an id'd group`, () => {
      const src = readFileSync(new URL(`../../../examples/${name}.arch`, import.meta.url), "utf8");
      const svg = compile(src, { noCache: true }).svg;
      const root = new JSDOM(svg, { contentType: "image/svg+xml" }).window.document.documentElement;
      expect(root.getAttribute("width")).toMatch(/mm$/);
      const top = Array.from(root.children);
      const topOf = (e: Element) => {
        let n = e;
        while (n.parentElement !== root) n = n.parentElement!;
        return n;
      };
      // What the rule counts: id'd top-level groups but A-ANNO.
      const counted = top.filter((e) => e.tagName === "g" && e.id !== "" && e.id !== "A-ANNO");
      expect(counted.length).toBeGreaterThan(3);
      expect(counted.map((e) => e.id)).toContain("A-WALL");
      for (const e of counted) expect(e.id).toMatch(/^[A-Z]-[A-Z0-9-]+$/);
      expect(top.some((e) => e.id === "A-ANNO")).toBe(true);
      // Furniture: only in A-ANNO or a group with no id.
      for (const word of chrome) {
        const hits = Array.from(root.getElementsByTagName("text")).filter((t) =>
          (t.textContent ?? "").startsWith(word),
        );
        expect(hits.length, word).toBeGreaterThan(0);
        for (const t of hits) expect(["", "A-ANNO"], `${word} in ${topOf(t).id}`).toContain(topOf(t).id);
      }
      // The north arrow is an unnamed group of its own.
      const unnamed = top.filter((e) => e.tagName === "g" && e.id === "");
      expect(unnamed.some((g) => Array.from(g.getElementsByTagName("text")).some((t) => t.textContent === "N"))).toBe(
        true,
      );
    });
  }

  it("garden-house: the site layers are id'd groups outside A-*, so they count as plan", () => {
    const src = readFileSync(new URL("../../../examples/garden-house.arch", import.meta.url), "utf8");
    const root = new JSDOM(compile(src, { noCache: true }).svg, { contentType: "image/svg+xml" }).window.document
      .documentElement;
    const ids = Array.from(root.children).map((e) => e.id);
    for (const site of ["C-PROP", "L-SITE", "L-PLNT"]) expect(ids).toContain(site);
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
