/**
 * How far a piece drawn by its outline moves to clear a doorway's approach, for the hint of `W_DOORWAY_BLOCKED`
 * (card RM9.1010). What an approach is short by is no such distance: an outline that runs into the wall has to come
 * out of it first, and one with an arm on each side brings the other arm in.
 */

import { rectOf } from "../analyze/size-rect.js";
import type { Point } from "../ast.js";
import type { WallSegment } from "../geometry.js";
import { doorLandingRect, spanAxis } from "../geometry/door-rects.js";
import { RING_READS_PER_STEP, VERTEX_EPS } from "../geometry/polygon.js";
import type { BBox } from "../geometry/rect.js";
import { polygonWallIntrusionDepth, wallIntrusionDepth } from "../geometry/wall-intrusion.js";
import type { RDoor, RFurniture, ROpening } from "../ir.js";
import { maxOf, minOf } from "../many.js";
import { outlineSpans } from "../outline-reads.js";
import { sameIsland } from "../seating-stools.js";
import type { LintContext } from "./context.js";
import { WALL_COLLISION_SLACK_MM } from "./measure.js";
import { outlinesUnread, partIn, takeOutline } from "./outline-steps.js";

type Axis = "x" | "y";
type Stretch = readonly [number, number];

/** A move that clears the approach. */
export interface ClearingMove {
  by: number;
  /** The way on the page; absent where the piece stands past one face of the wall and moves straight off it. */
  way?: string;
  along: boolean;
  /** An arm on each side of the wall and nothing between them in the doorway: off one face, it nears the other. */
  astride: boolean;
}

/** A move on the page: signed, in whole millimetres. */
interface Move {
  axis: Axis;
  by: number;
}

/**
 * The move that clears the approach of `d` for `f` and, where it is an island or a stool of one, for all that moves
 * with it. They leave the approach `short` mm short. Of the ways across the wall and along it, the least that puts
 * none of them in a wall it does not stand in already; the least of all where each does. `undefined` when none of
 * them is an outline: a rectangle moves by its shortfall. `null` when an outline is not read (the skip is filed).
 */
export function clearingMove(
  ctx: LintContext,
  d: RDoor | ROpening,
  f: RFurniture,
  short: number,
): ClearingMove | null | undefined {
  const group = f._seat || f._seating ? ctx.furniture.filter((g) => g === f || sameIsland(g, f)) : [f];
  if (!group.some((g) => g.poly)) return undefined;
  const landing = doorLandingRect(d, ctx.rules.doorwayLandingMm);
  if (!landing) return null;
  const along = spanAxis(d, ctx.rules.doorwayLandingMm)!;
  const across: Axis = along === "x" ? "y" : "x";
  const line = d.at[across];
  const half = d.host!.thickness / 2;

  // Before or after the doorway, by all of it that stands as near the wall as the approach reaches.
  const boxes = group.map((g) => rectOf(g));
  const first = minOf(boxes.map((b) => ends(b, along)[0])) - 1;
  const last = maxOf(boxes.map((b) => ends(b, along)[1])) + 1;
  const near = group.flatMap((g) => partIn(ctx, g, { ...landing, ...band(along, first, last) }) ?? []);
  if (outlinesUnread(ctx) || near.length === 0) return null;
  const slides = clearing(
    [[minOf(near.map((r) => ends(r, along)[0])), maxOf(near.map((r) => ends(r, along)[1]))]],
    ends(landing, along),
  );

  try {
    // All of it past one face: it moves off that face by what it is short, and its outline is read no further.
    const low = boxes.every((b) => ends(b, across)[1] <= line - half);
    if (low || boxes.every((b) => ends(b, across)[0] >= line + half)) {
      const off: Move = { axis: across, by: low ? -short : short };
      const move = shortest([off, ...slides.map((by) => ({ axis: along, by }))]).find((m) => !meetsWall(ctx, group, m));
      if (move)
        return {
          by: Math.abs(move.by),
          along: move !== off,
          astride: false,
          ...(move === off ? {} : { way: wayOn(move) }),
        };
    }
    const off = covered(ctx, group, landing, across);
    if (!off || off.length === 0) return null;
    const moves = shortest([
      ...clearing(off, ends(landing, across)).map((by) => ({ axis: across, by })),
      ...slides.map((by) => ({ axis: along, by })),
    ]);
    const move = moves.find((m) => !meetsWall(ctx, group, m)) ?? moves[0]!;
    const astride = off.some(([, b]) => b <= line) && off.some(([a]) => a >= line);
    return { by: Math.abs(move.by), way: wayOn(move), along: move.axis === along, astride };
  } catch (e) {
    if (e === REFUSED) return null;
    throw e;
  }
}

