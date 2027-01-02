/**
 * Select bounded floors in the uncut union of standing wall bands and certify their
 * centreline rooms. One rectilinear subdivision serves all points on the storey.
 *
 * @budget At most 2000 input edges, including coincident contributions and virtual links.
 * Pair scans, cuts, walks, containment and selection share the evaluator's step meter.
 */

import type { Point } from "../ast.js";
import { chargeSteps, currentStepSite, withStepMeter } from "../expr.js";
import { MODEL_RANGE_MM, roundAway } from "../num-format.js";
import { sortSteps } from "../room-tiling.js";
import { PointInterner, wallBand, type WallEnds } from "./band.js";
import { costedBoxTree } from "./box-tree.js";
import { type EndWall, SCAN_SEGMENTS, wallEndFaces } from "./free-ends.js";
import { CELL_FILL_READS } from "./grid-index.js";
import { polygonSelfIntersects } from "./polygon.js";

export const MAX_ROOM_WALL_EDGES = 2000;

/** Indices refer to the original input, including when a demolished wall was skipped. */
export interface WallRoom {
  at: Point;
  size: { w: number; h: number };
  poly?: Point[];
  floorAreaMm2: number;
  /** Contributors to the centreline boundary, in input order. */
  walls: number[];
}

// Admission (ends length, edge and step limits) comes first. Within each
// validation phase prefer the first reason below, then the least (y,x).
// Original indices only break ties at the same point. Validate all inputs
// before bands, then intersections, then claims and outlines in seed order.
const problems = [
  "arc",
  "range",
  "off-lattice",
  "slanted",
  "degenerate",
  "fusion",
  "pinch",
  "ambiguous-link",
  "missing-axis",
  "hole",
] as const;
type Problem = (typeof problems)[number];

type Refusal = {
  ok: false;
  reason:
    | Problem
    | "ends-length"
    | "limit"
    | "steps"
    | "wall"
    | "outside"
    | "duplicate"
    | "face-mismatch"
    | "invalid-ring";
  wall?: number;
  seed?: number;
  /** Witness in millimetres. Never retain an input object or a graph vertex. */
  at?: Point;
  first?: number;
  edges?: number;
};

type Witness = { reason: Problem; wall: number; at?: Point };

function earlier(a: Point, b: Point): boolean {
  return a.y < b.y || (a.y === b.y && a.x < b.x);
}

function prefer(a: Witness | undefined, b: Witness): Witness {
  if (!a) return b;
  if (a.reason !== b.reason) return problems.indexOf(a.reason) < problems.indexOf(b.reason) ? a : b;
  if (!a.at || !b.at) return b.at || (!a.at && b.wall < a.wall) ? b : a;
  return earlier(a.at, b.at) || (same(a.at, b.at) && a.wall < b.wall) ? a : b;
}

export type RoomsFromWalls = Refusal | { ok: true; faces: number; edges: number; rooms: WallRoom[] };

// Doubled micrometres. Even four times a coordinate is an exact integer, so a
// quarter-tick offset implements a symbolic side test. Products use BigInt.
const SCALE = 2000;
const MAX = MODEL_RANGE_MM * SCALE;
const pairs = (n: number): number => (n * (n - 1)) / 2;
const same = (a: Point, b: Point): boolean => a.x === b.x && a.y === b.y;
const ticks = (v: number): number => roundAway(v * SCALE) || 0;
const scaled = (p: Point): Point => ({ x: ticks(p.x), y: ticks(p.y) });
const mm = (p: Point): Point => ({ x: p.x / SCALE, y: p.y / SCALE });

/** A selection locates a floor but contributes no vertex to the wall arrangement. */
export const selectionPoint = (p: Point): Point => mm(scaled(p));

// A binary64 conversion or sum within ±2^25 mm rounds by at most
// 2^-29 mm (half the spacing immediately below the inclusive bound).
// Two operands, their sum and the canonical tick / SCALE cost at most
// four such roundings, even after cancellation. That's 2^-27 mm, far
// below half a tick. No distance test between different ticks is allowed.
const ROUNDING = Number.EPSILON * MODEL_RANGE_MM;
function invalid(v: number): "range" | "off-lattice" | undefined {
  if (!(Math.abs(v) <= MODEL_RANGE_MM)) return "range";
  return Math.abs(ticks(v) / SCALE - v) <= ROUNDING ? undefined : "off-lattice";
}

function pointProblem(p: Point) {
  const x = invalid(p.x);
  const y = invalid(p.y);
  return y === "range" ? y : (x ?? y);
}

// Observe points BEFORE wallBand drops a collapsed edge. The same
// round-trip test applies to inputs, offsets and supplied end faces.
class CheckedPoints extends PointInterner {
  problem?: Witness;
  wall = 0;

  report(reason: Problem, p?: Point): void {
    chargeSteps(2);
    this.problem = prefer(this.problem, { reason, wall: this.wall, ...(p && { at: { x: p.x, y: p.y } }) });
  }

  normalize(p: Point): Point {
    const reason = pointProblem(p);
    if (reason) this.report(reason, p);
    return mm(scaled(p));
  }

  override get(p: Point): Point {
    const q = this.normalize(p);
    const found = super.get(q);
    if (same(q, found)) return found;
    // Preserve the real vertex while collecting errors. Using its neighbour
    // here could manufacture a slant or a collapsed segment before refusal.
    this.report("fusion", earlier(q, found) ? q : found);
    return q;
  }
}

