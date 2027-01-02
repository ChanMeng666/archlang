/**
 * Space-enclosure rules (plan-soundness PS2.4): floor the walls and the rooms disagree about.
 *
 *  - `W_BOUNDARY_NO_WALL` — two rooms meet along an edge with a run longer than a doorway
 *    (`maxBoundaryGapMm`) that no wall, door, cased opening or fixed counter stands on.
 *  - `W_FLOOR_UNASSIGNED` — a closed region of floor the walls enclose (a walled face) that the
 *    rooms cover less than `minFaceCoverRatio` of, by at least `minUnassignedM2`; or, whatever the
 *    share, one with a connected piece of empty floor a person could stand in (a circle
 *    `minStandableMm` across and `minUnassignedM2` of floor in that piece).
 *  - `W_ROOM_OUTSIDE_SHELL` — a room with at least `minOutsideShellM2` of its floor off every
 *    walled face and every wall: outside the building.
 *  - `W_EXTERIOR_RING_OPEN` — exterior walls that should enclose a room and do not, read end by end
 *    (`src/analyze/open-shell.ts`), the roof of a storey below closing the ring where it meets this floor
 *    (`src/lint/ring-by-roof.ts`).
 *
 * **From the shapes.** The run two rooms share is read off their own rings: a pair of
 * parallel edges within `tolMm` of each other (the room-adjacency test), checked by probing
 * just past each edge that one room's floor is on each side ({@link pointInRoomBox}); pieces on
 * one line that meet are merged, so a vertex on a ring cannot split a gap. What stands on the
 * run is measured along the line midway between the two edges: every straight wall whose BODY
 * (centreline ± half its thickness, plus {@link WALL_BODY_SLACK_MM}) meets the gap between the
 * edges (`edgeWallCover` with a body test), the span of every door and cased opening on it, and the extent of
 * every fixed counter that straddles the line, which closes a stretch only when what it leaves
 * open there is no wider than a doorway. A curved end wall contributes its actual face,
 * never its chord. Walled faces and
 * the outside are the holes and the exterior of the joined wall bands (`src/analyze/wall-faces.ts`),
 * measured in closed form against the rooms' own shapes — arcs and circle rooms included. A
 * bounding box only skips what cannot meet.
 *
 * **Exemptions, and why.** Two rooms whose uses (`roomUses`: their `uses`, else the label
 * vocabulary — never an id) are each one of kitchen, dining or living are an open-plan pair:
 * the missing wall is the design. A walled face with no door, cased opening or window into it
 * and no room bordering its empty floor is a sealed pocket (a duct, a spandrel behind a curved
 * wall), not floor anyone forgot: it is not reported. Floor under an `outdoor` surface, a `void`
 * or a stair, lift or escalator is assigned, though it is no room; so is the floor past the line where the
 * roof of a storey below meets this one, a wing's that runs into it included, which has no headroom (`floorPastRoofs`,
 * `src/analyze/carried-roof.ts`). `W_ROOM_OUTSIDE_SHELL` judges
 * only a room most of whose floor (an exact area) lies inside walled faces: anything else (no
 * closed face at all, a column ring or a closed WC box beside the room, a shell left open at its
 * door) gives it no shell to be outside of, and the rule refuses rather than guesses (ADR 0005).
 * Both face rules are silent on a storey past the face bounds (`src/analyze/wall-faces.ts`).
 * `W_BOUNDARY_NO_WALL` compares its pairs under a step meter of the storey's own (`chargeSteps`,
 * `MAX_EVAL_STEPS`), charged before each piece of work, and under the total the storeys of one plan share
 * (`../plan-steps.ts`); past either the pairs left are not judged.
 *
 * Messages name rooms by label and walls by kind; element ids are in the hints only. No rule
 * offers a machine fix: a wall, a room edge or a surface is a design decision.
 */

import { takeOutline } from "../outline-steps.js";
import { outlineSpans } from "../../outline-reads.js";
import { an } from "../../article.js";
import type { Point } from "../../ast.js";
import { wallEndsOf } from "../../ir/side-tables.js";
import { MAX_GROSS_AREA_TESTS } from "../../analyze/gross-area.js";
import { buildingOutlines } from "../../analyze/building-outlines.js";
import { arcCurve, curvesOfLoop, lineBox } from "../../analyze/net-area.js";
import { shellCrossings } from "../../analyze/shell-crossings.js";
import { type AccessConnector, type RoomBox, pointInRoomBox, roomRing } from "../../analyze.js";
import { edgeWallCover, type PerimeterSegment, sharedEndFaces, type WallBodyTest } from "../../analyze/edge-cover.js";
import { rectOf } from "../../analyze/size-rect.js";
import { roomUses } from "../../analyze/room-uses.js";
import {
  END_STATIONS,
  endsOfWall,
  inDrawnWall,
  isFreeWallEnd,
  drawnEnds,
  inDrawnOutline,
  isStraightRun,
  openShells,
  type OpenShellsRefused,
  outlineOf,
  type ShellEnd,
  WALL_BODY_SLACK_MM,
} from "../../analyze/open-shell.js";
import { holdsCircle, type UnassignedPiece, unassignedPieces } from "../../analyze/unassigned-pieces.js";
import {
  type FaceCover,
  type FacePiece,
  type FaceRoom,
  type FaceWork,
  roomOutside,
  type WallFaces,
  type WallFacesRefused,
  wallFaces,
  type WallFace,
} from "../../analyze/wall-faces.js";
import { faceCover, roomInFace } from "../../analyze/face-cover.js";
import { boxesMeet } from "../../analyze/net-area.js";
import type { Diagnostic } from "../../diagnostics.js";
import { chargeSteps, MAX_EVAL_STEPS } from "../../expr.js";
import {
  distPointToSegment,
  distPointToWallSegment,
  onWallReach,
  hasClosingSegment,
  segmentLength,
  segmentPointAlong,
  segmentsOfWall,
  type WallSegment,
  wallFaceProbes,
} from "../../geometry.js";
import { arcContainsRay, arcExtremes, arcSteps, distPointToArc } from "../../geometry/arc.js";
import {
  type EdgeLoop,
  edgeMid,
  edgeTangentAt,
  loopsContain,
  loopWinding,
  pointKey,
  SNAP_MM,
} from "../../geometry/band.js";
import { roomEdges, roomExtent } from "../../geometry/room-ring.js";
import { costedOverlapIndex, type GridBox } from "../../geometry/grid-index.js";
import { collinearOverlapLength, RING_READS_PER_STEP, rectRing } from "../../geometry/polygon.js";
import type { RDoor, ROpening, ResolvedPlan, RRoom, RWall } from "../../ir.js";
import { fmt2, roundArea } from "../../num-format.js";
import { piecesOf } from "../../vertical.js";
import { ownedSpan } from "../../diagnostic-owner.js";
import type { LintContext, LintRule } from "../context.js";
import { type GapEnds, type OrderedEnd, type PlacedGaps, placeGaps } from "../gap-places.js";
import { drawStorey, MAX_LINT_PLAN_STEPS, type PlanSteps, type StepStop } from "../plan-steps.js";
import { FREE_PAIR_STEPS, pairAllowance, storeyAllowance } from "../storey-allowance.js";
import { meterStorey, payReads } from "../storey-steps.js";
import { DOOR_HEAD } from "../../datum.js";
import { capFirst } from "../../naming.js";
import type { EnclosureBudgetCap } from "../coverage.js";
import { mm } from "../measure.js";
import {
  airRings,
  eavesBesideHoles,
  endKey,
  groundOnWay,
  MEETS_ROOF_MM,
  onEaves,
  type RingByRoof,
  ringByRoof,
} from "../ring-by-roof.js";
import { cite } from "../rule-ref.js";
import { maxOf, minOf, pushAll } from "../../many.js";
import { isStepFace, stepFaces } from "../walls-in-line.js";

/** Uses that make an open-plan pair: two rooms each with one of these need no wall between them. */
const OPEN_PLAN: ReadonlySet<string> = new Set(["kitchen", "dining", "living"]);

/**
 * Fixed pieces that close a boundary they stand across — a servery counter, a bar, a kitchen
 * island (the first-contact café's counter in the gap to its seating,
 * the plan-soundness first-contact audit's C-plan). Free furniture
 * (a table, a sofa) does not: it moves.
 */
const BOUNDARY_FIXTURES: ReadonlySet<string> = new Set(["counter", "bar_counter", "island"]);

/**
 * How far past each room's edge the shared-run probe stands (mm): half the thinnest partition
 * the examples draw, the depth `JAMB_PROBE_INSET_MM` uses, so a probe is on the room's floor
 * and not past a room as shallow as a cupboard.
 */
const RUN_PROBE_MM = 50;

/**
 * The share of a room's floor that must lie inside walled faces before `W_ROOM_OUTSIDE_SHELL`
 * judges the rest of it against them: most of it. Below that, the faces are not the room's
 * shell (a column ring, a closed WC box beside it, a shell open at the entrance).
 */
const MIN_INSIDE_SHARE = 0.5;

/** The thinnest partition a quoted wall statement gets when the rooms meet edge to edge. */
const DEFAULT_PARTITION_MM = 100;

/** Float dust on whole-millimetre geometry. */
const EPS = 1e-6;

/** `"A"`, `"A" and "B"`, `"A", "B" and "C"`. */
function listOf(names: readonly string[]): string {
  if (names.length <= 1) return names.join("");
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

/** `x 4000` on a vertical line, `y 4000` on a horizontal one, else a point pair. */
function runWords(p: Point, q: Point): string {
  if (Math.abs(p.x - q.x) < EPS)
    return `on the line x ${mm(p.x)}, y ${mm(Math.min(p.y, q.y))}–${mm(Math.max(p.y, q.y))}`;
  if (Math.abs(p.y - q.y) < EPS)
    return `on the line y ${mm(p.y)}, x ${mm(Math.min(p.x, q.x))}–${mm(Math.max(p.x, q.x))}`;
  return `from (${mm(p.x)}, ${mm(p.y)}) to (${mm(q.x)}, ${mm(q.y)})`;
}

// ─── W_BOUNDARY_NO_WALL ────────────────────────────────────────────────────────────────

/** Two runs on lines this close (mm) are one line. */
const SAME_LINE_MM = 1;

/** One run two rooms share, measured along the line midway between their edges. */
export interface SharedRun {
  /** The run's ends on the midline. */
  p: Point;
  q: Point;
  len: number;
  /** Distance between the two rooms' edges (0 when drawn on one centreline). */
  sep: number;
}

/** One stretch of a run with nothing standing on it, and what the run holds besides. */
export interface OpenStretch {
  run: SharedRun;
  /** Along-run interval (mm from `run.p`). */
  lo: number;
  hi: number;
  /** The same gap before clipping to the end walls. Draw partitions to the centrelines. */
  drawLo: number;
  drawHi: number;
  /** The interval a wall closing the stretch must run over: the stretch, and past each end at the jamb of a
   *  door or cased opening on no wall, that opening's span and the run beyond it (RM9.952). */
  wall: readonly [lo: number, hi: number];
  /** Only end walls can stand here, with no partition, door, opening or counter between them. */
  bare: boolean;
  /** A door or cased opening stands somewhere on the run. */
  connector: boolean;
  /** What {@link openStretches} read against the run: the walls near it, and its connectors. */
  segs: readonly WallSegment[];
  links: RunCandidates["links"];
}

/**
 * The convex polygon `poly` clipped to the strip `|across(p)| ≤ half` (Sutherland–Hodgman, two
 * half-planes; a strip of width 0 is the line itself, kept to within float dust).
 */
function clipStrip(poly: readonly Point[], across: (p: Point) => number, half: number): Point[] {
  let pts = [...poly];
  for (const sign of [1, -1]) {
    const lim = half + EPS;
    const inside = (p: Point): boolean => sign * across(p) <= lim;
    const out: Point[] = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i]!;
      const b = pts[(i + 1) % pts.length]!;
      const ia = inside(a);
      const ib = inside(b);
      if (ia) out.push(a);
      if (ia !== ib) {
        const fa = sign * across(a) - lim;
        const fb = sign * across(b) - lim;
        const t = fa / (fa - fb);
        out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
      }
    }
    pts = out;
    if (pts.length === 0) break;
  }
  return pts;
}

/** Complement of `covered` within `[0, len]`: the uncovered stretches, in order. */
function gapsOf(covered: Array<[number, number]>, len: number): Array<[number, number]> {
  const sorted = covered
    .map(([a, b]): [number, number] => [Math.max(0, a), Math.min(len, b)])
    .filter(([a, b]) => b > a)
    .sort((a, b) => a[0] - b[0]);
  const out: Array<[number, number]> = [];
  let at = 0;
  for (const [a, b] of sorted) {
    if (a > at) out.push([at, a]);
    at = Math.max(at, b);
  }
  if (len > at) out.push([at, len]);
  return out;
}

/**
 * What {@link openStretches} measures a run against, built once per storey and rule run: the
 * straight segments, connectors and corners of every closing counter. Curves only trim
 * the ends of gaps left by these, so they are read separately when there is such a gap.
 *
 * The index is a filter only, and an exact one: every straight wall segment or connector
 * that can put an interval on a run lies within a bound of the run's line segment, so a
 * box query returns all of them, in their scan order. A parallel
 * wall counts when its line is within its half thickness,
 * the slack and half the gap of the run and its extent overlaps the run's; a crossing wall when
 * its body, clipped to the strip half the gap wide, lands inside the run; a connector when its
 * centre is within its half thickness, the slack and half the gap across and its width overlaps
 * along. So a segment's box is its bounding box grown by half its thickness and the slack, a
 * connector's its centre grown by half its width, half its host's thickness and the slack, and
 * the run's query box (`runBox`) the run's bounding box grown by half the gap; each grown by
 * {@link RUN_BOX_PAD_MM} more. Counters are not indexed: one standing across the run's LINE
 * anywhere along it decides whether the run is `bare`, so every counter is read.
 *
 * @internal Exported, with {@link runCandidates}, {@link sharedRuns} and {@link openStretches},
 * for `test/lint-index-superset.test.ts`.
 */
export interface RunCandidates {
  straight: PerimeterSegment[];
  curves?: PerimeterSegment[];
  links: Array<RDoor | ROpening | AccessConnector>;
  /** The positions in {@link straight} and {@link links} a run is measured against, ascending. */
  hits(run: SharedRun): { segs: number[]; links: number[] };
  counters: Point[][];
  /** The closing counters drawn by an outline, which can cross a run more than once. */
  outlined?: (readonly Point[])[];
}

/** How far (mm) the {@link RunCandidates} boxes are padded beyond their exact bounds: far above
 *  the float dust of a projection (a "parallel" wall drifts at most 1e-9 of its length). Exported
 *  for the superset test, which shows a pad 2 mm smaller drops a wall or connector that counts. */
export const RUN_BOX_PAD_MM = 1;

/** This file's indexes pay for the columns they build as well as the cells (card RM9.183, RM-D438). */
const COLUMNS_TOO = { columns: true };

