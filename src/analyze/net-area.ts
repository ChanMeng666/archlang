/**
 * **Net internal area** — the part of a room's floor that no wall stands on
 * (`describe().rooms[].net_area_m2`; the rule and why: `docs/adr/0027-net-internal-area.md`).
 *
 * A room is drawn on wall CENTRELINES, so its own area (`area_m2`, {@link
 * import("../analyze.js").roomAreaMm2}) runs to the middle of every wall round it. The net
 * area is that same shape LESS every part of it a wall's solid covers:
 *
 *     net = area(room) − area(room ∩ ⋃ wall bands)
 *
 * A wall's band is the solid the drawing draws for it before any opening is cut: its two
 * faces at ± half its thickness, a free end flush at its last point, a square cap at any other, mitred (or, past the stroke's
 * mitre limit, bevelled) joints and corners of two straight walls, and true concentric arcs on a curved run —
 * `wallBand()` in `src/geometry/band.ts`, the one band builder the wall joinery uses. A wall
 * on the room's edge therefore takes half of itself out of the room (the inset), a wall
 * that runs through or curves into the room takes all of what stands on the floor, and a
 * wall that stands clear takes nothing. Doors and windows do not cut the band: the
 * threshold inside a wall's thickness is not floor.
 *
 * ## How the area is computed — exactly, or not at all
 *
 * By Green's theorem on the boundary of `room ∩ ⋃ bands`. Every edge of the room and of
 * every band near it (straight lines and true arcs) is split at every crossing with every
 * other, closed form (`src/geometry/intersect.ts`). A piece lies on the boundary of the
 * covered region exactly when one side of it is in the room and in a band and the other is
 * not; each such piece contributes `½∮(x dy − y dx)` in closed form (a line by its
 * endpoints, an arc by its endpoints, centre and sweep). A piece shared by two edges (a
 * band face on the room's edge, two bands face to face) is counted once. No tessellation,
 * no sampling and no bounding box enters the figure.
 *
 * The answer is OMITTED (`undefined`) rather than approximated when it cannot be trusted
 * or cannot be afforded. The quadratic split is capped by {@link MAX_NET_CURVES}.
 * The walk prepays both inside tests per piece and, off the axis-aligned micron grid,
 * the neighbour pairs, lists, entries, visits and interval comparisons. Overlapping
 * lines share a single set of cuts in a separately prepaid split. The walk stops at
 * {@link MAX_NET_PROBE_WORK}, a refused caller charge ({@link NetAreaAdmit}) or an
 * exhausted comparison pool. An unrepresentable probe that could change the printed
 * net area, a boundary that fails to close or a non-finite integral or one outside
 * `[−ε, area + ε]` also invalidates the reading and its dependent totals.
 *
 * Pure, synchronous, deterministic. Arc pieces read their angles through `Math.atan2`
 * and `Math.cos`/`Math.sin`, which are not exactly rounded across engines, so a room
 * crossed by a curved band may differ in the last ulps between platforms (far below the
 * 0.01 m² the figure is printed to).
 */

import { distanceBetween } from "../algebra/coordinates.js";
import type { Point } from "../ast.js";
import { areaRoundoff } from "../num-format.js";
import { type Arc, arcAngleOffset, arcPointAt, distPointToArc } from "../geometry/arc.js";
import {
  type BandWall,
  type EdgeLoop,
  PointInterner,
  loopBBox,
  loopWinding,
  loopsContain,
  unionBBox,
  wallBand,
} from "../geometry/band.js";
import type { GridBox } from "../geometry/grid-index.js";
import { circleCircle, lineCircleParams, lineLineParams, meetLines, sub2 } from "../geometry/intersect.js";
import { cross3, distPointToSegment, polygonInsideTest } from "../geometry/polygon.js";
import { roomAreaMm2, roomCurveCount, roomEdges, roomExtent, roomRing } from "../geometry/room-ring.js";

/**
 * The most room-and-band edges one room's measurement may read. Past it the pair loop
 * (every edge against every edge) is not run and the room's net area is omitted; no
 * shipped plan comes within a tenth of it.
 */
export const MAX_NET_CURVES = 2000;

/** One wall's band, with its box, ready to be measured against many rooms. */
export interface NetAreaBand {
  loops: EdgeLoop[];
  box: GridBox;
}

/** The room facts the net area reads: the same shape fields `roomAreaMm2` reads. */
export interface NetAreaRoom {
  at: Point;
  size: { w: number; h: number };
  poly?: readonly Point[];
  circle?: { c: Point; r: number };
  /** An arc-edged ring's exact boundary (card ARC2). */
  edges?: EdgeLoop;
}

/** Position survives skipped empty bands. Keep wall ids, openings and heights out of the geometry memo. */
type IndexedBand = NetAreaBand & { wallIndex: number };

/** The bands of every wall of a storey, built once and shared by every room measured. */
export function netAreaBands(walls: readonly BandWall[]): IndexedBand[] {
  const intern = new PointInterner();
  const out: IndexedBand[] = [];
  for (const [wallIndex, w] of walls.entries()) {
    const loops = wallBand(w, intern);
    if (loops.length === 0) continue;
    out.push({ wallIndex, loops, box: unionBBox(loops.map(loopBBox)) });
  }
  return out;
}

/**
 * What measuring every room's net area costs, as a COUNT and without building a band: for
 * each room, its edges times the wall segments whose box (grown by half the wall's thickness,
 * and by the radius for an arc) meets the room's box. `compile()` charges it to the drawing
 * budget before a `schedule rooms` table is measured (`src/draw-budget.ts`); the pair loop
 * per room is in addition held under {@link MAX_NET_CURVES}.
 */
