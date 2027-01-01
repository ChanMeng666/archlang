/**
 * Where along one wall segment an opening may stand (RM9.564): the stretches it must keep out of, and
 * the nearest clear centre to a wanted one. Read by the fix of `E_ATTACH_POS_RANGE` and by the hint
 * for a wall two placed components each draw. Judged here, by the lint's own defaults
 * (`src/opening-junctions.ts`, `isCorner`): the nib to a meeting wall, a door's nib to a corner, the
 * mullion to another opening, and the wall a pocket panel slides into. Not judged: where a leaf swings
 * (`W_SWING_OBSTRUCTED`, `W_SWING_ROOM_NOT_ADJACENT`, `W_LEAF_ACROSS_DOORWAY`), and what stands before the
 * opening, a piece of furniture or a column. `lint` may still report either at a place found here.
 */
import type { Point } from "./ast.js";
import { determinant, difference, innerProduct, pointAt } from "./algebra/coordinates.js";
import { doorSwing, segmentLength, segmentPointAlong, type WallSegment } from "./geometry.js";
import type { RDoor, ROpening, RWall, RWindow } from "./ir/types.js";
import { isDoubleDoorPair } from "./geometry/swing-pair.js";
import { jambsFit } from "./geometry/arc.js";
import { arcOpeningVoid } from "./geometry/arc-opening.js";
import { isCorner } from "./corner-nib.js";
import {
  FLUSH_MM,
  JUNCTION_EPS,
  JUNCTION_NIB_DEFAULTS,
  MEET_TOL_MM,
  PARALLEL_SIN,
  pocketRunNeed,
  requiredOpeningNib,
  sameSeg,
  standingJunctionSpans,
} from "./opening-junctions.js";

/** Said with a position worked out inside a placed component, which sees nothing of the plan round it. */
export const OUTSIDE_UNREAD = " The walls outside this component were not checked.";

/** An along-run stretch no part of the opening may enter. */
export interface Stretch {
  lo: number;
  hi: number;
  /** Only for a projected fix. Recheck at each actual centre, including after rounding and snapping. */
  allows?: (centre: number, half: number) => boolean;
}

/** A door, window or cased opening that already stands on some wall. */
export interface Standing {
  jambs?: "parallel" | "radial";
  at: Point;
  width: number;
  host: WallSegment | null;
  doorKind?: string;
  hinge?: RDoor["hinge"];
  swing?: RDoor["swing"];
  slide?: string;
  head?: number;
}

/** The clear wall an opening needs past its jamb towards each end of its host: a pocket door's panel. */
export interface Panel {
  a: number;
  b: number;
  /** What holds the panel on the host's straight run, in place of the host's own two ends ({@link panelOn}). */
  stops?: readonly Stretch[];
}

/** Reads {@link Panel.stops}: `src/wall-advice.ts`, which the playground's first compile does without. */
export type PanelStops = (
  panel: Panel,
  head: number | undefined,
  host: WallSegment,
  walls: readonly RWall[],
) => Stretch[];

/** `panel` for an opening on `host`: one that slides may go on along the wall's straight run past the host's ends. */
export const panelOn = (
  ctx: { walls: readonly RWall[]; attachPosFix?: { stops?: PanelStops } },
  host: WallSegment,
  panel: Panel,
  head?: number,
): Panel => (panel.a || panel.b ? { ...panel, stops: ctx.attachPosFix?.stops?.(panel, head, host, ctx.walls) } : panel);

/** What a pocket door slides into past each jamb (`W_POCKET_RUN`), or nothing for any other opening. */
export function panelOf(o: { doorKind?: string; slide?: string; width: number }): Panel {
  if (o.doorKind !== "pocket") return { a: 0, b: 0 };
  if (o.slide === "both") return { a: pocketRunNeed(o.width / 2), b: pocketRunNeed(o.width / 2) };
  const need = pocketRunNeed(o.width);
  return o.slide === "right" ? { a: 0, b: need } : { a: need, b: 0 };
}

/** Half the length an opening takes of `host`'s run: on a curve, more than half its width. */
export function halfOn(host: WallSegment, width: number, chord = false): number | undefined {
  if (!host.arc) return width / 2;
  if (chord && !jambsFit(host.arc, width, host.thickness, "parallel")) return undefined;
  const v = arcOpeningVoid(
    host.arc,
    segmentPointAlong(host, segmentLength(host) / 2),
    width,
    host.thickness,
    chord ? "parallel" : "radial",
    true,
  );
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
  const u = pointAt((host.b.x - host.a.x) / len, (host.b.y - host.a.y) / len);
  const d = difference(p, host.a);
  return Math.abs(determinant(u, d)) > tol ? undefined : innerProduct(u, d);
}

const parallel = (p: WallSegment, q: WallSegment): boolean => {
  const c = (p.b.x - p.a.x) * (q.b.y - q.a.y) - (p.b.y - p.a.y) * (q.b.x - q.a.x);
  return Math.abs(c) <= PARALLEL_SIN * segmentLength(p) * segmentLength(q);
};

/**
 * The straight run `host` is part of, as the lint reads one (`src/lint/in-line-run.ts`): the built
 * segments of one thickness that carry its line on end to end, so a wall meeting the line past an
 * in-line vertex is seen from `host`. One pass over `segs` and a sort. `offset` is `host.a`'s place on it, and
 * `line` every wall of its thickness on the line, joined or not.
 */
