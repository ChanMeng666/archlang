/**
 * Is a point of the floor under a wall that nobody walks through? The one question a reader of
 * "the room beyond this edge" must ask before it names the room on the far side (RM9.567): a
 * stair's foot hard against a solid wall, run into it or poking out past it, is boarded on its own side of that wall.
 *
 * The test is the wall test of the nav grid's landing probe (`landingProbe`,
 * `src/analyze/nav-grid.ts`), asked of a point: within half the thickness of a wall's centre
 * line (arc length on a curve), unless a door or cased opening hosted on that very segment is cut
 * there, within half its width along the segment. Kept in a leaf module, free of `analyze.ts`, so
 * `vertical.ts` and the resolver can both ask it.
 *
 * **Counted, and asked once.** A storey's barriers ({@link barriersOf}) are made once and shared by
 * every reader of that storey: each edge asked is answered once and remembered, and each new edge
 * is charged the storey's wall segments before any is read ({@link WallBarriers.meter}). The most a
 * storey can be asked is known before the first edge: four edges of every stair flight and landing,
 * each against every segment. Past {@link MAX_WALL_BAND_STEPS} the storey reads no wall at all, so
 * every stair there is read beyond its edge, as it was before walls were asked. The cap is a count,
 * decided from the plan alone, so it does not depend on who asks first.
 */

import type { Point } from "./ast.js";
import { hasClosingSegment } from "./geometry.js";
import { arcAngleOffset, distPointToArc } from "./geometry/arc.js";
import { distPointToSegment } from "./geometry/polygon.js";
import type { RDoor, ResolvedElement, ROpening, RStair, RWall } from "./ir.js";

/** The most wall segments read for one storey's stair edges (`MAX_LIFT_STEPS`, `src/lift-sides.ts`). */
export const MAX_WALL_BAND_STEPS = 4_000_000;

/**
 * How far in from an edge of a flight (mm) the floor on the flight's own side of the solid wall that stops
 * it begins ({@link wallAtEdge}): {@link CLEAR_MM} past the wall's near face, or past the edge itself where
 * the edge is hard against the wall. A length, so it is the same in a turned or mirrored plan.
 */
export type EdgeWall = number;

/** How far past a wall's face a point is read as on the floor beside it (`EDGE_ROOM_PROBE_MM`, `src/vertical.ts`). */
const CLEAR_MM = 1;

/** A storey's walls and the doors and cased openings cut in them. */
export interface WallBarriers {
  walls: readonly RWall[];
  connectors: ReadonlyArray<Pick<RDoor | ROpening, "at" | "width" | "host">>;
  /** Answers already given, by edge. Absent on a hand-made value, which is read afresh each time. */
  seen?: Map<string, EdgeWall | null>;
  /** The wall segments charged so far: every segment of the storey, once a new edge. */
  meter?: { read: number };
}

/** No wall at all: every point is open floor. For a reader with no storey to ask. */
export const NO_WALLS: WallBarriers = { walls: [], connectors: [] };

const segmentsOf = (w: RWall): number => (hasClosingSegment(w) ? w.points.length : w.points.length - 1);

/** What {@link barriersOf} reads of a storey: its standing walls and its elements. */
type Storey = { walls: readonly RWall[]; elements: readonly ResolvedElement[] };

/**
 * {@link WallBarriers} of one storey, made afresh: its walls, unless asking every edge of every stair
 * about every wall segment would pass `max` ({@link MAX_WALL_BAND_STEPS}), when it has none. Its doors
 * and openings are gathered only when a point is found in a wall's band, so a reader that never meets
 * a wall reads the storey's elements once, for the count.
 */
export function wallBarriers(ir: Storey, max = MAX_WALL_BAND_STEPS): WallBarriers {
  let segments = 0;
  for (const w of ir.walls) segments += segmentsOf(w);
  let pieces = 0;
  for (const e of ir.elements) {
    if (e.kind !== "stair") continue;
    const s = e as RStair;
    pieces += Math.max(1, (s.flights?.length ?? 0) + (s.landings?.length ?? 0));
  }
  const within = segments * pieces * 4 <= max;
  let cuts: Array<RDoor | ROpening> | undefined;
  return {
    walls: within ? ir.walls : [],
    get connectors() {
      cuts ??= ir.elements.filter((e): e is RDoor | ROpening => e.kind === "door" || e.kind === "opening");
      return cuts;
    },
    seen: new Map(),
    meter: { read: 0 },
  };
}

const made = new WeakMap<Storey, WallBarriers>();

/** The one {@link wallBarriers} of a resolved storey, shared by every reader of it. */
export function barriersOf(ir: Storey): WallBarriers {
  let b = made.get(ir);
  if (!b) {
    b = wallBarriers(ir);
    made.set(ir, b);
  }
  return b;
}

