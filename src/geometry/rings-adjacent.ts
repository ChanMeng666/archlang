/**
 * Whether two floors share an edge.
 * Apart because the playground takes whole files (`src/compile-path.ts`), and only a drawing with an overlay reads this.
 */
import type { Point } from "../ast.js";
import { polygonEdges, collinearOverlapLength } from "./polygon.js";

/**
 * Do two rings of straight edges share a boundary run longer than a point (within `tol`)?
 * A shared *corner* alone never counts, and a partition-thickness gap still counts. Only
 * balconies, decks and grounds are asked here. Rooms are asked by `roomsAdjacent`
 * (`src/analyze/room-kinds.ts`), which also reads a curve as a curve and follows a
 * faceted run along it. This reads a round slab as its tessellated ring, edge against edge.
 */
export function ringsAdjacent(a: readonly Point[], b: readonly Point[], tol: number): boolean {
  // `b`'s edges once, not once per edge of `a`: the same pairs in the same order.
  const edgesB = polygonEdges(b);
  for (const [a1, a2] of polygonEdges(a)) {
    for (const [b1, b2] of edgesB) {
      if (collinearOverlapLength(a1, a2, b1, b2, tol) > 0) return true;
    }
  }
  return false;
}
