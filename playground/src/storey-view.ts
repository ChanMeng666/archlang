/**
 * Another storey of the plan on screen, drawn under the same view (card RM9.214): a stair and the
 * walls round it stay under the same pixels. Each storey is its own page, whose viewBox starts at
 * its own plan point (`riverside-house`: (-7650, -10127.5) and (-7762.5, -12750)), so a view kept as
 * it was moved the drawing by the difference.
 *
 * Only the main page's preview loads this (`preview.ts`): the embed page draws one page, and its
 * path carries none of it.
 */
import type { PageMap, PanZoom } from "./pan-zoom.js";
import { stageBox } from "./stage-size.js";
import { parseViewBox, stageFrame } from "./stage-frame.js";
import { showSvgInStage, sizeFromViewBox } from "./viewer.js";

/**
 * A drawing on the stage: its viewBox (the page, in plan millimetres) and what it is drawn on.
 * `sheet`: the `n` of a sheet at `1:n` (a plan on `paper`), `null` for no paper, and `undefined` for
 * a sheet whose scale the page does not say (the drawing built into the page, which carries the
 * stage's px size in place of its paper size).
 */
export interface Page {
  x: number;
  y: number;
  w: number;
  h: number;
  sheet?: number | null;
}

/**
 * How the page `after` lies over the page `before` it replaces on the stage: another storey of the
 * same document. Every drawing's viewBox is its page in plan millimetres, so a plan point is drawn
 * at its own coordinates on both, and the two differ only in the viewBox's corner and size (a
 * sheet grows past its paper where the drawing does) and, with the size, in px per unit
 * (`stageBox`). The result maps the new stage box's px to the old one's:
 * `old = ratio × new + (dx, dy)`.
 *
 * Null when the two cannot be laid over each other, and the caller fits the new page instead of
 * guessing from where its frame sits: a page is missing; one is on `paper` and the other is not; or
 * both are and their scales differ (a sheet's scale is its viewBox's width over its root's width in
 * millimetres). A sheet whose scale is not known is taken at the other's: the caller says the two
 * are one document, which has one scale.
 */
export function pageMap(a: Page | null | undefined, b: Page | null | undefined): PageMap | null {
  // `a.sheet - b.sheet` is NaN where either is not known, and the two are then taken as one scale.
  if (!a || !b || (a.sheet === null) !== (b.sheet === null) || Math.abs(a.sheet! - b.sheet!) > 1e-4 * b.sheet!)
    return null;
  const k = stageBox(a.w, a.h).w / a.w;
  return { ratio: (k * b.w) / stageBox(b.w, b.h).w, dx: (b.x - a.x) * k, dy: (b.y - a.y) * k };
}

/** The page each drawing put on a stage here is; one put there by other means is no page. */
const pages = new WeakMap<Element, Page | null>();

/**
 * Put `svg` on the stage (viewer.ts `showSvgInStage`). `storey` (without `refit`): it is another
 * storey of the plan on the stage, so the view keeps every plan point where it was, or fits the new
 * page when the two cannot be laid over each other ({@link pageMap}).
 */
export function showPage(stage: HTMLElement, pz: PanZoom, svg: string, refit: boolean, storey: boolean): void {
  const old = stage.querySelector("svg");
  showSvgInStage(stage, pz, svg, refit);
  const el = stage.querySelector("svg");
  if (!el) return;
  // A sheet's root carries its paper size (`width="297mm"`, src/backends/svg.ts), which the stage's px
  // size has replaced on the element: its scale is its viewBox's width over that.
  const box = parseViewBox(el.getAttribute("viewBox"));
  const mm = /^<svg[^>]* width="([\d.]+)mm"/.exec(svg);
  const now = box && { ...box, sheet: mm ? box.w / +mm[1]! : null };
  pages.set(el, now);
  // The new page is on the stage under the view as it was; nothing is painted before it is laid under it.
  if (storey && !refit) pz.swapContent(pageMap(old && pages.get(old), now));
}

/**
 * Take over the drawing built into the page (`svg[data-prerendered]`, scripts/gen-static.mjs):
 * size it from its viewBox and fit it, so it pans and zooms before the compiler has loaded, and
 * drop what only the no-script page needs, so it is the element the live render would draw.
 * False when the stage holds no such drawing.
 */
export function adoptInStage(stage: HTMLElement, pz: PanZoom): boolean {
  const el = stage.querySelector("svg[data-prerendered]");
  if (!el) return false;
  // The build-time fit (panels.css) gives way to the pan/zoom transform, which fits the
  // same box the same way (FIT_PAD), so the drawing does not move.
  el.removeAttribute("data-prerendered");
  el.removeAttribute("style");
  // The role and name are for a reader with no script (gen-static); the live render's root
  // carries neither (a11y off), so the adopted root is the one that render would draw (card MP5).
  el.removeAttribute("role");
  el.removeAttribute("aria-label");
  // A plan on `paper` frames its drawing first (card SR4c): the box gen-static measured, which
  // its CSS framed, so the pan/zoom view takes over the same view. The live render has no such
  // attribute, so it goes once read.
  const frame = parseViewBox(el.getAttribute("data-frame"));
  el.removeAttribute("data-frame");
  // Only a sheet has a drawing to frame. Its paper size is not in the page, so its scale is not
  // known: the storey the first render draws is laid under it as the same document's (RM9.214).
  const box = parseViewBox(el.getAttribute("viewBox"));
  pages.set(el, box && (frame ? box : { ...box, sheet: null }));
  const { w, h } = sizeFromViewBox(el.getAttribute("viewBox"));
  el.setAttribute("width", String(w));
  el.setAttribute("height", String(h));
  pz.setContent(w, h, true, frame && box ? stageFrame(box, frame, { w, h }) : null);
  return true;
}
