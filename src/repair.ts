/**
 * `repair(source)` — an explicit, opt-in source-to-source corrector.
 *
 * Per [ADR 0006](../docs/adr/0006-solver-as-explicit-transform.md), ArchLang's
 * `compile()` never auto-fixes a plan: it renders exactly what is written and `lint`
 * flags problems. Corrective arranging lives **here**, behind an explicit command, and
 * its output is *new `.arch` source plus a change log* the author reviews — never an
 * invisible render-time edit.
 *
 * It fixes the furniture-placement faults a geometry-blind generator produces, each by
 * a closed-form move (no optimizer: the only choice is between the few straight ways off a fault), applied in
 * priority order:
 *   1. a piece drawn **through a wall** → pushed flush against the nearest face;
 *   2. a fixture outside its declared `in <room>` → moved back inside that room;
 *   3. two **overlapping** pieces → the later one separated off the earlier, and not into the floor either is used
 *      from, a way out, a wall or the next room where another way off is clear of all of them;
 *   4. a piece in a **door's clear landing** → pushed out, preferring an exit that
 *      doesn't drive it into a wall, and past the 914 mm a way out of the building needs where that is clear;
 *   5. a piece in a **door's swing arc** → moved out of the quarter-disc the leaf sweeps;
 *   6. a piece on a **stair** (its flight, or a landing it owes) → moved off every part of it
 *      at once, by a move that runs into no wall;
 *   7. a wall-requiring **fixture floating** mid-room → snapped onto the nearest wall.
 *
 * Then, once every position is final, one **orientation** pass: a fixture standing
 * flush against a single wall but with its back to the room is turned to face it
 * (a `rotate` rewrite, not a move — the `W_FIXTURE_BACK_TO_ROOM` correction). A sofa, loveseat or
 * armchair a move left with its drawn front on a wall face is turned half a turn onto its back,
 * footprint unchanged; a seat that cannot be turned so (an L-sofa, a scripted turn, a seat between
 * two walls) is reported instead (ruling RM-D80, `W_SEAT_FACING_WALL`).
 *
 * A global fixpoint iterates every piece (in source order, so overlap separation has a
 * deterministic mover) until nothing moves. A piece that sits with no majority side or
 * floats too far is left where it stands and **reported**, and one that cycles is parked
 * on that cycle's canonical member and reported — repair never lets which of several
 * answers it ships depend on where it started. Three choices between equally good answers are
 * made, each by one stated order that reads only the plan, and the
 * change log names the rule that made each: the wall a floating fixture snaps to when two
 * are equally near, the wall a corner fixture is turned to back onto (both {@link wallChoiceOrder}, RM9.11), and
 * which of two equally short ways at right angles parts two pieces ({@link computeOverlapPush}).
 *
 * **The result is never worse than the input**: it holds no hard conflict (an overlap, a
 * piece through a wall, in a door's landing or in its swing, or on a stair) the input did not,
 * and no piece loses floor support or crosses a solid wall. A piece whose move would do
 * either is left where it stands and reported — see `checkedRun`. A walk that is below the minimum
 * already is not made narrower either, save by a piece that has to come out of a wall, and the report says so. A
 * warning of another kind that a move brought is named in the report with the piece ({@link noteAdded}).
 *
 * Each trial shares one step meter (`MAX_EVAL_STEPS`) across its moved pieces.
 * `leftHomeOf` charges room boundaries, floor strips, wall segments and the
 * openings on crossed walls before reading them. If the allowance runs out,
 * a move that still needs checking is left in place and reported. Reading whether a place tried is clear
 * (`waysFor`), and whether a swapped piece would stand clear (`placementChecks`), each has one such meter a storey:
 * past it no further place counts as clear, and the nearest way or the advice without a place stands.
 *
 * That pass is run to a **cycle** and the cycle's canonical member is what ships, so
 * `repair(repair(s))` equals `repair(s)` byte for byte. See {@link repair} for why one
 * pass does not have that property and why the remedy cannot be closed-form.
 *
 * **Every flagged piece is accounted for — a silent no-op is a bug.** The statement
 * scan walks *into* `for`/`while`/`if`/component bodies, and reads the resolved
 * position of each statement's instances, so it sees the pieces a top-level-only scan
 * used to miss. What it can rewrite depends on how the position is *written*:
 *
 *   * `at (x,y)` with literal coordinates → a new `at`;
 *   * `in <room> anchor <a> [flush] [inset N]` → a minimal `inset` edit when the move
 *     runs along the anchored axis, else the whole placement becomes an absolute `at`
 *     (carrying the rotation the anchor had derived, so nothing is silently dropped);
 *   * a statement with **more than one** resolved instance (a `for` body, a component
 *     instantiated twice), expression coordinates, or an `against wall` anchor → left
 *     exactly as written and **reported** in `unresolved`, naming the construct and the
 *     instances, so a scripted overlap can never look like a clean run;
 *   * a statement drawn once on each of **several storeys** → rewritten when every one of
 *     them asks for the same text ({@link agreeStoreys}), else left as written and reported.
 *
 * Moves are worked out on the drawn plan. A statement inside a `place`d component is written in
 * that component's own frame, so every number is pulled back through it first ({@link ownFramesOf}).
 *
 * Pure: parse → resolve (wall/door/room geometry) → mutate a private clone of the
 * parsed AST → splice the edits into the source. No I/O, deterministic.
 *
 * This is the geometric corrector; `fix-apply.ts` is the separate `arch fix` path, which skips a fix
 * carrying `file`.
 */

import { drawnRuns, drawsRuns, type SymbolPiece } from "./drawn-runs.js";
import { resolvePlan } from "./resolve-full.js";
import { NULL_WORLD, type World } from "./world.js";
import { frontNeedMm, isServiceCounter } from "./lint/clearance-measure.js";
import { exitApproachStrips } from "./lint/rules/doors.js";
import { placementClear } from "./lint/fixture-paste.js";
import { inReachIn, landingFor, reachInRooms, storedBehind } from "./lint/reach-in-closet.js";
import { wallOf, type WallKey } from "./wall-ref.js";
import { CLI_NAME } from "./command-name.js";
import { parse } from "./parser.js";
import {
  FINAL_CHECK_LIMIT,
  finalBlockers,
  newRepairErrors,
  repairErrors,
  repairOverlap,
  repairWall,
  resolvedRepairErrors,
  stoolCost,
} from "./repair-check.js";
import { checkedPlan } from "./format.js";
import { fmt3 as numStr, snapToGrid } from "./num-format.js";
import {
  ANCHOR_BACK_EDGES,
  backCandidateEdges,
  backEdgeForRotate,
  type AnalyzeOptions,
  DEFAULT_TOL,
  FIXTURE_WALL_TOL_MM,
  innerFaceOfRoomEdge,
  pointInRoomBox,
  RECT_EDGES,
  type RectEdge,
  rotateForBackEdge,
  roomBox,
  type BBox,
} from "./analyze.js";
import type { SegmentGap } from "./fixture-orientation.js";
import { gapOfResolved } from "./written-faces.js";
import { buildDoorAccessGraph } from "./analyze/access-graph.js";
import { storeyGroundOf } from "./analyze/ground-walk.js";
import { buildingGround } from "./analyze/storey-walk.js";
import { backedEdgeList, servedFault, servingWalls, type ServingWalls, wallBackedEdges } from "./fixture-backing.js";
import { rectInRoomBox } from "./analyze/room-kind-checks.js";
import { frontClearanceRect, isAgainstWall } from "./analyze/fixture-clearance.js";
import { computeRoomClearances } from "./analyze/occupancy.js";
import { computeCirculation, type CirculationModel, walkedFromShafts } from "./analyze/circulation.js";
import type { PassageWork } from "./analyze/passage-sides.js";
import { type ColumnPart, columnParts, ownAllowance, type TakeSteps, walkSolids } from "./analyze/column-parts.js";
import { intoColumn, wholeColumns } from "./analyze/column-inside.js";
import { arrivalAccess, entranceInputs } from "./analyze/entrance.js";
import { withRise } from "./lint/climb-rise.js";
import { verticalsOf } from "./vertical.js";
import { type ArrivingRun, arrivalRuns } from "./vertical-links.js";
import { mergedLength, rectOverlapAmounts, rectsOverlap } from "./geometry/rect.js";
import {
  approachAt,
  DOORWAY_WIDTH_MM,
  doorLandingRect,
  openingBlock,
  pastBow,
  spanAxis,
} from "./geometry/door-rects.js";
import {
  polygonWallIntrusionDepth,
  runsWallIntrusionDepth,
  wallIntrusion,
  wallIntrusionDepth,
} from "./geometry/wall-intrusion.js";
import {
  distPointToWallSegment,
  onWallReach,
  segmentsOfWall,
  doorLeaves,
  type DoorSwing,
  type WallSegment,
} from "./geometry.js";
import { sectorIntersectsRect, swingMeetsPolygon } from "./geometry/swing-overlap.js";
import { vecInCone } from "./geometry/swing-pair.js";
import { costedOverlapIndex } from "./geometry/grid-index.js";
import { pointInPolygon, VERTEX_EPS } from "./geometry/polygon.js";
import { clippedFootprintBounds } from "./furniture-relation.js";
import { clipSteps, outlineSpans } from "./outline-reads.js";
import { DEFAULT_RULESET, LINT_RULES, lint } from "./lint.js";
import { type BuildingContext, buildLintContext, type LintContext } from "./lint/context.js";
import { facesOf } from "./piece-faces.js";
import { canonicalFixture } from "./elements/fixture-families.js";
import { stoolsOf, withStools } from "./seating-stools.js";
import { isLoungeSeat, seatFrontWall, wallCutsOf } from "./lint/rules/furniture-relations.js";
import { onStairZones, type StairZone, zoneReads } from "./lint/rules/stairs.js";
import { PAIR_WARNING_STEPS } from "./lint/pair-steps.js";
import { pairReads } from "./lint/pair-steps.js";
import { lintStoreys } from "./lint/storeys.js";
import { defaultFootprint, orientationMatters, isUnderlay } from "./fixtures-catalog.js";
import { backsOntoWall, collidesInPlan, requiresWall, servedAtBack } from "./fixtures-catalog-facts.js";
import { inDoubles } from "./decimal-reading.js";
import { type Frame, makeFrame, transformDeg, transformRect, tryTransformElement } from "./frame.js";
import { inverse } from "./frame-inverse.js";
import { type OriginView, SAME_MM, tidy, viewFrom, viewsOf } from "./repair-origin.js";
import type { ResolvedLevel, ResolvedPlan, RWall, RColumn, RDoor, RRoom, ROpening, RFurniture, RVoid } from "./ir.js";
import { planIdOf } from "./keep.js";
import { keepResultsOf } from "./ir/side-table-reads.js";
import type {
  ComponentDef,
  FurnitureAnchor,
  FurnitureNode,
  FurniturePlace,
  PlanNode,
  Point,
  Statement,
} from "./ast.js";
import type { Diagnostic, Span } from "./diagnostics.js";
import { chargeSteps, type Expr, tryChargeSteps, withStepMeter } from "./expr.js";
import { roomUnion } from "./analyze/room-union.js";
import { roomCurveCount, roomEdges, roomExtent, roomRing } from "./geometry/room-ring.js";
import { edgesOf, sideCover } from "./geometry/slab-area.js";
import { dot2, parallel, sub2, unit2 } from "./geometry/intersect.js";
import { openRunsOf } from "./analyze/access-graph.js";
import { voidPieces } from "./elements/void.js";
import { pushAll } from "./many.js";
import { echoName, nameOrId } from "./element-name.js";

/** Intrusion (mm) past which a piece counts as colliding with a wall — mirrors lint. */
const SLACK_MM = 30;
/** How far (mm) a floating fixture may be from a wall and still be auto-snapped to it. */
const MAX_SNAP_MM = 1200;
/** Nesting depth the statement scan walks (matches resolve's component-depth cap). */
const MAX_WALK_DEPTH = 64;
/** How many pieces of a scripted run an unresolved note names before "and N more" (as a caption does its rooms). */
const SCRIPTED_IDS_SHOWN = 8;
/** The comparisons one pass over a storey may make between the curves near its fixtures. */
const MAX_CURVE_READS = 5_000_000;

export interface RepairChange {
  /** The statement's id; for a piece inside a `place`d component its resolved one (`west.bed`). */
  id: string;
  category: string;
  /**
   * What was done: the piece was `moved` (a new position), or `rotated` in place (a new
   * `rotate`, so its back faces the wall it stands against). A piece that needed both
   * gets one entry of each — a move and a turn are separate, separately-reviewable
   * edits. A single move may combine reasons across iteration steps.
   */
  kind: "moved" | "rotated";
  /** Footprint corner before/after, on the drawn plan (where `describe` puts the piece), also for a
   *  statement inside a `place`d component. Equal for a `rotated` change (nothing moves). */
  from: { x: number; y: number };
  to: { x: number; y: number };
  /** Quarter-turn before/after, on the drawn plan as `from`/`to` are — on a `rotated` change only. */
  fromRotate?: number;
  toRotate?: number;
  /**
   * Which clause was rewritten to express the change: the absolute `at` point, the
   * `inset` of a room-anchored placement, the whole `in <room> …` placement (replaced by
   * an absolute `at`), or the `rotate`. Append-only detail — `kind` still says *what*
   * happened, this says *where in the source* it happened.
   */
  via?: "at" | "inset" | "placement" | "rotate";
  /** UTF-16 span of the furniture statement in the ORIGINAL source. */
  span?: Span;
  /** Human summary of every fix applied to this piece, in order. */
  reason: string;
  /** The storey this piece is on, for a multi-storey plan (`level <n> { … }`). Absent for
   *  a single-storey plan. Ids are unique per LEVEL, so this is what tells two `wc`
   *  entries on different floors apart. */
  level?: number;
}

export interface RepairNote {
  id: string;
  reason: string;
  /** UTF-16 span of the furniture statement the note is about, when there is one. */
  span?: Span;
  /** The storey the note is about (multi-storey plans only) — see {@link RepairChange.level}. */
  level?: number;
}

export interface RepairResult {
  /** The corrected `.arch` source. Only the edited furniture tokens change.
   *  The original formatting, comments and line endings are retained. */
  source: string;
  changes: RepairChange[];
  /** Problems repair declined to (fully) fix — ambiguous, conflicting, scripted,
   *  `against wall`, or floating too far from any wall. */
  unresolved: RepairNote[];
  /** True when at least one change was applied. */
  changed: boolean;
}

/** Literal numeric value of an expression (a bare number or a signed number), else null. */
function litNum(e: Expr | undefined): number | null {
  if (!e) return null;
  if (e.t === "num") return e.value;
  if (e.t === "unary" && e.op === "-" && e.e.t === "num") return -e.e.value;
  if (e.t === "unary" && e.op === "+" && e.e.t === "num") return e.e.value;
  return null;
}

const numExpr = (value: number): Expr => ({ t: "num", value });

/**
 * Round only coordinates and insets repair computes. Store that value both in
 * the change log and in the tree used to edit the source, so
 * `1117.9999999999982` is reported, written and resolved as `1118`.
 *
 * Pinned by `test/fuzz.test.ts`'s round-trip property and `test/repair.test.ts` →
 * "records a moved position as the printer will write it".
 */
const printed = (v: number): number => Number(numStr(v));

const snapOut = (v: number, dir: number, grid: number): number =>
  grid > 0 ? (dir > 0 ? Math.ceil(v / grid) : Math.floor(v / grid)) * grid : v;

// ---- geometry over the static wall/door layout --------------------------------

/** Does `fr` collide with any wall solid by more than the slack? */
function hitsWall(fr: BBox, walls: RWall[], review?: PayOutline): boolean {
  for (const w of walls) {
    review?.(w.points.length);
    for (const s of segmentsOfWall(w)) {
      const hit = wallIntrusion(fr, s);
      if (hit && hit.depth > SLACK_MM) return true;
    }
  }
  return false;
}

/** {@link hitsWall} for a piece that stands at `fr`: a drawn L by its runs, as {@link computeWallPush} reads it. */
function inWalls(fr: BBox, walls: RWall[], { runs, payOutline }: Pick<FixCtx, "runs" | "payOutline">): boolean {
  if (!runs) return hitsWall(fr, walls);
  return walls.some((w) => segmentsOfWall(w).some((s) => runsWallIntrusionDepth(runs, s, [], payOutline) > SLACK_MM));
}

/** The push that clears `fr` from the wall it most penetrates, "ambiguous" when it
 *  straddles a centreline with no majority side, `{ angled }` when the wall it hits is
 *  not axis-aligned (there is no on-grid axis push that clears it — `curved` says whether
 *  the move it declines is along a normal or along a radius, so the note names the wall
 *  the author is looking at), or null when it hits nothing. */
function computeWallPush(
  fr: BBox,
  walls: RWall[],
  grid: number,
  /** The runs a drawn L covers of `fr`, where that is not the whole of it: a wall is as deep in the piece as in
   *  the deeper of them, and the steps of asking are paid first ({@link runsWallIntrusionDepth}). */
  drawn?: { runs: readonly BBox[]; pay: (steps: number) => void },
): { dx: number; dy: number; wallId: string } | { angled: string; curved: boolean } | "ambiguous" | null {
  let best: { depth: number; dx: number; dy: number; wallId: string } | null = null;
  let ambiguous = false;
  let angled: { id: string; curved: boolean } | null = null;
  const cx = fr.x + fr.w / 2;
  const cy = fr.y + fr.h / 2;
  for (const w of walls) {
    for (const s of segmentsOfWall(w)) {
      const hit = wallIntrusion(fr, s);
      if (!hit || hit.depth <= SLACK_MM) continue;
      const depth = drawn ? runsWallIntrusionDepth(drawn.runs, s, [], drawn.pay) : hit.depth;
      if (depth <= SLACK_MM) continue;
      const h2 = s.thickness / 2;
      // An ANGLED wall: clearing it is a move along the wall normal — off-axis and, on
      // any real grid, off-grid. A CURVED one is the same refusal with a different
      // direction (a radius). repair does not guess (ADR 0005), so the piece is
      // reported rather than shoved somewhere plausible-looking.
      if (hit.axis === null) {
        if (angled === null) angled = { id: w.id, curved: s.arc !== undefined };
        continue;
      }
      if (hit.axis === "y") {
        if (cy === hit.center) {
          ambiguous = true;
          continue;
        }
        const newY = cy > hit.center ? snapOut(hit.center + h2, +1, grid) : snapOut(hit.center - h2 - fr.h, -1, grid);
        if (!best || depth > best.depth) best = { depth, dx: 0, dy: newY - fr.y, wallId: w.id };
      } else {
        if (cx === hit.center) {
          ambiguous = true;
          continue;
        }
        const newX = cx > hit.center ? snapOut(hit.center + h2, +1, grid) : snapOut(hit.center - h2 - fr.w, -1, grid);
        if (!best || depth > best.depth) best = { depth, dx: newX - fr.x, dy: 0, wallId: w.id };
      }
    }
  }
  if (best) return { dx: best.dx, dy: best.dy, wallId: best.wallId };
  if (angled !== null) return { angled: angled.id, curved: angled.curved };
  return ambiguous ? "ambiguous" : null;
}

/** One straight way out of a rectangle: the edge of the piece it leads with, and how far it goes. */
interface Way {
  edge: RectEdge;
  shift: number;
  dx: number;
  dy: number;
  /** Does it stop at the edge of the rectangle, and not past a zone behind it? */
  near: boolean;
}

/**
 * The straight ways that take `fr` off `from`, in each of the four directions: to the edge of `from`, and past each
 * of the zones `beyond` that stands in that direction (the floor in front of a fixture, the floor inside an exit).
 * The length is the distance to the edge, so a piece that lies inside another is measured too. The ways past the
 * zones are paid for before they are made, and left out past the allowance; no place is listed twice.
 */
export function waysOff(fr: BBox, from: BBox, beyond: readonly BBox[], grid: number, pay: TakeSteps): Way[] {
  const out: Way[] = [];
  const zones = pay(4 * (1 + beyond.length)) ? beyond : [];
  for (const edge of RECT_EDGES) {
    const vert = edge === "top" || edge === "bottom";
    const dir = edge === "bottom" || edge === "right" ? 1 : -1;
    const need = (z: BBox): number =>
      vert ? (dir > 0 ? z.y + z.h - fr.y : fr.y + fr.h - z.y) : dir > 0 ? z.x + z.w - fr.x : fr.x + fr.w - z.x;
    const beside = (z: BBox): boolean =>
      vert ? z.x < fr.x + fr.w && z.x + z.w > fr.x : z.y < fr.y + fr.h && z.y + z.h > fr.y;
    const first = need(from);
    if (first <= 0) continue;
    const at = vert ? fr.y : fr.x;
    const ends = new Set<number>();
    const add = (shift: number, near: boolean): void => {
      const d = snapOut(at + dir * shift, dir, grid) - at;
      if (ends.has(d)) return;
      ends.add(d);
      out.push({ edge, shift, dx: vert ? 0 : d, dy: vert ? d : 0, near });
    };
    add(first, true);
    for (const z of zones) if (beside(z) && need(z) > first + SAME_MM) add(need(z), false);
  }
  return out;
}

const shifted = (fr: BBox, w: { dx: number; dy: number }): BBox => ({
  x: fr.x + w.dx,
  y: fr.y + w.dy,
  w: fr.w,
  h: fr.h,
});

/** The shortest of `ways`, with every other as short (to `same`) that ends elsewhere. */
function shortestWays(ways: readonly Way[], same = SAME_MM): Way[] {
  let min = Infinity;
  for (const w of ways) if (w.shift < min) min = w.shift;
  const near: Way[] = [];
  for (const w of ways) if (w.shift - min <= same && !near.some((n) => n.dx === w.dx && n.dy === w.dy)) near.push(w);
  return near;
}

/** The steps of sorting `n` things. */
const sortCost = (n: number): number => n * (1 + Math.ceil(Math.log2(Math.max(1, n))));

/** A way chosen between equals, with the rule that chose it for the change log. */
interface Chosen {
  way: Way;
  tie?: string;
}

/**
 * The one of `best`, ways as short as each other, that a stated order takes: one at right angles to the other goes by
 * which of them leaves the piece against a wall, then to the piece's own side before its back or front. Two opposite
 * ways, or more than two, are not told apart: null.
 */
function settled(fr: BBox, best: readonly Way[], walls: RWall[], rotate: number, reading: WayReading): Chosen | null {
  if (best.length === 1) return { way: best[0]! };
  const level = (w: Way): boolean => w.dy === 0;
  if (best.length !== 2 || level(best[0]!) === level(best[1]!)) return null;
  reading.pay(2 * walls.length);
  const walled = best.filter((w) => isAgainstWall(shifted(fr, w), walls, DEFAULT_RULESET.fixtureWallTolMm));
  if (walled.length === 1) return { way: walled[0]!, tie: "took the one that leaves it against a wall" };
  const back = backEdgeForRotate(rotate);
  const front = backEdgeForRotate(rotate + 180);
  const side = best.find((w) => w.edge !== back && w.edge !== front)!;
  return { way: side, tie: "took the one to its own side before the one to its back or front" };
}

/**
 * The shortest of `ways` that leaves the piece clear of everything ({@link settled} between equals, "tie" where it
 * cannot tell), or null where none does. Each place is read once, the nearest first, and the reading stops at the
 * first clear one or where its allowance is spent.
 */
export function clearWay(
  fr: BBox,
  ways: readonly Way[],
  walls: RWall[],
  rotate: number,
  reading: WayReading,
): Chosen | "tie" | null {
  if (!reading.pay(sortCost(ways.length))) return null;
  const places = new Set<string>();
  const clear: Way[] = [];
  for (const w of [...ways].sort((a, b) => a.shift - b.shift)) {
    if (clear.length > 0 && w.shift - clear[0]!.shift > SAME_MM) break;
    const at = `${w.dx},${w.dy}`;
    if (places.has(at)) continue;
    places.add(at);
    const is = reading.isClear(shifted(fr, w));
    if (is === null) return null;
    if (is) clear.push(w);
  }
  return clear.length === 0 ? null : (settled(fr, clear, walls, rotate, reading) ?? "tie");
}

/**
 * `way`, or the nearest way that leaves the piece clear of everything ({@link clearWay}) where `way` would stop it on
 * one of the `zones` that must stay free, or in a wall or off the floor. A fixture that needs a wall and has one is
 * first slid along it: `way` is taken off the wall only where no place along the wall is clear. Where nothing is
 * clear, `way` stands: the later passes and the checks of the finished plan settle it, and report what they could
 * not. "tie" where two clear ways are as short and nothing tells them apart.
 */
function pastZones(
  fr: BBox,
  way: { dx: number; dy: number },
  ways: readonly Way[],
  zones: readonly BBox[],
  walls: RWall[],
  rotate: number,
  reading: WayReading,
  /** Does `way` keep the piece out of the walls and on the floor? */
  fits = true,
): { dx: number; dy: number; tie?: string; own: boolean } | "tie" {
  const good = fits && !zones.some((z) => rectsOverlap(shifted(fr, way), z));
  const stays = reading.walled;
  const as = (c: Chosen) => ({ dx: c.way.dx, dy: c.way.dy, own: false, ...(c.tie ? { tie: c.tie } : {}) });
  if (stays && !(good && stays(shifted(fr, way)))) {
    const along = clearWay(
      fr,
      [...ways, ...reading.slides()].filter((w) => stays(shifted(fr, w))),
      walls,
      rotate,
      reading,
    );
    if (along) return along === "tie" ? along : as(along);
  }
  const found = good || reading.snapped ? null : clearWay(fr, ways, walls, rotate, reading);
  // Partly over the line into a room no wall divides off is still a place for it, where the clear ones are a tie.
  if (found && !(found === "tie" && reading.onEdge(shifted(fr, way), zones)))
    return found === "tie" ? found : as(found);
  return { dx: way.dx, dy: way.dy, own: true };
}

/** The minimal move that lifts `fr` out of any door landing it overlaps, preferring an
 *  exit that does not drive the piece into a wall or off the floor, and carried past the floor inside a way out of
 *  the building where it can be ({@link pastZones}). "ambiguous" when two equally-good
 *  exits tie, "tie" when two longer ones do; null when no landing is blocked. */
function computeDoorwayPush(
  fr: BBox,
  landings: BBox[],
  walls: RWall[],
  grid: number,
  rotate: number,
  reading: WayReading,
  review?: PayOutline,
): { dx: number; dy: number; tie?: string } | "ambiguous" | "tie" | null {
  const ways: Way[] = [];
  let best: { shift: number; clean: boolean; dx: number; dy: number } | null = null;
  let tie = false;
  for (const L of landings) {
    const { ox, oy } = rectOverlapAmounts(fr, L);
    if (ox <= 1 || oy <= 1) continue;
    pushAll(ways, waysOff(fr, L, reading.exits, grid, reading.pay));
    const exits: Array<{ shift: number; x: number; y: number }> = [
      { shift: fr.x + fr.w - L.x, x: snapOut(fr.x - (fr.x + fr.w - L.x), -1, grid), y: fr.y }, // left
      { shift: L.x + L.w - fr.x, x: snapOut(fr.x + (L.x + L.w - fr.x), +1, grid), y: fr.y }, // right
      { shift: fr.y + fr.h - L.y, x: fr.x, y: snapOut(fr.y - (fr.y + fr.h - L.y), -1, grid) }, // up
      { shift: L.y + L.h - fr.y, x: fr.x, y: snapOut(fr.y + (L.y + L.h - fr.y), +1, grid) }, // down
    ];
    for (const e of exits) {
      if (e.shift <= 0) continue;
      const to = { x: e.x, y: e.y, w: fr.w, h: fr.h };
      const clean = !hitsWall(to, walls, review) && reading.onFloor(to);
      const cand = { shift: e.shift, clean, dx: e.x - fr.x, dy: e.y - fr.y };
      const better =
        (cand.clean && !(best?.clean ?? false)) ||
        (best !== null && cand.clean === best.clean && cand.shift < best.shift - 1e-6);
      const equal = best !== null && cand.clean === best.clean && Math.abs(cand.shift - best.shift) <= 1e-6;
      if (!best || better) {
        best = cand;
        tie = false;
      } else if (equal && (cand.dx !== best.dx || cand.dy !== best.dy)) tie = true;
    }
  }
  if (!best) return null;
  if (tie) return "ambiguous";
  return pastZones(fr, best, ways, reading.exits, walls, rotate, reading);
}

/**
 * The minimal axis move that takes `fr` off every rectangle in `zones` at once (a stair's flight
 * and the landings it owes touch end to end, so clearing one zone at a time walks a piece from a
 * landing onto the flight and back). Each of the four directions is extended until the moved
 * piece overlaps no zone; only a move that does not put the piece into a wall counts (a move
 * into one would hand it to the wall push, which can carry it through to the far side: out of
 * the building, from a stairwell drawn against the shell), and the shortest of those wins. An
 * exact tie between two different moves is "ambiguous" (as {@link computeDoorwayPush}); a piece
 * with no clean move off is "blocked". null when `fr` stands on no zone.
 */
function computeZonesPush(
  fr: BBox,
  zones: readonly BBox[],
  walls: RWall[],
  grid: number,
  review?: PayOutline,
): { dx: number; dy: number } | "ambiguous" | "blocked" | null {
  const on = (r: BBox): BBox | undefined =>
    zones.find((z) => {
      review?.(1);
      return rectsOverlap(r, z);
    });
  if (on(fr) === undefined) return null;
  const dirs: ReadonlyArray<{ ux: number; uy: number; need: (z: BBox) => number }> = [
    { ux: -1, uy: 0, need: (z) => fr.x + fr.w - z.x },
    { ux: 1, uy: 0, need: (z) => z.x + z.w - fr.x },
    { ux: 0, uy: -1, need: (z) => fr.y + fr.h - z.y },
    { ux: 0, uy: 1, need: (z) => z.y + z.h - fr.y },
  ];
  let best: { shift: number; dx: number; dy: number } | null = null;
  let tie = false;
  for (const d of dirs) {
    let at = { x: fr.x, y: fr.y };
    let shift = 0;
    // Each step clears one more zone and only ever lengthens the move, so it ends within
    // `zones.length` steps; a zone it cannot clear in this direction ends the direction.
    for (let k = 0; k <= zones.length; k++) {
      const hit = on({ x: at.x, y: at.y, w: fr.w, h: fr.h });
      if (hit === undefined) break;
      const need = d.need(hit);
      if (need <= shift) {
        shift = -1;
        break;
      }
      shift = need;
      at = {
        x: d.ux === 0 ? fr.x : snapOut(fr.x + d.ux * need, d.ux, grid),
        y: d.uy === 0 ? fr.y : snapOut(fr.y + d.uy * need, d.uy, grid),
      };
    }
    if (shift <= 0 || on({ x: at.x, y: at.y, w: fr.w, h: fr.h }) !== undefined) continue;
    if (hitsWall({ x: at.x, y: at.y, w: fr.w, h: fr.h }, walls, review)) continue;
    const cand = { shift: Math.abs(at.x - fr.x) + Math.abs(at.y - fr.y), dx: at.x - fr.x, dy: at.y - fr.y };
    if (!best || cand.shift < best.shift - 1e-6) {
      best = cand;
      tie = false;
    } else if (Math.abs(cand.shift - best.shift) <= 1e-6 && (cand.dx !== best.dx || cand.dy !== best.dy)) tie = true;
  }
  if (!best) return "blocked";
  if (tie) return "ambiguous";
  return { dx: best.dx, dy: best.dy };
}

