/**
 * The roof half of `diffPlans` (card RM9.308): which roofs and roof windows came, went, moved, were
 * reshaped, re-pitched or re-hosted between two plans.
 *
 * ## Every storey
 *
 * Roofs usually stand on the top storey, so unlike the rest of `diffPlans` (the lowest storey) these
 * two lists cover EVERY storey: level `n` of one side is compared with level `n` of the other, and a
 * storey only one side has contributes adds or removes. A plan without `level` blocks is one storey,
 * compared with the other side's lowest. Heights are mm above the roof's own storey's finished floor.
 *
 * ## The pairing rule
 *
 * Within one storey the passes below run in order. Each pairs only what the earlier ones left, and
 * each reads both sides alike, so swapping the sides gives the same pairs. A pass from 2 on pairs a
 * roof only when it is the one candidate of its one candidate; a tie pairs nothing. No pass reads a
 * roof's id: the language gives it no `id=`, so `roof_2` is only its position in the source.
 *
 * 1. Exactly the same outline and planes. Equal copies pair off in source order: none tells them apart.
 * 2. The same outline within {@link EDGE_EPS_MM}, and the same planes within the tolerances.
 * 3. The same outline within {@link EDGE_EPS_MM}, whatever the planes.
 * 4. Outlines that share at least half of the area they cover together ({@link MIN_SHARE}, intersection
 *    over union). So a roof one of whose edges moved by a metre is still that roof, with a new outline,
 *    and roofs that do not overlap each other can never tie above one half.
 * 5. Elsewhere: the same outline translated, with the same planes.
 *
 * An outline is the same whichever vertex it is written from and in either direction.
 * What is left is `added` or `removed`: a roof cut in two halves is one removed and two added.
 * The tolerances decide whether a PAIR changed, and only passes 2, 3 and 5 also read them to pair.
 *
 * Roof windows can carry a written id, so one WRITTEN (`id=`) on both sides pairs first. Then the same
 * passes over their own facts: 1 the same centre, size and paired host; 2 the same centre within
 * {@link EDGE_EPS_MM} and the same size; 3 the same centre; 4 footprints sharing half; 5 the same size
 * in the paired host. A row of equal windows
 * shifted along the roof by more than it overlaps is a tie, so it reads as removes and adds.
 *
 * ## What is compared
 *
 * A roof's outline, and of its declared exterior planes the directions they fall in, the pitch, the stated eaves
 * height and the highest point. Where a gable's two sides differ in pitch or eaves height, on either side of
 * the comparison, each direction's own are compared in their place. Not its ceiling lining or anything under it (RM-D245).
 * Both sides are read after the demolition, as every other comparison reads walls: a roof or roof
 * window marked `status demolish` is not there. `existing` and `new` are not told apart. So marking a
 * roof is a `removed`, unless a new roof stands where it did and pairs with it.
 *
 * Bounded: the whole comparison runs under one step meter of its own ({@link MAX_EVAL_STEPS}), each
 * pass charged before it allocates; past it neither list is reported ({@link RoofDiff.omitted}),
 * never a partial one. Pure, synchronous, deterministic.
 */

import type { resolvePlan } from "./resolve-full.js";
import type { Point } from "./ast.js";
import { indexStatements } from "./analyze/depends.js";
import type { DescribeOptions } from "./describe.js";
import { roundArea } from "./num-format.js";
import { r2 as round2 } from "./describe/shared.js";
import { EDGE_EPS_MM, isMove, offsetPhrase } from "./diff-shape.js";
import { chargeSteps, withStepMeter } from "./expr.js";
import { costedOverlapIndex } from "./geometry/grid-index.js";
import { effectiveVertices, polygonBounds, RING_READS_PER_STEP } from "./geometry/polygon.js";
import { measuredRingAreaMm2 } from "./geometry/room-ring.js";
import { planeOf } from "./geometry/roof-plane.js";
import { edgesOf, pairReads, slabAreas, slabBreaks, slabReads } from "./geometry/slab-area.js";
import { idWritten } from "./id-deltas.js";
import type { ResolvedPlan, RRoof, RRoofWindow } from "./ir.js";
import { pushAll } from "./many.js";

/** Two decimals, halves away from zero and never −0: a figure read backwards is its negative. */
const r2 = (n: number): number => (n < 0 ? -round2(-n) : round2(n)) + 0;

/** Two outlines are one roof when they share this much of the area they cover together. */
const MIN_SHARE = 0.5;
/** A pitch, or the direction a plane falls in, may drift by this much (degrees): 4 mm over 5 m. */
const ANGLE_EPS_DEG = 0.05;

/** One roof's change. The plane fields come in before/after pairs and are present only where the two
 *  sides differ (on an added or removed roof: the one side it has, when it declares planes). */
