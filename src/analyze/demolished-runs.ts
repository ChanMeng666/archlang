/**
 * The runs a `status demolish` wall leaves open between two rooms, as connectors (`openRunsOf`;
 * preview-and-remodel B3a, card RM9.543).
 *
 * Three steps, each on one line (or circle) of the plan at a time, because what a person passes is a gap
 * in the line and not the segments the wall that came out was drawn with:
 *
 *  1. Demolished segments on one line are gathered ({@link linesOf}); those of one thickness that
 *     touch or overlap are read as one length of wall ({@link lengthsOf}).
 *  2. Each length is cut at every room corner by it and at the faces of the walls that stay
 *     (`closedStretches`), so a piece faces at most one room on each side. A piece is kept when a room
 *     stands on EACH face of it, two different ones ({@link connectorFaces}); a demolished facade joins
 *     nothing, and a wall whose two faces are in one room joins nothing either.
 *  3. Pieces one after the other that join the same two rooms are one way through ({@link merged}):
 *     a sliver under {@link SLIVER_MM} between them does not part them, nor does an undrawn gap (an old
 *     doorway) with the same two rooms on its faces all along. A wall that stays in between does.
 *
 * Step meter (`MAX_EVAL_STEPS`, `src/expr.ts`): every read is charged before it is made. All the
 * storeys of a plan together have one total, `MAX_LINT_PLAN_STEPS` (`src/lint/plan-steps.ts`), of which
 * each has an equal share, as the route labels have theirs (`src/label-placement.ts`): so what a storey
 * reads depends on that storey alone, never on which one is asked first. A storey past its share has no
 * run at all and says why ({@link OpenRunsRead.stop}); a part of them would name some rooms as cut off.
 */

import type { Point } from "../ast.js";
import {
  distPointToWallSegment,
  segBox,
  segmentLength,
  segmentPointAlong,
  segmentsOfWall,
  type WallSegment,
} from "../geometry.js";
import { type Arc, arcAngleOffset, arcLength, polarPoint } from "../geometry/arc.js";
import { costedOverlapIndex, type GridBox } from "../geometry/grid-index.js";
import { polygonBounds } from "../geometry/polygon.js";
import { roomCorners } from "../geometry/room-ring.js";
import type { ResolvedPlan, RRoom } from "../ir.js";
import { maxOf, minOf } from "../many.js";
import { drawStorey, MAX_LINT_PLAN_STEPS, type StepStop } from "../lint/plan-steps.js";
import { charge } from "./ring-charge.js";
import {
  type AccessConnector,
  connectorFaces,
  faceConnection,
  type FaceReading,
  JAMB_PROBE_INSET_MM,
} from "./connectors.js";
import { closedAcross, partsOf, standsAcross, stationOn, type Stretch } from "./open-runs.js";
import { pointOnRoomEdge, roomBox, type RoomBox, roomRing } from "./rooms.js";

/** A run left open; its `openRun.between` is what every access graph reads. */
export type OpenRun = AccessConnector & { openRun: NonNullable<AccessConnector["openRun"]> };

/** What one storey's demolished walls leave open: every run, or none and which count stopped the reading. */
export interface OpenRunsRead {
  runs: readonly OpenRun[];
  stop?: StepStop;
  /** The evaluator steps it took. */
  spent: number;
}

/** Less than this (mm) between two pieces, or off a line, is how a plan was drawn, not a thing in it. */
const SLIVER_MM = 1;
/** Closer than this (mm) two stations are one: float noise. */
const TOUCH_MM = 1e-3;
/** An arc is not gathered past this much (radians) of its circle: its two ends would meet. */
const MAX_SWEEP_RAD = 1.9 * Math.PI;

/** Ring reads (`charge`, about 10 ns each) one room corner against one length is charged. */
const CORNER_READS = 4;
/** Ring reads one standing segment is charged for the parts it is drawn with past its ends (`partsOf`). */
const PART_READS = 100;
/** Ring reads one piece is charged beside what {@link connectorFaces} pays. */
const PIECE_READS = 100;

