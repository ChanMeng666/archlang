/**
 * Curved bays with a room of their own, for the extent `dims auto` measures (`src/facade.ts`).
 *
 * A bay projecting past a straight facade keeps the straight facade as the reference. The room
 * that fills a round bay has no straight edge on that facade's side, so read by itself its
 * curve would be the end of the building. This finds the curves that spring from a straight
 * wall running on beside them, and the line they spring from. Pure; charges the step meter: none.
 */

import type { Point } from "./ast.js";
import type { ResolvedPlan, RRoom } from "./ir.js";
import { type Bounds, segmentsOfWall } from "./geometry.js";
import { type Arc, arcExtremes } from "./geometry/arc.js";
import { pointKey } from "./geometry/band.js";

/** For a bay's arcs, and the points where two of them join: the line the bay springs from, per side. */
export type BayLines = ReadonlyMap<string, Partial<Bounds>>;

const EPS = 1e-6;
const NONE: BayLines = new Map();

/** The same key from both rooms that share the arc, and in either direction. */
export const arcKey = ({ a, b, center, r }: Arc): string =>
  `${[pointKey(a), pointKey(b)].sort().join(";")};${pointKey(center)};${Math.round(r * 1e3)}`;

/** How far out `p` bounds a side, with a bay read as its springing line. */
export const baySide = (p: Point, side: keyof Bounds, line: Partial<Bounds> | undefined): number =>
  line?.[side] ?? (side === "minX" || side === "maxX" ? p.x : p.y);

/** A run of arcs joined end to end: its points in order, and the key of the arc after each but the last. */
interface Run {
  points: Point[];
  keys: string[];
}

/** The open runs of the rooms' arcs. A ring of arcs alone stands on no facade and is left out. */
function arcRuns(arcs: ReadonlyMap<string, Arc>): Run[] {
  const at = new Map<string, string[]>();
  for (const [key, { a, b }] of arcs)
    for (const p of [pointKey(a), pointKey(b)]) {
      const list = at.get(p);
      if (list) list.push(key);
      else at.set(p, [key]);
    }
  const runs: Run[] = [];
  const seen = new Set<string>();
  for (const [start, ends] of at) {
    // Where three or more arcs meet, each starts a run of its own.
    if (ends.length === 2) continue;
    for (const first of ends) {
      if (seen.has(first)) continue;
      const a = arcs.get(first)!;
      const run: Run = { points: [pointKey(a.a) === start ? a.a : a.b], keys: [] };
      let key: string | undefined = first;
      while (key !== undefined) {
        seen.add(key);
        run.keys.push(key);
        const arc: Arc = arcs.get(key)!;
        const to = pointKey(arc.a) === pointKey(run.points.at(-1)!) ? arc.b : arc.a;
        run.points.push(to);
        const next = at.get(pointKey(to))!;
        key = next.length === 2 ? next.find((k) => !seen.has(k)) : undefined;
      }
      runs.push(run);
    }
  }
  return runs;
}

/** The part of a run between two points on one line along an axis: what would close it is its chord. */
interface Chord {
  run: Run;
  from: number;
  to: number;
  lo: number;
  hi: number;
}

/** Straight walls on one line, of one thickness. */
interface Facade {
  line: number;
  /** How far the room's line, or the end of its chord, can stand from the wall's centreline. */
  tol: number;
  spans: [number, number][];
}

/** The first index whose value is over `v`. */
function above<T>(list: readonly T[], v: number, of: (t: T) => number): number {
  let i = 0;
  for (let end = list.length; i < end; ) {
    const mid = (i + end) >> 1;
    if (of(list[mid]!) > v) end = mid;
    else i = mid + 1;
  }
  return i;
}

const merged = (spans: [number, number][]): [number, number][] => {
  const out: [number, number][] = [];
  for (const [lo, hi] of spans.sort((p, q) => p[0] - q[0])) {
    const last = out.at(-1);
    if (last && lo <= last[1] + EPS) last[1] = Math.max(last[1], hi);
    else out.push([lo, hi]);
  }
  return out;
};

/**
 * The runs of room arcs that are bays. The arcs of every room are joined end to end, so a bay
 * shared by two rooms, or drawn with a vertex on its curve, reads like a single arc, and a run that
 * comes back to a line is cut there, so two bays can share a corner of the house.
 *
 * Each chord is judged by itself. It is a bay's when a straight wall of the outline stands on its
 * line, laps or meets it, and runs on past one of its ends, with room for a pier before the next
 * chord. Bays side by side with no pier between them count when a wall runs on past both ends of the
 * row. A wall that only closes the arc is no such facade, nor is one elsewhere on the line. A room can
 * be drawn to the wall's centreline or to either face, and each can snap to the grid.
 *
 * `null` past `limit` readings, which are counted before any is done: then nothing is known.
 */
export const bayLines = (ir: ResolvedPlan, rooms: readonly RRoom[], limit: number): BayLines | null =>
  baysAmong(
    ir,
    rooms.flatMap((r) => (r.edges ?? []).flatMap((e) => (e.t === "arc" ? [e.arc] : []))),
    limit,
  );

