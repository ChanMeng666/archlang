/**
 * The checks of a site's `terrain { tri … }` (BW15.2, design
 * `docs/plans/product-roadmap/design/terrain-and-retaining.md` § 3.1): the author's triangles are
 * taken as written, never re-triangulated, snapped or rounded, and refused when they do not form one
 * surface. Four checks, all exact: a point not written as three whole-mm literals in range
 * (`E_TERRAIN_POINT`, the parser's); a triangle whose corners are collinear
 * (`E_TERRAIN_DEGENERATE`); one `(x,y)` written with two `z` (`E_TERRAIN_VERTEX_CONFLICT`); two
 * triangles whose interiors overlap, or a corner inside another triangle's edge, a T-junction
 * (`E_TERRAIN_OVERLAP`).
 *
 * Exactness: every coordinate is an integer within ±2²⁵ mm, so `cross3` (orient2d) multiplies
 * differences within 2²⁶ and subtracts products within 2⁵², exact in a double (ADR 0020); nothing
 * here forms a larger product. Two triangles' interiors are disjoint exactly when an edge of one has
 * the whole other triangle on its closed outer side (the separating-axis theorem for two convex
 * polygons, whose Minkowski difference has edges parallel to theirs).
 *
 * Step meter (`src/expr.ts`), charged BEFORE anything is allocated: one step per triangle and
 * T·⌈log₂T⌉ for the sort by left edge, up front; then, as the sweep goes, one step per
 * `RING_READS_PER_STEP` pairs it reads (two triangles whose x-extents meet: one box read each) and
 * one per candidate pair (their boxes meet), before the exact test, as `polygonsOverlap` charges
 * one per pair. Each report costs `DIAGNOSTIC_STEPS`, charged when it is found. Every overlapping
 * pair is reported, so such a pair costs 65 steps (its candidate step and its report's 64): triangles
 * that all overlap one another end in `E_STEP_LIMIT` once overlapping pairs × 65 passes the budget,
 * at about 77,000 pairs (about 400 triangles), never in a hang.
 *
 * Reports built (RM9.111): a compile shows at most `MAX_DIAGNOSTICS`, so of the reports found only
 * {@link KEEP} are built, the first in the order the compile shows them (span start, then as found):
 * at most `KEEP` objects for any number of pairs, and what any compile shows is what reporting every
 * pair showed. No two reports read alike (an overlap names the other `tri` by line and column, as a
 * height conflict names the earlier point's, RM9.125), so a plan of several storeys, which shows each
 * different report once (`oncePerPlan`, `src/ir.ts`), shows the same first `KEEP`. The charge stays per report found, so `E_STEP_LIMIT` never depends on the
 * cap.
 *
 * Order: for a valid terrain the order the lines and corners are written in changes nothing, the
 * charge included (every count above is of a set of triangles or pairs). With defects, what is
 * found does not depend on it either: the degenerate triangles, the positions written with two
 * heights, and every overlapping pair (each reported once, on the later-written `tri`, naming the
 * earlier). What can move is which point a height conflict is spanned on and how many of them are
 * reported (each point whose `z` differs from the first-written one there), and with them the
 * `DIAGNOSTIC_STEPS` charged.
 */

import type { Point, SiteTerrain, TerrainPoint, TerrainTri } from "./ast.js";
import { type Diagnostic, MAX_DIAGNOSTICS } from "./diagnostics.js";
import type { LevelStamp } from "./chrome-layout.js";
import { dyadic, fractionBits, round3 } from "./terrain-numbers.js";
import { stepsFoot } from "./elements/outdoor-steps.js";
import type { ResolvedElement, ROutdoor, RRoom, RWall } from "./ir/types.js";
import { chargeSteps, currentStepSite, DIAGNOSTIC_STEPS, stepSite } from "./expr.js";
import { type Arc, arcAngleOffset, arcPointAt, arcSteps } from "./geometry/arc.js";
import { segmentSolid, wallFaceProbes } from "./geometry.js";
import { lineCircleParams } from "./geometry/intersect.js";
import { cross3, pointInPolygon, RING_READS_PER_STEP } from "./geometry/polygon.js";
import { type RoomShape, roomRing } from "./geometry/room-ring.js";
import { MODEL_RANGE_MM } from "./num-format.js";
import { maxOf, minOf } from "./many.js";
import { PARALLEL_SIN } from "./opening-junctions.js";

/** The steps charged before any work: one per triangle, and T·⌈log₂T⌉ for the sort. */
export function terrainUpfrontSteps(n: number): number {
  let log = 0;
  while (2 ** log < n) log++;
  return n + n * log;
}

/** Report the defects of the triangles (see the module header) by span start, then as found: all of
 *  them up to {@link KEEP}, past it those a compile can show. Every overlapping pair is found once,
 *  on its later-written triangle, naming the earlier one. */
export function checkTerrain(terrain: SiteTerrain, report: (d: Diagnostic) => void): void {
  const tris = terrain.tris;
  const n = tris.length;
  chargeSteps(terrainUpfrontSteps(n));
  const found = new Reports(tris);

  // Collinear corners: no surface. Such a triangle takes no further part.
  const live: number[] = [];
  for (let i = 0; i < n; i++) {
    const [a, b, c] = tris[i]!.pts;
    if (cross3(a, b, c) === 0) found.add(tris[i]!.span.start, DEGENERATE, i);
    else live.push(i);
  }

  // One height per plan position, in source order: the later point is the one reported. The key
  // packs the two coordinates exactly: (2²⁶ + 1)² < 2⁵³.
  const side = 2 * MODEL_RANGE_MM + 1;
  // The first-written point's `tri` is held by index, so its report names it by line and column.
  const first = new Map<number, { z: number; tri: number }>();
  for (const i of live) {
    for (let k = 0; k < 3; k++) {
      const p = tris[i]!.pts[k]!;
      const key = (p.x + MODEL_RANGE_MM) * side + (p.y + MODEL_RANGE_MM);
      const seen = first.get(key);
      if (seen === undefined) first.set(key, { z: p.z, tri: i });
      else if (seen.z !== p.z) found.add(p.span.start, CONFLICT, i, k, seen.z, seen.tri);
    }
  }

  // The sweep: by left edge, each triangle against those whose right edge still reaches it.
  const box = new Float64Array(4 * n);
  for (const i of live) {
    const xs = tris[i]!.pts.map((p) => p.x);
    const ys = tris[i]!.pts.map((p) => p.y);
    box.set([minOf(xs), maxOf(xs), minOf(ys), maxOf(ys)], 4 * i);
  }
  const order = live.sort((i, j) => box[4 * i]! - box[4 * j]! || i - j);
  const active: number[] = [];
  let visits = 0;
  for (const i of order) {
    let kept = 0;
    for (const j of active) {
      if (box[4 * j + 1]! < box[4 * i]!) continue;
      active[kept++] = j;
      if (visits++ % RING_READS_PER_STEP === 0) chargeSteps(1);
      if (box[4 * j + 3]! < box[4 * i + 2]! || box[4 * i + 3]! < box[4 * j + 2]!) continue;
      chargeSteps(1);
      const late = Math.max(i, j);
      const early = i + j - late;
      const a = tris[late]!;
      const b = tris[early]!;
      const tee = tJunction(a.pts, b.pts) || tJunction(b.pts, a.pts);
      if (tee || !(separates(a.pts, b.pts) || separates(b.pts, a.pts)))
        found.add(a.span.start, OVERLAP, late, early, tee ? 1 : 0);
    }
    active.length = kept;
    active.push(i);
  }
  found.emit(report);
}

