/**
 * How far a piece drawn by its outline moves to clear a doorway's approach, for the hint of `W_DOORWAY_BLOCKED`
 * (card RM9.1010). What an approach is short by is no such distance: an outline that runs into the wall has to come
 * out of it first, and one with an arm on each side brings the other arm in.
 */

import { rectOf } from "../analyze/size-rect.js";
import { doorLandingRect, spanAxis } from "../geometry/door-rects.js";
import type { BBox } from "../geometry/rect.js";
import { VERTEX_EPS } from "../geometry/polygon.js";
import type { RDoor, RFurniture, ROpening } from "../ir.js";
import { maxOf, minOf } from "../many.js";
import { outlineSpans } from "../outline-reads.js";
import { sameIsland } from "../seating-stools.js";
import type { LintContext } from "./context.js";
import { outlinesUnread, partIn, takeOutline } from "./outline-steps.js";

type Axis = "x" | "y";
type Stretch = readonly [number, number];

/** A move that clears the approach. */
export interface ClearingMove {
  by: number;
  /** The way on the page; absent where the piece stands on one side of the wall, so there is one way off it. */
  way?: string;
  /** Along the wall: the piece has an arm on each side and nothing between them in the doorway. */
  along: boolean;
}

/**
 * The move that clears the approach of `d` for `f` and, where it is an island or a stool of one, for all that moves
 * with it. They leave the approach `short` mm short. `undefined` when none of them is an outline: a rectangle moves
 * by its shortfall. `null` when an outline is not read (the skip is filed).
 */
export function clearingMove(
  ctx: LintContext,
  d: RDoor | ROpening,
  f: RFurniture,
  short: number,
): ClearingMove | null | undefined {
  const group = f._seat || f._seating ? ctx.furniture.filter((g) => g === f || sameIsland(g, f)) : [f];
  if (!group.some((g) => g.poly)) return undefined;
  const depth = ctx.rules.doorwayLandingMm;
  const landing = doorLandingRect(d, depth);
  if (!landing) return null;
  const along = spanAxis(d, depth)!;
  const across: Axis = along === "x" ? "y" : "x";
  const line = d.at[across];
  const half = d.host!.thickness / 2;
  const [lo, hi] = ends(landing, along);
  // All of it past one face: it moves off that face by what it is short, and no outline is read.
  const reach = group.map((g) => ends(rectOf(g), across));
  if (reach.every(([a]) => a >= line + half) || reach.every(([, b]) => b <= line - half))
    return { by: short, along: false };

  const off = covered(ctx, group, landing, across);
  if (!off || off.length === 0) return null;
  const [from, to] = ends(landing, across);
  const by = least(off, [from, to]);
  const sides = off[0]![0] < line && off.at(-1)![1] > line;
  if (!sides) return { by: whole(by), along: false };
  const through = off.some(([a, b]) => a < line && b > line);
  // What its nearest part in the approach takes to leave by its own face.
  const own = minOf(off.map(([a, b]) => (b <= line ? b - from : to - a)).filter((by) => by > VERTEX_EPS));
  const parts = (r: BBox): BBox[] => group.flatMap((g) => partIn(ctx, g, r) ?? []);
  if (through || Math.abs(by) <= own + VERTEX_EPS) {
    // The wall beside the doorway, as the piece meets it once moved: the other way may miss it.
    const { a, b } = d.host!;
    const meets = (move: number): boolean => {
      const body = band(across, line - half - move, line + half - move);
      const sides = [
        [Math.min(a[along], b[along]), lo],
        [hi, Math.max(a[along], b[along])],
      ] as const;
      return sides.some(([p, q]) => q > p && parts({ ...landing, ...body, ...band(along, p, q) }).length > 0);
    };
    const ways = [by, to - off[0]![0], from - off.at(-1)![1]];
    const go = meets(0) ? by : (ways.find((move) => !meets(move)) ?? by);
    return outlinesUnread(ctx) ? null : { by: whole(go), way: wayOn(across, go), along: false };
  }

  // What joins the arms crosses the wall's line beside the doorway: it moves away from it, never through it.
  const boxes = group.map((g) => rectOf(g));
  const first = minOf(boxes.map((b) => ends(b, along)[0])) - 1;
  const last = maxOf(boxes.map((b) => ends(b, along)[1])) + 1;
  const wall = { ...landing, ...band(across, line - half, line + half) };
  const arms = parts({ ...landing, ...band(along, first, last) });
  const after = last > hi && parts({ ...wall, ...band(along, hi, last) }).length > 0;
  const before = first < lo && parts({ ...wall, ...band(along, first, lo) }).length > 0;
  if (outlinesUnread(ctx) || arms.length === 0) return null;
  const on = hi - minOf(arms.map((r) => ends(r, along)[0]));
  const back = lo - maxOf(arms.map((r) => ends(r, along)[1]));
  const slide = after === before ? (on <= -back ? on : back) : after ? on : back;
  return { by: whole(slide), way: wayOn(along, slide), along: true };
}

const ends = (r: BBox, axis: Axis): Stretch => (axis === "x" ? [r.x, r.x + r.w] : [r.y, r.y + r.h]);
const band = (axis: Axis, from: number, to: number): Partial<BBox> =>
  axis === "x" ? { x: from, w: to - from } : { y: from, h: to - from };
const whole = (by: number): number => Math.ceil(Math.abs(by) - VERTEX_EPS);
const wayOn = (axis: Axis, by: number): string =>
  axis === "x" ? (by > 0 ? "right" : "left") : by > 0 ? "down the page" : "up the page";

/** The stretches along `axis` the pieces cover of the endless strip `r` runs in, in order and joined where they meet;
 *  `null` when an outline is not read. */
function covered(ctx: LintContext, group: readonly RFurniture[], r: BBox, axis: Axis): Stretch[] | null {
  const other: Axis = axis === "x" ? "y" : "x";
  const boxes = group.map((g) => rectOf(g));
  const lo = minOf(boxes.map((b) => ends(b, axis)[0]));
  const hi = maxOf(boxes.map((b) => ends(b, axis)[1]));
  const strip: BBox = { ...r, ...band(axis, lo - 1, hi + 1) };
  const [near, far] = ends(strip, other);
  const found: Stretch[] = [];
  for (const [i, g] of group.entries()) {
    const [a, b] = ends(boxes[i]!, other);
    if (b <= near || a >= far) continue;
    const parts = g.poly ? outlineSpans(g.poly, strip, axis, takeOutline(ctx), "full") : [boxes[i]!];
    if (!parts) return null;
    for (const p of parts) found.push(ends(p, axis));
  }
  found.sort((p, q) => p[0] - q[0]);
  const out: [number, number][] = [];
  for (const [a, b] of found) {
    const last = out.at(-1);
    if (last && a <= last[1] + VERTEX_EPS) last[1] = Math.max(last[1], b);
    else out.push([a, b]);
  }
  return out;
}

/** The least move of `stretches` that leaves `[from, to]` clear: before them all, after them all, or in a gap between
 *  two that is wide enough. */
function least(stretches: readonly Stretch[], [from, to]: Stretch): number {
  let best = to - stretches[0]![0];
  const offer = (by: number): void => {
    if (Math.abs(by) < Math.abs(best)) best = by;
  };
  offer(from - stretches.at(-1)![1]);
  for (let i = 1; i < stretches.length; i++) {
    const [a, b] = [stretches[i - 1]![1], stretches[i]![0]];
    if (b - a < to - from - VERTEX_EPS) continue;
    offer(to - b);
    offer(from - a);
  }
  return best;
}
