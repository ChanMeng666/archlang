/**
 * Pure geometry helpers. All coordinates in millimetres. Deterministic.
 *
 * `doorLeaves` gives each leaf's sector (a `double` door's two) and is shared by `door.render()`
 * and every swing measure; `doorSwing` is the hinged leaf and returns null for a `double`. On a
 * curved host both hang each leaf on a jamb of the cut (`arcCutJambs`). For a rectangle see
 * `sectorIntersectsRect` in `./geometry/swing-overlap.ts`. For two leaves see `swingsCollide`
 * in `./geometry/swing-pair.ts`.
 */

import type { Point } from "./ast.js";
import type { DoorHinge, DoorKind, DoorSwingDir } from "./grammar/tokens.js";
import type { Arc } from "./geometry/arc.js";
import {
  arcBandRing,
  arcExtremes,
  arcLength,
  arcOffset,
  arcOpeningSpan,
  type JambForm,
  jambHalf,
  jambsFit,
  arcPointAt,
  arcTangentAt,
  distPointToArc,
  polarPoint,
} from "./geometry/arc.js";
import type { GridBox } from "./geometry/grid-index.js";
import { GridIndex } from "./geometry/grid-index.js";
import { translated } from "./algebra/coordinates.js";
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

/** The hinge/leaf/arc geometry of a door swing, in plan space (mm). */
export interface DoorSwing {
  /** Hinge point (arc centre). */
  hinge: Point;
  /** Far jamb — the other side of the opening; the closed-leaf position. */
  farJamb: Point;
  /** Tip of the leaf at the fully-open (90°) position. */
  leafEnd: Point;
  /** Quarter-disc radius (the leaf's width: the door's own, unless it writes `leaf`). */
  radius: number;
  /** SVG sweep flag for the minor arc from `leafEnd` to `farJamb` about `hinge`. */
  sweep: 0 | 1;
  /** The jamb `farJamb` closes towards, present only where a written `leaf` stops short of it. Two
   *  leaves are one pair by their shared jamb, not by where their edges stop (`isDoubleDoorPair`). */
  latchJamb?: Point;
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
  /** Jamb direction on a curved host. */
  jambs?: "parallel" | "radial";
  /**
   * One leaf's own width, where the door writes `leaf` (`hinged` and `double` only). The leaves hang
   * centred in the doorway `width` wide, so each side gives up the same. Absent: they fill it.
   */
  leaf?: number;
  /** Where the door's frame stands, where its statement writes `reveal`: `off` its centre off the wall's centreline along
   *  the wall's normal, mm. The leaves hang there. */
  _reveal?: { off?: number };
}

/** How far off the wall's centreline a door's leaves hang. */
export const hungOff = (d: DoorLike): number => d._reveal?.off ?? 0;

/**
 * The jambs as the leaves meet them: `a` and `b` themselves, or, for a door that writes `leaf`, the two
 * points the leaves span between, centred on the line from `a` to `b` and never past either.
 */
function hungBetween(d: DoorLike, a: Point, b: Point): [Point, Point] {
  if (d.leaf === undefined) return [a, b];
  const hole = Math.hypot(b.x - a.x, b.y - a.y);
  const k = Math.max(0, (1 - (d.doorKind === "double" ? 2 * d.leaf : d.leaf) / hole) / 2);
  const v = sub(b, a);
  return [translated(a, v, k), translated(b, v, -k)];
}

/** `s` with the jamb its leaf closes towards, where that leaf stops short of it. */
const latching = (d: DoorLike, s: DoorSwing, jamb: Point): DoorSwing =>
  d.leaf === undefined ? s : { ...s, latchJamb: jamb };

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
 * quarter-disc that wide to the `swing` side of the chord's direction. At a mixed joint the
 * chord can tilt relative to the tangent. So the leaf is measured where it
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
  const cut = arcCutJambs(seg, d.at, d.width, d.jambs, hungOff(d));
  if (cut) {
    const [a, b] = hungBetween(d, cut[0], cut[1]);
    return latching(d, swingBetween(a, b, d.hinge, d.swing), cut[d.hinge === "left" ? 1 : 0]);
  }
  return tangentLeaf(seg, d);
}

/** The middle of the line a door's leaves close on: its own centre, or that of its frame where `reveal` moves it. */
export function hungAt(d: DoorLike, dir: Vec): Point {
  const off = hungOff(d);
  return off ? translated(d.at, normal(dir), off) : d.at;
}

/** A hinged door's leaf swung along the one direction at the doorway's centre. */
function tangentLeaf(seg: NonNullable<DoorLike["host"]>, d: DoorLike): DoorSwing {
  const dir = segmentDirAt(seg, d.at);
  const at = hungAt(d, dir);
  const jamb = add(at, mul(dir, ((d.hinge === "left" ? 1 : -1) * d.width) / 2));
  return latching(d, swingAlong(dir, at, d.leaf ?? d.width, d.hinge, d.swing), jamb);
}

