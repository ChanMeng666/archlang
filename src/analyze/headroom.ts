/**
 * `describe --facts headroom` (card RM9.73): per room, the floor under each clear-height band of a
 * declared roof lining and the lines between the bands, the measurement the sloped-ceilings design
 * (`docs/plans/product-roadmap/design/sloped-ceilings.md`, conventions C1–C10) defines.
 *
 * The clear height at a plan point is the lining's height there, `RRoof.surfaces` of kind `ceiling`
 * on the room's own storey (mm above its finished floor, C1/C8), and where a storey stands above, never
 * more than this storey's clear height under its slab (C5, the figure `describe()` reports as
 * `clear_height`): the lining is capped flat there. The thresholds are 1000 and
 * 2000 mm ({@link HEADROOM_THRESHOLDS_MM}); a point at exactly a threshold is in the upper band
 * (C9). The floor is measured between finished faces (C2): the room on its wall centrelines, clipped
 * to each lining patch (which already stops at the bearing ring's inner faces), less every wall's
 * band and every `void` of the storey, overlapping bands taken once. Areas are horizontal and exact
 * (`src/geometry/slab-area.ts`), unrounded until printed. A line is where two DIFFERENT bands meet
 * on covered floor: a threshold crossing inside a sloped patch, or a seam between patches whose
 * sides differ (a flat collar at exactly a threshold); a room edge, a wall and a seam between
 * patches of one band draw none.
 *
 * A room is measured or omitted with its reason, never given zeros: `no-lining` (no patch over it),
 * `curved-room` (a circle or an arc edge), `curved-wall` (a wall with an arc near it),
 * `overlapping-ceilings` (two roofs' patches over the same floor), `out-of-range` (a figure past
 * `MODEL_RANGE_MM`) or `budget`. Floor no patch covers is `uncovered_m2`, beside the bands.
 *
 * Step meter (`MAX_EVAL_STEPS`, `src/expr.ts`): each storey runs under its own meter
 * (`withStepMeter(0, …)`), so a figure never depends on another storey, and every scan, clip, edge
 * list, slab cut, slab sweep and line read is charged its read count ({@link RING_READS_PER_STEP}
 * to a step) right before it runs. Past the budget the room in progress and every later room of
 * that storey read `budget`, in source order.
 */

import type { Point } from "../ast.js";
import { chargeSteps, StepLimitSignal, withStepMeter } from "../expr.js";
import { RING_READS_PER_STEP } from "../geometry/polygon.js";
import { roomRing } from "../geometry/room-ring.js";
import {
  clipToBox,
  edgesOf,
  meetIntervals,
  pairReads,
  ringArea2,
  sideCover,
  type SlabEdge,
  slabAreas,
  slabBreaks,
  slabReads,
} from "../geometry/slab-area.js";
import { ceilingOf, type ResolvedPlan, type RRoof, type RRoom, type RVoid } from "../ir.js";
import { fmt2, MODEL_RANGE_MM } from "../num-format.js";
import { r2 } from "../describe/shared.js";
import { storeyNetAreaBands } from "./net-area-memo.js";

/** The clear heights the bands are cut at, mm, ascending (the design's 1.00 m and 2.00 m). */
export const HEADROOM_THRESHOLDS_MM: readonly number[] = [1000, 2000];

/** Why a room has no bands. */
export type HeadroomOmitted =
  | "no-lining"
  | "curved-room"
  | "curved-wall"
  | "overlapping-ceilings"
  | "out-of-range"
  | "budget";

/** One room, unrounded: what the drawing (RM9.74) and the schedule (RM9.75) read. */
export interface HeadroomMeasure {
  id: string;
  omitted?: HeadroomOmitted;
  /** Covered floor per band, mm²: index `i` is the band with `i` thresholds at or below its height. */
  bandsMm2?: number[];
  /** Floor of the room no lining covers, mm² (0 when the lining covers it all). */
  uncoveredMm2?: number;
  /** The band boundaries, each at threshold `t` (mm), from `a` to `b` (`a` the lesser x, then y). */
  lines?: { t: number; a: Point; b: Point }[];
}