type Dim = "x" | "y";
const across = (d: Dim): Dim => (d === "x" ? "y" : "x");

interface Line {
  d: Dim;
  k: number;
  lo: number;
  hi: number;
}

function line(a: Point, b: Point): Line {
  const d = a.y === b.y ? "x" : "y";
  return { d, k: a[across(d)], lo: Math.min(a[d], b[d]), hi: Math.max(a[d], b[d]) };
}

const at = (l: Line, t: number): Point => (l.d === "x" ? { x: t, y: l.k } : { x: l.k, y: t });
const spans = (l: Line, t: number): boolean => l.lo <= t && t <= l.hi;

interface InputEdge extends Line {
  wall: number;
  // Signed traversal in increasing station order. Zero denotes an axis.
  sign: number;
  partner?: number;
  cuts: number[];
}

interface Run extends Line {
  wall: number;
  half: number;
  band: InputEdge[];
  tips: Tip[];
}

interface Tip {
  t: number;
  dir: number;
  reach: number;
  flushStep?: boolean;
  inline?: boolean;
  crossing?: boolean;
  missed?: boolean;
  step?: Link;
  link?: Link;
  conflict?: boolean;
}

interface Link extends Line {
  partner: number;
  mate?: Tip;
}

/** How far the material containing station t extends on one side of a link.
 * Intersect the actual loops with a parallel line a quarter tick to that side.
 * Only a zero/nonzero winding transition ends the interval, even at overlaps. */
function interval(band: InputEdge[], l: Line, offset: number, t: number): [number, number] | undefined {
  chargeSteps(band.length);
  const events: { pos: number; sign: number }[] = [];
  for (const e of band) {
    if (e.d !== l.d && spans(e, l.k + offset)) {
      chargeSteps(2);
      events.push({ pos: e.k, sign: e.sign });
    }
  }
  chargeSteps(sortSteps(events.length) + events.length);
  events.sort((a, b) => a.pos - b.pos);
  let lo = 0;
  let winding = 0;
  for (let i = 0; i < events.length; ) {
    const pos = events[i]!.pos;
    const before = winding;
    while (events[i]?.pos === pos) winding += events[i++]!.sign;
    if (!before && winding) lo = pos;
    if (before && !winding && lo <= t && t <= pos) return [lo, pos];
  }
  return undefined;
}

function offer(a: Run, end: Tip, b: Run, from: Point, to: Point, mate?: Tip): void {
  chargeSteps(2);
  const l = line(from, to);
  // One common side suffices even at a flush cap. Contact just at a
  // corner has no common side. A slit of even one tick breaks coverage.
  const meets = (offset: number): boolean => {
    const left = interval(a.band, l, offset, from[l.d]);
    const right = interval(b.band, l, offset, to[l.d]);
    return !!left && !!right && left[0] <= right[1] && right[0] <= left[1];
  };
  // At a surveyed thickness step the bodies meet across the station. Neither
  // extends beyond it, so the two offset probes cannot see their shared edge.
  const flush = l.d !== a.d && end.flushStep && mate?.flushStep;
  if (!flush && !meets(-0.25) && !meets(0.25)) return;
  // A thickness step and a forward extension compete only if there
  // isn't already an axis at station zero. Decide after *all* pairs.
  const slot = l.d === a.d ? "link" : "step";
  const old = end[slot];
  if (old) {
    // On the same ray the first crossing wins, including when two
    // collinear caps meet over a perpendicular run. Prefer that finite
    // crossing at a tie. Two different steps at a station are ambiguous.
    if (l.d !== a.d && (old.lo !== l.lo || old.hi !== l.hi)) end.conflict = true;
    const difference = old.hi - old.lo - (l.hi - l.lo);
    if (difference < 0 || (difference === 0 && (!old.mate || mate))) return;
  }
  chargeSteps(1);
  end[slot] = { ...l, partner: b.wall, mate };
}

/** Consider only actual open ends. A T already on an axis needs no link. */
function candidates(a: Run, b: Run): void {
  chargeSteps(a.tips.length);
  for (const end of a.tips) {
    const { t, dir, reach } = end;
    if (a.d !== b.d) {
      const gap = dir * (b.k - t);
      if (gap < 0 || gap > reach + b.half) continue;
      if (!spans(b, a.k)) {
        // Both axes stop short of the corner but the caps meet. An
        // isolated free end has no such witness and cannot explain a gap.
        chargeSteps(b.tips.length);
        if (b.tips.some((m) => m.dir * (a.k - m.t) > 0 && Math.abs(a.k - m.t) <= m.reach + a.half)) end.missed = true;
        continue;
      }
      // A perpendicular contact stops a forward extension, but the
      // facing parallel end may still need a transverse thickness step.
      if (gap === 0) end.crossing = true;
      else offer(a, end, b, at(a, t), at(a, b.k));
      continue;
    }
    if (a.k === b.k && spans(b, t) && (dir > 0 ? b.hi > t : b.lo < t)) end.inline = true;
    chargeSteps(b.tips.length);
    for (const mate of b.tips) {
      if (dir === mate.dir) continue;
      const gap = dir * (mate.t - t);
      const inline = a.k === b.k && gap > 0 && gap <= reach + mate.reach;
      // Flush thickness change: same station, same side of the shared face.
      const step = !gap && a.k !== b.k && Math.abs(a.k - b.k) === Math.abs(a.half - b.half);
      if (inline || step) offer(a, end, b, at(a, t), at(b, mate.t), mate);
    }
  }
}