/** The most reports {@link checkTerrain} builds: as many as a compile shows, and
 *  one more, so the compile still sees the cap passed (`capDiagnostics`, `src/diagnostics.ts`). */
const KEEP = MAX_DIAGNOSTICS + 1;
/** A report held but not built, as {@link ROW} numbers: its span's start, the order it was found in,
 *  its kind, and four numbers that say which. */
const ROW = 7;
const DEGENERATE = 0;
const CONFLICT = 1;
const OVERLAP = 2;

/** Is row `i` of `A` after row `j` of `B` in the order a compile shows them: by span start, then as
 *  found (the resolver's sort is stable)? */
const after = (A: Float64Array, i: number, B: Float64Array, j: number): boolean =>
  A[i]! > B[j]! || (A[i] === B[j] && A[i + 1]! > B[j + 1]!);

function swapRows(R: Float64Array, i: number, j: number): void {
  for (let k = 0; k < ROW; k++) {
    const t = R[i * ROW + k]!;
    R[i * ROW + k] = R[j * ROW + k]!;
    R[j * ROW + k] = t;
  }
}

/** The {@link KEEP} first rows offered, in a compile's order: a max-heap. */
class Least {
  readonly rows = new Float64Array(KEEP * ROW);
  size = 0;

  offer(r: Float64Array): void {
    const R = this.rows;
    let at: number;
    if (this.size < KEEP) {
      at = this.size++;
      R.set(r, at * ROW);
      while (at > 0) {
        const up = (at - 1) >> 1;
        if (!after(R, at * ROW, R, up * ROW)) break;
        swapRows(R, at, up);
        at = up;
      }
    } else if (after(R, 0, r, 0)) {
      R.set(r, 0);
      for (at = 0; ; ) {
        let m = at;
        const l = 2 * at + 1;
        if (l < this.size && after(R, l * ROW, R, m * ROW)) m = l;
        if (l + 1 < this.size && after(R, (l + 1) * ROW, R, m * ROW)) m = l + 1;
        if (m === at) break;
        swapRows(R, at, m);
        at = m;
      }
    } else return;
  }
}

/** The check's reports: each charged when found, held as numbers in a {@link Least} selection, and
 *  built only at the end (see the module header). */
class Reports {
  private held: Least | undefined;
  private found = 0;
  private readonly row = new Float64Array(ROW);
  constructor(private readonly tris: readonly TerrainTri[]) {}

  /** A report found: charged as every evaluator report is, before anything is held. */
  add(start: number, kind: number, a: number, b = 0, c = 0, d = 0): void {
    chargeSteps(DIAGNOSTIC_STEPS);
    this.held ??= new Least();
    const r = this.row;
    r[0] = start;
    r[1] = this.found++;
    r[2] = kind;
    r[3] = a;
    r[4] = b;
    r[5] = c;
    r[6] = d;
    this.held.offer(r);
  }

  /** Build the held reports in a compile's order. */
  emit(report: (d: Diagnostic) => void): void {
    const h = this.held;
    const rows: Float64Array[] = [];
    for (let i = 0; h && i < h.size; i++) rows.push(h.rows.subarray(i * ROW, (i + 1) * ROW));
    rows.sort((x, y) => x[0]! - y[0]! || x[1]! - y[1]!);
    for (const r of rows) report(this.build(r));
  }

  private build(r: Float64Array): Diagnostic {
    const t = this.tris[r[3]!]!;
    if (r[2] === DEGENERATE)
      return {
        severity: "error",
        code: "E_TERRAIN_DEGENERATE",
        message: "This `tri` has collinear corners: it is no surface",
        span: t.span,
      };
    // The other `tri` by line and column: two may stand on one line (RM9.111, RM9.125).
    if (r[2] === CONFLICT) {
      const e = this.tris[r[6]!]!;
      return {
        severity: "error",
        code: "E_TERRAIN_VERTEX_CONFLICT",
        message: `This point's (x,y) has z ${r[5]} in the \`tri\` on line ${e.line}, column ${e.col}: one position, one ground height`,
        span: t.pts[r[4]!]!.span,
      };
    }
    const o = this.tris[r[4]!]!;
    const at = `line ${o.line}, column ${o.col}`;
    return {
      severity: "error",
      code: "E_TERRAIN_OVERLAP",
      message: r[5]
        ? `This \`tri\` and the one on ${at} meet at a T-junction: a corner inside the other's edge`
        : `This \`tri\` overlaps the one on ${at}: the ground would have two heights`,
      span: t.span,
    };
  }
}

type Corners = TerrainTri["pts"];

/** Does an edge of `p` have every corner of `q` on its closed outer side? */
function separates(p: Corners, q: Corners): boolean {
  const s = cross3(p[0], p[1], p[2]) > 0 ? 1 : -1;
  for (let k = 0; k < 3; k++) {
    const u = p[k]!;
    const v = p[(k + 1) % 3]!;
    if (s * cross3(u, v, q[0]) <= 0 && s * cross3(u, v, q[1]) <= 0 && s * cross3(u, v, q[2]) <= 0) return true;
  }
  return false;
}

/** Does a corner of `q` lie strictly inside an edge of `p`? */
function tJunction(p: Corners, q: Corners): boolean {
  for (let k = 0; k < 3; k++) {
    const u = p[k]!;
    const v = p[(k + 1) % 3]!;
    for (const w of q) if (cross3(u, v, w) === 0 && between(u, v, w)) return true;
  }
  return false;
}

/** Is `w`, on the line through `u` and `v`, strictly between them? */
function between(u: TerrainPoint, v: TerrainPoint, w: TerrainPoint): boolean {
  const [a, b, c] = u.x !== v.x ? [u.x, v.x, w.x] : [u.y, v.y, w.y];
  return Math.min(a, b) < c && c < Math.max(a, b);
}

// ---------------------------------------------------------------------------------------------------
// The walls' ground facts (BW15.3, design § 3.3)
// ---------------------------------------------------------------------------------------------------

/** An exact rational `n / d`, `d > 0`. */
export interface Ratio {
  n: bigint;
  d: bigint;
}

/** Why a wall reports no `ground_max` (design § 3.3): part of its route lies off the terrain, it
 *  has a curved edge (its `ground_at` is still reported), or it stands inside the building, with
 *  rooms on both faces ({@link interiorWalls}; it reports no other ground fact). */
export type GroundOmitted = "outside-terrain" | "arc" | "interior";

/** One wall's ground facts as the resolver found them (BW15.3); `describe()` only prints them. */
export interface WallGround {
  /** The ground height under each wall point, in order (a closed wall's first point once), in mm
   *  relative to ±0, rounded half-to-even to 0.001 mm. Absent when the route leaves the terrain. */
  at?: number[];
  /** The highest ground along the whole route, rounded as {@link at}: only on a wall with no curved
   *  edge wholly on the terrain. */
  max?: number;
  /** {@link max} before rounding, for the embedment `describe()` measures from the storey's floor. */
  maxExact?: Ratio;
  /** The lowest ground along the same route, before rounding: what the foot of outside steps is held to. */
  minExact?: Ratio;
  omitted?: GroundOmitted;
  /** Some point of the wall lies on the terrain (what `W_TERRAIN_MISSES_PLAN` reads). */
  touches: boolean;
}

