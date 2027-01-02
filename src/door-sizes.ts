/**
 * What a door's own `leaf` and `clear opening` have to come down to when a hint asks for a narrower doorway or leaf.
 * Written as it stands, a size that no longer fits would turn the hint into an `E_DOOR_LEAF`.
 */

import { fmtMessage } from "./num-format.js";
import { leavesAcross } from "./opening-junctions.js";

/** The sizes a door writes of its own; each absent where it does not. */
export interface DoorSizes {
  doorKind?: string;
  leaf?: number;
  clearOpening?: number;
}

/** A door's `leaf` and `clear opening` as its statement writes them, each number as it prints; `none` with neither. */
export const ownSizes = (d: DoorSizes | undefined): string =>
  [d?.leaf ? `leaf ${fmtMessage(d.leaf)}` : "", d?.clearOpening ? `clear opening ${fmtMessage(d.clearOpening)}` : ""]
    .filter(Boolean)
    .join(" ") || "none";

/** The two sizes of one door before and after an edit, for `impact` and `diff`. */
export const sizesChange = (was: string, is: string): string => `leaf sizes: ${was} → ${is}`;

/** One leaf's share of a written `clear opening`, which on a `double` door is the width with both open. */
export const leafClearOpening = (d: DoorSizes): number | undefined =>
  d.clearOpening === undefined ? undefined : d.clearOpening / leavesAcross(d.doorKind);

/**
 * `, with \`leaf\` 800 or less and \`clear opening\` 800 or less`: the sizes of `d` that do not fit in a doorway
 * `to.width` wide, or round a leaf of `to.leaf`. Empty where every size still fits.
 */
export function sizesToMatch(d: DoorSizes, to: { width: number } | { leaf: number }): string {
  const leaves = leavesAcross(d.doorKind);
  const narrower = "leaf" in to;
  const each = narrower ? to.leaf : to.width / leaves;
  // A leaf that has to come down is written in whole millimetres, and two of those are what the clear opening fits.
  const leaf = narrower || d.leaf === undefined ? each : d.leaf > each ? Math.floor(each) : d.leaf;
  const parts: string[] = [];
  const over = (word: string, now: number | undefined, most: number): void => {
    if (now !== undefined && now > most) parts.push(`\`${word}\` ${Math.floor(most)} or less`);
  };
  if (!narrower) over("leaf", d.leaf, each);
  over("clear opening", d.clearOpening, leaves * leaf);
  return parts.length > 0 ? `, with ${parts.join(" and ")}` : "";
}
