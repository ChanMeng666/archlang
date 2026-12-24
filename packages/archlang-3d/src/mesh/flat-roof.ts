/**
 * Where a flat roof lies (card RM9.417). One whose height the plan writes (`Roof.top`, card RM9.464) has its top
 * there, whatever stands under it. Any other roof without planes states an outline and no height, so the preview takes
 * the height of what carries it, never that of the storey's tallest wall: a chimney or a building elsewhere on the
 * storey carries nothing.
 *
 * - `roof overhang`: on the wall it follows (`Roof.wall`);
 * - `roof polygon`: at the storey height where a column, or a wall without a `height` of its own, stands under
 *   its outline. Else at the height the greatest length of wall inside the outline has. Lengths within 1 mm of
 *   each other are a tie, and the lower height is taken. A chimney never counts; without any wall it is the
 *   storey height. A wall is read on its own line (`Wall.line`), never on its share of the corners, which the
 *   order of the statements decides; one that only runs into a joint under the outline does not count;
 * - the roof the preview assumes: at the storey height, or on the walls where every one of them is lower.
 *
 * A wall that reaches higher goes on through (`build.ts`). A height that was chosen, or that is not the
 * tallest wall's, is ledgered (`roof-flat-height`). Under a written top the walls and posts keep their own height,
 * so they can end below it: that is ledgered too (`roof-flat-gap`, {@link gapUnder}).
 */
import type { Assumption, Level, Polygon, Roof, Um, Wall } from "../scene3d/types.js";
import { rect } from "./extrude.js";
import { OVERLAP_MIN_UM2, type RoofCuts } from "./roof.js";
import { lengthInside } from "./slab.js";

/** The assumed thickness of a flat roof's slab. */
export const ROOF_MM = 150;

/** Two lengths nearer than this (µm) are one: each corner of a wall and of an outline is rounded to the micrometre. */
const TIE_UM = 1000;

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

/**
 * A roof the plan writes without planes: its written top less the slab, or on what carries it. `chimney`: whether a wall is one, `undefined` when `cuts` does not
 * reach to tell. Every comparison is charged to `cuts`; past its end the roof lies at the storey height, and
 * the ledger says so.
 */
export function flatHeight(
  lv: Level,
  roof: Roof,
  chimney: (w: Wall) => boolean | undefined,
  cuts: RoofCuts,
): FlatHeight {
  if (roof.top !== undefined) {
    const z = roof.top - ROOF_MM * 1000;
    return { z, row: rowOf(lv, roof.id, z, { from: "written top", top: roof.top / 1000, slab: ROOF_MM }) };
  }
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
      unresolved:
        "what stands under the outline was not measured: past the geometry budget, or a wall without its line",
    }),
  });
  const charge = (n: number): boolean => cuts.charge(n);
  /** How far a wall outside the outline may reach under it: into the corner it shares with a wall that stands there. */
  const joint = lv.walls.reduce((m, w) => Math.max(m, w.thickness), 0);
  let under: string | undefined;
  for (const { at, size } of lv.columns) {
    const area = cuts.shared(rect(at[0], at[1], at[0] + size.w, at[1] + size.h), outline);
    if (area === undefined) return unread();
    if (area > OVERLAP_MIN_UM2) under = "column";
  }
  /** The length (µm) inside the outline of the walls of each height. */
  const runs = new Map<Um, number>();
  for (const w of lv.walls) {
    const run = w.line && lengthInside(w.line, w.thickness / 2 - TIE_UM, roof.ring, charge);
    if (!run) return unread();
    if (!run.inside || (run.inside <= joint + TIE_UM && run.inside < run.length - TIE_UM)) continue;
    if (!w.heightAuthored) {
      under ??= "wall without a height of its own";
      continue;
    }
    const flue = chimney(w);
    if (flue === undefined) return unread();
    if (flue) continue;
    runs.set(w.height, (runs.get(w.height) ?? 0) + run.inside);
  }
  const longest = Math.max(0, ...runs.values());
  const tied = longest > TIE_UM ? [...runs].flatMap(([h, run]) => (longest - run <= TIE_UM ? [h] : [])) : [];
  const z = under || !tied.length ? lv.storeyHeight : Math.min(...tied);
  const others = [...runs.keys()].filter((h) => h !== z).sort((a, b) => a - b);
  if (z === tallest && !others.length) return { z };
  return {
    z,
    row: rowOf(lv, roof.id, z, {
      from: under || !tied.length ? "storey height" : "longest walls under the outline",
      ...(under ? { under } : {}),
      ...(!under && tied.length > 1 ? { tied_heights: tied.map((h) => h / 1000).sort((a, b) => a - b) } : {}),
      ...(others.length ? { other_heights: others.map((h) => h / 1000) } : {}),
    }),
  };
}

