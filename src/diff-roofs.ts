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
 * height and the highest point. Not its ceiling lining or anything under it (RM-D245).
 * Both sides are read after the demolition, as every other comparison reads walls: a roof or roof
 * window marked `status demolish` is not there. `existing` and `new` are not told apart.
 *
 * Bounded: the whole comparison runs under one step meter of its own ({@link MAX_EVAL_STEPS}), each
 * pass charged before it allocates; past it neither list is reported ({@link RoofDiff.omitted}),
 * never a partial one. Pure, synchronous, deterministic.
 */

import type { Point } from "./ast.js";
import { indexStatements } from "./analyze/depends.js";
import type { resolvePlan } from "./analyze.js";
import type { DescribeOptions } from "./describe.js";
import { r2 as round2 } from "./describe/shared.js";
import { EDGE_EPS_MM, isMove, offsetPhrase, ringTranslationOf } from "./diff-shape.js";
import { chargeSteps, withStepMeter } from "./expr.js";
import { costedOverlapIndex } from "./geometry/grid-index.js";
import { effectiveVertices, polygonArea, polygonBounds, RING_READS_PER_STEP } from "./geometry/polygon.js";
import { planeOf } from "./geometry/roof-plane.js";
import { edgesOf, pairReads, slabAreas, slabBreaks, slabReads } from "./geometry/slab-area.js";
import { idWritten } from "./id-deltas.js";
import type { ResolvedPlan, RRoof, RRoofWindow } from "./ir.js";

/** Two decimals, never −0 (a figure read backwards must be its negative). */
const r2 = (n: number): number => round2(n) + 0;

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
  /** The stated eaves height, mm above the storey's finished floor, at the line it is measured on. */
  eavesBeforeMm?: number;
  eavesAfterMm?: number;
  /** The highest point of its planes, on the same datum: the ridge, or a mono-pitch's upper edge. */
  ridgeBeforeMm?: number;
  ridgeAfterMm?: number;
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
  /** The step budget ran out: neither list was compared. */
  omitted?: "budget";
  /** The storey both sides' top-level facts describe (each side's lowest): its pairs, before id to
   *  after id, and its rows of the two lists. Absent when it was not compared with itself: the two
   *  lowest storeys carry different numbers, or the budget ran out. */
  lowest?: { roofs: Map<string, string>; windows: Map<string, string>; rows: Set<RoofChange | RoofWindowChange> };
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

/** The exterior planes' figures, or undefined for a roof that declares none. */
function planesOf(r: RRoof): Planes | undefined {
  const falls: number[] = [];
  let pitch = 0;
  let eaves = Infinity;
  let ridge = -Infinity;
  for (const s of r.surfaces ?? []) {
    if (s.kind !== "roof") continue;
    payReads(4 * s.ring.length);
    eaves = Math.min(eaves, s.datum.z);
    for (const z of s.z) ridge = Math.max(ridge, z);
    const p = planeOf(s);
    if (!p) continue;
    // Every plane of one roof has the statement's one pitch; the largest reads past rounding.
    pitch = Math.max(pitch, Math.atan(Math.hypot(p.gx, p.gy)) * DEG);
    // Downhill is −(gx, gy); clockwise from up the page (−y) is atan2(x, −y).
    const fall = (Math.atan2(-p.gx, p.gy) * DEG + 360) % 360;
    if (!falls.some((f) => sameAngle(f, fall))) falls.push(fall);
    chargeSteps(1 + falls.length);
  }
  return eaves === Infinity ? undefined : { falls: falls.sort((a, b) => a - b), pitch, eaves, ridge };
}

const sameAngle = (a: number, b: number): boolean => {
  const d = Math.abs(a - b) % 360;
  return Math.min(d, 360 - d) <= ANGLE_EPS_DEG;
};
const sameFalls = (a: readonly number[], b: readonly number[]): boolean => {
  chargeSteps(1 + Math.ceil((a.length * b.length) / RING_READS_PER_STEP));
  return a.length === b.length && a.every((f) => b.some((g) => sameAngle(f, g)));
};

