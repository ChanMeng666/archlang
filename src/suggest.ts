/**
 * `suggestTopology(source)` — topology repair suggestions as DATA, never applied.
 *
 * Per [ADR 0005](../docs/adr/0005-facts-and-lint-not-an-architect.md) the compiler
 * is a faithful renderer and never invents architecture. This is the *advisory*
 * counterpart to `arch lint`: for the connectivity faults a generator most often
 * produces — a room with no path back to the entrance (`W_ROOM_UNREACHABLE`), a
 * bedroom with no window (`W_BEDROOM_NO_WINDOW`), a building with no way in
 * (`W_NO_ENTRANCE`), and a wet room reachable only through a bedroom
 * (`W_BATH_VIA_BEDROOM`) — it emits concrete, ready-to-paste `.arch` statements
 * (each referencing its host wall by a stable ref, or by absolute coordinates — see
 * the next paragraph) that would resolve the
 * fault, with a rationale. Recheck the affected rule after each proposed edit
 * and withhold unproved candidates. The agent (or human) chooses;
 * nothing here edits the plan.
 *
 * Every candidate references its host wall only by a STABLE ref that cannot silently
 * re-bind: an author-declared wall id, else a unique wall category, else absolute
 * coordinates (see {@link composeOpening}). A positional auto-id (`partition_3`) is
 * never emitted, since a later same-category wall would re-index it and corrupt a
 * persisted suggestion.
 *
 * Pure and deterministic: rooms are processed in source order; each candidate is
 * the midpoint of the longest opening-free run of a shared/exterior wall, ordered
 * by that run's length. Zero-dependency; built on the same resolve + access-graph
 * layer as `describe`/`lint`. A separate MAX_EVAL_STEPS step meter pays for
 * the candidate search across storeys, including polygon cuts in room probes.
 */

import { resolutionAsWritten, resolvePlan } from "./resolve-full.js";
import { wallPhraseOf } from "./wall-ref.js";
import {
  connectorConnection,
  connectorFaces,
  DEFAULT_CLEAR_ALLOWANCE_MM,
  EXTERIOR_NODE,
  pointInRoomBox,
  roomBox,
  type AnalyzeOptions,
} from "./analyze.js";
import { outsideRooms } from "./analyze/outward-probe.js";
import { outdoorRing } from "./elements/outdoor.js";
import { accessDigraph, buildDoorAccessGraph, unwalkableGroundAt } from "./analyze/access-graph.js";
import { storeyGroundOf } from "./analyze/ground-walk.js";
import { rectOf } from "./analyze/size-rect.js";
import { isBedroom, isPrivateBedroom, isKitchen, isWetRoom } from "./analyze/room-uses.js";
import { reachFrom } from "./analyze/reach-from.js";
import { storeyWalkDigraph, buildingGround } from "./analyze/storey-walk.js";
import { closedAlongEdge } from "./analyze/egress-walk.js";
import { isCirculation } from "./analyze/room-kind-checks.js";
import { wetRoomsOnlyViaBedroom } from "./analyze/fixture-clearance.js";
import { litOtherwise, otherLight, type RoofLit, windowLacked, windowLights } from "./analyze/daylight.js";
import { buildingContexts } from "./lint/storeys.js";
import type { LevelNode } from "./ast.js";
import type { BBox } from "./geometry/rect.js";
import {
  hostInfoForWalls,
  segmentLength,
  segmentPointAlong,
  segmentsOfWall,
  wallFaceProbes,
  type WallSegment,
} from "./geometry.js";
import {
  collinearOverlapLength,
  effectiveVertices,
  outlineBoxes,
  polygonEdges,
  VERTEX_EPS,
} from "./geometry/polygon.js";
import { edgeRoomName, wallsNamed } from "./attach.js";
import { printedAttachment } from "./attach-pos-fix.js";
import { compileUncached } from "./compile-uncached.js";
import { evaluationSteps } from "./ir/side-table-reads.js";
import { lintAfterCompileWithCoverage, lintRulesOf } from "./lint.js";
import { DEFAULT_RULESET, type LintOptions, type LintRuleset } from "./lint/ruleset.js";
import type { LintCoverage } from "./lint/coverage.js";
import { countAnalysisWithin } from "./analysis-steps.js";
import { MAX_REROLL_PROOF_STEPS, REROLL_STEPS_PER_ANALYSIS_STEP } from "./reroll.js";
import { BUILTIN_REGISTRY } from "./registry.js";
import type { Diagnostic } from "./diagnostics.js";
import { ownerOfSpan } from "./diagnostic-owner.js";
import { addedWarnings } from "./pinch-compare.js";
import { chargeSteps, StepLimitSignal, withoutStepMeter, withStepMeter } from "./expr.js";
import { arcOpeningVoid } from "./geometry/arc-opening.js";
import { alongHost, type Standing as PlacedOpening } from "./host-spot.js";
import { chargeFloorProbes, roomsAtOpening, roomsOfWindow } from "./analyze/connector-facts.js";
import { mainRoom } from "./analyze/frontage.js";
import { DOOR_HEAD, type WINDOW_HEAD, WINDOW_SILL } from "./datum.js";
import { fmt3 as numStr, plainDigits, snapToGrid } from "./num-format.js";
import type { Point, Statement } from "./ast.js";
import type { RColumn, RDoor, RFurniture, ROpening, RRoom, RWall, RWindow, ResolvedPlan } from "./ir.js";
import {
  exitSpans,
  floorSpans,
  hangingsAt,
  PLAIN_LEAF,
  standingOf,
  wallSpans,
  type Standing,
} from "./suggest-places.js";
import { openBoundaryIds } from "./opening-junctions.js";
import { openRunsOf } from "./analyze/access-graph.js";
import { openRunsStop } from "./analyze/storey-walk.js";
import { perimeterReach } from "./analyze/edge-cover.js";
import { openingOnEdge, windowServesRoom } from "./analyze/connector-checks.js";
import { isLivingOrDining } from "./analyze/nav-grid.js";
import { nameOrId } from "./element-name.js";

/** One concrete statement that would resolve a suggested fault, with a reason. */
export interface SuggestionCandidate {
  /** A complete `.arch` statement to paste. References its host wall by a stable ref
   *  — `on <id>`, `on <category>` (when unique), or absolute `at (x, y)` — never a
   *  positional auto-id (see {@link composeOpening}). */
  insertText: string;
  /** Why this candidate is proposed (which wall, what it connects / lights). */
  rationale: string;
  /** The `compile` and `lint` warnings that pasting this statement alone adds, under the rules asked
   *  for, each with its message. Absent when there are none. `level` names the storey only when it is
   *  not the suggestion's. Among choices with an equally good route (through a hall before through a
   *  bedroom, inside before outside), those without any come first. */
  warnings?: Array<{ code: string; message: string; level?: number }>;
  /** Warnings the plan has already that read differently with this statement pasted, each with its new
   *  message: another figure, or something more in the way. It can be better or worse than before, which
   *  a warning's data does not say, so the order of the choices does not take it into account. One that
   *  only leaves something out is not listed. Absent when there are none. */
  standingWarnings?: Array<{ code: string; message: string; level?: number }>;
}

/** A topology suggestion: a fault, the `W_*` code it would resolve, and 1–3
 *  candidate statements ordered best-first. */
export interface Suggestion {
  /** Human-readable description of the fault. */
  problem: string;
  /** The lint code this suggestion would resolve. */
  code: "W_ROOM_UNREACHABLE" | "W_BEDROOM_NO_WINDOW" | "W_NO_ENTRANCE" | "W_BATH_VIA_BEDROOM";
  /** Id of the room the suggestion is about. For a missing entrance this is
   * the first choice. Each alternative names its own room in its rationale. */
  roomId: string;
  candidates: SuggestionCandidate[];
  /** On a plan of `level` blocks only: the storey the room is on (RM9.10). Ids repeat across
   *  storeys, so this says which storey's room `roomId` names. */
  level?: number;
  /** Source offset of the closing brace for a storey, or for a flat plan whose final
   * `}` is in a comment. Otherwise the last `}` in the source is the insertion point. */
  insertAt?: number;
}

/** Preferred nominal widths for a suggested opening (mm). A ruleset that asks more of a door gets it ({@link doorWidth}). */
const DOOR_WIDTH = 900;
const WINDOW_WIDTH = 1200;
// Minimum usable heights for advice only. The compiler accepts shorter openings.
const MIN_DOOR_HEAD = 1900;
const MIN_WINDOW_HEIGHT = 400;
// Doors and windows share the same default head. Check that alignment
// against both declarations without exporting a second constant to edit mode.
const OPENING_HEAD: typeof WINDOW_HEAD = DOOR_HEAD;
/** Clear space (mm) kept on each side of an existing opening when siting a new one, or the ruleset's mullion where
 *  that is wider ({@link clearanceOf}). */
const OPENING_CLEARANCE = 100;
const clearanceOf = (rules: LintRuleset): number => Math.max(OPENING_CLEARANCE, rules.minMullionMm);
/** Depth (mm) of the strip kept clear inside a room in front of a new door between two rooms, from the
 *  room's edge: a door sited where furniture intrudes into it would open onto the piece. */
const APPROACH_DEPTH = 900;
/** How many other places a choice may try after its own warns about where the opening stands. */
const MAX_OTHER_PLACES = 6;

/** The warnings about where in its wall an opening stands, which another place or hanging can avoid.
 *  A choice that adds one is never offered. */
const PLACE_CODES: ReadonlySet<string> = new Set([
  "W_SWING_OBSTRUCTED",
  "W_DOORWAY_BLOCKED",
  "W_LEAF_ACROSS_DOORWAY",
  "W_OPENING_AT_JUNCTION",
  "W_DOOR_NEAR_CORNER",
  "W_EXIT_APPROACH_BLOCKED",
  "W_GRID_SNAPPED",
]);

/** The nominal width of a suggested door: {@link DOOR_WIDTH}, or the narrowest the reader's own rules
 *  pass where that is more (`W_DOOR_CLEARANCE`, and `W_PATH_TOO_NARROW` at the door itself), rounded
 *  up to the grid and to the three decimals printed, so the door drawn is no narrower either. */
function doorWidth(rules: LintRuleset, { grid }: ResolvedPlan): number {
  const askedBy = (r: LintRuleset) => Math.max(r.minDoorWidthMm, r.minPathClearWidthMm + DEFAULT_CLEAR_ALLOWANCE_MM);
  const asked = askedBy(rules);
  // A coarse grid can draw 900 narrower. That is for rules stricter than the defaults to refuse.
  const drawn900 = asked <= askedBy(DEFAULT_RULESET) ? DOOR_WIDTH : snapToGrid(DOOR_WIDTH, grid) || DOOR_WIDTH;
  if (asked <= Math.min(DOOR_WIDTH, drawn900)) return DOOR_WIDTH;
  const least = Math.ceil(asked * 1000 - 1e-6) / 1000;
  const snapped = snapToGrid(least, grid);
  return snapped < least ? snapToGrid(snapped + grid, grid) : snapped;
}

interface Edge {
  axis: "h" | "v";
  /** The constant coordinate of the edge line (y for a horizontal edge, x for vertical). */
  fixed: number;
  /** The edge's extent along the other axis. */
  lo: number;
  hi: number;
}

/** Direction along the fixed axis from the room through this edge. */
const outwardOf = (rect: BBox, e: Edge): 1 | -1 => (e.fixed === (e.axis === "h" ? rect.y : rect.x) ? -1 : 1);

