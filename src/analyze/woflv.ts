/**
 * `describe --facts woflv` (card RM9.75, owner ruling RM-D189): per room, the floor under each
 * clear-height band of `describe --facts headroom` and the area the German Wohnflächenverordnung counts
 * of it (WoFlV §4 Nr. 1–2: floor with a clear height of at least 2 m in full, from 1 m to under 2 m half,
 * under 1 m none; the sloped-ceilings design's convention C10,
 * `docs/plans/product-roadmap/design/sloped-ceilings.md`). The room schedule prints these figures and
 * computes none of its own.
 *
 * The bands are the headroom fact's one measurement ({@link measureHeadroom}), so the two never
 * disagree; the counted area is `A(2) + ½(A(1) − A(2))` over the unrounded bands, rounded once to
 * 0.01 m². A legal figure is given only for an ordinary room whose floor is fully measured and has
 * nothing WoFlV §3(3) deducts first. Otherwise the room keeps the bands it has and its counted area is
 * withheld, never guessed, with the reason:
 *
 * - `coverage`: the room is not measured (`withheld_by` is the headroom fact's `omitted` reason), or
 *   floor of it no lining covers (`uncovered`);
 * - `use`: the room is not known to be an ordinary living room: its uses (`uses …`, else its label or
 *   id) are none (`withheld_by` empty), or one is outside {@link WOFLV_ORDINARY_USES} (those listed),
 *   or it is open to the sky (`open-air`; WoFlV §4 Nr. 3–4 weigh winter gardens and balconies apart);
 * - `deduction`: a stair, lift or escalator, a column or a fireplace stands on its floor (their ids),
 *   which WoFlV §3(3) takes out before weighting and the bands still hold.
 *
 * A total is the unrounded sum over the storey's rooms, rounded once, and is absent when a room it
 * needs is missing: the band totals when a room has no bands, the counted total when a room's counted
 * area is withheld; `withheld_rooms` then names those rooms, never a sum over a subset.
 *
 * Step meter (`MAX_EVAL_STEPS`, `src/expr.ts`): the deduction scan of each storey runs under its own
 * meter, each element read and each room clip charged before it runs; past the budget every later
 * room of that storey is withheld as `coverage` with `withheld_by` `["budget"]`.
 */

import type { UseKind } from "../ast.js";
import { chargeSteps, withStepMeter } from "../expr.js";
import { roomRing } from "../geometry/room-ring.js";
import { clipToBox, ringArea2 } from "../geometry/slab-area.js";
import type { ResolvedPlan, RRoom } from "../ir.js";
import { r2 } from "../describe/shared.js";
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

/** The element kinds whose footprint WoFlV §3(3) deducts and the bands do not. */
const DEDUCTED = new Set(["stair", "elevator", "escalator", "column"]);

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
  /** The rooms a total leaves out, in source order; present only when a total is absent. */
  withheld_rooms?: string[];
}

const m2 = (mm2: number): number => r2(mm2 / 1e6);

/** The ids of what WoFlV §3(3) deducts that stands on `room`'s floor, charged before each read. */
function deductions(room: RRoom, ir: ResolvedPlan): string[] {
  const ring = roomRing(room);
  const out: string[] = [];
  chargeSteps(ir.elements.length);
  for (const e of ir.elements) {
    const deducted =
      DEDUCTED.has(e.kind) || (e.kind === "furniture" && (e as { category?: string }).category === "fireplace");
    if (!deducted) continue;
    const r = rectOf(e as unknown as Parameters<typeof rectOf>[0]);
    chargeSteps(ring.length + 4);
    if (ringArea2(clipToBox(ring, r.x, r.y, r.x + r.w, r.y + r.h)) !== 0) out.push(e.id);
  }
  return out;
}

/** Why `room`, measured as `m`, has no counted area; empty when it has one. */
function withheldOf(room: RRoom, m: HeadroomMeasure, ir: ResolvedPlan): Pick<WoflvRoom, "withheld" | "withheld_by"> {
  if (m.omitted) return { withheld: "coverage", withheld_by: [m.omitted] };
  if (m.uncoveredMm2! > 0) return { withheld: "coverage", withheld_by: ["uncovered"] };
  if (isOpenAir(room)) return { withheld: "use", withheld_by: ["open-air"] };
  const uses = [...roomUses(room)];
  const other = uses.filter((u) => !WOFLV_ORDINARY_USES.has(u)).sort();
  if (uses.length === 0 || other.length > 0) return { withheld: "use", withheld_by: other };
  const by = deductions(room, ir);
  return by.length > 0 ? { withheld: "deduction", withheld_by: by } : {};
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
    // One meter per storey; past it, `why` stops short and every later room reads `budget`.
    withStepMeter(0, () => {
      for (const [k, room] of rooms.entries()) why.push(withheldOf(room, ms[k]!, ir));
    });
    const sums = [0, 0, 0, 0];
    let bandsWhole = true;
    let countedWhole = true;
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
    return {
      profile: "WoFlV §4",
      rooms: out,
      totals: {
        ...(bandsWhole ? { from_2_m2: m2(sums[0]!), from_1_to_2_m2: m2(sums[1]!), under_1_m2: m2(sums[2]!) } : {}),
        ...(countedWhole ? { counted_m2: m2(sums[3]!) } : {}),
      },
      ...(left.length > 0 ? { withheld_rooms: left } : {}),
    };
  });
}
