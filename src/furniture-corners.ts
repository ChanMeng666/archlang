/**
 * The corner between a piece's front and its side (ADR 0029 §4): the geometry behind `clear corners`.
 *
 * The rectangle runs out from the corner of the footprint, as deep as the side's `clear` one way and the
 * front's the other. What is measured is the shortest straight move that takes an obstacle out of it: past
 * the side's depth, or past the front's. Pure arithmetic, like `./furniture-relation.ts`; lint judges it.
 */

import { footprintOutline } from "./drawn-runs.js";
import type { DoorSwing } from "./geometry.js";
import type { RFurniture } from "./ir.js";
import type { BBox } from "./geometry/rect.js";
import { RING_READS_PER_STEP } from "./geometry/polygon.js";
import type { StoreyAllowance } from "./lint/storey-allowance.js";
import { maxOf } from "./many.js";
import {
  allowOf,
  type Axis,
  BOX_SLACK_MM,
  clearStrips,
  clippedFootprintBounds,
  type DeclaredObstacle,
  type DeclaredWorld,
  familyOf,
  ownSideEdge,
  POLYGON_STEPS,
  polygonStandoff,
  standoff,
  type Strip,
  stripOn,
  stripRect,
  SWING_STEPS,
  swingStandoff,
  wallBoxes,
} from "./furniture-relation.js";

/** One corner: the side it is on, and the side's and the front's own strips, whose depths are its sides. */
export interface ClearCorner {
  side: "left" | "right";
  beside: Strip;
  ahead: Strip;
}

/** How far an obstacle is inside a corner by the shorter way out (`short`), and that way on the page. */
export interface CornerMeasure {
  /** 0 when nothing stands in it. */
  short: number;
  way?: Axis;
  by: DeclaredObstacle | null;
}

/** The corners a resolved `clear corners` asks for: one for each side written. */
export function clearCorners(f: RFurniture): ClearCorner[] {
  const c = f._clear;
  if (!c?.corners || c.front === undefined) return [];
  const rect = { x: f.at.x, y: f.at.y, w: f.size.w, h: f.size.h };
  const ahead = clearStrips(rect, f.rotate, "front", c.front)[0]!;
  return (["left", "right"] as const).flatMap((side) => {
    const depth = c[side] ?? c.sides;
    return depth === undefined ? [] : [{ side, beside: stripOn(rect, ownSideEdge(f, side), depth), ahead }];
  });
}

/** The obstacle itself: what two findings about one thing share. */
export const obstacleOf = (o: DeclaredObstacle): object =>
  o.kind === "furniture" ? o.piece : o.kind === "wall" ? o.seg : o.kind === "swing" ? o.door : o.column;

/** Where a box begins and ends along a strip's normal, from its face. */
function spanOn({ face, u }: Strip, b: BBox): [number, number] {
  const [from, to] = u.x !== 0 ? [b.x, b.x + b.w] : [b.y, b.y + b.h];
  return u.x + u.y > 0 ? [from - face, to - face] : [face - to, face - from];
}

/** The two ways out of the corner for a box square to the page, `null` when they share no area. */
function boxWays(c: ClearCorner, b: BBox): [number, number] | null {
  const [s, sEnd] = spanOn(c.beside, b);
  const [t, tEnd] = spanOn(c.ahead, b);
  const w = Math.min(sEnd, c.beside.depth) - Math.max(s, 0);
  const d = Math.min(tEnd, c.ahead.depth) - Math.max(t, 0);
  return w <= 0 || d <= 0 || 2 * w * d <= 1e-9 ? null : [c.beside.depth - s, c.ahead.depth - t];
}

/** `s` across the depth of `over` only, its face moved `back` so that no part of a shape lies behind it. */
function band(s: Strip, over: Strip, back: number): Strip {
  const r = stripRect(over);
  const [lo, hi] = s.u.x !== 0 ? [r.y, r.y + r.h] : [r.x, r.x + r.w];
  return { u: s.u, face: s.face - (s.u.x + s.u.y) * back, lo, hi, depth: s.depth + back };
}