/** What each kind of run is read as here: a wall segment with no name. */
type Run = Pick<WallSegment, "a" | "b" | "arc" | "thickness">;

/** One demolished segment on its {@link Line}, in the walls' order. */
interface Member {
  seg: WallSegment;
  order: number;
  lo: number;
  hi: number;
  /** Does the segment run the way its line does? */
  forward: boolean;
}

/** The line or circle some demolished segments stand on, with stations (mm) along it. */
interface Line {
  /** Where `s` stands on it, or `null` when it is on another. */
  place(s: Run): Pick<Member, "lo" | "hi" | "forward"> | null;
  /** The stretch of it from `lo` to `hi`, as a run `thickness` thick. */
  cut(lo: number, hi: number, thickness: number): Run;
  /** The longest run it can hold. */
  most: number;
  members: Member[];
}

function straightLine(rep: Run): Line {
  const len = segmentLength(rep);
  const u = { x: (rep.b.x - rep.a.x) / len, y: (rep.b.y - rep.a.y) / len };
  const at = (s: number): Point => ({ x: rep.a.x + u.x * s, y: rep.a.y + u.y * s });
  const off = (p: Point): number => Math.abs((p.x - rep.a.x) * u.y - (p.y - rep.a.y) * u.x);
  const along = (p: Point): number => (p.x - rep.a.x) * u.x + (p.y - rep.a.y) * u.y;
  return {
    place(s) {
      if (s.arc || off(s.a) > SLIVER_MM || off(s.b) > SLIVER_MM) return null;
      const [p, q] = [along(s.a), along(s.b)];
      return { lo: Math.min(p, q), hi: Math.max(p, q), forward: p <= q };
    },
    cut: (lo, hi, thickness) => ({ a: at(lo), b: at(hi), thickness }),
    most: Infinity,
    members: [],
  };
}

function circleLine(arc: Arc): Line {
  const { center, r } = arc;
  const way = arc.sweep >= 0 ? 1 : -1;
  const whole = 2 * Math.PI * r;
  return {
    place(s) {
      const o = s.arc;
      if (!o || Math.hypot(o.center.x - center.x, o.center.y - center.y) > SLIVER_MM) return null;
      if (Math.abs(o.r - r) > SLIVER_MM) return null;
      const len = arcLength(o);
      const forward = o.sweep >= 0 === way > 0;
      const from = arcAngleOffset(arc, forward ? o.a : o.b) * r;
      // Of its places a whole turn apart, the one whose middle is nearest this arc's own.
      const turns = Math.round((from + len / 2 - arcLength(arc) / 2) / whole);
      return { lo: from - turns * whole, hi: from - turns * whole + len, forward };
    },
    cut(lo, hi, thickness) {
      const angle = (s: number): number => arc.start + (way * s) / r;
      const a = polarPoint(center, angle(lo), r);
      const b = polarPoint(center, angle(hi), r);
      return { a, b, arc: { center, r, a, b, start: angle(lo), sweep: (way * (hi - lo)) / r }, thickness };
    },
    most: MAX_SWEEP_RAD * r,
    members: [],
  };
}

/** The demolished segments gathered by the line each stands on, the longest naming the line. */
function linesOf(segs: readonly WallSegment[]): Line[] {
  const lines: Line[] = [];
  const longest = segs
    .map((seg, order) => ({ seg, order, len: segmentLength(seg) }))
    .filter((s) => s.len > 0)
    .sort((a, b) => b.len - a.len || a.order - b.order);
  for (const { seg, order } of longest) {
    charge(2 * lines.length);
    let line = lines.find((l) => l.place(seg) !== null);
    if (!line) {
      line = seg.arc ? circleLine(seg.arc) : straightLine(seg);
      lines.push(line);
    }
    line.members.push({ seg, order, ...line.place(seg)! });
  }
  return lines;
}