/** {@link RunCandidates} for one storey; `pad` is {@link RUN_BOX_PAD_MM} in the rule. */
export function runCandidates(ctx: LintContext, pad: number = RUN_BOX_PAD_MM): RunCandidates {
  // The storey's wall segments, connectors, open runs and furniture, each read once below; each
  // index's build and every query are charged by the index itself (`costedOverlapIndex`).
  chargeBoundaryReads(ctx.wallSegs.length + ctx.connectors.length + ctx.openRuns.length + ctx.furniture.length);
  const curves: PerimeterSegment[] = [];
  const straight = ctx.wallSegs.filter((s) => {
    if (!s.arc) return true;
    curves.push(s);
    return false;
  });
  pushAll(straight, stepFaces(ctx.wallSegs, chargeBoundaryReads));
  const links = [...ctx.connectors, ...ctx.openRuns];
  const grow = (minX: number, minY: number, maxX: number, maxY: number, by: number): GridBox => ({
    minX: minX - by,
    minY: minY - by,
    maxX: maxX + by,
    maxY: maxY + by,
  });
  const segBoxes = straight.map((s) =>
    grow(
      Math.min(s.a.x, s.b.x),
      Math.min(s.a.y, s.b.y),
      Math.max(s.a.x, s.b.x),
      Math.max(s.a.y, s.b.y),
      (isStepFace(s) ? ctx.rules.tolMm : s.thickness / 2 + WALL_BODY_SLACK_MM) + pad,
    ),
  );
  const linkBoxes = links.map((c) =>
    grow(
      c.at.x,
      c.at.y,
      c.at.x,
      c.at.y,
      Math.abs(c.width) / 2 + (c.host?.thickness ?? 0) / 2 + WALL_BODY_SLACK_MM + pad,
    ),
  );
  const closing = ctx.furniture.filter((f) => BOUNDARY_FIXTURES.has(f.category));
  const segsNear = costedOverlapIndex(segBoxes, chargeBoundaryReads, COLUMNS_TOO);
  const linksNear = costedOverlapIndex(linkBoxes, chargeBoundaryReads, COLUMNS_TOO);
  return {
    straight,
    curves,
    links,
    hits: (run) => {
      const box = runBox(run, pad);
      return { segs: segsNear(box), links: linksNear(box) };
    },
    counters: closing.filter((f) => !f.poly).map((f) => rectRing(rectOf(f))),
    outlined: closing.flatMap((f) => (f.poly ? [f.poly] : [])),
  };
}

/** The box a run's {@link RunCandidates} query reads: its bounding box grown by half the gap. */
function runBox(run: SharedRun, pad: number): GridBox {
  const by = run.sep / 2 + pad;
  return {
    minX: Math.min(run.p.x, run.q.x) - by,
    minY: Math.min(run.p.y, run.q.y) - by,
    maxX: Math.max(run.p.x, run.q.x) + by,
    maxY: Math.max(run.p.y, run.q.y) + by,
  };
}

/**
 * Every run rooms `a` and `b` share. A piece is a pair of parallel ring edges within `tolMm`
 * that overlap along their length, with `a`'s floor on one side and `b`'s on the other just
 * past the edges at the piece's middle (rooms that overlap or nest share no boundary). Pieces
 * on one line are then merged where they meet, so a vertex on a ring (an edge split in two)
 * does not split the run and hide a gap across it.
 */
export function sharedRuns(ctx: LintContext, a: RRoom, b: RRoom): SharedRun[] {
  const ba = ctx.drawnRects.get(a.id)!;
  const bb = ctx.drawnRects.get(b.id)!;
  const tol = ctx.rules.tolMm;
  const ringA = roomRing(ba);
  const ringB = roomRing(bb);
  const inA = (p: Point): boolean => pointInRoomBox(p, ba);
  const inB = (p: Point): boolean => pointInRoomBox(p, bb);
  // Pieces in a canonical frame: direction `u` pointing east (or south when vertical), the
  // midline at offset `c` along `n`, the piece from `s0` to `s1` along `u`.
  const pieces: Array<{ u: Point; n: Point; c: number; s0: number; s1: number; sep: number }> = [];
  for (let i = 0; i < ringA.length; i++) {
    const a1 = ringA[i]!;
    const a2 = ringA[(i + 1) % ringA.length]!;
    const la = Math.hypot(a2.x - a1.x, a2.y - a1.y);
    if (la < EPS) continue;
    const e = { x: (a2.x - a1.x) / la, y: (a2.y - a1.y) / la };
    const en = { x: -e.y, y: e.x };
    for (let j = 0; j < ringB.length; j++) {
      const b1 = ringB[j]!;
      const b2 = ringB[(j + 1) % ringB.length]!;
      if (collinearOverlapLength(a1, a2, b1, b2, tol) <= EPS) continue;
      const off = (b1.x - a1.x) * en.x + (b1.y - a1.y) * en.y;
      const t1 = (b1.x - a1.x) * e.x + (b1.y - a1.y) * e.y;
      const t2 = (b2.x - a1.x) * e.x + (b2.y - a1.y) * e.y;
      const lo = Math.max(0, Math.min(t1, t2));
      const hi = Math.min(la, Math.max(t1, t2));
      if (hi - lo <= EPS) continue;
      // Up to four floor probes, each a read of both rings (`pointInRoomBox`).
      chargeBoundaryReads(4 * (ringA.length + ringB.length));
      const at = (t: number): Point => ({ x: a1.x + e.x * t + (en.x * off) / 2, y: a1.y + e.y * t + (en.y * off) / 2 });
      const mid = at((lo + hi) / 2);
      const d = Math.abs(off) / 2 + RUN_PROBE_MM;
      const plus = { x: mid.x + en.x * d, y: mid.y + en.y * d };
      const minus = { x: mid.x - en.x * d, y: mid.y - en.y * d };
      const opposite =
        (inA(minus) && inB(plus) && !inA(plus) && !inB(minus)) ||
        (inA(plus) && inB(minus) && !inA(minus) && !inB(plus));
      if (!opposite) continue;
      const u = e.x > EPS || (Math.abs(e.x) <= EPS && e.y > 0) ? e : { x: -e.x, y: -e.y };
      const n = { x: -u.y, y: u.x };
      const p = at(lo);
      const q = at(hi);
      const sp = p.x * u.x + p.y * u.y;
      const sq = q.x * u.x + q.y * u.y;
      pieces.push({ u, n, c: p.x * n.x + p.y * n.y, s0: Math.min(sp, sq), s1: Math.max(sp, sq), sep: Math.abs(off) });
    }
  }
  // Merge pieces on one line that meet or overlap, in a deterministic order.
  chargeBoundaryReads(sortReads(pieces.length) + pieces.length);
  pieces.sort((x, y) => x.u.x - y.u.x || x.u.y - y.u.y || x.c - y.c || x.s0 - y.s0);
  const out: SharedRun[] = [];
  let cur: (typeof pieces)[number] | null = null;
  const flush = (): void => {
    if (!cur) return;
    const p = { x: cur.u.x * cur.s0 + cur.n.x * cur.c, y: cur.u.y * cur.s0 + cur.n.y * cur.c };
    const q = { x: cur.u.x * cur.s1 + cur.n.x * cur.c, y: cur.u.y * cur.s1 + cur.n.y * cur.c };
    out.push({ p, q, len: cur.s1 - cur.s0, sep: cur.sep });
  };
  for (const x of pieces) {
    const sameLine =
      cur !== null &&
      Math.abs(cur.u.x - x.u.x) <= EPS &&
      Math.abs(cur.u.y - x.u.y) <= EPS &&
      Math.abs(cur.c - x.c) <= SAME_LINE_MM;
    if (cur !== null && sameLine && x.s0 <= cur.s1 + EPS) {
      cur = { u: cur.u, n: cur.n, c: cur.c, s0: cur.s0, s1: Math.max(cur.s1, x.s1), sep: Math.max(cur.sep, x.sep) };
      continue;
    }
    flush();
    cur = { ...x };
  }
  flush();
  return out;
}

/** Does a door or cased opening stand off every wall, as `W_DOOR_OFF_WALL` and its kin read it? */
const offEveryWall = (c: RunCandidates["links"][number]): boolean =>
  !("openRun" in c && c.openRun) && (!c.host || distPointToWallSegment(c.at, c.host) > onWallReach(c.host.thickness));

/**
 * The open stretches of one shared run: where no wall body (`edgeWallCover` with a
 * {@link WallBodyTest}: the wall's centreline ± half its thickness, plus
 * {@link WALL_BODY_SLACK_MM}, meets the gap between the two room edges), no door and no cased
 * opening stands, nor any wall body that crosses the run (clipped to the gap between the room
 * edges). A wall whose square end is written on the shared line, or midway in the gap, counts too.
 * At either end a crossing wall covers the run up to its face.
 * A fixed counter closes a stretch only when it STRADDLES the line and what it leaves open there
 * totals no more than a doorway (`maxBoundaryGapMm`); a token counter in a wide gap closes
 * nothing.
 *
 * **Counters and wall stubs are judged differently, by decision (review round 2).** A counter
 * is a declared servery: the total it leaves open must be no wider than a doorway, because a
 * partial counter is suspect (two counters leaving 950 mm open in all, across two slots, still
 * warn). A wall stub is a real boundary: stubs split the run, and only the longest stretch they
 * leave is compared with the doorway (two stubs leaving 950 mm in all, the longest 400 mm, are
 * silent).
 */
export function openStretches(ctx: LintContext, run: SharedRun, near: RunCandidates): OpenStretch[] {
  const { p, q, len, sep } = run;
  const u = { x: (q.x - p.x) / len, y: (q.y - p.y) / len };
  const n = { x: -u.y, y: u.x };
  const along = (x: Point): number => (x.x - p.x) * u.x + (x.y - p.y) * u.y;
  const across = (x: Point): number => (x.x - p.x) * n.x + (x.y - p.y) * n.y;
  // Only what stands within reach of the run can cover it (see {@link RunCandidates}).
  const hit = near.hits(run);
  // Each element read against the run, charged before it is read (the index queries that found
  // the walls and connectors charged themselves): a wall's crossing test builds and clips its
  // body, and every closing counter on the storey is read, wherever it stands.
  // The stretches covered (at most two a wall and one a connector) are then sorted.
  // Joined faces trim the result separately, leaving the drawing endpoints intact.
  chargeBoundaryReads(
    BOUNDARY_SEGMENT_READS * hit.segs.length +
      BOUNDARY_LINK_READS * hit.links.length +
      BOUNDARY_COUNTER_READS * near.counters.length +
      sortReads(2 * hit.segs.length + hit.links.length),
  );
  // If every candidate is parallel there is no return to index.
  const curves = near.curves ?? [];
  let canTurn = curves.length > 0;
  const steps: PerimeterSegment[] = [];
  const segments = hit.segs.flatMap((i) => {
    const s = near.straight[i]!;
    if (isStepFace(s)) {
      steps.push(s);
      return [];
    }
    if (u.x * (s.b.y - s.a.y) !== u.y * (s.b.x - s.a.x)) canTurn = true;
    return s;
  });
  const links = hit.links.map((i) => near.links[i]!);
  ctx.work.boundaryRunTests += segments.length + links.length + near.counters.length;
  // End walls bound the clear length but do not divide the rooms. Keep the
  // unclipped opening for the drawing advice, including its original endpoints.
  let start = 0;
  let finish = len;
  const endCover = (lo: number, hi: number): boolean => {
    if (lo <= EPS) start = Math.max(start, hi);
    if (hi >= len - EPS) finish = Math.min(finish, lo);
    return lo <= EPS || hi >= len - EPS;
  };
  const returns: WallBodyTest["returns"] = [];
  const covered = edgeWallCover(p, q, segments, ctx.rules.tolMm, {
    halfGap: sep / 2,
    slack: WALL_BODY_SLACK_MM,
    endCover,
    ...(canTurn ? { returns } : {}),
  });
  // The step in a wall at the end of the run bounds its clear length as that wall does (RM9.1057), as far
  // off the line as `W_ROOM_NOT_ENCLOSED` lets a wall stand off a room's edge.
  const parallel = { halfGap: sep / 2, slack: ctx.rules.tolMm };
  for (const [lo, hi] of edgeWallCover(p, q, steps, ctx.rules.tolMm, parallel))
    if (!endCover(lo, hi)) covered.push([lo, hi]);
  // For separated rooms a crossing wall stands on the run where its body spans the gap
  // between the room edges, or comes in from one side as far as the line midway between them, where
  // the partition's centreline runs: its body is clipped to that strip and its extent along the run
  // counts. A wall that turns off a partition there is measured at the joint, by `sharedEndFaces`.
  if (sep > 0) {
    const turns = new Set<string>();
    for (const [s] of returns) if (!s.openRun) turns.add(pointKey(s.a)).add(pointKey(s.b));
    for (const s of segments) {
      if (s.openRun) continue;
      const a = s.before && Math.abs(across(s.a)) <= sep / 2 + EPS ? s.before : s.a;
      const b = s.after && Math.abs(across(s.b)) <= sep / 2 + EPS ? s.after : s.b;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const sl = Math.hypot(dx, dy);
      if (sl < EPS || Math.abs(u.x * dy - u.y * dx) / sl <= 1e-9) continue;
      const h = s.thickness / 2;
      const sn = { x: (-dy / sl) * h, y: (dx / sl) * h };
      const quad = [
        { x: a.x + sn.x, y: a.y + sn.y },
        { x: b.x + sn.x, y: b.y + sn.y },
        { x: b.x - sn.x, y: b.y - sn.y },
        { x: a.x - sn.x, y: a.y - sn.y },
      ];
      const acr = quad.map(across);
      const half = sep / 2;
      const below = minOf(acr) < -half - EPS;
      const above = maxOf(acr) > half + EPS;
      if (!(below && above)) {
        const ends = [across(s.a), across(s.b)];
        if (!(below || above) || minOf(ends) > EPS || maxOf(ends) < -EPS) continue;
        if (turns.has(pointKey(s.a)) || turns.has(pointKey(s.b))) continue;
      }
      const clipped = clipStrip(quad, across, half);
      if (clipped.length === 0) continue;
      const al = clipped.map(along);
      // An end wall covers only the part inside the run, just as it does on a wet-room edge.
      const lo = Math.max(0, minOf(al));
      const hi = Math.min(len, maxOf(al));
      if (hi > lo && !endCover(lo, hi)) covered.push([lo, hi]);
    }
  }
  let connector = false;
  // The spans of the doors and cased openings that stand on no wall: the wall that is missing is theirs too.
  const unhosted = new Set<[number, number]>();
  // A run a demolished wall leaves open (B3a) joins the two rooms as an opening does.
  for (const c of links) {
    const half = (c.host?.thickness ?? 0) / 2;
    if (Math.abs(across(c.at)) - half - WALL_BODY_SLACK_MM > sep / 2) continue;
    const s = along(c.at);
    if (s + c.width / 2 <= 0 || s - c.width / 2 >= len) continue;
    const span: [number, number] = [s - c.width / 2, s + c.width / 2];
    covered.push(span);
    if (offEveryWall(c)) unhosted.add(span);
    connector = true;
  }
  const counters: Array<[number, number]> = [];
  for (const corners of near.counters) {
    const ns = corners.map(across);
    if (!(minOf(ns) < 0 && maxOf(ns) > 0)) continue;
    const ss = corners.map(along);
    counters.push([minOf(ss), maxOf(ss)]);
  }
  for (const ring of near.outlined ?? []) {
    const local = ring.map((v) => ({ x: along(v), y: across(v) }));
    // 2 mm about the line: a stretch counts where the counter stands on both sides of it.
    const line = { x: 0, y: -1, w: len, h: 2 };
    for (const { x, y, w, h } of outlineSpans(local, line, "x", takeOutline(ctx)) ?? [])
      if (y < 0 && y + h > 0) counters.push([x, x + w]);
  }
  const bareRun = covered.length === 0 && counters.length === 0;
  // What a wall over the stretch stops at: every wall body, every opening on a wall, and every counter
  // standing off the stretch.
  const solid = unhosted.size > 0 ? covered.filter((c) => !unhosted.has(c)) : covered;
  const wallOver = (lo: number, hi: number): readonly [number, number] => {
    if (unhosted.size === 0) return [lo, hi];
    chargeBoundaryReads(sortReads(solid.length + counters.length) + solid.length + counters.length);
    const stops = [...solid, ...counters.filter(([a, b]) => b <= lo || a >= hi)];
    return gapsOf(stops, len).find(([a, b]) => a <= lo + EPS && b >= hi - EPS) ?? [lo, hi];
  };
  const out: OpenStretch[] = [];
  // End faces can only shorten an opening. Wait for the first gap the
  // straight walls and connectors leave, including any trim at either end.
  let checkEnds = curves.length > 0 || returns.length > 0;
  let widened: Array<[number, number]> = [];
  let next = 0;
  for (const [drawLo, drawHi] of gapsOf(covered, len)) {
    if (checkEnds && Math.min(finish, drawHi) > Math.max(start, drawLo)) {
      chargeBoundaryReads(BOUNDARY_SEGMENT_READS * curves.length + returns.length);
      ctx.work.boundaryRunTests += curves.length;
      widened = sharedEndFaces(p, q, segments, curves, returns, endCover, chargeBoundaryReads);
      chargeBoundaryReads(widened.length + sortReads(widened.length));
      widened.sort((a, b) => a[0] - b[0]);
      checkEnds = false;
    }
    // Each return touches an already covered wall, so it can trim a gap
    // only from one side. Walk both lists in order, also past door spans.
    while (next < widened.length && widened[next]![0] <= drawLo + EPS) {
      start = Math.max(start, widened[next++]![1]);
    }
    const lo = Math.max(start, drawLo);
    const hi = Math.min(finish, drawHi, widened[next]?.[0] ?? len);
    if (hi <= lo) continue;
    const inGap = counters
      .map(([a, b]): [number, number] => [Math.max(a, lo), Math.min(b, hi)])
      .filter(([a, b]) => b > a)
      .map(([a, b]): [number, number] => [a - lo, b - lo]);
    if (inGap.length > 0) {
      const leftOpen = gapsOf(inGap, hi - lo).reduce((t, [a, b]) => t + (b - a), 0);
      if (leftOpen <= ctx.rules.maxBoundaryGapMm + EPS) continue;
    }
    out.push({
      run,
      lo,
      hi,
      drawLo,
      drawHi,
      wall: wallOver(drawLo, drawHi),
      bare: bareRun,
      connector,
      segs: segments,
      links,
    });
  }
  return out;
}