/** One boundary between two bands, mm. */
export interface HeadroomLine {
  threshold_mm: number;
  from: Point;
  to: Point;
}

/** One room's clear-height bands ({@link HeadroomFacts}). */
export interface HeadroomRoom {
  id: string;
  /** Covered floor between finished faces, m² (the bands' unrounded sum, rounded). */
  floor_m2?: number;
  /** The covered floor by clear height, m². */
  bands?: { from_2_m2: number; from_1_to_2_m2: number; under_1_m2: number };
  /** Floor of the room no lining covers, m²; present only when some is. */
  uncovered_m2?: number;
  uncovered_reason?: "no-lining";
  /** The boundaries between bands, by threshold, then `from.x`, then `from.y`. */
  lines?: HeadroomLine[];
  /** Why the room is not measured (no bands then, never zeros). */
  omitted?: HeadroomOmitted;
}

/** `describe().headroom`: one storey's rooms, in source order. */
export interface HeadroomFacts {
  thresholds_mm: number[];
  rooms: HeadroomRoom[];
}

/** A lining patch: its box, the heights at its corners and the axis its height varies along. */
interface Patch {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  /** Heights at (x0,y0), (x1,y0), (x1,y1), (x0,y1). */
  z: [number, number, number, number];
  /** Slabs along y (the height varies with y). */
  swap: boolean;
}

const charge = (reads: number): void => chargeSteps(Math.ceil(reads / RING_READS_PER_STEP));

/** How many thresholds lie at or below `h`; at exactly one, below it when the height falls moving into the side (`d` < 0). */
function bandNear(h: number, d: number): number {
  let n = 0;
  for (const t of HEADROOM_THRESHOLDS_MM) if (h > t || (h === t && d >= 0)) n++;
  return n;
}

function patchOf(ring: readonly Point[], z: readonly number[]): Patch {
  const xs = ring.map((p) => p.x);
  const ys = ring.map((p) => p.y);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const zAt = (x: number, y: number) => z[ring.findIndex((p) => p.x === x && p.y === y)]!;
  const c: Patch["z"] = [zAt(x0, y0), zAt(x1, y0), zAt(x1, y1), zAt(x0, y1)];
  // A patch varies along one axis (RM9.72): along x unless its x-edges are level.
  return {
    x0,
    y0,
    x1,
    y1,
    z: c,
    swap: c[0] === c[1] && c[3] === c[2] && c[0] !== c[3],
  };
}

/** The patch in its slab frame: `lo..hi` along the slab axis, heights `zl`/`zh` at its two ends. */
function frameOf(p: Patch): { lo: number; hi: number; zl: number; zh: number } {
  return p.swap ? { lo: p.y0, hi: p.y1, zl: p.z[0], zh: p.z[3] } : { lo: p.x0, hi: p.x1, zl: p.z[0], zh: p.z[1] };
}

/** Where the patch's height crosses `t`, strictly inside it, on its slab axis (from its lower end). */
function crossing(p: Patch, t: number): number | undefined {
  const { lo, hi, zl, zh } = frameOf(p);
  if (!(Math.min(zl, zh) < t && t < Math.max(zl, zh))) return undefined;
  const [ua, za, ub, zb] = zl < zh ? [lo, zl, hi, zh] : [hi, zh, lo, zl];
  return ua + ((t - za) * (ub - ua)) / (zb - za);
}

/** The height at `u` on the slab axis. */
function heightAt(p: Patch, u: number): number {
  const { lo, hi, zl, zh } = frameOf(p);
  return zl === zh ? zl : zl + ((zh - zl) * (u - lo)) / (hi - lo);
}

