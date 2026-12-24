/**
 * Pure geometry helpers. All coordinates in millimetres. Deterministic.
 *
 * `doorLeaves` gives each leaf's sector (a `double` door's two) and is shared by `door.render()`
 * and every swing measure; `doorSwing` is the hinged leaf and returns null for a `double`. On a
 * curved host both hang each leaf on a jamb of the cut (`arcCutJambs`). What a swept leaf meets
 * (`sectorIntersectsRect`, `swingsCollide`) is in `./geometry/swing-overlap.ts`.
 */

import { wallPhraseOf } from "./wall-ref.js";
import type { Point } from "./ast.js";
import type { RWall } from "./ir.js";
import type { DoorHinge, DoorKind, DoorSwingDir } from "./grammar/tokens.js";
import type { Arc } from "./geometry/arc.js";
import {
  arcBandRing,
  arcExtremes,
  arcLength,
  arcOffset,
  arcOpeningSpan,
  arcPointAt,
  arcTangentAt,
  distPointToArc,
  polarPoint,
} from "./geometry/arc.js";
import type { GridBox } from "./geometry/grid-index.js";
import { GridIndex } from "./geometry/grid-index.js";
import { distPointToSegment } from "./geometry/polygon.js";
import { rectRing } from "./geometry/polygon.js";
import { wallEndsOf } from "./ir/side-tables.js";

export { distPointToSegment };

export interface Vec {
  x: number;
  y: number;
}

export const sub = (a: Point, b: Point): Vec => ({ x: a.x - b.x, y: a.y - b.y });
export const add = (a: Point, b: Vec): Point => ({ x: a.x + b.x, y: a.y + b.y });
export const mul = (v: Vec, s: number): Vec => ({ x: v.x * s, y: v.y * s });
export const length = (v: Vec): number => Math.hypot(v.x, v.y);
export function unit(v: Vec): Vec {
  const l = length(v);
  return l === 0 ? { x: 0, y: 0 } : { x: v.x / l, y: v.y / l };
}
/** Left normal (rotate +90°). */
export const normal = (v: Vec): Vec => ({ x: -v.y, y: v.x });

export interface Bounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export const emptyBounds = (): Bounds => ({
  minX: Infinity,
  minY: Infinity,
  maxX: -Infinity,
  maxY: -Infinity,
});

export function extendBounds(b: Bounds, x: number, y: number): void {
  if (x < b.minX) b.minX = x;
  if (y < b.minY) b.minY = y;
  if (x > b.maxX) b.maxX = x;
  if (y > b.maxY) b.maxY = y;
}

/* ---------------------------------------------------------------------------
 * Where a dimension's LINE lands — the one predicate behind `W_DIM_INSIDE`.
 *
 * Two consumers share it, and they must never disagree: the lint rule
 * (`lint/rules/dims.ts`), which asks it of the dimension as written, and the fix
 * producer (`fix-producers.ts`), which asks it of the SWAPPED dimension to decide
 * whether the swap is worth offering. A second copy of this arithmetic is how the
 * fix came to 2-cycle in the first place — the producer offered a swap it had
 * never evaluated, so on a dim running THROUGH the building it swapped back and
 * forth forever. Keep it here, the way `doorSwing` is shared by the renderer and
 * `W_SWING_OBSTRUCTED`.
 * ------------------------------------------------------------------------- */

/** The measured segment of a dimension plus the perpendicular offset its drawn
 *  line sits at — everything the inside/outside question needs. */
export interface DimLike {
  from: Point;
  to: Point;
  offset: number;
}

/**
 * Midpoint of the line a `dim` actually DRAWS: the midpoint of what it measures,
 * pushed `offset` along the LEFT normal of from→to. The endpoints themselves are
 * no use for this — a dimension legitimately runs corner to corner and so sits ON
 * the building's edges; the midpoint is what answers which side the offset threw it.
 */
export function dimLineMid(dm: DimLike): Point {
  const off = mul(normal(unit(sub(dm.to, dm.from))), dm.offset);
  return add({ x: (dm.from.x + dm.to.x) / 2, y: (dm.from.y + dm.to.y) / 2 }, off);
}

/** The same dimension with its two endpoints exchanged — exactly what the
 *  `W_DIM_INSIDE` fix writes, expressed as geometry so it can be evaluated
 *  BEFORE the fix is offered. Reversing from→to negates the left normal, so the
 *  drawn line mirrors across the measured segment. */
export const dimSwapped = (dm: DimLike): DimLike => ({ from: dm.to, to: dm.from, offset: dm.offset });

/** Margin (mm) the drawn line must clear the room-extents box by to count as outside. */
const DIM_INSIDE_EPS = 1;

/** Does this dimension's drawn LINE (not its witness lines) read inside `box`,
 *  the room extents of the building it annotates? */
export function dimReadsInside(dm: DimLike, box: Bounds): boolean {
  const p = dimLineMid(dm);
  return (
    p.x > box.minX + DIM_INSIDE_EPS &&
    p.x < box.maxX - DIM_INSIDE_EPS &&
    p.y > box.minY + DIM_INSIDE_EPS &&
    p.y < box.maxY - DIM_INSIDE_EPS
  );
}

