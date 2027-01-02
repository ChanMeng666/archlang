/**
 * A pasteable fixture statement for an empty wet room or kitchen (`W_ROOM_NO_FIXTURE`'s hint),
 * placed from the room's own shape and CHECKED before it is quoted.
 *
 * A hint that says "add `furniture wc in bath anchor top flush …`" and lands the WC in the
 * door's swing trades one warning for two. So each candidate is the footprint the resolver
 * would produce for that statement, measured against what the lint rules measure: on the
 * room's floor ({@link rectInRoomBox}, the room's own ring), no wall solid intruded past the
 * collision slack, clear of every door's swing ({@link sectorIntersectsRect}, with the active
 * ruleset's clearance) and doorway landing, clear of other furniture, and with its own frontal
 * use-space clear under the same rule as the finished plan. The first candidate that passes
 * is quoted; when none does, the caller says so rather than quote one.
 *
 * Candidates run along each walled edge of the room, back to the wall (so the catalogued depth
 * runs away from it, and the rotation is the one that faces the room):
 *   - a rectangular room with no polygon outline, absolute or relational alike (every room is
 *     placed before any piece reads it), uses the `in <room> anchor <a> flush` form, and its
 *     footprint is reproduced with `placeInRoom`'s own arithmetic (`elements/furniture.ts`): the
 *     anchored edge(s) on the inner wall face, the rotation derived from the one anchored edge the
 *     footprint's aspect allows;
 *   - any room with a polygon outline (`poly`: a `polygon` room, whose `anchor` reaches only its
 *     outermost runs, and a circle or arc-edged room, which carries its ring there too) gets
 *     `at (x,y) … rotate … in <room>` with the coordinates on the plan grid, taken from the
 *     ring's axis-aligned edges and the wall face behind each. So does a room the layout could
 *     not place, read on the rectangle its `at` and `size` give.
 * Pure, bounded by the room's edge count times the plan's doors, walls and furniture.
 *
 * The WC side and wall collision rules use meteredFixtureCheck and nearbyFurniture here.
 * Their step meters cover index construction, cells, candidates and source-order sorting.
 */

import { drawnRuns, footprintOutline } from "../drawn-runs.js";
import {
  ANCHOR_BACK_EDGES,
  backCandidateEdges,
  backingWallForRoomEdge,
  FIXTURE_WALL_TOL_MM,
  innerFaceOfRoomEdge,
  type RectEdge,
  rotateForBackEdge,
} from "../analyze.js";
import { rectOf } from "../analyze/size-rect.js";
import { rectInRoomBox } from "../analyze/room-kind-checks.js";
import { drawnAcross, wallBackedEdges } from "../fixture-backing.js";
import { frontClearanceRect } from "../analyze/fixture-clearance.js";
import type { Diagnostic } from "../diagnostics.js";
import { diag } from "../diag.js";
import { chargeSteps, MAX_EVAL_STEPS } from "../expr.js";
import { costedOverlapIndex, type GridBox } from "../geometry/grid-index.js";
import type { FurnitureAnchor, Point } from "../ast.js";
import { facesOf, setIn, setTogether, worktopsOf } from "../piece-faces.js";
import { canonicalFixture } from "../elements/fixture-families.js";
import { isUnderlay, defaultFootprint, orientationMatters } from "../fixtures-catalog.js";
import { cutPlaneLayer, frontClearanceMm, requiresWall, servedAtBack, wallSideOf } from "../fixtures-catalog-facts.js";
import { doorLeaves, segmentsOfWall, type WallSegment } from "../geometry.js";
import { arcOffset, arcPointAt, arcSteps } from "../geometry/arc.js";
import { sectorIntersectsRect } from "../geometry/swing-overlap.js";
import { intoColumn } from "../analyze/column-inside.js";
import { outlineBoxes, pointInPolygon, polygonArea, RING_READS_PER_STEP, VERTEX_EPS } from "../geometry/polygon.js";
import { roomRing } from "../geometry/room-ring.js";
import { type BBox, rectOverlapAmounts, rectsOverlap } from "../geometry/rect.js";
import { approachAt } from "../geometry/door-rects.js";
import { arcIntrusionDepth, wallIntrusionDepth } from "../geometry/wall-intrusion.js";
import type { RColumn, RDoor, RFurniture, ROpening, RRoom } from "../ir.js";
import { fmt2, snapToGrid } from "../num-format.js";
import { backEdgeOfDeg, oppositeSide } from "../algebra/d4.js";
import { hasColumnBox } from "../plugin-shape.js";
import { clearStrips, clipToRect, polygonStandoff, type Strip, wallBody } from "../furniture-relation.js";
import {
  aboveAt,
  bedHead,
  clearancesClear,
  curvedNear,
  frontNeedMm,
  isSquatWc,
  isWc,
  labelSaysAccessible,
  nearerSideWall,
  roomOf,
  wcWorld,
  floorUnder,
  windowBehindHead,
} from "./clearance-measure.js";
import { wcZoneClear } from "./wc-front-zone.js";
import type { LintContext } from "./context.js";
import { drawStorey } from "./plan-steps.js";
import { type StoreyAllowance, storeyAllowance } from "./storey-allowance.js";
import { frontGapMm, WALL_COLLISION_SLACK_MM } from "./measure.js";
import { floorGapsOf } from "./rules/floor-gaps.js";
import { onStairZones, type StairZone, zoneReads } from "./rules/stairs.js";
import { floorColumns } from "./standing-columns.js";
import { minOf, pushAll } from "../many.js";

export { WALL_COLLISION_SLACK_MM } from "./measure.js";

/** A finding starts with safe advice. Only replace it once a search completes. */
type OfferHint = (fallback: string, search: (current: string) => string, nameWall?: () => string) => string[];

/** Detection gets first use of the rule's storey budget. The searches share what remains
 *  in source order. An interrupted search leaves its own and all later warnings intact.
 *  Both draw on the plan's total too; detection stopped by it reports nothing on the storey and files the skip.
 *  These local steps stay outside reroll()'s pinned analysis tally, as on main. */
export function meteredFixtureCheck(
  name: string,
  check: (ctx: LintContext, offer: OfferHint) => Diagnostic[],
): (ctx: LintContext) => Diagnostic[] {
  return (ctx) => {
    const names: (() => void)[] = [];
    const searches: (() => void)[] = [];
    const offer: OfferHint = (fallback, search, nameWall) => {
      const hints = [fallback];
      if (nameWall) {
        names.push(() => {
          hints[0] = nameWall();
        });
      }
      searches.push(() => {
        hints[0] = search(hints[0]!);
      });
      return hints;
    };
    const plan = ctx.building.planSteps;
    const run = drawStorey(plan, 0, () => check(ctx, offer));
    if (!run.stop) {
      drawStorey(plan, run.spent, () => {
        // Name each wall before spending the remaining steps on the first offset.
        for (const phase of [names, searches]) {
          for (const refine of phase) {
            chargeSteps(1);
            refine();
          }
        }
      });
      return run.value;
    }
    if (run.stop === "plan-budget") {
      ctx.skip(run.stop);
      return [];
    }
    const { span, file } = run.at;
    const message = `Checking ${name} exceeded ${MAX_EVAL_STEPS} steps. Split the plan.`;
    return [diag("E_STEP_LIMIT", message, span, file === undefined ? undefined : { file })];
  };
}

/** Same units as the enclosure index. */
export const chargeFixtureReads = (reads: number): void => chargeSteps(Math.ceil(reads / RING_READS_PER_STEP));

/** Charge before mapping the footprints and before materialising each answer.
 *  Source order decides which equally near obstacle is named. */
export function nearbyFurniture(pieces: readonly RFurniture[]): (box: GridBox) => RFurniture[] {
  chargeSteps(pieces.length);
  const query = costedOverlapIndex(
    pieces.map((f) => {
      const { x, y, w, h } = rectOf(f);
      return { minX: x, minY: y, maxX: x + w, maxY: y + h };
    }),
    chargeFixtureReads,
  );
  return (box) => {
    const indices = query(box);
    chargeSteps(indices.length);
    return indices.map((i) => pieces[i]!);
  };
}

/** Equality of drawn footprints, including their position. The caller compares the turn. */
export function sameFootprint(a: BBox, b: BBox): boolean {
  return a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h;
}

/** Is the room read by an outline of its own, not as a placed rectangle? */
export const outlined = (room: RRoom): boolean => room.poly !== undefined || room._unplaced === true;

/** How {@link pasteFixture} slides a position along its edge: steps of this many mm, this many each way. */
const SLIDE_MM = 50;
const SLIDE_STEPS = 8;
/** Reads one wall or column is charged where a pan's two sides are measured against it. */
const WALL_SIDE_READS = 4;
/**
 * The most slid positions one `lint()` run measures, every room and storey together: each is a pass
 * over the storey's walls, doors and furniture. A count, never a time, charged before the pass.
 * Past it a room's hint says its placement was not verified and quotes none, and the run files one
 * `hint-budget` coverage skip. The rooms with an outline of their own ({@link outlined}) have a count of the
 * same size to themselves, so one never takes a position a rectangular room would have had: a run measures
 * at most twice this many, and twice {@link MAX_CLEARANCE_SLIDES}.
 */
export const MAX_SLIDES = 256;
/** The slid positions the clearance sets (`withClearances`, `src/lint/defining.ts`) may measure, as
 *  {@link MAX_SLIDES} and apart from it. Past it, no coverage skip is filed. */
export const MAX_CLEARANCE_SLIDES = 64;
/** Keyed by the run's own work counters, which every storey's context and every copy of one share. */
const SLIDES = [new WeakMap<object, { main: number; own: number }>(), new WeakMap()] as const;
function takeSlide(ctx: LintContext, room: RRoom, own: boolean): boolean {
  const slides = SLIDES[outlined(room) ? 1 : 0];
  const run = slides.get(ctx.work) ?? { main: 0, own: 0 };
  slides.set(ctx.work, run);
  if (own) return run.own++ < MAX_CLEARANCE_SLIDES;
  if (run.main === MAX_SLIDES) ctx.skip("hint-budget");
  return run.main++ < MAX_SLIDES;
}

