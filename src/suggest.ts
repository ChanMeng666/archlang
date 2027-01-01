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

import { resolvePlan } from "./resolve-full.js";
import { wallPhraseOf } from "./wall-ref.js";
import {
  connectorConnection,
  connectorFaces,
  DEFAULT_TOL,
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
import { litOtherwise, otherLight, type RoofLit } from "./analyze/daylight.js";
import { buildingContexts } from "./lint/storeys.js";
import type { LevelNode } from "./ast.js";
import type { BBox } from "./geometry/rect.js";
import {
  doorLeaves,
  hostInfoForWalls,
  segmentLength,
  segmentPointAlong,
  segmentsOfWall,
  wallFaceProbes,
  type WallSegment,
} from "./geometry.js";
import { collinearOverlapLength, effectiveVertices, polygonEdges, VERTEX_EPS } from "./geometry/polygon.js";
import { edgeRoomName, wallsNamed } from "./attach.js";
import { printedAttachment } from "./attach-pos-fix.js";
import { compileUncached } from "./compile-uncached.js";
import { evaluationSteps } from "./ir/side-table-reads.js";
import { lintAfterCompileWithCoverage } from "./lint.js";
import { countAnalysisWithin } from "./analysis-steps.js";
import { MAX_REROLL_PROOF_STEPS, REROLL_STEPS_PER_ANALYSIS_STEP } from "./reroll.js";
import { BUILTIN_REGISTRY } from "./registry.js";
import type { Diagnostic } from "./diagnostics.js";
import { ownerOfSpan } from "./diagnostic-owner.js";
import { doorLandingRect } from "./geometry/door-rects.js";
import { rectsOverlap } from "./geometry/rect.js";
import { sectorIntersectsRect } from "./geometry/swing-overlap.js";
import { DEFAULT_RULESET } from "./lint/ruleset.js";
import { chargeSteps, StepLimitSignal, withoutStepMeter, withStepMeter } from "./expr.js";
import { arcOpeningVoid } from "./geometry/arc-opening.js";
import { alongHost } from "./host-spot.js";
import { arcWindowRoom, roomsAtOpening } from "./analyze/connector-facts.js";
import { DOOR_HEAD, type WINDOW_HEAD, WINDOW_SILL } from "./datum.js";
import { fmt3 as numStr, plainDigits, snapToGrid } from "./num-format.js";
import type { Point } from "./ast.js";
import type { RDoor, RFurniture, ROpening, RRoom, RWall, RWindow, ResolvedPlan } from "./ir.js";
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
  /** The `compile` and default-profile `lint` warnings that pasting this statement adds, and standing
   *  ones it makes say something new, each with its message. Another lint profile can report more.
   *  Absent when there are none. `level` names the storey only when it is not the suggestion's. */
  warnings?: Array<{ code: string; message: string; level?: number }>;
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

/** Preferred nominal widths for a suggested opening (mm). */
const DOOR_WIDTH = 900;
const WINDOW_WIDTH = 1200;
// Minimum usable heights for advice only. The compiler accepts shorter openings.
const MIN_DOOR_HEAD = 1900;
const MIN_WINDOW_HEIGHT = 400;
// Doors and windows share the same default head. Check that alignment
// against both declarations without exporting a second constant to edit mode.
const OPENING_HEAD: typeof WINDOW_HEAD = DOOR_HEAD;
/** Clear space (mm) kept on each side of an existing opening when siting a new one. */
const OPENING_CLEARANCE = 100;
/** Depth (mm) of the door-approach strip kept clear inside a room in front of a new
 *  door — a door sited where furniture intrudes into this strip would open onto it. */
const APPROACH_DEPTH = 900;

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
function blockedRuns(e: Edge, connectors: Array<RDoor | ROpening | RWindow>, tol: number): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  for (const c of connectors) {
    if (!openingOnEdge(c, e.axis === "h", e.fixed, tol)) continue;
    const pos = e.axis === "h" ? c.at.x : c.at.y;
    const half = c.width / 2 + OPENING_CLEARANCE;
    out.push([pos - half, pos + half]);
  }
  return out;
}