/**
 * Start/end angles (in degrees) of the **minor** arc from `start` to `end` about
 * `center`, in CAD orientation (Y up, counter-clockwise positive — the opposite
 * of the screen's Y-down space these points live in). Returned ordered so the
 * swept arc is the shorter one. Backends that emit native arcs (e.g. DXF `ARC`)
 * use this so the trig lives here, not in the serializer.
 */
export function minorArcDegrees(center: Point, start: Point, end: Point): [number, number] {
  const deg = (p: Point): number => (Math.atan2(-(p.y - center.y), p.x - center.x) * 180) / Math.PI;
  const a1 = deg(start);
  const a2 = deg(end);
  const ccw = (((a2 - a1) % 360) + 360) % 360;
  return ccw <= 180 ? [a1, a2] : [a2, a1];
}

/** The hinge/leaf/arc geometry of a door swing, in plan space (mm). */
export interface DoorSwing {
  /** Hinge point (arc centre). */
  hinge: Point;
  /** Far jamb — the other side of the opening; the closed-leaf position. */
  farJamb: Point;
  /** Tip of the leaf at the fully-open (90°) position. */
  leafEnd: Point;
  /** Quarter-disc radius (= door width). */
  radius: number;
  /** SVG sweep flag for the minor arc from `leafEnd` to `farJamb` about `hinge`. */
  sweep: 0 | 1;
}

/** Minimal door shape the swing geometry needs (a resolved door). */
export interface DoorLike {
  at: Point;
  width: number;
  hinge: DoorHinge;
  swing: DoorSwingDir;
  host: { a: Point; b: Point; thickness: number; arc?: Arc } | null;
  /**
   * The door's kind, when it is not the default `hinged`. OPTIONAL on
   * purpose: every existing caller and fixture omits it and behaves exactly as
   * before, and the one new rule below is a two-line early return.
   */
  doorKind?: DoorKind;
}

/**
 * Hinge, far jamb, open-leaf tip and minor-arc orientation of a door's swing.
 * Computed **once** from the host wall so the renderer (leaf slab + arc primitive, every
 * backend) and every measure (the swing-clearance lint rules, `repair()`, `describe`'s
 * symmetry facts, the 3D package) agree on the exact quarter-disc the leaf sweeps. Returns
 * `null` for an unhosted door.
 *
 * On a CURVED host the leaf hangs on a jamb of the joinery's cut ({@link arcCutJambs}, the
 * span `openingCut` severs the wall along), on the wall's centreline, and closes along the
 * CHORD to the other jamb: a leaf is straight, as wide as that chord, and opens a
 * quarter-disc that wide to the `swing` side of the chord's direction (the tangent at the
 * doorway's direction, the chord being symmetric about it). So the leaf is measured where it
 * is drawn (card ARC1b). `hinge left|right` keeps its meaning — it is relative to the
 * direction of travel along the wall, which on an arc is the direction the arc turns (`ccw`
 * by default). Where the joinery makes no annular cut (`r ≤ t/2`) or the span closes on
 * itself (a door as wide as half the circle's run), the leaf is swung along the tangent at
 * the doorway, as on a straight run along the run's direction.
 *
 * Returns `null` for every NON-HINGED kind: a `double` door's two leaves are
 * {@link doorLeaves}'s, and a bypass, barn, bifold or pocket leaf sweeps no quarter-disc, so there is no hinge, no leaf radius and no arc to
 * report. Every caller already handles `null` — the renderer draws no leaf,
 * `W_SWING_OBSTRUCTED` stops flagging it (correctly: there is nothing to obstruct) and
 * `repair()` has one fewer obstacle. This is the ONE place the kind reaches the swing
 * model; nothing else about a door's geometry is kind-dependent.
 *
 * Public from the package root (ADR 0031); a consumer that needs every leaf calls
 * {@link doorLeaves}.
 */
export function doorSwing(d: DoorLike): DoorSwing | null {
  const seg = d.host;
  if (!seg) return null;
  if (d.doorKind !== undefined && d.doorKind !== "hinged") return null;
  const cut = arcCutJambs(seg, d.at, d.width);
  if (cut) return swingBetween(cut[0], cut[1], d.hinge, d.swing);
  return swingAlong(segmentDirAt(seg, d.at), d.at, d.width, d.hinge, d.swing);
}

/**
 * The two jambs of an opening `width` wide centred at `at` on a CURVED host, on the wall's
 * centreline: the ends of the span the joinery's cut severs the wall along (`arcOpeningSpan`;
 * `openingCut`, `src/geometry/band.ts`), the jamb behind on the run first. `null` on a straight
 * host, where the joinery makes no annular cut (`r ≤ t/2`), and where the span closes on itself
 * (`half = π`), so the two jambs would not be apart.
 */
