/**
 * Furniture placement rules: physical collisions (piece↔piece, piece↔wall),
 * frontal clearance, floating wall-fixtures, and `in <room>` drift. One rule per
 * export so each is individually testable; their relative order is fixed by
 * `rules/index.ts`.
 *
 * The storey's step meter pays for actual wall and opening tests first. The offset hints
 * use what remains for host and obstacle scans, ordering, room and placement checks.
 */

import { drawnRuns, footprintOutline } from "../../drawn-runs.js";
import type { Point } from "../../ast.js";
import { an } from "../../article.js";
import { isDerivedWall, wallRef } from "../../wall-ref.js";
import { backCandidateEdges, backEdgeForRotate, rotateForBackEdge, type RectEdge } from "../../analyze.js";
import { rectOf } from "../../analyze/size-rect.js";
import {
  backedEdgeList,
  servedFault,
  type ServedFault,
  servingWalls,
  type ServingWalls,
  wallBackedEdges,
} from "../../fixture-backing.js";
import { outlineInRoomBox, rectInRoomBox } from "../../analyze/room-kind-checks.js";
import { frontClearanceRect, isAgainstWall } from "../../analyze/fixture-clearance.js";
import type { D4 } from "../../algebra/d4.js";
import { actOnQuarterTurn, inverse } from "../../algebra/d4-ops.js";
import type { Diagnostic } from "../../diagnostics.js";
import type { ColumnPart } from "../../analyze/column-parts.js";
import { intoColumn } from "../../analyze/column-inside.js";
import { chargeSteps, elementSite } from "../../expr.js";
import { costedOverlapIndex, type GridBox } from "../../geometry/grid-index.js";
import { type BBox, rectOverlapAmounts, rectsOverlap } from "../../geometry/rect.js";
import { approachStretch, EVERYWHERE } from "../../geometry/door-rects.js";
import {
  polygonWallIntrusionDepth,
  runsWallIntrusionDepth,
  wallIntrusionDepth,
} from "../../geometry/wall-intrusion.js";
import { doorLeaves } from "../../geometry.js";
import type { WallSegment } from "../../geometry.js";
import type { RColumn, RDoor, RFurniture, ROpening } from "../../ir.js";
import { hasColumnBox } from "../../plugin-shape.js";
import { cross3, pointInPolygon, segmentsProperlyCross, VERTEX_EPS } from "../../geometry/polygon.js";
import { clipToBox } from "../../geometry/slab-area.js";
import { edgesOf, type SlabEdge, slabBreaks, step, yAt } from "../../geometry/slab-intervals.js";
import { clipSteps } from "../../outline-reads.js";
import { fmt2 } from "../../num-format.js";
import { fixesFrom } from "../../fix-producers.js";
import { fixtureRotateFix } from "../../lint-fix-producers.js";
import { CATALOG_CATEGORIES, defaultFootprint, isUnderlay, orientationMatters } from "../../fixtures-catalog.js";
import {
  collidesInPlan,
  drawsAlready,
  backsOntoWall,
  frontClearanceMm,
  requiresWall,
  servedAtBack,
  wallSideOf,
} from "../../fixtures-catalog-facts.js";
import type { LintContext, LintRule } from "../context.js";
import { aboveAt, frontEntry, frontNeedMm, isWc, roomOf } from "../clearance-measure.js";
import {
  chargeFixtureReads,
  checksAppliances,
  frontBlockers,
  outlineFrontGap,
  liesUnder,
  noFloorFor,
  opensWithout,
  meteredFixtureCheck,
  nearbyFurniture,
  placementClear,
  sameFootprint,
  WALL_COLLISION_SLACK_MM,
} from "../fixture-paste.js";
import { deficitMm, frontGapMm, mm } from "../measure.js";
import { cite } from "../rule-ref.js";
import { citeValues } from "../values-ref.js";
import { shrinkWords } from "../shrink-hint.js";
import { floorColumns } from "../standing-columns.js";
import { drawStorey } from "../plan-steps.js";
import { pairAllowance, type StoreyAllowance, storeyAllowance } from "../storey-allowance.js";
import { PAIR_WARNING_STEPS } from "../pair-steps.js";
import { pairReads } from "../pair-steps.js";
import { maxOf, minOf } from "../../many.js";
import { pieceName, writtenLabel } from "../../element-name.js";
import { clippedFootprintBounds } from "../../furniture-relation.js";
import { frontPhrase, turnedLine } from "../../elements/back-line.js";
import { backsOf, facesOf, setIn, setTogether, worktopsOf } from "../../piece-faces.js";
import { canonicalFixture } from "../../elements/fixture-families.js";
import { islandOf, sameIsland } from "../../seating-stools.js";

/** The separate seats `W_SEAT_DRAWN_TWICE` judges, by family (aliases included: `barstool` is a
 *  `stool`). Arranged seating (a sofa, a pouffe, a bench) is not a second drawing of a drawn seat. */
export const SEPARATE_SEATS: ReadonlySet<string> = new Set(["chair", "office_chair", "outdoor_chair", "stool"]);

/** Is one of the two a stool an island places, and the other a seat written by itself? */
const seatOnSeat = (a: RFurniture, b: RFurniture): boolean =>
  !a._seat !== !b._seat && SEPARATE_SEATS.has(canonicalFixture((a._seat ? b : a).category) ?? "");

/** The hint of a pair that holds a stool an island places, which names both by id. */
const partSeats = (a: RFurniture, b: RFurniture): string => {
  const [p, q] = [a, b].map((f) => `${f._seat ? "island " : ""}"${f.id}"`);
  return `Move ${p} or ${q} so that they stand apart: a stool moves with its island.`;
};

/** File why {@link pairAllowance} stopped a rule, if it did. */
export function filePairSkips(skip: LintContext["skip"], pairs: StoreyAllowance): void {
  for (const stop of pairs.refused) skip(stop === "budget" ? "furniture-budget" : stop);
}

/** A shared band at its right edge. A step restricts the height that carries through it. */
interface Contact {
  lo: number;
  hi: number;
  stepped: boolean;
  patch: BBox;
}

/** Compare measured sizes at vertex precision so placement rounding cannot decide a tie.
 *  Break equal areas by the shorter side, then by width for congruent spans. */
function broader(a: BBox, b: BBox): boolean {
  const aw = Math.round(a.w / VERTEX_EPS);
  const ah = Math.round(a.h / VERTEX_EPS);
  const bw = Math.round(b.w / VERTEX_EPS);
  const bh = Math.round(b.h / VERTEX_EPS);
  return (aw * ah - bw * bh || Math.min(aw, ah) - Math.min(bw, bh) || aw - bw) > 0;
}

/** Only edges from different simple rings can cross. Charge the reads together and
 *  each new cut before storing it. The same crossing supplies both axis projections. */
function contactCuts(a: readonly Point[], b: readonly Point[], pairs: StoreyAllowance): Point[] | undefined {
  if (!pairs.take(pairReads(a.length * b.length))) return undefined;
  const cuts: Point[] = [];
  for (let i = 0; i < a.length; i++) {
    const p = a[i]!;
    const q = a[(i + 1) % a.length]!;
    for (let j = 0; j < b.length; j++) {
      const r = b[j]!;
      const s = b[(j + 1) % b.length]!;
      if (!segmentsProperlyCross(p, q, r, s)) continue;
      if (!pairs.take(1)) return undefined;
      const start = cross3(r, s, p);
      const t = start / (start - cross3(r, s, q));
      cuts.push({ x: r.x === s.x ? r.x : p.x + (q.x - p.x) * t, y: r.y === s.y ? r.y : p.y + (q.y - p.y) * t });
    }
  }
  return cuts;
}

/**
 * A cut through an uninterrupted band preserves both ends of the interval at the cut.
 * Such cuts, including ones from unrelated corners, only extend the same projection.
 * At a step, only the height shared across the step can carry through. Later steps
 * can narrow that height again. A slope does not undo a step.
 */
function extendContact(
  previous: Contact[],
  next: Contact[],
  x: number,
  end: number,
  low: { left: number; right: number },
  high: { left: number; right: number },
): void {
  const y = Math.min(low.left, low.right);
  const bottom = Math.max(high.left, high.right);
  const patch = { x, y, w: end - x, h: bottom - y };
  for (const prev of previous) {
    const lo = Math.max(prev.lo, low.left);
    const hi = Math.min(prev.hi, high.left);
    if (hi - lo <= VERTEX_EPS) continue;
    const old = prev.patch;
    const continuous = Math.abs(prev.lo - low.left) <= VERTEX_EPS && Math.abs(prev.hi - high.left) <= VERTEX_EPS;
    if (continuous && !prev.stepped) {
      patch.x = old.x;
      patch.w = end - old.x;
      patch.y = Math.min(y, old.y);
      patch.h = Math.max(bottom, old.y + old.h) - patch.y;
      continue;
    }
    const top = continuous ? old.y : Math.max(old.y, lo);
    const base = continuous ? old.y + old.h : Math.min(old.y + old.h, hi);
    if (base - top <= VERTEX_EPS) continue;
    next.push({
      lo: low.right,
      hi: high.right,
      stepped: true,
      patch: { x: old.x, y: top, w: end - old.x, h: base - top },
    });
  }
  next.push({ lo: low.right, hi: high.right, stepped: false, patch });
}

