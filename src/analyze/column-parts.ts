/**
 * Where a storey's columns stand on the floor, for a check that asks what is in the way of a door's leaf
 * (card RM9.469).
 *
 * A column is often built into a wall, and the part of it inside the wall takes no floor the wall had
 * left. So each column is read as its rectangle less the straight wall bodies square to the page. The
 * part that stands in a doorway or cased opening is still in the way, whichever wall's body reaches
 * there. An oblique or curved wall takes nothing off a column.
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

/** The part of the straight wall run `s` from `lo` to `hi` along the page, across its thickness and
 *  {@link FLUSH_MM} past each face; `null` for a run that is not square to the page. */
function band(s: WallSegment, span: (alongX: boolean) => [number, number]): BBox | null {
  const alongX = s.a.y === s.b.y;
  if (s.arc || (!alongX && s.a.x !== s.b.x)) return null;
  const [lo, hi] = span(alongX);
  const across = (alongX ? s.a.y : s.a.x) - s.thickness / 2 - FLUSH_MM;
  const deep = s.thickness + 2 * FLUSH_MM;
  return alongX ? { x: lo, y: across, w: hi - lo, h: deep } : { x: across, y: lo, w: deep, h: hi - lo };
}

/** The bodies of the walls, each run grown by half its thickness at its ends (a drawn wall end is square,
 *  and two walls meet in a full corner). */
const wallBodies = (walls: readonly RWall[]): BBox[] =>
  walls.flatMap(segmentsOfWall).flatMap((s) => {
    const half = s.thickness / 2;
    return (
      band(s, (alongX) => {
        const [p, q] = alongX ? [s.a.x, s.b.x] : [s.a.y, s.b.y];
        return [Math.min(p, q) - half, Math.max(p, q) + half];
      }) ?? []
    );
  });

/** Where the wall is cut for a door or cased opening, or `null` for one no straight wall hosts. */
export function doorwayBox(o: RDoor | ROpening): BBox | null {
  if (!o.host) return null;
  return band(o.host, (alongX) => {
    const at = alongX ? o.at.x : o.at.y;
    return [at - o.width / 2, at + o.width / 2];
  });
}

const indexOf = (boxes: readonly BBox[], pay: (reads: number) => void) =>
  costedOverlapIndex(
    boxes.map((b) => ({ minX: b.x, minY: b.y, maxX: b.x + b.w, maxY: b.y + b.h })),
    pay,
  );

/** What `a` and `b` share, or nothing when they only touch. */
function shared(a: BBox, b: BBox): BBox[] {
  const x = Math.max(a.x, b.x);
  const y = Math.max(a.y, b.y);
  const w = Math.min(a.x + a.w, b.x + b.w) - x;
  const h = Math.min(a.y + a.h, b.y + b.h) - y;
  return w > 0 && h > 0 ? [{ x, y, w, h }] : [];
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
    pay(columns.length + walls.reduce((n, w) => n + w.points.length, 0) + passages.length);
    const bodies = wallBodies(walls);
    const doorways = passages.flatMap((p) => doorwayBox(p) ?? []);
    const nearBody = indexOf(bodies, pay);
    const nearDoorway = indexOf(doorways, pay);
    const out: ColumnPart[] = [];
    for (const column of columns) {
      if (!hasColumnBox(column)) continue;
      const { at, size } = column;
      const reach = { minX: at.x, minY: at.y, maxX: at.x + size.w, maxY: at.y + size.h };
      let rest: BBox[] = [{ x: at.x, y: at.y, w: size.w, h: size.h }];
      // What stands in a doorway is in the way whichever wall's body also reaches there: a wall written
      // with a vertex beside the jamb has a second run whose end goes past it.
      const open: BBox[] = [];
      for (const i of nearDoorway(reach)) {
        pay(2 * rest.length);
        for (const r of rest) open.push(...shared(r, doorways[i]!));
        rest = rest.flatMap((r) => without(r, doorways[i]!));
        if (rest.length === 0) break;
      }
      for (const i of rest.length === 0 ? [] : nearBody(reach)) {
        pay(rest.length);
        rest = rest.flatMap((r) => without(r, bodies[i]!));
        if (rest.length === 0) break;
      }
      for (const rect of [...open, ...rest]) out.push({ column, rect });
    }
    return out;
  });
}
