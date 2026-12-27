/**
 * Where a flat roof lies (card RM9.417). One whose height the plan writes (`Roof.top`, card RM9.464) has its top
 * there, whatever stands under it. Any other roof without planes states an outline and no height, so the preview takes
 * the height of what carries it, never that of the storey's tallest wall: a chimney or a building elsewhere on the
 * storey carries nothing.
 *
 * - `roof overhang`: on the wall it follows (`Roof.wall`);
 * - `roof polygon`: at the storey height where a column, or a wall without a `height` of its own, stands under
 *   its outline. Else at the height the greatest length of wall inside the outline has. Lengths within 1 mm of
 *   each other are a tie, and the lower height is taken. A chimney never counts, but one built on the house does
 *   where nothing else is under the outline; without any wall it is the storey height. A wall is read on its own line (`Wall.line`), never on its share of the corners, which the
 *   order of the statements decides; one that only runs into a joint under the outline does not count;
 * - the roof the preview assumes: at the storey height, or on the walls where every one of them is lower. A chimney is
 *   none of them (card RM9.326): the slab lies on the tallest of the others.
 *
 * A wall that reaches higher goes on through (`build.ts`). A height that was chosen, or that is not the
 * tallest wall's, is ledgered (`roof-flat-height`). Under a written top the walls and posts keep their own height,
 * so they can end below it: that is ledgered too (`roof-flat-gap`, {@link gapUnder}).
 */
import type { Assumption, Level, Polygon, Pt, Roof, Um, Wall } from "../scene3d/types.js";
import { rect } from "./extrude.js";
import { edgesOf, type Line, OVERLAP_MIN_UM2, type RoofCuts, thinStrip } from "./roof.js";
import { boxOf, cornersOf, lengthInside, planArea, type Rect } from "./slab.js";
import { BoxIndex } from "./plan-index.js";
import type { SlabCuts } from "./slab-cuts.js";
import { ANNEXE_REASON } from "./stack.js";
import { maxOf, minOf } from "../many.js";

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

/**
 * What a wall is to a flat roof's height. A chimney carries none: neither one standing free, nor one built on the
 * house unless nothing else is under an outline. An `annexe` is built on the house and too wide to be a chimney: a
 * wall, and the ledger says why. `undefined`: the allowance does not reach to tell.
 */
export type ChimneyKind = "none" | "free" | "on the house" | "annexe";

/**
 * The assumed roof over a storey that has none. `chimney` is asked only where no wall reaches the storey height by
 * itself, from the tallest down to the first that is none. One it cannot tell counts as a wall, and the ledger says so.
 */
export function assumedHeight(lv: Level, id: string, chimney: (w: Wall) => ChimneyKind | undefined): FlatHeight {
  const tallest = tallestOf(lv);
  let z = Math.min(tallest, lv.storeyHeight);
  let from: Record<string, unknown> = { from: "storey height" };
  let said = z !== tallest;
  if (!lv.walls.some((w) => !w.heightAuthored && w.height >= lv.storeyHeight))
    for (const w of [...lv.walls].sort((a, b) => b.height - a.height)) {
      const kind = w.heightAuthored ? chimney(w) : "none";
      if (kind === "free" || kind === "on the house") continue;
      z = Math.min(w.height, z);
      if (z < lv.storeyHeight) from = { from: "tallest wall but a chimney" };
      if (kind === "annexe") from = { ...from, no_chimney: { wall: w.id, reason: ANNEXE_REASON } };
      if (!kind) from = { ...from, unresolved: `whether ${w.id} is a chimney: past the geometry budget` };
      said = z !== tallest || kind === "annexe" || !kind;
      break;
    }
  return said ? { z, row: rowOf(lv, id, z, from) } : { z };
}

/**
 * A roof the plan writes without planes: its written top less the slab, or on what carries it. Every comparison is
 * charged to `cuts`, as is what `chimney` asks; past its end the roof lies at the storey height, and the ledger says so.
 */
