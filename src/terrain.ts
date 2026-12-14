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
 * {@link KEEP} are built, the first in the order the compile shows them (span start, then as found),
 * and the first `KEEP` different ones, which a plan of several storeys shows once each
 * (`oncePerPlan`, `src/ir.ts`): at most `2 × KEEP` objects for any number of pairs, and what any
 * compile shows is what reporting every pair showed. The charge stays per report found, so
 * `E_STEP_LIMIT` never depends on the cap.
 *
 * Order: for a valid terrain the order the lines and corners are written in changes nothing, the
 * charge included (every count above is of a set of triangles or pairs). With defects, what is
 * found does not depend on it either: the degenerate triangles, the positions written with two
 * heights, and every overlapping pair (each reported once, on the later-written line, naming the
 * earlier). What can move is which point a height conflict is spanned on and how many of them are
 * reported (each point whose `z` differs from the first-written one there), and with them the
 * `DIAGNOSTIC_STEPS` charged.
 */

import type { Point, SiteTerrain, TerrainPoint, TerrainTri } from "./ast.js";
import { type Diagnostic, MAX_DIAGNOSTICS } from "./diagnostics.js";
import { chargeSteps, DIAGNOSTIC_STEPS } from "./expr.js";
import { type Arc, arcAngleOffset, arcPointAt } from "./geometry/arc.js";
import { lineCircleParams } from "./geometry/intersect.js";
import { cross3, RING_READS_PER_STEP } from "./geometry/polygon.js";
import { MODEL_RANGE_MM } from "./num-format.js";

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
  const first = new Map<number, { z: number; line: number }>();
  for (const i of live) {
    for (let k = 0; k < 3; k++) {
      const p = tris[i]!.pts[k]!;
      const key = (p.x + MODEL_RANGE_MM) * side + (p.y + MODEL_RANGE_MM);
      const seen = first.get(key);
      if (seen === undefined) first.set(key, { z: p.z, line: tris[i]!.line });
      else if (seen.z !== p.z) found.add(p.span.start, CONFLICT, i, k, seen.z, seen.line);
    }
  }

  // The sweep: by left edge, each triangle against those whose right edge still reaches it.
  const box = new Float64Array(4 * n);
  for (const i of live) {
    const xs = tris[i]!.pts.map((p) => p.x);
    const ys = tris[i]!.pts.map((p) => p.y);
    box.set([Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)], 4 * i);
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

/** The most reports {@link checkTerrain} builds of each selection: as many as a compile shows, and
 *  one more, so the compile still sees the cap passed (`capDiagnostics`, `src/diagnostics.ts`). */
const KEEP = MAX_DIAGNOSTICS + 1;
/** A report held but not built, as {@link ROW} numbers: its span's start, the order it was found in,
 *  its kind, four numbers that say which, and a key equal for reports that read the same. */
const ROW = 8;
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

/** The {@link KEEP} first rows offered, in a compile's order: a max-heap. With `held`, a row whose
 *  key one held already has is not taken, so it keeps the first `KEEP` different reports. */
class Least {
  readonly rows = new Float64Array(KEEP * ROW);
  size = 0;
  constructor(private readonly held?: Set<number>) {}

  offer(r: Float64Array): void {
    const R = this.rows;
    if (this.held?.has(r[7]!)) return;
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
      this.held?.delete(R[7]!);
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
    this.held?.add(r[7]!);
  }
}

/** The check's reports: each charged when found, held as numbers in two {@link Least} selections,
 *  and built only at the end (see the module header). */
class Reports {
  private all: Least | undefined;
  private distinct: Least | undefined;
  /** Each `tri`'s first index on its line: two pairs read the same when their later `tri` and the
   *  other's line and kind agree. */
  private head: Int32Array | undefined;
  private found = 0;
  private readonly row = new Float64Array(ROW);
  constructor(private readonly tris: readonly TerrainTri[]) {}

  /** A report found: charged as every evaluator report is, before anything is held. */
  add(start: number, kind: number, a: number, b = 0, c = 0, d = 0): void {
    chargeSteps(DIAGNOSTIC_STEPS);
    const n = this.tris.length;
    if (this.head === undefined) {
      this.all = new Least();
      this.distinct = new Least(new Set());
      this.head = new Int32Array(n);
      for (let i = 1; i < n; i++) this.head[i] = this.tris[i]!.line === this.tris[i - 1]!.line ? this.head[i - 1]! : i;
    }
    const r = this.row;
    const seq = this.found++;
    r[0] = start;
    r[1] = seq;
    r[2] = kind;
    r[3] = a;
    r[4] = b;
    r[5] = c;
    r[6] = d;
    // An overlap's key: its later `tri`, the other's line, its kind, below 2n² < 2⁵³ (a source holds
    // fewer than 2²⁶ `tri`). Any other report reads unlike every other.
    r[7] = kind === OVERLAP ? (a * n + this.head[b]!) * 2 + c : -1 - seq;
    this.all!.offer(r);
    this.distinct!.offer(r);
  }