export function netAreaWorkUnits(
  rooms: readonly NetAreaRoom[],
  walls: readonly {
    thickness: number;
    points: readonly Point[];
    arcs?: ReadonlyArray<Arc | undefined>;
    closed: boolean;
  }[],
): number {
  const segBoxes: GridBox[] = [];
  for (const w of walls) {
    const h = w.thickness / 2;
    const n = w.points.length;
    const segs = w.closed && n > 2 ? n : n - 1;
    for (let k = 0; k < segs; k++) {
      const a = w.points[k]!;
      const b = w.points[(k + 1) % n]!;
      const arc = w.arcs?.[k];
      const g = arc ? arc.r + h : h;
      const c = arc ? arc.center : null;
      segBoxes.push(
        c
          ? { minX: c.x - g, minY: c.y - g, maxX: c.x + g, maxY: c.y + g }
          : {
              minX: Math.min(a.x, b.x) - g,
              minY: Math.min(a.y, b.y) - g,
              maxX: Math.max(a.x, b.x) + g,
              maxY: Math.max(a.y, b.y) + g,
            },
      );
    }
  }
  let units = 0;
  for (const r of rooms) {
    const box = roomExtent(r);
    const edges = roomCurveCount(r);
    let near = 0;
    for (const b of segBoxes) if (boxesMeet(b, box, 0)) near++;
    units += edges * near;
  }
  return units;
}

/** Work for the two membership probes and the additional edge checks, excluding the split. */
interface WalkCost {
  /** Two inside tests per piece ({@link netAreaProbeWork}). */
  work: number;
  /** A shared split if needed, edge visits and interval checks. Zero for a micron grid. */
  edgeWork: number;
}

/** The measurement behind {@link roomNetAreaMm2}, unclamped, for callers that must see it. */
export type NetAreaDetail =
  | ({ ok: true; gross: number; covered: number; curves: number } & WalkCost)
  | ({
      ok: false;
      gross: number;
      /** `plan-budget`: the caller's per-call total ({@link NetAreaAdmit}) refused a charge. */
      reason: "too-many-edges" | "too-much-work" | "inconsistent" | "plan-budget";
      curves: number;
    } & Partial<WalkCost>);

/**
 * The room's net internal area in mm² (see the module header), or `undefined` when it is
 * omitted. Never more than the room's own area and never negative when present.
 */
export function roomNetAreaMm2(
  r: NetAreaRoom,
  bands: readonly NetAreaBand[],
  admit?: NetAreaAdmit,
): number | undefined {
  const d = netAreaDetail(r, bands, admit);
  if (!d.ok) return undefined;
  // `covered` is checked to lie in [−ε, gross + ε] (see `netAreaDetail`); the clamp only
  // removes that ε of float noise so `net <= area` holds to the last bit.
  return Math.min(d.gross, Math.max(0, d.gross - d.covered));
}

/* ---------------------------------------------------------------------------
 * Curves: a straight edge or a true arc, each walked from parameter 0 to 1
 * ------------------------------------------------------------------------- */

export type Curve = { t: "line"; a: Point; b: Point; box: GridBox } | { t: "arc"; arc: Arc; box: GridBox };

const TAU = Math.PI * 2;

function curvePoint(c: Curve, t: number): Point {
  if (c.t === "arc") return arcPointAt(c.arc, t);
  if (t === 0) return c.a;
  if (t === 1) return c.b;
  return { x: c.a.x + (c.b.x - c.a.x) * t, y: c.a.y + (c.b.y - c.a.y) * t };
}

/** Unit direction of travel at parameter `t`. */
function curveTangent(c: Curve, t: number): Point {
  if (c.t === "line") {
    const dx = c.b.x - c.a.x;
    const dy = c.b.y - c.a.y;
    const l = Math.hypot(dx, dy);
    return { x: dx / l, y: dy / l };
  }
  const th = c.arc.start + c.arc.sweep * t;
  const s = Math.sign(c.arc.sweep);
  return { x: -Math.sin(th) * s, y: Math.cos(th) * s };
}

/**
 * `½∫(x dy − y dx)` along `c` from `p0` (parameter `t0`) to `p1` (`t1`), about the origin
 * `o`. Closed form: a line by its two ends, an arc by its ends, centre and swept angle. The
 * ends are the crossing POINTS themselves (exact on a rectilinear plan), never re-derived.
 */
function curveIntegral(c: Curve, t0: number, t1: number, p0: Point, p1: Point, o: Point): number {
  if (c.t === "line") return cross3(o, p0, p1) / 2;
  const { center, r, sweep } = c.arc;
  const cx = center.x - o.x;
  const cy = center.y - o.y;
  return (cx * (p1.y - p0.y) - cy * (p1.x - p0.x) + r * r * sweep * (t1 - t0)) / 2;
}

export function lineBox(a: Point, b: Point): GridBox {
  return { minX: Math.min(a.x, b.x), minY: Math.min(a.y, b.y), maxX: Math.max(a.x, b.x), maxY: Math.max(a.y, b.y) };
}

export const boxesMeet = (a: GridBox, b: GridBox, pad: number): boolean =>
  a.minX <= b.maxX + pad && b.minX <= a.maxX + pad && a.minY <= b.maxY + pad && b.minY <= a.maxY + pad;

export function curvesOfLoop(loop: EdgeLoop): Curve[] {
  return loop.map(
    (e): Curve => (e.t === "line" ? { t: "line", a: e.a, b: e.b, box: lineBox(e.a, e.b) } : arcCurve(e.arc)),
  );
}

export function arcCurve(arc: Arc): Curve {
  // The arc's own extremes bound it; its loop's box is a safe superset when it has one.
  const { center, r } = arc;
  return { t: "arc", arc, box: { minX: center.x - r, minY: center.y - r, maxX: center.x + r, maxY: center.y + r } };
}

/* ---------------------------------------------------------------------------
 * Splitting: the parameters at which each curve is crossed by another
 * ------------------------------------------------------------------------- */

