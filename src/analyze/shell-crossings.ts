/**
 * Where a wall's centreline crosses the shell, for the enclosure rule.
 * Apart because the playground takes whole files (`src/compile-path.ts`, `src/describe-path.ts`), and no first render reads this.
 */
import { type Curve, boxesMeet, ON_MM, type Split, curveCrossings } from "./net-area.js";

/** Split one wall centreline only where it intersects the finite shell edges. */
export function shellCrossings(run: Curve, outline: readonly Curve[]): number[] {
  const hits: Split[] = [];
  for (const edge of outline) {
    if (boxesMeet(run.box, edge.box, ON_MM)) curveCrossings(run, edge, hits, []);
  }
  return [0, ...hits.map((s) => s.t).sort((a, b) => a - b), 1];
}