export interface RoofChange {
  /** Its resolved id on the after side (a removed roof's: on the before side). */
  id: string;
  /** Its id on the before side, when that automatic id shifted. */
  idBefore?: string;
  /** Its storey, on a plan with `level` blocks. */
  level?: number;
  /** `resized`: another outline. `moved`: the same outline elsewhere. `changed`: the same outline in
   *  the same place under other planes. A resized or moved roof carries its plane changes too. */
  change: "added" | "removed" | "moved" | "resized" | "changed";
  /** "moved" only: the translation (mm, after − before, +y down) carrying the outline onto the new one. */
  offset?: { dx: number; dy: number };
  /** Plan area of the outline (m²): both on "resized", the one side it has on an added or removed roof. */
  areaBeforeM2?: number;
  areaAfterM2?: number;
  /** "resized" only: signed mm delta of the outline's outermost line on each side (after − before). */
  edges?: { top: number; bottom: number; left: number; right: number };
  /** The directions its planes fall in, degrees clockwise from up the page, ascending: a gable with
   *  its ridge along x is `[0, 180]`. */
  fallsBeforeDeg?: number[];
  fallsAfterDeg?: number[];
  pitchBeforeDeg?: number;
  pitchAfterDeg?: number;
  /** The stated eaves height, mm above the storey's finished floor, at the line it is measured on. On a flat roof that
   *  writes one, its top. */
  eavesBeforeMm?: number;
  eavesAfterMm?: number;
  /** The highest point of its planes, on the same datum: the ridge, or a mono-pitch's upper edge. */
  ridgeBeforeMm?: number;
  ridgeAfterMm?: number;
  /** A gable whose two sides have a pitch or an eaves height of their own, on either side of the comparison: each
   *  plane's figures, by direction. They stand in for the roof's one `pitch…` and `eaves…`, which it has not. */
  sidesBefore?: RoofSideFigures[];
  sidesAfter?: RoofSideFigures[];
  /** Its wall dormers, all of them, when any differs: empty on a side that has none (on an added or removed roof: only
   *  when it has some). One that kept its place does not differ, though its `atMm` may: it moved with the building, or
   *  stood still on the plan while the wall under it grew longer, shorter or thicker. */
  dormersBefore?: RoofDormerFigures[];
  dormersAfter?: RoofDormerFigures[];
}

/** One wall dormer: the direction its roof falls in, where it stands along the eave, and its own pitch and eaves height. */
export interface RoofDormerFigures {
  fallDeg: number;
  /** From the outer face of the wall's end at the lesser coordinate to the dormer's nearer side, mm: a roof moved whole
   *  keeps it, whatever its overhang and verge. Where only that end moved, both sides are measured from where it was. */
  atMm: number;
  widthMm: number;
  pitchDeg: number;
  eavesMm: number;
}

/** One plane of a gable with unlike sides: the direction it falls in, its pitch and its stated eaves height. */
export interface RoofSideFigures {
  fallDeg: number;
  pitchDeg: number;
  eavesMm: number;
}

/** One roof window's change. */
export interface RoofWindowChange {
  id: string;
  idBefore?: string;
  level?: number;
  /** The first that applies: `resized` (width or length), `rehosted` (another roof than the one its
   *  host became), `moved`. The later ones' fields are present with an earlier change too. */
  change: "added" | "removed" | "moved" | "resized" | "rehosted";
  /** The host roof's resolved id on the after side (a removed window's: on the before side). */
  roof: string;
  /** Present when the host changed: the before side's host. */
  roofBefore?: string;
  /** How far its centre moved, in plan (mm, +y down). */
  offset?: { dx: number; dy: number };
  /** Along the plane's level line; both when it changed, the one side's on an added or removed window. */
  widthBeforeMm?: number;
  widthAfterMm?: number;
  /** Up the slope, true length in the plane. */
  lengthBeforeMm?: number;
  lengthAfterMm?: number;
}

/** @internal */
export interface RoofDiff {
  roofs: RoofChange[];
  windows: RoofWindowChange[];
  /** Measured mm² for the text only. Ids can repeat on different storeys. */
  areas: Map<RoofChange, { before?: number; after?: number }>;
  /** The previous host of each re-hosted window, in that storey's new numbering. Null if unpaired. */
  formerHosts?: Map<RoofWindowChange, string | null>;
  /** The step budget ran out: neither list was compared. */
  omitted?: "budget";
  /** The storey both sides' top-level facts describe (each side's lowest): its pairs, before id to
   *  after id, and its rows of the two lists. Absent when it was not compared with itself: the two
   *  lowest storeys carry different numbers, or the budget ran out. */
  lowest?: {
    pairs: Map<string, string>;
    /** Those marked `status demolish` on both sides, paired by the same rule. They make no row. */
    gone: Map<string, string>;
    /** Every before-side roof a window can name as its host, standing or not, to what it became. */
    hosts: Map<string, string>;
    rows: Set<RoofChange | RoofWindowChange>;
  };
}

/** What one side of the comparison reads: a resolve, and what its ids were read with. */
export type RoofSide = Pick<ReturnType<typeof resolvePlan>, "ir" | "levels" | "plan"> & {
  plugins?: DescribeOptions["plugins"];
};

interface Planes {
  falls: number[];
  pitch: number;
  eaves: number;
  ridge: number;
  /** The two planes of a gable whose pitches or eaves heights differ; `pitch` and `eaves` then speak for neither. */
  sides?: Side[];
  /** Its wall dormers, only when it has any. */
  dormers?: Dormer[];
  /** A flat roof with a written height: `eaves` alone speaks for it. */
  level?: true;
}
interface Dormer extends Side {
  /** Along the eave: its nearer side's plan coordinate, that less the wall's end, and the wall's length. */
  pos: number;
  at: number;
  wall: number;
  width: number;
}
interface Side {
  fall: number;
  pitch: number;
  eaves: number;
}
interface RoofFact {
  id: string;
  ring: Point[];
  area: number;
  planes?: Planes;
}
interface WindowFact {
  id: string;
  written: boolean;
  /** The footprint. */
  ring: Point[];
  area: number;
  at: Point;
  width: number;
  length: number;
  host: string;
}

const payReads = (reads: number): void => chargeSteps(Math.ceil(reads / RING_READS_PER_STEP));
const DEG = 180 / Math.PI;
/** Two figures of one roof this close (mm or degrees) were written as one. */
const ROUNDING_EPS = 1e-6;

