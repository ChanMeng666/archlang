/**
 * Where along one wall segment an opening may stand (RM9.564): the stretches it must keep out of, and
 * the nearest clear centre to a wanted one. Read by the fix of `E_ATTACH_POS_RANGE` and by the hint
 * for a wall two placed components each draw, so neither quotes a position that `lint` then
 * reports. The measures are the lint's own defaults (`src/opening-junctions.ts`, `isCorner`).
 */
import type { Point } from "./ast.js";
import { segmentLength, segmentPointAlong, type WallSegment } from "./geometry.js";
import { arcOpeningVoid } from "./geometry/arc-band.js";
import { isCorner } from "./lint/corner-nib.js";
import {
  JUNCTION_EPS,
  JUNCTION_NIB_DEFAULTS,
  MEET_TOL_MM,
  PARALLEL_SIN,
  requiredOpeningNib,
  sameSeg,
  standingJunctionSpans,
} from "./opening-junctions.js";

/** An along-run stretch no part of the opening may enter. */
export interface Stretch {
  lo: number;
  hi: number;
}

/** A door, window or cased opening that already stands on some wall. */
export interface Standing {
  at: Point;
  width: number;
  host: WallSegment | null;
}

/** Half the length an opening takes of `host`'s run: on a curve, more than half its width. */
export function halfOn(host: WallSegment, width: number): number | undefined {
  if (!host.arc) return width / 2;
  const v = arcOpeningVoid(host.arc, segmentPointAlong(host, segmentLength(host) / 2), width, host.thickness);
  return v ? (v[1] - v[0]) / 2 : undefined;
}

/** The along-run place of `p` on `host`, or `undefined` when it is off the run by more than `tol`. */
export function alongHost(host: WallSegment, p: Point, tol = MEET_TOL_MM): number | undefined {
  if (host.arc) {
    const v = arcOpeningVoid(host.arc, p, 0, host.thickness);
    return v ? v[0] : undefined;
  }
  const len = segmentLength(host);
  if (!(len > 0)) return undefined;
  const u = { x: (host.b.x - host.a.x) / len, y: (host.b.y - host.a.y) / len };
  const d = { x: p.x - host.a.x, y: p.y - host.a.y };
  return Math.abs(u.x * d.y - u.y * d.x) > tol ? undefined : u.x * d.x + u.y * d.y;
}

const parallel = (p: WallSegment, q: WallSegment): boolean => {
  const c = (p.b.x - p.a.x) * (q.b.y - q.a.y) - (p.b.y - p.a.y) * (q.b.x - q.a.x);
  return Math.abs(c) <= PARALLEL_SIN * segmentLength(p) * segmentLength(q);
};

/**
 * Every stretch of `host` an opening keeps out of: past its ends, each meeting wall with the nib a
 * jamb needs beside it, for a door the corner nib of `W_DOOR_NEAR_CORNER`, and each opening of
 * `others` with a mullion's width. Reads each of `segs` at most five times and each of `others`
 * once: the caller charges for them.
 */
export function keepOuts(
  host: WallSegment,
  segs: readonly WallSegment[],
  voided: ReadonlySet<string>,
  door: boolean,
  others: readonly Standing[],
): Stretch[] {
  const len = segmentLength(host);
  const need = requiredOpeningNib(host.thickness);
  const out: Stretch[] = [
    { lo: -Infinity, hi: 0 },
    { lo: len, hi: Infinity },
  ];
  for (const j of standingJunctionSpans(host, segs, voided)) out.push({ lo: j.lo - need, hi: j.hi + need });
  if (door) {
    if (isCorner(host, "a", segs)) out.push({ lo: -Infinity, hi: host.thickness });
    if (isCorner(host, "b", segs)) out.push({ lo: len - host.thickness, hi: Infinity });
  }
  const mullion = JUNCTION_NIB_DEFAULTS.minJunctionNibMm;
  for (const o of others) {
    if (!o.host || (!sameSeg(o.host, host) && (o.host.arc || host.arc || !parallel(o.host, host)))) continue;
    const s = alongHost(host, o.at, host.thickness / 2);
    const half = halfOn(host, o.width);
    if (s !== undefined && half !== undefined) out.push({ lo: s - half - mullion, hi: s + half + mullion });
  }
  return out;
}

/** Does the span of half-length `half` centred on `c` keep out of every stretch? */
export const clearAt = (c: number, half: number, outs: readonly Stretch[]): boolean =>
  !outs.some((k) => k.lo < c + half - JUNCTION_EPS && k.hi > c - half + JUNCTION_EPS);

/**
 * The nearest clear centre to `c` going one way (`dir` 1: towards the host's end), on multiples of
 * `step` counted from `origin`, or `undefined` when the run ends first. One sort and one pass: the
 * centre only moves one way, and a stretch it has passed ends behind it.
 */
export function nearestClear(
  c: number,
  half: number,
  outs: readonly Stretch[],
  dir: 1 | -1,
  step: number,
  origin: number,
): number | undefined {
  // Read the run in the direction of travel, so both ways are one rule.
  const ks = outs
    .map((k) => (dir > 0 ? { lo: k.lo - half, hi: k.hi + half } : { lo: -k.hi - half, hi: -k.lo + half }))
    .sort((p, q) => p.lo - q.lo);
  const o = dir * origin;
  const onStep = (t: number): number => Math.ceil((t - o) / step - 1e-6) * step + o;
  let t = onStep(dir * c);
  for (const k of ks) {
    if (k.lo < t - JUNCTION_EPS && k.hi > t + JUNCTION_EPS) t = onStep(k.hi);
    if (!Number.isFinite(t)) return undefined;
  }
  return dir * t;
}
