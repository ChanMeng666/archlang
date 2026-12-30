/**
 * `schedule openings` as the drawing and sheet fit call it. The compiler chunk takes whole
 * files (`src/compile-path.ts`), and a plan that does not write the clause never calls this.
 * `compile()` hands the real functions in; the playground hands them in once a source writes
 * the clause.
 */

import type {
  OpeningRow,
  PaperOpeningTags,
  openingRows,
  openingTagFrames,
  openingTagNodes,
  openingTypeRows,
  chargeOpeningTagSetup,
  exteriorDoorCells,
} from "./opening-schedule.js";

export type { OpeningRow, PaperOpeningTags };

/** Each tag draws two primitives. */
export const TAG_PRIMITIVES = 2;

/** How many tags (and table rows) a storey's `schedule openings` draws. */
export function openingCount(elements: readonly { kind: string }[]): number {
  let n = 0;
  for (const e of elements) if (e.kind === "door" || e.kind === "window") n++;
  return n;
}

export interface OpeningScheduleApi {
  openingRows: typeof openingRows;
  openingTypeRows: typeof openingTypeRows;
  openingTagFrames: typeof openingTagFrames;
  openingTagNodes: typeof openingTagNodes;
  chargeOpeningTagSetup: typeof chargeOpeningTagSetup;
  exteriorDoorCells: typeof exteriorDoorCells;
}

let current: OpeningScheduleApi | undefined;

/** The schedule functions this compile was handed, if any. */
export const openingScheduleApi = (): OpeningScheduleApi | undefined => current;

/** Run `fn` with `api` installed, then put the previous one back. */
export function runWithOpeningSchedule<T>(api: OpeningScheduleApi | undefined, fn: () => T): T {
  const before = current;
  current = api;
  try {
    return fn();
  } finally {
    current = before;
  }
}
