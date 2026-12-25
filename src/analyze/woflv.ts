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
 * no unsettled WoFlV §3 deduction. Otherwise the room keeps the bands it has and its counted
 * area is withheld, never guessed, with the reason:
 *
 * - `coverage`: the room is not measured (`withheld_by` is the headroom fact's `omitted` reason), it is
 *   measured under the outer surface of a roof carried up from a storey below, no finished lining being
 *   declared there (`unlined`: its bands are upper limits), or floor of it no lining covers, as much as the
 *   headroom fact prints as `uncovered_m2` (`uncovered`);
 * - `use`: the room is not known to be an ordinary room of the dwelling: its uses (`uses …`, else its
 *   label or id) are none (`withheld_by` empty), or one is outside {@link WOFLV_ORDINARY_USES} (those
 *   listed), or it is open to the sky (`open-air`; WoFlV §4 Nr. 3–4 weigh winter gardens and balconies
 *   apart);
 * - `deduction`: a sealed wall ring already excluded in full by headroom qualifies under §3(3) no. 1
 *   only above both 1.50 m height (limited by the lining unless written) and 0.10 m² outer area.
 *   Otherwise withhold by wall id where the ring takes floor (rings drawn on each other each do). For a ring spanning a boundary
 *   the bands still include its inside, so withhold where that inside takes floor. Also withhold
 *   by id for objects on floor the bands hold: a stair (deducted with its landings when it has more than three risers), a fireplace
 *   or a column; and, though WoFlV does not
 *   name them, a lift or escalator. The plan does not settle which of these a surveyor deducts, so the
 *   room is withheld on any of them. A stair is its pieces (`piecesOf`), never the box round them, and
 *   floor a `void` already takes out of the bands (a stairwell) deducts nothing.
 *
 * Both floor tests, the room's uncovered floor and the floor an object stands on (summed over its pieces,
 * a stair's flights and landings), take one threshold, the one the headroom fact prints `uncovered_m2` by
 * (`isFloorMm2`): floor is 0.005 m² or more, what prints as 0.01 m²; less is a sliver, not floor, so an
 * object on less withholds nothing.
 *
 * A total is the unrounded sum over the storey's rooms, rounded once, and is absent when a room it
 * needs is missing: the band totals when a room has no bands or is `unlined`, the counted total when a room's counted
 * area is withheld; `withheld_rooms` then names those rooms, never a sum over a subset. When rooms of the
 * storey overlap (as `W_ROOM_OVERLAP` finds them), their floors would be counted twice, so every total
 * is absent and `overlapping_rooms` names them; each room keeps its own figures. Whenever a total is
 * absent, `totals_withheld` says why: `overlap`, `rooms`, or `budget` when the step budget stopped the
 * overlap test before it named every overlapping room (no partial list is given).
 *
 * Step meter (`MAX_EVAL_STEPS`, `src/expr.ts`): each storey runs under its own meter, the overlap test
 * first, then the storey's candidates and voids, every rectangle of them (a stair's pieces, a void's
 * parts) charged before it is built, then each room's ring, element scan and clip charged before it
 * runs; past the budget every later room of that storey is withheld as `coverage` with `withheld_by`
 * `["budget"]`, and every total
 * the overlap test did not finish for is absent. The deduction test cuts each piece by the storey's
 * wall bands (sealed rings filled), voids and the strips past a carried roof's line, the floor the headroom bands leave
 * out, so a column inside a wall, or where that roof is under the floor, withholds nothing.
 */

import type { Point, UseKind } from "../ast.js";
import { chargeSteps, withStepMeter } from "../expr.js";
import { canonicalFixture } from "../elements/fixture-families.js";
import { RING_READS_PER_STEP, rectRing } from "../geometry/polygon.js";
import type { BBox } from "../geometry/rect.js";
import { roomRing } from "../geometry/room-ring.js";
import { clipToBox, edgesOf, pairReads, ringArea2, slabAreas, slabBreaks, slabReads } from "../geometry/slab-area.js";
import { checkRoomOverlaps, CUT_SHORT } from "../ir/checks.js";
import type { ResolvedPlan, RRoom, RVoid } from "../ir.js";
import { r2 } from "../describe/shared.js";
import { isBlockStair, isVertical, piecesOf } from "../vertical.js";
import { joinedOf } from "./carried-roof.js";
import { type HeadroomMeasure, isFloorMm2 } from "./headroom.js";
import { storeyNetAreaBands } from "./net-area-memo.js";
import { rectOf } from "./size-rect.js";
import { roomUses } from "./room-uses.js";
import { isOpenAir } from "./room-kinds.js";
import { hasColumnBox } from "../plugin-shape.js";
import { maxOf, minOf } from "../many.js";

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
  /**
   * Why a total is absent; present exactly when one is: `overlap` (rooms overlap, named in
   * {@link overlapping_rooms}), `budget` (the step budget stopped the overlap test before it could say
   * whether, or which, rooms overlap) or `rooms` (a room a total needs is withheld, named in
   * {@link withheld_rooms}).
   */
  totals_withheld?: "overlap" | "budget" | "rooms";
}

