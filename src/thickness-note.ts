/**
 * The words of the line `dims auto` writes outside its chains when a wall-thickness figure would
 * stand on a room's floor (card RM9.621): `Wall thickness: exterior 200 · interior 100, 150`.
 *
 * On this line `partition` and `interior` share the sheet's word for `interior`.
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
 * Only a group wider than a fresh row can break between figures. Keep the first figure with
 * the heading. Measure each group and, on overflow, each figure a constant number of times,
 * never the growing row. Each figure comes from at least one wall already charged to the plan.
 */
export function thicknessRows(
  walls: readonly Pick<RWall, "category" | "thickness">[],
  text: SheetText,
  wide: (words: string) => number,
  room: number,
  onWrap?: () => void,
): string[] {
  const found = new Map([
    ["exterior", new Set<number>()],
    ["interior", new Set<number>()],
  ]);
  for (const { category, thickness } of walls) {
    const key = category === "partition" ? "interior" : category;
    if (!found.has(key)) found.set(key, new Set());
    found.get(key)!.add(thickness);
  }
  // Beside a decimal comma, `100,5, 200` would read as three numbers.
  const between = text.num(".") === "," ? "; " : ", ";
  const rows: string[] = [];
  let left = 0;
  const add = (words: string, separator: string) => {
    const next = separator + words;
    left -= wide(next);
    if (rows.length && left >= 0) rows[rows.length - 1] += next;
    else {
      rows.push(words);
      left = room - wide(words);
    }
  };
  for (const [category, list] of found) {
    if (list.size === 0) continue;
    const printed = [...new Set([...list].sort((a, b) => a - b).map(text.mm))];
    // Only the two words of the language are worded by `sheet text`. Any other category is the
    // author's own name, even one spelled like a key (`window`).
    const name = category === "exterior" || category === "interior" ? text.word(category) : category;
    const heading = (rows.length ? "" : `${text.word("wall_thickness")}: `) + name + " ";
    add(heading + printed.join(between), " · ");
    // A negative balance means even this group's own row overflowed. Keep a name that
    // cannot fit with its first figure intact so the caller rejects this position.
    if (left < 0 && printed.length > 1) {
      const first = heading + printed[0];
      const space = room - wide(first);
      if (space < 0) continue;
      onWrap?.();
      rows[rows.length - 1] = first;
      left = space;
      for (let i = 1; i < printed.length; i++) add(printed[i]!, between);
    }
  }
  return rows;
}