export function arcCutJambs(seg: { thickness: number; arc?: Arc }, at: Point, width: number): [Point, Point] | null {
  const arc = seg.arc;
  if (!arc || !(arc.r > seg.thickness / 2)) return null;
  const s = arcOpeningSpan(arc, at, width);
  if (!(s.half < Math.PI)) return null;
  return [polarPoint(s.center, s.th0, s.r), polarPoint(s.center, s.th1, s.r)];
}

/** One leaf's swing in a doorway centred at `at`, `width` wide, its wall running along unit `dir`
 *  (the tangent at the doorway on a curve): {@link doorSwing}'s geometry, stated once. */
function swingAlong(dir: Vec, at: Point, width: number, hingeSide: DoorHinge, swingSide: DoorSwingDir): DoorSwing {
  const d = { at, width, hinge: hingeSide, swing: swingSide };
  const n = normal(dir);
  const hw = d.width / 2;
  const hinge = d.hinge === "left" ? add(d.at, mul(dir, -hw)) : add(d.at, mul(dir, hw));
  const farJamb = d.hinge === "left" ? add(d.at, mul(dir, hw)) : add(d.at, mul(dir, -hw));
  const leafDir = d.swing === "in" ? n : mul(n, -1);
  const leafEnd = add(hinge, mul(leafDir, d.width));
  const cross = (leafEnd.x - hinge.x) * (farJamb.y - hinge.y) - (leafEnd.y - hinge.y) * (farJamb.x - hinge.x);
  // SVG draws `M leafEnd A r r 0 0 sweep farJamb` with no explicit centre, so the
  // sweep flag must select the candidate circle centred on the hinge (a convex
  // quarter-disc). For the minor arc (large-arc-flag 0) that is sweep = 1 when the
  // signed area (leafEnd−hinge)×(farJamb−hinge) is positive, 0 otherwise. The prior
  // `cross < 0 ? 1 : 0` was inverted, selecting the other centre → a concave arc.
  const sweep: 0 | 1 = cross > 0 ? 1 : 0;
  return { hinge, farJamb, leafEnd, radius: d.width, sweep };
}

/**
 * One leaf between two jambs: hinged on `from` (`left`, behind on the run) or `to`, closing
 * along the chord between them, and open a quarter-disc as wide as that chord to the `swing` side
 * of the chord's direction (the run's direction at the chord's middle) — {@link swingAlong}'s
 * construction on given jambs. The two jambs are apart ({@link arcCutJambs}).
 */
function swingBetween(from: Point, to: Point, hingeSide: DoorHinge, swingSide: DoorSwingDir): DoorSwing {
  const chord = Math.hypot(to.x - from.x, to.y - from.y);
  const dir = { x: (to.x - from.x) / chord, y: (to.y - from.y) / chord };
  const hinge = hingeSide === "left" ? from : to;
  const farJamb = hingeSide === "left" ? to : from;
  const leafEnd = add(hinge, mul(swingSide === "in" ? normal(dir) : mul(normal(dir), -1), chord));
  const cross = (leafEnd.x - hinge.x) * (farJamb.y - hinge.y) - (leafEnd.y - hinge.y) * (farJamb.x - hinge.x);
  return { hinge, farJamb, leafEnd, radius: chord, sweep: cross > 0 ? 1 : 0 };
}

/**
 * Every leaf a door sweeps, as {@link doorSwing} draws one: a hinged door's one leaf; a `double`
 * door's two (plan-soundness PS2.11e), each half the width, hung on its own jamb and closing onto
 * the other at the doorway's centre, both to the `swing` side — exactly the pair
 * `isDoubleDoorPair` (`./geometry/swing-overlap.ts`) reads as one assembly. On a curved host the
 * two hang on the cut's jambs ({@link arcCutJambs}) and meet at the chord's middle. `[]` for an
 * unhosted door and for every kind that sweeps no quarter-disc. The drawing and every swing measure (the swing and
 * door–door lint rules, the clear zones, `repair`, `finish`, the symmetry facts, the 3D package)
 * read the leaves through this, so a `double` door is measured leaf by leaf, as drawn. Public
 * from the package root (ADR 0031).
 */
export function doorLeaves(d: DoorLike): DoorSwing[] {
  if (d.doorKind === "double") {
    const seg = d.host;
    if (!seg) return [];
    const cut = arcCutJambs(seg, d.at, d.width);
    if (!cut) return tangentDoubleLeaves(seg, d);
    const [a, b] = cut;
    const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    return [swingBetween(a, mid, "left", d.swing), swingBetween(mid, b, "right", d.swing)];
  }
  const s = doorSwing(d);
  return s ? [s] : [];
}

/** A `double` door's two leaves along the one direction at the doorway's centre (its tangent on a
 *  curve), so the pair closes on one straight line through the centre, as a hinged leaf does. */
function tangentDoubleLeaves(seg: NonNullable<DoorLike["host"]>, d: DoorLike): DoorSwing[] {
  const dir = segmentDirAt(seg, d.at);
  const q = d.width / 4;
  return [
    swingAlong(dir, add(d.at, mul(dir, -q)), d.width / 2, "left", d.swing),
    swingAlong(dir, add(d.at, mul(dir, q)), d.width / 2, "right", d.swing),
  ];
}