/** A wall a choice can fall on: its id, the segment's index in that wall's point list, and the
 *  edge of the piece it stands against. */
interface WallChoice {
  wallId: string;
  index: number;
  edge: RectEdge;
}

/**
 * Two ids in "smallest first" order, reading each run of digits as a number: an unnamed wall's
 * id is `<category>_<n>` with `n` its place among the plan's walls (`assignIds`), so
 * `partition_2` comes before `partition_10`, which plain code-unit order would reverse. Everything
 * else compares by UTF-16 code unit (never `localeCompare`, whose order is the host's). A digit run
 * compares by its value (by length once leading zeros are gone, then digit by digit, so a run of
 * any length is exact), then by its leading zeros, so two different ids never compare equal.
 */
function compareIds(a: string, b: string): number {
  const runs = (s: string): string[] => s.match(/\d+|\D+/g) ?? [];
  const ra = runs(a);
  const rb = runs(b);
  for (let i = 0; i < Math.min(ra.length, rb.length); i++) {
    const x = ra[i]!;
    const y = rb[i]!;
    if (x === y) continue;
    const dx = /^\d/.test(x);
    const dy = /^\d/.test(y);
    if (dx && dy) {
      const vx = x.replace(/^0+(?=\d)/, "");
      const vy = y.replace(/^0+(?=\d)/, "");
      if (vx.length !== vy.length) return vx.length - vy.length;
      if (vx !== vy) return vx < vy ? -1 : 1;
      return x.length - y.length;
    }
    return x < y ? -1 : 1;
  }
  return ra.length - rb.length;
}

/**
 * The order a tie between equally near walls is broken in (RM9.11, downstream request 3), shared
 * by {@link computeFloatingSnap} and {@link orientationVerdict} so the two choices cannot disagree:
 *
 * (the caller has already kept only the nearest walls):
 *
 *   1. a wall the piece's catalogued footprint lets it back onto (`shapeFits`, the
 *      {@link backCandidateEdges} test): a 400×700 WC snapped onto a wall beside it would stand
 *      side-on, and the orientation pass could then turn it onto nothing (a turn reads only such
 *      walls, so this key never separates two of them);
 *   2. a free destination (`isFree`): a snap whose footprint would land on another piece or
 *      leave the piece's room loses to one that lands clear (a turn moves nothing, so every one
 *      of its candidates is free);
 *   3. the smallest wall id ({@link compareIds}: an unnamed wall's `<category>_<n>` id sorts by
 *      `n`, its place among the plan's walls);
 *   4. the segment's index in its wall's point list (two edges of one closed ring share an id);
 *   5. the edge, in {@link RECT_EDGES} order. A resolvable plan has no duplicate wall id, so this
 *      key separates only one run standing behind two opposite edges of a turned piece thinner
 *      than twice the backing tolerance; it keeps the order total.
 *
 * Every key reads the resolved walls and the pieces, never the order a pass met them in, and a
 * derived wall's id (`exterior`, `A|B`) is a function of the rooms it was derived from, so the
 * choice is a property of the plan.
 */
function wallChoiceOrder(
  shapeFits: (e: RectEdge) => boolean,
  isFree: (c: WallChoice) => boolean,
): (a: WallChoice, b: WallChoice) => number {
  return (a, b) => {
    const fa = shapeFits(a.edge) ? 0 : 1;
    const fb = shapeFits(b.edge) ? 0 : 1;
    if (fa !== fb) return fa - fb;
    const ga = isFree(a) ? 0 : 1;
    const gb = isFree(b) ? 0 : 1;
    if (ga !== gb) return ga - gb;
    const byId = compareIds(a.wallId, b.wallId);
    if (byId !== 0) return byId;
    if (a.index !== b.index) return a.index - b.index;
    return RECT_EDGES.indexOf(a.edge) - RECT_EDGES.indexOf(b.edge);
  };
}

/**
 * Break a tie among `near` by {@link wallChoiceOrder}: the winner, and the words the change log
 * gives for it, naming the key that separated it from the runner-up so the author can check the
 * choice against the rule.
 */
function chooseWall<C extends WallChoice>(
  near: readonly C[],
  shapeFits: (e: RectEdge) => boolean,
  isFree: (c: WallChoice) => boolean,
  walls: readonly RWall[],
  /** Do two candidates make the same move (two collinear runs behind one edge)? */
  sameMove: (a: C, b: C) => boolean,
): { pick: C; words: string } {
  const sorted = [...near].sort(wallChoiceOrder(shapeFits, isFree));
  const pick = sorted[0]!;
  // The words name the key that separated the pick from the best candidate that would have
  // done something else; a twin run behind the same edge decides nothing.
  const next = sorted.find((c) => !sameMove(c, pick));
  const w = walls.find((x) => x.id === pick.wallId);
  const name = w ? repairWall(w) : `wall "${echoName(pick.wallId)}"`;
  const words =
    next === undefined
      ? `took ${name}`
      : shapeFits(pick.edge) !== shapeFits(next.edge)
        ? `took ${name}, the only one it can back onto by its size`
        : isFree(pick) !== isFree(next)
          ? `took ${name}, the one whose side of the room is free`
          : pick.wallId !== next.wallId
            ? `took ${name}, by the smallest wall id`
            : pick.index !== next.index
              ? `took the run of ${name} written first in its points`
              : `took the one on its ${pick.edge} side, by edge order (top, bottom, left, right)`;
  return { pick, words };
}

/** Snap a floating wall-fixture onto its nearest wall face. "too-far" when no wall is
 *  within MAX_SNAP_MM, null when the piece already backs onto a wall span.
 *
 *  "Nearest" is the length of the move: the gap between the piece's edge and the wall's
 *  FACE (centreline ± half its thickness), so it is measured on the drawn solid the piece
 *  will stand against, and it is the distance the piece's new back travels. Not its
 *  centre's distance, which adds half the piece's own depth and so would favour whichever
 *  axis the piece is thin along. When two different moves are equally near (to 1e-6 mm),
 *  the move is chosen by {@link wallChoiceOrder} and `tie` names the edges that tied; a
 *  plan with one nearest move takes exactly the move it always took. */
function computeFloatingSnap(
  fr: BBox,
  walls: RWall[],
  grid: number,
  category: string,
  /** Would the piece's footprint at `r` stand clear of every other piece and inside its room?
   *  Read only to break a tie ({@link wallChoiceOrder} key 2). */
  isFreeAt: (r: BBox) => boolean = () => true,
): { dx: number; dy: number; tie?: { edges: RectEdge[]; words: string } } | "too-far" | null {
  const cands: Array<WallChoice & { dist: number; dx: number; dy: number }> = [];
  const cx = fr.x + fr.w / 2;
  const cy = fr.y + fr.h / 2;
  for (const w of walls)
    for (const s of segmentsOfWall(w)) {
      const horiz = s.a.y === s.b.y;
      const vert = s.a.x === s.b.x;
      if (horiz === vert) continue;
      const h2 = s.thickness / 2;
      let dist: number, dx: number, dy: number, edge: RectEdge;
      if (horiz) {
        const segLo = Math.min(s.a.x, s.b.x),
          segHi = Math.max(s.a.x, s.b.x);
        if (Math.min(fr.x + fr.w, segHi) - Math.max(fr.x, segLo) <= 0) continue; // no shared span
        dy = cy >= s.a.y ? s.a.y + h2 - fr.y : s.a.y - h2 - fr.h - fr.y;
        edge = cy >= s.a.y ? "top" : "bottom";
        dx = 0;
        dist = Math.abs(dy);
      } else {
        const segLo = Math.min(s.a.y, s.b.y),
          segHi = Math.max(s.a.y, s.b.y);
        if (Math.min(fr.y + fr.h, segHi) - Math.max(fr.y, segLo) <= 0) continue;
        dx = cx >= s.a.x ? s.a.x + h2 - fr.x : s.a.x - h2 - fr.w - fr.x;
        edge = cx >= s.a.x ? "left" : "right";
        dy = 0;
        dist = Math.abs(dx);
      }
      cands.push({ dist, dx, dy, wallId: w.id, index: s.index, edge });
    }
  if (cands.length === 0) return null;
  let min = cands[0]!.dist;
  for (const c of cands) if (c.dist < min) min = c.dist;
  if (min <= 1) return null; // already flush
  if (min > MAX_SNAP_MM) return "too-far";
  void grid; // faces land on-grid (on-grid walls + grid-multiple sizes); no re-snap
  const near = cands.filter((c) => Math.abs(c.dist - min) <= 1e-6);
  const first = near[0]!;
  // One move, however many segments reach it (a run drawn as two collinear walls): no tie.
  if (near.every((c) => c.dx === first.dx && c.dy === first.dy)) return { dx: first.dx, dy: first.dy };
  const shape = backCandidateEdges({ w: fr.w, h: fr.h }, defaultFootprint(category));
  const free = new Set<WallChoice>(near.filter((c) => isFreeAt({ x: fr.x + c.dx, y: fr.y + c.dy, w: fr.w, h: fr.h })));
  const { pick, words } = chooseWall(
    near,
    (e) => shape.includes(e),
    (c) => free.has(c),
    walls,
    (a, b) => a.dx === b.dx && a.dy === b.dy,
  );
  const edges = RECT_EDGES.filter((e) => near.some((c) => c.edge === e));
  return { dx: pick.dx, dy: pick.dy, tie: { edges, words } };
}

/** Distance from the trailing edge to the last point of this sector in the strip
 * swept by the piece. The extreme of the clipped disc is at the strip coordinate
 * nearest the hinge. If outside the wedge, the extreme lies on a clipped radius. */
function swingExit(s: DoorSwing, fr: BBox, ux: number, uy: number): number {
  const x = fr.x - s.hinge.x;
  const y = fr.y - s.hinge.y;
  const lo = ux ? y : x;
  const hi = lo + (ux ? fr.h : fr.w);
  const trailing = ux ? ux * (x + (ux < 0 ? fr.w : 0)) : uy * (y + (uy < 0 ? fr.h : 0));
  const a = sub2(s.farJamb, s.hinge);
  const b = sub2(s.leafEnd, s.hinge);
  const near = Math.max(lo, Math.min(0, hi));
  const far = Math.sqrt(Math.max(0, s.radius * s.radius - near * near));
  const point = ux ? { x: ux * far, y: near } : { x: near, y: uy * far };
  if (vecInCone(point, a, b)) return far - trailing;
  const extent = (d: Point): number => {
    const cross = ux ? d.y : d.x;
    const along = ux * d.x + uy * d.y;
    if (!cross) return lo <= 0 && hi >= 0 ? Math.max(0, along) : -Infinity;
    const start = Math.max(0, (cross > 0 ? lo : hi) / cross);
    const end = Math.min(1, (cross > 0 ? hi : lo) / cross);
    return start <= end ? along * (along > 0 ? end : start) : -Infinity;
  };
  return Math.max(extent(a), extent(b)) - trailing;
}

/** Index the leaves once per storey, in plan coordinates. Only nearby leaves
 * need the piece's origin correction and exact sector test. The extra mm
 * covers rounding in the two frames, as in the swing lint rule. */
export function swingQuery(swings: DoorSwing[], take: TakeSteps): (at: BBox, view: OriginView) => DoorSwing[] | null {
  if (!swings.length) return () => [];
  const short = new Error("swing allowance exhausted");
  const pay = (reads: number) => {
    if (!take(pairReads(reads))) throw short;
  };
  function metered<T>(work: () => T): T | null {
    try {
      return work();
    } catch (e) {
      if (e !== short) throw e;
      return null;
    }
  }
  const clr = DEFAULT_RULESET.swingClearanceMm;
  const near = metered(() => {
    if (!take(swings.length)) throw short;
    const boxes = swings.map(({ hinge: { x, y }, radius }) => {
      const r = radius + clr + 1;
      return { minX: x - r, minY: y - r, maxX: x + r, maxY: y + r };
    });
    return costedOverlapIndex(boxes, pay, { columns: true });
  });
  return (at: BBox, view: OriginView) =>
    metered(() => {
      if (!near) return null;
      const candidates = near({ minX: at.x, minY: at.y, maxX: at.x + at.w, maxY: at.y + at.h });
      if (!take(candidates.length)) return null;
      const fr = view.rect(at);
      const hit: DoorSwing[] = [];
      for (const i of candidates) {
        const leaf = view.swing(swings[i]!);
        if (sectorIntersectsRect(leaf, fr, clr)) hit.push(leaf);
      }
      return hit;
    });
}

/** Move clear of all obstructed leaves. Prefer a wall-free exit, then the
 * shortest shift, and not onto the floor inside a way out of the building ({@link pastZones}). Only an empty set of hits means there is nothing to do. */
function computeSwingPush(
  fr: BBox,
  hit: DoorSwing[] | null,
  walls: RWall[],
  grid: number,
  take: (steps: number) => boolean,
  rotate: number,
  reading: WayReading,
  review?: PayOutline,
): { dx: number; dy: number; tie?: string } | "ambiguous" | "tie" | "unchecked" | "fine-grid" | null {
  const clr = DEFAULT_RULESET.swingClearanceMm;
  if (!hit) return "unchecked";
  if (hit.length === 0) return null;
  // Four directions, each with one extent and at most three contact checks per hit.
  if (!take(4 * 4 * hit.length)) return "unchecked";
  // A reprint must not turn a fine grid into a different one (or no grid).
  if (grid > 0 && printed(grid) !== grid) return "fine-grid";
  const step = grid > 0 ? grid : 1;
  let best: { shift: number; clean: boolean; dx: number; dy: number } | null = null;
  let tie = false;
  const ways: Way[] = [];
  for (const [ux, uy] of [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ] as const) {
    let exit = 0;
    for (const s of hit) exit = Math.max(exit, swingExit(s, fr, ux, uy));
    // Test the ticks adjoining contact (including a boundary rounded just
    // above a tick). Lint counts a graze on the open leaf as an obstruction.
    const tick = Math.floor(exit / step);
    for (let i = 0; i <= 2; i++) {
      const k = (tick + i) * step;
      if (!(k > 0 && Number.isFinite(k))) continue;
      const cand: BBox = { x: fr.x + ux * k, y: fr.y + uy * k, w: fr.w, h: fr.h };
      if (hit.some((s) => sectorIntersectsRect(s, cand, clr))) continue;
      const edge: RectEdge = ux > 0 ? "right" : ux < 0 ? "left" : uy > 0 ? "bottom" : "top";
      ways.push({ edge, shift: k, dx: ux * k, dy: uy * k, near: true });
      const c = { shift: k, clean: !hitsWall(cand, walls, review), dx: ux * k, dy: uy * k };
      const better =
        (c.clean && !(best?.clean ?? false)) ||
        (best !== null && c.clean === best.clean && c.shift < best.shift - 1e-6);
      const equal = best !== null && c.clean === best.clean && Math.abs(c.shift - best.shift) <= 1e-6;
      if (!best || better) {
        best = c;
        tie = false;
      } else if (equal && (c.dx !== best.dx || c.dy !== best.dy)) tie = true;
      break; // first clearing step in this direction is its minimal shift
    }
  }
  if (!best || tie) return "ambiguous";
  return pastZones(fr, best, ways, reading.exits, walls, rotate, reading);
}

/** Move a fixture declared `in <room>` whose footprint has drifted out of that room
 *  back inside it — fully inside when it fits, else centred. Closed-form; null when it
 *  already sits in the room, measured by the same {@link rectInRoomBox} predicate the
 *  `W_FIXTURE_WRONG_ROOM` lint uses, so what repair clears is exactly what lint flags.
 *
 *  It is the one move that rounds to the NEAREST grid step, and a half-step goes away from zero
 *  ({@link snapToGrid}), so it is worked out in the frame the statement is written in: read on the plan,
 *  a turn or a mirror would send the same half the other way. The moves that round outward keep their
 *  direction. */
function computeWrongRoomPush(
  fr: BBox,
  room: BBox,
  grid: number,
  own: OwnFrame | undefined,
): { dx: number; dy: number } | null {
  if (rectInRoomBox(fr, room)) return null;
  if (!own) return pushIntoRoom(fr, room, grid);
  const push = pushIntoRoom(ownRect(own, fr), ownRect(own, room), grid);
  const { a, b, c, d } = own.toPlan;
  return push && { dx: a * push.dx + b * push.dy, dy: c * push.dx + d * push.dy };
}

/** {@link computeWrongRoomPush} for a piece outside the room, both in the frame it is written in. */
function pushIntoRoom(fr: BBox, room: BBox, grid: number): { dx: number; dy: number } | null {
  const fitX = fr.w <= room.w ? Math.min(Math.max(fr.x, room.x), room.x + room.w - fr.w) : room.x + (room.w - fr.w) / 2;
  const fitY = fr.h <= room.h ? Math.min(Math.max(fr.y, room.y), room.y + room.h - fr.h) : room.y + (room.h - fr.h) / 2;
  const snap = (v: number, lo: number, hi: number): number => {
    if (grid <= 0) return v;
    const r = snapToGrid(v, grid);
    return Math.min(Math.max(r, lo), hi); // keep inside after snapping
  };
  const newX = snap(fitX, room.x, room.x + Math.max(0, room.w - fr.w));
  const newY = snap(fitY, room.y, room.y + Math.max(0, room.h - fr.h));
  if (newX === fr.x && newY === fr.y) return null;
  return { dx: newX - fr.x, dy: newY - fr.y };
}

interface RepairFootprint {
  id: string;
  /** Its place among the storey's pieces. */
  ord: number;
  rect: BBox;
  /** Does the outline reach into `r`? Absent where the rectangle is the footprint. */
  reaches?: (r: BBox) => boolean;
}

/** Counts the steps an outline's comparison takes before it is made; throws {@link OUT_OF_STEPS} past the last.
 *  `known` keeps the answers between two things that stay put, which every round would ask again. */
type PayOutline = ((steps: number) => void) & { known: Map<string, boolean> };
const OUT_OF_STEPS = new Error("outline steps");

/** One allowance, {@link MAX_EVAL_STEPS} deep, for every outline comparison of a run. */
export function outlinePurse(take = ownAllowance()): PayOutline {
  const pay = (steps: number): void => {
    if (!take(steps)) throw OUT_OF_STEPS;
  };
  return Object.assign(pay, { known: new Map<string, boolean>() });
}

/** What `run` returns, or `null` when its outlines took more steps than it has. */
function withinSteps<T>(run: () => T): T | null {
  try {
    return run();
  } catch (e) {
    if (e === OUT_OF_STEPS) return null;
    throw e;
  }
}

/** What of outline `poly`, seen in `view`, lies in `r`, paid for first. */
function outlineIn(poly: readonly Point[], r: BBox, pay: PayOutline, view?: OriginView): BBox | null {
  pay(clipSteps(poly));
  const hit = clippedFootprintBounds(view ? poly.map(view.point) : poly, r);
  return hit && rectsOverlap(hit, r) ? hit : null;
}

/** What a choice between the ways out of an overlap or a doorway reads, in the piece's own view. */
interface WayReading {
  /** Did this run back the piece onto a wall already? Another way out of what it met there would undo that. */
  snapped: boolean;
  /** Does the piece at `r` stand clear of everything the placement rules measure, in its room? null once the
   *  allowance for these readings is spent. */
  isClear: (r: BBox) => boolean | null;
  /** Takes steps of the same allowance, before the work. */
  pay: TakeSteps;
  /** For a fixture that needs a wall and has one: does it still have one at `r`, at its back where it has it there? */
  walled?: (r: BBox) => boolean;
  /** The places along that wall where it would just clear something that stands there. */
  slides: () => Way[];
  /** Does it stand on floor, in its own room where it stands there now? */
  onFloor: (r: BBox) => boolean;
  /** Is the middle of the piece at `r` in its own room, and all of it on floor, out of the walls and off `zones`? */
  onEdge: (r: BBox, zones: readonly BBox[]) => boolean;
  /** The floor each way out of the building needs inside its door. */
  exits: readonly BBox[];
  /** The floor that must stay free between the piece and the one it is parted from (`other`, by its place in
   *  the plan): what lies in front of either. */
  between: (other: number) => readonly BBox[];
}
/** For a diagnosis, which asks whether there is a fault and not where its move ends. The final check pays for the
 *  ways the pushes list all the same. */
const diagnosis = (review?: PayOutline): WayReading => ({
  snapped: false,
  isClear: () => null,
  pay: (n) => {
    review?.(n);
    return true;
  },
  slides: () => [],
  onFloor: () => true,
  onEdge: () => false,
  exits: [],
  between: () => [],
});

/**
 * Separate `fr` from the earlier-placed piece it most overlaps, by the shortest of the four ways to that piece's
 * edge ({@link waysOff}). Where that way runs into a wall, leaves the floor, or stops on the floor either piece is
 * used from or the floor inside a way out, the shortest way that leaves the piece clear of everything is taken in
 * its place, if there is one ({@link pastZones}). Of equally short ways, one that stays on the floor and out of the
 * walls is taken first, then the order of {@link settled}; the change log says so. Where neither tells them apart
 * the piece is "ambiguous". null when it overlaps nothing. `others` are the pieces
 * this one must yield to (earlier in source order — a deterministic mover order so a
 * pair never chases itself), each with the id the change log/report names it by.
 */
function computeOverlapPush(
  fr: BBox,
  others: RepairFootprint[],
  walls: RWall[],
  grid: number,
  own: OwnFrame | undefined,
  rotate: number,
  reading: WayReading,
  review?: PayOutline,
  /** What the piece covers of `fr`. */
  runs: readonly BBox[] = [fr],
):
  | { dx: number; dy: number; hitId: string; tie?: string }
  | { ambiguous: "on" | "level" | "tie"; hitId: string }
  | null {
  // A placed piece's boxes come without the error of their placing; what is worked out from them here
  // is rid of its own, so equal overlaps are equal in a turned component too.
  const exact = own ? tidy : (v: number): number => v;
  let worst: { other: RepairFootprint; area: number } | null = null;
  for (const other of others) {
    const over = rectOverlapAmounts(fr, other.rect);
    const [ox, oy] = [exact(over.ox), exact(over.oy)];
    if (ox <= 1 || oy <= 1) continue;
    const { reaches } = other;
    if (runs[0] !== fr && !runs.some((r) => rectsOverlap(r, other.rect))) continue;
    if (reaches && !runs.some((r) => reaches(r))) continue;
    const area = ox * oy;
    if (!worst || area > worst.area) worst = { other, area };
  }
  if (!worst) return null;
  const { id, rect, ord } = worst.other;
  const zones = [...reading.between(ord), ...reading.exits];
  const ways = waysOff(fr, rect, zones, grid, reading.pay);
  const fits = (w: Way): boolean => !hitsWall(shifted(fr, w), walls, review) && reading.onFloor(shifted(fr, w));
  const go = (way: Way, tie?: string) => {
    const w = pastZones(fr, way, ways, zones, walls, rotate, reading, fits(way));
    if (w === "tie") return { ambiguous: "tie" as const, hitId: id };
    const why = w.own ? tie : w.tie;
    return { dx: w.dx, dy: w.dy, hitId: id, ...(why ? { tie: why } : {}) };
  };
  // A root statement's tie is read on its own numbers, as it always was; a placed one's from its own origin.
  let best = shortestWays(
    ways.filter((w) => w.near),
    own ? SAME_MM : 0,
  );
  const fit = best.filter(fits);
  if (fit.length === 1 && best.length > 1) return go(fit[0]!, "took the one with floor to stand on");
  if (fit.length > 1) best = fit;
  const one = settled(fr, best, walls, rotate, reading);
  if (one) return go(one.way, one.tie);
  // Equally short, and nothing tells them apart. Where each of them is ruled out, a longer one may still be clear.
  if (fit.every((w) => zones.some((z) => rectsOverlap(shifted(fr, w), z)))) {
    // Where the piece stands is ruled out too, so "no move" is the answer only where no place is clear.
    const past = pastZones(fr, { dx: 0, dy: 0 }, ways, [fr], walls, rotate, reading, false);
    if (past === "tie") return { ambiguous: "tie", hitId: id };
    if (!past.own) return { dx: past.dx, dy: past.dy, hitId: id, ...(past.tie ? { tie: past.tie } : {}) };
  }
  const same =
    Math.abs(fr.x - rect.x) + Math.abs(fr.y - rect.y) + Math.abs(fr.w - rect.w) + Math.abs(fr.h - rect.h) <= 1;
  return { ambiguous: same ? "on" : "level", hitId: id };
}

// ---- the corrector ------------------------------------------------------------

const wallRef = (walls: readonly RWall[], key: WallKey): string => repairWall(wallOf(walls, key) ?? { id: key.wallId });

interface Fix {
  peer?: string;
  dx: number;
  dy: number;
  /** What was done, for the change log ("pushed clear of wall …"). */
  reason: string;
  /** What is wrong, for a report on a piece that cannot be rewritten ("penetrates …"). */
  problem: string;
}
/** A fault with no single answer: `ambiguous` is the advice for a piece repair *could*
 *  have moved, `problem` the bare fault for one it may not rewrite at all. */
interface Ambiguous {
  peer?: string;
  /** Is it reported because two clear ways are equally short? */
  equal?: true;
  ambiguous: string;
  problem: string;
}
type NextFix = Fix | Ambiguous | null;

/** The two reports on a fixture that stands off its wall. */
const TOO_FAR = "floats too far from any wall to snap automatically";
const NOT_AT_WALL = "is not against a wall";
/** How the report on a piece with two equally short clear ways ends. */
const TWO_WAYS = "two clear ways out are equally short — move it by hand";
/** What the change log adds to a move chosen between equals. */
const tied = (why: string | undefined): string => (why ? ` (two ways apart were equally short, ${why})` : "");

interface FixCtx {
  category: string;
  /** The piece's quarter-turn, which says where its back is: against a curved wall only the back counts. */
  rotate: number;
  /** Take the comparisons of the curves near a piece's back ({@link isAgainstWall}). */
  pay: (reads: number) => boolean;
  /** Pay for the steps of measuring a drawn L ({@link PayOutline}). */
  payOutline: (steps: number) => void;
  room?: BBox;
  /** The frame the piece's statement is written in, when a `place` carried it. The piece and every
   *  box and wall here are then measured from that instance's origin ({@link viewsOf}). */
  own?: OwnFrame;
  earlier: RepairFootprint[];
  walls: RWall[];
  landings: BBox[];
  swingHits: () => DoorSwing[] | null;
  takeSwing: TakeSteps;
  review?: PayOutline;
  grid: number;
  /** The storey's stair floor ({@link onStairZones}); absent on a storey with no stair. */
  stairs?: readonly StairZone[];
  /** What the piece covers, for one that leaves part of its box open ({@link drawnRuns}). A fault is read on
   *  these; the move that clears it takes the whole box. */
  runs?: readonly BBox[];
  /** Is a footprint clear of every other piece and inside the piece's room? Breaks a snap tie. */
  isFreeAt?: (r: BBox) => boolean;
  /** What the choice between the ways out reads; absent when only the fault is asked for. */
  ways?: WayReading;
}

/**
 * The single highest-priority fix for a piece at rect `fr`, in order: out of a wall,
 * into its declared room, off an overlapping neighbour, out of a doorway, out of a door's
 * swing, off a stair, then (for a wall-fixture) snapped to a wall.
 *
 * It is also the *diagnosis*: every branch carries a `problem` phrase, so a piece whose
 * position repair may not rewrite is reported with exactly the fault the mover would
 * have corrected — one priority list behind both the change log and the report.
 */
