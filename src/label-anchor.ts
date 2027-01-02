/**
 * Where a label stands on a polygon while a storey is drawn (card RM9.184):
 * {@link polygonLabelPoint}, its search charged to the room labels' count on the drawing's meter
 * (`chargeLabelSetup`, `src/draw-meter.ts`) before it is made, past the storey's free reads.
 *
 * Past the cap, `lint()`'s own drawing is refused as for the relocation, and `compile()` draws on
 * (`W_LABEL_LIMIT`): the label stands at the ring's centroid, which reads each vertex once. That is the
 * same point wherever the centroid is on the floor, and may be off it in a ring that bends round.
 *
 * The element draws its text there and the relocation measures its moves from there, so a storey finds
 * each ring's point once ({@link storeyAnchor}) and both read the one answer. Outside a drawing nothing is
 * counted or kept.
 */

import type { Point } from "./ast.js";
import { chargeLabelSetup, LabelStopSignal, storeyAnchor } from "./draw-meter.js";
import { polygonCentroid, polygonLabelPoint } from "./geometry/polygon.js";

export function drawnLabelPoint(ring: readonly Point[]): Point {
  return storeyAnchor(ring, () => {
    try {
      return polygonLabelPoint(ring, chargeLabelSetup);
    } catch (e) {
      if (!(e instanceof LabelStopSignal)) throw e;
      return polygonCentroid(ring);
    }
  });
}