/** Along-edge intervals of edge `e` where furniture inside room `rect` intrudes into
 *  the door-approach strip — the band inside the room along `e`, {@link APPROACH_DEPTH}
 *  deep. A door sited over such a span would open straight onto the piece, so these
 *  spans are blocked for DOOR candidates only; windows (which don't swing) ignore them.
 *  Axis-aligned throughout; fail-open — a piece clear of the strip contributes nothing. */
function furnitureBlockedRuns(e: Edge, rect: BBox, furniture: BBox[]): Array<[number, number]> {
  // The strip spans the full edge along-axis; on the perpendicular (depth) axis it
  // reaches APPROACH_DEPTH from the edge line into the room interior. The edge sitting
  // below the room centre is a min-side (top/left) edge — the interior lies past it.
  const centre = e.axis === "h" ? rect.y + rect.h / 2 : rect.x + rect.w / 2;
  const [depthLo, depthHi] =
    e.fixed < centre ? [e.fixed, e.fixed + APPROACH_DEPTH] : [e.fixed - APPROACH_DEPTH, e.fixed];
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

/** A leaf hinged exactly in line with a piece's end still meets it. Small enough never to move a printed position. */
const TOUCH = 1e-4;

/** The same along-edge intervals for a door in wall run `run`, read on BOTH sides of the wall and
 *  from its faces, as `lint` reads a landing and a leaf: in a thick wall a leaf reaches farther than
 *  a strip measured from the room's edge. Only pieces beside the stretch `on` count. Charge one read per piece before calling. */
function furnitureAlongWall(
  e: Edge,
  run: Run,
  on: { lo: number; hi: number },
  depth: number,
  furniture: BBox[],
): Array<[number, number]> {
  const line = e.axis === "h" ? run.a.y : run.a.x;
  const reach = run.thickness / 2 + depth;
  const out: Array<[number, number]> = [];
  for (const f of furniture) {
    const [pLo, pHi, lo, hi] = e.axis === "h" ? [f.y, f.y + f.h, f.x, f.x + f.w] : [f.x, f.x + f.w, f.y, f.y + f.h];
    if (pHi > line - reach && pLo < line + reach && hi > on.lo && lo < on.hi) out.push([lo - TOUCH, hi + TOUCH]);
  }
  return out;
}

/** A raw candidate before ordering (carries its run length for the sort). */
interface RawCandidate extends SuggestionCandidate {
  /** Furniture on one side leaves no clear stretch. Offered only if the paste proves it clears every piece. */
  tight?: true;
  /** The place clear on the room's own side alone, where that differs: taken only if this one
   *  adds a warning and that one adds none. */
  alt?: string;
  tier?: number;
  from: string;
  to: string | null;
  len: number;
  wallId: string;
  pct: number;
}

/** Rank by route, then longest run, breaking ties by wall id and position. */
function sortRaw<T extends RawCandidate>(raw: T[]): T[] {
  return raw.sort(
    (a, b) =>
      (a.tier ?? 0) - (b.tier ?? 0) ||
      b.len - a.len ||
      (a.wallId < b.wallId ? -1 : a.wallId > b.wallId ? 1 : a.pct - b.pct),
  );
}

/** Point at along-edge coordinate `along` on edge `e`. */
const edgePoint = (e: Edge, along: number): Point =>
  e.axis === "h" ? { x: along, y: e.fixed } : { x: e.fixed, y: along };

/** Print on the selected run itself. A nearest-point projection of the room edge onto
 * the whole wall can jump round a bend. Check the printed station after grid snap,
 * falling back to mm if rounding a percentage would put a jamb outside the gap. */
/** A width to print. A door is never rounded below the nominal leaf: on a coarse grid the nearest
 *  multiple can be too narrow to walk through. A grid that would snap the width to nothing leaves it. */
function printedWidth(kind: "door" | "window", grid: number): number {
  const nominal = kind === "door" ? DOOR_WIDTH : WINDOW_WIDTH;
  const width = snapToGrid(nominal, grid);
  if (!width) return nominal;
  return kind === "door" && width < nominal ? snapToGrid(width + grid, grid) : width;
}

function composeOpening(
  kind: "door" | "window",
  host: Host,
  run: Run,
  gap: { lo: number; hi: number },
  ref: string | undefined,
  ir: ResolvedPlan,
) {
  const nominal = kind === "door" ? DOOR_WIDTH : WINDOW_WIDTH;
  const width = printedWidth(kind, ir.grid);
  const half = Math.max(width, nominal) / 2;
  const axis = Math.abs(run.a.y - run.b.y) < VERTEX_EPS ? "x" : "y";
  const mid = (gap.lo + gap.hi) / 2;
  const distance = run.before + (run.arc ? mid : Math.abs(mid - run.a[axis]));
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
      return { at, width, pct, host: run, insertText: `${kind} on ${ref} at ${position} width ${numStr(width)}` };
    };
    return place(numStr(pct), true) ?? place(numStr(station), false);
  }
  // The coordinate form binds the nearest wall. Check the actual winner, including ties.
  const p = segmentPointAlong(run, distance - run.before);
  // Print the grid node the opening is drawn on. The gap is symmetric about its middle, so
  // if the node nearest the middle does not fit, no other node does.
  const node = snap(p);
  const x = numStr(node.x),
    y = numStr(node.y);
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
  return { at, width, pct, host: hit, insertText: `${kind} at (${x}, ${y}) width ${numStr(width)}` };
}