function supports(runs: Run[], edges: InputEdge[], gaps: Map<number, Witness>): Refusal | undefined {
  chargeSteps(pairs(runs.length) + runs.length);
  for (let i = 0; i < runs.length; i++) {
    const a = runs[i]!;
    for (let j = 0; j < i; j++) {
      const b = runs[j]!;
      const reach = a.half + b.half;
      if (a.d === b.d) {
        if (Math.abs(a.k - b.k) > reach || a.lo > b.hi + reach || b.lo > a.hi + reach) continue;
      } else if (a.lo > b.k + reach || a.hi < b.k - reach || b.lo > a.k + reach || b.hi < a.k - reach) continue;
      chargeSteps(2);
      candidates(a, b);
      candidates(b, a);
    }
  }
  chargeSteps(6 * runs.length);
  for (const run of runs) {
    for (const end of run.tips) {
      if (end.crossing) end.link = undefined;
      if (end.step && end.link) end.conflict = true;
      end.link ??= end.step;
    }
  }
  for (const run of runs) {
    for (const end of run.tips) {
      const l = end.link;
      if (end.inline) continue;
      if (end.conflict || !l) {
        if (end.conflict || (end.missed && !end.crossing)) {
          chargeSteps(5);
          gaps.set(
            run.wall,
            prefer(gaps.get(run.wall), {
              wall: run.wall,
              at: mm(at(run, end.t)),
              reason: end.conflict ? "ambiguous-link" : "missing-axis",
            }),
          );
        }
        continue;
      }
      // Facing ends must agree. Emit the shared link only once. Without a
      // unique continuation a closed floor must still pass the axis proof.
      if (l.mate) {
        const back = l.mate.link;
        if (
          end.dir < 0 ||
          l.mate.inline ||
          (l.mate.crossing && l.d === run.d) ||
          l.mate.conflict ||
          !back ||
          back.d !== l.d ||
          back.lo !== l.lo ||
          back.hi !== l.hi
        )
          continue;
      }
      if (l.hi - l.lo > MAX) return { ok: false, reason: "range", wall: run.wall, at: mm(at(run, end.t)) };
      if (edges.length >= MAX_ROOM_WALL_EDGES)
        return { ok: false, reason: "limit", edges: edges.length + 1, wall: run.wall };
      chargeSteps(4);
      edges.push({
        d: l.d,
        k: l.k,
        lo: l.lo,
        hi: l.hi,
        wall: run.wall,
        partner: l.partner,
        sign: 0,
        cuts: [],
      });
    }
  }
  return undefined;
}

type Ends = readonly (WallEnds | null | undefined)[] | null;

// The same closing rule as segmentsOfWall, on a read-only point list.
// A two-point wall stays open even with a close token.
const runCount = (w: EndWall): number => (w.closed && w.points.length > 2 ? w.points.length : w.points.length - 1);

function normalizedEnds(ends: WallEnds | null | undefined, check: CheckedPoints): WallEnds | undefined {
  if (!ends) return;
  const face = (f: WallEnds["start"]) => {
    if (!f) return;
    chargeSteps(8 + 4 * (f.via?.length ?? 0));
    return {
      plus: check.normalize(f.plus),
      minus: check.normalize(f.minus),
      via: f.via?.map((p) => check.normalize(p)),
      free: f.free,
    };
  };
  return { start: face(ends.start), end: face(ends.end) };
}

