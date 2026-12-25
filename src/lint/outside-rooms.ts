/**
 * The rooms outside a ring, for `src/lint/ring-by-roof.ts`.
 * Apart because the playground takes whole files (`src/compile-path.ts`, `src/describe-path.ts`), and no first render reads this.
 */

import { exteriorRuns } from "../analyze/gross-area.js";
import { type OpenShellsRefused, roomsLeftOut } from "../analyze/open-shell.js";
import type { RWall, RRoom } from "../ir.js";

/** The rooms the exterior walls among `walls` leave outside, as {@link openShells} reads them and under its caps. */
export function roomsOutside(walls: readonly RWall[], rooms: readonly RRoom[]): readonly RRoom[] | OpenShellsRefused {
  const read = exteriorRuns(walls);
  return read === "too-much-work" ? { refused: read } : roomsLeftOut(walls, rooms, read.rings);
}