/** A rationale's name for a wall: its id, or the relation of a derived one (ADR 0028 §3). */
const named = (w: RWall, exterior: boolean): string =>
  w._derived ? wallPhraseOf(w) : `${exterior ? "exterior " : ""}wall "${w.id}"`;

export type SuggestOptions = AnalyzeOptions;

interface SearchResult {
  suggestions: Suggestion[];
  /** Only set if the meter stopped a search before it finished. */
  incomplete?: true;
}

/**
 * Suggest topology fixes for a plan's connectivity faults. Returns an empty array
 * when the plan has errors (nothing to reason about) or no faults. Deterministic.
 * If the search runs out of steps, call onIncomplete once and return any suggestions
 * already proved. The callback runs outside the search meter.
 */
export function suggestTopology(source: string, opts: SuggestOptions = {}, onIncomplete?: () => void): Suggestion[] {
  const result = suggestResolved(source, resolvePlan(source, opts), opts);
  if (result.incomplete) onIncomplete?.();
  return result.suggestions;
}

type RawSuggestion = Omit<Suggestion, "candidates"> & { candidates: RawCandidate[] };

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
  return { result, resolution };
}

/** A storey, code and element distinguish e.g. two obstructed doors on different floors. */
function warningsByOwner(diagnostics: readonly Diagnostic[]) {
  chargeSteps(diagnostics.length);
  const groups = new Map<string, Diagnostic[]>();
  for (const d of diagnostics) {
    if (d.severity !== "warning") continue;
    const key = JSON.stringify([d.level, d.code, ownerOfSpan(d.span)?.id]);
    const group = groups.get(key);
    if (group) group.push(d);
    else groups.set(key, [d]);
  }
  return groups;
}

type Warnings = NonNullable<SuggestionCandidate["warnings"]>;

/** Does `now` only leave out some of what `was` said? */
function saysLess(now: string, was: string): boolean {
  chargeSteps(now.length + was.length);
  const left = new Map<string, number>();
  for (const word of was.split(/[\s,]+/)) left.set(word, (left.get(word) ?? 0) + 1);
  return now.split(/[\s,]+/).every((word) => {
    const n = left.get(word) ?? 0;
    left.set(word, n - 1);
    return n > 0;
  });
}

/** The warnings `after` has and `before` does not, and those that now say something they did not
 *  (one more thing in the way, another distance). One that only says less is no new problem. The
 *  text is paid for before it is kept. */
function addedWarnings(
  before: ReturnType<typeof warningsByOwner>,
  after: ReturnType<typeof warningsByOwner>,
  level: number | undefined,
): Warnings {
  const out: Warnings = [];
  for (const [key, group] of after) {
    const had = (before.get(key) ?? []).map((d) => d.message);
    chargeSteps(group.length + had.length);
    const fresh = group.filter((d) => {
      chargeSteps(had.length);
      const at = had.indexOf(d.message);
      if (at >= 0) had.splice(at, 1);
      return at < 0;
    });
    for (const d of fresh) {
      // What is left of `had` is no longer said word for word.
      const at = had.findIndex((was) => saysLess(d.message, was));
      if (at >= 0) {
        had.splice(at, 1);
        continue;
      }
      chargeSteps(d.message.length);
      const said: Warnings[number] = { code: d.code!, message: d.message };
      if (d.level !== undefined && d.level !== level) said.level = d.level;
      out.push(said);
    }
  }
  return out;
}