function nextFix(fr: BBox, ctx: FixCtx, checkedWalls = false): NextFix {
  const runs = ctx.runs ?? [fr];
  const drawn = ctx.runs && { runs: ctx.runs, pay: ctx.payOutline };
  const wall = checkedWalls ? null : computeWallPush(fr, ctx.walls, ctx.grid, drawn);
  if (wall === "ambiguous")
    return { ambiguous: "is centred on a wall — move it onto one side, then re-run", problem: "straddles a wall" };
  if (wall && "angled" in wall)
    return {
      ambiguous: wall.curved
        ? `penetrates the curved wall "${echoName(wall.angled)}" — clearing it is a move along that wall's radius, which is neither plan axis; move it by hand`
        : `penetrates the angled wall "${echoName(wall.angled)}" — clearing it is a move along that wall's normal, which is neither plan axis; move it by hand`,
      problem: `penetrates wall "${echoName(wall.angled)}"`,
    };
  if (wall)
    return {
      dx: wall.dx,
      dy: wall.dy,
      reason: `pushed clear of ${wallRef(ctx.walls, wall)}`,
      problem: `penetrates ${wallRef(ctx.walls, wall)}`,
    };

  if (ctx.room) {
    const wr = computeWrongRoomPush(fr, ctx.room, ctx.grid, ctx.own);
    if (wr)
      return {
        dx: wr.dx,
        dy: wr.dy,
        reason: "moved into its declared room",
        problem: "sits outside its declared room",
      };
    // Not inside, and no move puts it inside — the piece is bigger than the room, or the
    // only fit is the position it already has. Report it: the mover returning `null` here
    // is exactly how a flagged piece would go silent (`test/repair-coverage.test.ts`).
    if (!rectInRoomBox(fr, ctx.room))
      return {
        ambiguous: "is too big for its declared room — resize it, or correct the `in <roomId>`",
        problem: "sits outside its declared room",
      };
  }

  const ways = ctx.ways ?? diagnosis(ctx.review);
  const over = computeOverlapPush(fr, ctx.earlier, ctx.walls, ctx.grid, ctx.own, ctx.rotate, ways, ctx.review, runs);
  if (over && "ambiguous" in over)
    return {
      ambiguous:
        over.ambiguous === "on"
          ? `sits exactly on "${echoName(over.hitId)}" — separate them manually`
          : `overlaps "${echoName(over.hitId)}", and ${over.ambiguous === "tie" ? TWO_WAYS : "two ways off it are equally short — move it by hand"}`,
      problem: `overlaps "${echoName(over.hitId)}"`,
      peer: over.hitId,
      ...(over.ambiguous === "tie" ? { equal: true as const } : {}),
    };
  if (over)
    return {
      dx: over.dx,
      dy: over.dy,
      reason: `separated from an overlapping piece${tied(over.tie)}`,
      problem: `overlaps "${echoName(over.hitId)}"`,
      peer: over.hitId,
    };

  const landings = ctx.runs ? ctx.landings.filter((l) => runs.some((r) => rectsOverlap(r, l))) : ctx.landings;
  const door = computeDoorwayPush(fr, landings, ctx.walls, ctx.grid, ctx.rotate, ways, ctx.review);
  if (door === "tie")
    return {
      ambiguous: `blocks the clear approach through a door, and ${TWO_WAYS}`,
      problem: "blocks the clear approach through a door",
      equal: true,
    };
  if (door === "ambiguous")
    return {
      ambiguous: "sits centred in a doorway — move it aside manually",
      problem: "blocks the clear approach through a door",
    };
  if (door)
    return {
      dx: door.dx,
      dy: door.dy,
      reason: `cleared the doorway approach${tied(door.tie)}`,
      problem: "blocks the clear approach through a door",
    };

  const swing = computeSwingPush(fr, ctx.swingHits(), ctx.walls, ctx.grid, ctx.takeSwing, ctx.rotate, ways, ctx.review);
  if (swing === "tie")
    return {
      ambiguous: `sits in a door's swing, and ${TWO_WAYS}`,
      problem: "sits in a door's swing",
      equal: true,
    };
  if (swing === "fine-grid")
    return {
      ambiguous: "sits in a door's swing — the grid is too fine to write back exactly. Move the piece manually.",
      problem: "sits in a door's swing on a grid too fine to write back exactly",
    };
  if (swing === "ambiguous")
    return {
      ambiguous: "sits in a door's swing with no clear way out — move it manually",
      problem: "sits in a door's swing",
    };
  if (swing && swing !== "unchecked")
    return {
      dx: swing.dx,
      dy: swing.dy,
      reason: `moved out of a door's swing${tied(swing.tie)}`,
      problem: "sits in a door's swing",
    };

  // Off a stair's flight or the landings it owes, as `W_FURNITURE_ON_STAIR` reads them (the
  // flight only where headroom is short, a landing only for a body-layer piece): a piece there
  // cuts the stair, so on a multi-storey plan the storeys it joins. Clearing it is the one
  // connectivity repair a furniture mover can make; a missing door is `arch suggest`'s.
  // A stair with no single clean way off does not end the list: the snap below may still have
  // a move for a wall fixture standing on it, and is tried first; only when it has none is the
  // stair reported.
  let stairStuck: Ambiguous | null = null;
  if (ctx.stairs && ctx.stairs.length > 0) {
    const zones = ctx.stairs.filter((z) => zoneReads(z, ctx.category)).map((z) => z.rect);
    const stands = !ctx.runs || zones.some((z) => runs.some((r) => rectsOverlap(r, z)));
    const off = stands ? computeZonesPush(fr, zones, ctx.walls, ctx.grid, ctx.review) : null;
    if (off === "ambiguous")
      stairStuck = {
        ambiguous: "stands on a stair with two equally short ways off it — move it aside manually",
        problem: STAIR_PROBLEM,
      };
    else if (off === "blocked")
      stairStuck = {
        ambiguous: "stands on a stair, and every axis move off it runs into a wall — move it by hand",
        problem: STAIR_PROBLEM,
      };
    else if (off) return { dx: off.dx, dy: off.dy, reason: STAIR_REASON, problem: STAIR_PROBLEM };
  }

  if (
    requiresWall(ctx.category) &&
    !isAgainstWall(fr, ctx.walls, DEFAULT_RULESET.fixtureWallTolMm, undefined, ctx.rotate, ctx.pay)
  ) {
    const snap = computeFloatingSnap(fr, ctx.walls, ctx.grid, ctx.category, ctx.isFreeAt);
    if (snap === "too-far")
      return (
        stairStuck ?? {
          ambiguous: TOO_FAR,
          problem: NOT_AT_WALL,
        }
      );
    if (snap)
      return {
        dx: snap.dx,
        dy: snap.dy,
        reason: snap.tie
          ? `snapped against the nearest wall (the walls on its ${snap.tie.edges.join("/")} side were equally near; ${snap.tie.words})`
          : "snapped against the nearest wall",
        problem: NOT_AT_WALL,
      };
  }
  // An exhausted swing allowance must not prevent a stair move or wall snap.
  if (!stairStuck && swing === "unchecked")
    return {
      ambiguous: "the door swing check reached its work limit — check the placement manually",
      problem: "could not be checked against door swings within the work limit",
    };
  return stairStuck;
}

/** The change-log words for a move off a stair, and the fault, stated once: the pass reads the
 *  reason back to check that a piece it gave it to really ended off the stair. */
const STAIR_REASON = "moved off the stair's flight or landing";
const STAIR_PROBLEM = "stands on a stair's flight or landing";
/** The note for a piece whose move off a stair a later fix undid. */
const STAIR_UNDONE = "every way off it that repair found ran into another fault (a wall, a doorway, another piece)";

/**
 * The orientation verdict for a fixture standing at `fr` with quarter-turn `rotate`:
 * the turn that puts its back on the wall it stands against (in a corner, the one
 * {@link wallChoiceOrder} picks among the nearest faces), a message when no `rotate` can
 * do it (its size runs the wrong way), or null when nothing is wrong. Shared by the
 * orientation pass and the final report, so a fixture repair may not turn is described
 * with the same geometry that would have turned it.
 */
function orientationVerdict(
  fr: BBox,
  category: string,
  rotate: number,
  walls: RWall[],
  /** The storey's polygon rooms: a piece standing in one is not judged, as lint does not. */
  polyRooms: readonly RRoom[],
  /** Given when the statement states its turn with `facing`, so no `rotate` may be written: the
   *  number a `rotate` in that statement would need for a turn on the plan. */
  faced: ((rotate: number) => number) | undefined,
  /** What {@link servedFault} reads, in the frame of `fr`. */
  serving: () => ServingWalls,
  /** The statement declares a `clear` zone, which a turn would carry to another side. */
  zoned: boolean,
  /** The clauses that stand the piece with its back on one of these sides once its width and depth are swapped. */
  swapped: (sides: readonly RectEdge[]) => string | null,
): { to: number; reason: string; problem: string } | Ambiguous | null {
  if (!orientationMatters(category)) return null;
  // A POLYGON room has no north/south/east/west sides: `W_FIXTURE_BACK_TO_ROOM` declines a piece
  // whose centre stands in one (`lint/rules/furniture.ts`), and so does repair.
  const cx = fr.x + fr.w / 2;
  const cy = fr.y + fr.h / 2;
  if (polyRooms.some((r) => r.poly !== undefined && pointInPolygon(cx, cy, r.poly))) return null;
  const backing = wallBackedEdges(fr, walls, DEFAULT_RULESET.fixtureWallTolMm);
  if (servedAtBack(category)) {
    const wrong = servedFault(fr, rotate, backing, serving);
    if (wrong === null) return null;
    const { at, across, end, to, through, window } = wrong;
    const problem = across
      ? `is drawn across its size, with ${end ? "only an end of it at " : ""}the wall on its ${at.join("/")} side`
      : `has the side visitors come to at the wall on its ${at.join("/")} side`;
    const by = (why: string): Ambiguous => ({ ambiguous: `${problem}, ${why}`, problem });
    if (to === null)
      return by(
        `${end ? "which does not say how it stands" : "with a wall on each long side"}: give it the \`rotate\` that puts its staff side where the staff stand`,
      );
    if (faced) return by(`and its turn is stated by \`facing\` — replace it with \`rotate ${faced(to)}\``);
    if (window)
      return by(
        `at an outside window people may be served through — turn it by hand${across ? ", to the window or to the room" : " if they are not"}`,
      );
    if (zoned) return by("and its `clear` zones would turn with it — turn it by hand and check them");
    const reason = `turned so ${through ? "it serves people through the wall" : "its staff side is at the wall"}`;
    return { to, reason, problem };
  }
  if (backing[backEdgeForRotate(rotate)] !== null) return null; // already facing its wall
  const walled = backedEdgeList(backing);
  if (walled.length === 0) return null; // floats against nothing — the mover pass owns that
  // Narrow by the footprint's aspect, exactly as the lint fix does: a 400×700 WC can
  // only back onto a horizontal edge, so a corner often has one valid answer after all.
  const shape = backCandidateEdges({ w: fr.w, h: fr.h }, defaultFootprint(category));
  const targets = walled.filter((e) => shape.includes(e));
  const problem = `has its back to the room (the wall is on its ${walled.join("/")} side)`;
  if (targets.length === 0) {
    // No walled edge can be its back. A piece whose drawn front is off the wall too stands
    // side-on or end-on to it (a bed lengthwise along it): a layout, not a back turned to the
    // room, and `W_FIXTURE_BACK_TO_ROOM` declines it (PS2.50) unless its back must reach any wall
    // it touches. Read the same way here, so repair reports exactly what lint flags.
    const front = backEdgeForRotate(rotate + 180);
    if (!backsOntoWall(category) && !walled.includes(front)) return null;
    return {
      ambiguous: `has its back to the room, and its \`size\` puts its depth along the wall on its ${walled.join(
        "/",
      )} side, so no \`rotate\` backs it onto that wall without squashing its symbol — ${
        faced ? "swap W and H in `size`, and place it by hand" : (swapped(walled) ?? NO_SWAP)
      }`,
      problem,
    };
  }
  // A corner (or a square piece between walls): more than one wall it could back onto. Take
  // the nearest wall FACE by the gap between that edge of the piece and the face of the solid
  // behind it ({@link innerFaceOfRoomEdge}, the plane `W_FURNITURE_WALL_COLLISION` measures),
  // then {@link wallChoiceOrder}. The rotation is written into the source and logged with the
  // rule that chose it, for the author to review (ADR 0006); `lint` still attaches no
  // machine-applicable fix here, because a choice is not a proof (ADR 0011).
  let target = targets[0]!;
  if (targets.length > 1) {
    const gap = (e: RectEdge): number => {
      const face = innerFaceOfRoomEdge(fr, e, walls, DEFAULT_RULESET.fixtureWallTolMm);
      const at = e === "top" ? fr.y : e === "bottom" ? fr.y + fr.h : e === "left" ? fr.x : fr.x + fr.w;
      return face === null ? Infinity : Math.abs(face - at);
    };
    const gaps = targets.map((e) => ({ e, gap: gap(e) }));
    let min = gaps[0]!.gap;
    for (const g of gaps) if (g.gap < min) min = g.gap;
    const near = gaps.filter((g) => Math.abs(g.gap - min) <= 1e-6).map(({ e }) => e);
    const choice = (e: RectEdge): WallChoice => ({ wallId: backing[e]!.wallId, index: backing[e]!.index, edge: e });
    const { pick, words } = chooseWall(
      near.map(choice),
      () => true,
      () => true,
      walls,
      (a, b) => a.edge === b.edge,
    );
    target = pick.edge;
    const to = rotateForBackEdge(target);
    if (to === rotate) return null;
    const how = near.length === 1 ? "took the nearest wall face" : `their faces were equally near; ${words}`;
    if (faced) return facedTurn(target, problem, faced);
    return {
      to,
      reason: `turned to put its back against the wall on its ${target} side (walls on its ${targets.join("/")} side; ${how})`,
      problem,
    };
  }
  const to = rotateForBackEdge(target);
  if (to === rotate) return null;
  if (faced) return facedTurn(target, problem, faced);
  return {
    to,
    reason: `turned to put its back against the wall on its ${target} side`,
    problem,
  };
}

/** The advice where none of the places tried takes the piece with its width and depth swapped: other places are not read. */
const NO_SWAP =
  "swap W and H in `size` and find it a place by hand: with them swapped, none of the places tried along that wall is clear";
/** The advice where the allowance ran out before every place was tried. */
const SWAP_UNREAD =
  "swap W and H in `size` and find it a place by hand: the search for a clear place along that wall reached its work limit before it finished";

/** A piece whose turn `facing <id>` states (ADR 0029 §3) takes no `rotate`: writing one would
 *  state the turn twice (`E_FACING_CONFLICT`), so the turn is reported, as lint offers no fix. */
const facedTurn = (target: RectEdge, problem: string, own: (rotate: number) => number): Ambiguous => ({
  ambiguous: `has its back to the room, and its turn is stated by \`facing\` — point the \`facing\` at something on its ${target} side, or replace it with \`rotate ${own(rotateForBackEdge(target))}\``,
  problem,
});

// ---- statement scan: every furniture statement, however deeply nested ----------

/** The innermost expansion construct a furniture statement sits inside. */
interface Enclosure {
  /** How to name it in a report ("a `for` statement"). */
  what: string;
  line: number;
}

/** One furniture *statement* in repair's private AST clone. */
interface Site {
  f: FurnitureNode;
  /** Id the change log/report names this statement by. */
  id: string;
  enc: Enclosure | null;
}

/**
 * Every furniture statement in the plan, in source order — including the ones inside
 * `for` / `while` / `if` bodies and component definitions, which a top-level-only scan
 * silently skipped (the bug this walk exists to kill). A component body is walked once
 * however many times it is instantiated: the *instance count* comes from the resolved
 * IR, so one statement is one site no matter how many pieces it draws.
 */
function collectSites(plan: PlanNode): Site[] {
  const out: Site[] = [];
  let counter = 0;
  const seen = new Set<ComponentDef>();
  const walk = (body: Statement[], enc: Enclosure | null, depth: number): void => {
    if (depth > MAX_WALK_DEPTH) return;
    for (const st of body) {
      switch (st.kind) {
        case "furniture": {
          const f = st as FurnitureNode;
          out.push({ f, id: f.id || `${f.category}#${++counter}`, enc });
          break;
        }
        case "for":
          walk(st.body, { what: "a `for` statement", line: st.line }, depth + 1);
          break;
        // A storey. Its body is where a multi-storey plan's furniture actually lives, so
        // NOT recursing here would silently skip every piece above the ground floor (the
        // exact class of bug this walk exists to kill). A level is not an expansion
        // construct — one statement is still one drawn piece — so no `Enclosure` is
        // pushed: `repair` can rewrite an `at`/`inset` inside a level in place.
        case "level":
          walk(st.body, enc, depth + 1);
          break;
        // A wing/department grouping. Like a level it is NOT an expansion construct — one
        // statement inside it is still one drawn piece — so no `Enclosure` is pushed and
        // `repair` can rewrite an `at`/`inset` inside a zone in place. Failing to recurse
        // here would silently skip every fixture in a zoned plan, which the repair-coverage
        // postcondition (`test/repair-coverage.test.ts`) forbids.
        case "zone":
          walk(st.body, enc, depth + 1);
          break;
        case "while":
          walk(st.body, { what: "a `while` statement", line: st.line }, depth + 1);
          break;
        case "if": {
          const e: Enclosure = { what: "an `if` statement", line: st.line };
          walk(st.then, e, depth + 1);
          if (st.else) walk(st.else, e, depth + 1);
          break;
        }
        case "instance": {
          const def = plan.components.get(st.name);
          if (def && !seen.has(def)) {
            seen.add(def);
            walk(def.body, { what: `component "${st.name}"`, line: def.line }, depth + 1);
          }
          break;
        }
        // A `place`d instance. Same shape as a bare call — ONE statement can draw N
        // pieces, so the body is walked once and every site inside it is enclosed, which
        // is what turns a would-be rewrite into an `unresolved` entry instead of an edit
        // that silently moves every instance. Drawn once, it is rewritten, in the
        // component's own frame ({@link ownFramesOf}).
        case "place": {
          const def = plan.components.get(st.name);
          if (def && !seen.has(def)) {
            seen.add(def);
            walk(def.body, { what: `component "${st.name}" (placed as "${st.alias}")`, line: def.line }, depth + 1);
          }
          break;
        }
        default:
          break;
      }
    }
  };
  walk(plan.body, null, 0);
  return out;
}

const spanKey = (s: Span | undefined): string => (s ? `${s.start}:${s.end}` : "");

/** Key linking a furniture statement to its resolved instances. The UTF-16 span alone
 *  could collide with a node linked in from another module (whose offsets are that
 *  file's), so the category joins it. */
const instKey = (span: Span | undefined, category: string): string => `${spanKey(span)}|${category}`;

// ---- a statement inside a `place`d component: its own frame --------------------

/** The frame a statement's numbers are written in, when it is not the plan's. */
interface OwnFrame {
  /** The component's own frame → the plan, and back. */
  toPlan: Frame;
  toOwn: Frame;
  /** The instance path (`west.inner`), which namespaces the ids inside it. */
  path: string;
  component: string;
}

/** A box measured from an instance's origin along the plan's axes ({@link viewsOf}), in the
 *  instance's own frame: what its statements would write. */
function ownRect(own: OwnFrame, b: BBox): BBox {
  const { at, size } = transformRect({ ...own.toOwn, tx: 0, ty: 0 }, b, b);
  return { x: tidy(at.x), y: tidy(at.y), ...size };
}

/** The own frames of a storey's instances: the ones its elements were carried through, so a corner
 *  sent there and back is the corner `resolve` will put the piece at. */
function ownFramesOf(ir: ResolvedPlan): Map<string, OwnFrame> {
  const out = new Map<string, OwnFrame>();
  for (const i of ir.instances ?? []) {
    const toPlan = makeFrame({
      origin: i.at,
      rotate: i.rotate,
      ...(i.mirror ? { mirror: i.mirror } : {}),
      prefix: "",
      component: i.component,
    });
    out.set(i.name, { toPlan, toOwn: inverse(toPlan), path: i.name, component: i.component });
  }
  return out;
}

/** The walls each instance's statements can see (its own and its nested instances'), in its frame. */
function ownWallsOf(walls: readonly RWall[], frames: ReadonlyMap<string, OwnFrame>): Map<string, RWall[]> {
  const out = new Map<string, RWall[]>();
  for (const w of walls) {
    for (let path = w._instance ?? ""; path !== ""; path = path.slice(0, Math.max(0, path.lastIndexOf(".")))) {
      const own = frames.get(path);
      const local = own && tryTransformElement(own.toOwn, w);
      if (!local || typeof local === "string") continue;
      const list = out.get(path);
      if (list) list.push(local as RWall);
      else out.set(path, [local as RWall]);
    }
  }
  // Already in the frame; what is left to do is to take the error of the way there off.
  for (const [path, list] of out) out.set(path, viewFrom({ x: 0, y: 0 }).walls(list));
  return out;
}

/** A quarter-turn on the plan as the statement writes it. */
const ownDeg = (own: OwnFrame | undefined, deg: number): number => (own ? transformDeg(own.toOwn, deg) : deg);

/** The words the change log adds when the number written is not the plan's. */
const inOwnFrame = (own: OwnFrame): string =>
  `written in the coordinates of component "${own.component}", placed as "${own.path}"`;

// ---- room-anchored placement: re-expressing a move as an `inset` ---------------

/** One axis of a room-anchored placement: `coord = base + coef * inset`
 *  (`coef === 0` ⇒ the axis is centred, so no `inset` can move it). */
interface InsetAxis {
  base: number;
  coef: -1 | 0 | 1;
}

/** How a `furniture … in <room> centered|anchor …` statement turns an `inset` into a
 *  footprint corner — the resolver's arithmetic, inverted so repair can solve for the
 *  `inset` a move needs. */
interface PlaceModel {
  roomId: string;
  /** null for `centered` — it anchors no edge, so there is no `inset` to rewrite. */
  anchor: FurnitureAnchor | null;
  inset: number;
  flush: boolean;
  x: InsetAxis;
  y: InsetAxis;
}

/**
 * Model the resolver's room-anchored placement (`placeInRoom` in
 * `elements/furniture.ts`) as one linear axis pair. It reads the anchored edges from
 * the shared {@link ANCHOR_BACK_EDGES} table and, for `flush`, the backing wall's inner
 * face from {@link innerFaceOfRoomEdge} — the very functions resolve uses — so the
 * inverse can never drift from the forward computation. `flush` is therefore honoured
 * in its own reference frame: an `inset` rewritten on a flush placement still measures
 * from the plaster.
 */
function placeModel(
  place: FurniturePlace,
  roomId: string,
  room: BBox,
  w: number,
  h: number,
  inset: number,
  walls: RWall[],
  gap: SegmentGap | undefined,
): PlaceModel {
  const flush = place.flush === true;
  const cx = room.x + room.w / 2;
  const cy = room.y + room.h / 2;
  if (place.mode === "centered") {
    return {
      roomId,
      anchor: null,
      inset,
      flush,
      x: { base: cx - w / 2, coef: 0 },
      y: { base: cy - h / 2, coef: 0 },
    };
  }
  const a = place.anchor;
  const face = (e: RectEdge): number | null =>
    flush && ANCHOR_BACK_EDGES[a].includes(e)
      ? innerFaceOfRoomEdge(room, e, walls, FIXTURE_WALL_TOL_MM, undefined, gap)
      : null;
  let x: InsetAxis;
  if (a === "top-left" || a === "left" || a === "bottom-left") x = { base: face("left") ?? room.x, coef: 1 };
  else if (a === "top-right" || a === "right" || a === "bottom-right")
    x = { base: (face("right") ?? room.x + room.w) - w, coef: -1 };
  else x = { base: cx - w / 2, coef: 0 };
  let y: InsetAxis;
  if (a === "top-left" || a === "top" || a === "top-right") y = { base: face("top") ?? room.y, coef: 1 };
  else if (a === "bottom-left" || a === "bottom" || a === "bottom-right")
    y = { base: (face("bottom") ?? room.y + room.h) - h, coef: -1 };
  else y = { base: cy - h / 2, coef: 0 };
  return { roomId, anchor: a, inset, flush, x, y };
}

/**
 * The `inset` that puts an anchored piece's corner exactly at `target`, or null when no
 * single `inset` can (the two anchored axes need different values, the move runs along a
 * centred axis, or it would need a negative inset — i.e. a position outside the room
 * edge). One `inset` serves both axes of a corner anchor, which is exactly why an
 * arbitrary move often is *not* expressible — the caller then rewrites the whole
 * placement rather than pretend.
 *
 * The candidate is verified by running the placement forward through the same grid snap
 * `resolve` applies, so a rewrite either reproduces the repaired position byte-for-byte
 * or is rejected.
 */
function insetForTarget(
  place: PlaceModel,
  target: { x: number; y: number },
  snap: (v: number) => number,
  /** How far a coordinate may be out: a target carried into a component's frame is not exact. */
  tol = 0,
): number | null {
  let want: number | null = null;
  const axes: Array<[InsetAxis, number]> = [
    [place.x, target.x],
    [place.y, target.y],
  ];
  for (const [ax, t] of axes) {
    if (ax.coef === 0) continue;
    const i = (t - ax.base) / ax.coef;
    if (want === null) want = i;
    else if (Math.abs(want - i) > tol) return null;
  }
  if (want === null || want < -tol) return null;
  for (const [ax, t] of axes) if (Math.abs(snap(ax.base + ax.coef * want) - t) > tol) return null;
  return Math.max(0, want);
}

// ---- pieces --------------------------------------------------------------------

/**
 * Why repair may not rewrite a statement's position. `null` ⇒ it can (a movable piece);
 * anything else is the sentence appended to the fault when reporting it, so a declined
 * piece says both *what* is wrong and *why it was left alone*.
 */
type Blocked = string | null;

interface Piece {
  site: Site;
  f: FurnitureNode;
  id: string;
  /** Position in the resolved element order — the mover order overlap separation uses. */
  ord: number;
  orig: { x: number; y: number };
  cur: { x: number; y: number };
  w: number;
  h: number;
  /** Resolved quarter-turn (an anchor-derived rotation included), on the plan. */
  rotate: number;
  /** The frame the statement is written in, when a `place` carried it. Everything else here is on
   *  the plan, `place` excepted. */
  own?: OwnFrame;
  /** Set when the resolver derived the rotation rather than the author writing it. */
  rotateDerived: boolean;
  room?: BBox;
  /** Present for a `in <room> …` piece — how to re-express a move as an `inset`, in the frame the
   *  statement is written in. */
  place?: PlaceModel;
  /** Every position this piece has held in this pass, oldest first — the `"x,y"` keys.
   *  Ordered, not a set, because a repeat has to yield the CYCLE (the stretch from the
   *  first sighting on) and not merely the fact that one exists. */
  trail: string[];
  reasons: string[];
  stuck: boolean;
  /** Set by the orientation pass: the quarter-turn before/after, and why. */
  turn?: { from: number; to: number; reason: string };
  /** A cycle note held back until the pass knows whether a move off a stair stands: a piece
   *  parked back on the stair is put where it was, and the cycle note would then misstate it. */
  heldNote?: string;
}

/** Anything the arrangement must respect: a live movable piece or a fixed obstacle. */
interface Occupant {
  ord: number;
  /**
   * How a report names this piece: the *statement* id for a movable piece (what the
   * change log has always used), the **resolved** id for one inside a `place`d component
   * (`u.b`) and for one repair may not rewrite —
   * a scripted statement draws several pieces, and only the resolved id (the one `lint`
   * and `describe` print) says which of them is meant.
   */
  id: string;
  /** The resolved id, used when naming this piece inside another's message. */
  ref: string;
  category: string;
  span?: Span;
  /** Resolved rect — the live one when `piece` is set. */
  rect: BBox;
  poly?: readonly Point[];
  /** Each front of a piece drawn from its back line. */
  fronts?: readonly RFurniture[];
  rotate: number;
  /** What an L-sofa covers of its box at a place ({@link runsReader}); absent for any other piece. */
  drawn?: RunsAt;
  room?: BBox;
  piece?: Piece;
  /** Why this occupant is not movable (unset for a movable piece). */
  blocked?: string;
}

const rectOfPiece = (p: Piece): BBox => ({ x: p.cur.x, y: p.cur.y, w: p.w, h: p.h });
const rectOfOccupant = (o: Occupant): BBox => (o.piece ? rectOfPiece(o.piece) : o.rect);

type RunsAt = (r: BBox) => ReturnType<typeof drawnRuns>;

/** Reads the two runs of a drawn L ({@link drawnRuns}) with its box at `r`, kept until it is asked for another
 *  place. `undefined` for a piece that covers its box, so a pair without an L asks nothing of either piece. */
function runsReader(f: SymbolPiece): RunsAt | undefined {
  if (f.poly || !drawsRuns(f.category)) return undefined;
  let last: { r: BBox; runs: ReturnType<RunsAt> } | undefined;
  return (r) => {
    if (!last || last.r.x !== r.x || last.r.y !== r.y || last.r.w !== r.w || last.r.h !== r.h)
      last = { r: { ...r }, runs: drawnRuns({ ...f, at: { x: r.x, y: r.y }, size: { w: r.w, h: r.h } }) };
    return last.runs;
  };
}

/** Does `o` reach into a rectangle of `view`? `undefined` where its box is what it covers. */
function reachesOf(o: Occupant, view: OriginView, pay: PayOutline): ((r: BBox) => boolean) | undefined {
  const { poly } = o;
  if (poly) return (r) => outlineIn(poly, r, pay, view) !== null;
  const runs = o.drawn?.(view.rect(rectOfOccupant(o)));
  return runs && ((r) => runs.some((run) => rectsOverlap(run, r)));
}

/** A walk the furniture was moved into: the room or route it leads to, and its width before and after. */
interface Pinch {
  id: string;
  from: number;
  to: number;
}
type Walks = Pick<CirculationModel, "rooms" | "routes"> | null;

/** The first room/route whose entrance walk answers to `worse`, in the model's order. A walk that is not there is 0 wide. */
function firstWalk(before: Walks, after: Walks, worse: (from: number, to: number) => boolean): Pinch | null {
  const first = (was: ReadonlyMap<string, number>, is: ReadonlyMap<string, number>): Pinch | null => {
    for (const id of new Set([...was.keys(), ...is.keys()])) {
      const from = was.get(id) ?? 0;
      const to = is.get(id) ?? 0;
      if (worse(from, to)) return { id, from, to };
    }
    return null;
  };
  const key = (rt: { fromRoomId: string; toRoomId: string }): string => `${rt.fromRoomId}→${rt.toRoomId}`;
  const rooms = (m: Walks) => new Map((m?.rooms ?? []).map((r) => [r.roomId, r.bottleneckClearWidthMm]));
  const routes = (m: Walks) => new Map((m?.routes ?? []).map((rt) => [key(rt), rt.bottleneckClearWidthMm]));
  return first(rooms(before), rooms(after)) ?? first(routes(before), routes(after));
}

/**
 * Circulation guard (ADR 0006/0008): the id of the first room/route whose entrance
 * walk `after` a candidate move would squeeze below `min` mm **when it wasn't already
 * below** `before`, or null when the move pinches nothing new. Unreachable ⇒ a bottleneck of 0, so blocking the
 * entrance or a room counts as a new pinch. A walk that was short already may get narrower on the way to a place
 * that leaves it clear, so that is asked once, of the finished arrangement ({@link firstNarrowed}).
 */
const firstNewPinch = (before: Walks, after: Walks, min: number): string | null =>
  firstWalk(before, after, (from, to) => to < min && from >= min)?.id ?? null;

/** The first walk below `min` in the arrangement a pass reached and narrower there than in the one it was given:
 *  repair never regresses a walk it can measure. */
const firstNarrowed = (before: Walks, after: Walks, min: number): Pinch | null =>
  firstWalk(before, after, (from, to) => to < min && to < from);

/** A refusal describes one proposal. Keep its kind until the final draft is known. */
interface Refusal {
  reason: string;
  refused: RepairChange["kind"];
  /** What refused it, apart from the advice, for the report on a piece that stopped there. */
  stop?: string;
  /** Where the piece stood when its move was refused: `stop` explains its final place only while it stands there. */
  stood?: Point;
  /** The remaining disagreement when just one part of a shared edit stands. */
  afterTurn?: string;
}
/** A neighbour diagnosed while the proposed move was still on the floor. */
interface PairNote {
  reason: string;
  peer?: string;
  /** Were two clear ways equally short? */
  equal?: true;
  blocked?: string;
}
type NoteReason = string | Refusal | PairNote;
/** What a trial move changed or read. A walk or a snap tie reads the whole floor. */
type TrialStep = "moved" | "layout" | { peer: string };
/** How the note of a refused move ends. */
const LEFT_IN_PLACE = " — left in place; adjust manually";
/** A move refused because of `stop`, from where the piece `stood`. */
const heldPosition = (stop: string, reason = stop, stood?: Point): Refusal => ({
  reason,
  refused: "moved",
  stop,
  ...(stood ? { stood: { x: stood.x, y: stood.y } } : {}),
});
const leftInPlace = (stop: string, stood?: Point): Refusal => heldPosition(stop, `${stop}${LEFT_IN_PLACE}`, stood);

/** Pieces held where a run found them, keyed `${level}|${resolved id}`. */
type Pins = Map<string, Refusal>;