/** The exterior planes' figures, or a flat roof's written height, or undefined for a roof that declares neither. */
function planesOf(r: RRoof): Planes | undefined {
  const falls: number[] = [];
  let pitch = 0;
  let eaves = Infinity;
  let ridge = -Infinity;
  const sides: Side[] = [];
  let planes = 0;
  for (const s of r.surfaces ?? []) {
    if (s.kind !== "roof") continue;
    payReads(4 * s.ring.length);
    planes++;
    eaves = Math.min(eaves, s.datum.z);
    for (const z of s.z) ridge = Math.max(ridge, z);
    const p = planeOf(s);
    if (!p) continue;
    // Every plane of one roof has the statement's one pitch, but for a gable's two sides; the largest reads past rounding.
    const steep = Math.atan(Math.hypot(p.gx, p.gy)) * DEG;
    pitch = Math.max(pitch, steep);
    // Downhill is −(gx, gy); clockwise from up the page (−y) is atan2(x, −y).
    const fall = (Math.atan2(-p.gx, p.gy) * DEG + 360) % 360;
    if (!falls.some((f) => sameAngle(f, fall))) falls.push(fall);
    if (planes <= 2) sides.push({ fall, pitch: steep, eaves: s.datum.z });
    chargeSteps(1 + falls.length);
  }
  if (eaves === Infinity)
    return r.eaves === undefined ? undefined : { falls: [], pitch: 0, eaves: r.eaves, ridge: r.eaves, level: true };
  const [a, b] = sides;
  // Only what no rounding gives is alike: within the tolerances of a CHANGE the two sides still have figures of
  // their own, and reading one for both would print, or miss, a change the plan does not have.
  const unlike =
    planes === 2 &&
    a &&
    b &&
    (Math.abs(a.pitch - b.pitch) > ROUNDING_EPS || Math.abs(a.eaves - b.eaves) > ROUNDING_EPS);
  return {
    falls: falls.sort((p, q) => p - q),
    pitch,
    eaves,
    ridge,
    ...(unlike ? { sides: sides.sort((p, q) => direction(p.fall) - direction(q.fall)) } : {}),
    ...(r.dormers ? { dormers: dormersOf(r) } : {}),
  };
}

/** Each dormer's figures, by direction and then along the eave. */
function dormersOf(r: RRoof): Dormer[] {
  payReads(32 * r.dormers!.length);
  // The bearing wall's outer face, which neither the overhang nor a verge moves; both eaves' are as long.
  const line = r.surfaces!.find((s) => s.kind === "roof")!.datum.line!;
  return r
    .dormers!.map((d) => {
      const [s, p] = [d.surfaces[0]!, planeOf(d.surfaces[0]!)!];
      const [a, b] = d.valley;
      const k = a.y === b.y ? "x" : "y";
      const [pos, end] = [Math.min(a[k], b[k]), Math.min(line[0][k], line[1][k])];
      return {
        fall: (Math.atan2(-p.gx, p.gy) * DEG + 360) % 360,
        pitch: Math.atan(Math.hypot(p.gx, p.gy)) * DEG,
        eaves: s.datum.z,
        pos,
        at: pos - end,
        wall: Math.abs(line[1][k] - line[0][k]),
        width: Math.hypot(b.x - a.x, b.y - a.y),
      };
    })
    .sort((p, q) => direction(p.fall) - direction(q.fall) || p.at - q.at);
}
/** Whether the wall under two dormers of one eave line grew or shrank at its end at the lesser coordinate alone. */
const onlyLesserEndMoved = (a: Dormer, b: Dormer): boolean => {
  const start = b.pos - b.at - (a.pos - a.at);
  return Math.abs(start) > EDGE_EPS_MM && Math.abs(start + b.wall - a.wall) <= EDGE_EPS_MM;
};
/** How far that end moved, read on a dormer of the same eave line, when it alone did. */
const shiftOf = (d: Dormer, before: readonly Dormer[]): number => {
  // All of one roof's dormers stand along its one ridge, so the first tells.
  const a = before[0];
  const along = a && (sameAngle(a.fall, d.fall) || sameAngle(a.fall, d.fall + 180));
  return along && onlyLesserEndMoved(a, d) ? d.pos - d.at - (a.pos - a.at) : 0;
};
/**
 * Along the eave, is a dormer where it was? At the same distance from the wall's end, as on a roof moved whole; or,
 * where that wall is longer, shorter or thicker, in the same place on the plan: only there when the end that the
 * distance is measured from is the one that moved. The wall must have stayed there too:
 * one of its ends where it was, or both further out (a thicker wall) or both further in. Two ends that went the same
 * way are a building that moved, and a dormer it did not take along slid along its roof.
 */
const samePlace = (a: Dormer, b: Dormer): boolean => {
  if (onlyLesserEndMoved(a, b)) return Math.abs(a.pos - b.pos) <= EDGE_EPS_MM;
  if (Math.abs(a.at - b.at) <= EDGE_EPS_MM) return true;
  if (Math.abs(a.wall - b.wall) <= EDGE_EPS_MM || Math.abs(a.pos - b.pos) > EDGE_EPS_MM) return false;
  const start = b.pos - b.at - (a.pos - a.at);
  const end = start + b.wall - a.wall;
  return Math.min(Math.abs(start), Math.abs(end)) <= EDGE_EPS_MM || start * end < 0;
};
const sameDormers = (a: readonly Dormer[] = [], b: readonly Dormer[] = []): boolean => {
  chargeSteps(1 + Math.ceil(a.length / RING_READS_PER_STEP));
  return (
    a.length === b.length &&
    a.every((s, i) => {
      const t = b[i]!;
      return sameSide(s, t) && samePlace(s, t) && Math.abs(s.width - t.width) <= EDGE_EPS_MM;
    })
  );
};

const sameSide = (a: Side, b: Side): boolean =>
  sameAngle(a.fall, b.fall) &&
  Math.abs(a.pitch - b.pitch) <= ANGLE_EPS_DEG &&
  Math.abs(a.eaves - b.eaves) <= EDGE_EPS_MM;

