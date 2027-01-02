/**
 * Which hand-written dimensions `W_DIM_INSIDE` and `W_DIM_OVERLAP` report (RM9.953).
 *
 * The judgement alone: the two rules (`src/lint/rules/dims.ts`) write the words and the fixes, and Plan JSON
 * (`src/plan-json/shared-dims.ts`) asks whether a dimension written back another way would be reported
 * otherwise. Plan JSON is on the 3D package's path, which takes no lint rule (`test/import-closure.test.ts`).
 *
 * Invariant: pure; no diagnostic, no fix, and no lint context. {@link overlapReports} reads the dimensions in pairs and
 * charges nothing, so a caller that is not `lint()` bounds their number itself.
 */

import type { Point } from "../ast.js";
import type { Span } from "../diagnostics.js";
import type { Bounds } from "../geometry.js";
import {
  distPointToWallSegment,
  emptyBounds,
  extendBounds,
  length,
  normal,
  sub,
  unit,
  type WallSegment,
} from "../geometry.js";
import { arcExtremes } from "../geometry/arc.js";
import { type DimBuilding, dimLineMid, dimReadsInside } from "../geometry/dim-side.js";
import { type GridBox, overlapIndex } from "../geometry/grid-index.js";
import type { RDim, ResolvedPlan } from "../ir.js";
import { fmtMm } from "../num-format.js";
import { SHEET_MM } from "../sheet.js";
import { textWidth } from "../text-metrics.js";
import { pointInRoomBox, type RoomBox } from "./rooms.js";

/** What the two judgements read of a storey. A `LintContext` is one. */
export interface DimStorey {
  ir: ResolvedPlan;
  roomRects: ReadonlyMap<string, RoomBox>;
  wallSegs: readonly WallSegment[];
}

/** The building a storey's dimensions should read outside of: the box of its rooms, and its floors and walls. */
export function dimBuilding(ctx: DimStorey): DimBuilding {
  const box: Bounds = emptyBounds();
  for (const r of ctx.roomRects.values()) {
    extendBounds(box, r.x, r.y);
    extendBounds(box, r.x + r.w, r.y + r.h);
  }
  return { box, holds: floorOrWall(ctx) };
}

/**
 * The dimensions `W_DIM_INSIDE` reports, in order.
 *
 * One per SOURCE statement: a dim inside a `for` loop resolves many times over one span, and the fix would
 * otherwise be offered N times. The FILE is part of that identity — two modules' spans are offsets into
 * different sources, so an equal `start:end` pair is not the same statement. Per PLACEMENT, though
 * ({@link reportKey}): each `place`d instance of the statement answers for itself. Asked of the middle,
 * quarter and eighth points of the offset line, not the endpoints: a dimension legitimately runs corner to
 * corner, so its endpoints sit ON the box edges (`dimReadsInside`).
 */
export function insideReports(dims: readonly RDim[], building: DimBuilding): RDim[] {
  const seen = new Set<string>();
  const out: RDim[] = [];
  for (const dm of dims) {
    if (!dm.span || dm.offset === 0) continue;
    const key = reportKey(dm);
    if (seen.has(key) || !dimReadsInside(dm, building)) continue;
    seen.add(key);
    out.push(dm);
  }
  return out;
}

/**
 * Is a point on a room's floor or in a wall's body? Read off the shapes, through an index of their
 * boxes built at the first question: each dimension asks at most fifteen times (five
 * points of its line, of the swapped one for the hint, and of that for the fix), and reads the rooms and
 * walls whose boxes hold its point.
 */
function floorOrWall(ctx: DimStorey): (p: Point) => boolean {
  let near: { rooms: (q: GridBox) => number[]; walls: (q: GridBox) => number[] } | undefined;
  const boxes = [...ctx.roomRects.values()];
  return (p) => {
    near ??= {
      rooms: overlapIndex(boxes.map((r) => ({ minX: r.x, minY: r.y, maxX: r.x + r.w, maxY: r.y + r.h }))),
      walls: overlapIndex(
        ctx.wallSegs.map((s) => {
          const b = emptyBounds();
          for (const q of s.arc ? arcExtremes(s.arc) : [s.a, s.b]) {
            extendBounds(b, q.x - s.thickness / 2, q.y - s.thickness / 2);
            extendBounds(b, q.x + s.thickness / 2, q.y + s.thickness / 2);
          }
          return b;
        }),
      ),
    };
    const at = { minX: p.x, minY: p.y, maxX: p.x, maxY: p.y };
    return (
      near.rooms(at).some((i) => pointInRoomBox(p, boxes[i]!)) ||
      near.walls(at).some((i) => {
        const s = ctx.wallSegs[i]!;
        return distPointToWallSegment(p, s) <= s.thickness / 2;
      })
    );
  };
}

/** How far a band reaches across its line, and the size of its number. */
export interface DimSizes {
  dimFont: number;
  back: number;
  fore: number;
}