/** The four edges of a room rectangle: top, bottom (horizontal), left, right (vertical). */
function edgesOf(r: BBox): Edge[] {
  return [
    { axis: "h", fixed: r.y, lo: r.x, hi: r.x + r.w },
    { axis: "h", fixed: r.y + r.h, lo: r.x, hi: r.x + r.w },
    { axis: "v", fixed: r.x, lo: r.y, hi: r.y + r.h },
    { axis: "v", fixed: r.x + r.w, lo: r.y, hi: r.y + r.h },
  ];
}

/** The along-edge span a wall segment shares with edge `e` (centreline tolerance or straight wall face),
 *  or null when the segment does not lie on the edge line. */
function segOnEdge(s: WallSegment, e: Edge, tol: number, window: boolean): { lo: number; hi: number } | null {
  if (s.arc && !window) return null; // A chord is not a wall along a straight room edge.
  const reach = s.arc ? tol : perimeterReach(s.thickness, tol);
  const isH = Math.abs(s.a.y - s.b.y) < VERTEX_EPS;
  const isV = Math.abs(s.a.x - s.b.x) < VERTEX_EPS;
  if (e.axis === "h") {
    if (!isH || Math.abs((s.a.y + s.b.y) / 2 - e.fixed) > reach) return null;
    const lo = Math.max(Math.min(s.a.x, s.b.x), e.lo);
    const hi = Math.min(Math.max(s.a.x, s.b.x), e.hi);
    return hi - lo > 0 ? { lo, hi } : null;
  }
  if (!isV || Math.abs((s.a.x + s.b.x) / 2 - e.fixed) > reach) return null;
  const lo = Math.max(Math.min(s.a.y, s.b.y), e.lo);
  const hi = Math.min(Math.max(s.a.y, s.b.y), e.hi);
  return hi - lo > 0 ? { lo, hi } : null;
}

/** Keep the station on the wall, including any arcs before this straight stretch.
 * A vertex in the middle of a straight run is not an end an opening has to clear. */
interface Run extends WallSegment {
  before: number;
}

/** Consecutive, axis-aligned and still travelling in the same direction. */
function continues(prev: Run, next: WallSegment): boolean {
  const { a, b } = next;
  return (
    !prev.arc &&
    !next.arc &&
    ((prev.a.x === a.x && a.x === b.x && (a.y - prev.a.y) * (b.y - a.y) > 0) ||
      (prev.a.y === a.y && a.y === b.y && (a.x - prev.a.x) * (b.x - a.x) > 0))
  );
}

function wallRuns(wall: RWall) {
  const runs: Run[] = [];
  let total = 0;
  for (const s of segmentsOfWall(wall)) {
    const prev = runs.at(-1);
    if (prev && continues(prev, s)) {
      prev.b = s.b;
    } else runs.push({ ...s, before: total });
    total += segmentLength(s);
  }
  // A closed wall may start partway along a straight side. Measure the part
  // before the seam at negative stations, wrapping only when printing.
  const first = runs[0],
    last = runs.at(-1);
  if (wall.closed && first && last && first !== last && continues(last, first)) {
    first.a = last.a;
    first.before = last.before - total;
    runs.pop();
  }
  return { wall, runs, total };
}

type Host = ReturnType<typeof wallRuns>;
type HostRun = { host: Host; segment: Run };

/** Try the wall covering most of this edge first, then the others in the same order.
 * A longer wall can be completely occupied by an existing opening. */
function hostsForEdge(e: Edge, hosts: Host[], tol: number, exterior: boolean, window: boolean) {
  const choices: Array<{ host: Host; covered: number; segment: Run }> = [];
  for (const host of hosts) {
    if (host.wall._derived?.open || (exterior && host.wall.category !== "exterior")) continue;
    let covered = 0;
    let longest = 0;
    let segment: Run | undefined;
    for (const s of host.runs) {
      const on = segOnEdge(s, e, tol, window);
      if (!on) continue;
      const span = on.hi - on.lo;
      covered += span;
      // Probe the ground across the wall alongside this edge, even when the wall bends.
      if (span > longest) {
        longest = span;
        segment = s;
      }
    }
    if (segment) choices.push({ host, covered, segment });
  }
  chargeSteps(sortCost(choices.length));
  return choices.sort((a, b) => b.covered - a.covered || (a.host.wall.id < b.host.wall.id ? -1 : 1));
}

const sortCost = (n: number) => n * Math.ceil(Math.log2(n + 1));

/** Ids of rooms (other than `selfId`) that share edge `e` — a wall neighbour across it. */
function neighboursOnEdge(e: Edge, rooms: RRoom[], selfId: string, tol: number): string[] {
  const out: string[] = [];
  const ea: Point = e.axis === "h" ? { x: e.lo, y: e.fixed } : { x: e.fixed, y: e.lo };
  const eb: Point = e.axis === "h" ? { x: e.hi, y: e.fixed } : { x: e.fixed, y: e.hi };
  for (const r of rooms) {
    if (r.id === selfId) continue;
    // A polygon neighbour is tested against ITS OWN edges: a suggested "exterior" door
    // must not land on a wall an L-shaped gallery is actually behind.
    if (r.poly) {
      const shares = polygonEdges(r.poly).some(([a, b]) => collinearOverlapLength(ea, eb, a, b, tol) > 0);
      if (shares) out.push(r.id);
      continue;
    }
    const rect = rectOf(r);
    const edges = e.axis === "h" ? [rect.y, rect.y + rect.h] : [rect.x, rect.x + rect.w];
    const onLine = edges.some((f) => Math.abs(f - e.fixed) <= tol);
    if (!onLine) continue;
    const [lo, hi] = e.axis === "h" ? [rect.x, rect.x + rect.w] : [rect.y, rect.y + rect.h];
    if (Math.min(hi, e.hi) - Math.max(lo, e.lo) > 0) out.push(r.id);
  }
  return out;
}

/**
 * Where along edge `e` each neighbouring room lies across it ({@link neighboursOnEdge}'s rooms,
 * in its order): the run of `e` that room's own edge shares, clipped to `e`, so a door placed in
 * it opens into THAT room and no other (PS0.6). Redundant vertices do not split a straight
 * side, even at the seam of a polygon ring.
 */
function neighbourRunsOnEdge(
  e: Edge,
  rooms: RRoom[],
  selfId: string,
  tol: number,
  /** Which way is ACROSS the edge, away from the room: `-1` for a top or left edge, `+1` else. */
  outward: 1 | -1,
  probe = tol,
): Array<{ id: string; lo: number; hi: number }> {
  const ids = new Set(neighboursOnEdge(e, rooms, selfId, tol));
  const out: Array<{ id: string; lo: number; hi: number }> = [];
  const ea: Point = e.axis === "h" ? { x: e.lo, y: e.fixed } : { x: e.fixed, y: e.lo };
  const eb: Point = e.axis === "h" ? { x: e.hi, y: e.fixed } : { x: e.fixed, y: e.hi };
  const along = (p: Point): number => (e.axis === "h" ? p.x : p.y);
  for (const r of rooms) {
    if (!ids.has(r.id)) continue;
    if (r.poly) chargeSteps(3 * r.poly.length);
    const spans: Array<[number, number]> = r.poly
      ? polygonEdges(effectiveVertices(r.poly))
          .filter(([a, b]) => collinearOverlapLength(ea, eb, a, b, tol) > 0)
          .map(([a, b]) => [Math.min(along(a), along(b)), Math.max(along(a), along(b))])
      : [e.axis === "h" ? [rectOf(r).x, rectOf(r).x + rectOf(r).w] : [rectOf(r).y, rectOf(r).y + rectOf(r).h]];
    const box = roomBox(r);
    for (const [lo, hi] of spans) {
      const a = Math.max(lo, e.lo);
      const b = Math.min(hi, e.hi);
      if (!(b > a)) continue;
      // Across the wall, not beside it: a room that overlaps this one along the same side (its
      // edge on the same line, its floor on this side) is no neighbour a door here opens into.
      const mid = (a + b) / 2;
      const off = e.fixed + outward * probe;
      chargeSteps(box.poly?.length ?? 4);
      if (pointInRoomBox(e.axis === "h" ? { x: mid, y: off } : { x: off, y: mid }, box))
        out.push({ id: r.id, lo: a, hi: b });
    }
  }
  return out;
}

/**
 * How well a room serves as the way into another (PS0.6, `skills/archlang/SKILL.md`: never route
 * a room through a bedroom): circulation first, then a living, dining or kitchen space, then any
 * other room that is neither private, then a wet room, then a bedroom last (a studio is a living space). Lower is better.
 */
function wayInTier(r: RRoom): number {
  if (isCirculation(r)) return 0;
  if (isPrivateBedroom(r)) return 4;
  if (isWetRoom(r)) return 3;
  if (isLivingOrDining(r) || isKitchen(r)) return 1;
  return 2;
}

/** The gaps on a single wall run, in increasing edge coordinates. */
function* freeRuns(lo: number, hi: number, sorted: Array<[number, number]>) {
  let cursor = lo;
  for (const [a, b] of sorted) {
    if (a >= hi) break;
    if (a > cursor) yield { lo: cursor, hi: a };
    cursor = Math.max(cursor, b);
    if (cursor >= hi) return;
  }
  if (cursor < hi) yield { lo: cursor, hi };
}

/** Existing openings (door/window/opening) lying on edge `e`, as blocked intervals
 *  (opening span + a clearance margin each side). */
function blockedRuns(
  e: Edge,
  connectors: readonly PlacedOpening[],
  tol: number,
  clearance: number,
): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  for (const c of connectors) {
    if (!openingOnEdge(c, e.axis === "h", e.fixed, tol)) continue;
    const pos = e.axis === "h" ? c.at.x : c.at.y;
    const half = c.width / 2 + clearance;
    out.push([pos - half, pos + half]);
  }
  return out;
}

/** Along-edge intervals of edge `e` where furniture inside room `rect` intrudes into
 *  the door-approach strip — the band inside the room along `e`, `depth`
 *  deep. A door sited over such a span would open straight onto the piece, so these
 *  spans are blocked for DOOR candidates only; windows (which don't swing) ignore them.
 *  Axis-aligned throughout; fail-open — a piece clear of the strip contributes nothing. */
function furnitureBlockedRuns(e: Edge, rect: BBox, furniture: BBox[], depth: number): Array<[number, number]> {
  // The strip spans the full edge along-axis; on the perpendicular (depth) axis it
  // reaches `depth` from the edge line into the room interior. The edge sitting
  // below the room centre is a min-side (top/left) edge — the interior lies past it.
  const centre = e.axis === "h" ? rect.y + rect.h / 2 : rect.x + rect.w / 2;
  const [depthLo, depthHi] = e.fixed < centre ? [e.fixed, e.fixed + depth] : [e.fixed - depth, e.fixed];
  const out: Array<[number, number]> = [];
  for (const f of furniture) {
    const [pLo, pHi] = e.axis === "h" ? [f.y, f.y + f.h] : [f.x, f.x + f.w];
    if (Math.min(pHi, depthHi) - Math.max(pLo, depthLo) <= 0) continue; // clear of the strip depth
    const [aLo, aHi] = e.axis === "h" ? [f.x, f.x + f.w] : [f.y, f.y + f.h];
    const lo = Math.max(aLo, e.lo);
    const hi = Math.min(aHi, e.hi);
    if (hi > lo) out.push([lo, hi]);
  }
  return out;
}

/** A raw candidate before ordering (carries its run length for the sort). */
interface RawCandidate extends SuggestionCandidate {
  tier?: number;
  from: string;
  to: string | null;
  len: number;
  wallId: string;
  pct: number;
  /** The side of the room it is on, and the room beyond. */
  side: string;
  /** Where the grid draws it. */
  spot: Spot;
  /** Other places in the same wall, and other hangings, best first, for when this one warns. */
  others?: () => RawCandidate[];
}