/** Each side's figures: a roof whose planes are alike has its one pitch and eaves height in every direction it falls. */
const sidesOf = (p: Planes): Side[] => p.sides ?? p.falls.map((fall) => ({ fall, pitch: p.pitch, eaves: p.eaves }));
const sameSides = (a: readonly Side[], b: readonly Side[]): boolean => {
  chargeSteps(1 + Math.ceil((a.length * b.length) / RING_READS_PER_STEP));
  return a.length === b.length && a.every((s) => b.some((t) => sameSide(s, t)));
};

const sameAngle = (a: number, b: number): boolean => {
  const d = Math.abs(a - b) % 360;
  return Math.min(d, 360 - d) <= ANGLE_EPS_DEG;
};
const sameFalls = (a: readonly number[], b: readonly number[]): boolean => {
  chargeSteps(1 + Math.ceil((a.length * b.length) / RING_READS_PER_STEP));
  return a.length === b.length && a.every((f) => b.some((g) => sameAngle(f, g)));
};

/** Which plane figures differ, past the tolerances; a side with no planes differs in all of them. Between flat roofs
 *  only the written height can. */
function planeChanges(a: Planes | undefined, b: Planes | undefined): Array<keyof Planes> {
  const any = a ?? b;
  if (!any) return [];
  if (any.level && (b ?? any).level) return a && b && Math.abs(a.eaves - b.eaves) <= EDGE_EPS_MM ? [] : ["eaves"];
  const flat = a?.level || b?.level;
  const sided = a?.sides !== undefined || b?.sides !== undefined;
  const dormers = a?.dormers || b?.dormers ? ["dormers" as const] : [];
  if (!a || !b || flat)
    return [
      "falls",
      ...(sided ? ["sides" as const] : ["pitch" as const]),
      ...(sided && !flat ? [] : ["eaves" as const]),
      "ridge",
      ...dormers,
    ];
  return [
    ...(sameFalls(a.falls, b.falls) ? [] : ["falls" as const]),
    ...(sided
      ? sameSides(sidesOf(a), sidesOf(b))
        ? []
        : ["sides" as const]
      : [
          ...(Math.abs(a.pitch - b.pitch) <= ANGLE_EPS_DEG ? [] : ["pitch" as const]),
          ...(Math.abs(a.eaves - b.eaves) <= EDGE_EPS_MM ? [] : ["eaves" as const]),
        ]),
    ...(Math.abs(a.ridge - b.ridge) <= EDGE_EPS_MM ? [] : ["ridge" as const]),
    ...(dormers.length === 0 || sameDormers(a.dormers, b.dormers) ? [] : dormers),
  ];
}

/** The area `a` has outside `b` (mm²), exact, each step paid for before it is taken. */
function outsideArea(a: readonly Point[], b: readonly Point[]): number {
  const n = a.length + b.length;
  payReads(pairReads(n));
  const edges = edgesOf(a, [[b]], false);
  const box = polygonBounds(a);
  const xs = slabBreaks(edges, box.x, box.x + box.w, []);
  payReads(slabReads(xs.length, n));
  const out = [0];
  slabAreas(edges, 2, xs, () => 0, out);
  return out[0]!;
}

/** Whether two rings share at least {@link MIN_SHARE} of their union. Symmetric: both differences
 *  are measured. The boxes' shared area bounds the rings', so most neighbours are never measured. */
function sharesHalf(a: { ring: Point[]; area: number }, b: { ring: Point[]; area: number }): boolean {
  payReads(a.ring.length + b.ring.length);
  const p = polygonBounds(a.ring);
  const q = polygonBounds(b.ring);
  const w = Math.min(p.x + p.w, q.x + q.w) - Math.max(p.x, q.x);
  const h = Math.min(p.y + p.h, q.y + q.h) - Math.max(p.y, q.y);
  const need = MIN_SHARE * (1 - 1e-9);
  if (w <= 0 || h <= 0 || w * h < need * Math.max(a.area, b.area)) return false;
  const apart = outsideArea(a.ring, b.ring) + outsideArea(b.ring, a.ring);
  const union = (a.area + b.area + apart) / 2;
  return union - apart >= need * union;
}

/** A ring's text whichever vertex it is written from and in either direction. */
function ringKey(r: readonly Point[]): string {
  let k = 0;
  r.forEach((p, i) => {
    const q = r[k]!;
    if (p.x < q.x || (p.x === q.x && p.y < q.y)) k = i;
  });
  const from = (step: 1 | -1): string =>
    JSON.stringify(r.map((_, i) => r[(k + step * i + r.length) % r.length]!).map((p) => [p.x, p.y]));
  const [f, b] = [from(1), from(-1)];
  return f < b ? f : b;
}

/**
 * How ring `a` became ring `b`: `same` when some reading of `b` (any first vertex, either
 * direction) puts every vertex within {@link EDGE_EPS_MM} of `a`'s; the move when every vertex went
 * the same way within that tolerance; else null. Which vertex either ring is written from decides
 * nothing: vertex 0 can only land within the tolerance of itself (`same`) or of itself plus the
 * shift of the extremes, so every reading that could match is tried. The offset is the vertices' own.
 */
