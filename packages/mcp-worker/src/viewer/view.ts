/**
 * The viewer's pan, zoom and framing, apart from the MCP App handshake so a test can drive it.
 *
 * Framing has two modes. In AUTO the drawing is framed exactly as the Fit button frames it, on a
 * result and again whenever the stage changes size (a ResizeObserver, never a timer: a result can
 * arrive before the card has a size, and the card can shrink afterwards). A pan or a zoom hands the
 * view to the user (MANUAL) and it is kept until Fit is pressed, which is AUTO again.
 */

export interface ViewParts {
  stage: HTMLElement;
  canvas: HTMLElement;
}

export interface View {
  /** Show a drawing and frame it (auto), as the first connect and every later result do. */
  show(svg: SVGSVGElement): void;
  /** The Fit button: frame the drawing now and keep framing it as the stage changes size. */
  fit(): void;
  readonly auto: boolean;
  readonly state: { scale: number; x: number; y: number };
}

// Drawings are in millimetres (a 10 m plan is 10,000 units), so the floor is far below 1.
const clamp = (v: number) => Math.min(40, Math.max(0.0005, v));

export function createView({ stage, canvas }: ViewParts): View {
  const win = stage.ownerDocument.defaultView as Window & typeof globalThis;
  const state = { scale: 1, x: 0, y: 0 };
  let auto = true;
  let drag: { id: number; x: number; y: number } | undefined;

  const apply = () => {
    canvas.style.transform = `translate(${state.x}px, ${state.y}px) scale(${state.scale})`;
  };
  const manual = () => {
    auto = false;
  };

  /** Frames the drawing in the stage; false when there is nothing to frame yet (no drawing, no size). */
  function frame(): boolean {
    const svg = canvas.querySelector("svg");
    const sw = stage.clientWidth;
    const sh = stage.clientHeight;
    if (!svg || !(sw > 0) || !(sh > 0)) return false;
    const dim = (a: "width" | "height") =>
      svg[a]?.baseVal?.value ||
      Number.parseFloat(svg.getAttribute(a) ?? "") ||
      svg.getBoundingClientRect()[a] / state.scale ||
      1;
    const w = dim("width");
    const h = dim("height");
    state.scale = clamp(Math.min(sw / w, sh / h) * 0.95);
    state.x = (sw - w * state.scale) / 2;
    state.y = (sh - h * state.scale) / 2;
    apply();
    return true;
  }

  function zoomAt(px: number, py: number, factor: number): void {
    const next = clamp(state.scale * factor);
    state.x = px - (px - state.x) * (next / state.scale);
    state.y = py - (py - state.y) * (next / state.scale);
    state.scale = next;
    manual();
    apply();
  }
  const centre = () => [stage.clientWidth / 2, stage.clientHeight / 2] as const;

  const fit = () => {
    auto = true;
    frame();
  };

  // A result before the card has a size frames nothing (a zero stage would clamp the scale to its
  // floor); the observer's first non-empty size does it. A size change reframes only in auto.
  if (typeof win.ResizeObserver === "function") {
    new win.ResizeObserver(() => {
      if (auto) frame();
    }).observe(stage);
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
  byId("zoom-out")?.addEventListener("click", () => zoomAt(...centre(), 0.8));
  byId("fit")?.addEventListener("click", fit);
  const text = byId("text");
  text?.addEventListener("click", () => {
    const on = !textMode();
    stage.dataset.text = on ? "on" : "off";
    text.setAttribute("aria-pressed", String(on));
    if (on) win.getSelection()?.removeAllRanges();
  });
  stage.tabIndex = 0;
  stage.addEventListener("keydown", (e) => {
    if (e.key === "+" || e.key === "=") zoomAt(...centre(), 1.25);
    else if (e.key === "-") zoomAt(...centre(), 0.8);
    else if (e.key === "0") fit();
  });

  return {
    show(svg) {
      canvas.replaceChildren(svg);
      stage.hidden = false;
      win.getSelection()?.removeAllRanges();
      fit();
    },
    fit,
    get auto() {
      return auto;
    },
    state,
  };
}
