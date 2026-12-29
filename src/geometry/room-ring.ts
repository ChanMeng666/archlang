/**
 * The room-ring seam: what a room's FLOOR is, read through one place (card ARC2-seam).
 *
 * A room carries up to three views of one floor (the circle precedent, `resolveCircle` in
 * `src/elements/room.ts`): its exact shape (`circle`, the authored ring), the DISCRETISED ring
 * `poly` (the literal vertices of a straight-edged ring, the fixed-step tessellation of a curved
 * one, `ARC_STEP_DEG`), and `at`/`size` (the bounding box). A consumer whose answer is right on
 * the discretisation (a grid, a flood-fill, adjacency, containment within a tolerance) reads
 * {@link roomRing}; one whose answer would be wrong on a chord (an area, a boundary integral, an
 * extent, a vertex chain a reader sees) reads the exact function here instead, so a curved edge
 * is added in this module and not at every consumer.
 *
 * Straight rings on the 0.0001 mm grid use integer shoelace products. Off-grid and arc-edged
 * rings use the first vertex as origin to avoid cancellation far from the model origin.
 * Pure and deterministic; charges the step meter: none. Structural over {@link RoomShape}, so a
 * resolved room, a wall-face cover and a net-area room all pass.
 */

import type { Point } from "../ast.js";
import { type Arc, fullCircleArc } from "./arc.js";
import { type EdgeLoop, edgeStart, loopAreaFrom, loopBBox } from "./band.js";
import type { GridBox } from "./grid-index.js";
import { polygonArea, rectRing } from "./polygon.js";
import { maxOf, minOf, pushAll } from "../many.js";

/** The shape fields of a room's floor (the ones `RRoom` carries). */
export interface RoomShape {
  at: Point;
  size: { w: number; h: number };
  /** The discretised ring: a polygon's vertices, a circle's tessellation. */
  poly?: readonly Point[];
  /** A circular floor's exact centre and radius. */
  circle?: { c: Point; r: number };
  /** An arc-edged ring's exact boundary (card ARC2); `poly` is then its tessellation. */
  edges?: EdgeLoop;
}

/**
 * The floor's discretised ring: its `poly` (the same array, not a copy), or its rectangle's four
 * corners (`rectRing` order). Takes a room's own shape fields (`at`/`size`/`poly`). Not the
 * analysis layer's `roomRing` (`src/analyze/rooms.ts`, re-exported by `analyze.ts`), which takes
 * a `RoomBox` (`x`/`y`/`w`/`h` plus `poly`) and returns the same ring for the same room; import
 * this one from `geometry/room-ring.js` when holding a room, that one when holding a box.
 */
export function roomRing(r: RoomShape & { poly?: Point[] }): Point[];
export function roomRing(r: RoomShape): readonly Point[];
export function roomRing(r: RoomShape): readonly Point[] {
  return r.poly ?? rectRing({ x: r.at.x, y: r.at.y, w: r.size.w, h: r.size.h });
}

/**
 * The floor's EXACT boundary, one edge per boundary edge: a circle's one full-circle arc (never
 * its tessellation), else a line per edge of {@link roomRing}, in ring order, closing edge last.
 * A zero-length edge (a repeated vertex) is kept; a reader that cannot take one filters it.
 */
export function roomEdges(r: RoomShape): EdgeLoop {
  if (r.circle) return [{ t: "arc", arc: fullCircleArc(r.circle.c, r.circle.r) }];
  if (r.edges) return r.edges;
  const ring = roomRing(r);
  return ring.map((a, i) => ({ t: "line", a, b: ring[(i + 1) % ring.length]! }));
}

/** How many edges {@link roomEdges} returns, without building them: 1, the ring's length, or 4. */
export function roomCurveCount(r: RoomShape): number {
  return r.circle ? 1 : r.edges ? r.edges.length : r.poly ? r.poly.length : 4;
}

// Compare against the open endpoints in millionths of a millimetre. They fit
// safe integers across the model range. Subtracting first makes 1.000001 - 1
// look strictly less than 1e-6 and would pull a point on the boundary in.
const onAreaGrid = (mm: number, q: number): boolean => mm > (q * 100 - 1) / 1e6 && mm < (q * 100 + 1) / 1e6;

/** Straight room, outdoor, lot and void areas. Geometry predicates keep their own floating-point sum. */
export function measuredRingAreaMm2(ring: readonly Point[]): number {
  if (ring.length < 3) return 0;
  // Read the closing vertex again so no second ring needs allocating. A single
  // off-grid coordinate sends the entire ring back to the translated shoelace.
  let ax = 0n;
  let ay = 0n;
  let twice = 0n;
  for (let i = 0; i <= ring.length; i++) {
    const p = ring[i % ring.length]!;
    const x = Math.round(p.x * 1e4);
    const y = Math.round(p.y * 1e4);
    if (!onAreaGrid(p.x, x) || !onAreaGrid(p.y, y)) return polygonArea(ring);
    const bx = BigInt(x);
    const by = BigInt(y);
    twice += ax * by - ay * bx;
    ax = bx;
    ay = by;
  }
  // Divide by 2 × 10⁸ just once. Scaling before conversion avoids rounding a
  // large integer to a double first, which can lose even a whole-mm² tie.
  return Math.abs(Number(`${twice * 5n}e-9`));
}

