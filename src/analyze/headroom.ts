/**
 * `describe --facts headroom` (card RM9.73): per room, the floor under each clear-height band of a
 * declared roof lining and the lines between the bands, the measurement the sloped-ceilings design
 * (`docs/plans/product-roadmap/design/sloped-ceilings.md`, conventions C1–C10) defines.
 *
 * The clear height at a plan point is the lining's height there, `RRoof.surfaces` of kind `ceiling`
 * on the room's own storey (mm above its finished floor, C1/C8), and where a storey stands above, never
 * more than the reported `clear_height` or, if unknown, this storey's written `height` (C5).
 * A slab that leaves no clear height prevents measurement. The thresholds are 1000 and
 * 2000 mm ({@link HEADROOM_THRESHOLDS_MM}); a point at exactly a threshold is in the upper band
 * (C9). The floor is measured between finished faces (C2): the room on its wall centrelines, clipped
 * to each lining patch (which already stops at the bearing ring's inner faces), less every wall's
 * band and every `void` of the storey, overlaps taken once. One closed wall without openings wholly
 * in one room cuts out its interior too, unless it encloses a room or the bearing of a lined roof.
 * A ring crossing a room boundary keeps its hole and is flagged for the WoFlV floor test.
 * Areas are horizontal and exact
 * (`src/geometry/slab-area.ts`), unrounded until printed. A line is where two DIFFERENT bands meet
 * on covered floor: a threshold crossing inside a sloped patch, or a seam between patches whose
 * sides differ (a flat collar at exactly a threshold); a room edge, a wall and a seam between
 * patches of one band draw none.
 *
 * A room with no roof of its own storey over it is measured under the roof of a storey below that is carried
 * up to it, when there is one (`src/analyze/carried-roof.ts`, which says which roof and which of its surfaces):
 * the bands use the same cap as a lining, plus a top storey's written `clear`. The floor past the line
 * where the surface meets the floor is `no_headroom_m2`, beside the bands. The line is at threshold 0
 * where the room reaches within 1 mm of it. A room under the roof's outer surface is `unlined`.
 *
 * Where a wing's roof meets the main roof, both linings are read as `src/analyze/roof-valleys.ts` joins them: in
 * the strip the wing's wall centrelines run on in, the ceiling is the higher of the two, and a line may run
 * along the strip's side, where the wing's lining stands above the main one.
 *
 * The storeys above read the two roofs joined in the same way (`joinedOf` of `src/analyze/carried-roof.ts`): the bands, the
 * floor with no headroom and the line at threshold 0 are then of the higher of the two. In a room that goes on under the
 * wing itself, a line may run along the wall the two share, where the ceilings on its two sides differ (`seamsBetween`).
 *
 * Under a wall dormer (`src/elements/roof-dormers.ts`) the ceiling between its cheeks is the dormer's lining up to
 * where the main one reaches it, and a line may run along a cheek in the same way.
 *
 * A room is measured or omitted with its reason, never given zeros: `slab-above-too-thick` (the slab above
 * reaches the floor and no clear height was written), `no-lining` (no patch over it),
 * `roof-demolished` (none, and the one roof of its storey over it is marked `status demolish`),
 * `roof-outline` (no patch over it, and a roof with no planes, of its own storey or one between, keeps a roof
 * below from being carried over it: `src/analyze/carried-roof.ts`, `settledOver`), `roof-not-carried`
 * (a nonrectangular roof patch prevents that carry), `curved-room` (a circle or
 * an arc edge), `curved-wall` (a wall with an arc near it),
 * `overlapping-ceilings` (two roofs' patches over the same floor), `out-of-range` (a figure past
 * `MODEL_RANGE_MM`), `floor-offset` (measured, but from the storey's floor, and the room writes a `floor_offset`
 * other than 0) or `budget`. Floor no patch covers is `uncovered_m2`, beside the bands: `no-lining`, or
 * `roof-junction` past a carried roof's line where another roof stands against its eaves.
 *
 * Step meter (`MAX_EVAL_STEPS`, `src/expr.ts`): each storey runs under its own meter
 * (`withStepMeter(0, …)`), so a figure never depends on another storey, and every scan, clip, edge
 * list, slab cut, slab sweep and line read is charged its read count ({@link RING_READS_PER_STEP}
 * to a step) right before it runs. Past the budget the room in progress and every later room of
 * that storey read `budget`, in source order. The roofs carried onto a storey are read once, first, under
 * that storey's meter.
 */

import { floorOffsetOf } from "../floor-offset.js";
import { followsWalls } from "../roof-support.js";
import type { Point } from "../ast.js";
import { StepLimitSignal, withStepMeter } from "../expr.js";
import { standingRoof } from "../elements/standing-roof.js";
import { axisRectangle, planeOf, zAt } from "../geometry/roof-plane.js";
import { clipToConvex, polygonsOverlap, rectRing, VERTEX_EPS } from "../geometry/polygon.js";
import { roomRing } from "../geometry/room-ring.js";
import { clipToBox, meetIntervals, ringArea2, sideCover, type SlabEdge } from "../geometry/slab-area.js";
import type { ResolvedPlan, RRoof, RRoofSurface, RRoom, RVoid, RWall } from "../ir.js";
import { ceilingOf } from "../ir/side-table-reads.js";
import { atDblDig, fmt2, MODEL_RANGE_MM, roundArea as m2 } from "../num-format.js";
import {
  type CarriedRoof,
  carrier,
  dormered,
  type FloorLine,
  joinedOf,
  seamsBetween,
  type SharedSeam,
  type Outline,
  type PlanBox,
  type RoofLayers,
  onlyRemovedOver,
  settledOver,
  underOf,
  underDormerLining,
} from "./carried-roof.js";
import { area, edges } from "./charged-slabs.js";
import { headroomCap, type HeadroomCap } from "./headroom-cap.js";
import { charge } from "./ring-charge.js";
import { dormerSeams, joinRoofs, type RoofMeeting } from "./roof-valleys.js";
import { storeyNetAreaBands } from "./net-area-memo.js";
import { rectOf } from "./size-rect.js";
import { maxOf, minOf, pushAll } from "../many.js";

/** The clear heights the bands are cut at, mm, ascending (the design's 1.00 m and 2.00 m). */
export const HEADROOM_THRESHOLDS_MM: readonly number[] = [1000, 2000];

/** Why a room has no bands. */
export type HeadroomOmitted =
  | "slab-above-too-thick"
  | "no-lining"
  | "roof-demolished"
  | "roof-outline"
  | "roof-not-carried"
  | "curved-room"
  | "curved-wall"
  | "overlapping-ceilings"
  | "out-of-range"
  | "floor-offset"
  | "budget";

