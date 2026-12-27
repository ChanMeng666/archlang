/**
 * Card RM9.214: another storey of the plan on screen is laid under the view, so a point of the plan
 * (a stair, a wall, a grid axis) stays where it was on screen. The arithmetic is stage-size.js
 * `pageMap` and pan-zoom `alignedTransform`; the controller's part is `swapContent` (only the DOM
 * is a double here); the page is `e2e/levels.spec.ts`.
 */
import { readFileSync } from "node:fs";
import { JSDOM } from "jsdom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { compile } from "archlang";
import {
  alignedTransform,
  createPanZoom,
  fitRectTransform,
  fitTransform,
  MAX_SCALE,
  type PanZoom,
  type ViewTransform,
} from "../src/pan-zoom.js";
import { STAGE_MAX_SIDE, stageBox } from "../src/stage-size.js";
import { parseViewBox, stageFrame } from "../src/stage-frame.js";
import { adoptInStage, type Page, pageMap, showPage } from "../src/storey-view.js";

type Box = { x: number; y: number; w: number; h: number };
const page = (viewBox: string, sheet: Page["sheet"]): Page => ({ ...parseViewBox(viewBox)!, sheet });
/** The test's own reading of a compiled root: its viewBox, and its scale where it has a paper size. */
const read = (svg: string): Page => {
  const root = svg.slice(0, svg.indexOf(">"));
  const attr = (name: string): string | undefined => root.split(` ${name}="`)[1]?.split('"')[0];
  const box = parseViewBox(attr("viewBox"))!;
  const mm = attr("width");
  return { ...box, sheet: mm?.endsWith("mm") ? box.w / Number(mm.slice(0, -2)) : null };
};

/** Where the view draws the plan point `(x, y)` (viewBox units) of a page, in viewport px. */
const project = (v: ViewTransform, vb: Box, x: number, y: number) => {
  const k = stageBox(vb.w, vb.h).w / vb.w;
  return { x: v.tx + v.scale * (x - vb.x) * k, y: v.ty + v.scale * (y - vb.y) * k };
};

const RIVERSIDE = compile(readFileSync("examples/showcase/riverside-house.arch", "utf8"));
const SHEETS = RIVERSIDE.pages!.map((p) => read(p.svg));
/** The same house at 1:20: each storey's sheet grows past its A3 paper, by its own amount. */
const AT_20_SVG = compile(
  readFileSync("examples/showcase/riverside-house.arch", "utf8").replace("scale 1:100", "scale 1:20"),
).pages!.map((p) => p.svg);
const AT_20 = AT_20_SVG.map(read);
/** Two points both storeys draw at the same plan coordinates: the grid's origin and a far corner. */
const SHARED = [
  [0, 0],
  [9000, 12000],
] as const;

describe("pageMap", () => {
  it("riverside-house: two A3 sheets at one scale, whose corners differ", () => {
    expect(SHEETS).toEqual([
      { x: -7650, y: -10127.5, w: 29700, h: 42000, sheet: 100 },
      { x: -7762.5, y: -12750, w: 29700, h: 42000, sheet: 100 },
    ]);
    expect(AT_20.map((p) => [p.w, p.h, p.sheet])).toEqual([
      [22300, 23824, 20],
      [16500, 11560, 20],
    ]);
    const k = STAGE_MAX_SIDE / 42000;
    expect(pageMap(SHEETS[0], SHEETS[1])).toEqual({ ratio: 1, dx: -112.5 * k, dy: -2622.5 * k });
    expect(pageMap(SHEETS[0], SHEETS[0])).toEqual({ ratio: 1, dx: 0, dy: 0 });
  });

  it("is null for another scale, for paper against none, and for a page that is missing", () => {
    const a3 = page("-7650 -10390 29700 42000", 100);
    expect(pageMap(a3, page("-7650 -10390 14850 21000", 50)), "1:50").toBeNull();
    expect(pageMap(a3, page("-7650 -10390 29700 42000", 100.02)), "1:100.02").toBeNull();
    expect(pageMap(a3, page("-7650 -10390 29700 42000", null)), "no paper").toBeNull();
    expect(pageMap(page("0 0 100 50", null), a3), "paper after none").toBeNull();
    expect(pageMap(page("0 0 100 50", null), page("0 0 100 50", undefined)), "a sheet after none").toBeNull();
    expect(pageMap(null, a3)).toBeNull();
    expect(pageMap(a3, undefined)).toBeNull();
  });

  it("takes a sheet whose scale is not known (the built-in drawing) at the other's", () => {
    expect(pageMap(page("-7650 -10127.5 29700 42000", undefined), SHEETS[1])).toEqual(pageMap(SHEETS[0], SHEETS[1]));
  });

  // The pages one document draws at one scale differ in size where a drawing grows past its paper
  // (riverside-house at 1:20), and where there is no paper; across the stage cap the px per unit differ too.
  it.each([
    ["two sheets at 1:20 that outgrow their paper by different amounts", AT_20[0]!, AT_20[1]!],
    [
      "two pages with no paper, one above the stage cap",
      page("-900 -900 6000 5000", null),
      page("-1500 -2500 20000 12000", null),
    ],
    ["another paper at the same scale", page("-7650 -10390 29700 42000", 100), page("-9000 -9000 59400 42000", 100)],
  ])("lays %s over each other, both ways", (_what, small, big) => {
    expect(small.w).not.toBe(big.w);
    for (const [a, b] of [
      [small, big],
      [big, small],
    ] as const) {
      const map = pageMap(a, b)!;
      const view = { scale: 0.37, tx: 41.5, ty: -17.25 };
      const next = alignedTransform(view, map)!;
      for (const [x, y] of SHARED) {
        const was = project(view, a, x, y);
        const now = project(next, b, x, y);
        expect(now.x).toBeCloseTo(was.x, 9);
        expect(now.y).toBeCloseTo(was.y, 9);
      }
    }
  });
});

