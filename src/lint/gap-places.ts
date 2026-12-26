/**
 * **Which gaps the free ends of an open shell stand at** (`W_EXTERIOR_RING_OPEN`, card RM9.615). Pairing the ends by
 * nearness alone names stretches that are full of wall: an L-shaped attic's 900 mm gap read 2048 mm, from one end of a
 * wall to the other. So the gaps are read first, off the rooms left open, and the ends are given to them:
 *
 *  1. **An open run** is outline of those rooms that no exterior wall backs and no other of them faces, followed
 *     round corners and from room to room. Each run is one gap, however many walls end on it. Floor that is written
 *     in no room carries a gap on too: the runs round one stretch of it, with no exterior wall along it and no
 *     open-air ground on it, are one **group** ({@link acrossFloor}).
 *  2. An end belongs to the run it stands at, or to the first one its wall passes on the way back from the end (a
 *     gable carried on past the room). An end that stands at none and has floor on both sides of the line it
 *     points along is **inside**.
 *  3. The ends of one group pair with each other, the nearest first, and never along a stretch of wall. Ends inside pair with
 *     the end they point at, then with one they make a corner with. A run one end stands at, whose far side is a wall's face, is that end's alone.
 *  4. Pairs of one run on one line are one gap: a cross wall ending on the eaves does not cut them in two. The
 *     next free end along the open outline can belong to the same gap, as can an inside end that points out at one.
 *
 * Bounded: charged to the caller's step meter before each read. Every edge is read against every edge and exterior
 * segment once, every open piece against every other, a pair of ends against the segments only when neither is taken,
 * three sight lines from each piece that has something before it against every edge and segment and each other, and
 * every end against every other for the gaps those sight lines stop at.
 */

import { edgeWallCover } from "../analyze/edge-cover.js";
import { endsOfWall, type ShellEnd, WALL_BODY_SLACK_MM } from "../analyze/open-shell.js";
import { charge } from "../analyze/ring-charge.js";
import type { Point } from "../ast.js";
import { distPointToWallSegment, type WallSegment } from "../geometry.js";
import { distPointToSegment, pointInPolygon, polygonSignedArea2 } from "../geometry/polygon.js";
import { mergedLength } from "../geometry/rect.js";
import { pushAll } from "../many.js";

/** Float dust on whole-millimetre geometry (mm). */
const EPS = 1e-6;
/** The thickest wall the reading allows for: a room's edge may stand half of one off the wall's line (mm). */
const THICKEST_MM = 600;
/** An end this near an open run stands on it, whichever way it points: the stub of a cross wall can end 48 mm off (mm). */
const ON_MM = 1;
/** More wall than this along the line between two ends, and nothing is missing there (mm). */
const WALLED_MM = 2 * WALL_BODY_SLACK_MM;

/** A free end, with its place in source order. */
export type OrderedEnd = ShellEnd & { order: number };

/** The two outermost ends of a gap, then those between them on its line. */
export type GapEnds = [OrderedEnd, OrderedEnd, ...OrderedEnd[]];

/** One straight piece of an open run. */
interface Piece {
  a: Point;
  b: Point;
  room: number;
  run: number;
}

/** A straight stretch of a room's edge, the floor on the same side of every one. */
type Stretch = Pick<Piece, "a" | "b">;

const INSIDE = -1;
const LOOSE = -2;

/** What is known of the ends once the roofs are read. */
export interface RoofSays {
  /** Does the gap between these ends stay open? */
  open: (...es: ShellEnd[]) => boolean;
  /** Does the end meet the line of a roof? */
  reaches: (e: ShellEnd) => boolean;
  /** Does the roof line the end meets run along the whole of these points? */
  along: (e: ShellEnd, points: readonly Point[]) => boolean;
  /** Is the way from the end to this point, up to a wall's face, inside a house the roof closes? */
  indoors: (e: ShellEnd, to: Point) => boolean;
  /** Is this room, by its place in the list, left outside even with the roof? */
  left: (room: number) => boolean;
}

/** Other wall ends along the same open outline. Only the roof check needs to know
 * whether that outline leaves a straight line on the way to an end. */
export interface GapContinuation {
  ends: Point[];
  bends: boolean;
}

interface SettledGaps {
  gaps: GapEnds[];
  alone: OrderedEnd[];
  /** Continuations of a named gap, by its first end. */
  continuations: Map<OrderedEnd, GapContinuation>;
}

/** The gaps of a storey, before the roofs are read. */
export interface PlacedGaps {
  /** Whether there is anything to name; without, the ends stand at no gap this reading finds. */
  found: boolean;
  /** The gaps that stay: two or more ends each, the outermost two first, and the ends that stand at a gap alone. */
  settle: (roof: RoofSays) => SettledGaps;
}

const squared = (p: Point, q: Point): number => (p.x - q.x) * (p.x - q.x) + (p.y - q.y) * (p.y - q.y);