/** The anchors tried on each edge: the edge's middle, then its two corners. */
const EDGE_ANCHORS: Readonly<Record<RectEdge, readonly FurnitureAnchor[]>> = {
  top: ["top", "top-left", "top-right"],
  bottom: ["bottom", "bottom-left", "bottom-right"],
  left: ["left", "top-left", "bottom-left"],
  right: ["right", "top-right", "bottom-right"],
};

/** Only these four families check wall-backed pieces as well as free-standing pieces. */
export function checksAppliances(category: string): boolean {
  const family = canonicalFixture(category);
  return family === "kitchen_sink" || family === "basin" || isWc(category) || isSquatWc(category);
}

const WALL_APPLIANCES = new Set(["washer", "dryer", "dishwasher", "fridge", "stove"]);

/** Fixed pieces that block a sink, basin or WC only when nobody can get in front of it
 *  ({@link LintRuleset.frontBodyDepthMm}). A water heater or boiler may hang on the wall, so neither is here. */
const FIXED_PIECES = new Set([
  "wc",
  "squat_wc",
  "basin",
  "bidet",
  "urinal",
  "shower",
  "bathtub",
  "laundry_sink",
  "kitchen_sink",
  "counter",
]);

/** A fixture whose front is measured: its footprint, quarter-turn and category. */
type FrontOf = Pick<RFurniture, "at" | "size" | "rotate" | "category" | "poly" | "_mirror">;

/** Only an offset trial supplies a meter. Its front checks can share cached wall facts
 *  with other placements on the storey, so pay for those scans on a miss. `W_FURN_CLEARANCE` hands in
 *  its own `frontAllowance` ({@link takeFront}). */
type PlacementContext = LintContext & {
  payPlacement?: (steps: number) => void;
  frontAllowance?: StoreyAllowance;
  /** Doors whose leaf the piece meets where it stands now: meeting it again is no new warning. */
  swingsMet?: ReadonlySet<RDoor>;
  /** Set when a position clear of all else is refused only for an approach that is not measured ({@link approachAt}). */
  unsure?: { met: boolean };
};

/** The allowance of the suggested positions a storey's rules try with no meter of their own, kept by the
 *  storey's walls, which every copy of its context shares. */
const TRIAL_ALLOWANCE = new WeakMap<readonly WallSegment[], StoreyAllowance>();
function trialAllowance(ctx: LintContext): StoreyAllowance {
  let allowance = TRIAL_ALLOWANCE.get(ctx.wallSegs);
  if (!allowance) {
    allowance = storeyAllowance(ctx.building.planSteps);
    TRIAL_ALLOWANCE.set(ctx.wallSegs, allowance);
  }
  return allowance;
}

/**
 * Take the steps the columns and walls in front of a fixture cost, before they are read: off the offset
 * trial's meter, else off a storey's allowance, which draws on the plan's total too. False when it is
 * short: a caller then reads no column, or no wall between a fixture and an appliance. The rule
 * files that itself; for a suggested position `hint-budget` is filed here and {@link placementClear} refuses.
 */
function takeFront(ctx: PlacementContext, steps: number): boolean {
  if (ctx.payPlacement) {
    ctx.payPlacement(steps);
    return true;
  }
  if (ctx.frontAllowance) return ctx.frontAllowance.take(steps);
  if (trialAllowance(ctx).take(steps)) return true;
  ctx.skip("hint-budget");
  return false;
}
/** Whether that allowance has refused a read: every later one on the storey then goes unread too. */
const frontSpent = (ctx: PlacementContext): boolean =>
  !ctx.payPlacement && (ctx.frontAllowance ?? trialAllowance(ctx)).refused.size > 0;
/** Whether the storey's suggested positions can no longer be checked: each is refused, and the hint must
 *  say it was not verified, never that there is no room. */
export const placementsSpent = (ctx: LintContext): boolean => trialAllowance(ctx).refused.size > 0;
const readSteps = (reads: number): number => Math.ceil(reads / RING_READS_PER_STEP);

/** What the walls say of one piece, read once per piece and storey: {@link inFront} asks for
 *  every pair of pieces, and a walk of the walls per pair would grow as pieces squared times walls. */
interface WallFacts {
  /** How far in front of the piece's middle the nearest wall stands (`Infinity`: none in its strip). */
  ahead?: number | "curved";
  backed?: ReturnType<typeof wallBackedEdges>;
  misturned?: boolean;
  /** The walls {@link screened} reads (`"many"`: more than {@link MAX_SCREEN_WALLS}). */
  screen?: readonly ScreenBody[] | "many";
}

/** The most walls, straight and curved, {@link screened} compares one piece with. Past it, no wall
 *  is read as standing between the two. */
export const MAX_SCREEN_WALLS = 8;

/** A wall body in one fixture's front, or a piece of a curved one: its corners, as distances ahead of
 *  the face and across it, with the nearest of the first. */
interface ScreenBody {
  ahead: number[];
  across: number[];
  near: number;
  curved: boolean;
}
const WALL_FACTS = new WeakMap<readonly WallSegment[], WeakMap<FrontOf, WallFacts>>();
function wallFacts(ctx: LintContext, f: FrontOf): WallFacts {
  let byPiece = WALL_FACTS.get(ctx.wallSegs);
  if (byPiece === undefined) {
    byPiece = new WeakMap();
    WALL_FACTS.set(ctx.wallSegs, byPiece);
  }
  let facts = byPiece.get(f);
  if (facts === undefined) {
    facts = {};
    byPiece.set(f, facts);
  }
  return facts;
}

/** How far ahead the first wall crosses the middle of the fixture's front strip. Which side of a
 *  curved wall in the strip another piece stands on is not measured. */
function wallAhead(ctx: PlacementContext, f: FrontOf): number | "curved" {
  const facts = wallFacts(ctx, f);
  if (facts.ahead !== undefined) return facts.ahead;
  ctx.payPlacement?.(2 * ctx.wallSegs.length);
  const [front] = clearStrips(rectOf(f), f.rotate, "front", frontNeedMm(ctx.rules, f.category));
  const mid = (front!.lo + front!.hi) / 2;
  const line = { ...front!, lo: mid - 1, hi: mid + 1 };
  let ahead = Infinity;
  for (const seg of ctx.wallSegs) {
    const body = wallBody(seg);
    ahead = Math.min(ahead, (body === null ? null : polygonStandoff(line, body)) ?? Infinity);
  }
  facts.ahead = curvedNear(ctx.wallSegs, [line]) ? "curved" : ahead;
  return facts.ahead;
}

/** The ids of the `status demolish` walls of a storey, kept by its segments. */
const DEMOLISHED = new WeakMap<readonly WallSegment[], ReadonlySet<string>>();
/** Thrown inside {@link screenOf} when the allowance is short, so a half-made wall cut is never kept. */
const UNREAD = new Error("the front allowance is short");

/** The walls that stand in the front of `f`: doorways and cased openings cut out, as beside a WC, and
 *  a `status demolish` wall left out, since it screens nothing once it is gone. A curved wall is read as
 *  the chords' quads of what its doorways leave ({@link arcIntrusionDepth}), each drawn out to hold its whole
 *  piece of the band. */
function screenOf(ctx: PlacementContext, f: FrontOf): readonly ScreenBody[] | "many" | "unread" {
  const pay = (steps: number): void => {
    if (!takeFront(ctx, steps)) throw UNREAD;
  };
  try {
    // With a meter, the cut reads its openings off an index. The first rule that needs the cut pays for it.
    const { segments } = wcWorld([], ctx, pay);
    let gone = DEMOLISHED.get(ctx.wallSegs);
    if (!gone) {
      pay(ctx.ir.walls.length);
      gone = new Set(ctx.ir.walls.filter((w) => w.status === "demolish").map((w) => w.id));
      DEMOLISHED.set(ctx.wallSegs, gone);
    }
    pay(readSteps(segments.length + ctx.wallSegs.length));
    const [front] = clearStrips(rectOf(f), f.rotate, "front", frontNeedMm(ctx.rules, f.category));
    const { u, face } = front!;
    const zone = frontClearanceRect(f, front!.depth);
    const out: ScreenBody[] = [];
    let walls = 0;
    const add = (body: Point[], curved: boolean): boolean => {
      const poly = clipToRect(body, zone);
      if (poly.length < 3) return false;
      const ahead = poly.map((p) => (u.x !== 0 ? (p.x - face) * u.x : (p.y - face) * u.y));
      const across = poly.map((p) => (u.x !== 0 ? p.y : p.x));
      out.push({ ahead, across, near: minOf(ahead), curved });
      return true;
    };
    for (const seg of segments) {
      const { a, b, thickness: t } = seg;
      if (Math.max(a.x, b.x) + t < zone.x || Math.min(a.x, b.x) - t > zone.x + zone.w) continue;
      if (Math.max(a.y, b.y) + t < zone.y || Math.min(a.y, b.y) - t > zone.y + zone.h) continue;
      if (gone.has(seg.wallId)) continue;
      pay(1);
      if (add(wallBody(seg) ?? [], false) && ++walls > MAX_SCREEN_WALLS) return "many";
    }
    for (const seg of ctx.wallSegs) {
      if (!seg.arc || gone.has(seg.wallId)) continue;
      const arc = seg.arc;
      const { center: c, r, sweep } = arc;
      const far = r + seg.thickness;
      if (c.x + far < zone.x || c.x - far > zone.x + zone.w) continue;
      if (c.y + far < zone.y || c.y - far > zone.y + zone.h) continue;
      const n = arcSteps(arc);
      pay(ctx.doors.length + ctx.openings.length);
      const { spans, length, radius, outer } = arcIntrusionDepth(
        arc,
        seg.thickness,
        [...ctx.doors, ...ctx.openings],
        pay,
      );
      let meets = false;
      let start = 0;
      pay(spans.length);
      for (const { end, limit } of spans) {
        const from = start / length;
        const to = end / length;
        start = end;
        if (limit === outer || !(to > from)) continue;
        // The inner edge can run along a straight jamb. Its endpoint on each
        // ray is the same one that bounds a wall collision on that ray.
        const chords = Math.ceil(n * (to - from));
        pay(chords);
        const step = (to - from) / chords;
        const farFace = arcOffset(arc, outer / Math.cos((sweep * step) / 2) - r);
        const near = (t: number) => arcPointAt(arcOffset(arc, radius(t * length, limit) - r), t);
        for (let i = 0; i < chords; i++) {
          const s = from + i * step;
          const e = s + step;
          if (add([arcPointAt(farFace, s), arcPointAt(farFace, e), near(e), near(s)], true)) meets = true;
        }
      }
      if (meets && ++walls > MAX_SCREEN_WALLS) return "many";
    }
    return out;
  } catch (e) {
    if (e === UNREAD) return "unread";
    throw e;
  }
}

