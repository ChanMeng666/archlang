/**
 * **Which gaps the free ends of an open shell stand at** (`W_EXTERIOR_RING_OPEN`, card RM9.615). Pairing the ends by
 * nearness alone names stretches that are full of wall: an L-shaped attic's 900 mm gap read 2048 mm, from one end of a
 * wall to the other. So the gaps are read first, off the rooms left open, and the ends are given to them:
 *
 *  1. **An open run** is outline of those rooms that no exterior wall backs and no other of them faces, followed
 *     round corners and from room to room. Each run is one gap, however many walls end on it.
 *  2. An end belongs to the run it stands at, or to the first one its wall passes on the way back from the end (a
 *     gable carried on past the room). An end that stands at none and has floor on both sides of the line it
 *     points along is **inside**.
 *  3. The ends of one run pair with each other, the nearest first, and never along a stretch of wall. Ends inside pair with
 *     the end they point at, then with one they make a corner with. A run one end stands at, whose far side is a wall's face, is that end's alone.
 *  4. Pairs of one run on one line are one gap: a cross wall ending on the eaves does not cut them in two. A run
 *     that turns a corner past a named gap is the same gap, and so is an inside end that points out at one.
 *
 * Bounded: charged to the caller's step meter before each read. Every edge is read against every edge and exterior
 * segment once, every open piece against every other, and a pair of ends against the segments only when neither is taken.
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

/** The gaps of a storey, before the roofs are read. */
export interface PlacedGaps {
  /** Whether there is anything to name; without, the ends stand at no gap this reading finds. */
  found: boolean;
  /** The gaps that stay: two or more ends each, the outermost two first, and the ends that stand at a gap alone. */
  settle: (roof: RoofSays) => { gaps: GapEnds[]; alone: OrderedEnd[] };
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
  const side = (v: Point): number => (v.x - p.x) * -d.y + (v.y - p.y) * d.x;
  const far = (v: Point): number => (v.x - p.x) * d.x + (v.y - p.y) * d.y;
  const [s, t] = [side(a), side(b)];
  if (Math.min(s, t) > slack || Math.max(s, t) < -slack) return Number.POSITIVE_INFINITY;
  const at = Math.abs(t - s) <= EPS ? Math.min(far(a), far(b)) : far(a) + ((far(b) - far(a)) * -s) / (t - s);
  return at >= -slack ? at : Number.POSITIVE_INFINITY;
}

/** The open runs of the rooms' outlines, as pieces (step 1 of the module header). `reach`: how far off a wall's line,
 *  or from the edge of the room beyond it, a room's edge may stand. */
