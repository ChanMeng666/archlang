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
import { pageMap, parseViewBox, STAGE_MAX_SIDE, stageBox, stageFrame } from "../src/stage-size.js";
import { showSvgInStage } from "../src/viewer.js";

type Box = { x: number; y: number; w: number; h: number };
const page = (viewBox: string, paper: boolean) => ({ viewBox: parseViewBox(viewBox)!, paper });

/** Where the view draws the plan point `(x, y)` (viewBox units) of a page, in viewport px. */
const project = (v: ViewTransform, vb: Box, x: number, y: number) => {
  const k = stageBox(vb.w, vb.h).w / vb.w;
  return { x: v.tx + v.scale * (x - vb.x) * k, y: v.ty + v.scale * (y - vb.y) * k };
};

const RIVERSIDE = compile(readFileSync("examples/showcase/riverside-house.arch", "utf8"));
const viewBoxOf = (svg: string) => svg.slice(svg.indexOf('viewBox="') + 9).split('"')[0]!;
const SHEETS = RIVERSIDE.pages!.map((p) => page(viewBoxOf(p.svg), true));
/** Two points both storeys draw at the same plan coordinates: the grid's origin and a far corner. */
const SHARED = [
  [0, 0],
  [9000, 12000],
] as const;

describe("pageMap", () => {
  it("riverside-house: two A3 sheets at one scale, whose corners differ", () => {
    expect(SHEETS.map((s) => s.viewBox)).toEqual([
      { x: -7650, y: -10390, w: 29700, h: 42000 },
      { x: -7762.5, y: -12850, w: 29700, h: 42000 },
    ]);
    const k = STAGE_MAX_SIDE / 42000;
    expect(pageMap(SHEETS[0], SHEETS[1])).toEqual({ ratio: 1, dx: -112.5 * k, dy: -2460 * k });
    expect(pageMap(SHEETS[0], SHEETS[0])).toEqual({ ratio: 1, dx: 0, dy: 0 });
  });

  it("is null for another paper, another orientation, another scale, and paper against none", () => {
    const a3 = page("-7650 -10390 29700 42000", true);
    expect(pageMap(a3, page("-7650 -10390 42000 59400", true)), "A2").toBeNull();
    expect(pageMap(a3, page("-7650 -10390 42000 29700", true)), "landscape").toBeNull();
    expect(pageMap(a3, page("-7650 -10390 14850 21000", true)), "1:50").toBeNull();
    expect(pageMap(a3, page("-7650 -10390 29700 42000", false)), "no paper").toBeNull();
    expect(pageMap(null, a3)).toBeNull();
    expect(pageMap(a3, undefined)).toBeNull();
  });

  it("lays two pages with no paper over each other whatever their sizes, across the stage cap", () => {
    const small = page("-900 -900 6000 5000", false);
    const big = page("-1500 -2500 20000 12000", false); // above the cap: 8192 px for 20000 units
    for (const [a, b] of [
      [small, big],
      [big, small],
    ] as const) {
      const map = pageMap(a, b)!;
      const view = { scale: 0.37, tx: 41.5, ty: -17.25 };
      const next = alignedTransform(view, map)!;
      for (const [x, y] of SHARED) {
        const was = project(view, a.viewBox, x, y);
        const now = project(next, b.viewBox, x, y);
        expect(now.x).toBeCloseTo(was.x, 9);
        expect(now.y).toBeCloseTo(was.y, 9);
      }
    }
  });
});