/** One room, unrounded: what the drawing (RM9.74) and the schedule (RM9.75) read. */
export interface HeadroomMeasure {
  id: string;
  /** Rings for the WoFlV floor test, including unsealed ones across room boundaries. */
  enclosures?: Enclosure[];
  omitted?: HeadroomOmitted;
  /** Covered floor per band, mm²: index `i` is the band with `i` thresholds at or below its height. */
  bandsMm2?: number[];
  /** Floor of the room no lining covers, mm² (0 when the lining covers it all). */
  uncoveredMm2?: number;
  /**
   * The band boundaries, each at threshold `t` (mm), from `a` to `b` (`a` the lesser x, then y); at `t` 0 a
   * carried roof meets the floor there, or a wall dormer's side stands over it, the headroom on the `up` side
   * (`1`: the larger coordinate).
   */
  lines?: { t: number; a: Point; b: Point; up?: 1 | -1 }[];
  /**
   * The room's ceiling is a roof carried up from a storey below: its declared lining, or its outer surface.
   * On a room left out, whether one reaches it (past a spent budget, by the box round all of them).
   */
  carried?: "lined" | "unlined";
  /** The carried roofs that are its ceiling, once they were read for it. */
  under?: readonly CarriedRoof[];
  /** On a `roof-outline` room: the outlines that settle it, nearest first, and the roofs they keep from it. */
  outlines?: readonly Outline[];
  hidden?: readonly CarriedRoof[];
  /** Lower roof that reaches this storey but has a nonrectangular patch. */
  notCarried?: RRoof;
  /** The budget ran out within reach of several refused roofs, with no single roof to name. */
  possibleRoof?: true;
  /** Floor past a carried roof's line, where it is below the floor, mm². */
  noHeadroomMm2?: number;
  /** The part of {@link uncoveredMm2} where another roof stands against the carried one's eaves, mm². */
  junctionMm2?: number;
}

/** Why no lining covers a floor. */
export type HeadroomUncovered = "no-lining" | "roof-junction";

/** One boundary between two bands, mm. */
export interface HeadroomLine {
  threshold_mm: number;
  from: Point;
  to: Point;
}

/** One room's clear-height bands ({@link HeadroomFacts}). */
export interface HeadroomRoom {
  id: string;
  /**
   * The surface is the outer one of a roof carried up from a storey below, no lining of it rising above this
   * floor: every clear height here is an upper limit.
   */
  unlined?: true;
  /** Covered floor between finished faces, m² (the bands' unrounded sum, rounded). */
  floor_m2?: number;
  /** The covered floor by clear height, m². */
  bands?: { from_2_m2: number; from_1_to_2_m2: number; under_1_m2: number };
  /** Floor past the line where a carried roof meets the floor, m², in no band; present only when some is. */
  no_headroom_m2?: number;
  /** Floor of the room no lining covers, m²; present only when some is. */
  uncovered_m2?: number;
  /** Why: both, when the room has floor of each kind. */
  uncovered_reason?: HeadroomUncovered | HeadroomUncovered[];
  /** Only when {@link uncovered_reason} lists both reasons. Each area rounds independently. */
  uncovered_by_reason_m2?: Record<HeadroomUncovered, number>;
  /**
   * The boundaries between bands, by threshold, then `from.x`, then `from.y`; at threshold 0, where a carried
   * roof meets the floor.
   */
  lines?: HeadroomLine[];
  /** Why the room is not measured (no bands then, never zeros). */
  omitted?: HeadroomOmitted;
}

/** `describe().headroom`: one storey's rooms, in source order. */
export interface HeadroomFacts {
  thresholds_mm: number[];
  rooms: HeadroomRoom[];
}

/** A box rejects distant rooms. Only a rectangular patch fills it. */
interface PatchBox {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  face?: RRoofSurface;
  roof?: RRoof;
}

interface Rectangle extends PatchBox {
  face?: undefined;
  /** Heights at (x0,y0), (x1,y0), (x1,y1), (x0,y1). */
  z: [number, number, number, number];
  /** Slabs along y (the height varies with y). */
  swap: boolean;
}

type Patch = Rectangle | (PatchBox & { face: RRoofSurface });

/** How many thresholds lie at or below `h`; at exactly one, below it when the height falls moving into the side (`d` < 0). */
function bandNear(h: number, d: number): number {
  let n = 0;
  for (const t of HEADROOM_THRESHOLDS_MM) if (h > t || (h === t && d >= 0)) n++;
  return n;
}

function patchOf(ring: readonly Point[], z: readonly number[], roof?: RRoof, face?: RRoofSurface): Patch {
  // The same ring work for ordinary, joined and carried linings. Pay before the coordinate
  // lists and the corner lookups, including on rectangles with no explicit roof edges.
  charge(5 * ring.length);
  const xs = ring.map((p) => p.x);
  const ys = ring.map((p) => p.y);
  const [x0, x1, y0, y1] = [minOf(xs), maxOf(xs), minOf(ys), maxOf(ys)];
  if (face) return { x0, y0, x1, y1, face, roof };
  const zAt = (x: number, y: number) => z[ring.findIndex((p) => p.x === x && p.y === y)]!;
  const c: Rectangle["z"] = [zAt(x0, y0), zAt(x1, y0), zAt(x1, y1), zAt(x0, y1)];
  // A patch varies along one axis (RM9.72): along x unless its x-edges are level.
  return {
    x0,
    y0,
    x1,
    y1,
    z: c,
    swap: c[0] === c[1] && c[3] === c[2] && c[0] !== c[3],
  };
}

/** The patch in its slab frame: `lo..hi` along the slab axis, heights `zl`/`zh` at its two ends. */
function frameOf(p: Rectangle): {
  lo: number;
  hi: number;
  zl: number;
  zh: number;
} {
  return p.swap ? { lo: p.y0, hi: p.y1, zl: p.z[0], zh: p.z[3] } : { lo: p.x0, hi: p.x1, zl: p.z[0], zh: p.z[1] };
}

/** Where the patch's height crosses `t`, strictly inside it, on its slab axis (from its lower end). */
function crossing(p: Rectangle, t: number): number | undefined {
  const { lo, hi, zl, zh } = frameOf(p);
  if (!(Math.min(zl, zh) < t && t < Math.max(zl, zh))) return undefined;
  const [ua, za, ub, zb] = zl < zh ? [lo, zl, hi, zh] : [hi, zh, lo, zl];
  return ua + ((t - za) * (ub - ua)) / (zb - za);
}

/** The height at `u` on the slab axis. */
function heightAt(p: Rectangle, u: number): number {
  const { lo, hi, zl, zh } = frameOf(p);
  return zl === zh ? zl : zl + ((zh - zl) * (u - lo)) / (hi - lo);
}

interface Storey {
  /** The reported clear height or the written height below another floor (C5), else infinity.
   *  A slab leaving no clear height omits the room before this record or the curvature check is needed. */
  cap: number;
  patches: Patch[];
  /** Regions two patches share with positive area. */
  overlaps: Overlap[];
  /** Where a wing's lining and the main roof's meet, or stand one above the other; or one ends beside floor with no headroom. */
  seams: SharedSeam[];
  /** Each wall's band as rings, with its box and whether it curves; then each void's rectangles. */
  cutters: Cutter[];
  /** Under carried roofs with a wing run in: the floor their surface is below, convex rings. */
  under?: Point[][];
  /** That floor under the other carried roofs, where a seam of it is read. */
  beside?: Point[][];
}

interface Cutter {
  rings: Point[][];
  box: PlanBox;
  curved: boolean;
  enclosure?: { owner?: RRoom; wall: RWall; areaMm2: number };
}

interface Enclosure {
  id: string;
  sealed: boolean;
  height: number;
  areaMm2: number;
}

/** A notch can cross a face between vertices. Tolerate at most the area of a strip
 * VERTEX_EPS wide along the subject's perimeter, the linear contact tolerance in mm². */
function contains(container: readonly Point[], subject: readonly Point[]): boolean {
  charge(2 * subject.length);
  let lo = Infinity;
  let hi = -Infinity;
  let perimeter = 0;
  let prev = subject[subject.length - 1]!;
  for (const p of subject) {
    lo = Math.min(lo, p.x);
    hi = Math.max(hi, p.x);
    perimeter += Math.hypot(p.x - prev.x, p.y - prev.y);
    prev = p;
  }
  const outside = [0];
  area(edges(subject, [[container]], false), 2, lo, hi, [], () => 0, outside);
  return outside[0]! <= VERTEX_EPS * perimeter;
}

