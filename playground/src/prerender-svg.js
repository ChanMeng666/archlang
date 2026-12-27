// @ts-check
/** The built-in drawing served before the playground takes over (card SR4c). */
import { stageFrame } from "./stage-frame.js";
import { stageBox } from "./stage-size.js";

/** @typedef {{ x: number; y: number; w: number; h: number }} Box */

/**
 * Frame a paper plan on its drawing, and a plan without paper on its full viewBox.
 * @param {string} drawn
 * @param {Box} vb
 * @param {Box | null} frame
 * @param {string} caption
 * @param {(text: string) => string} escapeHtml
 */
export function prerenderSvg(drawn, vb, frame, caption, escapeHtml) {
  const { w, h } = vb;
  const framed = (frame && stageFrame(vb, frame, { w, h })) ?? { x: 0, y: 0, w, h };
  /** @param {number} n */
  const num = (n) => Number(n.toFixed(3));
  // The size attributes are the stage's: a pixel size from the viewBox, what `adopt()` and
  // `showSvgInStage` (src/viewer.ts) set on the live drawing, by one rule (`stageBox`,
  // src/stage-size.js: the viewBox's shape, its longer side capped). A sheet's root carries its own
  // paper size (`width="420mm"`); HTML would keep the first of two, so the root's own go first
  // (card SR4c).
  const px = stageBox(w, h);
  return drawn.replace(
    /^<svg\b[^>]*>/,
    (root) =>
      `<svg data-prerendered role="img" aria-label="${escapeHtml(caption)}" width="${px.w}" height="${px.h}" ` +
      (frame ? `data-frame="${frame.x} ${frame.y} ${frame.w} ${frame.h}" ` : "") +
      `style="--vw: ${num(w)}; --vh: ${num(h)}; --fx: ${num(framed.x)}; --fy: ${num(framed.y)}; ` +
      `--fw: ${num(framed.w)}; --fh: ${num(framed.h)}"` +
      root.slice("<svg".length).replace(/\s(?:width|height)="[^"]*"/g, ""),
  );
}