const m2 = (mm2: number): number => r2(mm2 / 1e6);
const charge = (reads: number): void => chargeSteps(Math.ceil(reads / RING_READS_PER_STEP));

/** What the deduction test reads of a storey: each candidate's footprint pieces and what the bands leave out. */
interface Storey {
  candidates: { id: string; pieces: BBox[] }[];
  /**
   * The floor the headroom bands leave out, as the headroom measurement cuts it (`src/analyze/headroom.ts`):
   * each straight wall's band (sealed rings filled) and each void's rectangles. A curved wall's band is not
   * here: a room it reaches is not measured, so never tested.
   */
  cutters: Cutter[];
  walls: Map<string, Cutter>;
}

interface Cutter {
  rings: Point[][];
  box: BBox;
}

function storeyOf(ir: ResolvedPlan, measured: readonly HeadroomMeasure[]): Storey {
  const candidates: Storey["candidates"] = [];
  const voids: BBox[] = [];
  charge(ir.elements.length);
  for (const e of ir.elements) {
    // An element's one rectangle is its read above. A block stair's pieces (at most two per flight) and a
    // void's rectangles (each, as a cutter, also its four corners) are charged before they are built, read
    // only on those kinds: another element's `flights` or `parts` is not theirs to count.
    if (isVertical(e)) {
      if (isBlockStair(e)) charge(8 * e.flights.length);
      candidates.push({ id: e.id, pieces: piecesOf(e) });
    } else if (
      (e.kind === "column" && hasColumnBox(e)) ||
      (e.kind === "furniture" && canonicalFixture(e.category) === "fireplace")
    )
      candidates.push({ id: e.id, pieces: [rectOf(e)] });
    else if (e.kind === "void") {
      const parts = (e as RVoid).parts ?? [e as RVoid];
      charge(8 * parts.length);
      for (const p of parts) voids.push(rectOf(p));
    }
  }
  const cutters: Storey["cutters"] = [];
  const walls = new Map<string, Cutter>();
  // An object inside a flue stands on no floor. Take the measurement's decision
  // even if a different room's coverage or use keeps it out of the total.
  charge(measured.length);
  const filled = new Set<string>();
  let hasRing = false;
  for (const m of measured) {
    if (!m.enclosures) continue;
    charge(m.enclosures.length);
    hasRing = true;
    for (const e of m.enclosures) if (e.sealed) filled.add(e.id);
  }
  if (!hasRing && !candidates.length) return { candidates, cutters, walls };
  // The bands describe's net area and the headroom measurement read, memoised there. Charged their
  // build's count whether or not the memo holds them, as the headroom measurement charges them.
  charge(ir.walls.length);
  charge(ir.walls.reduce((n, w) => n + 2 * w.points.length + 2, 0));
  const bands = storeyNetAreaBands(ir.walls);
  charge(bands.reduce((n, b) => n + b.loops.reduce((m, l) => m + l.length, 0), 0));
  charge(bands.length);
  for (const b of bands)
    if (!b.loops.some((l) => l.some((e) => e.t === "arc"))) {
      const id = ir.walls[b.wallIndex]!.id;
      const cutter = {
        rings: (filled.has(id) ? [b.loops[0]!] : b.loops).map((l) => l.map((e) => (e.t === "line" ? e.a : e.arc.a))),
        box: { x: b.box.minX, y: b.box.minY, w: b.box.maxX - b.box.minX, h: b.box.maxY - b.box.minY },
      };
      cutters.push(cutter);
      walls.set(id, cutter);
    }
  for (const v of voids) cutters.push({ rings: [rectRing(v)], box: v });
  return { candidates, cutters, walls };
}

