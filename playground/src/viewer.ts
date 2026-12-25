/**
 * Shared SVG-into-stage helper for the pan/zoom preview. Injects an SVG string
 * into `stage`, gives it a definite pixel size from its `viewBox` (so the stage
 * has real dimensions to fit), and hands the size to the pan/zoom controller.
 * Used by both the main playground and the chrome-less embed page.
 */
import type { PanZoom } from "./pan-zoom.js";
import { pageMap, parseViewBox, stageBox } from "./stage-size.js";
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
 * Whether each drawing on a stage is a sheet (a plan on `paper`). Its root says so with a size in
 * millimetres, which the stage's pixel size replaces, so it is noted here before that.
 */
const onPaper = new WeakMap<Element, boolean>();

/** Note whether `el`, a drawing put on a stage by other means (`adopt`), is a sheet. */
export function notePaper(el: Element, paper: boolean): void {
  onPaper.set(el, paper);
}

/** A sheet's root carries its paper size (`width="297mm"`); a plan with no `paper` carries none. */
const isSheetRoot = (el: Element): boolean =>
  /mm$/.test(el.getAttribute("width") ?? "") && /mm$/.test(el.getAttribute("height") ?? "");

/** The page a drawing on the stage is, for {@link pageMap}; null without a usable viewBox. */
const pageOf = (el: Element | null | undefined) => {
  const viewBox = parseViewBox(el?.getAttribute("viewBox"));
  return el && viewBox ? { viewBox, paper: onPaper.get(el) === true } : null;
};

/**
 * Put `svg` on the stage. `refit` fits it to its first view: the whole drawing, or, when the new
 * drawing has the very viewBox of the one it replaces (the same sheet re-fitted, as when the editor
 * opens beside it), the part the old one framed (card SR4c), until the worker says otherwise.
 * `page` (without `refit`): the drawing is another page of the document on the stage (a storey), so
 * the view keeps every plan point where it was, or fits the new page when the two cannot be laid
 * over each other (card RM9.214, `pageMap`).
 */
export function showSvgInStage(stage: HTMLElement, pz: PanZoom, svg: string, refit: boolean, page = false): void {
  const old = stage.querySelector("svg");
  const before = old?.getAttribute("viewBox");
  const was = pageOf(old);
  const el = sanitizeSvg(svg);
  stage.replaceChildren(...(el ? [el] : []));
  const viewBox = el?.getAttribute("viewBox");
  const { w, h } = sizeFromViewBox(viewBox);
  if (el) {
    notePaper(el, isSheetRoot(el));
    el.setAttribute("width", String(w));
    el.setAttribute("height", String(h));
  }
  if (page && !refit) pz.swapContent(w, h, pageMap(was, pageOf(el)));
  else pz.setContent(w, h, refit, refit && viewBox && viewBox === before ? pz.currentFrame() : null);
}