/** Which way each end's wall runs as it reaches the end; `null` for a curve. */
function headingOf({ wall, which }: ShellEnd): Point | null {
  const end = endsOfWall(wall)[which]!;
  if (wall.arcs?.[end.seg]) return null;
  const len = Math.hypot(end.e.x - end.from.x, end.e.y - end.from.y);
  return len > EPS ? { x: (end.e.x - end.from.x) / len, y: (end.e.y - end.from.y) / len } : null;
}

/** Where along the ray from `p` along `d` the piece is crossed, or `Infinity`. Its ends count, `slack` past them. */
function along(p: Point, d: Point, { a, b }: Pick<Piece, "a" | "b">, slack: number): number {
  const s = (a.x - p.x) * -d.y + (a.y - p.y) * d.x;
  const t = (b.x - p.x) * -d.y + (b.y - p.y) * d.x;
  if (Math.min(s, t) > slack || Math.max(s, t) < -slack) return Number.POSITIVE_INFINITY;
  const u = (a.x - p.x) * d.x + (a.y - p.y) * d.y;
  const v = (b.x - p.x) * d.x + (b.y - p.y) * d.y;
  const at = Math.abs(t - s) <= EPS ? Math.min(u, v) : u + ((v - u) * -s) / (t - s);
  return at >= -slack ? at : Number.POSITIVE_INFINITY;
}

/** The open runs of the rooms' outlines, as pieces (step 1 of the module header). `reach`: how far off a wall's line,
 *  or from the edge of the room beyond it, a room's edge may stand. */
function openRuns(
  rings: readonly (readonly Point[])[],
  segs: readonly WallSegment[],
  reach: number,
): { pieces: Piece[]; walled: Stretch[] } {
  const edges: Array<Piece & { len: number }> = [];
  rings.forEach((ring, room) => {
    charge(3 * ring.length);
    const turn = polygonSignedArea2(ring) < 0;
    for (let i = 0; i < ring.length; i++) {
      const [p, q] = [ring[i]!, ring[(i + 1) % ring.length]!];
      const len = Math.hypot(q.x - p.x, q.y - p.y);
      // Every room's floor on the same side of its edges.
      if (len > EPS) edges.push(turn ? { a: q, b: p, room, run: 0, len } : { a: p, b: q, room, run: 0, len });
    }
  });
  const straight = segs.filter((s) => !s.arc);
  const curved = segs.filter((s) => s.arc);
  const pieces: Piece[] = [];
  const walled: Stretch[] = [];
  for (const { a, b, room, len } of edges) {
    charge(2 * segs.length + edges.length);
    const [ux, uy] = [(b.x - a.x) / len, (b.y - a.y) / len];
    const taken = edgeWallCover(a, b, straight, 0, { halfGap: 0, slack: WALL_BODY_SLACK_MM });
    const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    if (
      curved.some((s) =>
        [a, mid, b].every((p) => distPointToWallSegment(p, s) <= s.thickness / 2 + WALL_BODY_SLACK_MM + EPS),
      )
    ) {
      walled.push({ a, b });
      continue;
    }
    const at = (t: number): Point => (t === 0 ? a : t === len ? b : { x: a.x + ux * t, y: a.y + uy * t });
    // Longer than a wall is thick: the cap of one that only comes to the edge is no wall along it.
    for (const [lo, hi] of taken)
      if (Math.min(hi, len) - Math.max(lo, 0) > 2 * reach)
        walled.push({ a: at(Math.max(lo, 0)), b: at(Math.min(hi, len)) });
    for (const o of edges) {
      // The edge of a room on the far side runs the other way, no further off than a wall between the two.
      if ((o.b.x - o.a.x) * ux + (o.b.y - o.a.y) * uy > -o.len * (1 - 1e-9)) continue;
      const off = (o.a.x - a.x) * uy - (o.a.y - a.y) * ux;
      if (off < -WALL_BODY_SLACK_MM - EPS || off > 2 * reach + EPS) continue;
      const lo = Math.max(0, (o.b.x - a.x) * ux + (o.b.y - a.y) * uy);
      const hi = Math.min(len, (o.a.x - a.x) * ux + (o.a.y - a.y) * uy);
      if (hi > lo) taken.push([lo, hi]);
    }
    charge(taken.length * (2 + Math.ceil(Math.log2(taken.length + 1))));
    taken.sort((s, t) => s[0] - t[0]);
    let from = 0;
    for (const [lo, hi] of [...taken, [len, len] as const]) {
      // A sliver at a corner is the walls' own bodies, and would join the runs either side of the corner.
      if (lo - from > Math.min(reach, len / 2)) pieces.push({ a: at(from), b: at(lo), room, run: pieces.length });
      from = Math.max(from, hi);
    }
  }
  // Pieces that touch, or stand no further apart than a wall between two rooms, are one run.
  charge(4 * pieces.length * pieces.length);
  const root = (i: number): number => {
    let r = i;
    while (pieces[r]!.run !== r) r = pieces[r]!.run;
    pieces[i]!.run = r;
    return r;
  };
  const near = 4 * reach * reach + EPS;
  for (let i = 0; i < pieces.length; i++)
    for (let j = 0; j < i; j++) {
      const [p, q] = [pieces[i]!, pieces[j]!];
      if ([p.a, p.b].some((v) => squared(v, q.a) <= near || squared(v, q.b) <= near)) {
        const [r, s] = [root(i), root(j)];
        pieces[Math.max(r, s)]!.run = Math.min(r, s);
      }
    }
  for (let i = 0; i < pieces.length; i++) root(i);
  return { pieces, walled };
}