/**
 * The ledger row of the gap between a roof's written top, less the slab, and what stands under it and ends lower;
 * `undefined` where there is none. Counted: the wall it follows, a post, an exterior wall, and any other wall without a
 * `height` of its own (a partition with one is as low as the plan wants it). A wall whose face the outline runs along
 * counts, one that only runs into a corner there does not ({@link flatHeight}). `heightOf`: how high a wall is built.
 * What the storey above (`upper`, its floor's outline) stands on is left out: the building goes on there.
 * Charged to `cuts`; past its end the row says that the rest was not measured.
 */
export function gapUnder(
  lv: Level,
  roof: Roof,
  heightOf: (w: Wall) => Um,
  cuts: RoofCuts,
  upper: readonly Polygon[],
): Assumption | undefined {
  if (roof.top === undefined) return undefined;
  const z = roof.top - ROOF_MM * 1000;
  const outline: Polygon = { outer: roof.ring };
  const [walls, columns]: [string[], string[]] = [[], []];
  let [low, unread] = [z, false];
  const joint = lv.walls.reduce((m, w) => Math.max(m, w.thickness), 0);
  /** Whether `plan` lies under one of `over`, `undefined` past the allowance. */
  const overlaps = (plan: readonly Polygon[], over: readonly Polygon[]): boolean | undefined => {
    for (const p of plan)
      for (const q of over) {
        const area = cuts.shared(p, q);
        if (area === undefined) return undefined;
        if (area > OVERLAP_MIN_UM2) return true;
      }
    return false;
  };
  const under = (w: Wall): boolean | undefined => {
    if (w.id === roof.wall) return true;
    if (!w.line) return overlaps(w.footprint, [outline]);
    const run = lengthInside(w.line, w.thickness / 2 + TIE_UM, roof.ring, (n) => cuts.charge(n));
    return run && run.inside > 0 && (run.inside > joint + TIE_UM || run.inside >= run.length - TIE_UM);
  };
  const count = (
    ids: string[],
    id: string,
    height: Um,
    plan: readonly Polygon[],
    stands: boolean | undefined,
  ): void => {
    const carries = stands ? overlaps(plan, upper) : false;
    if (stands === undefined || carries === undefined) unread = true;
    if (!stands || carries !== false) return;
    ids.push(id);
    low = Math.min(low, height);
  };
  for (const w of lv.walls) {
    if (unread) break;
    const height = heightOf(w);
    if (z - height <= TIE_UM || (w.heightAuthored && w.category !== "exterior" && w.id !== roof.wall)) continue;
    count(walls, w.id, height, w.footprint, under(w));
  }
  // A post stands to its storey's height.
  for (const c of z - lv.storeyHeight > TIE_UM ? lv.columns : []) {
    if (unread) break;
    const plan = [rect(c.at[0], c.at[1], c.at[0] + c.size.w, c.at[1] + c.size.h)];
    count(columns, c.id, lv.storeyHeight, plan, overlaps(plan, [outline]));
  }
  if (!unread && !walls.length && !columns.length) return undefined;
  return {
    kind: "roof",
    id: roof.id,
    field: `gap_mm(L${lv.level})`,
    value: {
      gap: (z - low) / 1000,
      ...(walls.length ? { walls } : {}),
      ...(columns.length ? { columns } : {}),
      ...(unread ? { unresolved: "not every wall and post was measured: past the geometry budget" } : {}),
    },
    provenance: "derived",
    rule: "roof-flat-gap",
  };
}
