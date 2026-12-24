/**
 * Where a storey's columns stand on the floor, for a check that asks what is in the way of a door's leaf
 * (card RM9.469).
 *
 * A column is often built into a wall, and the part of it inside the wall takes no floor the wall had
 * left. So each column is read as its rectangle less the straight wall bodies square to the page, their
 * doorways and cased openings cut out: a column that stands in a doorway is still in the way. An oblique
 * or curved wall takes nothing off a column.
 *
 * Pure, and counted: every read is taken from an allowance before it is made. When it is short no column
 * is read at all, and the caller says so.
 */

import { segmentsOfWall, type WallSegment } from "../geometry.js";
import { costedOverlapIndex } from "../geometry/grid-index.js";
import { RING_READS_PER_STEP } from "../geometry/polygon.js";
import type { BBox } from "../geometry/rect.js";
import type { RColumn, RDoor, ROpening, RWall } from "../ir.js";
import { hasColumnBox } from "../plugin-shape.js";

/** A part of a column that no wall holds. A column cut by a wall can have several. */
export interface ColumnPart {
  column: RColumn;
  rect: BBox;
}

/** Take `steps` off an allowance; false, taking nothing, when it is short (`StoreyAllowance.take`). */
export type TakeSteps = (steps: number) => boolean;

/** How far past its face a wall still holds a column (mm): one drawn a rounding proud of it is flush. */
const FLUSH_MM = 1;

/** Thrown when the allowance is short, so no half-read list is returned. */
const SHORT = new Error("the column allowance is short");

const payFrom =
  (take: TakeSteps) =>
  (reads: number): void => {
    if (!take(Math.ceil(reads / RING_READS_PER_STEP))) throw SHORT;
  };

function orShort<T>(read: () => T): T | null {
  try {
    return read();
  } catch (e) {
    if (e === SHORT) return null;
    throw e;
  }
}

/** The bodies of the straight walls square to the page, grown by {@link FLUSH_MM} at their faces and by
 *  half their thickness at their ends (a drawn wall end is square, and two walls meet in a full corner),
 *  less the span of every door and cased opening they host. */
function solidBodies(
  walls: readonly RWall[],
  passages: readonly (RDoor | ROpening)[],
  pay: (reads: number) => void,
): BBox[] {
  pay(walls.reduce((n, w) => n + w.points.length, 0) + passages.length);
  const hosted = new Map<string, Array<RDoor | ROpening>>();
  const keyOf = (s: WallSegment): string => `${s.wallId}|${s.index}`;
  for (const p of passages) {
    if (!p.host) continue;
    const key = keyOf(p.host);
    const list = hosted.get(key);
    if (list) list.push(p);
    else hosted.set(key, [p]);
  }
  const out: BBox[] = [];
  for (const w of walls)
    for (const s of segmentsOfWall(w)) {
      const alongX = s.a.y === s.b.y;
      if (s.arc || (!alongX && s.a.x !== s.b.x)) continue;
      const half = s.thickness / 2;
      const [p, q] = alongX ? [s.a.x, s.b.x] : [s.a.y, s.b.y];
      const cuts = (hosted.get(keyOf(s)) ?? []).map((o): [number, number] => {
        const at = alongX ? o.at.x : o.at.y;
        return [at - o.width / 2, at + o.width / 2];
      });
      pay(1 + cuts.length * (1 + Math.ceil(Math.log2(cuts.length + 1))));
      cuts.sort((a, b) => a[0] - b[0]);
      const across = (alongX ? s.a.y : s.a.x) - half - FLUSH_MM;
      const deep = s.thickness + 2 * FLUSH_MM;
      const piece = (lo: number, hi: number): void => {
        if (hi > lo)
          out.push(alongX ? { x: lo, y: across, w: hi - lo, h: deep } : { x: across, y: lo, w: deep, h: hi - lo });
      };
      let from = Math.min(p, q) - half;
      for (const [lo, hi] of cuts) {
        piece(from, lo);
        from = Math.max(from, hi);
      }
      piece(from, Math.max(p, q) + half);
    }
  return out;
}

/** `r` less `cut`: up to four rectangles that do not overlap. */
function without(r: BBox, cut: BBox): BBox[] {
  const x0 = Math.max(r.x, cut.x);
  const x1 = Math.min(r.x + r.w, cut.x + cut.w);
  const y0 = Math.max(r.y, cut.y);
  const y1 = Math.min(r.y + r.h, cut.y + cut.h);
  if (!(x1 > x0 && y1 > y0)) return [r];
  return [
    { x: r.x, y: r.y, w: r.w, h: y0 - r.y },
    { x: r.x, y: y1, w: r.w, h: r.y + r.h - y1 },
    { x: r.x, y: y0, w: x0 - r.x, h: y1 - y0 },
    { x: x1, y: y0, w: r.x + r.w - x1, h: y1 - y0 },
  ].filter((b) => b.w > 0 && b.h > 0);
}

/**
 * The parts of `columns` that stand clear of the walls, in source order, or `null` when `take` is short.
 * One a plugin draws with no `size` has no rectangle and is passed over: a lint rule files
 * `unsized-column` for it.
 */
export function columnParts(
  columns: readonly RColumn[],
  walls: readonly RWall[],
  passages: readonly (RDoor | ROpening)[],
  take: TakeSteps,
): ColumnPart[] | null {
  if (columns.length === 0) return [];
  return orShort(() => {
    const pay = payFrom(take);
    pay(columns.length);
    const bodies = solidBodies(walls, passages, pay);
    const near = costedOverlapIndex(
      bodies.map((b) => ({ minX: b.x, minY: b.y, maxX: b.x + b.w, maxY: b.y + b.h })),
      pay,
    );
    const out: ColumnPart[] = [];
    for (const column of columns) {
      if (!hasColumnBox(column)) continue;
      const { at, size } = column;
      let parts: BBox[] = [{ x: at.x, y: at.y, w: size.w, h: size.h }];
      for (const i of near({ minX: at.x, minY: at.y, maxX: at.x + size.w, maxY: at.y + size.h })) {
        pay(parts.length);
        parts = parts.flatMap((r) => without(r, bodies[i]!));
        if (parts.length === 0) break;
      }
      for (const rect of parts) out.push({ column, rect });
    }
    return out;
  });
}
