/**
 * A piece of furniture as the rectangles whose fronts, or whose backs, are its own. What a back line with a bend needs is
 * in `src/elements/back-line.ts`, which the playground loads only for a plan that writes one: nothing of it is called
 * here for any other piece.
 */
import { bentBacks, bentFaces, setInto, type SetIn } from "./elements/back-line.js";
import type { RFurniture } from "./ir.js";

const NONE: readonly RFurniture[] = [];

/** One for each front: the piece itself, each front of a back line with a bend, and none for another outline, which has
 *  no front. */
export const facesOf = (f: RFurniture): readonly RFurniture[] => (!f.poly ? [f] : f._back ? bentFaces(f) : NONE);

/** Whether one of two pieces is a sink or a hob set into the other, a worktop drawn from its back line: they stand in one
 *  place, and neither is in the other's way. */
export const setTogether = (a: SetIn, b: SetIn): boolean =>
  !!(a._back && setInto(a, b)) || !!(b._back && setInto(b, a));

/** The worktops of `furniture` drawn from their back line, which alone take a piece set into them. */
export const worktopsOf = (furniture: readonly RFurniture[]): readonly RFurniture[] => furniture.filter((g) => g._back);

/** The worktop among `tops` that `f` is set into, and `f` carried forward to its front edge: a sink or a hob is used from
 *  there, however far in it stands. At most `tops.length` of {@link setInto}, charged by the caller. */
export function setIn<T extends SetIn>(
  f: T,
  tops: readonly RFurniture[] | undefined,
): { top: RFurniture; face: T } | undefined {
  for (const top of tops ?? []) {
    const box = setInto(top, f);
    if (box) return { top, face: { ...f, at: { x: box.x, y: box.y }, size: { w: box.w, h: box.h } } };
  }
  return undefined;
}

/** One for each back, in the same way: a rectangle on each segment of the line. */
export const backsOf = (f: RFurniture): readonly RFurniture[] => (!f.poly ? [f] : f._back ? bentBacks(f) : NONE);
