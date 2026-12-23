/**
 * Card RM9.357: the view a chosen finding's reveal leaves and goes back to, over the real controller
 * (`createPanZoom`); only the DOM is a double. The arithmetic is `reveal.test.ts` and
 * `pan-zoom.test.ts`; the assembled page is `e2e/checks.spec.ts`.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createPanZoom, fitTransform, MAX_SCALE, type PanZoom, type ViewTransform } from "../src/pan-zoom.js";

/** The slice of an element the controller touches. */
class El {
  clientWidth = 800;
  clientHeight = 600;
  offsetWidth = 0;
  style = { transform: "", willChange: "" };
  classes = new Set<string>();
  classList = {
    add: (...c: string[]) => c.forEach((x) => void this.classes.add(x)),
    remove: (...c: string[]) => c.forEach((x) => void this.classes.delete(x)),
  };
  /** The transitions the browser runs on it, where a test says so. */
  getAnimations?: () => { transitionProperty: string }[];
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
/** Where a glide is on screen when the hand or another choice stops it. */
let midway: ViewTransform | null;

const W = 1000;
const H = 500;
const view = (): ViewTransform => {
  const [tx, ty, scale] = stage.style.transform.match(/-?[\d.]+(?:e-?\d+)?/g)!.map(Number) as [number, number, number];
  return { tx, ty, scale };
};
const fitted = () => fitTransform(viewport.clientWidth, viewport.clientHeight, W, H)!;
const AWAY = { dx: 120, dy: 40 };
/** A reveal's pick, as reveal.ts makes one: a move from the view it is given. */
const aside = (v: ViewTransform): ViewTransform => ({ ...v, tx: v.tx + AWAY.dx, ty: v.ty + AWAY.dy });
const resize = (w: number, h: number) => {
  viewport.clientWidth = w;
  viewport.clientHeight = h;
  resized();
};
const drag = (dx: number, dy: number) => {
  viewport.on.get("pointerdown")!({ pointerId: 1, clientX: 0, clientY: 0, target: null });
  viewport.on.get("pointermove")!({ pointerId: 1, clientX: dx, clientY: dy });
  viewport.on.get("pointerup")!({ pointerId: 1 });
};
const glideOver = () => stage.on.get("transitionend")!({ target: stage, propertyName: "transform" });

beforeEach(() => {
  midway = null;
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(fn: () => void) {
        resized = fn;
      }
      observe() {}
    },
  );
  vi.stubGlobal("getComputedStyle", () => ({ transform: "" }));
  vi.stubGlobal(
    "DOMMatrix",
    class {
      a = (midway ?? view()).scale;
      e = (midway ?? view()).tx;
      f = (midway ?? view()).ty;
    },
  );
  viewport = new El();
  stage = new El();
  pz = createPanZoom(viewport as unknown as HTMLElement, stage as unknown as HTMLElement);
  pz.setContent(W, H, true);
});
afterEach(() => vi.unstubAllGlobals());

