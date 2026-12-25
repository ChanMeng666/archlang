/**
 * Whether two floors share an edge.
 * Apart because the playground takes whole files (`src/compile-path.ts`), and only a drawing with an overlay reads this.
 */
import type { Point } from "../ast.js";
import { polygonEdges, collinearOverlapLength } from "./polygon.js";

/**
 * Do two room rings share a boundary run longer than a point (within `tol`)? The
 * polygon generalisation of {@link import("../analyze.js").roomsAdjacent}: same
 * semantics — a shared *corner* alone never counts, and a partition-thickness gap
 * still counts — expressed over arbitrary edges instead of the four rect sides.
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
