/**
 * `facing <id>`'s quarter-turn and an opening's body on its host (ADR 0029): what resolving a
 * furniture piece reads. Apart from `furniture-relation.ts` (card RM9.500), whose clear-zone
 * measures only lint, `describe()` and the furnisher run, so no compile loads those.
 *
 * Pure arithmetic; nothing searches and nothing chooses: `facing` evaluates its four quarter-turns
 * and refuses a miss or a tie.
 *
 * **The front.** A symbol is drawn with its back on the TOP edge of its footprint at `rotate 0`
 * (`src/fixture-orientation.ts`), so at turn `r` the back is `top`/`right`/`bottom`/`left` for
 * `r` = 0/90/180/270 and the front is the opposite edge. The footprint is the plan `w x h` at
 * every turn. The front ray starts at the front edge's midpoint and runs along its outward
 * normal.
 */

import { pointAt } from "./algebra/coordinates.js";
import type { Point } from "./ast.js";
import { backEdgeOfDeg } from "./algebra/d4.js";
import type { WallSegment } from "./geometry.js";
import type { BBox } from "./geometry/rect.js";
import type { RectEdge } from "./fixture-orientation.js";

/** The four quarter-turns, the only output `facing` has (D4's rotations). */
export const TURNS = [0, 90, 180, 270] as const;

export type Turn = (typeof TURNS)[number];

/** A unit axis direction. */
export interface Axis {
  x: -1 | 0 | 1;
  y: -1 | 0 | 1;
}

/** The front edge of `rect` at turn `turn`: its midpoint, its outward normal, and the
 *  coordinate of its line on the normal's axis. */
export function frontOf(rect: BBox, turn: number): { o: Point; u: Axis; edge: RectEdge } {
  const back = backEdgeOfDeg(turn);
  switch (back) {
    case "right":
      return { o: pointAt(rect.x, rect.y + rect.h / 2), u: pointAt(-1, 0), edge: "left" };
    case "bottom":
      return { o: pointAt(rect.x + rect.w / 2, rect.y), u: pointAt(0, -1), edge: "top" };
    case "left":
      return { o: pointAt(rect.x + rect.w, rect.y + rect.h / 2), u: pointAt(1, 0), edge: "right" };
    default:
      return { o: pointAt(rect.x + rect.w / 2, rect.y + rect.h), u: pointAt(0, 1), edge: "bottom" };
  }
}

/**
 * How far the front ray of `rect` at `turn` runs before it enters `target`, or `null` when it
 * never does. The ray's line must pass through the target's OPEN interior (a ray along a side
 * does not enter it) and the target must not lie wholly behind the ray's origin; the distance
 * is then the entry parameter, `0` when the origin is already in the target's closure.
 * Exact on resolved coordinates (integers or half-integers).
 */
export function frontRayHit(rect: BBox, turn: number, target: BBox): number | null {
  const { o, u } = frontOf(rect, turn);
  const x0 = target.x;
  const x1 = target.x + target.w;
  const y0 = target.y;
  const y1 = target.y + target.h;
  if (u.x === 0) {
    if (!(x0 < o.x && o.x < x1)) return null;
    if (u.y > 0) return y1 > o.y ? Math.max(0, y0 - o.y) : null;
    return y0 < o.y ? Math.max(0, o.y - y1) : null;
  }
  if (!(y0 < o.y && o.y < y1)) return null;
  if (u.x > 0) return x1 > o.x ? Math.max(0, x0 - o.x) : null;
  return x0 < o.x ? Math.max(0, o.x - x1) : null;
}

/** What `facing` derives: one turn, or the reason there is none. */
export type FacingResult =
  | { kind: "turn"; turn: Turn; distance: number }
  | { kind: "miss" }
  | { kind: "tie"; turns: Turn[]; distance: number };