/**
 * Keep disjoint contacts separate. A straight-edged band has its extrema at the
 * ends of each slab. Read both axes for sloping boundaries so the choice of sweep
 * cannot change the answer. Orthogonal bands give the same rectangles either way.
 * Null means no qualifying contact, undefined means the allowance refused a read.
 */
function footprintContact(
  poly: readonly Point[],
  other: readonly Point[] | undefined,
  box: BBox,
  pairs: StoreyAllowance,
  column?: ColumnPart,
): BBox | null | undefined {
  if (!other && !pairs.take(clipSteps(poly))) return undefined;
  const ring = other ? poly : clipToBox(poly, box.x, box.y, box.x + box.w, box.y + box.h);
  if (ring.length < 3) return null;
  const n = ring.length + (other?.length ?? 0);
  if (!pairs.take(pairReads(n))) return undefined;
  const sloping = (p: Point, i: number, ps: readonly Point[]) => {
    const q = ps[(i + 1) % ps.length]!;
    return p.x !== q.x && p.y !== q.y;
  };
  const diagonal = ring.some(sloping) || other?.some(sloping);
  const crossings = other && diagonal ? contactCuts(ring, other, pairs) : [];
  if (!crossings) return undefined;
  const sort = (length: number) => pairReads(length * Math.ceil(Math.log2(length + 1)));
  let best: BBox | null = null;
  for (const swap of diagonal ? [false, true] : [false]) {
    const count = n + crossings.length + 2;
    if (!pairs.take(n + count + sort(count))) return undefined;
    const edges = edgesOf(ring, other ? [[other]] : [], swap);
    const start = swap ? box.y : box.x;
    const extra = edges.map((e) => e.ax);
    for (const p of crossings) extra.push(swap ? p.y : p.x);
    const cuts = slabBreaks([], start, start + (swap ? box.h : box.w), extra);
    let previous: Contact[] = [];
    let shared = false;
    for (let i = 1; i < cuts.length; i++) {
      const x = cuts[i - 1]!;
      const end = cuts[i]!;
      if (!pairs.take(pairReads(n))) return undefined;
      const live: { e: SlabEdge; left: number; right: number }[] = [];
      for (const e of edges) {
        if (Math.min(e.ax, e.bx) > x || Math.max(e.ax, e.bx) < end) continue;
        if (!pairs.take(1)) return undefined;
        live.push({ e, left: yAt(e, x), right: yAt(e, end) });
      }
      if (!pairs.take(sort(live.length))) return undefined;
      live.sort((a, b) => a.left + a.right - (b.left + b.right));
      const winding = [0, 0];
      const next: Contact[] = [];
      for (let j = 0; j + 1 < live.length; j++) {
        const low = live[j]!;
        const high = live[j + 1]!;
        step(winding, low.e);
        if (!winding[0] || (other && !winding[1])) continue;
        if (high.left > low.left || high.right > low.right) shared = true;
        if (Math.max(high.left - low.left, high.right - low.right) <= VERTEX_EPS) continue;
        if (!pairs.take(previous.length + 1)) return undefined;
        extendContact(previous, next, x, end, low, high);
      }
      if (!pairs.take(pairReads(next.length))) return undefined;
      for (const { patch } of next) {
        const r = swap ? { x: patch.y, y: patch.x, w: patch.h, h: patch.w } : patch;
        if (!column && rectsOverlap(r, box)) return r;
        if (column && intoColumn(r, column) && (!best || broader(r, best))) best = r;
      }
      previous = next;
    }
    // If the interiors are disjoint there is nothing to project onto the other axis.
    if (!shared) break;
  }
  return best;
}

function furnitureCollides(
  a: RFurniture,
  b: RFurniture,
  pairs: StoreyAllowance,
  ar = rectOf(a),
  br = rectOf(b),
): boolean | undefined {
  if (!rectsOverlap(ar, br) || !collidesInPlan(a.category, b.category)) return false;
  const [ap, bp] = [footprintOutline(a), footprintOutline(b)];
  if (!ap && !bp) return true;
  const x = Math.max(ar.x, br.x);
  const y = Math.max(ar.y, br.y);
  const box = { x, y, w: Math.min(ar.x + ar.w, br.x + br.w) - x, h: Math.min(ar.y + ar.h, br.y + br.h) - y };
  const hit = ap ? footprintContact(ap, bp, box, pairs) : footprintContact(bp!, undefined, box, pairs);
  return hit === undefined ? undefined : hit !== null;
}

/** Furniture that overlaps another piece — a physical collision (each unordered
 *  pair reported once, in source order, against the second piece's span).
 *
 *  **Two pieces can only collide when they are at the same height**, which is the one question
 *  this rule asks of the catalogue ({@link collidesInPlan}). First, the side of the plane the
 *  drawing is cut at: an underlay (a rug) is below it and a piece standing on the rug is at it; an
 *  extract hood and a wall cabinet are above it and the hob and worktop under them are at it.
 *  Then, at the cut plane, a piece hung clear of the floor (a wall-mounted TV) over a unit low
 *  enough to stand under it (a sideboard, a chest of drawers: the catalogue's `low` list). Each of
 *  those overlaps is the arrangement rather than a collision.
 *
 *  The test is on the PAIR, not on either piece, so two rugs overlapping each other still warn,
 *  and so do two wall cabinets and two TVs: those pairs are not the exempt case, and one piece
 *  half through another at the same height is a drawing mistake whatever height that is. So does a
 *  TV over anything not `low` (a fireplace's mantel, a wardrobe), and over a `tv_unit`. Its standard symbol
 *  already draws a television. An outline has no built-in fittings.
 *
 *  A piece drawn into a `column` overlaps it too (card RM9.469), whatever height it hangs at, since a
 *  column stands the height of the storey; a rug laid round one does not. One warning a piece and column.
 *
 *  The pairs and the warnings are counted ({@link pairAllowance}): past the budget the pairs found
 *  so far stand and the coverage report files `furniture-budget`. */