describe("a reveal, and the view it goes back to (RM9.357)", () => {
  it("goes back to the page's own fit, and to a view the visitor made", () => {
    expect(view()).toEqual(fitted());
    pz.reveal(aside);
    expect(view()).toEqual(aside(fitted()));
    pz.unreveal();
    expect(view()).toEqual(fitted());
    glideOver();
    drag(30, 10);
    const own = view();
    pz.reveal(aside);
    pz.reveal(aside); // another finding: the view to go back to is still the first
    pz.unreveal();
    expect(view()).toEqual(own);
  });

  it.each([
    [
      "the wheel",
      () => viewport.on.get("wheel")!({ target: null, preventDefault() {}, deltaY: 100, clientX: 5, clientY: 5 }),
    ],
    ["a drag", () => drag(7, 3)],
    ["the + button", () => pz.glideIn()],
    ["the − button", () => pz.glideOut()],
    ["FIT", () => pz.glideFit()],
    ["another plan", () => pz.setContent(W, H, true)],
    ["another storey", () => pz.forgetReveal()],
  ])("%s ends it: letting go moves nothing", (_, act) => {
    pz.reveal(aside);
    act();
    const now = view();
    pz.unreveal();
    expect(view()).toEqual(now);
  });

  it.each([
    ["FIT", () => pz.glideFit()],
    ["another plan", () => pz.setContent(W, H, true)],
  ])("after %s a resize fits the plan and brings no finding back", (_, act) => {
    pz.reveal(aside);
    act();
    resize(400, 900);
    expect(view()).toEqual(fitted());
  });

  it("another storey keeps the view on screen, and a resize then fits the page's own again", () => {
    pz.reveal(aside);
    pz.forgetReveal();
    expect(view()).toEqual(aside(fitted()));
    resize(500, 700);
    expect(view()).toEqual(fitted());
  });

  it("a resize brings the finding into view again over the new fit, and letting go is that fit", () => {
    pz.reveal(aside);
    const before = view();
    resized(); // the stage shown again at the size it had
    expect(view()).toEqual(before);
    resize(400, 900);
    expect(view()).toEqual(aside(fitted()));
    pz.unreveal();
    expect(view()).toEqual(fitted());
  });

  it("a finding in view at one size is still brought into view at the next, until it is let go", () => {
    // On its side the fit shows it; upright it does not.
    const upright = (v: ViewTransform, vw: number, vh: number) => (vw < vh ? aside(v) : null);
    resize(400, 900);
    pz.reveal(upright);
    expect(view()).toEqual(aside(fitted()));
    resize(900, 400);
    expect(view()).toEqual(fitted());
    resize(400, 900);
    expect(view()).toEqual(aside(fitted()));
    pz.unreveal();
    resize(900, 400);
    resize(400, 900);
    expect(view()).toEqual(fitted());
  });

  it("a resize leaves a view the visitor made, revealed or not", () => {
    drag(30, 10);
    const own = view();
    pz.reveal(aside);
    resize(400, 900);
    expect(view()).toEqual(aside(own));
    pz.unreveal();
    expect(view()).toEqual(own);
  });

  it.each([
    ["the page's own view", () => {}],
    ["a view the visitor had made", () => drag(30, 10)],
  ])("a plan opened on a hidden stage is fitted before its finding is revealed, over %s", (_, act) => {
    act();
    resize(0, 0);
    pz.setContent(200, 2000, true);
    viewport.clientWidth = 800;
    viewport.clientHeight = 600;
    pz.reveal(aside); // before the resize observer runs, as when the drawing's tab is opened
    const fit = fitTransform(800, 600, 200, 2000)!;
    expect(view()).toEqual(aside(fit));
    resized();
    expect(view()).toEqual(aside(fit));
    pz.unreveal();
    expect(view()).toEqual(fit);
  });

  it("a stage resized while hidden is fitted before the reveal, once and with one already on", () => {
    for (const w of [640, 480]) {
      resize(0, 0);
      viewport.clientWidth = w;
      viewport.clientHeight = 600;
      pz.reveal(aside);
      expect(view()).toEqual(aside(fitted()));
      resized();
    }
    pz.unreveal();
    expect(view()).toEqual(fitted());
  });

  it("let go while the drawing is hidden, the fit is owed: the next finding starts from it", () => {
    const fit = fitted();
    /** In view already where the first finding was brought to, and not in the fit. */
    const kept = (v: ViewTransform) => (v.tx === aside(fit).tx ? null : aside(v));
    pz.reveal(kept);
    glideOver();
    resize(0, 0);
    pz.unreveal();
    viewport.clientWidth = 800;
    viewport.clientHeight = 600;
    pz.reveal(kept); // the drawing's tab opened again, before the resize observer runs
    expect(view()).toEqual(aside(fit));
    resized();
    pz.unreveal();
    expect(view()).toEqual(fit);
  });

  it("a view the visitor made is given back while the drawing is hidden", () => {
    drag(30, 10);
    const own = view();
    pz.reveal(aside);
    resize(0, 0);
    pz.unreveal();
    resize(800, 600);
    expect(view()).toEqual(own);
  });

  it("a finding in view already does not stop a glide to the fit partway", () => {
    drag(30, 10);
    pz.glideFit();
    midway = { ...fitted(), tx: fitted().tx + 15 };
    pz.reveal(() => null);
    expect(view()).toEqual(fitted());
    midway = null;
    glideOver();
    pz.unreveal();
    expect(view()).toEqual(fitted());
  });

  it("a glide to where the drawing stands already is over at once: no glide class stays", () => {
    pz.glideFit();
    expect([...stage.classes]).toEqual([]);
    pz.reveal(() => null);
    expect([...stage.classes]).toEqual([]);
    drag(30, 10);
    pz.glideFit();
    expect([...stage.classes]).toEqual(["pz-glide-base"]);
    pz.glideFit(); // pressed again on the way: it goes on
    expect([...stage.classes]).toEqual(["pz-glide-base"]);
    glideOver();
    expect([...stage.classes]).toEqual([]);
  });

  it("a glide the browser runs no transition for is over at once", () => {
    let running = [{ transitionProperty: "transform" }];
    stage.getAnimations = () => running;
    pz.reveal(aside);
    expect([...stage.classes]).toEqual(["pz-glide-base"]);
    running = []; // let go as it begins: turned back before it moved
    pz.unreveal();
    expect(view()).toEqual(fitted());
    expect([...stage.classes]).toEqual([]);
  });

  it("the + button at the scale limit leaves no glide behind", () => {
    let running = [{ transitionProperty: "transform" }];
    stage.getAnimations = () => running;
    while (view().scale < MAX_SCALE) pz.zoomIn();
    running = []; // a move of the last digit runs no transition
    pz.glideIn();
    expect(view().scale).toBe(MAX_SCALE);
    expect([...stage.classes]).toEqual([]);
  });

  it("a frame that comes while the drawing is hidden starts no glide", () => {
    resize(0, 0);
    pz.setFrame({ x: 100, y: 50, w: 600, h: 300 });
    expect([...stage.classes]).toEqual([]);
  });

  it("a glide cut off by the stage being hidden is over; one that another glide replaces goes on", () => {
    const cancel = () => stage.on.get("transitioncancel")!({ target: stage, propertyName: "transform" });
    let running = [{ transitionProperty: "transform" }];
    stage.getAnimations = () => running;
    pz.reveal(aside);
    pz.unreveal();
    cancel(); // the first glide's, while the second runs
    expect([...stage.classes]).toEqual(["pz-glide-base"]);
    running = [{ transitionProperty: "opacity" }];
    cancel();
    expect([...stage.classes]).toEqual([]);
  });

  it("a finding chosen while a button's zoom glides starts from the zoom asked for", () => {
    pz.glideIn();
    const zoomed = view();
    midway = { ...zoomed, scale: zoomed.scale * 0.9 };
    pz.reveal(aside);
    midway = null;
    expect(view()).toEqual(aside(zoomed));
    pz.unreveal();
    expect(view()).toEqual(zoomed);
  });

  it("a stage whose corner moves while the view glides back still ends at the visitor's view", () => {
    drag(30, 10);
    const own = view();
    pz.reveal(aside);
    pz.unreveal();
    midway = { ...own, tx: own.tx + 60, ty: own.ty + 20 };
    viewport.getBoundingClientRect = () => ({ left: 300, top: 0, width: 500, height: 600 });
    pz.refitFrom({ left: midway.tx, top: midway.ty, width: W * own.scale } as DOMRect);
    expect(view().tx).toBeCloseTo(own.tx - 300);
    expect(view().ty).toBeCloseTo(own.ty);
    expect([...stage.classes]).toEqual(["pz-glide-base"]);
  });

  it("a stage whose corner moved gives the visitor's view back at the same place on the drawing", () => {
    drag(30, 10);
    const own = view();
    pz.reveal(aside);
    const on = view();
    // The editor opens on the left: the stage starts 300 px further right, the drawing has not moved.
    viewport.getBoundingClientRect = () => ({ left: 300, top: 0, width: 500, height: 600 });
    viewport.clientWidth = 500;
    pz.refitFrom({ left: on.tx, top: on.ty, width: W * on.scale } as DOMRect);
    expect(view().tx).toBeCloseTo(on.tx - 300);
    pz.unreveal();
    expect(view().tx).toBeCloseTo(own.tx - 300);
    expect(view().ty).toBeCloseTo(own.ty);
    expect(view().scale).toBeCloseTo(own.scale);
  });

  it("chosen again on the way back, the view to go back to is the visitor's, not a point on the way", () => {
    drag(30, 10);
    const own = view();
    pz.reveal(aside);
    pz.unreveal();
    midway = { scale: own.scale, tx: own.tx + 60, ty: own.ty + 20 };
    pz.reveal(aside);
    expect(view()).toEqual(aside(own));
    midway = null;
    pz.unreveal();
    expect(view()).toEqual(own);
    // In view there already: it goes on back.
    pz.reveal(aside);
    pz.unreveal();
    midway = { scale: own.scale, tx: own.tx + 60, ty: own.ty + 20 };
    pz.reveal(() => null);
    expect(view()).toEqual(own);
  });

  it("stopped by hand on the way back, the view is where the hand stopped it", () => {
    drag(30, 10);
    const own = view();
    pz.reveal(aside);
    pz.unreveal();
    midway = { scale: own.scale, tx: own.tx + 60, ty: own.ty + 20 };
    drag(1, 1);
    midway = null;
    const stopped = view();
    expect(stopped.tx).toBe(own.tx + 61);
    pz.reveal(aside);
    pz.unreveal();
    expect(view()).toEqual(stopped);
  });
});