/**
 * Reads each pair of ring edges `sharedRuns` compares is charged, at {@link RING_READS_PER_STEP}
 * reads a step (the 140 ns a step is calibrated to, `src/geometry/polygon.ts`). A count.
 */
export const BOUNDARY_EDGE_PAIR_READS = 28;
/** Reads each pair of rooms `sharedRuns` is asked about is charged besides its edge pairs. */
const BOUNDARY_PAIR_READS = 140;
/** Reads each element measured against a shared run is charged (`openStretches`): a straight wall
 *  segment (its body built, tested and clipped to the gap), a door, opening or open run, and a
 *  closing counter. Counts. */
const BOUNDARY_SEGMENT_READS = 80;
const BOUNDARY_LINK_READS = 8;
const BOUNDARY_COUNTER_READS = 12;
/** Reads one `W_BOUNDARY_NO_WALL` warning's words are charged: its names, lengths and quoted wall. */
const BOUNDARY_FINDING_READS = 200;

/** Charge `reads` reads at {@link RING_READS_PER_STEP} to a step, before the work they pay for. */
const chargeBoundaryReads = (reads: number): void => {
  const steps = Math.ceil(reads / RING_READS_PER_STEP);
  // Counting only: the steps the wall index costs, told apart from the pairs', for the skip's cap.
  if (tally?.indexing) tally.steps += steps;
  chargeSteps(steps);
};

/** What {@link boundaryNoWallPairs} reports of where its steps went, for the skip's cap. */
interface BoundaryPhase {
  /** True while the wall index is built or queried; the steps charged then are added to `steps`. */
  indexing: boolean;
  /** True from the start of the index build to its end (left set if the build crosses the limit). */
  building: boolean;
  /** The steps charged while `indexing`, the crossing charge included. */
  steps: number;
}

/** The phase of the storey being metered, which {@link chargeBoundaryReads} counts into. */
let tally: BoundaryPhase | null = null;
/** The reads sorting `c` items is charged: half a read for each of a merge sort's `c·⌈log2 c⌉`
 *  comparisons, as room adjacency charges its candidates' sort (`src/describe/adjacency.ts`). */
const sortReads = (c: number): number => (c > 1 ? Math.ceil((c * Math.ceil(Math.log2(c))) / 2) : 0);
/** The edges of the ring `sharedRuns` reads for a room. */
const ringLength = (b: RoomBox): number => (b.poly ? b.poly.length : 4);

/** Said in place of a quoted wall where the storey has none and that one would leave doors or windows off it. */
const FIRST_WALL_HINT =
  "Draw the walls of this storey, this partition among them. It has none yet, and the first one drawn would leave the doors and windows that are not on it off every wall, so none is offered alone.";

/** An authored wall on the line of a stretch that ends at it, and the move of that end that closes the gap. */
interface Extension {
  wall: RWall;
  /** How far beside the run its line lies. */
  beside: number;
  first: boolean;
  end: Point;
  to: Point;
  by: number;
}

/**
 * Why a wall of thickness `thick` over `s.wall`, or the wall `ext` extends over it, would not stand clean, or
 * undefined where it would (RM9.952): a door or cased opening that has no wall now would be left off this one, or
 * stand in or too near a wall that meets it. Reads each wall and opening near the run once more.
 */
function inTheWay(ctx: LintContext, s: OpenStretch, thick: number, ext: Extension | undefined): string | undefined {
  const [lo, hi] = s.wall;
  const { p, q, len } = s.run;
  const u = { x: (q.x - p.x) / len, y: (q.y - p.y) / len };
  const along = (x: Point): number => (x.x - p.x) * u.x + (x.y - p.y) * u.y;
  const across = (x: Point): number => (x.y - p.y) * u.x - (x.x - p.x) * u.y;
  chargeBoundaryReads(BOUNDARY_LINK_READS * s.links.length);
  const links = s.links
    .filter((c) => offEveryWall(c) && along(c.at) + c.width / 2 > lo - EPS && along(c.at) - c.width / 2 < hi + EPS)
    .map((c) => ({ c, from: along(c.at) - c.width / 2, to: along(c.at) + c.width / 2 }));
  if (links.length === 0) return undefined;
  for (const { c } of links) {
    const what = "kind" in c && c.kind === "opening" ? "a cased opening" : "a door";
    // An opening stands only in the walls of its own group and of the instances placed in it,
    // unless it is written at a point and names no wall: then a wall of the plan hosts it, of any
    // category or of the one it asks for (ADR 0016 §3).
    const group = "_instance" in c ? c._instance : undefined;
    const home = ext?.wall._instance;
    // Of any category, or of the one the quoted wall would have.
    const asks = "_hostLeft" in c ? c._hostLeft : undefined;
    const left =
      asks !== undefined && (asks.category === undefined || asks.category === (ext?.wall.category ?? "partition"));
    if (asks !== undefined && !left)
      return `${what} on its line asks for another kind of wall (\`wall ${asks.category}\`), and would still stand on none: leave the \`wall\` out`;
    if (group !== undefined && home !== group && !home?.startsWith(`${group}.`) && !left)
      return `${what} on its line is in the component placed as \`${group}\`, and names its wall or its place on one, so it stands only in walls drawn there: draw the partition in that component`;
    if ("_hostNamed" in c && c._hostNamed && (!ext || c.host?.wallId !== ext.wall.id))
      return `${what} on its line is written for another wall${c.host ? ` (\`${c.host.wallId}\`)` : ""}, and would still stand on none: give it this wall, or leave the \`wall\` out`;
    if (Math.abs(across(c.at) - (ext?.beside ?? 0)) > onWallReach(thick))
      return `${what} beside its line would still stand on no wall`;
  }
  const { minJunctionNibMm, junctionNibThicknessRatio, minCornerNibRatio } = ctx.rules;
  const need = Math.max(minJunctionNibMm, thick * junctionNibThicknessRatio);
  const close = `a door or opening on its line would stand in a wall that meets it, or less than ${mm(need)} mm from one: move that first`;
  chargeBoundaryReads(BOUNDARY_SEGMENT_READS * s.segs.length + s.segs.length * links.length + sortReads(links.length));
  for (const seg of s.segs) {
    const [d, e] = [along(seg.b) - along(seg.a), across(seg.b) - across(seg.a)];
    const sl = Math.hypot(d, e);
    if (sl < EPS || Math.abs(e) / sl <= 1e-9) continue;
    const h = seg.thickness / 2;
    const n = [(-e / sl) * h, (d / sl) * h] as const;
    const quad = [seg.a, seg.b, seg.b, seg.a].map((v, i) => {
      const side = i < 2 ? 1 : -1;
      return { x: along(v) + side * n[0], y: across(v) + side * n[1] };
    });
    const reach = clipStrip(quad, (v) => v.y, (thick + seg.thickness) / 2);
    if (reach.length === 0) continue;
    const xs = reach.map((v) => v.x);
    const [x0, x1] = [minOf(xs), maxOf(xs)];
    const mid = (x0 + x1) / 2;
    for (const { from, to } of links) {
      if (Math.max(x0 - to, from - x1) < need - EPS) return close;
      if (Math.max(mid - to, from - mid) < thick * minCornerNibRatio - EPS) return close;
    }
  }
  links.sort((a, b) => a.from - b.from);
  if (links.some((l, i) => i > 0 && l.from - links[i - 1]!.to < need - EPS))
    return `two doors or openings on its line would stand less than ${mm(need)} mm apart: move one first`;
  return undefined;
}

/**
 * The wall on the line of stretch `s` that can be extended over it (RM9.551), and whether any wall is on that line.
 * Only an authored wall's own first or last point can be moved so: a closed ring, a wall that turns a corner there
 * and one `walls from rooms` derives have none. It reads the walls near the run once, which the stretch's own
 * measure was charged for.
 */
function extensionOf(s: OpenStretch, walls: ReadonlyMap<string, RWall>): { ext?: Extension; onLine: boolean } {
  const { p, q, len } = s.run;
  const u = { x: (q.x - p.x) / len, y: (q.y - p.y) / len };
  const along = (x: Point): number => (x.x - p.x) * u.x + (x.y - p.y) * u.y;
  const across = (x: Point): number => (x.y - p.y) * u.x - (x.x - p.x) * u.y;
  let onLine = false;
  for (const seg of s.segs) {
    const [a, b] = [along(seg.a), along(seg.b)];
    const sl = Math.hypot(seg.b.x - seg.a.x, seg.b.y - seg.a.y);
    // Parallel to the run, and reaching some of it.
    if (Math.abs(Math.abs(b - a) - sl) > EPS || Math.max(a, b) <= EPS || Math.min(a, b) >= len - EPS) continue;
    // Its body meets the gap between the two rooms, as what it covers was read: one beside it closes nothing.
    if (Math.abs(across(seg.a)) - seg.thickness / 2 - WALL_BODY_SLACK_MM > s.run.sep / 2) continue;
    onLine = true;
    const w = walls.get(seg.wallId);
    if (!w || hasClosingSegment(w) || w._derived || w._relation) continue;
    for (const first of [true, false]) {
      if (seg.index !== (first ? 0 : w.points.length - 2)) continue;
      const end = first ? seg.a : seg.b;
      const at = first ? a : b;
      const out = at - (first ? b : a) > 0 ? 1 : -1;
      const [lo, hi] = s.wall;
      if (Math.abs(at - (out > 0 ? lo : hi)) > EPS) continue;
      const by = hi - lo;
      const to = { x: end.x + u.x * out * by, y: end.y + u.y * out * by };
      return { ext: { wall: w, beside: across(seg.a), first, end, to, by }, onLine };
    }
  }
  return { onLine };
}

/**
 * How to close stretch `s` (RM9.551). Where a wall on the line ends at the gap, that wall is extended: a second
 * wall drawn on from it would leave a door placed `between` the two rooms with two walls to stand in
 * (`E_OPENING_HOST_AMBIGUOUS`). Where none can be ({@link extensionOf}), the new statement `stmt` is quoted, with
 * what such a door needs.
 */
function closingHint(s: OpenStretch, { ext, onLine }: ReturnType<typeof extensionOf>, stmt: string): string {
  // Reaching the end-wall centrelines does not by itself put an opening in this wall.
  const coversOpening = s.wall[0] < s.drawLo || s.wall[1] > s.drawHi;
  if (ext) {
    const { wall: w, first, end, to, by } = ext;
    const name = w._idAuthored ? `wall \`${w.id}\`` : `the ${w.category} wall`;
    const move =
      w._instance === undefined
        ? `from \`(${mm(end.x)},${mm(end.y)})\` to \`(${mm(to.x)},${mm(to.y)})\``
        : `by ${mm(by)} mm, in the component placed as \`${w._instance}\``;
    const moves =
      w.openings.length > 0 ? " A door or window placed by `center`, a percentage or that end moves with it." : "";
    return `Extend ${name} to close the gap: move its ${first ? "first" : "last"} point ${move}.${coversOpening ? "" : " Put a `door` in it if the two rooms should connect."}${moves}`;
  }
  const between = onLine && s.links.some((c) => "_relation" in c && c._relation !== undefined);
  const door = coversOpening
    ? ". What is placed on that line, on no wall now, then stands in it."
    : ", and put a `door` in it if the two rooms should connect.";
  return `Draw the missing partition, e.g. \`${stmt}\`${door}${between ? " A door placed `between` the two rooms then has two walls to stand in: name its own (`on <wall> at <pos>`)." : ""}`;
}

/** Could two room boxes share an edge within `tol`? A filter only: the shapes decide. */
const boxesNear = (a: RoomBox, b: RoomBox, tol: number): boolean =>
  a.x <= b.x + b.w + tol && b.x <= a.x + a.w + tol && a.y <= b.y + b.h + tol && b.y <= a.y + a.h + tol;

/**
 * `W_BOUNDARY_NO_WALL`: two rooms share an edge run on which a stretch longer than a doorway
 * (`maxBoundaryGapMm`) has no wall, door, cased opening or closing counter
 * ({@link openStretches}). One warning per pair, on the later-declared room, measuring the
 * longest such stretch. An open-plan pair (both kitchen, dining or living) is exempt; a circle
 * room shares no straight run.
 */
/**
 * Does a shared run lie along an ARC edge of either room (card ARC2)? Its midpoint is within `tol`
 * plus the tessellation's sagitta (`r(1 − cos(step/2))`, the most a chord's midpoint is off its
 * curve) of the arc, inside the arc's sweep.
 */
function onArcEdge(run: { p: Point; q: Point }, a: RRoom, b: RRoom, tol: number): boolean {
  const mid = { x: (run.p.x + run.q.x) / 2, y: (run.p.y + run.q.y) / 2 };
  for (const r of [a, b]) {
    for (const e of r.edges ?? []) {
      if (e.t !== "arc" || !arcContainsRay(e.arc, mid)) continue;
      const sag = e.arc.r * (1 - Math.cos(Math.abs(e.arc.sweep) / arcSteps(e.arc) / 2));
      if (distPointToArc(mid, e.arc) <= tol + sag) return true;
    }
  }
  return false;
}

