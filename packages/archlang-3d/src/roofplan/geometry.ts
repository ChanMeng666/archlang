/**
 * The plan geometry a roof plan is worked out with (card DS23, `docs/plans/drawing-set/design/roof-plan.md` § 5):
 * a roof plane's height as an affine function of the plan point, where a point stands against a ring, and the
 * stretches of a segment that lie inside a ring. Plan axes, micrometres; no clock, no randomness.
 */
import type { Pt, Um } from "../scene3d/types.js";
import { roundUm } from "../units.js";
import { pushAll } from "../many.js";

/** A point nearer a ring's edge than this (µm) is on it: the edges come from integer micrometres. */
export const ON_EDGE_UM = 0.5;
/** A stretch of a segment shorter than this (µm) is no stretch. */
export const MIN_PIECE_UM = 1;

/** A plane's height over the plan: `gx·x + gy·y + c` (µm), `gx` and `gy` its slope along x and y. */
export interface Height {
  gx: number;
  gy: number;
  c: number;
}

/**
 * The plane through a ring of vertices and their heights, from all of them: its normal by Newell's sums (exact for
 * a planar ring, whatever its shape), its offset the mean over the vertices. `undefined` when the ring stands on
 * its edge in plan (no area).
 */
export function heightOf(ring: readonly Pt[], z: readonly Um[], visit?: () => void): Height | undefined {
  let [nx, ny, nz] = [0, 0, 0];
  const n = ring.length;
  for (let i = 0; i < n; i++) {
    visit?.();
    const j = (i + 1) % n;
    const [xi, yi] = ring[i] as Pt;
    const [xj, yj] = ring[j] as Pt;
    const [zi, zj] = [z[i] as number, z[j] as number];
    nx += (yi - yj) * (zi + zj);
    ny += (zi - zj) * (xi + xj);
    nz += (xi - xj) * (yi + yj);
  }
  if (nz === 0) return undefined;
  const [gx, gy] = [-nx / nz, -ny / nz];
  let c = 0;
  for (let i = 0; i < n; i++) {
    visit?.();
    const [x, y] = ring[i] as Pt;
    c += (z[i] as number) - gx * x - gy * y;
  }
  return { gx, gy, c: c / n };
}

export const heightAt = (h: Height, x: number, y: number): number => h.gx * x + h.gy * y + h.c;

/** Where a point stands against a ring: `1` inside, `0` on an edge (within {@link ON_EDGE_UM}), `-1` outside. */
export function sideOf(ring: readonly Pt[], x: number, y: number, visit?: () => void): -1 | 0 | 1 {
  const n = ring.length;
  let inside = false;
  for (let i = 0; i < n; i++) {
    visit?.();
    const [ax, ay] = ring[i] as Pt;
    const [bx, by] = ring[(i + 1) % n] as Pt;
    if (onSegment(x, y, ax, ay, bx, by)) return 0;
    if (ay > y !== by > y && x < ax + ((y - ay) * (bx - ax)) / (by - ay)) inside = !inside;
  }
  return inside ? 1 : -1;
}

/** Whether a point lies on segment `a`→`b`, within {@link ON_EDGE_UM} (squared distances: no square root decides it). */
export function onSegment(x: number, y: number, ax: number, ay: number, bx: number, by: number): boolean {
  const [dx, dy] = [bx - ax, by - ay];
  const len2 = dx * dx + dy * dy;
  const t = len2 > 0 ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / len2)) : 0;
  const [ox, oy] = [x - (ax + t * dx), y - (ay + t * dy)];
  return ox * ox + oy * oy <= ON_EDGE_UM * ON_EDGE_UM;
}

/** Twice the signed area of a ring: positive when it turns counter-clockwise in plan axes (x right, y down). */
export function signedArea2(ring: readonly Pt[]): number {
  let s = 0;
  const n = ring.length;
  for (let i = 0; i < n; i++) {
    const [ax, ay] = ring[i] as Pt;
    const [bx, by] = ring[(i + 1) % n] as Pt;
    s += ax * by - bx * ay;
  }
  return s;
}

/** An oblique edge shared with shorter than this (µm) may only meet the segment: it is cut where it crosses. */
const MIN_ROUNDED_UM = 1000;

/** A stretch of a segment that lies along edge `edge` of a ring but for the rounding of the four ends. */
export interface Rounded {
  span: Span;
  edge: number;
}

/**
 * The stretch of `a`→`b` that runs beside `p`→`q` no further off than rounding alone can put it. An oblique line's
 * points each round by up to half a micrometre an axis, so two stretches of one line are no longer parallel, and
 * each end leaves the other's line by at most `(|dx| + |dy|) / length`. A line along an axis keeps its points.
 */
function roundedSpan(a: Pt, b: Pt, p: Pt, q: Pt): Span | undefined {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  if (!dx || !dy || p[0] === q[0] || p[1] === q[1]) return undefined;
  const len2 = dx * dx + dy * dy;
  const along = (r: Pt): number => ((r[0] - a[0]) * dx + (r[1] - a[1]) * dy) / len2;
  const off = (r: Pt): number => (r[0] - a[0]) * dy - (r[1] - a[1]) * dx;
  const [tp, tq] = [along(p), along(q)];
  const [t0, t1] = [Math.max(0, Math.min(tp, tq)), Math.min(1, Math.max(tp, tq))];
  if (t1 <= t0 || (t1 - t0) * (t1 - t0) * len2 < MIN_ROUNDED_UM * MIN_ROUNDED_UM) return undefined;
  const [op, oq] = [off(p), off(q)];
  const reach = Math.abs(dx) + Math.abs(dy);
  const beside = (t: number): boolean => Math.abs(op + ((t - tp) / (tq - tp)) * (oq - op)) <= reach;
  return beside(t0) && beside(t1) ? [t0, t1] : undefined;
}