/** The slice of an element the controller touches (as pan-zoom-reveal.test.ts). */
class El {
  clientWidth = 1280;
  clientHeight = 720;
  offsetWidth = 0;
  style = { transform: "", willChange: "" };
  classList = { add() {}, remove() {} };
  on = new Map<string, (e: unknown) => void>();
  addEventListener(type: string, fn: (e: unknown) => void) {
    this.on.set(type, fn);
  }
  setPointerCapture() {}
  getBoundingClientRect() {
    return { left: 0, top: 0, width: this.clientWidth, height: this.clientHeight };
  }
}

let viewport: El;
let stage: El;
let pz: PanZoom;
let resized: () => void;
const view = (): ViewTransform => {
  const [tx, ty, scale] = stage.style.transform.match(/-?[\d.]+(?:e-?\d+)?/g)!.map(Number) as [number, number, number];
  return { tx, ty, scale };
};
const drag = (dx: number, dy: number) => {
  viewport.on.get("pointerdown")!({ pointerId: 1, clientX: 0, clientY: 0, target: null });
  viewport.on.get("pointermove")!({ pointerId: 1, clientX: dx, clientY: dy });
  viewport.on.get("pointerup")!({ pointerId: 1 });
};
const wheel = (deltaY: number, x: number, y: number) =>
  viewport.on.get("wheel")!({ deltaY, clientX: x, clientY: y, target: null, preventDefault() {} });

const [L1, L2] = SHEETS as [(typeof SHEETS)[0], (typeof SHEETS)[0]];
const SIZE = stageBox(29700, 42000);
/** The drawing's box on the ground-floor sheet, as the worker frames it (any part of the sheet). */
const FRAME = stageFrame(L1, { x: -2000, y: -3000, w: 14000, h: 20000 }, SIZE)!;
const swap = (from: Page, to: Page) => {
  pz.setContent(SIZE.w, SIZE.h, false);
  pz.swapContent(pageMap(from, to));
};

beforeEach(() => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(fn: () => void) {
        resized = fn;
      }
      observe() {}
    },
  );
  viewport = new El();
  stage = new El();
  pz = createPanZoom(viewport as unknown as HTMLElement, stage as unknown as HTMLElement);
  pz.setContent(SIZE.w, SIZE.h, true, FRAME);
});
afterEach(() => vi.unstubAllGlobals());