interface Storey {
  /** The clear height of the storey when one stands above it (C5): no point reads higher. */
  cap: number;
  patches: Patch[];
  /** Boxes two patches share with positive area. */
  overlaps: [number, number, number, number][];
  /** Each wall's band as rings, with its box and whether it curves; then each void's rectangles. */
  cutters: {
    rings: Point[][];
    box: [number, number, number, number];
    curved: boolean;
  }[];
}

function storeyOf(ir: ResolvedPlan, cap: number): Storey {
  const patches: Patch[] = [];
  const voids: RVoid[] = [];
  charge(ir.elements.length);
  for (const e of ir.elements) {
    if (e.kind === "roof")
      for (const s of (e as RRoof).surfaces ?? []) if (s.kind === "ceiling") patches.push(patchOf(s.ring, s.z));
    if (e.kind === "void") voids.push(e as RVoid);
  }
  charge(patches.length * patches.length);
  const overlaps: Storey["overlaps"] = [];
  for (const [i, a] of patches.entries())
    for (const b of patches.slice(i + 1)) {
      const o: [number, number, number, number] = [
        Math.max(a.x0, b.x0),
        Math.max(a.y0, b.y0),
        Math.min(a.x1, b.x1),
        Math.min(a.y1, b.y1),
      ];
      if (o[2] > o[0] && o[3] > o[1]) overlaps.push(o);
    }
  const cutters: Storey["cutters"] = [];
  if (patches.length === 0) return { cap, patches, overlaps, cutters };
  // The bands describe's net area reads, memoised there. Charged their build's count whether or not
  // the memo holds them, so the budget's verdict never depends on what an earlier call warmed.
  charge(ir.walls.reduce((n, w) => n + 2 * w.points.length + 2, 0));
  const bands = storeyNetAreaBands(ir.walls);
  charge(bands.reduce((n, b) => n + b.loops.reduce((m, l) => m + l.length, 0), 0));
  for (const b of bands)
    cutters.push({
      rings: b.loops.map((l) => l.map((e) => (e.t === "line" ? e.a : e.arc.a))),
      box: [b.box.minX, b.box.minY, b.box.maxX, b.box.maxY],
      curved: b.loops.some((l) => l.some((e) => e.t === "arc")),
    });
  for (const v of voids)
    for (const r of v.parts ?? [{ at: v.at, size: v.size }]) {
      const [x, y, w, h] = [r.at.x, r.at.y, r.size.w, r.size.h];
      cutters.push({
        rings: [
          [
            { x, y },
            { x: x + w, y },
            { x: x + w, y: y + h },
            { x, y: y + h },
          ],
        ],
        box: [x, y, x + w, y + h],
        curved: false,
      });
    }
  return { cap, patches, overlaps, cutters };
}

const meets = (a: readonly number[], b: readonly number[]): boolean =>
  a[0]! <= b[2]! && b[0]! <= a[2]! && a[1]! <= b[3]! && b[1]! <= a[3]!;

/** The covered floor's edges of one subject with the cutters, charged before they are built. */
function edges(subject: readonly Point[], cutters: readonly Point[][][], swap: boolean): SlabEdge[] {
  charge(subject.length + cutters.reduce((n, c) => n + c.reduce((m, r) => m + r.length, 0), 0));
  return edgesOf(subject, cutters, swap);
}

/** The covered area of `e` across `lo..hi`, cut at `extra`, into `out` by `band`. */
function area(
  e: SlabEdge[],
  groups: number,
  lo: number,
  hi: number,
  extra: number[],
  band: (u: number) => number,
  out: number[],
) {
  charge(pairReads(e.length));
  const xs = slabBreaks(e, lo, hi, extra);
  charge(slabReads(xs.length, e.length));
  slabAreas(e, groups, xs, band, out);
}

/** The covered intervals of the line `x = c` (slab frame) on both sides: left from `l`, right from `r`. */
function bothSides(l: SlabEdge[], r: SlabEdge[], groups: number, c: number): [number, number][] {
  charge(2 * l.length);
  const a = sideCover(l, groups, c, -1);
  charge(2 * r.length);
  return meetIntervals(a, sideCover(r, groups, c, 1));
}

