/**
 * The viewer's pan, zoom and framing, apart from the MCP App handshake so a test can drive it.
 *
 * Framing has two modes. In AUTO the drawing is framed exactly as the Fit button frames it, on a
 * result and again whenever the stage changes size (a ResizeObserver, never a timer: a result can
 * arrive before the card has a size, and the card can shrink afterwards). A pan or a zoom hands the
 * view to the user (MANUAL) and it is kept until Fit is pressed, which is AUTO again.
 *
 * What Fit frames: a drawing on a paper sheet (its `width` in millimetres) is framed by the PLAN, not
 * by the whole page, so a plan on an A3 sheet fills the card. The compiler's facts (`aiaLayer()`,
 * `src/scene.ts`): every drawn layer is a top-level `<g id>` (`A-FLOR`, `A-WALL`, `A-ANNO-TEXT`,
 * `A-ANNO-DIMS`, `A-ROOF`, the site layers `C-PROP`, `L-SITE`, `L-PLNT`, ...); the sheet's north
 * arrow, scale bar and title block are top-level `<g>` with no id, and its note a bare `<text>`;
 * `A-ANNO` holds the schedules and legend but also the plan's opening tags, section marks and
 * routes. A layer's further groups have ids of their own (`A-ANNO-2`) and its name as `inkscape:label`. So
 * the plan is the union of the id'd groups except `A-ANNO`'s, extended by the children of those that
 * touch it (one pass). A layer that cannot be measured (no `getBBox`, a throw, an
 * empty box) is skipped; the drawing is framed whole, as a drawing with no paper always is, only
 * when nothing can be measured.
 */

export interface ViewParts {
  stage: HTMLElement;
  canvas: HTMLElement;
  /** Called when the Text button turns text mode on or off (the page words its status line). */
  onText?: (on: boolean) => void;
}

export interface View {
  /** Show a drawing and frame it (auto), as the first connect and every later result do. */
  show(svg: SVGSVGElement): void;
  /** Take the drawing away and hide the stage (a new call's input: nothing of the old one stays). */
  clear(): void;
  /** The Fit button: frame the drawing now and keep framing it as the stage changes size. */
  fit(): void;
  readonly auto: boolean;
  /** Text mode is on: labels select, a drag does not pan. */
  readonly text: boolean;
  readonly state: { scale: number; x: number; y: number };
}

const DEFAULT_MIN_SCALE = 0.0005;
const ZOOM_OUT = 0.8;

/** CSS pixels per unit of an SVG length. */
const UNIT_PX: Record<string, number> = { "": 1, px: 1, mm: 96 / 25.4, cm: 96 / 2.54, in: 96, pt: 96 / 72, pc: 16 };
/** The unit a length attribute names ("420mm" is "mm", "420" is ""). */
const unitOf = (v: string): string => {
  const t = v.trim().toLowerCase();
  let i = t.length;
  while (i > 0 && t.charCodeAt(i - 1) >= 97 && t.charCodeAt(i - 1) <= 122) i--;
  return t.slice(i);
};
/** An SVG length attribute in CSS pixels; NaN when absent or in a unit this does not know. */
const lengthPx = (v: string | null): number => {
  const k = UNIT_PX[unitOf(v ?? "")];
  return k === undefined ? Number.NaN : Number.parseFloat(v ?? "") * k;
};

type Box = { x: number; y: number; w: number; h: number };

/** An element's `getBBox()` as a box; undefined when the browser cannot measure it or it is empty. */
function measure(e: Element): Box | undefined {
  try {
    const b = (e as SVGGraphicsElement).getBBox();
    return b.width > 0 || b.height > 0 ? { x: b.x, y: b.y, w: b.width, h: b.height } : undefined;
  } catch {
    return undefined;
  }
}
const union = (a: Box | undefined, b: Box): Box =>
  a
    ? {
        x: Math.min(a.x, b.x),
        y: Math.min(a.y, b.y),
        w: Math.max(a.x + a.w, b.x + b.w) - Math.min(a.x, b.x),
        h: Math.max(a.y + a.h, b.y + b.h) - Math.min(a.y, b.y),
      }
    : b;
const touches = (a: Box, b: Box) => a.x <= b.x + b.w && b.x <= a.x + a.w && a.y <= b.y + b.h && b.y <= a.y + a.h;

/** The plan's box in the drawing's own units, when it is on a paper sheet and its layers can be measured. */
function planBox(svg: SVGSVGElement): Box | undefined {
  const unit = unitOf(svg.getAttribute("width") ?? "");
  if (unit === "" || unit === "px") return undefined;
  let plan: Box | undefined;
  const anno: Element[] = [];
  for (const g of Array.from(svg.children)) {
    if (g.tagName !== "g" || !g.id) continue;
    if ((g.getAttribute("inkscape:label") ?? g.id) === "A-ANNO") {
      for (const e of Array.from(g.children)) anno.push(e);
    } else {
      const b = measure(g);
      if (b) plan = union(plan, b);
    }
  }
  if (!plan) return undefined;
  const layers = plan;
  for (const e of anno) {
    const b = measure(e);
    if (b && touches(layers, b)) plan = union(plan, b);
  }
  return plan;
}

