/**
 * The doors one access edge stands for.
 * Apart because the playground takes whole files (`src/compile-path.ts`), and no drawing reads them.
 */
import type { AccessEdge } from "../analyze.js";

/** The ids of the door, opening or leaves an edge stands for: both leaves of a pair, in source order. */
export const edgeIds = (e: Pick<AccessEdge, "doorId" | "leaves">): readonly string[] => e.leaves ?? [e.doorId];