/** One length of demolished wall: a segment as it is drawn, or several that touch, on their line. */
interface Length {
  run: Run;
  lo: number;
  hi: number;
  /** The one segment that is the whole of it, when there is one. */
  whole?: Member;
}

function lengthsOf(line: Line): Length[] {
  const out: Length[] = [];
  const byThickness = new Map<number, Member[]>();
  for (const m of line.members) {
    const list = byThickness.get(m.seg.thickness);
    if (list) list.push(m);
    else byThickness.set(m.seg.thickness, [m]);
  }
  for (const [thickness, members] of byThickness) {
    members.sort((a, b) => a.lo - b.lo || a.order - b.order);
    for (let i = 0; i < members.length; ) {
      const lo = members[i]!.lo;
      let hi = members[i]!.hi;
      const from = i++;
      while (i < members.length && members[i]!.lo - hi <= SLIVER_MM) {
        const to = Math.max(hi, members[i]!.hi);
        if (to - lo > line.most) break;
        hi = to;
        i++;
      }
      let whole: Member | undefined;
      for (const m of members.slice(from, i))
        if (m.lo - lo <= TOUCH_MM && hi - m.hi <= TOUCH_MM && (!whole || m.order < whole.order)) whole = m;
      out.push(whole ? { run: whole.seg, lo, hi, whole } : { run: line.cut(lo, hi, thickness), lo, hi });
    }
  }
  return out;
}

/** A stretch that joins two rooms. `of` keeps the stations on one segment, unrounded, while it lies on one. */
interface Piece {
  lo: number;
  hi: number;
  thickness: number;
  between: [string, string];
  of?: { member: Member; from: number; to: number };
}

/** What {@link readRuns} reads the pieces against. */
interface Around {
  tol: number;
  rooms: Map<string, RoomBox>;
  /** The walls that stay across `run`, as stretches of it. */
  closed(run: Run): Stretch[];
  /** Does a wall that stays, as drawn, stand across any of `run`? */
  blocked(run: Run): boolean;
}

const grownBox = (s: Run, by: number): GridBox => {
  const b = segBox(s as WallSegment);
  return { minX: b.minX - by, minY: b.minY - by, maxX: b.maxX + by, maxY: b.maxY + by };
};

/** The two faces of a run between two stations, and the point between them. */
function facesOf(run: Run, from: number, to: number, rooms: Map<string, RoomBox>) {
  charge(PIECE_READS);
  const at = segmentPointAlong(run, (from + to) / 2);
  const host = { ...run, category: "", wallId: "" };
  return { at, faces: connectorFaces({ at, host, width: to - from, openRun: true }, rooms, charge)! };
}

/** The two rooms a piece joins, as any connector's faces are read ({@link faceConnection}), where each is alone on its face. */
function joined(run: Run, from: number, to: number, { rooms, tol }: Around): [string, string] | null {
  const { at, faces } = facesOf(run, from, to, rooms);
  if (faces.some((f) => f.cover.length > 1)) return null;
  // Nothing outdoors is joined: a run in a facade leads to no room on its outer face.
  const touches = (id: string): boolean => {
    const box = rooms.get(id)!;
    charge(roomRing(box).length);
    return pointOnRoomEdge(at, box, tol);
  };
  return faceConnection(faces, "", touches, rooms);
}