/** The part of a resolved wall the ground facts read: its centreline. */
export interface GroundWall {
  points: readonly Point[];
  closed: boolean;
  arcs?: ReadonlyArray<Arc | undefined>;
}

/**
 * Steps charged for each face whose box meets a query's box, before its exact test: the
 * point-in-triangle test and plane height, or the clip of a wall edge to the face with the heights
 * at both ends of the run. Whole-mm points test in doubles. Any other point is scaled by `2^K`, `K`
 * its binary fraction digits (up to 1,074), and tested in BigInt, whose operands grow with `K`: the
 * test is charged these steps once more for every 64 of them (`testSteps`). Measured on a desktop
 * machine over 10,000 points on one face, a step took 50 ns at whole millimetres and 37–74 ns at
 * `K` from 2 to 1,074, within the 20–165 ns the rest of the meter's steps take
 * (`RING_READS_PER_STEP`); at a flat 16 steps the `2⁻¹⁰⁷⁴` points took 1.5 µs a step. A count, never
 * a time.
 */
export const GROUND_TEST_STEPS = 16;

/**
 * The ground facts of each wall, in order (design § 3.3), charged to the step meter before anything
 * is allocated or tested. Exact throughout: a wall point is a double, which is a dyadic rational, so
 * the point-in-triangle tests, the clips and the plane heights are done on the values as they are
 * (in doubles where they are exact: whole-mm points, whose `orient2d` terms stay within 2⁵², ADR 0020;
 * in BigInt otherwise, and for every plane height); nothing is rounded until the 0.001 mm of the
 * report. `terrain` must have passed {@link checkTerrain}: one height per position, faces that meet
 * only at whole edges, so the ground is one continuous surface and its height at a point is the same
 * in every face holding it.
 *
 * The charge (every count is of a set, so the order the faces are written in moves none of it):
 * - once, before the first wall: one step per face, for its box;
 * - each wall point, and the middle of each curved edge, is located: ⌈T / 14⌉ for reading every
 *   face's box, then {@link GROUND_TEST_STEPS} × (1 + ⌈K / 64⌉) for each face whose box holds the
 *   point, `K` its binary fraction digits, before any is tested;
 * - each straight edge, once every point of its wall is on the terrain, is clipped to the faces:
 *   ⌈T / 14⌉ for the boxes, {@link GROUND_TEST_STEPS} × (1 + ⌈K / 64⌉) per face whose box meets the
 *   edge's, `K` the most digits of its two ends, then k·⌈log₂ k⌉ × (1 + ⌈K / 64⌉) for sorting the k
 *   runs it found, to see that they cover the edge;
 * - a curved edge is tested against the terrain's outline: the outline is found once, one step for
 *   each of the 3·T face edges, then one step per outline edge for each curved edge.
 *
 * A wall with a point off the terrain stops after its points. Every value is a set's maximum or a
 * height that is the same in every face holding the point, so shuffled `tri` lines and turned corners
 * describe byte for byte alike (design § 5, law 4).
 */
export function wallGrounds<W extends GroundWall>(terrain: SiteTerrain, walls: readonly W[]): Map<W, WallGround> {
  const out = new Map<W, WallGround>();
  if (walls.length === 0) return out;
  const mesh = meshOf(terrain.tris);
  for (const w of walls) out.set(w, wallGround(mesh, w));
  return out;
}

/** The part of a resolved wall {@link interiorWalls} reads: its centreline, its thickness, its
 *  `retaining` mark and its `status`. */
export interface ProbedWall extends GroundWall {
  thickness: number;
  retaining?: unknown;
  status?: string;
}

/** The edge reads one point test of {@link interiorWalls} makes against rings that hold `v` points in
 *  all, as steps: each ring is read twice (`pointInPolygon` tests its edges, then counts its
 *  crossings), {@link RING_READS_PER_STEP} reads a step. */
export const interiorProbeSteps = (v: number): number => Math.ceil((2 * v) / RING_READS_PER_STEP);

/** Each edge of a wall with a length, in order: its ends, when curved its arc, and its index among
 *  the wall's edges. `f` returning `false` stops the walk. */
function edgesOf(w: GroundWall, f: (a: Point, b: Point, arc: Arc | undefined, k: number) => unknown): void {
  const n = w.points.length;
  const edges = w.closed && n > 2 ? n : n - 1;
  for (let k = 0; k < edges; k++) {
    const a = w.points[k]!;
    const b = w.points[(k + 1) % n]!;
    const arc = w.arcs?.[k];
    if (!arc && a.x === b.x && a.y === b.y) continue;
    if (f(a, b, arc, k) === false) return;
  }
}

/** `[minX, maxX, minY, maxY]` of some points. */
type Box = readonly [number, number, number, number];
const boxOf = (pts: readonly Point[]): Box => {
  let [x0, x1, y0, y1] = [Infinity, -Infinity, Infinity, -Infinity];
  for (const { x, y } of pts) {
    x0 = Math.min(x0, x);
    x1 = Math.max(x1, x);
    y0 = Math.min(y0, y);
    y1 = Math.max(y1, y);
  }
  return [x0, x1, y0, y1];
};

/** How many times one probe line moves on past the bodies alongside it stands in (a lining on a lining on
 *  a shell is two; bodies that touch where it stands are passed together). A line still inside one after
 *  that keeps the room's answer. It bounds the lines a stack of walls asks. */
const MAX_LINING_LAYERS = 3;

/** How far off the edge a line can move at most, in probe distances, past bodies up to `thick` of them
 *  thick. A body alongside turns by less than {@link PARALLEL_SIN} and drifts less than one probe
 *  distance, so one that holds a line reaches less than 1.1 × `thick` + 1 past it, and the next line stands
 *  one further on. */
const liningReach = (thick: number): number => 1 + MAX_LINING_LAYERS * (1.1 * thick + 2);

/** What can cover a probe line: a room's ring, or one edge's body of a wall (its wall, the edge's
 *  index among the wall's edges, and its direction when straight or its arc when curved). */
interface Cover {
  ring: readonly Point[];
  box: Box;
  wall?: ProbedWall;
  edge?: number;
  dir?: Point;
  arc?: Arc;
  /** How far a body alongside the line reaches off the probed edge, in probe distances. */
  far?: number;
}

/**
 * Does a wall edge's body run ALONGSIDE a probed edge, rather than cross it or meet it (RM9.126)?
 * The probe's distance `dist` is the probed wall's thickness, at least 1 mm. Two straight edges do
 * when they turn by less than {@link PARALLEL_SIN} (sin 5°, the turn within which `isCorner` and
 * `W_DOOR_NEAR_CORNER` read one wall as carrying straight on along another's line) AND, over the longer of the two, one's line
 * moves less than `dist` sideways from the other's: sin θ × the longer length,
 * `|d × e| / min(|d|, |e|)`, below `dist`. So a lining drawn on whole millimetres a hair off its
 * shell's line (sin θ near 10⁻⁴) runs alongside it, as one drawn exactly on it does; a long edge
 * needs the drift bound (a 6 m partition crossed at 1° drifts 105 mm), a short one the angle bound
 * (two edges shorter than `dist` drift less than it at any angle, so a perpendicular nib would pass
 * the drift bound alone). Two curved edges do when their centres lie less than `dist / 2` apart, so
 * the gap between the two circles changes by less than `dist` all the way round, AND less than
 * {@link PARALLEL_SIN} × the smaller radius apart, so along any ray from either centre the two
 * circles' normals differ by less than about 5°: a curved lining on a curved shell runs alongside
 * it, while two small circles whose centres differ by a sizeable part of their radii cross. A
 * straight edge and a curved one never do.
 */