/**
 * A room's floor area in mm² — the ONE expression every area reader shares
 * (`describe().rooms[].area_m2`, the room schedule, Plan JSON, the too-small lint, the
 * drawn area label). A rectangle uses its side lengths. A polygon is
 * measured by the shoelace formula, which is exact (not sampled) for any simple ring; a
 * circle by πR², exact.
 */
export function roomAreaMm2(r: Omit<RoomShape, "at">): number {
  // A CIRCLE is measured in closed form (πR²) — never from the 48-gon tessellation it
  // also carries for the grid layer, which understates the area by 0.29%. See the
  // exact-vs-chordal note in docs/analysis.md.
  if (r.circle) return Math.PI * r.circle.r * r.circle.r;
  // An arc-edged ring: the shoelace of its vertices plus each arc's circular segment, in closed
  // form (`loopAreaFrom`, ADR 0027's ½∮(x dy − y dx)), never its tessellation's chordal figure.
  if (r.edges) {
    if (!r.edges.length) return 0;
    const origin = edgeStart(r.edges[0]!);
    return Math.abs(loopAreaFrom(r.edges, origin.x, origin.y));
  }
  if (r.poly) return measuredRingAreaMm2(r.poly);
  // Recover whole mm² from integer tenths of a millimetre: 6250 * 4458.4
  // falls just below 27,865,000 in binary. Keep the original product for
  // finer lengths, unsafe products and fractional mm² (including lint ties).
  const { w, h } = r.size;
  const x = w * 10;
  const y = h * 10;
  const product = x * y;
  return x % 1 || y % 1 || product % 100 || !Number.isSafeInteger(product) ? w * h : product / 100;
}

/** The floor's exact extent: a circle's centre ± radius, the ring's extreme coordinates, or `at`/`size`. */
export function roomExtent(r: RoomShape): GridBox {
  if (r.circle) {
    const { c, r: rad } = r.circle;
    return { minX: c.x - rad, minY: c.y - rad, maxX: c.x + rad, maxY: c.y + rad };
  }
  // An arc-edged ring reaches each bulge's closed-form extremes (`arcExtremes`), past its chord.
  if (r.edges) return loopBBox(r.edges);
  if (r.poly) {
    const pts = r.poly;
    return {
      minX: minOf(pts.map((p) => p.x)),
      minY: minOf(pts.map((p) => p.y)),
      maxX: maxOf(pts.map((p) => p.x)),
      maxY: maxOf(pts.map((p) => p.y)),
    };
  }
  return { minX: r.at.x, minY: r.at.y, maxX: r.at.x + r.size.w, maxY: r.at.y + r.size.h };
}

/**
 * The floor's authored vertex chain, as a reader is shown it (`describe().rooms[].floor_polygon`):
 * none for a circle (its tessellation is no vertex anyone wrote), else {@link roomRing}.
 */
export function roomCorners(r: RoomShape): readonly Point[] {
  return r.circle ? [] : r.edges ? r.edges.map(edgeStart) : roomRing(r);
}

/*
 * The discretised ring of an arc-edged room (card ARC2): CANONICAL, so two rooms that share a curve
 * share its vertices bit for bit, whichever way each ring runs along it and wherever each ring's
 * arc starts or ends on it.
 *
 * An arc's interior vertices stand at the ABSOLUTE angles `k · 7.5°` about its centre (the angles a
 * `room circle`'s 48-gon stands at, computed by the same expression, so a ring sharing a circle
 * room's curve shares its vertices too), strictly inside the sweep, between the arc's two exact
 * endpoints; the centre is read on a 2^-20 mm lattice, so the same circle solved from two different
 * chords (whose centres differ in the last bits) gives the same points. Quarter turns and mirrors
 * map the angle set to itself. No chord spans more than 7.5°. A `room circle`'s ring is built here
 * too ({@link ringOfCircle}), and both stand the quarter points exactly, where a snapped end can
 * meet the circle (card SR8.1).
 */

/** The canonical angle step: a `room circle`'s 48-gon step (`ARC_STEP_DEG`, `./arc.ts`). */
const RING_ARC_DIVISIONS = 48;
/** The lattice a ring arc's centre is read on for its vertices (2^-20 mm, about 1e-6 mm). */
const RING_ARC_CENTRE_QUANTUM = 2 ** -20;
/** How close (radians) a canonical angle may come to an endpoint before the endpoint stands for it. */
const RING_ARC_ANGLE_EPS = 1e-9;