export const furnitureOverlap: LintRule = {
  name: "furniture-overlap",
  family: "furniture",
  layer: "validity",
  category: "suspicious",
  stage: "fixtures",
  codes: ["W_FURNITURE_OVERLAP"],
  check(ctx: LintContext): Diagnostic[] {
    const { furniture, columns, at, building, skip } = ctx;
    const out: Diagnostic[] = [];
    const pairs = pairAllowance(building.planSteps);
    const rects = furniture.map(rectOf);
    scan: for (let i = 0; i < furniture.length; i++) {
      if (!pairs.take(pairReads(furniture.length - 1 - i))) break;
      for (let j = i + 1; j < furniture.length; j++) {
        const a = furniture[i]!;
        const b = furniture[j]!;
        if (!rectsOverlap(rects[i]!, rects[j]!)) continue; // before any catalogue lookup: most pairs stand apart
        // Two parts of one island stand where the island puts them, and a seat on a stool an island already places is
        // `W_SEAT_DRAWN_TWICE`'s, named once: neither is measured, so neither costs a step.
        // So do a worktop and the sink or the hob set into it.
        if (sameIsland(a, b) || setTogether(a, b) || (seatOnSeat(a, b) && ctx.rules.seatTableReachMm !== null))
          continue;
        const hit = furnitureCollides(a, b, pairs, rects[i]!, rects[j]!);
        if (hit === undefined) break scan;
        if (!hit) continue;
        if (!pairs.take(PAIR_WARNING_STEPS)) break scan;
        const nameI = pieceName(a);
        const nameJ = pieceName(b);
        // A hung piece over a unit whose symbol already draws it: the plan shows two.
        const [under, hung] = drawsAlready(a.category, b.category) !== null ? [a, b] : [b, a];
        const without = under.poly ? null : drawsAlready(under.category, hung.category);
        out.push({
          severity: "warning",
          code: "W_FURNITURE_OVERLAP",
          ...at(b, undefined, a.id),
          message: `Furniture "${nameJ}" overlaps "${nameI}".`,
          hints:
            a._seat || b._seat
              ? [partSeats(a, b)]
              : without === null
                ? ["Move or resize one piece so they don't intersect; leave a walkway between them."]
                : [
                    `${an(`\`${under.category}\``, "A")} already draws ${an(`\`${hung.category}\``)} on it, so the plan shows two: delete the \`${hung.category}\`, or draw the unit under a wall-hung \`${hung.category}\` as ${an(`\`${without}\``)}, which draws none.`,
                  ],
        });
      }
    }
    const floor = furniture.length > 0 && columns.length > 0 ? floorColumns(ctx) : { parts: [] };
    if (floor.stop) skip(floor.stop === "budget" ? "column-budget" : floor.stop);
    const parts = floor.stop ? [] : floor.parts;
    const move = columnMoves(ctx);
    onColumns: for (let i = 0; i < furniture.length && parts.length > 0; i++) {
      if (pairs.refused.size > 0 || !pairs.take(pairReads(parts.length))) break;
      const f = furniture[i]!;
      if (isUnderlay(f.category)) continue;
      let last: RColumn | undefined;
      for (let k = 0; k < parts.length; k++) {
        const c = parts[k]!.column;
        // A column cut by a wall has parts of its own, next to each other: one warning for them all.
        if (c === last || !intoColumn(rects[i]!, parts[k]!)) continue;
        last = c;
        const into = drawnBy(rects[i]!, footprintOutline(f), parts, k, pairs);
        if (into === undefined) break onColumns;
        if (!into) continue;
        if (!pairs.take(PAIR_WARNING_STEPS)) break onColumns;
        out.push({
          severity: "warning",
          code: "W_FURNITURE_OVERLAP",
          ...at(f),
          message: `Furniture "${pieceName(f)}" overlaps a column by ${mm(into.w)}x${mm(into.h)} mm.`,
          hints: [
            `${move(f, c)}, or ${f._seat ? "seat fewer" : "make it smaller"}: whether a column can move is not in the plan.`,
          ],
        });
      }
    }
    if (furniture.length > 0 && columns.some((c) => !hasColumnBox(c))) skip("unsized-column");
    filePairSkips(skip, pairs);
    return out;
  },
};

/** Where a footprint is drawn into a column: what it shares with the column's parts from
 *  the `k`th on, which stand next to each other in `parts`. */
function drawnBy(
  r: BBox,
  poly: readonly Point[] | undefined,
  parts: readonly ColumnPart[],
  k: number,
  pairs: StoreyAllowance,
): BBox | null | undefined {
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (let i = k; parts[i]?.column === parts[k]!.column; i++) {
    const p = parts[i]!;
    if (!intoColumn(r, p)) continue;
    const contact = poly ? footprintContact(poly, undefined, p.rect, pairs, p) : r;
    if (contact === undefined) return undefined;
    if (!contact) continue;
    x0 = Math.min(x0, Math.max(contact.x, p.rect.x));
    y0 = Math.min(y0, Math.max(contact.y, p.rect.y));
    x1 = Math.max(x1, Math.min(contact.x + contact.w, p.rect.x + p.rect.w));
    y1 = Math.max(y1, Math.min(contact.y + contact.h, p.rect.y + p.rect.h));
  }
  return x0 === Infinity ? null : { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

/**
 * How to take a piece off a column, for the hint: the shortest straight move, as the page shows it (y down),
 * whose place is on the floor of the piece's room, clear of what the placement rules measure
 * ({@link placementClear}), off every void, shaft and stair, and, for a piece with a back, with its back still on
 * its wall. No distance when there is none, when
 * the piece is in no room, or once the storey's steps are spent (`hint-budget`).
 */
function columnMoves(ctx: LintContext): (f: RFurniture, c: RColumn) => string {
  let search: ReturnType<typeof offsetSearch> | undefined;
  let used = 0;
  let spent = false;
  const walled = (r: BBox): RectEdge[] => {
    chargeFixtureReads(backingReads(ctx.wallSegs.length));
    return backedEdgeList(wallBackedEdges(r, ctx.ir.walls, ctx.rules.fixtureWallTolMm, ctx.wallSegs));
  };
  /** Does the piece's back stay on its wall, and does no other edge of it come to stand on one? */
  const keepsBack = (f: RFurniture, before: readonly RectEdge[], moved: BBox): boolean => {
    const back = wallSideOf(f.category, f.rotate);
    const after = walled(moved);
    if (after.includes(back)) return true;
    if (before.includes(back) || (requiresWall(f.category) && before.length > 0 && after.length === 0)) return false;
    return after.every((e) => before.includes(e));
  };
  // `roomOf` looks for the piece's middle in each room's ring.
  const ringReads = ctx.rooms.reduce((n, room) => n + (room.poly?.length ?? 4), 0);
  const find = (f: RFurniture, c: RColumn): string | undefined => {
    // An island and its stools move together, and only the one piece would be tried here.
    if (f._seat || f._seating) return undefined;
    const r = rectOf(f);
    const col = rectOf(c);
    chargeSteps(ringReads);
    const room = roomOf(f, ctx);
    const box = room ? ctx.roomRects.get(room.id) : undefined;
    if (box === undefined) return undefined;
    const backs = backsOntoWall(f.category) || orientationMatters(f.category);
    const before = backs ? walled(r) : [];
    search ??= offsetSearch(ctx);
    const ways: Array<[number, number, number, string]> = [
      [Math.ceil(r.x + r.w - col.x), -1, 0, "left"],
      [Math.ceil(col.x + col.w - r.x), 1, 0, "right"],
      [Math.ceil(r.y + r.h - col.y), 0, -1, "up the page"],
      [Math.ceil(col.y + col.h - r.y), 0, 1, "down the page"],
    ];
    for (const [by, dx, dy, way] of ways.sort((a, b) => a[0] - b[0])) {
      const moved = { x: r.x + dx * by, y: r.y + dy * by, w: r.w, h: r.h };
      chargeSteps(box.poly?.length ?? 4);
      if (rectInRoomBox(moved, box) && (!backs || keepsBack(f, before, moved)) && search.clear(moved, f))
        return `Move it ${mm(by)} mm ${way} off column "${c.id}"`;
    }
    return undefined;
  };
  return (f, c) => {
    const run = spent ? undefined : drawStorey(ctx.building.planSteps, used, () => find(f, c));
    used += run?.spent ?? 0;
    if (run?.stop) {
      spent = true;
      ctx.skip("hint-budget");
    }
    if (f._seat) return `Move ${islandOf(f)} clear of column "${c.id}"`;
    return (run && !run.stop && run.value) || `Move it clear of column "${c.id}"`;
  };
}

/** The steps one piece already inside a fixture's front costs {@link furnClearance}: the catalogue and the
 *  geometry are read for it, where a piece elsewhere is one comparison. */
const IN_FRONT_STEPS = 2;

/**
 * A wall-backed appliance can block the front of a sink, basin or WC, and so can a sanitary
 * fixture, a worktop or a column that leaves nobody room to get there ({@link frontBlockers}). Other fixtures
 * retain the free-standing check.
 *
 * The message states the clearance asked ({@link frontNeedMm}), the depth actually left, and the
 * shortfall. Every remedy stays a **hint**: moving or shrinking the obstruction is a
 * choice of geometry, and turning the fixture is not the bounded rewrite it looks
 * like — for a fixture whose facing means anything, the back-against-a-wall rule
 * already pins the front, so a rotation that frees the use-space either lifts its back
 * off the wall (trading this warning for `W_FIXTURE_BACK_TO_ROOM`) or lands in the
 * two-walls corner case that {@link fixtureBackToRoom} itself declines to guess at.
 */
export const furnClearance: LintRule = {
  name: "furn-clearance",
  family: "furniture",
  layer: "validity",
  category: "suspicious",
  stage: "fixtures",
  codes: ["W_FURN_CLEARANCE"],
  check(ctx: LintContext): Diagnostic[] {
    const { furniture, columns, at } = ctx;
    const out: Diagnostic[] = [];
    const unsized = columns.some((c) => !hasColumnBox(c));
    const curved = () => ctx.skip("curved-front-wall");
    const allowance = storeyAllowance(ctx.building.planSteps);
    const metered = { ...ctx, frontAllowance: allowance };
    const pairs = pairAllowance(ctx.building.planSteps);
    const bodies = furniture.filter((g) => !isUnderlay(g.category)).map((piece) => ({ piece, rect: rectOf(piece) }));
    const tops = worktopsOf(furniture);
    const drawnInto = (f: RFurniture, c: RColumn): boolean => {
      const { parts, stop } = floorColumns(ctx);
      return (
        !stop && pairs.take(pairReads(parts.length)) && parts.some((p) => p.column === c && intoColumn(rectOf(f), p))
      );
    };
    pieces: for (const own of furniture) {
      if (pairs.refused.size) break;
      if (own.poly && !own._back) continue;
      const clear = frontNeedMm(ctx.rules, own.category);
      if (clear <= 0) continue;
      // The number, the ruleset's own or else the catalogue's, is a FLOOR (ADR 0029 §4, amended 2026-10-23): a declared `clear
      // front` at least as deep replaces it (that piece is judged by `W_FURN_CLEAR_FRONT`); a
      // shallower one cannot silence it, and both are measured. Nor can one with an `allow`: what it
      // lets into the declared zone would otherwise be let into this one.
      if (own._clear?.front !== undefined && own._clear.front >= clear && !own._clear.frontAllow) continue;
      // A back line has a front for each segment, and one warning, of the front with the least depth. Its own opposite
      // arm is no finding here, as two worktops that face each other are none: only a written `clear front` measures it.
      let worst: { gap: number; found: Diagnostic } | undefined;
      // A sink or a hob set into a worktop is used from the worktop's front, and that worktop is not in its way.
      if (tops.length > 0 && !pairs.take(pairReads(tops.length))) break;
      const set = setIn(own, tops);
      for (const [index, f] of (set ? [set.face] : facesOf(own)).entries()) {
        const zone = frontClearanceRect(f, clear);
        // The pieces that meet the zone at all: no other can block it ({@link frontBlockers}).
        if (!pairs.take(pairReads(bodies.length))) break pieces;
        const others: RFurniture[] = [];
        for (const { piece, rect } of bodies) {
          // An island's own stools are where its front is used from.
          if (piece === own || piece === set?.top || piece._seat?.of === own) continue;
          const { ox, oy } = rectOverlapAmounts(zone, rect);
          if (ox > 0 && oy > 0) others.push(piece);
        }
        if (!pairs.take(IN_FRONT_STEPS * others.length)) break pieces;
        const appliances = checksAppliances(f.category);
        if (unsized && appliances && ctx.rules.frontBodyDepthMm !== null) ctx.skip("unsized-column");
        let gap = clear;
        let gn: string | undefined;
        let whole = "";
        let column: RColumn | undefined;
        let named: RFurniture | undefined;
        // The nearest piece among them, for a column that closes the front only together with it.
        let beside: { piece: RFurniture; gap: number } | undefined;
        const blockers = frontBlockers(metered, f, clear, others, curved);
        for (const g of blockers) {
          const poly = g.kind === "furniture" ? footprintOutline(g) : undefined;
          if (poly && !pairs.take(pairReads(8 * poly.length))) break;
          const rect = poly ? clippedFootprintBounds(poly, zone, 2 * VERTEX_EPS) : rectOf(g);
          if (!rect) continue;
          // So does it a column the fixture is drawn into.
          if (g.kind === "column") {
            if (drawnInto(f, g)) continue;
            if (pairs.refused.size) break;
          }
          // W_FURNITURE_OVERLAP already names this pair. Keep looking for a separate
          // obstruction, and leave placementClear's checks on both footprints intact.
          if (appliances && g.kind === "furniture") {
            const collision = furnitureCollides(own, g, pairs);
            if (collision === undefined) break;
            if (collision) continue;
          }
          let distance = frontGapMm(rectOf(f), zone, rect, clear);
          // The depth an outline leaves is that of the parts `frontBlockers` found in the way: an arm
          // that is near beside the middle is not what stands in it, as a rectangle there is not (RM9.990).
          if (g.kind === "furniture" && poly) distance = outlineFrontGap(metered, f, clear, g) ?? distance;
          const name = g.kind === "column" ? "column" : pieceName(g);
          if (g.kind !== "column" && (!beside || distance < beside.gap)) beside = { piece: g, gap: distance };
          // At equal depths a piece is named before a column (columns come last), and pieces by the
          // whole name (the printed one may be cut), independent of declaration order.
          const key = g.kind === "column" ? "column" : (writtenLabel(g) ?? g.category);
          if (gn === undefined || distance < gap || (distance === gap && g.kind !== "column" && key < whole)) {
            gap = distance;
            gn = name;
            whole = key;
            column = g.kind === "column" ? g : undefined;
            named = g.kind === "column" ? undefined : g;
          }
          if (!appliances) break; // Preserve the first match for other categories.
        }
        if (gn === undefined) continue;
        const fn = pieceName(own);
        const { required, available, short } = deficitMm(clear, gap);
        // Another piece or column in front would leave the finding standing, however short this one is cut.
        // A refused read can rule out the shrink hint, never a clearance already measured.
        const alone =
          !pairs.refused.size &&
          blockers.every(
            (g) =>
              g === named || (g.kind === "column" ? drawnInto(f, g) : appliances && furnitureCollides(own, g, pairs)),
          );
        const less =
          named && alone && shrinkWords(ctx, named, (f.rotate ?? 0) % 180 === 0 ? "y" : "x", clear - gap, rectOf(f));
        const body = ctx.rules.frontBodyDepthMm;
        const pieces = !pairs.refused.size && column && beside ? blockers.filter((g) => g.kind !== "column") : [];
        const away =
          beside && body !== null && pieces.length > 0 && opensWithout(metered, f, clear, pieces, beside.piece)
            ? {
                name: pieceName(beside.piece),
                ref: islandOf(beside.piece) ?? `"${pieceName(beside.piece)}"`,
                by: deficitMm(body, beside.gap).short,
              }
            : undefined;
        const front = own._back && frontPhrase(own, index);
        const facing = `${front ? front.replace("its", "the") : "the front"} of "${fn}"`;
        const found: Diagnostic = {
          severity: "warning",
          code: "W_FURN_CLEARANCE",
          ...at(own),
          message: `Fixture "${fn}" needs ${required} mm of clear space in front but ${column ? "a column" : `"${gn}"`} leaves ${available} mm (${short} mm short).`,
          hints: [
            // Whether a column can move or shrink is not in the plan, so only the fixture is offered.
            ...(column
              ? away
                ? [
                    `Move ${away.ref} ${away.by} mm further from ${facing}: the column closes it only together with "${away.name}".`,
                  ]
                : []
              : [
                  `Move ${(named && islandOf(named)) ?? `"${gn}"`} ${short} mm further from ${facing}.`,
                  ...(less ? [`Or shrink "${gn}" ${less.words} on the axis facing "${fn}".`] : []),
                ]),
            ...(own._back
              ? [
                  `${column && !away ? "Move" : "Or move"} the points of its \`back\` so that ${front ?? "its front"} has ${required} mm of free floor.`,
                ]
              : [
                  `${column && !away ? "Turn" : "Or turn"} "${fn}" (\`rotate 0|90|180|270\`) so its front faces clear floor — its back must stay on a wall.`,
                  `Or move "${fn}" to a wall run with ${required} mm of free floor in front of it${column ? `, clear of column "${column.id}"` : ""}.`,
                ]),
          ],
        };
        const other = named ?? column;
        citeValues(found, { subject: own, measured: available, limit: required, residual: short, other });
        if (worst && worst.gap <= gap) continue;
        const entry = frontEntry(ctx.rules, f.category);
        worst = {
          gap,
          found: entry === undefined ? found : cite(ctx.rules, `frontClearanceByCategoryMm.${entry}`, found),
        };
      }
      if (worst) out.push(worst.found);
    }
    for (const stop of allowance.refused) ctx.skip(stop === "budget" ? "front-budget" : stop);
    filePairSkips(ctx.skip, pairs);
    return out;
  },
};