/**
 * The leaves the ANNOTATION passes read, frozen at the tangent construction: on a straight host
 * exactly {@link doorLeaves}'s, on a curved one the leaves swung along the tangent at the doorway.
 * Read only by the annotation passes' obstacles: the label marks (`label-fit.ts`), the thickness
 * figures' re-station (`scene-build.ts`) and a door's `annotationFootprint`, so the door's
 * correction onto the cut's jambs (card ARC1b) moves no label, tag, leader, thickness figure or north arrow
 * (Ruling B of #1019); card ARC1c moves them together and deletes this. Not public.
 */
export function tangentDoorLeaves(d: DoorLike): DoorSwing[] {
  const seg = d.host;
  if (!seg) return [];
  if (d.doorKind === "double") return tangentDoubleLeaves(seg, d);
  if (d.doorKind !== undefined && d.doorKind !== "hinged") return [];
  return [swingAlong(segmentDirAt(seg, d.at), d.at, d.width, d.hinge, d.swing)];
}

/** Bounding box of a sized element, mm. */
export interface RectXYWH {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** @deprecated The same ring as `rectRing` (`src/geometry/polygon.ts`), from origin + size. */
export const rectCorners = (x: number, y: number, w: number, h: number): Point[] => rectRing({ x, y, w, h });

/**
 * Square-capped offset rectangle for a wall segment: the segment is widened by
 * `thickness` and extended by `thickness/2` at each end so orthogonal corners
 * fill cleanly when adjacent segments are drawn.
 */
export function segmentRectangle(a: Point, b: Point, thickness: number): Point[] {
  const d = unit(sub(b, a));
  const n = normal(d);
  const half = thickness / 2;
  const a2 = add(a, mul(d, -half));
  const b2 = add(b, mul(d, half));
  return [add(a2, mul(n, half)), add(b2, mul(n, half)), add(b2, mul(n, -half)), add(a2, mul(n, -half))];
}

export interface WallSegment {
  a: Point;
  b: Point;
  thickness: number;
  category: string;
  /** Id of the wall this segment belongs to (so a host knows *which* wall). */
  wallId: string;
  /** Index of this segment within its wall's point list (0-based). */
  index: number;
  /**
   * Present only when this edge is a circular **arc** (`arc (x,y) radius R`).
   * `a`/`b` stay the CHORD endpoints, so every consumer written against a straight
   * run still reads a truthful, in-place edge and degrades gracefully; a consumer
   * that must be exact on a curve reads this and generalises (or declines with a
   * catalogued diagnostic — never silently approximates).
   */
  arc?: Arc;
  /**
   * True on EVERY segment of a wall that carries at least one `arc` edge — including its
   * straight ones.
   *
   * **Informational; no renderer reads it.** The joinery pass cuts every opening on
   * every host, curved or not, so there is nothing to branch on. Kept as a truthful fact
   * about the segment (and pinned by `test/curves.test.ts`) rather than removed from a
   * shape other code reads.
   */
  arcWall?: boolean;
}

/** Minimal wall shape needed by the segment/hosting helpers (a resolved wall). */
export interface WallLike {
  id: string;
  category: string;
  thickness: number;
  points: Point[];
  closed: boolean;
  /**
   * Curved edges, indexed by SEGMENT index: entry `k` is the arc from `points[k]` to
   * `points[k+1]`. Absent (or an absent entry) = a straight run — that is what keeps a
   * straight wall's geometry byte-identical.
   */
  arcs?: ReadonlyArray<Arc | undefined>;
}

/** A landing door's slot in the wall above, [left, top, right, bottom] in mm (RM9.481–482).
 * Both jambs must be on one straight run, including a closing run, in either direction.
 * Compare on the 3D adapter's micrometre lattice, rounding ties away from zero. The caller
 * pays for the wall's points before the scan. No wall or opening is changed here. */
export function landingDoorSlot(w: RWall, p: Point, q: Point): [number, number, number, number] | undefined {
  const round = (n: number): number => Math.sign(n) * Math.round(Math.abs(n));
  const um = (mm: number): number => round(mm * 1000);
  const x0 = um(Math.min(p.x, q.x));
  const x1 = um(Math.max(p.x, q.x));
  const y0 = um(Math.min(p.y, q.y));
  const y1 = um(Math.max(p.y, q.y));
  if (x0 !== x1 && y0 !== y1) return;
  const [along, across] = x0 === x1 ? (["y", "x"] as const) : (["x", "y"] as const);
  const line = um(p[across]);
  const lo = um(Math.min(p[along], q[along]));
  const hi = um(Math.max(p[along], q[along]));
  const n = w.points.length;
  for (let i = 0; i < (w.closed ? n : n - 1); i++) {
    if (w.arcs?.[i]) continue;
    const a = w.points[i]!;
    const b = w.points[(i + 1) % n]!;
    if (um(a[across]) !== line || um(b[across]) !== line) continue;
    if (um(Math.min(a[along], b[along])) > lo || um(Math.max(a[along], b[along])) < hi) continue;
    const dx = x0 === x1 ? um(w.thickness) / 2 : 0;
    const dy = y0 === y1 ? um(w.thickness) / 2 : 0;
    return [round(x0 - dx) / 1000, round(y0 - dy) / 1000, round(x1 + dx) / 1000, round(y1 + dy) / 1000];
  }
}

/** Extend the union of both wall cuts to the landing edge across any allowed
 * gap. All coordinates use the caller's one unit (mm or integer micrometres). */
export function landingDoorThreshold(
  band: readonly [number, number, number, number],
  a: readonly [number, number],
  b: readonly [number, number],
  landing: { at: readonly [number, number]; size: { w: number; h: number } },
): [number, number, number, number] {
  const out: [number, number, number, number] = [...band];
  const across = a[0] === b[0] ? 0 : 1;
  const far = across === 0 ? 2 : 3;
  const start = landing.at[across];
  const end = start + (across === 0 ? landing.size.w : landing.size.h);
  if (a[across] < (start + end) / 2) out[far] = Math.max(band[far], start);
  else out[across] = Math.min(band[across], end);
  return out;
}

/** With only two points, `close` adds no return segment. The wall still has two ends. */
export const hasClosingSegment = (w: WallLike): boolean => w.closed && w.points.length > 2;

/** Flatten a single wall into its individual segments. */
export function segmentsOfWall(w: WallLike): WallSegment[] {
  const segs: WallSegment[] = [];
  const arcAt = (k: number): Arc | undefined => w.arcs?.[k];
  const curved = wallHasArc(w);
  for (let k = 0; k < w.points.length - 1; k++) {
    const arc = arcAt(k);
    segs.push({
      a: w.points[k]!,
      b: w.points[k + 1]!,
      thickness: w.thickness,
      category: w.category,
      wallId: w.id,
      index: k,
      ...(arc ? { arc } : {}),
      ...(curved ? { arcWall: true } : {}),
    });
  }
  if (hasClosingSegment(w)) {
    const k = w.points.length - 1;
    const arc = arcAt(k);
    segs.push({
      a: w.points[k]!,
      b: w.points[0]!,
      thickness: w.thickness,
      category: w.category,
      wallId: w.id,
      index: k,
      ...(arc ? { arc } : {}),
      ...(curved ? { arcWall: true } : {}),
    });
  }
  return segs;
}

/** Does this wall carry any curved edge? (The one predicate the lowering splits on.) */
export function wallHasArc(w: WallLike): boolean {
  return w.arcs?.some((a) => a !== undefined) === true;
}

/**
 * Distance from `p` to a wall segment — the arc-aware generalisation of
 * {@link distPointToSegment}. Every nearest-host, on-wall and adjacency scan routes
 * through this, so a curve competes for an opening on the same footing as a straight
 * run instead of being measured by its chord.
 */
export function distPointToWallSegment(p: Point, s: { a: Point; b: Point; arc?: Arc }): number {
  return s.arc ? distPointToArc(p, s.arc) : distPointToSegment(p, s.a, s.b);
}

/**
 * Unit direction of travel along a wall segment **at** `p`: the chord direction for a
 * straight run, the TANGENT for an arc. This is the single seam through which every
 * traversal-relative rule (a door's hinge side and swing normal, a window's pane and
 * jambs, an opening's cover) keeps meaning the same thing on a curve as on a straight
 * wall — none of them learns about arcs.
 */
export function segmentDirAt(s: { a: Point; b: Point; arc?: Arc }, p: Point): Vec {
  return s.arc ? arcTangentAt(s.arc, p) : unit(sub(s.b, s.a));
}

/**
 * The wall-face probe: the unit normal at `at` (the left normal of {@link segmentDirAt},
 * so the TANGENT on an arc — the same `+normal` {@link doorSwing} sweeps a leaf `in`
 * toward) and the two points `dist` off each face along it. Ask which of `plus`/`minus`
 * has floor and you know which side of the wall a room is on — the shape's answer, never
 * a bounding box's. `dist` is the caller's: one wall thickness clears the solid.
 *
 * The arithmetic is `at ± n·dist` per axis, in exactly that order, so every call site
 * that used to write it out inline stays byte-identical.
 */
export function wallFaceProbes(
  seg: { a: Point; b: Point; arc?: Arc },
  at: Point,
  dist: number,
): { n: Vec; plus: Point; minus: Point } {
  const n = normal(segmentDirAt(seg, at));
  return {
    n,
    plus: { x: at.x + n.x * dist, y: at.y + n.y * dist },
    minus: { x: at.x - n.x * dist, y: at.y - n.y * dist },
  };
}

/** Run length of a wall segment (arc length for a curve, chord length otherwise). */
export function segmentLength(s: { a: Point; b: Point; arc?: Arc }): number {
  return s.arc ? arcLength(s.arc) : length(sub(s.b, s.a));
}

/** The point `along` mm from a segment's start, measured along the edge itself. */
export function segmentPointAlong(s: { a: Point; b: Point; arc?: Arc }, along: number): Point {
  if (s.arc) {
    const total = arcLength(s.arc);
    return arcPointAt(s.arc, total === 0 ? 0 : along / total);
  }
  return add(s.a, mul(unit(sub(s.b, s.a)), along));
}

/**
 * The `thickness`-wide solid of one wall segment as a closed ring: the square-capped
 * offset rectangle for a straight run, the tessellated concentric band for an arc.
 * The ONE place a wall segment becomes an area.
 */
export function segmentSolid(s: { a: Point; b: Point; arc?: Arc }, thickness: number): Point[] {
  return s.arc ? arcBandRing(s.arc, thickness) : segmentRectangle(s.a, s.b, thickness);
}

/**
 * The extreme points of a segment's OUTER face — what a page must contain. Closed-form
 * for an arc (endpoints plus any axis extreme inside the sweep), so a bulge is never
 * clipped and never sized from its tessellation.
 */
export function segmentFaceExtremes(s: { a: Point; b: Point; arc?: Arc }, thickness: number): Point[] {
  if (!s.arc) return segmentRectangle(s.a, s.b, thickness);
  const half = thickness / 2;
  return [...arcExtremes(arcOffset(s.arc, half)), ...arcExtremes(arcOffset(s.arc, -half))];
}

/** The wall segment hosting an opening point (nearest), filtered by ref if given. */
export function hostSegmentForWalls(walls: WallLike[], at: Point, ref?: string): WallSegment | null {
  const candidates = ref ? walls.filter((w) => w.id === ref || w.category === ref) : walls;
  let best: WallSegment | null = null;
  let bestDist = Infinity;
  for (const w of candidates) {
    for (const s of segmentsOfWall(w)) {
      const dist = distPointToWallSegment(at, s);
      if (dist < bestDist) {
        bestDist = dist;
        best = s;
      }
    }
  }
  return best;
}

/**
 * The wall nearest to `p` (by closest segment), as a related-span diagnostic
 * note — used to point a "door/window not on any wall" warning at the wall it
 * was probably meant for. Returns null if no wall carries a span, or when `sameFile` says the
 * nearest wall's span (its `_file`) is measured in another source than the diagnostic's: a
 * related span is read in its diagnostic's source (card AF1), and a nearer same-file wall would
 * not be the nearest one.
 */
export function nearestWallNote<T extends WallLike & { span?: { start: number; end: number }; _file?: string }>(
  p: Point,
  walls: readonly T[],
  sameFile: (file: string | undefined) => boolean,
): { span: { start: number; end: number }; message: string } | null {
  let best: T | undefined;
  let bestDist = Infinity;
  for (const w of walls) {
    for (const s of segmentsOfWall(w)) {
      const dist = distPointToWallSegment(p, s);
      if (dist < bestDist) {
        bestDist = dist;
        best = w;
      }
    }
  }
  // A derived wall is named by its relation, never by its internal name (ADR 0028 §3).
  if (!best?.span || !sameFile(best._file)) return null;
  return { span: best.span, message: `nearest ${wallPhraseOf(best)} is here` };
}

/**
 * Single-pass host lookup: the nearest wall segment AND whether the point lies
 * on some wall, computed in one scan (distPointToSegment evaluated once per
 * segment). Byte-identical to calling {@link hostSegmentForWalls} and
 * {@link isOnSomeWall} separately — the nearest uses the same first-wins
 * `dist < best` rule; `onWall` is an order-independent OR of the per-wall
 * tolerance test. This halves the per-opening scan cost (the benchmark's
 * dominant stage) without changing output.
 */
export function hostInfoForWalls(
  walls: WallLike[],
  at: Point,
  ref?: string,
): { host: WallSegment | null; onWall: boolean } {
  const candidates = ref ? walls.filter((w) => w.id === ref || w.category === ref) : walls;
  let host: WallSegment | null = null;
  let bestDist = Infinity;
  let onWall = false;
  for (const w of candidates) {
    const tol = w.thickness / 2 + Math.max(w.thickness, 1);
    for (const s of segmentsOfWall(w)) {
      const dist = distPointToWallSegment(at, s);
      if (dist < bestDist) {
        bestDist = dist;
        host = s;
      }
      if (!onWall && dist <= tol) onWall = true;
    }
  }
  return { host, onWall };
}

/** One indexed wall segment, tagged with its host wall's ref fields + tolerance. */
interface SegEntry {
  seg: WallSegment;
  id: string;
  category: string;
  /** On-wall tolerance for this segment's wall (== the brute-force test). */
  tol: number;
  /** Global order index (wall order, then segment order) — for first-wins ties. */
  index: number;
}

/** Tight box of a wall segment — the arc's TRUE extremes (closed-form), not its chord:
 *  a curve indexed by its chord would be missed by a query box over its bulge. */
export const segBox = (s: WallSegment): GridBox => {
  const pts = s.arc ? arcExtremes(s.arc) : [s.a, s.b];
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of pts) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  return { minX, minY, maxX, maxY };
};

