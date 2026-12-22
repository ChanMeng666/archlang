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

/**
 * The part of a `vw × vh` viewport that no `covers` box (viewport px) lies over, where `want` shows
 * largest at `scale` or below: the tallest-and-widest of the empty rectangles the boxes' edges bound,
 * the largest one when several show it equally. `null` when the viewport is covered.
 */
export function clearArea(
  vw: number,
  vh: number,
  covers: readonly ContentRect[],
  want: { w: number; h: number },
  scale: number,
): ContentRect | null {
  const xs = [...new Set([0, vw, ...covers.flatMap((c) => [c.x, c.x + c.w])])].filter((v) => v >= 0 && v <= vw);
  const ys = [...new Set([0, vh, ...covers.flatMap((c) => [c.y, c.y + c.h])])].filter((v) => v >= 0 && v <= vh);
  let best: ContentRect | null = null;
  let bestFit = 0;
  for (const x of xs)
    for (const x1 of xs)
      for (const y of ys)
        for (const y1 of ys) {
          const r = { x, y, w: x1 - x, h: y1 - y };
          if (r.w <= 2 * REVEAL_GAP || r.h <= 2 * REVEAL_GAP) continue;
          if (covers.some((c) => c.x < x1 && c.x + c.w > x && c.y < y1 && c.y + c.h > y)) continue;
          const fit = Math.min(scale, (r.w - 2 * REVEAL_GAP) / want.w, (r.h - 2 * REVEAL_GAP) / want.h);
          if (!best || fit > bestFit || (fit === bestFit && r.w * r.h > best.w * best.h)) {
            best = r;
            bestFit = fit;
          }
        }
  return best;
}

/**
 * The transform that brings the content rect `r` into the clear part of the viewport (card RM9.357),
 * or `null` when nothing covers it and it is on screen already. The scale is kept, and the view moves
 * no further than it must, whenever `r` fits there at that scale; else it is drawn as large as fits.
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
  const area = clearArea(vw, vh, covers, r, view.scale);
  if (!area) return null;
  const scale = clampScale(
    Math.min(view.scale, (area.w - 2 * REVEAL_GAP) / r.w, (area.h - 2 * REVEAL_GAP) / r.h),
  );
  // Where `r`'s near edge goes on one axis: where it is now (about its centre, if the scale drops),
  // moved just inside the clear part.
  const place = (now: number, size: number, from: number, room: number) =>
    clamp(now, from + REVEAL_GAP, from + room - REVEAL_GAP - size);
  const x = place(s.x + (s.w - r.w * scale) / 2, r.w * scale, area.x, area.w);
  const y = place(s.y + (s.h - r.h * scale) / 2, r.h * scale, area.y, area.h);
  return { scale, tx: x - r.x * scale, ty: y - r.y * scale };
}