/** Whether the spans leave no more than a 1 mm seam open between `lo` and `hi`, as in {@link rectsOverlap}. */
function spansCover(spans: [number, number][], lo: number, hi: number): boolean {
  spans.sort((p, q) => p[0] - q[0]);
  let reach = lo;
  for (const [a, b] of spans) {
    if (a > reach + 1) break;
    reach = Math.max(reach, b);
  }
  return reach >= hi - 1;
}

/**
 * Whether walls stand between the face of `f` and a thing `gap` ahead of it, over the whole stretch
 * `lo`..`hi` of the front that it covers: then it is in another room, and leaves the fixture's front as
 * it was. A wall that covers only part of the stretch, or one with a doorway there, leaves the rest
 * open. `"curved"` when only curved walls, with the straight ones, could cover it all: which side of a
 * curved wall the thing is on is not measured. `"many"` past {@link MAX_SCREEN_WALLS}, `"unread"` when
 * the allowance is short.
 */
function screened(
  ctx: PlacementContext,
  f: FrontOf,
  gap: number,
  lo: number,
  hi: number,
): boolean | "curved" | "many" | "unread" {
  if (gap <= VERTEX_EPS) return false;
  if (frontSpent(ctx)) return "unread";
  const facts = wallFacts(ctx, f);
  if (facts.screen === undefined) {
    const read = screenOf(ctx, f);
    if (read === "unread") return read;
    facts.screen = read;
  }
  const { screen } = facts;
  if (screen === "many") return screen;
  if (screen.length === 0) return false;
  if (!takeFront(ctx, screen.length)) return "unread";
  const straight: [number, number][] = [];
  const curved: [number, number][] = [];
  for (const body of screen) {
    const { ahead, across } = body;
    if (body.near >= gap - VERTEX_EPS) continue;
    // Only the part of the wall nearer than the thing is between the two.
    let from = Infinity;
    let to = -Infinity;
    for (let i = 0; i < ahead.length; i++) {
      const j = (i + 1) % ahead.length;
      const d = ahead[i]!;
      const e = ahead[j]!;
      if (d <= gap) {
        from = Math.min(from, across[i]!);
        to = Math.max(to, across[i]!);
      }
      if (d <= gap === e <= gap) continue;
      const at = across[i]! + ((across[j]! - across[i]!) * (gap - d)) / (e - d);
      from = Math.min(from, at);
      to = Math.max(to, at);
    }
    if (to > lo && from < hi) (body.curved ? curved : straight).push([from, to]);
  }
  if (spansCover(straight, lo, hi)) return true;
  return curved.length > 0 && spansCover([...straight, ...curved], lo, hi) ? "curved" : false;
}

/** The edges of a piece that stand on a wall. */
function backedOf(ctx: PlacementContext, p: FrontOf): ReturnType<typeof wallBackedEdges> {
  const facts = wallFacts(ctx, p);
  if (facts.backed === undefined) {
    const n = ctx.wallSegs.length;
    ctx.payPlacement?.(n * (1 + Math.ceil(Math.log2(n + 1))));
    facts.backed = wallBackedEdges(rectOf(p), ctx.ir.walls, ctx.rules.fixtureWallTolMm, ctx.wallSegs);
  }
  return facts.backed;
}

/** Whether a piece stands at a wall that its back is not on (`W_FIXTURE_BACK_TO_ROOM`): the turn it
 *  states, or leaves at 0, is not the one it is meant to have. One at no wall states its own turn. */
function misturned(ctx: LintContext, p: FrontOf): boolean {
  const facts = wallFacts(ctx, p);
  if (facts.misturned === undefined) {
    const backed = orientationMatters(p.category) ? backedOf(ctx, p) : null; // a shower has no back to turn
    facts.misturned =
      backed !== null &&
      (servedAtBack(p.category) && drawnAcross(p.size, p.rotate)
        ? Object.values(backed).some((wall) => wall !== null)
        : backed[wallSideOf(p.category, p.rotate)] === null &&
          (servedAtBack(p.category)
            ? backed[backEdgeOfDeg(p.rotate)] !== null
            : Object.values(backed).some((wall) => wall !== null)));
  }
  return facts.misturned;
}

/** Whether `g` stands along a wall at the side of `f` with its own back on none: a run down that wall
 *  whose pieces were never turned to it. Which way `f`, the piece in its corner, is meant to face is
 *  then not known. */
function unturnedRun(ctx: LintContext, f: FrontOf, g: FrontOf): boolean {
  if (!misturned(ctx, g)) return false;
  const back = backEdgeOfDeg(f.rotate);
  const sides = back === "top" || back === "bottom" ? (["left", "right"] as const) : (["top", "bottom"] as const);
  const mine = backedOf(ctx, f);
  const other = backedOf(ctx, g);
  return sides.some((e) => mine[e] !== null && other[e] !== null);
}

/** A fixed piece standing nearer than a body's depth in front of a sink, basin or WC, and the
 *  stretch it covers across the front. Whether it blocks depends on its neighbours. */
interface Near<T> {
  piece: T;
  lo: number;
  hi: number;
}

/**
 * How `g` stands in the front of `f`, `clear` deep: `true` blocks it by itself, `false` does not
 * count, and a {@link Near} fixed piece blocks only across the middle ({@link acrossMiddle}). An
 * outline gives one {@link Near} for each of its parts that is near, as the same shape written as
 * rectangles does: the floor between two of them stays open.
 *
 * Across the front, use the 1 mm tolerance of rectsOverlap so butted units stay clear. In depth,
 * even a 1 mm shortfall matters: ignore only floating-point noise there.
 *
 * A free-standing piece blocks at the catalogue's depth or less whatever stands between. A deeper
 * figure of the ruleset's own ({@link frontNeedMm}) can reach into the next room, so there walls hide
 * the piece as they hide an appliance (card RM9.955).
 *
 * In front of a sink, basin or WC an appliance blocks as soon as it enters the strip, unless walls
 * stand between the two ({@link screened}, card RM9.470). Another
 * sanitary fixture or a worktop often does so in a compact room and leaves the fixture usable from
 * the side, so it counts only where it leaves less than a body's depth with no wall between the two
 * (card RM9.438). A piece never turned to its wall is left to its own warning ({@link misturned},
 * {@link unturnedRun}). `onCurve` is told when a curved wall in the strip leaves that unmeasured.
 */
function inFront<T extends FrontOf>(
  ctx: LintContext,
  f: FrontOf,
  clear: number,
  g: T,
  onCurve?: () => void,
): boolean | Near<T>[] {
  const zone = frontClearanceRect(f, clear);
  const whole = rectOf(g);
  const drawn = g.poly !== undefined || drawnRuns(g) !== undefined;
  if (!drawn || !rectsOverlap(zone, whole)) {
    const how = partInFront(ctx, f, clear, g, zone, whole, onCurve);
    return typeof how === "boolean" ? how : [how];
  }
  // An outline, or a drawn L, by the rectangles it is made of inside the strip, each read as a piece of its own:
  // two arms that pass beside the front do not fill the floor between them (card RM9.990).
  const parts = outlineParts(ctx, g, zone);
  if (!parts) return false;
  const near: Near<T>[] = [];
  for (const part of parts) {
    const how = partInFront(ctx, f, clear, g, zone, part, onCurve);
    if (how === true) return true;
    if (how !== false) near.push(how);
  }
  return near.length > 0 && near;
}

/** The rectangles of the outline of `g` inside the strip `zone`, or the runs of its drawn L; `null` on refused work. */
function outlineParts(ctx: LintContext, g: FrontOf, zone: BBox): readonly BBox[] | null {
  const runs = drawnRuns(g);
  if (runs) return takeFront(ctx, readSteps(runs.length)) ? runs : null;
  const poly = g.poly!;
  if (!takeFront(ctx, readSteps(8 * poly.length))) return null;
  return outlineBoxes(clipToRect(poly, zone), (steps) => takeFront(ctx, steps));
}

/**
 * The least depth the parts of the outline of `g`, or of its drawn L, that block the front of `f` leave: those that block
 * alone, and the near ones that stand at its middle. An arm that is near beside the middle is not what
 * is in the way, as a rectangle there is not among the {@link frontBlockers}. `null` when no part is one
 * of those (the front is closed together with another piece), or on refused work.
 */
export function outlineFrontGap(ctx: LintContext, f: FrontOf, clear: number, g: FrontOf): number | null {
  const zone = frontClearanceRect(f, clear);
  const parts = outlineParts(ctx, g, zone);
  if (!parts) return null;
  const { mid } = middleOf(f);
  let least: number | null = null;
  for (const part of parts) {
    const how = partInFront(ctx, f, clear, g, zone, part);
    if (how === false || (how !== true && !atMiddle(how, mid))) continue;
    least = Math.min(least ?? Infinity, frontGapMm(rectOf(f), zone, part, clear));
  }
  return least;
}