function openRuns(rings: readonly (readonly Point[])[], segs: readonly WallSegment[], reach: number): Piece[] {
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
  for (const { a, b, room, len } of edges) {
    charge(2 * segs.length + edges.length);
    const [ux, uy] = [(b.x - a.x) / len, (b.y - a.y) / len];
    const taken = edgeWallCover(a, b, straight, 0, { halfGap: 0, slack: WALL_BODY_SLACK_MM });
    const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    if (
      curved.some((s) =>
        [a, mid, b].every((p) => distPointToWallSegment(p, s) <= s.thickness / 2 + WALL_BODY_SLACK_MM + EPS),
      )
    )
      continue;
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
    const at = (t: number): Point => (t === 0 ? a : t === len ? b : { x: a.x + ux * t, y: a.y + uy * t });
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
  return pieces;
}

/**
 * The gaps `ends` stand at, in the outlines (`rings`) of the rooms left open. `straight`: which shells are one straight
 * line, whose two ends are its length and never a gap. `segs`: the exterior walls'. Charged as it is asked.
 */
export function placeGaps(
  ends: readonly OrderedEnd[],
  straight: readonly boolean[],
  rings: readonly (readonly Point[])[],
  segs: readonly WallSegment[],
): PlacedGaps {
  const reach = segs.reduce((m, s) => Math.max(m, Math.min(s.thickness, THICKEST_MM)), 0) / 2 + WALL_BODY_SLACK_MM;
  const pieces = openRuns(rings, segs, reach);
  const flat = segs.filter((s) => !s.arc);
  const corners = rings.reduce((n, r) => n + r.length, 0);
  const headings = ends.map(headingOf);
  const inRoom = (x: number, y: number): boolean => rings.some((r) => pointInPolygon(x, y, r));

  /** The run an end belongs to (step 2). */
  const runOf = ends.map((e, k): number => {
    charge(2 * corners + 2 * pieces.length);
    const [d, h] = [headings[k], e.wall.thickness / 2 + WALL_BODY_SLACK_MM];
    if (d) {
      const [x, y] = [e.at.x + d.x * h, e.at.y + d.y * h];
      const onRun = pieces.some((p) => distPointToSegment(e.at, p.a, p.b) <= ON_MM);
      if (!onRun && inRoom(x - d.y * h, y + d.x * h) && inRoom(x + d.y * h, y - d.x * h)) return INSIDE;
    }
    let best: { run: number; off: number } | undefined;
    const take = (from: readonly Piece[], within: number): void => {
      for (const p of from) {
        const off = distPointToSegment(e.at, p.a, p.b);
        if (off <= within && (!best || off < best.off - EPS)) best = { run: p.run, off };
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
    return best ? best.run : LOOSE;
  });

  /** Does wall already stand along the line between the two? */
  const walled = (p: Point, q: Point): boolean => {
    charge(2 * flat.length);
    return mergedLength(edgeWallCover(p, q, flat, 0, { halfGap: 0, slack: WALL_BODY_SLACK_MM })) > WALLED_MM;
  };
  /** Does a wall cross the line between the two? */
  const crossed = (p: Point, q: Point): boolean => {
    charge(flat.length);
    const side = (a: Point, b: Point, v: Point): number => (b.x - a.x) * (v.y - a.y) - (b.y - a.y) * (v.x - a.x);
    return flat.some(({ a, b }) => side(p, q, a) * side(p, q, b) < 0 && side(a, b, p) * side(a, b, q) < 0);
  };
  /** Does the wall of end `k`, carried straight on, reach `to` within its own body? */
  const pointsAt = (k: number, to: Point): boolean => {
    const [d, from] = [headings[k], ends[k]!.at];
    if (!d) return false;
    const [x, y] = [to.x - from.x, to.y - from.y];
    return x * d.x + y * d.y > EPS && Math.abs(x * d.y - y * d.x) <= ends[k]!.wall.thickness / 2 + EPS;
  };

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
    const near: Array<{ a: number; b: number; d2: number }> = [];
    ks.forEach((a, i) => {
      for (const b of ks.slice(i + 1)) {
        const [p, q] = [ends[a]!, ends[b]!];
        if (p.wall.id === q.wall.id && straight[p.shell]) continue;
        near.push({ a, b, d2: squared(p.at, q.at) });
      }
    });
    charge(near.length * Math.ceil(Math.log2(near.length + 1)));
    near.sort((p, q) => p.d2 - q.d2 || p.a - q.a || p.b - q.b);
    for (const { a, b } of near) {
      if (taken.has(a) || taken.has(b) || !fits(a, b) || walled(ends[a]!.at, ends[b]!.at)) continue;
      taken.add(a).add(b);
      pairs.push([a, b]);
    }
  };
  const byRun = new Map<number, number[]>();
  runOf.forEach((run, k) => {
    const key = Math.max(run, INSIDE);
    const known = byRun.get(key);
    if (known) known.push(k);
    else byRun.set(key, [k]);
  });
  const inner = byRun.get(INSIDE) ?? [];
  const free = (a: number, b: number): boolean => !crossed(ends[a]!.at, ends[b]!.at);
  for (const [run, ks] of byRun) if (run !== INSIDE) pairUp(ks, () => true);
  pairUp(inner, (a, b) => pointsAt(a, ends[b]!.at) && pointsAt(b, ends[a]!.at) && free(a, b));
  const rest = (): number[] => inner.filter((k) => !taken.has(k));
  pairUp(rest(), (a, b) => (pointsAt(a, ends[b]!.at) || pointsAt(b, ends[a]!.at)) && free(a, b));
  pairUp(rest(), (a, b) => {
    const at = cornerOf(a, b);
    // A corner some wall already stands at is where each of the two gaps ends.
    if (!at || flat.some((s) => distPointToSegment(at, s.a, s.b) <= s.thickness / 2)) return false;
    return !crossed(ends[a]!.at, at) && !crossed(ends[b]!.at, at);
  });

  charge(ends.length * ends.length);
  /** The ends no other was found for. Of a straight wall with both ends at one run, nothing says which is wrong. */
  const single = ends.flatMap((e, k) => {
    if (taken.has(k) || (runOf[k] === LOOSE && straight[e.shell])) return [];
    const same = straight[e.shell] && ends.some((o, j) => j !== k && o.shell === e.shell && runOf[j] === runOf[k]);
    return same && runOf[k] !== INSIDE ? [] : [k];
  });

  const settle = ({
    open,
    reaches,
    along: onRoof,
    indoors,
    left,
  }: RoofSays): { gaps: GapEnds[]; alone: OrderedEnd[] } => {
    const stay = pairs.filter(([a, b]) => open(ends[a]!, ends[b]!));
    const kept = new Set(stay);
    const dropped = new Set(pairs.filter((p) => !kept.has(p)).flat());
    const named = new Set(stay.map(([a]) => runOf[a]!).filter((run) => run >= 0));
    const used = new Set<number>();
    const gaps: GapEnds[] = [];
    for (const [a, b] of stay) {
      if (used.has(a)) continue;
      used.add(a).add(b);
      let [lo, hi] = [a, b];
      const more: number[] = [];
      const run = runOf[a]!;
      if (run >= 0) {
        // Step 4: on past each side of the gap, to the next end of the run on the same line.
        const [p, q] = [ends[a]!.at, ends[b]!.at];
        const len = Math.sqrt(squared(p, q));
        const at = ({ x, y }: Point): number => ((x - p.x) * (q.x - p.x) + (y - p.y) * (q.y - p.y)) / (len || 1);
        const off = ({ x, y }: Point): number =>
          Math.abs((x - p.x) * (q.y - p.y) - (y - p.y) * (q.x - p.x)) / (len || 1);
        charge(8 * byRun.get(run)!.length + 2 * stay.length);
        const line = byRun
          .get(run)!
          .filter((k) => !used.has(k) && !dropped.has(k) && off(ends[k]!.at) <= WALL_BODY_SLACK_MM)
          .sort((j, k) => at(ends[j]!.at) - at(ends[k]!.at) || j - k);
        const joins = (j: number, k: number): boolean => !walled(ends[j]!.at, ends[k]!.at);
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
      gaps.push([first!, second!, ...inOrder(more)]);
    }
    const alone: OrderedEnd[] = [];
    const last = [...single].sort((j, k) => Number(runOf[j] === INSIDE) - Number(runOf[k] === INSIDE) || j - k);
    for (const k of last) {
      const [run, e] = [runOf[k]!, ends[k]!];
      if (!open(e)) continue;
      if (run >= 0) {
        charge(2 * pieces.length);
        const own = pieces.filter((p) => p.run === run);
        if (named.has(run) || !own.some((p) => left(p.room))) continue;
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
      gaps: gaps.sort((p, q) => p[0]!.order - q[0]!.order || p[1]!.order - q[1]!.order),
      alone: alone.sort((p, q) => p.order - q.order),
    };
  };
  return { found: pairs.length + single.length > 0, settle };
}
