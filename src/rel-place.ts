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

/** A far edge that `at + size` misses by float noise, per axis (`RRoom._far`, `src/ir/types.ts`). */
export type FarEdges = { x?: number; y?: number };

/** A room's right and bottom edges: the one it was placed against where that is known ({@link
 *  meetingEdge}), else `at + size`. What two rooms share an edge by must read this, never the sum. */
export function farEdges(r: PlacedRect & { _far?: FarEdges }): { x: number; y: number } {
  return { x: r._far?.x ?? r.at.x + r.size.w, y: r._far?.y ?? r.at.y + r.size.h };
}

/** Past this a room's far edge and the edge it stands against differ by more than float noise (mm). */
const EDGE_NOISE_MM = 1e-6;

/**
 * The far edges of a rectangle at `at` placed `dir` of an edge `edge` (the reference's left or top
 * line) with no gap: the edge itself, where the sum `at + size` misses it by float noise. A
 * room beside it on the cross axis with the reference's own extent takes the reference's far edge
 * there, so a room `below` such a room ends where it does. `undefined` when every sum is exact.
 */
export function meetingEdge(
  dir: RelDir,
  edge: number,
  own: PlacedRect,
  gap: number,
  ref?: PlacedRect & { _far?: FarEdges },
): FarEdges | undefined {
  const horizontal = dir === "right-of" || dir === "left-of";
  const out: FarEdges = {};
  const take = (axis: "x" | "y", line: number): void => {
    const sum = axis === "x" ? own.at.x + own.size.w : own.at.y + own.size.h;
    if (sum !== line && Math.abs(sum - line) <= EDGE_NOISE_MM) out[axis] = line;
  };
  if (gap === 0 && dir === "left-of") take("x", edge);
  if (gap === 0 && dir === "above") take("y", edge);
  const cross = horizontal ? "y" : "x";
  const far = ref?._far?.[cross];
  if (far !== undefined) take(cross, far);
  return out.x !== undefined || out.y !== undefined ? out : undefined;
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