/** The moves of `stretches` that leave `[from, to]` clear, in whole millimetres: before them all, after them all, and
 *  the nearest each way into a gap between two that is wide enough. */
function clearing(stretches: readonly Stretch[], [from, to]: Stretch): number[] {
  const gaps = stretches.slice(1).flatMap(([b], i) => {
    const a = stretches[i]![1];
    return b - a < to - from - VERTEX_EPS ? [] : [to - b, from - a];
  });
  const on = gaps.filter((by) => by > 0);
  const back = gaps.filter((by) => by < 0);
  return [
    ...(on.length > 0 ? [minOf(on)] : []),
    ...(back.length > 0 ? [maxOf(back)] : []),
    to - stretches[0]![0],
    from - stretches.at(-1)![1],
  ].map((by) => Math.sign(by) * Math.ceil(Math.abs(by) - VERTEX_EPS));
}

/** The least first; those as long as each other in the order given. */
const shortest = (moves: readonly Move[]): Move[] => [...moves].sort((a, b) => Math.abs(a.by) - Math.abs(b.by));

/** What a read of the walls throws once its steps are refused. */
const REFUSED = Symbol();

/** Does the move put a piece of `group` in a wall it does not stand in now, as `W_FURNITURE_WALL_COLLISION` reads it? */
function meetsWall(ctx: LintContext, group: readonly RFurniture[], { axis, by }: Move): boolean {
  const take = takeOutline(ctx);
  const pay = (steps: number): void => {
    if (!take(steps)) throw REFUSED;
  };
  const { wallSegs, wallOpenings } = ctx;
  return group.some((g) => {
    const box = rectOf(g);
    const to = { ...box, [axis]: box[axis] + by };
    pay(Math.ceil(wallSegs.length / RING_READS_PER_STEP));
    const walls = wallSegs.filter((s) => mayMeet(to, s));
    if (walls.length === 0) return false;
    if (g.poly) pay(g.poly.length);
    const poly = g.poly?.map((p) => ({ ...p, [axis]: p[axis] + by }));
    const into = (s: WallSegment, r: BBox, ring: readonly Point[] | undefined): boolean =>
      (ring ? polygonWallIntrusionDepth(ring, r, s, wallOpenings, pay) : wallIntrusionDepth(r, s, wallOpenings, pay)) >
      WALL_COLLISION_SLACK_MM;
    return walls.some((s) => into(s, to, poly) && !into(s, box, g.poly));
  });
}

/** Does the box of a wall's body reach `r`? A curve's is that of its circle. */
function mayMeet(r: BBox, { a, b, arc, thickness }: WallSegment): boolean {
  const pad = thickness / 2 + (arc?.r ?? 0);
  const [p, q] = arc ? [arc.center, arc.center] : [a, b];
  return (
    Math.min(p.x, q.x) - pad < r.x + r.w &&
    Math.max(p.x, q.x) + pad > r.x &&
    Math.min(p.y, q.y) - pad < r.y + r.h &&
    Math.max(p.y, q.y) + pad > r.y
  );
}

const ends = (r: BBox, axis: Axis): Stretch => (axis === "x" ? [r.x, r.x + r.w] : [r.y, r.y + r.h]);
const band = (axis: Axis, from: number, to: number): Partial<BBox> =>
  axis === "x" ? { x: from, w: to - from } : { y: from, h: to - from };
const wayOn = ({ axis, by }: Move): string =>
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