function outlineShift(a: readonly Point[], b: readonly Point[]): "same" | { dx: number; dy: number } | null {
  const n = a.length;
  if (n === 0 || n !== b.length) return null;
  payReads(4 * n);
  const [p, q] = [polygonBounds(a), polygonBounds(b)];
  let best: { dx: number; dy: number; spread: number } | null = null;
  const read = (k: number, step: 1 | -1, max: number) => {
    let [x0, x1, y0, y1] = [Infinity, -Infinity, Infinity, -Infinity];
    let i = 0;
    for (; i < n && x1 - x0 <= max && y1 - y0 <= max; ) {
      const [s, t] = [a[i]!, b[(((k + step * i) % n) + n) % n]!];
      x0 = Math.min(x0, t.x - s.x);
      x1 = Math.max(x1, t.x - s.x);
      y0 = Math.min(y0, t.y - s.y);
      y1 = Math.max(y1, t.y - s.y);
      i++;
    }
    payReads(2 * i);
    return x1 - x0 <= max && y1 - y0 <= max ? { x0, x1, y0, y1 } : null;
  };
  const near = (t: Point, dx: number, dy: number): boolean =>
    Math.abs(t.x - a[0]!.x - dx) <= EDGE_EPS_MM && Math.abs(t.y - a[0]!.y - dy) <= EDGE_EPS_MM;
  for (let k = 0; k < n; k++)
    for (const step of [1, -1] as const) {
      if (near(b[k]!, 0, 0)) {
        const d = read(k, step, 2 * EDGE_EPS_MM);
        if (d && Math.max(-d.x0, d.x1, -d.y0, d.y1) <= EDGE_EPS_MM) return "same";
      }
      if (near(b[k]!, q.x - p.x, q.y - p.y)) {
        const d = read(k, step, EDGE_EPS_MM);
        const spread = d ? Math.max(d.x1 - d.x0, d.y1 - d.y0) : 0;
        if (d && (!best || spread < best.spread)) best = { dx: (d.x0 + d.x1) / 2, dy: (d.y0 + d.y1) / 2, spread };
      }
    }
  // Drifts on both sides of the tolerance are no move anyone could name: another outline.
  return best && isMove(best) ? { dx: best.dx, dy: best.dy } : null;
}

interface Fact {
  id: string;
  /** Its id was written (`id=`): roof windows only. */
  written?: boolean;
  ring: Point[];
}

/** The passes of the module header over one storey's facts. `exact` keys pass 1; `near` (passes 2–4)
 *  is asked only about facts whose boxes come within the tolerance; `far` is pass 5. */
function pairUp<T extends Fact>(
  before: readonly T[],
  after: readonly T[],
  rules: {
    exact: (t: T, side: 0 | 1) => string;
    near: ReadonlyArray<(a: T, b: T) => boolean>;
    far: (a: T, b: T) => boolean;
  },
): Map<T, T> {
  chargeSteps(before.length + after.length);
  const pair = new Map<T, T>();
  const taken = new Set<T>();
  const join = (a: T, b: T): void => {
    pair.set(a, b);
    taken.add(b);
  };
  const byId = new Map<string, T>();
  for (const b of after) if (b.written) byId.set(b.id, b);
  for (const a of before) {
    const b = a.written ? byId.get(a.id) : undefined;
    if (b) join(a, b);
  }
  let left = before.filter((a) => !pair.has(a));
  let right = after.filter((b) => !taken.has(b));
  const same = new Map<string, T[]>();
  for (const b of right) {
    const k = rules.exact(b, 1);
    const twins = same.get(k);
    if (twins) twins.push(b);
    else same.set(k, [b]);
  }
  for (const twins of same.values()) twins.reverse();
  for (const a of left) {
    const b = same.get(rules.exact(a, 0))?.pop();
    if (b) join(a, b);
  }
  left = left.filter((a) => !pair.has(a));
  right = right.filter((b) => !taken.has(b));
  if (left.length === 0 || right.length === 0) return pair;
  const boxOf = (t: T, by: number) => {
    payReads(t.ring.length);
    const b = polygonBounds(t.ring);
    return { minX: b.x - by, minY: b.y - by, maxX: b.x + b.w + by, maxY: b.y + b.h + by };
  };
  const meets = costedOverlapIndex(
    right.map((b) => boxOf(b, 0)),
    payReads,
  );
  const close = new Map(left.map((a) => [a, meets(boxOf(a, EDGE_EPS_MM)).map((i) => right[i]!)]));
  /** One pass: every free pair `test` accepts, joined where neither end has another. */
  const pass = (test: (a: T, b: T) => boolean, candidates: (a: T) => readonly T[]): void => {
    // A count and one partner each, never the list of pairs: equal rows of windows accept them all.
    const partner = new Map<T, T>();
    const degree = new Map<T, number>();
    for (const a of left) {
      if (pair.has(a)) continue;
      for (const b of candidates(a)) {
        chargeSteps(1);
        if (taken.has(b) || !test(a, b)) continue;
        partner.set(a, b);
        for (const t of [a, b]) degree.set(t, (degree.get(t) ?? 0) + 1);
      }
    }
    for (const [a, b] of partner) if (degree.get(a) === 1 && degree.get(b) === 1) join(a, b);
  };
  for (const test of rules.near) pass(test, (a) => close.get(a)!);
  pass(rules.far, () => right);
  return pair;
}

interface Storey {
  level?: number;
  ir: ResolvedPlan | null;
  lowest: boolean;
}

const storeysOf = (s: RoofSide): Storey[] =>
  s.levels.length > 0
    ? s.levels.map((l) => ({ level: l.level, ir: l.ir, lowest: l.ir === s.ir }))
    : [{ ir: s.ir, lowest: true }];

/** The storeys to compare, lowest level first. */
function storeyPairs(a: RoofSide, b: RoofSide): Array<[Storey | undefined, Storey | undefined]> {
  const [p, q] = [storeysOf(a), storeysOf(b)];
  // A plan without levels stands beside the other side's lowest storey, whatever its number.
  const flat = p[0]!.level === undefined || q[0]!.level === undefined;
  const key = (s: Storey): number => (flat && s.lowest ? -Infinity : (s.level ?? 0));
  const byKey = (ss: Storey[]) => new Map(ss.map((s) => [key(s), s]));
  const [m, n] = [byKey(p), byKey(q)];
  return [...new Set([...m.keys(), ...n.keys()])].sort((x, y) => (x < y ? -1 : 1)).map((k) => [m.get(k), n.get(k)]);
}

const offsetOf = (a: Point, b: Point) => ({ dx: r2(b.x - a.x), dy: r2(b.y - a.y) });

/** @internal A roof or roof window that comes out: the plan after the demolition has none. */
export const demolishedRoof = (e: ResolvedPlan["elements"][number]): boolean =>
  (e.kind === "roof" || e.kind === "roof_window") && e.status === "demolish";