/** Positional tolerance for "on the curve" (mm): far below a fmt2 hundredth, far above float noise. */
export const ON_MM = 1e-6;
/** Parameter tolerance at a curve's own ends. */
const T_EPS = 1e-12;

/** A crossing on one curve: its parameter and the point itself. */
export interface Split {
  t: number;
  p: Point;
}

// A validation walk can charge and inspect a cut without building a split list.
type SplitSink = Split[] | ((point: Point) => void);

function addT(list: SplitSink, t: number, p: Point, netLine?: Curve): void {
  if (!(t > 0 && t < 1)) return;
  // A tiny parameter on a long line may still span a distinct interval.
  // Retain it only then, so a rounded endpoint costs no extra piece.
  if ((t > T_EPS && t < 1 - T_EPS) || (netLine?.t === "line" && !closePoint(p, t < 0.5 ? netLine.a : netLine.b))) {
    if (typeof list === "function") list(p);
    else list.push({ t, p });
  }
}

/** The parameter of `p` on curve `c`, or null when `p` is not on it (within {@link ON_MM}). */
function paramOn(c: Curve, p: Point): number | null {
  if (c.t === "line") {
    const dx = c.b.x - c.a.x;
    const dy = c.b.y - c.a.y;
    const l2 = dx * dx + dy * dy;
    if (l2 === 0) return null;
    const s = ((p.x - c.a.x) * dx + (p.y - c.a.y) * dy) / l2;
    const l = Math.sqrt(l2);
    if (s < -ON_MM / l || s > 1 + ON_MM / l) return null;
    const perpDist = Math.abs((p.x - c.a.x) * dy - (p.y - c.a.y) * dx) / l;
    return perpDist <= ON_MM ? Math.min(1, Math.max(0, s)) : null;
  }
  const arc = c.arc;
  if (Math.abs(distanceBetween(p, arc.center) - arc.r) > ON_MM) return null;
  return arcParam(arc, p);
}

// For a cut on a shared circle only its position along the sweep matters.
// The centre and radius can each differ by the support tolerance.
function arcParam(arc: Arc, p: Point): number | null {
  const t = arcAngleOffset(arc, p) / Math.abs(arc.sweep);
  const slack = ON_MM / (arc.r * Math.abs(arc.sweep));
  if (t <= 1 + slack) return Math.min(1, t);
  if (t >= TAU / Math.abs(arc.sweep) - slack) return 0; // just before the start, wrapped
  return null;
}

/** Record every crossing of curves `i` and `j` on both curves. */
export function curveCrossings(
  ci: Curve,
  cj: Curve,
  ti: SplitSink,
  tj: SplitSink,
  coincidentMm = ON_MM,
  net = false,
): void {
  if (ci.t === "line" && cj.t === "line") {
    // Decide coincidence before solving an ill-conditioned intersection. A
    // nominally parallel pair on distinct supports shares no endpoints.
    if (net && sameSupport(ci, cj)) {
      overlapEnds(ci, cj, ti, tj, true);
      return;
    }
    const d = sub2(ci.b, ci.a);
    const e = sub2(cj.b, cj.a);
    const m = lineLineParams(ci.a, d, cj.a, e);
    if (m) {
      // A joined support can move the incident cap's intersection just
      // past the cap. Preserve the cut within the same spatial tolerance.
      const reaches = (t: number, v: Point) =>
        (t >= -T_EPS && t <= 1 + T_EPS) || (net && Math.max(-t, t - 1) * Math.hypot(v.x, v.y) <= SAME_MM);
      if (reaches(m.s, d) && reaches(m.u, e)) {
        // `meetLines` is exact for a vertical × horizontal pair, so a rectilinear plan's
        // crossings are the integers they are and its area sums exactly.
        // Interpolate from the local displacement for a skew cut far from zero.
        const axis = (d.x === 0 && e.y === 0) || (d.y === 0 && e.x === 0);
        const p = net && !axis ? curvePoint(ci, m.s) : (meetLines(ci.a, d, cj.a, e) ?? curvePoint(ci, m.s));
        addT(ti, m.s, p, net ? ci : undefined);
        addT(tj, m.u, p, net ? cj : undefined);
      }
      return;
    }
    // Parallel: collinear pieces split each other at their ends.
    if (!net) overlapEnds(ci, cj, ti, tj);
    return;
  }
  if (ci.t === "arc" && cj.t === "arc") {
    const a = ci.arc;
    const b = cj.arc;
    if (sameSupport(ci, cj, coincidentMm)) {
      overlapEnds(ci, cj, ti, tj);
      return;
    }
    // A displaced centre may put a nominal tangency on either side of
    // circleCircle's strict rejection, or split it into two noisy roots.
    const dx = b.center.x - a.center.x;
    const dy = b.center.y - a.center.y;
    const distance = Math.hypot(dx, dy);
    const external = Math.abs(distance - (a.r + b.r)) <= SAME_MM;
    const internal = Math.abs(distance - Math.abs(a.r - b.r)) <= SAME_MM;
    const scale = distance ? (internal && a.r < b.r ? -a.r : a.r) / distance : 0;
    const tangent = net && distance > 0 && (external || internal);
    const roots = tangent
      ? [{ x: a.center.x + scale * dx, y: a.center.y + scale * dy }]
      : circleCircle(a.center, a.r, b.center, b.r);
    for (const p of roots) {
      const s = paramOn(ci, p);
      const u = paramOn(cj, p);
      if (s !== null && u !== null) {
        addT(ti, s, p);
        addT(tj, u, p);
      } else if (tangent && typeof ti !== "function") {
        // An endpoint within ON_MM can close the area walk. It does not
        // prove a crossing to the room validator's point callback.
        overlapEnds(ci, cj, ti, tj);
      }
    }
    return;
  }
  const [ln, ar, tl, ta] = ci.t === "line" ? [ci, cj, ti, tj] : [cj, ci, tj, ti];
  if (ln.t !== "line" || ar.t !== "arc") return;
  const d = sub2(ln.b, ln.a);
  // Cancellation in the discriminant can turn a tangency into two roots.
  // Split at the perpendicular foot for a separation within arithmetic noise.
  const { center, r } = ar.arc;
  const tangent = net && Math.abs(Math.abs(cross3(ln.a, ln.b, center)) / Math.hypot(d.x, d.y) - r) <= SAME_MM;
  const roots = tangent
    ? [((center.x - ln.a.x) * d.x + (center.y - ln.a.y) * d.y) / (d.x * d.x + d.y * d.y)]
    : lineCircleParams(ln.a, d, center, r);
  for (const s of roots) {
    if (s < -T_EPS || s > 1 + T_EPS) continue;
    const p = { x: ln.a.x + d.x * s, y: ln.a.y + d.y * s };
    const u = paramOn(ar, p);
    if (u === null) {
      // An arc written to rounded points can end a few hundred-thousandths of a millimetre short
      // of the foot, and still end on the line: its band's edge stops there, so cut the line there.
      if (tangent) overlapEnds(ln, ar, tl, ta, true);
      continue;
    }
    addT(tl, s, p);
    addT(ta, u, p);
  }
}