/** {@link inFront} for the rectangle `rect` of `g`: a piece's own, or one part of its outline in the strip. */
function partInFront<T extends FrontOf>(
  ctx: LintContext,
  f: FrontOf,
  clear: number,
  g: T,
  zone: BBox,
  rect: BBox,
  onCurve?: () => void,
): boolean | Near<T> {
  const { category } = g;
  const { ox, oy } = rectOverlapAmounts(zone, rect);
  if (ox <= 0 || oy <= 0) return false; // before any catalogue lookup: most pairs stand apart
  const free = !requiresWall(category);
  if (checksAppliances(f.category) ? cutPlaneLayer(category) !== "body" : !free) return false;
  if (free) {
    if (!rectsOverlap(zone, rect)) return false;
    if (clear <= frontClearanceMm(f.category)) return true;
  }
  const upright = facesUpright(f);
  if (!(upright ? ox > 1 && oy > VERTEX_EPS : oy > 1 && ox > VERTEX_EPS)) return false;
  const family = canonicalFixture(category) ?? category;
  if (free || WALL_APPLIANCES.has(family)) {
    const gap = frontGapMm(rectOf(f), zone, rect, clear);
    const lo = upright ? Math.max(zone.x, rect.x) : Math.max(zone.y, rect.y);
    const between = screened(ctx, f, gap, lo, lo + (upright ? ox : oy));
    if (between !== "curved") return between !== true;
    onCurve?.();
    // A suggested position has no report to file the reason in, so it is refused.
    return onCurve === undefined;
  }
  const body = ctx.rules.frontBodyDepthMm;
  if (body === null || !FIXED_PIECES.has(family)) return false;
  const gap = frontGapMm(rectOf(f), zone, rect, clear);
  if (gap >= body - VERTEX_EPS || misturned(ctx, f) || unturnedRun(ctx, f, g)) return false;
  const wall = wallAhead(ctx, f);
  if (wall === "curved") onCurve?.();
  if (wall === "curved" || wall < gap) return false;
  const lo = upright ? rect.x : rect.y;
  return { piece: g, lo, hi: lo + (upright ? rect.w : rect.h) };
}

/**
 * The columns that stand in the front of `f` as fixed pieces do (card RM9.377): each leaves less than a
 * body's depth, at a sink, basin or WC. One that walls cover over its whole width, or that is built into
 * them, takes nothing the walls had left. One that reaches no further than those before it, and is
 * no nearer at the middle, changes nothing and is passed over. None are read when the allowance is short.
 */
function columnsInFront(ctx: PlacementContext, f: FrontOf, clear: number, onCurve?: () => void): Near<RColumn>[] {
  const body = ctx.rules.frontBodyDepthMm;
  const near: Near<RColumn>[] = [];
  if (body === null || ctx.columns.length === 0 || !checksAppliances(f.category)) return near;
  if (!takeFront(ctx, readSteps(ctx.columns.length))) return near;
  const [front] = clearStrips(rectOf(f), f.rotate, "front", clear);
  const { u, face } = front!;
  const zone = frontClearanceRect(f, clear);
  const x = u.x !== 0;
  const sign = x ? u.x : u.y;
  const { lo: left, hi: right } = front!;
  // What the columns found so far give the front: how far they reach from each side ({@link Reach}), and the
  // nearest at its middle.
  const middle = middleOf(f);
  const reach: Reach = { hi: -Infinity, lo: Infinity };
  let nearest = Infinity;
  for (const column of ctx.columns) {
    const { at, size } = column;
    if (!at || !size) continue; // a plugin's column may have neither; hasColumnBox below reads them whole
    const from = x ? at.x : at.y;
    const to = from + (x ? size.w : size.h);
    const ahead = Math.max(0, sign > 0 ? from - face : face - to);
    if (!(ahead < body)) continue;
    const lo = x ? at.y : at.x;
    const hi = lo + (x ? size.h : size.w);
    const further = (lo < middle.from && hi > reach.hi) || (hi > middle.to && lo < reach.lo);
    if (!further && (ahead >= nearest || !atMiddle({ lo, hi }, middle.mid))) continue;
    if (!(Math.min(hi, right) - Math.max(lo, left) > 1)) continue;
    if (!(Math.min(sign > 0 ? to - face : face - from, clear) - ahead > VERTEX_EPS) || !hasColumnBox(column)) continue;
    const gap = frontGapMm(rectOf(f), zone, rectOf(column), clear);
    if (gap >= body - VERTEX_EPS) continue;
    if (wallFacts(ctx, f).misturned === undefined && !ctx.payPlacement && !takeFront(ctx, ctx.wallSegs.length)) break;
    if (misturned(ctx, f)) break;
    // A wall at the column's own face counts: the column is built into it.
    const hidden = screened(ctx, f, gap + 2 * VERTEX_EPS, Math.max(lo, front!.lo), Math.min(hi, front!.hi));
    if (hidden === "curved") onCurve?.();
    if (hidden === true || hidden === "curved" || hidden === "unread") continue;
    if (hidden === "many") {
      if (wallFacts(ctx, f).ahead === undefined && !ctx.payPlacement && !takeFront(ctx, 2 * ctx.wallSegs.length)) break;
      const wall = wallAhead(ctx, f);
      if (wall === "curved") onCurve?.();
      if (wall === "curved" || wall <= gap + VERTEX_EPS) continue;
    }
    near.push({ piece: column, lo, hi });
    if (lo < middle.from) reach.hi = Math.max(reach.hi, hi);
    if (hi > middle.to) reach.lo = Math.min(reach.lo, lo);
    if (atMiddle({ lo, hi }, middle.mid)) nearest = Math.min(nearest, gap);
  }
  return near;
}

/** Whether the front of `f` runs across the page. */
function facesUpright(f: FrontOf): boolean {
  const back = backEdgeOfDeg(f.rotate);
  return back === "top" || back === "bottom";
}

/**
 * The middle of the front of `f`, and the least a stretch must reach on each side to cover it. A
 * person on a WC, seated or squat, cannot move aside, so a stretch that ends on the pan's centreline counts. At a sink
 * or basin it must pass the middle: up to there, half the front is free to stand at.
 */
function middleOf(f: FrontOf): { mid: number; from: number; to: number } {
  const mid = facesUpright(f) ? f.at.x + f.size.w / 2 : f.at.y + f.size.h / 2;
  const touch = isWc(f.category) || isSquatWc(f.category) ? VERTEX_EPS : -VERTEX_EPS;
  return { mid, from: mid + touch, to: mid - touch };
}

/** How far the pieces near one front reach towards its middle from each side: `hi` is the furthest
 *  end of a piece that begins before the middle, `lo` the nearest start of one that ends after it. */
interface Reach {
  hi: number;
  lo: number;
}

const reachOf = (near: readonly Near<unknown>[], { from, to }: { from: number; to: number }): Reach => {
  const reach: Reach = { hi: -Infinity, lo: Infinity };
  for (const n of near) {
    if (n.lo < from) reach.hi = Math.max(reach.hi, n.hi);
    if (n.hi > to) reach.lo = Math.min(reach.lo, n.lo);
  }
  return reach;
};

/** Whether the two sides meet: stretches that touch (1 mm, as {@link rectsOverlap}) are read together,
 *  so two worktops butted at the middle block as one of their joint length does. */
const meets = ({ hi, lo }: Reach): boolean => lo <= hi + 1;

/** Whether a piece stands at the middle, to the same 1 mm: one that does is part of what covers it. */
const atMiddle = (n: { lo: number; hi: number }, mid: number): boolean => n.lo <= mid + 1 && n.hi >= mid - 1;

/** The pieces of `near` that together cover the middle of the front of `f`. */
function acrossMiddle<T>(f: FrontOf, near: readonly Near<T>[]): T[] {
  const middle = middleOf(f);
  return meets(reachOf(near, middle)) ? near.filter((n) => atMiddle(n, middle.mid)).map((n) => n.piece) : [];
}

/** What stands near one front before a piece is proposed there, worked out once per front and
 *  furniture list. Each side keeps its two furthest pieces, so the reach without any one of them is
 *  read off, not measured again: {@link placementClear} asks for every position of a moved piece. */
interface Standing {
  hi: Near<FrontOf | RColumn>[];
  lo: Near<FrontOf | RColumn>[];
}
const STANDING = new WeakMap<readonly RFurniture[], WeakMap<FrontOf, Standing>>();
function standingBefore(ctx: PlacementContext, f: RFurniture, clear: number): Standing {
  let byFront = STANDING.get(ctx.furniture);
  if (byFront === undefined) {
    byFront = new WeakMap();
    STANDING.set(ctx.furniture, byFront);
  }
  let s = byFront.get(f);
  if (s === undefined) {
    ctx.payPlacement?.(ctx.furniture.length);
    s = { hi: [], lo: [] };
    const { from, to } = middleOf(f);
    // The two furthest pieces: of an outline's several parts, the furthest one stands for the piece.
    const two = (near: Near<FrontOf | RColumn>[]) =>
      near.filter((n, i) => near.findIndex((m) => m.piece === n.piece) === i).slice(0, 2);
    const add = (n: Near<FrontOf | RColumn>, at: Standing): void => {
      if (n.lo < from) at.hi = two([...at.hi, n].sort((a, b) => b.hi - a.hi));
      if (n.hi > to) at.lo = two([...at.lo, n].sort((a, b) => a.lo - b.lo));
    };
    for (const g of ctx.furniture) {
      const how = g !== f && inFront(ctx, f, clear, g);
      if (typeof how !== "boolean") for (const n of how) add(n, s);
    }
    for (const n of columnsInFront(ctx, f, clear)) add(n, s);
    byFront.set(f, s);
  }
  return s;
}