/** @internal Compare the roofs and roof windows of two resolved plans; see the module header. */
export function diffRoofs(before: RoofSide, after: RoofSide): RoofDiff {
  const out: RoofDiff = { roofs: [], windows: [], areas: new Map() };
  const done = withStepMeter(0, () => {
    const factsOf = (side: RoofSide) => {
      let index: ReturnType<typeof indexStatements> | undefined;
      const written = (e: RRoofWindow): boolean => {
        if (side.plan) index ??= indexStatements(side.plan, side.plugins);
        return idWritten(e, index);
      };
      return (s: Storey | undefined, gone: boolean): { roofs: RoofFact[]; windows: WindowFact[] } => {
        const roofs: RoofFact[] = [];
        const windows: WindowFact[] = [];
        chargeSteps(s?.ir?.elements.length ?? 0);
        for (const e of s?.ir?.elements ?? []) {
          if (demolishedRoof(e) !== gone) continue;
          if (e.kind === "roof") {
            payReads(3 * e.ring.length);
            const ring = effectiveVertices(e.ring);
            const planes = planesOf(e);
            roofs.push({ id: e.id, ring, area: measuredRingAreaMm2(ring), ...(planes ? { planes } : {}) });
          } else if (e.kind === "roof_window") {
            const { id, at, width, length, footprint: ring } = e;
            // A plugin's own `roof_window` may lack the fields the core reads: nothing to compare.
            if (!at || !Array.isArray(ring) || ring.length < 3) continue;
            windows.push({
              id,
              written: written(e),
              ring,
              area: measuredRingAreaMm2(ring),
              at,
              width,
              length,
              host: e.roof,
            });
          }
        }
        return { roofs, windows };
      };
    };
    const [readA, readB] = [factsOf(before), factsOf(after)];
    for (const [sa, sb] of storeyPairs(before, after)) {
      const [a, b] = [readA(sa, false), readB(sb, false)];
      const level = sb?.level ?? sa?.level;
      const at = level === undefined ? {} : { level };
      const [goneA, goneB] = [readA(sa, true), readB(sb, true)];
      const ids = (m: ReadonlyMap<Fact, Fact>): Array<[string, string]> => [...m].map(([x, y]) => [x.id, y.id]);
      const roofs = pairRoofs(a.roofs, b.roofs);
      const goneRoofs = pairRoofs(goneA.roofs, goneB.roofs);
      // A window can stand in a roof that comes out, or whose mark changed: it kept its host.
      const paired = new Set([...roofs, ...goneRoofs].flat());
      const rest = (fs: RoofFact[]): RoofFact[] => fs.filter((f) => !paired.has(f));
      const marked = [...pairRoofs(rest(a.roofs), rest(goneB.roofs)), ...pairRoofs(rest(goneA.roofs), rest(b.roofs))];
      const hosts = new Map([...ids(roofs), ...ids(goneRoofs), ...ids(new Map(marked))]);
      const windows = pairWindows(a.windows, b.windows, hosts);
      const rows = roofRows(a.roofs, b.roofs, roofs, at, out.areas);
      const windowRows = windowRowsOf(a.windows, b.windows, windows, hosts, at, out);
      pushAll(out.roofs, rows);
      pushAll(out.windows, windowRows);
      if (!sa?.lowest || !sb?.lowest) continue;
      out.lowest = {
        pairs: new Map([...ids(roofs), ...ids(windows)]),
        gone: new Map([...ids(goneRoofs), ...ids(pairWindows(goneA.windows, goneB.windows, hosts))]),
        hosts,
        rows: new Set([...rows, ...windowRows]),
      };
    }
  });
  return "signal" in done ? { roofs: [], windows: [], areas: new Map(), omitted: "budget" } : out;
}

function pairRoofs(before: readonly RoofFact[], after: readonly RoofFact[]): Map<RoofFact, RoofFact> {
  const coincide = (a: RoofFact, b: RoofFact): boolean => outlineShift(a.ring, b.ring) === "same";
  const samePlanes = (a: RoofFact, b: RoofFact): boolean => planeChanges(a.planes, b.planes).length === 0;
  return pairUp(before, after, {
    exact: (r) => {
      payReads(2 * r.ring.length);
      return JSON.stringify([ringKey(r.ring), r.planes]);
    },
    near: [(a, b) => coincide(a, b) && samePlanes(a, b), coincide, sharesHalf],
    far: (a, b) => samePlanes(a, b) && outlineShift(a.ring, b.ring) !== null,
  });
}

function pairWindows(
  before: readonly WindowFact[],
  after: readonly WindowFact[],
  hosts: ReadonlyMap<string, string>,
): Map<WindowFact, WindowFact> {
  const centred = (a: WindowFact, b: WindowFact): boolean => !isMove(offsetOf(a.at, b.at));
  const sameSize = (a: WindowFact, b: WindowFact): boolean => a.width === b.width && a.length === b.length;
  // A before-side host is named as the roof it became; one that vanished matches no after-side host.
  const host = (w: WindowFact, side: 0 | 1): string | null => (side === 1 ? w.host : (hosts.get(w.host) ?? null));
  return pairUp(before, after, {
    exact: (w, side) => JSON.stringify([w.at.x, w.at.y, w.width, w.length, host(w, side)]),
    near: [(a, b) => centred(a, b) && sameSize(a, b), centred, sharesHalf],
    far: (a, b) => sameSize(a, b) && host(a, 0) === b.host,
  });
}

/** A direction as printed: 359.999° is 0°. */
const direction = (d: number): number => r2(d) % 360;
const directions = (falls: readonly number[]): number[] => falls.map(direction).sort((a, b) => a - b);
const sideFigures = (p: Planes): RoofSideFigures[] =>
  sidesOf(p)
    .map((s) => ({ fallDeg: direction(s.fall), pitchDeg: r2(s.pitch), eavesMm: r2(s.eaves) }))
    .sort((a, b) => a.fallDeg - b.fallDeg);