/**
 * What a wall of `around` with no door or opening cut there does to the edge of a flight, read along the
 * middle of the flight's end (`edgeRoomProbes`, `src/vertical.ts`):
 *
 *  - it stands across the last step, between `inside` and `step`: the edge has run into the wall or out
 *    through it, and what lies past it is no tread to stand on. The answer is how far in from the edge the
 *    wall's near face is, the farthest in where several stand there;
 *  - it stands just beyond the edge, which is hard against its face: the floor just inside the edge;
 *  - `null`: none stands there.
 *
 * Where there is one, nobody steps over the edge. Everything is asked in one reading of the walls.
 */
export function wallAtEdge(
  { beyond, inside, step }: { beyond: Point; inside: Point; step: Point },
  around: WallBarriers,
): EdgeWall | null {
  if (around.walls.length === 0) return null;
  const key = around.seen ? [beyond.x, beyond.y, step.x, step.y].join() : "";
  const known = around.seen?.get(key);
  if (known !== undefined) return known;
  let answer: EdgeWall | null = null;
  const stop = (d: number): void => {
    answer = Math.max(answer ?? 0, d + CLEAR_MM);
  };
  for (const w of around.walls) {
    const segs = segmentsOf(w);
    if (around.meter) around.meter.read += segs;
    for (let s = 0; s < segs; s++) {
      const m = crossing(w, s, inside, step);
      const hit = [step, ...(m ? [m] : []), inside].find((p) => solidAt(p, w, s, around));
      if (hit) stop(nearFace(w, s, hit, inside, step) + CLEAR_MM);
      else if (solidAt(beyond, w, s, around)) stop(0);
    }
  }
  around.seen?.set(key, answer);
  return answer;
}

const endsOf = (w: RWall, s: number): [Point, Point] => [w.points[s]!, w.points[(s + 1) % w.points.length]!];

/** How far on from `inside`, going to `step` and past it, the band of segment `s` of `w` ends, `hit` being in it:
 *  the wall's near face, seen from the flight. `Infinity` where the wall runs along the flight. */
function nearFace(w: RWall, s: number, hit: Point, inside: Point, step: Point): number {
  const len = Math.hypot(step.x - inside.x, step.y - inside.y);
  if (len === 0) return Infinity;
  const d = { x: (step.x - inside.x) / len, y: (step.y - inside.y) / len };
  const from = (hit.x - inside.x) * d.x + (hit.y - inside.y) * d.y;
  const half = w.thickness / 2;
  const arc = w.arcs?.[s];
  if (!arc) {
    const [a, b] = endsOf(w, s);
    const run = Math.hypot(b.x - a.x, b.y - a.y);
    const off = (u: Point): number => ((b.x - a.x) * (u.y - a.y) - (b.y - a.y) * (u.x - a.x)) / run;
    const rate = ((b.x - a.x) * d.y - (b.y - a.y) * d.x) / run;
    return rate === 0 ? Infinity : from + (half - Math.sign(rate) * off(hit)) / Math.abs(rate);
  }
  // Out through the larger circle, or in through the smaller one, whichever the way in meets first.
  const u = { x: hit.x - arc.center.x, y: hit.y - arc.center.y };
  const along = u.x * d.x + u.y * d.y;
  const off2 = u.x * u.x + u.y * u.y - along * along;
  const inner = arc.r - half;
  const outer = Math.sqrt(Math.max(0, (arc.r + half) ** 2 - off2)) - along;
  const chord = inner > 0 ? inner * inner - off2 : -1;
  const into = chord > 0 && along < 0 ? -along - Math.sqrt(chord) : Infinity;
  return from + Math.min(outer, into);
}

/** Where the line from `p` to `q` crosses the line (or circle) of segment `s` of `w`, when its ends lie either
 *  side of it. On a circle it is where the offsets, taken as even along so short a line, meet. */
function crossing(w: RWall, s: number, p: Point, q: Point): Point | null {
  const [a, b] = endsOf(w, s);
  const arc = w.arcs?.[s];
  const off = (u: Point): number =>
    arc
      ? Math.hypot(u.x - arc.center.x, u.y - arc.center.y) - arc.r
      : (b.x - a.x) * (u.y - a.y) - (b.y - a.y) * (u.x - a.x);
  const [f, g] = [off(p), off(q)];
  if (f * g >= 0) return null;
  const t = f / (f - g);
  return { x: p.x + t * (q.x - p.x), y: p.y + t * (q.y - p.y) };
}

/** Does `p` lie in the band of segment `s` of wall `w`, where no door or opening is cut through it? */
function solidAt(p: Point, w: RWall, s: number, around: WallBarriers): boolean {
  const [a, b] = endsOf(w, s);
  const arc = w.arcs?.[s];
  if ((arc ? distPointToArc(p, arc) : distPointToSegment(p, a, b)) > w.thickness / 2) return false;
  const along = (q: Point): number =>
    arc
      ? arcAngleOffset(arc, q) * arc.r
      : ((q.x - a.x) * (b.x - a.x) + (q.y - a.y) * (b.y - a.y)) / Math.hypot(b.x - a.x, b.y - a.y);
  return !around.connectors.some(
    (c) => c.host?.wallId === w.id && c.host.index === s && Math.abs(along(p) - along(c.at)) <= c.width / 2,
  );
}