/** Two curves on one line or one circle: each is split where the other ends. */
function overlapEnds(ci: Curve, cj: Curve, ti: SplitSink, tj: SplitSink, net = false): void {
  for (const p of ends(cj)) {
    const s = paramOn(ci, p);
    if (s !== null) addT(ti, s, p, net ? ci : undefined);
  }
  for (const p of ends(ci)) {
    const s = paramOn(cj, p);
    if (s !== null) addT(tj, s, p, net ? cj : undefined);
  }
}

const ends = (c: Curve): Point[] => (c.t === "line" ? [c.a, c.b] : [c.arc.a, c.arc.b]);

/* ---------------------------------------------------------------------------
 * The measurement
 * ------------------------------------------------------------------------- */

/** Maximum distance off the midpoint (mm). */
const PROBE_MM = 1e-4;

// For axis-aligned edges on a micron grid, crossings are on the same grid. A non-empty
// piece's midpoint is at least half a micron from every distinct edge, even at a T.
export function gridLine(c: Curve): boolean {
  const onGrid = (x: number) => Math.round(x * 1000) / 1000 === x;
  return (
    c.t === "line" &&
    (c.a.x === c.b.x || c.a.y === c.b.y) &&
    onGrid(c.a.x) &&
    onGrid(c.a.y) &&
    onGrid(c.b.x) &&
    onGrid(c.b.y)
  );
}

/** Allow arithmetic noise on a shared support, well below the split and drawing tolerances. */
export const SAME_MM = 1e-8;
const closePoint = (a: Point, b: Point, tolerance = SAME_MM) => distanceBetween(a, b) <= tolerance;

function sameSupport(a: Curve, b: Curve, arcMm = SAME_MM): boolean {
  if (a.t === "arc" || b.t === "arc")
    return (
      a.t === "arc" &&
      b.t === "arc" &&
      closePoint(a.arc.center, b.arc.center, arcMm) &&
      Math.abs(a.arc.r - b.arc.r) <= arcMm
    );
  // Project the shorter segment onto the longer line. Extending a short cap's
  // direction to a distant wall end amplifies a few ulps at a T junction.
  const la = distanceBetween(a.b, a.a);
  const lb = distanceBetween(b.b, b.a);
  const on = (x: typeof a, y: typeof b, length: number) =>
    Math.abs(cross3(x.a, x.b, y.a)) <= SAME_MM * length && Math.abs(cross3(x.a, x.b, y.b)) <= SAME_MM * length;
  return (la < lb || on(a, b, la)) && (lb < la || on(b, a, lb));
}

interface Interval {
  curve: Curve;
  p0: Point;
  p1: Point;
  mid: Point;
}

function sameInterval(a: Interval, b: Interval, tolerance: number): boolean {
  // Endpoints and midpoints are evaluated independently on the two
  // nearly coincident curves. Area measurements check both here.
  const matches = (p: Point, q: Point) => closePoint(p, q, 2 * tolerance);
  const midMm = tolerance === ON_MM ? 2 * ON_MM : SAME_MM;
  return (
    (a.curve.t === "line" || closePoint(a.mid, b.mid, midMm)) &&
    sameSupport(a.curve, b.curve, tolerance) &&
    ((matches(a.p0, b.p0) && matches(a.p1, b.p1)) || (matches(a.p0, b.p1) && matches(a.p1, b.p0)))
  );
}

// A probe moves at most PROBE_MM from a point in the first box. The extra
// PROBE_MM leaves room to halve a distance and for floating-point roundoff.
const probeNeighbours = (a: Curve, b: Curve): boolean => boxesMeet(a.box, b.box, 2 * PROBE_MM);

function probeLists(curves: readonly Curve[]): Curve[][] {
  const lists: Curve[][] = curves.map(() => []);
  for (let i = 0; i < curves.length; i++) {
    for (let j = i + 1; j < curves.length; j++) {
      const a = curves[i]!;
      const b = curves[j]!;
      if (!probeNeighbours(a, b)) continue;
      lists[i]!.push(b);
      lists[j]!.push(a);
    }
  }
  return lists;
}

const probe = (m: Point, n: Point, offset: number): Point => ({ x: m.x + n.x * offset, y: m.y + n.y * offset });

/** The disk out to the nearest other edge is clear on BOTH normals. A shared support
 * crosses the normal at the midpoint itself (and a circle again at its diameter). */