/** Does a piece of furniture stand in the door's leaf or its landing, where `added` says something does?
 *  Another door's leaf and a column raise the same two codes, so the cause is measured as `lint` measures it. */
function meetsFurniture(door: RDoor, page: ResolvedPlan, added: Warnings): boolean {
  const swing = added.some((w) => w.code === "W_SWING_OBSTRUCTED");
  const landing = added.some((w) => w.code === "W_DOORWAY_BLOCKED")
    ? doorLandingRect(door, DEFAULT_RULESET.doorwayLandingMm)
    : null;
  if (!swing && !landing) return false;
  chargeSteps(page.elements.length);
  const leaves = swing ? doorLeaves(door) : [];
  return page.elements.some((e) => {
    if (e.kind !== "furniture") return false;
    const r = rectOf(e);
    return (landing && rectsOverlap(landing, r)) || leaves.some((s) => sectorIntersectsRect(s, r, 0));
  });
}

/** The two openingFloors probes have no pay callback. Include the room scan
 * and firstFloor's point and edge reads, including at the exact threshold. */
function chargeFloorProbes(thickness: number, tol: number, rooms: number, corners: number) {
  if (thickness >= 2 * tol) chargeSteps(2 * (rooms + 3 * corners));
}

function pasteCheck(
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
  let warnings: ReturnType<typeof warningsByOwner> | null | undefined;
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
  // Only these two: a `skip` a JavaScript caller passes would hide what an edit breaks.
  const lintOpts = { world: opts.world, plugins: opts.plugins };
  const lintTrial = (text: string, resolution: Resolution) =>
    withoutStepMeter(() => lintAfterCompileWithCoverage(text, lintOpts, resolution).diagnostics);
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
    chargeSteps(diagnostics.length + linted.value.length);
    return errors.length ? null : warningsByOwner([...diagnostics, ...linted.value]);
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
  const check = (hint: Suggestion, c: RawCandidate, text: string, tight: boolean) => {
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
        !/^\w+ id=/.test(text) &&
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
      chargeFloorProbes(w.host.thickness, DEFAULT_TOL, rooms.size, corners);
      const { touching, reached } = roomsAtOpening(w, rooms, DEFAULT_TOL);
      let served: string | undefined = touching[0] ?? reached[0];
      if (!served && w.host.arc) {
        chargeSteps(page.walls.length);
        const segs = page.walls.flatMap((wall) => {
          chargeSteps(wall.points.length);
          return segmentsOfWall(wall);
        });
        served = arcWindowRoom({ ...w, host: w.host }, rooms, DEFAULT_TOL, segs, chargeSteps) ?? undefined;
      }
      if (served !== from) return false;
    } else {
      if (!door?.host || door.host.wallId !== wallId) return false;
      chargeFloorProbes(door.host.thickness, DEFAULT_TOL, rooms.size, corners);
      const { between, ambiguous, straddles } = connectorConnection(door, rooms, DEFAULT_TOL, "probe", chargeSteps);
      if (ambiguous || straddles || !between.includes(from) || !between.includes(to ?? EXTERIOR_NODE)) return false;
    }
    const linted = lintTrial(edited, resolution);
    chargeSteps(linted.length);
    if (
      linted.some(
        (d) =>
          d.level === hint.level &&
          (d.code === hint.code || (hint.code === "W_ROOM_UNREACHABLE" && d.code === "W_ROOM_DISCONNECTED")) &&
          (hint.code === "W_NO_ENTRANCE" || (ownerOfSpan(d.span)?.id ?? from) === from),
      )
    )
      return false;
    chargeSteps(result.diagnostics.length + linted.length);
    const after = warningsByOwner([...result.diagnostics, ...linted]);
    chargeSteps(after.size);
    const added = addedWarnings(warnings, after, hint.level);
    return { added, hits: tight && door !== undefined && meetsFurniture(door, page, added) };
  };
  return (hint: Suggestion, c: RawCandidate, statement: string, tight: boolean) => {
    let text = statement;
    let result = check(hint, c, text, tight);
    if (result === "duplicate") {
      const kind = hint.code === "W_BEDROOM_NO_WINDOW" ? "window" : "door";
      text = `${kind} id=${fresh(kind)}${text.slice(kind.length)}`;
      result = check(hint, c, text, tight);
    }
    if (!result || typeof result === "string" || result.hits) return;
    return { text, added: result.added, from: statement };
  };
}