/** What a look from `p` along `d` comes to first, how far off and which of `list`; `Infinity` and -1 for none.
 *  `face`: a stretch the look only runs along, edge on, is not seen. */
function firstOn(p: Point, d: Point, list: readonly Stretch[], face = false): { at: number; i: number } {
  const near = { at: Number.POSITIVE_INFINITY, i: -1 };
  for (let i = 0; i < list.length; i++) {
    const { a, b } = list[i]!;
    if (face && Math.abs((b.x - a.x) * d.y - (b.y - a.y) * d.x) <= EPS) continue;
    const at = along(p, d, list[i]!, 0);
    if (at > ON_MM && at < near.at) [near.at, near.i] = [at, i];
  }
  return near;
}

/** Which side of the line from `a` to `b` the point is on, by sign. */
const sideOf = (a: Point, b: Point, v: Point): number => (b.x - a.x) * (v.y - a.y) - (b.y - a.y) * (v.x - a.x);
/** Do the two stretches cross, each strictly between the other's ends? */
const cross = (p: Stretch, q: Stretch): boolean =>
  sideOf(p.a, p.b, q.a) * sideOf(p.a, p.b, q.b) < 0 && sideOf(q.a, q.b, p.a) * sideOf(q.a, q.b, p.b) < 0;

/** The sets of `n` things that have been joined, each by its lowest number. */
function joined(n: number): { root: (i: number) => number; join: (i: number, j: number) => void } {
  const up = Array.from({ length: n }, (_, i) => i);
  const root = (i: number): number => {
    let r = i;
    while (up[r] !== r) r = up[r]!;
    up[i] = r;
    return r;
  };
  const join = (i: number, j: number): void => {
    const [r, s] = [root(i), root(j)];
    up[Math.max(r, s)] = Math.min(r, s);
  };
  return { root, join };
}

/** The gaps as far as the ends alone tell. What is seen through one says nothing of the floor behind it. */
interface Mouths {
  /** Between two ends: nothing is seen past them. */
  across: readonly Stretch[];
  /** From an end no other matches, on to the wall it points at. It may be a stub that points across a hall, so it only
   *  stops the outdoors. */
  onward: readonly Stretch[];
}

/**
 * The group of each run, by the number of a run in it: runs joined over floor that is in no room. And the pieces
 * that stand on such floor (`indoor`), which are no part of the storey's outline; `between`: those whose floor has
 * more than one run on it. With one it may be the ground a gap looks over to the house next door.
 *
 * Each open piece, and each stretch of the rooms' edges an exterior wall backs (`backed`), looks straight out from
 * its middle and near both ends, as far as the first wall, room or open-air ground (`air`). Two that see each other,
 * or whose looks cross, stand round the same ground. That ground is floor, and the runs on it are joined, unless a
 * wall backs an edge on it (an exterior wall has the outdoors past it) or a look finds open-air ground. An open
 * piece's look that nothing stops is out of doors. A curved wall is read by its chord.
 *
 * No look goes through a gap ({@link Mouths}): a house may have a court before its door, with another room or a
 * porch beyond, and what stands there would make the hall behind the door outdoors.
 */
