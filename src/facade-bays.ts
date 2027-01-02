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

const SIDE_KEYS = [
  ["x", "minX", "maxX"],
  ["y", "minY", "maxY"],
] as const;

/**
 * The runs of room arcs that are bays. The arcs of every room are joined end to end, so a bay
 * shared by two rooms, or drawn with a vertex on its curve, reads like a single arc. Such a run
 * is a bay when its two ends stand on one line along x or y and a straight wall of the outline
 * lies on that line and runs past the run's ends by more than half its thickness. A wall that only closes
 * the arc (its chord) is no such facade, whatever room edge it is drawn to. A wall counts as on
 * the line when the room can be drawn to its centreline or either face.
 *
 * Work: each arc is visited once, then every straight wall segment once per distinct line.
 */
export function bayLines(ir: ResolvedPlan, rooms: readonly RRoom[]): BayLines {
  const arcs = new Map<string, Arc>();
  for (const r of rooms) for (const e of r.edges ?? []) if (e.t === "arc") arcs.set(arcKey(e.arc), e.arc);
  if (!arcs.size) return NONE;
  const at = new Map<string, string[]>();
  for (const [key, { a, b }] of arcs)
    for (const p of [pointKey(a), pointKey(b)]) {
      const list = at.get(p);
      if (list) list.push(key);
      else at.set(p, [key]);
    }
  const marked = ir.walls.some((w) => w.category === "exterior");
  const facades = ir.walls.filter((w) => !marked || w.category === "exterior").flatMap(segmentsOfWall);

  const found = new Map<string, Partial<Bounds>>();
  /** Every chord that springs from one line, with what to record if a facade stands on it. */
  const lines = new Map<
    string,
    { axis: "x" | "y"; line: number; chords: { lo: number; hi: number }[]; put: (() => void)[] }
  >();
  const seen = new Set<string>();
  for (const [start, [first, more]] of at) {
    if (more !== undefined || seen.has(first!)) continue;
    const run: string[] = [];
    const joints: string[] = [];
    const a = arcs.get(first!)!;
    const from = pointKey(a.a) === start ? a.a : a.b;
    let to = from;
    let key: string | undefined = first;
    while (key !== undefined) {
      seen.add(key);
      run.push(key);
      const arc: Arc = arcs.get(key)!;
      to = pointKey(arc.a) === pointKey(to) ? arc.b : arc.a;
      const joint = pointKey(to);
      const next = at.get(joint)!;
      key = next.length === 2 ? next.find((k) => !seen.has(k)) : undefined;
      if (key !== undefined) joints.push(joint);
    }
    for (const [axis, min, max] of SIDE_KEYS) {
      const line = from[axis];
      if (Math.abs(to[axis] - line) > EPS) continue;
      const reach = run.flatMap((k) => arcExtremes(arcs.get(k)!)).map((p) => p[axis]);
      const sides = [
        ...(reach.some((v) => v < line - EPS) ? [min] : []),
        ...(reach.some((v) => v > line + EPS) ? [max] : []),
      ];
      const along = axis === "x" ? "y" : "x";
      const id = `${axis}${Math.round(line * 1e3)}`;
      const entry = lines.get(id) ?? { axis, line, chords: [], put: [] };
      lines.set(id, entry);
      entry.chords.push({ lo: Math.min(from[along], to[along]), hi: Math.max(from[along], to[along]) });
      entry.put.push(() => {
        for (const k of [...run, ...joints]) {
          const had = found.get(k) ?? {};
          for (const side of sides) had[side] = line;
          found.set(k, had);
        }
      });
    }
  }

  for (const { axis, line, chords, put } of lines.values()) {
    const along = axis === "x" ? "y" : "x";
    chords.sort((p, q) => p.lo - q.lo);
    const beside = facades.some((s) => {
      const face = s.thickness / 2 + 1;
      if (s.arc || s.a[axis] !== s.b[axis] || Math.abs(s.a[axis] - line) > face) return false;
      const lo = Math.min(s.a[along], s.b[along]) + face;
      const hi = Math.max(s.a[along], s.b[along]) - face;
      // The last chord starting at or before this wall is the only one that can cover it.
      let i = 0;
      for (let end = chords.length; i < end; ) {
        const mid = (i + end) >> 1;
        if (chords[mid]!.lo <= lo + EPS) i = mid + 1;
        else end = mid;
      }
      return i === 0 || chords[i - 1]!.hi < hi - EPS;
    });
    if (beside) for (const f of put) f();
  }
  return found;
}