function prepare(
  walls: readonly EndWall[],
  final: Ends | undefined,
  edges: InputEdge[],
  intern: CheckedPoints,
  gaps: Map<number, Witness>,
  capture?: (ends: Ends) => void,
): Refusal | undefined {
  if (final && final.length !== walls.length)
    return { ok: false, reason: "ends-length", ...(final.length < walls.length && { wall: final.length }) };
  let count = 0;
  const standing: EndWall[] = [];
  const indices: number[] = [];
  const supplied: (WallEnds | undefined)[] = [];
  const check = new CheckedPoints();
  chargeSteps(walls.length);
  for (const [wall, w] of walls.entries()) {
    if (w.status === "demolish") continue;
    check.wall = wall;
    chargeSteps(10 + 2 * (w.arcs?.length ?? 0));
    const arc = w.arcs?.findIndex(Boolean) ?? -1;
    const start = w.points[0];
    if (arc >= 0) check.report("arc", w.points[arc] ?? start);
    const reason = invalid(w.thickness) ?? invalid(w.thickness / 2);
    if (reason) check.report(reason, start);
    const thickness = ticks(w.thickness) / SCALE;
    if (thickness <= 0) check.report("degenerate", start);
    if (final) supplied.push(normalizedEnds(final[wall], check));

    // Match wallBand: remove zero segments before counting or inferring
    // open ends. An explicit return to the first point already closes it.
    const points: Point[] = [];
    for (const p of w.points) {
      chargeSteps(8);
      const q = check.get(p);
      if (points.length && same(q, points.at(-1)!)) continue;
      if (count + points.length > MAX_ROOM_WALL_EDGES)
        return { ok: false, reason: "limit", edges: count + points.length, wall };
      points.push(q);
    }
    if (points.length < 2) {
      check.report("degenerate", start);
      continue;
    }
    const closed = w.closed && !same(points[0]!, points.at(-1)!);
    const normalized = {
      points,
      closed,
      thickness,
      _derived: w._derived,
      _capped: w._capped,
      _step: w._step,
      _measured: w._measured,
      status: w.status,
    };
    const n = runCount(normalized);
    count += n;
    if (count > MAX_ROOM_WALL_EDGES) return { ok: false, reason: "limit", edges: count, wall };
    chargeSteps(3 * n);
    for (let j = 0; j < n; j++) {
      const a = points[j]!;
      const b = points[(j + 1) % points.length]!;
      if (a.x !== b.x && a.y !== b.y) check.report("slanted", earlier(a, b) ? a : b);
      if (Math.abs(ticks(a.x) - ticks(b.x)) > MAX || Math.abs(ticks(a.y) - ticks(b.y)) > MAX) check.report("range", a);
    }
    standing.push(normalized);
    indices.push(wall);
  }
  if (check.problem) return { ok: false, ...check.problem };

  // Count runs before building any. Pay for point reads, the two offset
  // sides (at most a face and two bevel edges per run per side), both caps,
  // and the segment, end and interner records inside the wall helpers.
  chargeSteps(128 * count);
  // Large cap scans and corner indices already pay internally. Include the
  // small linear-scan paths and their repeated tests here too.
  // Duplicate runs can leave the cap reader on its small-set path even
  // when the full input is larger than SCAN_SEGMENTS.
  if (final === undefined)
    chargeSteps(
      count * Math.min(count, CELL_FILL_READS) +
        2 * Math.min(count, SCAN_SEGMENTS) ** 2 +
        // A measured end that only lies against a wall is read again, sliver by sliver.
        8 * Math.min(standing.filter((w) => w._measured).length, SCAN_SEGMENTS) * Math.min(count, SCAN_SEGMENTS),
    );
  const local = final === undefined ? wallEndFaces(standing) : null;
  capture?.(local);
  const runs: Run[] = [];
  for (const [i, w] of standing.entries()) {
    const wall = indices[i]!;
    intern.wall = wall;
    const ends = final ? supplied[i] : local?.[i];
    chargeSteps(8 * ((ends?.start?.via?.length ?? 0) + (ends?.end?.via?.length ?? 0)));
    const loops = wallBand(w, intern, undefined, ends ?? null);
    if (!loops.length) intern.report("degenerate", w.points[0]!);
    const n = runCount(w);
    const total = edges.length + n + loops.reduce((sum, loop) => sum + loop.length, 0);
    if (total > MAX_ROOM_WALL_EDGES) return { ok: false, reason: "limit", edges: total, wall };
    const band: InputEdge[] = [];
    for (const loop of loops) {
      let area = 0n;
      for (const e of loop) {
        if (e.t !== "line") {
          intern.report("arc", w.points[0]!);
          continue;
        }
        const a = scaled(e.a);
        const b = scaled(e.b);
        if ((a.x === b.x) === (a.y === b.y)) {
          intern.report(same(a, b) ? "degenerate" : "slanted", e.a);
          continue;
        }
        const l = line(a, b);
        if (l.hi - l.lo > MAX) intern.report("range", e.a);
        area += BigInt(a.x) * BigInt(b.y - a.y);
        chargeSteps(6);
        const edge = { ...l, wall, sign: Math.sign(b[l.d] - a[l.d]), cuts: [] };
        band.push(edge);
        edges.push(edge);
      }
      if (!area) intern.report("degenerate", w.points[0]!);
    }
    const open = n < w.points.length && !same(w.points[0]!, w.points.at(-1)!);
    for (let j = 0; j < n; j++) {
      chargeSteps(12);
      const a = scaled(w.points[j]!);
      const b = scaled(w.points[(j + 1) % w.points.length]!);
      const l = line(a, b);
      const half = ticks(w.thickness / 2);
      const tips: Tip[] = [];
      const tip = (t: number, face: WallEnds["start"]): void => {
        const dir = t === l.hi ? 1 : -1;
        const reach = face ? dir * (ticks(face.plus[l.d]) - t) : half;
        tips.push({ t, dir, reach, flushStep: face?.free === false });
      };
      if (open && j === 0) tip(a[l.d], ends?.start);
      if (open && j === n - 1) tip(b[l.d], ends?.end);
      edges.push({ ...l, wall, sign: 0, cuts: [] });
      runs.push({ ...l, half, wall, tips, band });
    }
  }
  if (intern.problem) return { ok: false, ...intern.problem };
  return supports(runs, edges, gaps);
}

// Each vertex has at most four exits, in clockwise page order E, S, W, N.
// Both directions of a piece share its signed band and axis contributions.
interface Vertex extends Point {
  out: Half[];
}

interface Half {
  from: Vertex;
  to: Vertex;
  dir: number;
  owners: InputEdge[];
  region?: Region;
}

const twin = (e: Half): Half => e.to.out[(e.dir + 2) % 4]!;