/** The reads of {@link wallBackedEdges}: every wall segment, once an edge. */
const backingReads = (segments: number): number => 4 * segments;
/** The reads of {@link isAgainstWall}: those, and each curved segment for the two corners and the middle of the back. The
 *  curves found there are compared with each other, which it asks for itself (`pay`): how many shows only then. */
const againstReads = (segs: LintContext["wallSegs"]): number =>
  backingReads(segs.length) + 3 * segs.filter((s) => s.arc).length;

/** A wall-requiring fixture (WC, basin, sink, counter, stove, fridge…) placed with
 *  no wall behind any edge — it floats in the room. */
export const fixtureFloating: LintRule = {
  name: "fixture-floating",
  family: "furniture",
  layer: "validity",
  category: "suspicious",
  stage: "fixtures",
  codes: ["W_FIXTURE_FLOATING"],
  check({ furniture, ir, rules, wallSegs, at, building, skip }: LintContext): Diagnostic[] {
    const out: Diagnostic[] = [];
    const pairs = pairAllowance(building.planSteps);
    const reads = pairReads(againstReads(wallSegs));
    const pay = (n: number): boolean => pairs.take(pairReads(n));
    for (const f of furniture) {
      if ((f.poly && !f._back) || !requiresWall(f.category)) continue;
      const backs = backsOf(f);
      if (!pairs.take(backs.length * reads)) break;
      const walled = (b: RFurniture): boolean =>
        isAgainstWall(rectOf(b), ir.walls, rules.fixtureWallTolMm, wallSegs, b.rotate ?? 0, pay);
      if (!backs.some(walled)) {
        const name = pieceName(f);
        out.push({
          severity: "warning",
          code: "W_FIXTURE_FLOATING",
          ...at(f),
          message: `Fixture "${name}" is not against a wall.`,
          hints: [
            f._back
              ? "Run a segment of its `back` along a wall — plumbing/venting runs in the wall."
              : "Place it so one edge backs onto a wall — plumbing/venting runs in the wall.",
          ],
        });
      }
    }
    filePairSkips(skip, pairs);
    return out;
  },
};