  /** Build the held reports, once each, in a compile's order. */
  emit(report: (d: Diagnostic) => void): void {
    const rows: Float64Array[] = [];
    for (const h of [this.all, this.distinct])
      for (let i = 0; h && i < h.size; i++) rows.push(h.rows.subarray(i * ROW, (i + 1) * ROW));
    rows.sort((x, y) => x[0]! - y[0]! || x[1]! - y[1]!);
    rows.forEach((r, i) => {
      if (i === 0 || r[1] !== rows[i - 1]![1]) report(this.build(r));
    });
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
    if (r[2] === CONFLICT)
      return {
        severity: "error",
        code: "E_TERRAIN_VERTEX_CONFLICT",
        message: `This point's (x,y) has z ${r[5]} on line ${r[6]}: one position, one ground height`,
        span: t.pts[r[4]!]!.span,
      };
    const line = this.tris[r[4]!]!.line;
    return {
      severity: "error",
      code: "E_TERRAIN_OVERLAP",
      message: r[5]
        ? `This \`tri\` and the one on line ${line} meet at a T-junction: a corner inside the other's edge`
        : `This \`tri\` overlaps the one on line ${line}: the ground would have two heights`,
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

/** Why a wall reports no `ground_max` (design § 3.3): part of its route lies off the terrain, or it
 *  has a curved edge (its `ground_at` is still reported). */
export type GroundOmitted = "outside-terrain" | "arc";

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

/** `max(0, ground_max − elevation)`, from the exact maximum and the elevation's exact binary value,
 *  rounded once (half to even, to 0.001 mm). */
export function embedmentOf(max: Ratio, elevation: number): number {
  const e = dyadic(elevation);
  const scale = 1n << BigInt(e.k);
  const n = max.n * scale - e.m * max.d;
  return n <= 0n ? 0 : round3({ n, d: max.d * scale });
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
    const top = edgeMax(mesh, p, q);
    if (top === undefined) return { omitted: "outside-terrain", touches };
    if (less(max, top)) max = top;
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
  return { at: rounded, max: round3(max), maxExact: max, touches };
}

/** A point as exact integers over a common power of two: `x = X / 2^K`. */
interface Scaled {
  X: bigint;
  Y: bigint;
}

/** One double's bits, read without allocating per call. */
const BITS = new DataView(new ArrayBuffer(8));
const ctz32 = (x: number): number => 31 - Math.clz32(x & -x);

/**
 * The fewest binary fraction digits of `v`: the least `k` with `v · 2^k` an integer. Read off the
 * bits (the exponent, less the significand's trailing zeros), so it costs the same for `0.5` as for
 * `2⁻¹⁰⁷⁴` and allocates nothing: the charge is sized from it before any BigInt is made.
 */
function fractionBits(v: number): number {
  if (Number.isInteger(v)) return 0;
  BITS.setFloat64(0, v);
  const hi = BITS.getUint32(0);
  const lo = BITS.getUint32(4);
  const biased = (hi >>> 20) & 0x7ff;
  // The 53-bit significand's top word (the hidden bit unless subnormal); not an integer, so not 0.
  const top = (hi & 0xfffff) | (biased === 0 ? 0 : 0x100000);
  const zeros = lo !== 0 ? ctz32(lo) : 32 + ctz32(top);
  return (biased === 0 ? 1074 : 1075 - biased) - zeros;
}

/** A double as `m / 2^k`, exactly (every finite double is one): `|m| < 2⁵³`, so scaling by powers
 *  of two is exact, in two factors where `2^k` alone would overflow. */
function dyadic(v: number): { m: bigint; k: number } {
  const k = fractionBits(v);
  const first = Math.min(k, 1000);
  return { m: BigInt(v * 2 ** first * 2 ** (k - first)), k };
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
 * The highest ground along the straight edge `p → q`, or `undefined` when part of it lies off the
 * terrain. The edge is clipped to every face it meets: a face's closed half-planes cut the edge's
 * parameter `t ∈ [0, 1]` to one run `[lo, hi]` (exact rationals). The runs must cover `[0, 1]`; the
 * ground along the edge is linear within each run, so its highest point is one of the runs' ends:
 * the edge's own ends and where it crosses the faces' edges.
 */
function edgeMax(mesh: Mesh, p: Point, q: Point): Ratio | undefined {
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
  let top: Ratio | undefined;
  for (const r of runs) {
    if (less(reach, r.lo)) return undefined;
    if (less(reach, r.hi)) reach = r.hi;
    for (const s of [r.lo, r.hi]) {
      const z = heightIn(r.t, K, P.X * s.d + s.n * (Q.X - P.X), P.Y * s.d + s.n * (Q.Y - P.Y), s.d);
      if (z !== undefined && (top === undefined || less(top, z))) top = z;
    }
  }
  return less(reach, { n: 1n, d: 1n }) ? undefined : top;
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

/** `n / d` to the nearest 0.001, ties to even, in BigInt, then the double nearest that. */
function round3(r: Ratio): number {
  const num = r.n * 1000n;
  let q = num / r.d;
  let rem = num % r.d;
  if (rem < 0n) {
    q -= 1n;
    rem += r.d;
  }
  const twice = 2n * rem;
  if (twice > r.d || (twice === r.d && (q & 1n) === 1n)) q += 1n;
  return Number(q) / 1000;
}

/**
 * The parse, import and resolve diagnostics of a compile or an analysis, less `W_TERRAIN_MISSES_PLAN`
 * when they hold any error (RM9.112): the resolver already withholds it on a resolve error, but cannot
 * see a parse or import error, which may have dropped the very wall that stands on the terrain. An
 * error `compile()` adds afterwards (a pen, the drawing budget) drops no wall and is not read. The list itself
 * when there is nothing to drop; otherwise a copy in the same order. Linear in the list, which the
 * stages that built it already bounded.
 */
export function withoutTerrainMissOnError(ds: Diagnostic[]): Diagnostic[] {
  if (!ds.some((d) => d.code === "W_TERRAIN_MISSES_PLAN") || !ds.some((d) => d.severity === "error")) return ds;
  return ds.filter((d) => d.code !== "W_TERRAIN_MISSES_PLAN");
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