/**
 * Spatial index over wall segments giving a grid-accelerated {@link hostInfoForWalls}.
 *
 * Built once per resolve and reused for every opening, so the per-opening cost is
 * ~O(nearby segments) instead of O(all segments). Results are **identical** to
 * the brute-force scan: a query box of half-size `r` around the point returns all
 * segments within distance `r`, so the search expands `r` until it provably holds
 * both the nearest segment (`r ≥ bestDist`) and every on-wall candidate
 * (`r ≥ maxTol`); the final pass scans the gathered segments in global index
 * order with the same first-wins `dist < best` rule.
 */
export class WallGrid {
  private readonly grid: GridIndex<SegEntry>;
  private readonly maxTol: number;
  private readonly reach: number;
  private readonly empty: boolean;

  constructor(walls: WallLike[]) {
    let count = 0;
    let extent = 0;
    let maxTol = 0;
    let minX = Infinity,
      minY = Infinity,
      maxX = -Infinity,
      maxY = -Infinity;
    const segs: SegEntry[] = [];
    let index = 0;
    for (const w of walls) {
      const tol = w.thickness / 2 + Math.max(w.thickness, 1);
      if (tol > maxTol) maxTol = tol;
      for (const seg of segmentsOfWall(w)) {
        const bb = segBox(seg);
        segs.push({ seg, id: w.id, category: w.category, tol, index: index++ });
        extent += bb.maxX - bb.minX + (bb.maxY - bb.minY);
        count++;
        if (bb.minX < minX) minX = bb.minX;
        if (bb.minY < minY) minY = bb.minY;
        if (bb.maxX > maxX) maxX = bb.maxX;
        if (bb.maxY > maxY) maxY = bb.maxY;
      }
    }
    this.empty = count === 0;
    this.maxTol = maxTol;
    // Cell ≈ average segment extent (so each segment spans O(1) cells); clamped.
    const cell = count > 0 ? Math.max(extent / (count * 2), 1) : 1;
    this.grid = new GridIndex<SegEntry>(cell);
    for (const e of segs) this.grid.insert(segBox(e.seg), e);
    // A radius that is guaranteed to cover every segment from any query point is
    // bounded by the diagonal of the bounds plus the spread; computed per query.
    this.reach = this.empty ? 0 : Math.hypot(maxX - minX, maxY - minY) + Math.max(maxX - minX, maxY - minY);
    this._b = this.empty ? null : { minX, minY, maxX, maxY };
  }