/**
 * {@link frontRayHit} on an outline (`furniture <kind> polygon …`): how far the front ray runs
 * before it enters the OPEN interior of `ring`, or `null`. The bounding box is never read, so a
 * ray into the empty corner of an L goes on to the arm behind it. A ray along an edge is on the
 * boundary and enters nothing there. One pass and three sorts, no search: the caller charges
 * {@link outlineRaySteps} first.
 */
export function frontRayEntry(rect: BBox, turn: number, ring: readonly Point[]): number | null {
  const { o, u } = frontOf(rect, turn);
  const along = (p: Point): number => u.x * (p.x - o.x) + u.y * (p.y - o.y);
  const side = (p: Point): number => u.x * (p.y - o.y) - u.y * (p.x - o.x);
  const cuts = [0];
  const crossings: number[] = [];
  const flats: Array<[number, number]> = [];
  for (let i = 0; i < ring.length; i++) {
    const p = ring[i]!;
    const q = ring[(i + 1) % ring.length]!;
    const a = side(p);
    const b = side(q);
    if (a === 0 && b === 0) {
      const lo = Math.min(along(p), along(q));
      const hi = Math.max(along(p), along(q));
      flats.push([lo, hi]);
      if (lo > 0) cuts.push(lo);
      if (hi > 0) cuts.push(hi);
    } else if (a > 0 !== b > 0) {
      // Half-open, so a corner on the ray counts once where the outline passes through it and
      // twice (no change) where it only touches.
      const d = along(p) + (along(q) - along(p)) * (a / (a - b));
      crossings.push(d);
      if (d > 0) cuts.push(d);
    }
  }
  cuts.sort((x, y) => x - y);
  crossings.sort((x, y) => x - y);
  flats.sort((x, y) => x[0] - y[0]);
  let ci = 0;
  let fi = 0;
  let flatTo = -Infinity;
  for (let k = 0; k + 1 < cuts.length; k++) {
    const from = cuts[k]!;
    const mid = (from + cuts[k + 1]!) / 2;
    if (mid <= from) continue;
    while (ci < crossings.length && crossings[ci]! <= mid) ci++;
    while (fi < flats.length && flats[fi]![0] <= mid) flatTo = Math.max(flatTo, flats[fi++]![1]);
    // On an edge the ray is on the boundary; past an odd count of crossings it is inside.
    if (flatTo <= mid && (crossings.length - ci) % 2 === 1) return from;
  }
  return null;
}

/** An upper bound on the steps {@link facingTurn} reads of an outline of `n` corners: four rays,
 *  each one pass and its sorts. */
export const outlineRaySteps = (n: number): number => TURNS.length * n * (2 + Math.ceil(Math.log2(n + 1)));

/** The quarter-turn whose front ray enters `target` nearest; a miss or a tie is refused. A target
 *  given as a ring is read by its outline ({@link frontRayEntry}). */
export function facingTurn(rect: BBox, target: BBox | readonly Point[]): FacingResult {
  let best: number | null = null;
  let at: Turn[] = [];
  const ring = "x" in target ? null : target;
  for (const t of TURNS) {
    const d = ring ? frontRayEntry(rect, t, ring) : frontRayHit(rect, t, target as BBox);
    if (d === null) continue;
    if (best === null || d < best) {
      best = d;
      at = [t];
    } else if (d === best) at.push(t);
  }
  if (best === null) return { kind: "miss" };
  if (at.length > 1) return { kind: "tie", turns: at, distance: best };
  return { kind: "turn", turn: at[0]!, distance: best };
}

/** The body of an opening on its host (width along the host, host thickness across it), or
 *  `null` when the host is missing, curved or not axis-aligned. */
export function openingBody(o: { at: Point; width: number; host: WallSegment | null }): BBox | null {
  const s = o.host;
  if (!s || s.arc) return null;
  const t = s.thickness;
  if (s.a.y === s.b.y) return { x: o.at.x - o.width / 2, y: o.at.y - t / 2, w: o.width, h: t };
  if (s.a.x === s.b.x) return { x: o.at.x - t / 2, y: o.at.y - o.width / 2, w: t, h: o.width };
  return null;
}