// The endpoints are implicit and already interned. Only internal cuts
// need to be appended, sorted and deduplicated.
function cut(e: InputEdge, t: number): void {
  if (t !== e.lo && t !== e.hi) {
    chargeSteps(1);
    e.cuts.push(t);
  }
}

function split(edges: InputEdge[], intern: CheckedPoints, halves: Half[]): Refusal | undefined {
  chargeSteps(pairs(edges.length) + edges.length);
  for (let i = 0; i < edges.length; i++) {
    const a = edges[i]!;
    for (let j = 0; j < i; j++) {
      const b = edges[j]!;
      if (a.d === b.d) {
        if (a.k !== b.k || a.hi < b.lo || b.hi < a.lo) continue;
        const lo = Math.max(a.lo, b.lo);
        const hi = Math.min(a.hi, b.hi);
        chargeSteps(4);
        cut(a, lo);
        cut(b, lo);
        if (hi !== lo) {
          cut(a, hi);
          cut(b, hi);
        }
      } else if (spans(a, b.k) && spans(b, a.k)) {
        // As in rectilinear meetLines, each coordinate is copied exactly.
        chargeSteps(2);
        if (a.sign && b.sign && b.k !== a.lo && b.k !== a.hi && a.k !== b.lo && a.k !== b.hi) {
          chargeSteps(4);
          intern.wall = a.wall;
          intern.get(mm(at(a, b.k)));
        }
        cut(a, b.k);
        cut(b, a.k);
      }
    }
  }

  if (intern.problem) return { ok: false, ...intern.problem };
  const columns = new Map<number, Map<number, Vertex>>();
  function vertex(p: Point): Vertex {
    let column = columns.get(p.x);
    if (!column) {
      column = new Map();
      columns.set(p.x, column);
    }
    let v = column.get(p.y);
    if (!v) {
      v = { ...p, out: [] };
      column.set(p.y, v);
    }
    return v;
  }
  chargeSteps(edges.length);
  for (const e of edges) {
    const cuts = e.cuts;
    chargeSteps(cuts.length + 1);
    if (cuts.length > 1) {
      chargeSteps(sortSteps(cuts.length));
      cuts.sort((a, b) => a - b);
    }
    const dir = e.d === "x" ? 0 : 1;
    let lo = e.lo;
    for (let i = 0; i <= cuts.length; i++) {
      const hi = cuts[i] ?? e.hi;
      if (lo === hi) continue;
      chargeSteps(12);
      const from = vertex(at(e, lo));
      const to = vertex(at(e, hi));
      lo = hi;
      let piece = from.out[dir];
      if (!piece) {
        chargeSteps(8);
        const owners: InputEdge[] = [];
        piece = { from, to, dir, owners };
        const reverse = { from: to, to: from, dir: dir + 2, owners };
        from.out[dir] = piece;
        to.out[dir + 2] = reverse;
        halves.push(piece, reverse);
      }
      piece.owners.push(e);
    }
  }
  return undefined;
}

interface Region {
  boundary: Half[];
  area: bigint;
  winding?: Map<number, number>;
  axis?: Axis;
  floor?: Floor;
}

interface Axis {
  boundary: Half[];
  floor?: Floor;
  multiple?: boolean;
}

interface Floor {
  regions: Region[];
  area: bigint;
  axis: Axis;
  multiple?: boolean;
  pinch?: Witness;
  gap?: Witness;
  claim?: number;
}

interface Walk {
  path: Half[];
  area: bigint;
  left: number;
  right: number;
  top: number;
  bottom: number;
}

function walk(start: Half): Walk {
  const path: Half[] = [];
  let area = 0n;
  let left = start.from.x;
  let right = left;
  let top = start.from.y;
  let bottom = top;
  let edge = start;
  do {
    chargeSteps(6);
    path.push(edge);
    const { from, to, dir } = edge;
    area += BigInt(from.x) * BigInt(to.y - from.y);
    left = Math.min(left, from.x);
    right = Math.max(right, from.x);
    top = Math.min(top, from.y);
    bottom = Math.max(bottom, from.y);
    // Immediately counter-clockwise from the twin. A bridge turns back.
    let next = (dir + 1) % 4;
    while (!to.out[next]) next = (next + 3) % 4;
    edge = to.out[next]!;
  } while (edge !== start);
  return { path, area, left, right, top, bottom };
}

type Locate = (p: Point) => Region;

/** Least enclosing positive walk, using a half-open horizontal ray. A doubled
 * bridge contributes twice or not at all. No point queried here is on an edge.
 * For many queries the packed tree rules out remote walks, never containment. */
function locator(walks: Walk[], outside: Region, queries: number): Locate {
  const indexed = queries > 2 * (2 + Math.ceil(Math.log2(walks.length + 1)));
  let search: ReturnType<typeof costedBoxTree> | undefined;
  if (indexed) {
    chargeSteps(3 * walks.length);
    search = costedBoxTree(
      walks.map((w) => ({ minX: w.left, maxX: w.right, minY: w.top, maxY: w.bottom })),
      chargeSteps,
    );
  }
  return (p) => {
    let best: Walk | undefined;
    const consider = (w: Walk) => {
      if (best && best.area <= w.area) return;
      if (p.x < w.left || p.x > w.right || p.y < w.top || p.y > w.bottom) return;
      chargeSteps(w.path.length);
      let inside = false;
      for (const { from, to } of w.path) {
        if (from.x > p.x && from.y > p.y !== to.y > p.y) inside = !inside;
      }
      if (inside) best = w;
    };
    if (search) {
      chargeSteps(1);
      search({ minX: p.x, maxX: p.x, minY: p.y, maxY: p.y }, (i) => {
        chargeSteps(1);
        consider(walks[i]!);
        return false;
      });
    } else {
      chargeSteps(walks.length);
      for (const w of walks) consider(w);
    }
    return best ? best.path[0]!.region! : outside;
  };
}

