/**
 * Arc discretisation to a chord tolerance (archlang-3d plan §4.1, `--curve-tol`). The core keeps
 * every arc exact (`Edge` `{ t: "arc", arc }`) and tessellates at a fixed 7.5° step for the drawing;
 * a raised wall is seen up close, so the 3D package tessellates the same exact arcs to a sagitta of
 * at most `tolMm` (default 2 mm): each arc gets n = ceil(|sweep| / Δθ) chords, Δθ = 2·acos(1 − ε/r),
 * n clamped to [4, 720]. An arc's ends are its exact authored ends, so two loops that share an arc
 * share every vertex. A floor's curves are cut at absolute angles instead (`floorCircleRing`,
 * `floorRingOfEdges`), so two floors along one curve share every vertex. Pure and deterministic.
 */
import type { Arc, EdgeLoop, RWall } from "@chanmeng666/archlang";
import type { Point, Ring } from "./walls/ownership.js";

export const DEFAULT_CURVE_TOL_MM = 2;
const MIN_CHORDS = 4;
const MAX_CHORDS = 720;

/** How many chords an arc of radius `r` and signed sweep `sweep` (rad) takes at tolerance `tol`. */
export function chordCount(r: number, sweep: number, tol: number): number {
  const step = tol >= r ? Math.PI / 2 : 2 * Math.acos(1 - tol / r);
  return Math.min(MAX_CHORDS, Math.max(MIN_CHORDS, Math.ceil(Math.abs(sweep) / step)));
}

/** The arc's points from its start up to, not including, its end. */
function arcPoints(arc: Arc, tol: number, sample?: (p: Point) => void): Point[] {
  const n = chordCount(arc.r, arc.sweep, tol);
  const out: Point[] = [arc.a];
  for (let i = 1; i < n; i++) {
    const t = arc.start + (arc.sweep * i) / n;
    const p = { x: arc.center.x + arc.r * Math.cos(t), y: arc.center.y + arc.r * Math.sin(t) };
    sample?.(p);
    out.push(p);
  }
  return out;
}

/** A wall's centreline: its points, each arc to the chord tolerance, returning to the start only for a closed ring of three or more points. */
export function tessellateLine(wall: Pick<RWall, "points" | "arcs" | "closed">, tol: number): Point[] {
  const ends = wall.closed && wall.points.length > 2 ? [...wall.points, ...wall.points.slice(0, 1)] : wall.points;
  return ends.flatMap((p, k) => {
    const arc = k + 1 < ends.length ? wall.arcs?.[k] : undefined;
    return arc ? arcPoints(arc, tol) : [p];
  });
}

/** Closed loops → rings, lines as they are, arcs to the chord tolerance. */
export function tessellateLoops(
  loops: readonly EdgeLoop[],
  tol: number = DEFAULT_CURVE_TOL_MM,
  sample?: (p: Point) => void,
): Ring[] {
  return loops.map((loop) => loop.flatMap((e) => (e.t === "line" ? [e.a] : arcPoints(e.arc, tol, sample))));
}

/*
 * A FLOOR's curves (card SR8.1, finding SR7.27). Two rooms that share a curve must share its
 * vertices, or their floors overlap along it: a round room cut into 106 chords from angle 0 and an
 * arc-edged room beside it cut into 27 chords per quarter (108 a turn) overlapped by 4,250 mm² at
 * R4500 and warned `W3D_FLOOR_OVERLAP`. So a floor's curve is cut at ABSOLUTE angles, the core's
 * own rule for a room ring (`ringArcPoints`, `src/geometry/room-ring.ts`) at a finer step: the
 * points `k · 2π / n` about the arc's centre (read on the core's 2^-20 mm lattice), `n` the least
 * multiple of the core's 48 whose chord meets the tolerance on that radius, so every point the
 * core's ring stands at is one here too. A round room takes all `n`; an arc takes its exact start,
 * then the points strictly inside its sweep, in its direction. At the four quarter points the
 * cosine and sine are exact (`0`, `±1`), so a snapped end there (a semicircle's or a quarter's) is
 * the round room's vertex bit for bit. Walls keep {@link tessellateLoops}.
 */