function measureRoom(room: RRoom, st: Storey): HeadroomMeasure {
  const id = room.id;
  if (room.circle || room.edges?.some((e) => e.t === "arc")) return { id, omitted: "curved-room" };
  charge(3 * (room.poly?.length ?? 4));
  const ring = roomRing(room);
  const xs = ring.map((p) => p.x);
  const ys = ring.map((p) => p.y);
  const box: [number, number, number, number] = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  const subs: { p: Patch; s: Point[] }[] = [];
  charge(st.patches.length);
  for (const p of st.patches) {
    if (!meets([p.x0, p.y0, p.x1, p.y1], box)) continue;
    charge(4 * (ring.length + 4));
    const s = clipToBox(ring, p.x0, p.y0, p.x1, p.y1);
    if (s.length >= 3 && ringArea2(s) !== 0) subs.push({ p, s });
  }
  if (subs.length === 0) return { id, omitted: "no-lining" };
  charge(st.overlaps.length);
  for (const o of st.overlaps) {
    if (!meets(o, box)) continue;
    charge(4 * (ring.length + 4));
    const s = clipToBox(ring, o[0], o[1], o[2], o[3]);
    if (s.length >= 3 && ringArea2(s) !== 0) return { id, omitted: "overlapping-ceilings" };
  }
  charge(st.cutters.length);
  const near = st.cutters.filter((c) => meets(c.box, box));
  if (near.some((c) => c.curved && c.box[0] < box[2] && box[0] < c.box[2] && c.box[1] < box[3] && box[1] < c.box[3]))
    return { id, omitted: "curved-wall" };
  // Each cutter clipped to the room's box: inside it every winding is the same, and an edge of a long
  // wall far from the room cuts no slab of it.
  const cut: Point[][][] = [];
  for (const c of near) {
    if (c.curved) continue;
    const rings: Point[][] = [];
    for (const r of c.rings) {
      charge(4 * (r.length + 4));
      const k = clipToBox(r, box[0], box[1], box[2], box[3]);
      if (k.length >= 3) rings.push(k);
    }
    if (rings.length > 0) cut.push(rings);
  }
  const groups = cut.length + 1;
  const n = HEADROOM_THRESHOLDS_MM.length;

  const bandsMm2 = new Array<number>(n + 1).fill(0);
  const lines: { t: number; a: Point; b: Point }[] = [];
  const toWorld = (swap: boolean, c: number, v: number): Point => (swap ? { x: v, y: c } : { x: c, y: v });
  const { cap } = st;
  const sides = subs.map(({ p, s }) => {
    const f = frameOf(p);
    const e = edges(s, cut, p.swap);
    // A threshold above the cap is never reached; one AT it is, where the cap's flat begins (C6).
    const ts = HEADROOM_THRESHOLDS_MM.map((t) => (t <= cap ? crossing(p, t) : undefined));
    // Only the room's extent along the slab axis is swept.
    const [lo, hi] = p.swap ? [box[1], box[3]] : [box[0], box[2]];
    area(
      e,
      groups,
      Math.max(f.lo, lo),
      Math.min(f.hi, hi),
      ts.filter((u): u is number => u !== undefined),
      (u) => bandNear(Math.min(heightAt(p, u), cap), 0),
      bandsMm2,
    );
    ts.forEach((c, i) => {
      if (c === undefined) return;
      for (const [a, b] of bothSides(e, e, groups, c))
        lines.push({
          t: HEADROOM_THRESHOLDS_MM[i]!,
          a: toWorld(p.swap, c, a),
          b: toWorld(p.swap, c, b),
        });
    });
    return e;
  });

  // Seams: patch A's far edge on patch B's near edge, along x (a vertical line) or along y.
  for (const [i, A] of subs.entries())
    for (const [j, B] of subs.entries()) {
      if (i === j) continue;
      for (const swap of [false, true]) {
        const [a0, a1, b0] = swap ? [A.p.y0, A.p.y1, B.p.y0] : [A.p.x0, A.p.x1, B.p.x0];
        const [v0, v1] = swap
          ? [Math.max(A.p.x0, B.p.x0), Math.min(A.p.x1, B.p.x1)]
          : [Math.max(A.p.y0, B.p.y0), Math.min(A.p.y1, B.p.y1)];
        if (a1 !== b0 || !(v1 > v0) || a0 === a1) continue;
        // Each side's height along the seam (from its own corners) and its slope moving into that side.
        const side = (P: Patch, far: boolean) => {
          const [z0, z1, w0, w1] = swap
            ? far
              ? [P.z[3], P.z[2], P.x0, P.x1]
              : [P.z[0], P.z[1], P.x0, P.x1]
            : far
              ? [P.z[1], P.z[2], P.y0, P.y1]
              : [P.z[0], P.z[3], P.y0, P.y1];
          const across = swap ? (P.z[3] - P.z[0]) / (P.y1 - P.y0) : (P.z[1] - P.z[0]) / (P.x1 - P.x0);
          return {
            h: (v: number) => (z0 === z1 ? z0 : z0 + ((z1 - z0) * (v - w0)) / (w1 - w0)),
            d: far ? -across : across,
            z0,
            z1,
            w0,
            w1,
          };
        };
        const sa = side(A.p, true);
        const sb = side(B.p, false);
        // Under the cap a side reads at most the cap, flat where its lining rises past it.
        const capped = (q: typeof sa, v: number): number => {
          const h = q.h(v);
          return h > cap ? bandNear(cap, 0) : bandNear(h, q.d);
        };
        const cuts = [v0, v1];
        for (const q of [sa, sb])
          for (const t of HEADROOM_THRESHOLDS_MM)
            if (Math.min(q.z0, q.z1) < t && t < Math.max(q.z0, q.z1))
              cuts.push(q.w0 + ((t - q.z0) * (q.w1 - q.w0)) / (q.z1 - q.z0));
        const vs = [...new Set(cuts.filter((v) => v >= v0 && v <= v1))].sort((x, y) => x - y);
        // The stretches where the two sides' bands differ; only then is the seam's covered floor read.
        const differ: [number, number, number, number][] = [];
        for (let k = 0; k + 1 < vs.length; k++) {
          const m = (vs[k]! + vs[k + 1]!) / 2;
          const [ba, bb] = [capped(sa, m), capped(sb, m)];
          if (ba !== bb) differ.push([vs[k]!, vs[k + 1]!, Math.min(ba, bb), Math.max(ba, bb)]);
        }
        if (differ.length === 0) continue;
        const el = swap === A.p.swap ? sides[i]! : edges(A.s, cut, swap);
        const er = swap === B.p.swap ? sides[j]! : edges(B.s, cut, swap);
        const cover = bothSides(el, er, groups, a1);
        for (const [lo, hi, from, to] of differ)
          for (let ti = from; ti < to; ti++)
            for (const [a, b] of meetIntervals(cover, [[lo, hi]]))
              lines.push({ t: HEADROOM_THRESHOLDS_MM[ti]!, a: toWorld(swap, a1, a), b: toWorld(swap, a1, b) });
      }
    }

  // The room's own floor less the cutters, so the uncovered part is what no patch reaches.
  const net = [0];
  area(edges(ring, cut, false), groups, box[0]!, box[2]!, [], () => 0, net);
  const covered = bandsMm2.reduce((s, v) => s + v, 0);
  // Below a millionth of the room's area the difference is float noise, not floor.
  const left = net[0]! - covered;
  const uncoveredMm2 = left > 1e-6 * Math.abs(ringArea2(ring) / 2) ? left : 0;
  const kept = lines
    .filter((l) => Math.hypot(l.b.x - l.a.x, l.b.y - l.a.y) >= 0.01)
    .sort((p, q) => p.t - q.t || p.a.x - q.a.x || p.a.y - q.a.y);
  const coords = kept.flatMap((l) => [l.a.x, l.a.y, l.b.x, l.b.y]);
  if (!coords.every((v) => Math.abs(v) <= MODEL_RANGE_MM) || ![...bandsMm2, uncoveredMm2].every(Number.isFinite))
    return { id, omitted: "out-of-range" };
  return { id, bandsMm2, uncoveredMm2, lines: kept };
}

