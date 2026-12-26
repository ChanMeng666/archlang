/**
 * The words of the line `dims auto` writes outside its chains when a wall-thickness figure would
 * stand on a room's floor (card RM9.621): `Wall thickness: exterior 200 · interior 100, 150`.
 *
 * Only the words. Where the line stands, and whether it is drawn at all, is `scene-build.ts`'s.
 */

import type { RWall } from "./ir/types.js";
import type { SheetText } from "./sheet-text.js";

/** What stands between two groups, and where a line too wide for its place is broken. */
export const THICKNESS_GROUP_GAP = " · ";

/** A wall as the note reads it: any shape, straight, slanted or curved. */
export type NoteWall = Pick<RWall, "category" | "thickness" | "status">;

/**
 * One group per wall category, each `<name> <thickness>, <thickness>`: `exterior` first, then
 * `partition` (worded `interior`), then every other category by the name the plan gives it, in
 * source order. Thicknesses ascend, and two that print alike are one. A wall marked
 * `status demolish` is no wall of the finished building and is left out.
 *
 * One pass over the walls and one sort per category; the caller charges for both.
 */
export function thicknessGroups(walls: readonly NoteWall[], text: SheetText): string[] {
  const byCategory = new Map<string, number[]>([
    ["exterior", []],
    ["partition", []],
  ]);
  for (const w of walls) {
    if (w.status === "demolish") continue;
    const list = byCategory.get(w.category);
    if (list) list.push(w.thickness);
    else byCategory.set(w.category, [w.thickness]);
  }
  const groups: string[] = [];
  for (const [category, list] of byCategory) {
    if (list.length === 0) continue;
    const printed = new Set(list.sort((a, b) => a - b).map((t) => text.mm(t)));
    // Only the two words of the language are worded by `sheet text`. Any other category is the
    // author's own name, even one spelled like a key (`window`).
    const name =
      category === "exterior" ? text.word("exterior") : category === "partition" ? text.word("interior") : category;
    groups.push(`${name} ${[...printed].join(", ")}`);
  }
  return groups;
}

/** The note on one line. */
export const thicknessLine = (groups: readonly string[], text: SheetText): string =>
  `${text.word("wall_thickness")}: ${groups.join(THICKNESS_GROUP_GAP)}`;
