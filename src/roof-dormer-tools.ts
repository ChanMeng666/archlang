/**
 * Shared profile arithmetic for roof construction and the exterior reader.
 * This private build entry also keeps the ordinary wall and height calculations
 * in their own chunks when the playground defers what only a roof runs.
 */
import type { RRoofSurface } from "./ir.js";
export { halfWidths } from "./roof-ring.js";
export { heightRangeDiagnostic, isDrawableHeight } from "./datum.js";
// What a suggestion reads too (`src/near-name.ts`), for the same reason.
export { idSpellingFix } from "./fix-producers.js";
// And what `src/elements/roof-body.ts` and the files it is loaded with read from the rest of the core: one of
// those missing here would share a built file with them, which `playground/scripts/core-files.mjs` refuses.
export { noteDoorway } from "./wall-clauses.js";
export { isClause } from "./clause-order.js";
export { noteDimension } from "./ir/silent-accepts.js";
// What `src/opening-refusals.ts` reads, too. None of these may lead back to it.
export { meetingWalls } from "./opening-run.js";
export { keepOuts } from "./host-spot.js";
export { runPicks } from "./room-tiling.js";
export { openBoundaryPhraseOf } from "./wall-phrase.js";
export { DOORWAY_WIDTH_MM } from "./geometry/rect.js";
export { an } from "./article.js";
export { sizesToMatch } from "./door-sizes.js";
// And what the checks read of `src/elements/seating.ts`, in that same built file.
export { STOOL_MM } from "./stool-limits.js";
export { FAMILY_OF } from "./elements/fixtures-glyphs.js";
// And what `src/elements/back-line.ts` reads.
export { rotateForBackEdge } from "./fixture-orientation.js";
// And what Plan JSON reads beside `src/elements/cabinet-sections.ts`, in that file too.
export { MAX_SECTIONS } from "./cabinet-limits.js";
// And what `src/written-reading.ts` and the file it is loaded with read.
export { noteAnalysisSteps } from "./analysis-steps.js";
export { wallReach } from "./analyze/rooms.js";
export { answerWritten, startingAt } from "./written-faces.js";
// And what `src/facade-arcs.ts` reads of the bays every plan with an arc-edged room is measured by.
export { arcKey } from "./facade-bays.js";

/** Float noise on a coordinate or a height, mm. */
export const NOISE = 1e-6;

/** One stretch of a height profile across the ridge: `z0` high at `c0`, `z1` at `c1`, `c0 < c1`. */
interface Reach {
  c0: number;
  c1: number;
  z0: number;
  z1: number;
}

export type Axis = "x" | "y";

/** A rectangular patch as a profile along the axis its height varies on. */
export function reachOf(s: RRoofSurface, c: Axis): Reach {
  const [a, b] = [s.ring[0]!, s.ring[2]!];
  return { c0: a[c], c1: b[c], z0: s.z[0]!, z1: s.z[2]! };
}

/** The height at `c`, exactly the patch's own at its two ends. */
export const on = ({ c0, c1, z0, z1 }: Reach, c: number): number =>
  c === c0 || z0 === z1 ? z0 : c === c1 ? z1 : z0 + ((z1 - z0) * (c - c0)) / (c1 - c0);
