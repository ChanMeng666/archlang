/**
 * Pan / zoom / fit for the SVG preview — a tiny zero-dependency controller.
 *
 * Why a CSS-transform wrapper instead of a library (e.g. svg-pan-zoom): the
 * preview SVG is replaced wholesale on every recompile (`showSvgInStage` swaps the stage's child),
 * and a library that owns the <svg> node would have to be torn down and
 * re-instantiated each keystroke. Driving a persistent wrapper's `transform`
 * keeps the view state (scale + translation) decoupled from the document, so it
 * survives re-renders for free and stays GPU-accelerated. Fits the no-CDN ethos.
 */

export const MIN_SCALE = 0.01;
export const MAX_SCALE = 40;
export const FIT_PAD = 0.94; // leave a little breathing room around a fitted plan

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

// ---------------------------------------------------------------------------
// The view maths, extracted as pure functions.
//
// The controller below is a closure over live DOM + mutable view state, which is
// untestable outside a browser. These three functions are the whole of its
// arithmetic, so the closure is reduced to "read the DOM → call one of these →
// write the state back", and the geometry gets unit-tested in Node.
// ---------------------------------------------------------------------------

/** A CSS-transform view state: `translate(tx,ty) scale(scale)`. */
export interface ViewTransform {
  scale: number;
  tx: number;
  ty: number;
}

/** Clamp a scale into the controller's zoom range. */
export function clampScale(scale: number): number {
  return clamp(scale, MIN_SCALE, MAX_SCALE);
}

/**
 * The transform that centres `contentW × contentH` inside a `vw × vh` viewport at
 * the largest scale that fits (times {@link FIT_PAD}).
 *
 * Returns `null` for a degenerate input — a zero-size viewport or zero-size
 * content — which is what keeps a not-yet-laid-out container from writing
 * `NaN`/`Infinity` into the transform.
 */
export function fitTransform(vw: number, vh: number, contentW: number, contentH: number): ViewTransform | null {
  if (!contentW || !contentH || !vw || !vh) return null;
  const scale = clampScale(Math.min(vw / contentW, vh / contentH) * FIT_PAD);
  return { scale, tx: (vw - contentW * scale) / 2, ty: (vh - contentH * scale) / 2 };
}

/** A box in the content's own px (the laid-out <svg>, before the transform). */
export interface ContentRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * The transform that centres the content rect `r` inside a `vw × vh` viewport at the largest scale
 * that fits it (times {@link FIT_PAD}): {@link fitTransform} for a part of the content, the drawing
 * of a plan on a sheet (card SR4c). The whole content is the rect at the origin, so for it this is
 * `fitTransform`. `null` for a degenerate input, as there.
 */
export function fitRectTransform(vw: number, vh: number, r: ContentRect): ViewTransform | null {
  if (!r.w || !r.h || !vw || !vh) return null;
  const scale = clampScale(Math.min(vw / r.w, vh / r.h) * FIT_PAD);
  return { scale, tx: (vw - r.w * scale) / 2 - r.x * scale, ty: (vh - r.h * scale) / 2 - r.y * scale };
}

/**
 * Zoom `view` to `nextScale` while keeping the viewport point `(px,py)` over the
 * same content point — the invariant every wheel/pinch zoom is judged by.
 */
export function zoomAtTransform(view: ViewTransform, nextScale: number, px: number, py: number): ViewTransform {
  const scale = clampScale(nextScale);
  const cx = (px - view.tx) / view.scale;
  const cy = (py - view.ty) / view.scale;
  return { scale, tx: px - cx * scale, ty: py - cy * scale };
}

/**
 * The transform that draws `contentW`-wide content on the screen rect `was` (its left, top and
 * width), for a viewport whose screen origin is `(vx, vy)`: where the drawing WAS, in the viewport's
 * new box. The FLIP start of a glide after the stage changed size (pan-zoom `refitFrom`).
 */
export function transformForRect(
  was: { left: number; top: number; width: number },
  vx: number,
  vy: number,
  contentW: number,
): ViewTransform | null {
  if (!contentW || !(was.width > 0)) return null;
  return { scale: clampScale(was.width / contentW), tx: was.left - vx, ty: was.top - vy };
}

/**
 * How one page of a document lies over another that is drawn in the same plan millimetres (card
 * RM9.214, stage-size.js `pageMap`): a point at `p` px of the new page's stage box stood at
 * `ratio × p + (dx, dy)` px of the old one's.
 */
export interface PageMap {
  ratio: number;
  dx: number;
  dy: number;
}