export const boundaryNoWall: LintRule = {
  name: "boundary-no-wall",
  family: "enclosure",
  layer: "validity",
  category: "suspicious",
  stage: "walls",
  codes: ["W_BOUNDARY_NO_WALL"],
  check(ctx: LintContext): Diagnostic[] {
    return boundaryNoWallMetered(ctx, 0);
  },
};

/** {@link boundaryNoWall}'s check, the storey's meter starting at `used` steps.
 *
 *  @internal Exported for the skip-reason tests, which start it near the limit. */
export function boundaryNoWallMetered(ctx: LintContext, used: number): Diagnostic[] {
  // Under a step meter of the storey's own (lint runs after the resolution, where the meter is
  // off), charged before each piece of work. Past it the pairs not yet compared are not judged:
  // the warnings already found stand, and the coverage report says the rest were skipped.
  const out: Diagnostic[] = [];
  // Whether the budget ran out on the wall index or on comparing the pairs is told apart.
  const phase: BoundaryPhase = { indexing: false, building: false, steps: 0 };
  tally = phase;
  let run: ReturnType<typeof meterStorey<void>>;
  try {
    run = meterStorey(ctx.building.planSteps, used, () => boundaryNoWallPairs(ctx, out, phase));
  } finally {
    tally = null;
  }
  if (run.stop === "plan-budget") ctx.skip(run.stop);
  else if (run.stop) {
    // The index's when its build crossed the limit, or it spent more than half of what the storey
    // had spent here (from `used`) at the crossing; otherwise the pairs'.
    const index = phase.building || 2 * phase.steps > run.spent;
    ctx.skip("enclosure-budget", undefined, index ? "wall-index" : "room-pairs");
  }
  return out;
}

/** {@link boundaryNoWall}'s pairs, each warning pushed onto `out` as it is found, so a step-limit
 *  crossing (the meter's `StepLimitSignal`, thrown through) leaves every finished pair's. Outside
 *  a meter it charges nothing and compares every pair. `phase` tells where the steps went (the
 *  wall index's build and queries, or the pairs), so a crossing is named for what spent the budget.
 *
 *  @internal Exported for `test/analysis-meter-byte-identity.test.ts`. */
export function boundaryNoWallPairs(
  ctx: LintContext,
  out: Diagnostic[],
  phase: BoundaryPhase = { indexing: false, building: false, steps: 0 },
): void {
  const max = ctx.rules.maxBoundaryGapMm;
  const tol = ctx.rules.tolMm;
  const rooms = ctx.rooms;
  let byId: ReadonlyMap<string, RWall> | undefined;
  const wallsById = () => (byId ??= new Map(ctx.ir.walls.map((w) => [w.id, w])));
  // On a storey with no wall nothing is off one (`W_DOOR_OFF_WALL`), until the first is drawn.
  const strands = (a: Point, b: Point, thick: number): boolean => {
    if (ctx.ir.walls.length > 0) return false;
    const placed = [...ctx.doors, ...ctx.windows, ...ctx.openings];
    chargeBoundaryReads(placed.length);
    return placed.some((o) => distPointToSegment(o.at, a, b) > onWallReach(thick));
  };
  const thinnest = ctx.ir.walls.reduce(
    (t, w) => (w.category === "partition" ? Math.min(t, w.thickness) : t),
    Number.POSITIVE_INFINITY,
  );
  // Per room, once: its box, and whether its uses make it one half of an open-plan pair.
  const rects = rooms.map((r) => ctx.drawnRects.get(r.id)!);
  // Keep the bounds of a rejected prefix, in the same coordinates and addition
  // order as boxesNear. A row can pass that prefix once. If the rooms turn back
  // towards it, restart the paid scan in source order.
  let first = 0;
  let left = Infinity;
  let right = -Infinity;
  let top = Infinity;
  let bottom = -Infinity;
  const openPlan: Array<boolean | undefined> = [];
  const isOpenPlan = (i: number): boolean => (openPlan[i] ??= [...roomUses(rooms[i]!)].some((x) => OPEN_PLAN.has(x)));
  let near: RunCandidates | null = null;
  // The rooms this rule has named in a warning (the namer memoises each room's words).
  const named = new Set<number>();
  for (let j = 1; j < rooms.length; j++) {
    const b = rooms[j]!;
    if (b.circle) continue;
    // At most j earlier boxes, including any read again after a reversal.
    // No room grid is built or walked out of this allowance.
    chargeBoundaryReads(j);
    const box = rects[j]!;
    if (
      first &&
      !(left > box.x + box.w + tol || box.x > right + tol || top > box.y + box.h + tol || box.y > bottom + tol)
    ) {
      first = 0;
      left = Infinity;
      top = Infinity;
      right = -Infinity;
      bottom = -Infinity;
    }
    for (let i = first; i < j; i++) {
      const a = rooms[i]!;
      if (a.circle) {
        if (i === first) first++;
        continue;
      }
      const other = rects[i]!;
      if (!boxesNear(other, box, tol)) {
        if (i === first) {
          left = Math.min(left, other.x);
          right = Math.max(right, other.x + other.w);
          top = Math.min(top, other.y);
          bottom = Math.max(bottom, other.y + other.h);
          first++;
        }
        continue;
      }
      if (isOpenPlan(i) && isOpenPlan(j)) continue;
      // `sharedRuns` compares every edge of one ring with every edge of the other.
      chargeBoundaryReads(
        BOUNDARY_PAIR_READS + ringLength(rects[i]!) * ringLength(rects[j]!) * BOUNDARY_EDGE_PAIR_READS,
      );
      if (!near) {
        // Left set if the build crosses the limit; the caller reads it.
        phase.indexing = true;
        phase.building = true;
        const built = runCandidates(ctx);
        phase.building = false;
        phase.indexing = false;
        // Each query of the index is its work too: it charges itself (the cells it walks and the
        // matches it sorts), counted into the phase's steps.
        near = {
          ...built,
          hits: (run) => {
            phase.indexing = true;
            const found = built.hits(run);
            phase.indexing = false;
            return found;
          },
        };
      }
      // A run along an arc edge's tessellation (card ARC2) is a chord, which no wall backs: the
      // curve is a curved boundary, judged as a circle room's is (not at all), and only the
      // ring's straight edges share a run.
      const runs =
        a.edges || b.edges ? sharedRuns(ctx, a, b).filter((run) => !onArcEdge(run, a, b, tol)) : sharedRuns(ctx, a, b);
      const stretches = runs.flatMap((run) => openStretches(ctx, run, near!));
      if (stretches.length === 0) continue;
      const worst = stretches.reduce((w, s) => (s.hi - s.lo > w.hi - w.lo ? s : w));
      const gapLen = worst.hi - worst.lo;
      if (gapLen <= max + EPS) continue;
      // The warning's words, its names and its quoted wall; naming a room the first time reads
      // every room of the storey that could answer to the same words, and sorts them.
      let naming = 0;
      for (const k of [i, j]) {
        if (named.has(k)) continue;
        named.add(k);
        naming += rooms.length + sortReads(rooms.length);
      }
      chargeBoundaryReads(BOUNDARY_FINDING_READS + naming);
      const { run } = worst;
      const u = { x: (run.q.x - run.p.x) / run.len, y: (run.q.y - run.p.y) / run.len };
      // A stretch's two ends, west/north end first, so the quoted wall reads the way
      // a person writes one whatever direction the room's ring runs.
      const endsOf = (along: readonly number[]): Point[] =>
        along
          .map((s) => ({ x: run.p.x + u.x * s, y: run.p.y + u.y * s }))
          .sort((m, k) => Math.round(m.x) - Math.round(k.x) || m.y - k.y);
      const [g0, g1] = endsOf([worst.lo, worst.hi]) as [Point, Point];
      const [w0, w1] = endsOf(worst.wall) as [Point, Point];
      const na = ctx.nameOf(a);
      const nb = ctx.nameOf(b);
      const reason = (it: string): string =>
        worst.connector
          ? `A door or opening on the run joins them, but through ${it} they are one space, so privacy and enclosure are read as if it were walled.`
          : `Through ${it} they are one space that anyone walks through, but no door or opening joins them in the plan, so routes, privacy and enclosure are read as if it were walled.`;
      const message = worst.bare
        ? `${capFirst(na)} and ${nb} have no wall between them: they meet along ${mm(gapLen)} mm ${runWords(g0, g1)} with no wall, door or opening anywhere on it, wider than ${an(mm(max))} mm doorway. ${reason("that boundary")}`
        : `The boundary between ${na} and ${nb} is open for ${mm(gapLen)} mm (${runWords(g0, g1).replace(/^on the line /, "")}), wider than ${an(mm(max))} mm doorway: they meet along ${mm(run.len)} mm ${runWords(run.p, run.q)}, and that stretch has no wall, door or opening. ${reason("that stretch")}`;
      const thick = run.sep > EPS ? run.sep : Number.isFinite(thinnest) ? thinnest : DEFAULT_PARTITION_MM;
      const stmt = `wall partition thickness ${mm(thick)} { (${mm(w0.x)},${mm(w0.y)}) (${mm(w1.x)},${mm(w1.y)}) }`;
      // One wall closes one stretch: with a second as wide, the warning would stand.
      const second = stretches.some(
        (t) =>
          t !== worst &&
          t.hi - t.lo > max + EPS &&
          !(t.run === run && t.lo >= worst.wall[0] - EPS && t.hi <= worst.wall[1] + EPS),
      );
      const firstWall = strands(w0, w1, thick);
      const closing = firstWall || second ? undefined : extensionOf(worst, wallsById());
      const ext = closing?.ext;
      const why = second
        ? "the boundary is open in more than one place, and a wall in one would leave the others: draw one in each"
        : closing && inTheWay(ctx, worst, ext ? ext.wall.thickness : thick, ext);
      out.push(
        cite(ctx.rules, "maxBoundaryGapMm", {
          severity: "warning",
          code: "W_BOUNDARY_NO_WALL",
          ...ctx.at(b, undefined, a.id),
          message,
          hints: [
            firstWall
              ? FIRST_WALL_HINT
              : why !== undefined
                ? `Draw the missing partition between the two rooms. None is quoted, because ${why}.`
                : closingHint(worst, closing!, stmt),
            `If they are one space by design, draw that wall with a cased \`opening\` across the gap, so the plan says how they join.`,
            `Accept it if the boundary is closed by something the plan does not draw (a fixed screen, a balustrade, a level change).`,
            `The rooms are "${a.id}" and "${b.id}".`,
          ],
        }),
      );
    }
  }
}

// ─── walled faces (W_FLOOR_UNASSIGNED, W_ROOM_OUTSIDE_SHELL) ──────────────────────────

/** Which of the coverage report's caps each refusal is, so its words name the one that tripped. */
const CAP_OF: Readonly<Record<WallFacesRefused["refused"], EnclosureBudgetCap>> = {
  "too-many-segments": "regions",
  "too-many-wall-contacts": "regions",
  "too-many-faces": "regions",
  "too-many-face-curves": "regions",
  "too-many-loops-per-cell": "nested-regions",
  "too-many-face-rooms": "room-region-pairs",
  "too-many-room-curves": "room-region-pairs",
  "too-many-candidate-tests": "point-tests",
};

/** The faces of a storey, computed once per resolved plan and shared by both rules. What the plan's total leaves
 *  unread follows from the ruleset and not from the plan alone, so a reading without the roofs it stopped is kept
 *  for its own context only. */
const FACES = new WeakMap<ResolvedPlan | LintContext, WallFaces | WallFacesRefused | null>();
const readFaces = (ctx: LintContext): WallFaces | WallFacesRefused | null => {
  const { ir } = ctx;
  // The base reading may fit even when the wing pass in nonRoomCover does not.
  const roofs = ctx.building.roofs?.();
  const key = typeof roofs === "string" || roofs?.floor().stop ? ctx : ir;
  // The budget is charged against everything the two rules will measure: the cover each face is
  // measured against (rooms, surfaces, voids, runs) and the rooms measured against the faces.
  if (!FACES.has(key)) FACES.set(key, wallFaces(ir.walls, [...ctx.rooms, ...nonRoomCover(ctx)], ctx.rooms));
  return FACES.get(key) ?? null;
};
/** The point tests the storey's faces have cost so far, or null with no faces.
 *
 *  @internal Exported for the work-count test of a rule that measures them. */
export function faceWork(ctx: LintContext): Readonly<FaceWork> | null {
  const wf = readFaces(ctx);
  return wf && !("refused" in wf) ? wf.work : null;
}

/**
 * The storey's faces, or `null` when there are none to read or a count was over its bound
 * ({@link WallFacesRefused}: past `MAX_FACE_WALL_SEGMENTS` or `MAX_ENCLOSURE_FACES`), in which
 * case both face rules are silent on the storey.
 */
const facesOf = (ctx: LintContext, requireFloor = false): WallFaces | null => {
  const wf = readFaces(ctx);
  if (wf === null) {
    if (requireFloor) ctx.skip("unmeasured-floor");
    return null;
  }
  if ("refused" in wf) {
    // Over a counted budget: the rule asking judges nothing on this storey, and says so in the
    // coverage report (filed under its own family by the fold).
    ctx.skip("enclosure-budget", undefined, CAP_OF[wf.refused]);
    return null;
  }
  return wf;
};

/** The faces of a storey some opening opens into, read once: `wf` belongs to one storey, and so to its openings. */
const OPEN_FACES = new WeakMap<WallFaces, ReadonlySet<number>>();

/**
 * Does a door, cased opening or window open into face `fi` (one host thickness off either of
 * its host's faces)? A face with none of them and no room on its empty floor is sealed. Every
 * opening is probed once for all the storey's faces, not once a face, and `pay` is told of it then.
 */
function faceHasOpening(ctx: LintContext, wf: WallFaces, fi: number, pay?: (reads: number) => void): boolean {
  let open = OPEN_FACES.get(wf);
  if (!open) {
    pay?.(2 * (ctx.connectors.length + ctx.windows.length) * wf.budget.loopsPerCell);
    const found = new Set<number>();
    for (const c of [...ctx.connectors, ...ctx.windows]) {
      if (!c.host) continue;
      const probes = wallFaceProbes(c.host, c.at, Math.max(c.host.thickness, 1));
      found.add(wf.faceAt(probes.plus)).add(wf.faceAt(probes.minus));
    }
    open = found;
    OPEN_FACES.set(wf, open);
  }
  return open.has(fi);
}

/** Reads one point's test against a wall segment, or against a rectangle room, is paid as (a polygon room: one per vertex too). */
const NEAR_TEST_READS = 8;

/** What stands round a point of one storey: the wall segments and the rooms, each in the storey's order. */
export interface Around {
  /** The segments whose body, or 1 mm past it, holds `m`. */
  walls(m: Point): WallSegment[];
  /** The rooms whose floor holds `p`. */
  rooms(p: Point): RRoom[];
}

/** {@link Around}, each index built when it is first asked. `pay` is told every read before it is made.
 *
 *  @internal Exported for the test that holds it against a scan of the storey. */
