/**
 * `describe --facts woflv` (card RM9.75, owner ruling RM-D189): per room, the floor under each
 * clear-height band of `describe --facts headroom` and the area the German Wohnflächenverordnung counts
 * of it (WoFlV §4 Nr. 1–2: floor with a clear height of at least 2 m in full, from 1 m to under 2 m half,
 * under 1 m none; the sloped-ceilings design's convention C10 and its Measurement basis,
 * `docs/plans/product-roadmap/design/sloped-ceilings.md`). The room schedule prints these figures and
 * computes none of its own.
 *
 * The bands are the headroom fact's one measurement ({@link measureHeadroom}), so the two never
 * disagree; the counted area is `A(2) + ½(A(1) − A(2))` over the unrounded bands, rounded once to
 * 0.01 m². A legal figure is given only for an ordinary room whose floor is fully measured and has
 * nothing on it that WoFlV §3 may deduct first. Otherwise the room keeps the bands it has and its counted
 * area is withheld, never guessed, with the reason:
 *
 * - `coverage`: the room is not measured (`withheld_by` is the headroom fact's `omitted` reason), or
 *   floor of it no lining covers, as much as the headroom fact prints as `uncovered_m2` (`uncovered`);
 * - `use`: the room is not known to be an ordinary room of the dwelling: its uses (`uses …`, else its
 *   label or id) are none (`withheld_by` empty), or one is outside {@link WOFLV_ORDINARY_USES} (those
 *   listed), or it is open to the sky (`open-air`; WoFlV §4 Nr. 3–4 weigh winter gardens and balconies
 *   apart);
 * - `deduction`: something WoFlV §3 may deduct before weighting stands on floor the bands hold (their
 *   ids): a stair (deducted with its landings when it has more than three risers), a fireplace (a
 *   chimney is deducted when over 1.50 m high and over 0.10 m²) or a column; and, though WoFlV does not
 *   name them, a lift or escalator. The plan does not settle which of these a surveyor deducts, so the
 *   room is withheld on any of them. A stair is its pieces (`piecesOf`), never the box round them, and
 *   floor a `void` already takes out of the bands (a stairwell) deducts nothing.
 *
 * A total is the unrounded sum over the storey's rooms, rounded once, and is absent when a room it
 * needs is missing: the band totals when a room has no bands, the counted total when a room's counted
 * area is withheld; `withheld_rooms` then names those rooms, never a sum over a subset. When rooms of the
 * storey overlap (as `W_ROOM_OVERLAP` finds them), their floors would be counted twice, so every total
 * is absent and `overlapping_rooms` names them; each room keeps its own figures.
 *
 * Step meter (`MAX_EVAL_STEPS`, `src/expr.ts`): each storey runs under its own meter, the overlap test
 * first, then each room's ring, element scan and clip charged before it runs; past the budget every
 * later room of that storey is withheld as `coverage` with `withheld_by` `["budget"]`, and a total the
 * overlap test did not finish is absent.
 */

import type { Point, UseKind } from "../ast.js";
import { chargeSteps, withStepMeter } from "../expr.js";
import { canonicalFixture } from "../elements/fixtures-glyphs.js";
import { RING_READS_PER_STEP } from "../geometry/polygon.js";
import type { BBox } from "../geometry/rect.js";
import { roomRing } from "../geometry/room-ring.js";
import { clipToBox, edgesOf, pairReads, ringArea2, slabAreas, slabBreaks, slabReads } from "../geometry/slab-area.js";
import { checkRoomOverlaps } from "../ir/checks.js";
import type { ResolvedPlan, RRoom, RVoid } from "../ir.js";
import { r2 } from "../describe/shared.js";
import { isVertical, piecesOf } from "../vertical.js";
import type { HeadroomMeasure } from "./headroom.js";
import { isOpenAir, rectOf, roomUses } from "./rooms.js";

/** The uses WoFlV counts as an ordinary room of the dwelling (§2(1), §4 Nr. 1–2). */
export const WOFLV_ORDINARY_USES: ReadonlySet<UseKind> = new Set<UseKind>([
  "living",
  "kitchen",
  "dining",
  "bedroom",
  "bath",
  "wc",
  "hall",
  "circulation",
  "entry",
  "office",
]);

