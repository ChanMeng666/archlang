/**
 * Where a label stands on a polygon while a storey is drawn (card RM9.184):
 * {@link polygonLabelPoint} for a room or a surface and {@link outlinePoint} for a piece of furniture, the search charged to the room labels' count on the drawing's meter
 * (`chargeLabelSetup`, `src/draw-meter.ts`) before it is made, past the storey's free reads.
 *
 * Past the cap, `lint()`'s own drawing is refused as for the relocation, and `compile()` draws on
 * (`W_LABEL_LIMIT`): the label stands at the ring's centroid, which reads each vertex once. That is the
 * same point wherever the centroid is on the floor, and may be off it in a ring that bends round:
 * a surface's label then stands there, and so does the area figure of a room with no name; a named room's
 * label is put back on its floor by `fitLabels` where that finds it a place; and a piece's label that does
 * not fit there is left out (`furnitureLabelPrim`, `src/elements/furniture.ts`).
 *
 * A room or a surface draws its text there and the relocation measures its moves from there, so a storey finds
 * each ring's point once ({@link storeyAnchor}) and both read the one answer. Outside a drawing nothing is
 * counted or kept.
 */

import type { Point } from "./ast.js";
import { chargeLabelSetup, LabelStopSignal, storeyAnchor } from "./draw-meter.js";
import { outlinePoint, tidy } from "./geometry/outline-point.js";
import { polygonCentroid, polygonLabelPoint } from "./geometry/polygon.js";

/** `find`'s point, or the cheap one once the label count has stopped. */
function unlessStopped(find: () => Point, cheap: () => Point): Point {
  try {
    return find();
  } catch (e) {
    if (!(e instanceof LabelStopSignal)) throw e;
    return cheap();
  }
}

/** Where a room's or a surface's label stands, and the second place a piece's label is tried. */
export function drawnLabelPoint(ring: readonly Point[]): Point {
  return storeyAnchor(ring, () =>
    unlessStopped(
      () => polygonLabelPoint(ring, chargeLabelSetup),
      () => polygonCentroid(ring),
    ),
  );
}

/** Where a piece's label stands first: its outline's own point, asked for once a drawing. */
export function drawnOutlinePoint(ring: readonly Point[]): Point {
  return unlessStopped(
    () => outlinePoint(ring, chargeLabelSetup),
    () => tidy(polygonCentroid(ring)),
  );
}