/**
 * The view of the new page that keeps every plan point where `view` drew it on the old one, at the
 * size it had there. The scale is not clamped: `swapContent` fits instead when it is out of range.
 */
export const alignedTransform = <V extends ViewTransform>(view: V, map: PageMap): V => ({
  ...view,
  scale: view.scale * map.ratio,
  tx: view.tx + view.scale * map.dx,
  ty: view.ty + view.scale * map.dy,
});

/** The pan/zoom controller returned by {@link createPanZoom}. */
export interface PanZoom {
  /** Fit the whole content (the FIT button): from here the automatic fits fit it whole too. */
  fit(): void;
  reset(): void;
  /**
   * Set the content's natural size (px); `refit` fits the new content to its first view, else the
   * view is kept. `frame` (with `refit`): the part to frame first, the drawing of a plan on a sheet
   * (card SR4c); none, the whole content.
   */
  setContent(w: number, h: number, refit: boolean, frame?: ContentRect | null): void;
  /**
   * Another page of the same document took the content's place (a storey, card RM9.214), its size
   * already set (`setContent` without `refit`). With a
   * `map` the view keeps every plan point where it was on screen, at the scale it had, and so do the
   * frame and the view a reveal left; a view that is still the page's own stays the page's own.
   * Without one (the pages cannot be laid over each other), or when the scale that needs is out of
   * the zoom range, the whole new page is fitted: it has no frame of its own to open on (the worker
   * measures one only when a plan is opened), so not the first view a new plan gets.
   *
   * After FIT there is no frame to carry: the view is the whole of the page FIT was pressed on, and
   * it stays put through the swap, but the next automatic fit (a resize) fits the whole of the page
   * on the stage by then, whose corner is elsewhere. The drawing moves at that resize, not before.
   */
  swapContent(map: PageMap | null): void;
  /**
   * The part to frame first arrived after the content did (the worker's drawing box, card SR4c):
   * glide to it, unless the visitor has panned or zoomed, or pressed FIT, since the content landed.
   */
  setFrame(frame: ContentRect | null): void;
  /** Fit the content to its first view again (the frame, unless FIT was pressed), as a resize does. */
  refit(): void;
  /** The part the content's first view frames, if any. */
  currentFrame(): ContentRect | null;
  /**
   * Glide to the view `to` picks from the one on screen (reveal.ts `revealTransform`, card RM9.357);
   * `null` keeps it. The hand wins, as over any glide, and a view the visitor then moves is theirs:
   * `unreveal` leaves it. A view that is still the page's own is fitted first when its fit is owed (a
   * plan opened, or the stage resized, while the drawing was hidden), and `to` is asked again after a
   * resize, over the new fit.
   */
  reveal(to: (view: ViewTransform, vw: number, vh: number) => ViewTransform | null): void;
  /** Glide back to the view the first `reveal` left, unless the visitor has moved it since. */
  unreveal(): void;
  /** Forget that view: the drawing is another one, and nothing goes back to it. */
  forgetReveal(): void;
  zoomIn(): void;
  zoomOut(): void;
  /** The buttons' zoom and fit: the same moves, glided (`.pz-glide-*`, panels.css). */
  glideIn(): void;
  glideOut(): void;
  glideFit(): void;
  /** The stage is about to change size (Source, the shared strip): where the drawing is now. */
  rectBefore(): DOMRect | null;
  /** After it did: start the drawing where it was (`rectBefore`) and glide it to its fitted place
   *  (or, once the visitor has panned or zoomed, keep it where it was on screen). */
  refitFrom(was: DOMRect | null): void;
}

/**
 * @param viewport  the clipping box (overflow: clip, position: relative)
 * @param stage     the transformed wrapper holding the <svg>
 */