/**
 * The `W_FIXTURE_BACK_TO_ROOM` hint when EVERY walled edge is ruled out by the footprint's
 * aspect ({@link backCandidateEdges}): the size is the wrong way round, so the fix is to swap
 * it, not to pick a `rotate`. Since PS2.50 it is reached only for a piece whose back must reach
 * any wall it touches ({@link backsOntoWall}) or whose drawn front is on a wall; a piece
 * standing side-on or end-on is declined before it. A `rotate` alone would silence the rule while drawing the symbol
 * squashed into the box (`furniture.render()` swaps the pre-rotation footprint for 90/270).
 *
 * The numbers are written in the statement's own frame: a placed component's quarter-turn
 * swaps the plan axes (`g.k` odd), and the rotation is pulled back through g⁻¹ exactly as the
 * machine-applicable fix's is. No frame (`g === null`) means no numbers, only the rule.
 */
function sizeTurnHint(
  size: { w: number; h: number },
  walled: readonly RectEdge[],
  g: D4 | null,
  anchored: boolean,
): string {
  const side = walled.join("/");
  const why = "a fixture's catalogued depth runs away from the wall it backs onto";
  // An anchored piece's rotation is DERIVED once the size fits its edge, so it is not
  // asked for a `rotate` it does not need.
  const then = anchored ? "the anchor then derives the rotation" : null;
  if (g === null)
    return `Its plan \`size\` runs its depth along the wall on its ${side} side: swap W and H (${why}); ${then ?? "then add the `rotate` that backs it onto that wall"}.`;
  const local = g.k % 2 === 1 ? { w: size.h, h: size.w } : size;
  const turn =
    then ??
    (walled.length === 1
      ? `then add \`rotate ${actOnQuarterTurn(inverse(g), rotateForBackEdge(walled[0]!))}\``
      : "then add the `rotate` that backs it onto the wall you mean");
  return `Its ${fmt2(local.w)}x${fmt2(local.h)} size puts its depth along the wall on its ${side} side, so its symbol cannot face that wall without being squashed: write \`size ${fmt2(local.h)}x${fmt2(local.w)}\` (${why}); ${turn}.`;
}

/**
 * The `W_FIXTURE_BACK_TO_ROOM` warning for a piece people are served at the back of
 * ({@link servedFault}). The turn it asks for keeps the floor the piece covers. A piece placed
 * `against` takes no `rotate` (`E_FURN_AGAINST`): the hint writes the same floor as `at (x,y)` with
 * the turn, and leaves the position to the author where a number would be wrong: in a component, for
 * one of several pieces a statement draws, and off the plan's grid, which `at` snaps to. No fix is
 * attached where only an end is at a wall, at an outside window, where people may be served, nor to a piece with a
 * `clear` zone, which the turn would carry to another side.
 */
function servedFaultWarning(
  f: RFurniture,
  { at: sides, across, end, to, through, window }: ServedFault,
  g: D4 | null,
  grid: number,
  alone: () => boolean,
): Omit<Diagnostic, "span"> {
  const own = (deg: 0 | 90 | 180 | 270) => (g === null ? null : actOnQuarterTurn(inverse(g), deg));
  const turn = to === null ? null : own(to);
  const tied = f._againstWall !== undefined || f._relation !== undefined;
  const why = through ? "it serves people through the wall" : "its staff side is at the wall";
  const floor = (): string => {
    const local = g !== null && g.k % 2 === 1 ? { w: f.size.h, h: f.size.w } : f.size;
    const snaps = grid > 0 && (f.at.x % grid !== 0 || f.at.y % grid !== 0);
    const at = f._instance === undefined && !snaps && alone() ? `(${fmt2(f.at.x)},${fmt2(f.at.y)})` : "(x,y)";
    return `at ${at} size ${fmt2(local.w)}x${fmt2(local.h)}`;
  };
  const choice = (): string => {
    const [a, b] = f.size.w > f.size.h ? ([0, 180] as const) : ([90, 270] as const);
    const turns = g === null ? "the `rotate`" : `\`rotate ${own(a)}\` or \`rotate ${own(b)}\``;
    const how = tied
      ? `In place of its \`against\` and of any \`size\`, write \`${floor()}\` with ${turns}`
      : `Write ${turns} ${f._facing !== undefined ? "in place of its `facing`" : "on it"}`;
    return `${how}, ${g === null ? "the one that" : "whichever"} puts its staff side, where its chair is drawn, where the staff stand.`;
  };
  const hints = [
    turn === null
      ? choice()
      : tied
        ? `${across ? "Its symbol lies across its size. In place of its `against`" : "`against` puts the side visitors come to at the wall. In place of it"} and of any \`size\`, write \`${floor()} rotate ${turn}\`, so ${why}.`
        : f._facing !== undefined
          ? `Write \`rotate ${turn}\` in place of its \`facing\`, so ${why}.`
          : `Write \`rotate ${turn}\` on it, so ${why}.`,
    ...(window
      ? [
          across
            ? `If people are served through the window there, write \`rotate ${to === null ? null : own(((to + 180) % 360) as 0)}\` instead, and \`expect W_FIXTURE_BACK_TO_ROOM reason "…"\` before it.`
            : 'If people are served through the window there, keep it and write `expect W_FIXTURE_BACK_TO_ROOM reason "…"` before it.',
        ]
      : []),
    ...(f._clear !== undefined ? ["Its `clear` zones turn with it: check them after the turn."] : []),
  ];
  const fixed = turn !== null && !tied && !window && f._facing === undefined && f._clear === undefined;
  const where = sides.join("/");
  return {
    severity: "warning",
    code: "W_FIXTURE_BACK_TO_ROOM",
    message: end
      ? `Fixture "${pieceName(f)}" is drawn across its size, with only an end of it at the wall on its ${where} side.`
      : across
        ? `Fixture "${pieceName(f)}" is drawn across its size: the wall is on its ${where} side, and its ends face along it.`
        : `Fixture "${pieceName(f)}" has the side visitors come to at the wall on its ${where} side.`,
    hints,
    ...(fixed ? fixesFrom(fixtureRotateFix(f, turn, why)) : {}),
  };
}

const middleOfBox = (b: RFurniture): [number, number] => [b.at.x + b.size.w / 2, b.at.y + b.size.h / 2];

/** `W_FIXTURE_BACK_TO_ROOM` for a piece drawn from its back line, which has no `rotate`: the same floor is written from
 *  its other side. `g` is null where the numbers would not fit the statement, and `alone` says whether
 *  the statement draws this piece and no other. */
function turnedLineWarning(
  f: RFurniture,
  walled: readonly RectEdge[],
  g: D4 | null,
  alone: () => boolean,
): Omit<Diagnostic, "span"> {
  const own = g !== null && g.k === 0 && !g.f && f._instance === undefined && alone();
  return {
    severity: "warning",
    code: "W_FIXTURE_BACK_TO_ROOM",
    message: `Fixture "${pieceName(f)}" has its back to the room — the wall it stands against is on its ${walled.join("/")} side.`,
    hints: [
      own
        ? `Write it as \`${turnedLine(f)}\`: the same floor, with its back on the wall.`
        : "Run its `back` along the wall you mean it to back onto, with `side` for the side it stands on.",
    ],
  };
}

/**
 * A wall-requiring fixture that IS touching a wall but has its **back to the room**
 * — the WC whose cistern faces the space instead of the wall it stands on. Distinct
 * from `W_FIXTURE_FLOATING` (which is about a fixture touching no wall at all): here
 * the position is right and only the quarter-turn is wrong, so the fix is a `rotate`.
 *
 * It fires only for a category whose symbol has a distinguishable back
 * ({@link orientationMatters} — a shower tray is symmetric, so its facing means
 * nothing), and only when at least one other edge *is* walled. The
 * machine-applicable `rotate <n>` fix is attached only when the target is UNIQUE:
 * exactly one walled edge that the footprint's aspect also allows as a back
 * ({@link backCandidateEdges} — a 400×700 WC can only back onto a horizontal edge).
 * A corner with two valid walls, or a walled edge the shape rules out, leaves the
 * warning standing on its own for the author to resolve — lint never guesses between
 * alternatives (ADR 0005).
 *
 * When NO walled edge is a back candidate and the drawn front is off the wall too, the piece
 * touches the wall with a side or an end, and the rule declines (a bed side-on to a wall, a
 * wardrobe end-on to one: plan-soundness PS2.50), unless its back must reach any wall it
 * touches ({@link backsOntoWall}: a services or wall-mounted piece).
 *
 * A piece people are served at the back of ({@link servedAtBack}: a reception desk) is read the
 * other way round ({@link servedFault}).
 */
