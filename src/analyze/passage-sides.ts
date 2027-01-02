/**
 * How close the walls and columns along a passage stand to each other (RM9.984): what the walk through a hall,
 * a corridor or an entry is held to. Read by the walking grid (`./nav-grid.ts`).
 *
 * The width of a passage is the widest circle that can be moved from one of its doorways to the next without
 * touching a wall or a column. Two sides hold it where they stand nearest each other, so a passage is read as the
 * shortest line between every two faces ({@link PassagePinch}), in closed form for straight and curved faces. A
 * person who crosses such a line passes between its two ends, so no walk over it is wider than the line is long;
 * and a passage that lets no wider circle through is closed off by lines no longer than that. The grid therefore
 * decides only WHICH lines a walk has to cross, never how long they are: a niche, or a narrow end nobody crosses,
 * holds nothing.
 *
 * What is not read: furniture, stairs, voids and fences; any room not used as a hall, a circulation space or an
 * entry; and the space between the two jambs of a doorway, or between the walls that stay where one came out,
 * whose own width holds the walk already.
 *
 * Pure, and counted: reads are paid for before they are made ({@link MAX_PASSAGE_READS}), and charged to the step
 * meter, {@link RING_READS_PER_STEP} to a step.
 */
import { chargeSteps } from "../expr.js";
import { segmentsOfWall, type WallSegment } from "../geometry.js";
import { type Arc, arcContainsRay, arcExtremes, arcPointAt, arcTangentAt } from "../geometry/arc.js";
import { type Edge, type EdgeLoop, edgeEnd, edgeStart, openingCut, PointInterner, wallBand } from "../geometry/band.js";
import {
  arcParamSigned,
  cross2,
  dot2,
  perp,
  rayCrossingArc,
  rayCrossingLine,
  splitArcYMonotone,
  sub2,
  subArc,
  unit2,
} from "../geometry/intersect.js";
import { crossPoints } from "../geometry/joinery.js";
import { RING_READS_PER_STEP } from "../geometry/polygon.js";
import type { BBox } from "../geometry/rect.js";
import type { Point } from "../ast.js";
import type { RDoor, ROpening, RWall } from "../ir.js";
import type { AccessConnector } from "./connectors.js";
import { pushAll } from "../many.js";

/** One side of a passage: a wall, or a column, by its index. */
export interface PassageSide {
  wall?: number;
  column?: number;
}

/** The doorway a jamb is of, and the middle of it. */
export interface Jamb {
  id: string;
  middle: Point;
}

/** The shortest line between two sides of a passage. */
export interface PassagePinch {
  width: number;
  from: Point;
  to: Point;
  sides: readonly [PassageSide, PassageSide];
  /** The line run on into the two sides, to the middle of the wall or column: on the grid it then leaves no cell
   *  beside a face to slip through. */
  ends: readonly [Point, Point];
  /** The run of wall or column face each side is on: the stretches a doorway leaves of one are the same run, and so
   *  are faces in one line that meet end to end, of one wall or of several ({@link runsOf}). At a corner, both runs. */
  faces: readonly [readonly string[], readonly string[]];
  /** The doorway each end stands at or beside the jamb of, where it does. */
  jambs: readonly [Jamb | undefined, Jamb | undefined];
}

/** No line longer than this is read, in millimetres: where the sides of a passage stand further apart, the walk reads
 *  the width of its doorways. */
export const MAX_PASSAGE_MM = 3000;

/** What one {@link PassageWork} may read of the sides of the passages. A count, never a time. */
export const MAX_PASSAGE_READS = 3_000_000;

/** The count of them: one for all the grids of a run. Every storey is read out of it once before any is read again with
 *  its doors wider (`readStoreysFirst`, `./nav-grid.ts`). */
export interface PassageWork {
  passageReads?: number;
}

/** Pays for reads out of the count, and as steps. Once it refuses, it refuses for good. */
export const passagePay =
  (work: PassageWork): ((n: number) => boolean) =>
  (n) => {
    const before = work.passageReads ?? 0;
    if (before + n > MAX_PASSAGE_READS) {
      work.passageReads = MAX_PASSAGE_READS;
      return false;
    }
    work.passageReads = before + n;
    chargeSteps(Math.floor((before + n) / RING_READS_PER_STEP) - Math.floor(before / RING_READS_PER_STEP));
    return true;
  };

interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** A face of a wall or column, its solid on the `perp` side of travel (`wallBand`'s orientation law). */
interface Face {
  e: Edge;
  box: Box;
  side: PassageSide;
  /** Its runs ({@link PassagePinch.faces}), before any doorway is cut in it. */
  runs: readonly string[];
  /** The runs of the faces that meet it at its two corners, as it is drawn. */
  corners: ReadonlyArray<readonly [Point, readonly string[]]>;
  /** The middle of the wall or column behind a point of the face. */
  core: (p: Point) => Point;
}

/** Faces this near touch: the walk does not go between them. */
const TOUCH_MM = 0.5;

/** How far across its wall a doorway's cut reaches past the two faces, so a face never runs along its edge. */
const CUT_OVER_MM = 0.02;

/** Two straight faces whose distance changes by less than this over the stretch they share are parallel. */
const LEVEL_MM = 0.05;

/** The widest turn one curved face is read in: past it a curve can come near another face in two places. */
const MAX_TURN = Math.PI / 4;

function boxOf(ps: readonly Point[]): Box {
  const b = {
    x0: Number.POSITIVE_INFINITY,
    y0: Number.POSITIVE_INFINITY,
    x1: Number.NEGATIVE_INFINITY,
    y1: Number.NEGATIVE_INFINITY,
  };
  for (const { x, y } of ps) {
    b.x0 = Math.min(b.x0, x);
    b.y0 = Math.min(b.y0, y);
    b.x1 = Math.max(b.x1, x);
    b.y1 = Math.max(b.y1, y);
  }
  return b;
}
const edgeBox = (e: Edge): Box =>
  e.t === "line"
    ? {
        x0: Math.min(e.a.x, e.b.x),
        y0: Math.min(e.a.y, e.b.y),
        x1: Math.max(e.a.x, e.b.x),
        y1: Math.max(e.a.y, e.b.y),
      }
    : boxOf(arcExtremes(e.arc));
const apart = (a: Box, b: Box, by: number): boolean =>
  a.x0 - b.x1 > by || b.x0 - a.x1 > by || a.y0 - b.y1 > by || b.y0 - a.y1 > by;

const along = (e: Edge, t: number): Point =>
  e.t === "arc" ? arcPointAt(e.arc, t) : { x: e.a.x + (e.b.x - e.a.x) * t, y: e.a.y + (e.b.y - e.a.y) * t };
const piece = (e: Edge, t0: number, t1: number): Edge =>
  e.t === "arc" ? { t: "arc", arc: subArc(e.arc, t0, t1) } : { t: "line", a: along(e, t0), b: along(e, t1) };

/** Where on `e` its point `p` is, from 0 to 1. */
function paramOf(e: Edge, p: Point): number {
  if (e.t === "arc") return arcParamSigned(e.arc, p);
  const d = sub2(e.b, e.a);
  return dot2(sub2(p, e.a), d) / (dot2(d, d) || 1);
}

/** Where the two edges meet, between the ends of both: `crossPoints` runs a line on past its ends. */
const meetings = (a: Edge, b: Edge): Point[] =>
  crossPoints(a, b).filter((p) =>
    [a, b].every((e) => {
      const t = paramOf(e, p);
      return t > -1e-9 && t < 1 + 1e-9;
    }),
  );

/** The point of `e` nearest to `p`. */
function nearestOn(e: Edge, p: Point): Point {
  if (e.t === "line") return along(e, Math.min(1, Math.max(0, paramOf(e, p))));
  const { arc } = e;
  if (arcContainsRay(arc, p)) {
    const d = unit2(sub2(p, arc.center));
    if (d.x !== 0 || d.y !== 0) return { x: arc.center.x + d.x * arc.r, y: arc.center.y + d.y * arc.r };
  }
  return Math.hypot(p.x - arc.a.x, p.y - arc.a.y) <= Math.hypot(p.x - arc.b.x, p.y - arc.b.y) ? arc.a : arc.b;
}

/** Is `p` in the doorway cut `loop`? */
function inCut(p: Point, loop: EdgeLoop): boolean {
  let turns = 0;
  for (const e of loop)
    if (e.t === "line") turns += rayCrossingLine(p, e.a, e.b);
    else for (const a of splitArcYMonotone(e.arc)) turns += rayCrossingArc(p, a);
  return turns !== 0;
}

interface Cut {
  door: Jamb;
  /** Its wall, by its index, and how far along it {@link jambAt} looks. */
  host: number;
  reach: number;
  loop: EdgeLoop;
  box: Box;
}

/** How far past a jamb the cells of a slanted doorway can stand in its wall, over the wall's thickness. */
const PAST_JAMB_MM = 300;

/** The nearest doorway of the same wall whose cells can stand about the point `p` of a face. */
function jambAt(p: Point, { wall }: PassageSide, cuts: readonly Cut[]): Jamb | undefined {
  let best: Jamb | undefined;
  let d = Number.POSITIVE_INFINITY;
  for (const { door, loop, box, host, reach } of cuts) {
    if (host !== wall || apart(box, { x0: p.x, y0: p.y, x1: p.x, y1: p.y }, reach)) continue;
    for (const e of loop) {
      const q = nearestOn(e, p);
      const g = Math.hypot(p.x - q.x, p.y - q.y);
      if (g <= reach && g < d) [best, d] = [door, g];
    }
  }
  return best;
}

/** A stretch a demolished wall leaves open, as {@link AccessConnector} gives it. */
export type RunGap = Pick<AccessConnector, "at" | "width" | "host">;

/** Is `p` where that wall stood, between the walls that stay? */
function inGap(p: Point, { at, width, host }: RunGap): boolean {
  if (!host) return false;
  const out = host.thickness / 2 + CUT_OVER_MM;
  if (!host.arc) {
    const d = unit2(sub2(host.b, host.a));
    const v = sub2(p, at);
    return Math.abs(dot2(v, d)) <= width / 2 + CUT_OVER_MM && Math.abs(cross2(d, v)) <= out;
  }
  // The line between two jambs on a curve cuts inside it, by the rise of its chord at the most.
  const { center, r } = host.arc;
  const rise = r - Math.sqrt(Math.max(0, r * r - (width * width) / 4));
  const off = Math.hypot(p.x - center.x, p.y - center.y) - r;
  return off <= out && off >= -out - rise && Math.hypot(p.x - at.x, p.y - at.y) <= width / 2 + out + rise;
}

/** `e` less what stands in a doorway: that is the doorway's to measure. */
function outside(e: Edge, cuts: readonly Cut[]): Edge[] {
  let rest = [e];
  const whole = edgeBox(e);
  for (const { loop, box } of cuts) {
    if (apart(whole, box, TOUCH_MM)) continue; // A piece of it is no nearer, to rounding.
    rest = rest.flatMap((x) => {
      if (apart(edgeBox(x), box, 0)) return [x];
      const ts = loop.flatMap((c) => meetings(x, c).map((p) => paramOf(x, p))).filter((t) => t > 1e-9 && t < 1 - 1e-9);
      const at = [0, ...ts.sort((a, b) => a - b), 1];
      return at.slice(1).flatMap((t1, i) => {
        const t0 = at[i]!;
        return t1 - t0 < 1e-9 || inCut(along(x, (t0 + t1) / 2), loop) ? [] : [piece(x, t0, t1)];
      });
    });
  }
  return rest;
}

/** The point of the arc `c` in the direction `d` from its centre, where its sweep reaches there. */
function onArc(c: Arc, d: Point): Point[] {
  const p = { x: c.center.x + d.x * c.r, y: c.center.y + d.y * c.r };
  return arcContainsRay(c, p) ? [p] : [];
}

type Curve = Extract<Edge, { t: "arc" }>;
type Line = Extract<Edge, { t: "line" }>;
const both = (d: Point): Point[] => [d, { x: -d.x, y: -d.y }];

/** Where a line is square to a curved face and a straight one. */
function squareToLine({ arc }: Curve, b: Line): Array<[Point, Point]> {
  const t = paramOf(b, arc.center);
  if (t < 0 || t > 1) return [];
  const q = along(b, t);
  return both(perp(unit2(sub2(b.b, b.a))))
    .flatMap((d) => onArc(arc, d))
    .map((p) => [p, q]);
}

/** The points where a line between two faces can be shortest with neither end at a face's end: square to both. */
function squareTo(a: Edge, b: Edge): Array<[Point, Point]> {
  if (a.t === "line") return b.t === "line" ? [] : squareToLine(b, a).map(([p, q]) => [q, p]);
  if (b.t === "line") return squareToLine(a, b);
  const { center, r } = a.arc;
  let u = unit2(sub2(b.arc.center, center));
  // About one centre every radius is square to both: the one through the middle of `a`.
  if (Math.hypot(b.arc.center.x - center.x, b.arc.center.y - center.y) < 1e-6 * r)
    u = unit2(sub2(arcPointAt(a.arc, 0.5), center));
  return both(u).flatMap((d) =>
    onArc(a.arc, d).flatMap((p) => both(u).flatMap((f) => onArc(b.arc, f).map((q): [Point, Point] => [p, q]))),
  );
}

/** Where two parallel straight faces stand across from each other: the middle of the stretch they share. */
function across(a: Edge, b: Edge): Array<[Point, Point]> {
  if (a.t !== "line" || b.t !== "line") return [];
  const d = unit2(sub2(a.b, a.a));
  const len = dot2(sub2(a.b, a.a), d);
  const [s, t] = [dot2(sub2(b.a, a.a), d), dot2(sub2(b.b, a.a), d)];
  const [lo, hi] = [Math.max(0, Math.min(s, t)), Math.min(len, Math.max(s, t))];
  if (!(hi > lo) || Math.abs(cross2(unit2(sub2(b.b, b.a)), d)) * (hi - lo) > LEVEL_MM) return [];
  const p = along(a, (lo + hi) / 2 / len);
  return [[p, nearestOn(b, p)]];
}

/** The shortest line between two faces, or `null` where they cross: two sides of one corner. */
function shortest(a: Edge, b: Edge): { p: Point; q: Point; d: number } | null {
  if (!apart(edgeBox(a), edgeBox(b), 0) && meetings(a, b).length > 0) return null;
  let best = { p: edgeStart(a), q: edgeStart(b), d: Number.POSITIVE_INFINITY };
  const ends = (x: Edge): Point[] => [edgeStart(x), edgeEnd(x)];
  // Parallel faces are as near all along: the middle first, and an end only where it is nearer.
  for (const [p, q, less] of [
    ...across(a, b).map(([p, q]) => [p, q, 0] as const),
    ...squareTo(a, b).map(([p, q]) => [p, q, 0] as const),
    ...ends(a).map((p) => [p, nearestOn(b, p), LEVEL_MM] as const),
    ...ends(b).map((q) => [nearestOn(a, q), q, LEVEL_MM] as const),
  ]) {
    const d = Math.hypot(p.x - q.x, p.y - q.y);
    if (d < best.d - (best.d === Number.POSITIVE_INFINITY ? 0 : less)) best = { p, q, d };
  }
  return best;
}

/** Does the face look towards `to` from its point `p`, and not through its own wall? */
function looksAt(f: Face, p: Point, to: Point): boolean {
  const travel = f.e.t === "arc" ? arcTangentAt(f.e.arc, p) : unit2(sub2(f.e.b, f.e.a));
  const solid = perp(travel);
  return solid.x * (to.x - p.x) + solid.y * (to.y - p.y) < -1e-6 * Math.hypot(to.x - p.x, to.y - p.y);
}

/** Is any of `g` on the open side of the straight face `f`? A curved face is not asked. */
function before({ e }: Face, g: Face): boolean {
  if (e.t === "arc" || g.e.t === "arc") return true;
  const solid = perp(sub2(e.b, e.a));
  return dot2(solid, sub2(g.e.a, e.a)) < 0 || dot2(solid, sub2(g.e.b, e.a)) < 0;
}

/** The runs at the point `p` of a face. */
const runsAt = ({ runs, corners }: Face, p: Point): string[] => [
  ...runs,
  ...corners.flatMap(([q, other]) => (Math.hypot(p.x - q.x, p.y - q.y) < TOUCH_MM ? other : [])),
];

/** A curved face in turns no wider than {@link MAX_TURN}. */
function turns(e: Edge): Edge[] {
  if (e.t === "line") return [e];
  const n = Math.max(1, Math.ceil(Math.abs(e.arc.sweep) / MAX_TURN - 1e-9));
  return Array.from({ length: n }, (_, i) => piece(e, i / n, (i + 1) / n));
}

/** `xs` in groups, in the order of `of`, wherever two that follow each other are further apart than `by`. */
function grouped<T>(xs: readonly T[], of: (x: T) => number, by: number): T[][] {
  const out: T[][] = [];
  let last = Number.NEGATIVE_INFINITY;
  for (const [v, x] of xs.map((x) => [of(x), x] as const).sort((a, b) => a[0] - b[0])) {
    if (v - last > by) out.push([]);
    out.at(-1)!.push(x);
    last = v;
  }
  return out;
}

/** A turn less than this (radians) is no corner: a slanted wall drawn in pieces, its points written in whole
 *  millimetres, turns a little at each. */
const SMOOTH = 0.01;

/** How far apart the lines of two such pieces may stand where they meet, and how far the radii and the centres of two
 *  pieces of one curve. */
const ROUNDED_MM = 1;
const ROUNDED_CURVE_MM = 2;

/** A face as it is drawn, before any doorway is cut in it. */
interface Band {
  e: Edge;
  name: string;
  /** The face it runs on into, by its index. */
  next: number;
  /** Of its wall. */
  thickness: number;
}

/** Do two straight faces with their solid on the same side run on into each other, or over each other? */
function runsOn(a: Line, b: Line): boolean {
  const d = unit2(sub2(a.b, a.a));
  const f = unit2(sub2(b.b, b.a));
  if (dot2(d, f) <= 0 || Math.abs(cross2(d, f)) > SMOOTH) return false;
  const len = dot2(sub2(a.b, a.a), d);
  const from = dot2(sub2(b.a, a.a), d);
  const to = dot2(sub2(b.b, a.a), d);
  const [lo, hi] = [Math.max(0, from), Math.min(len, to)];
  if (!(to > from) || lo > hi + TOUCH_MM) return false;
  return [lo, hi].every((at) => {
    const q = along(b, Math.min(1, Math.max(0, (at - from) / (to - from))));
    return Math.abs(cross2(d, sub2(q, a.a))) <= ROUNDED_MM;
  });
}

/** The names of each face's run: that of the first face of it. Faces in one line, or round one centre, are one run where
 *  they meet end to end or overlap, as two walls drawn end to end do by half their thickness; apart they are two. So is
 *  a curve with the straight tail its wall's square end leaves of it, and with no other straight: the arms either side
 *  of a bay with round corners are two places, and so are the crests of a wall that waves. A tail lying in a line that
 *  another wall draws has that line's name as well: the curve runs on from it there. `null` when `pay` refuses. */
function runsOf(edges: readonly Band[], pay: (reads: number) => boolean): string[][] | null {
  const first = edges.map((_, i) => i);
  const root = (i: number): number => {
    let at = i;
    while (first[at] !== at) at = first[at] = first[first[at]!]!;
    return at;
  };
  const join = (x: number, y: number): void => {
    const [a, b] = [root(x), root(y)];
    first[Math.max(a, b)] = Math.min(a, b);
  };
  const travel = (e: Edge, p: Point): Point => (e.t === "arc" ? arcTangentAt(e.arc, p) : unit2(sub2(e.b, e.a)));
  /** Does face `i` run on into its next without a corner? */
  const smooth = (i: number): boolean => {
    const [e, f] = [edges[i]!.e, edges[edges[i]!.next]!.e];
    const [p, q] = [edgeEnd(e), edgeStart(f)];
    const [u, v] = [travel(e, p), travel(f, q)];
    return Math.hypot(p.x - q.x, p.y - q.y) < TOUCH_MM && dot2(u, v) > 0 && Math.abs(cross2(u, v)) < SMOOTH;
  };
  const before = new Map(edges.map(({ next }, i) => [next, i]));
  /** The straight faces taken as the tail of a curve, each with the faces of the lines it lies in: it is its curve's, and
   *  joins neither those lines to the curve nor one curve to another. */
  const tails = new Map<number, number[]>();
  for (const [i, { e, next, thickness }] of edges.entries()) {
    const f = edges[next]!.e;
    if (e.t === f.t) continue;
    const tail = e.t === "line" ? e : (f as Line);
    if (Math.hypot(tail.b.x - tail.a.x, tail.b.y - tail.a.y) > thickness / 2 + TOUCH_MM || !smooth(i)) continue;
    // The tail stops at the corner of the wall's end. One that runs on there links two curves.
    const beyond = e.t === "line" ? before.get(i) : next;
    if (beyond !== undefined && smooth(beyond)) continue;
    join(i, next);
    tails.set(e.t === "line" ? i : next, []);
  }
  const lines = new Map<number, Line>();
  const arcs = new Map<number, Arc>();
  for (const [i, { e }] of edges.entries()) e.t === "line" ? lines.set(i, e) : arcs.set(i, e.arc);

  const turn = (i: number): number => {
    const { a, b } = lines.get(i)!;
    return Math.atan2(b.y - a.y, b.x - a.x);
  };
  const levels = grouped([...lines.keys()], turn, SMOOTH);
  // The last can lie across the half turn the angles start at from the first.
  if (levels.length > 1 && turn(levels[0]![0]!) + 2 * Math.PI - turn(levels.at(-1)!.at(-1)!) <= SMOOTH)
    pushAll(levels[0]!, levels.pop()!);
  for (const level of levels) {
    const { a, b } = lines.get(level[0]!)!;
    const d = unit2(sub2(b, a));
    // Two that meet are as far across the level as each other there: only those are compared.
    const spans = level
      .map((i) => {
        const [s, t] = [cross2(d, sub2(lines.get(i)!.a, a)), cross2(d, sub2(lines.get(i)!.b, a))];
        return { i, lo: Math.min(s, t) - ROUNDED_MM, hi: Math.max(s, t) + ROUNDED_MM };
      })
      .sort((x, y) => x.lo - y.lo);
    let open: typeof spans = [];
    for (const x of spans) {
      if (!pay(1 + open.length)) return null;
      open = open.filter(({ hi }) => hi >= x.lo);
      for (const y of open) {
        const [s, t] = [tails.get(x.i), tails.get(y.i)];
        if ((s && t) || !runsOn(lines.get(x.i)!, lines.get(y.i)!)) continue;
        if (s) s.push(y.i);
        else if (t) t.push(x.i);
        else join(x.i, y.i);
      }
      open.push(x);
    }
  }

  const from = (i: number): number => {
    const { a, b, center, sweep } = arcs.get(i)!;
    const at = sweep < 0 ? b : a;
    return Math.atan2(at.y - center.y, at.x - center.x);
  };
  const to = (i: number): number => from(i) + Math.abs(arcs.get(i)!.sweep);
  for (const r of grouped([...arcs.keys()], (i) => arcs.get(i)!.r, ROUNDED_CURVE_MM))
    for (const x of grouped(r, (i) => arcs.get(i)!.center.x, ROUNDED_CURVE_MM))
      for (const round of grouped(x, (i) => arcs.get(i)!.center.y, ROUNDED_CURVE_MM)) {
        const by = ROUNDED_CURVE_MM / arcs.get(round[0]!)!.r;
        const order = [...round].sort((i, j) => from(i) - from(j));
        let far = order[0]!;
        for (const i of order) {
          if (from(i) <= to(far) + by) join(far, i);
          if (to(i) > to(far)) far = i;
        }
        // The furthest can run on past the half turn the angles start at, into the first.
        if (to(far) - 2 * Math.PI >= from(order[0]!) - by) join(far, order[0]!);
      }
  return edges.map((_, i) => [...new Set([i, ...(tails.get(i) ?? [])].map((k) => edges[root(k)]!.name))]);
}

/** The point of a wall's centreline nearest to `p`. */
function onCentreline(segs: readonly WallSegment[], p: Point): Point {
  let best = p;
  let d = Number.POSITIVE_INFINITY;
  for (const s of segs) {
    const q = nearestOn(s.arc ? { t: "arc", arc: s.arc } : { t: "line", a: s.a, b: s.b }, p);
    const g = Math.hypot(p.x - q.x, p.y - q.y);
    if (g < d) [best, d] = [q, g];
  }
  return best;
}

const rank = ({ wall, column }: PassageSide): number => wall ?? Number.MAX_SAFE_INTEGER / 2 + column!;

/** The pairs of `faces`, in the order of `x0`, no further apart than `by` along x, or along y where those are fewer: so
 *  a plan costs the same whichever way it is turned. Each pair once, as the two places in `faces`, the lower first. */
function* pairsWithin(faces: readonly Face[], by: number): Generator<[number, number]> {
  const sweep = (lo: "x0" | "y0", hi: "x1" | "y1") => {
    const order = faces.map((_, i) => i);
    if (lo === "y0") order.sort((i, j) => faces[i]!.box.y0 - faces[j]!.box.y0);
    const starts = order.map((i) => faces[i]!.box[lo]);
    // Where the faces that start within reach of each one end, found without a visit to any of them.
    const ends = order.map((i, j) => {
      const reach = faces[i]!.box[hi] + by;
      let [a, b] = [j + 1, starts.length];
      while (a < b) {
        const m = (a + b) >> 1;
        if (starts[m]! <= reach) a = m + 1;
        else b = m;
      }
      return a;
    });
    return { order, ends, pairs: ends.reduce((n, end, j) => n + end - j - 1, 0) };
  };
  const [x, y] = [sweep("x0", "x1"), sweep("y0", "y1")];
  const { order, ends } = y.pairs < x.pairs ? y : x;
  for (const [j, i] of order.entries())
    for (let k = j + 1; k < ends[j]!; k++) yield i < order[k]! ? [i, order[k]!] : [order[k]!, i];
}

/** A passage: the box round its floor, and the widest walk over it that is asked for. */
export interface Passage {
  box: BBox;
  widest: number;
}

/**
 * The lines across the `passages`, each list in the passages' order, for lines shorter than its `widest`. `columns` are the parts of them no wall holds. `null` when `pay` refuses the work: a line not read is not
 * one that is not there.
 */
export function passagePinches(
  passages: readonly Passage[],
  walls: readonly RWall[],
  doorways: readonly (RDoor | ROpening)[],
  columns: readonly BBox[],
  pay: (reads: number) => boolean,
  gaps: readonly RunGap[] = [],
): PassagePinch[][] | null {
  if (passages.length === 0) return [];
  const round = passages.map(({ box: b, widest }) => ({
    x0: b.x - widest,
    y0: b.y - widest,
    x1: b.x + b.w + widest,
    y1: b.y + b.h + widest,
  }));
  const near = (b: Box, by = 0): boolean => round.some((r) => !apart(r, b, by));
  const points = walls.reduce((n, w) => n + w.points.length, 0);
  if (!pay((points + doorways.length + columns.length) * passages.length)) return null;

  // The walls that reach a passage, and the doorways cut in any of them.
  const held = walls.flatMap((w, wall) => {
    const h = w.thickness;
    const b = boxOf([...w.points, ...(w.arcs ?? []).flatMap((a) => (a ? arcExtremes(a) : []))]);
    return near({ x0: b.x0 - h, y0: b.y0 - h, x1: b.x1 + h, y1: b.y1 + h }) ? [{ w, wall }] : [];
  });
  const byId = new Map<string, typeof held>();
  for (const at of held) byId.set(at.w.id, [...(byId.get(at.w.id) ?? []), at]);
  const cuts: Cut[] = [];
  for (const o of doorways) {
    const host = o.host;
    const on = host && byId.get(host.wallId)?.find(({ w }) => w.points.length > host.index);
    if (!on) continue;
    const { w, wall } = on;
    if (!pay(8 * w.points.length)) return null;
    const loop = openingCut(
      w,
      { at: o.at, width: o.width, seg: host.index, ...(o.jambs ? { jambs: o.jambs } : {}) },
      new PointInterner(),
      w.thickness + 2 * CUT_OVER_MM,
    );
    if (loop && loop.length > 0)
      cuts.push({
        door: { id: o.id, middle: o.at },
        host: wall,
        reach: w.thickness + PAST_JAMB_MM,
        loop,
        box: boxOf(loop.flatMap((e) => (e.t === "line" ? [e.a, e.b] : arcExtremes(e.arc)))),
      });
  }

  const faces: Face[] = [];
  const bands: Array<Band & { wall: number; core: (p: Point) => Point }> = [];
  for (const { w, wall } of held) {
    if (!pay(8 * w.points.length * (1 + cuts.length + passages.length))) return null;
    const segs = segmentsOfWall(w);
    const core = (p: Point): Point => onCentreline(segs, p);
    const from = bands.length;
    for (const loop of wallBand(w, new PointInterner())) {
      const start = bands.length;
      for (const [i, e] of loop.entries())
        bands.push({
          e,
          name: `wall ${wall} ${bands.length - from}`,
          next: start + ((i + 1) % loop.length),
          thickness: w.thickness,
          wall,
          core,
        });
    }
  }
  if (!pay(bands.length * (4 + Math.ceil(Math.log2(bands.length + 1))))) return null;
  const runs = runsOf(bands, pay);
  if (!runs) return null;
  const previous = new Map(bands.map(({ next }, i) => [next, i]));
  for (const [i, { e, next, wall, core }] of bands.entries()) {
    const corners = [
      [edgeStart(e), runs[previous.get(i)!]!],
      [edgeEnd(e), runs[next]!],
    ] as const;
    for (const part of turns(e)) {
      if (!near(edgeBox(part), TOUCH_MM)) continue; // Nor is any piece of it.
      for (const x of outside(part, cuts)) {
        const box = edgeBox(x);
        if (near(box)) faces.push({ e: x, box, side: { wall }, runs: runs[i]!, corners, core });
      }
    }
  }
  columns.forEach((r, column) => {
    const [x1, y1] = [r.x + r.w, r.y + r.h];
    const ring = [
      { x: r.x, y: r.y },
      { x: x1, y: r.y },
      { x: x1, y: y1 },
      { x: r.x, y: y1 },
    ];
    const mid = { x: r.x + r.w / 2, y: r.y + r.h / 2 };
    ring.forEach((a, no) => {
      for (const x of outside({ t: "line", a, b: ring[(no + 1) % 4]! }, cuts)) {
        const box = edgeBox(x);
        if (near(box))
          faces.push({ e: x, box, side: { column }, runs: [`column ${column} ${no}`], corners: [], core: () => mid });
      }
    });
  });

  faces.sort((a, b) => a.box.x0 - b.box.x0);
  const out: PassagePinch[][] = [];
  for (const [i, { widest }] of passages.entries()) {
    if (!pay(faces.length)) return null;
    const mine = faces.filter((f) => !apart(f.box, round[i]!, 0));
    const lines: Array<{ at: [number, number]; line: PassagePinch }> = [];
    for (const pair of pairsWithin(mine, widest)) {
      if (!pay(1)) return null;
      const [a, b] = [mine[pair[0]]!, mine[pair[1]]!];
      if (apart(a.box, b.box, widest) || !before(a, b) || !before(b, a)) continue;
      if (!pay(16)) return null;
      const line = shortest(a.e, b.e);
      if (!line) continue;
      const { p, q, d } = line;
      if (!(d > TOUCH_MM && d < widest) || !looksAt(a, p, q) || !looksAt(b, q, p)) continue;
      // What runs from jamb to jamb is the doorway, whose own clear width the walk is held to already; and so
      // is the gap a demolished wall leaves (`open-run-widths.ts`).
      const mid = { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 };
      const at = { x0: mid.x, y0: mid.y, x1: mid.x, y1: mid.y };
      if (!pay(3 * cuts.length + gaps.length)) return null;
      if (cuts.some((c) => !apart(c.box, at, 0) && inCut(mid, c.loop)) || gaps.some((g) => inGap(mid, g))) continue;
      if (a.side.wall !== undefined && !pay(walls[a.side.wall]!.points.length)) return null;
      if (b.side.wall !== undefined && !pay(walls[b.side.wall]!.points.length)) return null;
      // Named in the order they are written, a column last, whichever way the plan is turned.
      const [f, g, from, to] = rank(a.side) <= rank(b.side) ? [a, b, p, q] : [b, a, q, p];
      const ends = [f.core(from), g.core(to)] as const;
      // Every grid marks the cells the line runs over, none of them under 100 mm.
      if (!pay(2 + Math.ceil(Math.hypot(ends[0].x - ends[1].x, ends[0].y - ends[1].y) / 50))) return null;
      lines.push({
        at: pair,
        line: {
          width: d,
          from,
          to,
          sides: [f.side, g.side],
          ends,
          faces: [runsAt(f, from), runsAt(g, to)],
          jambs: [jambAt(from, f.side, cuts), jambAt(to, g.side, cuts)],
        },
      });
    }
    // One order, whichever way the pairs were met.
    lines.sort((s, t) => s.at[0] - t.at[0] || s.at[1] - t.at[1]);
    out.push(lines.map((l) => l.line));
  }
  return out;
}