/** An opening as it would stand, before it is written in the plan. */
type Spot = Pick<PlacedOpening, "at" | "width"> & { host: WallSegment };

/** The wall left between two openings that `W_OPENING_OVERLAP` would report, under 0 where they overlap.
 *  Undefined where at least `clearance` is left or they are in different walls. */
function pierBetween(a: Spot, b: Spot, clearance: number): number | undefined {
  const half = (a.width + b.width) / 2;
  const reach = half + clearance - VERTEX_EPS;
  const off = { x: Math.abs(a.at.x - b.at.x), y: Math.abs(a.at.y - b.at.y) };
  if (a.host.arc || b.host.arc) {
    const apart = Math.hypot(off.x, off.y);
    return a.host.wallId === b.host.wallId && apart < reach ? apart - half : undefined;
  }
  const level = (s: WallSegment) => Math.abs(s.a.y - s.b.y) < VERTEX_EPS;
  if (level(a.host) !== level(b.host)) return undefined;
  const [along, across] = level(a.host) ? [off.x, off.y] : [off.y, off.x];
  return along < reach && across < (a.host.thickness + b.host.thickness) / 2 ? along - half : undefined;
}

/** Rank by route, then longest run, breaking ties by wall id and position. */
const byRank = (a: RawCandidate, b: RawCandidate): number =>
  (a.tier ?? 0) - (b.tier ?? 0) ||
  b.len - a.len ||
  (a.wallId < b.wallId ? -1 : a.wallId > b.wallId ? 1 : a.pct - b.pct);
const sortRaw = <T extends RawCandidate>(raw: T[]): T[] => raw.sort(byRank);

/** Point at along-edge coordinate `along` on edge `e`. */
const edgePoint = (e: Edge, along: number): Point =>
  e.axis === "h" ? { x: along, y: e.fixed } : { x: e.fixed, y: along };

/** The width to write so that the grid draws it as written: its first multiple no narrower than the nominal width. */
function gridWidth(nominal: number, grid: number): number {
  const near = snapToGrid(nominal, grid);
  // A grid of more than twice the width leaves it as written.
  if (!near || Math.abs(near - nominal) < VERTEX_EPS) return nominal;
  return near > nominal ? near : snapToGrid(near + grid, grid);
}

/** Print on the selected run itself. A nearest-point projection of the room edge onto
 * the whole wall can jump round a bend. Check the printed station after grid snap,
 * falling back to mm if rounding a percentage would put a jamb outside the gap. */
function composeOpening(
  kind: "door" | "window",
  host: Host,
  run: Run,
  gap: { lo: number; hi: number },
  ref: string | undefined,
  ir: ResolvedPlan,
  /** The width to write. */
  nominal: number,
  /** Settle a place half-way between two grid points here, not by the grid's own rounding. */
  settle: boolean,
) {
  const width = snapToGrid(nominal, ir.grid) || nominal;
  const half = Math.max(width, nominal) / 2;
  const axis = Math.abs(run.a.y - run.b.y) < VERTEX_EPS ? "x" : "y";
  const mid = (gap.lo + gap.hi) / 2;
  let distance = run.before + (run.arc ? mid : Math.abs(mid - run.a[axis]));
  // Half-way between two grid points the place goes to the one nearer the wall's first point, so that a
  // turned or mirrored plan is given the same one. A gap with no room for it has none for the other.
  const offGrid = Math.abs(snapToGrid(mid, ir.grid) - mid);
  if (settle && ir.grid > 0 && !run.arc && Math.abs(offGrid - ir.grid / 2) < VERTEX_EPS) distance -= ir.grid / 2;
  const station = distance < 0 ? distance + host.total : distance;
  const pct = (station / host.total) * 100;
  const snap = (p: Point) => ({ x: snapToGrid(p.x, ir.grid), y: snapToGrid(p.y, ir.grid) });
  const fits = (p: Point) => {
    const pos = run.arc ? alongHost(run, p) : p[axis];
    return pos !== undefined && pos - half >= gap.lo - VERTEX_EPS && pos + half <= gap.hi + VERTEX_EPS;
  };
  if (ref) {
    const before = distance < 0 ? run.before + host.total : run.before;
    const place = (text: string, percent: boolean) => {
      const { offset, length, at } = printedAttachment(run, before, host.total, text, percent, snap);
      if (offset <= 0 || offset > length || !fits(at)) return;
      const position = percent ? text + "%" : text;
      return { at, width, pct, host: run, insertText: `${kind} on ${ref} at ${position} width ${numStr(nominal)}` };
    };
    return place(numStr(pct), true) ?? place(numStr(station), false);
  }
  // The coordinate form binds the nearest wall. Check the actual winner, including ties.
  const along = segmentPointAlong(run, distance - run.before);
  const p = settle ? snap(along) : along;
  const x = numStr(p.x),
    y = numStr(p.y);
  const at = snap({ x: Number(x), y: Number(y) });
  const { host: hit, onWall } = hostInfoForWalls(ir.walls, at);
  if (!hit || !onWall || !fits(at)) return;
  // Two unnamed room outlines may share a side. A tie in source order can
  // select the other outline. Verify the line and probe the actual host.
  const cross = axis === "x" ? "y" : "x";
  if (run.arc) {
    if (hit.wallId !== run.wallId || hit.index !== run.index) return;
  } else if (
    hit.arc ||
    Math.abs(hit.a[cross] - run.a[cross]) > VERTEX_EPS ||
    Math.abs(hit.b[cross] - run.a[cross]) > VERTEX_EPS
  )
    return;
  return { at, width, pct, host: hit, insertText: `${kind} at (${x}, ${y}) width ${numStr(nominal)}` };
}

/** A rationale's name for a wall: its id, or the relation of a derived one (ADR 0028 §3). */
const named = (w: RWall, exterior: boolean): string =>
  w._derived ? wallPhraseOf(w) : `${exterior ? "exterior " : ""}wall "${w.id}"`;

/** `profile` and `ruleset` are the rules `lint()` is run with ({@link LintOptions}): a choice is tried, ranked and
 *  withheld by what lint says under them. Left out, they are lint's defaults. */
export type SuggestOptions = AnalyzeOptions & Pick<LintOptions, "profile" | "ruleset">;

interface SearchResult {
  suggestions: Suggestion[];
  /** Only set where some of the search was not made: a work limit stopped it or what it reads,
   *  or the rules asked for are refused. What is missing then is unread, not absent. */
  incomplete?: true;
}

/**
 * Suggest topology fixes for a plan's connectivity faults. Returns an empty array
 * when the plan has errors (nothing to reason about) or no faults. Deterministic.
 * If a work limit stops the search, or anything it has to read, call onIncomplete once and return
 * any suggestions already proved. The callback runs outside the search meter.
 *
 * `opts.profile` and `opts.ruleset` are the ones `lint()` takes. Where `lint()` refuses them
 * (`E_UNKNOWN_PROFILE`, `E_RULESET_VALUE`) nothing is searched: the answer is empty and
 * onIncomplete is called, so a misspelt profile never reads as a plan with nothing to add.
 */
export function suggestTopology(source: string, opts?: AnalyzeOptions, onIncomplete?: () => void): Suggestion[];
/** The same search, under the rules `lint()` is run with. */
export function suggestTopology(source: string, opts?: SuggestOptions, onIncomplete?: () => void): Suggestion[];
export function suggestTopology(source: string, opts: SuggestOptions = {}, onIncomplete?: () => void): Suggestion[] {
  const result = suggestResolved(source, resolvePlan(source, opts), opts);
  if (result.incomplete) onIncomplete?.();
  return result.suggestions;
}

type RawSuggestion = Omit<Suggestion, "candidates"> & {
  candidates: RawCandidate[];
  /** Run `read` on the choices there are once openings stand at `taken`, best first. */
  beside: <T>(taken: readonly Spot[], read: (candidates: RawCandidate[]) => T) => T;
};

/** Internal counts, exposed to tests of bounded work. */
export interface SuggestWork {
  trials: number;
  evaluation: number;
  drawing: number;
  analysis: number;
  charged: number;
}

type Resolution = ReturnType<typeof resolvePlan>;

/** Read the linked plan from the same compile that checked the drawing. */
function compileTrial(source: string, opts: SuggestOptions) {
  let resolution: Resolution | undefined;
  const result = withoutStepMeter(() =>
    compileUncached(source, opts, undefined, (resolved, plan) => {
      resolution = { ...resolved, plan };
    }),
  );
  return { result, resolution: resolution && resolutionAsWritten(source, resolution, opts) };
}

/** A level and owner distinguish e.g. two obstructed doors on different floors. */
const warningKey = (d: Diagnostic): string => JSON.stringify([d.level, d.code, ownerOfSpan(d.span)?.id]);

type Warnings = NonNullable<SuggestionCandidate["warnings"]>;

/** How many words of `now` are not in `was`. None: it only leaves out some of what `was` said. */
function newWords(now: string, was: string): number {
  chargeSteps(now.length + was.length);
  const left = new Map<string, number>();
  for (const word of was.split(/[\s,]+/)) left.set(word, (left.get(word) ?? 0) + 1);
  return now.split(/[\s,]+/).filter((word) => {
    const n = left.get(word) ?? 0;
    left.set(word, n - 1);
    return n <= 0;
  }).length;
}

/** What a choice says of the plan with it pasted: the warnings it adds, and the standing ones that read differently.
 *  `added` says how many of a code are new on an element, not which: there, a warning said word for word before stands
 *  unchanged, one that only says less is no news, and of the others those nearest to what was said before are the
 *  standing ones. One about a narrow door or passage is known by that place (`src/pinch-compare.ts`). */
function saidOf(
  before: readonly Diagnostic[],
  after: readonly Diagnostic[],
  added: readonly Diagnostic[],
  level?: number,
): { said: Warnings; standing: Warnings } {
  chargeSteps(before.length + 2 * after.length + added.length);
  const pinched = (d: Diagnostic) => !!ownerOfSpan(d.span)?.pinch?.length;
  const fresh = new Set<Diagnostic>();
  const stands = new Set<Diagnostic>();
  /** By element and code: what was said before, how many are new, and those not matched with one of before. */
  const groups = new Map<string, { had: string[]; news: number; open: Diagnostic[] }>();
  const groupOf = (d: Diagnostic) => {
    const key = warningKey(d);
    let group = groups.get(key);
    if (!group) {
      group = { had: [], news: 0, open: [] };
      groups.set(key, group);
    }
    return group;
  };
  for (const d of before) if (!pinched(d)) groupOf(d).had.push(d.message);
  for (const d of added)
    if (pinched(d)) fresh.add(d);
    else groupOf(d).news++;
  for (const d of after) {
    if (pinched(d)) continue;
    const { had, open } = groupOf(d);
    chargeSteps(had.length);
    const at = had.indexOf(d.message);
    if (at >= 0) had.splice(at, 1);
    else open.push(d);
  }
  for (const group of groups.values()) {
    const { had, news } = group;
    const open = group.open.filter((d) => {
      const at = had.findIndex((was) => newWords(d.message, was) === 0);
      if (at >= 0) had.splice(at, 1);
      return at < 0;
    });
    while (open.length > news) {
      const was = news > 0 ? had.pop() : undefined;
      let at = 0;
      if (was !== undefined) {
        const far = open.map((d) => newWords(d.message, was));
        for (let i = 1; i < far.length; i++) if (far[i]! < far[at]!) at = i;
      }
      stands.add(open.splice(at, 1)[0]!);
    }
    for (const d of open) fresh.add(d);
  }
  const list = (of: ReadonlySet<Diagnostic>) =>
    after
      .filter((d) => of.has(d))
      .map((d) => {
        chargeSteps(d.message.length);
        const said: Warnings[number] = { code: d.code!, message: d.message };
        if (d.level !== undefined && d.level !== level) said.level = d.level;
        return said;
      });
  return { said: list(fresh), standing: list(stands) };
}