/** Whether a piece proposed with its near parts `near` at the front of `f` covers its middle, alone or
 *  with what stands there already but for `self`, the piece being moved. */
function closesFront(
  ctx: LintContext,
  f: RFurniture,
  clear: number,
  near: readonly Near<FrontOf>[],
  self?: RFurniture,
): boolean {
  const middle = middleOf(f);
  if (!near.some((n) => atMiddle(n, middle.mid))) return false;
  const { hi, lo } = standingBefore(ctx, f, clear);
  const stays = (m: Near<FrontOf | RColumn>) => m.piece !== self;
  return meets(reachOf([...near, ...[hi.find(stays), lo.find(stays)].filter((m) => m !== undefined)], middle));
}

/** Whether `piece`, proposed where it stands, would be among the {@link frontBlockers} of `f` once
 *  `self`, the piece being moved, has left. */
export function blocksFrontAt(
  ctx: LintContext,
  f: RFurniture,
  clear: number,
  piece: FrontOf,
  self?: RFurniture,
): boolean {
  const how = inFront(ctx, f, clear, piece);
  return typeof how === "boolean" ? how : closesFront(ctx, f, clear, how, self);
}

/** The pieces among `others`, then the storey's columns, that block the front of `f`, `clear` deep,
 *  each in the order given. A column that adds nothing to those before it ({@link columnsInFront}) is not listed. */
export function frontBlockers<T extends FrontOf>(
  ctx: PlacementContext,
  f: FrontOf,
  clear: number,
  others: readonly T[],
  onCurve?: () => void,
): (T | RColumn)[] {
  const blocks = new Set<T | RColumn>();
  const near: Near<T | RColumn>[] = [];
  for (const g of others) {
    const how = inFront(ctx, f, clear, g, onCurve);
    if (how === true) blocks.add(g);
    else if (how !== false) pushAll(near, how);
  }
  const columns = columnsInFront(ctx, f, clear, onCurve);
  pushAll(near, columns);
  for (const g of acrossMiddle(f, near)) blocks.add(g);
  return [...others.filter((g) => blocks.has(g)), ...columns.map((n) => n.piece).filter((c) => blocks.has(c))];
}

/** Whether the front of `f` is open once `g`, one of the `pieces` {@link frontBlockers} found, is moved
 *  out of it: neither the others nor a column close it alone. False too when the allowance is short. */
export function opensWithout<T extends FrontOf>(
  ctx: PlacementContext,
  f: FrontOf,
  clear: number,
  pieces: readonly T[],
  g: T,
): boolean {
  if (!takeFront(ctx, pieces.length)) return false;
  const rest = pieces.filter((o) => o !== g);
  return frontBlockers(ctx, f, clear, rest).length === 0 && !ctx.frontAllowance?.refused.size;
}

/** The floor of a storey no piece stands on, kept by its segments: its holes ({@link floorGapsOf}) and the stairs'
 *  zones. `null` when the stairs could not be read: no place is then known to be clear of them. */
const NO_FLOOR = new WeakMap<readonly WallSegment[], { gaps: readonly BBox[]; zones: readonly StairZone[] } | null>();

/** The floor `W_FURNITURE_ON_VOID` and `W_FURNITURE_ON_STAIR` keep clear of a piece of `category`, or `null` when
 *  the stairs were too many to read, or `take` refuses the steps of one comparison with each (RM9.491, RM9.503). */
export function noFloorFor(
  ctx: LintContext,
  category: string,
  take: (rects: number) => boolean,
): readonly BBox[] | null {
  let kept = NO_FLOOR.get(ctx.wallSegs);
  if (kept === undefined) {
    chargeSteps(ctx.ir.elements.length + ctx.voids.reduce((n, v) => n + (v.parts?.length ?? 1), 0));
    // The stair rules file what they could not read; a hint adds nothing to that.
    const zones = ctx.verticals.some((v) => v.kind === "stair") ? onStairZones({ ...ctx, skip: () => {} })?.zones : [];
    kept = zones ? { gaps: floorGapsOf(ctx.ir.elements).map((g) => g.rect), zones } : null;
    NO_FLOOR.set(ctx.wallSegs, kept);
  }
  if (kept === null) return null;
  const rects = kept.gaps.length + kept.zones.length;
  if (rects > 0 && !take(rects)) return null;
  return [...kept.gaps, ...kept.zones.filter((z) => zoneReads(z, category)).map((z) => z.rect)];
}

/** Does one of two pieces lie flat under the other, as a rug does? That is no collision, and nothing in the way. */
export const liesUnder = (a: string, b: string): boolean => isUnderlay(a) !== isUnderlay(b);

/**
 * Is a piece of `category` with footprint `fr` and quarter-turn `rotate` clear of everything
 * the placement lint rules measure — the terms `W_FURNITURE_WALL_COLLISION`,
 * `W_FURNITURE_OVERLAP`, `W_SWING_OBSTRUCTED`, `W_DOORWAY_BLOCKED`, `W_FURN_CLEARANCE` (both
 * ways), `W_WC_SIDE_CLEARANCE` (both ways), `W_FURNITURE_OVER_WINDOW`, `W_BED_HEAD_AT_WINDOW`, `W_HOB_UNDER_WINDOW` and
 * `W_HOB_FRIDGE_GAP` (both ways) test, `W_FURNITURE_OVERLAP`'s columns included? The floor `W_FURNITURE_ON_VOID` and
 * `W_FURNITURE_ON_STAIR` keep clear is read too ({@link noFloorFor}), which also stands in for the landing a door
 * on a stair keeps no floor clear on (RM9.491). A rug is stood on, so it is in no piece's way (RM9.503). `self` is
 * the piece being moved, left out of its own overlap test. Room containment and wall backing are the caller's, because
 * only the caller knows which room and which edge it means. Shared by this module's paste and the wall-collision
 * `offset` hint, so neither quotes a position that trades its warning for another. False once the
 * columns, the floor's holes and the walls in front could not all be read ({@link takeFront}).
 */
export function placementClear(
  ctx: PlacementContext,
  fr: BBox,
  category: string,
  rotate: number,
  self?: RFurniture,
): boolean {
  const pay = ctx.payPlacement;
  if (!pay && placementsSpent(ctx)) {
    ctx.skip("hint-budget");
    return false;
  }
  for (const s of ctx.wallSegs) {
    if (wallIntrusionDepth(fr, s, ctx.wallOpenings, pay) > WALL_COLLISION_SLACK_MM) return false;
  }
  pay?.(ctx.furniture.length);
  const others = ctx.furniture.filter((f) => f !== self && !liesUnder(category, f.category));
  const mirror = self?._mirror && { _mirror: self._mirror };
  const piece = { at: { x: fr.x, y: fr.y }, size: { w: fr.w, h: fr.h }, rotate, category, ...mirror };
  if (
    others.some((f) => {
      if (!rectsOverlap(fr, rectOf(f)) || setTogether(f, piece)) return false;
      const poly = footprintOutline(f);
      if (!poly) return true;
      if (!takeFront(ctx, readSteps(poly.length))) return true;
      return polygonArea(clipToRect(poly, fr)) > VERTEX_EPS;
    })
  )
    return false;
  const { parts } = floorColumns(ctx);
  if (parts.length > 0 && !takeFront(ctx, readSteps(parts.length))) return false;
  if (parts.some((p) => intoColumn(fr, p))) return false;
  const noFloor = noFloorFor(ctx, category, (rects) => takeFront(ctx, readSteps(rects)));
  if (noFloor === null || noFloor.some((z) => rectsOverlap(z, fr))) return false;
  let unsure = false;
  /** Is `fr` in the approach of `d`? One that is not measured is no proof of clear floor, and refuses it last. */
  const inApproach = (d: RDoor | ROpening): boolean => {
    const at = approachAt(d, fr, ctx.rules.doorwayLandingMm);
    unsure ||= at === "unmeasured";
    return at === "blocked" || (unsure && !ctx.unsure);
  };
  for (const d of ctx.doors) {
    pay?.(1);
    if (d.on) {
      pay?.(ctx.verticals.length);
      if (aboveAt(d, fr, ctx.verticals)) continue;
    }
    if (!ctx.swingsMet?.has(d) && doorLeaves(d).some((s) => sectorIntersectsRect(s, fr, ctx.rules.swingClearanceMm)))
      return false;
    if (inApproach(d)) return false;
  }
  // A cased opening's approach (PS2.11e). `W_DOORWAY_BLOCKED` reads a door-wide one as a door's
  // and a wider one only once no doorway's width of it stays clear (`openingBlock`); a quoted
  // position keeps out of every opening's approach, wide or not, so a hint never parks a piece in
  // an open-plan join it narrows (the walk through it is `W_PATH_TOO_NARROW`'s, judged later).
  for (const o of ctx.openings) {
    pay?.(1);
    if (inApproach(o)) return false;
  }
  // Check the proposed piece's front, then every existing front it could block.
  const clearance = frontNeedMm(ctx.rules, category);
  const tops = worktopsOf(others);
  if (clearance > 0) {
    pay?.(others.length + tops.length);
    const set = setIn(piece, tops);
    const ahead = set ? others.filter((f) => f !== set.top) : others;
    if (frontBlockers(ctx, set?.face ?? piece, clearance, ahead).length > 0) return false;
  }
  pay?.(others.length);
  for (const f of others) {
    if (f.poly && !f._back) continue;
    const c = frontNeedMm(ctx.rules, f.category);
    if (c <= 0) continue;
    if (tops.length > 0) pay?.(tops.length);
    const face = setIn(f, tops)?.face;
    const faces = face ? [face] : facesOf(f);
    if (faces.length > 1) pay?.(faces.length - 1);
    if (faces.some((g) => blocksFrontAt(ctx, g, c, piece, self))) return false;
  }
  if (!pay && placementsSpent(ctx)) return false; // refused just now, and filed there
  // The headboard of a proposed bed must clear the low windows too, including on
  // a position tried without a caller's step meter.
  const high = ctx.rules.bedHeadSillMm;
  const head = bedHead(category, fr, rotate);
  if (head && high !== null) {
    if (!takeFront(ctx, ctx.windows.length)) return false;
    const floor = ctx.windows.length > 0 ? floorUnder(piece as RFurniture, ctx, pay) : 0;
    if (ctx.windows.some((w) => windowBehindHead(head, w, high, floor) > 0)) return false;
  }
  // The clearance family (PS2.11a/b/e, PS2.46): a WC's sides, a piece beside a WC, a tall unit or a
  // hob over a window, a hob with a tall unit beside it.
  const clear = clearancesClear(ctx, fr, category, rotate, self, pay);
  if (clear && unsure && ctx.unsure) ctx.unsure.met = true;
  return clear && !unsure;
}