/** The area (mm²) a wall's outer face encloses. Where the face passes through a corner's vertex the loop laps
 * over itself (`overrun` in `src/geometry/band.ts`) and the shoelace counts the lap twice, so it is read by winding.
 * The count of points cannot rule a lap out: a wall may write one point several times. */
function enclosedMm2(outer: readonly Point[], [x0, , x1]: PlanBox): number {
  const whole = Math.abs(ringArea2(outer)) / 2;
  const solid = [0];
  area(edges(outer, [], false), 1, x0, x1, [], () => 0, solid);
  // Without a lap the two agree but for rounding.
  return whole - solid[0]! > VERTEX_EPS ? solid[0]! : whole;
}

/** A shell or a wall around a room is not a flue. Otherwise only one room may
 * overlap the outside, and must contain it all. Contact alone never disqualifies it.
 * A ring that takes more than half of its room (a lining, a kneewall) is no flue either:
 * the bands keep the floor inside it, and WoFlV names it as it names a split ring. */
function enclosureOf(
  ir: ResolvedPlan,
  wall: RWall,
  outer: Point[],
  [x0, y0, x1, y1]: PlanBox,
  bearings: readonly (readonly Point[])[],
): Cutter["enclosure"] {
  charge(bearings.length);
  for (const bearing of bearings) {
    if (bearing === wall.points) return;
    charge(bearing.length);
    if (
      bearing.some(
        ({ x, y }) => x < x0 - VERTEX_EPS || x > x1 + VERTEX_EPS || y < y0 - VERTEX_EPS || y > y1 + VERTEX_EPS,
      )
    )
      continue;
    if (contains(outer, bearing)) return;
  }
  charge(ir.elements.length);
  let areaMm2 = 0;
  let owner: RRoom | undefined;
  let split = false;
  for (const room of ir.elements) {
    if (room.kind !== "room") continue;
    const {
      at: { x, y },
      size: { w, h },
    } = room;
    if (x >= x1 || y >= y1 || x + w <= x0 || y + h <= y0) continue;
    charge(outer.length + (room.poly?.length ?? 4));
    const ring = roomRing(room);
    // The last `true`: a face that meets an edge's end within rounding touches it, and does not cross it.
    if (!polygonsOverlap(outer, ring, VERTEX_EPS, true)) continue;
    if (
      x >= x0 - VERTEX_EPS &&
      y >= y0 - VERTEX_EPS &&
      x + w <= x1 + VERTEX_EPS &&
      y + h <= y1 + VERTEX_EPS &&
      contains(outer, ring)
    )
      return;
    charge(outer.length + ring.length);
    // Read at the first room the outside overlaps: a ring outside every room pays nothing for it.
    if (!owner) areaMm2 = enclosedMm2(outer, [x0, y0, x1, y1]);
    if (owner || 4 * areaMm2 > Math.abs(ringArea2(ring)) || !contains(ring, outer)) split = true;
    owner = room;
  }
  return owner ? { wall, owner: split ? undefined : owner, areaMm2 } : undefined;
}

/** An unwritten wall stops at the lining. Each clipped patch is affine, so its
 * lowest point over the footprint is at a vertex, including at a patch seam. */
function enclosure(c: Cutter, st: Storey): Enclosure {
  const { wall, owner, areaMm2 } = c.enclosure!;
  const outer = c.rings[0]!;
  charge(outer.length);
  let height = wall.height;
  if (owner && !wall._heightAuthored) {
    height = Math.min(height, st.cap);
    charge(st.patches.length);
    for (const p of st.patches) {
      if (!meets(c.box, [p.x0, p.y0, p.x1, p.y1])) continue;
      if (p.face) {
        // A hip's lining: the patch is a convex polygon and its height varies along both axes.
        charge(5 * p.face.ring.length);
        const plane = planeOf(p.face);
        const part = clipToConvex(outer, p.face.ring, charge);
        charge(part.length);
        if (plane) for (const v of part) height = Math.min(height, zAt(plane, v));
        continue;
      }
      charge(4 * (outer.length + 4));
      const part = clipToBox(outer, p.x0, p.y0, p.x1, p.y1);
      charge(part.length);
      for (const v of part) height = Math.min(height, heightAt(p, p.swap ? v.y : v.x));
    }
  }
  return { id: wall.id, sealed: !!owner, height, areaMm2 };
}

type Overlap = { box: PlanBox; ring?: Point[] };

/** Intersect actual patches when their boxes meet. Faces of one envelope tile the same roof. */
function sharedBoxes(boxes: readonly PatchBox[], joined: readonly RoofMeeting[] = []): Overlap[] {
  charge(boxes.length * boxes.length);
  // Two linings a valley joins tile the floor between them; what they share is a rounded edge.
  charge(joined.length);
  const partners = new Map<RRoof, Set<RRoof>>();
  for (const { main, wing } of joined) {
    partners.set(main, (partners.get(main) ?? new Set()).add(wing));
    partners.set(wing, (partners.get(wing) ?? new Set()).add(main));
  }
  const meet = (a?: RRoof, b?: RRoof): boolean => !!a && !!b && partners.get(a)?.has(b) === true;
  const out: Overlap[] = [];
  for (const [i, a] of boxes.entries())
    for (const b of boxes.slice(i + 1)) {
      const o: PlanBox = [Math.max(a.x0, b.x0), Math.max(a.y0, b.y0), Math.min(a.x1, b.x1), Math.min(a.y1, b.y1)];
      if (o[2] <= o[0] || o[3] <= o[1] || (a.roof && a.roof === b.roof) || meet(a.roof, b.roof)) continue;
      if (a.face || b.face) {
        const shape = (p: typeof a) => p.face?.ring ?? rectRing({ x: p.x0, y: p.y0, w: p.x1 - p.x0, h: p.y1 - p.y0 });
        const ring = clipToConvex(shape(a), shape(b), charge);
        if (ringArea2(ring) !== 0) out.push({ box: o, ring });
      } else out.push({ box: o });
    }
  return out;
}