export function around(ctx: LintContext, pay: (reads: number) => void): Around {
  const at = (p: Point): GridBox => ({ minX: p.x, minY: p.y, maxX: p.x, maxY: p.y });
  let segsAt: ((q: GridBox) => number[]) | undefined;
  let roomsAt: ((q: GridBox) => number[]) | undefined;
  return {
    walls(m) {
      // A box is only a filter, so it stands clear of the test's own 1 mm.
      segsAt ??= costedOverlapIndex(
        ctx.wallSegs.map((s) => segmentBox(s, s.thickness / 2 + 2)),
        pay,
        COLUMNS_TOO,
      );
      const near = segsAt(at(m));
      pay(near.length * NEAR_TEST_READS);
      return near.map((i) => ctx.wallSegs[i]!).filter((s) => distPointToWallSegment(m, s) <= s.thickness / 2 + 1);
    },
    rooms(p) {
      roomsAt ??= costedOverlapIndex(
        ctx.rooms.map((r) => grown(pointsBox(roomRing(ctx.roomRects.get(r.id)!)), 1)),
        pay,
        COLUMNS_TOO,
      );
      const near = roomsAt(at(p)).map((i) => ctx.rooms[i]!);
      pay(near.reduce((n, r) => n + NEAR_TEST_READS + (r.poly?.length ?? 0), 0));
      return near.filter((r) => pointInRoomBox(p, ctx.roomRects.get(r.id)!));
    },
  };
}

/** The box round some points. */
function pointsBox(pts: readonly Point[]): GridBox {
  const box = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
  for (const p of pts) {
    box.minX = Math.min(box.minX, p.x);
    box.minY = Math.min(box.minY, p.y);
    box.maxX = Math.max(box.maxX, p.x);
    box.maxY = Math.max(box.maxY, p.y);
  }
  return box;
}

const grown = (b: GridBox, by: number): GridBox => ({
  minX: b.minX - by,
  minY: b.minY - by,
  maxX: b.maxX + by,
  maxY: b.maxY + by,
});

/** The box of a segment's centreline (an arc's by its own extremes), grown by `by`. */
const segmentBox = (s: WallSegment, by: number): GridBox =>
  grown(pointsBox(s.arc ? arcExtremes(s.arc) : [s.a, s.b]), by);

/** The walls along some points of a boundary (a wall face within 1 mm of one), in wall order. */
function wallsAlong(ctx: LintContext, near: Around, mids: readonly Point[]): RWall[] {
  const ids = new Set<string>();
  for (const m of mids) for (const s of near.walls(m)) ids.add(s.wallId);
  return ctx.ir.walls.filter((w) => ids.has(w.id));
}

/**
 * The rooms just beyond a face's walls: from the middle of each edge of its boundary, the
 * room whose floor holds the point one wall thickness (and {@link RUN_PROBE_MM}) outward.
 */
function roomsBeyond(ctx: LintContext, wf: WallFaces, fi: number, near: Around): RRoom[] {
  const found = new Set<string>();
  for (const e of wf.faces[fi]!.loop) {
    const m = edgeMid(e);
    const t = edgeTangentAt(e, m);
    const n = { x: -t.y, y: t.x };
    const inward = wf.faceAt({ x: m.x + n.x, y: m.y + n.y }) === fi ? 1 : -1;
    let thick = 0;
    for (const s of near.walls(m)) thick = Math.max(thick, s.thickness);
    const d = -inward * (thick + RUN_PROBE_MM);
    const probe = { x: m.x + n.x * d, y: m.y + n.y * d };
    for (const r of near.rooms(probe)) found.add(r.id);
  }
  return ctx.rooms.filter((r) => found.has(r.id));
}

/** Everything that assigns floor though it is no room: outdoor surfaces, voids, vertical runs, and the floor
 *  past the line of a roof carried up from a storey below, also beside a wing too low to stand under. */
function nonRoomCover(ctx: LintContext): FaceRoom[] {
  const out: FaceRoom[] = [];
  for (const e of ctx.ir.elements) {
    if (e.kind === "outdoor")
      out.push({
        id: e.id,
        at: e.at,
        size: e.size,
        ...(e.poly ? { poly: e.poly } : {}),
      });
    // A `polygon` void carries its ring, as a polygon `outdoor` does: the box is only its index.
    else if (e.kind === "void") out.push({ id: e.id, at: e.at, size: e.size, ...(e.poly ? { poly: e.poly } : {}) });
  }
  for (const v of ctx.verticals) {
    for (const r of piecesOf(v)) {
      const lift = v.kind === "elevator" ? { lift: true as const } : {};
      out.push({ id: v.id, at: { x: r.x, y: r.y }, size: { w: r.w, h: r.h }, ...lift });
    }
  }
  // Floor past the line where the roof of a storey below meets this one: no headroom, so no room's to claim.
  const roofs = ctx.building.roofs?.();
  if (roofs && typeof roofs !== "string") {
    const { past, low } = roofs.floor();
    // Another roof over all of it: a room's to claim, like any floor.
    for (const [[x0, y0, x1, y1], except] of [...past, ...low])
      if (except !== "covered") out.push({ id: "", at: { x: x0, y: y0 }, size: { w: x1 - x0, h: y1 - y0 }, except });
  }
  return out;
}

/**
 * What {@link floorUnassigned} reports a face for: `"share"` when too little of it is covered, else the pieces of
 * its empty floor a person could stand in; `"unread"` when the pieces did not chain, and `null` for nothing.
 * `cover` is what `c` was measured against, its first `rooms` elements the rooms.
 *
 * A face with no room in it and a lift beside its empty floor is that lift's shaft, and the gap round a car is no floor
 * (RM9.568): it is reported, by its share, only where the gap has room to stand in, so a lift alone in a forgotten
 * room still is. The one reading of the
 * three thresholds: a fix that takes floor out of a room asks it too ({@link cutsLeavingUnassigned}).
 */
function emptyFloor(
  ctx: LintContext,
  wf: WallFaces,
  fi: number,
  c: FaceCover,
  cover: readonly FaceRoom[],
  rooms: number,
  pieces: readonly FacePiece[],
  admit: (units: number) => boolean,
  pay?: (reads: number) => void,
): "share" | "unread" | UnassignedPiece[] | null {
  const { rules } = ctx;
  if (c.unassigned / 1_000_000 < rules.minUnassignedM2 - EPS) return null;
  const noRoom = !c.bordering.some((k) => k < rooms);
  if (noRoom && !faceHasOpening(ctx, wf, fi, pay)) return null;
  const share = 1 - c.unassigned / c.area < rules.minFaceCoverRatio - EPS;
  const shaft = share && noRoom && c.bordering.some((k) => cover[k]!.lift);
  if (share && !shaft) return "share";
  const all = unassignedPieces(pieces, admit);
  if (all === "unread") return "unread";
  if (all === "unafforded") return null;
  const standable: UnassignedPiece[] = [];
  for (const p of all) {
    if (p.area / 1_000_000 < rules.minUnassignedM2 - EPS) continue;
    if (holdsCircle(p, rules.minStandableMm, admit) === true) standable.push(p);
  }
  if (standable.length === 0) return null;
  return shaft ? "share" : standable;
}

/** What to do with empty floor that is a shaft's: draw what runs in it or, where a lift stands beside it already,
 *  draw that lift as wide as its shaft. */
function shaftHint(c: FaceCover, cover: readonly FaceRoom[]): string {
  const lift = c.bordering.map((k) => cover[k]!).find((r) => r.lift);
  const shaft = lift
    ? `if it is the shaft of the lift \`${lift.id}\`, make the lift fill it (its \`at\` and \`size\`), on every storey that draws the lift`
    : "if it is a shaft, draw its stair or lift";
  return `If it is open ground (a courtyard, a light well), draw it as an \`outdoor\` surface; ${shaft}.`;
}

/**
 * The rooms of `cuts` (each with the ring its fix would leave) whose fix would raise `W_FLOOR_UNASSIGNED`: those
 * on a walled face that {@link floorUnassigned} does not report now and would with every cut of `cuts` made. The
 * cuts are read together, because fixes are applied together: each may be harmless and the sum not. Empty floor only
 * grows with a cut, so where all of them are harmless any of them is.
 *
 * A face is measured at most twice, with the cuts and as it is, however many rooms are cut on it; when its cuts are
 * to be refused, each of those rooms once more, alone, for the floor it has on the face. Every measurement
 * is counted before it runs, in reads ({@link RING_READS_PER_STEP} to a step), out of the `left` steps given: a face
 * that does not fit is not measured, spends nothing more, and its cuts are refused. `used` is the steps spent.
 */
export function cutsLeavingUnassigned(
  ctx: LintContext,
  cuts: ReadonlyMap<RRoom, readonly Point[]>,
  left: number,
): { refused: ReadonlySet<RRoom>; used: number } {
  const refused = new Set<RRoom>();
  const wf = cuts.size > 0 ? readFaces(ctx) : null;
  if (!wf || "refused" in wf) return { refused, used: 0 };
  let used = 0;
  let short = false;
  const admit = (reads: number): boolean => {
    const steps = Math.ceil(reads / RING_READS_PER_STEP);
    if (steps > left - used) {
      short = true;
      return false;
    }
    used += steps;
    return true;
  };
  const openings = ctx.connectors.length + ctx.windows.length;
  const all = (): { refused: ReadonlySet<RRoom>; used: number } => ({ refused: new Set(cuts.keys()), used });
  if (!admit(ctx.ir.elements.length + ctx.rooms.length)) return all();
  const others = nonRoomCover(ctx);
  const cover: readonly FaceRoom[] = [...ctx.rooms, ...others];
  if (!admit(cover.reduce((n, r) => n + (r.poly?.length ?? 4), 0))) return all();
  const boxes = new Map(cover.map((r) => [r, roomExtent(r)]));
  for (const [fi, { box }] of wf.faces.entries()) {
    const near = (r: FaceRoom): boolean => boxesMeet(boxes.get(r)!, box, 0);
    short = false;
    // Which cover is near, and the openings of a face no room borders, each at most twice.
    const fits = admit(cuts.size + 2 * cover.length + 4 * openings * wf.budget.loopsPerCell);
    const here = [...cuts.keys()].filter(near);
    if (here.length === 0) continue;
    /** What the rule would say of the face, the cuts made or not. */
    const said = (cut: boolean): ReturnType<typeof emptyFloor> => {
      const rooms = ctx.rooms.filter(near);
      const drawn = rooms.map((r): FaceRoom => {
        const next = cut ? cuts.get(r) : undefined;
        return next ? { id: r.id, at: r.at, size: r.size, poly: [...next] } : r;
      });
      const pieces: FacePiece[] = [];
      const on = [...drawn, ...others.filter(near)];
      const c = faceCover(wf, fi, on, pieces, admit);
      return c && c !== "unafforded" ? emptyFloor(ctx, wf, fi, c, on, rooms.length, pieces, admit) : null;
    };
    if (fits) {
      const after = said(true);
      if (!short && after === null) continue;
      const before = short ? null : said(false);
      // Reported already, so the cuts add no finding.
      if (!short && before !== null && before !== "unread") continue;
    }
    // A box is only a filter: a room in the notch of an L-shaped face takes no floor from it. With no steps to
    // measure the face, that is not asked either.
    const unread = short;
    for (const r of here) {
      const shared = unread || refused.has(r) ? null : roomInFace(wf, fi, r, admit);
      if (shared === null || shared > 1) refused.add(r);
    }
  }
  return { refused, used };
}

/**
 * `W_FLOOR_UNASSIGNED`: a walled face that rooms (with outdoor surfaces, voids and vertical
 * runs) cover less than `minFaceCoverRatio` of, leaving at least `minUnassignedM2` in no room;
 * or, covered at least that much, one whose empty floor has a piece a person could stand in
 * ({@link standingRoom}). A sealed face — no door or cased opening into it and no room on its empty floor — is not
 * reported. One warning per face, in the outline's canonical order, on the first room that
 * borders the empty floor (else the first wall round it).
 */
export const floorUnassigned: LintRule = {
  name: "floor-unassigned",
  family: "enclosure",
  layer: "validity",
  category: "suspicious",
  stage: "openings",
  codes: ["W_FLOOR_UNASSIGNED"],
  check(ctx: LintContext): Diagnostic[] {
    if (ctx.rooms.length === 0) return [];
    const wf = facesOf(ctx);
    if (!wf || wf.faces.length === 0) return [];
    // What the roofs below leave without headroom is not known, so no floor is called unassigned.
    const roofs = ctx.building.roofs?.();
    if (typeof roofs === "string") {
      ctx.skip(roofs === "budget" ? "roof-line-budget" : roofs);
      return [];
    }
    const stop = roofs?.floor().stop;
    if (stop) ctx.skip(stop === "budget" ? "roof-line-budget" : stop);
    // Reported in SOURCE order of the element each warning sits on (a bordering room, else a
    // wall round the face), never the outline's order, which follows coordinates and so moves
    // under a turn or a mirror of the plan. Ties keep the measured areas' order.
    const found: Array<{ key: [number, number, number]; d: Diagnostic }> = [];
    const extra = nonRoomCover(ctx);
    const cover = [...ctx.rooms, ...extra];
    // Lint runs after the resolution, where the step meter is off, so the standing-room test
    // spends the evaluator's budget itself, counted before each step of work (as `outdoor.ts`
    // does); a face it cannot afford is judged by its cover share alone, and the skip says so. Finding
    // what stands near a face draws on the same steps (`search`, below): past them the faces left are
    // not judged at all. A plan of several storeys holds both to its own total too.
    const allowance = storeyAllowance(ctx.building.planSteps);
    let unread = false;
    const judge = (fi: number, near: Around, pay: (reads: number) => void): void => {
      const pieces: FacePiece[] = [];
      const c = faceCover(wf, fi, cover, pieces);
      if (!c) return;
      const empty = emptyFloor(ctx, wf, fi, c, cover, ctx.rooms.length, pieces, allowance.take, pay);
      if (empty === null) return;
      if (empty !== "share") {
        if (empty === "unread") unread = true;
        else found.push(standingRoom(ctx, wf, fi, c, cover, empty, near));
        return;
      }
      const covered = 1 - c.unassigned / c.area;
      const bordering = c.bordering.filter((k) => k < ctx.rooms.length).map((k) => ctx.rooms[k]!);
      const walls = wallsAlong(ctx, near, wf.faces[fi]!.loop.map(edgeMid));
      const beyond = bordering.length === 0 ? roomsBeyond(ctx, wf, fi, near) : [];
      const names = (rs: readonly RRoom[]): string => listOf(rs.map((r) => ctx.nameOf(r)));
      const where =
        bordering.length > 0
          ? ` next to ${names(bordering)}`
          : beyond.length > 0
            ? `, behind the walls of ${names(beyond)},`
            : "";
      const pct = Math.floor(covered * 1000) / 10;
      const site = bordering[0] ?? walls[0];
      const authored = walls.filter((w) => w._idAuthored === true).map((w) => `"${w.id}"`);
      const idHint = [
        bordering.length > 0 ? `The rooms are ${bordering.map((r) => `"${r.id}"`).join(", ")}` : "",
        authored.length > 0 ? `the walls round it are ${authored.join(", ")}` : "",
      ]
        .filter(Boolean)
        .join("; ");
      const siteKey =
        bordering.length > 0
          ? ctx.rooms.indexOf(bordering[0]!)
          : ctx.rooms.length + (walls[0] ? ctx.ir.walls.indexOf(walls[0]) : ctx.ir.walls.length);
      found.push({
        key: [siteKey, -Math.round(c.unassigned), -Math.round(c.area)],
        // RM1.6b: no `rule`. The warning needs BOTH the cover ratio under `minFaceCoverRatio` and
        // the unassigned floor at least `minUnassignedM2`, and raising either one silences it, so
        // two ruleset numbers hold every warning at once and neither alone decided it.
        d: {
          severity: "warning",
          code: "W_FLOOR_UNASSIGNED",
          ...(site ? onFloor(ctx, site, wf.faces[fi]!) : {}),
          message: `${roundArea(c.unassigned)} m² of walled floor${where} is in no room: the walls there enclose ${roundArea(c.area)} m² and rooms cover ${fmt2(pct)} % of it, under ${fmt2(ctx.rules.minFaceCoverRatio * 100)} %. Floor inside the walls that no room claims has no use, no area and no route the plan can check.`,
          hints: [
            bordering.length > 0
              ? `Extend ${listOf(bordering.map((r) => `"${ctx.labelOf(r)}"`))} over it, draw a room on it, or move the walls in to the rooms' edges.`
              : "Draw a room on it, or move the walls so they enclose only rooms.",
            shaftHint(c, cover),
            "Accept it if the floor is a sealed void: then draw it as a `void`, so the plan says so.",
            ...(idHint ? [`${idHint}.`] : []),
          ],
        },
      });
    };
    // Holding every face against the storey's cover, and finding what stands round a face that is reported, are
    // paid off the same allowance, past a free part an ordinary storey stays within: past it the faces left are
    // not judged. What each measurement reads is counted before any of them (`FACE_BUDGET_CAPS`).
    const search = pairAllowance(ctx.building.planSteps, FREE_PAIR_STEPS, allowance);
    payReads(search, (pay) => {
      const near = around(ctx, pay);
      for (let fi = 0; fi < wf.faces.length; fi++) {
        pay(cover.length);
        judge(fi, near, pay);
      }
    });
    if (allowance.refused.has("budget")) ctx.skip("enclosure-budget", undefined, "point-tests");
    if (allowance.refused.has("plan-budget")) ctx.skip("plan-budget");
    if (unread) ctx.skip("enclosure-pieces");
    found.sort((p, q) => p.key[0] - q.key[0] || p.key[1] - q.key[1] || p.key[2] - q.key[2]);
    return found.map((x) => x.d);
  },
};

