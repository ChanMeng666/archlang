// @ts-check
/**
 * A drawing's viewBox, read, and the part of the stage it frames first. The stage box itself is
 * `stage-size.js`, which the embed page loads; the embed frames no part of a sheet, so it never loads
 * this file (card RM9.598). Plain JavaScript for the same reason as there.
 */

/**
 * A viewBox attribute's four numbers, or null for anything that is not four finite numbers with a
 * positive width and height.
 *
 * @param {string | null | undefined} viewBox
 * @returns {{ x: number; y: number; w: number; h: number } | null}
 */
export function parseViewBox(viewBox) {
  if (!viewBox) return null;
  const p = viewBox
    .trim()
    .split(/[\s,]+/)
    .map(Number);
  if (p.length !== 4 || !p.every(Number.isFinite) || !(p[2] > 0 && p[3] > 0)) return null;
  return { x: p[0], y: p[1], w: p[2], h: p[3] };
}

/**
 * The part of the stage to frame first, in the stage's px (card SR4c, ruling on M2): `frame` is a
 * box in the drawing's own viewBox units, "the drawing" of a plan on `paper` (the viewBox of
 * `compile(…, { drawingOnly: true })`, which is in the same units as the sheet's), and the stage
 * lays the sheet's `viewBox` out at `stage` px (`stageBox`, stage-size.js). Null when either box is
 * unusable, or when the frame is no part of the sheet; the caller then fits the whole sheet.
 *
 * @param {{ x: number; y: number; w: number; h: number }} viewBox
 * @param {{ x: number; y: number; w: number; h: number }} frame
 * @param {{ w: number; h: number }} stage
 * @returns {{ x: number; y: number; w: number; h: number } | null}
 */
export function stageFrame(viewBox, frame, stage) {
  const k = stage.w / viewBox.w;
  if (!(k > 0) || !(frame.w > 0 && frame.h > 0)) return null;
  // Clipped to the sheet: a frame reaching past it would frame paper that is not drawn.
  const x0 = Math.max(frame.x, viewBox.x);
  const y0 = Math.max(frame.y, viewBox.y);
  const x1 = Math.min(frame.x + frame.w, viewBox.x + viewBox.w);
  const y1 = Math.min(frame.y + frame.h, viewBox.y + viewBox.h);
  if (!(x1 > x0 && y1 > y0)) return null;
  return { x: (x0 - viewBox.x) * k, y: (y0 - viewBox.y) * k, w: (x1 - x0) * k, h: (y1 - y0) * k };
}