export const fixtureBackToRoom: LintRule = {
  name: "fixture-back-to-room",
  family: "furniture",
  layer: "validity",
  category: "suspicious",
  stage: "fixtures",
  codes: ["W_FIXTURE_BACK_TO_ROOM"],
  readsFurniture: true,
  check({
    furniture,
    windows,
    openings,
    ir,
    rooms,
    rules,
    wallSegs,
    at,
    frameOf,
    building,
    skip,
  }: LintContext): Diagnostic[] {
    const out: Diagnostic[] = [];
    // A POLYGON room has no north/south/east/west sides, so "which edge is the back?"
    // has no answer there — the rule declines rather than derive a rotation from a
    // bounding box the room does not have (ADR 0005: no invisible architect), and says so
    // to the coverage report (PS2.13).
    const polyRooms = rooms.filter((r) => r.poly);
    const reads = polyRooms.reduce((n, r) => n + r.poly!.length, backingReads(wallSegs.length));
    const pairs = pairAllowance(building.planSteps);
    let serving: ServingWalls | undefined;
    let drawn: Map<string, number> | undefined;
    const statement = (f: RFurniture): string => `${f._file ?? ""}|${f.span?.start}`;
    /** Does the statement of `f` draw it and no other piece? */
    const alone = (f: RFurniture): boolean => {
      if (!drawn) {
        drawn = new Map();
        for (const o of furniture) drawn.set(statement(o), (drawn.get(statement(o)) ?? 0) + 1);
      }
      return drawn.get(statement(f)) === 1;
    };
    for (const f of furniture) {
      if ((f.poly && !f._back) || !orientationMatters(f.category)) continue;
      if (!pairs.take(pairReads(reads))) break;
      if (f.poly) {
        // A back line with a bend: one segment with its back on a wall is enough, and none is a turn of its own. It is
        // wrong where no back is on a wall and a front is: the line was drawn along the front.
        if (polyRooms.length > 0) {
          const inPoly = polyRooms.find((r) =>
            backsOf(f).some((b) => {
              const [x, y] = middleOfBox(b);
              return pointInPolygon(x, y, r.poly!);
            }),
          );
          if (inPoly) {
            skip("non-rectangular-room", inPoly);
            continue;
          }
        }
        const faces = facesOf(f);
        if (!pairs.take(2 * faces.length * pairReads(reads))) break;
        const on = (b: RFurniture) => wallBackedEdges(rectOf(b), ir.walls, rules.fixtureWallTolMm, wallSegs);
        if (backsOf(f).some((b) => on(b)[backEdgeForRotate(b.rotate)] !== null)) continue;
        const front = (b: RFurniture): RectEdge => backEdgeForRotate((b.rotate ?? 0) + 180);
        const walled = [...new Set(faces.filter((b) => on(b)[front(b)] !== null).map(front))];
        if (walled.length > 0) out.push({ ...at(f), ...turnedLineWarning(f, walled, frameOf(f), () => alone(f)) });
        continue;
      }
      const cx = f.at.x + f.size.w / 2;
      const cy = f.at.y + f.size.h / 2;
      const inPoly = polyRooms.find((r) => pointInPolygon(cx, cy, r.poly!));
      if (inPoly) {
        skip("non-rectangular-room", inPoly);
        continue;
      }
      const backing = wallBackedEdges(rectOf(f), ir.walls, rules.fixtureWallTolMm, wallSegs);
      if (servedAtBack(f.category)) {
        if (backedEdgeList(backing).length === 0) continue;
        if (!pairs.take(pairReads(windows.length + openings.length + wallSegs.length))) break;
        const wrong = servedFault(
          rectOf(f),
          f.rotate,
          backing,
          () => (serving ??= servingWalls(ir.elements, ir.walls)),
          rules.fixtureWallTolMm,
        );
        if (wrong === null) continue;
        out.push({ ...at(f), ...servedFaultWarning(f, wrong, frameOf(f), ir.grid, () => alone(f)) });
        continue;
      }
      if (backing[backEdgeForRotate(f.rotate)] !== null) continue; // correctly oriented
      const walled = backedEdgeList(backing);
      if (walled.length === 0) continue; // touches no wall at all — W_FIXTURE_FLOATING's business
      const name = pieceName(f);
      const shape = backCandidateEdges(f.size, defaultFootprint(f.category));
      const targets = walled.filter((e) => shape.includes(e));
      // No walled edge could be this piece's back, and its drawn front is off the wall too: it
      // stands side-on or end-on to the wall (a bed lengthwise along it, a wardrobe touching it
      // with its end), which is a layout, not a back turned to the room. A piece whose drawn
      // FRONT is on a wall still warns, whatever its aspect (a nightstand `400x450 rotate 180`
      // facing the wall). So does a piece whose back must reach any wall it touches
      // (`backsOntoWall`: a WC, a basin or a washer for its services; a radiator, a fireplace,
      // a TV or an EV charger because it mounts by its back), for which the walled edge says
      // its size is the wrong way round (the size-turn hint).
      const front = backEdgeForRotate((f.rotate ?? 0) + 180);
      if (targets.length === 0 && !backsOntoWall(f.category) && !walled.includes(front)) continue;
      if (f._back) {
        out.push({
          ...at(f),
          ...turnedLineWarning(f, walled, walled.includes(front) ? frameOf(f) : null, () => alone(f)),
        });
        continue;
      }
      const facing = targets.length === 1 ? rotateForBackEdge(targets[0]!) : null;
      // `facing` is the quarter-turn in PLAN space, but the edit lands in the statement's
      // own source, which for a placed component is its local frame: pull it back through
      // g⁻¹ (the identity at root, which returns `facing` unchanged).
      const g = frameOf(f);
      // A piece whose turn is stated by `facing` (ADR 0029 §3) takes no `rotate` fix: adding
      // one would state the turn twice (`E_FACING_CONFLICT`). The warning and its hint stay.
      const unique =
        facing !== null && g !== null && f._facing === undefined ? actOnQuarterTurn(inverse(g), facing) : null;
      out.push({
        severity: "warning",
        code: "W_FIXTURE_BACK_TO_ROOM",
        ...at(f),
        message: `Fixture "${name}" has its back to the room — the wall it stands against is on its ${walled.join("/")} side.`,
        hints: [
          unique !== null
            ? `Add \`rotate ${unique}\` so the symbol's back faces the wall (rotate 0 = back to the north).`
            : targets.length === 0
              ? sizeTurnHint(f.size, walled, g, f._authored?.mode === "anchor")
              : "Give it an explicit `rotate` for the wall you mean it to back onto, or place it with `against wall <id>` / `in <room> anchor <edge>` and let the rotation be derived.",
        ],
        ...(unique !== null ? fixesFrom(fixtureRotateFix(f, unique)) : {}),
      });
    }
    filePairSkips(skip, pairs);
    return out;
  },
};

/**
 * A fixture declared `in <room>` whose FOOTPRINT does not sit on that room's floor
 * (an unknown room id is the harder E_FURN_ROOM error, handled at resolve).
 *
 * It used to ask only where the piece's centre was, which is a much weaker question than
 * it looks: a corner placement can leave three quarters of the footprint in other rooms
 * with the centre still 50 mm inside the declared one. {@link rectInRoomBox} asks about
 * the whole rectangle, with a named slack for the wall band a room edge runs down.
 */
export const fixtureWrongRoom: LintRule = {
  name: "fixture-wrong-room",
  family: "furniture",
  layer: "validity",
  category: "suspicious",
  stage: "fixtures",
  codes: ["W_FIXTURE_WRONG_ROOM"],
  check({ furniture, roomRects, rooms, nameOf, at, building, skip }: LintContext): Diagnostic[] {
    const pairs = pairAllowance(building.planSteps);
    const out: Diagnostic[] = [];
    for (const f of furniture) {
      if (f.room === undefined) continue;
      const rect = roomRects.get(f.room);
      if (!rect) continue;
      // Four point tests and four edge crossings per ring edge, then the name lookup on a miss.
      const poly = footprintOutline(f);
      const inside = poly
        ? outlineInRoomBox(poly, rect, (reads) => pairs.take(pairReads(reads)))
        : pairs.take(pairReads(8 * (rect.poly?.length ?? 4)))
          ? rectInRoomBox(rectOf(f), rect)
          : undefined;
      if (inside === undefined) break;
      if (!inside) {
        if (!pairs.take(PAIR_WARNING_STEPS + pairReads(rooms.length))) break;
        const name = pieceName(f);
        const declared = rooms.find((r) => r.id === f.room);
        out.push({
          severity: "warning",
          code: "W_FIXTURE_WRONG_ROOM",
          ...at(f),
          message: `Fixture "${name}" is not inside ${declared ? `${nameOf(declared)}, the room it is declared in` : "its declared room"}.`,
          hints: [`Move it inside that room, or correct the \`in <roomId>\` (it says \`${f.room}\`).`],
        });
      }
    }
    filePairSkips(skip, pairs);
    return out;
  },
};

/** Furniture that penetrates a wall solid (the sofa drawn straddling a partition).
 *  A piece flush against a wall face is fine; only a piece intruding into the wall's
 *  thickness band — past snap noise — trips. Reported once per piece, on the first
 *  wall it hits, in source order. */