/** One hard conflict: the resolved ids it involves, and how to say a move would cause it. */
export interface HardConflict {
  refs: string[];
  /** The clause after "would", told from the side of the piece `ref`. */
  would: (ref: string) => string;
  /** For one a stool is in: the islands whose stools are, and the key of the same thing between the worktops themselves. */
  seats?: { of: string[]; top: string };
}

/** A vehicle door, whose approach `W_DOORWAY_BLOCKED` does not read (PS2.65). */
const isGarageDoor = (d: RDoor | ROpening): boolean => d.kind === "door" && d.doorKind === "garage";

/** Made out here: a conflict is kept between trials, and a callback made beside a view or the openings
 *  read through one would keep them with it (as `inSwing` in {@link hardConflictsOf} is apart too). */
const intoWall =
  (walls: RWall[], wallId: string, take: TakeSteps, stool = false) =>
  () =>
    `${stool ? "leave a stool of it in" : "push it into"} ${take(walls.length) ? wallRef(walls, { wallId }) : "a wall"}`;

/**
 * Every **hard conflict** in one storey's arrangement, keyed by the identities involved —
 * the faults `repair` exists to clear, each decided by the predicate its lint rule calls,
 * so a key the input lacks is a lint warning the input lacks:
 *
 *   * `overlap|a|b` — two pieces that can collide ({@link collidesInPlan}) overlapping (`W_FURNITURE_OVERLAP`);
 *   * `column|c|a` — a piece drawn into column `c` ({@link intoColumn}; the same code);
 *   * `wall|a` — a piece into a wall solid past the slack (`W_FURNITURE_WALL_COLLISION`);
 *   * `doorway|d|a` — a piece in door or cased opening `d`'s clear landing (`W_DOORWAY_BLOCKED`;
 *     an opening wider than a doorway only while it is blocked, `openingBlock`);
 *   * `swing|d|a` — a piece in door `d`'s swing, with clearance (`W_SWING_OBSTRUCTED`);
 *   * `stair|s|a` — a piece on stair `s`'s flight or a landing it owes, as
 *     `W_FURNITURE_ON_STAIR` reads it ({@link onStairZones}, {@link zoneReads}); only when the
 *     caller passes the storey's stair floor (repair does, `finish`/`furnish` do not: their own
 *     lint comparison already refuses a new `W_FURNITURE_ON_STAIR`).
 *
 * Each stool an island places has a key of its own in each of these, its island's id with `#` and its number, and a
 * piece of a seated island says which wall it is in: an island's worktop out of one wall with its stools into the
 * next is no better for it.
 *
 * `test/helpers/repair-conflicts.ts` re-derives the same census from the lint side, independently.
 */
function hardConflictsOf(
  furniture: RFurniture[],
  walls: RWall[],
  doors: RDoor[],
  cased: ROpening[],
  stairs: readonly StairZone[],
  columns: readonly ColumnPart[],
  /** Is the footprint in the reach-in closet the door or opening leads into, where it blocks no one? */
  stored: (c: RDoor | ROpening, r: BBox) => boolean,
  /** What each piece's comparisons are made on ({@link viewsOf}). */
  viewOf: ReturnType<typeof viewsOf>,
  pay: PayOutline,
  /** The storey, for the answers `pay` keeps. */
  level: string,
): Map<string, HardConflict> {
  const out = new Map<string, HardConflict>();
  /** `ask`, once a run: what the conflict `k` joins is an outline and another thing repair does not move. */
  const once = (k: string, ask: () => boolean): boolean => {
    const key = `${level}|${k}`;
    const was = pay.known.get(key) ?? ask();
    pay.known.set(key, was);
    return was;
  };
  const rect = (f: RFurniture): BBox => ({ x: f.at.x, y: f.at.y, w: f.size.w, h: f.size.h });
  /** What a piece covers: its box, or the two runs of a drawn L. */
  const bodies = (f: RFurniture): readonly BBox[] => drawnRuns(f) ?? [rect(f)];
  /** A piece, or one stool of an island, whose stools share its id. */
  const name = (f: RFurniture): string => (f._seat ? `${f.id}#${f._seat.i}` : f.id);
  /** Keep the conflict `k` of `pieces`; `top` is its key with each stool's island in the stool's place. */
  const add = (k: string, top: string, pieces: readonly RFurniture[], c: HardConflict): void => {
    const of = pieces.flatMap((f) => (f._seat ? [f.id] : []));
    out.set(k, of.length > 0 ? { ...c, seats: { of, top: `${level}|${top}` } } : c);
  };
  const overlapSeen = (f: RFurniture, b: BBox): boolean => {
    const view = viewOf(f);
    const target = view.rect(b);
    if (!rectsOverlap(view.rect(rect(f)), target)) return false;
    if (!bodies(f).some((r) => rectsOverlap(view.rect(r), target))) return false;
    return !f.poly || outlineIn(f.poly, target, pay, view) !== null;
  };
  const inSwing = (f: RFurniture, leaves: readonly DoorSwing[]): boolean => {
    const view = viewOf(f);
    const fr = view.rect(rect(f));
    const clearance = DEFAULT_RULESET.swingClearanceMm;
    let poly: Point[] | undefined;
    return leaves.some((leaf) => {
      const seen = view.swing(leaf);
      if (!sectorIntersectsRect(seen, fr, clearance)) return false;
      if (!f.poly) return true;
      pay(12 * f.poly.length);
      poly ??= f.poly.map(view.point);
      return swingMeetsPolygon(seen, poly, clearance);
    });
  };
  const trial = { overlapSeen, once, name };
  for (let i = 0; i < furniture.length; i++)
    for (let j = i + 1; j < furniture.length; j++) {
      const a = furniture[i]!;
      const b = furniture[j]!;
      if (!repairOverlap(a, b, pay, trial)) continue;
      const [p, q] = a.id < b.id ? [a, b] : [b, a];
      add(`overlap|${name(p)}|${name(q)}`, `overlap|${p.id}|${q.id}`, [p, q], {
        refs: [p.id, q.id],
        would: (me) => {
          const [own, other] = me === p.id ? [p, q] : [q, p];
          const what = `${other._seat ? "a stool of " : ""}"${echoName(other.id)}"`;
          return own._seat ? `leave a stool of it in ${what}` : `overlap ${what}`;
        },
      });
    }
  // Each comparison and each pair kept is counted: a storey with more pairs than its allowance holds has
  // none of them here, as lint stops at the same count.
  const take = ownAllowance();
  const drawn: Array<[RFurniture, RColumn]> = [];
  let short = false;
  for (const f of columns.length > 0 ? furniture : []) {
    if (isUnderlay(f.category)) continue;
    const hit = take(pairReads(columns.length))
      ? columns.filter((c) => bodies(f).some((r) => intoColumn(r, c)) && (!f.poly || overlapSeen(f, c.rect)))
      : null;
    short = hit === null || !take(PAIR_WARNING_STEPS * hit.length);
    if (short) break;
    for (const c of hit!) drawn.push([f, c.column]);
  }
  for (const [f, c] of short ? [] : drawn)
    add(`column|${c.id}|${name(f)}`, `column|${c.id}|${f.id}`, [f], {
      refs: [f.id],
      would: () => `${f._seat ? "leave a stool of it in" : "push it into"} column "${echoName(c.id)}"`,
    });
  let read: { walls: RWall[]; segs: WallSegment[]; openings: RWall["openings"] } | undefined;
  for (const f of furniture) {
    const view = viewOf(f);
    const seen = view.walls(walls);
    if (read?.walls !== seen)
      read = { walls: seen, segs: seen.flatMap((w) => segmentsOfWall(w)), openings: seen.flatMap((w) => w.openings) };
    const { segs, openings } = read;
    const fr = view.rect(rect(f));
    const outlined = (ring: readonly Point[]) => (): boolean => {
      pay(ring.length + segs.length);
      const poly = ring.map(view.point);
      return segs.some((s) => polygonWallIntrusionDepth(poly, fr, s, openings, pay) > SLACK_MM);
    };
    if (f._seat || f._seating) {
      // An outline stays put, so that it is in no wall is asked once.
      if (f.poly && !once(`wall|${name(f)}`, outlined(f.poly))) continue;
      const ring = f.poly?.map(view.point);
      pay((ring?.length ?? 0) + segs.length);
      for (const s of segs) {
        const into = ring
          ? polygonWallIntrusionDepth(ring, fr, s, openings, pay)
          : wallIntrusionDepth(fr, s, openings, pay);
        if (into <= SLACK_MM) continue;
        const wall = `wall|${s.wallId}#${s.index}`;
        add(`${wall}|${name(f)}`, `${wall}|${f.id}`, [f], {
          refs: [f.id],
          would: intoWall(walls, s.wallId, take, !!f._seat),
        });
      }
      continue;
    }
    const drawn = drawnRuns(f)?.map(view.rect);
    if (drawn) pay(segs.length);
    const depthIn = (s: WallSegment): number =>
      drawn ? runsWallIntrusionDepth(drawn, s, openings, pay) : wallIntrusionDepth(fr, s, openings);
    // An outline cannot move. Keep its cached verdict and the same per-piece conflict key.
    const hit = f.poly ? undefined : segs.find((s) => depthIn(s) > SLACK_MM);
    if (hit || (f.poly && once(`wall|${f.id}`, outlined(f.poly))))
      out.set(`wall|${f.id}`, {
        refs: [f.id],
        would: hit ? intoWall(walls, hit.wallId, take) : () => "push it into a wall",
      });
  }
  // A door on a stair landing stands above the pieces on the floor.
  for (const d of [...doors.filter((d) => !d.on), ...cased]) {
    // A `garage` door is a vehicle door, not a pedestrian doorway: its car is no blocker (PS2.65).
    const landing = isGarageDoor(d) ? null : doorLandingRect(d, DEFAULT_RULESET.doorwayLandingMm);
    const leaves = d.kind === "door" ? doorLeaves(d) : [];
    // A cased opening wider than a doorway blocks only while it keeps no doorway's width clear.
    const open = d.kind === "opening" && opensClear(d, furniture, (r) => stored(d, r), viewOf(d), pay);
    for (const f of furniture) {
      if (
        landing &&
        !open &&
        !(d.kind === "opening" && isServiceCounter(f.category)) &&
        (f.poly ? once(`doorway|${d.id}|${name(f)}`, () => overlapSeen(f, landing)) : overlapSeen(f, landing)) &&
        !stored(d, rect(f))
      )
        add(`doorway|${d.id}|${name(f)}`, `doorway|${d.id}|${f.id}`, [f], {
          refs: [f.id],
          would: () =>
            f._seat
              ? `leave a stool of it in the clear approach through ${d.kind} "${echoName(d.id)}"`
              : `block the clear approach through ${d.kind} "${echoName(d.id)}"`,
        });
      if (f.poly ? once(`swing|${d.id}|${name(f)}`, () => inSwing(f, leaves)) : inSwing(f, leaves))
        add(`swing|${d.id}|${name(f)}`, `swing|${d.id}|${f.id}`, [f], {
          refs: [f.id],
          would: () => `${f._seat ? "leave a stool of it" : "put it"} in door "${echoName(d.id)}"'s swing`,
        });
    }
  }
  for (const f of furniture)
    for (const z of stairs)
      if (zoneReads(z, f.category) && overlapSeen(f, z.rect)) {
        const s = z.sf.v.id;
        add(`stair|${s}|${name(f)}`, `stair|${s}|${f.id}`, [f], {
          refs: [f.id],
          would: () => `${f._seat ? "leave a stool of it" : "put it"} on stair "${echoName(s)}"`,
        });
      }
  return out;
}

/** Does the cased opening keep a doorway's width of its approach clear of the storey's furniture? */
function opensClear(
  o: ROpening,
  furniture: readonly RFurniture[],
  stored: (r: BBox) => boolean,
  view: OriginView,
  pay: PayOutline,
): boolean {
  const landing = doorLandingRect(o, DEFAULT_RULESET.doorwayLandingMm);
  if (!landing) return false;
  const along = spanAxis(o, DEFAULT_RULESET.doorwayLandingMm)!;
  const take = (steps: number): boolean => {
    pay(steps);
    return true;
  };
  const rects = furniture.flatMap((f) => {
    if (isServiceCounter(f.category)) return [];
    const rect = { x: f.at.x, y: f.at.y, w: f.size.w, h: f.size.h };
    if (stored(rect)) return [];
    const near = rectsOverlap(rect, landing);
    const parts = near && f.poly ? outlineSpans(f.poly, landing, along, take)! : (near && drawnRuns(f)) || [rect];
    return parts.map(view.rect);
  });
  return openingBlock(view.hosted(o), DEFAULT_RULESET.doorwayLandingMm, rects)?.blocked === false;
}

/**
 * Each storey's stair floor as `W_FURNITURE_ON_STAIR` reads it ({@link onStairZones}), keyed by
 * level (`undefined` for a single-storey plan), read with the building `lint()` reads the storey
 * in, so the head of a flight arriving from below is on it. Empty for a plan with no stair.
 */
function stairFloorsOf(ir: ResolvedPlan, levels: readonly ResolvedLevel[]): Map<number | undefined, StairZone[]> {
  const out = new Map<number | undefined, StairZone[]>();
  const storeys: Array<{ level?: number; ir: ResolvedPlan }> =
    levels.length > 0 ? levels.map((l) => ({ level: l.level, ir: l.ir })) : [{ ir }];
  if (!storeys.some((st) => verticalsOf(st.ir).some((v) => v.kind === "stair"))) return out;
  const buildings = new Map<number | undefined, BuildingContext | undefined>(
    lintStoreys(ir, levels, DEFAULT_RULESET.tolMm).map((s) => [s.level, s.building] as const),
  );
  for (const st of storeys)
    out.set(
      st.level,
      onStairZones(buildLintContext(st.ir, DEFAULT_RULESET, LINT_RULES, buildings.get(st.level)))?.zones ?? [],
    );
  return out;
}

/** A whole source's hard conflicts (every storey, keys prefixed `${level}|`), and where
 *  each piece stands — what {@link culpritsOf} compares a run's result against. */
export interface SourceConflicts {
  conflicts: Map<string, HardConflict & { level: string }>;
  at: Map<string, { x: number; y: number }>;
}

/** {@link conflictsOf} for another stage: `null` when `purse` is too short to compare every outline. A stage
 *  adds pieces, which renumbers the unnamed, so no answer is kept from one source to the next. */
export const sourceConflicts = (
  source: string,
  opts: AnalyzeOptions = {},
  purse: PayOutline = outlinePurse(),
): SourceConflicts | null => {
  purse.known.clear();
  return withinSteps(() => conflictsOf(source, opts, false, purse));
};

function conflictsOf(source: string, opts: AnalyzeOptions, withStairs: boolean, pay: PayOutline): SourceConflicts {
  const { ir, levels } = resolvePlan(source, opts);
  const conflicts: SourceConflicts["conflicts"] = new Map();
  const at: SourceConflicts["at"] = new Map();
  const storeys: Array<{ level?: number; ir: ResolvedPlan }> =
    levels.length > 0 ? levels.map((l) => ({ level: l.level, ir: l.ir })) : ir ? [{ ir }] : [];
  const floors = withStairs && ir ? stairFloorsOf(ir, levels) : new Map<number | undefined, StairZone[]>();
  for (const st of storeys) {
    const level = `${st.level ?? ""}`;
    const furniture = st.ir.elements.filter((e): e is RFurniture => e.kind === "furniture");
    for (const f of furniture) at.set(`${level}|${f.id}`, f.at);
    const standing = withStools(furniture);
    const doors = st.ir.elements.filter((e): e is RDoor => e.kind === "door");
    const cased = st.ir.elements.filter((e): e is ROpening => e.kind === "opening");
    const all = st.ir.elements.filter((e): e is RColumn => e.kind === "column");
    const columns = columnParts(all, st.ir.walls, [...doors, ...cased], ownAllowance()) ?? wholeColumns(all);
    let ctx: LintContext | undefined;
    const stored = (c: RDoor | ROpening, r: BBox): boolean => {
      ctx ??= buildLintContext(st.ir, DEFAULT_RULESET, LINT_RULES);
      return storedBehind(ctx, c, r);
    };
    const stairs = floors.get(st.level) ?? [];
    const views = viewsOf(st.ir);
    for (const [k, c] of hardConflictsOf(
      standing,
      st.ir.walls,
      doors,
      cased,
      stairs,
      columns,
      stored,
      views,
      pay,
      level,
    ))
      conflicts.set(`${level}|${k}`, { ...c, level });
  }
  // A broken hard keep (ADR 0033, `W_KEEP_VIOLATED`) counts in the no-worse law as every
  // source-rewriting transform's law counts it (PS4.3 R7): a keep that names a piece repair moved
  // pins the piece. Keyed by storey, statement text and occurrence, never by span (a later round
  // reads a re-printed source); a plan with no keep adds nothing.
  const keeps = ir ? keepResultsOf(ir, levels) : undefined;
  const seen = new Map<string, number>();
  for (const r of keeps ?? []) {
    const base = `${r.level ?? ""}|keep|${r.instance !== undefined ? `${r.instance}|` : ""}${r.keep}`;
    const n = seen.get(base) ?? 0;
    seen.set(base, n + 1);
    if (r.grade !== "hard" || r.holds) continue;
    const level = `${r.level ?? ""}`;
    conflicts.set(`${base}|${n}`, {
      refs: r.targets.map((t) => planIdOf(r, t)),
      level,
      would: () =>
        `break the hard keep \`keep ${r.keep}\`${r.instance !== undefined ? ` of instance \`${r.instance}\`` : ""} (W_KEEP_VIOLATED)`,
    });
  }
  return { conflicts, at };
}

/**
 * The pieces to pin: each one that MOVED (its position in `after` is not the one in
 * `before`) and is party to a conflict `after` has and `before` did not, with the note
 * that says where repair would have put it and what that would hit. A conflict nobody
 * moved into cannot be new — walls, doors and the pieces repair may not rewrite stand still.
 *
 * So is each island moved for its worktop's sake out of a thing its stools are still in: the plan would be as wrong as
 * before, and the change log would call it repaired.
 */
function culpritsOf(before: SourceConflicts, after: SourceConflicts): Map<string, string> {
  const out = new Map<string, string>();
  for (const [k, c] of [...after.conflicts].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) {
    const top = c.seats?.top;
    const left = top !== undefined && before.conflicts.has(top) && !after.conflicts.has(top);
    if (before.conflicts.has(k) && !left) continue;
    for (const ref of c.refs) {
      const key = `${c.level}|${ref}`;
      const from = before.at.get(key);
      const to = after.at.get(key);
      if (!from || !to || (from.x === to.x && from.y === to.y) || out.has(key)) continue;
      out.set(
        key,
        `moving it to (${to.x},${to.y}) would ${c.would(ref)}${left ? "" : ", which the plan does not have now"}`,
      );
    }
  }
  return out;
}

/** Each piece of a source, keyed `${level}|${resolved id}`, with its footprint; and each
 *  storey's rooms and walls, keyed by level. */
interface Homes {
  /** `_instance` is the path of the `place` that draws the piece. The path and not a view: these are
   *  kept from one trial to the next, and a view holds a copy of the storey's walls. */
  pieces: Map<string, { rect: BBox; level: string; room?: string; _instance?: string }>;
  storeys: Map<
    string,
    { rooms: RRoom[]; walls: RWall[]; cuts: Map<string, number>; instances?: ResolvedPlan["instances"] }
  >;
}

/** Exported for its test. */
export function homesOf(source: string, world = NULL_WORLD): Homes {
  const { ir, levels } = resolvePlan(source, { world });
  const out: Homes = { pieces: new Map(), storeys: new Map() };
  const storeys: Array<{ level?: number; ir: ResolvedPlan }> =
    levels.length > 0 ? levels.map((l) => ({ level: l.level, ir: l.ir })) : ir ? [{ ir }] : [];
  for (const st of storeys) {
    const level = `${st.level ?? ""}`;
    const cuts = new Map<string, number>();
    out.storeys.set(level, {
      cuts,
      rooms: st.ir.elements.filter((e): e is RRoom => e.kind === "room"),
      walls: st.ir.walls,
      ...(st.ir.instances ? { instances: st.ir.instances } : {}),
    });
    for (const e of st.ir.elements) {
      // The wall's opening list normally omits the segment. Keep the actual host,
      // excluding floating openings, before reading the wall in a piece's frame.
      if (
        (e.kind === "door" || e.kind === "opening") &&
        e.host &&
        ((e._placement !== "absolute" && e._placement !== undefined) ||
          distPointToWallSegment(e.at, e.host) <= onWallReach(e.host.thickness))
      )
        cuts.set(e.id, e.host.index);
      if (e.kind !== "furniture") continue;
      const f = e as RFurniture;
      out.pieces.set(`${level}|${f.id}`, {
        rect: { x: f.at.x, y: f.at.y, w: f.size.w, h: f.size.h },
        level,
        ...(f._instance !== undefined ? { _instance: f._instance } : {}),
        ...(f.room !== undefined ? { room: f.room } : {}),
      });
    }
  }
  return out;
}

/** A narrow piece can shrink to a line. Read the closed floor on it from both sides. */
function missingLength(r: BBox, rooms: readonly RRoom[]): number {
  const swap = r.w > 0;
  const c = swap ? r.y : r.x;
  const lo = swap ? r.x : r.y;
  const size = swap ? r.w : r.h;
  if (!size)
    return rooms.some((room) =>
      room.circle
        ? (r.x - room.circle.c.x) ** 2 + (r.y - room.circle.c.y) ** 2 <= room.circle.r ** 2
        : pointInRoomBox(r, roomBox(room)),
    )
      ? 0
      : 1;
  const spans: [number, number][] = [];
  const cover = (a: number, b: number) => {
    if (b > lo && a < lo + size) spans.push([Math.max(a, lo), Math.min(b, lo + size)]);
  };
  for (const room of rooms) {
    if (room.circle) {
      const { c: p, r: radius } = room.circle;
      const half = Math.sqrt(radius ** 2 - (c - (swap ? p.y : p.x)) ** 2);
      const mid = swap ? p.x : p.y;
      cover(mid - half, mid + half);
    } else {
      chargeSteps(8 * (room.poly?.length ?? 4));
      const edges = edgesOf(roomRing(room), [], swap);
      for (const side of [-1, 1] as const) for (const [a, b] of sideCover(edges, 1, c, side)) cover(a, b);
    }
  }
  return Math.max(0, size - mergedLength(spans));
}

const FLOOR_INSET_MM = 100;

/** Subtract the union of the rooms from the inset footprint. The same strip sweep as
 * area measurement handles notches, overlapping floors, shared edges and courtyards.
 * Read unrounded mm²: even a sliver can disappear in the schedule's rounded m². */
function missingFloor(r: BBox, rooms: readonly RRoom[]): number | undefined {
  // Without rooms the plan declares no floor boundary.
  if (!rooms.length) return 0;
  const m = Math.min(FLOOR_INSET_MM, r.w / 2, r.h / 2);
  const at = { x: r.x + m, y: r.y + m };
  const size = { w: r.w - 2 * m, h: r.h - 2 * m };
  chargeSteps(rooms.length);
  // Compare like dimensions on both sides of a move: length for a
  // collapsed inset, or a single uncovered point for a square one.
  if (!size.w || !size.h) return missingLength({ ...at, ...size }, rooms);
  const piece: RRoom = { kind: "room", id: "", at, size };
  return roomUnion(
    [piece],
    () =>
      rooms.map((room) => {
        chargeSteps(1 + 3 * roomCurveCount(room));
        return { loops: [roomEdges(room)], box: roomExtent(room) };
      }),
    tryChargeSteps,
  )?.netMm2;
}

/** One run id per segment. A closing seam can be inside a run too. */
function straightRuns(segs: readonly WallSegment[], closed: boolean): number[] {
  const continues = (a: WallSegment, b: WallSegment) => {
    const u = sub2(a.b, a.a);
    const v = sub2(b.b, b.a);
    return !a.arc && !b.arc && parallel(u, v) && dot2(u, v) > 0;
  };
  let run = 0;
  const runs = segs.map((s, i) => {
    if (i && !continues(segs[i - 1]!, s)) run++;
    return run;
  });
  if (closed && run && continues(segs[segs.length - 1]!, segs[0]!)) for (let i = 0; runs[i] === 0; i++) runs[i] = run;
  return runs;
}

/** The wall a move from `p` to `q` (the piece's centre before and after) crosses, outside every
 *  door and cased opening in it, or null. A curved run is not read: its chord is not the wall. */
function wallCrossed(p: Point, q: Point, walls: readonly RWall[], cuts: ReadonlyMap<string, number>): RWall | null {
  const dx = q.x - p.x;
  const dy = q.y - p.y;
  chargeSteps(walls.length);
  for (const w of walls) {
    chargeSteps(4 * w.points.length);
    const segs = segmentsOfWall(w);
    let runs: number[] | undefined;
    for (const s of segs) {
      if (s.arc) continue;
      const ex = s.b.x - s.a.x;
      const ey = s.b.y - s.a.y;
      const den = dx * ey - dy * ex;
      if (den === 0) continue; // parallel: a move along a wall does not cross it
      const t = ((s.a.x - p.x) * ey - (s.a.y - p.y) * ex) / den;
      const u = ((s.a.x - p.x) * dy - (s.a.y - p.y) * dx) / den;
      if (t <= 0 || t >= 1 || u < 0 || u > 1) continue;
      runs ??= straightRuns(segs, w.closed);
      const ids = runs;
      const run = ids[s.index];
      const dir = unit2({ x: ex, y: ey });
      const along = u * Math.hypot(ex, ey);
      chargeSteps(w.openings.length);
      const through = w.openings.some((o) => {
        const host = o.ownerId === undefined ? undefined : cuts.get(o.ownerId);
        if (host === undefined || ids[o.seg ?? host] !== run) return false;
        return Math.abs(along - dot2(sub2(o.at, s.a), dir)) <= o.width / 2 + SAME_MM;
      });
      if (!through) return w;
    }
  }
  return null;
}

/**
 * Pin each moved piece whose uncovered footprint grew ({@link missingFloor}),
 * even if it already straddled a gap, or whose centre crossed a wall on the way
 * ({@link wallCrossed}; through a doorway is not through a wall, nor is a move back onto the floor
 * of the room the piece declares). Moving into the next room with
 * no wall between (an open-plan pair, an L-shaped room's nook, a zone line) is not leaving. No
 * single mover checks this: a push lands a piece in a wall, and the wall push then clears it to
 * the far side, out of the building, where no lint rule looks.
 */
export function leftHomeOf(before: Homes, after: Homes): Map<string, string> {
  const out = new Map<string, string>();
  // One storey's views at a time, let go with the call.
  let read: { level: string; viewOf: ReturnType<typeof viewsOf> } | undefined;
  // Share one evaluation allowance across the moves in this trial. An unfinished
  // coverage proof pins the piece just as an uncovered patch does.
  let used = 0;
  for (const [k, a] of after.pieces) {
    const b = before.pieces.get(k);
    const st = before.storeys.get(a.level);
    if (!b || !st || (b.rect.x === a.rect.x && b.rect.y === a.rect.y)) continue;
    const to = `moving it to (${a.rect.x},${a.rect.y}) would`;
    // One view for both: the piece's, from the origin of its instance.
    if (read?.level !== a.level) read = { level: a.level, viewOf: viewsOf(st) };
    const view = read.viewOf(b);
    const [was, is] = [view.rect(b.rect), view.rect(a.rect)];
    const result = withStepMeter(used, () => {
      chargeSteps(3 * st.rooms.length);
      const rooms = st.rooms.map((r) => {
        chargeSteps(r.poly?.length ?? 0);
        return view.room(r);
      });
      // OriginView translates the discretised ring but not its exact arcs.
      const absolute = rooms.some((r) => r.edges);
      const missing = (local: BBox, plan: BBox) =>
        absolute ? missingFloor(plan, st.rooms) : missingFloor(local, rooms);
      const fromGap = missing(was, b.rect);
      if (fromGap === undefined) return undefined;
      const toGap = missing(is, a.rect);
      if (toGap === undefined) return undefined;
      const tolerance = Math.min(was.w, was.h) <= 2 * FLOOR_INSET_MM ? SAME_MM : SAME_MM ** 2;
      if (toGap > fromGap + tolerance) return "put it on floor no room covers";
      // Moving back into a declared room is the one intended wall crossing.
      const declared = a.room !== undefined ? rooms.find((r) => r.id === a.room && !r.circle) : undefined;
      if (declared) {
        const [wasIn, isIn] = [rectInRoomBox(was, roomBox(declared)), rectInRoomBox(is, roomBox(declared))];
        if (wasIn && !isIn) return `take it out of "${echoName(nameOrId(declared))}", the room it is declared in`;
        if (!wasIn && isIn) return null;
      }
      const centre = (r: BBox): Point => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });
      if (b._instance !== undefined) {
        chargeSteps(st.walls.length);
        for (const w of st.walls) chargeSteps(2 * w.points.length + w.openings.length);
      }
      const w = wallCrossed(centre(was), centre(is), view.walls(st.walls), st.cuts);
      return w ? `carry it through ${repairWall(w)}` : null;
    });
    used = result.used;
    const reason = "value" in result ? result.value : undefined;
    if (reason !== null) out.set(k, `${to} ${reason ?? "exceed the floor and wall check budget"}`);
  }
  return out;
}

/**
 * How many times {@link repair} may re-run its own pass while looking for the cycle it
 * settles in.
 *
 * The orbit is short because a pass already parks each cycling PIECE on its own cycle's
 * canonical member, so what is left for this loop is the interaction between pieces
 * rather than the pieces themselves: over 2000 generated plans the longest orbit is five
 * rounds and 95% are one or two. (Without the per-piece rule the two lengths multiply —
 * the same corpus then reached thirty, three pieces cycling with periods 4, 2 and 6.)
 * The cap only bounds a pathological plan, and reaching it is reported rather than hidden.
 */
const MAX_ROUNDS = 24;
/** How many of the pieces a run holds are let go once more ({@link retried}), each with a run of its own. The report
 *  says so of the others. Over 2500 generated plans no run held more than five. */
const MAX_LET_GO = 8;
/** Full parse/resolve checks for the proposal and all subset trials combined. For P pinnable pieces the two bounded
 * orbits, the growing pin set and the pins let go again cost at most MAX_ROUNDS² (P + 1 + MAX_LET_GO) times this per
 * repair. */
const MAX_REPAIR_CHECKS_PER_PASS = 16;

/**
 * UTF-16 spans of the **original** source's furniture statements, keyed `${level}|${id}`.
 *
 * The first round fills it and every later round reads it: a later round parses a
 * re-*printed* source, so its own offsets index that intermediate text, not the source
 * the caller passed in — and `RepairChange.span` / `RepairNote.span` promise the
 * caller's. Ids survive the re-print (an author's `id=`, or the walk-order counter), so
 * they are what ties a later round's statement back to the one the caller wrote.
 */
type SpanBook = Map<string, { span: Span; ref: string }>;

/** A report may say table#1 while the same piece is table_2 in the resolved storey. */
function resolvedKey(book: SpanBook, level: number | undefined, id: string): string {
  const key = `${level ?? ""}|${id}`;
  return book.get(key)?.ref ?? key;
}

/** Every trial and cycle check reads the same modules and reports entry-file spans. */
interface RepairContext {
  world: World;
  book: SpanBook;
  /** Keep proposal details out of the public report. */
  proposals: WeakMap<RepairNote, Refusal | PairNote | { recheck: true; blocked?: string }>;
  /** Recording and following trial pushes draws on the final check, never on movement. */
  review: TakeSteps;
  /** One allowance for the outlines every round of the run compares. */
  pay: PayOutline;
}

/**
 * Correct a plan and return new source + a change log.
 *
 * **`repair` is idempotent: `repair(repair(s)).source === repair(s).source`, byte for
 * byte.** That is a law, pinned by `test/fuzz.test.ts`, and it is not free — a single
 * pass does not have it. A pass moves each piece by the highest-priority closed-form fix
 * until nothing moves, and stops a piece that would revisit a position it has already
 * held. Where two rules disagree, *where* it stops is then an accident of where it
 * started: a piece 1800 mm wide in an 1800 mm gap whose only exact position is off the
 * grid is pushed off the left wall onto the right one and back for ever, and the pass
 * banks whichever of the two it happened to reach. Run the pass again from there and it
 * banks the other. So which arrangement `arch repair` returns would depend on how many times
 * you had run it.
 *
 * There is no closed-form cause fix for that, because nothing is miscomputed: on a
 * gridded plan the two constraints are jointly **unsatisfiable**, and each remedy is
 * individually right. What can be fixed is the arbitrariness, and the same trick works
 * twice. Iterating anything deterministic walks a trajectory that must eventually
 * repeat, and the repeated stretch is a *cycle* — a property of the plan, not of where
 * the walk began. So both levels park on the cycle's **canonical member**, chosen by a
 * key that reads only the members and never the order they were reached in:
 *
 *   * a **piece** that returns to a position it has held is parked on one of the cycle it is walking, its own
 *     first position counted in, rather than wherever the pass happened to catch it: one in its own room, then the
 *     one in the fewest faults, and the lowest `(x,y)` only between equals;
 *   * the **pass** is then run until the emitted source repeats, and the source of that cycle with the fewest hard
 *     conflicts is what ships, the lexicographically smallest between equals.
 *
 * Every member of a cycle has that same cycle as its orbit, so re-running from the
 * canonical member returns it unchanged — which is the law. A plan whose pass already
 * reaches a fixpoint has a cycle of one and comes back byte-identical to before any of
 * this existed; only the plans that never settled move.
 *
 * The pieces that keep moving inside the cycle are named in `unresolved` — repair never
 * pretends a plan it could not settle is clean. Anything else left unfixable goes there
 * too, including a piece repair may not rewrite at all. Pass the same `world`
 * used to compile a plan with imports. Only the entry source can be edited.
 */
export function repair(source: string): RepairResult;
/** Resolve imports against the same world used to compile the entry plan. */
export function repair(source: string, world?: World): RepairResult;
export function repair(source: string, worldOrIndex: World | number = NULL_WORLD): RepairResult {
  // Array.map supplies the index as the second argument to a unary callback.
  const world = typeof worldOrIndex === "number" ? NULL_WORLD : worldOrIndex;
  return inDoubles(
    () =>
      withinSteps(() =>
        repaired(source, {
          world,
          book: new Map(),
          proposals: new WeakMap(),
          pay: outlinePurse(),
          review: ownAllowance(),
        }),
      ) ?? {
        source,
        changes: [],
        unresolved: [
          {
            id: "plan",
            reason: `repair reached its work limit before it had compared every furniture outline, so it changed nothing — run \`${CLI_NAME} lint\` and adjust the plan manually`,
          },
        ],
        changed: false,
      },
  );
}

