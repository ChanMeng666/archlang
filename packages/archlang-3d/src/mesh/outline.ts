/**
 * Where a piece of furniture with an outline of its own stands (`Furniture.outline`, card RM9.1130). The middle of the box
 * round an L or a U can lie on the floor the piece leaves free, in another room even, so nothing is read there.
 */
import type { Furniture, Pt } from "../scene3d/types.js";
import { roundUm } from "../units.js";
import { where } from "./ring-side.js";

/** The point a piece's floor and ground are read at: its centre, or for an outline that leaves its centre free, the
 *  middle of the widest stretch of the piece level with it. */
export function spotOf({ centre, outline }: Pick<Furniture, "centre" | "outline">): Pt {
  if (!outline || where(centre, outline) !== false) return centre;
  const y = centre[1];
  const crossings = outline
    .flatMap((a, i): number[] => {
      const b = outline[(i + 1) % outline.length] as Pt;
      return a[1] <= y === b[1] <= y ? [] : [a[0] + ((y - a[1]) * (b[0] - a[0])) / (b[1] - a[1])];
    })
    .sort((a, b) => a - b);
  let best: [number, number] | undefined;
  for (let i = 0; i + 1 < crossings.length; i += 2) {
    const [from, to] = [crossings[i] as number, crossings[i + 1] as number];
    if (!best || to - from > best[1] - best[0]) best = [from, to];
  }
  return best ? [roundUm((best[0] + best[1]) / 2), y] : centre;
}