const meets = (a: BBox, b: BBox): boolean =>
  a.x <= b.x + b.w && b.x <= a.x + a.w && a.y <= b.y + b.h && b.y <= a.y + a.h;

/**
 * The floor of `ring` under `piece` that the headroom bands hold, mm²: floor no wall band, no void and no strip
 * past a carried roof's line takes out. Exact (slab areas), charged before each step. A candidate stands on
 * floor when its pieces' sum is floor by {@link isFloorMm2}. For a ring (`wall`, `piece` its box), measure
 * inside the outer face, restoring its own footprint only if it was sealed. The face is then the subject and
 * what lies outside the floor a cutter: a face that laps over itself (`overrun` in `src/geometry/band.ts`) winds
 * twice there, which a subject counts once.
 */
function floorUnder(ring: readonly Point[], piece: BBox, cutters: Storey["cutters"], wall?: Cutter): number {
  const [x0, y0, x1, y1] = [piece.x, piece.y, piece.x + piece.w, piece.y + piece.h];
  charge(4 * (ring.length + 4));
  const floor = clipToBox(ring, x0, y0, x1, y1);
  const whole = Math.abs(ringArea2(floor)) / 2;
  // A clip of fewer than three points has an area of exactly 0.
  if (!whole) return 0;
  charge(cutters.length);
  const cut: Point[][][] = [];
  let subject: readonly Point[] = floor;
  if (wall) {
    charge(4 + wall.rings[0]!.length);
    subject = wall.rings[0]!;
    // The box wound against the floor inside it: the two cancel there, and what is left covers the rest of the box.
    const box = rectRing(piece);
    cut.push([ringArea2(box) > 0 === ringArea2(floor) > 0 ? box.reverse() : box, floor]);
  }
  for (const c of cutters) {
    // Test the floor before this sealed ring took it. For a split ring leave
    // the brick in place, so only floor in its open interior can withhold.
    if (c === wall && c.rings.length === 1) continue;
    if (!meets(c.box, piece)) continue;
    const rings: Point[][] = [];
    for (const r of c.rings) {
      charge(4 * (r.length + 4));
      const k = clipToBox(r, x0, y0, x1, y1);
      // Fewer than three points have an area of exactly 0 (`ringArea2`), so they are dropped here too.
      if (ringArea2(k) !== 0) rings.push(k);
    }
    if (rings.length > 0) cut.push(rings);
  }
  if (cut.length === 0) return whole;
  charge(subject.length + cut.reduce((n, c) => n + c.reduce((m, k) => m + k.length, 0), 0));
  const edges = edgesOf(subject, cut, false);
  charge(pairReads(edges.length));
  const xs = slabBreaks(edges, x0, x1, []);
  charge(slabReads(xs.length, edges.length));
  const left = [0];
  slabAreas(edges, cut.length + 1, xs, () => 0, left);
  return left[0]!;
}

