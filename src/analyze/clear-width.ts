/**
 * Which of a doorway's clear widths a check reads. A module of its own, so that the access graph and the pairs it
 * joins (`door-pairs.ts`) can both read it.
 */

import type { AccessEdge } from "../analyze.js";

/** The clear width a check holds an edge to: the door's written `clear opening` (with both leaves open, on a
 *  `double` door), or the estimate (of one leaf). */
export const clearOf = (e: Pick<AccessEdge, "estimatedClearWidth" | "clearOpening">): number =>
  e.clearOpening ?? e.estimatedClearWidth;