/** `layers`: a roof of a storey below is carried onto this one, so its walls cut floor with no lining of its own. */
function storeyOf(ir: ResolvedPlan, cap: number, layers?: RoofLayers): Storey {
  const patches: Patch[] = [];
  const voids: RVoid[] = [];
  const bearings: (readonly Point[])[] = [];
  const followed = new Set<string>();
  charge(ir.elements.length);
  const roofs = ir.elements.filter(standingRoof);
  const lined = roofs.filter((r) => {
    // Cover the surface scan before even the first search for a lining.
    charge(r.surfaces?.length ?? 0);
    return followsWalls(r) && r.surfaces?.some((s) => s.kind === "ceiling");
  });
  const withLining = new Set(lined);
  // One lining meets no other, so a storey with fewer than two pays nothing for the valleys.
  // A dormer is read by the same join, whatever stands beside its roof.
  const { meetings, surfaces, sides, unsettled } =
    lined.length > 1 || roofs.some((r) => r.dormers)
      ? joinRoofs(roofs, ir.walls)
      : { meetings: [], surfaces: undefined, sides: undefined, unsettled: [] };
  const joined = meetings.filter((m) => m.lining);
  const meeting = new Set(joined.flatMap((m) => [m.main, m.wing]));
  for (const e of ir.elements) {
    if (standingRoof(e)) {
      const roof = e;
      // A roof with no lining (a `roof polygon` never has one) says nothing of the floor under it: it can be a flue's
      // cap, so the ring it lies on is no bearing.
      if (roof._wallRing && withLining.has(roof)) bearings.push(roof._wallRing.points);
      if (roof._follows !== undefined && withLining.has(roof)) followed.add(roof._follows);
      const byWall = followsWalls(roof) && roof.edges !== undefined;
      if (byWall) charge(5 * (roof.surfaces?.length ?? 0));
      const polygon = meeting.has(roof) || (byWall && roof.surfaces?.some((s) => !axisRectangle(s.ring)));
      const faces = meeting.has(roof) || roof.dormers ? surfaces?.get(roof) : roof.surfaces;
      if (faces !== roof.surfaces) charge(faces?.length ?? 0);
      for (const s of faces ?? [])
        if (s.kind === "ceiling") patches.push(patchOf(s.ring, s.z, roof, polygon ? s : undefined));
    }
    if (e.kind === "void") voids.push(e as RVoid);
  }
  const overlaps = sharedBoxes(patches, joined);
  // Two linings over one floor, though the wing's is declared only up to its own wall.
  for (const ring of unsettled) {
    charge(2 * ring.length);
    const [xs, ys] = [ring.map((p) => p.x), ring.map((p) => p.y)];
    overlaps.push({ box: [minOf(xs), minOf(ys), maxOf(xs), maxOf(ys)], ring });
  }
  const seams = joined.flatMap(({ lining }) => [...lining!.valleys, ...lining!.cheeks]);
  // Rectangles find their own seams; a roof a wing has cut is read as polygons, which do not.
  for (const r of meeting) if (r.dormers) pushAll(seams, sides?.get(r) ?? dormerSeams(r));
  if (!patches.length && !layers) return { cap, patches, overlaps, seams, cutters: [] };
  charge(ir.walls.length);
  for (const wall of ir.walls) if (followed.has(wall.id)) bearings.push(wall.points);
  if (layers) {
    charge(layers.length);
    for (const layer of layers) {
      charge(layer.length);
      for (const s of layer) if (s.carried) bearings.push(s.ring);
    }
  }
  return { cap, patches, overlaps, seams, cutters: cuttersOf(ir, voids, bearings) };
}

/** What stands on a storey's floor: each wall's band, then each void's rectangles. */
function cuttersOf(ir: ResolvedPlan, voids: readonly RVoid[], bearings: readonly (readonly Point[])[]): Cutter[] {
  const cutters: Cutter[] = [];
  // The bands describe's net area reads, memoised there. Charged their build's count whether or not
  // the memo holds them, so the budget's verdict never depends on what an earlier call warmed.
  charge(ir.walls.reduce((n, w) => n + 2 * w.points.length + 2, 0));
  const bands = storeyNetAreaBands(ir.walls);
  charge(bands.reduce((n, b) => n + b.loops.reduce((m, l) => m + l.length, 0), 0));
  charge(bands.length);
  for (const b of bands) {
    const cutter: Cutter = {
      rings: b.loops.map((l) => l.map((e) => (e.t === "line" ? e.a : e.arc.a))),
      box: [b.box.minX, b.box.minY, b.box.maxX, b.box.maxY],
      curved: b.loops.some((l) => l.some((e) => e.t === "arc")),
    };
    cutters.push(cutter);
    // wallBand gives a cycle two loops, outer first, even when closed by repeating
    // the start point. The memo holds geometry only. Read this plan's openings and
    // height, and drop the hole only on our private copy of the cutter.
    const wall = ir.walls[b.wallIndex]!;
    if (cutter.curved || cutter.rings.length !== 2 || wall.openings.length) continue;
    // A collapsed inner face may still have two opposing edges, but encloses no floor.
    const inner = cutter.rings[1]!;
    charge(inner.length);
    if (!ringArea2(inner)) continue;
    const outer = cutter.rings[0]!;
    cutter.enclosure = enclosureOf(ir, wall, outer, cutter.box, bearings);
    if (cutter.enclosure?.owner) cutter.rings = [outer];
  }
  for (const v of voids) {
    // As in WoFlV, each part costs a rectangle and its four corners.
    const parts = v.parts ?? [v];
    charge(8 * parts.length);
    for (const r of parts) {
      const b = rectOf(r);
      cutters.push({ rings: [rectRing(b)], box: [b.x, b.y, b.x + b.w, b.y + b.h], curved: false });
    }
  }
  return cutters;
}

/**
 * The band boundaries along the sides of a carried roof's dormer bays, where the floor past the side has no headroom:
 * the side is a line at 0 and at every threshold the dormer's surface is at or above there. A line at 0 is read 1 mm
 * inside the headroom, as {@link measureRoom} reads the others; the rest need covered floor on both sides.
 */
function baySides(
  { bays = [], surfaces }: CarriedRoof,
  ring: readonly Point[],
  cut: Point[][][],
  cap: number,
  lines: NonNullable<HeadroomMeasure["lines"]>,
) {
  charge(bays.length * (1 + surfaces.length));
  for (const { axis, box, sides } of bays) {
    const k = axis === "y" ? 1 : 0;
    const j = 1 - k;
    if (!sides[0] && !sides[1]) continue;
    // Along the slope, the frame a line along it is read in: `swap` where it runs along x.
    const swap = k === 0;
    const e = edges(ring, cut, swap);
    const groups = cut.length + 1;
    const point = (c: number, v: number): Point => (swap ? { x: v, y: c } : { x: c, y: v });
    const over = surfaces.filter(
      (s) => s.dormer && s.ring[0]![swap ? "y" : "x"] <= box[j]! && box[j]! < s.ring[2]![swap ? "y" : "x"],
    );
    for (const [i, up] of [
      [0, 1],
      [1, -1],
    ] as const) {
      if (!sides[i]) continue;
      const c = box[j + 2 * i]!;
      charge(4 * e.length);
      const span: [number, number] = [box[k], box[k + 2]!];
      for (const [a, b] of meetIntervals(sideCover(e, groups, c + up, up), [span]))
        lines.push({ t: 0, a: point(c, a), b: point(c, b), up });
      const both = bothSides(e, e, groups, c);
      for (const s of over) {
        const [lo, hi, zl, zh] = [s.ring[0]![axis], s.ring[2]![axis], s.z[0]!, s.z[2]!];
        for (const t of HEADROOM_THRESHOLDS_MM) {
          if (t > cap || Math.max(zl, zh) < t) continue;
          const at = zl === zh ? lo : lo + ((t - zl) * (hi - lo)) / (zh - zl);
          const high: [number, number] = zl >= t && zh >= t ? [lo, hi] : zl < zh ? [at, hi] : [lo, at];
          for (const [a, b] of meetIntervals(both, meetIntervals([high], [span])))
            lines.push({ t, a: point(c, a), b: point(c, b) });
        }
      }
    }
  }
}