function probeDistance(m: Point, c: Curve, curves: readonly Curve[], arcMm: number): number {
  let step = c.t === "arc" ? Math.min(PROBE_MM, c.arc.r / 2) : PROBE_MM;
  for (const other of curves) {
    const b = other.box;
    if (m.x < b.minX - 2 * step || m.x > b.maxX + 2 * step || m.y < b.minY - 2 * step || m.y > b.maxY + 2 * step)
      continue;
    const d = other.t === "arc" ? distPointToArc(m, other.arc) : distPointToSegment(m, other.a, other.b);
    if (d < 2 * step && !sameSupport(c, other, arcMm)) step = d / 2;
  }
  return step;
}

/**
 * A room as a region the boundary integral can read: its own boundary curves (a true arc
 * for a circle, never its tessellation), its own inside test (open bounds), its box and its
 * gross area — the same reading {@link netAreaDetail} measures a room by. Shared with the
 * walled-face rules (`src/analyze/wall-faces.ts`), so a room's floor is one region there and
 * here.
 */
export interface RoomRegion {
  curves: Curve[];
  inside: (p: Point) => boolean;
  /** The most ring edges one {@link RoomRegion.inside} call reads (1 for a circle). */
  insideCost: number;
  box: GridBox;
  gross: number;
}

/** The {@link RoomRegion} of a room. */
export function roomRegion(r: NetAreaRoom): RoomRegion {
  // The boundary is the room's EXACT edges (a circle's true arc, never its tessellation; a
  // zero-length line dropped) and the gross its exact area, both read through the room-ring
  // seam (`src/geometry/room-ring.ts`).
  const curves = curvesOfLoop(roomEdges(r).filter((e) => e.t === "arc" || e.a.x !== e.b.x || e.a.y !== e.b.y));
  const gross = roomAreaMm2(r);
  if (r.circle) {
    const { c, r: rad } = r.circle;
    return {
      curves,
      inside: (p) => distanceBetween(p, c) < rad,
      insideCost: 1,
      box: roomExtent(r),
      gross,
    };
  }
  // An arc-edged ring (card ARC2): inside by the winding of its exact edges (each arc a true
  // curve, never its tessellation), boxed by their closed-form extent.
  if (r.edges) {
    const edges = r.edges;
    return {
      curves,
      inside: (p) => loopWinding(edges, p) !== 0,
      insideCost: edges.length,
      box: roomExtent(r),
      gross,
    };
  }
  const ring = roomRing(r);
  // The ring binned by y-band once, so each of the many probes reads only its band's edges;
  // exactly `pointInPolygon(p.x, p.y, ring, 0)` on every point (`polygonInsideTest`).
  const test = polygonInsideTest(ring, 0);
  return {
    curves,
    inside: (p) => test.inside(p.x, p.y),
    insideCost: test.maxEdgesPerQuery,
    box: roomExtent(r),
    gross,
  };
}

/** What {@link regionBoundary} reads off one piece of the boundary of `S`. */
export interface BoundaryPiece {
  /** Index into the `curves` the measurement was given. */
  curve: number;
  /** The piece's midpoint. */
  mid: Point;
  /** `+1` when `S` lies on the piece's left (the `+n` side), `-1` on its right. */
  side: 1 | -1;
  /** The piece's length (mm), closed form: a line by its two ends, an arc by `r · |sweep| · Δt`. */
  length: number;
  /** Where the piece starts and ends along its curve (parameters, `t0 < t1`). */
  t0: number;
  t1: number;
  /** The piece's two ends, the split points themselves (at `t0` and `t1`). */
  p0: Point;
  p1: Point;
  /**
   * What the piece adds to the measured area: `½∫(x dy − y dx)` about the measurement's origin,
   * walked with `S` on its `+n` side. Summed round a closed loop of pieces, the loop's signed area.
   */
  signed: number;
}

interface LineUnion {
  /** A later segment absorbs earlier overlapping ones. Null marks an absorbed segment. */
  replacements: (Curve | null)[];
  count: number;
}

/** Combine overlapping portions of one line before cutting it against
 * another. A transverse crossing computed separately on both copies can
 * drift by the support error divided by the sine of the crossing angle.
 * Adjacent edges still cut the union at the original ends. */
function joinedLine(a: Curve, b: Curve): Curve | undefined {
  if (a.t !== "line" || b.t !== "line" || !boxesMeet(a.box, b.box, SAME_MM) || !sameSupport(a, b)) return;
  const axis = Math.abs(a.a.x - a.b.x) > Math.abs(a.a.y - a.b.y) ? "x" : "y";
  const lo = (p: Point, q: Point) => (p[axis] < q[axis] ? p : q);
  const hi = (p: Point, q: Point) => (p[axis] > q[axis] ? p : q);
  const l = lo(a.a, a.b),
    r = hi(a.a, a.b),
    u = lo(b.a, b.b),
    v = hi(b.a, b.b);
  if (hi(l, u)[axis] >= lo(r, v)[axis]) return;
  const start = lo(l, u),
    end = hi(r, v);
  return { t: "line", a: start, b: end, box: lineBox(start, end) };
}

function splitArcEnds(arc: Arc, other: Arc, cuts: Split[]): void {
  for (const p of [other.a, other.b]) {
    const t = arcParam(arc, p);
    if (t !== null) addT(cuts, t, p);
  }
}

interface ArcCuts {
  displaced: boolean;
  rows: Split[][];
  count: number;
}

type SplitRows = readonly (readonly Split[])[] & { shared?: Map<number, ArcCuts> };

/** Compact the original rows once per shared circle, before projection.
 * Equal coordinates have the same parameter on every sweep. Keep distinct
 * points even at shallow crossings, and leave the paid split intact. */