/** Why no statement could be quoted, for the hint to say so truthfully. */
/**
 * Why no statement could be quoted, for the hint to say so truthfully: no straight walled
 * edge to back onto; no clear run on any; the grid snaps the footprint to nothing; or a run
 * that IS clear at exact coordinates, which the grid only lets `at` reach off the wall face.
 */
export type PasteFailure =
  | "no-wall"
  | "no-room"
  | "grid"
  | "grid-offset"
  /** A WC in a room labelled accessible: no clear position tried is near enough to a side wall. */
  | "side-wall"
  /** The one position clear of all else stands near a doorway in a curved wall whose approach is not measured. */
  | "approach-unmeasured"
  | "squeeze"
  | "raises"
  | "unverified"
  /** No single stove anchor fit and the separate allowance ran out before checking the run. */
  | "stove-unverified"
  /** The set leaves its hob without the worktop either side (`W_HOB_NO_LANDING`, CV11) and no run here holds the landed set. */
  | "no-landing"
  /** As `no-landing`, but a run holds the landed set and the set was refused: it raises another code,
   *  or it would quote a different word for an item (`withClearances`). */
  | "landing-refused"
  /** As `no-landing`, but the landed set's check found the clearance allowance spent (`withClearances`). */
  | "landing-unverified";

/** Did the search find no place, known or not to be one? */
export const noPlace = (failure: PasteFailure): boolean => failure === "no-room" || failure === "approach-unmeasured";

/**
 * The statement that places one `category` fixture clear in `room`, or why there is none.
 * `along`/`depth` are the catalogued footprint, and the statement quotes them as they are; the
 * geometry is checked at the size the resolver will actually draw (snapped to the plan grid),
 * and a grid so coarse that it snaps the footprint away quotes nothing. With `zone`, the piece also
 * keeps every WC's access zone in the room clear, both ways (card CV-F1, `wcZoneClear`). `own` counts
 * its slid positions out of the clearance sets' allowance ({@link MAX_CLEARANCE_SLIDES}). With `slide`
 * false a room with an outline of its own slides nothing, and says `slidable` where it could have.
 */
export function pasteFixture(
  ctx: LintContext,
  room: RRoom,
  category: string,
  along: number,
  depth: number,
  zone = false,
  own = false,
  slide = true,
): { stmt: string; rect: BBox; rotate: number } | { failure: PasteFailure; slidable?: true } {
  const g = ctx.ir.grid;
  const snap = (v: number) => snapToGrid(v, g);
  const A = snap(along);
  const D = snap(depth);
  if (A <= 0 || D <= 0) return { failure: "grid" };
  const sizeOn = (edge: RectEdge) => (edge === "top" || edge === "bottom" ? { w: A, h: D } : { w: D, h: A });
  const printed = (edge: RectEdge) =>
    edge === "top" || edge === "bottom" ? `${fmt2(along)}x${fmt2(depth)}` : `${fmt2(depth)}x${fmt2(along)}`;
  // A reception desk stands with its staff side at the wall: the half turn from any other piece's, which
  // neither an anchor nor `against` derives, so its statement always writes the `rotate`.
  const served = servedAtBack(category);
  const turnOn = (edge: RectEdge) => rotateForBackEdge(served ? oppositeSide(edge) : edge);
  const face = (rect: BBox, edge: RectEdge) =>
    innerFaceOfRoomEdge(rect, edge, ctx.ir.walls, FIXTURE_WALL_TOL_MM, ctx.wallSegs);
  const quote = (fr: BBox, edge: RectEdge) => {
    const rotate = turnOn(edge);
    const stmt = `furniture ${category} at (${fmt2(fr.x)},${fmt2(fr.y)}) size ${printed(edge)}${rotate === 0 ? "" : ` rotate ${rotate}`} in ${room.id}`;
    return { stmt, rect: fr, rotate };
  };
  const box = ctx.roomRects.get(room.id);
  // On the room's floor, its back on a wall (what `W_FIXTURE_FLOATING`/`_BACK_TO_ROOM` read),
  // and clear of everything else.
  const unsure = { met: false };
  const asked: PlacementContext = { ...ctx, unsure };
  const fits = (fr: BBox, edge: RectEdge, by = asked) =>
    box !== undefined &&
    rectInRoomBox(fr, box) &&
    backingWallForRoomEdge(fr, edge, ctx.ir.walls, ctx.rules.fixtureWallTolMm, ctx.wallSegs) !== null &&
    placementClear(by, fr, category, turnOn(edge)) &&
    (by.rules.wcAccessibleSideWallMaxMm === null || besideWall(fr, edge)) &&
    (!zone || zoneClearIn(ctx, room, fr, category, turnOn(edge)));
  // A WC in a room labelled accessible also keeps the side wall `W_ACCESSIBLE_WC_SIDE_WALL` asks for (RM9.952).
  const reach = isWc(category) && labelSaysAccessible(room.label) ? ctx.rules.wcAccessibleSideWallMaxMm : null;
  const none = (): PasteFailure => (unsure.met ? "approach-unmeasured" : reach === null ? "no-room" : "side-wall");
  const besideWall = (fr: BBox, edge: RectEdge): boolean => {
    if (reach === null) return true;
    // The walls and columns are read once for each side, off the same allowance as a front.
    if (!takeFront(ctx, readSteps(WALL_SIDE_READS * (ctx.wallSegs.length + ctx.columns.length)))) return false;
    const pan = { category, at: fr, size: fr, rotate: turnOn(edge) } as unknown as RFurniture;
    const side = nearerSideWall(ctx, wcWorld([], ctx), pan, reach);
    return typeof side === "string" || (side.far !== null && side.half + side.far.measured <= reach + VERTEX_EPS);
  };
  let walled = false;
  let offGrid = false;
  // The anchored positions only a fixed piece refuses ({@link frontBlockers}, RM9.438).
  const loose: LintContext = { ...ctx, rules: { ...ctx.rules, frontBodyDepthMm: null } };
  // In such a room a corner is too near the side wall and the middle too far: slid from the corner it can fit.
  const corner: LintContext = {
    ...loose,
    rules: { ...loose.rules, wcSideClearanceMm: null, wcAccessibleSideWallMaxMm: null },
  };
  const refused: { edge: RectEdge; fr: BBox; strip?: BBox }[] = [];
  // Slid positions, nearest first, each side in turn.
  const slides = Array.from({ length: SLIDE_STEPS }, (_, k) => [-(k + 1) * SLIDE_MM, (k + 1) * SLIDE_MM]).flat();

  if (!outlined(room)) {
    const rect = { x: room.at.x, y: room.at.y, w: room.size.w, h: room.size.h };
    for (const edge of ["top", "bottom", "left", "right"] as const) {
      if (face(rect, edge) === null) continue;
      walled = true;
      const { w, h } = sizeOn(edge);
      for (const a of EDGE_ANCHORS[edge]) {
        // The quoted footprint's aspect must make this edge the one anchored, walled edge it
        // can back onto. The resolver derives the rotation the same way, but reads the
        // CATALOGUE footprint, not the size quoted (`placeInRoom`): a 400 × 600 worktop is a
        // square `counter` to it, so in a corner with both walls standing it derives no
        // rotation and the piece stands with its back to the room (`W_FIXTURE_BACK_TO_ROOM`).
        // Where the two readings differ, the statement quotes the rotation explicitly.
        const backedBy = (shape: readonly RectEdge[]) =>
          ANCHOR_BACK_EDGES[a].filter((e) => shape.includes(e) && face(rect, e) !== null);
        const backed = backedBy(backCandidateEdges({ w, h }, { along, depth }));
        if (backed.length !== 1 || backed[0] !== edge) continue;
        const derived = backedBy(backCandidateEdges({ w, h }, defaultFootprint(category)));
        // A piece the resolver derives no turn for stands at rotate 0 (back on the top edge), so
        // that turn goes unsaid; any other is written out.
        const turn =
          !served && ((derived.length === 1 && derived[0] === edge) || (derived.length !== 1 && turnOn(edge) === 0))
            ? ""
            : ` rotate ${turnOn(edge)}`;
        const f = (e: RectEdge) => (ANCHOR_BACK_EDGES[a].includes(e) ? face(rect, e) : null);
        const x =
          a === "top-left" || a === "left" || a === "bottom-left"
            ? (f("left") ?? rect.x)
            : a === "top-right" || a === "right" || a === "bottom-right"
              ? (f("right") ?? rect.x + rect.w) - w
              : rect.x + rect.w / 2 - w / 2;
        const y =
          a === "top-left" || a === "top" || a === "top-right"
            ? (f("top") ?? rect.y)
            : a === "bottom-left" || a === "bottom" || a === "bottom-right"
              ? (f("bottom") ?? rect.y + rect.h) - h
              : rect.y + rect.h / 2 - h / 2;
        if (fits({ x, y, w, h }, edge))
          return {
            stmt: `furniture ${category} in ${room.id} anchor ${a} flush size ${printed(edge)}${turn}`,
            rect: { x, y, w, h },
            rotate: turnOn(edge),
          };
        if (fits({ x, y, w, h }, edge, reach !== null && a !== edge ? corner : loose))
          refused.push({ edge, fr: { x, y, w, h } });
      }
    }
    // Such a position is slid along its edge, nearest first, to stand clear of that front.
    for (const { edge, fr } of refused) {
      const across = edge === "top" || edge === "bottom";
      const line = edgeLine(ctx, rect, edge);
      for (const by of slides) {
        const at = across ? { ...fr, x: fr.x + by } : { ...fr, y: fr.y + by };
        if (box === undefined || !rectInRoomBox(at, box)) continue;
        const start = across ? at.x : at.y;
        const span = across ? at.w : at.h;
        const back = lineBack(line, edge, start, start + span);
        const stands = across ? (edge === "top" ? at.y : at.y + at.h) : edge === "left" ? at.x : at.x + at.w;
        if (back === null || Math.abs(back - stands) > VERTEX_EPS) continue;
        if (!takeSlide(ctx, room, own)) return { failure: "unverified" };
        if (!fits(at, edge)) continue;
        if (served) {
          if (snap(at.x) !== at.x || snap(at.y) !== at.y) continue; // `against` takes no turn, and `at` snaps
          return quote(at, edge);
        }
        const offset = start + span / 2 - (across ? rect.x : rect.y);
        return {
          stmt: `furniture ${category} against ${room.id}.${edge} offset ${fmt2(offset)} size ${fmt2(along)}x${fmt2(depth)} in ${room.id}`,
          rect: at,
          rotate: turnOn(edge),
        };
      }
    }
    return { failure: !walled ? "no-wall" : placementsSpent(ctx) ? "unverified" : none() };
  }

  // A ring of the room's own: its `poly` (a polygon's vertices, a circle's or an arc-edged room's
  // ring), or the `at`/`size` rectangle of a room the layout could not place (a placed rectangle
  // with no `poly`, relational or not, took the anchored form above).
  const ring = roomRing(room);
  // `at` is snapped by the resolver; try the face rounded to the nearest module and then
  // rounded into the room, and let the checks pick.
  const onGrid = (v: number, mode: "near" | "up" | "down") =>
    mode === "near" ? snap(v) : g > 0 ? (mode === "up" ? Math.ceil(v / g) : Math.floor(v / g)) * g : v;
  for (let i = 0; i < ring.length; i++) {
    const p = ring[i]!;
    const q = ring[(i + 1) % ring.length]!;
    const horizontal = p.y === q.y && p.x !== q.x;
    if (!horizontal && !(p.x === q.x && p.y !== q.y)) continue;
    const lo = horizontal ? Math.min(p.x, q.x) : Math.min(p.y, q.y);
    const hi = horizontal ? Math.max(p.x, q.x) : Math.max(p.y, q.y);
    const line = horizontal ? p.y : p.x;
    const mid = (lo + hi) / 2;
    // Which side the floor is on, probed 1 mm off the edge's middle.
    const inward = horizontal
      ? pointInPolygon(mid, line + 1, ring)
        ? 1
        : -1
      : pointInPolygon(line + 1, mid, ring)
        ? 1
        : -1;
    const edge: RectEdge = horizontal ? (inward > 0 ? "top" : "bottom") : inward > 0 ? "left" : "right";
    // A one-millimetre strip with this edge as its `edge` side: the face behind the ring edge.
    const strip = horizontal
      ? { x: lo, y: inward > 0 ? line : line - 1, w: hi - lo, h: 1 }
      : { x: inward > 0 ? line : line - 1, y: lo, w: 1, h: hi - lo };
    const fc = face(strip, edge);
    if (fc === null) continue;
    walled = true;
    const { w, h } = sizeOn(edge);
    const span = horizontal ? w : h;
    if (hi - lo < span) continue;
    const back = inward > 0 ? fc : fc - (horizontal ? h : w);
    // An accessible WC is tried beside the walls at the two ends too, as far from them as it may stand.
    const sides = reach === null ? [] : [lo + reach, hi - reach];
    for (const c of [mid, lo + (hi - lo) / 4, hi - (hi - lo) / 4, ...sides]) {
      const start = onGrid(c - span / 2, "near");
      for (const mode of ["near", inward > 0 ? "up" : "down"] as const) {
        const b = onGrid(back, mode);
        const fr = horizontal ? { x: start, y: b, w, h } : { x: b, y: start, w, h };
        if (fits(fr, edge)) return quote(fr, edge);
        if (fits(fr, edge, reach === null ? loose : corner)) refused.push({ edge, fr, strip });
      }
      // The same run at exact coordinates: if it fits there, the grid is what refused it.
      const exact = horizontal ? { x: c - span / 2, y: back, w, h } : { x: back, y: c - span / 2, w, h };
      if (g > 0 && fits(exact, edge)) offGrid = true;
    }
  }
  // As in a rectangular room, a position only a fixed piece refuses is slid along its edge (RM9.470), but
  // only once no other word for the piece stands without it: a plan keeps the place it was offered.
  if (!slide && refused.length > 0 && !placementsSpent(ctx))
    return { failure: offGrid ? "grid-offset" : none(), slidable: true };
  // Each position once: a face on the grid refuses one twice, a grid coarser than the step rounds two to
  // one, and the runs of neighbouring anchors overlap.
  const key = (at: BBox, edge: RectEdge) => `${edge} ${at.x} ${at.y}`;
  const tried = new Set(refused.map((r) => key(r.fr, r.edge)));
  for (const { edge, fr, strip } of refused) {
    const across = edge === "top" || edge === "bottom";
    const [lo, hi] = across ? [strip!.x, strip!.x + strip!.w] : [strip!.y, strip!.y + strip!.h];
    const line = edgeLine(ctx, strip!, edge);
    for (const by of slides) {
      const start = onGrid((across ? fr.x : fr.y) + by, "near");
      const end = start + (across ? fr.w : fr.h);
      const at = across ? { ...fr, x: start } : { ...fr, y: start };
      if (tried.has(key(at, edge))) continue;
      tried.add(key(at, edge));
      // The whole of it on this edge, and along wall from end to end.
      if (start < lo || end > hi || lineBack(line, edge, start, end) === null) continue;
      if (box === undefined || !rectInRoomBox(at, box)) continue;
      if (!takeSlide(ctx, room, own)) return { failure: "unverified" };
      if (fits(at, edge)) return quote(at, edge);
    }
  }
  if (walled && placementsSpent(ctx)) return { failure: "unverified" };
  return { failure: offGrid ? "grid-offset" : walled ? none() : "no-wall" };
}

