/**
 * Where a flat roof lies (card RM9.417, #2062). A roof without planes states an outline and no height, so
 * the preview takes the height of what carries it, never that of the storey's tallest wall: a chimney or a
 * building elsewhere on the storey carries nothing.
 *
 * - `roof overhang`: on the closed wall it is offset from (`Roof.wall`), and so any outline that runs
 *   parallel to one all the way round;
 * - any other `roof polygon`: on the walls under its outline. Where their heights differ, the height most of
 *   them have, by the plan area under the outline, and the lower on a tie; under none, the storey height;
 * - the roof the preview assumes: at the storey height, or on the walls where every one of them is lower.
 *
 * A wall that reaches higher goes on through (`build.ts`). A height that was chosen, or that is not the
 * tallest wall's, is ledgered (`roof-flat-height`).
 */
import { FLOOR_OVERLAP_MIN_UM2, overlapArea } from "../scene3d/overlap.js";
import type { Assumption, Level, Polygon, Roof, Um, Wall } from "../scene3d/types.js";
import { planArea } from "./slab.js";

/**
 * The least share of a wall's plan under a `roof polygon` for the wall to carry it. An outline drawn on the
 * centreline of a small thick ring has some two fifths of the ring under it; a canopy that laps the side of a
 * building has a quarter of the building's ring at the most.
 */
const CARRIES = 1 / 3;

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

/** A roof the plan writes without planes. `flue`: whether a wall is a chimney, which carries no roof. */
export function flatHeight(lv: Level, roof: Roof, flue: (w: Wall) => boolean): FlatHeight {
  const tallest = tallestOf(lv);
  const host = roof.wall === undefined ? undefined : lv.walls.find((w) => w.id === roof.wall);
  if (host) {
    const z = host.height;
    return z === tallest ? { z } : { z, row: rowOf(lv, roof.id, z, { from: "wall ring", wall: host.id }) };
  }
  const outline: Polygon = { outer: roof.ring };
  const areas = new Map<Um, number>();
  for (const w of lv.walls) {
    const under = w.footprint.reduce((s, p) => s + overlapArea(p, outline), 0);
    if (under <= FLOOR_OVERLAP_MIN_UM2 || under < planArea(w.footprint) * CARRIES || flue(w)) continue;
    areas.set(w.height, (areas.get(w.height) ?? 0) + under);
  }
  const [most, ...others] = [...areas].sort(([a, p], [b, q]) => q - p || a - b);
  const z = most?.[0] ?? lv.storeyHeight;
  if (z === tallest && !others.length) return { z };
  return {
    z,
    row: rowOf(lv, roof.id, z, {
      from: most ? "walls under the outline" : "storey height",
      ...(others.length ? { other_heights: others.map(([h]) => h / 1000).sort((a, b) => a - b) } : {}),
    }),
  };
}