/** The storey as a room under the carried roofs `over` reads it: their surfaces instead of its own linings. */
function carriedStorey(st: Storey, ir: ResolvedPlan, over: readonly CarriedRoof[]): Storey {
  charge(over.length);
  const patches: Patch[] = [];
  const under: Point[][] = [];
  const seams: SharedSeam[] = [];
  const shared = seamsBetween(over);
  const beside = shared.some((s) => s.up) ? over.flatMap((c) => (joinedOf(c) ? [] : underOf(c, undefined))) : [];
  for (const c of over) {
    const joined = joinedOf(c);
    if (joined) {
      charge(joined.faces.length + joined.under.length + joined.seams.length);
      for (const { of, face } of joined.faces) patches.push(patchOf(face.ring, face.z, of, face));
      pushAll(under, joined.under);
      pushAll(seams, joined.seams);
      continue;
    }
    charge(c.surfaces.length);
    for (const s of c.surfaces) patches.push(patchOf(s.ring, s.z));
  }
  return {
    cap: Math.min(st.cap, ceilingOf(ir)?.clearHeight ?? Number.POSITIVE_INFINITY),
    patches,
    // Two roofs over one floor, whichever part of either is over it.
    overlaps: sharedBoxes(over.map(({ box: [x0, y0, x1, y1] }) => ({ x0, y0, x1, y1 }))),
    seams: [...seams, ...shared],
    cutters: st.cutters,
    under,
    beside,
  };
}

const meets = (a: readonly number[], b: readonly number[]): boolean =>
  a[0]! <= b[2]! && b[0]! <= a[2]! && a[1]! <= b[3]! && b[1]! <= a[3]!;

/** The covered intervals of the line `x = c` (slab frame) on both sides: left from `l`, right from `r`. */
function bothSides(l: SlabEdge[], r: SlabEdge[], groups: number, c: number): [number, number][] {
  charge(2 * l.length);
  const a = sideCover(l, groups, c, -1);
  charge(2 * r.length);
  return meetIntervals(a, sideCover(r, groups, c, 1));
}

type Subject = { p: Patch; s: Point[] };

/** Sweep all clipped parts of one face in one frame. Their edges have the same subject
 * winding, so a triangulation cut cancels even when a threshold lies on it. A collar
 * supplies the high side at its exact height, only within the same roof. */
function sweepFace(
  patch: Patch,
  cut: Point[][][],
  cap: number,
  bands: number[],
  lines: NonNullable<HeadroomMeasure["lines"]>,
  subs: Subject[],
) {
  charge(5 * subs.length);
  const face = patch.face!;
  const sameRoof = subs.filter(({ p }) => p.roof === patch.roof);
  // A placed component transforms each copy of a datum independently.
  const parts = sameRoof.filter(({ p }) => {
    const { z, line } = p.face!.datum;
    // A dormer's lining may start on the main one's own line, but never at its height.
    if (z !== face.datum.z) return false;
    return (
      line === face.datum.line ||
      line?.every((a, i) => {
        const b = face.datum.line?.[i];
        return a.x === b?.x && a.y === b.y;
      })
    );
  });
  if (parts[0]!.p !== patch) return;
  charge(parts.reduce((n, { p, s }) => n + 8 * p.face!.ring.length + 2 * s.length, 0));
  const { gx, gy, o, z0 } = planeOf(face)!;
  const k = Math.hypot(gx, gy);
  const x = k ? gx / k : 1,
    y = k ? gy / k : 0;
  const u = (a: number, b: number) => x * (a - o.x) + y * (b - o.y);
  const v = (a: number, b: number) => x * (b - o.y) - y * (a - o.x);
  const groups = cut.length + 1;
  const z = parts.flatMap(({ p }) => p.face!.z);
  const low = minOf(z),
    high = maxOf(z);
  const thresholds = HEADROOM_THRESHOLDS_MM.filter((t) => k && t <= cap && low < t && t <= high);
  const at = (t: number) => (t - z0) / k;
  const project = (pieces: Subject[]) => {
    charge(pieces.length);
    const es = pieces.flatMap(({ s }, i) => edges(s, i ? [] : cut, false));
    charge(es.length * 2);
    // A cut vertex on the collar must reach its threshold exactly after rotation.
    const snap = (a: number) => {
      for (const t of thresholds) if (Math.abs(a - at(t)) < 1e-7) return at(t);
      return a;
    };
    return es.map(({ ax, ay, bx, by, g }) => ({
      ax: snap(u(ax, ay)),
      ay: v(ax, ay),
      bx: snap(u(bx, by)),
      by: v(bx, by),
      g,
    }));
  };
  const e = project(parts);
  // A room clipped to many parts can have more vertices than a single argument list holds.
  let left = Infinity,
    right = -Infinity;
  for (const { s } of parts)
    for (const p of s) {
      const a = u(p.x, p.y);
      left = Math.min(left, a);
      right = Math.max(right, a);
    }
  area(e, groups, left, right, thresholds.map(at), (c) => bandNear(Math.min(cap, z0 + k * c), 0), bands);
  for (const t of thresholds) {
    const c = at(t);
    const point = (d: number) => ({
      x: atDblDig(o.x + x * c - y * d),
      y: atDblDig(o.y + y * c + x * d),
    });
    const draw = (other: SlabEdge[], split: boolean) => {
      const runs = bothSides(e, other, groups, c);
      charge(2 * runs.length);
      for (let i = 0; i < runs.length; i++) {
        const [lo, end] = runs[i]!;
        // The same cut is interpolated in opposite directions on adjacent parts.
        // Drop only roundoff at a shared endpoint, before rounding for print.
        let hi = end;
        while (split && i + 1 < runs.length && runs[i + 1]![0] - hi < 1e-7) hi = runs[++i]![1];
        const a = point(lo),
          b = point(hi);
        lines.push(a.x > b.x || (a.x === b.x && a.y > b.y) ? { t, a: b, b: a } : { t, a, b });
      }
    };
    if (t < high) draw(e, parts.length > 1);
    else {
      charge(sameRoof.length);
      const collar = sameRoof.filter(({ p }) => p.face!.source === "flat" && p.face!.datum.z === t);
      if (collar.length) draw(project(collar), parts.length > 1 || collar.length > 1);
    }
  }
}

/**
 * The band boundaries along the seams of two joined linings: where the heights on its two sides differ, or meet at
 * exactly a threshold, and there is covered floor on both. Read in the seam's own frame, the wing at `u` > 0.
 */