/**
 * Cross-axis reach of one dim's band, measured from its own drawn line: BACK past the
 * line is the station tick (a unit 45° slash of length `tick`, so `tick/√2` across),
 * FORWARD is the text — `dimFont * 0.7` of standoff (elements/dim.ts) plus half a cap
 * height. Identical for every dim, so it is computed once rather than stored per band.
 */
export function dimSizes(ctx: DimStorey): DimSizes {
  const { dimFont, tick } = annotationSizes(ctx);
  return { dimFont, back: tick * Math.SQRT1_2, fore: dimFont * 1.2 };
}

/** What {@link overlapReports} found. */
export interface DimOverlaps {
  bands: Band[];
  /** Whether two bands, or one moved to another offset, are drawn over each other. */
  meet(a: Band, b: Band): boolean;
  /** The pairs `W_DIM_OVERLAP` reports, in order: the first for each {@link Band.report} of the later one. */
  reports: { later: Band; other: Band }[];
  /** The first dimension each one is drawn over. */
  over: Map<RDim, Band>;
}

/** The dimensions drawn over one of another statement. */
export function overlapReports(dims: readonly RDim[], { dimFont, back, fore }: DimSizes): DimOverlaps {
  // Rank each file at its first drawn dimension in expansion order. Comparing
  // individual placements across files can cycle when a component is placed late.
  const files = new Map<string | undefined, number>();
  const bands = dims.filter(hasDrawnBand).map((dm) => {
    const rank = files.get(dm._file) ?? files.size;
    files.set(dm._file, rank);
    return band(dm, dimFont, rank);
  });
  // The boxes first, as most pairs are far apart: along the line a band ends at `half`, and across it
  // within `back + fore`.
  const slack = 2 * (back + fore) + 1;
  const near = (a: Band, b: Band): boolean =>
    Math.abs(a.mid.x - b.mid.x) <= a.halfX + b.halfX + slack &&
    Math.abs(a.mid.y - b.mid.y) <= a.halfY + b.halfY + slack;
  const meet = (a: Band, b: Band): boolean => near(a, b) && parallel(a, b) && collide(a, b, back, fore);
  const reports: DimOverlaps["reports"] = [];
  const seen = new Set<string>();
  const over = new Map<RDim, Band>();
  for (let i = 0; i < bands.length; i++) {
    for (let j = i + 1; j < bands.length; j++) {
      const a = bands[i]!;
      const b = bands[j]!;
      if (a.key === b.key || !meet(a, b)) continue;
      // Within each file keep written order, including single-file plans.
      const later = a.rank > b.rank || (a.rank === b.rank && a.span.start > b.span.start) ? a : b;
      const other = later === b ? a : b;
      if (!over.has(later.dm)) over.set(later.dm, other);
      if (seen.has(later.report)) continue;
      seen.add(later.report);
      reports.push({ later, other });
    }
  }
  return { bands, meet, reports, over };
}

/** A hand-written dim with a drawn band worth testing: it came from source, it is offset
 *  off its measured segment, and that segment has a direction (a failed `dim radius` ref
 *  collapses to a zero-length placeholder). */
function hasDrawnBand(dm: RDim): boolean {
  return !!dm.span && dm.offset !== 0 && length(sub(dm.to, dm.from)) > 0;
}

/** One dim's drawn band: the frame of its measured segment, the midpoint of the drawn
 *  line, and how far the band runs along that line either side of the midpoint. */
export interface Band {
  dm: RDim;
  rank: number;
  /** The dim's own span (non-null by {@link hasDrawnBand}). */
  span: Span;
  /** Identity of the SOURCE STATEMENT — file plus span, since a `for` resolves one
   *  statement many times and two modules' offsets are not comparable. */
  key: string;
  /** What the rule reports ONCE per — {@link reportKey}. */
  report: string;
  /** Unit direction of from→to. */
  u: Point;
  /** Left normal of `u` — the axis `offset` runs along. */
  n: Point;
  /** The normal the NUMBER rides off the line along: `n`, reversed for a negative offset —
   *  the side `dim.render` draws it on (`sign(offset) · n`). */
  m: Point;
  /** Midpoint of the DRAWN line (the measured midpoint pushed out by `offset`). */
  mid: Point;
  /** Half the along-axis extent about `mid`. */
  half: number;
  /** What `half` spans of each plan axis. */
  halfX: number;
  halfY: number;
}

/** The source statement a dimension was drawn by: its file and span. */
export function dimKey(dm: RDim): string {
  return `${dm._file ?? ""}:${dm.span?.start}:${dm.span?.end}`;
}

function band(dm: RDim, dimFont: number, rank: number): Band {
  const span = dm.span!;
  const u = unit(sub(dm.to, dm.from));
  const n = normal(u);
  const m = dm.offset < 0 ? { x: -n.x, y: -n.y } : n;
  const len = length(sub(dm.to, dm.from));
  // The same drawn-line midpoint `dimInside` tests — one formula, both rules.
  const mid = dimLineMid(dm);
  // Measure the authored text or the same rounded length the sheet draws. A decimal
  // comma takes the same space as a point in the shared textWidth estimate.
  const label = dm.text ?? fmtMm(len);
  const half = Math.max(len, textWidth(label, dimFont)) / 2;
  return {
    dm,
    rank,
    span,
    key: dimKey(dm),
    report: reportKey(dm),
    u,
    n,
    m,
    mid,
    half,
    halfX: half * Math.abs(u.x),
    halfY: half * Math.abs(u.y),
  };
}