/** Why `room`, measured as `m`, has no counted area; empty when it has one. */
function withheldOf(room: RRoom, m: HeadroomMeasure, st: Storey): Pick<WoflvRoom, "withheld" | "withheld_by"> {
  if (m.omitted) return { withheld: "coverage", withheld_by: [m.omitted] };
  if (m.carried === "unlined") return { withheld: "coverage", withheld_by: ["unlined"] };
  if (isFloorMm2(m.uncoveredMm2!)) return { withheld: "coverage", withheld_by: ["uncovered"] };
  if (isOpenAir(room)) return { withheld: "use", withheld_by: ["open-air"] };
  const uses = [...roomUses(room)];
  const other = uses.filter((u) => !WOFLV_ORDINARY_USES.has(u)).sort();
  if (uses.length === 0 || other.length > 0) return { withheld: "use", withheld_by: other };
  charge(3 * (room.poly?.length ?? 4));
  const ring = roomRing(room);
  // Floor past the line where a carried roof meets it is in no band either.
  const past = (m.under ?? []).flatMap(
    (c): Point[][] => joinedOf(c)?.under ?? c.strips.map(([x, y, x1, y1]) => rectRing({ x, y, w: x1 - x, h: y1 - y })),
  );
  charge(st.candidates.length + (past.length > 0 ? st.cutters.length + 5 * past.length : 0));
  charge(past.reduce((n, r) => n + r.length, 0) - 4 * past.length);
  const strips = past.map((r) => {
    const [xs, ys] = [r.map((p) => p.x), r.map((p) => p.y)];
    const [x, y] = [minOf(xs), minOf(ys)];
    return { rings: [r], box: { x, y, w: maxOf(xs) - x, h: maxOf(ys) - y } };
  });
  const cutters = past.length > 0 ? [...st.cutters, ...strips] : st.cutters;
  const by = st.candidates
    .filter((c) => isFloorMm2(c.pieces.reduce((n, p) => n + floorUnder(ring, p, cutters), 0)))
    .map((c) => c.id);
  if (m.enclosures) {
    charge(m.enclosures.length);
    const hidden = new Map<Cutter, number>();
    const found = new Set<string>();
    for (const again of [false, true]) {
      if (again && hidden.size < 2) break;
      if (again) charge(m.enclosures.length);
      for (const e of m.enclosures) {
        if (e.sealed && e.height > 1500 && e.areaMm2 > 100_000) continue;
        const wall = st.walls.get(e.id)!;
        if (again && !hidden.has(wall)) continue;
        // Two rings drawn on each other hide each other's floor. Ask such a one again without the hidden ones that
        // are no larger (by a rounding of 1 mm²), so that one inside another ring still takes none.
        if (again) charge(cutters.length);
        const left = again ? cutters.filter((c) => (hidden.get(c) ?? Infinity) > e.areaMm2 + 1) : cutters;
        if (isFloorMm2(floorUnder(ring, wall.box, left, wall))) found.add(e.id);
        else if (e.sealed) hidden.set(wall, e.areaMm2);
      }
    }
    for (const e of m.enclosures) if (found.has(e.id)) by.push(e.id);
  }
  return by.length > 0 ? { withheld: "deduction", withheld_by: by } : {};
}

/**
 * The rooms of `rooms` whose floors overlap another's (`W_ROOM_OVERLAP`'s test), in source order, or
 * `budget` when some overlap but the step budget stopped the test before it named every one of them.
 */
function overlapping(rooms: readonly RRoom[]): string[] | "budget" {
  const clusters = checkRoomOverlaps(rooms, []);
  if (!clusters) return [];
  const found = clusters(rooms);
  if (CUT_SHORT.has(found)) return "budget";
  const ids = new Set(found.flatMap((c) => c.map((r) => r.id)));
  return ids.size > 0 ? rooms.filter((r) => ids.has(r.id)).map((r) => r.id) : "budget";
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
    // `budget` until the overlap test finishes, and when it cannot name the rooms.
    let overlaps = "budget" as string[] | "budget";
    // One meter per storey; past it, `why` stops short and every later room reads `budget`.
    withStepMeter(0, () => {
      overlaps = overlapping(rooms);
      const st = storeyOf(ir, ms);
      for (const [k, room] of rooms.entries()) why.push(withheldOf(room, ms[k]!, st));
    });
    const sums = [0, 0, 0, 0];
    // A total over overlapping floors, or over floors not known to be apart, would count some twice.
    let bandsWhole = overlaps !== "budget" && overlaps.length === 0;
    let countedWhole = bandsWhole;
    const left: string[] = [];
    const out = rooms.map((room, k): WoflvRoom => {
      const m = ms[k]!;
      const w = why[k] ?? { withheld: "coverage", withheld_by: ["budget"] };
      if (!m.bandsMm2 || m.carried === "unlined") bandsWhole = false;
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
    const overlapped = overlaps !== "budget" && overlaps.length > 0;
    const whole = bandsWhole && countedWhole;
    return {
      profile: "WoFlV §4",
      rooms: out,
      totals: {
        ...(bandsWhole ? { from_2_m2: m2(sums[0]!), from_1_to_2_m2: m2(sums[1]!), under_1_m2: m2(sums[2]!) } : {}),
        ...(countedWhole ? { counted_m2: m2(sums[3]!) } : {}),
      },
      ...(left.length > 0 ? { withheld_rooms: left } : {}),
      ...(overlapped ? { overlapping_rooms: overlaps as string[] } : {}),
      ...(whole ? {} : { totals_withheld: overlapped ? "overlap" : overlaps === "budget" ? "budget" : "rooms" }),
    } satisfies WoflvFacts;
  });
}