/** {@link bayLines} of any arcs: the rooms', or the centrelines of the outline's own walls. */
export function baysAmong(ir: ResolvedPlan, curves: readonly Arc[], limit: number): BayLines | null {
  const arcs = new Map<string, Arc>(curves.map((arc) => [arcKey(arc), arc]));
  if (!arcs.size) return NONE;
  const runs = arcRuns(arcs);
  const marked = ir.walls.some((w) => w.category === "exterior");
  const straight = ir.walls
    .filter((w) => !marked || w.category === "exterior")
    .flatMap(segmentsOfWall)
    .filter((s) => !s.arc);

  const work: (() => void)[] = [];
  const found = new Map<string, Partial<Bounds>>();
  let left = limit;
  for (const [axis, along, min, max] of [
    ["x", "y", "minX", "maxX"],
    ["y", "x", "minY", "maxY"],
  ] as const) {
    // Every chord, by the line it stands on.
    const lines = new Map<number, Chord[]>();
    for (const run of runs) {
      const last = new Map<number, number>();
      run.points.forEach((p, to) => {
        const line = Math.round(p[axis] * 1e3);
        const from = last.get(line);
        last.set(line, to);
        if (from === undefined) return;
        const start = run.points[from]![along];
        const end = p[along];
        const chord = { run, from, to, lo: Math.min(start, end), hi: Math.max(start, end) };
        left -= to - from;
        const list = lines.get(line);
        if (list) list.push(chord);
        else lines.set(line, [chord]);
      });
    }
    if (!lines.size) continue;
    // Every facade, by its line and thickness.
    const index = new Map<string, Facade>();
    for (const s of straight) {
      if (s.a[axis] !== s.b[axis]) continue;
      const half = s.thickness / 2;
      const id = `${s.a[axis]};${half}`;
      const f = index.get(id) ?? {
        line: s.a[axis],
        // As far as `outlineOuter` lets a room snap away from its wall.
        tol: half + Math.max(1, Math.min(ir.grid / 2, half)) + EPS,
        spans: [],
      };
      index.set(id, f);
      f.spans.push([Math.min(s.a[along], s.b[along]), Math.max(s.a[along], s.b[along])]);
    }
    const facades = [...index.values()].sort((p, q) => p.line - q.line);
    for (const f of facades) f.spans = merged(f.spans);
    const widest = facades.reduce((m, f) => Math.max(m, f.tol), 0);

    for (const chords of lines.values()) {
      const line = chords[0]!.run.points[chords[0]!.from]![axis];
      const first = above(facades, line - widest - EPS, (f) => f.line);
      const end = above(facades, line + widest, (f) => f.line);
      left -= (end - first) * (1 + chords.length);
      work.push(() => {
        const near = facades.slice(first, end).filter((f) => Math.abs(f.line - line) <= f.tol);
        if (!near.length) return;
        const tight = 2 * near.reduce((m, f) => Math.max(m, f.tol), 0);
        /** Does a wall stand `tol` past `v`, out towards `dir`, and lap or meet the chord that ends there? */
        const pier = (v: number, dir: 1 | -1, gap: number): boolean =>
          near.some((f) => {
            if (gap <= 2 * f.tol) return false;
            const past = v + dir * f.tol;
            const i = above(f.spans, past, (s) => s[0]) - 1;
            // A wall that ends at `past` goes no further.
            const s = f.spans[i];
            return !!s && (dir > 0 ? s[1] > past : s[0] < past && s[1] >= past);
          });
        chords.sort((p, q) => p.lo - q.lo);
        const tops = chords.map((c) => c.hi).sort((p, q) => p - q);
        const put = (c: Chord): void => {
          const keys = c.run.keys.slice(c.from, c.to);
          const reach = keys.flatMap((k) => arcExtremes(arcs.get(k)!)).map((p) => p[axis]);
          for (const [side, far, over] of [
            [min, Math.min, reach.some((v) => v < line - EPS)],
            [max, Math.max, reach.some((v) => v > line + EPS)],
          ] as const) {
            if (!over) continue;
            for (const k of [...keys, ...c.run.points.slice(c.from + 1, c.to).map(pointKey)]) {
              const had = found.get(k) ?? {};
              had[side] = far(had[side] ?? line, line);
              found.set(k, had);
            }
          }
        };
        let row: Chord[] = [];
        let below = false;
        let top = Number.NEGATIVE_INFINITY;
        for (const [i, c] of chords.entries()) {
          const next = chords[above(chords, c.hi - EPS, (d) => d.lo)];
          const prev = tops[above(tops, c.lo + EPS, (t) => t) - 1];
          const down = pier(c.lo, -1, prev === undefined ? Infinity : c.lo - prev);
          const up = pier(c.hi, 1, next ? next.lo - c.hi : Infinity);
          if (!row.length) below = down;
          row.push(c);
          top = Math.max(top, c.hi);
          if (down || up) put(c);
          const after = chords[i + 1];
          if (after && after.lo - top <= tight) continue;
          if (below && up) row.forEach(put);
          row = [];
        }
      });
    }
  }
  if (left < 0) return null;
  for (const f of work) f();
  return found;
}