/** Check one working choice per problem across all storeys before alternatives.
 * Keep stable order within each group and count only verified openings. */
function suggestionsInOrder(out: SearchResult, verify: ReturnType<typeof pasteCheck>) {
  const alternatives: (() => void)[] = [];
  const offer = (s: RawSuggestion, level?: number, insertAt?: number) => {
    chargeSteps(1 + s.candidates.length);
    const hint: Suggestion = { ...s, candidates: [] };
    if (level !== undefined) hint.level = level;
    if (insertAt !== undefined) hint.insertAt = insertAt;
    let next = 0;
    let fixed = 0;
    let tier: number | undefined;
    // A choice with a warning is published before its other place is tried, so that running out of
    // steps there cannot take back what is already proved.
    let retry: (() => void) | undefined;
    const settle = () => {
      const again = retry;
      retry = undefined;
      again?.();
    };
    const place = (c: RawCandidate, proof: { text: string; added: Warnings }) => {
      if (!out.suggestions.includes(hint)) out.suggestions.push(hint);
      const index = proof.added.length ? hint.candidates.length : fixed++;
      if (!index) hint.roomId = c.from;
      const choice: SuggestionCandidate = { insertText: proof.text, rationale: c.rationale };
      if (proof.added.length) choice.warnings = proof.added;
      if (index < 3) {
        hint.candidates.splice(index, 0, choice);
        if (hint.candidates.length > 3) hint.candidates.pop();
      }
      return choice;
    };
    const advance = () => {
      while (next < s.candidates.length && fixed < 3) {
        const c = s.candidates[next++]!;
        if (tier !== c.tier) {
          // Only a cleaner choice in the same tier may displace a warning.
          tier = c.tier;
          fixed = hint.candidates.length;
          if (fixed === 3) return;
        }
        const { alt } = c;
        const proof =
          verify(hint, c, c.insertText, c.tight === true) ??
          (alt === undefined ? undefined : verify(hint, c, alt, true));
        if (!proof) continue;
        const choice = place(c, proof);
        if (alt !== undefined && proof.added.length && proof.from !== alt) {
          retry = () => {
            const clean = verify(hint, c, alt, true);
            if (!clean || clean.added.length) return;
            const at = hint.candidates.indexOf(choice);
            if (at >= 0) hint.candidates.splice(at, 1);
            place(c, clean);
          };
        }
        return;
      }
    };
    advance();
    if (next < s.candidates.length || retry)
      alternatives.push(() => {
        settle();
        while (next < s.candidates.length && fixed < 3) {
          advance();
          settle();
        }
      });
  };
  return {
    offer,
    finish: () => {
      for (const more of alternatives) more();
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
  // Preserve every completed suggestion if even a single face probe runs
  // out of steps. The meter stops the search before evaluating any later site.
  const run = withStepMeter(0, () => {
    chargeSteps(1 + 2 * levels.length);
    const storeys = levels.length ? levels.map((l) => l.ir) : [ir];
    const { offer, finish } = suggestionsInOrder(out, pasteCheck(source, opts, original, storeys, work));
    if (levels.length === 0) {
      const close = planClose(source, plan);
      suggestStorey(ir, OUTSIDE, out, offer, undefined, close === source.lastIndexOf("}") ? undefined : close);
      return finish();
    }
    // A plan of `level` blocks, storey by storey (RM9.10), each read as `lint` reads it: walked from
    // its own doors on a storey with a way in from the ground, from the rooms the shafts land in on a
    // storey reached by one, and not at all on a storey nobody arrives on. A door to the outside is
    // offered only on a storey with a way in from the ground (or, when no storey has one, the
    // lowest), and never onto the roof of a storey below (`W_EXTERIOR_DOOR_ONTO_ROOF`). One `level`
    // block reads as the same plan without it; only where its statements go differs.
    const contexts = levels.length > 1 ? buildingContexts(levels, DEFAULT_TOL) : undefined;
    const ground = levels.length > 1 ? buildingGround(levels, DEFAULT_TOL) : undefined;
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
      suggestStorey(l.ir, view, out, offer, l.level, insertAt);
    }
    finish();
  });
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
  view: StoreyView,
  out: SearchResult,
  offer: ReturnType<typeof suggestionsInOrder>["offer"],
  level?: number,
  insertAt?: number,
): void {
  const add = (s: RawSuggestion) => offer(s, level, insertAt);
  const rooms = ir.elements.filter((e): e is RRoom => e.kind === "room");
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
  const furniture = ir.elements.filter((e): e is RFurniture => e.kind === "furniture").map(rectOf);
  const walls = ir.walls;
  if (view.arrivalsIncomplete) out.incomplete = true;
  if (rooms.length === 0 || walls.length === 0) return;

  const tol = DEFAULT_TOL;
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
  if (unread) out.incomplete = true;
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
  const connectors = [...doors, ...openings, ...windows];
  // A wide grid can snap the leaf wider than the approach is deep.
  const LEAF_DEPTH = Math.max(APPROACH_DEPTH, printedWidth("door", ir.grid));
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
    to: string | null = null,
    /** Also keep a door clear of furniture on both sides of the wall. */
    bothSides = false,
  ) => {
    const { wall, runs } = host;
    chargeSteps(runs.length + sortCost(blocked.length));
    blocked.sort((a, b) => a[0] - b[0]);
    const ref =
      wall._idAuthored && names(wall.id, wall) ? wall.id : names(wall.category, wall) ? wall.category : undefined;
    let best: Omit<RawCandidate, "rationale"> | undefined;
    for (const run of runs) {
      const on = segOnEdge(run, e, tol, kind === "window");
      if (!on) continue;
      let occupied = blocked;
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
          if (span) occupied.push([span[0] - OPENING_CLEARANCE, span[1] + OPENING_CLEARANCE]);
        }
      } else if (to === null) {
        // Only the exposed part of this run can take an exterior door or window.
        const behind = opposite(room, e, run, on);
        if (behind.length) {
          chargeSteps(blocked.length + behind.length);
          occupied = [...blocked];
          for (const n of behind) occupied.push([n.lo, n.hi]);
        }
      }
      if (bothSides) {
        chargeSteps(furniture.length + occupied.length);
        occupied = [...occupied, ...furnitureAlongWall(e, run, on, LEAF_DEPTH, furniture)];
      }
      if (occupied !== blocked) {
        chargeSteps(sortCost(occupied.length));
        occupied.sort((a, b) => a[0] - b[0]);
      }
      const tryGap = (gap: { lo: number; hi: number }) => {
        const len = gap.hi - gap.lo;
        if (len + VERTEX_EPS < (kind === "door" ? DOOR_WIDTH : WINDOW_WIDTH) || (best && len <= best.len)) return;
        chargeSteps(corners + (ref ? 0 : wallSegs.length));
        const c = composeOpening(kind, host, run, gap, ref, ir);
        if (!c) return;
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
          const { touching, reached } = roomsAtOpening(c, roomRects, tol);
          // The schedule's first contact cannot prove that the other face is outdoors.
          if (!c.host.arc && c.host.thickness / 2 > tol && reached.length > 1) return;
          let id: string | undefined = touching[0] ?? reached[0];
          if (id === undefined && run.arc) {
            // It pays for its own reads of the rooms and walls.
            id = arcWindowRoom(c, roomRects, tol, wallSegs, chargeSteps) ?? undefined;
          }
          if (id !== room.id) return;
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
        best = { from: room.id, to, len, wallId: c.host.wallId, pct: c.pct, insertText: c.insertText };
      };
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
          const half = Math.max(DOOR_WIDTH, printedWidth("door", ir.grid)) / 2;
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
    ).map((r) => [e.lo + r.from, e.lo + r.to]);
  };

  const site = (room: RRoom, e: Edge, kind: "door" | "window", to: string | null = null, only?: HostRun) => {
    chargeSteps(only ? 1 : wallSegs.length + hosts.length);
    const choices = only ? [only] : hostsForEdge(e, hosts, tol, to === null, kind === "window");
    if (!choices.length) return;
    chargeSteps(connectors.length + (kind === "door" ? furniture.length : 0));
    const occupied = blockedRuns(e, connectors, tol);
    if (kind === "door") {
      for (const b of furnitureBlockedRuns(e, rectOf(room), furniture)) occupied.push(b);
    }
    // First a place clear of furniture on both sides. Without one, a place clear on this side
    // alone is still tried, but the paste has to prove that it meets no piece (`tight`).
    const furnished = kind === "door" && furniture.length > 0;
    const blockedFor = new Map<Host, Array<[number, number]>>();
    for (const bothSides of furnished ? [true, false] : [false]) {
      for (const { host, segment } of choices) {
        chargeSteps(1);
        let blocked = blockedFor.get(host) ?? occupied;
        if (!to && kind === "door" && blocked === occupied) {
          chargeSteps(occupied.length);
          blocked = [...occupied, ...closedRuns(room, e, segment)];
          blockedFor.set(host, blocked);
        }
        const on = only ? { ...host, runs: [segment] } : host;
        const candidate = onHost(room, e, on, blocked, kind, to, bothSides);
        if (!candidate) continue;
        if (bothSides) {
          const loose = onHost(room, e, on, blocked, kind, to);
          if (loose && loose.wallId === candidate.wallId && loose.insertText !== candidate.insertText)
            candidate.alt = loose.insertText;
        } else if (furnished) candidate.tight = true;
        // An unnamed coordinate can bind a coincident wall earlier in source order.
        if (candidate.wallId === host.wall.id) return { wall: host.wall, candidate, blocked };
        chargeSteps(walls.length);
        return { wall: walls.find((w) => w.id === candidate.wallId)!, candidate, blocked };
      }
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
      if (!hit) return;
      const { tight, len } = hit.candidate;
      const better = !had || (had.candidate.tight === tight ? len > had.candidate.len : !tight);
      if (better) best.set(to, hit);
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
    const suitable: Array<RawCandidate & { roomId: string }> = [];
    const rest: Array<RawCandidate & { roomId: string }> = [];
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
          roomId: room.id,
        });
      }
    }
    const raw = suitable.length > 0 ? suitable : rest;
    if (raw.length > 0) {
      const sorted = sortRaw(raw);
      add({
        // Doors that open onto water or closed ground exist and lead nowhere (backlog 4.5, RM1.3e): say so rather than deny them.
        problem: access.edges.some((e) => e.closedGround !== undefined)
          ? `The building has no entrance — its doors to the outside open onto ${access.edges.some((e) => e.onto !== undefined) ? "water or " : ""}ground ${ground.courts ? "the building's own walls close in" : "shut off from the street"}.`
          : access.edges.some((e) => e.onto !== undefined)
            ? "The building has no entrance — its only doors to the outside open onto water."
            : "The building has no entrance — no exterior door or opening lets anyone in.",
        code: "W_NO_ENTRANCE",
        roomId: sorted[0]!.roomId,
        candidates: sorted,
      });
    }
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
      if (candidates.length > 0) {
        add({
          problem: `Room "${label}" can't be reached from the entrance.`,
          code: "W_ROOM_UNREACHABLE",
          roomId: room.id,
          candidates: sortRaw(candidates),
        });
      }
    }

    // ---- W_BEDROOM_NO_WINDOW: a bedroom with no window on its perimeter ----
    if (
      isBedroom(room) &&
      !windows.some((w) => windowServesRoom(w, room.id, roomRects, tol, wallSegs)) &&
      !litOtherwise(light, room.id)
    ) {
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
      if (raw.length > 0) {
        add({
          problem: `Bedroom "${label}" has no window.`,
          code: "W_BEDROOM_NO_WINDOW",
          roomId: room.id,
          candidates: sortRaw(raw),
        });
      }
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
      const candidates: RawCandidate[] = [];
      for (const e of edgesOf(rect)) {
        for (const [to, { wall, candidate }] of doorsOnEdge(
          room,
          rect,
          e,
          (id) => reachNoBed.has(id) && !isBedroomId(id),
        )) {
          const rationale = to
            ? `A door on ${named(wall, false)} links "${label}" to "${to}", giving it a route that avoids the bedroom.`
            : `A door on ${named(wall, true)} opens "${label}" directly to the outside, off the bedroom.`;
          candidates.push({ ...candidate, rationale, tier: routeTier(to, true) });
        }
      }
      if (candidates.length > 0) {
        add({
          problem: `Bathroom "${label}" is reachable only through a bedroom.`,
          code: "W_BATH_VIA_BEDROOM",
          roomId: room.id,
          candidates: sortRaw(candidates),
        });
      }
    }
  }
}