export const furnitureWallCollision: LintRule = {
  name: "furniture-wall-collision",
  family: "furniture",
  layer: "validity",
  category: "suspicious",
  stage: "fixtures",
  codes: ["W_FURNITURE_WALL_COLLISION"],
  check: meteredFixtureCheck("wall collisions", (ctx, offer) => {
    const { furniture, wallSegs, wallOpenings, at } = ctx;
    const out: Diagnostic[] = [];
    const search = offsetSearch(ctx);
    /** What was said of an island's stools in each wall, and how deep: one warning a wall, of the deepest. */
    const seats = new Map<string, { at: number; depth: number }>();
    for (const f of furniture) {
      elementSite(f);
      chargeSteps(1);
      const fr = rectOf(f);
      const { poly } = f;
      const runs = drawnRuns(f);
      // The FIRST segment it intrudes past the slack, in segment order — the same wall the
      // `.some()` this replaced stopped at, now kept so the message can name it.
      let hit: WallSegment | undefined;
      let depth = 0;
      for (const s of wallSegs) {
        const d = poly
          ? polygonWallIntrusionDepth(poly, fr, s, wallOpenings, chargeSteps)
          : runs
            ? runsWallIntrusionDepth(runs, s, wallOpenings, chargeSteps)
            : wallIntrusionDepth(fr, s, wallOpenings, chargeSteps);
        if (d > WALL_COLLISION_SLACK_MM) {
          hit = s;
          depth = d;
          break;
        }
      }
      if (hit) {
        const wall = hit;
        const name = pieceName(f);
        const where = axisLine(hit);
        // The wall is named by its kind and the line it runs on, never its id: a consumer may
        // show the message to someone who never sees the source. The hint names it by id.
        let place = out.length;
        if (f._seat) {
          const key = `${f.id}|${hit.wallId}|${hit.index}`;
          const said = seats.get(key);
          if (said && said.depth >= depth) continue;
          place = said?.at ?? place;
          seats.set(key, { at: place, depth });
        }
        out[place] = {
          severity: "warning",
          code: "W_FURNITURE_WALL_COLLISION",
          ...at(f),
          message: `Furniture "${name}" penetrates ${where ? `the ${hit.category}` : an(hit.category)} wall${where} — ${mm(depth)} mm into its ${mm(hit.thickness)} mm thickness.`,
          hints: f._seat
            ? [`Move ${islandOf(f)} further from ${wallRef(ctx.ir.walls, hit)}, or seat another side of it.`]
            : offer(
                f._back
                  ? "Move the points of its `back`, or write a smaller `depth`, so that it clears the wall."
                  : "Move or resize it so it clears the wall.",
                (generic) => (f.poly || f._back ? generic : collisionHint(f, fr, wall, ctx, search, generic)),
                () =>
                  f._back
                    ? `Move the points of its \`back\`, or write a smaller \`depth\`, so that it clears ${wallRef(ctx.ir.walls, wall)}.`
                    : moveHint(ctx, wall),
              ),
        };
      }
    }
    return out;
  }),
};

/** No front crosses farther than the catalogue's deepest one, or the ruleset's own. WC and hob side strips
 *  use the active profile instead. A hob drawn into a piece lies inside its footprint. */
const MAX_FRONT = maxOf(CATALOG_CATEGORIES.map(frontClearanceMm));

/** The placement checks of one rule's hints on a storey, each paid from the step meter: the slides of
 *  `./clearances.ts` too. Build the index once, only for a storey with a search. */
export function offsetSearch(ctx: LintContext) {
  let index: ReturnType<typeof nearbyFurniture> | undefined;
  /** Was a position refused only for an approach that is not measured? */
  const unsure = { met: false };
  const nearby: ReturnType<typeof nearbyFurniture> = (box) => {
    index ??= nearbyFurniture(ctx.furniture);
    return index(box);
  };
  // The windows a moved piece could stand against: each read as its span and the band about its wall,
  // turned any way. Without them each check would clip the piece to every window of the storey.
  let glass: ((box: GridBox) => number[]) | undefined;
  const windowsBy = ({ x, y, w, h }: BBox): LintContext["windows"] => {
    if (glass === undefined) {
      chargeSteps(ctx.windows.length);
      glass = costedOverlapIndex(
        ctx.windows.map((o) => {
          const r = Math.hypot(o.width / 2, ctx.rules.fixtureWallTolMm) + VERTEX_EPS;
          return { minX: o.at.x - r, minY: o.at.y - r, maxX: o.at.x + r, maxY: o.at.y + r };
        }),
        chargeFixtureReads,
      );
    }
    return glass({ minX: x, minY: y, maxX: x + w, maxY: y + h }).map((i) => ctx.windows[i]!);
  };
  const wc = ctx.rules.wcSideClearanceMm ?? 0;
  const fronts = Object.values(ctx.rules.frontClearanceByCategoryMm).map((front) => front ?? 0);
  const pad = Math.max(MAX_FRONT, maxOf([0, ...fronts]), wc, ctx.rules.hobLandingMm ?? 0) + VERTEX_EPS;
  /** Is `f` clear of everything where it stands as `moved`? `beside`: pieces the same hint adds, few enough to
   *  read each time. */
  const clear = (moved: BBox, f: RFurniture, beside: readonly RFurniture[] = []): boolean => {
    const { x, y, w, h } = moved;
    const box = { minX: x - pad, minY: y - pad, maxX: x + w + pad, maxY: y + h + pad };
    const direct = [...nearby(box), ...beside];
    // A piece touched by the move may depend on a second piece: the other half
    // of a blocked front, or the next obstacle beside a standing pan. Include
    // those too. Neither of these measurements depends on a third piece.
    chargeSteps(direct.length);
    for (const g of direct) {
      if (g === f || liesUnder(f.category, g.category)) continue;
      const r = rectOf(g);
      if (rectsOverlap(moved, r)) return false;
      const reach = Math.max(frontNeedMm(ctx.rules, g.category), isWc(g.category) ? wc : 0);
      if (!reach) continue;
      box.minX = Math.min(box.minX, r.x - reach - VERTEX_EPS);
      box.minY = Math.min(box.minY, r.y - reach - VERTEX_EPS);
      box.maxX = Math.max(box.maxX, r.x + r.w + reach + VERTEX_EPS);
      box.maxY = Math.max(box.maxY, r.y + r.h + reach + VERTEX_EPS);
    }
    const furniture = [...nearby(box), ...beside];
    // A headboard is measured at the wall face. A thick wall can put that
    // face outside the centreline-based glass index even at a flush bed.
    const windows = f.category === "bed" || f.category === "double_bed" ? ctx.windows : windowsBy(moved);
    const near = { ...ctx, furniture, windows, payPlacement: chargeSteps, unsure };
    return placementClear(near, moved, f.category, f.rotate ?? 0, f);
  };
  return {
    nearby,
    clear,
    unsure,
    last: undefined as { host: WallSegment; piece: RFurniture; hint: string } | undefined,
  };
}

/** A derived wall has no id an `against wall` clause can name (ADR 0028 §3). */
function moveHint(ctx: LintContext, hit: WallSegment): string {
  chargeSteps(2 * ctx.ir.walls.length);
  return isDerivedWall(ctx.ir.walls, hit)
    ? `Move or resize it so it clears ${wallRef(ctx.ir.walls, hit)} — against its face, not through it — or place it with \`in <room> anchor <edge> flush\`.`
    : `Move or resize it so it clears ${wallRef(ctx.ir.walls, hit)} — against its face, not through it — or place it with \`against wall <id>\` (whose \`offset\` is the distance along the wall to the piece's CENTRE) or \`in <room> anchor <edge> flush\`.`;
}

/** ` at x 4000` / ` at y 3000` for a straight axis-aligned segment, else nothing. */
function axisLine(s: WallSegment): string {
  if (s.arc) return "";
  if (s.a.x === s.b.x && s.a.y !== s.b.y) return ` at x ${mm(s.a.x)}`;
  if (s.a.y === s.b.y && s.a.x !== s.b.x) return ` at y ${mm(s.a.y)}`;
  return "";
}

/**
 * The remedy for a wall collision. For a piece placed `against wall …` the usual cause is
 * reading `offset` as an edge when it is the piece's CENTRE (`placeAgainst`,
 * `elements/furniture.ts`), so the hint says so with the run the piece actually covers and,
 * when there is one, the nearest `offset` that is CHECKED clear.
 *
 * The host segment is found from the authored clause and accepted only if it reproduces the
 * piece's own centre along it (to 1 mm): a `place`d component's wall names are local, and a
 * lookup that found a different wall must not produce numbers. Anything it cannot verify
 * falls back to the generic sentence.
 *
 * A suggested `offset` is never a guess. The candidates are the positions that put the piece
 * just clear of each wall standing square across its strip, each other piece of furniture,
 * each doorway landing and the box round each door's swing (either side), plus the two ends of
 * the segment. Each is moved to and re-measured: inside the segment's run; when the piece is
 * declared `in` a room, its footprint still on that room's floor ({@link rectInRoomBox}, the
 * room's own shape, which also keeps its `side` inferable); and {@link placementClear}, the
 * terms of the wall-collision, overlap, swing, doorway and clearance rules. The nearest that
 * passes wins (the lower on a tie); when none does, the hint says so instead of quoting a
 * number that would trade this warning for another one.
 */