/** Which plane figures differ, past the tolerances; a side with no planes differs in all of them. */
function planeChanges(a: Planes | undefined, b: Planes | undefined): Array<keyof Planes> {
  if (!a && !b) return [];
  if (!a || !b) return ["falls", "pitch", "eaves", "ridge"];
  return [
    ...(sameFalls(a.falls, b.falls) ? [] : ["falls" as const]),
    ...(Math.abs(a.pitch - b.pitch) <= ANGLE_EPS_DEG ? [] : ["pitch" as const]),
    ...(Math.abs(a.eaves - b.eaves) <= EDGE_EPS_MM ? [] : ["eaves" as const]),
    ...(Math.abs(a.ridge - b.ridge) <= EDGE_EPS_MM ? [] : ["ridge" as const]),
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
    const hits: Array<[T, T]> = [];
    const degree = new Map<T, number>();
    for (const a of left) {
      if (pair.has(a)) continue;
      for (const b of candidates(a)) {
        chargeSteps(1);
        if (taken.has(b) || !test(a, b)) continue;
        hits.push([a, b]);
        for (const t of [a, b]) degree.set(t, (degree.get(t) ?? 0) + 1);
      }
    }
    for (const [a, b] of hits) if (degree.get(a) === 1 && degree.get(b) === 1) join(a, b);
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
  const out: RoofDiff = { roofs: [], windows: [] };
  const done = withStepMeter(0, () => {
    const factsOf = (side: RoofSide) => {
      let index: ReturnType<typeof indexStatements> | undefined;
      const written = (e: RRoofWindow): boolean => {
        if (side.plan) index ??= indexStatements(side.plan, side.plugins);
        return idWritten(e, index);
      };
      return (s: Storey | undefined): { roofs: RoofFact[]; windows: WindowFact[] } => {
        const roofs: RoofFact[] = [];
        const windows: WindowFact[] = [];
        chargeSteps(s?.ir?.elements.length ?? 0);
        for (const e of s?.ir?.elements ?? []) {
          if (demolishedRoof(e)) continue;
          if (e.kind === "roof") {
            payReads(3 * e.ring.length);
            const ring = effectiveVertices(e.ring);
            const planes = planesOf(e);
            roofs.push({ id: e.id, ring, area: polygonArea(ring), ...(planes ? { planes } : {}) });
          } else if (e.kind === "roof_window") {
            const { id, at, width, length, footprint: ring } = e;
            windows.push({ id, written: written(e), ring, area: polygonArea(ring), at, width, length, host: e.roof });
          }
        }
        return { roofs, windows };
      };
    };
    const [readA, readB] = [factsOf(before), factsOf(after)];
    for (const [sa, sb] of storeyPairs(before, after)) {
      const [a, b] = [readA(sa), readB(sb)];
      const level = sb?.level ?? sa?.level;
      const at = level === undefined ? {} : { level };
      const roofs = pairRoofs(a.roofs, b.roofs);
      const hosts = new Map([...roofs].map(([x, y]) => [x.id, y.id]));
      const windows = pairWindows(a.windows, b.windows, hosts);
      const rows = roofRows(a.roofs, b.roofs, roofs, at);
      const windowRows = windowRowsOf(a.windows, b.windows, windows, hosts, at);
      out.roofs.push(...rows);
      out.windows.push(...windowRows);
      if (sa?.lowest && sb?.lowest)
        out.lowest = {
          roofs: hosts,
          windows: new Map([...windows].map(([x, y]) => [x.id, y.id])),
          rows: new Set([...rows, ...windowRows]),
        };
    }
  });
  return "signal" in done ? { roofs: [], windows: [], omitted: "budget" } : out;
}

function pairRoofs(before: readonly RoofFact[], after: readonly RoofFact[]): Map<RoofFact, RoofFact> {
  const offset = (a: RoofFact, b: RoofFact) => {
    payReads(6 * Math.min(a.ring.length, b.ring.length));
    return ringTranslationOf(a.ring, b.ring);
  };
  const coincide = (a: RoofFact, b: RoofFact): boolean => {
    const o = offset(a, b);
    return o !== null && !isMove(o);
  };
  const samePlanes = (a: RoofFact, b: RoofFact): boolean => planeChanges(a.planes, b.planes).length === 0;
  return pairUp(before, after, {
    exact: (r) => {
      payReads(2 * r.ring.length);
      return JSON.stringify([r.ring.map((p) => [p.x, p.y]), r.planes]);
    },
    near: [(a, b) => coincide(a, b) && samePlanes(a, b), coincide, sharesHalf],
    far: (a, b) => samePlanes(a, b) && offset(a, b) !== null,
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

const m2 = (mm2: number): number => r2(mm2 / 1e6);
/** A direction as printed: 359.999° is 0°. */
const direction = (d: number): number => r2(d) % 360;
const directions = (falls: readonly number[]): number[] => falls.map(direction).sort((a, b) => a - b);

/** The changed plane figures of the sides given, as before/after fields. */
function planeFields(
  a: Planes | undefined,
  b: Planes | undefined,
  which: ReadonlyArray<keyof Planes>,
): Partial<RoofChange> {
  const has = (k: keyof Planes): boolean => which.includes(k);
  return {
    ...(has("falls") && a ? { fallsBeforeDeg: directions(a.falls) } : {}),
    ...(has("falls") && b ? { fallsAfterDeg: directions(b.falls) } : {}),
    ...(has("pitch") && a ? { pitchBeforeDeg: r2(a.pitch) } : {}),
    ...(has("pitch") && b ? { pitchAfterDeg: r2(b.pitch) } : {}),
    ...(has("eaves") && a ? { eavesBeforeMm: r2(a.eaves) } : {}),
    ...(has("eaves") && b ? { eavesAfterMm: r2(b.eaves) } : {}),
    ...(has("ridge") && a ? { ridgeBeforeMm: r2(a.ridge) } : {}),
    ...(has("ridge") && b ? { ridgeAfterMm: r2(b.ridge) } : {}),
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
): RoofChange[] {
  const out: RoofChange[] = [];
  for (const a of before) {
    const b = pairs.get(a);
    const which = planeChanges(a.planes, b?.planes);
    const planes = planeFields(a.planes, b?.planes, which);
    if (!b) {
      out.push({ id: a.id, ...at, change: "removed", areaBeforeM2: m2(a.area), ...planes });
      continue;
    }
    const head = { ...renamed(a, b), ...at };
    payReads(6 * a.ring.length);
    const offset = ringTranslationOf(a.ring, b.ring);
    if (!offset) {
      const [p, q] = [polygonBounds(a.ring), polygonBounds(b.ring)];
      const edges = {
        top: r2(q.y - p.y),
        bottom: r2(q.y + q.h - (p.y + p.h)),
        left: r2(q.x - p.x),
        right: r2(q.x + q.w - (p.x + p.w)),
      };
      out.push({ ...head, change: "resized", areaBeforeM2: m2(a.area), areaAfterM2: m2(b.area), edges, ...planes });
    } else if (isMove(offset))
      out.push({ ...head, change: "moved", offset: { dx: r2(offset.dx), dy: r2(offset.dy) }, ...planes });
    else if (which.length > 0) out.push({ ...head, change: "changed", ...planes });
  }
  const paired = new Set(pairs.values());
  for (const b of after)
    if (!paired.has(b))
      out.push({
        id: b.id,
        ...at,
        change: "added",
        areaAfterM2: m2(b.area),
        ...planeFields(undefined, b.planes, planeChanges(undefined, b.planes)),
      });
  return out;
}

function windowRowsOf(
  before: readonly WindowFact[],
  after: readonly WindowFact[],
  pairs: ReadonlyMap<WindowFact, WindowFact>,
  hosts: ReadonlyMap<string, string>,
  at: { level?: number },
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
    const rehosted = hosts.get(a.host) !== b.host;
    const wide = a.width !== b.width;
    const long = a.length !== b.length;
    if (!moved && !rehosted && !wide && !long) continue;
    out.push({
      ...renamed(a, b),
      ...at,
      change: wide || long ? "resized" : rehosted ? "rehosted" : "moved",
      roof: b.host,
      ...(rehosted ? { roofBefore: a.host } : {}),
      ...(moved ? { offset } : {}),
      ...(wide ? { widthBeforeMm: a.width, widthAfterMm: b.width } : {}),
      ...(long ? { lengthBeforeMm: a.length, lengthAfterMm: b.length } : {}),
    });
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

const mm = (v: number): string => `${Math.round(v)} mm`;
const area = (v: number): string => `${v.toFixed(1)} m²`;
const FALL_WORDS: Readonly<Record<number, string>> = { 0: "up", 90: "right", 180: "down", 270: "left" };
const fallsPhrase = (f: readonly number[]): string => f.map((d) => FALL_WORDS[d] ?? `${d}°`).join(" and ") || "nowhere";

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
    ...part("ridge", r.ridgeBeforeMm, r.ridgeAfterMm, mm),
  ];
}

/** @internal What changed on a roof, without its name: `resized (93.5 m² → 85.0 m²; top edge +1340 mm); ridge …`. */
export function roofDetail(r: RoofChange): string {
  const planes = planesPhrase(r);
  if (r.change === "added" || r.change === "removed")
    return `${r.change} (${[area((r.areaAfterM2 ?? r.areaBeforeM2)!), ...planes].join(", ")})`;
  const parts: string[] = [];
  if (r.change === "moved") parts.push(`moved ${offsetPhrase(r.offset!)}`);
  if (r.change === "resized") {
    const edges = Object.entries(r.edges!)
      .filter(([, v]) => Math.abs(v) > EDGE_EPS_MM)
      .map(([k, v]) => `${k} edge ${v > 0 ? "+" : ""}${mm(v)}`);
    parts.push(
      `resized (${area(r.areaBeforeM2!)} → ${area(r.areaAfterM2!)}${edges.length > 0 ? `; ${edges.join(", ")}` : ""})`,
    );
  }
  if (planes.length > 0) parts.push(planes.join(", "));
  return parts.join("; ");
}

/** @internal What changed on a roof window, without its name. */
export function roofWindowDetail(w: RoofWindowChange): string {
  if (w.change === "added") return `added (${w.widthAfterMm} × ${w.lengthAfterMm} mm, in roof ${w.roof})`;
  if (w.change === "removed") return `removed (${w.widthBeforeMm} × ${w.lengthBeforeMm} mm, from roof ${w.roof})`;
  return [
    ...(w.widthBeforeMm !== undefined ? [`width ${mm(w.widthBeforeMm)} → ${mm(w.widthAfterMm!)}`] : []),
    ...(w.lengthBeforeMm !== undefined ? [`length ${mm(w.lengthBeforeMm)} → ${mm(w.lengthAfterMm!)}`] : []),
    ...(w.roofBefore !== undefined ? [`re-hosted: roof ${w.roofBefore} → roof ${w.roof}`] : []),
    ...(w.offset ? [`moved ${offsetPhrase(w.offset)}`] : []),
  ].join("; ");
}

/** @internal `roof roof_1 on level 2`. */
export const roofName = (kind: "roof" | "roof window", r: { id: string; level?: number }): string =>
  `${kind} ${r.id}${r.level === undefined ? "" : ` on level ${r.level}`}`;