/** The canonical indices `k` strictly inside the arc's sweep, in its direction of travel: `[first, count, dir]`. */
function ringArcIndices(arc: Arc): [number, number, 1 | -1] {
  const step = (2 * Math.PI) / RING_ARC_DIVISIONS;
  const u0 = arc.start / step;
  const span = Math.abs(arc.sweep) / step;
  const e = RING_ARC_ANGLE_EPS / step;
  if (!Number.isFinite(u0) || !Number.isFinite(span)) return [0, 0, 1];
  if (arc.sweep >= 0) {
    const lo = Math.floor(u0 + e) + 1;
    const hi = Math.ceil(u0 + span - e) - 1;
    return [lo, Math.max(0, hi - lo + 1), 1];
  }
  const hi = Math.ceil(u0 - e) - 1;
  const lo = Math.floor(u0 - span + e) + 1;
  return [hi, Math.max(0, hi - lo + 1), -1];
}

/** How many vertices {@link ringArcPoints} returns for `arc`: its start and its canonical interior points. */
export function ringArcVertexCount(arc: Arc): number {
  return 1 + ringArcIndices(arc)[1];
}

/**
 * The canonical point `k` of a circle about the lattice-read centre (`cx`, `cy`): angle
 * `k · 7.5°`, the expression `arcPointAt` of `fullCircleArc` uses (start 0, sweep 2π, t = k/48),
 * except at the four quarter points (0°, 90°, 180°, 270°), whose cosine and sine are written
 * exactly (`0`, `±1`). `Math.sin(Math.PI)` is about 1.2e-16, not 0, and `6500 + 4500 · 1.2e-16` is
 * one ulp above 6500: a circle room's 180° vertex stood one ulp off the exact `(5000, 6500)` an
 * arc-edged neighbour's ring carries as its authored end, and the two rings crossed there
 * (finding SR7.27, card SR8.1). A quarter point is the one canonical point an authored, snapped
 * end can stand on exactly, so it is the one that must be exact.
 */
function ringCirclePoint(cx: number, cy: number, r: number, k: number): Point {
  const n = RING_ARC_DIVISIONS;
  const m = ((k % n) + n) % n;
  const quarter = n / 4;
  if (m % quarter === 0) {
    const [c, s] = QUARTER_COS_SIN[m / quarter]!;
    return { x: cx + r * c, y: cy + r * s };
  }
  const th = 2 * Math.PI * (m / n);
  return { x: cx + r * Math.cos(th), y: cy + r * Math.sin(th) };
}

/** Cosine and sine at 0°, 90°, 180° and 270°, exactly. */
const QUARTER_COS_SIN: readonly (readonly [number, number])[] = [
  [1, 0],
  [0, 1],
  [-1, 0],
  [0, -1],
];

/** A centre read on the ring lattice ({@link RING_ARC_CENTRE_QUANTUM}). */
function ringCentre(c: Point): Point {
  const q = RING_ARC_CENTRE_QUANTUM;
  return { x: Math.round(c.x / q) * q, y: Math.round(c.y / q) * q };
}

/** An arc's points for a room ring: its exact start, then its canonical interior points, in its direction. */
export function ringArcPoints(arc: Arc): Point[] {
  const [first, count, dir] = ringArcIndices(arc);
  const c = ringCentre(arc.center);
  const out: Point[] = [arc.a];
  for (let i = 0; i < count; i++) out.push(ringCirclePoint(c.x, c.y, arc.r, first + dir * i));
  return out;
}

/**
 * The discretised ring of a `room circle`: its 48 canonical points from east, clockwise as drawn,
 * about its centre read on the ring lattice, so an arc-edged room along the same circle shares
 * every vertex it can bit for bit ({@link ringArcPoints}: the same points, the same expression).
 */
export function ringOfCircle(c: Point, r: number): Point[] {
  const q = ringCentre(c);
  return Array.from({ length: RING_ARC_DIVISIONS }, (_, k) => ringCirclePoint(q.x, q.y, r, k));
}

/** The discretised ring of an arc-edged boundary: each edge's start, each arc's canonical interior points. */
export function ringOfEdges(edges: EdgeLoop): Point[] {
  const out: Point[] = [];
  for (const e of edges) {
    if (e.t === "line") out.push(e.a);
    else pushAll(out, ringArcPoints(e.arc));
  }
  return out;
}

/** The widest angle (radians) one chord of {@link ringArcPoints} spans: 7.5°, or the whole sweep if less. */
export function ringArcMaxChordAngle(arc: Arc): number {
  return Math.min(Math.abs(arc.sweep), (2 * Math.PI) / RING_ARC_DIVISIONS);
}

/**
 * The most a room's discretised ring stands off its exact boundary (mm): the largest sagitta
 * `r(1 − cos(θ/2))` of its arcs' chords, 0 for a straight ring. Two rooms that share a curve each
 * cut it at their own vertices, so their rings can overlap by up to this much along it and no more.
 */
export function roomRingSag(r: RoomShape): number {
  let sag = 0;
  for (const e of r.edges ?? []) {
    if (e.t === "arc") sag = Math.max(sag, e.arc.r * (1 - Math.cos(ringArcMaxChordAngle(e.arc) / 2)));
  }
  return sag;
}