function repaired(source: string, ctx: RepairContext): RepairResult {
  // Each step is a CHECKED run (see {@link checkedRun}), and the steps are iterated to
  // their own cycle for the same reason the passes are: pinning a piece where the author
  // put it while its neighbours move on leaves an arrangement in which a second call can
  // find a clean move the first could not, so one checked run is not its own fixpoint.
  // A run that pinned nothing IS one — it is the plain run, idempotent by the law above —
  // so only a plan the no-worse check actually touched takes a second step.
  const result = settleOrbit(
    source,
    ctx,
    (src, first) => checkedRun(src, ctx, first),
    "repair's no-worse runs did not settle",
  );
  keepUntouched(source, result, ctx);
  let diagnostics: Diagnostic[] | undefined;
  const findings = () => (diagnostics ??= lint(result.source, { world: ctx.world }));
  noteDependentPlacements(result, ctx, findings);
  noteAdded(source, result, ctx, findings);
  return result;
}

/**
 * Put back the author's own statement of each piece the run left where it found it: one pass can move an anchored
 * piece off its anchor and a later one move it back, which leaves an absolute `at` in the anchor's place and no
 * entry in the change log. Kept as rewritten where the author's text would now put the piece somewhere else.
 */
function keepUntouched(source: string, result: RepairResult, { world }: RepairContext): void {
  if (!result.changed) return;
  const [was, is] = [parse(source).plan, parse(result.source).plan];
  if (!was || !is) return;
  const [from, to] = [collectSites(was), collectSites(is)];
  if (from.length !== to.length) return;
  const logged = new Set(result.changes.map((c) => spanKey(c.span)));
  const text = (src: string, span: Span | undefined): string => (span ? src.slice(span.start, span.end) : "");
  let out = "";
  let end = 0;
  const pairs = from
    .map(({ f }, i) => ({ old: f.span, now: to[i]!.f.span }))
    .sort((a, b) => (a.now?.start ?? 0) - (b.now?.start ?? 0));
  for (const { old, now } of pairs) {
    if (!old || !now || now.start < end || logged.has(spanKey(old))) continue;
    if (text(source, old) === text(result.source, now)) continue;
    out += result.source.slice(end, now.start) + text(source, old);
    end = now.end;
  }
  if (end === 0) return;
  out += result.source.slice(end);
  const places = (src: string): string => {
    const { ir, levels } = resolvePlan(src, { world });
    return (levels.length > 0 ? levels.map((l) => l.ir) : [ir])
      .flatMap((st) => st?.elements ?? [null])
      .flatMap((e) => (e === null ? ["unread"] : e.kind === "furniture" ? [placeOf(e as RFurniture)] : []))
      .join("|");
  };
  if (places(out) !== places(result.source)) return;
  result.source = out;
  result.changed = out !== source;
}
const placeOf = (f: RFurniture): string =>
  `${f.id}:${numStr(f.at.x)},${numStr(f.at.y)},${numStr(f.size.w)},${numStr(f.size.h)},${f.rotate ?? 0}`;

/** The warnings a move can bring that no mover clears: what the piece now stands too near, or walks it narrowed. */
const ADDED_WARNINGS = new Set([
  "W_EXIT_APPROACH_BLOCKED",
  "W_PATH_TOO_NARROW",
  "W_ROOM_NO_CLEAR_PATH",
  "W_FURN_CLEARANCE",
  "W_FURN_CLEAR_FRONT",
  "W_FURN_CLEAR_SIDES",
  "W_WC_SIDE_CLEARANCE",
  "W_HOB_NO_LANDING",
  "W_HOB_FRIDGE_GAP",
  "W_HOB_UNDER_WINDOW",
  "W_FURNITURE_OVER_WINDOW",
  "W_BED_HEAD_AT_WINDOW",
  "W_FIXTURE_FLOATING",
  "W_SEAT_FACING_AWAY",
]);

/**
 * Name each warning of {@link ADDED_WARNINGS} the finished plan has and the input did not, on a piece that moved:
 * the one the warning is about, else the one it names beside it, else the whole plan. The move stands, as the fault
 * it cleared is the harder one, but the author is told what it cost.
 */
function noteAdded(
  source: string,
  result: RepairResult,
  { world, book }: RepairContext,
  findings: () => Diagnostic[],
): void {
  const moves = result.changes.filter((c) => c.kind === "moved");
  const told = (d: Diagnostic): boolean => ADDED_WARNINGS.has(d.code ?? "") && !d.file && !d.expectation;
  if (moves.length === 0 || !findings().some(told)) return;
  /** Each warning by its code, storey and the element it stands at. */
  const read = (src: string, found: readonly Diagnostic[]): Map<string, { d: Diagnostic; id: string }> => {
    const { ir, levels } = resolvePlan(src, { world });
    // By the element's place, and by its statement alone for a warning that names no instance.
    const at = new Map<string, string>();
    for (const st of levels.length > 0 ? levels : [{ level: undefined, ir }])
      for (const e of st.ir?.elements ?? []) {
        if (!e.span || e._file) continue;
        const where = `${st.level ?? ""}|${spanKey(e.span)}|`;
        at.set(where + (e._instance ?? ""), e.id);
        if (!at.has(where)) at.set(where, e.id);
      }
    const out = new Map<string, { d: Diagnostic; id: string }>();
    const counts = new Map<string, number>();
    for (const d of found) {
      if (!told(d)) continue;
      const id = at.get(`${d.level ?? ""}|${spanKey(d.span)}|${d.instance ?? ""}`) ?? "";
      const key = `${d.code}|${d.level ?? ""}|${id}`;
      const nth = counts.get(key) ?? 0;
      counts.set(key, nth + 1);
      out.set(`${key}|${nth}`, { d, id });
    }
    return out;
  };
  const before = read(source, lint(source, { world }));
  const offWall = new Set(
    result.unresolved
      .filter((u) => u.reason.includes(TOO_FAR) || u.reason.includes(NOT_AT_WALL))
      .map((u) => resolvedKey(book, u.level, u.id)),
  );
  for (const [key, { d, id }] of read(result.source, findings())) {
    if (before.has(key)) continue;
    const here = moves.filter((c) => c.level === d.level);
    // A change names an unnamed piece by its statement (`bathtub#1`), a warning by its element.
    const own = here.find((c) => resolvedKey(book, c.level, c.id) === `${d.level ?? ""}|${id}`);
    const named = here.filter((c) => d.message.includes(`"${c.id}"`) || d.message.includes(`"${c.category}"`));
    // A piece already reported for standing away from its wall is not reported for it twice.
    if (d.code === "W_FIXTURE_FLOATING" && offWall.has(`${d.level ?? ""}|${id}`)) continue;
    const mover = own ?? (named.length === 1 ? named[0] : here.length === 1 ? here[0] : undefined);
    const span = mover && (mover.span ?? book.get(`${mover.level ?? ""}|${mover.id}`)?.span);
    result.unresolved.push({
      id: mover?.id ?? "plan",
      reason: `${d.code}: ${d.message} The plan did not have this before the repair — check where ${mover ? "the piece" : "the moved pieces"} went`,
      ...(span ? { span } : {}),
      ...(d.level !== undefined ? { level: d.level } : {}),
    });
  }
}

/** How the note of a piece that stands in a column begins. */
const COLUMN_NOTE = 'overlaps column "';

// A warning can concern something the furniture passes never visit, such
// as a column blocking a leaf or two doors swinging into each other.
const PLACEMENT_WARNINGS = new Set([
  "W_FURNITURE_WALL_COLLISION",
  "W_FURNITURE_OVERLAP",
  "W_DOORWAY_BLOCKED",
  "W_SWING_OBSTRUCTED",
  "W_FURNITURE_ON_STAIR",
  "W_FIXTURE_WRONG_ROOM",
  "W_FIXTURE_FLOATING",
  "W_FIXTURE_BACK_TO_ROOM",
  "W_SEAT_FACING_WALL",
]);

/** Why a piece drawn by its outline stays where it is. */
const FIXED_OUTLINE = "repair does not move a piece drawn by its outline — rewrite the points of its `polygon`";
/** The same of a piece drawn from its back line, whatever its shape. */
const FIXED_BACK = "repair does not move a piece drawn from its back line — rewrite the points of its `back`";

const SEATED = "its worktop or its stools stand there — move the island, or change its `seating`, by hand";
/** Why an island stays where its stools are left in something, whatever else its notes say. */
const SEATS = "its stools stand there — move the island, or change its `seating`, by hand";

/** The lint code behind each kind of {@link HardConflict} a piece can be in. */
export const CONFLICT_CODE: Readonly<Record<string, string>> = {
  overlap: "W_FURNITURE_OVERLAP",
  column: "W_FURNITURE_OVERLAP",
  wall: "W_FURNITURE_WALL_COLLISION",
  doorway: "W_DOORWAY_BLOCKED",
  swing: "W_SWING_OBSTRUCTED",
  stair: "W_FURNITURE_ON_STAIR",
};

/** Reconcile refusals with the final edits before checking for missing notes
 * on fixed wall/edge placements and facing pieces left behind by a moved target. */
function noteDependentPlacements(
  result: RepairResult,
  { book, world, proposals, pay, review: take }: RepairContext,
  findings: () => Diagnostic[],
): void {
  const { ir, levels } = resolvePlan(result.source, { world });
  if (!ir) return;
  const key = (level?: number, span?: Span) => `${level ?? ""}|${span?.start}|${span?.end}`;
  const moved = new Set<string>();
  const turned = new Set<string>();
  for (const c of result.changes) {
    const at = key(c.level, c.span);
    if (c.kind === "moved") moved.add(at);
    else turned.add(at);
  }
  // A loop can draw several pieces with identical spans and identical advice.
  // Deduplicate findings by resolved piece, keeping spans for source edits and lint.
  // A note of a column says nothing of the piece's other faults.
  const onColumn = new Set<string>();
  const noted = new Map<string, Set<string>>();
  const remember = (at: string, reason: string): void => {
    const reasons = noted.get(at);
    if (reasons) reasons.add(reason);
    else noted.set(at, new Set([reason]));
  };
  const payFinal = outlinePurse(take);
  const recheck = new Map<string, RepairNote>();
  const held = new Map<string, RepairNote>();
  const neighbours = new Map<string, { note: RepairNote; blocked?: string }>();
  // A pin describes just one run. Only the net change across both orbits tells us
  // whether the caller's position or turn really stayed as written.
  result.unresolved = result.unresolved.filter((u) => {
    const at = key(u.level, u.span);
    const pin = proposals.get(u);
    if (pin && "recheck" in pin) {
      if (take(1)) {
        neighbours.set(resolvedKey(book, u.level, u.id), { note: u, blocked: pin.blocked });
        return false;
      }
      u.reason = `${FINAL_CHECK_LIMIT} — ${pin.blocked ?? "adjust manually"}`;
    }
    if (pin && "refused" in pin) {
      const turn = turned.has(at);
      if (moved.has(at) || (turn && pin.refused === "rotated")) {
        // This note may have been the only reason the postcondition skipped the piece.
        if (!take(1)) {
          u.reason = `${FINAL_CHECK_LIMIT} — adjust manually`;
          return true;
        }
        recheck.set(resolvedKey(book, u.level, u.id), u);
        return false;
      }
      if (turn && pin.afterTurn) u.reason = pin.afterTurn;
      if (pin.refused === "moved") {
        if (take(1)) held.set(resolvedKey(book, u.level, u.id), u);
        else u.reason = `${FINAL_CHECK_LIMIT} — ${u.reason}`;
      }
    }
    const ref = resolvedKey(book, u.level, u.id);
    if (u.reason.startsWith(COLUMN_NOTE)) onColumn.add(ref);
    else remember(ref, u.reason);
    return true;
  });
  let warnings: Map<string, Diagnostic[]> | undefined;
  /** The warnings at a piece's own statement. */
  const warningsAt = (level: number | undefined, f: RFurniture): Diagnostic[] => {
    if (!warnings) {
      warnings = new Map();
      for (const d of findings()) {
        if (d.file || !d.span || d.expectation) continue;
        const at = key(d.level, d.span);
        const list = warnings.get(at);
        if (list) list.push(d);
        else warnings.set(at, [d]);
      }
    }
    return (warnings.get(key(level, f.span)) ?? []).filter((d) => !d.instance || d.instance === f._instance);
  };
  /** The kinds of conflict each piece is left in, and its stools alone, read only for a plan with an outline or an
   *  island's stools. */
  let left: Map<string, { all: Set<string>; seats: Set<string> }> | undefined;
  let floors: ReturnType<typeof stairFloorsOf> | undefined;
  for (const st of levels.length ? levels : [{ level: undefined, ir }]) {
    const pieces = st.ir.elements.filter((e): e is RFurniture => e.kind === "furniture");
    const original = (f: RFurniture) => book.get(`${st.level ?? ""}|${f.id}`)?.span;
    const movedIds = new Set(pieces.filter((f) => moved.has(key(st.level, original(f)))).map((f) => f.id));
    let checks: ReturnType<typeof placementChecks> | null | undefined;
    let blockers: ReturnType<typeof finalBlockers> | undefined;
    const faultAt = (f: RFurniture) => {
      blockers ??= finalBlockers(st.ir, pieces, take);
      return blockers(f);
    };
    for (const [ord, f] of pieces.entries()) {
      const span = original(f);
      const ref = `${st.level ?? ""}|${f.id}`;
      // What an island's stools are left in is no pass's to put right: the passes move the worktop by its own faults.
      if (f.poly || (f._seating && span)) {
        // Another note says nothing of the stools.
        const seats = !f.poly && noted.has(ref);
        // No pass moves an outline, and most of these findings stand at the door or the other piece.
        if (!left) {
          left = new Map();
          for (const [k, c] of conflictsOf(result.source, { world }, true, pay).conflicts)
            for (const id of c.refs) {
              const ref = `${c.level}|${id}`;
              const was = left.get(ref) ?? { all: new Set(), seats: new Set() };
              const kind = k.split("|")[1]!;
              was.all.add(kind);
              if (c.seats?.of.includes(id)) was.seats.add(kind);
              left.set(ref, was);
            }
        }
        const codes = new Set<string>();
        for (const kind of left.get(ref)?.[seats ? "seats" : "all"] ?? [])
          if (kind in CONFLICT_CODE && (kind !== "column" || !onColumn.has(ref))) codes.add(CONFLICT_CODE[kind]!);
        for (const d of f._file || seats ? [] : warningsAt(st.level, f))
          if (d.code === "W_FIXTURE_WRONG_ROOM") codes.add(d.code);
        if (codes.size > 0)
          result.unresolved.push({
            id: f.id,
            ...(span ? { span } : {}),
            reason: `${[...codes].join(", ")} — ${f._back ? FIXED_BACK : f.poly ? FIXED_OUTLINE : seats ? SEATS : SEATED}`,
            ...(st.level !== undefined ? { level: st.level } : {}),
          });
        if (f.poly) continue;
      }
      const neighbour = neighbours.get(ref);
      const withdrawn = neighbour?.note ?? recheck.get(ref);
      const kept = held.get(ref);
      // The proposal explains a refusal. Only the returned placement can explain a withdrawn note.
      const actual = withdrawn || kept ? faultAt(f) : null;
      if (kept && actual) kept.reason = `${actual} — ${kept.reason}`;
      if (withdrawn) {
        const report = (reason: string) => {
          if (noted.get(ref)?.has(reason)) return;
          result.unresolved.push({ ...withdrawn, reason });
          remember(ref, reason);
        };
        const blocked = neighbour?.blocked;
        const refusal = neighbour ? undefined : proposals.get(withdrawn);
        // A later move can have carried the piece on from where that one was refused. A move is written on the
        // grid, so it can stand a part of a module from there.
        const off = Math.max(st.ir.grid, VERTEX_EPS);
        const stop =
          refusal &&
          "refused" in refusal &&
          refusal.stood &&
          Math.abs(f.at.x - refusal.stood.x) < off &&
          Math.abs(f.at.y - refusal.stood.y) < off
            ? refusal.stop
            : undefined;
        const advice = blocked ?? (stop === undefined ? "adjust manually" : `${stop}; adjust manually`);
        if (actual) report(`${actual} — ${advice}`);
        // Even a neighbour that no longer overlaps can still obstruct an approach or need a wall.
        if (checks === undefined) {
          checks = withinSteps(() => {
            payFinal(pieces.length + st.ir.elements.length);
            if (!floors) {
              if (levels.length) for (const level of levels) payFinal(level.ir.elements.length);
              else payFinal(ir.elements.length);
              floors = stairFloorsOf(ir, levels);
            }
            const read = placementChecks(st.ir, pieces, floors.get(st.level) ?? [], payFinal, true);
            for (const [i, piece] of pieces.entries()) read.occupants.push(read.occupantOf(piece, i));
            return read;
          });
        }
        const read = checks;
        const done =
          read &&
          withinSteps(() => {
            const occupant = read.occupants[ord]!;
            const other = read.problem(blocked ? { ...occupant, blocked } : occupant, true, stop);
            if (other) report(typeof other === "string" ? other : other.reason);
            return true;
          });
        if (!done && !actual?.endsWith(FINAL_CHECK_LIMIT)) report(`${FINAL_CHECK_LIMIT} — ${advice}`);
      }
      if (!span) continue;
      if (movedIds.has(f.id)) continue;
      const note = (reason: string) =>
        result.unresolved.push({ id: f.id, span, reason, ...(st.level !== undefined ? { level: st.level } : {}) });
      if (f._facing && movedIds.has(f._facing))
        note(
          `its target "${f._facing}" moved; its position was left in place and its \`facing\` direction was recompiled`,
        );
      const anchor = f._againstWall ? `against wall ${f._againstWall}` : f._relation;
      if (!anchor || noted.has(ref)) continue;
      for (const d of warningsAt(st.level, f))
        if (!(d.code === "W_FURNITURE_OVERLAP" && onColumn.has(ref) && / overlaps a column by /.test(d.message)))
          note(`${d.code}: ${d.message} — anchored with \`${anchor}\`; adjust the placement manually`);
    }
  }
  // Check the all-clear against lint itself. Point to the first remaining
  // fault without duplicating a potentially long list of obstructions.
  if (!result.unresolved.length) {
    const d = findings().find((d) => !d.expectation && PLACEMENT_WARNINGS.has(d.code ?? ""));
    if (d)
      result.unresolved.push({
        id: "plan",
        reason: `${d.code} remains — run \`${CLI_NAME} lint\` and adjust the plan manually`,
        ...(!result.changed && !d.file && d.span ? { span: d.span } : {}),
        ...(d.level !== undefined ? { level: d.level } : {}),
      });
  }
}

/**
 * One run of the passes, held to **THE NO-WORSE LAW**: the source it returns has no hard
 * conflict its input did not ({@link hardConflictsOf} — no new `W_FURNITURE_OVERLAP`,
 * `W_FURNITURE_WALL_COLLISION`, `W_DOORWAY_BLOCKED`, `W_SWING_OBSTRUCTED` or
 * `W_FURNITURE_ON_STAIR` instance), and no piece it moved lost floor support or
 * through a wall ({@link leftHomeOf}); a piece whose move off a stair a later push undid is
 * pinned too, so the pieces it pushed are back where the input has them.
 *
 * The movers each clear ONE fault while looking at part of the room: overlap separation
 * yields to EARLIER pieces only, so a piece can be pushed into a LATER one repair may not
 * move (an `against wall` piece); a piece parked on its cycle's canonical member can be
 * parked inside a wall; and the circulation guard, which used to refuse some of those
 * moves for an unrelated reason, is not a collision check. So the run's RESULT is checked
 * against its input, and each piece that moved into a NEW conflict is pinned where the
 * input has it and the run repeated. It is the result that is checked, not each pass: an
 * intermediate round may pass through a conflict a later round clears, and refusing that
 * would decline repairs that end clean. Pins only grow, and a run with every moved piece
 * pinned returns the input's positions, so this terminates. Two pieces whose moves ran into each other are pinned
 * together, so each pin is then let go once more ({@link retried}).
 */
function checkedRun(source: string, ctx: RepairContext, record: boolean): { r: RepairResult; settled: boolean } {
  const { world } = ctx;
  const before = conflictsOf(source, { world }, true, ctx.pay);
  const homes = homesOf(source, world);
  const pins: Pins = new Map();
  // A piece a pass moved off a stair that ended on it again (a later push put it back) is
  // pinned like a culprit, so the run is repeated with it where the input has it and every
  // piece it pushed on the way is back where the input has it too.
  const run = (held: Pins, undone: Pins): RepairResult =>
    settleOrbit(
      source,
      ctx,
      (src, first) => ({ r: repairPass(src, ctx, record && first, held, undone), settled: false }),
      "repair's passes did not settle",
    );
  const faultsOf = (r: RepairResult, undone: Pins): Pins => {
    const out: Pins = new Map(undone);
    /** The pieces that stopped where they did because two clear ways on were equally short. */
    const equal = new Set<string>();
    for (const u of r.unresolved) {
      const why = ctx.proposals.get(u);
      if (why && "equal" in why) equal.add(resolvedKey(ctx.book, u.level, u.id));
    }
    // Conflict and floor checks reject positions. Preserve their text API.
    for (const [k, why] of [
      ...culpritsOf(before, conflictsOf(r.source, { world }, true, ctx.pay)),
      ...leftHomeOf(homes, homesOf(r.source, world)),
    ])
      if (!out.has(k)) out.set(k, leftInPlace(equal.has(k) ? `${why}, and two clear ways out are equally short` : why));
    return out;
  };
  // A pin let go may clear a conflict and leave a piece off its wall or in the wrong room: those count as much.
  const left = (r: RepairResult): number =>
    conflictsOf(r.source, { world }, true, ctx.pay).conflicts.size +
    lint(r.source, { world }).filter((d) => d.code === "W_FIXTURE_FLOATING" || d.code === "W_FIXTURE_WRONG_ROOM")
      .length;
  for (;;) {
    const undone: Pins = new Map();
    const r = run(pins, undone);
    let grew = false;
    for (const [k, why] of faultsOf(r, undone))
      if (!pins.has(k)) {
        pins.set(k, why);
        grew = true;
      }
    if (!grew)
      return {
        r: pins.size === 0 ? r : retried(r, run, faultsOf, left, pins, ctx.proposals),
        settled: pins.size === 0,
      };
  }
}

/**
 * The run `r` ended on with `pins`, after each pinned piece has been let go once more, in the order they were
 * written: two pieces whose moves ran into each other are pinned together, and with the one held the other's move
 * can be clean. A piece let go stays so only when the run without its pin raises nothing the
 * input did not have and leaves fewer faults (hard conflicts, fixtures off their wall, pieces in the wrong room) than
 * the run it replaces; else its pin is kept. One run a pin and at most {@link MAX_LET_GO} of them: a piece past those
 * stays pinned, and its note says it was not tried again.
 */
function retried(
  r: RepairResult,
  run: (pins: Pins, undone: Pins) => RepairResult,
  faultsOf: (r: RepairResult, undone: Pins) => Pins,
  left: (r: RepairResult) => number,
  pins: Pins,
  proposals: RepairContext["proposals"],
): RepairResult {
  let best = r;
  let fewest = left(r);
  const held = [...pins.keys()];
  for (const [i, k] of held.entries()) {
    if (fewest === 0 || i >= MAX_LET_GO) break;
    const less: Pins = new Map(pins);
    less.delete(k);
    const undone: Pins = new Map();
    const without = run(less, undone);
    const faults = faultsOf(without, undone);
    const now = faults.size === 0 ? left(without) : Infinity;
    if (now < fewest) {
      pins.delete(k);
      [best, fewest] = [without, now];
    }
  }
  if (fewest > 0) {
    const untried = new Set<unknown>(held.filter((_, i) => i >= MAX_LET_GO).map((k) => pins.get(k)));
    for (const u of best.unresolved)
      if (untried.has(proposals.get(u)))
        u.reason += ` (not tried again with the other pieces held: repair does that for ${MAX_LET_GO} pieces at most)`;
  }
  return best;
}

/**
 * Iterate `step` from `source` until the source it emits repeats, and return that cycle's
 * canonical member (the one in the fewest hard conflicts, then `source` itself, then the lexicographically smallest)
 * with the change log composed along the chain that reached it. A step that reports `settled` is its own fixpoint, so
 * its output ends the orbit without being stepped again.
 */
function settleOrbit(
  source: string,
  ctx: RepairContext,
  step: (src: string, first: boolean) => { r: RepairResult; settled: boolean },
  unsettled: string,
): RepairResult {
  const rounds: RepairResult[] = [];
  // Source text → the round that produced it. The caller's own source is round −1, so a
  // pass that hands it straight back is a cycle of one and returns untouched.
  const seen = new Map<string, number>([[source, -1]]);
  let cur = source;
  let start = 0;
  let end = -1;
  for (let i = 0; i < MAX_ROUNDS; i++) {
    const { r, settled } = step(cur, i === 0);
    rounds.push(r);
    const prev = seen.get(r.source);
    if (prev !== undefined) {
      start = prev + 1; // the cycle runs from the first sighting to this repeat
      end = i;
      break;
    }
    if (settled) {
      start = end = i;
      break;
    }
    seen.set(r.source, i);
    cur = r.source;
  }
  const bounded = end < 0;
  if (bounded) {
    start = 0;
    end = rounds.length - 1;
  }
  // The member in the fewest hard conflicts, and the smallest text only between equals.
  const conflicts = (src: string): number =>
    end > start ? conflictsOf(src, { world: ctx.world }, true, ctx.pay).conflicts.size : 0;
  // A cycle that comes back to the source itself keeps it between equals: nothing is moved for no gain.
  const given = end > start && rounds[end]!.source === source;
  let canon = given ? source : rounds[start]!.source;
  let fewest = conflicts(canon);
  for (let i = start; i <= end; i++) {
    const src = rounds[i]!.source;
    const n = conflicts(src);
    if (n < fewest || (n === fewest && !given && src < canon)) [canon, fewest] = [src, n];
  }
  // The EARLIEST round that produced it: the change log is composed along the chain up to
  // there, and a shorter chain is a shorter composition.
  const c = rounds.findIndex((r) => r.source === canon);
  const unresolved = [...rounds[c]!.unresolved];
  const noted = new Set(unresolved.map((u) => `${u.level ?? ""}|${u.id}|${u.reason}`));
  const push = (n: RepairNote): void => {
    const k = `${n.level ?? ""}|${n.id}|${n.reason}`;
    if (noted.has(k)) return;
    noted.add(k);
    unresolved.push(n);
  };
  if (end > start)
    for (const n of cycleNotes(
      rounds.slice(start, end + 1).map((r) => r.source),
      ctx,
    ))
      push(n);
  if (bounded)
    push({
      id: "plan",
      reason: `${unsettled} within ${MAX_ROUNDS} rounds — the plan keeps the canonical arrangement of the ones they reached; place the pieces reported above by hand`,
    });
  return {
    source: canon,
    changes: composeChanges(rounds.slice(0, c + 1)),
    unresolved,
    changed: canon !== source,
  };
}