/**
 * Each storey's cap (C5), storeys ascending: its clear height under its slab when a storey stands above
 * it, else none. The one reading `describe --facts headroom` and the drawn headroom lines
 * (`src/overlays/headroom.ts`) both hand {@link measureHeadroom}, so the two never disagree.
 */
export const headroomCaps = (storeys: readonly ResolvedPlan[]): (number | undefined)[] =>
  storeys.map((s, i) => (i + 1 < storeys.length ? ceilingOf(s)?.clearHeight : undefined));

/**
 * Every storey's rooms measured, in the order given and each storey's rooms in source order, each
 * storey under its own step meter. `caps[i]`, when given, is storey `i`'s clear height under the
 * storey above (C5): the clear height is the lining's, but never more than that.
 */
export function measureHeadroom(
  plans: readonly ResolvedPlan[],
  caps: readonly (number | undefined)[] = [],
): HeadroomMeasure[][] {
  return plans.map((ir, i) => {
    const out: HeadroomMeasure[] = [];
    // One meter per storey: a figure never depends on what another storey holds.
    withStepMeter(0, () => {
      let spent = false;
      let st: Storey | undefined;
      for (const e of ir.elements) {
        if (e.kind !== "room") continue;
        const room = e as RRoom;
        if (!spent)
          try {
            st ??= storeyOf(ir, caps[i] ?? Number.POSITIVE_INFINITY);
            out.push(measureRoom(room, st));
            continue;
          } catch (signal) {
            if (!(signal instanceof StepLimitSignal)) throw signal;
            spent = true;
          }
        out.push({ id: room.id, omitted: "budget" });
      }
    });
    return out;
  });
}

