/**
 * Where a flat roof lies (card RM9.417). A roof without planes states an outline and no height, so
 * the preview takes the height of what carries it, never that of the storey's tallest wall: a chimney or a
 * building elsewhere on the storey carries nothing.
 *
 * - `roof overhang`: on the wall it follows (`Roof.wall`);
 * - `roof polygon`: at the storey height where a column, or a wall without a `height` of its own, stands under
 *   its outline. Else at the height the greatest length of wall inside the outline has. Lengths that differ by
 *   no more than the walls are thick are a tie, and the lower height is taken. A chimney never counts; without
 *   any wall it is the storey height;
 * - the roof the preview assumes: at the storey height, or on the walls where every one of them is lower.
 *
 * A wall that reaches higher goes on through (`build.ts`). A height that was chosen, or that is not the
 * tallest wall's, is ledgered (`roof-flat-height`).
 */
import type { Assumption, Level, Polygon, Roof, Um, Wall } from "../scene3d/types.js";
import { rect } from "./extrude.js";
import { OVERLAP_MIN_UM2, type RoofCuts } from "./roof.js";

/** Four walls round a square can differ by all their thicknesses exactly; the rounding of their corners comes on top. */
const ROUNDING_UM = 1000;

/** The height (µm over the storey's floor) of a flat roof's underside, and its ledger row where it needs one. */
export interface FlatHeight {
  z: Um;
  row?: Assumption;
}

const tallestOf = (lv: Level): Um => lv.walls.reduce((m, w) => Math.max(m, w.height), 0) || lv.storeyHeight;

const rowOf = (lv: Level, id: string, z: Um, from: Record<string, unknown>): Assumption => ({
  kind: "roof",
  id,
  field: `bottom_mm(L${lv.level})`,
  value: { bottom: z / 1000, ...from },
  provenance: "derived",
  rule: "roof-flat-height",
});

/** The assumed roof over a storey that has none. */
export function assumedHeight(lv: Level, id: string): FlatHeight {
  const tallest = tallestOf(lv);
  const z = Math.min(tallest, lv.storeyHeight);
  return z === tallest ? { z } : { z, row: rowOf(lv, id, z, { from: "storey height" }) };
}

/** The walls of one height under an outline: their length inside it, and how far that is uncertain (µm). */
interface Run {
  height: Um;
  length: number;
  /** A corner belongs to one of the walls that meet in it, whichever the joinery gives it to. */
  loose: number;
}

/**
 * A roof the plan writes without planes. `chimney`: whether a wall is one, `undefined` when `cuts` does not
 * reach to tell. Every comparison is charged to `cuts`; past its end the roof lies at the storey height, and
 * the ledger says so.
 */
export function flatHeight(
  lv: Level,
  roof: Roof,
  chimney: (w: Wall) => boolean | undefined,
  cuts: RoofCuts,
): FlatHeight {
  const tallest = tallestOf(lv);
  const host = roof.wall === undefined ? undefined : lv.walls.find((w) => w.id === roof.wall);
  if (host) {
    const z = host.height;
    return z === tallest ? { z } : { z, row: rowOf(lv, roof.id, z, { from: "wall ring", wall: host.id }) };
  }
  const outline: Polygon = { outer: roof.ring };
  const unread = (): FlatHeight => ({
    z: lv.storeyHeight,
    row: rowOf(lv, roof.id, lv.storeyHeight, {
      from: "storey height",
      unresolved: "what stands under the outline exceeds the geometry budget",
    }),
  });
  let under: string | undefined;
  for (const { at, size } of lv.columns) {
    const area = cuts.shared(rect(at[0], at[1], at[0] + size.w, at[1] + size.h), outline);
    if (area === undefined) return unread();
    if (area > OVERLAP_MIN_UM2) under = "column";
  }
  const runs = new Map<Um, Run>();
  for (const w of lv.walls) {
    let area = 0;
    for (const p of w.footprint) {
      const a = cuts.shared(p, outline);
      if (a === undefined) return unread();
      area += a;
    }
    if (area <= OVERLAP_MIN_UM2) continue;
    if (!w.heightAuthored) {
      under ??= "wall without a height of its own";
      continue;
    }
    const flue = chimney(w);
    if (flue === undefined) return unread();
    if (flue) continue;
    const run = runs.get(w.height) ?? { height: w.height, length: 0, loose: 0 };
    const thickness = Math.max(w.thickness, 1);
    run.length += area / thickness;
    run.loose += thickness;
    runs.set(w.height, run);
  }
  const [longest, ...rest] = [...runs.values()].sort((a, b) => b.length - a.length || a.height - b.height);
  const ties = rest.filter((r) => longest && longest.length - r.length <= longest.loose + r.loose + ROUNDING_UM);
  const lowest = ties.reduce((m, r) => Math.min(m, r.height), longest?.height ?? lv.storeyHeight);
  const z = under ? lv.storeyHeight : lowest;
  const others = [...runs.keys()].filter((h) => h !== z).sort((a, b) => a - b);
  if (z === tallest && !others.length) return { z };
  return {
    z,
    row: rowOf(lv, roof.id, z, {
      from: under || !longest ? "storey height" : "longest walls under the outline",
      ...(under ? { under } : {}),
      ...(!under && ties.length ? { tied_heights: ties.map((r) => r.height / 1000).sort((a, b) => a - b) } : {}),
      ...(others.length ? { other_heights: others.map((h) => h / 1000) } : {}),
    }),
  };
}