/** Does a piece of `category` at `fr` keep the access zone of every WC in `room` clear, both ways? */
function zoneClearIn(ctx: LintContext, room: RRoom, fr: BBox, category: string, rotate: number): boolean {
  const piece = { category, at: { x: fr.x, y: fr.y }, size: { w: fr.w, h: fr.h }, rotate, room: room.id } as RFurniture;
  const mine = ctx.furniture.filter((f) => roomOf(f, ctx)?.id === room.id);
  return wcZoneClear(piece, mine, wcWorld([], ctx));
}

/** Is `room` one {@link pasteLandingRun} quotes in: a placed rectangle, whose edges
 *  `against <room>.<edge>` reads (a relational room is placed before any piece reads it)? */
export const runRoom = (room: RRoom): boolean => !room.poly && !room.circle && room._unplaced !== true;

/** One footprint a run piece is pasted at: its word and its catalogued `along` × `depth`. */
export interface RunPiece {
  word: string;
  along: number;
  depth: number;
}

/**
 * Statements that stand a cooking surface between two landing worktops on one walled edge of a
 * rectangular room (card CV-F1; NKBA Kitchen Planning Guidelines, guideline 17: a landing either
 * side of the hob, 305 mm one side and 381 mm the other): `landing | hob | landing`, each abutting
 * the next with no gap, every piece CHECKED as {@link pasteFixture} checks one (on the room's floor,
 * backed by a wall, {@link placementClear} with the pieces before it standing). Each is quoted
 * `against <room>.<edge> offset <mm>`, whose position the resolver takes as written (the offset is
 * not snapped; the size is, so the run is laid out at the snapped sizes and quotes the catalogued
 * ones, as {@link pasteFixture} does). The form is quoted only where the resolver accepts it: the
 * walls on the edge line over each piece's span stand on the line, all of one thickness, none
 * `open between` or coming out, and cover the span ({@link againstEdgeBack}).
 *
 * Tried edge by edge (top, bottom, left, right: the walled ones), each `landings` footprint in turn
 * (the same at both ends), the run against the edge's first corner, then its last, then centred.
 * `null` for a room that is not a placed rectangle ({@link runRoom}: `against <room>.<edge>` reads
 * the room's own edges), or when no position clears. Bounded by four edges × the footprints × three
 * positions × three pieces, each one placement check.
 */