/** Why a room's counted area is withheld ({@link WoflvRoom.withheld}). */
export type WoflvWithheld = "coverage" | "use" | "deduction";

/** One room ({@link WoflvFacts}). */
export interface WoflvRoom {
  id: string;
  /** The covered floor by clear height, m², as `headroom` reports it; absent when the room is not measured. */
  bands?: { from_2_m2: number; from_1_to_2_m2: number; under_1_m2: number };
  /** The area WoFlV §4 counts, m²; absent when {@link withheld}. */
  counted_m2?: number;
  /** Why {@link counted_m2} is absent. */
  withheld?: WoflvWithheld;
  /** What the reason rests on (see the module head); present with {@link withheld}. */
  withheld_by?: string[];
}

/** `describe().woflv`: one storey's rooms, in source order, and their totals. */
export interface WoflvFacts {
  /** The measurement rule the counted area follows. */
  profile: "WoFlV §4";
  rooms: WoflvRoom[];
  /** Each column's total, m²; a total a missing room would change is absent. */
  totals: { from_2_m2?: number; from_1_to_2_m2?: number; under_1_m2?: number; counted_m2?: number };
  /** The rooms a total leaves out, in source order; present only when a total is absent for them. */
  withheld_rooms?: string[];
  /** The rooms whose floors overlap another room's, in source order; with it every total is absent. */
  overlapping_rooms?: string[];
}

const m2 = (mm2: number): number => r2(mm2 / 1e6);
const charge = (reads: number): void => chargeSteps(Math.ceil(reads / RING_READS_PER_STEP));
const box = (r: BBox): Point[] => [
  { x: r.x, y: r.y },
  { x: r.x + r.w, y: r.y },
  { x: r.x + r.w, y: r.y + r.h },
  { x: r.x, y: r.y + r.h },
];

/** What the deduction test reads of a storey: each candidate's footprint pieces and the voids. */
interface Storey {
  candidates: { id: string; pieces: BBox[] }[];
  voids: BBox[];
}

function storeyOf(ir: ResolvedPlan): Storey {
  const candidates: Storey["candidates"] = [];
  const voids: BBox[] = [];
  charge(ir.elements.length);
  for (const e of ir.elements) {
    if (isVertical(e)) candidates.push({ id: e.id, pieces: piecesOf(e) });
    else if (e.kind === "column" || (e.kind === "furniture" && canonicalFixture(e.category) === "fireplace"))
      candidates.push({ id: e.id, pieces: [rectOf(e)] });
    else if (e.kind === "void")
      for (const p of (e as RVoid).parts ?? [e as RVoid])
        voids.push({ x: p.at.x, y: p.at.y, w: p.size.w, h: p.size.h });
  }
  return { candidates, voids };
}

/** Does `piece` hold floor of `ring` that no void takes out? Exact (slab areas), charged before each step. */
function standsOnFloor(ring: readonly Point[], piece: BBox, voids: readonly BBox[]): boolean {
  const [x0, y0, x1, y1] = [piece.x, piece.y, piece.x + piece.w, piece.y + piece.h];
  charge(4 * (ring.length + 4));
  const floor = clipToBox(ring, x0, y0, x1, y1);
  const whole = Math.abs(ringArea2(floor)) / 2;
  if (floor.length < 3 || whole === 0) return false;
  charge(voids.length);
  const cut: Point[][][] = [];
  for (const v of voids) {
    charge(4 * 8);
    const k = clipToBox(box(v), x0, y0, x1, y1);
    if (k.length >= 3 && ringArea2(k) !== 0) cut.push([k]);
  }
  if (cut.length === 0) return true;
  charge(floor.length + cut.reduce((n, [k]) => n + k!.length, 0));
  const edges = edgesOf(floor, cut, false);
  charge(pairReads(edges.length));
  const xs = slabBreaks(edges, x0, x1, []);
  charge(slabReads(xs.length, edges.length));
  const left = [0];
  slabAreas(edges, cut.length + 1, xs, () => 0, left);
  // Below a millionth of the piece's floor the difference is float noise, not floor.
  return left[0]! > 1e-6 * whole;
}