export function straightRun(host: WallSegment, segs: readonly WallSegment[], voided: ReadonlySet<string>) {
  const len = segmentLength(host);
  const line: { s: WallSegment; lo: number; hi: number }[] = [];
  const alone = { run: host, offset: 0, line, owns: (s: WallSegment): boolean => sameSeg(s, host) };
  if (host.arc || !(len > 0)) return alone;
  for (const s of segs) {
    if (s.arc || sameSeg(s, host) || voided.has(s.wallId) || Math.abs(s.thickness - host.thickness) > JUNCTION_EPS)
      continue;
    const [p, q] = [alongHost(host, s.a), alongHost(host, s.b)];
    if (p !== undefined && q !== undefined && p !== q) line.push({ s, lo: Math.min(p, q), hi: Math.max(p, q) });
  }
  const own = new Set<WallSegment>();
  let [lo, hi] = [0, len];
  for (const k of line.sort((p, q) => p.lo - q.lo))
    if (Math.abs(k.lo - hi) <= MEET_TOL_MM) {
      hi = k.hi;
      own.add(k.s);
    }
  for (const k of line.sort((p, q) => q.hi - p.hi))
    if (Math.abs(k.hi - lo) <= MEET_TOL_MM) {
      lo = k.lo;
      own.add(k.s);
    }
  if (own.size === 0) return alone;
  const at = (t: number): Point =>
    pointAt(host.a.x + ((host.b.x - host.a.x) / len) * t, host.a.y + ((host.b.y - host.a.y) / len) * t);
  return {
    run: { ...host, a: at(lo), b: at(hi) },
    offset: -lo,
    line,
    owns: (s: WallSegment): boolean => own.has(s) || sameSeg(s, host),
  };
}

/**
 * Every stretch of `host` an opening keeps out of: past its ends, each wall meeting its straight run
 * with the nib a jamb needs beside it, for a door the corner nib of `W_DOOR_NEAR_CORNER`, and each
 * opening of `others` with a mullion's width. `panel` is what the opening itself slides into past its
 * jambs: wall of `host`, or what its `stops` leave of the straight run, with no opening in it. Reads each of `segs` at most seven times and each of
 * `others` once: the caller charges for them.
 */
export function keepOuts(
  host: WallSegment,
  segs: readonly WallSegment[],
  voided: ReadonlySet<string>,
  door: boolean,
  others: readonly Standing[],
  panel: Panel = { a: 0, b: 0 },
  chord = door,
  moving?: RDoor | RWindow | ROpening,
): Stretch[] {
  const len = segmentLength(host);
  const inner = host.arc ? 1 - host.thickness / (2 * host.arc.r) : 1;
  const scale = chord ? inner : 1;
  const need = requiredOpeningNib(host.thickness) / scale;
  const out: Stretch[] = [
    ...(panel.stops ?? [
      { lo: -Infinity, hi: panel.a },
      { lo: len - panel.b, hi: Infinity },
    ]),
  ];
  const { run, offset, owns } = straightRun(host, segs, voided);
  for (const j of standingJunctionSpans(run, segs, voided))
    if (!owns(j.wall)) {
      const pad = need + ((j.hi - j.lo) * (1 / scale - 1)) / 2;
      const lo = j.lo - offset;
      const hi = j.hi - offset;
      const strip: Stretch = { lo: lo - pad, hi: hi + pad };
      // A cased opening can use a meeting wall's face as its jamb. It
      // still cannot cut the face or leave a sliver just beside it.
      if (moving?.kind === "opening" && !host.arc)
        strip.allows = (c, half) => {
          const gap = Math.max(lo - c - half, c - half - hi);
          return gap >= -JUNCTION_EPS && gap <= FLUSH_MM;
        };
      out.push(strip);
    }
  if (door) {
    if (isCorner(run, "a", segs, owns)) out.push({ lo: -Infinity, hi: host.thickness / scale - offset });
    if (isCorner(run, "b", segs, owns))
      out.push({ lo: segmentLength(run) - offset - host.thickness / scale, hi: Infinity });
  }

  for (const o of others) {
    if (!o.host || (!sameSeg(o.host, host) && (o.host.arc || host.arc || !parallel(o.host, host)))) continue;
    const s = alongHost(host, o.at, host.thickness / 2);
    const half = halfOn(host, o.width, o.jambs === "parallel");
    const mullion = JUNCTION_NIB_DEFAULTS.minJunctionNibMm / (o.jambs === "parallel" ? inner : scale);
    if (s === undefined || half === undefined) continue;
    // Its own panel, which way it slides being read along its own wall.
    const own = panelOf(o);
    const along = (o.host.b.x - o.host.a.x) * (host.b.x - host.a.x) + (o.host.b.y - o.host.a.y) * (host.b.y - host.a.y);
    const [toA, toB] = along < 0 ? [own.b, own.a] : [own.a, own.b];
    const strip: Stretch = {
      lo: s - half - Math.max(mullion, toA, panel.b),
      hi: s + half + Math.max(mullion, toB, panel.a),
    };
    // As in W_OPENING_OVERLAP, excuse only the shared latch of a pair.
    const { hinge, swing } = o;
    if (moving?.kind === "door" && !moving.doorKind && hinge && swing && !o.doorKind)
      strip.allows = (c, h) => {
        if (Math.abs(c - s) < h + half - JUNCTION_EPS) return false;
        const a = doorSwing({ ...moving, host, at: segmentPointAlong(host, c) });
        const b = doorSwing({ at: o.at, width: o.width, host: o.host, jambs: o.jambs, hinge, swing });
        return !!a && !!b && isDoubleDoorPair(a, b);
      };
    out.push(strip);
  }
  return out;
}

/** Does the span of half-length `half` centred on `c` keep out of every stretch? */
export const clearAt = (c: number, half: number, outs: readonly Stretch[]): boolean =>
  !outs.some((k) => k.lo < c + half - JUNCTION_EPS && k.hi > c - half + JUNCTION_EPS && !k.allows?.(c, half));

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