/** Did a work limit keep lint from judging `code` for this room? Its silence then proves no fix.
 *  @internal Exported for its test. */
export function unjudged(coverage: LintCoverage | null, code: Suggestion["code"], room: string, level?: number) {
  return !!coverage?.families.some((f) =>
    f.skipped?.some((s) => {
      if (s.roomIds ? !s.roomIds.includes(room) || s.level !== level : s.levels && !s.levels.includes(level!))
        return false;
      // These two name the codes they stopped. The others file a reason that one of our rules can give.
      if (s.reason === "plan-budget" || s.reason === "arrival-budget") return !!s.codes?.includes(code);
      if (code === "W_BEDROOM_NO_WINDOW") return s.reason === "enclosure-budget" && f.family === "rooms" && !!s.roomIds;
      return s.reason === "open-run-budget" && f.family === "reachability" && code !== "W_NO_ENTRANCE";
    }),
  );
}

function pasteCheck(
  out: SearchResult,
  tol: number,
  source: string,
  opts: SuggestOptions,
  original: Resolution,
  storeys: ResolvedPlan[],
  work?: SuggestWork,
) {
  const evaluation = evaluationSteps({ ir: original.ir!, levels: original.levels });
  const expanded = storeys.reduce((n, s) => n + s.elements.length + s.walls.length, 0);
  // Keep the search meter for evaluation, drawing and source size. Bound the
  // two independently metered analyses across all storeys and all choices.
  let compileLeft = MAX_REROLL_PROOF_STEPS;
  let lintLeft = MAX_REROLL_PROOF_STEPS;
  let compileSteps = 0;
  let lintSteps = 0;
  let drawing = 0;
  let warnings: Diagnostic[] | null | undefined;
  const cost = (units: number) => Math.max(50_000, 100 * expanded + units) + evaluation + drawing;
  const charge = (units: number, trial: boolean) => {
    const common = cost(units);
    chargeSteps(common);
    compileLeft -= common + compileSteps * REROLL_STEPS_PER_ANALYSIS_STEP;
    lintLeft -= common + lintSteps * REROLL_STEPS_PER_ANALYSIS_STEP;
    if (compileLeft < 0 || lintLeft < 0) throw new StepLimitSignal({});
    if (work) {
      if (trial) work.trials++;
      work.evaluation += evaluation;
      work.drawing += drawing;
      work.analysis += compileSteps + lintSteps;
      work.charged += common + (compileSteps + lintSteps) * REROLL_STEPS_PER_ANALYSIS_STEP;
    }
  };
  // Only these: a `skip` a JavaScript caller passes would hide what an edit breaks.
  const { world, plugins, profile, ruleset } = opts;
  const lintOpts: LintOptions = { world, plugins, profile, ruleset };
  const lintTrial = (text: string, resolution: Resolution) =>
    withoutStepMeter(() => lintAfterCompileWithCoverage(text, lintOpts, resolution));
  const measure = () => {
    // Reserve the same work for a first trial as for the baseline.
    const available = () => (MAX_REROLL_PROOF_STEPS / 2 - cost(source.length)) / REROLL_STEPS_PER_ANALYSIS_STEP;
    const compiled = countAnalysisWithin(available(), () => compileTrial(source, opts));
    if (compiled.stopped) throw new StepLimitSignal({});
    compileSteps = compiled.steps;
    const { pages, svg, diagnostics, errors } = compiled.value.result;
    chargeSteps(pages?.length ?? 1);
    drawing = pages ? pages.reduce((n, p) => n + p.svg.length, 0) : svg.length;
    const linted = countAnalysisWithin(available(), () => lintTrial(source, original));
    if (linted.stopped) throw new StepLimitSignal({});
    lintSteps = linted.steps;
    charge(source.length, false);
    const found = linted.value.diagnostics;
    chargeSteps(diagnostics.length + found.length);
    // The plan resolves but is too large to draw, so no paste can be proved: nothing was ruled out.
    if (errors.length) out.incomplete = true;
    return errors.length ? null : warningsOf(diagnostics, found);
  };
  const warningsOf = (...reports: (readonly Diagnostic[])[]) => {
    const all = reports.flat();
    chargeSteps(3 * all.length);
    return all.filter((d) => d.severity === "warning");
  };
  const order = new Map<string, number>(BUILTIN_REGISTRY.order.map((def, i) => [def.kind, i]));
  const eol = source.includes("\r\n") ? "\r\n" : "\n";
  const taken = new Set<string>();
  const fresh = (kind: string) => {
    if (!taken.size) {
      for (const ir of storeys) {
        chargeSteps(1 + ir.elements.length + ir.walls.length);
        for (const e of ir.elements) taken.add(e.id);
        for (const w of ir.walls) taken.add(w.id);
      }
    }
    for (let i = 1; ; i++) {
      chargeSteps(1);
      const id = `${kind}_suggest_${i}`;
      if (taken.has(id)) continue;
      taken.add(id);
      return id;
    }
  };
  const check = (hint: Suggestion, c: RawCandidate, text: string) => {
    if (warnings === undefined) warnings = measure();
    if (!warnings) return false;
    const at = hint.insertAt ?? source.lastIndexOf("}");
    if (at < 0 || (hint.level !== undefined && hint.insertAt === undefined)) return false;
    charge(source.length + text.length + 2 * eol.length, true);
    const edited = source.slice(0, at) + eol + text + eol + source.slice(at);
    const { result, resolution } = compileTrial(edited, opts);
    if (result.errors.length) return result.diagnostics.some((d) => d.code === "E_DUP_ID") ? "duplicate" : false;
    if (!resolution?.ir) return false;
    const { ir, levels } = resolution;
    chargeSteps(1 + levels.length);
    const page = hint.level === undefined ? ir : levels.find((l) => l.level === hint.level)?.ir;
    if (!page) return false;
    const { from, to, wallId } = c;
    chargeSteps(page.elements.length);
    const rooms = new Map<string, ReturnType<typeof roomBox>>();
    let door: RDoor | undefined;
    let w: RWindow | undefined;
    let corners = 0;
    const kind = hint.code === "W_BEDROOM_NO_WINDOW" ? "window" : "door";
    for (const el of page.elements) {
      // assignIds can skip earlier claims, but a later kind may already
      // own a number reached by pasting several choices together.
      if (
        text === c.insertText &&
        (order.get(el.kind) ?? Infinity) > order.get(kind)! &&
        el.id.startsWith(kind) &&
        /^(door|window)_[1-9]\d*_*$/.test(el.id)
      )
        return "duplicate";
      if (el.kind === "room") {
        rooms.set(el.id, roomBox(el));
        corners += el.poly?.length ?? 4;
      }
      if (el.kind === "door") door = el;
      if (el.kind === "window") w = el;
    }
    if (!rooms.has(from)) return false;
    chargeSteps(corners);
    // Check the actual schedule contacts of the inserted opening.
    if (hint.code === "W_BEDROOM_NO_WINDOW") {
      if (!w?.host || w.host.wallId !== wallId) return false;
      chargeFloorProbes(w.host.thickness, tol, rooms.size, corners);
      const segs = () => {
        chargeSteps(page.walls.length);
        return page.walls.flatMap((wall) => {
          chargeSteps(wall.points.length);
          return segmentsOfWall(wall);
        });
      };
      if (!roomsOfWindow(w, rooms, tol, segs, chargeSteps).ids.includes(from)) return false;
    } else {
      if (!door?.host || door.host.wallId !== wallId) return false;
      chargeFloorProbes(door.host.thickness, tol, rooms.size, corners);
      const { between, ambiguous, straddles } = connectorConnection(door, rooms, tol, "probe", chargeSteps);
      if (ambiguous || straddles || !between.includes(from) || !between.includes(to ?? EXTERIOR_NODE)) return false;
    }
    const { diagnostics: linted, coverage } = lintTrial(edited, resolution);
    chargeSteps(linted.length);
    if (unjudged(coverage, hint.code, from, hint.level)) {
      out.incomplete = true;
      return false;
    }
    if (
      linted.some(
        (d) =>
          d.level === hint.level &&
          (d.code === hint.code || (hint.code === "W_ROOM_UNREACHABLE" && d.code === "W_ROOM_DISCONNECTED")) &&
          (hint.code === "W_NO_ENTRANCE" || (ownerOfSpan(d.span)?.id ?? from) === from),
      )
    )
      return false;
    // Lint takes ground it could not read as open, so its silence proves no way out through this door. Its
    // note is for the whole storey: read this door's own ground, and one onto the street still stands.
    if (door && to === null) {
      const ground = storeyGroundOf(page);
      chargeSteps(rooms.size + corners + ground.outdoors.length + page.walls.length);
      const p = outsideRooms(door, rooms, tol)?.p;
      let unread = false;
      if (p)
        ground.closedAt(p, () => {
          unread = true;
        });
      if (unread) {
        out.incomplete = true;
        return false;
      }
    }
    const after = warningsOf(result.diagnostics, linted);
    const added = addedWarnings(warnings, after, warningKey);
    return {
      ...saidOf(warnings, after, added, hint.level),
      misplaced: added.some((d) => PLACE_CODES.has(d.code ?? "")),
      clean: added.length === 0,
    };
  };
  const kindOf = (hint: Suggestion) => (hint.code === "W_BEDROOM_NO_WINDOW" ? "window" : "door");
  return {
    /** `id` is for a choice that takes the place of one that needed an id, and has it. */
    verify: (hint: Suggestion, c: RawCandidate, id?: string) => {
      let text = c.insertText;
      let result = check(hint, c, text);
      if (result === "duplicate") {
        const kind = kindOf(hint);
        text = `${kind} id=${id ?? fresh(kind)}${text.slice(kind.length)}`;
        result = check(hint, c, text);
      }
      if (!result || typeof result === "string") return;
      return { text, ...result };
    },
    /** A choice as verified, with another id where it has one. */
    renamed: (hint: Suggestion, text: string) =>
      idIn(text) === undefined ? text : text.replace(SUGGESTED_ID, () => ` id=${fresh(kindOf(hint))}`),
  };
}

const SUGGESTED_ID = / id=(\S+)/;
const idIn = (text: string) => SUGGESTED_ID.exec(text)?.[1];

interface Settled {
  text: string;
  /** The warnings it is offered with. */
  said: Warnings;
  /** The standing warnings that read differently with it. */
  standing: Warnings;
  clean: boolean;
  misplaced: boolean;
  /** The choice as ranked, and where it was found to stand. */
  ranked: RawCandidate;
  place: RawCandidate;
}

/** What is offered first for one problem, and the search for a place of its own beside the first choices before it. */
interface First {
  s: RawSuggestion;
  hint: Suggestion;
  /** The choices by themselves, best first. */
  best: Settled[];
  /** Set once every place beside `taken` was read for `own`, the first choice then. */
  apart?: {
    own: Settled;
    taken: readonly Spot[];
    /** The place found, or none as good. */
    moved?: Settled;
    /** `own` as offered behind it, where that is on another side of the room. */
    second?: string;
    /** Was one of the places not read to the end? */
    unread: boolean;
  };
}