  private readonly _b: GridBox | null;

  /** Distance beyond which a box around `at` is guaranteed to contain all segments. */
  private reachFrom(at: Point): number {
    if (!this._b) return 0;
    const dx = Math.max(at.x - this._b.minX, this._b.maxX - at.x, 0);
    const dy = Math.max(at.y - this._b.minY, this._b.maxY - at.y, 0);
    return Math.max(dx, dy) + this.reach;
  }

  /** Identical to {@link hostInfoForWalls}, but grid-accelerated. */
  hostInfo(at: Point, ref?: string): { host: WallSegment | null; onWall: boolean } {
    if (this.empty) return { host: null, onWall: false };
    const reach = this.reachFrom(at);
    const accept = (e: SegEntry): boolean => !ref || e.id === ref || e.category === ref;
    let radius = this.grid.cellSize;
    let entries: SegEntry[] = [];
    for (;;) {
      entries = this.grid.queryBox({
        minX: at.x - radius,
        minY: at.y - radius,
        maxX: at.x + radius,
        maxY: at.y + radius,
      });
      let bestDist = Infinity;
      for (const e of entries) {
        if (!accept(e)) continue;
        const d = distPointToWallSegment(at, e.seg);
        if (d < bestDist) bestDist = d;
      }
      // The box now holds every segment within `radius`. Once `radius` covers both
      // the nearest segment and the on-wall tolerance band, the answer is exact.
      if (radius >= reach || (bestDist <= radius && radius >= this.maxTol)) break;
      radius *= 2;
    }
    // Exact pass in global index order (first-wins ties — matches brute force).
    const filtered = entries.filter(accept).sort((a, b) => a.index - b.index);
    let host: WallSegment | null = null;
    let bestDist = Infinity;
    let onWall = false;
    for (const e of filtered) {
      const d = distPointToWallSegment(at, e.seg);
      if (d < bestDist) {
        bestDist = d;
        host = e.seg;
      }
      if (!onWall && d <= e.tol) onWall = true;
    }
    return { host, onWall };
  }
}

