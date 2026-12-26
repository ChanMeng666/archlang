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