function seamLines(
  st: Storey,
  box: PlanBox,
  cut: Point[][][],
  subs: readonly Pick<Subject, "s">[],
  floor: readonly FloorLine[],
  lines: NonNullable<HeadroomMeasure["lines"]>,
) {
  charge(st.seams.length);
  for (const { line, wing, main, rise, up } of st.seams) {
    const [a, b] = line;
    if (!meets([Math.min(a.x, b.x), Math.min(a.y, b.y), Math.max(a.x, b.x), Math.max(a.y, b.y)], box)) continue;
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    const d = { x: (b.x - a.x) / len, y: (b.y - a.y) / len };
    const at = ([p, q]: readonly [number, number], v: number) => (p === q ? p : p + ((q - p) * v) / len);
    const band = (z: readonly [number, number], k: number, v: number) => {
      const h = at(z, v);
      return h > st.cap ? bandNear(st.cap, 0) : bandNear(h, k);
    };
    const cuts = [0, len];
    for (const z of [wing, main])
      for (const t of HEADROOM_THRESHOLDS_MM)
        if (minOf(z) < t && t < maxOf(z)) cuts.push(((t - z[0]) * len) / (z[1] - z[0]));
    cuts.sort((p, q) => p - q);
    const differ: [number, number, number, number][] = [];
    for (let i = 0; i + 1 < cuts.length; i++) {
      const v = (cuts[i]! + cuts[i + 1]!) / 2;
      const [bw, bm] = [band(wing, rise[0], v), band(main, rise[1], v)];
      if (bw !== bm) differ.push([cuts[i]!, cuts[i + 1]!, Math.min(bw, bm), Math.max(bw, bm)]);
    }
    if (differ.length === 0 && !up) continue;
    charge(5 * subs.reduce((n, { s }) => n + s.length, 0));
    const e = subs
      .flatMap(({ s }, i) => edges(s, i ? [] : cut, false))
      .map(({ ax, ay, bx, by, g }) => {
        // On the seam within rounding is on it, so the floor of each side ends there.
        const u = (x: number, y: number) => {
          const w = d.x * (y - a.y) - d.y * (x - a.x);
          return Math.abs(w) < VERTEX_EPS ? 0 : w;
        };
        const v = (x: number, y: number) => d.x * (x - a.x) + d.y * (y - a.y);
        return { ax: u(ax, ay), ay: v(ax, ay), bx: u(bx, by), by: v(bx, by), g };
      });
    const cover = bothSides(e, e, cut.length + 1, 0);
    const point = (v: number): Point => ({ x: atDblDig(a.x + d.x * v), y: atDblDig(a.y + d.y * v) });
    // Along an axis, from the lesser end: the headroom begins here. Where a roof meets the floor on the seam itself the
    // line is the roof's own already.
    if (up) {
      charge(floor.length);
      const [axis, along] = a.y === b.y ? (["y", "x"] as const) : (["x", "y"] as const);
      const same = floor.filter((l) => l.axis === axis && l.up === up && Math.abs(l.at - a[axis]) < VERTEX_EPS);
      charge(same.reduce((n, l) => n + l.runs.length, 0));
      let left: [number, number][] = [[0, len]];
      for (const [r0, r1] of same.flatMap((l) => l.runs)) {
        const [u, w] = [r0 - a[along], r1 - a[along]];
        charge(left.length);
        left = left
          .flatMap(([p, q]): [number, number][] => [
            [p, Math.min(q, u)],
            [Math.max(p, w), q],
          ])
          .filter(([p, q]) => q > p);
      }
      for (const [v0, v1] of meetIntervals(cover, left)) lines.push({ t: 0, a: point(v0), b: point(v1), up });
    }
    for (const [lo, hi, from, to] of differ)
      for (let i = from; i < to; i++)
        for (const [v0, v1] of meetIntervals(cover, [[lo, hi]])) {
          const [p, q] = [point(v0), point(v1)];
          const t = HEADROOM_THRESHOLDS_MM[i]!;
          lines.push(p.x > q.x || (p.x === q.x && p.y > q.y) ? { t, a: q, b: p } : { t, a: p, b: q });
        }
  }
}