/** Is the gap between two pieces open, and the same way through as they are? */
function openBetween(line: Line, p: Piece, q: Piece, around: Around): boolean {
  const gap = q.lo - p.hi;
  if (gap <= TOUCH_MM) return true;
  const run = line.cut(p.hi, q.lo, Math.max(p.thickness, q.thickness));
  if (around.blocked(run)) return false;
  if (gap <= SLIVER_MM) return true;
  const length = gap - 2 * Math.min(JAMB_PROBE_INSET_MM, gap / 4);
  const all = (f: FaceReading, id: string): boolean => f.cover.length === 1 && f.cover[0]!.id === id;
  const { faces } = facesOf(run, 0, gap, around.rooms);
  const [a, b] = p.between;
  const [x, y] = faces;
  if (!(all(x, a) && all(y, b)) && !(all(x, b) && all(y, a))) return false;
  return faces.every((f) => f.cover[0]!.mm >= length - SLIVER_MM);
}

/** The pieces of one line with every two that are one way through made one. */
function merged(line: Line, pieces: Piece[], around: Around): Piece[] {
  const out: Piece[] = [];
  const last = new Map<string, Piece>();
  pieces.sort((a, b) => a.lo - b.lo || a.hi - b.hi);
  for (const q of pieces) {
    const key = JSON.stringify(q.between);
    const p = last.get(key);
    if (p && Math.max(p.hi, q.hi) - p.lo <= line.most && openBetween(line, p, q, around)) {
      p.of =
        p.of && p.of.member === q.of?.member
          ? { ...p.of, from: Math.min(p.of.from, q.of.from), to: Math.max(p.of.to, q.of.to) }
          : undefined;
      p.hi = Math.max(p.hi, q.hi);
      p.thickness = Math.max(p.thickness, q.thickness);
    } else {
      last.set(key, q);
      out.push(q);
    }
  }
  return out;
}

const tidy = (mm: number): number => Math.round(mm * 1e6) / 1e6;

/** A piece as the connector it is, named by the first wall it stood in, with its place in the walls' order. */
function connectorOf(line: Line, p: Piece): { run: OpenRun; order: number; station: number } {
  charge(line.members.length);
  const under = line.members.filter((m) => m.lo < p.hi - TOUCH_MM && m.hi > p.lo + TOUCH_MM);
  const first = under.reduce((a, b) => (b.order < a.order ? b : a));
  const { category, wallId } = first.seg;
  let host: Run = first.seg;
  let at: Point;
  let width: number;
  if (p.of) {
    host = p.of.member.seg;
    at = segmentPointAlong(host, (p.of.from + p.of.to) / 2);
    width = p.of.to - p.of.from;
  } else {
    const lo = minOf([p.lo, ...under.map((m) => m.lo)]);
    const hi = maxOf([p.hi, ...under.map((m) => m.hi)]);
    host = hi - lo <= line.most ? line.cut(lo, hi, p.thickness) : line.cut(p.lo, p.hi, p.thickness);
    at = segmentPointAlong(line.cut(p.lo, p.hi, p.thickness), (p.hi - p.lo) / 2);
    at = { x: tidy(at.x), y: tidy(at.y) };
    width = tidy(p.hi - p.lo);
  }
  const { a, b, arc, thickness } = host;
  return {
    run: {
      id: wallId,
      at,
      width,
      host: { a, b, ...(arc ? { arc } : {}), thickness, category, wallId },
      kind: "opening",
      openRun: { between: p.between },
    },
    order: first.order,
    station: first.forward ? p.lo - first.lo : first.hi - p.hi,
  };
}

