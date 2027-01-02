/**
 * How far a piece drawn by its outline moves to clear a doorway's approach, for the hint of `W_DOORWAY_BLOCKED`
 * (card RM9.1010). What an approach is short by is no such distance: an outline that runs into the wall has to come
 * out of it first, and one with an arm on each side brings the other arm in.
 *
 * Step meter (`MAX_EVAL_STEPS`): checking where a move would leave the piece charges each piece, wall, door, room and
 * corner it reads, to one allowance a run of its own. So a hint takes nothing from what the warnings are found with.
 */

import { pointInRoomBox } from "../analyze.js";
import { rectOf } from "../analyze/size-rect.js";
import { outlineInRoomBox } from "../analyze/room-kind-checks.js";
import type { Point } from "../ast.js";
import { chargeSteps } from "../expr.js";
import { clearWorldOf } from "../furniture-relation.js";
import { doorLeaves, type WallSegment } from "../geometry.js";
import { doorLandingRect, spanAxis } from "../geometry/door-rects.js";
import { polygonEdges, rectRing, RING_READS_PER_STEP, VERTEX_EPS } from "../geometry/polygon.js";
import type { BBox } from "../geometry/rect.js";
import { sectorIntersectsRect, swingGap, swingMeetsPolygon } from "../geometry/swing-overlap.js";
import { polygonWallIntrusionDepth, wallIntrusionDepth } from "../geometry/wall-intrusion.js";
import type { RDoor, RFurniture, ROpening } from "../ir.js";
import { maxOf, minOf } from "../many.js";
import { outlineSpans, pieceMid } from "../outline-reads.js";
import { sameIsland } from "../seating-stools.js";
import type { LintContext } from "./context.js";
import { inApproach, placementClear } from "./fixture-paste.js";
import { WALL_COLLISION_SLACK_MM } from "./measure.js";
import { outlinesUnread, partIn, takeOutline } from "./outline-steps.js";
import { pairReads } from "./pair-steps.js";
import { drawStorey } from "./plan-steps.js";
import { keepsSeats, keepsZones, movesAlone, shifted } from "./rules/furniture-relations.js";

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
 * with it. They leave the approach `short` mm short. Of the ways across the wall and along it, the least that brings
 * no warning of a placement rule ({@link settles}), so the distance holds when it is followed. `undefined` when none of
 * them is an outline: a rectangle moves by its shortfall. `null` when no such move is found, or an outline is not
 * read (the skip is filed): the hint then gives no distance.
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

  const fits = (m: Move): boolean => !meetsWall(ctx, group, m) && settles(ctx, group, m);
  try {
    // All of it past one face: it moves off that face by what it is short, and its outline is read no further.
    const low = boxes.every((b) => ends(b, across)[1] <= line - half);
    if (low || boxes.every((b) => ends(b, across)[0] >= line + half)) {
      const off: Move = { axis: across, by: low ? -short : short };
      const move = shortest([off, ...slides.map((by) => ({ axis: along, by }))]).find(fits);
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
    const move = moves.find(fits);
    if (!move) return null;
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

/** What the checks of moves have spent: one count for all the storeys of a run, which share their steps, or for the
 *  one storey, whose wall list every copy of its context shares. */
const SPENT = new WeakMap<object, { steps: number; stopped: boolean }>();

/** Would `group`, moved so, stand clear of all the placement rules read? An outline is read by the boxes of its parts
 *  between corners, each of which holds the part: a slanted one is so refused some places where it would fit. */
function settles(ctx: LintContext, group: readonly RFurniture[], { axis, by }: Move): boolean {
  const run = ctx.building.planSteps ?? ctx.wallSegs;
  const purse = SPENT.get(run) ?? { steps: 0, stopped: false };
  SPENT.set(run, purse);
  if (purse.stopped) {
    ctx.skip("hint-budget");
    return false;
  }
  const read = drawStorey(undefined, purse.steps, () => {
    if (!movesAlone(ctx, group)) return false;
    const there = group.map((g) => shifted(g, { x: 0, y: 0, [axis]: by }));
    // It stays in the room it is in: another has a use and pieces of its own.
    const inRooms = (g: RFurniture): string => {
      if (g.poly) chargeSteps(pairReads(g.poly.length ** 2));
      const mid = pieceMid(g);
      return ctx.rooms
        .filter(({ id }) => {
          const room = ctx.roomRects.get(id);
          chargeSteps(pairReads(room?.poly?.length ?? 4));
          return room !== undefined && pointInRoomBox(mid, room);
        })
        .map(({ id }) => id)
        .join(" ");
    };
    if (group.some((g, i) => inRooms(g) !== inRooms(there[i]!))) return false;
    chargeSteps(2 * ctx.furniture.length);
    const others = ctx.furniture.filter((f) => !group.includes(f));
    // A leaf the group meets where it stands has its warning, which the move need not end; its doorway still counts.
    const met = ctx.doors.filter((d) => !d.on && group.some((g) => inSwing(ctx, d, g)));
    const doors = ctx.doors.filter((d) => !met.includes(d));
    const near = { ...ctx, doors, furniture: others, skip: () => {}, payPlacement: chargeSteps };
    for (const g of there) {
      const room = g.room === undefined ? undefined : ctx.roomRects.get(g.room);
      if (room) {
        const ring = g.poly ?? rectRing(rectOf(g));
        const read = (reads: number): boolean => {
          chargeSteps(pairReads(reads));
          return true;
        };
        if (!outlineInRoomBox(ring, room, read)) return false;
      }
      for (const part of partsOf(g)) {
        chargeSteps(met.length);
        if (met.some((d) => inApproach(d, part, ctx.rules.doorwayLandingMm))) return false;
        if (!placementClear(near, part, g.category, g.rotate ?? 0, g)) return false;
      }
    }
    chargeSteps(ctx.wallSegs.length + ctx.doors.length + ctx.columns.length);
    const world = clearWorldOf(ctx.furniture, ctx.ir.walls, ctx.doors, ctx.columns);
    return keepsZones(ctx, group, there, world) && keepsSeats(ctx, group, there);
  });
  purse.steps += read.spent;
  if (read.stop) {
    purse.stopped = true;
    ctx.skip("hint-budget");
    return false;
  }
  return read.value;
}

/** Does a leaf of `d` meet `f`, as `W_SWING_OBSTRUCTED` reads it? */
function inSwing(ctx: LintContext, d: RDoor, f: RFurniture): boolean {
  const clr = ctx.rules.swingClearanceMm;
  const box = rectOf(f);
  chargeSteps(1);
  return doorLeaves(d).some((s) => {
    if (!f.poly) return sectorIntersectsRect(s, box, clr);
    if (swingGap(s, box) > clr) return false;
    chargeSteps(12 * f.poly.length);
    return swingMeetsPolygon(s, f.poly, clr);
  });
}

/** Boxes that cover a piece: between each two heights a corner stands at, one round each stretch of it. */
function partsOf(f: RFurniture): BBox[] {
  if (!f.poly) return [rectOf(f)];
  const n = f.poly.length;
  chargeSteps(n * (1 + Math.ceil(Math.log2(n))));
  const at = [...new Set(f.poly.map((p) => p.y))].sort((a, b) => a - b);
  chargeSteps(pairReads(at.length * n));
  const edges = polygonEdges(f.poly);
  return at.slice(1).flatMap((to, i) => {
    const from = at[i]!;
    // No edge starts or ends between the two, so those over it bound its stretches, two and two.
    const over = edges
      .filter(([a, b]) => a.y <= from !== b.y <= from)
      .map(([a, b]) => [from, to].map((y) => a.x + ((b.x - a.x) * (y - a.y)) / (b.y - a.y)) as [number, number])
      .sort((a, b) => a[0] + a[1] - b[0] - b[1]);
    return over.flatMap((low, k) => {
      if (k % 2 === 1) return [];
      const x = minOf(low);
      return [{ x, y: from, w: maxOf(over[k + 1]!) - x, h: to - from }];
    });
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