function regionsOf(halves: Half[], outside: Region, seeds: number) {
  const walks: Walk[] = [];
  const regions = [outside];
  const inner: Walk[] = [];
  chargeSteps(halves.length);
  for (const h of halves) {
    if (h.region) continue;
    chargeSteps(5);
    const w = walk(h);
    const region: Region = { boundary: w.path, area: w.area };
    chargeSteps(w.path.length);
    for (const e of w.path) e.region = region;
    if (w.area > 0n) {
      walks.push(w);
      regions.push(region);
    } else inner.push(w);
  }
  const locate = locator(walks, outside, inner.length + seeds);
  chargeSteps(2 * inner.length);
  for (const w of inner) {
    const { from, to } = w.path[0]!;
    const p = {
      x: (from.x + to.x) / 2 - Math.sign(to.y - from.y) / 4,
      y: (from.y + to.y) / 2 + Math.sign(to.x - from.x) / 4,
    };
    const region = locate(p);
    region.area += w.area;
    chargeSteps(3 * w.path.length);
    for (const e of w.path) {
      e.region = region;
      region.boundary.push(e);
    }
  }
  return { regions, locate };
}

/** Walk the dual from infinity. Crossing a traversal from its right to its
 * left subtracts one turn of that wall only. An island inside a hole and
 * coincident walls therefore need no special union or subtraction rules. */
function markSolids(outside: Region): void {
  outside.winding = new Map();
  const queue = [outside];
  for (const region of queue) {
    chargeSteps(1 + region.boundary.length);
    for (const e of region.boundary) {
      const other = twin(e).region!;
      if (other.winding) continue;
      chargeSteps(2 + 2 * region.winding!.size + 2 * e.owners.length);
      const winding = new Map(region.winding!);
      for (const { wall, sign } of e.owners) {
        const turns = (winding.get(wall) ?? 0) + (e.dir < 2 ? -sign : sign);
        if (turns) winding.set(wall, turns);
        else winding.delete(wall);
      }
      other.winding = winding;
      queue.push(other);
    }
  }
}

/** Label across non-axis edges (including inside walls), then across every
 * positive-width free adjacency. Record BOTH directions of the correspondence. */
function label(regions: Region[], halves: Half[], gaps: Map<number, Witness>): number {
  chargeSteps(10 * regions.length);
  for (const start of regions) {
    if (start.axis) continue;
    const axis: Axis = { boundary: [] };
    start.axis = axis;
    const queue = [start];
    for (const r of queue) {
      chargeSteps(1 + r.boundary.length);
      for (const e of r.boundary) {
        const next = twin(e).region!;
        chargeSteps(1 + e.owners.length);
        if (next.axis || e.owners.some((o) => !o.sign)) continue;
        chargeSteps(2);
        next.axis = axis;
        queue.push(next);
      }
    }
  }
  let floors = 0;
  for (const start of regions) {
    if (start.floor || start.winding!.size) continue;
    floors++;
    const queue = [start];
    const floor: Floor = { area: 0n, axis: start.axis!, regions: queue };
    start.floor = floor;
    for (const r of queue) {
      chargeSteps(5 + 2 * r.boundary.length);
      floor.area += r.area;
      const axis = r.axis!;
      if (floor.axis !== axis) floor.multiple = true;
      if (axis.floor && axis.floor !== floor) axis.multiple = true;
      axis.floor = floor;
      for (const e of r.boundary) {
        const next = twin(e).region!;
        if (next.winding!.size && gaps.size) {
          // An unused continuation elsewhere must not invalidate this floor.
          chargeSteps(2 * e.owners.length);
          for (const owner of e.owners) {
            const gap = gaps.get(owner.wall);
            if (gap) floor.gap = prefer(floor.gap, gap);
          }
        }
        if (next.floor || next.winding!.size) continue;
        chargeSteps(2);
        next.floor = floor;
        queue.push(next);
      }
    }
  }
  chargeSteps(4 * halves.length);
  for (const e of halves) {
    const { axis, floor } = e.region!;
    if (axis !== twin(e).region!.axis) axis!.boundary.push(e);
    // At a point-only contact the opposite free quadrants are separated
    // by two solid ones. Even if they meet elsewhere, the pinch is ambiguous.
    const out = e.from.out;
    if (
      floor &&
      twin(e).region!.winding!.size &&
      out[(e.dir + 2) % 4]?.region?.floor &&
      out[(e.dir + 1) % 4]?.region?.winding?.size
    ) {
      chargeSteps(3);
      floor.pinch = prefer(floor.pinch, { reason: "pinch", at: mm(e.from), wall: e.owners[0]!.wall });
    }
  }
  return floors - 1; // exclude infinity
}