/** `before`: the other side's, to measure from the end its wall had where only that end moved since. */
const dormerFigures = (p: Planes, before: readonly Dormer[] = []): RoofDormerFigures[] =>
  (p.dormers ?? []).map((d) => ({
    fallDeg: direction(d.fall),
    atMm: r2(d.at + shiftOf(d, before)),
    widthMm: r2(d.width),
    pitchDeg: r2(d.pitch),
    eavesMm: r2(d.eaves),
  }));

/** The changed plane figures of the sides given, as before/after fields. */
function planeFields(
  before: Planes | undefined,
  after: Planes | undefined,
  which: ReadonlyArray<keyof Planes>,
): Partial<RoofChange> {
  const has = (k: keyof Planes): boolean => which.includes(k);
  // A flat roof has its height alone, and a gable with unlike sides no one eaves height.
  const [a, b] = [before, after].map((p) => (p?.level ? undefined : p));
  const [low, high] = [before, after].map((p) => (p?.sides ? undefined : p?.eaves));
  return {
    ...(has("falls") && a ? { fallsBeforeDeg: directions(a.falls) } : {}),
    ...(has("falls") && b ? { fallsAfterDeg: directions(b.falls) } : {}),
    ...(has("pitch") && a ? { pitchBeforeDeg: r2(a.pitch) } : {}),
    ...(has("pitch") && b ? { pitchAfterDeg: r2(b.pitch) } : {}),
    ...(has("eaves") && low !== undefined ? { eavesBeforeMm: r2(low) } : {}),
    ...(has("eaves") && high !== undefined ? { eavesAfterMm: r2(high) } : {}),
    ...(has("sides") && a ? { sidesBefore: sideFigures(a) } : {}),
    ...(has("sides") && b ? { sidesAfter: sideFigures(b) } : {}),
    ...(has("ridge") && a ? { ridgeBeforeMm: r2(a.ridge) } : {}),
    ...(has("ridge") && b ? { ridgeAfterMm: r2(b.ridge) } : {}),
    ...(has("dormers") && a ? { dormersBefore: dormerFigures(a) } : {}),
    ...(has("dormers") && b ? { dormersAfter: dormerFigures(b, a?.dormers) } : {}),
  };
}

const renamed = (a: Fact, b: Fact): { id: string; idBefore?: string } => ({
  id: b.id,
  ...(a.id === b.id ? {} : { idBefore: a.id }),
});

/** Paired and removed roofs in the before side's order, then the added ones in the after side's. */
function roofRows(
  before: readonly RoofFact[],
  after: readonly RoofFact[],
  pairs: ReadonlyMap<RoofFact, RoofFact>,
  at: { level?: number },
  areas: RoofDiff["areas"],
): RoofChange[] {
  const out: RoofChange[] = [];
  const add = (row: RoofChange, a?: RoofFact, b?: RoofFact) => {
    chargeSteps(1);
    areas.set(row, { before: a?.area, after: b?.area });
    out.push(row);
  };
  for (const a of before) {
    const b = pairs.get(a);
    const which = planeChanges(a.planes, b?.planes);
    const planes = planeFields(a.planes, b?.planes, which);
    if (!b) {
      add({ id: a.id, ...at, change: "removed", areaBeforeM2: roundArea(a.area), ...planes }, a);
      continue;
    }
    const head = { ...renamed(a, b), ...at };
    const offset = outlineShift(a.ring, b.ring);
    if (!offset) {
      const [p, q] = [polygonBounds(a.ring), polygonBounds(b.ring)];
      const edges = {
        top: r2(q.y - p.y),
        bottom: r2(q.y + q.h - (p.y + p.h)),
        left: r2(q.x - p.x),
        right: r2(q.x + q.w - (p.x + p.w)),
      };
      add(
        {
          ...head,
          change: "resized",
          areaBeforeM2: roundArea(a.area),
          areaAfterM2: roundArea(b.area),
          edges,
          ...planes,
        },
        a,
        b,
      );
    } else if (offset !== "same")
      out.push({ ...head, change: "moved", offset: { dx: r2(offset.dx), dy: r2(offset.dy) }, ...planes });
    else if (which.length > 0) out.push({ ...head, change: "changed", ...planes });
  }
  const paired = new Set(pairs.values());
  for (const b of after)
    if (!paired.has(b))
      add(
        {
          id: b.id,
          ...at,
          change: "added",
          areaAfterM2: roundArea(b.area),
          ...planeFields(undefined, b.planes, planeChanges(undefined, b.planes)),
        },
        undefined,
        b,
      );
  return out;
}

function windowRowsOf(
  before: readonly WindowFact[],
  after: readonly WindowFact[],
  pairs: ReadonlyMap<WindowFact, WindowFact>,
  hosts: ReadonlyMap<string, string>,
  at: { level?: number },
  diff: RoofDiff,
): RoofWindowChange[] {
  const out: RoofWindowChange[] = [];
  for (const a of before) {
    const b = pairs.get(a);
    if (!b) {
      const size = { widthBeforeMm: a.width, lengthBeforeMm: a.length };
      out.push({ id: a.id, ...at, change: "removed", roof: a.host, ...size });
      continue;
    }
    const offset = offsetOf(a.at, b.at);
    const moved = isMove(offset);
    const former = hosts.get(a.host);
    const rehosted = former !== b.host;
    const wide = a.width !== b.width;
    const long = a.length !== b.length;
    if (!moved && !rehosted && !wide && !long) continue;
    const row: RoofWindowChange = {
      ...renamed(a, b),
      ...at,
      change: wide || long ? "resized" : rehosted ? "rehosted" : "moved",
      roof: b.host,
      ...(rehosted ? { roofBefore: a.host } : {}),
      ...(moved ? { offset } : {}),
      ...(wide ? { widthBeforeMm: a.width, widthAfterMm: b.width } : {}),
      ...(long ? { lengthBeforeMm: a.length, lengthAfterMm: b.length } : {}),
    };
    out.push(row);
    // Keep the pairing evidence off the public row. Different storeys can reuse the same number.
    if (rehosted) {
      chargeSteps(1);
      diff.formerHosts ??= new Map();
      diff.formerHosts.set(row, former ?? null);
    }
  }
  const paired = new Set(pairs.values());
  for (const b of after)
    if (!paired.has(b)) {
      const size = { widthAfterMm: b.width, lengthAfterMm: b.length };
      out.push({ id: b.id, ...at, change: "added", roof: b.host, ...size });
    }
  return out;
}