function acrossFloor(
  pieces: readonly Piece[],
  backed: readonly Stretch[],
  rings: readonly (readonly Point[])[],
  segs: readonly WallSegment[],
  air: readonly (readonly Point[])[],
  { across, onward }: Mouths,
  reach: number,
): { groupOf: (run: number) => number; indoor: Piece[]; between: Piece[] } {
  const runs = joined(pieces.length);
  const edges = (ring: readonly Point[]) => ring.map((a, i) => ({ a, b: ring[(i + 1) % ring.length]! }));
  const corners = [...rings, ...air].reduce((n, r) => n + r.length, 0);
  charge(4 * (corners + segs.length));
  const grounds = air.flatMap(edges);
  const solid = [...rings.flatMap(edges), ...segs];
  const [lo, hi] = [
    { x: Number.POSITIVE_INFINITY, y: Number.POSITIVE_INFINITY },
    { x: Number.NEGATIVE_INFINITY, y: Number.NEGATIVE_INFINITY },
  ];
  for (const { a, b } of solid)
    for (const p of [a, b]) {
      [lo.x, lo.y] = [Math.min(lo.x, p.x), Math.min(lo.y, p.y)];
      [hi.x, hi.y] = [Math.max(hi.x, p.x), Math.max(hi.y, p.y)];
    }
  const faces: Stretch[] = [...pieces, ...backed];
  const ground = joined(faces.length);
  const outdoors = new Set<number>();
  const looks: Array<Stretch & { of: number }> = [];
  faces.forEach(({ a, b }, of) => {
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    const out = { x: (b.y - a.y) / len, y: (a.x - b.x) / len };
    const furthest = (out.x > 0 ? hi.x : lo.x) * out.x + (out.y > 0 ? hi.y : lo.y) * out.y;
    // Nothing of the storey stands before it.
    if (a.x * out.x + a.y * out.y >= furthest - reach) return;
    // Past the wall that backs it, and past the edge of a room on that wall's far side.
    const off = of < pieces.length ? 0 : 2 * reach;
    const inset = Math.min(reach, len / 4) / len;
    for (const t of [inset, 0.5, 1 - inset]) {
      charge(2 * corners);
      const from = { x: a.x + (b.x - a.x) * t + out.x * off, y: a.y + (b.y - a.y) * t + out.y * off };
      const [x, y] = [from.x + out.x * ON_MM, from.y + out.y * ON_MM];
      if (off > 0 && rings.some((r) => pointInPolygon(x, y, r))) continue;
      charge(3 * (solid.length + grounds.length + faces.length + across.length + onward.length));
      const met = Math.min(firstOn(from, out, solid).at, firstOn(from, out, across).at);
      if (met === Number.POSITIVE_INFINITY && off === 0) continue;
      const stop = Math.min(met, hi.x - lo.x + hi.y - lo.y);
      // How far what it finds of the outdoors holds; and a backed edge finds nothing else.
      const told = Math.min(stop, firstOn(from, out, onward).at);
      if (firstOn(from, out, grounds).at < told || air.some((r) => pointInPolygon(x, y, r))) outdoors.add(of);
      const end = off > 0 ? told : stop;
      const seen = firstOn(from, out, faces, true);
      if (seen.at <= end + EPS) ground.join(of, seen.i);
      looks.push({ a: from, b: { x: from.x + out.x * end, y: from.y + out.y * end }, of });
      if (of >= pieces.length) outdoors.add(of);
    }
  });
  charge(4 * looks.length * looks.length);
  for (let i = 0; i < looks.length; i++)
    for (let j = 0; j < i; j++) if (cross(looks[i]!, looks[j]!)) ground.join(looks[i]!.of, looks[j]!.of);
  const outside = new Set([...outdoors].map(ground.root));
  const round = new Map<number, Set<Piece>>();
  for (const { of } of looks) {
    const on = ground.root(of);
    if (of < pieces.length && !outside.has(on)) round.set(on, (round.get(on) ?? new Set()).add(pieces[of]!));
  }
  const grouped = [...round.values()].map((on) => [...on]);
  const between = grouped.filter((on) => on.some((p) => p.run !== on[0]!.run));
  for (const on of between) for (const p of on) runs.join(on[0]!.run, p.run);
  return { groupOf: runs.root, indoor: grouped.flat(), between: between.flat() };
}

/** Follow the open outline in both directions to the nearest other wall end. The ends of
 * each piece are already ordered with the floor on the same side. At a fork, stop.
 * Check straightness only between the two projected ends. */
function gapContinuations(
  pieces: readonly Piece[],
  positions: ReadonlyMap<OrderedEnd, Piece>,
  pairs: ReadonlyMap<OrderedEnd, OrderedEnd>,
  singles: readonly OrderedEnd[],
): Map<OrderedEnd, GapContinuation> {
  const continuations = new Map<OrderedEnd, GapContinuation>();
  if (!singles.length || !pairs.size) return continuations;
  charge(2 * pieces.length + 2 * positions.size);
  const starts = new Map<string, Piece | null>();
  const stops = new Map<string, Piece | null>();
  const key = (p: Point) => `${p.x},${p.y}`;
  for (const piece of pieces) {
    const a = key(piece.a);
    const b = key(piece.b);
    starts.set(a, starts.has(a) ? null : piece);
    stops.set(b, stops.has(b) ? null : piece);
  }
  const on = new Map<Piece, OrderedEnd[]>();
  for (const [e, piece] of positions) {
    const row = on.get(piece) ?? [];
    row.push(e);
    on.set(piece, row);
  }
  function next(end: OrderedEnd, start: Piece, forward: boolean) {
    // Each piece has at most one predecessor and one successor. Even a loop visits each only once.
    charge(pieces.length + positions.size);
    let previous: Piece | undefined;
    let distance = 0;
    let turned = false;
    let p = start;
    do {
      const a = forward ? p.a : p.b;
      const b = forward ? p.b : p.a;
      const length2 = squared(a, b);
      const at = (v: Point) =>
        Math.max(0, Math.min(1, ((v.x - a.x) * (b.x - a.x) + (v.y - a.y) * (b.y - a.y)) / length2));
      const from = p === start ? at(end.at) : 0;
      let to = 1;
      let hit: OrderedEnd | undefined;
      for (const e of on.get(p) ?? []) {
        if (e === end) continue;
        const t = at(e.at);
        if (t >= from && t <= to) {
          hit = e;
          to = t;
        }
      }
      if (to > from) {
        distance += (to - from) * Math.sqrt(length2);
        if (previous && sideOf(previous.a, previous.b, a) !== sideOf(previous.a, previous.b, b)) turned = true;
        previous = p;
      }
      if (hit) return { distance, gap: pairs.get(hit), turned };
      const joint = key(b);
      if ((forward ? stops : starts).get(joint) !== p) return;
      const other = (forward ? starts : stops).get(joint);
      if (!other || other.run !== p.run) return;
      p = other;
    } while (p !== start);
  }
  for (const e of singles) {
    const p = positions.get(e)!;
    const a = next(e, p, true);
    const b = next(e, p, false);
    // Break ties in source order even under reflection. For the roof, a straight way
    // as short as a bent one still counts as straight.
    const nearest =
      a && b && a.distance === b.distance
        ? a.gap && b.gap && { gap: a.gap.order < b.gap.order ? a.gap : b.gap, turned: a.turned && b.turned }
        : !a || (b && b.distance < a.distance)
          ? b
          : a;
    if (!nearest?.gap) continue;
    const continuation: GapContinuation = continuations.get(nearest.gap) ?? { ends: [], bends: false };
    continuation.ends.push(e.at);
    continuation.bends ||= nearest.turned;
    continuations.set(nearest.gap, continuation);
  }
  return continuations;
}