function measureRoom(room: RRoom, st: Storey, over: readonly CarriedRoof[]): HeadroomMeasure {
  const id = room.id;
  if (room.circle || room.edges?.some((e) => e.t === "arc")) return { id, omitted: "curved-room" };
  charge(3 * (room.poly?.length ?? 4));
  const ring = roomRing(room);
  const xs = ring.map((p) => p.x);
  const ys = ring.map((p) => p.y);
  const box: PlanBox = [minOf(xs), minOf(ys), maxOf(xs), maxOf(ys)];
  const subs: Subject[] = [];
  charge(st.patches.length);
  for (const p of st.patches) {
    if (!meets([p.x0, p.y0, p.x1, p.y1], box)) continue;
    charge(4 * (ring.length + 4));
    const s = p.face ? clipToConvex(ring, p.face.ring, charge) : clipToBox(ring, p.x0, p.y0, p.x1, p.y1);
    if (s.length >= 3 && ringArea2(s) !== 0) subs.push({ p, s });
  }
  if (subs.length === 0 && over.length === 0) return { id, omitted: "no-lining" };
  charge(st.overlaps.length);
  for (const { box: o, ring: shared } of st.overlaps) {
    if (!meets(o, box)) continue;
    charge(4 * (ring.length + 4));
    const s = shared ? clipToConvex(ring, shared, charge) : clipToBox(ring, o[0], o[1], o[2], o[3]);
    if (s.length >= 3 && ringArea2(s) !== 0) return { id, omitted: "overlapping-ceilings" };
  }
  charge(st.cutters.length);
  const near = st.cutters.filter((c) => meets(c.box, box));
  if (near.some((c) => c.curved && c.box[0] < box[2] && box[0] < c.box[2] && c.box[1] < box[3] && box[1] < c.box[3]))
    return { id, omitted: "curved-wall" };
  // Each cutter clipped to the room's box: inside it every winding is the same, and an edge of a long
  // wall far from the room cuts no slab of it.
  const cut: Point[][][] = [];
  charge(near.length);
  const enclosures: Enclosure[] = [];
  for (const c of near) {
    if (c.curved) continue;
    if (c.enclosure && (!c.enclosure.owner || c.enclosure.owner === room)) enclosures.push(enclosure(c, st));
    const rings: Point[][] = [];
    for (const r of c.rings) {
      charge(4 * (r.length + 4));
      const k = clipToBox(r, box[0], box[1], box[2], box[3]);
      if (k.length >= 3) rings.push(k);
    }
    if (rings.length > 0) cut.push(rings);
  }
  const groups = cut.length + 1;
  const n = HEADROOM_THRESHOLDS_MM.length;

  const bandsMm2 = new Array<number>(n + 1).fill(0);
  const lines: NonNullable<HeadroomMeasure["lines"]> = [];
  const toWorld = (swap: boolean, c: number, v: number): Point => (swap ? { x: v, y: c } : { x: c, y: v });
  const { cap } = st;
  const sides = subs.map(({ p, s }) => {
    if (p.face) {
      sweepFace(p, cut, cap, bandsMm2, lines, subs);
      return [];
    }
    const f = frameOf(p);
    const e = edges(s, cut, p.swap);
    // A threshold above the cap is never reached; one AT it is, where the cap's flat begins (C6).
    const ts = HEADROOM_THRESHOLDS_MM.map((t) => (t <= cap ? crossing(p, t) : undefined));
    // Only the room's extent along the slab axis is swept.
    const [lo, hi] = p.swap ? [box[1], box[3]] : [box[0], box[2]];
    area(
      e,
      groups,
      Math.max(f.lo, lo),
      Math.min(f.hi, hi),
      ts.filter((u): u is number => u !== undefined),
      (u) => bandNear(Math.min(heightAt(p, u), cap), 0),
      bandsMm2,
    );
    ts.forEach((c, i) => {
      if (c === undefined) return;
      for (const [a, b] of bothSides(e, e, groups, c))
        lines.push({
          t: HEADROOM_THRESHOLDS_MM[i]!,
          a: toWorld(p.swap, c, a),
          b: toWorld(p.swap, c, b),
        });
    });
    return e;
  });

  // A carried roof's dormers cut its surface into pieces, and every pair of those is asked.
  const joins = over.map(joinedOf);
  if (over.some(dormered) || joins.some(Boolean)) charge(2 * subs.length * subs.length);
  // Polygonal pieces meet continuously, with their collar seams read in sweepFace.
  // Seams: patch A's far edge on patch B's near edge, along x (a vertical line) or along y.
  for (const [i, A] of subs.entries())
    for (let j = 0; j < subs.length; j++) {
      const B = subs[j]!;
      // Most pairs share no edge: turned away before anything is allocated for them.
      if (A.p.x1 !== B.p.x0 && A.p.y1 !== B.p.y0) continue;
      if (i === j || A.p.face || B.p.face) continue;
      for (const swap of [false, true]) {
        const [a0, a1, b0] = swap ? [A.p.y0, A.p.y1, B.p.y0] : [A.p.x0, A.p.x1, B.p.x0];
        const [v0, v1] = swap
          ? [Math.max(A.p.x0, B.p.x0), Math.min(A.p.x1, B.p.x1)]
          : [Math.max(A.p.y0, B.p.y0), Math.min(A.p.y1, B.p.y1)];
        if (a1 !== b0 || !(v1 > v0) || a0 === a1) continue;
        // Each side's height along the seam (from its own corners) and its slope moving into that side.
        const side = (P: Rectangle, far: boolean) => {
          const [z0, z1, w0, w1] = swap
            ? far
              ? [P.z[3], P.z[2], P.x0, P.x1]
              : [P.z[0], P.z[1], P.x0, P.x1]
            : far
              ? [P.z[1], P.z[2], P.y0, P.y1]
              : [P.z[0], P.z[3], P.y0, P.y1];
          const across = swap ? (P.z[3] - P.z[0]) / (P.y1 - P.y0) : (P.z[1] - P.z[0]) / (P.x1 - P.x0);
          return {
            h: (v: number) => (z0 === z1 ? z0 : z0 + ((z1 - z0) * (v - w0)) / (w1 - w0)),
            d: far ? -across : across,
            z0,
            z1,
            w0,
            w1,
          };
        };
        const sa = side(A.p, true);
        const sb = side(B.p, false);
        // Under the cap a side reads at most the cap, flat where its lining rises past it.
        const capped = (q: typeof sa, v: number): number => {
          const h = q.h(v);
          return h > cap ? bandNear(cap, 0) : bandNear(h, q.d);
        };
        const cuts = [v0, v1];
        for (const q of [sa, sb])
          for (const t of HEADROOM_THRESHOLDS_MM)
            if (Math.min(q.z0, q.z1) < t && t < Math.max(q.z0, q.z1))
              cuts.push(q.w0 + ((t - q.z0) * (q.w1 - q.w0)) / (q.z1 - q.z0));
        const vs = [...new Set(cuts.filter((v) => v >= v0 && v <= v1))].sort((x, y) => x - y);
        // The stretches where the two sides' bands differ; only then is the seam's covered floor read.
        const differ: [number, number, number, number][] = [];
        for (let k = 0; k + 1 < vs.length; k++) {
          const m = (vs[k]! + vs[k + 1]!) / 2;
          const [ba, bb] = [capped(sa, m), capped(sb, m)];
          if (ba !== bb) differ.push([vs[k]!, vs[k + 1]!, Math.min(ba, bb), Math.max(ba, bb)]);
        }
        if (differ.length === 0) continue;
        const el = swap === A.p.swap ? sides[i]! : edges(A.s, cut, swap);
        const er = swap === B.p.swap ? sides[j]! : edges(B.s, cut, swap);
        const cover = bothSides(el, er, groups, a1);
        for (const [lo, hi, from, to] of differ)
          for (let ti = from; ti < to; ti++)
            for (const [a, b] of meetIntervals(cover, [[lo, hi]]))
              lines.push({ t: HEADROOM_THRESHOLDS_MM[ti]!, a: toWorld(swap, a1, a), b: toWorld(swap, a1, b) });
      }
    }

  // The floor a joined surface is below, which its seams have on one side too.
  charge(st.under?.length ?? 0);
  const inRoom = (rings: readonly Point[][] = []) =>
    rings.flatMap((u) => {
      const s = clipToConvex(ring, u, charge);
      return s.length >= 3 && ringArea2(s) !== 0 ? [{ s }] : [];
    });
  const under = inRoom(st.under);
  charge(st.beside?.length ?? 0);
  const floor = over.flatMap((r, i) => (joins[i] ?? r).lines);
  seamLines(st, box, cut, [...subs, ...under, ...inRoom(st.beside)], floor, lines);
  for (const [i, c] of over.entries()) if (c.bays && !joins[i]) baySides(c, ring, cut, cap, lines);

  // Under a carried roof: the floor of the boxes past its lines, and the lines, each read 1 mm inside the
  // headroom, so a room that reaches within 1 mm of one has it (a room edge has covered floor on one side only).
  const floorIn = (boxes: readonly PlanBox[], rings: readonly (readonly Point[])[]): number => {
    const out = [0];
    for (const b of boxes) {
      charge(4 * (ring.length + 4));
      const s = clipToBox(ring, ...b);
      // A strip has no depth where the roof meets the floor on the wall's centreline.
      if (ringArea2(s) !== 0)
        area(edges(s, cut, false), groups, Math.max(b[0], box[0]), Math.min(b[2], box[2]), [], () => 0, out);
    }
    for (const s of rings) area(edges(s, cut, false), groups, box[0], box[2], [], () => 0, out);
    return out[0]!;
  };
  const alone = over.filter((_, i) => !joins[i]);
  const open = joins.flatMap((j) =>
    (j?.open ?? []).flatMap((o) => {
      const s = clipToConvex(ring, o, charge);
      return s.length >= 3 && ringArea2(s) !== 0 ? [s] : [];
    }),
  );
  const noHeadroomMm2 = floorIn(
    alone.flatMap((c) => c.strips),
    under.map((u) => u.s),
  );
  const junctionMm2 = floorIn(
    alone.flatMap((c) => c.junctions),
    open,
  );
  for (const { axis, at: c, up, runs } of floor) {
    const swap = axis === "y";
    const e = edges(ring, cut, swap);
    charge(2 * e.length);
    for (const [a, b] of meetIntervals(sideCover(e, groups, c + up, up), runs))
      lines.push({ t: 0, a: toWorld(swap, c, a), b: toWorld(swap, c, b), up });
  }

  // The room's own floor less the cutters, so the uncovered part is what no patch reaches.
  const net = [0];
  area(edges(ring, cut, false), groups, box[0]!, box[2]!, [], () => 0, net);
  const covered = bandsMm2.reduce((s, v) => s + v, 0);
  // Below a millionth of the room's area the difference is float noise, not floor.
  const left = net[0]! - covered - noHeadroomMm2 - junctionMm2;
  const uncoveredMm2 = (left > 1e-6 * Math.abs(ringArea2(ring) / 2) ? left : 0) + junctionMm2;
  const kept = lines
    .filter((l) => Math.hypot(l.b.x - l.a.x, l.b.y - l.a.y) >= 0.01)
    .sort((p, q) => p.t - q.t || p.a.x - q.a.x || p.a.y - q.a.y);
  const coords = kept.flatMap((l) => [l.a.x, l.a.y, l.b.x, l.b.y]);
  if (
    !coords.every((v) => Math.abs(v) <= MODEL_RANGE_MM) ||
    ![...bandsMm2, uncoveredMm2, noHeadroomMm2].every(Number.isFinite)
  )
    return { id, omitted: "out-of-range" };
  return {
    id,
    bandsMm2,
    uncoveredMm2,
    lines: kept,
    ...(enclosures.length ? { enclosures } : {}),
    ...(over.length > 0 ? { noHeadroomMm2, junctionMm2 } : {}),
  };
}

/** Which surface `over` gives: unlined when any of it is a roof's outer one. */
const carriedAs = (over: readonly CarriedRoof[], room?: readonly Point[]): Pick<HeadroomMeasure, "carried"> =>
  over.length > 0
    ? { carried: over.some((c) => c.unlined && (!room || !underDormerLining(c, room))) ? "unlined" : "lined" }
    : {};