// Outline precedence: corner contact, required ambiguous connection,
// absent bounded axis, unequal partitions, then cycle validity and holes.
function outline(floor: Floor, seed: number, outside: Region, q: Point): WallRoom | Refusal {
  const boundary = floor.axis.boundary;
  if (floor.pinch) return { ok: false, seed, ...floor.pinch };
  if (floor.axis === outside.axis || !boundary.length || floor.multiple || floor.axis.multiple) {
    if (floor.gap?.reason === "ambiguous-link") return { ok: false, seed, ...floor.gap };
    if (floor.axis === outside.axis || !boundary.length)
      return { ok: false, seed, reason: "missing-axis", at: q, ...floor.gap };
    return { ok: false, reason: "face-mismatch", seed, at: q, wall: floor.gap?.wall };
  }
  const invalidRing = (p: Point, e: Half) =>
    ({ ok: false, reason: "invalid-ring", seed, at: mm(p), wall: e.owners[0]!.wall }) as const;

  // A single simple cycle has one exit per vertex and visits all separating
  // edges. Bridges have the same axis face on both sides and aren't here.
  const next = new Map<Vertex, Half>();
  const contributors = new Set<number>();
  let start = boundary[0]!.from;
  let maxY = start.y;
  let minX = start.x;
  let maxX = start.x;
  chargeSteps(4 * boundary.length);
  for (const e of boundary) {
    const p = e.from;
    if (next.has(p)) return invalidRing(p, e);
    next.set(p, e);
    if (earlier(p, start)) start = p;
    maxY = Math.max(maxY, p.y);
    minX = Math.min(minX, p.x);
    maxX = Math.max(maxX, p.x);
    chargeSteps(3 * e.owners.length);
    for (const owner of e.owners) {
      if (owner.sign) continue;
      contributors.add(owner.wall);
      if (owner.partner !== undefined) contributors.add(owner.partner);
    }
  }
  const first = next.get(start)!;
  if (maxX - minX > MAX || maxY - start.y > MAX)
    return { ok: false, reason: "range", seed, at: mm(start), wall: first.owners[0]!.wall };
  let p = start;
  let dir = -1;
  const poly: Point[] = [];
  chargeSteps(6 * boundary.length);
  do {
    const e = next.get(p);
    if (!e) return invalidRing(p, first);
    next.delete(p);
    if (dir !== e.dir) poly.push(mm(p));
    dir = e.dir;
    p = e.to;
  } while (p !== start);
  if (next.size) {
    chargeSteps(3 * next.size);
    let hole: Witness | undefined;
    for (const e of next.values()) {
      hole = prefer(hole, { reason: "hole", at: mm(e.from), wall: e.owners[0]!.wall });
    }
    return { ok: false, seed, ...hole! };
  }
  if (poly.length < 4 || polygonSelfIntersects(poly)) return invalidRing(start, first);
  chargeSteps(4 + contributors.size + sortSteps(contributors.size));
  return {
    at: mm({ x: minX, y: start.y }),
    size: { w: (maxX - minX) / SCALE, h: (maxY - start.y) / SCALE },
    ...(poly.length === 4 ? {} : { poly }),
    floorAreaMm2: Number(floor.area) / (SCALE * SCALE),
    walls: [...contributors].sort((a, b) => a - b),
  };
}

// For repeated seed checks, look only at edges on the two exact
// coordinate lines through the point. Coincident owners are still paid.
function boundaryReader(edges: InputEdge[], seeds: number) {
  if (seeds <= 4)
    return (p: Point) => {
      chargeSteps(edges.length);
      return edges.find((e) => p[across(e.d)] === e.k && spans(e, p[e.d]));
    };
  chargeSteps(4 * edges.length);
  const lines = { x: new Map<number, number[]>(), y: new Map<number, number[]>() };
  for (const [i, e] of edges.entries()) {
    const map = lines[e.d];
    const group = map.get(e.k);
    if (group) group.push(i);
    else map.set(e.k, [i]);
  }
  return (p: Point) => {
    chargeSteps(2);
    const rows = lines.x.get(p.y);
    const columns = lines.y.get(p.x);
    chargeSteps((rows?.length ?? 0) + (columns?.length ?? 0));
    // Match the scan's insertion order even when one hit is a virtual link.
    const row = rows?.find((i) => spans(edges[i]!, p.x));
    const col = columns?.find((i) => spans(edges[i]!, p.y));
    return edges[Math.min(row ?? edges.length, col ?? edges.length)];
  };
}