/** The two ways out for any convex shape. Moved one way it stays within the other's depth, so only the part
 *  within that depth can hold it back; it is read whole along the move. `near` is its least standoff, or less. */
function shapeWays(
  c: ClearCorner,
  near: (s: Strip) => number,
  read: (s: Strip) => number | null,
): [number, number] | null {
  if (read(band(c.beside, c.ahead, 0)) === null) return null;
  const way = (s: Strip, over: Strip): number => {
    const back = Math.max(0, -near(s));
    return s.depth + back - (read(band(s, over, back)) ?? s.depth + back);
  };
  return [way(c.beside, c.ahead), way(c.ahead, c.beside)];
}

/** Measure one corner against a world. `named` are obstacles passed over, and `clear corners allow <kind>` passes
 *  over its pieces, adding to `passed` those in the corner. `null`: `pairs` ran out, and nothing is known. A tie keeps the first, in the order furniture, walls, swings, columns. */
export function measureCorner(
  c: ClearCorner,
  self: RFurniture,
  world: DeclaredWorld,
  pairs: StoreyAllowance,
  named?: ReadonlySet<object>,
  passed?: Map<number, number>,
): CornerMeasure | null {
  const { furniture, segments, swings, columns } = world;
  const reads = furniture.length + segments.length + swings.length + columns.length;
  if (pairs.stop || !pairs.take(Math.ceil((2 * reads) / RING_READS_PER_STEP))) return null;
  const allow = allowOf(self._clear?.cornersAllow, pairs);
  if (allow === null) return null;
  let out: CornerMeasure = { short: 0, by: null };
  const take = (ways: [number, number] | null, by: DeclaredObstacle): void => {
    if (!ways || named?.has(obstacleOf(by))) return;
    const [aside, on] = ways;
    const short = Math.min(aside, on);
    if (short > out.short) out = { short, way: on <= aside ? c.ahead.u : c.beside.u, by };
  };
  for (const [i, piece] of furniture.entries()) {
    if (piece === self || piece._seat?.of === self) continue;
    let ways = boxWays(c, { ...piece.at, ...piece.size });
    const poly = ways && footprintOutline(piece);
    if (poly) {
      if (!pairs.take(24 * poly.length)) return null;
      const near = (s: Strip): number => spanOn(s, { ...piece.at, ...piece.size })[0];
      const read = (s: Strip): number | null => {
        const part = clippedFootprintBounds(poly, stripRect(s));
        return part && spanOn(s, part)[0];
      };
      ways = shapeWays(c, near, read);
    }
    if (!ways || !allow?.has(familyOf(piece.category))) take(ways, { kind: "furniture", piece });
    else passed?.set(i, 0);
  }
  for (const { seg, body, x0, y0, x1, y1, square } of wallBoxes(segments)) {
    const ways = boxWays(c, { x: x0, y: y0, w: x1 - x0, h: y1 - y0 });
    if (!ways) continue;
    if (!square && !pairs.take(3 * POLYGON_STEPS)) return null;
    const near = (s: Strip): number => -maxOf(body.map((p) => -standoff(s, p)));
    take(square ? ways : shapeWays(c, near, (s) => polygonStandoff(s, body)), { kind: "wall", seg });
  }
  for (const { door, swing } of swings) {
    const reach = swing.radius + BOX_SLACK_MM;
    const { x, y } = swing.hinge;
    if (!boxWays(c, { x: x - reach, y: y - reach, w: 2 * reach, h: 2 * reach })) continue;
    if (!pairs.take(3 * SWING_STEPS)) return null;
    take(swingWays(c, swing), { kind: "swing", door });
  }
  for (const column of columns) take(boxWays(c, { ...column.at, ...column.size }), { kind: "column", column });
  return out;
}

const swingWays = (c: ClearCorner, sw: DoorSwing): [number, number] | null =>
  shapeWays(
    c,
    (s) => standoff(s, sw.hinge) - sw.radius,
    (s) => swingStandoff(s, sw),
  );
