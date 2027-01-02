/**
 * A piece of furniture as the rectangles whose fronts, or whose backs, are its own. What a back line with a bend needs is
 * in `src/elements/back-line.ts`, which the playground loads only for a plan that writes one: nothing of it is called
 * here for any other piece.
 */
import { bentBacks, bentFaces } from "./elements/back-line.js";
import type { RFurniture } from "./ir.js";

const NONE: readonly RFurniture[] = [];

/** One for each front: the piece itself, each front of a back line with a bend, and none for another outline, which has
 *  no front. */
export const facesOf = (f: RFurniture): readonly RFurniture[] => (!f.poly ? [f] : f._back ? bentFaces(f) : NONE);

/** One for each back, in the same way: a rectangle on each segment of the line. */
export const backsOf = (f: RFurniture): readonly RFurniture[] => (!f.poly ? [f] : f._back ? bentBacks(f) : NONE);
