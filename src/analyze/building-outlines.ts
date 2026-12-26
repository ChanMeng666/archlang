/**
 * The building's outlines, for `lint()`.
 * Apart because the playground's compiler and describe chunks take whole files (`src/compile-path.ts`, `src/describe-path.ts`), and neither reads this.
 */
import type { EdgeLoop } from "../geometry/band.js";
import type { RWall } from "../ir.js";
import { exteriorTree } from "./exterior-tree.js";

/** Outer faces of closed buildings, including the faces looking into a courtyard.
 * A detached run encloses nothing. A pavilion nested in a court is a building again. */
export function buildingOutlines(walls: readonly RWall[]): EdgeLoop[] | "too-much-work" {
  const tree = exteriorTree(walls);
  if (tree === "too-much-work") return tree;
  if (!tree) return [];
  const { outline, parent, children } = tree;
  const buildings = outline.flatMap((_, i) => (parent[i] === -1 ? [i] : []));
  const loops: EdgeLoop[] = [];
  for (const building of buildings) {
    if (!children[building]!.length) continue;
    loops.push(outline[building]!);
    for (const floor of children[building]!)
      for (const island of children[floor]!)
        for (const court of children[island]!) {
          loops.push(outline[court]!);
          for (const nested of children[court]!) buildings.push(nested);
        }
  }
  return loops;
}