/**
 * Outer wall faces and the supplied rectangles. Sheet fit keeps its square caps.
 * For `describe().bbox_outer`, use the resolved faces at two-wall corners only.
 * Bends within a wall and the analytic extrema of arcs keep their own measurements.
 */
export function outerFaceBounds(
  walls: readonly WallLike[],
  rects: readonly RectXYWH[] = [],
  caps: "square" | "drawn" = "square",
): Bounds {
  const b = emptyBounds();
  // A mitre shares each tip by identity between two end faces (cornerOf).
  // Wait for both walls so the diagonal's copy cannot put a floating-point
  // overshoot back into the box. A vertical face fixes x, a horizontal one y.
  const pending = new Map<Point, Point>();
  const take = (s: WallSegment, cap: Point, tip?: Point): void => {
    if (!tip) {
      extendBounds(b, cap.x, cap.y);
      return;
    }
    const other = pending.get(tip);
    const x = s.a.x === s.b.x ? cap.x : (other ?? tip).x;
    const y = s.a.y === s.b.y ? cap.y : (other ?? tip).y;
    if (other) {
      extendBounds(b, x, y);
      pending.delete(tip);
    } else {
      pending.set(tip, { x, y });
    }
  };

  for (const w of walls) {
    // The table excludes actual rings. A two-point wall with `close` still has ends.
    const ends = caps === "drawn" ? wallEndsOf(w) : undefined;
    for (const s of segmentsOfWall(w)) {
      const points = segmentFaceExtremes(s, s.thickness);
      if (ends && !s.arc && (s.a.x !== s.b.x || s.a.y !== s.b.y)) {
        // Match positions so repeated end points cannot hide the real segment.
        const first = w.points[0]!;
        const last = w.points[w.points.length - 1]!;
        const start = s.a.x === first.x && s.a.y === first.y ? ends.start : undefined;
        const end = s.b.x === last.x && s.b.y === last.y ? ends.end : undefined;
        // segmentRectangle visits start+, end+, end−, start−.
        take(s, points[0]!, start?.plus);
        take(s, points[1]!, end?.plus);
        take(s, points[2]!, end?.minus);
        take(s, points[3]!, start?.minus);
      } else {
        for (const c of points) extendBounds(b, c.x, c.y);
      }
    }
  }
  // Unpaired tips (shortened square ends and bevels) keep their drawn coordinates.
  // A bevel passes through the other wall's tip and its own midpoint, already
  // covered by the two faces. At most four tips per wall, bounded by MAX_ELEMENTS.
  for (const p of pending.keys()) extendBounds(b, p.x, p.y);
  for (const r of rects) {
    extendBounds(b, r.x, r.y);
    extendBounds(b, r.x + r.w, r.y + r.h);
  }
  return b;
}