/**
 * Is `at` too far off a curved wall, past an end of it too, for the wall to be cut there ({@link onWallReach},
 * `openingCut`'s own limit)? Such an opening is reported off its wall, and is drawn along the tangent at its own
 * point. Not one on the arc's circle: that is where an opening put on the wall's line stands, and drawn along
 * the circle it stays at its point.
 */
export function offCurve(seg: { thickness: number; arc?: Arc }, at: Point): boolean {
  const { arc } = seg;
  if (!arc || distPointToArc(at, arc) <= onWallReach(seg.thickness)) return false;
  return Math.abs(Math.hypot(at.x - arc.center.x, at.y - arc.center.y) - arc.r) > 0.01;
}

/** Only a door's private copy of the final host segment carries this reader.
 * The band supplies it so width and position trials can ask for their own cut. */
export const mixedJambs = new WeakMap<object, (at: Point, width: number, form?: JambForm) => [Point, Point] | null>();

/**
 * The jamb behind the opening on the run, then the one ahead. A resolved
 * door follows the finite cut of `openingCut` onto a straight run or another
 * circle. For a cut wholly on one circle, use its centreline intersections
 * directly. Return null for a straight cut, a missing annular cut (off the
 * wall, too small a radius or no room for the jambs), or a closed span.
 * `off`: the same two jambs that far off the centreline along the wall's normal, measured along the radius.
 */