function solve(
  walls: readonly EndWall[],
  seeds: readonly Point[],
  ends?: Ends,
  capture?: (ends: Ends) => void,
): RoomsFromWalls {
  const edges: InputEdge[] = [];
  const halves: Half[] = [];
  const intern = new CheckedPoints();
  const gaps = new Map<number, Witness>();
  const refused = prepare(walls, ends, edges, intern, gaps, capture) ?? split(edges, intern, halves);
  if (refused) return refused;
  const outside: Region = { boundary: [], area: 0n };
  const { regions, locate } = regionsOf(halves, outside, seeds.length);
  markSolids(outside);
  const faces = label(regions, halves, gaps);
  const boundaryAt = boundaryReader(edges, seeds.length);
  const claims: Floor[] = [];
  for (const [seed, point] of seeds.entries()) {
    chargeSteps(7);
    const reason = pointProblem(point);
    if (reason) return { ok: false, reason, seed, at: { x: point.x, y: point.y } };
    const p = scaled(point);
    const at = mm(p);
    const edge = boundaryAt(p);
    if (edge) return { ok: false, reason: "wall", wall: edge.wall, seed, at };
    const r = locate(p);
    if (!r.floor) return { ok: false, reason: "wall", wall: r.winding!.keys().next().value, seed, at };
    if (r.floor === outside.floor) return { ok: false, reason: "outside", seed, at };
    if (r.floor.claim !== undefined) return { ok: false, reason: "duplicate", first: r.floor.claim, seed, at };
    chargeSteps(2);
    r.floor.claim = seed;
    claims.push(r.floor);
  }
  const rooms: WallRoom[] = [];
  chargeSteps(5 * claims.length);
  for (const [seed, floor] of claims.entries()) {
    const room = outline(floor, seed, outside, mm(scaled(seeds[seed]!)));
    if ("reason" in room) return room;
    floors.set(room, floor);
    rooms.push(room);
  }
  return { ok: true, faces, edges: edges.length, rooms };
}

/**
 * Resolve one set of standing walls, ignoring cuts. Supply the final end
 * faces by original wall index for a storey recheck (null keeps every square
 * cap). Omit them for local ends. An empty seed list counts bounded floors without claiming any.
 * The caller owns source spans and the step site. A standalone call gets
 * the same hard limit as a resolution, never a fresh budget inside one.
 *
 * Each independent read pays for its pairs, cuts, walks and queries
 * against the shared step budget. The edge limit applies to each read.
 */
export function roomsFromWalls(walls: readonly EndWall[], seeds: readonly Point[], ends?: Ends): RoomsFromWalls {
  if (currentStepSite()) return solve(walls, seeds, ends);
  const result = withStepMeter(0, () => solve(walls, seeds, ends));
  return "value" in result ? result.value : { ok: false, reason: "steps" };
}

/** One resolution, standing walls only. The root can discharge its final
 * check by identity of the immutable runs and equality of all end faces.
 * A carried point, another wall or a changed cap requires a fresh solve.
 * This is a proof about this selection, never a cache across resolutions. */
export function localWallRooms(walls: readonly EndWall[], seeds: readonly Point[]) {
  let local: Ends = null;
  const result = solve(walls, seeds, undefined, (ends) => {
    local = ends;
  });
  const unchanged = (set: readonly EndWall[], ends: Ends): boolean => {
    if (!result.ok || set.length !== walls.length || (ends && ends.length !== set.length)) return false;
    chargeSteps(16 * set.length);
    return set.every((w, i) => {
      if (w !== walls[i] || w.status === "demolish") return false;
      for (const key of ["start", "end"] as const) {
        const a = local?.[i]?.[key];
        const b = ends?.[i]?.[key];
        if (!a || !b) {
          if (a !== b) return false;
          continue;
        }
        if (a.free !== b.free || !same(a.plus, b.plus) || !same(a.minus, b.minus)) return false;
        if (a.via?.length !== b.via?.length) return false;
        chargeSteps(2 * (a.via?.length ?? 0));
        if (a.via?.some((p, j) => !same(p, b.via![j]!))) return false;
      }
      return true;
    });
  };
  return { result, unchanged };
}

// Only a successful selection keeps this handle to the already classified
// regions. It dies with the solver result, never part of a resolved room.
const floors = new WeakMap<WallRoom, Floor>();

/** Positive area in common with the selected *free* floor. In each open
 * horizontal slab, intersect the two lists of inside intervals. Coincident
 * internal edges toggle twice, so neither islands nor wall material count. */
export function overlapsWallFloor(room: WallRoom, ring: readonly Point[]): boolean | undefined {
  const rows: number[] = [];
  type Side = { x: number; y: number; end: number; bit: number };
  const sides: Side[] = [];
  const add = (a: Point, b: Point, bit: number) => {
    if (a.y === b.y) return;
    chargeSteps(5);
    const y = Math.min(a.y, b.y);
    const end = Math.max(a.y, b.y);
    rows.push(y, end);
    sides.push({ x: a.x, y, end, bit });
  };
  chargeSteps(3 * ring.length);
  for (const [i, a] of ring.entries()) {
    const b = ring[(i + 1) % ring.length]!;
    if (a.x !== b.x && a.y !== b.y) return undefined;
    add(a, b, 1);
  }
  const floor = floors.get(room)!;
  chargeSteps(floor.regions.length);
  for (const r of floor.regions) {
    chargeSteps(3 * r.boundary.length);
    for (const e of r.boundary) if (e.from.x === e.to.x) add(mm(e.from), mm(e.to), 2);
  }
  chargeSteps(sortSteps(rows.length) + sortSteps(sides.length) + 2 * rows.length);
  rows.sort((a, b) => a - b);
  sides.sort((a, b) => a.x - b.x);
  for (let i = 1; i < rows.length; i++) {
    const y = rows[i - 1]!;
    if (y === rows[i]) continue;
    chargeSteps(3 * sides.length);
    let inside = 0;
    let prev = 0;
    for (const s of sides) {
      if (s.y > y || s.end <= y) continue;
      if (inside === 3 && prev < s.x) return true;
      inside ^= s.bit;
      prev = s.x;
    }
  }
  return false;
}