/**
 * The gaps `ends` stand at, in the outlines (`rings`) of the rooms left open. `straight`: which shells are one straight
 * line, whose two ends are its length and never a gap. `segs`: the exterior walls'. `air`: the outlines of the
 * open-air ground. Charged as it is asked.
 */
export function placeGaps(
  ends: readonly OrderedEnd[],
  straight: readonly boolean[],
  rings: readonly (readonly Point[])[],
  segs: readonly WallSegment[],
  air: readonly (readonly Point[])[],
): PlacedGaps {
  const reach = segs.reduce((m, s) => Math.max(m, Math.min(s.thickness, THICKEST_MM)), 0) / 2 + WALL_BODY_SLACK_MM;
  const { pieces, walled: backed } = openRuns(rings, segs, reach);
  const flat = segs.filter((s) => !s.arc);
  const corners = rings.reduce((n, r) => n + r.length, 0);
  const headings = ends.map(headingOf);
  /** Does wall already stand along the line between the two? */
  const walled = (p: Point, q: Point): boolean => {
    charge(2 * flat.length);
    return mergedLength(edgeWallCover(p, q, flat, 0, { halfGap: 0, slack: WALL_BODY_SLACK_MM })) > WALLED_MM;
  };
  /** The parts of the line between the two that run along these pieces: how far from `p` each starts and stops. */
  const alongside = (list: readonly Stretch[], p: Point, q: Point): Array<{ from: number; to: number }> => {
    charge(4 * list.length);
    const len = Math.sqrt(squared(p, q)) || 1;
    const [ux, uy] = [(q.x - p.x) / len, (q.y - p.y) / len];
    const parts: Array<{ from: number; to: number }> = [];
    for (const { a, b } of list) {
      if (Math.abs((a.x - p.x) * uy - (a.y - p.y) * ux) > 1.5 * reach) continue;
      if (Math.abs((b.x - p.x) * uy - (b.y - p.y) * ux) > 1.5 * reach) continue;
      const [s, t] = [(a.x - p.x) * ux + (a.y - p.y) * uy, (b.x - p.x) * ux + (b.y - p.y) * uy];
      const [from, to] = [Math.max(0, Math.min(s, t)), Math.min(len, Math.max(s, t))];
      if (to > from) parts.push({ from, to });
    }
    return parts;
  };
  /** Do rooms stand all along the line between the two, but for the walls at its ends and between them? */
  const lined = (p: Point, q: Point): boolean => {
    const parts = alongside(pieces, p, q);
    charge(parts.length * Math.ceil(Math.log2(parts.length + 1)));
    parts.sort((s, t) => s.from - t.from);
    let at = -reach;
    for (const { from, to } of parts) {
      if (from > at + 2 * reach + EPS) return false;
      at = Math.max(at, to);
    }
    return at >= Math.sqrt(squared(p, q)) - reach - EPS;
  };
  /** Does a wall cross the line between the two? */
  const crossed = (p: Point, q: Point): boolean => {
    charge(flat.length);
    return flat.some((s) => cross(s, { a: p, b: q }));
  };
  /** Does the wall of end `k`, carried straight on, reach `to` within its own body? */
  const pointsAt = (k: number, to: Point): boolean => {
    const [d, from] = [headings[k], ends[k]!.at];
    if (!d) return false;
    const [x, y] = [to.x - from.x, to.y - from.y];
    return x * d.x + y * d.y > EPS && Math.abs(x * d.y - y * d.x) <= ends[k]!.wall.thickness / 2 + EPS;
  };

  /** {@link Mouths}: an end and the next one it points at, or the next one beside it that runs out to the same line
   *  across them, nearest first. Not the open side of rooms, which hides nothing behind it. */
  const mouths = (): Mouths => {
    const [across, onward]: [Stretch[], Stretch[]] = [[], []];
    const near: Array<{ j: number; k: number; d2: number }> = [];
    charge(8 * ends.length * ends.length);
    headings.forEach((d, k) => {
      if (!d) return;
      const p = ends[k]!.at;
      // Ahead, and to either side.
      const next = [0, 1, 2].map(() => ({ j: -1, d2: Number.POSITIVE_INFINITY }));
      ends.forEach(({ at: q }, j) => {
        const [h, x, y] = [headings[j], q.x - p.x, q.y - p.y];
        const abreast = h && d.x * h.x + d.y * h.y > 1 - 1e-6 && Math.abs(x * d.x + y * d.y) <= ends[k]!.wall.thickness;
        const way = pointsAt(k, q) ? 0 : abreast ? (x * d.y - y * d.x > 0 ? 1 : 2) : -1;
        const d2 = x * x + y * y;
        if (j !== k && way >= 0 && d2 < next[way]!.d2) next[way] = { j, d2 };
      });
      for (const { j, d2 } of next) if (j >= 0) near.push({ j: Math.min(j, k), k: Math.max(j, k), d2 });
    });
    charge(near.length * Math.ceil(Math.log2(near.length + 1)));
    near.sort((p, q) => p.d2 - q.d2 || p.j - q.j || p.k - q.k);
    const met = new Set<number>();
    for (const { j, k } of near) {
      if (met.has(j) || met.has(k)) continue;
      const [a, b] = [ends[j]!.at, ends[k]!.at];
      if (lined(a, b) || walled(a, b) || crossed(a, b)) continue;
      met.add(j).add(k);
      across.push({ a, b });
    }
    ends.forEach((e, k) => {
      const d = headings[k];
      if (met.has(k) || !d) return;
      charge(4 * flat.length);
      const slack = e.wall.thickness / 2;
      let far = Number.POSITIVE_INFINITY;
      for (const w of flat) if (w.wallId !== e.wall.id) far = Math.min(far, along(e.at, d, w, slack));
      if (far > EPS && far < Number.POSITIVE_INFINITY)
        onward.push({ a: e.at, b: { x: e.at.x + d.x * far, y: e.at.y + d.y * far } });
    });
    return { across, onward };
  };
  const { groupOf, indoor, between } = acrossFloor(pieces, backed, rings, segs, air, mouths(), reach);
  /** Does the line between the two run along the edge of a room and floor that is in none? */
  const inside = (e: ShellEnd, f: ShellEnd): boolean =>
    alongside(indoor, e.at, f.at).some(({ from, to }) => to - from > 4 * reach);

  /** Is there floor here: a room, or, from its edge on, floor that is in none? */
  const floorAt = (x: number, y: number): boolean =>
    rings.some((r) => pointInPolygon(x, y, r)) ||
    between.some(({ a, b }) => {
      const at = (x - a.x) * (b.x - a.x) + (y - a.y) * (b.y - a.y);
      return at >= 0 && at <= squared(a, b) && distPointToSegment({ x, y }, a, b) <= 1.5 * reach;
    });
  const floorEdge = new Set(between);

  charge(ends.length);
  const positions = new Map<OrderedEnd, Piece>();
  /** The run an end belongs to (step 2). */
  const runOf = ends.map((e, k): number => {
    charge(2 * corners + 2 * pieces.length + 2 * between.length);
    const [d, h] = [headings[k], e.wall.thickness / 2 + WALL_BODY_SLACK_MM];
    if (d) {
      const [x, y] = [e.at.x + d.x * h, e.at.y + d.y * h];
      const onRun = pieces.some((p) => !floorEdge.has(p) && distPointToSegment(e.at, p.a, p.b) <= ON_MM);
      if (!onRun && floorAt(x - d.y * h, y + d.x * h) && floorAt(x + d.y * h, y - d.x * h)) return INSIDE;
    }
    let best: { piece: Piece; off: number } | undefined;
    const take = (from: readonly Piece[], within: number): void => {
      for (const p of from) {
        const off = distPointToSegment(e.at, p.a, p.b);
        if (off <= within && (!best || off < best.off - EPS)) best = { piece: p, off };
      }
    };
    take(pieces, 1.5 * reach);
    const pts = e.which === 0 ? e.wall.points : [...e.wall.points].reverse();
    for (let i = 1; !best && i < pts.length; i++) {
      charge(4 * pieces.length);
      const [p, q] = [pts[i - 1]!, pts[i]!];
      take(
        pieces.filter(({ a, b }) => Math.min(distPointToSegment(a, p, q), distPointToSegment(b, p, q)) <= reach),
        Number.POSITIVE_INFINITY,
      );
    }
    if (!best) return LOOSE;
    positions.set(e, best.piece);
    return best.piece.run;
  });

  /** The corner two walls make when both run straight on, ahead of each. */
  const cornerOf = (j: number, k: number): Point | undefined => {
    const [p, q, d, h] = [ends[j]!.at, ends[k]!.at, headings[j], headings[k]];
    const turn = d && h ? d.x * h.y - d.y * h.x : 0;
    if (!d || !h || Math.abs(turn) < 1e-3) return;
    const [x, y] = [q.x - p.x, q.y - p.y];
    const [t, u] = [(x * h.y - y * h.x) / turn, (x * d.y - y * d.x) / turn];
    return t > EPS && u > EPS ? { x: p.x + d.x * t, y: p.y + d.y * t } : undefined;
  };

  // Step 3. Squared distances, so a turn or a mirror of the plan cannot change a tie; ties fall to source order.
  const taken = new Set<number>();
  const pairs: Array<[number, number]> = [];
  const pairUp = (ks: readonly number[], fits: (a: number, b: number) => boolean): void => {
    charge(ks.length * ks.length);
    const near: Array<{ a: number; b: number; d2: number; over: number }> = [];
    ks.forEach((a, i) => {
      for (const b of ks.slice(i + 1)) {
        const [p, q] = [ends[a]!, ends[b]!];
        if (p.wall.id === q.wall.id && straight[p.shell]) continue;
        near.push({ a, b, d2: squared(p.at, q.at), over: Number(runOf[a] !== runOf[b]) });
      }
    });
    charge(near.length * Math.ceil(Math.log2(near.length + 1)));
    near.sort((p, q) => p.d2 - q.d2 || p.over - q.over || p.a - q.a || p.b - q.b);
    for (const { a, b } of near) {
      if (taken.has(a) || taken.has(b) || !fits(a, b) || walled(ends[a]!.at, ends[b]!.at)) continue;
      taken.add(a).add(b);
      pairs.push([a, b]);
    }
  };
  const inGroup = runOf.map((run) => (run >= 0 ? groupOf(run) : run));
  const byGroup = new Map<number, number[]>();
  inGroup.forEach((group, k) => {
    const key = Math.max(group, INSIDE);
    const known = byGroup.get(key);
    if (known) known.push(k);
    else byGroup.set(key, [k]);
  });
  const inner = byGroup.get(INSIDE) ?? [];
  const free = (a: number, b: number): boolean => !crossed(ends[a]!.at, ends[b]!.at);
  const clear = (a: number, b: number): boolean => runOf[a] === runOf[b] || free(a, b);
  for (const [group, ks] of byGroup) {
    if (group === INSIDE) continue;
    // No wall is missing between a room and floor that is in none, but one shell's own two ends may be closed there (a
    // shed with its open side to another), and so may ends that found no other.
    pairUp(ks, (a, b) => (ends[a]!.shell === ends[b]!.shell || !inside(ends[a]!, ends[b]!)) && clear(a, b));
    if (indoor.length)
      pairUp(
        ks.filter((k) => !taken.has(k)),
        clear,
      );
  }
  pairUp(inner, (a, b) => pointsAt(a, ends[b]!.at) && pointsAt(b, ends[a]!.at) && free(a, b));
  const rest = (): number[] => inner.filter((k) => !taken.has(k));
  pairUp(rest(), (a, b) => (pointsAt(a, ends[b]!.at) || pointsAt(b, ends[a]!.at)) && free(a, b));
  pairUp(rest(), (a, b) => {
    const at = cornerOf(a, b);
    charge(flat.length);
    // A corner some wall already stands at is where each of the two gaps ends.
    if (!at || flat.some((s) => distPointToSegment(at, s.a, s.b) <= s.thickness / 2)) return false;
    return !crossed(ends[a]!.at, at) && !crossed(ends[b]!.at, at);
  });

  charge(ends.length * ends.length);
  /** The ends no other was found for. Of a straight wall with both ends at one run, nothing says which is wrong. */
  const single = ends.flatMap((e, k) => {
    if (taken.has(k) || (runOf[k] === LOOSE && straight[e.shell])) return [];
    const same = straight[e.shell] && ends.some((o, j) => j !== k && o.shell === e.shell && inGroup[j] === inGroup[k]);
    return same && runOf[k] !== INSIDE ? [] : [k];
  });

  const settle = ({ open, reaches, along: onRoof, indoors, left }: RoofSays): SettledGaps => {
    const stay = pairs.filter(([a, b]) => open(ends[a]!, ends[b]!));
    const kept = new Set(stay);
    const dropped = new Set(pairs.filter((p) => !kept.has(p)).flat());
    const named = new Set(stay.flatMap(([a, b]) => [runOf[a]!, runOf[b]!]).filter((run) => run >= 0));
    const used = new Set<number>();
    const gaps: GapEnds[] = [];
    charge(2 * stay.length + 4 * single.length);
    const paired = new Map<OrderedEnd, OrderedEnd>();
    const unmatched: OrderedEnd[] = [];
    for (const [a, b] of stay) {
      if (used.has(a)) continue;
      used.add(a).add(b);
      let [lo, hi] = [a, b];
      const more: number[] = [];
      const group = inGroup[a]!;
      if (group >= 0) {
        // Step 4: on past each side of the gap, to the next end of the group on the same line.
        const [p, q] = [ends[a]!.at, ends[b]!.at];
        const len = Math.sqrt(squared(p, q));
        const at = ({ x, y }: Point): number => ((x - p.x) * (q.x - p.x) + (y - p.y) * (q.y - p.y)) / (len || 1);
        const off = ({ x, y }: Point): number =>
          Math.abs((x - p.x) * (q.y - p.y) - (y - p.y) * (q.x - p.x)) / (len || 1);
        charge(8 * byGroup.get(group)!.length + 2 * stay.length);
        const line = byGroup
          .get(group)!
          .filter((k) => !used.has(k) && !dropped.has(k) && off(ends[k]!.at) <= WALL_BODY_SLACK_MM)
          .sort((j, k) => at(ends[j]!.at) - at(ends[k]!.at) || j - k);
        const joins = (j: number, k: number): boolean =>
          !walled(ends[j]!.at, ends[k]!.at) && !inside(ends[j]!, ends[k]!);
        const chain = [a, b];
        for (const k of line.filter((k) => at(ends[k]!.at) > len)) {
          if (!joins(chain.at(-1)!, k)) break;
          chain.push(k);
        }
        for (const k of line.filter((k) => at(ends[k]!.at) < 0).reverse()) {
          if (!joins(chain[0]!, k)) break;
          chain.unshift(k);
        }
        for (const k of chain) used.add(k);
        // Where a roof comes down on part of it, only the rest is named.
        const roofed = chain.slice(1).map((k, i) => reaches(ends[k]!) && reaches(ends[chain[i]!]!));
        const [from, to] = roofed.includes(false)
          ? [roofed.indexOf(false), roofed.lastIndexOf(false) + 1]
          : [0, chain.length - 1];
        [lo, hi] = [chain[from]!, chain[to]!];
        pushAll(more, chain.slice(from + 1, to));
        // A pair the gap ran into may have its other end off the line: that end's gap turns the corner from this one.
        for (const [j, k] of stay) if (used.has(j) !== used.has(k)) used.add(j).add(k);
      }
      const inOrder = (ks: number[]) => ks.map((k) => ends[k]!).sort((p, q) => p.order - q.order);
      const [first, second] = inOrder([lo, hi]);
      const gap: GapEnds = [first!, second!, ...inOrder(more)];
      gaps.push(gap);
      if (single.length && runOf[lo] === runOf[hi]) paired.set(first!, first!).set(second!, first!);
    }
    const alone: OrderedEnd[] = [];
    const last = [...single].sort((j, k) => Number(runOf[j] === INSIDE) - Number(runOf[k] === INSIDE) || j - k);
    for (const k of last) {
      const [run, e] = [runOf[k]!, ends[k]!];
      if (!open(e)) continue;
      if (run >= 0) {
        if (named.has(run)) {
          if (!used.has(k)) unmatched.push(e);
          continue;
        }
        charge(2 * pieces.length);
        const own = pieces.filter((p) => groupOf(p.run) === inGroup[k]);
        if (!own.some((p) => left(p.room))) continue;
        // From a straight wall's end to a wall's face, all along the eaves: the roof closes it.
        const eaves =
          straight[e.shell] &&
          onRoof(
            e,
            own.flatMap((p) => [p.a, p.b]),
          );
        if (eaves) continue;
        named.add(run);
      } else if (run === INSIDE && headings[k]) {
        charge(4 * (pieces.length + flat.length));
        const slack = e.wall.thickness / 2;
        let out: { run: number; far: number } | undefined;
        for (const p of pieces) {
          const far = along(e.at, headings[k]!, p, slack);
          if (far < (out?.far ?? Number.POSITIVE_INFINITY)) out = { run: p.run, far };
        }
        const wall = flat.reduce(
          (m, w) => (w.wallId === e.wall.id ? m : Math.min(m, along(e.at, headings[k]!, w, slack))),
          Number.POSITIVE_INFINITY,
        );
        const h = headings[k]!;
        if (wall <= (out?.far ?? Number.POSITIVE_INFINITY) - slack) {
          if (wall < Number.POSITIVE_INFINITY && indoors(e, { x: e.at.x + h.x * wall, y: e.at.y + h.y * wall }))
            continue;
          // Out at a gap already named, with no wall before it: one gap.
        } else if (out && named.has(out.run)) continue;
        charge(4 * gaps.length);
        if (gaps.some(([p, q]) => along(e.at, h, { a: p.at, b: q.at }, slack) < wall)) continue;
      }
      alone.push(e);
    }
    return {
      continuations: gapContinuations(pieces, positions, paired, unmatched),
      gaps: gaps.sort((p, q) => p[0]!.order - q[0]!.order || p[1]!.order - q[1]!.order),
      alone: alone.sort((p, q) => p.order - q.order),
    };
  };
  return { found: pairs.length + single.length > 0, settle };
}