/**
 * The change log of the whole run: one entry per piece per kind, from where it started
 * to where it ended, however many rounds it took to get there.
 *
 * A piece that a later round moved back to where it began gets **no entry** — the change
 * log describes the source the caller receives, and reporting a move that source does not
 * contain would be a lie of exactly the kind {@link planWrite} exists to prevent.
 */
function composeChanges(rounds: RepairResult[]): RepairChange[] {
  const byPiece = new Map<string, RepairChange>();
  for (const r of rounds)
    for (const c of r.changes) {
      const key = `${c.level ?? ""}|${c.id}|${c.kind}`;
      const prior = byPiece.get(key);
      if (!prior) {
        byPiece.set(key, { ...c });
        continue;
      }
      prior.to = c.to;
      // A `rotated` entry's from/to are the piece's position, and both name where it
      // ended up — the turn moved nothing, and the field says so.
      if (c.kind === "rotated") prior.from = c.to;
      if (c.toRotate !== undefined) prior.toRotate = c.toRotate;
      // `placement` is not undone by a later `at`: the placement clause is gone for good,
      // so that is what the net edit did to the statement.
      prior.via = prior.via === "placement" || c.via === "placement" ? "placement" : c.via;
      const said = new Set(prior.reason.split("; "));
      for (const part of c.reason.split("; ")) if (part && !said.has(part)) said.add(part);
      prior.reason = [...said].join("; ");
    }
  // A piece turned in one round and moved in a later one stands where the move left it.
  for (const c of byPiece.values()) {
    const move = c.kind === "rotated" ? byPiece.get(`${c.level ?? ""}|${c.id}|moved`) : undefined;
    if (move) c.from = c.to = move.to;
  }
  return [...byPiece.values()].filter((c) =>
    c.kind === "rotated" ? c.fromRotate !== c.toRotate : c.from.x !== c.to.x || c.from.y !== c.to.y,
  );
}

/**
 * One `unresolved` entry per piece that keeps moving inside the settled cycle — the
 * pieces `repair` could not place, named with every arrangement it saw them in.
 *
 * The comparison is over the RESOLVED positions of each cycle member rather than its
 * text, because the text also carries the clause form (`in <room> anchor …` becoming an
 * absolute `at`), and a piece that is standing still is standing still however its
 * position is spelled.
 */
function cycleNotes(members: string[], { book, world }: RepairContext): RepairNote[] {
  interface Seen {
    level?: number;
    id: string;
    where: string[];
  }
  const byPiece = new Map<string, Seen>();
  for (const src of members) {
    const { ir, levels } = resolvePlan(src, { world });
    const add = (lvl: number | undefined, p: ResolvedPlan | null): void => {
      for (const e of p?.elements ?? []) {
        if (e.kind !== "furniture") continue;
        const f = e as RFurniture;
        const key = `${lvl ?? ""}|${f.id}`;
        const where = `(${f.at.x},${f.at.y})${f.rotate ? ` rotate ${f.rotate}` : ""}`;
        let rec = byPiece.get(key);
        if (!rec) {
          rec = { ...(lvl !== undefined ? { level: lvl } : {}), id: f.id, where: [] };
          byPiece.set(key, rec);
        }
        if (!rec.where.includes(where)) rec.where.push(where);
      }
    };
    if (levels.length > 0) for (const l of levels) add(l.level, l.ir);
    else add(undefined, ir);
  }
  const out: RepairNote[] = [];
  for (const [key, rec] of byPiece) {
    if (rec.where.length < 2) continue;
    const span = book.get(key)?.span;
    out.push({
      id: rec.id,
      reason:
        `could not be settled — repair's own passes cycle between ${rec.where.length} positions for it ` +
        `(${rec.where.join(" ↔ ")}), so no arrangement satisfies every rule here; the plan keeps the ` +
        `canonical one. Move it, resize it, or move what it conflicts with.`,
      ...(span ? { span } : {}),
      ...(rec.level !== undefined ? { level: rec.level } : {}),
    });
  }
  return out;
}

/**
 * ONE corrective pass: parse, resolve, move every piece by the highest-priority
 * closed-form fix until nothing moves, and re-emit. A pure function of `source` — which
 * is what lets {@link repair} iterate it and canonicalise the cycle it lands in.
 *
 * Each pass applies fixes in resolved source order, so overlap separation has a
 * deterministic mover. A piece with no unambiguous move is left where it stands and
 * reported; a piece that returns to a position it has already held is parked on the
 * canonical member of the cycle it is walking, and reported.
 */
function repairPass(
  source: string,
  { book, world, proposals, pay, review }: RepairContext,
  record: boolean,
  pins: Pins,
  /** Filled with the pieces whose move did not stand: off a stair, into a walk that was short already, or one that not every storey
   *  drawing the statement wanted ({@link checkedRun} pins them). */
  undone: Pins = new Map(),
): RepairResult {
  const unresolved: RepairNote[] = [];
  const noted = new Set<string>();
  /**
   * Record a declined fix. Dedup is per (storey, id, reason): furniture ids are unique
   * within a LEVEL, so on a multi-storey plan the same `wc` id exists on every floor and a
   * globally-keyed dedup would silence the upper storeys' notes.
   */
  const note = (id: string, why: NoteReason, span?: Span, level?: number, seenIds?: Set<string>): void => {
    const reason = typeof why === "string" ? why : why.reason;
    const key = `${level ?? ""}|${id}|${reason}`;
    seenIds?.add(id);
    if (!noted.has(key)) {
      noted.add(key);
      const entry = { id, reason, ...(span ? { span } : {}), ...(level !== undefined ? { level } : {}) };
      if (typeof why !== "string") proposals.set(entry, why);
      unresolved.push(entry);
    }
  };

  const parsed = parse(source);
  if (!parsed.plan || parsed.diagnostics.some((d) => d.severity === "error")) {
    note("plan", `the source does not parse — fix the syntax errors first (\`${CLI_NAME} compile --json\`)`);
    return { source, changes: [], unresolved, changed: false };
  }
  // The parse stage memo shares its PlanNode across callers on the contract that it is
  // never mutated downstream (see parser.ts). repair rewrites furniture placement nodes
  // in place before printing, so it must work on a private deep clone — without this, a
  // second repair() of the same source read the already-moved cached AST and reported
  // zero changes (same input, history-dependent output: an ADR 0006 violation).
  const plan = structuredClone(parsed.plan);
  const input = resolvePlan(source, { world });
  const { ir, levels } = input;
  if (!ir) {
    // No resolved geometry ⇒ no positions to reason about. Say so: a plan that does not
    // resolve is exactly the case where a silent `changed: false` reads as "all clear".
    note("plan", `the plan does not resolve — fix the errors first (\`${CLI_NAME} validate\`), then re-run repair`);
    return { source, changes: [], unresolved, changed: false };
  }

  // One storey is one building as far as geometry goes — its own walls, rooms, doors and
  // circulation — so a multi-storey plan is repaired level by level against that level's
  // own IR. The statements live in ONE cloned AST (each level's nodes are disjoint), so
  // every storey's rewrites land in the same source and are printed once at the end.
  const storeys: Array<{ level?: number; ir: ResolvedPlan }> =
    levels.length > 0 ? levels.map((l) => ({ level: l.level, ir: l.ir })) : [{ ir }];
  // The shafts each storey is reached by, as `describe()` and lint read them, so a storey
  // with no front door is guarded on the walks its circulation facts report.
  const inputs = levels.map((l) => ({ level: l.level, ir: l.ir }));
  const ground = levels.length > 0 ? buildingGround(inputs, DEFAULT_TOL) : undefined;
  const incomplete = new Set<number>();
  const arrivals = ground
    ? arrivalRuns(inputs, ground.grounded, ground.roomReach, incomplete)
    : new Map<number, readonly ArrivingRun[]>();
  // The stair floor a piece is moved off is the one `W_FURNITURE_ON_STAIR` reads: on a
  // multi-storey plan that includes the head of a flight arriving from below. A plan without a
  // stair reads none.
  const floors = stairFloorsOf(ir, levels);
  const drawnBy = drawnByStatement(storeys);
  const asked: FurnitureEdit[] = [];
  // A cycle may end at a wall even when it began with a push. Keep the order:
  // an earlier walk refusal cannot depend on a move tried later.
  const trail: { level?: number; ref: string; step: TrialStep }[] = [];
  let incompleteTrail = false;
  for (const st of storeys) {
    // Preserve every placement on a storey whose access routes cannot be guarded.
    // drawnBy still includes it, so a shared statement cannot be moved elsewhere either.
    if (st.level !== undefined && incomplete.has(st.level)) {
      note(
        "plan",
        "furniture left in place because the transfer search could not check every route",
        undefined,
        st.level,
      );
      continue;
    }
    const stairs = floors.get(st.level) ?? [];
    const seenIds = new Set<string>();
    pushAll(
      asked,
      repairStorey(
        st.ir,
        plan,
        drawnBy,
        st.level,
        (id, reason, span) => note(id, reason, span, st.level, seenIds),
        (id, step) => {
          // Reserve recording and replay before keeping each entry.
          if (review(3)) trail.push({ level: st.level, ref: `${st.level ?? ""}|${id}`, step });
          else incompleteTrail = true;
        },
        seenIds,
        book,
        record,
        st.level !== undefined ? (arrivals.get(st.level) ?? []) : [],
        pins,
        stairs,
        undone,
        st.level !== undefined ? ground?.notWayIn(st.level) : undefined,
        pay,
      ),
    );
  }

  const edits = agreeStoreys(asked, drawnBy, note, undone);
  if (!edits.length) return { source, changes: [], unresolved, changed: false };
  // A call becoming a clause can still compile. Treat a failed read-back
  // like an unattributed failure so the same bounded replay isolates it.
  type Failure = { errors: Diagnostic[] | undefined; plan?: PlanNode };
  let checks = 0;
  let existing: Diagnostic[] | undefined;
  function check(): string | Failure {
    checks++;
    const candidate = checkedPlan(plan, source, "repair");
    if (candidate === undefined) return { errors: undefined };
    const trial = repairErrors(candidate, world);
    if (!trial.errors.length) return candidate;
    // The input resolved above. Only its drawing estimate can mask trial errors.
    existing ??= resolvedRepairErrors(source, input);
    const errors = newRepairErrors(existing, trial);
    return errors.length ? { errors, plan: trial.plan } : candidate;
  }
  const proposed = check();
  if (typeof proposed === "string")
    return { source: proposed, changes: edits.flatMap((e) => e.changes), unresolved, changed: true };

  for (let i = edits.length - 1; i >= 0; i--) Object.assign(edits[i]!.node, edits[i]!.before);
  const attribute = editAttribution(plan, storeys, edits);
  let accepted = source;
  const changes: RepairChange[] = [];
  const trialNoteCount = unresolved.length;
  const refused = new Set<string>();
  /** The note each refused piece is held with, should the run be repeated without its move. */
  const declined: Pins = new Map();
  function refuse(edit: FurnitureEdit, errors: Diagnostic[] | undefined, budget = false): void {
    for (const c of edit.changes)
      note(
        c.id,
        { reason: `proposed ${c.kind === "moved" ? "move" : "turn"}: ${c.reason}`, refused: c.kind },
        c.span,
        c.level,
      );
    // A combined edit lists its move first. The proposed turn above is independent.
    const pieces = edit.changes.filter((c, i) => i === 0 || c.level !== edit.changes[i - 1]!.level);
    for (const { id, span, level, kind } of pieces) {
      refused.add(resolvedKey(book, level, id));
      const decline = (reason: string) => {
        const pin: Refusal = { reason, refused: kind };
        const ref = resolvedKey(book, level, id);
        if (!declined.has(ref)) declined.set(ref, pin);
        note(id, pin, span, level);
      };
      if (!errors) {
        const limit = budget ? ` within the ${MAX_REPAIR_CHECKS_PER_PASS}-check limit` : "";
        decline(`left ${echoName(id)} in place: its edit could not be written back safely${limit}`);
      } else if (budget)
        decline(
          `left in place: the batch produced ${errors[0]!.code} and reached the ${MAX_REPAIR_CHECKS_PER_PASS}-check limit`,
        );
      else
        for (const d of errors) decline(`left in place: moving ${echoName(id)} would produce ${d.code} — ${d.message}`);
    }
  }

  // The AST starts and ends each trial with exactly the accepted edits applied.
  // A known failure belongs to this exact candidate, including its spans.
  function replay(batch: FurnitureEdit[], parentErrors: Diagnostic[] | undefined, known?: Failure): boolean {
    let failure = known;
    if (!failure) {
      if (checks >= MAX_REPAIR_CHECKS_PER_PASS) {
        for (const edit of batch) refuse(edit, parentErrors, true);
        return false;
      }
      const prior = batch.map((edit) => {
        const placement = placementOf(edit.node);
        Object.assign(edit.node, edit.after);
        return placement;
      });
      const trial = check();
      if (typeof trial === "string") {
        accepted = trial;
        for (const edit of batch) pushAll(changes, edit.changes);
        return true;
      }
      for (let i = batch.length - 1; i >= 0; i--) Object.assign(batch[i]!.node, prior[i]);
      failure = trial;
    }
    const { errors } = failure;
    if (batch.length === 1) {
      refuse(batch[0]!, errors);
      return false;
    }
    const attributed = errors && attribute(failure.plan, errors, new Set(batch));
    if (attributed?.size) {
      const remaining = [];
      for (const edit of batch) {
        const causes = attributed.get(edit);
        if (causes) refuse(edit, causes);
        else remaining.push(edit);
      }
      // An empty remainder is the already checked baseline. Otherwise confirm it once;
      // the diagnostic cap can expose more culprits after the first ones are removed.
      if (remaining.length) replay(remaining, errors);
      return false;
    }
    if (checks >= MAX_REPAIR_CHECKS_PER_PASS) {
      for (const edit of batch) refuse(edit, errors, true);
      return false;
    }
    const mid = Math.floor(batch.length / 2);
    const leftAccepted = replay(batch.slice(0, mid), errors);
    replay(batch.slice(mid), errors, leftAccepted ? failure : undefined);
    return false;
  }
  replay(edits, proposed.errors, proposed);
  // A refused piece keeps its own trial history. A neighbour stopped by that trial
  // needs a fresh diagnosis, even if its last note no longer names the piece it yielded to.
  const changedFloors = new Set<number | undefined>();
  const displaced = new Set<string>();
  for (const { level, ref, step } of trail) {
    if (step === "moved") {
      if (refused.has(ref)) {
        displaced.add(ref);
        changedFloors.add(level);
      }
    } else if (step === "layout" ? changedFloors.has(level) : displaced.has(`${level ?? ""}|${step.peer}`)) {
      displaced.add(ref);
    }
  }
  // A neighbour that made way for a refused move would be left displaced for nothing. {@link checkedRun} holds the
  // refused pieces and runs again, and the neighbour is then read beside the piece where it really stands.
  if (changes.some((c) => displaced.has(resolvedKey(book, c.level, c.id))))
    for (const [ref, pin] of declined) if (!undone.has(ref)) undone.set(ref, pin);
  for (let i = 0; i < trialNoteCount; i++) {
    const u = unresolved[i]!;
    const ref = resolvedKey(book, u.level, u.id);
    if (refused.has(ref)) {
      u.reason = `during the proposed edit: ${u.reason}`;
      continue;
    }
    if (u.reason.startsWith(COLUMN_NOTE)) continue;
    const detail = proposals.get(u);
    const pair = detail && "peer" in detail ? detail : undefined;
    if (
      displaced.has(ref) ||
      (pair && displaced.has(`${u.level ?? ""}|${pair.peer}`)) ||
      (incompleteTrail && u.id !== "plan")
    )
      proposals.set(u, { recheck: true, blocked: pair?.blocked });
  }
  return { source: accepted, changes, unresolved, changed: accepted !== source };
}

/** What one furniture statement draws on the whole plan. */
interface Drawn {
  pieces: number;
  /** The storeys that draw it. */
  levels: (number | undefined)[];
  /** Does one storey draw it more than once? One position cannot serve both pieces. */
  repeated: boolean;
}

/** What each furniture statement draws, over every storey, keyed by {@link instKey}. Counted on the
 *  pieces drawn, so a call in an untaken `if` does not count. */
type DrawnBy = ReadonlyMap<string, Drawn>;

function drawnByStatement(storeys: readonly { level?: number; ir: ResolvedPlan }[]): DrawnBy {
  const out = new Map<string, Drawn>();
  for (const { ir, level } of storeys)
    for (const e of ir.elements) {
      if (e.kind !== "furniture") continue;
      const f = e as RFurniture;
      if (f._file) continue;
      const k = instKey(f.span, f.category);
      const drawn = out.get(k);
      if (!drawn) out.set(k, { pieces: 1, levels: [level], repeated: false });
      else {
        drawn.pieces++;
        if (drawn.levels[drawn.levels.length - 1] === level) drawn.repeated = true;
        else drawn.levels.push(level);
      }
    }
  return out;
}

/** An edit's new clauses as the source will carry them, for a note: `at (150, 1000)`, `rotate 90`. */
function editWords(e: FurnitureEdit, positionOnly = false): string {
  const words: string[] = [];
  const { at, place, rotate } = e.after;
  if (at && at !== e.before.at) words.push(`\`at (${numStr(litNum(at.x)!)}, ${numStr(litNum(at.y)!)})\``);
  if (place && place !== e.before.place && place.mode === "anchor")
    words.push(`\`inset ${numStr(litNum(place.inset)!)}\``);
  if (!positionOnly && rotate && rotate !== e.before.rotate) words.push(`\`rotate ${numStr(litNum(rotate)!)}\``);
  return words.join(" and ");
}

/** How many storeys a note on a refused shared edit spells out. */
const STOREYS_NAMED = 4;
const SHARED_ADVICE = "give each storey its own statement, or edit it by hand";

/**
 * Settle the statements several storeys draw. Each storey worked out its own edit from the text as
 * written; the one text serves them all, so it is changed only when every storey that draws it asks
 * for the same clauses, as ONE edit carrying every storey's changes. Otherwise it stays as written:
 * each storey that wanted an edit is told what it was for and what the others want, and a piece it
 * had moved goes to `held`, so {@link checkedRun} runs again with that piece in place and its
 * neighbours are not arranged around a move that never happened. That run may still turn the piece,
 * when every storey then asks for the same turn, so the note it is held with speaks of its position.
 */
function agreeStoreys(
  edits: readonly FurnitureEdit[],
  drawnBy: DrawnBy,
  note: (id: string, reason: NoteReason, span?: Span, level?: number) => void,
  held: Pins,
): FurnitureEdit[] {
  const byNode = new Map<FurnitureNode, FurnitureEdit[]>();
  for (const e of edits) {
    const list = byNode.get(e.node);
    if (list) list.push(e);
    else byNode.set(e.node, [e]);
  }
  const out: FurnitureEdit[] = [];
  for (const [node, asked] of byNode) {
    const levels = drawnBy.get(instKey(node.span, node.category))?.levels ?? [];
    const first = asked[0]!;
    if (levels.length < 2) {
      out.push(first);
      continue;
    }
    const text = JSON.stringify(first.after);
    if (asked.length === levels.length && asked.every((e) => JSON.stringify(e.after) === text)) {
      Object.assign(node, first.after);
      out.push({ ...first, changes: asked.flatMap((e) => e.changes) });
      continue;
    }
    const wants = new Map(asked.map((e) => [e.changes[0]!.level, e]));
    // A turn accepted at the original position says nothing about the turn
    // each storey would need at the proposed position. Compare all storeys
    // before shortening the list, and keep an example of the disagreement.
    const position = editWords(first, true);
    const differentPosition = levels.findIndex((l) => {
      const edit = wants.get(l);
      return (edit ? editWords(edit, true) : "") !== position;
    });
    const differentAngle =
      position && differentPosition < 0 ? levels.findIndex((l) => wants.get(l)!.angle !== first.angle) : -1;
    const shown = levels.slice(0, STOREYS_NAMED);
    const other = Math.max(differentPosition, differentAngle);
    if (other >= STOREYS_NAMED) shown[STOREYS_NAMED - 1] = levels[other];
    const disagreement = (positionOnly: boolean): string => {
      const named = shown.map((l) => {
        const edit = wants.get(l);
        const words =
          edit && (differentAngle >= 0 ? `\`rotate ${numStr(edit.angle)}\`` : editWords(edit, positionOnly));
        return `level ${l}: ${words || "no edit"}`;
      });
      if (levels.length > STOREYS_NAMED) named.push(`and ${levels.length - STOREYS_NAMED} more`);
      const why = differentAngle >= 0 ? `agree on ${position} but need different turns there` : "need different edits";
      return `one statement draws it on ${levels.length} storeys, which ${why} (${named.join(", ")}); ${SHARED_ADVICE}`;
    };
    const why = disagreement(false);
    let positions = differentAngle >= 0 ? why : undefined;
    for (const e of asked) {
      // A move pins only the position. A turn still needed at that position
      // gets its own verdict when checkedRun repeats with the pin in place.
      const refused = e.changes.find((c) => c.kind === "moved") ?? e.changes[0]!;
      const { id, span, level } = refused;
      const said = e.changes.map((c) => `proposed ${c.kind === "moved" ? "move" : "turn"}: ${c.reason}`);
      const proposal = `${said.join("; ")} — ${why}`;
      if (refused.kind === "moved") {
        positions ??= disagreement(true);
        const suffix = " — its position is left as written";
        const pin = heldPosition(proposal + suffix, undefined, refused.from);
        pin.afterTurn = `proposed move: ${refused.reason} — ${positions}${suffix}`;
        note(id, pin, span, level);
        held.set(`${level ?? ""}|${e.ref}`, pin);
      } else {
        note(id, { reason: `${proposal} — left as written`, refused: "rotated" }, span, level);
      }
    }
  }
  return out;
}

/** The four fields a repair can rewrite. An absent original must also be restored. */
function placementOf(f: FurnitureNode) {
  return { at: f.at, room: f.room, place: f.place, rotate: f.rotate };
}

interface FurnitureEdit {
  node: FurnitureNode;
  /** The resolved id of the piece the edit was worked out for. */
  ref: string;
  /** Proposed direction in the statement's frame, even if no rotate clause changed. */
  angle: number;
  before: ReturnType<typeof placementOf>;
  after: ReturnType<typeof placementOf>;
  changes: RepairChange[];
}

/** Match candidate statement spans to the input's resolved pieces. Formatting preserves the
 * furniture-site traversal, but rewrites offsets. Level and instance distinguish repeated
 * source, and the resolved facing id includes any component namespace. */
function editAttribution(plan: PlanNode, storeys: { level?: number; ir: ResolvedPlan }[], edits: FurnitureEdit[]) {
  const sites = collectSites(plan);
  const key = (level: number | undefined, span: Span | undefined, instance = "") =>
    `${level ?? ""}|${spanKey(span)}|${instance}`;
  const edited = new Map(edits.flatMap((e) => e.changes.map((c) => [key(c.level, e.node.span), e] as const)));
  type Binding = { own?: FurnitureEdit; target?: FurnitureEdit };
  const bindings = new Map<string, Binding | null>();
  for (const { ir, level } of storeys) {
    const pieces = ir.elements.filter((e): e is RFurniture => e.kind === "furniture" && !e._file);
    const byId = new Map(pieces.map((f) => [f.id, edited.get(key(level, f.span))]));
    for (const f of pieces) {
      const k = key(level, f.span, f._instance);
      // Several expanded pieces at the same source location cannot be told apart by span.
      bindings.set(
        k,
        bindings.has(k) ? null : { own: byId.get(f.id), target: f._facing ? byId.get(f._facing) : undefined },
      );
    }
  }
  return (trial: PlanNode | undefined, errors: Diagnostic[], pending: Set<FurnitureEdit>) => {
    const attributed = new Map<FurnitureEdit, Diagnostic[]>();
    if (!trial) return attributed;
    const printed = collectSites(trial);
    if (printed.length !== sites.length) return attributed;
    const spans = printed
      .map(({ f, id }, i) => ({
        printed: f.span,
        original: sites[i]!.id === id && sites[i]!.f.category === f.category ? sites[i]!.f.span : undefined,
      }))
      .filter((s): s is { printed: Span; original: Span } => !!s.printed && !!s.original)
      .sort((a, b) => a.printed.start - b.printed.start);
    // Disjoint furniture statements: sweep once even if every move broke a facing ray.
    let i = 0;
    for (const d of errors.filter((d) => !d.file && d.span).sort((a, b) => a.span!.start - b.span!.start)) {
      while (i < spans.length && spans[i]!.printed.end <= d.span!.start) i++;
      const site = spans[i];
      if (!site || site.printed.start > d.span!.start || site.printed.end < d.span!.end) continue;
      const binding = bindings.get(key(d.level, site.original, d.instance));
      if (!binding) continue;
      let edit = binding.own;
      if ((!edit || !pending.has(edit)) && d.code === "E_FACING_MISS") edit = binding.target;
      if (edit && pending.has(edit)) {
        const ds = attributed.get(edit);
        if (ds) ds.push(d);
        else attributed.set(edit, [d]);
      }
    }
    return attributed;
  };
}

/** The mover and both postcondition checks use the same obstacles, priority
 * order and instance frames. A final check reads only the resolved draft. */