describe("swapContent: a storey under the same view", () => {
  it.each([
    ["desktop", 1280, 720],
    ["narrow", 390, 664],
  ])("%s: ten switches there and back move no shared point by a CSS pixel", (_name, vw, vh) => {
    viewport.clientWidth = vw;
    viewport.clientHeight = vh;
    resized();
    for (const moved of [false, true]) {
      if (moved) {
        drag(-37.5, 81.25);
        wheel(-420, vw / 3, vh / 4);
      }
      const start = SHARED.map(([x, y]) => project(view(), L1, x, y));
      for (let i = 0; i < 10; i++) {
        swap(L1, L2);
        // On the other storey's sheet the same plan points are under the same pixels...
        SHARED.forEach(([x, y], n) => {
          const at = project(view(), L2, x, y);
          expect(Math.hypot(at.x - start[n]!.x, at.y - start[n]!.y)).toBeLessThan(1e-6);
        });
        swap(L2, L1);
        SHARED.forEach(([x, y], n) => {
          const at = project(view(), L1, x, y);
          expect(Math.hypot(at.x - start[n]!.x, at.y - start[n]!.y)).toBeLessThan(1e-6);
        });
      }
    }
  });

  it("leaves the view as it is for the same page", () => {
    const v = view();
    swap(L1, L1);
    expect(view()).toEqual(v);
  });

  it("keeps the view the page's own: a resize frames the same part of the plan", () => {
    swap(L1, L2);
    viewport.clientWidth = 900;
    viewport.clientHeight = 500;
    resized();
    // The frame, carried to the new sheet's px: the same plan rectangle.
    const carried = stageFrame(L2, { x: -2000, y: -3000, w: 14000, h: 20000 }, SIZE)!;
    const want = fitRectTransform(900, 500, carried)!;
    expect(view().scale).toBeCloseTo(want.scale, 12);
    expect(view().tx).toBeCloseTo(want.tx, 9);
    expect(view().ty).toBeCloseTo(want.ty, 9);
    for (const k of ["x", "y", "w", "h"] as const) expect(pz.currentFrame()![k]).toBeCloseTo(carried[k], 9);
  });

  it("a view the visitor moved stays theirs: a resize leaves it", () => {
    drag(50, 20);
    swap(L1, L2);
    const v = view();
    viewport.clientWidth = 900;
    resized();
    expect(view()).toEqual(v);
  });

  it("the view a reveal left moves with the page, so going back lands on the same plan points", () => {
    const home = view();
    pz.reveal((v) => ({ ...v, tx: v.tx + 120 }));
    swap(L1, L2);
    pz.unreveal();
    // The page's own view, fitted to the carried frame: the same plan points as before the reveal.
    const a = project(home, L1, 0, 0);
    const b = project(view(), L2, 0, 0);
    expect(b.x).toBeCloseTo(a.x, 9);
    expect(b.y).toBeCloseTo(a.y, 9);
  });

  it("fits the new page when the two cannot be laid over each other, whatever the view was", () => {
    drag(4000, -3000); // dragged off the screen
    const other = stageBox(42000, 29700); // another scale, on the same paper turned
    pz.setContent(other.w, other.h, false);
    pz.swapContent(pageMap(L1, page("-7650 -10390 42000 29700", 141)));
    expect(view()).toEqual(fitTransform(1280, 720, other.w, other.h));
    expect(pz.currentFrame()).toBeNull();
    // ...and it is the page's own view again: a resize re-fits it.
    viewport.clientWidth = 800;
    resized();
    expect(view()).toEqual(fitTransform(800, 720, other.w, other.h));
  });

  it("fits it too when laying it under the view needs a scale out of the zoom range", () => {
    for (let i = 0; i < 40; i++) wheel(-2000, 640, 360);
    expect(view().scale).toBe(MAX_SCALE);
    pz.setContent(500, 400, false);
    pz.swapContent({ ratio: 3, dx: 10, dy: 10 });
    expect(view()).toEqual(fitTransform(1280, 720, 500, 400));
  });

  it("after FIT a switch keeps the view, and the next resize fits the whole of the page then on the stage", () => {
    pz.fit();
    const whole = view();
    expect(whole).toEqual(fitTransform(1280, 720, SIZE.w, SIZE.h));
    const was = project(whole, L1, 0, 0);
    swap(L1, L2);
    const at = project(view(), L2, 0, 0);
    expect(Math.hypot(at.x - was.x, at.y - was.y)).toBeLessThan(1e-6);
    // FIT left no frame to carry, so the resize fits L2's sheet whole: the plan moves by the corners' difference.
    viewport.clientWidth = 1000;
    resized();
    expect(view()).toEqual(fitTransform(1000, 720, SIZE.w, SIZE.h));
    const after = project(view(), L2, 0, 0);
    const kept = project(view(), L1, 0, 0);
    expect(Math.hypot(after.x - kept.x, after.y - kept.y)).toBeGreaterThan(20);
  });

  it("FIT finds a drawing dragged out of sight, on either storey", () => {
    drag(5000, 5000);
    swap(L1, L2);
    pz.fit();
    expect(view()).toEqual(fitTransform(1280, 720, SIZE.w, SIZE.h));
  });
});