/** Check one working choice per problem across all storeys, then keep those off each other, before alternatives.
 * Keep stable order within each group and count only verified openings. */
function suggestionsInOrder(
  out: SearchResult,
  { verify, renamed }: ReturnType<typeof pasteCheck>,
  bare: boolean,
  clearance: number,
) {
  const alternatives: (() => void)[] = [];
  const firsts: First[] = [];
  /** A choice proved for the problem in hand while a better one is looked for, so a work limit does not lose it. */
  let held: (First & { own: Settled }) | undefined;
  const hold = (first: First, c: RawCandidate, proof: Omit<Settled, "ranked">) => {
    // The first one stays, but for a cleaner one of the same tier.
    const was = held?.hint === first.hint ? held.own : undefined;
    if (!was || (proof.clean && !was.clean && c.tier === was.ranked.tier))
      held = { ...first, own: { ...proof, ranked: c } };
  };
  /** `c` as pasted or, where it warns about its place, the first other place that does not: one that adds
   *  no warning at all before one that adds another kind. */
  const settle = (hint: Suggestion, c: RawCandidate, id?: string, keep?: (proof: Omit<Settled, "ranked">) => void) => {
    const own = verify(hint, c, id);
    // With nothing standing in the plan, every choice is offered where the wall's free length puts it.
    if (bare || !own?.misplaced) return own && { ...own, place: c };
    let second: (typeof own & { place: RawCandidate }) | undefined;
    for (const other of c.others?.() ?? []) {
      const proof = verify(hint, other, id);
      if (!proof || proof.misplaced) continue;
      if (proof.clean) return { ...proof, place: other };
      if (second) continue;
      second = { ...proof, place: other };
      keep?.(second);
    }
    return second;
  };
  const offer = (s: RawSuggestion, level?: number, insertAt?: number) => {
    chargeSteps(1 + s.candidates.length);
    const hint: Suggestion = { problem: s.problem, code: s.code, roomId: s.roomId, candidates: [] };
    if (level !== undefined) hint.level = level;
    if (insertAt !== undefined) hint.insertAt = insertAt;
    /** Choices moved along their wall that wait for the longer runs, by their rank in `s.candidates`. */
    const moved = new Map<RawCandidate, NonNullable<ReturnType<typeof settle>>>();
    const best: Settled[] = [];
    let next = 0;
    let fixed = 0;
    let tier: number | undefined;
    const advance = () => {
      while (next < s.candidates.length && fixed < 3) {
        const c = s.candidates[next++]!;
        if (tier !== c.tier) {
          // Only a cleaner choice in the same tier may displace a warning.
          tier = c.tier;
          fixed = best.length;
          if (fixed === 3) return;
        }
        const proof = moved.get(c) ?? settle(hint, c, undefined, (p) => hold({ s, hint, best }, c, p));
        if (!proof) continue;
        const { place } = proof;
        if (place.pct !== c.pct && !moved.has(c)) {
          // It ranks by the run left to it, not by the one it was first found in.
          const waits = { ...c, len: place.len, pct: place.pct };
          hold({ s, hint, best }, c, proof);
          let to = next;
          while (to < s.candidates.length && byRank(s.candidates[to]!, waits) < 0) to++;
          chargeSteps(1 + to - next);
          if (to > next) {
            moved.set(waits, proof);
            s.candidates.splice(to, 0, waits);
            continue;
          }
        }
        if (!best.length) {
          out.suggestions.push(hint);
          firsts.push({ s, hint, best });
        }
        const index = proof.clean ? fixed++ : best.length;
        if (!index) hint.roomId = c.from;
        if (index < 3) {
          best.splice(index, 0, { ...proof, ranked: c });
          if (best.length > 3) best.pop();
        }
        return;
      }
    };
    advance();
    if (next < s.candidates.length)
      alternatives.push(() => {
        while (next < s.candidates.length && fixed < 3) advance();
      });
  };
  /** The first choice as it stands: moved where a place was found for it, and it is still the one that was moved. */
  const leading = ({ best, apart }: First): Settled => (apart?.own === best[0] && apart?.moved) || best[0]!;
  const met = (own: Settled, before: readonly First[]): First | undefined =>
    before.find((t) => pierBetween(leading(t).place.spot, own.place.spot, clearance) !== undefined);
  /** Visit each first choice with those before it on its storey. */
  const eachFirst = (visit: (f: First, before: readonly First[]) => void): void => {
    const storeys = new Map<number | undefined, First[]>();
    for (const f of firsts) {
      const before = storeys.get(f.hint.level) ?? [];
      storeys.set(f.hint.level, before);
      visit(f, before);
      before.push(f);
    }
  };
  /** Move the first choice for each problem off the places of the first choices before it, so that they do not take
   *  one stretch of wall. What was read for the same choices before is not read again. */
  const separate = () =>
    eachFirst((f, before) => {
      const own = f.best[0]!;
      chargeSteps(1 + before.length);
      const taken = before.map((t) => leading(t).place.spot);
      const known = f.apart;
      if (known?.own === own && known.taken.length === taken.length && known.taken.every((p, i) => p === taken[i]))
        return;
      delete f.apart;
      if (!met(own, before)) return;
      const { s, hint } = f;
      const was = out.incomplete;
      delete out.incomplete;
      try {
        const moved = s.beside(taken, (candidates) => {
          for (const c of candidates) {
            if (c.tier !== own.ranked.tier) continue;
            const proof = settle(hint, c, idIn(own.text));
            if (!proof || (own.clean && !proof.clean) || (!own.misplaced && proof.misplaced)) continue;
            const found = { ...proof, ranked: c };
            if (!met(found, before)) return found;
          }
          return;
        });
        const aside = moved && moved.ranked.side !== own.ranked.side;
        const second = aside ? renamed(hint, own.text) : undefined;
        f.apart = { own, taken, moved, second, unread: out.incomplete === true };
      } finally {
        if (was) out.incomplete = was;
      }
    });
  /** What the first choice says where it still meets one offered before it. */
  const crowded = (f: First, before: readonly First[]): string => {
    const own = leading(f);
    const other = met(own, before);
    if (!other) return "";
    const { code, roomId } = other.hint;
    const beside = `beside the ${code === "W_BEDROOM_NO_WINDOW" ? "window" : "door"} suggested first ${code === "W_NO_ENTRANCE" ? "as the entrance" : `for room "${roomId}"`}`;
    const pier = pierBetween(leading(other).place.spot, own.place.spot, clearance)!;
    const read = f.apart?.own === f.best[0] && f.apart?.unread === false;
    return ` ${read ? `No place as good is left for it ${beside}` : `The search stopped before another place ${beside} was checked`}: pasted together, ${pier < -VERTEX_EPS ? "the two overlap" : `the two stand less than ${numStr(clearance)} mm apart`}. Move one along the wall, or paste only one.`;
  };
  return {
    offer,
    finish: () => {
      separate();
      for (const more of alternatives) more();
      // A cleaner alternative can have taken the lead.
      separate();
    },
    /** Write the choices out, a search that a work limit stopped included. Unmetered: each first choice stands for
     *  at least one paste the meter paid for. */
    close: () => {
      if (held && !held.best.length) {
        const { s, hint, best, own } = held;
        best.push(own);
        out.suggestions.push(hint);
        firsts.push({ s, hint, best });
      }
      eachFirst((f, before) => {
        const [own, ...others] = f.best;
        const said = crowded(f, before);
        const lead = leading(f);
        const choice = (b: Settled, text = b.text): SuggestionCandidate => {
          const [was, now] = [idIn(b.text), idIn(text)];
          const read = (list: Warnings) =>
            was === now ? list : list.map((w) => ({ ...w, message: w.message.replaceAll(was!, () => now!) }));
          return {
            insertText: text,
            rationale: b.ranked.rationale,
            ...(b.said.length > 0 ? { warnings: read(b.said) } : {}),
            ...(b.standing.length > 0 ? { standingWarnings: read(b.standing) } : {}),
          };
        };
        // One choice for each side of the room: a place on another side goes ahead of the one it stands for.
        const rest = lead === own ? others : others.filter((b) => b.ranked.side !== lead.ranked.side);
        const second = lead !== own && f.apart?.second !== undefined ? [choice(own!, f.apart.second)] : [];
        const first = choice(lead);
        f.hint.roomId = lead.ranked.from;
        f.hint.candidates = [
          { ...first, rationale: first.rationale + said },
          ...second,
          ...rest.map((b) => choice(b)),
        ].slice(0, 3);
      });
    },
  };
}

/** The parser's comments are ordered, non-overlapping source spans. */
function planClose(source: string, plan: Resolution["plan"]) {
  const comments = plan?.comments ?? [];
  chargeSteps(comments.length + 1);
  let close = source.lastIndexOf("}");
  for (let i = comments.length - 1; i >= 0; i--) {
    const { start, end: stop } = comments[i]!.span;
    if (close >= stop) break;
    if (close >= start) close = source.lastIndexOf("}", start - 1);
  }
  return close;
}

/** Report the same resolution's errors in the CLI without resolving successful inputs twice. */
export function suggestResolved(
  source: string,
  original: Resolution,
  opts: SuggestOptions = {},
  work?: SuggestWork,
): SearchResult {
  const { ir, levels, plan } = original;
  const out: SearchResult = { suggestions: [] };
  if (!ir) return out;
  const { rules, refused } = lintRulesOf({ profile: opts.profile, ruleset: opts.ruleset });
  if (refused.length) return { ...out, incomplete: true };
  const tol = rules.tolMm;
  // Preserve every completed suggestion if even a single face probe runs
  // out of steps. The meter stops the search before evaluating any later site.
  let written: (() => void) | undefined;
  const run = withStepMeter(0, () => {
    chargeSteps(1 + 2 * levels.length);
    const storeys = levels.length ? levels.map((l) => l.ir) : [ir];
    // The suggestions of a plan with no furniture and no door keep their text, a column in it or not.
    for (const s of storeys) chargeSteps(s.elements.length);
    const bare = !storeys.some((s) => s.elements.some((e) => e.kind === "furniture" || e.kind === "door"));
    const sets = (body: readonly Statement[]): boolean => {
      chargeSteps(body.length);
      return body.some(
        (n) => n.kind === "set" && n.target === "door" && n.over.some((o) => o.key === "hinge" || o.key === "swing"),
      );
    };
    const plainLeaf = !plan || !(sets(plan.body) || plan.body.some((n) => n.kind === "level" && sets(n.body)));
    const { offer, finish, close } = suggestionsInOrder(
      out,
      pasteCheck(out, tol, source, opts, original, storeys, work),
      bare,
      clearanceOf(rules),
    );
    written = close;
    if (levels.length === 0) {
      const close = planClose(source, plan);
      suggestStorey(
        ir,
        rules,
        OUTSIDE,
        out,
        offer,
        bare,
        plainLeaf,
        undefined,
        close === source.lastIndexOf("}") ? undefined : close,
      );
      return finish();
    }
    // A plan of `level` blocks, storey by storey (RM9.10), each read as `lint` reads it: walked from
    // its own doors on a storey with a way in from the ground, from the rooms the shafts land in on a
    // storey reached by one, and not at all on a storey nobody arrives on. A door to the outside is
    // offered only on a storey with a way in from the ground (or, when no storey has one, the
    // lowest), and never onto the roof of a storey below (`W_EXTERIOR_DOOR_ONTO_ROOF`). One `level`
    // block reads as the same plan without it; only where its statements go differs.
    const contexts = levels.length > 1 ? buildingContexts(levels, tol) : undefined;
    const ground = levels.length > 1 ? buildingGround(levels, tol) : undefined;
    const anyGrounded = levels.some((l) => contexts?.get(l.level)?.grounded === true);
    const closes = new Map<number, number>();
    for (const st of plan?.body ?? []) {
      if (st.kind !== "level" || !st.span) continue;
      const at = source.lastIndexOf("}", st.span.end - 1);
      if (at >= st.span.start) closes.set((st as LevelNode).level, at);
    }
    // roofUnder reads both faces on this storey, then potentially every
    // lower room and closed exterior ring. Count the lower floors once.
    let below = 0;
    for (const l of levels) {
      const ir = l.ir;
      chargeSteps(ir.elements.length + ir.walls.length);
      let rooms = 0;
      let outdoors = 0;
      for (const e of ir.elements) {
        if (e.kind === "room") rooms += e.poly?.length ?? 4;
        if (e.kind === "outdoor") outdoors += e.poly?.length ?? 4;
      }
      const roofReads = below ? below + 2 * (ir.elements.length + rooms) + outdoors : 0;
      below += 1 + ir.elements.length + rooms + ir.walls.length;
      for (const w of ir.walls) if (w.category === "exterior" && w.closed) below += 2 * w.points.length;
      const b = contexts?.get(l.level);
      const arrivals = b?.arrivalRooms ?? [];
      const ontoRoof = (c: Pick<RDoor, "host" | "at">): boolean => {
        chargeSteps(roofReads);
        return ground?.roofUnder(l.level, c) != null;
      };
      const view: StoreyView =
        b === undefined
          ? OUTSIDE
          : b.grounded
            ? {
                ...OUTSIDE,
                arrivals: b.landedRooms ?? [],
                ontoRoof,
                notWayIn: ground?.notWayIn(l.level),
                roofLit: b.roofLit,
              }
            : {
                from: arrivals.length > 0 ? "arrivals" : "nowhere",
                arrivals,
                arrivalsIncomplete: b.arrivalsIncomplete,
                exteriorOk: !anyGrounded && l === levels[0],
                ontoRoof,
                roofLit: b.roofLit,
              };
      const insertAt = closes.get(l.level);
      suggestStorey(l.ir, rules, view, out, offer, bare, plainLeaf, l.level, insertAt);
    }
    finish();
  });
  written?.();
  if ("signal" in run) out.incomplete = true;
  return out;
}

