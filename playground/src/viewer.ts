/**
 * Shared SVG-into-stage helper for the pan/zoom preview. Injects an SVG string
 * into `stage`, gives it a definite pixel size from its `viewBox` (so the stage
 * has real dimensions to fit), and hands the size to the pan/zoom controller.
 * Used by both the main playground and the chrome-less embed page.
 */
import type { PanZoom } from "./pan-zoom.js";
import { stageBox } from "./stage-size.js";
import { sanitizeSvg } from "./svg-sanitize.js";

/** Fallback stage size for an SVG with no usable `viewBox`. */
export const DEFAULT_STAGE_SIZE = { w: 800, h: 600 } as const;

/**
 * The explicit pixel size to stamp on a compiled SVG, read from its `viewBox`.
 *
 * A compiled plan carries a `viewBox` but no `width`/`height`, so without this it
 * would size itself to whatever the (transformed, zero-height) stage happens to
 * be. The size is the viewBox's shape with its longer side at most
 * `STAGE_MAX_SIDE` px (`stageBox`, stage-size.js): a sheet's viewBox is in
 * millimetres, tens of thousands of units a side. Anything that isn't four
 * numbers with a positive, finite width AND height — missing, malformed,
 * negative, `NaN`, `Infinity` — falls back to {@link DEFAULT_STAGE_SIZE} rather than propagating a
 * bad number into the pan/zoom transform.
 */
export function sizeFromViewBox(viewBox: string | null | undefined): { w: number; h: number } {
  if (viewBox) {
    const p = viewBox.split(/[\s,]+/).map(Number);
    if (p.length === 4 && p[2] > 0 && p[3] > 0 && Number.isFinite(p[2]) && Number.isFinite(p[3]))
      return stageBox(p[2], p[3]);
  }
  return { w: DEFAULT_STAGE_SIZE.w, h: DEFAULT_STAGE_SIZE.h };
}

/**
 * Put `svg` on the stage. `refit` fits it to its first view: the whole drawing, or, when the new
 * drawing has the very viewBox of the one it replaces (the same sheet re-fitted, as when the editor
 * opens beside it), the part the old one framed (card SR4c), until the worker says otherwise.
 */
export function showSvgInStage(stage: HTMLElement, pz: PanZoom, svg: string, refit: boolean): void {
  const before = stage.querySelector("svg")?.getAttribute("viewBox");
  const el = sanitizeSvg(svg);
  stage.replaceChildren(...(el ? [el] : []));
  performance.mark("rm9198:replaced"); // RM9198-TEMP
  const viewBox = el?.getAttribute("viewBox");
  const { w, h } = sizeFromViewBox(viewBox);
  if (el) {
    el.setAttribute("width", String(w));
    el.setAttribute("height", String(h));
  }
  pz.setContent(w, h, refit, refit && viewBox && viewBox === before ? pz.currentFrame() : null);
  performance.mark("rm9198:content"); // RM9198-TEMP
}