/** The real controller over a real (jsdom) stage: what the page runs, less the browser's layout. */
describe("showPage: the drawing itself, swapped on the stage", () => {
  const dom = new JSDOM("<!doctype html><body><div id='stage'></div></body>");
  let el: HTMLElement;
  let live: PanZoom;
  const shown = (): ViewTransform => {
    const [tx, ty, scale] = el.style.transform.match(/-?[\d.]+(?:e-?\d+)?/g)!.map(Number) as [number, number, number];
    return { tx, ty, scale };
  };
  const onStage = (): Box => parseViewBox(el.querySelector("svg")!.getAttribute("viewBox"))!;
  const at = (x: number, y: number) => project(shown(), onStage(), x, y);
  const moved = (from: { x: number; y: number }[]): number =>
    Math.max(...SHARED.map(([x, y], i) => Math.hypot(at(x, y).x - from[i]!.x, at(x, y).y - from[i]!.y)));
  const [G, F] = RIVERSIDE.pages!.map((p) => p.svg) as [string, string];
  const bare = (attrs: string) => `<svg xmlns="http://www.w3.org/2000/svg" ${attrs}><rect width="1" height="1"/></svg>`;

  beforeEach(() => {
    vi.stubGlobal("DOMParser", dom.window.DOMParser);
    vi.stubGlobal("document", dom.window.document);
    el = dom.window.document.getElementById("stage") as unknown as HTMLElement;
    el.replaceChildren();
    live = createPanZoom(viewport as unknown as HTMLElement, el);
  });

  it("another storey stays under the view; shown as a recompile is, it moves by the corners' difference", {
    timeout: 60_000,
  }, () => {
    showPage(el, live, G, true, false);
    const start = SHARED.map(([x, y]) => at(x, y));
    for (let i = 0; i < 10; i++) {
      showPage(el, live, F, false, true);
      expect(L2).toMatchObject(onStage());
      expect(moved(start)).toBeLessThan(1e-6);
      showPage(el, live, G, false, true);
      expect(moved(start)).toBeLessThan(1e-6);
    }
    // The path every render took before the card: the view kept as it is, whatever page lands.
    showPage(el, live, F, false, false);
    expect(moved(start)).toBeGreaterThan(20);
  });

  it("two sheets of one scale that outgrow their paper by different amounts are laid over each other", () => {
    const [g, f] = AT_20_SVG as [string, string];
    showPage(el, live, g, true, false);
    const start = SHARED.map(([x, y]) => at(x, y));
    showPage(el, live, f, false, true);
    expect(onStage()).toEqual(parseViewBox("-1050 -1050 16500 11560"));
    expect(moved(start)).toBeLessThan(1e-6);
    showPage(el, live, g, false, true);
    expect(moved(start)).toBeLessThan(1e-6);
  });

  it("a sheet at another scale is fitted: 1:100 after 1:20", () => {
    showPage(el, live, AT_20_SVG[0]!, true, false);
    showPage(el, live, F, false, true);
    expect(shown()).toEqual(fitTransform(1280, 720, SIZE.w, SIZE.h));
  });

  /** The built-in drawing as scripts/gen-static.mjs writes it: the stage's px size, the frame, no paper size. */
  const builtIn = (svg: string, frame: string | null): string => {
    const end = svg.indexOf(">");
    const root = svg
      .slice(0, end)
      .split(" ")
      .filter((a) => !a.startsWith("width=") && !a.startsWith("height="))
      .join(" ");
    const size = stageBox(L1.w, L1.h);
    const lead = `<svg data-prerendered role="img" aria-label="x" width="${size.w}" height="${size.h}" `;
    return (
      lead + (frame ? `data-frame="${frame}" ` : "") + 'style="--vw: 1"' + root.slice("<svg".length) + svg.slice(end)
    );
  };

  it("the drawing built into the page is a sheet too: the first storey picked is laid under its view", () => {
    el.innerHTML = builtIn(G, "-2000 -3000 14000 20000");
    expect(adoptInStage(el, live)).toBe(true);
    expect(shown()).toEqual(fitRectTransform(1280, 720, FRAME));
    const start = SHARED.map(([x, y]) => at(x, y));
    showPage(el, live, F, false, true);
    expect(L2).toMatchObject(onStage());
    expect(moved(start)).toBeLessThan(1e-6);
  });

  it("a built-in drawing with no frame has no paper: a sheet after it is fitted", () => {
    el.innerHTML = builtIn(G, null);
    expect(adoptInStage(el, live)).toBe(true);
    showPage(el, live, F, false, true);
    expect(shown()).toEqual(fitTransform(1280, 720, SIZE.w, SIZE.h));
  });

  it("fits the new page after a drawing this module never put there, after none, and across paper", () => {
    el.innerHTML = builtIn(G, "-2000 -3000 14000 20000"); // in the page, never adopted (a link opened another plan)
    showPage(el, live, F, false, true);
    expect(shown()).toEqual(fitTransform(1280, 720, SIZE.w, SIZE.h));
    el.replaceChildren();
    showPage(el, live, F, false, true);
    expect(shown()).toEqual(fitTransform(1280, 720, SIZE.w, SIZE.h));
    showPage(el, live, bare('viewBox="0 0 100 50"'), false, true);
    expect(shown()).toEqual(fitTransform(1280, 720, 100, 50));
    // Two pages with no paper are both in plan millimetres: laid over each other.
    const v = shown();
    showPage(el, live, bare('viewBox="-10 20 100 50"'), false, true);
    expect(shown()).toEqual({ scale: v.scale, tx: v.tx - 10 * v.scale, ty: v.ty + 20 * v.scale });
  });
});