function readRuns(ir: ResolvedPlan, demolished: readonly WallSegment[], tol: number): OpenRun[] {
  const elements = ir.elements.filter((e): e is RRoom => e.kind === "room");
  const rooms = new Map<string, RoomBox>(elements.map((r) => [r.id, roomBox(r)]));
  // A room's written corners, for a curve: its ring's points along the curve are no corner of it.
  const corners = elements.map(roomCorners);
  const rings = [...rooms.values()].map(roomRing);
  const count = [corners, rings].map((of) => of.reduce((n, ring) => n + ring.length, 0));
  const standing = ir.walls.flatMap(segmentsOfWall);
  const near = costedOverlapIndex(
    standing.map((s) => grownBox(s, s.thickness / 2)),
    charge,
  );
  charge(standing.length * PART_READS);
  const parts = ir.walls.flatMap(partsOf);
  const partsNear = costedOverlapIndex(
    parts.map((p): GridBox => {
      const b = polygonBounds(p);
      return { minX: b.x, minY: b.y, maxX: b.x + b.w, maxY: b.y + b.h };
    }),
    charge,
  );
  const across = (run: Run) => {
    const box = grownBox(run, Math.max(run.thickness, 1));
    return [near(box).map((i) => standing[i]!), partsNear(box).map((i) => parts[i]!)] as const;
  };
  const around: Around = {
    tol,
    rooms,
    closed: (run) => {
      const [segs, drawn] = across(run);
      return closedAcross(run, segs, drawn, SLIVER_MM);
    },
    blocked: (run) => {
      const [segs, drawn] = across(run);
      return standsAcross(run, segs, drawn);
    },
  };
  const found: ReturnType<typeof connectorOf>[] = [];
  for (const line of linesOf(demolished)) {
    const pieces: Piece[] = [];
    for (const { run, lo, hi, whole } of lengthsOf(line)) {
      const len = segmentLength(run);
      charge(count[run.arc ? 0 : 1]! * CORNER_READS);
      const reach = run.thickness / 2 + tol;
      const cuts = new Set<number>([0, len]);
      for (const ring of run.arc ? corners : rings)
        for (const v of ring) {
          const at = stationOn(run, v);
          if (at > 0 && at < len && distPointToWallSegment(v, run) <= reach) cuts.add(at);
        }
      const closed = around.closed(run);
      for (const [from, to] of closed) cuts.add(from).add(to);
      const ts = [...cuts].sort((p, q) => p - q);
      let shut = 0;
      for (let k = 0; k + 1 < ts.length; k++) {
        const [from, to] = [ts[k]!, ts[k + 1]!];
        while (shut < closed.length && closed[shut]![1] <= from) shut++;
        if (to - from < SLIVER_MM || (shut < closed.length && closed[shut]![0] <= from)) continue;
        const between = joined(run, from, to, around);
        if (!between) continue;
        const back = whole && !whole.forward;
        pieces.push({
          lo: back ? hi - to : lo + from,
          hi: back ? hi - from : lo + to,
          thickness: run.thickness,
          between,
          ...(whole ? { of: { member: whole, from, to } } : {}),
        });
      }
    }
    for (const p of merged(line, pieces, around)) found.push(connectorOf(line, p));
  }
  return found.sort((a, b) => a.order - b.order || a.station - b.station).map((f) => f.run);
}

const NONE: OpenRunsRead = { runs: [], spent: 0 };

/** Each resolved storey's {@link openRunsRead}, by tolerance: the access graph, the walk's entrances, the
 *  overlay and the lint rules each ask for it, and it is read off the storey alone. */
const cache = new WeakMap<ResolvedPlan, Map<number, OpenRunsRead>>();

/** What the storey's demolished walls leave open (this module's header). Nothing, at no cost, without one. */
export function openRunsRead(ir: ResolvedPlan, tol: number): OpenRunsRead {
  const demolished = (ir.drawn?.walls ?? []).filter((w) => w.status === "demolish");
  if (demolished.length === 0) return NONE;
  let byTol = cache.get(ir);
  if (!byTol) {
    byTol = new Map();
    cache.set(ir, byTol);
  }
  let read = byTol.get(tol);
  if (!read) {
    const share = { left: Math.floor(MAX_LINT_PLAN_STEPS / (ir._storeyCount ?? 1)) };
    const run = drawStorey(share, 0, () => readRuns(ir, demolished.flatMap(segmentsOfWall), tol));
    read = run.stop ? { runs: [], stop: run.stop, spent: run.spent } : { runs: run.value, spent: run.spent };
    byTol.set(tol, read);
  }
  return read;
}
