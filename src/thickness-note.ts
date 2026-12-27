/**
 * The words of the line `dims auto` writes outside its chains when a wall-thickness figure would
 * stand on a room's floor (card RM9.621): `Wall thickness: exterior 200 · interior 100, 150`.
 *
 * On this line `partition` and `interior` share the sheet's word for `interior` (#2544).
 * The outside-shell check also treats both as indoor walls. Wall facts and takeoff keep the
 * written categories distinct, and the legend lists wall materials by hatch.
 * `scene-build.ts` decides where the line stands and whether it is drawn at all.
 */

import type { RWall } from "./ir/types.js";
import type { SheetText } from "./sheet-text.js";

/**
 * `exterior` comes first, then the shared `interior` group, then every other category by its
 * written name in source order. A group that does not fit on the current row, `room` wide,
 * starts the next one. Thicknesses ascend and two that print alike are one. A decimal comma
 * calls for `;` between figures. The caller supplies the walls of the finished building, of
 * any shape, so a `status demolish` wall is not among them.
 *
 * One pass over the walls and one sort per group. `wide` measures each group at most twice.
 */
export function thicknessRows(
  walls: readonly Pick<RWall, "category" | "thickness">[],
  text: SheetText,
  wide: (words: string) => number,
  room: number,
): string[] {
  const found = new Map([
    ["exterior", new Set<number>()],
    ["partition", new Set<number>()],
  ]);
  for (const { category, thickness } of walls) {
    const key = category === "interior" ? "partition" : category;
    if (!found.has(key)) found.set(key, new Set());
    found.get(key)!.add(thickness);
  }
  // Beside a decimal comma, `100,5, 200` would read as three numbers.
  const between = text.num(".") === "," ? "; " : ", ";
  const rows: string[] = [];
  let left = 0;
  for (const [category, list] of found) {
    if (list.size === 0) continue;
    const printed = new Set([...list].sort((a, b) => a - b).map((t) => text.mm(t)));
    // Only the two words of the language are worded by `sheet text`. Any other category is the
    // author's own name, even one spelled like a key (`window`).
    const name =
      category === "exterior" ? text.word(category) : category === "partition" ? text.word("interior") : category;
    const group = `${name} ${[...printed].join(between)}`;
    left -= wide(` · ${group}`);
    if (left >= 0) rows[rows.length - 1] += ` · ${group}`;
    else {
      const row = rows.length > 0 ? group : `${text.word("wall_thickness")}: ${group}`;
      left = room - wide(row);
      rows.push(row);
    }
  }
  return rows;
}
