/**
 * Where a rectangle stands against the side of another: the one arithmetic behind a relational
 * room (`right-of a`, `src/layout.ts`) and a `strip` (`src/ir/expand.ts`), so the two cannot
 * drift. Pure; the caller snaps the result to the grid.
 */
import type { Point, RelAlign, RelDir } from "./ast.js";

/**
 * Cross-axis alignment offset. For horizontal placement (`right-of`/`left-of`)
 * the cross axis is vertical (`top`/`middle`/`bottom`); for vertical placement
 * (`below`/`above`) it is horizontal (`left`/`center`/`right`). `center`≡`middle`.
 * The default and any axis-mismatched edge fall back to the leading edge.
 */
export function alignOffset(
  start: number,
  refExtent: number,
  ownExtent: number,
  align: string | undefined,
  axis: "v" | "h",
): number {
  const trailing = axis === "v" ? "bottom" : "right";
  if (align === trailing) return start + refExtent - ownExtent;
  if (align === "middle" || align === "center") return start + (refExtent - ownExtent) / 2;
  return start; // leading edge (`top`/`left`) or unspecified
}

/** A rectangle as placement reads it: its top-left corner and its (grid-snapped) size. */
export interface PlacedRect {
  at: Point;
  size: { w: number; h: number };
}

/** The unsnapped corner of a rectangle of `size` placed `dir` of `ref`, `gap` away. */
export function relativeAt(
  dir: RelDir,
  ref: PlacedRect,
  size: { w: number; h: number },
  gap: number,
  align?: RelAlign,
): Point {
  let x: number;
  let y: number;
  switch (dir) {
    case "right-of":
      x = ref.at.x + ref.size.w + gap;
      y = alignOffset(ref.at.y, ref.size.h, size.h, align, "v");
      break;
    case "left-of":
      x = ref.at.x - size.w - gap;
      y = alignOffset(ref.at.y, ref.size.h, size.h, align, "v");
      break;
    case "below":
      x = alignOffset(ref.at.x, ref.size.w, size.w, align, "h");
      y = ref.at.y + ref.size.h + gap;
      break;
    case "above":
      x = alignOffset(ref.at.x, ref.size.w, size.w, align, "h");
      y = ref.at.y - size.h - gap;
      break;
  }
  return { x, y };
}