/**
 * The parameters along segment `a`→`b` (0 at `a`, 1 at `b`) where it meets an edge of `ring`: crossings, touches,
 * and the ends of a stretch it shares with an edge. With 0 and 1, sorted, each once: at most two an edge.
 * With `rounded`, a stretch shared but for rounding ({@link roundedSpan}) is cut at its ends, not where the two
 * lines happen to cross, and added to that list.
 */
export function cutsOf(a: Pt, b: Pt, ring: readonly Pt[], rounded?: Rounded[]): number[] {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const len2 = dx * dx + dy * dy;
  const ts: number[] = [0, 1];
  const n = ring.length;
  for (let i = 0; i < n; i++) {
    const p = ring[i] as Pt;
    const q = ring[(i + 1) % n] as Pt;
    const [ex, ey] = [q[0] - p[0], q[1] - p[1]];
    const den = dx * ey - dy * ex;
    const [wx, wy] = [p[0] - a[0], p[1] - a[1]];
    if (len2 === 0) continue;
    if (den === 0 && wx * dy - wy * dx === 0) {
      // On one line: only a shared stretch counts, its ends as this segment's parameters.
      for (const r of [p, q]) {
        const t = ((r[0] - a[0]) * dx + (r[1] - a[1]) * dy) / len2;
        if (t > 0 && t < 1) ts.push(t);
      }
      continue;
    }
    const span = rounded && roundedSpan(a, b, p, q);
    if (span) {
      pushAll(ts, span);
      rounded.push({ span, edge: i });
      continue;
    }
    if (den === 0) continue;
    const t = (wx * ey - wy * ex) / den;
    const s = (wx * dy - wy * dx) / den;
    if (t > 0 && t < 1 && s >= 0 && s <= 1) ts.push(t);
  }
  ts.sort((x, y) => x - y);
  return ts.filter((t, i) => i === 0 || t !== ts[i - 1]);
}

/** A stretch of a segment, as parameters `[t0, t1]` along it. */
export type Span = [number, number];

/**
 * The stretches of `a`→`b` strictly inside `ring` (on its edge is not inside). With `rounded`, a stretch that would
 * be on an edge but for rounding is on it.
 */
export function insideSpans(a: Pt, b: Pt, ring: readonly Pt[], rounded?: Rounded[]): Span[] {
  const ts = cutsOf(a, b, ring, rounded);
  const out: Span[] = [];
  for (let k = 0; k + 1 < ts.length; k++) {
    const [t0, t1] = [ts[k] as number, ts[k + 1] as number];
    const m = (t0 + t1) / 2;
    if (rounded?.some(({ span }) => span[0] <= t0 && t1 <= span[1])) continue;
    if (sideOf(ring, a[0] + m * (b[0] - a[0]), a[1] + m * (b[1] - a[1])) !== 1) continue;
    const last = out[out.length - 1];
    if (last && last[1] === t0) last[1] = t1;
    else out.push([t0, t1]);
  }
  return out;
}

/** The union of stretches, sorted, overlapping ones merged. */
export function unionOf(spans: readonly Span[]): Span[] {
  const sorted = [...spans].sort((x, y) => x[0] - y[0] || x[1] - y[1]);
  const out: Span[] = [];
  for (const [t0, t1] of sorted) {
    const last = out[out.length - 1];
    if (last && t0 <= last[1]) last[1] = Math.max(last[1], t1);
    else out.push([t0, t1]);
  }
  return out;
}

/**
 * What is left of `[0, 1]` without `spans` (merged and sorted), stretches shorter than `min` (parameter) dropped;
 * with `min` 0, every stretch of some length.
 */
export function rest(spans: readonly Span[], min: number): Span[] {
  const out: Span[] = [];
  let at = 0;
  const keep = (t0: number, t1: number): boolean => (min > 0 ? t1 - t0 >= min : t1 > t0);
  for (const [t0, t1] of spans) {
    if (keep(at, t0)) out.push([at, t0]);
    at = Math.max(at, t1);
  }
  if (keep(at, 1)) out.push([at, 1]);
  return out;
}

/**
 * The point at parameter `t` of `a`→`b`, in whole micrometres rounded as the Scene3D rounds ({@link roundUm}: half
 * away from zero, so a plan mirrored about an axis gives every point mirrored); the ends exactly.
 */
export function pointAt(a: Pt, b: Pt, t: number): Pt {
  if (t === 0) return [a[0], a[1]];
  if (t === 1) return [b[0], b[1]];
  return [roundUm(a[0] + t * (b[0] - a[0])), roundUm(a[1] + t * (b[1] - a[1]))];
}

/** A plan box `[x0, y0, x1, y1]`. */
export type Box = [number, number, number, number];

export function boxOf(rings: ReadonlyArray<readonly Pt[]>): Box {
  let [x0, y0, x1, y1] = [
    Number.POSITIVE_INFINITY,
    Number.POSITIVE_INFINITY,
    Number.NEGATIVE_INFINITY,
    Number.NEGATIVE_INFINITY,
  ];
  for (const r of rings)
    for (const [x, y] of r) {
      x0 = Math.min(x0, x);
      y0 = Math.min(y0, y);
      x1 = Math.max(x1, x);
      y1 = Math.max(y1, y);
    }
  return [x0, y0, x1, y1];
}

/** Whether two boxes meet (touching counts: an edge on an edge is where a stretch is shared). */
export const boxesMeet = (p: Box, q: Box): boolean => p[0] <= q[2] && q[0] <= p[2] && p[1] <= q[3] && q[1] <= p[3];