export function arcCutJambs(
  seg: { thickness: number; arc?: Arc },
  at: Point,
  width: number,
  jambs?: JambForm,
  off = 0,
): [Point, Point] | null {
  const arc = seg.arc;
  const mixed = mixedJambs.get(seg)?.(at, width, jambs);
  if (mixed) {
    if (!off) return mixed;
    const n = normal(segmentDirAt(seg as WallSegment, at));
    return [translated(mixed[0], n, off), translated(mixed[1], n, off)];
  }
  if (!arc || !(arc.r > seg.thickness / 2) || offCurve(seg, at)) return null;
  if (!jambsFit(arc, width, seg.thickness, jambs)) return null;
  const r = arc.r - Math.sign(arc.sweep) * off;
  const s = arcOpeningSpan(arc, at, width, jambHalf(arc, width, jambs, r));
  if (!(s.half < Math.PI)) return null;
  return [polarPoint(s.center, s.th0, r), polarPoint(s.center, s.th1, r)];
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
 * `isDoubleDoorPair` (`./geometry/swing-pair.ts`) reads as one assembly. On a curved host the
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
    const cut = arcCutJambs(seg, d.at, d.width, d.jambs, hungOff(d));
    if (!cut) return tangentDoubleLeaves(seg, d);
    const [a, b] = hungBetween(d, cut[0], cut[1]);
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
  const at = hungAt(d, dir);
  const leaf = d.leaf ?? d.width / 2;
  const q = leaf / 2;
  return [
    swingAlong(dir, add(at, mul(dir, -q)), leaf, "left", d.swing),
    swingAlong(dir, add(at, mul(dir, q)), leaf, "right", d.swing),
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
  return [tangentLeaf(seg, d)];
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
 * fill cleanly when adjacent segments are drawn. `reach` gives other extensions ({@link capReach}).
 */
export function segmentRectangle(
  a: Point,
  b: Point,
  thickness: number,
  [back, on]: CapReach = [thickness / 2, thickness / 2],
): Point[] {
  const d = unit(sub(b, a));
  const n = normal(d);
  const half = thickness / 2;
  const a2 = add(a, mul(d, -back));
  const b2 = add(b, mul(d, on));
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

/** With only two points, `close` adds no return segment. The wall still has two ends. */
export const hasClosingSegment = (w: Pick<WallLike, "closed" | "points">): boolean => w.closed && w.points.length > 2;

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

/** A free end's face: its last point, and the unit direction the wall leaves it in. */
export interface EndFace {
  at: Point;
  out: Vec;
}

/** How far a segment's wall runs on past its `a` and past its `b`, mm, and the end faces it stops at on the way. */
export type CapReach = readonly [back: number, on: number, faces?: readonly EndFace[]];

/**
 * How far each segment of a wall runs on past its two ends, by the segment's index: half the thickness,
 * but nothing at a free end, which is drawn flush on its last point (ADR 0027, `./geometry/free-ends.ts`).
 * A segment, straight or curved, that ends within half the thickness of a free end runs on no further than
 * the wall's end face, along its own direction there, and names that face, which leans across it past a bend.
 * A repeated end point has no body of its own. One visit to each segment that near a free end.
 */
export function capReach(w: WallLike): (index: number) => CapReach {
  const half = w.thickness / 2;
  const whole: CapReach = [half, half];
  const ends = wallEndsOf(w);
  // A measured step stops like a free end, but still closes the enclosure.
  const start = ends?.start?.free !== undefined;
  const end = ends?.end?.free !== undefined;
  if (!start && !end) return () => whole;
  const cut = new Map<number, [number, number, EndFace[]]>();
  const last = w.points.length - 2;
  /** From the free end of segment `k` inward; `side` is the end of each segment that looks out. */
  const from = (k: number, step: 1 | -1, side: 0 | 1): void => {
    const tip = w.points[k + side]!;
    let out: Vec | undefined;
    for (let gone = 0; k >= 0 && k <= last && gone < half; k += step) {
      const arc = w.arcs?.[k];
      const end = w.points[k + side]!;
      const v = sub(end, w.points[k + 1 - side]!);
      const len = arc ? arcLength(arc) : length(v);
      const d = arc ? mul(arcTangentAt(arc, end), step === 1 ? -1 : 1) : unit(v);
      const c = cut.get(k) ?? [half, half, []];
      if (len === 0) c[0] = c[1] = 0;
      else if (!out) c[side] = 0;
      else {
        const turn = out.x * d.x + out.y * d.y;
        if (turn <= 0) return;
        const on = sub(tip, end);
        const lean = Math.abs(out.x * d.y - out.y * d.x);
        const face = on.x * d.x + on.y * d.y + half * lean;
        c[side] = Math.min(half, Math.max(0, face));
        // Square to the run, the face is where the reach ends.
        if (lean > 1e-9) c[2].push({ at: tip, out });
      }
      cut.set(k, c);
      if (len > 0) out ??= d;
      gone += len;
    }
  };
  if (start) from(0, 1, 0);
  if (end) from(last, -1, 1);
  return (index) => cut.get(index) ?? whole;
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

/** How far (mm) from the line of a wall this thick a point still lies on it. An opening written at a
 *  point is asked it of its HOST, the nearest wall: past it `W_DOOR_OFF_WALL` and its kin report the
 *  opening, within it the joinery cuts that wall for it (`openingCut`). */
export const onWallReach = (thickness: number): number => thickness / 2 + Math.max(thickness, 1);

/**
 * Single-pass host lookup: the nearest wall segment AND whether the point lies
 * on that segment's wall, computed in one scan (distPointToSegment evaluated once per
 * segment). Byte-identical to calling `hostSegmentForWalls` and
 * `isOnSomeWall` (`src/geometry/host-wall.ts`) separately — the nearest uses the same first-wins
 * `dist < best` rule; `onWall` holds the winner to its own wall's
 * {@link onWallReach}, never to a thicker wall further off, which is not the one cut. This halves the per-opening scan cost (the benchmark's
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
    const reach = onWallReach(w.thickness);
    for (const s of segmentsOfWall(w)) {
      const dist = distPointToWallSegment(at, s);
      if (dist < bestDist) {
        bestDist = dist;
        host = s;
        onWall = dist <= reach;
      }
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
  const box = emptyBounds();
  for (const p of s.arc ? arcExtremes(s.arc) : [s.a, s.b]) extendBounds(box, p.x, p.y);
  return box;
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
      const tol = onWallReach(w.thickness);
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
        onWall = d <= e.tol;
      }
    }
    return { host, onWall };
  }
}

/** Do two straight segments run between the same two points, either way round? To 1e-6 mm, as copies of a wall are told. */
const sameRun = (s: WallSegment, t: WallSegment): boolean => {
  const on = (p: Point, q: Point): boolean => Math.abs(p.x - q.x) <= 1e-6 && Math.abs(p.y - q.y) <= 1e-6;
  return (on(s.a, t.a) && on(s.b, t.b)) || (on(s.a, t.b) && on(s.b, t.a));
};

/**
 * Outer wall faces and the supplied rectangles. Sheet fit keeps its square caps.
 * For `describe().bbox_outer`, a straight end is read at its resolved face: a two-wall corner's, or a free end's
 * own end point. Bends within a wall and the analytic extrema of arcs keep their own measurements.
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
  // A copy of a wall shares its tips too, on the same segment: it is no second owner, before the pair or after.
  const pending = new Map<Point, { x: number; y: number; s: WallSegment; met: boolean }>();
  const take = (s: WallSegment, cap: Point, tip?: Point): void => {
    if (!tip) {
      extendBounds(b, cap.x, cap.y);
      return;
    }
    const other = pending.get(tip);
    if (other && (other.met || sameRun(other.s, s))) return;
    const x = s.a.x === s.b.x ? cap.x : (other ?? tip).x;
    const y = s.a.y === s.b.y ? cap.y : (other ?? tip).y;
    if (other) {
      extendBounds(b, x, y);
      other.met = true;
    } else {
      pending.set(tip, { x, y, s, met: false });
    }
  };

  for (const w of walls) {
    // The table excludes actual rings. A two-point wall with `close` still has ends.
    const ends = caps === "drawn" ? wallEndsOf(w) : undefined;
    const reach = ends && capReach(w);
    for (const s of segmentsOfWall(w)) {
      // A run that stops short of a free end by less than half the thickness has no square cap past it either.
      const points =
        reach && !s.arc ? segmentRectangle(s.a, s.b, s.thickness, reach(s.index)) : segmentFaceExtremes(s, s.thickness);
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
  for (const [p, { met }] of pending) if (!met) extendBounds(b, p.x, p.y);
  for (const r of rects) {
    extendBounds(b, r.x, r.y);
    extendBounds(b, r.x + r.w, r.y + r.h);
  }
  return b;
}

/** A derived boundary voided over its whole clear span has no face to measure. */
export type BoundaryWall = { id: string; _derived?: { open?: { whole?: true } } };
export const isOpenBoundary = (w: Pick<BoundaryWall, "_derived">): boolean => w._derived?.open?.whole === true;

/**
 * Push `p` along the unit direction `u` onto a wall FACE: `"faces"` lands on the
 * far (outer) face of the nearest wall crossing `p` in that direction, `"clear"`
 * on the near (inner) one. Only segments **perpendicular to `u`** are candidates —
 * at a building corner two walls are equidistant and only the one the measurement
 * runs into can bound it — and the nearest of those must be within the same
 * tolerance band {@link hostInfoForWalls} uses. Prefer a segment spanning the
 * measurement line, including half a thickness at each corner. Keep the old
 * nearest-end fallback when no such segment is in reach, except across a
 * wholly open boundary. There only a real crossing can supply a face.
 *
 * Closed-form and idempotent: a point already on the outer face projects to
 * itself. Returns `null` when no perpendicular wall is near enough, so the caller
 * can keep the raw point and warn (`W_DIM_NO_WALL`).
 */
export function projectToWallFace(
  walls: readonly (WallLike & BoundaryWall)[],
  p: Point,
  u: Vec,
  mode: "faces" | "clear",
): { at: Point; seg: WallSegment } | null {
  const EPS = 1e-9;
  let best: WallSegment | null = null;
  let bestDist = Infinity;
  let crossing = false;
  // Signed overshoot of a perpendicular segment. Inside a wholly
  // open run the adjoining segment cannot extend past its own end.
  const past = (a: Point, b: Point) => {
    const d = sub(b, a);
    if (Math.abs(d.x) < EPS && Math.abs(d.y) < EPS) return Infinity;
    const dir = unit(d);
    if (Math.abs(dir.x * u.x + dir.y * u.y) > 1e-6) return Infinity;
    return Math.max((a.x - p.x) * dir.x + (a.y - p.y) * dir.y, (p.x - b.x) * dir.x + (p.y - b.y) * dir.y);
  };
  let open: boolean | undefined;
  const acrossOpening = (w: WallLike & BoundaryWall) => {
    if (!isOpenBoundary(w)) return false;
    const [a, b] = w.points;
    return past(a!, b!) < 0 && distPointToSegment(p, a!, b!) <= onWallReach(w.thickness);
  };
  // Signed distance along u to the requested face, including the offset from the centreline.
  const shift = (s: WallSegment) =>
    (s.a.x - p.x) * u.x + (s.a.y - p.y) * u.y + (mode === "faces" ? 0.5 : -0.5) * s.thickness;
  for (const w of walls) {
    if (isOpenBoundary(w)) continue;
    for (const s of segmentsOfWall(w)) {
      // A curved edge has no single face coordinate along a measurement axis, so it
      // never bounds a `dim faces|clear`; the caller warns (`W_DIM_NO_WALL`) instead of
      // projecting onto a chord that is not where the wall is.
      if (s.arc) continue;
      const beyond = past(s.a, s.b);
      if (beyond === Infinity) continue;
      const dist = distPointToSegment(p, s.a, s.b);
      const spans = dist <= onWallReach(s.thickness) && beyond <= s.thickness / 2;
      if (beyond > EPS) {
        open ??= walls.some(acrossOpening);
        if (open) continue;
      }
      if (spans && Math.abs(shift(s)) <= EPS) return { at: p, seg: s };
      if (spans === crossing ? dist < bestDist : spans) {
        crossing = spans;
        bestDist = dist;
        best = s;
      }
    }
  }
  if (!best || bestDist > onWallReach(best.thickness)) return null;
  return { at: add(p, mul(u, shift(best))), seg: best };
}