const m2 = (mm2: number): number => r2(mm2 / 1e6);
/**
 * Whether `mm2` of floor is floor: what prints as at least 0.01 m², so 0.005 m² or more. The one threshold
 * of `uncovered_m2` here and of both floor tests of the WoFlV fact (`src/analyze/woflv.ts`).
 */
export const isFloorMm2 = (mm2: number): boolean => m2(mm2) > 0;
const at = (p: Point): Point => ({
  x: Number(fmt2(p.x)),
  y: Number(fmt2(p.y)),
});

/** {@link measureHeadroom}'s result, rounded once for print: one {@link HeadroomFacts} per storey. */
export function headroomFacts(measured: readonly HeadroomMeasure[][]): HeadroomFacts[] {
  return measured.map((rooms) => ({
    thresholds_mm: [...HEADROOM_THRESHOLDS_MM],
    rooms: rooms.map((r): HeadroomRoom => {
      if (r.omitted) return { id: r.id, omitted: r.omitted };
      const b = r.bandsMm2!;
      return {
        id: r.id,
        floor_m2: m2(b.reduce((s, v) => s + v, 0)),
        bands: {
          from_2_m2: m2(b[2]!),
          from_1_to_2_m2: m2(b[1]!),
          under_1_m2: m2(b[0]!),
        },
        // Present only when it prints as floor: a sliver under 0.005 m² is not reported as 0 with a reason.
        ...(isFloorMm2(r.uncoveredMm2!)
          ? {
              uncovered_m2: m2(r.uncoveredMm2!),
              uncovered_reason: "no-lining" as const,
            }
          : {}),
        lines: r.lines!.map((l) => ({
          threshold_mm: l.t,
          from: at(l.a),
          to: at(l.b),
        })),
      };
    }),
  }));
}