/**
 * What a dim rule reports once per: its SOURCE statement (file plus span — a `for` resolves
 * one statement many times, and two modules' offsets are not comparable) and, for a dim a
 * `place` carried in, its instance. Each placement then answers for itself, with its own
 * frame's value, so a statement shared by several placements raises once per placement and
 * `reconcileSharedFixes` can see whether they all need the same edit. A root dim has no
 * `_instance`, so its key is exactly the statement key it always was.
 */
export function reportKey(dm: RDim): string {
  const stmt = dimKey(dm);
  return dm._instance === undefined ? stmt : `${stmt}@${dm._instance}`;
}

/** Dimensions drawn per report (one placement) or per edit (all placements). */
export function byStatement(dims: readonly RDim[], key = reportKey): Map<string, RDim[]> {
  const out = new Map<string, RDim[]>();
  for (const dm of dims) {
    if (!dm.span) continue;
    const k = key(dm);
    const g = out.get(k);
    if (g) g.push(dm);
    else out.set(k, [dm]);
  }
  return out;
}

/** Are the two measured segments parallel (either direction)? Both vectors are unit, so
 *  the cross product is the sine of the angle between them. */
function parallel(a: Band, b: Band): boolean {
  return Math.abs(a.u.x * b.u.y - a.u.y * b.u.x) <= 1e-9;
}

export const dot = (p: Point, q: Point): number => p.x * q.x + p.y * q.y;

/** Strict interval overlap — touching is not colliding (adjacent chain members share a
 *  station tick, and two tiers that just graze read fine on paper). */
const overlaps = (lo1: number, hi1: number, lo2: number, hi2: number): boolean =>
  Math.min(hi1, hi2) - Math.max(lo1, lo2) > 1e-6;

/** Do two PARALLEL bands intersect? Tested in `a`'s frame, where `b` projects to a single
 *  along-interval and (being parallel) a single cross-coordinate. */
function collide(a: Band, b: Band, back: number, fore: number): boolean {
  const d = sub(b.mid, a.mid);
  const s = dot(d, a.u);
  if (!overlaps(-a.half, a.half, s - b.half, s + b.half)) return false;
  const [lo, hi] = crossBand(dot(d, a.m), dot(b.m, a.m) > 0, back, fore);
  return overlaps(-back, fore, lo, hi);
}

/** A band's cross-axis interval about its line at `t`, expressed on a reference normal. A
 *  dim whose own text normal (`Band.m`) points the other way carries its text on the other side. */
export function crossBand(t: number, sameSide: boolean, back: number, fore: number): [number, number] {
  return sameSide ? [t - back, t + fore] : [t - fore, t + back];
}

/**
 * The two annotation sizes `W_DIM_OVERLAP` measures against, in plan millimetres.
 *
 * `lint()` never builds a Scene, so there is no {@link import("../scene.js").RenderSizes}
 * to read — this reconstructs the same two formulas `scene-build.ts` uses. With `paper`
 * the reconstruction is EXACT (every size is a fixed sheet millimetre × the scale
 * denominator). Without it, `refDim` is the drawing's own reference dimension, estimated
 * here from the plan's rooms, wall polylines and dimension endpoints rather than from every
 * element's registry `bounds()` — a few percent out at worst, on an advisory threshold.
 */
function annotationSizes(ctx: DimStorey): { dimFont: number; tick: number } {
  const denom = ctx.ir.sheet?.denom;
  const refDim = denom !== undefined ? SHEET_MM.ref * denom : drawingRef(ctx);
  return {
    dimFont: denom !== undefined ? SHEET_MM.dimText * denom : refDim * 0.02,
    // The dimension tick is `refDim * 0.012` in elements/dim.ts — one formula, both modes.
    tick: refDim * 0.012,
  };
}

/** `max(width, height, 1)` of the plan's structural extent — the `refDim` a paperless
 *  drawing scales its annotation from. */
function drawingRef(ctx: DimStorey): number {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  const put = (p: Point): void => {
    minX = Math.min(minX, p.x);
    minY = Math.min(minY, p.y);
    maxX = Math.max(maxX, p.x);
    maxY = Math.max(maxY, p.y);
  };
  for (const r of ctx.roomRects.values()) {
    put({ x: r.x, y: r.y });
    put({ x: r.x + r.w, y: r.y + r.h });
  }
  for (const w of ctx.ir.walls) for (const p of w.points) put(p);
  for (const e of ctx.ir.elements) {
    if (e.kind !== "dim") continue;
    put(e.from);
    put(e.to);
  }
  if (!Number.isFinite(minX)) return 1;
  return Math.max(maxX - minX, maxY - minY, 1);
}