// ---------------------------------------------------------------------------------------
// Phrases

/** Halves away from zero, as {@link r2}: an edge that moved back reads as the same length. */
const mm = (v: number): string => `${(v < 0 ? -Math.round(-v) : Math.round(v)) + 0} mm`;
const area = (mm2: number): string => `${roundArea(mm2, 10).toFixed(1)} m²`;
const FALL_WORDS: Readonly<Record<number, string>> = { 0: "up", 90: "right", 180: "down", 270: "left" };
const fallsPhrase = (f: readonly number[]): string => f.map((d) => FALL_WORDS[d] ?? `${d}°`).join(" and ") || "nowhere";

const sidesPhrase = (sides: readonly RoofSideFigures[]): string =>
  sides.map((s) => `${fallsPhrase([s.fallDeg])} ${s.pitchDeg}° from ${mm(s.eavesMm)}`).join(" and ");

const dormersPhrase = (ds: readonly RoofDormerFigures[]): string =>
  ds
    .map(
      (d) => `${fallsPhrase([d.fallDeg])} ${mm(d.widthMm)} wide at ${mm(d.atMm)}, ${d.pitchDeg}° from ${mm(d.eavesMm)}`,
    )
    .join(" and ") || "none";

/** `pitch 26° → 30°, ridge 3450 mm → 3600 mm`; a side without planes reads `none`. */
function planesPhrase(r: RoofChange): string[] {
  const part = <T>(word: string, a: T | undefined, b: T | undefined, say: (v: T) => string): string[] => {
    if (a === undefined && b === undefined) return [];
    if (r.change === "added" || r.change === "removed") return [`${word} ${say((a ?? b)!)}`];
    return [`${word} ${a === undefined ? "none" : say(a)} → ${b === undefined ? "none" : say(b)}`];
  };
  return [
    ...part("falls", r.fallsBeforeDeg, r.fallsAfterDeg, fallsPhrase),
    ...part("pitch", r.pitchBeforeDeg, r.pitchAfterDeg, (d) => `${d}°`),
    ...part("eaves", r.eavesBeforeMm, r.eavesAfterMm, mm),
    ...part("sides", r.sidesBefore, r.sidesAfter, sidesPhrase),
    ...part("ridge", r.ridgeBeforeMm, r.ridgeAfterMm, mm),
    ...part("dormers", r.dormersBefore, r.dormersAfter, dormersPhrase),
  ];
}

/** @internal What changed on a roof, without its name: `resized (93.5 m² → 85.0 m²; top edge +1340 mm); ridge …`. */
export function roofDetail(r: RoofChange, diff: RoofDiff): string {
  const measured = diff.areas.get(r);
  const planes = planesPhrase(r);
  if (r.change === "added" || r.change === "removed")
    return `${r.change} (${[area((measured!.after ?? measured!.before)!), ...planes].join(", ")})`;
  const parts: string[] = [];
  if (r.change === "moved") parts.push(`moved ${offsetPhrase(r.offset!)}`);
  if (r.change === "resized") {
    const edges = Object.entries(r.edges!)
      .filter(([, v]) => Math.abs(v) > EDGE_EPS_MM)
      .map(([k, v]) => `${k} edge ${v > 0 ? "+" : ""}${mm(v)}`);
    parts.push(
      `resized (${area(measured!.before!)} → ${area(measured!.after!)}${edges.length > 0 ? `; ${edges.join(", ")}` : ""})`,
    );
  }
  if (planes.length > 0) parts.push(planes.join(", "));
  return parts.join("; ");
}

/** @internal What changed on a roof window, without its name. */
export function roofWindowDetail(w: RoofWindowChange, roofs: RoofDiff | undefined): string {
  if (w.change === "added") return `added (${w.widthAfterMm} × ${w.lengthAfterMm} mm, in roof ${w.roof})`;
  if (w.change === "removed") return `removed (${w.widthBeforeMm} × ${w.lengthBeforeMm} mm, from roof ${w.roof})`;
  const former = roofs?.formerHosts?.get(w);
  const note = former === null ? " (removed)" : former && former !== w.roofBefore ? ` (now ${former})` : "";
  return [
    ...(w.widthBeforeMm !== undefined ? [`width ${mm(w.widthBeforeMm)} → ${mm(w.widthAfterMm!)}`] : []),
    ...(w.lengthBeforeMm !== undefined ? [`length ${mm(w.lengthBeforeMm)} → ${mm(w.lengthAfterMm!)}`] : []),
    ...(w.roofBefore !== undefined ? [`re-hosted: roof ${w.roofBefore}${note} → roof ${w.roof}`] : []),
    ...(w.offset ? [`moved ${offsetPhrase(w.offset)}`] : []),
  ].join("; ");
}

/** @internal `roof roof_1 on level 2`. */
export const roofName = (kind: "roof" | "roof window", r: { id: string; level?: number }): string =>
  `${kind} ${r.id}${r.level === undefined ? "" : ` on level ${r.level}`}`;