export function alongside(c: { dir?: Point; arc?: Arc }, e: { dir?: Point; arc?: Arc }, dist: number): boolean {
  if (c.dir && e.dir) {
    const lc = Math.hypot(c.dir.x, c.dir.y);
    const le = Math.hypot(e.dir.x, e.dir.y);
    const cross = Math.abs(c.dir.x * e.dir.y - c.dir.y * e.dir.x);
    return cross < PARALLEL_SIN * lc * le && cross / Math.min(lc, le) < dist;
  }
  if (c.arc && e.arc) {
    const apart = Math.hypot(c.arc.center.x - e.arc.center.x, c.arc.center.y - e.arc.center.y);
    return 2 * apart < dist && apart < PARALLEL_SIN * Math.min(c.arc.r, e.arc.r);
  }
  return false;
}

/**
 * The walls that stand inside the building (RM9.125): those with a room of the storey on both faces
 * along their whole route, which report `ground_omitted: "interior"` and no other ground fact. A
 * terrain is the ground outside, and a partition has no earth against it.
 *
 * The rule, read off the shape (never a box or a centroid). Each face of each edge (an edge with no
 * length is skipped) has a PROBE LINE: the edge offset one wall thickness (at least 1 mm, the probe's
 * distance) onto that face, along the normal `wallFaceProbes` takes at the edge's middle (on an arc,
 * the concentric arc through that probe), over the edge's whole run. The wall is interior when every
 * point of every probe line is COVERED: it lies on a room's floor, or in the body (`segmentSolid`) of
 * an edge of a wall of the storey that is not `status demolish`, is not the probed edge itself and
 * does not run {@link alongside} it (a room's ring and a body each include their boundary). The
 * wall's own other edges count, so a wall bent round a corner reads as the same route drawn as two
 * walls does. Such a body crosses or meets the probed edge: a room drawn to a wall's inner face stops
 * at that face, so the line of a partition that meets another wall, at its end or across its middle,
 * runs through that wall's body between two rooms. A body alongside never covers: a shell behind a
 * lining (straight, or curved round the same centre), an outer leaf, a demolished wall under its
 * replacement or the outline under a wall drawn along it is the building's edge, not a room. Nor does the
 * floor of a room drawn over such a body, to the shell's centreline: where a line is covered by rooms alone
 * inside a body alongside, the line one probe's distance past that body's far face is asked instead (at
 * most {@link MAX_LINING_LAYERS} times), so a lining on a shell is exterior, one on a partition not. Each
 * line is cut wherever it crosses an edge of a ring or a body that covers it, and the middle of each
 * piece is tested (`pointInPolygon`), which decides the whole piece, as it crosses no boundary. So an
 * edge on the building's outline, or one that runs out past the rooms and the walls, leaves its wall
 * exterior, as does a wall with no edge of any length, and every wall of a storey with no room. A
 * wall marked `retaining` is never probed: the author said earth lies against it, so it keeps its
 * facts. Float geometry, like every other probe in the compiler: a piece of a line shorter than float
 * noise can be missed.
 *
 * Charged to the step meter before anything is allocated or walked, every count being of a set:
 * - once, {@link interiorProbeSteps} of `v`, the points of the rooms' rings and the bodies (four per
 *   room rectangle or straight edge, the polygon's points, `2·(arcSteps + 1)` per curved edge), for
 *   building the rings and their boxes (nothing at all when the storey has no room, or no unmarked
 *   wall with an edge of some length);
 * - once, ⌈(2·C + L + G² + (G + 1)²) / 14⌉ ({@link RING_READS_PER_STEP}) for the grid over the `C`
 *   covers' boxes: `G = ⌈√C⌉` cells a side, each cover listed in every cell its box meets (`L`
 *   listings in all), and a summed-area table of the cells' counts;
 * - for each probe line, before it reads a cell or a cover: ⌈min(W, C) / 14⌉, `W` the cells its box
 *   meets plus the listings in them, read off the table. A line reads the cheaper of the two: those
 *   cells, or every cover in turn (the linear fallback, when its box meets so many crowded cells that
 *   the walk would read more than `C`, as for long diagonal walls whose boxes each span the grid). Then
 *   ⌈c / 14⌉ for reading the edges of the `c` points of the covers whose boxes meet the line's (a box
 *   that misses it cannot meet it, and no point of the line can lie in it); once its `k` cuts are
 *   found, k·⌈log₂ k⌉ for sorting them and {@link interiorProbeSteps}`(c)` for each of its `k + 1`
 *   pieces.
 * A body alongside that reaches the line's distance off the edge is read as the others are (its points are
 * in `c`, its crossings in `k`), a curved one costs ⌈points / 14⌉ to measure, and a line past one is charged
 * as a probe line of its own. Beside a straight edge that line is asked only where no room's floor runs on
 * past every line the piece could move to ({@link liningReach}), which costs ⌈points / 14⌉ a room's ring:
 * a wall well inside a room is no shell and has no lining on one, so a row of them asks its own lines alone.
 * A wall's edges are read in order, the `+normal` face (`wallFaceProbes`' `plus`) then the other,
 * stopping at the first line that is not covered. The box tests are at most probe lines × covers (a
 * fourteenth of a step each); the rest is in the points near each line.
 */