/** Where a finding about a piece of floor is raised: an element beside it, with the floor's own shape
 *  recorded, so a comparison of two plans knows the floor again when another room comes to stand first. */
function onFloor(ctx: LintContext, site: RRoom | RWall, floor: WallFace): ReturnType<LintContext["at"]> {
  const at = ctx.at(site);
  return at.span ? { ...at, span: ownedSpan(at.span, { id: site.id, floor }) } : at;
}

/**
 * `W_FLOOR_UNASSIGNED` for a face the rooms cover at least `minFaceCoverRatio` of: reported
 * when one connected piece of its empty floor holds a circle `minStandableMm` across and at
 * least `minUnassignedM2` of floor (`src/analyze/unassigned-pieces.ts`, exact on lines and
 * arcs). A share is no width: a bay beyond a room's straight edge is a small share of a big
 * face and still a place to stand, while a strip a room drawn short of its wall leaves is
 * neither. The largest such piece is the one described (by its area as printed, then by the
 * rooms beside it in source order, so neither the order the pieces were walked in nor a turn or a
 * mirror of the plan chooses). `standable` is what {@link emptyFloor} found, one piece at least.
 */
function standingRoom(
  ctx: LintContext,
  wf: WallFaces,
  fi: number,
  c: FaceCover,
  cover: readonly FaceRoom[],
  standable: readonly UnassignedPiece[],
  near: Around,
): { key: [number, number, number]; d: Diagnostic } {
  const printed = (p: UnassignedPiece): number => roundArea(p.area);
  // Owners are ascending source indices: the list that comes first in source order wins a tie.
  const earlier = (a: readonly number[], b: readonly number[]): boolean => {
    for (let i = 0; i < Math.min(a.length, b.length); i++) if (a[i] !== b[i]) return a[i]! < b[i]!;
    return a.length > b.length;
  };
  const piece = standable.reduce((best, p) =>
    printed(p) > printed(best) || (printed(p) === printed(best) && earlier(p.owners, best.owners)) ? p : best,
  );
  const rooms = piece.owners.filter((k) => k < ctx.rooms.length).map((k) => ctx.rooms[k]!);
  const walls = wallsAlong(ctx, near, piece.wallMids);
  const beyond = rooms.length === 0 ? roomsBeyond(ctx, wf, fi, near) : [];
  const names = (rs: readonly RRoom[]): string => listOf(rs.map((r) => ctx.nameOf(r)));
  const along = piece.curvedWall ? "along a curved wall" : "";
  const where =
    rooms.length > 0
      ? ` next to ${names(rooms)}${along ? `, ${along},` : ""}`
      : beyond.length > 0
        ? `, behind the walls of ${names(beyond)},`
        : along
          ? `, ${along},`
          : "";
  const covered = 1 - c.unassigned / c.area;
  const pct = Math.floor(covered * 1000) / 10;
  const site = rooms[0] ?? walls[0];
  const authored = walls.filter((w) => w._idAuthored === true).map((w) => `"${w.id}"`);
  const idHint = [
    rooms.length > 0 ? `The rooms are ${rooms.map((r) => `"${r.id}"`).join(", ")}` : "",
    authored.length > 0 ? `the walls round it are ${authored.join(", ")}` : "",
  ]
    .filter(Boolean)
    .join("; ");
  const siteKey =
    rooms.length > 0
      ? ctx.rooms.indexOf(rooms[0]!)
      : ctx.rooms.length + (walls[0] ? ctx.ir.walls.indexOf(walls[0]) : ctx.ir.walls.length);
  const more = standable.length > 1 ? `, the largest of ${standable.length} such pieces` : "";
  return {
    key: [siteKey, -Math.round(piece.area), -Math.round(c.area)],
    // No `rule`, as on the share's report: the warning needs the piece to hold BOTH the circle
    // (`minStandableMm`) and the floor (`minUnassignedM2`), and either one alone silences it.
    d: {
      severity: "warning",
      code: "W_FLOOR_UNASSIGNED",
      ...(site ? onFloor(ctx, site, wf.faces[fi]!) : {}),
      message: `${roundArea(piece.area)} m² of walled floor${where} is in no room, in one piece a person could stand in (it holds a circle ${fmt2(ctx.rules.minStandableMm)} mm across)${more}: the walls there enclose ${roundArea(c.area)} m² and rooms cover ${fmt2(pct)} % of it. Floor inside the walls that no room claims has no use, no area and no route the plan can check.`,
      hints: [
        rooms.length > 0
          ? `Extend ${listOf(rooms.map((r) => `"${ctx.labelOf(r)}"`))} over it, draw a room on it, or move the walls in to the rooms' edges.`
          : "Draw a room on it, or move the walls so they enclose only rooms.",
        shaftHint(c, cover),
        "Accept it if the floor is a sealed void: then draw it as a `void`, so the plan says so.",
        ...(idHint ? [`${idHint}.`] : []),
      ],
    },
  };
}

/**
 * `W_ROOM_OUTSIDE_SHELL`: a room with at least `minOutsideShellM2` of its floor outside the
 * building — off every walled face and every wall body. Silent on a storey whose walls close
 * no face (no shell: refuse, never guess). One warning per room, in source order.
 */
export const roomOutsideShell: LintRule = {
  name: "room-outside-shell",
  family: "enclosure",
  layer: "validity",
  category: "suspicious",
  stage: "walls",
  codes: ["W_ROOM_OUTSIDE_SHELL"],
  check(ctx: LintContext): Diagnostic[] {
    if (ctx.rooms.length === 0) return [];
    const wf = facesOf(ctx);
    if (!wf || wf.faces.length === 0) return [];
    const out: Diagnostic[] = [];
    for (const r of ctx.rooms) {
      const o = roomOutside(wf, r);
      if (!o || o.area / 1_000_000 < ctx.rules.minOutsideShellM2 - EPS) continue;
      // A shell to judge against: most of the room's floor (an exact area, not a sample) lies
      // inside walled faces. A room standing mostly outside every face (beside a column ring or
      // a closed WC box, or behind a shell left open at its door) has no closed shell of its
      // own, and the rule says nothing rather than invent one (ADR 0005).
      if (o.inFaces < MIN_INSIDE_SHARE * o.gross) continue;
      const m2 = roundArea(o.area);
      const depth = o.depth >= 0.5 ? `, up to ${mm(o.depth)} mm past their outer face` : "";
      out.push(
        cite(ctx.rules, "minOutsideShellM2", {
          severity: "warning",
          code: "W_ROOM_OUTSIDE_SHELL",
          ...ctx.at(r),
          message: `${capFirst(ctx.nameOf(r, "room"))} has ${m2} m² of its floor outside the building's walls${depth}. A room drawn past the outside wall has floor no wall encloses, usually a room resized or moved while its walls stayed put.`,
          hints: [
            `Bring "${ctx.labelOf(r)}" back inside the walls (resize or move it so its edge meets the outside wall), or move the outside wall out to the room's edge.`,
            "If that part is meant to be outside (a terrace, a balcony, a porch), it is not a room: draw it as an `outdoor` surface instead and keep the room inside the walls.",
            `The room is "${r.id}".`,
          ],
        }),
      );
    }
    return out;
  },
};

/** An annex closed by a porch screen can have real floor beyond the exterior-only
 * rings. A room corroborates that floor when the walls enclose it in full. */
function supportedFloors(ctx: LintContext): EdgeLoop[] | null {
  const out = ctx.ir.elements.flatMap((e) => (e.kind === "outdoor" ? [roomEdges(e)] : []));
  if (!ctx.rooms.length) return out;
  const faces = facesOf(ctx, true);
  if (!faces) return null;
  for (const room of ctx.rooms) {
    const floor = roomOutside(faces, room);
    if (!floor) {
      ctx.skip("unmeasured-floor", room);
      return null;
    }
    if (floor.inFaces > 0 && floor.area <= EPS) out.push(roomEdges(room));
  }
  return out;
}

function distanceToLoop(p: Point, loop: EdgeLoop): number {
  let nearest = Infinity;
  for (const e of loop)
    nearest = Math.min(nearest, e.t === "line" ? distPointToSegment(p, e.a, e.b) : distPointToArc(p, e.arc));
  return nearest;
}

/** Containment is constant between crossings. An endpoint or an interval midpoint
 * witnesses the reported distance, which need not be the mathematical maximum. */
function witnessedDepth(seg: WallSegment, cuts: number[], distance: (p: Point) => number): number {
  let depth = Math.max(distance(seg.a), distance(seg.b));
  const length = segmentLength(seg);
  for (let i = 1; i < cuts.length; i++) {
    const left = cuts[i - 1]!;
    const right = cuts[i]!;
    if (right > left) depth = Math.max(depth, distance(segmentPointAlong(seg, (length * (left + right)) / 2)));
  }
  return depth;
}

/** Check declared indoor walls. Other category names are author-defined: a garden wall
 * can host a real gate. Fences and site boundaries never enter ir.walls. */
export const wallOutsideShell: LintRule = {
  name: "wall-outside-shell",
  family: "enclosure",
  layer: "validity",
  category: "suspicious",
  stage: "walls",
  codes: ["W_WALL_OUTSIDE_SHELL"],
  check(ctx) {
    const walls = ctx.ir.walls.filter((w) => w.category === "partition" || w.category === "interior");
    if (!walls.length) return [];
    const loops = buildingOutlines(ctx.ir.walls);
    if (loops === "too-much-work") {
      ctx.skip("enclosure-budget");
      return [];
    }
    const drawn = drawnEnds(ctx.ir.walls);
    let budget = MAX_GROSS_AREA_TESTS;
    const overBudget = () => {
      ctx.skip("enclosure-budget", undefined, "point-tests");
      return [];
    };
    // A closed loop can have open arms. No face bounds the floor those arms could serve.
    for (const wall of ctx.ir.walls) {
      if (wall.category !== "exterior" || wall.thickness <= 0) continue;
      for (const end of endsOfWall(wall)) {
        budget -= END_STATIONS * ctx.wallSegs.length;
        if (budget < 0) return overBudget();
        if (isFreeWallEnd(ctx.wallSegs, wall, end, drawn)) {
          ctx.skip("open-exterior-run");
          return [];
        }
      }
    }
    if (!loops.length) return [];
    const edges = loops.flatMap(curvesOfLoop);
    const gap = (p: Point) => (loopsContain(loops, p) ? 0 : minOf(loops.map((l) => distanceToLoop(p, l))));
    // A storey whose partitions all stand inside the shell never needs the floor reading.
    let floors: EdgeLoop[] = [];
    let floorEdges: ReturnType<typeof curvesOfLoop> | undefined;
    const outside = (p: Point) =>
      floors.some((l) => loopWinding(l, p) !== 0 || distanceToLoop(p, l) <= SNAP_MM) ? 0 : gap(p);
    const out: Diagnostic[] = [];
    for (const wall of walls) {
      let depth = 0;
      // Within half its own thickness of the shell, a partition can still make a join.
      const clear = wall.thickness / 2 + SNAP_MM;
      for (const seg of segmentsOfWall(wall)) {
        if (!segmentLength(seg)) continue;
        budget -= edges.length;
        if (budget < 0) return overBudget();
        const run = seg.arc
          ? arcCurve(seg.arc)
          : { t: "line" as const, a: seg.a, b: seg.b, box: lineBox(seg.a, seg.b) };
        const shellCuts = shellCrossings(run, edges);
        budget -= 2 * (shellCuts.length + 1) * edges.length;
        if (budget < 0) return overBudget();
        let beyond = witnessedDepth(seg, shellCuts, gap);
        if (beyond <= clear) continue;
        if (!floorEdges) {
          const supported = supportedFloors(ctx);
          if (!supported) return [];
          floors = supported;
          floorEdges = floors.flatMap(curvesOfLoop);
        }
        if (floorEdges.length) {
          budget -= floorEdges.length;
          if (budget < 0) return overBudget();
          const cuts = shellCuts.concat(shellCrossings(run, floorEdges)).sort((a, b) => a - b);
          budget -= 2 * (cuts.length + 1) * (edges.length + floorEdges.length);
          if (budget < 0) return overBudget();
          beyond = witnessedDepth(seg, cuts, outside);
        }
        depth = Math.max(depth, beyond);
      }
      if (depth <= clear) continue;
      budget -= 2 * wall.openings.length * (edges.length + (floorEdges?.length ?? 0));
      if (budget < 0) return overBudget();
      const hints = ["Move the wall inside the shell, or change the shell to enclose it."];
      for (const op of wall.openings) {
        if (op.ownerId && op.kind && outside(op.at) > clear)
          hints.push(`The ${op.kind} "${op.ownerId}" on this wall is also outside the shell.`);
      }
      out.push({
        severity: "warning",
        code: "W_WALL_OUTSIDE_SHELL",
        ...ctx.at(wall),
        message: `The ${wallKindWords(wall.category)} extends outside the building. A point on its centreline is ${fmt2(depth)} mm beyond the shell's outer face.`,
        hints,
      });
    }
    return out;
  },
};

// ─── W_WALL_END_SHORT ──────────────────────────────────────────────────────────────────

/** ` on level 1` on a plan of several storeys, else nothing. */
const levelWords = (ctx: LintContext): string =>
  (ctx.building.storeyCount ?? 1) > 1 && ctx.ir.level !== undefined ? ` on level ${ctx.ir.level}` : "";