/** The core's canonical division of a turn (`ARC_STEP_DEG` 7.5°): a floor's division is a multiple of it. */
const CORE_DIVISIONS = 48;
/** The lattice an arc's centre is read on for its points (the core's `RING_ARC_CENTRE_QUANTUM`). */
const CENTRE_QUANTUM = 2 ** -20;
/** How close (radians) a canonical angle may come to an arc's end before the end stands for it. */
const ANGLE_EPS = 1e-9;
const QUARTER_COS_SIN: readonly (readonly [number, number])[] = [
  [1, 0],
  [0, 1],
  [-1, 0],
  [0, -1],
];

/** How many parts a floor's curves of radius `r` cut a full turn into: a multiple of 48 meeting `tol`, at most 720. */
export function floorDivisions(r: number, tol: number = DEFAULT_CURVE_TOL_MM): number {
  return CORE_DIVISIONS * Math.ceil(chordCount(r, 2 * Math.PI, tol) / CORE_DIVISIONS);
}

const lattice = (v: number): number => Math.round(v / CENTRE_QUANTUM) * CENTRE_QUANTUM;

/** The canonical point `k` of `n` about (`cx`, `cy`): exact at the quarter points. */
function canonicalPoint(cx: number, cy: number, r: number, k: number, n: number): Point {
  const m = ((k % n) + n) % n;
  const quarter = n / 4;
  if (m % quarter === 0) {
    const [c, s] = QUARTER_COS_SIN[m / quarter] as readonly [number, number];
    return { x: cx + r * c, y: cy + r * s };
  }
  const th = 2 * Math.PI * (m / n);
  return { x: cx + r * Math.cos(th), y: cy + r * Math.sin(th) };
}

/** A floor's arc: its exact start, then the canonical points strictly inside its sweep, in its direction. */
function floorArcPoints(arc: Arc, tol: number): Point[] {
  const n = floorDivisions(arc.r, tol);
  const step = (2 * Math.PI) / n;
  const u0 = arc.start / step;
  const span = Math.abs(arc.sweep) / step;
  const e = ANGLE_EPS / step;
  const out: Point[] = [arc.a];
  if (!Number.isFinite(u0) || !Number.isFinite(span)) return out;
  const cx = lattice(arc.center.x);
  const cy = lattice(arc.center.y);
  if (arc.sweep >= 0) {
    const hi = Math.ceil(u0 + span - e) - 1;
    for (let k = Math.floor(u0 + e) + 1; k <= hi; k++) out.push(canonicalPoint(cx, cy, arc.r, k, n));
  } else {
    const lo = Math.floor(u0 - span + e) + 1;
    for (let k = Math.ceil(u0 - e) - 1; k >= lo; k--) out.push(canonicalPoint(cx, cy, arc.r, k, n));
  }
  return out;
}

/** A floor's outline: lines as they are, each arc at the canonical angles ({@link floorArcPoints}). */
export function floorRingOfEdges(edges: EdgeLoop, tol: number = DEFAULT_CURVE_TOL_MM): Ring {
  return edges.flatMap((e) => (e.t === "line" ? [e.a] : floorArcPoints(e.arc, tol)));
}

/** A round room's floor: all {@link floorDivisions} canonical points from angle 0, clockwise on the sheet. */
export function floorCircleRing(c: Point, r: number, tol: number = DEFAULT_CURVE_TOL_MM): Ring {
  const n = floorDivisions(r, tol);
  const cx = lattice(c.x);
  const cy = lattice(c.y);
  return Array.from({ length: n }, (_, k) => canonicalPoint(cx, cy, r, k, n));
}