export function compactArcCuts(splits: SplitRows): SplitRows {
  if (!splits.shared) return splits;
  const shared = new Map<number, ArcCuts>();
  const compact = new Map<ArcCuts, ArcCuts>();
  for (const [i, group] of splits.shared) {
    if (!group.displaced) continue;
    let copy = compact.get(group);
    if (!copy) {
      const seen = new Set<string>();
      const row: Split[] = [];
      for (const cuts of group.rows) {
        for (const cut of cuts) {
          const key = keyOf(cut.p);
          if (seen.has(key)) continue;
          seen.add(key);
          row.push(cut);
        }
      }
      copy = { displaced: true, rows: row.length ? [row] : [], count: row.length };
      compact.set(group, copy);
    }
    shared.set(i, copy);
  }
  return Object.assign([...splits], { shared });
}

/** Include every candidate before reserving the walk, even cuts outside this sweep. */
export function cutCount(splits: SplitRows, i: number): number {
  const group = splits.shared?.get(i);
  return group?.displaced ? group.count : splits[i]!.length;
}

function cutsOn(splits: SplitRows, i: number, c: Curve): Split[] {
  const group = splits.shared?.get(i);
  if (!group?.displaced || c.t !== "arc") return [...splits[i]!];
  const cuts: Split[] = [];
  // Only non-empty rows are stored. Each candidate has already been charged
  // as a piece, before projecting, allocating or sorting the shared cuts.
  for (const row of group.rows) {
    for (const { p } of row) {
      const t = arcParam(c.arc, p);
      if (t !== null) addT(cuts, t, p);
    }
  }
  return cuts;
}

/**
 * Split every curve at every crossing with every other (the first half of
 * {@link regionBoundary}), so a caller can count the pieces ({@link pieceCount}) and charge the
 * walk over them before it runs. Quadratic in `curves.length`; the caller caps that.
 */
export function splitCurves(
  curves: readonly Curve[],
  degrees?: Uint32Array,
  merge?: LineUnion,
  arcMm = ON_MM,
): Split[][] {
  const splits: Split[][] & SplitRows = curves.map(() => []);
  const tolerance = degrees ? SAME_MM : arcMm;
  for (let i = 0; i < curves.length; i++) {
    const member = splits.shared?.has(i);
    // Fold each overlapping run into its later index. That index will
    // still meet every remaining run, including a bridge between two.
    // Keep the original splits for the stamp and inside-test charge.
    let current: Curve | undefined = merge?.replacements[i] ?? curves[i]!;
    for (let j = i + 1; j < curves.length; j++) {
      if (merge && current) {
        const union = joinedLine(current, merge.replacements[j] ?? curves[j]!);
        if (union) {
          merge.replacements[j] = union;
          merge.replacements[i] = null;
          merge.count--;
          current = undefined;
        }
      }
      // Count possible neighbours during the prepaid pair test. Store no list until
      // both its entries and every later visit to them have been admitted.
      if (degrees) {
        if (!probeNeighbours(curves[i]!, curves[j]!)) continue;
        degrees[i]!++;
        degrees[j]!++;
      }
      const a = curves[i]!;
      const b = curves[j]!;
      if (!boxesMeet(a.box, b.box, ON_MM)) continue;
      // A third curve may touch just one copy of a shared edge. Keep
      // both solves, including genuine shallow crossings. Match only
      // against the first member to avoid chaining the tolerance.
      if (a.t === "arc" && b.t === "arc" && sameSupport(a, b, tolerance)) {
        splitArcEnds(a.arc, b.arc, splits[i]!);
        splitArcEnds(b.arc, a.arc, splits[j]!);
        if (!member && !splits.shared?.has(j)) {
          splits.shared ??= new Map();
          const shared = splits.shared;
          const group = shared.get(i) ?? { displaced: false, rows: [], count: 0 };
          group.displaced ||= !sameSupport(a, b, 0);
          shared.set(i, group);
          shared.set(j, group);
        }
        continue;
      }
      // Every boundary walk needs the same tangent cut, at the foot
      // on a line or on the line of centres for two arcs. Otherwise
      // rounding can leave the only contact at a piece's probe.
      const net = !!degrees || a.t === "arc" || b.t === "arc";
      curveCrossings(a, b, splits[i]!, splits[j]!, arcMm, net);
    }
    // This row has now met every other curve, including earlier rows.
    const group = splits.shared?.get(i);
    const row = splits[i]!;
    if (group?.displaced && row.length) {
      group.rows.push(row);
      group.count += row.length;
    }
  }
  return splits;
}

/** The pieces {@link regionBoundary} walks over `splits`, at most: each curve's crossings + 1. */
export function pieceCount(splits: readonly (readonly Split[])[]): number {
  let n = 0;
  for (let i = 0; i < splits.length; i++) n += cutCount(splits, i) + 1;
  return n;
}

/**
 * The area (mm², signed as measured, unclamped) of a region `S` whose boundary lies on
 * `curves`, by Green's theorem (see the module header): every curve is split at every
 * crossing with every other, closed form; a piece bounds `S` exactly when `inS` differs on
 * its two sides, and contributes `½∮(x dy − y dx)` about `origin`, once even when two curves
 * share it. Curves that do not bound `S` may be included; their pieces have `S` on both sides
 * or neither and contribute nothing. `onPiece`, when given, sees every counted piece.
 *
 * The caller bounds the pairwise split and the walk separately. Net area prepays
 * adaptive distances and interval comparisons. When clipping with arcs,
 * net perimeter keeps the original point keys for lines but checks
 * their supports before dropping a duplicate. Floor comparisons pay for
 * one interval check per piece and can request a full distance scan.
 */