/** How one storey is walked ({@link suggestTopology}): from the outside (a single-storey plan, or
 *  a storey with a way in from the ground), from the rooms shafts land in, or from nowhere; and
 *  whether a door to the outside may be offered there. */
interface StoreyView {
  from: "outside" | "arrivals" | "nowhere";
  /** The rooms shafts land in: the only starts of a storey walked from `"arrivals"`, more starts beside
   *  its doors on one walked from the `"outside"`. */
  arrivals: readonly string[];
  arrivalsIncomplete?: boolean;
  exteriorOk: boolean;
  /** Would a door at this place open over a lower storey's footprint? Never offered there. */
  ontoRoof?: (c: Pick<RDoor, "host" | "at">) => boolean;
  /** The storey's doors over a lower storey's footprint that are no way in (RM9.10). */
  notWayIn?: ReadonlyMap<string, number>;
  /** The storey's rooms a roof window lights, as `lint` reads them ({@link otherLight}). */
  roofLit?: RoofLit;
}
const OUTSIDE: StoreyView = { from: "outside", arrivals: [], exteriorOk: true };

/** {@link suggestTopology} for one resolved storey, walked as `view` says. A single-storey plan is
 *  {@link OUTSIDE}, exactly the walk it always had. */
function suggestStorey(
  ir: ResolvedPlan,
  rules: LintRuleset,
  view: StoreyView,
  out: SearchResult,
  offer: ReturnType<typeof suggestionsInOrder>["offer"],
  /** The plan holds no furniture and no door. */
  bare: boolean,
  /** No `set` rule changes the leaf of a door written without `hinge` or `swing`. */
  plainLeaf: boolean,
  level?: number,
  insertAt?: number,
): void {
  // An edge read on a wall's face takes its openings there (`RRoom._contact`).
  const rooms = ir.elements.filter((e): e is RRoom => e.kind === "room").map((r) => ({ ...r, ...r._contact }));
  // Every candidate this module composes is derived from a room's four RECTANGLE edges
  // (`edgesOf`) — where on that side a door or window could go. A polygon room has no
  // such sides, so it contributes no candidates: `suggest` is advisory, and offering an
  // opening on a bounding-box edge the room does not have would be worse than silence.
  // Polygon rooms still take part in the reachability graph below, so a fault involving
  // one is still DIAGNOSED (by `lint`) — only the auto-composed statement is withheld.
  const rectRooms = rooms.filter((r) => !r.poly);
  const doors = ir.elements.filter((e): e is RDoor => e.kind === "door");
  const windows = ir.elements.filter((e): e is RWindow => e.kind === "window");
  const openings = ir.elements.filter((e): e is ROpening => e.kind === "opening");
  // Furniture footprints (mm rects) — used only to keep a suggested door's approach
  // strip clear (door builders); windows ignore them.
  const pieces = ir.elements.filter((e): e is RFurniture => e.kind === "furniture");
  // An outline by the rectangles it is made of: the strip beside the empty corner of an L is clear.
  const charged = (steps: number): boolean => {
    chargeSteps(steps);
    return true;
  };
  const furniture = pieces.flatMap((f) => (f.poly ? (outlineBoxes(f.poly, charged) ?? []) : [rectOf(f)]));
  const walls = ir.walls;
  if (view.arrivalsIncomplete) out.incomplete = true;
  if (rooms.length === 0 || walls.length === 0) return;

  const tol = rules.tolMm;
  const drawn = (width: number) => (bare ? width : gridWidth(width, ir.grid));
  const widths = { door: drawn(doorWidth(rules, ir)), window: drawn(WINDOW_WIDTH) };
  const roomRects = new Map(rooms.map((r) => [r.id, roomBox(r)]));
  chargeSteps(walls.length);
  const wallSegs = walls.flatMap((w) => {
    chargeSteps(w.points.length);
    return segmentsOfWall(w);
  });
  const light = otherLight(ir, rooms, roomRects, tol, view.roofLit);
  // A name can match both an id and a category. Ask the attachment resolver
  // once per spelling, including its preference for standing walls.
  const unique = new Map<string, RWall | undefined>();
  const names = (ref: string, wall: RWall) => {
    const room = edgeRoomName(ref);
    if (room && roomRects.has(room)) return false;
    if (!unique.has(ref)) {
      chargeSteps(1 + walls.length);
      const matches = wallsNamed(walls, ref);
      unique.set(ref, matches.length === 1 ? matches[0] : undefined);
    }
    return unique.get(ref) === wall;
  };
  const ground = storeyGroundOf(ir);
  chargeSteps(ground.outdoors.length);
  const groundCorners = ground.outdoors.reduce((n, o) => n + (o.poly?.length ?? 4), 0);
  const access = buildDoorAccessGraph(rooms, doors, tol, undefined, openings, openRunsOf(ir, tol), ground);
  // Walked from the rooms shafts land in, a storey's doors to the outside are ways through, never
  // starts, one node per balcony (`storeyWalkDigraph`, as `lint`'s reachability walks it).
  const fromArrivals = view.from === "arrivals";
  const seeds = { extraSources: view.arrivals, exterior: !fromArrivals };
  // Walked from the outside, a door over a lower storey's footprint that is no way in (RM9.10) is
  // no start, as `lint` walks it.
  const notWayIn = view.notWayIn ?? new Set<string>();
  const graph =
    fromArrivals || notWayIn.size > 0
      ? storeyWalkDigraph(
          rooms.map((r) => r.id),
          access.edges,
          ir,
          !fromArrivals,
          notWayIn,
        )
      : accessDigraph(
          rooms.map((r) => r.id),
          access.edges,
        );
  const reachable =
    view.arrivals.length > 0 || notWayIn.size > 0
      ? reachFrom(graph, seeds)
      : new Set(access.rooms.filter((r) => r.reachable).map((r) => r.id));
  // A missing transfer or demolished-wall link can make a reachable room look cut off.
  const unread = view.arrivalsIncomplete || openRunsStop(ir, tol) !== undefined;
  // Ground or a court past its own limit was taken as open, so a missing way in may not have been seen.
  if (unread || access.closed_ground_omitted || access.walled_courts_omitted) out.incomplete = true;
  // What a new door gives access THROUGH (PS0.6): a neighbour reached only by passing a bedroom
  // (or a wet room) is as private as one, whatever it is itself.
  const byId = new Map(rooms.map((r) => [r.id, r]));
  const avoiding = (test: (r: RRoom) => boolean) =>
    reachFrom(graph, { ...seeds, avoid: (id) => (byId.has(id) ? test(byId.get(id)!) : false) });
  const noBedroom = avoiding(isPrivateBedroom);
  const noWetRoom = avoiding(isWetRoom);
  const throughTier = (n: RRoom): number =>
    !noBedroom.has(n.id) ? 4 : !noWetRoom.has(n.id) ? Math.max(3, wayInTier(n)) : wayInTier(n);
  // Leave room for an outside door between good and poor routes. A
  // non-private room ranks good and outside routes together by length.
  const routeTier = (to: string | null, privateRoom: boolean) => {
    if (!to) return privateRoom ? 3 : 1;
    const tier = throughTier(byId.get(to)!);
    if (tier >= 3) return tier + 1;
    return privateRoom || tier === 0 ? tier : 1;
  };
  // A separate MAX_EVAL_STEPS allowance across storeys, outside resolution. Pay up front
  // for the run lists, edge scans, gaps, nearest-wall reads and room probes.
  chargeSteps(wallSegs.length + walls.length + rooms.length);
  const hosts = walls.map(wallRuns);
  const corners = rooms.reduce((n, r) => n + (r.poly?.length ?? 4), 0);
  chargeSteps(doors.length + openings.length + windows.length);
  const connectors: PlacedOpening[] = [...doors, ...openings, ...windows];
  const clearance = clearanceOf(rules);
  /** Is this search for places beside choices already made? */
  let siteBeside = false;
  /** Offer what `build` finds, and keep it to ask again with more openings in the walls. */
  const add = (s: Omit<RawSuggestion, "roomId" | "candidates" | "beside">, build: () => RawCandidate[]) => {
    const candidates = build();
    if (!candidates.length) return;
    const beside: RawSuggestion["beside"] = (taken, read) => {
      const standing = connectors.length;
      chargeSteps(taken.length);
      for (const spot of taken) connectors.push(spot);
      siteBeside = true;
      try {
        return read(build());
      } finally {
        connectors.length = standing;
        siteBeside = false;
      }
    };
    offer({ ...s, roomId: candidates[0]!.from, candidates, beside }, level, insertAt);
  };
  let standing: Standing | undefined;
  let voided: ReadonlySet<string> | undefined;
  // Both rooms can end on their own face of one wall. Match their edges to that
  // run's centreline, then check for floor 1 mm beyond its opposite face.
  const opposite = (room: RRoom, e: Edge, run: Run, on: { lo: number; hi: number }) => {
    const fixed = e.axis === "h" ? run.a.y : run.a.x;
    // Only a centred edge on a narrow wall is fully covered by the ordinary edge search.
    if (run.thickness / 2 <= tol && Math.abs(fixed - e.fixed) <= VERTEX_EPS) return [];
    const line = { axis: e.axis, fixed, ...on };
    chargeSteps(corners);
    return neighbourRunsOnEdge(
      line,
      rooms,
      room.id,
      perimeterReach(run.thickness, tol),
      outwardOf(rectOf(room), e),
      run.thickness / 2 + 1,
    );
  };
  const onHost = (
    room: RRoom,
    e: Edge,
    host: Host,
    blocked: Array<[number, number]>,
    kind: "door" | "window",
    to: string | null,
    /** `blocked` without the runs furniture stands on. */
    unfurnished: Array<[number, number]>,
  ) => {
    const { wall, runs } = host;
    chargeSteps(runs.length + sortCost(blocked.length));
    blocked.sort((a, b) => a[0] - b[0]);
    const ref =
      wall._idAuthored && names(wall.id, wall) ? wall.id : names(wall.category, wall) ? wall.category : undefined;
    type Found = Omit<RawCandidate, "rationale"> & { at: Point; width: number; host: WallSegment };
    let best: Omit<RawCandidate, "rationale"> | undefined;
    for (const run of runs) {
      const on = segOnEdge(run, e, tol, kind === "window");
      if (!on) continue;
      let occupied = blocked;
      let across: Array<[number, number]> = [];
      if (run.arc) {
        // A bay faces the room along its chord. Search the corresponding
        // part of the curve in arc length, including existing curved openings.
        chargeSteps(connectors.length);
        const axis = e.axis === "h" ? "x" : "y";
        const scale = segmentLength(run) / Math.abs(run.b[axis] - run.a[axis]);
        const a = Math.abs(on.lo - run.a[axis]) * scale;
        const b = Math.abs(on.hi - run.a[axis]) * scale;
        on.lo = Math.min(a, b);
        on.hi = Math.max(a, b);
        occupied = [];
        for (const c of connectors) {
          const span = arcOpeningVoid(run.arc, c.at, c.width, run.thickness, c.jambs);
          if (span) occupied.push([span[0] - clearance, span[1] + clearance]);
        }
      } else if (to === null) {
        // Only the exposed part of this run can take an exterior door or window.
        const behind = opposite(room, e, run, on);
        if (behind.length) {
          chargeSteps(blocked.length + behind.length);
          occupied = [...blocked];
          across = behind.map((n): [number, number] => [n.lo, n.hi]);
          for (const n of across) occupied.push(n);
        }
      }
      if (occupied !== blocked) {
        chargeSteps(sortCost(occupied.length));
        occupied.sort((a, b) => a[0] - b[0]);
      }
      let take: ((found: Found) => void) | undefined;
      let chosen: Found | undefined;
      const tryGap = (gap: { lo: number; hi: number }) => {
        const len = gap.hi - gap.lo;
        if (len + VERTEX_EPS < widths[kind]) return;
        // Of two gaps as long, the one the wall reaches first: a turned plan reads its edges the other way.
        const tied = (!bare || siteBeside) && !run.arc && best !== undefined && Math.abs(len - best.len) < VERTEX_EPS;
        if (!take && best && !tied && len <= best.len) return;
        chargeSteps(corners + (ref ? 0 : wallSegs.length));
        const c = composeOpening(kind, host, run, gap, ref, ir, widths[kind], !bare);
        if (!c || (tied && !take && c.pct >= best!.pct)) return;
        // Coordinates can select a different, coincident wall. Its height,
        // including a storey default, sets the ceiling for the printed head.
        let height = wall.height;
        if (c.host.wallId !== wall.id) {
          chargeSteps(walls.length);
          height = walls.find((w) => w.id === c.host.wallId)!.height;
        }
        if (height < (kind === "door" ? MIN_DOOR_HEAD : WINDOW_SILL + MIN_WINDOW_HEIGHT)) return;
        if (height < OPENING_HEAD) c.insertText += ` head ${plainDigits(height)}`;
        // As in describe: at overlapping floors even a point on the edge can belong
        // to another room. Reject it before the more expensive paste check.
        chargeFloorProbes(c.host.thickness, tol, rooms.length, corners);
        if (kind === "door") {
          const { between } = connectorConnection(c, roomRects, tol, "probe", chargeSteps);
          if (!between.includes(room.id) || !between.includes(to ?? EXTERIOR_NODE)) return;
          if (!to && view.ontoRoof?.(c)) return;
          if (!to && groundCorners) {
            // Lint reads the top surface at the actual snapped door, including
            // paving drawn over water. Keep that probe line for a second try.
            chargeSteps(2 * groundCorners + 8 * corners);
            if (unwalkableGroundAt(c, roomRects, ground.outdoors, tol)) {
              return { water: outsideRooms(c, roomRects, tol)!.p };
            }
          }
        } else {
          const { reached } = roomsAtOpening(c, roomRects, tol);
          // The schedule's first contact cannot prove that the other face is outdoors.
          if (!c.host.arc && c.host.thickness / 2 > tol && reached.length > 1) return;
          const segs = () => {
            chargeSteps(corners + wallSegs.length);
            return wallSegs;
          };
          const { ids } = roomsOfWindow(c, roomRects, tol, segs, chargeSteps);
          if (mainRoom(c, ids, roomRects, tol) !== room.id) return;
        }
        if (to === null) {
          // A gap can put the opposite floor just out of contact. Check the far
          // face of the actual printed opening, including coverage at either jamb.
          const faces = connectorFaces(c, roomRects, chargeSteps)!;
          const { n } = wallFaceProbes(c.host, c.at, 1);
          const outward = outwardOf(rectOf(room), e);
          const far = (e.axis === "h" ? n.y : n.x) * outward > 0 ? faces[1] : faces[0];
          if (far.holders.length) return;
          if (far.cover.length) return far.cover;
        }
        const spot = { at: c.at, width: c.width, host: c.host };
        const side = `${e.axis} ${e.fixed} ${to ?? ""}`;
        const { pct, insertText } = c;
        const found = { from: room.id, to, len, wallId: c.host.wallId, pct, insertText, side, spot };
        const place = { ...found, at: c.at, width: c.width, host: c.host };
        if (take) take(place);
        else {
          best = found;
          chosen = place;
        }
      };
      /** Where else this stretch takes the opening, once the choice itself is known to warn. */
      const otherPlaces = (first: Found): RawCandidate[] => {
        const door = kind === "door";
        const into = outwardOf(rectOf(room), e) === 1 ? -1 : 1;
        standing ??= standingOf(
          pieces,
          ir.elements.filter((x): x is RColumn => x.kind === "column"),
          doors,
          rules,
        );
        voided ??= openBoundaryIds(walls);
        const on = standing;
        const outside = door && to === null;
        const places: RawCandidate[] = [];
        const hang = (f: Found, hangings: string[]) => {
          for (const leaf of hangings) {
            const words = !door || (leaf === PLAIN_LEAF && plainLeaf) ? "" : leaf;
            places.push({ ...f, rationale: "", insertText: f.insertText.replace(/( head \S+)?$/, `${words}$1`) });
          }
        };
        if (door) hang(first, hangingsAt(first.at, first.width, first.host, on, outside ? into : undefined));
        const besideWalls = wallSpans(run, e.axis, wallSegs, voided, door, connectors, rules);
        const walled = [...unfurnished, ...across, ...besideWalls];
        const exit = outside ? exitSpans(run, e.axis, into, on, false) : [];
        const axis = e.axis === "h" ? "x" : "y";
        const clearOf = (spans: Array<[number, number]>) => (f: Found) =>
          spans.every(
            ([a, b]) => f.at[axis] + f.width / 2 <= a + VERTEX_EPS || f.at[axis] - f.width / 2 >= b - VERTEX_EPS,
          );
        const searchAll = (spans: Array<[number, number]>, keep: (f: Found) => boolean) => {
          chargeSteps(sortCost(spans.length));
          const found: Found[] = [];
          take = (f) => found.push(f);
          search([...spans].sort((a, b) => a[0] - b[0]));
          take = undefined;
          chargeSteps(found.length * (1 + walled.length));
          const kept = found.filter(keep).sort((a, b) => b.len - a.len || a.pct - b.pct);
          for (const f of kept)
            hang(
              f,
              door ? hangingsAt(f.at, f.width, f.host, on, outside ? into : undefined).slice(0, 1) : [PLAIN_LEAF],
            );
        };
        // The middle of a gap as first searched, where nothing beside or before it is in the way, then the
        // middle of what the walls and the floor leave.
        searchAll([...occupied, ...exit], clearOf(walled));
        for (const floor of door ? floorSpans(run, e.axis, into, first.width, outside, on) : [[]])
          searchAll([...walled, ...floor], () => true);
        const texts = new Set([first.insertText]);
        const fresh = places.filter((p) => !texts.has(p.insertText) && texts.add(p.insertText));
        return fresh.filter((_, i) => i < MAX_OTHER_PLACES);
      };
      const search = (occupied: Array<[number, number]>) => {
        chargeSteps(1 + occupied.length);
        for (const gap of freeRuns(on.lo, on.hi, occupied)) {
          const covered = tryGap(gap);
          if (!covered || run.arc) continue;
          if ("water" in covered) {
            // The visible surface can change only at a ring boundary. Try each
            // stretch independently and check its printed position again.
            const axis = e.axis === "h" ? "x" : "y";
            const cross = e.axis === "h" ? "y" : "x";
            const line = covered.water[cross];
            chargeSteps(2 + 3 * groundCorners);
            const cuts = [gap.lo, gap.hi];
            for (const o of ground.outdoors) {
              for (const [a, b] of polygonEdges(outdoorRing(o))) {
                const da = a[cross] - line;
                const db = b[cross] - line;
                if (da * db > 0) continue;
                const x = da === 0 ? a[axis] : a[axis] + ((b[axis] - a[axis]) * da) / (da - db);
                if (x > gap.lo && x < gap.hi) cuts.push(x);
              }
            }
            chargeSteps(sortCost(cuts.length) + cuts.length);
            cuts.sort((a, b) => a - b);
            const half = Math.max(widths.door, snapToGrid(widths.door, ir.grid)) / 2;
            for (let i = 1; i < cuts.length; i++) {
              // Lint tests the centre. Keep the jambs inside the original
              // free run even if the dry approach is narrower than the door.
              const lo = Math.max(gap.lo + half, cuts[i - 1]!);
              const hi = Math.min(gap.hi - half, cuts[i]!);
              if (lo < hi) tryGap({ lo: lo - half, hi: hi + half });
            }
            continue;
          }
          // Only a jamb was blocked. Try once on either side of the intruding
          // floors' bounds. Each alternative must pass the same face checks.
          chargeSteps(covered.length + 2);
          let left = gap.hi;
          let right = gap.lo;
          for (const { id } of covered) {
            const r = roomRects.get(id)!;
            left = Math.min(left, e.axis === "h" ? r.x : r.y);
            right = Math.max(right, e.axis === "h" ? r.x + r.w : r.y + r.h);
          }
          tryGap({ lo: gap.lo, hi: left });
          tryGap({ lo: right, hi: gap.hi });
        }
      };
      search(occupied);
      const first: Found | undefined = chosen;
      if (first && best && !bare && !run.arc) best = { ...best, others: () => otherPlaces(first) };
    }
    return best;
  };
  // The runs of a room's outside edge where a door would open onto ground closed off from the street
  // (RM1.3e), as blocked as a run furniture stands on. A door reaches half its width either way.
  const closedRuns = (room: RRoom, e: Edge, segment: Run): Array<[number, number]> => {
    // From lo to hi, the positive normal points down for a horizontal edge and left for a vertical one.
    const outsideOnPlus = outwardOf(rectOf(room), e) === (e.axis === "h" ? 1 : -1);
    return closedAlongEdge(
      ground,
      outsideOnPlus,
      edgePoint(e, e.lo),
      edgePoint(e, e.hi),
      segment,
      tol,
      chargeSteps,
      () => {
        out.incomplete = true;
      },
    ).map((r) => [e.lo + r.from, e.lo + r.to]);
  };

  const site = (room: RRoom, e: Edge, kind: "door" | "window", to: string | null = null, only?: HostRun) => {
    chargeSteps(only ? 1 : wallSegs.length + hosts.length);
    const choices = only ? [only] : hostsForEdge(e, hosts, tol, to === null, kind === "window");
    if (!choices.length) return;
    chargeSteps(connectors.length);
    const open = blockedRuns(e, connectors, tol, clearance);
    for (const { host, segment } of choices) {
      const taken: Array<[number, number]> = [];
      if (kind === "door") {
        chargeSteps(furniture.length);
        for (const r of furnitureBlockedRuns(e, rectOf(room), furniture, APPROACH_DEPTH)) taken.push(r);
      }
      chargeSteps(1 + open.length + taken.length);
      const unfurnished = !to && kind === "door" ? [...open, ...closedRuns(room, e, segment)] : open;
      const blocked = [...unfurnished, ...taken];
      const candidate = onHost(room, e, only ? { ...host, runs: [segment] } : host, blocked, kind, to, unfurnished);
      if (!candidate) continue;
      // An unnamed coordinate can bind a coincident wall earlier in source order.
      if (candidate.wallId === host.wall.id) return { wall: host.wall, candidate, blocked };
      chargeSteps(walls.length);
      return { wall: walls.find((w) => w.id === candidate.wallId)!, candidate, blocked };
    }
    return;
  };

  // Both reconnection rules need a door whose two jambs face the same neighbour.
  const doorsOnEdge = (room: RRoom, rect: BBox, e: Edge, eligible: (id: string) => boolean) => {
    chargeSteps(corners);
    const across = neighbourRunsOnEdge(e, rooms, room.id, tol, outwardOf(rect, e));
    const isExteriorEdge = across.length === 0 && view.exteriorOk;
    const runs: Array<{ to: string | null; lo: number; hi: number }> = isExteriorEdge
      ? [{ to: null, lo: e.lo, hi: e.hi }]
      : across.filter((n) => eligible(n.id)).map((n) => ({ to: n.id, lo: n.lo, hi: n.hi }));
    // One candidate per neighbour on this edge: the longest free run across any of its runs,
    // on the wall that stands on THAT stretch (two walls can share one room edge).
    const best = new Map<string | null, { wall: RWall; candidate: Omit<RawCandidate, "rationale"> }>();
    const consider = (to: string | null, lo: number, hi: number, only?: HostRun) => {
      const hit = site(room, { ...e, lo, hi }, "door", to, only);
      const had = best.get(to);
      if (hit && (!had || hit.candidate.len > had.candidate.len)) best.set(to, hit);
    };
    for (const run of runs) consider(run.to, run.lo, run.hi);
    // Even on a 300 mm partition the two faces are farther apart than tol.
    // Limit each extra search to the straight stretch that reaches both rooms.
    chargeSteps(hosts.length + wallSegs.length);
    for (const host of hosts) {
      if (host.wall._derived?.open) continue;
      for (const segment of host.runs) {
        const on = segOnEdge(segment, e, tol, false);
        if (!on) continue;
        const neighbours = opposite(room, e, segment, on);
        chargeSteps(neighbours.length);
        for (const n of neighbours) if (eligible(n.id)) consider(n.id, n.lo, n.hi, { host, segment });
      }
    }
    return best;
  };

  // ---- W_NO_ENTRANCE: the building has an outer shell but no way in ----
  // Mirrors src/lint/rules/entrance.ts: fires when there is an exterior wall but no
  // door/opening on one. Propose a single entrance door, preferring a habitable
  // (non-bedroom, non-wet) room's exterior wall; fall back to any room only when no
  // habitable room offers a viable exterior run.
  const hasExteriorWall = walls.some((w) => w.category === "exterior");
  // `!access.hasEntrance` is the GEOMETRIC entrance test (a door/opening whose position
  // resolves onto an exterior wall), the same definition the W_ROOM_UNREACHABLE gate
  // below uses — not entrance.ts's declared host-category check. They agree except on
  // contrived geometry (e.g. a door declared `wall exterior` but sited off every one).
  if (!access.hasEntrance && hasExteriorWall && view.exteriorOk && view.from !== "arrivals") {
    const entrances = (): RawCandidate[] => {
      const suitable: RawCandidate[] = [];
      const rest: RawCandidate[] = [];
      for (const room of rectRooms) {
        const rect = rectOf(room);
        const label = nameOrId(room);
        const bucket = !isBedroom(room) && !isWetRoom(room) ? suitable : rest;
        for (const e of edgesOf(rect)) {
          chargeSteps(corners);
          if (neighboursOnEdge(e, rooms, room.id, tol).length > 0) continue;
          const hit = site(room, e, "door");
          if (!hit) continue;
          chargeSteps(2 + hit.blocked.length);
          const { wall, candidate: c, blocked } = hit;
          // Preserve the entrance room preference by free edge length. Only the
          // part the wall actually covers can receive the door.
          let len = 0;
          for (const gap of freeRuns(e.lo, e.hi, blocked)) len = Math.max(len, gap.hi - gap.lo);
          bucket.push({
            ...c,
            len,
            rationale: `A door on ${named(wall, true)} opens "${label}" to the outside as the building's entrance.`,
          });
        }
      }
      return sortRaw(suitable.length > 0 ? suitable : rest);
    };
    add(
      {
        // Doors that open onto water or closed ground exist and lead nowhere (backlog 4.5, RM1.3e): say so rather than deny them.
        problem: access.edges.some((e) => e.closedGround !== undefined)
          ? `The building has no entrance — its doors to the outside open onto ${access.edges.some((e) => e.onto !== undefined) ? "water or " : ""}ground ${ground.courts ? "the building's own walls close in" : "shut off from the street"}.`
          : access.edges.some((e) => e.onto !== undefined)
            ? "The building has no entrance — its only doors to the outside open onto water."
            : "The building has no entrance — no exterior door or opening lets anyone in.",
        code: "W_NO_ENTRANCE",
      },
      entrances,
    );
  }

  for (const room of rectRooms) {
    const rect = rectOf(room);
    const label = nameOrId(room);
    const node = access.rooms.find((r) => r.id === room.id);

    // ---- W_ROOM_UNREACHABLE: a room with no path back to the entrance ----
    // Only meaningful when an entrance exists — with no way into the building the
    // lint emits W_NO_ENTRANCE for the whole plan, not per-room unreachability, so
    // this builder stays silent to fire iff the lint fires (see W_NO_ENTRANCE below).
    const sealed = fromArrivals
      ? !reachable.has(room.id)
      : view.from === "outside" && access.hasEntrance && node && !reachable.has(room.id);
    if (sealed && !unread) {
      // Interior candidates connect to a room that already reaches the entrance;
      // exterior candidates cut a brand-new outside door. For a PRIVATE room
      // (bedroom/wet room) the interior reconnection is architecturally preferred,
      // so those rank above exterior ones regardless of run length; a non-private
      // room keeps the pure geometric (longest-run-first) order across both. Either
      // way a connection THROUGH a bedroom or a wet room ranks last (PS0.6).
      // Each interior candidate is sited on the run of the edge its neighbour lies across, so the
      // door opens into the room the rationale names, and is ranked by what that room is
      // (PS0.6, {@link wayInTier}): through a hall or a living space before a bedroom or bath.
      const isPrivate = isBedroom(room) || isWetRoom(room);
      add({ problem: `Room "${label}" can't be reached from the entrance.`, code: "W_ROOM_UNREACHABLE" }, () => {
        const candidates: RawCandidate[] = [];
        for (const e of edgesOf(rect)) {
          for (const [to, { wall, candidate }] of doorsOnEdge(room, rect, e, (id) => reachable.has(id))) {
            const via = to
              ? `connects "${label}" to "${to}" (which reaches the entrance)`
              : `opens "${label}" directly to the exterior (a new entrance)`;
            candidates.push({
              ...candidate,
              tier: routeTier(to, isPrivate),
              rationale: `A door on ${named(wall, false)} ${via}.`,
            });
          }
        }
        return sortRaw(candidates);
      });
    }

    // ---- W_BEDROOM_NO_WINDOW: a bedroom with no window on its perimeter ----
    if (
      isBedroom(room) &&
      !windows.some((w) => windowLights(light, w, room.id) && windowServesRoom(w, room.id, roomRects, tol, wallSegs)) &&
      !litOtherwise(light, room.id) &&
      !light.ontoPorch.has(room.id)
    ) {
      const lacked = windowLacked(
        windows.find((w) => windowServesRoom(w, room.id, roomRects, tol, wallSegs)),
        "no window",
      );
      add({ problem: `Bedroom "${label}" has ${lacked}.`, code: "W_BEDROOM_NO_WINDOW" }, () => {
        const raw: RawCandidate[] = [];
        for (const e of edgesOf(rect)) {
          chargeSteps(corners);
          if (neighboursOnEdge(e, rooms, room.id, tol).length > 0) continue;
          const hit = site(room, e, "window");
          if (!hit) continue;
          raw.push({
            ...hit.candidate,
            rationale: `A window on ${named(hit.wall, true)} gives "${label}" natural light and egress.`,
          });
        }
        return sortRaw(raw);
      });
    }
  }

  // ---- W_BATH_VIA_BEDROOM: a wet room reachable only through a bedroom ----
  // Mirrors src/lint/rules/reachability.ts: build the door/opening room graph, then
  // compare reach-all vs reach-excluding-bedrooms from the exterior. A wet room in
  // the first set but not the second is en-suite-trapped — unless another wet room avoids
  // every bedroom (`wetRoomsOnlyViaBedroom`, the definition the lint rule uses). Propose a
  // door on a wall it shares with a non-bedroom space that still reaches the entrance
  // (preferred), with exterior-wall doors as a fallback. Only runs when an entrance exists.
  // The same `"probe"` graph and search as the lint rule.
  const g = graph;
  const isBedroomId = (id: string): boolean => {
    const r = rooms.find((x) => x.id === id);
    return r ? isPrivateBedroom(r) : false;
  };
  if (!unread && (fromArrivals || (view.from === "outside" && g.out(EXTERIOR_NODE).length > 0))) {
    const reachAll = reachFrom(g, seeds);
    const reachNoBed = reachFrom(g, { ...seeds, avoid: isBedroomId });
    const viaBedroom = wetRoomsOnlyViaBedroom(rooms, reachAll, reachNoBed);
    for (const room of rectRooms) {
      if (!viaBedroom.has(room.id)) continue;
      const rect = rectOf(room);
      const label = nameOrId(room);
      const eligible = (id: string) => reachNoBed.has(id) && !isBedroomId(id);
      add({ problem: `Bathroom "${label}" is reachable only through a bedroom.`, code: "W_BATH_VIA_BEDROOM" }, () => {
        const candidates: RawCandidate[] = [];
        for (const e of edgesOf(rect)) {
          for (const [to, { wall, candidate }] of doorsOnEdge(room, rect, e, eligible)) {
            const rationale = to
              ? `A door on ${named(wall, false)} links "${label}" to "${to}", giving it a route that avoids the bedroom.`
              : `A door on ${named(wall, true)} opens "${label}" directly to the outside, off the bedroom.`;
            candidates.push({ ...candidate, rationale, tier: routeTier(to, true) });
          }
        }
        return sortRaw(candidates);
      });
    }
  }
}
