// @ts-check
/**
 * The box a drawing is laid out at on the playground's stage, in CSS px, from its viewBox size.
 *
 * A compiled plan's viewBox is in model millimetres, so one unit per CSS px lays an A3 sheet at
 * 1:100 out at 29,700 × 42,000 px (1.25 Gpx) and an A0 one at 168,200 × 118,800 (20 Gpx). The stage
 * (`.pz-stage`) is a `will-change: transform` layer that pan/zoom scales down to fit, and an engine
 * may raster that layer at its laid-out size: with the A3 `riverside-house` as the default plan,
 * every WebKit run in CI ended with its runner stopped ("received a shutdown signal"), where the
 * runs with `laneway-house` (10,718 × 11,166, 120 Mpx) did not (card SR4c). So the drawing keeps its viewBox,
 * and with it its aspect ratio and every coordinate the stage maps through its own
 * `getScreenCTM()`, and only its box is scaled down until its longer side is
 * {@link STAGE_MAX_SIDE} px: at most 67 Mpx. A plan already smaller keeps one unit per px.
 *
 * The cost is sharpness at a deep zoom on a large plan: the raster holds at most `STAGE_MAX_SIDE` px
 * across the drawing, so for a plan above the cap the most it can be zoomed in, per viewBox unit,
 * before it softens drops by the cap's factor (an A3 sheet at 1:100: 8,192 px for its 42,000 units,
 * where one unit per px held 42,000). A plan whose longer side is at most `STAGE_MAX_SIDE` units is
 * unchanged.
 *
 * Plain JavaScript so that `scripts/gen-static.mjs` (Node, no TypeScript loader) writes the
 * built-in drawing's size by the same rule as `viewer.ts` and `preview.ts` `adopt()`.
 */

/** The longer side, in CSS px, of the box a drawing is laid out at on the stage. */
export const STAGE_MAX_SIDE = 8192;

/**
 * The stage box for a viewBox of `w × h` units: the same shape, its longer side at most
 * {@link STAGE_MAX_SIDE}.
 *
 * @param {number} w
 * @param {number} h
 * @returns {{ w: number; h: number }}
 */
export function stageBox(w, h) {
  const k = Math.min(1, STAGE_MAX_SIDE / Math.max(w, h));
  return k === 1 ? { w, h } : { w: w * k, h: h * k };
}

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
 * lays the sheet's `viewBox` out at `stage` px ({@link stageBox}). Null when either box is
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

/**
 * How the page `after` lies over the page `before` it replaces on the stage (card RM9.214): a
 * storey of the same document. Every drawing's viewBox is its page in plan millimetres, so a plan
 * point is drawn at its own coordinates on both and the two differ only in the viewBox's corner
 * (and, for a page laid out at the cap, in px per unit: {@link stageBox}). The result maps the new
 * stage box's px to the old one's: `old = ratio × new + (dx, dy)`.
 *
 * Null when the two cannot be laid over each other, and the caller fits the new page instead of
 * guessing from where its frame sits: a page is missing; one is on `paper` and the other is not; or
 * both are on `paper` and the sheets differ in size (another paper, another orientation or another
 * scale: a sheet's viewBox is its paper size times the scale).
 *
 * @param {{ viewBox: { x: number; y: number; w: number; h: number }; paper: boolean } | null | undefined} before
 * @param {{ viewBox: { x: number; y: number; w: number; h: number }; paper: boolean } | null | undefined} after
 * @returns {{ ratio: number; dx: number; dy: number } | null}
 */
export function pageMap(before, after) {
  if (!before || !after || before.paper !== after.paper) return null;
  const a = before.viewBox;
  const b = after.viewBox;
  if (before.paper && (a.w !== b.w || a.h !== b.h)) return null;
  const ka = stageBox(a.w, a.h).w / a.w;
  const kb = stageBox(b.w, b.h).w / b.w;
  const map = { ratio: ka / kb, dx: (b.x - a.x) * ka, dy: (b.y - a.y) * ka };
  return map.ratio > 0 && Number.isFinite(map.ratio) && Number.isFinite(map.dx) && Number.isFinite(map.dy) ? map : null;
}