export function regionBoundary(
  curves: readonly Curve[],
  inS: (p: Point) => boolean,
  origin: Point,
  onPiece?: (piece: BoundaryPiece) => void,
  splits: readonly (readonly Split[])[] = splitCurves(curves),
  measure?:
    | { pieces: number; neighbours: Curve[][] | undefined; gross: number; roomBox: GridBox }
    | { pieces: number; scan: boolean },
  perimeter?: { arcMm?: number; arcChecks: number; neighbours: readonly Curve[] | undefined },
): number {
  // The finer buckets separate even adjacent micron-grid intervals without changing
  // the interner used to build or draw the wall bands.
  const net = measure && "gross" in measure ? measure : undefined;
  const scan = measure && "scan" in measure && measure.scan;
  const adaptive = net?.neighbours;
  // Floor and perimeter must recognise the same circles as curveCrossings when
  // choosing the probe distance and when counting a shared interval.
  const arcMm = perimeter?.arcMm ?? (net ? SAME_MM : ON_MM);
  const arcChecks = perimeter?.arcChecks ?? 0;
  let comparisons = measure?.pieces ?? arcChecks;
  const seen = new PointInterner(measure ? 100 : 1);
  const counted = new Map<string, Interval[] | null>();
  let area = 0;
  let uncertainty = 0;
  let dx = 0;
  let dy = 0;
  for (const [i, c] of curves.entries()) {
    const ts: Split[] = [
      { t: 0, p: curvePoint(c, 0) },
      ...cutsOn(splits, i, c).sort((p, q) => p.t - q.t),
      { t: 1, p: curvePoint(c, 1) },
    ];
    for (let k = 0; k + 1 < ts.length; k++) {
      const { t: t0, p: p0 } = ts[k]!;
      const { t: t1, p: p1 } = ts[k + 1]!;
      // The same crossing can arrive from both incident edges a few ulps apart.
      if (!(t1 > t0)) continue;
      if ((scan || adaptive) && closePoint(p0, p1) && (c.t === "line" || Math.abs(c.arc.sweep * (t1 - t0)) < Math.PI))
        continue;
      const tm = (t0 + t1) / 2;
      const m = curvePoint(c, tm);
      const dir = curveTangent(c, tm);
      const n = { x: -dir.y, y: dir.x };
      const neighbours = scan ? curves : (adaptive?.[i] ?? perimeter?.neighbours);
      const step = neighbours ? probeDistance(m, c, neighbours, arcMm) : PROBE_MM;
      // Test representability here. A sub-nanometre offset can still separate
      // the sides of a strip close to the origin.
      let left = probe(m, n, step);
      let right = probe(m, n, -step);
      const retry = (left.x === m.x && left.y === m.y) || (right.x === m.x && right.y === m.y);
      if (retry) {
        if (net) {
          // Outside the room box neither side can contribute. Otherwise allow
          // either sign of the entire piece, and check the total error below.
          const b = net.roomBox;
          if (m.x >= b.minX && m.x <= b.maxX && m.y >= b.minY && m.y <= b.maxY)
            uncertainty += Math.abs(curveIntegral(c, t0, t1, p0, p1, origin));
          continue;
        }
        // A zero or sub-ulp step gives no evidence that the sides agree.
        // Retry at the fixed distance before either membership test.
        left = probe(m, n, PROBE_MM);
        right = probe(m, n, -PROBE_MM);
      }
      const plus = inS(left);
      const minus = inS(right);
      if (plus === minus) {
        // At tangency the fixed probes can both miss the unclaimed
        // floor. Dropping a complete circle would overstate its area.
        if (scan && retry) return Number.NaN;
        continue;
      }
      // Adaptive lines already have a single cut set per overlapping run.
      // Only arcs, exact grid intervals and other consumers need point keys.
      if (!adaptive || c.t === "arc") {
        const ids = [seen.get(p0), seen.get(p1)].map(keyOf).sort();
        const key = `${c.t}|${ids[0]}|${ids[1]}|${keyOf(seen.get(m))}`;
        const bucket = counted.get(key);
        if (bucket === null) continue;
        if (measure || neighbours || (arcChecks && c.t === "arc")) {
          const candidate = { curve: c, p0, p1, mid: m };
          if (bucket) {
            // The prepaid pool covers the whole walk. A crowded bucket may
            // spend the unused share of other pieces, never more than the pool.
            if (bucket.length > comparisons) return Number.NaN;
            comparisons -= bucket.length;
            // Tangency can split a shared line or arc at slightly different
            // positions. For lengths the drawing keys already matched both
            // ends and the midpoint. Only distinct supports need separate credit.
            if (
              bucket.some((piece) =>
                perimeter ? sameSupport(piece.curve, c, arcMm) : sameInterval(piece, candidate, arcMm),
              )
            )
              continue;
            bucket.push(candidate);
          } else counted.set(key, [candidate]);
        } else counted.set(key, null);
      }
      const side = plus ? 1 : -1;
      const signed = side * curveIntegral(c, t0, t1, p0, p1, origin);
      area += signed;
      if (adaptive) {
        dx += side * (p1.x - p0.x);
        dy += side * (p1.y - p0.y);
      }
      if (onPiece) {
        const length = c.t === "line" ? distanceBetween(p1, p0) : Math.abs(c.arc.r * c.arc.sweep * (t1 - t0));
        onPiece({ curve: i, mid: m, side, length, t0, t1, p0, p1, signed });
      }
    }
  }
  if (net && uncertainty) {
    // A hundredth of a square metre is 10,000 mm². Bound all unresolved
    // contributions together against the nearest half step.
    const value = net.gross - area;
    const tie = (Math.floor(value / 10_000) + 0.5) * 10_000;
    if (Math.abs(value - tie) <= uncertainty + areaRoundoff(tie)) return Number.NaN;
  }
  // A closed boundary has zero total displacement, even with holes or multiple
  // components. Reject a missed or duplicated segment even if the area looks plausible.
  return Math.hypot(dx, dy) <= ON_MM ? area : Number.NaN;
}

/**
 * Measure `room ∩ ⋃ bands` for one room. `covered` is the boundary integral, unclamped;
 * `ok: false` names why the figure is omitted.
 */