/** A wall named by its kind in a message ("an exterior wall", "a partition"). */
function wallKindWords(category: string): string {
  return category === "exterior" ? "exterior wall" : category === "partition" ? "partition" : `${category} wall`;
}

/** {@link wallKindWords} with its article. */
function aKind(category: string): string {
  return an(wallKindWords(category));
}

/** Where a wall segment stands, for a message that must not quote its id: the line it runs on. */
function wallLineWords(s: WallSegment): string {
  if (s.a.x === s.b.x && s.a.y !== s.b.y) return `on the line x ${mm(s.a.x)}`;
  if (s.a.y === s.b.y && s.a.x !== s.b.x) return `on the line y ${mm(s.a.y)}`;
  return `from (${mm(s.a.x)}, ${mm(s.a.y)}) to (${mm(s.b.x)}, ${mm(s.b.y)})`;
}

/** Step (mm) along a wall end's own line when looking for the wall it points at. */
const END_SCAN_STEP_MM = 1;

/**
 * The longest slit (mm) the rule looks for, whatever `wallGapMm` says: the scan is one step per
 * millimetre per free end, so the work is bounded by a count (at most this many steps per end;
 * `AGENTS.md`: budgets are counts), never by a ruleset figure. Far above any real slit.
 */
export const MAX_WALL_GAP_SCAN_MM = 500;

/** A free end {@link wallEndShort} measures a slit from, and what it stops short of. */
interface ShortEnd {
  wall: RWall;
  which: 0 | 1;
  /** The wall's own segment at that end. */
  mine: WallSegment;
  gap: number;
  target: WallSegment;
  other: RWall;
}

/** What {@link shortEnds} read: the ends found, and which count stopped it before the last wall, if one did. */
interface ShortEnds {
  ends: readonly ShortEnd[];
  stop?: StepStop;
  /** Every end it settled, a slit or not ({@link wallEndKey}): all of them unless it stopped. */
  read: ReadonlySet<string>;
}

const wallEndKey = (w: RWall, which: 0 | 1): string => `${w.id}|${which}`;

/** {@link shortEnds} per context: its two readers share one scan. */
const SHORT_ENDS = new WeakMap<LintContext, ShortEnds>();

/** The steps a wall segment is indexed and looked up for before {@link shortEnds} asks the storey or the plan for
 *  any: the scan of an ordinary storey grows with its walls alone, and only walls crowded together cost more. */
const FREE_STEPS_PER_SEGMENT = 20;

/** Reads one point's test against a segment's drawn outline is paid as; a corner's outline costs one a vertex more. */
const OUTLINE_TEST_READS = 6;

/** Reads the clip of an end's line against one segment is paid as. */
const CLIP_READS = 6;

/**
 * Every free end {@link wallEndShort} measures, in wall order: one wall end stopping a slit of
 * `gap` mm short of another wall. Two walls ending toward each other on one line give one entry
 * each. {@link exteriorRingOpen} reads this too, so a slit is reported by exactly one rule.
 */
function shortEnds(ctx: LintContext): ShortEnds {
  const known = SHORT_ENDS.get(ctx);
  if (known) return known;
  const ends: ShortEnd[] = [];
  const free = FREE_PAIR_STEPS + FREE_STEPS_PER_SEGMENT * ctx.wallSegs.length;
  const read = new Set<string>();
  const stop = payReads(pairAllowance(ctx.building.planSteps, free), (pay) => {
    scanShortEnds(ctx, ends, pay, (w, which) => read.add(wallEndKey(w, which)));
  });
  const out = stop ? { ends, read, stop } : { ends, read };
  SHORT_ENDS.set(ctx, out);
  return out;
}

/** File why {@link shortEnds} stopped, for the rule asking. */
function skipShortEnds(ctx: LintContext, stop: StepStop | undefined): void {
  if (stop === "budget") ctx.skip("enclosure-budget", undefined, "point-tests");
  else if (stop) ctx.skip(stop);
}

/** Slack (mm) round the clip in {@link stepsInside}: it only narrows the steps tested, each of which is tested. */
const CLIP_SLACK_MM = 1e-3;

/**
 * The steps from `tip` along the unit direction `d` that may stand in the drawn outline of `s`, as a range: every
 * step outside it is outside the outline. A capped segment is clipped in its own frame; a corner's outline is
 * bounded by its vertices along the line, and gives nothing when they all stand to one side of it.
 */
function stepsInside(
  tip: Point,
  d: Point,
  s: WallSegment,
  outline: readonly Point[] | undefined,
): readonly [number, number] {
  let lo = -Infinity;
  let hi = Infinity;
  /** Keep the steps `g` where `at + g · per` lies in `[min, max]`, or a slack past it. */
  const clip = (at: number, per: number, min: number, max: number): void => {
    const p = min - CLIP_SLACK_MM - at;
    const q = max + CLIP_SLACK_MM - at;
    if (per === 0) {
      if (p > 0 || q < 0) hi = -Infinity;
    } else {
      lo = Math.max(lo, Math.min(p / per, q / per));
      hi = Math.min(hi, Math.max(p / per, q / per));
    }
  };
  if (outline) {
    const along = outline.map((v) => (v.x - tip.x) * d.x + (v.y - tip.y) * d.y);
    const across = outline.map((v) => (v.x - tip.x) * d.y - (v.y - tip.y) * d.x);
    clip(0, 0, minOf(across), maxOf(across));
    clip(0, 1, minOf(along), maxOf(along));
    return [lo, hi];
  }
  const h = s.thickness / 2;
  const dx = s.b.x - s.a.x;
  const dy = s.b.y - s.a.y;
  const len = Math.hypot(dx, dy);
  const u = len < EPS ? { x: 1, y: 0 } : { x: dx / len, y: dy / len };
  const rx = tip.x - s.a.x;
  const ry = tip.y - s.a.y;
  clip(rx * u.x + ry * u.y, d.x * u.x + d.y * u.y, -h, len + h);
  clip(rx * u.y - ry * u.x, d.x * u.y - d.y * u.x, -h, h);
  return [lo, hi];
}

/**
 * {@link shortEnds}' scan, each end pushed onto `out` as it is found. An index gives the segments whose drawn
 * outline can meet the line an end is carried on along, and each is tested only at the steps its outline can
 * hold ({@link stepsInside}), so an end costs the walls in front of it, not the storey. `pay` is told every
 * read before it is made, and `settled` each end once what it is is known.
 */
function scanShortEnds(
  ctx: LintContext,
  out: ShortEnd[],
  pay: (reads: number) => void,
  settled: (w: RWall, which: 0 | 1) => void,
): void {
  const configured = ctx.rules.wallGapMm;
  if (configured === null || !(configured > 0)) return;
  const limit = Math.min(configured, MAX_WALL_GAP_SCAN_MM);
  const drawn = drawnEnds(ctx.ir.walls);
  const segs = ctx.wallSegs;
  const outlines = segs.map((s) => outlineOf(s, drawn));
  // The first wall of each id, and its segments, as a scan of the storey finds them.
  const wallById = new Map<string, RWall>();
  for (const w of ctx.ir.walls) if (!wallById.has(w.id)) wallById.set(w.id, w);
  const ownSegs = new Map<string, WallSegment[]>();
  for (const s of segs) {
    const own = ownSegs.get(s.wallId);
    if (own) own.push(s);
    else ownSegs.set(s.wallId, [s]);
  }
  // A curved wall is no target. A cap's corner stands less than a thickness off its centreline.
  const ahead = costedOverlapIndex(
    segs.map((s, i) => {
      if (s.arc) return null;
      const outline = outlines[i];
      return outline ? grown(pointsBox(outline), 1) : segmentBox(s, s.thickness + 1);
    }),
    pay,
    COLUMNS_TOO,
  );
  /** The slit in front of one end of `w`, if there is one. */
  const slitAt = (w: RWall, { e, from, seg, which }: ReturnType<typeof endsOfWall>[number]): ShortEnd | undefined => {
    // A face wall's end paired with a wall of another thickness is no loose end: the other runs on from it,
    // whether the step stops flush or keeps its cap for a wall that crosses there.
    if (w.arcs?.[seg] || w._step?.[which ? "end" : "start"]) return;
    const len = Math.hypot(e.x - from.x, e.y - from.y);
    if (len < EPS) return;
    const d = { x: (e.x - from.x) / len, y: (e.y - from.y) / len };
    // Where the slit is measured from: the square cap's face, half a thickness past the last point, or the
    // middle of the face a corner gives it. A free end is drawn on its last point and still measured
    // from where its cap would stand (RM-D430), so the figure does not depend on the end being free.
    const face = wallEndsOf(w)?.[which === 0 ? "start" : "end"];
    const tip =
      face && !face.free
        ? { x: (face.plus.x + face.minus.x) / 2, y: (face.plus.y + face.minus.y) / 2 }
        : { x: e.x + (d.x * w.thickness) / 2, y: e.y + (d.y * w.thickness) / 2 };
    const near = ahead(pointsBox([tip, { x: tip.x + d.x * limit, y: tip.y + d.y * limit }])).filter(
      (i) => segs[i]!.wallId !== w.id,
    );
    if (near.length === 0) return;
    const inReach = (s: WallSegment): boolean => distPointToWallSegment(tip, s) <= limit + s.thickness + 1;
    const inside = (p: Point, i: number): boolean => {
      pay(OUTLINE_TEST_READS + (outlines[i]?.length ?? 0));
      return inDrawnOutline(p, segs[i]!, outlines[i]);
    };
    if (near.some((i) => inside(tip, i) && inReach(segs[i]!))) return;
    // The nearest step inside any of them; the first of the storey's walls where two are entered at one step.
    let hit: { gap: number; s: WallSegment } | undefined;
    for (const i of near) {
      const s = segs[i]!;
      pay(CLIP_READS + (outlines[i]?.length ?? 0));
      const [lo, hi] = stepsInside(tip, d, s, outlines[i]);
      const last = Math.min(limit, hi, hit ? hit.gap - END_SCAN_STEP_MM : limit);
      for (let g = Math.max(END_SCAN_STEP_MM, Math.ceil(lo)); g <= last; g += END_SCAN_STEP_MM) {
        if (!inside({ x: tip.x + d.x * g, y: tip.y + d.y * g }, i)) continue;
        if (inReach(s)) hit = { gap: g, s };
        break;
      }
    }
    if (!hit) return;
    const other = wallById.get(hit.s.wallId);
    const mine = ownSegs.get(w.id)?.find((s) => s.index === seg);
    if (!other || !mine) return;
    return { wall: w, which, mine, gap: hit.gap, target: hit.s, other };
  };
  for (const w of ctx.ir.walls) {
    for (const end of endsOfWall(w)) {
      const slit = slitAt(w, end);
      if (slit) out.push(slit);
      settled(w, end.which);
    }
  }
}

/**
 * `W_WALL_END_SHORT`: a wall whose free end stops a sliver short of another wall it runs toward,
 * measured from the face of a square cap, half the wall's thickness beyond its last point: a wall that
 * comes nearer is closed by that cap. A free end is drawn without one and measured the same way
 * (RM-D430). The rule walks the wall's own line on from there, one millimetre at a time (at most
 * {@link MAX_WALL_GAP_SCAN_MM}), to the first point inside another wall's outline, its free ends read
 * with their caps too ({@link inDrawnWall}). The step count is the
 * slit, in whole millimetres, reported only when it is above 0 and at most `wallGapMm`: a
 * cap already in or against another wall's outline is a join, not a slit. A wall that ends in the
 * open further off is a stub, a peninsula or a doorway's jamb, never judged.
 *
 * Per free end of every open, straight-ended wall (a closed wall has none), against every OTHER
 * wall's STRAIGHT segments (a curved wall is not a target: its drawn cap and band are not worth
 * approximating, and `examples/hexagon-pavilion`'s spokes, 50 mm from its drum as drawn, stay unjudged).
 * Two walls ending toward each other on one line are one finding. An end where a measured face only
 * changes thickness is not free: the wall goes on. A curved end
 * segment is not judged (no straight line to carry on). The walls ahead of each end are found through an
 * index and counted before they are read ({@link shortEnds}): past the storey's steps or the plan's total the
 * slits found stand and the walls after them are not judged, which the coverage report says. Walls are named by kind and the line they
 * run on, and the storey on a plan of several; ids are in the hints only.
 */
export const wallEndShort: LintRule = {
  name: "wall-end-short",
  family: "enclosure",
  layer: "validity",
  category: "suspicious",
  stage: "walls",
  codes: ["W_WALL_END_SHORT"],
  check(ctx: LintContext): Diagnostic[] {
    const level = levelWords(ctx);
    const out: Diagnostic[] = [];
    const seen = new Set<string>();
    const { ends, stop } = shortEnds(ctx);
    // The ends found before the count ran out stand; the walls after them are not judged.
    skipShortEnds(ctx, stop);
    for (const { wall: w, mine, gap, target, other } of ends) {
      const key = `${[w.id, other.id].sort().join("|")}|${gap}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const ids = [w, other].filter((x) => x._idAuthored === true).map((x) => `"${x.id}"`);
      out.push(
        cite(ctx.rules, "wallGapMm", {
          severity: "warning",
          code: "W_WALL_END_SHORT",
          ...ctx.at(w),
          message: `${capFirst(aKind(w.category))} ${wallLineWords(mine)} ends ${mm(gap)} mm short of ${aKind(other.category)} ${wallLineWords(target)}${level}, counting each loose wall end as running on half its own thickness past its last point. The two do not meet, so the walls do not close.`,
          hints: [
            `Extend the end of the ${wallKindWords(w.category)} to the face of the ${wallKindWords(other.category)}, or into it so they join; if the slit is a real opening, draw a door or an \`opening\` there instead.`,
            ...(ids.length > 0 ? [`The walls are ${ids.join(" and ")}.`] : []),
          ],
        }),
      );
    }
    return out;
  },
};

// ─── W_EXTERIOR_RING_OPEN ──────────────────────────────────────────────────────────────

/** Plain multiplication: the same value on every engine, and whichever way round the two points are. */
function squaredGap(p: Point, q: Point): number {
  const dx = p.x - q.x;
  const dy = p.y - q.y;
  return dx * dx + dy * dy;
}

/** One gap: the two shell ends either side of it. */
type RingGap = [OrderedEnd, OrderedEnd];

/**
 * The allowed pairs of ends: the nearest two first, then the next nearest of those left. Squared
 * distances, so a turn or a mirror of the plan cannot change a tie; ties fall to source order.
 */
function pairEnds(ends: readonly RingGap[0][], allowed: (p: RingGap[0], q: RingGap[0]) => boolean): RingGap[] {
  const pairs: Array<{ a: number; b: number; d2: number }> = [];
  for (let a = 0; a < ends.length; a++) {
    for (let b = a + 1; b < ends.length; b++) {
      const p = ends[a]!;
      const q = ends[b]!;
      if (allowed(p, q)) pairs.push({ a, b, d2: squaredGap(p.at, q.at) });
    }
  }
  pairs.sort((p, q) => p.d2 - q.d2 || p.a - q.a || p.b - q.b);
  const used = new Set<number>();
  const out: RingGap[] = [];
  for (const { a, b } of pairs) {
    if (used.has(a) || used.has(b)) continue;
    used.add(a).add(b);
    out.push([ends[a]!, ends[b]!]);
  }
  return out.sort((p, q) => p[0].order - q[0].order || p[1].order - q[1].order);
}