function placementChecks(
  ir: ResolvedPlan,
  standing: RFurniture[],
  stairs: readonly StairZone[],
  pay: PayOutline,
  review = false,
) {
  const grid = ir.grid;
  const walls = ir.walls;
  const doors = ir.elements.filter((e): e is RDoor => e.kind === "door");
  // A door on a stair landing stands above the pieces on the floor, as lint reads it: none is moved for it.
  const floorDoors = doors.filter((d) => !d.on);
  const lintCtx = buildLintContext(ir, DEFAULT_RULESET, LINT_RULES);
  type Landing = { c: RDoor | ROpening; at: BBox };
  // An unmeasured approach can veto a proposed position, but supplies neither
  // a measured conflict nor a rectangle to push an existing piece out of.
  let curveReads = MAX_CURVE_READS;
  const unmeasured: (RDoor | ROpening)[] = [];
  const landingOf = (c: RDoor | ROpening): Landing[] => {
    const at = doorLandingRect(c, DEFAULT_RULESET.doorwayLandingMm);
    if (c.host && (!at || pastBow(c, DEFAULT_RULESET.doorwayLandingMm))) {
      // One entry per passage at most, bounded by the storey's element count.
      curveReads--;
      unmeasured.push(c);
    }
    return at ? [{ c, at }] : [];
  };
  const doorLandings = floorDoors.filter((d) => !isGarageDoor(d)).flatMap(landingOf);
  // A cased opening keeps the same clear approach as a door (`W_DOORWAY_BLOCKED`, PS2.11e), for
  // every piece but a service counter, which stands across one as its servery hatch. One wider
  // than a doorway is cleared only when it is blocked as the input stands (`openingBlock`): a
  // table beside an open-plan join that leaves a doorway's width of it clear is not moved.
  const viewOf = viewsOf(ir);
  const openingLandings = ir.elements
    .filter((e): e is ROpening => e.kind === "opening")
    .filter((o) => {
      if (o.width <= DOORWAY_WIDTH_MM) return true;
      if (review) {
        pay(standing.length);
        for (const f of standing) if (f._seating) pay(stoolCost(f));
      }
      return !opensClear(o, withStools(standing), (r) => storedBehind(lintCtx, o, r), viewOf(o), pay);
    })
    .flatMap(landingOf);
  // What a reach-in closet holds, where it stands at `r`, is kept out of the approach on the other side of the wall
  // alone, as lint reads it.
  const landingsFor = (category: string, r: BBox): BBox[] =>
    (isServiceCounter(category) ? doorLandings : [...doorLandings, ...openingLandings]).map((l) =>
      landingFor(lintCtx, l.c, l.at, r),
    );
  const swings: DoorSwing[] = floorDoors.flatMap((d) => doorLeaves(d));
  const takeSwing: TakeSteps = review
    ? (n) => {
        pay(n);
        return true;
      }
    : ownAllowance();
  const swingHits = swingQuery(swings, takeSwing);
  const roomEls = ir.elements.filter((e): e is RRoom => e.kind === "room");
  const polyRoomEls = roomEls.filter((r) => r.poly !== undefined);
  const roomOf = new Map(roomEls.map((r) => [r.id, r]));
  const roomRects = new Map<string, BBox>(
    roomEls.map((r) => [r.id, { x: r.at.x, y: r.at.y, w: r.size.w, h: r.size.h }]),
  );
  const frames = ownFramesOf(ir);
  /** The view a piece's comparisons are made in. */
  const viewFor = (own: OwnFrame | undefined): OriginView => viewOf(own ? { _instance: own.path } : {});
  const occupants: Occupant[] = [];
  const occupantOf = (rf: RFurniture, ord: number): Occupant => {
    const room = rf.room ? roomRects.get(rf.room) : undefined;
    const drawn = runsReader(rf);
    return {
      ord,
      id: rf.id,
      ref: rf.id,
      category: rf.category,
      ...(rf.span && !rf._file ? { span: rf.span } : {}),
      rect: { x: rf.at.x, y: rf.at.y, w: rf.size.w, h: rf.size.h },
      ...(rf.poly ? { poly: rf.poly } : {}),
      ...(rf.poly && rf._back ? { fronts: facesOf(rf) } : {}),
      ...(drawn ? { drawn } : {}),
      rotate: rf.rotate ?? 0,
      ...(room ? { room } : {}),
    };
  };
  // A piece turns only once its moves are done, so the turn it is read with is the input's.
  const ownRuns = standing.map(runsReader);
  /** Each island's stools where the input has them, by the place of the island among the pieces. */
  const seats = new Map<number, Occupant[]>();
  standing.forEach((rf, ord) => {
    if (review && rf._seating) pay(stoolCost(rf));
    if (rf._seating)
      seats.set(
        ord,
        stoolsOf(rf).map((s) => occupantOf(s, ord)),
      );
  });
  /** The stools of `o`, if it has any, with its corner at `at`: they move with it. */
  const seatsAt = (o: Pick<Occupant, "ord">, at: Point): Occupant[] => {
    const own = seats.get(o.ord);
    if (!own) return [];
    pay(own.length);
    const was = standing[o.ord]!.at;
    return own.map((s) => ({ ...s, rect: { ...s.rect, x: s.rect.x + at.x - was.x, y: s.rect.y + at.y - was.y } }));
  };
  /** Every occupant, each island's stools beside it where it stands now. */
  const solids = (): Occupant[] =>
    seats.size === 0 ? occupants : occupants.flatMap((o) => [o, ...seatsAt(o, rectOfOccupant(o))]);
  /** Everything placed before `ord` that a piece of `category` can collide with
   *  ({@link collidesInPlan}, the predicate `W_FURNITURE_OVERLAP` reads), at its live position —
   *  what the piece yields to. A sofa does not yield to the rug under it, nor a wall-hung TV to
   *  the sideboard under it: lint reads neither pair as an overlap, so the mover must not either. */
  const earlierThan = (ord: number, category: string, view: OriginView): RepairFootprint[] =>
    solids()
      .filter((o) => o.ord < ord && collidesInPlan(category, o.category))
      .map((o) => {
        const reaches = reachesOf(o, view, pay);
        return { id: o.ref, ord: o.ord, rect: view.rect(rectOfOccupant(o)), ...(reaches ? { reaches } : {}) };
      });
  /** What {@link nextFix} reads round a piece of `category` standing at `at` on the plan, in the view
   *  of the instance that draws it. */
  const around = (
    own: OwnFrame | undefined,
    at: BBox,
    ord: number,
    category: string,
    room: BBox | undefined,
  ): Omit<FixCtx, "category" | "rotate" | "pay" | "isFreeAt"> => {
    const view = viewFor(own);
    const runs = ownRuns[ord]?.(view.rect(at));
    return {
      ...(runs ? { runs } : {}),
      payOutline: pay,
      ...(room ? { room: view.rect(room) } : {}),
      ...(own ? { own } : {}),
      earlier: ord === 0 ? [] : earlierThan(ord, category, view),
      walls: view.walls(walls),
      landings: landingsFor(category, at).map(view.rect),
      swingHits: () => swingHits(at, view),
      takeSwing,
      grid,
      stairs: own ? stairs.map((z) => ({ ...z, rect: view.rect(z.rect) })) : stairs,
    };
  };

  // Shared by every pass: past it, a piece among many curves is left where it stands.
  const payCurves = (reads: number): boolean => {
    if (review) pay(reads);
    if (reads > curveReads) return false;
    curveReads -= reads;
    return true;
  };
  let opened: ServingWalls | undefined;
  /** What a reception desk may be served through, in the view of a piece `own` draws. */
  const servingFor = (own: OwnFrame | undefined) => (): ServingWalls => {
    if (review) pay(opened ? (own ? opened.hatches.length : 0) : ir.elements.length);
    opened ??= servingWalls(ir.elements, walls);
    if (!own) return opened;
    const view = viewFor(own);
    return servingWalls(
      opened.hatches.map((h) => view.hosted(h)),
      view.walls(walls),
    );
  };
  let exitFloor: BBox[] | undefined;
  /** The floor inside each way out of the building, as `W_EXIT_APPROACH_BLOCKED` measures it. */
  const exits = (): BBox[] => {
    const { exitApproachMm: push, exitApproachPullMm: pull } = DEFAULT_RULESET;
    const quiet = { ...lintCtx, skip: () => {} };
    exitFloor ??= push === null ? [] : exitApproachStrips(quiet, push, pull ?? push).map((s) => s.strip);
    return exitFloor;
  };
  let held: Set<string> | undefined;
  /** Does a hard `keep` name the piece? Its place is then the author's to settle. */
  const isKept = (id: string): boolean => {
    held ??= new Set(
      (keepResultsOf(ir, []) ?? []).flatMap((r) => (r.grade === "hard" ? r.targets.map((t) => planIdOf(r, t)) : [])),
    );
    return held.has(id);
  };
  let advised = 0;
  /** The search for a place to advise has an allowance of its own, and the final check's pays for it there. */
  const payAdvice = (n: number): void => (review ? pay(n) : chargeSteps(n));
  /** Everything else on the storey as it stands now, for {@link placementClear} to read a place for `ord`. */
  const liveWithout = (ord: number): LintContext => {
    payAdvice(occupants.length);
    const others = occupants.flatMap((o): RFurniture[] => {
      const rf = standing[o.ord]!;
      return o.ord === ord ? [] : [o.piece ? { ...rf, at: { ...o.piece.cur } } : rf];
    });
    return { ...lintCtx, furniture: withStools(others), skip: () => {} };
  };
  /**
   * The position, size and turn that stand `o` against the wall on one of `sides` with its width and depth
   * swapped, as its statement would write them, or null when none of the places tried is clear. Along the wall the
   * piece keeps the end its front is at, then the end its back is at, then its middle: read off the piece, so a
   * turned plan gets the same place.
   */
  const swappedFor =
    (o: Occupant, own: OwnFrame | undefined) =>
    (sides: readonly RectEdge[]): string | null => {
      if (isKept(o.ref)) return "swap W and H in `size`, and find the place its `keep` allows by hand";
      const fr = rectOfOccupant(o);
      const [w, h] = [fr.h, fr.w];
      const back = backEdgeForRotate(o.rotate);
      const front = backEdgeForRotate(o.rotate + 180);
      const rf = standing[o.ord]!;
      const rank = (e: RectEdge): number => (e === back ? 0 : e === front ? 1 : 2);
      const read = withStepMeter(advised, () => {
        const live = liveWithout(o.ord);
        for (const side of [...sides].sort((a, b) => rank(a) - rank(b))) {
          const face = innerFaceOfRoomEdge(fr, side, walls, DEFAULT_RULESET.fixtureWallTolMm);
          if (face === null) continue;
          const level = side === "top" || side === "bottom";
          const [lo, hi] = level ? [fr.x, fr.x + fr.w - w] : [fr.y, fr.y + fr.h - h];
          const frontAtLow = front === (level ? "left" : "top") || back === (level ? "right" : "bottom");
          for (const along of [frontAtLow ? lo : hi, frontAtLow ? hi : lo, (lo + hi) / 2]) {
            const across = side === "top" || side === "left" ? face : face - (level ? h : w);
            const at = {
              x: printed(snapToGrid(level ? along : across, grid)),
              y: printed(snapToGrid(level ? across : along, grid)),
            };
            const box = { ...at, w, h };
            const rotate = rotateForBackEdge(side);
            if (o.room ? !rectInRoomBox(box, o.room) : false) continue;
            if (wallBackedEdges(box, walls, DEFAULT_RULESET.fixtureWallTolMm)[side] === null) continue;
            if (exits().some((z) => rectsOverlap(z, box))) continue;
            if (!placementClear({ ...live, payPlacement: payAdvice }, box, o.category, rotate, rf)) continue;
            const said = own ? ownRect(own, viewFor(own).rect(box)) : box;
            const turn = own ? ownDeg(own, rotate) : rotate;
            return `swap W and H in \`size\` and stand it with its back to the wall: \`at (${numStr(said.x)},${numStr(said.y)}) size ${numStr(said.w)}x${numStr(said.h)}${turn ? ` rotate ${turn}` : ""}\` in place of its position, size and turn`;
          }
        }
        return null;
      });
      advised = read.used;
      return "value" in read ? read.value : SWAP_UNREAD;
    };
  /** `final`: the piece is read where the returned plan has it, against every other piece. `stopped`: what refused the
   *  piece's own next move, where something did ({@link Refusal}). */
  const problem = (o: Occupant, final = false, stopped?: string): string | PairNote | null => {
    if (o.poly) return null; // {@link noteDependentPlacements} reports it.
    const fr = rectOfOccupant(o);
    const rf = standing[o.ord]!;
    const own = rf._instance !== undefined ? frames.get(rf._instance) : undefined;
    // A piece repair may not rewrite is reported as "<fault> — <why it was left alone>".
    // A movable one that simply ran out of fixpoint passes keeps the pass's own advice.
    const why = o.blocked;
    const say = (v: { problem: string; ambiguous?: string }): string =>
      why === undefined
        ? (v.ambiguous ??
          `${v.problem} — ${
            stopped !== undefined
              ? `${stopped}; adjust manually`
              : final
                ? "repair stopped it during a discarded trial. Adjust it manually."
                : "repair's fixpoint ended before it could be placed; adjust manually"
          }`)
        : `${v.problem} — ${why}`;
    const view = viewFor(own);
    if (review) {
      pay(doorLandings.length + (isServiceCounter(o.category) ? 0 : openingLandings.length) + stairs.length);
      for (const w of walls) pay(w.points.length);
    }
    // finalBlockers has already read the wall solids and both sides of each pair.
    const fix = nextFix(
      view.rect(fr),
      {
        ...around(own, fr, final ? 0 : o.ord, o.category, o.room),
        review: review ? pay : undefined,
        category: o.category,
        rotate: o.rotate,
        pay: payCurves,
      },
      final,
    );
    if (fix !== null) {
      const reason = say(fix);
      return fix.peer ? { reason, peer: fix.peer, blocked: why } : reason;
    }
    if (review) for (const room of polyRoomEls) pay(room.poly!.length);
    const verdict = orientationVerdict(
      view.rect(fr),
      o.category,
      o.rotate,
      view.walls(walls),
      polyRoomEls.map(view.room),
      rf._facing !== undefined ? (deg) => ownDeg(own, deg) : undefined,
      servingFor(own),
      rf._clear !== undefined,
      swappedFor(o, own),
    );
    return verdict === null ? null : say(verdict);
  };
  return {
    walls,
    doors,
    landingsFor,
    swings,
    lintCtx,
    roomOf,
    roomRects,
    frames,
    viewFor,
    roomEls,
    polyRoomEls,
    occupants,
    occupantOf,
    solids,
    seatsAt,
    around,
    payCurves,
    unmeasured,
    servingFor,
    swappedFor,
    liveWithout,
    exits,
    problem,
  };
}

/**
 * Repair ONE resolved plan — a single-storey plan, or one `level` of a multi-storey one.
 *
 * `plan` is repair's private AST clone: the statements this pass rewrites are the ones
 * whose resolved instances appear in `ir`, so a storey only ever edits its own floor
 * (statements belonging to another level resolve to nothing here and are left untouched).
 * `note` is already bound to this storey, and `notedIds` tracks the ids it reported so the
 * postcondition sweep below does not double-report them. `book`/`record` carry the
 * caller's own UTF-16 spans across rounds — see {@link SpanBook}.
 */
