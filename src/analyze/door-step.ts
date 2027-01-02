/**
 * Which way a person steps from a doorway into a room, for both walking grids: the whole-plan one
 * (`./nav-grid.ts`) and each room's own (`./occupancy.ts`). A room reads the same however it is written: a
 * polygon that fills its box is that box, and a doorway on a side square to the page is stepped in from
 * across that side, in an L as in a rectangle. The caller walks from there and stops at the first floor
 * nobody can stand on, never looking at what lies past it.
 */
import type { Point } from "../ast.js";
import { polygonArea, polygonSignedArea2 } from "../geometry/polygon.js";
import type { RoomBox } from "./rooms.js";

type Axis = "x" | "y";
/** A unit step along one axis, or none. */
export type Step = -1 | 0 | 1;

/** `rb` without its ring where that ring is the box itself: a rectangle written as a polygon. */
export function plainBox(rb: RoomBox): RoomBox {
  const { x, y, w, h, poly } = rb;
  if (!poly || rb.edges) return rb;
  const onSide = (p: Point): boolean => p.x === x || p.y === y || p.x === x + w || p.y === y + h;
  return poly.every(onSide) && Math.abs(polygonArea(poly) - w * h) <= 1e-9 * w * h ? { x, y, w, h } : rb;
}

/** A side of a ring square to the page: where it stands on axis `n`, its run on the other, and the way in. */
interface Side {
  n: Axis;
  v: number;
  lo: number;
  hi: number;
  step: Step;
}
const sidesOf = new WeakMap<readonly Point[], Side[]>();

/** A ring's sides square to the page, read once per ring. */
export function squareSides(ring: readonly Point[]): readonly Side[] {
  let sides = sidesOf.get(ring);
  if (!sides) {
    sides = [];
    const way = Math.sign(polygonSignedArea2(ring));
    for (const [i, a] of ring.entries()) {
      const b = ring[(i + 1) % ring.length]!;
      if ((a.x === b.x) === (a.y === b.y)) continue;
      const [n, t, turn] = a.x === b.x ? (["x", "y", -way] as const) : (["y", "x", way] as const);
      const step = (Math.sign(b[t] - a[t]) * turn) as Step;
      sides.push({ n, v: a[n], lo: Math.min(a[t], b[t]), hi: Math.max(a[t], b[t]), step });
    }
    sidesOf.set(ring, sides);
  }
  return sides;
}

/**
 * The step into `rb` from `at`, a point within `tol` of its boundary: 0 on both axes where no side square to
 * the page is that near. Near an outer corner both axes may step. Past an inner corner the side that runs off
 * the other way is no side of this doorway.
 */
export function inwardFrom(rb: RoomBox, at: Point, tol: number, hostAlongX?: boolean): { dx: Step; dy: Step } {
  if (!rb.poly) {
    const near = (v: number, lo: number, hi: number): Step =>
      Math.abs(v - lo) <= tol ? 1 : Math.abs(v - hi) <= tol ? -1 : 0;
    return { dx: near(at.x, rb.x, rb.x + rb.w), dy: near(at.y, rb.y, rb.y + rb.h) };
  }
  const off = { x: tol, y: tol };
  const step: Record<Axis, Step> = { x: 0, y: 0 };
  for (const s of squareSides(rb.poly)) {
    const [v, t] = s.n === "x" ? [at.x, at.y] : [at.y, at.x];
    const inside = (v - s.v) * s.step;
    const d = Math.abs(inside);
    const crossed = hostAlongX === undefined ? t > s.lo && t < s.hi : hostAlongX === (s.n === "y");
    if (d > off[s.n] || t < s.lo - tol || t > s.hi + tol || (inside < 0 && !crossed)) continue;
    // Of two sides as near as each other the lower one is taken, as in a rectangle.
    if (d === off[s.n] && step[s.n] === 1) continue;
    off[s.n] = d;
    step[s.n] = s.step;
  }
  return { dx: step.x, dy: step.y };
}

/**
 * `at` moved straight across its host onto the side of `rb` it faces, where a thick wall keeps it further than
 * `tol` off and `reaches` allows that distance. `at` itself otherwise.
 */
export function ontoFace(
  rb: RoomBox,
  at: Point,
  tol: number,
  hostAlongX: boolean,
  reaches: (across: number) => boolean,
): Point {
  const [n, t]: [Axis, Axis] = hostAlongX ? ["y", "x"] : ["x", "y"];
  const box: Side[] = hostAlongX
    ? [
        { n, v: rb.y, lo: rb.x, hi: rb.x + rb.w, step: 1 },
        { n, v: rb.y + rb.h, lo: rb.x, hi: rb.x + rb.w, step: -1 },
      ]
    : [
        { n, v: rb.x, lo: rb.y, hi: rb.y + rb.h, step: 1 },
        { n, v: rb.x + rb.w, lo: rb.y, hi: rb.y + rb.h, step: -1 },
      ];
  let across = Infinity;
  let face = at[n];
  for (const s of rb.poly ? squareSides(rb.poly) : box) {
    const d = (s.v - at[n]) * s.step;
    if (s.n !== n || at[t] < s.lo || at[t] > s.hi || d < 0 || d >= across) continue;
    across = d;
    face = s.v;
  }
  return across > tol && across < Infinity && reaches(across) ? { ...at, [n]: face } : at;
}
