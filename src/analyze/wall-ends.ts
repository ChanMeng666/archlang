/**
 * **Wall ends as drawn**: the outline a wall's end is drawn with, and whether a drawn end touches
 * another wall ({@link isFreeWallEnd}). Read by the open-shell reading (`./open-shell.ts`, where a
 * shell end is defined), the enclosure rules, and the site keeps (`src/keep-site.ts`), which ask
 * it inside `compile()`: this module imports nothing only `describe()` or `lint()` reads.
 *
 * Bounded by its callers: one end costs {@link END_STATIONS} stations, each against every segment.
 */

import type { Point } from "../ast.js";
import { distPointToWallSegment, hasClosingSegment, segmentDirAt, type WallSegment } from "../geometry.js";
import { edgeStart, PointInterner, wallBand } from "../geometry/band.js";
import { pointInPolygon } from "../geometry/polygon.js";
import type { RWall } from "../ir.js";
import { wallEndsOf } from "../ir/side-tables.js";

/** Float dust on whole-millimetre geometry. */
const EPS = 1e-6;

/** The drawn outlines {@link drawnEnds} gives, by the wall's id and the segment's index. */
export type DrawnEnds = ReadonlyMap<string, readonly Point[]>;

const endKey = (s: { wallId: string; index: number }): string => `${s.index}|${s.wallId}`;

/** The outline of each end segment that stops on a corner's face instead of a square cap (ADR 0027 §1).
 *  A free end, which stops on its own end point, is read out to where its cap would stand: nothing else
 *  stands there, and a slit is measured from cap to cap (RM-D430). */
export function drawnEnds(walls: readonly RWall[]): DrawnEnds {
  const out = new Map<string, readonly Point[]>();
  for (const w of walls) {
    const ends = wallEndsOf(w);
    if (!ends) continue;
    const last = w.points.length - 2;
    for (const index of new Set([0, last])) {
      const start = index === 0 && !ends.start?.free ? ends.start : undefined;
      const end = index === last && !ends.end?.free ? ends.end : undefined;
      if (w.arcs?.[index] || !(start || end)) continue;
      const alone = { thickness: w.thickness, closed: false, points: w.points.slice(index, index + 2) };
      const [loop] = wallBand(alone, new PointInterner(), undefined, { start, end });
      if (loop) out.set(endKey({ wallId: w.id, index }), loop.map(edgeStart));
    }
  }
  return out;
}

/**
 * Whether `p` lies in the DRAWN outline of a wall segment: the band of half its thickness round
 * the centreline, and, on a straight segment, the square cap the renderer adds half a thickness
 * beyond each end. A segment in `drawn` has a corner with another wall's end, and that outline. A bend of the wall itself is read as capped: that only
 * over-covers it, so the rule can miss a slit there, never invent one.
 */
export function inDrawnWall(p: Point, s: WallSegment, drawn: DrawnEnds): boolean {
  return inDrawnOutline(p, s, outlineOf(s, drawn));
}

/** The outline `drawn` holds for a segment, if any: read once by a caller that tests many points against it. */
export const outlineOf = (s: WallSegment, drawn: DrawnEnds): readonly Point[] | undefined => drawn.get(endKey(s));

/** {@link inDrawnWall}, given the segment's own `outline` ({@link outlineOf}). */
export function inDrawnOutline(p: Point, s: WallSegment, outline: readonly Point[] | undefined): boolean {
  if (outline) return pointInPolygon(p.x, p.y, outline, EPS);
  const h = s.thickness / 2;
  const dx = s.b.x - s.a.x;
  const dy = s.b.y - s.a.y;
  const len = Math.hypot(dx, dy);
  if (len < EPS) return Math.hypot(p.x - s.a.x, p.y - s.a.y) <= h + EPS;
  const ux = dx / len;
  const uy = dy / len;
  const along = (p.x - s.a.x) * ux + (p.y - s.a.y) * uy;
  const across = Math.abs((p.x - s.a.x) * uy - (p.y - s.a.y) * ux);
  return along >= -h - EPS && along <= len + h + EPS && across <= h + EPS;
}

/** One free end of an open wall: the end point, the point next to it on the wall, the segment they
 *  bound, and which of the wall's two ends it is. */
export interface WallEnd {
  e: Point;
  from: Point;
  seg: number;
  which: 0 | 1;
}

/** An open wall's two ends; a closed wall has none. */
export function endsOfWall(w: RWall): WallEnd[] {
  if (hasClosingSegment(w) || w.points.length < 2) return [];
  const n = w.points.length;
  return [
    { e: w.points[0]!, from: w.points[1]!, seg: 0, which: 0 },
    { e: w.points[n - 1]!, from: w.points[n - 2]!, seg: n - 2, which: 1 },
  ];
}

/** Where {@link endMeetsWall} reads a drawn end, in half thicknesses along and across the wall. */
const END_ALONG: readonly number[] = [0, 0.5, 1];
const END_ACROSS: readonly number[] = [-1, 0, 1];
/** The stations of one drawn end, each tested against every segment: the count charged for it. */
export const END_STATIONS = END_ALONG.length * END_ACROSS.length;

/**
 * Does the drawn end of `w` touch another wall of any kind? The end is the square of its cap,
 * half a thickness long and a thickness wide past the last point, read at {@link END_STATIONS}
 * stations; the wall's own last segment does not count. A wall of another category closes the
 * enclosure as well as an exterior one: nothing is open there, however the plan classes the wall.
 */
function endMeetsWall(
  segs: readonly WallSegment[],
  w: RWall,
  end: WallEnd,
  own: WallSegment,
  drawn: DrawnEnds,
): boolean {
  // An end with a corner's face is one of two walls that meet; one with its own is free, though it may lie against one.
  const face = wallEndsOf(w)?.[end.which === 0 ? "start" : "end"];
  if (face) return !face.free || face.leans === true;
  const tangent = segmentDirAt(own, end.e);
  const d = end.which === 0 ? { x: -tangent.x, y: -tangent.y } : tangent;
  const h = w.thickness / 2;
  const others = segs.filter((s) => s.thickness > 0 && s !== own);
  for (const stepAlong of END_ALONG) {
    const along = stepAlong * h;
    for (const stepAcross of END_ACROSS) {
      const across = stepAcross * h;
      const p = { x: end.e.x + d.x * along - d.y * across, y: end.e.y + d.y * along + d.x * across };
      if (
        others.some((s) => (s.arc ? distPointToWallSegment(p, s) <= s.thickness / 2 + EPS : inDrawnWall(p, s, drawn)))
      )
        return true;
    }
  }
  return false;
}

/** Both shell checks read the same drawn cap against the same storey's standing walls. */
export function isFreeWallEnd(segs: readonly WallSegment[], wall: RWall, end: WallEnd, drawn: DrawnEnds): boolean {
  const own = segs.find((s) => s.wallId === wall.id && s.index === end.seg);
  return own !== undefined && !endMeetsWall(segs, wall, end, own, drawn);
}