/** Why `room`, measured as `m`, has no counted area; empty when it has one. */
function withheldOf(room: RRoom, m: HeadroomMeasure, st: Storey): Pick<WoflvRoom, "withheld" | "withheld_by"> {
  if (m.omitted) return { withheld: "coverage", withheld_by: [m.omitted] };
  // As the headroom fact prints it: a sliver under 0.005 m² is not floor.
  if (m2(m.uncoveredMm2!) > 0) return { withheld: "coverage", withheld_by: ["uncovered"] };
  if (isOpenAir(room)) return { withheld: "use", withheld_by: ["open-air"] };
  const uses = [...roomUses(room)];
  const other = uses.filter((u) => !WOFLV_ORDINARY_USES.has(u)).sort();
  if (uses.length === 0 || other.length > 0) return { withheld: "use", withheld_by: other };
  charge(3 * (room.poly?.length ?? 4));
  const ring = roomRing(room);
  charge(st.candidates.length);
  const by = st.candidates.filter((c) => c.pieces.some((p) => standsOnFloor(ring, p, st.voids))).map((c) => c.id);
  return by.length > 0 ? { withheld: "deduction", withheld_by: by } : {};
}

/**
 * The rooms of `rooms` whose floors overlap another's (`W_ROOM_OVERLAP`'s test), in source order;
 * undefined when some overlap but the budget ran out before they were named.
 */
function overlapping(rooms: readonly RRoom[]): string[] | undefined {
  const clusters = checkRoomOverlaps(rooms, []);
  if (!clusters) return [];
  const ids = new Set(clusters(rooms).flatMap((c) => c.map((r) => r.id)));
  return ids.size > 0 ? rooms.filter((r) => ids.has(r.id)).map((r) => r.id) : undefined;
}

/**
 * The WoFlV facts of each storey, from the headroom measurement of the same storeys
 * (`measured[i]` is `plans[i]`'s, as {@link measureHeadroom} returns them).
 */
export function woflvFacts(plans: readonly ResolvedPlan[], measured: readonly HeadroomMeasure[][]): WoflvFacts[] {
  return plans.map((ir, i) => {
    // The headroom measure holds one entry per room, in source order (`measureHeadroom`).
    const ms = measured[i]!;
    const rooms = ir.elements.filter((e): e is RRoom => e.kind === "room");
    const why: Pick<WoflvRoom, "withheld" | "withheld_by">[] = [];
    // Undefined until the overlap test finishes (and when it cannot name the rooms).
    let overlaps: string[] | undefined;
    // One meter per storey; past it, `why` stops short and every later room reads `budget`.
    withStepMeter(0, () => {
      overlaps = overlapping(rooms);
      const st = storeyOf(ir);
      for (const [k, room] of rooms.entries()) why.push(withheldOf(room, ms[k]!, st));
    });
    const sums = [0, 0, 0, 0];
    // A total over overlapping floors, or over floors not known to be apart, would count some twice.
    let bandsWhole = overlaps !== undefined && overlaps.length === 0;
    let countedWhole = bandsWhole;
    const left: string[] = [];
    const out = rooms.map((room, k): WoflvRoom => {
      const m = ms[k]!;
      const w = why[k] ?? { withheld: "coverage", withheld_by: ["budget"] };
      if (!m.bandsMm2) bandsWhole = false;
      if (w.withheld) {
        countedWhole = false;
        left.push(room.id);
      }
      if (!m.bandsMm2) return { id: room.id, ...w };
      const [under, mid, full] = m.bandsMm2 as [number, number, number];
      const counted = full + mid / 2;
      sums[0]! += full;
      sums[1]! += mid;
      sums[2]! += under;
      sums[3]! += counted;
      return {
        id: room.id,
        bands: { from_2_m2: m2(full), from_1_to_2_m2: m2(mid), under_1_m2: m2(under) },
        ...(w.withheld ? w : { counted_m2: m2(counted) }),
      };
    });
    const overlapped = overlaps !== undefined && overlaps.length > 0;
    return {
      profile: "WoFlV §4",
      rooms: out,
      totals: {
        ...(bandsWhole ? { from_2_m2: m2(sums[0]!), from_1_to_2_m2: m2(sums[1]!), under_1_m2: m2(sums[2]!) } : {}),
        ...(countedWhole ? { counted_m2: m2(sums[3]!) } : {}),
      },
      ...(left.length > 0 ? { withheld_rooms: left } : {}),
      ...(overlapped ? { overlapping_rooms: overlaps! } : {}),
    };
  });
}