/**
 * Whether a carried roof reaches a room left unread by a spent budget: by the box round all of them, read once,
 * so the room is named rather than passed over. When the budget went before they were read, they may.
 */
function reaching(
  layers: RoofLayers | undefined,
  read: boolean,
): (room: RRoom) => Pick<HeadroomMeasure, "carried" | "notCarried" | "possibleRoof"> {
  if (!read) return () => ({ carried: "lined" });
  // Keep separate envelopes so a refusal neither invents a carry nor widens a real one's reach.
  const all: CarriedRoof[] = [];
  const refused: { roof: RRoof; box: PlanBox }[] = [];
  for (const layer of layers ?? [])
    for (const s of layer) {
      if (s.carried) all.push(s.carried);
      else if (s.notCarried) refused.push(s);
    }
  const reaches = (roofs: { box: PlanBox }[]) => {
    const [x0, y0] = [0, 1].map((i) => minOf(roofs.map((c) => c.box[i]!))) as [number, number];
    const [x1, y1] = [2, 3].map((i) => maxOf(roofs.map((c) => c.box[i]!))) as [number, number];
    return ({ at: p, size }: RRoom) => p.x < x1 && x0 < p.x + size.w && p.y < y1 && y0 < p.y + size.h;
  };
  const carried = reaches(all);
  const missing = reaches(refused);
  const as = carriedAs(all);
  return (room) => {
    if (carried(room)) return as;
    if (!missing(room)) return {};
    return refused.length === 1 ? { notCarried: refused[0]!.roof } : { possibleRoof: true };
  };
}

/** C5 for the facts and both overlays. The top storey's own lining has no floor above it. */
export const headroomCaps = (storeys: readonly ResolvedPlan[]): HeadroomCap[] =>
  storeys.map((s, i) => (i + 1 < storeys.length ? headroomCap(s, true) : undefined));

/**
 * Every storey's rooms measured, in the order given and each storey's rooms in source order, each
 * storey under its own step meter. The storeys are the plan's, lowest first: a roof is carried up from one to
 * those above it. `caps[i]` bounds the lining on storey `i` or names why it cannot be measured.
 */
export function measureHeadroom(
  plans: readonly ResolvedPlan[],
  caps: readonly HeadroomCap[] = [],
): HeadroomMeasure[][] {
  const onto = carrier(plans, true);
  return plans.map((ir, i) => {
    const cap = caps[i];
    const out: HeadroomMeasure[] = [];
    // One meter per storey: a figure never depends on what another storey holds.
    withStepMeter(0, () => {
      let spent: ReturnType<typeof reaching> | undefined;
      let st: Storey | undefined;
      let layers: RoofLayers | undefined;
      let read = i === 0;
      let onlyRemoved: ReturnType<typeof onlyRemovedOver> | undefined;
      for (const e of ir.elements) {
        if (e.kind !== "room") continue;
        const room = e as RRoom;
        if (!spent)
          try {
            if (!read) layers = onto(i);
            read = true;
            const ring = layers && roomRing(room);
            const { over, outlines, hidden, notCarried } = layers && ring ? settledOver(layers, ring) : { over: [] };
            // Keep the carried roof for the ridge and WoFlV table even when there are no bands.
            let m: HeadroomMeasure;
            if (cap === "slab-above-too-thick") {
              charge(1);
              m = { id: room.id, omitted: cap };
            } else {
              st ??= storeyOf(ir, cap ?? Number.POSITIVE_INFINITY, layers);
              m = measureRoom(room, over.length > 0 ? carriedStorey(st, ir, over) : st, over);
            }
            // The figures are heights above the storey's floor, and this room's floor is not there (RM-D475).
            if (!m.omitted && floorOffsetOf(room) !== 0) m = { id: room.id, omitted: "floor-offset" };
            // Keep the blocking roof's reason and source notes even when the slab also rules out bands.
            const missing = m.omitted === "no-lining" || m.omitted === "slab-above-too-thick";
            if (notCarried && m.omitted) {
              out.push({ ...m, omitted: missing ? "roof-not-carried" : m.omitted, notCarried });
              continue;
            }
            const outlined: Partial<HeadroomMeasure> =
              outlines && missing ? { omitted: "roof-outline", outlines, hidden } : {};
            if (m.omitted === "no-lining" && !outlined.omitted) {
              onlyRemoved ??= onlyRemovedOver(ir);
              if (onlyRemoved(ring ?? roomRing(room))) m = { ...m, omitted: "roof-demolished" };
            }
            out.push({ ...m, ...outlined, ...carriedAs(over, ring), ...(over.length > 0 ? { under: over } : {}) });
            continue;
          } catch (signal) {
            if (!(signal instanceof StepLimitSignal)) throw signal;
            spent = reaching(layers, read);
          }
        out.push({ id: room.id, omitted: "budget", ...spent(room) });
      }
    });
    return out;
  });
}

/**
 * Whether `mm2` of floor is floor: what prints as at least 0.01 m², so 0.005 m² or more. The one threshold
 * of `uncovered_m2` here and of both floor tests of the WoFlV fact (`src/analyze/woflv.ts`).
 */
export const isFloorMm2 = (mm2: number): boolean => m2(mm2) > 0;
const at = (p: Point): Point => ({
  x: Number(fmt2(p.x)),
  y: Number(fmt2(p.y)),
});

/** Only a printable total gets a reason. Two slivers may print together even if neither prints alone. */
function uncovered({
  uncoveredMm2,
  junctionMm2 = 0,
}: HeadroomMeasure): Pick<HeadroomRoom, "uncovered_m2" | "uncovered_reason" | "uncovered_by_reason_m2"> {
  const total = m2(uncoveredMm2!);
  if (total <= 0) return {};
  const junction = m2(junctionMm2);
  const noLining = m2(uncoveredMm2! - junctionMm2);
  if (junction > 0 !== noLining > 0)
    return { uncovered_m2: total, uncovered_reason: junction > 0 ? "roof-junction" : "no-lining" };
  return {
    uncovered_m2: total,
    uncovered_reason: ["no-lining", "roof-junction"],
    uncovered_by_reason_m2: { "no-lining": noLining, "roof-junction": junction },
  };
}

/** {@link measureHeadroom}'s result, rounded once for print: one {@link HeadroomFacts} per storey. */
export function headroomFacts(measured: readonly HeadroomMeasure[][]): HeadroomFacts[] {
  return measured.map((rooms) => ({
    thresholds_mm: [...HEADROOM_THRESHOLDS_MM],
    rooms: rooms.map((r): HeadroomRoom => {
      if (r.omitted) return { id: r.id, omitted: r.omitted };
      const b = r.bandsMm2!;
      return {
        id: r.id,
        ...(r.carried === "unlined" ? { unlined: true as const } : {}),
        floor_m2: m2(b.reduce((s, v) => s + v, 0)),
        bands: {
          from_2_m2: m2(b[2]!),
          from_1_to_2_m2: m2(b[1]!),
          under_1_m2: m2(b[0]!),
        },
        ...(isFloorMm2(r.noHeadroomMm2 ?? 0) ? { no_headroom_m2: m2(r.noHeadroomMm2!) } : {}),
        ...uncovered(r),
        lines: r.lines!.map((l) => ({
          threshold_mm: l.t,
          from: at(l.a),
          to: at(l.b),
        })),
      };
    }),
  }));
}
