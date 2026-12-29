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
import { type EndWall, SCAN_SEGMENTS, wallEndFaces } from "./free-ends.js";
import { CELL_FILL_READS } from "./grid-index.js";
import { meetLines } from "./intersect.js";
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

type Refusal = {
  ok: false;
  reason: "limit" | "steps" | "range" | "shape" | "wall" | "outside" | "duplicate";
  wall?: number;
  seed?: number;
  first?: number;
  edges?: number;
};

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

function invalid(v: number): "range" | "shape" | undefined {
  if (!(Math.abs(v) <= MODEL_RANGE_MM)) return "range";
  return ticks(v) / SCALE === v ? undefined : "shape";
}

// Observe the points BEFORE wallBand drops a collapsed edge. A real slit must
// never close because the joinery interner returned an earlier neighbour.
class CheckedPoints extends PointInterner {
  problem?: "range" | "shape";

  override get(p: Point): Point {
    const found = super.get(p);
    // Inputs and half widths were checked before any offsets. Adding those
    // exact lattice values in wallBand can leave a binary rounding residue.
    // Compare integer ticks, never the distance between nearby vertices.
    const q = scaled(p);
    if (!(Math.abs(p.x) <= MODEL_RANGE_MM && Math.abs(p.y) <= MODEL_RANGE_MM)) this.problem = "range";
    else if (!same(q, scaled(found))) this.problem = "shape";
    return found;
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
const along = (l: Line): Point => (l.d === "x" ? { x: 1, y: 0 } : { x: 0, y: 1 });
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
  joined?: boolean;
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
  if (!meets(-0.25) && !meets(0.25)) return;
  const old = end.link;
  if (old) {
    if (old.d !== l.d) {
      end.conflict = true;
      return;
    }
    // On the same ray the first crossing wins, including when two
    // collinear caps meet over a perpendicular run. Prefer that finite
    // crossing at a tie. Two different steps at a station are ambiguous.
    if (l.d !== a.d && (old.lo !== l.lo || old.hi !== l.hi)) end.conflict = true;
    const difference = old.hi - old.lo - (l.hi - l.lo);
    if (difference < 0 || (difference === 0 && (!old.mate || mate))) return;
  }
  chargeSteps(1);
  end.link = { ...l, partner: b.wall, mate };
}

/** Consider only actual open ends. A T already on an axis needs no link. */
function candidates(a: Run, b: Run): void {
  chargeSteps(a.tips.length);
  for (const end of a.tips) {
    const { t, dir, reach } = end;
    if (a.d !== b.d) {
      const gap = dir * (b.k - t);
      if (!spans(b, a.k) || gap < 0 || gap > reach + b.half) continue;
      if (gap === 0) end.joined = true;
      else offer(a, end, b, at(a, t), at(a, b.k));
      continue;
    }
    if (a.k === b.k && spans(b, t) && (dir > 0 ? b.hi > t : b.lo < t)) end.joined = true;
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

function supports(runs: Run[], edges: InputEdge[]): Refusal | undefined {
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
  chargeSteps(3 * runs.length);
  for (const run of runs) {
    for (const end of run.tips) {
      const l = end.link;
      if (!l || end.joined || end.conflict) continue;
      // Facing ends must agree. Emit the shared link only once. Without a
      // unique continuation a closed floor must still pass the axis proof.
      if (l.mate) {
        const back = l.mate.link;
        if (
          end.dir < 0 ||
          l.mate.joined ||
          l.mate.conflict ||
          !back ||
          back.d !== l.d ||
          back.lo !== l.lo ||
          back.hi !== l.hi
        )
          continue;
      }
      if (l.hi - l.lo > MAX) return { ok: false, reason: "range", wall: run.wall };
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
        cuts: [l.lo, l.hi],
      });
    }
  }
  return undefined;
}

type Ends = readonly (WallEnds | null | undefined)[] | null;

// The same closing rule as segmentsOfWall, on a read-only point list.
// A two-point wall stays open even with a close token.
const runCount = (w: EndWall): number => (w.closed && w.points.length > 2 ? w.points.length : w.points.length - 1);

function prepare(
  walls: readonly EndWall[],
  final: Ends | undefined,
  edges: InputEdge[],
  intern: CheckedPoints,
): Refusal | undefined {
  if (final && final.length !== walls.length) return { ok: false, reason: "shape" };
  let count = 0;
  const standing: EndWall[] = [];
  const indices: number[] = [];
  chargeSteps(walls.length);
  for (const [wall, w] of walls.entries()) {
    if (w.status === "demolish") continue;
    if (w.points.length < 2) return { ok: false, reason: "shape", wall };
    count += runCount(w);
    if (count > MAX_ROOM_WALL_EDGES) return { ok: false, reason: "limit", edges: count, wall };
    chargeSteps(2);
    standing.push(w);
    indices.push(wall);
  }

  // Count runs before building any. Pay for point reads, the two offset
  // sides (at most a face and two bevel edges per run per side), both caps,
  // and the segment, end and interner records inside the wall helpers.
  chargeSteps(128 * count);
  const points = new CheckedPoints();
  for (const [i, w] of standing.entries()) {
    const wall = indices[i]!;
    const reason = invalid(w.thickness) ?? invalid(w.thickness / 2);
    if (reason) return { ok: false, reason, wall };
    chargeSteps(8 * (w.arcs?.length ?? 0));
    if (w.thickness <= 0 || w.arcs?.some(Boolean)) return { ok: false, reason: "shape", wall };
    for (const p of w.points) {
      const problem = invalid(p.x) ?? invalid(p.y);
      if (problem) return { ok: false, reason: problem, wall };
      points.get(p);
      if (points.problem) return { ok: false, reason: points.problem, wall };
    }
    for (let j = 0; j < runCount(w); j++) {
      const a = w.points[j]!;
      const b = w.points[(j + 1) % w.points.length]!;
      if ((a.x === b.x) === (a.y === b.y)) return { ok: false, reason: "shape", wall };
      if (Math.abs(a.x - b.x) > MODEL_RANGE_MM || Math.abs(a.y - b.y) > MODEL_RANGE_MM)
        return { ok: false, reason: "range", wall };
    }
  }
  // Large cap scans and corner indices already pay internally. Include the
  // small linear-scan paths and their repeated tests here too.
  // Duplicate runs can leave the cap reader on its small-set path even
  // when the full input is larger than SCAN_SEGMENTS.
  if (final === undefined)
    chargeSteps(count * Math.min(count, CELL_FILL_READS) + 2 * Math.min(count, SCAN_SEGMENTS) ** 2);
  const local = final === undefined ? wallEndFaces(standing) : null;
  const runs: Run[] = [];
  for (const [i, w] of standing.entries()) {
    const wall = indices[i]!;
    const ends = final ? final[wall] : local?.[i];
    const via = (ends?.start?.via?.length ?? 0) + (ends?.end?.via?.length ?? 0);
    chargeSteps(8 * via);
    if (final) {
      for (const face of [ends?.start, ends?.end]) {
        if (!face) continue;
        for (const p of [face.plus, face.minus, ...(face.via ?? [])]) {
          const reason = invalid(p.x) ?? invalid(p.y);
          if (reason) return { ok: false, reason, wall };
        }
      }
    }
    const loops = wallBand(w, intern, undefined, ends ?? null);
    if (intern.problem) return { ok: false, reason: intern.problem, wall };
    if (!loops.length) return { ok: false, reason: "shape", wall };
    const n = runCount(w);
    const total = edges.length + n + loops.reduce((sum, loop) => sum + loop.length, 0);
    if (total > MAX_ROOM_WALL_EDGES) return { ok: false, reason: "limit", edges: total, wall };
    const band: InputEdge[] = [];
    for (const loop of loops) {
      let area = 0n;
      for (const e of loop) {
        if (e.t !== "line") return { ok: false, reason: "shape", wall };
        const a = scaled(e.a);
        const b = scaled(e.b);
        if ((a.x === b.x) === (a.y === b.y)) return { ok: false, reason: "shape", wall };
        const l = line(a, b);
        if (l.hi - l.lo > MAX) return { ok: false, reason: "range", wall };
        area += BigInt(a.x) * BigInt(b.y - a.y);
        chargeSteps(6);
        const edge = { ...l, wall, sign: Math.sign(b[l.d] - a[l.d]), cuts: [l.lo, l.hi] };
        band.push(edge);
        edges.push(edge);
      }
      if (!area) return { ok: false, reason: "shape", wall };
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
        tips.push({ t, dir, reach });
      };
      if (open && j === 0) tip(a[l.d], ends?.start);
      if (open && j === n - 1) tip(b[l.d], ends?.end);
      edges.push({ ...l, wall, sign: 0, cuts: [l.lo, l.hi] });
      runs.push({ ...l, half, wall, tips, band });
    }
  }
  return supports(runs, edges);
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
        a.cuts.push(lo, hi);
        b.cuts.push(lo, hi);
      } else if (spans(a, b.k) && spans(b, a.k)) {
        chargeSteps(10);
        const p = meetLines(at(a, a.lo), along(a), at(b, b.lo), along(b))!;
        if (a.sign && b.sign) {
          intern.get(mm(p));
          if (intern.problem) return { ok: false, reason: intern.problem, wall: a.wall };
        }
        a.cuts.push(p[a.d]);
        b.cuts.push(p[b.d]);
      }
    }
  }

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
    chargeSteps(sortSteps(cuts.length) + cuts.length);
    cuts.sort((a, b) => a - b);
    const dir = e.d === "x" ? 0 : 1;
    for (let i = 1; i < cuts.length; i++) {
      if (cuts[i - 1] === cuts[i]) continue;
      chargeSteps(12);
      const from = vertex(at(e, cuts[i - 1]!));
      const to = vertex(at(e, cuts[i]!));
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
  area: bigint;
  axis: Axis;
  multiple?: boolean;
  pinch?: boolean;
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

/** Least enclosing positive walk, using a half-open horizontal ray. A doubled
 * bridge contributes twice or not at all. No point queried here is on an edge. */
function locate(walks: Walk[], outside: Region, p: Point): Region {
  let best: Walk | undefined;
  chargeSteps(walks.length);
  for (const w of walks) {
    if (best && best.area <= w.area) continue;
    if (p.x < w.left || p.x > w.right || p.y < w.top || p.y > w.bottom) continue;
    chargeSteps(w.path.length);
    let inside = false;
    for (const { from, to } of w.path) {
      if (from.x > p.x && from.y > p.y !== to.y > p.y) inside = !inside;
    }
    if (inside) best = w;
  }
  return best ? best.path[0]!.region! : outside;
}

function regionsOf(halves: Half[], outside: Region, walks: Walk[]): Region[] {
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
  chargeSteps(2 * inner.length);
  for (const w of inner) {
    const { from, to } = w.path[0]!;
    const p = {
      x: (from.x + to.x) / 2 - Math.sign(to.y - from.y) / 4,
      y: (from.y + to.y) / 2 + Math.sign(to.x - from.x) / 4,
    };
    const region = locate(walks, outside, p);
    region.area += w.area;
    chargeSteps(3 * w.path.length);
    for (const e of w.path) {
      e.region = region;
      region.boundary.push(e);
    }
  }
  return regions;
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
function label(regions: Region[], halves: Half[]): number {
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
    const floor: Floor = { area: 0n, axis: start.axis! };
    start.floor = floor;
    const queue = [start];
    for (const r of queue) {
      chargeSteps(5 + 2 * r.boundary.length);
      floor.area += r.area;
      const axis = r.axis!;
      if (floor.axis !== axis) floor.multiple = true;
      if (axis.floor && axis.floor !== floor) axis.multiple = true;
      axis.floor = floor;
      for (const e of r.boundary) {
        const next = twin(e).region!;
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
    )
      floor.pinch = true;
  }
  return floors - 1; // exclude infinity
}

function outline(floor: Floor, seed: number): WallRoom | Refusal {
  const boundary = floor.axis.boundary;
  const shape = { ok: false, reason: "shape", seed } as const;
  if (floor.pinch || floor.multiple || floor.axis.multiple || !boundary.length) return shape;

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
    if (next.has(p)) return shape;
    next.set(p, e);
    if (p.y < start.y || (p.y === start.y && p.x < start.x)) start = p;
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
  if (maxX - minX > MAX || maxY - start.y > MAX) return { ok: false, reason: "range", seed };
  let p = start;
  let dir = -1;
  const poly: Point[] = [];
  chargeSteps(6 * boundary.length);
  do {
    const e = next.get(p);
    if (!e) return shape;
    next.delete(p);
    if (dir !== e.dir) poly.push(mm(p));
    dir = e.dir;
    p = e.to;
  } while (p !== start);
  if (next.size || poly.length < 4 || polygonSelfIntersects(poly)) return shape;
  chargeSteps(4 + contributors.size + sortSteps(contributors.size));
  return {
    at: mm({ x: minX, y: start.y }),
    size: { w: (maxX - minX) / SCALE, h: (maxY - start.y) / SCALE },
    ...(poly.length === 4 ? {} : { poly }),
    floorAreaMm2: Number(floor.area) / (SCALE * SCALE),
    walls: [...contributors].sort((a, b) => a - b),
  };
}

function solve(walls: readonly EndWall[], seeds: readonly Point[], ends?: Ends): RoomsFromWalls {
  const edges: InputEdge[] = [];
  const halves: Half[] = [];
  const intern = new CheckedPoints();
  const refused = prepare(walls, ends, edges, intern) ?? split(edges, intern, halves);
  if (refused) return refused;
  const outside: Region = { boundary: [], area: 0n };
  const walks: Walk[] = [];
  const regions = regionsOf(halves, outside, walks);
  markSolids(outside);
  const faces = label(regions, halves);

  const claims: Floor[] = [];
  for (const [seed, point] of seeds.entries()) {
    chargeSteps(3);
    const reason = invalid(point.x) ?? invalid(point.y);
    if (reason) return { ok: false, reason, seed };
    const p = scaled(point);
    chargeSteps(edges.length);
    for (const e of edges) {
      if (p[across(e.d)] === e.k && spans(e, p[e.d])) return { ok: false, reason: "wall", wall: e.wall, seed };
    }
    const r = locate(walks, outside, p);
    if (!r.floor) return { ok: false, reason: "wall", wall: r.winding!.keys().next().value, seed };
    if (r.floor === outside.floor) return { ok: false, reason: "outside", seed };
    if (r.floor.claim !== undefined) return { ok: false, reason: "duplicate", first: r.floor.claim, seed };
    chargeSteps(2);
    r.floor.claim = seed;
    claims.push(r.floor);
  }
  const rooms: WallRoom[] = [];
  chargeSteps(2 * claims.length);
  for (const [seed, floor] of claims.entries()) {
    if (floor.axis === outside.axis) return { ok: false, reason: "shape", seed };
    const room = outline(floor, seed);
    if ("reason" in room) return room;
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
 */
export function roomsFromWalls(walls: readonly EndWall[], seeds: readonly Point[], ends?: Ends): RoomsFromWalls {
  if (currentStepSite()) return solve(walls, seeds, ends);
  const result = withStepMeter(0, () => solve(walls, seeds, ends));
  return "value" in result ? result.value : { ok: false, reason: "steps" };
}