export function flatHeight(
  lv: Level,
  roof: Roof,
  chimney: (w: Wall) => ChimneyKind | undefined,
  cuts: RoofCuts,
): FlatHeight {
  if (roof.top !== undefined) {
    const z = roof.top - ROOF_MM * 1000;
    return { z, row: rowOf(lv, roof.id, z, { from: "written top", top: roof.top / 1000, slab: ROOF_MM }) };
  }
  const tallest = tallestOf(lv);
  // A flat slab with no written top clears every selected wall. An unrelated
  // taller wall can still pierce it. Report the member that set the height.
  const ids = roof.walls && new Set(roof.walls);
  const host = ids
    ? lv.walls.reduce<Wall | undefined>(
        (best, w) => (ids.has(w.id) && (!best || best.height < w.height) ? w : best),
        undefined,
      )
    : roof.wall === undefined
      ? undefined
      : lv.walls.find((w) => w.id === roof.wall);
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
  const walls = new Map<Um, number>();
  /** The same of the chimneys built on the house. */
  const stacks = new Map<Um, number>();
  const annexes: string[] = [];
  for (const w of lv.walls) {
    const run = w.line && lengthInside(w.line, w.thickness / 2 - TIE_UM, roof.ring, charge);
    if (!run) return unread();
    if (!run.inside || (run.inside <= joint + TIE_UM && run.inside < run.length - TIE_UM)) continue;
    if (!w.heightAuthored) {
      under ??= "wall without a height of its own";
      continue;
    }
    const kind = chimney(w);
    if (kind === undefined) return unread();
    if (kind === "free") continue;
    if (kind === "annexe") annexes.push(w.id);
    const to = kind === "on the house" ? stacks : walls;
    to.set(w.height, (to.get(w.height) ?? 0) + run.inside);
  }
  const runs = under || walls.size ? walls : stacks;
  const longest = Math.max(0, maxOf([...runs.values()]));
  const tied = longest > TIE_UM ? [...runs].flatMap(([h, run]) => (longest - run <= TIE_UM ? [h] : [])) : [];
  const z = under || !tied.length ? lv.storeyHeight : minOf(tied);
  const others = [...runs.keys()].filter((h) => h !== z).sort((a, b) => a - b);
  if (z === tallest && !others.length && !annexes.length) return { z };
  return {
    z,
    row: rowOf(lv, roof.id, z, {
      from: under || !tied.length ? "storey height" : "longest walls under the outline",
      ...(under ? { under } : {}),
      ...(!under && tied.length > 1 ? { tied_heights: tied.map((h) => h / 1000).sort((a, b) => a - b) } : {}),
      ...(annexes.length ? { no_chimney: { walls: annexes, reason: ANNEXE_REASON } } : {}),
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
  const hosts = roof.walls && new Set(roof.walls);
  const under = (w: Wall): boolean | undefined => {
    if (w.id === roof.wall || hosts?.has(w.id)) return true;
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
    if (
      z - height <= TIE_UM ||
      (w.heightAuthored && w.category !== "exterior" && w.id !== roof.wall && !hosts?.has(w.id))
    )
      continue;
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

/** The flat roof's width limit applies to a return attached to a wider
 * slab too. An edge and a facing edge (possibly of a hole) bound a strip
 * over the interval where they run alongside one another. Remove just
 * those strips, then apply the area limit to any isolated corners. */
const MM = 1000;

/** Rings after a cut have solid on their left, including at a hole. */
function strip(a: Pt, b: Pt, c: Pt, d: Pt): Polygon | undefined {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len = Math.hypot(dx, dy);
  const offset = (p: Pt) => dx * (p[1] - a[1]) - dy * (p[0] - a[0]);
  const across = offset(c);
  if (!(across > 0 && across < MM * len && across === offset(d))) return;
  const along = (p: Pt) => dx * (p[0] - a[0]) + dy * (p[1] - a[1]);
  const lo = Math.max(0, along(d));
  const hi = Math.min(along(b), along(c));
  if (lo >= hi) return;
  const at = (t: number, h: number): Pt => [
    a[0] + Math.round((t * dx - h * dy) / along(b)),
    a[1] + Math.round((t * dy + h * dx) / along(b)),
  ];
  return { outer: [at(lo, 0), at(hi, 0), at(hi, across), at(lo, across)] };
}

/** A failed width check leaves the same decision to the caller as a failed cut. */
export function wideParts(p: Polygon, cuts: SlabCuts, omit: (p: Polygon) => void): Polygon[] | null {
  if (!cuts.charge(1 + (p.holes?.length ?? 0))) return null;
  const n = cornersOf([p]);
  if (!cuts.charge(n * n)) return null;
  if (planArea([p]) <= OVERLAP_MIN_UM2 || thinStrip(p)) {
    omit(p);
    return [];
  }
  // Only edges within a millimetre can face each other across a sliver.
  // Index all the edges once, including the edges of holes.
  if (!cuts.charge(n * 2)) return null;
  const edges = [p.outer, ...(p.holes ?? [])].flatMap(edgesOf);
  const index = new BoxIndex<{ box: Rect; edge: Line; i: number }>((cost) => cuts.charge(cost));
  for (const [i, edge] of edges.entries()) index.add({ box: boxOf(edge), edge, i });
  const strips: Polygon[] = [];
  for (const [i, edge] of edges.entries()) {
    const [x0, y0, x1, y1] = boxOf(edge);
    const near = index.near([x0 - MM, y0 - MM, x1 + MM, y1 + MM]);
    if (!near) return null;
    for (const { i: j, edge: other } of near) {
      if (j <= i) continue;
      const part = strip(...edge, ...other);
      if (!part) continue;
      // Bound the list before the split can reserve all its edge pairs.
      if (!cuts.charge(4 * (1 + strips.length))) return null;
      strips.push(part);
    }
  }
  if (!strips.length) return [p];
  const split = cuts.cut(p, strips, "roof");
  if (!split || !cuts.charge(split.clear.length + split.under.length)) return null;
  if (!cuts.charge(cornersOf(split.clear) ** 2)) return null;
  for (const q of split.under) omit(q);
  return split.clear.filter((q) => {
    if (planArea([q]) > OVERLAP_MIN_UM2 && !thinStrip(q)) return true;
    omit(q);
    return false;
  });
}