/**
 * Push `p` along the unit direction `u` onto a wall FACE: `"faces"` lands on the
 * far (outer) face of the nearest wall crossing `p` in that direction, `"clear"`
 * on the near (inner) one. Only segments **perpendicular to `u`** are candidates —
 * at a building corner two walls are equidistant and only the one the measurement
 * runs into can bound it — and the nearest of those must be within the same
 * tolerance band {@link hostInfoForWalls} uses.
 *
 * Closed-form and idempotent: a point already on the outer face projects to
 * itself. Returns `null` when no perpendicular wall is near enough, so the caller
 * can keep the raw point and warn (`W_DIM_NO_WALL`).
 */
export function projectToWallFace(
  walls: readonly WallLike[],
  p: Point,
  u: Vec,
  mode: "faces" | "clear",
): { at: Point; seg: WallSegment } | null {
  const EPS = 1e-9;
  let best: WallSegment | null = null;
  let bestDist = Infinity;
  for (const w of walls) {
    for (const s of segmentsOfWall(w)) {
      // A curved edge has no single face coordinate along a measurement axis, so it
      // never bounds a `dim faces|clear`; the caller warns (`W_DIM_NO_WALL`) instead of
      // projecting onto a chord that is not where the wall is.
      if (s.arc) continue;
      const d = sub(s.b, s.a);
      if (Math.abs(d.x) < EPS && Math.abs(d.y) < EPS) continue; // degenerate
      const dir = unit(d);
      if (Math.abs(dir.x * u.x + dir.y * u.y) > 1e-6) continue; // not perpendicular to u
      const dist = distPointToSegment(p, s.a, s.b);
      if (dist < bestDist) {
        bestDist = dist;
        best = s;
      }
    }
  }
  if (!best) return null;
  if (bestDist > best.thickness / 2 + Math.max(best.thickness, 1)) return null;
  // Signed distance from p to the segment's line, measured along u.
  const along = (best.a.x - p.x) * u.x + (best.a.y - p.y) * u.y;
  const half = best.thickness / 2;
  return { at: add(p, mul(u, mode === "faces" ? along + half : along - half)), seg: best };
}

/** Whether a point lies within tolerance of some wall (filtered by ref if given). */
export function isOnSomeWall(walls: WallLike[], at: Point, ref?: string): boolean {
  const candidates = ref ? walls.filter((w) => w.id === ref || w.category === ref) : walls;
  for (const w of candidates) {
    const tol = w.thickness / 2 + Math.max(w.thickness, 1);
    for (const s of segmentsOfWall(w)) {
      if (distPointToWallSegment(at, s) <= tol) return true;
    }
  }
  return false;
}