export function createPanZoom(viewport: HTMLElement, stage: HTMLElement, overlay?: HTMLElement): PanZoom {
  let scale = 1;
  let tx = 0;
  let ty = 0;
  let contentW = 1;
  let contentH = 1;
  let userAdjusted = false; // once the user pans/zooms, don't auto-refit on resize
  // The part of the content its first view frames (card SR4c): the drawing of a plan on a sheet,
  // or null for the whole content. `framed` until FIT is pressed, which fits the whole content
  // and makes every later automatic fit (a resize, a stage that changed size) fit it whole too.
  let frame: ContentRect | null = null;
  let framed = true;

  // The view `reveal` moved away from, until it is gone back to or the visitor moves the view.
  // `held`: what picks the view while a part is held in it (none: nothing is, or the hand let go).
  // `home`: where a glide is taking the view (back to the one left, to a fit, or to a button's zoom).
  type Left = ViewTransform & { userAdjusted: boolean };
  let before: Left | null = null;
  let held: Parameters<PanZoom["reveal"]>[0] | null = null;
  let home: Left | null = null;
  // The stage's size the page last fitted the view to: 0 when a fit is still owed, for a new plan or
  // for a view given back while the drawing was hidden.
  let fitW = 0;
  let fitH = 0;

  // The transform set last, and the one a glide started from at rest until it has moved off it.
  let drawn = "";
  let from: string | null = null;
  const apply = () => {
    drawn = `translate(${tx}px, ${ty}px) scale(${scale})`;
    stage.style.transform = drawn;
    // refitFrom lays out the start and sets the destination in the same task.
    // The persistent overlay must get both writes, even while it is empty.
    if (overlay) overlay.style.transform = drawn;
    if (!gliding) return;
    // A glide to where the drawing stands runs no transition, so nothing would ever end it.
    if (drawn === from) landed();
    else landedIfStill();
    from = null;
  };

  // ---- glides (the buttons, a stage that changed size) ----
  // A glide is a CSS transition on the stage's transform (`.pz-glide-fast` / `.pz-glide-base`).
  // The hand always wins: a wheel or a press mid-glide reads where the drawing is on screen into
  // the view state and drops the class, so the pan or zoom goes on from there. Wheel, drag and
  // pinch themselves never glide. No glide under reduced motion.
  const GLIDES = ["pz-glide-fast", "pz-glide-base"];
  const reduced = () =>
    typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches === true;
  let gliding = false;
  const glide = (cls: string) => {
    if (reduced()) return;
    stage.classList.remove(...GLIDES);
    stage.classList.add(cls);
    if (!gliding) from = drawn;
    gliding = true;
  };
  const settle = () => {
    home = null;
    if (!gliding) return;
    gliding = false;
    if (typeof getComputedStyle === "function" && typeof DOMMatrix === "function") {
      const m = new DOMMatrix(getComputedStyle(stage).transform);
      if (m.a > 0) {
        scale = m.a;
        tx = m.e;
        ty = m.f;
      }
    }
    stage.classList.remove(...GLIDES);
    apply();
  };
  // The stage is a `will-change: transform` layer, which an engine rasters once at the scale it
  // had and then only scales: a glide from the whole sheet to its drawing (`setFrame`, about 1.6
  // times closer for an A3 sheet) would leave the drawing a blurred enlargement. Dropping the hint
  // for a frame makes the engine paint it again at the scale it now has (card SR4c).
  let rerasterAfterGlide = false;
  const reraster = () => {
    stage.style.willChange = "auto";
    void stage.offsetWidth;
    requestAnimationFrame(() => {
      stage.style.willChange = "";
    });
  };
  const landed = () => {
    gliding = false;
    home = null;
    stage.classList.remove(...GLIDES);
    if (rerasterAfterGlide) {
      rerasterAfterGlide = false;
      reraster();
    }
  };
  /** The browser runs no transition for a move too small to see, nor for one turned back as it
   *  begins, and drops the one of a stage that gets hidden. None of them says `transitionend`. */
  const landedIfStill = () => {
    if (!gliding || typeof stage.getAnimations !== "function") return;
    if (!stage.getAnimations().some((a) => (a as CSSTransition).transitionProperty === "transform")) landed();
  };
  stage.addEventListener?.("transitionend", (e) => {
    if (e.target === stage && e.propertyName === "transform") landed();
  });
  stage.addEventListener?.("transitioncancel", (e) => {
    if (e.target === stage && e.propertyName === "transform") landedIfStill();
  });

  /** Fit the whole content, or its frame (the first view), and mark the view as the page's own. */
  const fitTo = (whole: boolean) => {
    const vw = viewport.clientWidth;
    const vh = viewport.clientHeight;
    const next = !whole && frame ? fitRectTransform(vw, vh, frame) : fitTransform(vw, vh, contentW, contentH);
    if (!next) {
      fitW = 0; // the stage is hidden: owed
      return;
    }
    scale = next.scale;
    tx = next.tx;
    ty = next.ty;
    fitW = vw;
    fitH = vh;
    userAdjusted = false;
    before = null;
    apply();
    home = gliding ? { scale, tx, ty, userAdjusted } : null;
  };
  /** The automatic fit: the first view (the frame) until FIT is pressed, the whole content after. */
  const viewFit = () => fitTo(!framed);
  /** The FIT button's fit: the whole content, from now on. */
  const fit = () => {
    framed = false;
    held = null;
    fitTo(true);
  };

  // Zoom keeping the point (px,py) — in viewport pixels — fixed on screen.
  const zoomAt = (nextScale: number, px: number, py: number) => {
    const next = zoomAtTransform({ scale, tx, ty }, nextScale, px, py);
    scale = next.scale;
    tx = next.tx;
    ty = next.ty;
    userAdjusted = true;
    before = null;
    held = null;
    apply();
    home = gliding ? { scale, tx, ty, userAdjusted } : null;
  };

  const zoomCenter = (factor: number) => {
    if (before) settle(); // a reveal still gliding stops here, as for the wheel
    zoomAt(scale * factor, viewport.clientWidth / 2, viewport.clientHeight / 2);
  };

  // ---- wheel zoom (toward the cursor) ----
  viewport.addEventListener(
    "wheel",
    (e) => {
      // Scrolling a panel should leave the drawing at its current zoom.
      if ((e.target as Element | null)?.closest(".room-card, .knobs, .checks, .knobs-tip")) return;
      e.preventDefault();
      settle();
      const rect = viewport.getBoundingClientRect();
      const factor = Math.exp(-e.deltaY * 0.0015);
      zoomAt(scale * factor, e.clientX - rect.left, e.clientY - rect.top);
    },
    { passive: false },
  );

  // ---- pointer drag (pan) + two-pointer pinch (zoom) ----
  const pointers = new Map<number, { x: number; y: number }>();
  let pinchPrev: { dist: number; mx: number; my: number } | null = null;

  const onDown = (e: PointerEvent) => {
    // Ignore clicks that originate on the floating toolbar buttons.
    if ((e.target as Element | null)?.closest(".pz-toolbar, .room-card, .room-index, .knobs, .checks, .knobs-tip"))
      return;
    settle();
    viewport.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    viewport.classList.add("pz-grabbing");
    if (pointers.size === 2) pinchPrev = null;
  };

  const onMove = (e: PointerEvent) => {
    if (!pointers.has(e.pointerId)) return;
    const prev = pointers.get(e.pointerId)!;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (pointers.size === 1) {
      tx += e.clientX - prev.x;
      ty += e.clientY - prev.y;
      userAdjusted = true;
      before = null;
      held = null;
      apply();
    } else if (pointers.size === 2) {
      const pts = [...pointers.values()];
      const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      const rect = viewport.getBoundingClientRect();
      const mx = (pts[0].x + pts[1].x) / 2 - rect.left;
      const my = (pts[0].y + pts[1].y) / 2 - rect.top;
      if (pinchPrev) {
        if (pinchPrev.dist > 0) zoomAt(scale * (dist / pinchPrev.dist), mx, my);
        tx += mx - pinchPrev.mx;
        ty += my - pinchPrev.my;
        apply();
      }
      pinchPrev = { dist, mx, my };
    }
  };

  const onUp = (e: PointerEvent) => {
    pointers.delete(e.pointerId);
    if (pointers.size < 2) pinchPrev = null;
    if (pointers.size === 0) viewport.classList.remove("pz-grabbing");
  };

  viewport.addEventListener("pointerdown", onDown);
  viewport.addEventListener("pointermove", onMove);
  viewport.addEventListener("pointerup", onUp);
  viewport.addEventListener("pointercancel", onUp);

  // Re-fit on container resize unless the user has taken manual control. What a reveal brought into
  // view over the page's own fit is brought there again, over the new one.
  if (typeof ResizeObserver !== "undefined") {
    new ResizeObserver(() => {
      if (userAdjusted) return;
      if (!held) return viewFit();
      const vw = viewport.clientWidth;
      const vh = viewport.clientHeight;
      if (!vw || !vh || (vw === fitW && vh === fitH)) return;
      settle();
      viewFit();
      revealed(held);
    }).observe(viewport);
  }

  /** Move to the view `to` picks from this one, remembering this one; false when it keeps it. */
  const revealed = (to: NonNullable<typeof held>): boolean => {
    const next = to({ scale, tx, ty }, viewport.clientWidth, viewport.clientHeight);
    if (!next) return false;
    before ??= { scale, tx, ty, userAdjusted };
    home = null;
    ({ scale, tx, ty } = next);
    apply();
    return true;
  };

  /** Set the content's natural size (px); `refit` fits it to its first view, else preserves view. */
  const setContent = (w: number, h: number, refit: boolean, nextFrame: ContentRect | null = null) => {
    contentW = w || 1;
    contentH = h || 1;
    if (refit) {
      // A new plan lands in its place at once: settle any glide first (no move from the old one).
      settle();
      frame = nextFrame;
      framed = true;
      // The page's own view, whatever was done to the last plan's; on a hidden stage its fit is owed.
      userAdjusted = false;
      before = null;
      held = null;
      fitW = 0;
      viewFit();
    } else apply();
  };

  const swapContent = (map: PageMap | null) => {
    // A glide ends where it was going: the view the new page is laid under is that one.
    if (gliding) landed();
    const next = map && alignedTransform({ scale, tx, ty }, map);
    if (!next || next.scale !== clampScale(next.scale)) return setContent(contentW, contentH, true);
    ({ scale, tx, ty } = next);
    if (before) before = alignedTransform(before, map);
    if (frame) {
      const k = 1 / map.ratio;
      frame = { x: (frame.x - map.dx) * k, y: (frame.y - map.dy) * k, w: frame.w * k, h: frame.h * k };
    }
    held = null; // what it held in view was a part of the old page
    apply();
  };

  const setFrame = (nextFrame: ContentRect | null) => {
    frame = nextFrame;
    if (!framed || userAdjusted || before || !nextFrame) return;
    if (!viewport.clientWidth || !viewport.clientHeight) return viewFit(); // hidden: owed, and no glide
    glide("pz-glide-base");
    viewFit();
    // Painted again at the frame's scale once there: after the glide, or at once with no glide.
    if (gliding) rerasterAfterGlide = true;
    else reraster();
  };

  const svgRect = (): DOMRect | null => {
    const r = stage.querySelector?.("svg")?.getBoundingClientRect();
    return r && r.width > 0 ? r : null;
  };

  return {
    fit,
    reset: fit,
    setContent,
    swapContent,
    setFrame,
    refit: viewFit,
    currentFrame: () => frame,
    reveal(to) {
      const back = home; // on its way there: that is the view left, not a point on the way
      settle();
      if (!userAdjusted && (viewport.clientWidth !== fitW || viewport.clientHeight !== fitH)) viewFit();
      else if (back) ({ scale, tx, ty } = back);
      held = to;
      glide("pz-glide-base");
      if (!revealed(to)) apply();
      if (!before && gliding) home = { scale, tx, ty, userAdjusted };
    },
    unreveal() {
      held = null;
      if (!before) return;
      settle();
      const was = before;
      before = null;
      // Nothing glides on a hidden stage: the view is put back, or its fit is owed (`fitTo`).
      if (viewport.clientWidth && viewport.clientHeight) glide("pz-glide-base");
      if (was.userAdjusted) {
        ({ scale, tx, ty } = was);
        apply();
      } else viewFit(); // the page's own view: at the stage's size now
      if (gliding) home = { scale, tx, ty, userAdjusted };
    },
    forgetReveal() {
      before = null; // the view stays where it is, until a resize fits the page's own again
      held = null;
    },
    zoomIn: () => zoomCenter(1.25),
    zoomOut: () => zoomCenter(0.8),
    glideIn: () => {
      glide("pz-glide-fast");
      zoomCenter(1.25);
    },
    glideOut: () => {
      glide("pz-glide-fast");
      zoomCenter(0.8);
    },
    glideFit: () => {
      glide("pz-glide-base");
      fit();
    },
    rectBefore: () => (reduced() ? null : svgRect()),
    refitFrom(was) {
      if (!was || !viewport.clientWidth || !viewport.clientHeight) return;
      const going = home;
      settle();
      const vr = viewport.getBoundingClientRect();
      const start = transformForRect(was, vr.left, vr.top, contentW);
      if (!start) return;
      const back = held;
      // The stage's corner moved under the drawing: a view of the visitor's own to go back to, or on
      // its way there, moves with it.
      const shifted = (v: Left): Left => ({ ...v, tx: v.tx + start.tx - tx, ty: v.ty + start.ty - ty });
      if (userAdjusted && before) before = shifted(before);
      const there = userAdjusted && going ? shifted(going) : null;
      scale = start.scale;
      tx = start.tx;
      ty = start.ty;
      apply(); // where it was, with no transition
      if (userAdjusted && !there) return; // a panned or zoomed view stays where the visitor put it on screen
      void stage.offsetWidth; // the start is drawn before the glide begins
      glide("pz-glide-base");
      if (there) {
        ({ scale, tx, ty } = there);
        apply();
        if (gliding) home = there;
        return;
      }
      viewFit();
      if (!back) return;
      glide("pz-glide-base"); // what a reveal brought into view stays in it
      if (!revealed(back)) apply();
    },
  };
}