function collisionHint(
  f: RFurniture,
  fr: BBox,
  hit: WallSegment,
  ctx: LintContext,
  search: ReturnType<typeof offsetSearch>,
  generic: string,
): string {
  const { wallSegs, roomRects } = ctx;
  const ag = f._authored;
  if (ag?.mode !== "against") return generic;
  chargeSteps(wallSegs.length + ctx.ir.walls.length);
  const hosts = wallSegs.filter((s) => s.wallId === ag.wall || s.category === ag.wall);
  const wallIds = new Set(hosts.map((s) => s.wallId));
  if (wallIds.size !== 1) return generic;
  const host = hosts.find((s) => s.index === (ag.segment ?? 0));
  if (!host || host.arc) return generic;
  const d = unitOf(host);
  if (d === null) return generic;
  const len = Math.hypot(host.b.x - host.a.x, host.b.y - host.a.y);
  const n = { x: -d.y, y: d.x };
  const along = (p: { x: number; y: number }): number => (p.x - host.a.x) * d.x + (p.y - host.a.y) * d.y;
  const across = (p: { x: number; y: number }): number => (p.x - host.a.x) * n.x + (p.y - host.a.y) * n.y;
  const corners = [
    { x: fr.x, y: fr.y },
    { x: fr.x + fr.w, y: fr.y + fr.h },
  ];
  const lo = minOf(corners.map(along));
  const hi = maxOf(corners.map(along));
  const centre = (lo + hi) / 2;
  const half = (hi - lo) / 2;
  const written = ag.offset ?? len / 2;
  if (Math.abs(written - centre) > 1) return generic;
  const run = `\`offset\` is the distance along "${host.wallId}" to the piece's CENTRE, not its edge: at ${mm(centre)} this ${mm(hi - lo)} mm piece spans ${mm(lo)}–${mm(hi)} along it, through ${wallRef(ctx.ir.walls, hit)}`;
  const hd = hit.arc ? null : unitOf(hit);
  // A wall that runs ALONG the host is a depth problem: no `offset` can clear it.
  if (hd !== null && Math.abs(hd.x * d.x + hd.y * d.y) > 1 - 1e-9)
    return `${run}, which runs along it: reduce the piece's depth.`;
  // Repeated placements in a loop can put identical pieces on top of each other.
  // Excluding either leaves the same obstacles, front spans and WC depths (ties
  // included). Only reuse the last answer, after verifying this piece's host too.
  const last = search.last;
  if (last?.host === host) {
    const g = last.piece;
    if (
      sameFootprint(fr, rectOf(g)) &&
      f.rotate === g.rotate &&
      f.category === g.category &&
      f._mirror === g._mirror &&
      f.room === g.room
    )
      return last.hint;
  }
  const nlo = minOf(corners.map(across));
  const nhi = maxOf(corners.map(across));
  chargeSteps(wallSegs.length + ctx.openings.length + 3 * ctx.doors.length);
  const raw: number[] = [Math.ceil(half), Math.floor(len - half)];
  for (const s of wallSegs) {
    const sd = s.arc ? null : unitOf(s);
    if (sd === null || Math.abs(sd.x * d.x + sd.y * d.y) > 1e-9) continue; // not square across the run
    const a = across(s.a);
    const b = across(s.b);
    if (Math.max(a, b) <= nlo || Math.min(a, b) >= nhi) continue; // misses the piece's strip
    const p = along(s.a);
    raw.push(Math.floor(p - s.thickness / 2 - half), Math.ceil(p + s.thickness / 2 + half));
  }
  const room = f.room !== undefined ? roomRects.get(f.room) : undefined;
  // Other obstacles in the strip: the piece just clear of each, either side. Their rects are
  // the other furniture, each door's and cased opening's doorway landing, and the box round each
  // door's swing.
  // Only obstacles meeting the swept strip can supply an in-run offset. Leave a
  // millimetre for floor/ceil at either end. A nearly axial host keeps the full scan.
  const pieces =
    d.x === 0 || d.y === 0
      ? search.nearby({
          minX: (d.x === 0 ? fr.x : Math.min(host.a.x, host.b.x)) - 1,
          maxX: (d.x === 0 ? fr.x + fr.w : Math.max(host.a.x, host.b.x)) + 1,
          minY: (d.y === 0 ? fr.y : Math.min(host.a.y, host.b.y)) - 1,
          maxY: (d.y === 0 ? fr.y + fr.h : Math.max(host.a.y, host.b.y)) + 1,
        })
      : ctx.furniture;
  chargeSteps(pieces.length);
  const obstacles: BBox[] = pieces.filter((o) => o !== f && !liesUnder(f.category, o.category)).map((o) => rectOf(o));
  // The floor each doorway keeps clear, as far as it reaches along the piece's strip: at a slant or on a curve
  // that is less than the box round it. Beside a wall at a slant the whole box is kept clear.
  const strip = {
    ...EVERYWHERE,
    ...(d.y === 0 ? { y: fr.y, h: fr.h } : {}),
    ...(d.x === 0 ? { x: fr.x, w: fr.w } : {}),
  };
  const keepOff = (o: RDoor | ROpening): void => {
    const depth = ctx.rules.doorwayLandingMm;
    const x = d.x === 0 ? [strip.x, strip.x + strip.w] : approachStretch(o, strip, "x", depth);
    const y = d.y === 0 ? [strip.y, strip.y + strip.h] : approachStretch(o, strip, "y", depth);
    if (x && y) obstacles.push({ x: x[0]!, y: y[0]!, w: x[1]! - x[0]!, h: y[1]! - y[0]! });
  };
  for (const o of ctx.openings) keepOff(o);
  // The holes in the floor and the stairs. A door on a stair landing stands above the piece: these do not (RM9.491).
  const noFloor = noFloorFor(ctx, f.category, (rects) => {
    chargeSteps(rects);
    return true;
  });
  if (noFloor === null) return generic; // not read, so no place can be called clear, nor all of them taken
  for (const z of noFloor) obstacles.push(z);
  for (const door of ctx.doors) {
    if (door.on) {
      chargeSteps(ctx.verticals.length);
      if (aboveAt(door, fr, ctx.verticals)) continue;
    }
    keepOff(door);
    for (const sw of doorLeaves(door)) {
      const r = sw.radius + ctx.rules.swingClearanceMm;
      obstacles.push({ x: sw.hinge.x - r, y: sw.hinge.y - r, w: 2 * r, h: 2 * r });
    }
  }
  chargeSteps(obstacles.length);
  for (const o of obstacles) {
    const oc = [
      { x: o.x, y: o.y },
      { x: o.x + o.w, y: o.y + o.h },
    ];
    if (maxOf(oc.map(across)) <= nlo || minOf(oc.map(across)) >= nhi) continue;
    raw.push(Math.floor(minOf(oc.map(along)) - half), Math.ceil(maxOf(oc.map(along)) + half));
  }
  const clear = (o: number): boolean => {
    chargeSteps(1);
    if (o - half < 0 || o + half > len) return false;
    const shift = o - centre;
    const moved = { x: fr.x + d.x * shift, y: fr.y + d.y * shift, w: fr.w, h: fr.h };
    if (room !== undefined) {
      chargeSteps(room.poly?.length ?? 4);
      if (!rectInRoomBox(moved, room)) return false;
    }
    return search.clear(moved, f);
  };
  chargeSteps(raw.length);
  const offsets = [...new Set(raw)];
  chargeFixtureReads(offsets.length * Math.ceil(Math.log2(offsets.length)));
  offsets.sort((a, b) => Math.abs(a - centre) - Math.abs(b - centre) || a - b);
  search.unsure.met = false;
  const valid = offsets.find(clear);
  const where = f.room !== undefined ? ` inside "${f.room}"` : "";
  const hint =
    valid !== undefined
      ? `${run}. \`offset ${mm(valid)}\` clears it.`
      : search.unsure.met
        ? `${run}. The positions along "${host.wallId}"${where} found clear of all else stand near a doorway in a curved wall, where the clear floor it needs is not measured: choose one by hand, move the piece to another wall or shorten it.`
        : footprintOutline(f) // The places are tried with the whole box, so a refusal says nothing of a drawn L.
          ? `${run}. ${generic}`
          : `${run}, and no position along "${host.wallId}"${where} clears every wall: move it to another wall or shorten it.`;
  search.last = { host, piece: f, hint };
  return hint;
}

/** A straight segment's unit direction, or `null` for an arc or a degenerate segment. */
function unitOf(s: WallSegment): { x: number; y: number } | null {
  if (s.arc) return null;
  const l = Math.hypot(s.b.x - s.a.x, s.b.y - s.a.y);
  return l > 0 ? { x: (s.b.x - s.a.x) / l, y: (s.b.y - s.a.y) / l } : null;
}