export function createView({ stage, canvas, onText }: ViewParts): View {
  const win = stage.ownerDocument.defaultView as Window & typeof globalThis;
  const state = { scale: 1, x: 0, y: 0 };
  let region: Box | undefined;
  let minScale = DEFAULT_MIN_SCALE;
  const clamp = (v: number, floor = minScale) => Math.min(40, Math.max(floor, v));
  let auto = true;
  let drag: { id: number; x: number; y: number } | undefined;

  const apply = () => {
    canvas.style.transform = `translate(${state.x}px, ${state.y}px) scale(${state.scale})`;
  };
  const manual = () => {
    auto = false;
  };

  /** The region to fit in the element's own pixels: all of it, or the plan on a paper sheet. */
  function measureRegion(svg: SVGSVGElement): Box {
    const dim = (a: "width" | "height") =>
      svg[a]?.baseVal?.value || lengthPx(svg.getAttribute(a)) || svg.getBoundingClientRect()[a] / state.scale || 1;
    const w = dim("width");
    const h = dim("height");
    const plan = planBox(svg);
    const vb = svg
      .getAttribute("viewBox")
      ?.trim()
      .split(/[\s,]+/)
      .map(Number);
    if (plan && vb && vb.length === 4 && vb[2]! > 0 && vb[3]! > 0 && vb.every(Number.isFinite)) {
      const kx = w / vb[2]!;
      const ky = h / vb[3]!;
      return { x: (plan.x - vb[0]!) * kx, y: (plan.y - vb[1]!) * ky, w: plan.w * kx, h: plan.h * ky };
    }
    return { x: 0, y: 0, w, h };
  }

  function frame(): void {
    const sw = stage.clientWidth;
    const sh = stage.clientHeight;
    if (!(sw > 0) || !(sh > 0)) return;
    if (auto) {
      const svg = canvas.querySelector("svg");
      if (!svg) return;
      region = measureRegion(svg);
    }
    // Manual resize needs only the new limit. Reuse the region measured at the last Fit.
    if (!region) return;
    const { x: rx, y: ry, w: rw, h: rh } = region;
    // Keep the usual floor unless it would block Fit or the first step out from Fit.
    const fitScale = Math.min(sw / rw, sh / rh) * 0.95;
    const stepOut = fitScale * ZOOM_OUT;
    minScale = stepOut > 0 ? Math.min(DEFAULT_MIN_SCALE, stepOut) : DEFAULT_MIN_SCALE;
    if (!auto) return;
    state.scale = clamp(fitScale);
    state.x = (sw - rw * state.scale) / 2 - rx * state.scale;
    state.y = (sh - rh * state.scale) / 2 - ry * state.scale;
    apply();
  }

  function zoomAt(px: number, py: number, factor: number): void {
    // A wider stage can raise the floor above the user's scale. Never zoom in on Zoom out.
    const next = clamp(state.scale * factor, Math.min(minScale, state.scale));
    state.x = px - (px - state.x) * (next / state.scale);
    state.y = py - (py - state.y) * (next / state.scale);
    state.scale = next;
    manual();
    apply();
  }
  const centre = () => [stage.clientWidth / 2, stage.clientHeight / 2] as const;

  const fit = () => {
    auto = true;
    win.getSelection()?.removeAllRanges();
    frame();
  };

  // A result before the card has a size frames nothing (a zero stage would clamp the scale to its
  // floor); the observer's first non-empty size does it. A size change reframes only in auto.
  if (typeof win.ResizeObserver === "function") {
    new win.ResizeObserver(frame).observe(stage);
  }

  stage.addEventListener(
    "wheel",
    (e) => {
      e.preventDefault();
      const r = stage.getBoundingClientRect();
      zoomAt(e.clientX - r.left, e.clientY - r.top, Math.exp(-e.deltaY * 0.0015));
    },
    { passive: false },
  );

  // Text on the drawing is not selectable by dragging: a pan must not select a label, and a
  // selection left from before (Fit leaves it highlighted) is cleared by the next press. The CSS
  // `user-select: none` on the stage is the first line; `selectstart` covers an engine that
  // ignores it. The Text button turns it all off for someone who wants to copy a label.
  const textMode = () => stage.dataset.text === "on";
  stage.addEventListener("selectstart", (e) => {
    if (!textMode()) e.preventDefault();
  });
  stage.addEventListener("pointerdown", (e) => {
    if ((e.target as HTMLElement).closest("button") || textMode()) return;
    win.getSelection()?.removeAllRanges();
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
    stage.setPointerCapture?.(e.pointerId);
  });
  stage.addEventListener("pointermove", (e) => {
    if (!drag || drag.id !== e.pointerId) return;
    const dx = e.clientX - drag.x;
    const dy = e.clientY - drag.y;
    if (dx === 0 && dy === 0) return;
    state.x += dx;
    state.y += dy;
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
    manual();
    apply();
  });
  const endDrag = () => {
    drag = undefined;
  };
  stage.addEventListener("pointerup", endDrag);
  stage.addEventListener("pointercancel", endDrag);

  const byId = (id: string) => stage.ownerDocument.getElementById(id);
  byId("zoom-in")?.addEventListener("click", () => zoomAt(...centre(), 1.25));
  byId("zoom-out")?.addEventListener("click", () => zoomAt(...centre(), ZOOM_OUT));
  byId("fit")?.addEventListener("click", fit);
  const text = byId("text");
  text?.addEventListener("click", () => {
    const on = !textMode();
    stage.dataset.text = on ? "on" : "off";
    text.setAttribute("aria-pressed", String(on));
    win.getSelection()?.removeAllRanges();
    onText?.(on);
  });
  stage.tabIndex = 0;
  stage.addEventListener("keydown", (e) => {
    if (e.key === "+" || e.key === "=") zoomAt(...centre(), 1.25);
    else if (e.key === "-") zoomAt(...centre(), ZOOM_OUT);
    else if (e.key === "0") fit();
  });

  return {
    show(svg) {
      canvas.replaceChildren(svg);
      stage.hidden = false;
      fit();
    },
    clear() {
      win.getSelection()?.removeAllRanges();
      region = undefined;
      canvas.replaceChildren();
      stage.hidden = true;
    },
    fit,
    get auto() {
      return auto;
    },
    get text() {
      return textMode();
    },
    state,
  };
}