export function netAreaDetail(r: NetAreaRoom, bands: readonly NetAreaBand[], admit?: NetAreaAdmit): NetAreaDetail {
  // The room as a region: its own boundary curves and its own inside test.
  const { curves: roomCurves, inside: inRoom, insideCost, box: roomBox, gross } = roomRegion(r);
  if (!(gross > 0)) return { ok: true, gross: Math.max(0, gross), covered: 0, curves: 0, work: 0, edgeWork: 0 };

  const near = bands.filter((b) => boxesMeet(b.box, roomBox, 0));
  if (near.length === 0) return { ok: true, gross, covered: 0, curves: 0, work: 0, edgeWork: 0 };
  const inBands = (p: Point): boolean =>
    near.some(
      (b) =>
        p.x >= b.box.minX && p.x <= b.box.maxX && p.y >= b.box.minY && p.y <= b.box.maxY && loopsContain(b.loops, p),
    );
  // The cheap band test first: most probes off a room edge are on no band, and the room's own
  // test (a walk over its ring) is then never asked. Both are pure, so the order is invisible.
  const inS = (p: Point): boolean => inBands(p) && inRoom(p);

  let curves: Curve[] = [...roomCurves, ...near.flatMap((b) => b.loops.flatMap(curvesOfLoop))];
  if (curves.length > MAX_NET_CURVES) return { ok: false, gross, reason: "too-many-edges", curves: curves.length };

  // The split is held under MAX_NET_CURVES² pair tests; the walk over its pieces is charged
  // here, as a count, before it runs. With `admit` (a caller's per-call total, U.22) each count
  // is offered before the work it pays for, including a new split on joined lines.
  if (admit && !admit(netAreaPairWork(curves.length)))
    return { ok: false, gross, reason: "plan-budget", curves: curves.length };
  const original = curves.length;
  const grid = curves.every(gridLine);
  const merge: LineUnion | undefined = grid ? undefined : { replacements: [], count: original };
  let degrees = new Uint32Array(curves.length);
  let splits = splitCurves(curves, degrees, merge);
  let resplit = 0;
  let originalPieces = 0;
  if (merge && merge.count < original) {
    // A union changes cuts even on lines visited earlier. Rebuild them all,
    // once, paying for the second split before allocating any of its lists.
    resplit = original + merge.count + netAreaPairWork(merge.count);
    if (admit && !admit(resplit, resplit)) return { ok: false, gross, reason: "plan-budget", curves: original };
    const joined: Curve[] = [];
    for (const [i, curve] of curves.entries()) {
      originalPieces += cutCount(splits, i) + 1;
      const replacement = merge.replacements[i];
      if (replacement !== null) joined.push(replacement ?? curve);
    }
    curves = joined;
    degrees = new Uint32Array(curves.length);
    splits = splitCurves(curves, degrees);
  }
  const bandEdges = near.reduce((n, b) => n + b.loops.reduce((m, l) => m + l.length, 0), 0);
  // A micron grid needs only the normal walk and one comparison per piece.
  // Otherwise prepay the neighbour pass, one list per curve, each list
  // entry, each visit to it and the pool of interval comparisons.
  let visits = netAreaPairWork(curves.length) + curves.length;
  let pieces = 0;
  for (let i = 0; i < splits.length; i++) {
    const n = cutCount(splits, i) + 1;
    pieces += n;
    visits += (1 + n) * degrees[i]!;
  }
  // Joining must never discount the original walk or the stamp allowance.
  const work = netAreaProbeWork(Math.max(originalPieces, pieces), near.length + bandEdges, insideCost);
  const walkExtras = grid ? 0 : visits + pieces;
  const edgeWork = walkExtras + resplit;
  if (work + edgeWork > MAX_NET_PROBE_WORK)
    return { ok: false, gross, reason: "too-much-work", curves: original, work, edgeWork };
  if (admit && !admit(work + walkExtras, walkExtras))
    return { ok: false, gross, reason: "plan-budget", curves: original, work, edgeWork };

  const covered = regionBoundary(curves, inS, { x: roomBox.minX, y: roomBox.minY }, undefined, splits, {
    pieces,
    gross,
    roomBox,
    neighbours: grid ? undefined : probeLists(curves),
  });

  const eps = 1e-9 * gross + 1e-3;
  if (!Number.isFinite(covered) || covered < -eps || covered > gross + eps) {
    return { ok: false, gross, reason: "inconsistent", curves: original, work, edgeWork };
  }
  return { ok: true, gross, covered, curves: original, work, edgeWork };
}

/**
 * The most probe work one room may cost (both counts in {@link WalkCost}). Past it the
 * walk is not run and the figure is omitted (`too-much-work`), like a room past
 * {@link MAX_NET_CURVES}. `test/net-area.test.ts` pins the inside-probe counts independently.
 */
export const MAX_NET_PROBE_WORK = 20_000_000;

/**
 * An upper bound on the inside tests alone. Every piece is probed on both
 * sides, and each probe may ask every nearby band (its box, then each of its edges) and then
 * the room's own inside test (the fullest y-band of its ring).
 */
export function netAreaProbeWork(pieces: number, bandCost: number, insideCost: number): number {
  return 2 * pieces * (bandCost + insideCost);
}

/**
 * The pair tests {@link splitCurves} makes over `curves` curves (every curve against every
 * later one): the split's count, charged before it runs.
 */
export function netAreaPairWork(curves: number): number {
  return (curves * (curves - 1)) / 2;
}

/**
 * A caller's per-call total (U.22, `src/analyze/net-area-memo.ts`). Offered each count of one
 * room's measurement BEFORE the work it pays for (initial pairs, a shared split if needed,
 * then probes and edge visits). The second argument identifies the part of the total
 * that unscheduled stamps charge to their step meter. Refusal omits the figure (`plan-budget`).
 */
export type NetAreaAdmit = (units: number, edgeWork?: number) => boolean;

/** A stable key for an interned point (the interner returns one object per position). */
function keyOf(p: Point): string {
  return `${p.x},${p.y}`;
}