describe("alignedTransform", () => {
  it("has no view when the scale it needs is out of the zoom range", () => {
    expect(alignedTransform({ scale: MAX_SCALE, tx: 0, ty: 0 }, { ratio: 2, dx: 0, dy: 0 })).toBeNull();
    expect(alignedTransform({ scale: 0.02, tx: 0, ty: 0 }, { ratio: 0.25, dx: 0, dy: 0 })).toBeNull();
    expect(alignedTransform({ scale: 1, tx: 0, ty: 0 }, { ratio: Number.NaN, dx: 0, dy: 0 })).toBeNull();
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
const FRAME = stageFrame(L1.viewBox, { x: -2000, y: -3000, w: 14000, h: 20000 }, SIZE)!;
const swap = (from: typeof L1, to: typeof L1) => pz.swapContent(SIZE.w, SIZE.h, pageMap(from, to));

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
      const start = SHARED.map(([x, y]) => project(view(), L1.viewBox, x, y));
      for (let i = 0; i < 10; i++) {
        swap(L1, L2);
        // On the other storey's sheet the same plan points are under the same pixels...
        SHARED.forEach(([x, y], n) => {
          const at = project(view(), L2.viewBox, x, y);
          expect(Math.hypot(at.x - start[n]!.x, at.y - start[n]!.y)).toBeLessThan(1e-6);
        });
        swap(L2, L1);
        SHARED.forEach(([x, y], n) => {
          const at = project(view(), L1.viewBox, x, y);
          expect(Math.hypot(at.x - start[n]!.x, at.y - start[n]!.y)).toBeLessThan(1e-6);
        });
      }
    }
  });

  it("keeping the old transform, as before the card, would move them by the corners' difference", () => {
    const v = view();
    const was = project(v, L1.viewBox, 0, 0);
    const kept = project(v, L2.viewBox, 0, 0);
    expect(Math.hypot(kept.x - was.x, kept.y - was.y)).toBeGreaterThan(20);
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
    const carried = stageFrame(L2.viewBox, { x: -2000, y: -3000, w: 14000, h: 20000 }, SIZE)!;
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
    const a = project(home, L1.viewBox, 0, 0);
    const b = project(view(), L2.viewBox, 0, 0);
    expect(b.x).toBeCloseTo(a.x, 9);
    expect(b.y).toBeCloseTo(a.y, 9);
  });

  it("fits the new page when the two cannot be laid over each other, whatever the view was", () => {
    drag(4000, -3000); // dragged off the screen
    const other = stageBox(42000, 29700); // the same paper turned
    pz.swapContent(other.w, other.h, pageMap(L1, page("-7650 -10390 42000 29700", true)));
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
    pz.swapContent(500, 400, { ratio: 3, dx: 10, dy: 10 });
    expect(view()).toEqual(fitTransform(1280, 720, 500, 400));
  });

  it("FIT finds a drawing dragged out of sight, on either storey", () => {
    drag(5000, 5000);
    swap(L1, L2);
    pz.fit();
    expect(view()).toEqual(fitTransform(1280, 720, SIZE.w, SIZE.h));
  });
});

describe("showSvgInStage, for another page of the document", () => {
  const dom = new JSDOM("<!doctype html><body><div id='stage'></div></body>");
  beforeEach(() => {
    vi.stubGlobal("DOMParser", dom.window.DOMParser);
    vi.stubGlobal("document", dom.window.document);
  });
  const svg = (attrs: string) => `<svg xmlns="http://www.w3.org/2000/svg" ${attrs}><rect width="1" height="1"/></svg>`;
  const el = () => dom.window.document.getElementById("stage")!;
  const double = () => ({ setContent: vi.fn(), swapContent: vi.fn(), currentFrame: () => null });

  it("lays riverside-house's first floor under the ground floor's view", () => {
    const pz = double();
    showSvgInStage(el(), pz as unknown as PanZoom, RIVERSIDE.pages![0]!.svg, true);
    showSvgInStage(el(), pz as unknown as PanZoom, RIVERSIDE.pages![1]!.svg, false, true);
    expect(pz.swapContent).toHaveBeenCalledWith(SIZE.w, SIZE.h, pageMap(L1, L2));
    expect(pz.setContent).toHaveBeenCalledTimes(1);
  });

  it("a recompile of the page on screen keeps the view as it always did", () => {
    const pz = double();
    showSvgInStage(el(), pz as unknown as PanZoom, RIVERSIDE.pages![0]!.svg, true);
    showSvgInStage(el(), pz as unknown as PanZoom, RIVERSIDE.pages![0]!.svg, false);
    expect(pz.swapContent).not.toHaveBeenCalled();
    expect(pz.setContent).toHaveBeenLastCalledWith(SIZE.w, SIZE.h, false, null);
  });

  it("gives no map for a sheet after a page with no paper, or after no drawing", () => {
    const pz = double();
    el().replaceChildren();
    showSvgInStage(el(), pz as unknown as PanZoom, svg('viewBox="0 0 29700 42000"'), false, true);
    expect(pz.swapContent).toHaveBeenLastCalledWith(SIZE.w, SIZE.h, null);
    showSvgInStage(
      el(),
      pz as unknown as PanZoom,
      svg('width="297mm" height="420mm" viewBox="5 5 29700 42000"'),
      false,
      true,
    );
    expect(pz.swapContent).toHaveBeenLastCalledWith(SIZE.w, SIZE.h, null);
    // Two pages with no paper are both in plan millimetres.
    showSvgInStage(el(), pz as unknown as PanZoom, svg('viewBox="0 0 100 50"'), true);
    showSvgInStage(el(), pz as unknown as PanZoom, svg('viewBox="-10 20 100 50"'), false, true);
    expect(pz.swapContent).toHaveBeenLastCalledWith(100, 50, { ratio: 1, dx: -10, dy: 20 });
  });
});