export function interiorWalls<W extends ProbedWall>(walls: readonly W[], rooms: readonly RoomShape[]): Set<W> {
  const out = new Set<W>();
  // Nothing to probe (no room, or no unmarked wall with a length): nothing is read, nothing charged.
  const probes = (w: W): boolean => {
    let any = false;
    if (w.retaining === undefined)
      edgesOf(w, () => {
        any = true;
        return false;
      });
    return any;
  };
  if (rooms.length === 0 || !walls.some(probes)) return out;
  const bodies = walls.filter((w) => w.thickness > 0 && w.status !== "demolish");
  let v = 0;
  for (const r of rooms) v += r.poly ? r.poly.length : 4;
  for (const w of bodies)
    edgesOf(w, (_a, _b, arc) => {
      v += arc ? 2 * (arcSteps(arc) + 1) : 4;
    });
  chargeSteps(interiorProbeSteps(v));
  const covers: Cover[] = rooms.map((r) => {
    const ring = roomRing(r);
    return { ring, box: boxOf(ring) };
  });
  for (const wall of bodies)
    edgesOf(wall, (a, b, arc, edge) => {
      const ring = segmentSolid(arc ? { a, b, arc } : { a, b }, wall.thickness);
      covers.push({
        ring,
        box: boxOf(ring),
        wall,
        edge,
        ...(arc ? { arc } : { dir: { x: b.x - a.x, y: b.y - a.y } }),
      });
    });
  const C = covers.length;
  // A grid of ⌈√C⌉ × ⌈√C⌉ cells over the covers' boxes, each cover listed in every cell its box
  // meets, so a probe line reads only the covers in the cells its own box meets. A cell is found by
  // one monotone formula for every box, so a cover whose box meets the line's shares a cell with it.
  const G = Math.ceil(Math.sqrt(C));
  const all: [number, number, number, number] = [Infinity, -Infinity, Infinity, -Infinity];
  for (const { box } of covers) for (let i = 0; i < 4; i++) all[i] = (i % 2 ? Math.max : Math.min)(all[i]!, box[i]!);
  const cellOf = (v: number, lo: number, hi: number): number =>
    hi > lo ? Math.max(0, Math.min(G - 1, Math.floor(((v - lo) / (hi - lo)) * G))) : 0;
  const cells = (b: Box): Box => [
    cellOf(b[0], all[0], all[1]),
    cellOf(b[1], all[0], all[1]),
    cellOf(b[2], all[2], all[3]),
    cellOf(b[3], all[2], all[3]),
  ];
  const area = (k: Box): number => (k[1] - k[0] + 1) * (k[3] - k[2] + 1);
  let listed = 0;
  for (const c of covers) listed += area(cells(c.box));
  chargeSteps(Math.ceil((2 * C + listed + G * G + (G + 1) * (G + 1)) / RING_READS_PER_STEP));
  const grid: number[][] = Array.from({ length: G * G }, () => []);
  covers.forEach((c, i) => {
    const k = cells(c.box);
    for (let x = k[0]; x <= k[1]; x++) for (let y = k[2]; y <= k[3]; y++) grid[x * G + y]!.push(i);
  });
  // The summed-area table: `sum[x·(G+1) + y]` lists the covers in the cells left of column x and
  // above row y, so the listings in any block of cells are four reads.
  const sum = new Float64Array((G + 1) * (G + 1));
  for (let x = 0; x < G; x++)
    for (let y = 0; y < G; y++)
      sum[(x + 1) * (G + 1) + y + 1] =
        grid[x * G + y]!.length + sum[x * (G + 1) + y + 1]! + sum[(x + 1) * (G + 1) + y]! - sum[x * (G + 1) + y]!;
  const listedIn = (k: Box): number =>
    sum[(k[1] + 1) * (G + 1) + k[3] + 1]! -
    sum[k[0] * (G + 1) + k[3] + 1]! -
    sum[(k[1] + 1) * (G + 1) + k[2]]! +
    sum[k[0] * (G + 1) + k[2]]!;
  const seen = new Int32Array(C).fill(-1);
  let lines = 0;
  let thickest = 0;
  for (const w of bodies) thickest = Math.max(thickest, w.thickness);
  /** Is the probe line `k0` probe distances off `w`'s edge number `edge` (straight along `dir`, or on `arc`)
   *  covered from `from` to `to`, by covers that are not alongside it at the probe's distance `dist`?
   *  Where a room covers it inside a body alongside, the line past that body is asked instead. */
  const covered = (
    face: (k: number) => FaceLine,
    k0: number,
    w: W,
    edge: number,
    probed: { dir?: Point; arc?: Arc },
    dist: number,
    from = 0,
    to = 1,
    layers = MAX_LINING_LAYERS,
  ): boolean => {
    const line = face(k0);
    const [x0, x1, y0, y1] = line.box;
    const k = cells(line.box);
    const walk = area(k) + listedIn(k);
    chargeSteps(Math.ceil(Math.min(walk, C) / RING_READS_PER_STEP));
    const near: Cover[] = [];
    lines++;
    const take = (i: number): void => {
      const c = covers[i]!;
      if (c.box[0] <= x1 && x0 <= c.box[1] && c.box[2] <= y1 && y0 <= c.box[3] && (c.wall !== w || c.edge !== edge)) {
        if (!c.wall || !alongside(c, probed, dist)) near.push(c);
        else {
          if (c.arc) chargeSteps(Math.ceil(c.ring.length / RING_READS_PER_STEP));
          // Only a body the line can lie in is kept: a row of parallel walls is not read for each of them.
          let [low, far] = [Infinity, -Infinity];
          for (const p of c.ring) {
            const h = line.depth(p);
            low = Math.min(low, h);
            far = Math.max(far, h);
          }
          if (low - 1e-6 <= k0 && k0 <= far + 1e-6) near.push({ ...c, far });
        }
      }
    };
    if (walk <= C) {
      for (let x = k[0]; x <= k[1]; x++)
        for (let y = k[2]; y <= k[3]; y++)
          for (const i of grid[x * G + y]!) {
            if (seen[i] === lines) continue;
            seen[i] = lines;
            take(i);
          }
    } else for (let i = 0; i < C; i++) take(i);
    let c = 0;
    for (const r of near) c += r.ring.length;
    chargeSteps(Math.ceil(c / RING_READS_PER_STEP));
    const cuts: number[] = [];
    for (const r of near) line.cuts(r.ring, cuts);
    chargeSteps(sortSteps(cuts.length) + (cuts.length + 1) * interiorProbeSteps(c));
    cuts.sort((x, y) => x - y);
    // The run of pieces that lie in bodies alongside, and the distance of the line past them.
    let start = from;
    let past = 0;
    const clear = (): boolean => !past || covered(face, past, w, edge, probed, dist, start, from, layers - 1);
    for (const t of [...cuts, to]) {
      if (t < from || t > to) continue;
      const p = line.at((from + t) / 2);
      const on = near.filter((r) => pointInPolygon(p.x, p.y, r.ring));
      const by = on.filter((r) => !r.far);
      // Past a body a room covered, one alongside with no room over it (the other leaf of a double wall)
      // is crossed in the same way; on the wall's own line it is the building's edge, as it always was.
      if (by.length === 0 && (on.length === 0 || layers === MAX_LINING_LAYERS)) return false;
      const next = layers && !by.some((r) => r.wall) ? maxOf(on.map((r) => (r.far ? r.far + 1 : 0))) : 0;
      // Floor that runs on past every line the piece could move to covers them all: none is asked.
      if (next && by.some((r) => floorRunsOn(line, r.ring, from, t, k0, liningReach(thickest / dist)))) {
        from = t;
        continue;
      }
      if (next !== past) {
        if (!clear()) return false;
        start = from;
        past = next;
      }
      from = t;
    }
    return clear();
  };
  /** Is the strip beside the edge, from `from` to `to` along it and from `k0` to `k1` off it, all on the
   *  floor of `ring`, which holds the piece of the line at `k0`? When no edge of the ring enters it. */
  const floorRunsOn = (
    line: FaceLine,
    ring: readonly Point[],
    from: number,
    to: number,
    k0: number,
    k1: number,
  ): boolean => {
    const { along } = line;
    if (!along) return false;
    chargeSteps(Math.ceil(ring.length / RING_READS_PER_STEP));
    // A piece ends where a ring's edge crosses the line, so an edge on the strip's end stays out. One along
    // the line itself does not: the floor may lie on its other side.
    const eps = 1e-9;
    return ring.every((p, i) => {
      const q = ring[(i + 1) % ring.length]!;
      let [lo, hi] = [0, 1];
      for (const [u, v, min, max] of [
        [along(p), along(q), from + eps, to - eps],
        [line.depth(p), line.depth(q), k0 - eps, k1],
      ] as const) {
        if (u === v) {
          if (u <= min || u >= max) return true;
          continue;
        }
        const [s, e] = [(min - u) / (v - u), (max - u) / (v - u)];
        lo = Math.max(lo, Math.min(s, e));
        hi = Math.min(hi, Math.max(s, e));
      }
      return lo >= hi;
    });
  };
  for (const w of walls) {
    if (w.retaining !== undefined) continue;
    const dist = Math.max(w.thickness, 1);
    let probed = false;
    let inside = true;
    edgesOf(w, (a, b, arc, edge) => {
      probed = true;
      const mid = arc ? arcPointAt(arc, 0.5) : { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      const { plus, minus } = wallFaceProbes(arc ? { a, b, arc } : { a, b }, mid, dist);
      const e = arc ? { arc } : { dir: { x: b.x - a.x, y: b.y - a.y } };
      inside = [plus, minus].every((probe) => covered((k) => faceLine(a, b, arc, mid, probe, k), 1, w, edge, e, dist));
      return inside;
    });
    if (probed && inside) out.add(w);
  }
  return out;
}

/** One face's probe line: its point at `t ∈ [0, 1]` along the edge, a box holding all of it, and
 *  where it crosses a ring's edges. */
interface FaceLine {
  at(t: number): Point;
  box: Box;
  /** Push each `t` strictly inside `(0, 1)` where the line meets an edge of `ring`. */
  cuts(ring: readonly Point[], out: number[]): void;
  /** How far off the edge a point lies on this face, in probe distances. */
  depth(p: Point): number;
  /** Which `t` a point lies beside, on a straight edge only. */
  along?(p: Point): number;
}

/** The edge `a → b` (on `arc` when curved) offset onto the face whose probe at the edge's middle
 *  `mid` is `probe`: the parallel line through it, or the concentric arc through it, or the line `k` times
 *  as far off. */
function faceLine(a: Point, b: Point, arc: Arc | undefined, mid: Point, probe: Point, k: number): FaceLine {
  if (!arc) {
    const o = { x: probe.x - mid.x, y: probe.y - mid.y };
    const p = { x: a.x + o.x * k, y: a.y + o.y * k };
    const d = { x: b.x - a.x, y: b.y - a.y };
    const sq = o.x * o.x + o.y * o.y;
    return {
      depth: (q) => ((q.x - mid.x) * o.x + (q.y - mid.y) * o.y) / sq,
      along: (q) => ((q.x - a.x) * d.x + (q.y - a.y) * d.y) / (d.x * d.x + d.y * d.y),
      at: (t) => ({ x: p.x + d.x * t, y: p.y + d.y * t }),
      box: boxOf([p, { x: p.x + d.x, y: p.y + d.y }]),
      cuts(ring, out) {
        for (let i = 0; i < ring.length; i++) {
          const u = ring[i]!;
          const e = {
            x: ring[(i + 1) % ring.length]!.x - u.x,
            y: ring[(i + 1) % ring.length]!.y - u.y,
          };
          const den = d.x * e.y - d.y * e.x;
          if (den === 0) continue;
          const w = { x: u.x - p.x, y: u.y - p.y };
          const t = (w.x * e.y - w.y * e.x) / den;
          const s = (w.x * d.y - w.y * d.x) / den;
          if (s >= 0 && s <= 1 && t > 0 && t < 1) out.push(t);
        }
      },
    };
  }
  const radius = (q: Point): number => Math.hypot(q.x - arc.center.x, q.y - arc.center.y);
  const step = radius(probe) - arc.r;
  // Past the centre the line is the circle on its other side, so a radius is never negative.
  const R = Math.abs(radius(probe) + step * (k - 1));
  const off: Arc = { ...arc, r: R };
  const span = Math.abs(arc.sweep);
  return {
    depth: (q) => (radius(q) - arc.r) / step,
    at: (t) => {
      const th = arc.start + arc.sweep * t;
      return {
        x: arc.center.x + R * Math.cos(th),
        y: arc.center.y + R * Math.sin(th),
      };
    },
    // The whole circle's box: no point of the arc lies outside it.
    box: [arc.center.x - R, arc.center.x + R, arc.center.y - R, arc.center.y + R],
    cuts(ring, out) {
      for (let i = 0; i < ring.length; i++) {
        const u = ring[i]!;
        const e = {
          x: ring[(i + 1) % ring.length]!.x - u.x,
          y: ring[(i + 1) % ring.length]!.y - u.y,
        };
        for (const s of lineCircleParams(u, e, arc.center, R)) {
          if (s < 0 || s > 1) continue;
          const t = arcAngleOffset(off, { x: u.x + s * e.x, y: u.y + s * e.y }) / span;
          if (t > 0 && t < 1) out.push(t);
        }
      }
    },
  };
}

type Edge = readonly [TerrainPoint, TerrainPoint];

/** The faces, their boxes, a scratch list of the faces a query found, and the outline on demand. */
interface Mesh {
  tris: readonly TerrainTri[];
  /** `[minX, maxX, minY, maxY]` per face. */
  box: Float64Array;
  /** The faces the last query's box met, by index (the first `n` entries). */
  hit: Int32Array;
  outline: () => Edge[];
}

/** The mesh a call reads, its boxes charged before they are built: one step per face. */
function meshOf(tris: readonly TerrainTri[]): Mesh {
  chargeSteps(tris.length);
  const box = new Float64Array(4 * tris.length);
  tris.forEach((t, i) => {
    const [a, b, c] = t.pts;
    box[4 * i] = Math.min(a.x, b.x, c.x);
    box[4 * i + 1] = Math.max(a.x, b.x, c.x);
    box[4 * i + 2] = Math.min(a.y, b.y, c.y);
    box[4 * i + 3] = Math.max(a.y, b.y, c.y);
  });
  return { tris, box, hit: new Int32Array(tris.length), outline: lazyOutline(tris) };
}

function wallGround(mesh: Mesh, w: GroundWall): WallGround {
  const at: Ratio[] = [];
  let touches = false;
  let off = false;
  for (const p of w.points) {
    const z = heightAt(mesh, p);
    if (z === undefined) off = true;
    else {
      touches = true;
      at.push(z);
    }
  }
  if (off || at.length === 0) return { omitted: "outside-terrain", touches };
  const n = w.points.length;
  const edges = w.closed && n > 2 ? n : n - 1;
  let max = at.reduce((m, z) => (less(m, z) ? z : m));
  let min = at.reduce((m, z) => (less(z, m) ? z : m));
  let curved = false;
  for (let k = 0; k < edges; k++) {
    const p = w.points[k]!;
    const q = w.points[(k + 1) % n]!;
    const arc = w.arcs?.[k];
    if (arc) {
      curved = true;
      if (!arcOnTerrain(mesh, arc)) return { omitted: "outside-terrain", touches };
      continue;
    }
    const range = edgeRange(mesh, p, q);
    if (range === undefined) return { omitted: "outside-terrain", touches };
    if (less(max, range.max)) max = range.max;
    if (less(range.min, min)) min = range.min;
  }
  // A closed wall that writes its first point again at its end, once or more, reports that point
  // once (RM9.112: every trailing copy, not only the last).
  // A copy written right after the first point (a zero-length first edge) is listed once too.
  let kept = n;
  let from = 1;
  if (w.closed) {
    const first = w.points[0]!;
    const same = (k: number): boolean => w.points[k]!.x === first.x && w.points[k]!.y === first.y;
    while (kept > 1 && same(kept - 1)) kept--;
    while (from < kept && same(from)) from++;
  }
  const rounded = (kept < n || from > 1 ? [at[0]!, ...at.slice(from, kept)] : at).map(round3);
  if (curved) return { at: rounded, omitted: "arc", touches };
  return { at: rounded, max: round3(max), maxExact: max, minExact: min, touches };
}

/** A point as exact integers over a common power of two: `x = X / 2^K`. */
interface Scaled {
  X: bigint;
  Y: bigint;
}

/** The exponent that makes every given coordinate an integer. */
function commonExponent(...vs: number[]): bigint {
  let k = 0;
  for (const v of vs) k = Math.max(k, fractionBits(v));
  return BigInt(k);
}

const scaled = (p: Point, K: bigint): Scaled => {
  const x = dyadic(p.x);
  const y = dyadic(p.y);
  return { X: x.m << (K - BigInt(x.k)), Y: y.m << (K - BigInt(y.k)) };
};
const corner = (p: TerrainPoint, K: bigint): Scaled => ({ X: BigInt(p.x) << K, Y: BigInt(p.y) << K });

/** Twice the signed area of `u v x`, `x` homogeneous (`X / W`, `Y / W`), times `W`. */
const crossH = (u: Scaled, v: Scaled, X: bigint, Y: bigint, W: bigint): bigint =>
  (v.X - u.X) * (Y - u.Y * W) - (v.Y - u.Y) * (X - u.X * W);

/** The plane height of `t` at the homogeneous point, or `undefined` when the point is outside the
 *  closed triangle. The weights are design § 6's `s_a, s_b, s_c`: twice the areas opposite each corner. */
function heightIn(t: TerrainTri, K: bigint, X: bigint, Y: bigint, W: bigint): Ratio | undefined {
  const [a, b, c] = t.pts;
  const A = corner(a, K);
  const B = corner(b, K);
  const C = corner(c, K);
  const sa = crossH(B, C, X, Y, W);
  const sb = crossH(C, A, X, Y, W);
  const sc = crossH(A, B, X, Y, W);
  if (!((sa >= 0n && sb >= 0n && sc >= 0n) || (sa <= 0n && sb <= 0n && sc <= 0n))) return undefined;
  const d = sa + sb + sc;
  const n = sa * BigInt(a.z) + sb * BigInt(b.z) + sc * BigInt(c.z);
  return d < 0n ? { n: -n, d: -d } : { n, d };
}

/** Is the whole-mm point `p` in the closed triangle `t`? Exact in doubles (ADR 0020). */
function holds(t: TerrainTri, p: Point): boolean {
  const [a, b, c] = t.pts;
  const sa = cross3(b, c, p);
  const sb = cross3(c, a, p);
  const sc = cross3(a, b, p);
  return (sa >= 0 && sb >= 0 && sc >= 0) || (sa <= 0 && sb <= 0 && sc <= 0);
}

/** The steps for one exact test, or one sort comparison, on coordinates scaled by `2^K`: the BigInt
 *  operands grow by `K` bits, so a test costs {@link GROUND_TEST_STEPS} once more per 64 of them. */
const testSteps = (K: bigint): number => GROUND_TEST_STEPS * (1 + Math.ceil(Number(K) / 64));

/** Find the faces whose boxes meet `[x0,x1] × [y0,y1]` into `mesh.hit`, and return how many, charged:
 *  a step per 14 boxes, before they are read, then {@link testSteps} per face found. */
function candidates(mesh: Mesh, K: bigint, x0: number, x1: number, y0: number, y1: number): number {
  const T = mesh.tris.length;
  chargeSteps(Math.ceil(T / RING_READS_PER_STEP));
  const box = mesh.box;
  let n = 0;
  for (let i = 0; i < T; i++)
    if (box[4 * i]! <= x1 && x0 <= box[4 * i + 1]! && box[4 * i + 2]! <= y1 && y0 <= box[4 * i + 3]!) mesh.hit[n++] = i;
  chargeSteps(n * testSteps(K));
  return n;
}

/** The ground height at `p`, exactly, or `undefined` off the terrain. */
function heightAt(mesh: Mesh, p: Point): Ratio | undefined {
  const K = commonExponent(p.x, p.y);
  const n = candidates(mesh, K, p.x, p.x, p.y, p.y);
  const s = scaled(p, K);
  for (let i = 0; i < n; i++) {
    const t = mesh.tris[mesh.hit[i]!]!;
    if (K === 0n && !holds(t, p)) continue;
    const z = heightIn(t, K, s.X, s.Y, 1n);
    if (z !== undefined) return z;
  }
  return undefined;
}

const less = (a: Ratio, b: Ratio): boolean => a.n * b.d < b.n * a.d;

/** The steps for sorting `k` runs: k·⌈log₂ k⌉ comparisons, a step each. */
function sortSteps(k: number): number {
  let log = 0;
  while (2 ** log < k) log++;
  return k * log;
}

/**
 * The highest and lowest ground along the straight edge `p → q`, or `undefined` when part of it lies off the
 * terrain. The edge is clipped to every face it meets: a face's closed half-planes cut the edge's
 * parameter `t ∈ [0, 1]` to one run `[lo, hi]` (exact rationals). The runs must cover `[0, 1]`; the
 * ground along the edge is linear within each run, so its extremes are among the runs' ends:
 * the edge's own ends and where it crosses the faces' edges.
 */
function edgeRange(mesh: Mesh, p: Point, q: Point): { min: Ratio; max: Ratio } | undefined {
  const K = commonExponent(p.x, p.y, q.x, q.y);
  const found = candidates(mesh, K, Math.min(p.x, q.x), Math.max(p.x, q.x), Math.min(p.y, q.y), Math.max(p.y, q.y));
  const P = scaled(p, K);
  const Q = scaled(q, K);
  // Whole-mm ends: each side's value is an exact double (ADR 0020), made a BigInt only where a run
  // ends on it.
  const sideOf = (u: TerrainPoint, v: TerrainPoint, x: Point, X: Scaled): bigint =>
    K === 0n ? BigInt(cross3(u, v, x)) : crossH(corner(u, K), corner(v, K), X.X, X.Y, 1n);
  const runs: { lo: Ratio; hi: Ratio; t: TerrainTri }[] = [];
  for (let i = 0; i < found; i++) {
    const t = mesh.tris[mesh.hit[i]!]!;
    const [a, b, c] = t.pts;
    const sign = cross3(a, b, c) > 0 ? 1n : -1n;
    let lo: Ratio = { n: 0n, d: 1n };
    let hi: Ratio = { n: 1n, d: 1n };
    let empty = false;
    for (const [u, v] of [
      [a, b],
      [b, c],
      [c, a],
    ] as const) {
      const fp = sign * sideOf(u, v, p, P);
      const fq = sign * sideOf(u, v, q, Q);
      if (fp < 0n && fq < 0n) {
        empty = true;
        break;
      }
      if (fp >= 0n && fq < 0n) {
        const r = { n: fp, d: fp - fq };
        if (less(r, hi)) hi = r;
      } else if (fp < 0n && fq >= 0n) {
        const r = { n: -fp, d: fq - fp };
        if (less(lo, r)) lo = r;
      }
    }
    if (!empty && !less(hi, lo)) runs.push({ lo, hi, t });
  }
  chargeSteps(sortSteps(runs.length) * (testSteps(K) / GROUND_TEST_STEPS));
  runs.sort((x, y) => (less(x.lo, y.lo) ? -1 : less(y.lo, x.lo) ? 1 : 0));
  let reach: Ratio = { n: 0n, d: 1n };
  let min: Ratio | undefined;
  let max: Ratio | undefined;
  for (const r of runs) {
    if (less(reach, r.lo)) return undefined;
    if (less(reach, r.hi)) reach = r.hi;
    for (const s of [r.lo, r.hi]) {
      const z = heightIn(r.t, K, P.X * s.d + s.n * (Q.X - P.X), P.Y * s.d + s.n * (Q.Y - P.Y), s.d);
      if (z === undefined) continue;
      if (max === undefined || less(max, z)) max = z;
      if (min === undefined || less(z, min)) min = z;
    }
  }
  return less(reach, { n: 1n, d: 1n }) || !min || !max ? undefined : { min, max };
}

/** The terrain's outline, found on first use: the face edges that belong to one face only. One step
 *  per face edge, charged before the map is built. */
function lazyOutline(tris: readonly TerrainTri[]): () => Edge[] {
  let edges: Edge[] | undefined;
  return () => {
    if (edges) return edges;
    chargeSteps(3 * tris.length);
    const side = 2 * MODEL_RANGE_MM + 1;
    const key = (p: TerrainPoint): number => (p.x + MODEL_RANGE_MM) * side + (p.y + MODEL_RANGE_MM);
    const seen = new Map<string, { e: Edge; n: number }>();
    for (const t of tris) {
      for (let k = 0; k < 3; k++) {
        const u = t.pts[k]!;
        const v = t.pts[(k + 1) % 3]!;
        const [i, j] = [key(u), key(v)];
        const id = i < j ? `${i},${j}` : `${j},${i}`;
        const s = seen.get(id);
        if (s) s.n++;
        else seen.set(id, { e: [u, v], n: 1 });
      }
    }
    edges = [...seen.values()].filter((s) => s.n === 1).map((s) => s.e);
    return edges;
  };
}

/** How far inside an arc's ends a meeting with the outline must be to count (radians). */
const ARC_END_EPS = 1e-9;

/**
 * Does the curved edge stay on the terrain? Its ends are already on it. It does when its middle is on
 * it and it meets the terrain's outline nowhere between its ends: then the open arc is one piece of
 * the plane less the outline, and its middle says which. The arc's centre and radius are the doubles
 * the resolver solved, so this one test is float arc geometry, as every other arc test in the
 * compiler is, and is not exact: a meeting within {@link ARC_END_EPS} of an end is not counted, and
 * where the outline only grazes the arc (a tangent, or nearly one) the float root-finding decides
 * whether they meet, so such an arc may be reported either way.
 */
function arcOnTerrain(mesh: Mesh, arc: Arc): boolean {
  if (heightAt(mesh, arcPointAt(arc, 0.5)) === undefined) return false;
  const edges = mesh.outline();
  chargeSteps(edges.length);
  const sweep = Math.abs(arc.sweep);
  for (const [u, v] of edges) {
    const d = { x: v.x - u.x, y: v.y - u.y };
    for (const s of lineCircleParams(u, d, arc.center, arc.r)) {
      if (s < 0 || s > 1) continue;
      const off = arcAngleOffset(arc, { x: u.x + s * d.x, y: u.y + s * d.y });
      if (off > ARC_END_EPS && off < sweep - ARC_END_EPS) return false;
    }
  }
  return true;
}

/**
 * `W_TERRAIN_MISSES_PLAN` (design § 4): the plan has walls and the terrain was read for every
 * storey, but no point of any wall lies on it, which is most often a survey still in metres or one
 * whose y was not turned to point down the page. Nothing when a storey did not read its walls (a
 * terrain the checks refused) or the plan has no wall. Charged as a report is, before it is built.
 */
export function terrainMissesPlan(
  span: Diagnostic["span"],
  storeys: ReadonlyArray<ReadonlyMap<unknown, WallGround> | undefined>,
): Diagnostic | undefined {
  let walls = 0;
  for (const g of storeys) {
    if (g === undefined) return undefined;
    for (const w of g.values()) {
      if (w.touches) return undefined;
      walls++;
    }
  }
  if (walls === 0) return undefined;
  chargeSteps(DIAGNOSTIC_STEPS);
  return {
    severity: "warning",
    code: "W_TERRAIN_MISSES_PLAN",
    message:
      "No point of any wall lies on this `terrain`: are its coordinates still in metres, or is y not turned to point down the page?",
    span,
  };
}

/** Resolve one storey's survey under the caller's step meter. Only the lowest storey
 * checks the triangles. Each storey reads its own walls and the feet of its steps. */
export function readTerrain(
  terrain: SiteTerrain,
  extras: { level?: LevelStamp; terrain?: boolean; terrainSound?: boolean; probe?: boolean },
  walls: readonly RWall[],
  elements: readonly ResolvedElement[],
  diagnostics: Diagnostic[],
) {
  // 5c. The terrain (BW15.2): checked once per plan, under the step meter (`checkTerrain` charges
  //     before it allocates, each report included), its reports in source order. It draws nothing
  //     and sets nothing. The step site is put back after it, as around the overlap check above,
  //     so a later crossing is reported where it was without the block.
  let terrainSound = extras.terrainSound === true;
  if (extras.level === undefined || extras.terrain) {
    const siteBeforeTerrain = currentStepSite();
    stepSite(terrain.span);
    const found: Diagnostic[] = [];
    checkTerrain(terrain, (d) => found.push(d));
    for (const d of found.sort((a, b) => a.span!.start - b.span!.start)) diagnostics.push(d);
    stepSite(siteBeforeTerrain?.span, siteBeforeTerrain?.file, siteBeforeTerrain?.frame);
    terrainSound = found.length === 0;
  }
  // 5d. The walls' ground (BW15.3, design § 3.3): each wall's height of ground at its points, the
  //     highest along it, read off a terrain the checks passed (one with a refused point is not whole,
  //     and is read by nothing), on the drawn pass only, charged as `wallGrounds` documents. Every
  //     wall as drawn, a demolished one included, as `describe().heights.walls[]` lists them. Nothing
  //     is drawn and nothing else reads them. A single storey reports a terrain no wall stands on
  //     here; a building does once every storey has resolved (`resolveLevelsImpl`).
  let grounds: Map<RWall, WallGround> | undefined;
  let stepsGrounds: Map<ROutdoor, WallGround> | undefined;
  if (!terrain.refused && !extras.probe && terrainSound) {
    const siteBeforeGround = currentStepSite();
    stepSite(terrain.span);
    grounds = wallGrounds(terrain, walls);
    // RM9.125: a wall with a room on both faces stands inside the building, where the terrain (the
    // ground outside) holds no earth against it: its row keeps only that reason. Every wall is read
    // first, so `W_TERRAIN_MISSES_PLAN` still asks whether ANY wall point lies on the terrain.
    const rooms = elements.filter((e): e is RRoom => e.kind === "room");
    for (const w of interiorWalls(walls, rooms))
      grounds.set(w, { omitted: "interior", touches: grounds.get(w)!.touches });
    // The foot of a surface's `steps`, read as a wall along it would be, at the same charge.
    const feet = elements.flatMap((o) => {
      const points = o.kind === "outdoor" ? stepsFoot(o as ROutdoor) : undefined;
      return points ? [{ o: o as ROutdoor, points, closed: false }] : [];
    });
    if (feet.length > 0) stepsGrounds = new Map([...wallGrounds(terrain, feet)].map(([f, g]) => [f.o, g]));
    stepSite(siteBeforeGround?.span, siteBeforeGround?.file, siteBeforeGround?.frame);
  }
  return { grounds, stepsGrounds };
}
