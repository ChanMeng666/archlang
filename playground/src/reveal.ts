/**
 * Bringing a chosen Checks finding into view (card RM9.357): where the drawing must stand so that a
 * part of it shows clear of the panels floating over it. Pure arithmetic over screen boxes, unit-tested
 * in Node; pan-zoom.ts makes the move, preview.ts measures the boxes. It loads with Checks
 * (checks-panel.ts), so a visit that never opens it does not carry this.
 */
import { clampScale, type ContentRect, type ViewTransform } from "./pan-zoom.js";

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** How far a revealed part stands from what covers it, in screen px. */
export const REVEAL_GAP = 12;

/** `s` (viewport px) drawn `fit` times its size and moved just inside `area`, no further than it must. */
function placeIn(area: ContentRect, s: ContentRect, fit: number): ContentRect {
  const w = s.w * fit;
  const h = s.h * fit;
  return {
    // Where its near edge is now (about its centre, if it is drawn smaller), kept inside the area.
    x: clamp(s.x + (s.w - w) / 2, area.x + REVEAL_GAP, area.x + area.w - REVEAL_GAP - w),
    y: clamp(s.y + (s.h - h) / 2, area.y + REVEAL_GAP, area.y + area.h - REVEAL_GAP - h),
    w,
    h,
  };
}

/** How many times its size `s` can be drawn inside `area`: 1 at most. */
const fitIn = (area: ContentRect, s: ContentRect): number =>
  Math.min(1, (area.w - 2 * REVEAL_GAP) / s.w, (area.h - 2 * REVEAL_GAP) / s.h);

/**
 * The part of a `vw × vh` viewport that no `covers` box (viewport px) lies over and that `s` (where
 * the wanted part is drawn now) goes to: of the empty rectangles the boxes' edges bound, one that
 * shows it largest (never larger than now), then the one it moves the least to, then the largest.
 * `null` when the viewport is covered.
 */
export function clearArea(vw: number, vh: number, covers: readonly ContentRect[], s: ContentRect): ContentRect | null {
  const xs = [...new Set([0, vw, ...covers.flatMap((c) => [c.x, c.x + c.w])])].filter((v) => v >= 0 && v <= vw);
  const ys = [...new Set([0, vh, ...covers.flatMap((c) => [c.y, c.y + c.h])])].filter((v) => v >= 0 && v <= vh);
  let best: ContentRect | null = null;
  let bestFit = 0;
  let bestMove = 0;
  for (const x of xs)
    for (const x1 of xs)
      for (const y of ys)
        for (const y1 of ys) {
          const r = { x, y, w: x1 - x, h: y1 - y };
          if (r.w <= 2 * REVEAL_GAP || r.h <= 2 * REVEAL_GAP) continue;
          if (covers.some((c) => c.x < x1 && c.x + c.w > x && c.y < y1 && c.y + c.h > y)) continue;
          const fit = fitIn(r, s);
          if (best && fit < bestFit) continue;
          const to = placeIn(r, s, fit);
          const move = Math.hypot(to.x + to.w / 2 - s.x - s.w / 2, to.y + to.h / 2 - s.y - s.h / 2);
          if (best && fit === bestFit && (move > bestMove || (move === bestMove && r.w * r.h <= best.w * best.h)))
            continue;
          best = r;
          bestFit = fit;
          bestMove = move;
        }
  return best;
}

/**
 * The transform that brings the content rect `r` into the clear part of the viewport (card RM9.357),
 * or `null` when nothing covers it and it is on screen already. The scale is kept, and the view moves
 * no further than it must to clear them, whenever `r` fits at that scale; else it is drawn as large as fits.
 */
export function revealTransform(
  view: ViewTransform,
  vw: number,
  vh: number,
  r: ContentRect,
  covers: readonly ContentRect[],
): ViewTransform | null {
  if (!(r.w > 0 && r.h > 0) || !vw || !vh) return null;
  const s = { x: view.tx + r.x * view.scale, y: view.ty + r.y * view.scale, w: r.w * view.scale, h: r.h * view.scale };
  const onScreen = s.x >= 0 && s.y >= 0 && s.x + s.w <= vw && s.y + s.h <= vh;
  if (onScreen && !covers.some((c) => c.x < s.x + s.w && c.x + c.w > s.x && c.y < s.y + s.h && c.y + c.h > s.y))
    return null;
  const area = clearArea(vw, vh, covers, s);
  if (!area) return null;
  const scale = clampScale(view.scale * fitIn(area, s));
  const at = placeIn(area, s, scale / view.scale);
  return { scale, tx: at.x - r.x * scale, ty: at.y - r.y * scale };
}
