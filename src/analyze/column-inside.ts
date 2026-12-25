/**
 * Which pieces stand in a column, for `lint()`.
 * Apart because the playground's compiler chunk takes whole files (`src/compile-path.ts`), and no compile reads this.
 */
import { VERTEX_EPS } from "../geometry/polygon.js";
import { type BBox, rectOverlapAmounts } from "../geometry/rect.js";
import type { RColumn } from "../ir.js";
import { hasColumnBox } from "../plugin-shape.js";
import type { ColumnPart } from "./column-parts.js";

/** Every column that has a size, whole: what a caller that must not miss one reads when `columnParts`
 *  is short. */
export const wholeColumns = (columns: readonly RColumn[]): ColumnPart[] =>
  columns.flatMap((column) =>
    hasColumnBox(column)
      ? [{ column, rect: { x: column.at.x, y: column.at.y, w: column.size.w, h: column.size.h } }]
      : [],
  );

/** The least a piece is drawn into a column, on both axes, to overlap it (mm): touching is contact. */
const INTO_COLUMN_MM = 1;

/** Is a footprint drawn into this part of a column? The one test behind `W_FURNITURE_OVERLAP`'s columns, the
 *  suggested positions and repair's census. */
export function intoColumn(r: BBox, part: ColumnPart): boolean {
  const { ox, oy } = rectOverlapAmounts(r, part.rect);
  return Math.min(ox, oy) >= INTO_COLUMN_MM - VERTEX_EPS;
}