function repairStorey(
  ir: ResolvedPlan,
  plan: PlanNode,
  /** What each statement draws, over every storey ({@link drawnByStatement}). */
  drawnBy: DrawnBy,
  level: number | undefined,
  note: (id: string, reason: NoteReason, span?: Span) => void,
  trial: (id: string, step: TrialStep) => void,
  notedIds: Set<string>,
  book: SpanBook,
  record: boolean,
  /** The shafts this storey is reached by (`computeCirculation`'s `arrivals`). */
  arrivals: readonly ArrivingRun[],
  /** Pieces {@link repair}'s no-worse check holds where they stand, keyed `${level}|${id}`. */
  pins: Pins,
  /** This storey's stair floor, as `W_FURNITURE_ON_STAIR` reads it ({@link onStairZones}). */
  stairs: readonly StairZone[],
  /** Filled with the pieces whose move did not stand ({@link repairPass}). */
  undone: Pins,
  /** Its doors over the roof of a storey below that are no way in (`buildingGround().notWayIn`). */
  notWayIn: ReadonlyMap<string, number> | undefined,
  pay: PayOutline,
): FurnitureEdit[] {
  const spanKeyFor = (id: string): string => `${level ?? ""}|${id}`;
  /** The span to report for `id`. The first round records each statement's ORIGINAL
   *  span; a later round is parsing a re-printed source, so it reads the book rather
   *  than its own offsets ({@link SpanBook}). */
  const spanOf = (id: string, own: Span | undefined): Span | undefined =>
    record ? own : (book.get(spanKeyFor(id))?.span ?? own);
  const grid = plan.grid;

  // ---- statements ⇄ resolved instances ----
  // One furniture statement can resolve to zero pieces (an untaken `if` branch), one, or
  // many (a `for` body, a twice-instantiated component). Only the one-instance case has a
  // single position to rewrite; the rest are reported, never guessed at.
  const irFurniture = ir.elements.filter((e): e is RFurniture => e.kind === "furniture");
  const {
    walls,
    doors,
    lintCtx,
    roomOf,
    roomRects,
    frames,
    viewFor,
    roomEls,
    polyRoomEls,
    occupants,
    occupantOf,
    solids,
    seatsAt,
    around,
    payCurves,
    unmeasured,
    servingFor,
    swappedFor,
    landingsFor,
    swings,
    liveWithout,
    exits,
    problem,
  } = placementChecks(ir, irFurniture, stairs, pay);
  // Rooms whose floor is a POLYGON, not the rectangle above. Every containment push
  // repair knows ("move it back inside its declared room") is rectangle arithmetic, so
  // a piece belonging to one of these is DECLINED and reported in `unresolved` — never
  // pushed towards a bounding box that includes floor the room does not have.
  const polyRoomIds = new Set(polyRoomEls.map((r) => r.id));
  const byStatement = new Map<string, RFurniture[]>();
  for (const rf of irFurniture) {
    if (rf._file) continue;
    const k = instKey(rf.span, rf.category);
    const list = byStatement.get(k);
    if (list) list.push(rf);
    else byStatement.set(k, [rf]);
  }
  let ownWalls: Map<string, RWall[]> | undefined;
  /** Built when the first `flush` piece of a component asks: nothing else reads the walls. */
  const wallsSeenBy = (own: OwnFrame): RWall[] => {
    ownWalls ??= ownWallsOf(walls, frames);
    return ownWalls.get(own.path) ?? [];
  };
  const sites = collectSites(plan);
  const siteOfKey = new Map<string, Site>();
  const ambiguousKeys = new Set<string>();
  for (const s of sites) {
    const k = instKey(s.f.span, s.f.category);
    if (siteOfKey.has(k)) ambiguousKeys.add(k);
    else siteOfKey.set(k, s);
  }

  const pieces: Piece[] = [];
  irFurniture.forEach((rf, ord) => {
    // Imported pieces remain obstacles. Their source offsets belong to a
    // different file, even when they coincide with an editable statement.
    const k = instKey(rf.span, rf.category);
    const site = rf._file ? undefined : siteOfKey.get(k);
    const own = rf._instance !== undefined ? frames.get(rf._instance) : undefined;
    // Two components may each name a piece `b`: only the resolved id tells them apart.
    const pieceId = own ? rf.id : site?.id;
    const instances = byStatement.get(k) ?? [];
    const drawn = drawnBy.get(k);
    const base = occupantOf(rf, ord);
    const room = base.room;
    // Every statement's ORIGINAL span, under both names a report can use for it: the
    // resolved id (a piece repair may not rewrite) and the statement id (one it can).
    if (record && rf.span && !rf._file) {
      const entry = { span: rf.span, ref: spanKeyFor(rf.id) };
      book.set(entry.ref, entry);
      if (pieceId !== undefined && pieceId !== rf.id) book.set(spanKeyFor(pieceId), entry);
    }
    const blocked = ((): Blocked => {
      if (rf._file) return "it is imported — adjust the placement in its own file";
      if (rf.room !== undefined && polyRoomIds.has(rf.room))
        return `its declared room "${rf.room}" is a polygon (\`room polygon …\`), whose floor is not a rectangle — repair has no containing push for that shape; move the piece by hand`;
      if (!site || ambiguousKeys.has(k))
        return "repair could not tie it back to a single statement in this file (an imported or duplicated statement) — adjust the source it comes from";
      const f = site.f;
      if (drawn?.repeated) {
        const where = site.enc ? `${site.enc.what} at line ${site.enc.line}` : `line ${f.line}`;
        // The first few ids name the run; every piece of it gets this note, so the whole list in
        // each would print the square of the run's length.
        const unnamed = instances.length - SCRIPTED_IDS_SHOWN;
        const shown = instances.slice(0, SCRIPTED_IDS_SHOWN).map((i) => i.id);
        const ids = unnamed > 0 ? `${shown.join(", ")}, and ${unnamed} more` : shown.join(", ");
        // The other storeys' pieces are counted, not named: each is named in its own storey's note.
        const elsewhere = drawn.pieces - instances.length;
        const more = elsewhere > 0 ? `, and ${elsewhere} on other storeys` : "";
        return `its placement is scripted — ${where} expands to ${drawn.pieces} pieces (${ids}${more}), so one statement cannot carry one piece's own position or rotation; edit the source`;
      }
      if (f.against)
        return `it is anchored with \`against wall ${f.against.wall}\`, so the wall decides where it sits — change the \`offset\`/\`side\`, or move what it conflicts with`;
      if (f.againstEdge)
        return `it is anchored with \`against ${f.againstEdge.edge}\` — adjust the offset along that edge, or move what it conflicts with`;
      if (f.place) {
        if (f.place.mode === "anchor" && f.place.inset !== undefined && litNum(f.place.inset) === null)
          return "its `inset` is an expression, so rewriting it would discard that arithmetic — adjust the source";
        return null;
      }
      if (f.polygon) return FIXED_OUTLINE;
      if (f.back) return FIXED_BACK;
      if (!f.at) return "it has no position clause repair understands — adjust the source";
      if (litNum(f.at.x) === null || litNum(f.at.y) === null)
        return "its coordinates are expressions, so rewriting them would discard that arithmetic — adjust the source";
      return null;
    })();
    if (blocked !== null || !site || pieceId === undefined) {
      occupants.push({ ...base, blocked: blocked ?? "it is not a statement repair can rewrite" });
      return;
    }
    const f = site.f;
    /** A box of the plan in the frame the statement is written in. */
    const written = (b: BBox): BBox => {
      return own ? ownRect(own, viewFor(own).rect(b)) : b;
    };
    const size = written(base.rect);
    const p: Piece = {
      site,
      f,
      id: pieceId,
      ord,
      orig: { x: rf.at.x, y: rf.at.y },
      cur: { x: rf.at.x, y: rf.at.y },
      w: rf.size.w,
      h: rf.size.h,
      rotate: rf.rotate ?? 0,
      // A turn `facing` derives is not written out: the clause stays and keeps deriving it, and a
      // `rotate` beside it would state the turn twice (`E_FACING_CONFLICT`).
      rotateDerived: f.rotate === undefined && f.facing === undefined && ownDeg(own, rf.rotate ?? 0) !== 0,
      ...(own ? { own } : {}),
      ...(room ? { room } : {}),
      ...(f.place
        ? {
            place: placeModel(
              f.place,
              own && rf.room ? rf.room.slice(own.path.length + 1) : (rf.room ?? ""),
              written(roomRects.get(rf.room ?? "") ?? base.rect),
              size.w,
              size.h,
              (f.place.mode === "anchor" ? litNum(f.place.inset) : 0) ?? 0,
              f.place.flush ? (own ? wallsSeenBy(own) : walls) : [],
              gapOfResolved(roomOf.get(rf.room ?? "")),
            ),
          }
        : {}),
      trail: [`${rf.at.x},${rf.at.y}`],
      reasons: [],
      stuck: false,
    };
    // Held by the no-worse check: it stays a live occupant the others yield to, but it
    // does not move, and the note says where repair would have put it and what that hit.
    const pin = pins.get(spanKeyFor(rf.id));
    if (pin !== undefined) {
      p.stuck = true;
      // A verdict on a finished plan names the piece alone; this is where it holds it.
      pin.stood ??= { ...p.orig };
      note(p.id, pin, spanOf(p.id, f.span));
    }
    pieces.push(p);
    occupants.push({ ...base, id: p.id, piece: p });
  });

  // ---- circulation guard (ADR 0006/0008) ----
  // A furniture move is rejected if it would newly squeeze any room's entrance walk
  // (or a key route) below the lint threshold. Static geometry (rooms/walls/doors) is
  // hoisted; only the movable furniture varies, so a candidate check is one circulation
  // compute. The guard is active only when there is an entrance to measure a walk from —
  // a front door, or on a storey without one, a shaft arriving from a reachable storey.
  const minPathClear = DEFAULT_RULESET.minPathClearWidthMm;
  const openingEls = ir.elements.filter((e): e is ROpening => e.kind === "opening");
  // Walked from the ways a person arrives by, as `describe().circulation` is (U.1).
  const openRuns = openRunsOf(ir, DEFAULT_TOL);
  const access = arrivalAccess(
    buildDoorAccessGraph(roomEls, doors, DEFAULT_TOL, undefined, openingEls, openRuns, storeyGroundOf(ir)),
    entranceInputs(ir, new Map(roomEls.map((r) => [r.id, roomBox(r)])), false, notWayIn),
  );
  // Furniture NOT under repair's control (against-wall / scripted / expression-placed)
  // stays put; the movable pieces contribute their live position instead.
  const staticFurniture = withStools(occupants.filter((o) => !o.piece).map((o) => irFurniture[o.ord]!));
  const guardActive = access.hasEntrance || arrivals.length > 0;
  // The columns the walk goes around, as `describe()` and lint read them. No move changes them.
  const columnPieces = guardActive
    ? walkSolids(
        [],
        ir.elements.filter((e): e is RColumn => e.kind === "column"),
        { rooms: roomEls, walls, doors, openings: openingEls },
      ).solids
    : [];
  const labelOf = new Map(roomEls.map((r) => [r.id, echoName(nameOrId(r))]));

  /** The pieces repair may move where they stand now, with piece `overrideIdx` at `pos`, each with its stools. */
  const movingWith = (overrideIdx: number, pos: { x: number; y: number }): RFurniture[] =>
    withStools(
      pieces.map((p, i): RFurniture => {
        const at = i === overrideIdx ? pos : p.cur;
        const rf = irFurniture[p.ord]!;
        return {
          ...(rf._seating ? rf : {}),
          kind: "furniture",
          id: p.id,
          category: p.f.category,
          at: { x: at.x, y: at.y },
          size: { w: p.w, h: p.h },
          rotate: p.rotate,
          ...(rf._mirror ? { _mirror: rf._mirror } : {}),
        };
      }),
    );
  /** The rooms `W_ROOM_NO_CLEAR_PATH` finds sealed off at their own doors, by id. A walk that was 0 wide already
   *  says nothing of them. And the rooms whose stairs or doorways are too much to read: such a room comes back as
   *  open, which is not known. The others are read all the same. */
  const sealedWith = (
    overrideIdx: number,
    pos: { x: number; y: number },
  ): { shut: ReadonlySet<string>; unread: ReadonlySet<string> } => {
    const least = DEFAULT_RULESET.minClearAreaM2;
    const unread = new Set<string>();
    const read = computeRoomClearances(
      roomEls,
      [...staticFurniture, ...movingWith(overrideIdx, pos)],
      doors,
      openingEls,
      walls,
      DEFAULT_RULESET.tolMm,
      {
        verticals: lintCtx.verticals,
        minAreaM2: least,
        take: takeStairs,
        short: (id) => unread.add(id),
      },
    );
    const shut = read.filter(
      (r) => !unread.has(r.roomId) && r.hasConnector && r.reachableClearAreaM2 < least && r.totalClearAreaM2 >= least,
    );
    return { shut: new Set(shut.map((r) => r.roomId)), unread };
  };
  const takeStairs = ownAllowance();

  /** Circulation for the current arrangement, with piece `overrideIdx` at `pos`. */
  const closets = reachInRooms(lintCtx);
  // No move changes the walls and columns along a passage: every arrangement is held to one reading of them.
  const passages: PassageWork = {};
  type Readings = Pick<CirculationModel, "rooms" | "routes">;
  const circWith = (overrideIdx: number, pos: { x: number; y: number }): Readings | null => {
    const dyn = movingWith(overrideIdx, pos);
    const measure = (furniture: RFurniture[], deadEnds?: ReadonlySet<string>): CirculationModel | null =>
      computeCirculation(
        roomEls,
        walls,
        doors,
        openingEls,
        furniture,
        // The storey's own arrivals, given only where no door from the ground is (PS0.3).
        walkedFromShafts(access, arrivals, roomEls, ir),
        DEFAULT_TOL,
        undefined,
        withRise(ir),
        ir.elements.filter((e): e is RVoid => e.kind === "void").flatMap(voidPieces),
        arrivals,
        { deadEnds, stats: { navCells: 0, passages } },
        openRuns,
      );
    const all = [...staticFurniture, ...dyn];
    const whole = measure([...staticFurniture, ...columnPieces, ...dyn]);
    if (closets.size === 0 || !whole) return whole;
    // As lint reads them (RM9.35): a reach-in closet's own walk with the closets emptied and none of
    // them crossed, every other room's with their contents.
    // By footprint: a piece may have moved since the closets were read.
    const inWay = all.filter((f) => !inReachIn(lintCtx, { x: f.at.x, y: f.at.y, w: f.size.w, h: f.size.h }));
    const emptied = inWay.length < all.length ? measure([...inWay, ...columnPieces], closets) : whole;
    return {
      rooms: [
        ...whole.rooms.filter((r) => !closets.has(r.roomId)),
        ...(emptied?.rooms ?? []).filter((r) => closets.has(r.roomId)),
      ],
      routes: whole.routes,
    };
  };
  // Baseline circulation of the starting arrangement; updated in place as pieces move so
  // each candidate check is a single compute (the accepted `after` becomes the next `before`).
  let beforeCirc = guardActive ? circWith(-1, { x: 0, y: 0 }) : null;
  const givenCirc = beforeCirc;

  /** The room a piece belongs to: the one it declares, else the one whose floor holds its centre
   *  where the input has it (first in element order). Read to break a snap tie toward a free side. */
  const homeOf = (p: Piece): RRoom | undefined => {
    const rooms = roomEls.filter((r) => !r.circle);
    const declared = irFurniture[p.ord]!.room;
    if (declared !== undefined) return rooms.find((r) => r.id === declared);
    const view = viewFor(p.own);
    const o = view.rect({ x: p.orig.x, y: p.orig.y, w: p.w, h: p.h });
    const c = { x: o.x + o.w / 2, y: o.y + o.h / 2 };
    return rooms.find((r) => pointInRoomBox(c, roomBox(view.room(r))));
  };
  /** Would `p` at footprint `r` (in its own view), and its stools with it, stand clear of every other piece it can collide with
   *  ({@link collidesInPlan}), and inside its room? */
  const freeFor =
    (p: Piece) =>
    (r: BBox): boolean => {
      const at = homeOf(p);
      const view = viewFor(p.own);
      const home = at && roomBox(view.room(at));
      const others = solids().filter((o) => o.ord !== p.ord);
      const was = view.rect(rectOfPiece(p));
      const own = seatsAt(p, p.cur).map((o) => {
        const b = view.rect(o.rect);
        return { category: o.category, r: { ...b, x: b.x + r.x - was.x, y: b.y + r.y - was.y } };
      });
      return [{ category: p.f.category, r }, ...own].every(
        ({ category, r }) =>
          others.every(
            (o) =>
              !collidesInPlan(category, o.category) ||
              !rectsOverlap(r, view.rect(rectOfOccupant(o))) ||
              reachesOf(o, view, pay)?.(r) === false,
          ) &&
          (home === undefined || rectInRoomBox(r, home)),
      );
    };
  /** Does `p` with its corner at `c` leave the room it is in as written, and how many faults is it in there? */
  const faultsAt = (p: Piece, c: Point): { away: number; faults: number } => {
    const at = { ...rectOfPiece(p), ...c };
    const view = viewFor(p.own);
    const r = view.rect(at);
    const ctx = around(p.own, at, p.ord, p.f.category, p.room);
    const runs = ctx.runs ?? [r];
    const on = (z: BBox): boolean => runs.some((q) => rectsOverlap(q, z));
    const others = solids().filter(
      (o) =>
        o.ord !== p.ord &&
        collidesInPlan(p.f.category, o.category) &&
        on(view.rect(rectOfOccupant(o))) &&
        runs.some(reachesOf(o, view, pay) ?? (() => true)),
    ).length;
    const faults =
      others +
      (inWalls(r, ctx.walls, ctx) ? 1 : 0) +
      ctx.landings.filter(on).length +
      (ctx.swingHits()?.length ?? 0) +
      (ctx.stairs ?? []).filter((z) => zoneReads(z, p.f.category) && on(z.rect)).length;
    const home = homeOf(p);
    const stays = home === undefined || rectInRoomBox(r, roomBox(view.room(home)));
    return { away: stays ? 0 : 1, faults };
  };
  /** Does `p` at its live position stand on the stair floor it reads? */
  const onStair = (p: Piece): boolean => {
    const view = viewFor(p.own);
    const at = view.rect(rectOfPiece(p));
    const runs = runsReader(irFurniture[p.ord]!)?.(at) ?? [at];
    return stairs.some((z) => zoneReads(z, p.f.category) && runs.some((r) => rectsOverlap(r, view.rect(z.rect))));
  };

  /** The steps the readings of every place tried on this storey took; past the last, no place is known to be clear. */
  let tried = 0;
  let byOrd: Map<number, Occupant> | undefined;
  /** What the choice between the ways out of an overlap or a doorway reads for `p`, where it stands now. */
  const waysFor = (p: Piece, read: () => void): WayReading => {
    const view = viewFor(p.own);
    const at = rectOfPiece(p);
    const seen = view.rect(at);
    const category = p.f.category;
    /** The plan's own reading of a rectangle in the piece's view. */
    const onPlan = (r: BBox): BBox => ({ ...at, x: at.x + (r.x - seen.x), y: at.y + (r.y - seen.y) });
    const home = homeOf(p);
    const homeBox = home && roomBox(view.room(home));
    const floorAt = (c: Point): boolean =>
      roomEls.some((r) =>
        r.circle
          ? (c.x - r.circle.c.x) ** 2 + (c.y - r.circle.c.y) ** 2 <= r.circle.r ** 2
          : pointInRoomBox(c, roomBox(r)),
      );
    const onFloor = (r: BBox, whole = true): boolean => {
      if (roomEls.length === 0) return true;
      if (homeBox && !pointInRoomBox({ x: r.x + r.w / 2, y: r.y + r.h / 2 }, homeBox)) return false;
      if (homeBox && whole && rectInRoomBox(seen, homeBox)) return rectInRoomBox(r, homeBox);
      const q = onPlan(r);
      const [mx, my] = [Math.min(FLOOR_INSET_MM, q.w / 2), Math.min(FLOOR_INSET_MM, q.h / 2)];
      return [q.x + mx, q.x + q.w / 2, q.x + q.w - mx].every((x) =>
        [q.y + my, q.y + q.h / 2, q.y + q.h - my].every((y) => floorAt({ x, y })),
      );
    };
    let live: LintContext | undefined;
    const free = freeFor(p);
    const walks = !isUnderlay(category);
    /** Steps of the allowance every reading on this storey shares; refused, the reading stops. */
    const payWays = (n: number): boolean => "value" in metered(() => chargeSteps(n));
    const metered = <T>(read: () => T) => {
      const r = withStepMeter(tried, read);
      tried = r.used;
      return r;
    };
    const isClear = (r: BBox): boolean | null => {
      read();
      const clear = metered(() => {
        // The rooms for the floor, and every other piece twice: its own corners' check and the exits'.
        chargeSteps(1 + 9 * roomEls.length + 2 * occupants.length);
        if (!onFloor(r) || !free(r)) return false;
        const q = onPlan(r);
        if (walks && exits().some((z) => rectsOverlap(z, q))) return false;
        live ??= liveWithout(p.ord);
        return placementClear({ ...live, payPlacement: chargeSteps }, q, category, p.rotate, irFurniture[p.ord]!);
      });
      return "value" in clear ? clear.value : null;
    };
    const planWalls = view.walls(walls);
    const tol = DEFAULT_RULESET.fixtureWallTolMm;
    const back = backEdgeForRotate(p.rotate);
    let held: readonly RectEdge[] | undefined;
    /** The sides the piece has against a wall: its back alone where that is one of them. */
    const sides = (): readonly RectEdge[] => {
      if (held) return held;
      const backing = requiresWall(category) ? wallBackedEdges(seen, planWalls, tol) : null;
      held = !backing ? [] : backing[back] !== null ? [back] : backedEdgeList(backing);
      return held;
    };
    const walled = (r: BBox): boolean => {
      if (!payWays(planWalls.length)) return false;
      const backing = wallBackedEdges(r, planWalls, tol);
      return sides().some((e) => backing[e] !== null);
    };
    const slides = (): Way[] => {
      read();
      const near = solids().filter((o) => o.ord !== p.ord && !o.poly && collidesInPlan(category, o.category));
      const landings = landingsFor(category, at);
      const spots = 3 * near.length + landings.length + exits().length;
      if (!payWays(4 * (spots + swings.length))) return [];
      const zones = [
        ...near.flatMap((o) => [view.rect(rectOfOccupant(o)), ...between(o.ord)]),
        ...landings.map(view.rect),
        ...(walks ? exits().map(view.rect) : []),
      ];
      const out: Way[] = [];
      const clr = DEFAULT_RULESET.swingClearanceMm;
      const leaves = swings.map(view.swing);
      for (const e of RECT_EDGES) {
        const level = e === "left" || e === "right";
        // Along a wall at its top or bottom the piece goes left or right, and the other way round.
        if (!sides().some((s) => (s === "top" || s === "bottom") === level)) continue;
        const dir = e === "left" || e === "top" ? -1 : 1;
        const [lo, size] = level ? [seen.x, seen.w] : [seen.y, seen.h];
        const ends = new Set<number>();
        const add = (shift: number): void => {
          const d = snapOut(lo + dir * shift, dir, grid) - lo;
          if (shift <= 0 || ends.has(d)) return;
          ends.add(d);
          out.push({ edge: e, shift, dx: level ? d : 0, dy: level ? 0 : d, near: false });
        };
        for (const z of zones) {
          const [a, len] = level ? [z.x, z.w] : [z.y, z.h];
          const beside = level
            ? z.y < seen.y + seen.h && z.y + z.h > seen.y
            : z.x < seen.x + seen.w && z.x + z.w > seen.x;
          if (beside) add(dir > 0 ? a + len - lo : lo + size - a);
        }
        for (const s of leaves) {
          const exit = swingExit(s, seen, level ? dir : 0, level ? 0 : dir);
          // Past the leaf by its clearance, and by the millimetre its graze counts for.
          if (Number.isFinite(exit)) add(Math.floor(exit) + clr + 1);
        }
      }
      return out;
    };
    const front = (category: string): number => frontNeedMm(DEFAULT_RULESET, category);
    const between = (ord: number): BBox[] => {
      if (!payWays(byOrd ? 1 : occupants.length)) return [];
      byOrd ??= new Map(occupants.map((q) => [q.ord, q]));
      const o = byOrd.get(ord);
      if (!o || (o.poly && !o.fronts)) return [];
      const b = rectOfOccupant(o);
      const zones: BBox[] = [];
      const needs = front(o.category);
      if (o.fronts && needs > 0)
        pushAll(
          zones,
          o.fronts.map((f) => frontClearanceRect(f, needs)),
        );
      else if (needs > 0)
        zones.push(frontClearanceRect({ at: b, size: b, rotate: o.piece?.rotate ?? o.rotate }, needs));
      // Where the piece would stand with the other in its own front.
      const mine = front(category);
      if (mine > 0) zones.push(frontClearanceRect({ at: b, size: b, rotate: p.rotate + 180 }, mine));
      return zones.map(view.rect);
    };
    return {
      snapped: p.reasons.some((r) => r.startsWith("snapped")),
      isClear,
      pay: payWays,
      ...(sides().length > 0 ? { walled } : {}),
      slides,
      onFloor: (r) => onFloor(r),
      onEdge: (r, zones) => !zones.some((z) => rectsOverlap(r, z)) && !hitsWall(r, planWalls) && onFloor(r, false),
      exits: walks ? exits().map(view.rect) : [],
      between,
    };
  };

  const MAX_PASSES = Math.min(64, pieces.length * 6 + 8);
  for (let pass = 0; pass < MAX_PASSES; pass++) {
    let moved = false;
    for (let i = 0; i < pieces.length; i++) {
      const p = pieces[i]!;
      if (p.stuck) continue;
      const at = rectOfPiece(p);
      const view = viewFor(p.own);
      const ref = irFurniture[p.ord]!.id;
      let readLayout = false;
      const free = freeFor(p);
      const fix = nextFix(view.rect(at), {
        ...around(p.own, at, p.ord, p.f.category, p.room),
        category: p.f.category,
        rotate: p.rotate,
        pay: payCurves,
        isFreeAt: (r) => {
          readLayout = true;
          return free(r);
        },
        ways: waysFor(p, () => {
          readLayout = true;
        }),
      });
      if (fix === null) continue;
      if (fix.peer !== undefined) trial(ref, { peer: fix.peer });
      if (readLayout) trial(ref, "layout");
      if ("ambiguous" in fix) {
        const { peer, equal } = fix;
        note(
          p.id,
          peer || equal
            ? { reason: fix.ambiguous, ...(peer ? { peer } : {}), ...(equal ? { equal } : {}) }
            : fix.ambiguous,
          spanOf(p.id, p.f.span),
        );
        p.stuck = true;
        continue;
      }
      const next = view.moved(p.cur, fix.dx, fix.dy, p.orig);
      const key = `${next.x},${next.y}`;
      const back = p.trail.indexOf(key);
      if (back >= 0) {
        // The piece is chasing its own tail: the positions from `back` on are a cycle
        // this pass will walk for ever. Which of them it happens to be standing on right
        // now is an accident of where it started, so it is parked on the cycle's
        // CANONICAL member instead: one that stays in the piece's own room where there is one, then the one in the
        // fewest faults, then the author's own position, which counts as a member, and the lowest `(x, y)`
        // only between equals. The key reads only the cycle and the
        // plan; leaving the piece at the arrival point would make `arch repair` return a
        // different arrangement depending on how many times it had been run. Parking it here keeps the pass its own
        // fixpoint for this piece, so a plan's cycles cannot multiply into one long orbit.
        const cycle = p.trail.slice(back).map((k) => {
          const [x, y] = k.split(",");
          return { x: Number(x), y: Number(y) };
        });
        const ranked = [...cycle, p.orig].map((c) => ({ c, ...faultsAt(p, c) }));
        const moves = (c: Point): number => (c.x === p.orig.x && c.y === p.orig.y ? 0 : 1);
        ranked.sort(
          (a, b) => a.away - b.away || a.faults - b.faults || moves(a.c) - moves(b.c) || a.c.x - b.c.x || a.c.y - b.c.y,
        );
        const canon = { ...ranked[0]!.c };
        if (canon.x !== p.cur.x || canon.y !== p.cur.y) {
          p.cur = canon;
          moved = true;
          if (guardActive) beforeCirc = circWith(-1, canon);
        }
        const cycleNote = `repair cycles between ${cycle.length} positions (${cycle
          .map((c) => `(${c.x},${c.y})`)
          .join(" ↔ ")}). These moves do not resolve the conflict. Move the piece manually.`;
        if (p.reasons.includes(STAIR_REASON)) p.heldNote = cycleNote;
        else note(p.id, cycleNote, spanOf(p.id, p.f.span));
        p.stuck = true;
        continue;
      }
      if (unmeasured.length) {
        const candidate = { ...at, ...next };
        // The approach in a wall at a slant is read as it lies, so a piece in it already may move about in it.
        // A drawn L stands in it by its runs, as in any other: its open corner is floor.
        const drawn = runsReader(irFurniture[p.ord]!);
        const meets = (c: RDoor | ROpening, r: BBox, how: ReturnType<typeof approachAt>): boolean =>
          (drawn?.(r) ?? [r]).some((q) => approachAt(c, q, DEFAULT_RULESET.doorwayLandingMm) === how);
        const unsafe = (c: RDoor | ROpening): boolean => {
          if (c.kind === "opening" && isServiceCounter(p.f.category)) return false;
          const into = c.host?.arc
            ? meets(c, candidate, "unmeasured")
            : meets(c, candidate, "blocked") && !meets(c, at, "blocked");
          return into && !storedBehind(lintCtx, c, candidate);
        };
        const allowed = payCurves(unmeasured.length);
        const near = allowed ? unmeasured.find(unsafe) : undefined;
        if (!allowed || near) {
          note(
            p.id,
            heldPosition(
              near && !near.host?.arc
                ? `would block the clear approach through ${near.kind} "${echoName(near.id)}" in a wall at a slant`
                : near || unmeasured.some((c) => c.host?.arc)
                  ? "cannot rule out blocking an unmeasured approach on a curved wall"
                  : "cannot check every doorway in a wall at a slant within the work limit",
              undefined,
              p.cur,
            ),
            spanOf(p.id, p.f.span),
          );
          p.stuck = true;
          continue;
        }
      }
      // Circulation guard: reject a move that would newly pinch a walk below the
      // threshold, terminating this piece like an "ambiguous" fix (report, don't guess).
      if (guardActive) {
        const after = circWith(i, next);
        const pinched = firstNewPinch(beforeCirc, after, minPathClear);
        if (pinched !== null) {
          trial(ref, "layout");
          const pinch = `pinch the walk to "${labelOf.get(pinched) ?? pinched}" below ${minPathClear} mm`;
          note(
            p.id,
            heldPosition(`a further move would ${pinch}`, `would ${pinch}${LEFT_IN_PLACE}`, p.cur),
            spanOf(p.id, p.f.span),
          );
          p.stuck = true;
          continue;
        }
        beforeCirc = after; // accepted → this arrangement is the new baseline
      }
      if (p.trail.length === 1) trial(ref, "moved");
      p.cur = next;
      p.trail.push(key);
      if (!p.reasons.includes(fix.reason)) p.reasons.push(fix.reason);
      moved = true;
    }
    if (!moved) break;
  }

  // ---- a move off a stair that did not get off it -----------------------------
  // A piece moved off a stair can be pushed back onto it by a later fix (a doorway's approach
  // beside the landing), and cycle there. Its log would then say "moved off the stair" of a
  // piece still on it. It is handed to `undone`, and {@link checkedRun} pins it and runs
  // again, so it stays where the input has it from the start and no piece it pushed on the
  // way stays pushed; this pass puts it back too, so its own output never states the false
  // reason.
  for (const p of pieces) {
    if (!p.reasons.includes(STAIR_REASON) || !onStair(p)) {
      if (p.heldNote !== undefined) note(p.id, p.heldNote, spanOf(p.id, p.f.span));
      continue;
    }
    const pin = heldPosition(
      STAIR_UNDONE,
      `${STAIR_PROBLEM}, and ${STAIR_UNDONE} — left in place; move it by hand`,
      p.orig,
    );
    undone.set(spanKeyFor(irFurniture[p.ord]!.id), pin);
    p.cur = { ...p.orig };
    p.reasons = [];
    note(p.id, pin, spanOf(p.id, p.f.span));
  }

  // ---- a walk left narrower, or a room sealed off --------------------------------
  // Asked once of the finished arrangement, which also holds the pieces a cycle was parked on. Each piece that moved
  // is put back and moved again on its own, in the order written and after the pieces the plan drew in a wall, so the
  // one whose move does it is found by what it does: it alone is held, and the others keep their moves. As above,
  // {@link checkedRun} pins it and runs again. A piece drawn in a wall has to come out of it, so it keeps its move
  // where a walk that was short already stays open, and the report says what the walk lost.
  const nowhere = { x: 0, y: 0 };
  const wentOff = pieces.filter((p) => p.cur.x !== p.orig.x || p.cur.y !== p.orig.y);
  if (wentOff.length > 0) {
    const ends = wentOff.map((p) => {
      const view = viewFor(p.own);
      const box = { ...rectOfPiece(p), ...p.orig };
      const drawn = around(p.own, box, p.ord, p.f.category, p.room);
      return { p, to: p.cur, inWall: inWalls(view.rect(box), view.walls(walls), drawn) };
    });
    const putBack = (): void => {
      for (const { p } of ends) p.cur = { ...p.orig };
    };
    putBack();
    const sealedBefore = sealedWith(-1, nowhere);
    for (const { p, to } of ends) p.cur = to;
    type End = (typeof ends)[number];
    /** Does the piece stand in the room, where it was or where it goes? */
    const standsIn = ({ p, to }: End, id: string): boolean => {
      const room = roomRects.get(id);
      return !!room && [p.orig, to].some((at) => rectsOverlap({ ...rectOfPiece(p), ...at }, room));
    };
    /** A room these moves shut, or one they stand in that can no longer be read, which may be shut. Of a room that
     *  could not be read as it was written nothing is known, and nothing is asked. */
    const newlySealed = (
      now: ReturnType<typeof sealedWith>,
      moved: readonly End[],
    ): { id: string; unread: boolean } | undefined => {
      const fresh = (ids: ReadonlySet<string>): string[] =>
        [...ids].filter((id) => !sealedBefore.shut.has(id) && !sealedBefore.unread.has(id));
      const shut = fresh(now.shut)[0];
      if (shut !== undefined) return { id: shut, unread: false };
      const unread = fresh(now.unread).find((id) => moved.some((e) => standsIn(e, id)));
      return unread === undefined ? undefined : { id: unread, unread: true };
    };
    const narrows = guardActive && firstNarrowed(givenCirc, circWith(-1, nowhere), minPathClear) !== null;
    if (narrows || newlySealed(sealedWith(-1, nowhere), ends) !== undefined) {
      putBack();
      let now = givenCirc;
      for (const end of [...ends.filter((e) => e.inWall), ...ends.filter((e) => !e.inWall)]) {
        const { p, to, inWall } = end;
        const i = pieces.indexOf(p);
        const after = guardActive ? circWith(i, to) : null;
        const narrowed = guardActive ? firstNarrowed(now, after, minPathClear) : null;
        const shut = newlySealed(sealedWith(i, to), [end]);
        const nameOf = (id: string): string => labelOf.get(id) ?? id;
        const lost =
          shut !== undefined
            ? shut.unread
              ? `need "${nameOf(shut.id)}" read again, which is too much to read: it may be shut off at its door`
              : `seal "${nameOf(shut.id)}" off at its door`
            : narrowed &&
              `narrow the walk to "${nameOf(narrowed.id)}"${narrowed.from < minPathClear ? `, already below ${minPathClear} mm,` : ""} from ${numStr(narrowed.from)} to ${numStr(narrowed.to)} mm`;
        if (lost) {
          const must = inWall && shut === undefined && narrowed!.to > 0 && narrowed!.from < minPathClear;
          if (!must) {
            const pin = leftInPlace(`moving it to (${to.x},${to.y}) would ${lost}`, p.orig);
            trial(irFurniture[p.ord]!.id, "layout");
            undone.set(spanKeyFor(irFurniture[p.ord]!.id), pin);
            p.reasons = [];
            note(p.id, pin, spanOf(p.id, p.f.span));
            continue;
          }
          note(p.id, `had to ${lost}, to stand clear of the wall — widen it by hand`, spanOf(p.id, p.f.span));
        }
        p.cur = to;
        now = after;
      }
    }
  }

  // ---- realise every move -----------------------------------------------------
  // A move is only real if the source repair is about to WRITE resolves back to it. The
  // write is therefore planned here, before anything downstream reads a position: an
  // absolute `at` is grid-snapped by `resolve`, so a target off the grid comes back
  // somewhere repair never evaluated — the change log would promise a position the
  // output does not contain, and the next call would start from a piece nobody had
  // looked at. Planning it now also means the orientation pass below asks "which wall is
  // this piece standing on?" of the piece's FINAL position rather than a proposed one.
  // Only a piece that actually moved is planned: re-pointing an untouched `in <room>`
  // placement at its own snapped coordinate would be a gratuitous rewrite.
  const snap = (v: number): number => snapToGrid(v, grid);
  const writes = pieces.map((p) =>
    p.cur.x === p.orig.x && p.cur.y === p.orig.y ? null : planWrite(p, snap, viewFor(p.own)),
  );
  pieces.forEach((p, i) => {
    const w = writes[i];
    if (w) p.cur = w.target;
  });

  // ---- orientation pass -------------------------------------------------------
  // Positions are final, so "which wall is this piece standing on?" now has a stable
  // answer. A fixture whose facing means something (a WC's cistern, a basin's tap —
  // not a symmetric shower tray) that sits against exactly ONE wall with its back to
  // the room is turned to face that wall. A corner piece has two valid walls; it is turned
  // onto the one `orientationVerdict`'s stated order picks, and the log says why. A turn moves nothing, so it can't
  // pinch a walk — the circulation guard has nothing to re-check. A scripted `rotate`
  // is left alone, exactly as a scripted position is.
  for (const p of pieces) {
    if (p.f.rotate !== undefined && litNum(p.f.rotate) === null) continue;
    const view = viewFor(p.own);
    const verdict = orientationVerdict(
      view.rect(rectOfPiece(p)),
      p.f.category,
      p.rotate,
      view.walls(walls),
      polyRoomEls.map(view.room),
      p.f.facing !== undefined ? (deg) => ownDeg(p.own, deg) : undefined,
      servingFor(p.own),
      p.f.clear !== undefined,
      swappedFor(occupants[p.ord]!, p.own),
    );
    if (verdict === null) continue;
    if ("ambiguous" in verdict) {
      note(p.id, verdict.ambiguous, spanOf(p.id, p.f.span));
      continue;
    }
    p.turn = { from: p.rotate, to: verdict.to, reason: verdict.reason };
  }
  // A lounge seat repair MOVED, by any of its moves (a push out of a wall lands a piece flush on
  // the face; a containment, overlap, doorway or stair move can stop at one too), whose drawn front
  // now lies on a wall face: repair rewrote that statement, so it does not hand it back with
  // `W_SEAT_FACING_WALL` (ruling RM-D80). A straight seat (a sofa, loveseat or armchair) is turned
  // half a turn, which keeps its footprint, so its back is on that wall. Any other such seat is
  // reported in `unresolved` with why it was not turned: an L-sofa (its fronts are inside its box,
  // and half a turn moves its open quadrant), a piece still in a wall where repair left it, a
  // scripted `rotate`, a turn `facing` states, or a seat between two walls (half a turn would put
  // its front on the other one).
  const movedSeats = pieces.filter(
    (p) => !p.turn && (p.cur.x !== p.orig.x || p.cur.y !== p.orig.y) && isLoungeSeat(p.f.category),
  );
  if (movedSeats.length > 0) {
    const hosted = ir.elements.filter((e): e is RDoor | ROpening => e.kind === "door" || e.kind === "opening");
    let read: { walls: RWall[]; segs: WallSegment[]; cuts: ReturnType<typeof wallCutsOf> } | undefined;
    for (const p of movedSeats) {
      const view = viewFor(p.own);
      const seen = view.walls(walls);
      if (read?.walls !== seen)
        read = {
          walls: seen,
          segs: seen.flatMap((w) => segmentsOfWall(w)),
          cuts: wallCutsOf(p.own ? hosted.map(view.hosted) : ir.elements),
        };
      const { segs: seatSegs, cuts: seatCuts } = read;
      const box = view.rect(rectOfPiece(p));
      const seat = {
        category: p.f.category,
        at: { x: box.x, y: box.y },
        size: { w: box.w, h: box.h },
        rotate: p.rotate,
        ...(irFurniture[p.ord]!._mirror ? { _mirror: true as const } : {}),
      };
      const wall = seatFrontWall(seat, seatSegs, seatCuts);
      if (wall === null) continue;
      const fault = `has its front against ${wallRef(walls, wall)} where repair moved it, with no floor in front to sit down from`;
      const to = (p.rotate + 180) % 360;
      const why =
        canonicalFixture(p.f.category) === "sofa_l"
          ? "an L-sofa's fronts are inside its box, and half a turn would move its open quadrant; turn or move it by hand"
          : hitsWall(box, seen)
            ? "it still stands in a wall where repair left it; move it by hand"
            : p.f.rotate !== undefined && litNum(p.f.rotate) === null
              ? "its `rotate` is an expression, which repair does not rewrite; turn it by hand"
              : p.f.facing !== undefined
                ? "its turn is stated by `facing`; face it at a piece in the room, or move it by hand"
                : seatFrontWall({ ...seat, rotate: to }, seatSegs, seatCuts) !== null
                  ? "half a turn would put its front on another wall; move it by hand"
                  : null;
      if (why !== null) {
        note(p.id, `${fault} — ${why}`, spanOf(p.id, p.f.span));
        continue;
      }
      p.turn = { from: p.rotate, to, reason: `turned so its back is on ${wallRef(walls, wall)}` };
    }
  }

  // ---- emit -------------------------------------------------------------------
  const edits: FurnitureEdit[] = [];
  const changedIds = new Set<string>();
  for (let i = 0; i < pieces.length; i++) {
    const p = pieces[i]!;
    const w = writes[i];
    const moved = w && (p.cur.x !== p.orig.x || p.cur.y !== p.orig.y);
    if (!moved && !p.turn) continue;
    const changes: RepairChange[] = [];
    const before = placementOf(p.f);
    const sp = spanOf(p.id, p.f.span);
    if (moved) {
      applyWrite(p, w);
      changes.push({
        id: p.id,
        category: p.f.category,
        kind: "moved",
        from: p.orig,
        to: p.cur,
        via: w.via,
        ...(sp ? { span: sp } : {}),
        reason: [...p.reasons, ...w.extra].join("; "),
        ...(level !== undefined ? { level } : {}),
      });
      changedIds.add(p.id);
    }
    if (p.turn) {
      const to = ownDeg(p.own, p.turn.to);
      p.f.rotate = numExpr(to);
      changes.push({
        id: p.id,
        category: p.f.category,
        kind: "rotated",
        from: p.cur,
        to: p.cur,
        fromRotate: p.turn.from,
        toRotate: p.turn.to,
        via: "rotate",
        ...(sp ? { span: sp } : {}),
        reason: p.own && to !== p.turn.to ? `${p.turn.reason}; ${inOwnFrame(p.own)}` : p.turn.reason,
        ...(level !== undefined ? { level } : {}),
      });
      changedIds.add(p.id);
    }
    const after = placementOf(p.f);
    // Every storey reads a shared statement as written; `agreeStoreys` applies what they agree on.
    if ((drawnBy.get(instKey(p.f.span, p.f.category))?.levels.length ?? 0) > 1) Object.assign(p.f, before);
    edits.push({
      node: p.f,
      ref: irFurniture[p.ord]!.id,
      angle: ownDeg(p.own, p.turn?.to ?? p.rotate),
      before,
      after,
      changes,
    });
  }

  // ---- the postcondition: nothing flagged is left silent ----------------------
  // Every piece repair did NOT change is put back through the same passes one last
  // time. If a fault is still there, it is reported with the reason repair left the
  // piece alone (scripted, `against wall`, expression coordinates, …). Pieces already
  // reported above keep their (more specific) note — this only closes the silence.
  for (const o of occupants) {
    if (o.piece && changedIds.has(o.id)) continue;
    if (notedIds.has(o.id)) continue;
    const reason = problem(o);
    if (reason !== null) note(o.id, reason, spanOf(o.id, o.span));
  }
  // No pass moves a piece off a column, so each one drawn into a column is reported, moved or not.
  const columnsStanding =
    columnParts(
      ir.elements.filter((e): e is RColumn => e.kind === "column"),
      walls,
      [...doors, ...openingEls],
      ownAllowance(),
    ) ?? [];
  const take = ownAllowance();
  for (const o of columnsStanding.length > 0 ? occupants : []) {
    if (isUnderlay(o.category)) continue;
    if (!take(pairReads(columnsStanding.length))) break;
    const r = rectOfOccupant(o);
    const bodies = o.drawn?.(r) ?? [r];
    const [first, ...more] = new Set(
      columnsStanding
        .filter((p) => bodies.some((b) => intoColumn(b, p)) && (!o.poly || outlineIn(o.poly, p.rect, pay)))
        .map((p) => p.column),
    );
    if (first !== undefined)
      note(
        o.id,
        `${COLUMN_NOTE}${first.id}"${more.length > 0 ? ` and ${more.length} more` : ""} — ${o.blocked ?? "repair moves no piece off a column; move it clear of the column, or make it smaller"}`,
        spanOf(o.id, o.span),
      );
  }

  return edits;
}

/** A rewrite repair intends to make to one statement, and the position that rewrite
 *  will actually resolve back to. Planned before it is applied, because whether a move
 *  is real at all depends on where the written clause lands. */
interface PlannedWrite {
  /**
   * The position the emitted source **resolves to** — not the position the movers asked
   * for. They differ whenever the write is an absolute `at` on a gridded plan, and that
   * difference is what the change log has to report: `to` is a promise about the output.
   */
  target: { x: number; y: number };
  /** The expressions to write for an absolute `at`, in the statement’s own frame. */
  at?: FurnitureNode["at"];
  via: NonNullable<RepairChange["via"]>;
  extra: string[];
  /** The `inset` value, when the placement can express the move as one. */
  inset?: number;
}

/**
 * Decide how a piece's repaired position gets written back into its own statement, in
 * the form the author used — and, crucially, **where that write will land**.
 *
 * An absolute `at` is simply re-pointed. A room-anchored placement is first tried as a
 * minimal `inset` edit ({@link insetForTarget}), which keeps the placement declarative
 * (and, with `flush`, keeps measuring from the wall face). Only when no single `inset`
 * reaches the repaired position does the placement become an absolute `at` — and then
 * the rotation the anchor had *derived* is written out explicitly, because an absolute
 * piece derives nothing and dropping it would silently spin the fixture.
 *
 * The `at` branch **grid-snaps**, because `resolve` does (`elements/furniture.ts`: the
 * absolute path is the one place the grid still applies). Without that, repair reported
 * a `to` the output did not contain — a `in <room> centered` piece resolves off-grid,
 * so re-pointing it at `(550,900)` on `grid 100` came back at `(600,900)`, and 37 of
 * 400 generated plans shipped a change log that disagreed with their own source. The
 * `inset` branch needs no snap for the mirror-image reason: a room-anchored coordinate
 * is resolver-derived and is *not* snapped, and {@link insetForTarget} already proves
 * its own forward reproduction.
 *
 * Inside a `place`d component the statement's numbers are the component's own: the grid, the
 * room's edges and the `inset` are all read there, as `resolve` reads them, and the result is
 * carried back to the plan by the instance's frame.
 */
function planWrite(p: Piece, snap: (v: number) => number, view: OriginView): PlannedWrite {
  const own = p.own;
  const there = own ? ownRect(own, view.rect(rectOfPiece(p))) : rectOfPiece(p);
  const cur = { at: { x: there.x, y: there.y }, size: { w: there.w, h: there.h } };
  const onPlan = (at: Point): Point => {
    if (!own) return at;
    const to = transformRect(own.toPlan, at, cur.size).at;
    // An axis the move leaves alone reads as it did: the way there and back is not exact.
    const settle = (v: number, was: number): number => (Math.abs(v - was) <= SAME_MM ? was : v);
    return { x: settle(to.x, p.orig.x), y: settle(to.y, p.orig.y) };
  };
  if (p.place && p.f.place && p.f.place.mode === "anchor") {
    const i = insetForTarget(p.place, cur.at, (v) => v, own ? SAME_MM : 0);
    if (i !== null) {
      // The `inset` is what the source carries, so round IT and read the position back
      // out of the placement's own linear model (`coord = base + coef * inset`, the
      // arithmetic `insetForTarget` just inverted). Reporting the pre-rounding target
      // would promise a position the rewritten statement does not resolve to.
      const ri = printed(i);
      const axis = (ax: InsetAxis): number => (ax.coef === 0 ? ax.base : ax.base + ax.coef * ri);
      const at = { x: axis(p.place.x), y: axis(p.place.y) };
      return {
        target: onPlan(at),
        via: "inset",
        inset: ri,
        extra: [
          `re-expressed as \`inset ${numStr(ri)}\`${p.place.flush ? " from the wall face" : ""} (was ${p.place.inset})`,
        ],
      };
    }
  }
  // Only round a coordinate the move changes. An untouched literal can
  // carry extra digits or a sign, or resolve to another value on the grid.
  function axis(key: "x" | "y"): Expr {
    const value = snap(cur.at[key]);
    const old = p.f.at?.[key];
    if (old && Math.abs(snap(litNum(old)!) - value) <= (own ? SAME_MM : 0)) return old;
    return numExpr(printed(value));
  }
  const at = { x: axis("x"), y: axis("y") };
  const resolved = { x: snap(litNum(at.x)!), y: snap(litNum(at.y)!) };
  const target = onPlan(resolved);
  const framed = own && (resolved.x !== target.x || resolved.y !== target.y) ? [inOwnFrame(own)] : [];
  if (!p.place || !p.f.place) return { target, at, via: "at", extra: framed };
  const place = p.f.place;
  const clause = place.mode === "centered" ? "centered" : `anchor ${place.anchor}`;
  return {
    target,
    at,
    via: "placement",
    extra: [
      `\`in ${p.place.roomId} ${clause}\` could not express the move as an \`inset\`, so it became an absolute \`at\``,
      ...framed,
    ],
  };
}

/** Apply a {@link planWrite} decision to the AST clone. `p.cur` is already the plan's
 *  {@link PlannedWrite.target}, where {@link PlannedWrite.at} resolves, so what is written and what
 *  is reported are one position. */
function applyWrite(p: Piece, w: PlannedWrite): void {
  const place = p.f.place;
  if (w.via === "inset") {
    // `planWrite` only chooses this branch for an `anchor` placement (`centered` anchors
    // no edge, so no `inset` can move it) — the narrowing follows that, not a guess.
    if (place?.mode === "anchor") p.f.place = { ...place, inset: numExpr(w.inset!) };
    return;
  }
  if (w.via === "placement") {
    p.f.place = undefined;
    p.f.room = p.place!.roomId; // keep the ownership the `in <room>` carried
    if (p.rotateDerived && p.f.rotate === undefined) {
      const rotate = ownDeg(p.own, p.rotate);
      p.f.rotate = numExpr(rotate);
      w.extra.push(`the anchor-derived \`rotate ${rotate}\` is now written out`);
    }
  }
  p.f.at = w.at;
}