const gapsLength = (gaps: readonly RingGap[]): number =>
  gaps.reduce((n, [p, q]) => n + Math.sqrt(squaredGap(p.at, q.at)), 0);

/**
 * The gaps the free ends leave by nearness alone, for ends {@link placedGaps} finds at no gap. Two ends of one straight run are its length, never a gap, so
 * straight runs alone pair across runs. Otherwise each shell closes on its own ends, unless pairing
 * across shells comes to less in all: a shell in two pieces, or a wall standing in a shell's mouth,
 * has its gaps between the pieces, but a straight wall standing past the mouth has none to the shell.
 */
function gapsBetween(ends: readonly RingGap[0][], straightShells: readonly boolean[]): RingGap[] {
  const across = pairEnds(ends, (p, q) => p.shell !== q.shell || !straightShells[p.shell]);
  if (straightShells.every(Boolean)) return across;
  const own = pairEnds(ends, (p, q) => p.shell === q.shell && !straightShells[p.shell]);
  return gapsLength(across) < gapsLength(own) - EPS ? across : own;
}

/**
 * {@link placeGaps} over the storey's open shells: `undefined` where nearness alone pairs the ends
 * ({@link gapsBetween}). That is where no end stands at a gap of a room's outline, and past `steps`, which the
 * coverage report says ({@link gapSteps}).
 */
function placedGaps(
  ctx: LintContext,
  steps: PlanSteps,
  ends: readonly RingGap[0][],
  straight: readonly boolean[],
  open: readonly RRoom[],
): PlacedGaps | undefined {
  const tall = new Set(ctx.ir.walls.filter((w) => w.category === "exterior" && w.height >= DOOR_HEAD).map((w) => w.id));
  const run = drawStorey(steps, 0, () => {
    const rings = open.map((r) => roomRing(ctx.roomRects.get(r.id)!));
    const segs = ctx.wallSegs.filter((s) => tall.has(s.wallId) && s.thickness > 0);
    const gaps = placeGaps(ends, straight, rings, segs, airRings(ctx));
    return gaps.found ? gaps : undefined;
  });
  if (!run.stop) return run.value;
  skipPlaced(ctx);
}

/** What placing a storey's gaps may take: its share of the plan's lint steps, at most one storey's meter, so that the
 *  storeys together stay under that total and no other rule is left short by it (as `landingQuotes` in `./clearances.ts`). */
const gapSteps = (ctx: LintContext): PlanSteps => ({
  left: Math.min(MAX_EVAL_STEPS, Math.floor(MAX_LINT_PLAN_STEPS / (ctx.ir._storeyCount ?? 1))),
});

/** The gaps were not placed whole: the coverage report says which count ran out. */
const skipPlaced = (ctx: LintContext): void => ctx.skip("enclosure-budget", undefined, "point-tests");

/** The last clause of every {@link exteriorRingOpen} message. */
const NO_SHELL = "so the shell encloses no floor and counts in no gross internal area";

/** What to do about a run that is not a shell, and which walls to edit. */
function ringHints(walls: readonly RWall[]): string[] {
  const ids = [...new Set(walls.filter((w) => w._idAuthored === true).map((w) => `"${w.id}"`))];
  return [
    "If the gap is a way in, draw the wall across it and put a `door` or an `opening` in that wall.",
    "If this run is not the building's shell (a garden wall, a carport), give it another category: only `exterior` walls are read as the shell.",
    ...(ids.length > 0 ? [`${ids.length > 1 ? "The walls are" : "The wall is"} ${ids.join(" and ")}.`] : []),
  ];
}

/** The walls a counted budget refused: the rule files the cap that tripped. */
function skipRefused(ctx: LintContext, { refused: why }: OpenShellsRefused): void {
  const cap: EnclosureBudgetCap =
    why === "too-much-work" ? "regions" : why === "point-tests" ? "point-tests" : CAP_OF[why];
  ctx.skip("enclosure-budget", undefined, cap);
}

/**
 * What the roofs of the storeys below say about a gap that stays: for the message, how far each end stops inside
 * the line where the roof meets this floor; for the hints, what closes the gap there.
 */
function roofWords(
  ctx: LintContext,
  ends: readonly ShellEnd[],
  roof: RingByRoof | undefined,
): { said: string; hints: string[] } {
  const none = { said: "", hints: [] };
  const roofs = ctx.building.roofs?.();
  if (!roof || !roofs || typeof roofs === "string") return none;
  const at = ends.flatMap((e) => {
    const r = roof.ends.get(endKey(e));
    return r ? [{ ...r, e }] : [];
  });
  if (at.length === 0) return none;
  const short = at.filter((r) => r.short);
  // The lines to name: those an end stops short of, else those the ends reach.
  const named = short.length > 0 ? short : at;
  const words = (r: (typeof at)[number]): string => `${r.line.axis} ${fmt2(r.line.at)}`;
  const lines = [...new Set(named.map(words))];
  const theLine = `the line${lines.length > 1 ? "s" : ""} ${listOf(lines)}`;
  const level = listOf([...new Set(named.map((r) => roofs.levelOf(r.roof)))].sort((a, b) => a - b).map(String));
  if (short.length === 0) {
    // Only a gap along one line is one the roof stands in: between two lines a wall is missing, a gable.
    if (at.length < ends.length || lines.length > 1 || roof.closed) return none;
    const rooms = listOf(roof.left.map((r) => `"${ctx.labelOf(r)}"`));
    return {
      said: "",
      hints: [
        `The roof of level ${level} meets this floor on ${theLine} and would close the gap there, but the walls still leave floor of ${rooms} outside: end the room at the line, or close the rest of its walls, round any open-air space on the line too.`,
      ],
    };
  }
  const stops = short.map(
    (r) =>
      `the end at (${mm(r.e.at.x)}, ${mm(r.e.at.y)}) stops ${fmt2(r.inside)} mm inside ${lines.length > 1 ? words(r) : "it"}`,
  );
  return {
    said: ` The roof of level ${level} meets this floor on ${theLine}, and ${listOf(stops)}.`,
    hints: [
      `Carry the wall on to ${theLine}, where the roof comes down to the floor and closes the storey. A wall that ends within ${mm(MEETS_ROOF_MM)} mm plus half its own thickness of the line, or past it, counts as meeting the roof.`,
    ],
  };
}

/**
 * `W_EXTERIOR_RING_OPEN`: exterior walls that should enclose a room and do not, on the reading
 * `src/analyze/open-shell.ts` holds: which ends are a shell's, and how a shell is told from a garden
 * wall, a parapet or a fin. A closed ring elsewhere on the storey, or built off the shell (a closed
 * porch or garage), hides nothing: `describe()` then gives that ring's figure and names the rooms it
 * leaves out (`gross_internal_area_leaves_out`). A closed ring with a stub built off it encloses
 * floor and is not a finding, and a run standing free inside a building stands on a room a ring
 * encloses.
 *
 * **What it refuses, and why.** A storey with no room (nothing says the wall is a shell) or no
 * exterior wall. An end `W_WALL_END_SHORT` measures: that slit is its finding, read through the
 * one {@link shortEnds} scan, so `wallGapMm: null` hands the slit to this rule rather than drop it.
 * A `demolish` wall is not in `ir.walls`: it closes nothing, so a shell it leaves open is named.
 *
 * **Where a roof closes the ring.** On a storey under the roof of a storey below, a gap whose ends both reach
 * the line where that roof meets this floor is no gap, when the walls and the line leave no room out.
 * An end between two such enclosed rooms, with no open-air ground on its wall's line (or none on the gap, where the
 * two rooms cover it whole), is then internal and needs no roof contact ({@link ringByRoof}). A hole can leave the eaves beside it closed
 * ({@link eavesBesideHoles}). A warning that stays says how far an end stops inside the line. Where the roofs
 * or the second reading of the walls pass the storey's budget nothing is dropped; where the plan's total stopped them
 * no gap of the storey is reported. The coverage report says so.
 *
 * One warning per gap ({@link placeGaps}), in source order, on the wall the gap's earlier end belongs to (an end
 * whose gap runs to a wall's face is named alone). The gap is quoted between centreline ends, the points
 * the source writes; the drawing shows it narrower by the walls' caps and bodies. Work is counted
 * before it runs (`openShells`, `MAX_GROSS_AREA_TESTS`); past the count the storey is filed as an
 * `enclosure-budget` skip. The slit scan is not in that count: it is `W_WALL_END_SHORT`'s own
 * work, on its own count, done once per context and only read here; where that count stopped it before
 * every end of the shell was read, no gap of the storey is reported, since one may be a slit. No machine fix: which wall moves is a design decision.
 */
export const exteriorRingOpen: LintRule = {
  name: "exterior-ring-open",
  family: "enclosure",
  layer: "validity",
  category: "suspicious",
  stage: "walls",
  codes: ["W_EXTERIOR_RING_OPEN"],
  check(ctx: LintContext): Diagnostic[] {
    if (ctx.rooms.length === 0) return [];
    const read = openShells({
      walls: ctx.ir.walls,
      segs: ctx.wallSegs,
      rooms: ctx.rooms,
      rects: ctx.roomRects,
    });
    if ("refused" in read) {
      // Over a counted budget: this rule judges nothing on the storey, and says so in the coverage
      // report.
      skipRefused(ctx, read);
      return [];
    }
    const shells = read.runs;
    if (shells.length === 0) return [];

    const inOrder = new Map(ctx.ir.walls.map((w, i) => [w.id, i] as const));
    const short = shortEnds(ctx);
    // Whether an end of the shell the count did not reach is a slit is not known, and ends are paired with one
    // another, so no gap is called open then. The storey's other walls left unread say nothing of the shell.
    if (short.stop && read.ends.some((e) => !short.read.has(wallEndKey(e.wall, e.which)))) {
      skipShortEnds(ctx, short.stop);
      return [];
    }
    const slits = new Set(short.ends.map((s) => wallEndKey(s.wall, s.which)));
    const ends = read.ends
      .filter((e) => !slits.has(wallEndKey(e.wall, e.which)))
      .map((e) => ({ ...e, order: 2 * inOrder.get(e.wall.id)! + e.which }))
      .sort((p, q) => p.order - q.order);

    const straight = shells.map(isStraightRun);
    const level = levelWords(ctx);
    const steps = gapSteps(ctx);
    const placed = placedGaps(ctx, steps, ends, straight, read.rooms);
    const byNearness = () => {
      const gaps = gapsBetween(ends, straight);
      return { gaps, alone: gaps.length === 0 ? ends.filter((end) => !straight[end.shell]) : [] };
    };
    const near = placed ? undefined : byNearness();
    if (near && near.gaps.length + near.alone.length === 0) return [];

    const met = ringByRoof(ctx, read);
    // The storeys below spent the plan's total, on whatever they hold: which gaps the roof closes is not known, so
    // none is called open.
    if (met === "plan-budget") {
      ctx.skip(met);
      return [];
    }
    if (typeof met === "string") ctx.skip("roof-line-budget");
    else if (met && "refused" in met) skipRefused(ctx, met);
    const roof = typeof met === "string" || (met && "refused" in met) ? undefined : met;
    const open = (...es: ShellEnd[]): boolean =>
      !roof?.closed || es.some((e) => !roof.ends.get(endKey(e))?.reaches && !roof.interior.has(endKey(e)));
    const reaches = (e: ShellEnd): boolean => roof?.ends.get(endKey(e))?.reaches === true;
    const along = (e: ShellEnd, points: readonly Point[]): boolean => {
      const met = roof?.ends.get(endKey(e));
      return met?.reaches === true && points.every((p) => onEaves(met, p, e.wall.thickness / 2 + MEETS_ROOF_MM));
    };
    const indoors = (e: ShellEnd, to: Point): boolean => roof?.closed === true && !groundOnWay(roof.air, e, to);
    const settled = placed
      ? drawStorey(steps, 0, () =>
          placed.settle({
            open,
            reaches,
            along,
            indoors,
            left: (i) => !roof || roof.closed || roof.left.includes(read.rooms[i]!),
          }),
        )
      : undefined;
    if (settled?.stop) skipPlaced(ctx);
    const placedEnds = settled && !settled.stop ? settled.value : undefined;
    const { gaps, alone } = placedEnds ?? near ?? byNearness();
    let covered: Set<ShellEnd> | undefined;
    if (placedEnds && roof && !roof.closed && gaps.length > 1) {
      const trial = drawStorey(steps, 0, () => eavesBesideHoles(ctx, roof, placedEnds.gaps, placedEnds.continuations));
      if (trial.stop) skipPlaced(ctx);
      else if (trial.value && "refused" in trial.value) skipRefused(ctx, trial.value);
      else covered = trial.value;
    }
    const singles = alone
      .filter((end) => open(end))
      .map((end) => {
        const { said, hints } = roofWords(ctx, [end], roof);
        return {
          order: end.order,
          found: {
            severity: "warning" as const,
            code: "W_EXTERIOR_RING_OPEN" as const,
            ...ctx.at(end.wall),
            message: `The exterior walls do not close: a run stops at (${mm(end.at.x)}, ${mm(end.at.y)})${level} with no wall to meet there, ${NO_SHELL}.${said}`,
            hints: [...hints, "Carry the wall on until it meets another wall.", ...ringHints([end.wall])],
          },
        };
      });
    // The outermost two ends of each gap first, then those between them on its line.
    const left = (gaps as readonly GapEnds[]).filter((gap) => !covered?.has(gap[0]) && open(...gap));
    const between = left.map(([a, b, ...more]) => {
      // West or north end first, so the quoted wall reads the way a person writes one.
      const [p, q] = [a.at, b.at].sort((m, k) => Math.round(m.x) - Math.round(k.x) || m.y - k.y) as [Point, Point];
      const span = Math.sqrt(squaredGap(p, q));
      const stmt = `wall exterior thickness ${mm(a.wall.thickness)} { (${mm(p.x)},${mm(p.y)}) (${mm(q.x)},${mm(q.y)}) }`;
      const axial = Math.abs(p.x - q.x) < EPS || Math.abs(p.y - q.y) < EPS;
      const adjacent = placedEnds?.continuations.get(a)?.ends;
      // The placement pass paid for each of these coordinates before collecting the ends.
      const continuation = adjacent
        ? ` The same gap continues along the room outline to the wall end${adjacent.length === 1 ? "" : "s"} at ${adjacent.map((p) => `(${mm(p.x)}, ${mm(p.y)})`).join(" and ")}.`
        : "";
      const { said, hints } = roofWords(ctx, [a, b, ...more], roof);
      return {
        order: a.order,
        found: {
          severity: "warning" as const,
          code: "W_EXTERIOR_RING_OPEN",
          ...ctx.at(a.wall),
          message: `The exterior walls do not close: their ends stop ${mm(span)} mm apart ${runWords(p, q)}, centreline to centreline${level}. No wall joins them, ${NO_SHELL}.${continuation}${said}`,
          hints: [
            ...hints,
            adjacent
              ? `Close the gap along the room outline, up to ${adjacent.length === 1 ? "that free end" : "those free ends"}.`
              : axial
                ? `Draw the missing run, e.g. \`${stmt}\`, or carry one wall on to meet the other.`
                : "Carry the walls on until their ends meet.",
            ...ringHints([a.wall, b.wall]),
          ],
        },
      };
    });
    return [...between, ...singles].sort((p, q) => p.order - q.order).map(({ found }) => found);
  },
};