export function pasteLandingRun(
  ctx: LintContext,
  room: RRoom,
  hob: RunPiece,
  landings: readonly RunPiece[],
): { stmts: string[]; rects: (BBox & { rotate: number })[]; pieces: RFurniture[] } | null {
  if (!runRoom(room)) return null;
  const g = ctx.ir.grid;
  const snap = (v: number) => snapToGrid(v, g);
  const rect = { x: room.at.x, y: room.at.y, w: room.size.w, h: room.size.h };
  const box = ctx.roomRects.get(room.id);
  if (box === undefined) return null;
  const face = (edge: RectEdge) => innerFaceOfRoomEdge(rect, edge, ctx.ir.walls, FIXTURE_WALL_TOL_MM, ctx.wallSegs);
  const H = { ...hob, A: snap(hob.along), D: snap(hob.depth) };
  if (H.A <= 0 || H.D <= 0) return null;
  for (const edge of ["top", "bottom", "left", "right"] as const) {
    if (face(edge) === null) continue;
    const horizontal = edge === "top" || edge === "bottom";
    const lo = horizontal ? rect.x : rect.y;
    const loFace = face(horizontal ? "left" : "top") ?? lo;
    const hiFace = face(horizontal ? "right" : "bottom") ?? lo + (horizontal ? rect.w : rect.h);
    const rotate = rotateForBackEdge(edge);
    for (const land of landings) {
      const L = { ...land, A: snap(land.along), D: snap(land.depth) };
      if (L.A <= 0 || L.D <= 0) continue;
      const len = 2 * L.A + H.A;
      for (const start of [loFace, hiFace - len, (loFace + hiFace) / 2 - len / 2]) {
        let here = ctx;
        const stmts: string[] = [];
        const rects: (BBox & { rotate: number })[] = [];
        const pieces: RFurniture[] = [];
        let s = start;
        for (const p of [L, H, L]) {
          const back = againstEdgeBack(ctx, rect, edge, s, s + p.A);
          if (back === null) break;
          const near = edge === "top" || edge === "left" ? back : back - p.D;
          const fr = horizontal ? { x: s, y: near, w: p.A, h: p.D } : { x: near, y: s, w: p.D, h: p.A };
          if (
            !rectInRoomBox(fr, box) ||
            backingWallForRoomEdge(fr, edge, ctx.ir.walls, ctx.rules.fixtureWallTolMm, ctx.wallSegs) === null ||
            !placementClear(here, fr, p.word, rotate)
          )
            break;
          stmts.push(
            `furniture ${p.word} against ${room.id}.${edge} offset ${fmt2(s + p.A / 2 - lo)} size ${fmt2(p.along)}x${fmt2(p.depth)}`,
          );
          rects.push({ ...fr, rotate });
          const piece = {
            kind: "furniture",
            id: `hint-run-${pieces.length + 1}`,
            category: p.word,
            at: { x: fr.x, y: fr.y },
            size: { w: fr.w, h: fr.h },
            rotate,
            room: room.id,
          } as RFurniture;
          pieces.push(piece);
          here = { ...here, furniture: [...here.furniture, piece] };
          s += p.A;
        }
        if (pieces.length === 3) return { stmts, rects, pieces };
      }
    }
  }
  return null;
}

/** One side of a hob a landing counter is pasted on: its strip (`hobLandings`), the run it lands
 *  on now, and the figure it needs. */
export interface LandingNeed {
  strip: Strip;
  landing: number;
  /** Where the next counter past the run begins (`hobLandings`), or `null`. */
  next: number | null;
  need: number;
}

/**
 * Statements that give hob `hob` the landing each of `needs` asks (`W_HOB_NO_LANDING`'s hint,
 * product roadmap RM9.6, coverage class CV11): per side short of its figure, one `counter` against
 * the wall the hob backs onto, abutting the end of the run that side lands on now (the hob's face
 * when it lands on none), as deep as the hob and as long as the shortfall rounded up to the plan
 * grid, or, where another counter begins inside the figure, as long as the gap to it. Each is
 * quoted `against <room>.<edge> offset <mm>` (the edge the hob's back faces), stands where the
 * resolver puts it (its back on that wall's face), and is checked as {@link pasteLandingRun} checks
 * a piece (on the room's floor, backed by a wall, {@link placementClear} with the pieces before it
 * standing: `clear` asks it, of the pieces near each counter). Whether the hob then lands is the caller's to measure. `null` when the room is not a
 * placed rectangle with an authored id, or a piece has no wall the form reads or does not clear.
 * At most `needs` (two) placement checks, and for each one walk of the storey's walls for the wall behind it. All of
 * it is charged to the step meter before it is done (card RM9.581).
 */
export function pasteLandingCounters(
  ctx: LintContext,
  room: RRoom,
  hob: RFurniture,
  needs: readonly LandingNeed[],
  clear: (fr: BBox, piece: RFurniture, beside: readonly RFurniture[]) => boolean,
): { stmts: string[]; pieces: RFurniture[] } | null {
  if (!runRoom(room) || room._idAuthored !== true || room._instance !== undefined) return null;
  const box = ctx.roomRects.get(room.id);
  if (box === undefined) return null;
  const g = ctx.ir.grid;
  const rect = { x: room.at.x, y: room.at.y, w: room.size.w, h: room.size.h };
  const edge = backEdgeOfDeg(hob.rotate);
  const horizontal = edge === "top" || edge === "bottom";
  const lo = horizontal ? rect.x : rect.y;
  const depth = horizontal ? hob.size.h : hob.size.w;
  const rotate = rotateForBackEdge(edge);
  const stmts: string[] = [];
  const pieces: RFurniture[] = [];
  for (const { strip, landing, next, need } of needs) {
    const short = need - landing;
    if (short <= 0) continue;
    // A counter past a gap the figure reaches: fill the gap, so the run goes on through it; a gap
    // the grid would snap away from it is not filled.
    const gap = next !== null && next < need ? next - landing : null;
    if (gap !== null && g > 0 && Math.abs(gap / g - Math.round(gap / g)) > 1e-9) return null;
    const len = gap ?? (g > 0 ? Math.ceil(short / g) * g : short);
    const sign = strip.u.x !== 0 ? strip.u.x : strip.u.y;
    const start = strip.face + sign * landing;
    const s0 = Math.min(start, start + sign * len);
    const s1 = Math.max(start, start + sign * len);
    // The walls on the edge's line are gathered and sorted, then every segment is read for the backing one.
    const segs = ctx.wallSegs.length;
    chargeSteps(1 + Math.ceil((segs * (2 + Math.ceil(Math.log2(segs + 1)))) / RING_READS_PER_STEP));
    const back = againstEdgeBack(ctx, rect, edge, s0, s1);
    if (back === null) return null;
    const n0 = edge === "top" || edge === "left" ? back : back - depth;
    const fr = horizontal ? { x: s0, y: n0, w: len, h: depth } : { x: n0, y: s0, w: depth, h: len };
    const piece = {
      kind: "furniture",
      id: `hint-landing-${pieces.length + 1}`,
      category: "counter",
      at: { x: fr.x, y: fr.y },
      size: { w: fr.w, h: fr.h },
      rotate,
      room: room.id,
    } as RFurniture;
    if (
      !rectInRoomBox(fr, box) ||
      backingWallForRoomEdge(fr, edge, ctx.ir.walls, ctx.rules.fixtureWallTolMm, ctx.wallSegs) === null ||
      !clear(fr, piece, pieces)
    )
      return null;
    stmts.push(
      `furniture counter against ${room.id}.${edge} offset ${fmt2((s0 + s1) / 2 - lo)} size ${fmt2(len)}x${fmt2(depth)}`,
    );
    pieces.push(piece);
  }
  return stmts.length > 0 ? { stmts, pieces } : null;
}

/**
 * The face a piece `against <room>.<edge>` backs onto over its span `s0..s1` along the edge, as the
 * resolver reads it (`placeAgainstEdge`, `src/elements/furniture.ts`), or `null` where the resolver
 * would refuse the statement or find no wall: every straight wall segment parallel to the edge within
 * {@link FIXTURE_WALL_TOL_MM} of its line and overlapping the span stands exactly on the line, none is
 * `status demolish` or a run declared `open between`, all are of one thickness, and together they
 * cover the span. The face is the line moved half that thickness into the room.
 */
function againstEdgeBack(ctx: LintContext, rect: BBox, edge: RectEdge, s0: number, s1: number): number | null {
  return lineBack(edgeLine(ctx, rect, edge), edge, s0, s1);
}

/** The straight walls standing on or beside one edge's line, `c`: each one's stretch, and its
 *  thickness, or `null` where `against` does not accept it. */
interface EdgeLine {
  c: number;
  walls: { a: number; b: number; t: number | null }[];
}

/** One walk of the storey's walls, for every span {@link lineBack} then reads along the edge. */
function edgeLine(ctx: LintContext, rect: BBox, edge: RectEdge): EdgeLine {
  const horizontal = edge === "top" || edge === "bottom";
  const c = edge === "top" ? rect.y : edge === "bottom" ? rect.y + rect.h : edge === "left" ? rect.x : rect.x + rect.w;
  const walls: EdgeLine["walls"] = [];
  for (const w of ctx.ir.walls)
    for (const seg of segmentsOfWall(w)) {
      if (seg.arc) continue;
      if (horizontal ? seg.a.y !== seg.b.y : seg.a.x !== seg.b.x) continue;
      const line = horizontal ? seg.a.y : seg.a.x;
      if (Math.abs(line - c) > FIXTURE_WALL_TOL_MM) continue;
      const a = horizontal ? Math.min(seg.a.x, seg.b.x) : Math.min(seg.a.y, seg.b.y);
      const b = horizontal ? Math.max(seg.a.x, seg.b.x) : Math.max(seg.a.y, seg.b.y);
      const refused = line !== c || w.status === "demolish" || w._derived?.open !== undefined;
      walls.push({ a, b, t: refused ? null : seg.thickness });
    }
  return { c, walls };
}

function lineBack({ c, walls }: EdgeLine, edge: RectEdge, s0: number, s1: number): number | null {
  const runs: Array<[number, number]> = [];
  let t: number | null = null;
  for (const w of walls) {
    if (Math.min(w.b, s1) - Math.max(w.a, s0) <= 0) continue;
    if (w.t === null || (t !== null && w.t !== t)) return null;
    t = w.t;
    runs.push([w.a, w.b]);
  }
  if (t === null) return null;
  runs.sort((p, q) => p[0] - q[0]);
  let reach = s0;
  for (const [a, b] of runs) {
    if (a > reach) break;
    reach = Math.max(reach, b);
  }
  if (reach < s1) return null;
  return edge === "top" || edge === "left" ? c + t / 2 : c - t / 2;
}
