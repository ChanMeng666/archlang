/**
 * Opening rules: an opening and the walls around it (plan-soundness PS2.1–PS2.3).
 *
 *  - `W_OPENING_AT_JUNCTION` — another wall's body inside an opening's span, or a jamb's nib
 *    to a meeting wall's face shorter than `max(minJunctionNibMm, host thickness × 0.5)`.
 *  - `W_OPENING_OVERLAP` — two openings on one run whose spans intersect, or whose pier is
 *    thinner than a mullion (`minMullionMm`).
 *  - `W_CONNECTOR_AMBIGUOUS` — a door or cased opening whose access edge is `ambiguous`, or
 *    whose clear span covers more than one room on a face of its host (`straddles`).
 *  - `W_OPENING_LONGER_THAN_WALL` — an opening wider than its whole straight run or host arc.
 *  - `W_OPENING_PAST_WALL_END` — an opening passing a free end or wholly beyond a joined end.
 *
 * An opening is read against its whole straight run ({@link inLineRunOf}, `src/lint/in-line-run.ts`):
 * the walls meeting it, the other openings on it and its corners, past an in-line vertex or past
 * the joint where another wall of one thickness carries the line on.
 *
 * Every position is read off the wall SHAPES: the along-run coordinate of a jamb is the
 * projection onto the host segment (an arc length on a curve, the same `arcOpeningVoid`
 * `W_DOOR_NEAR_CORNER` measures with), and a meeting wall's footprint on the host is where its
 * two face lines cross the host's face line. No bounding box, no centroid, no id or label read
 * for meaning; ids reach only the hints.
 *
 * Every move a hint quotes is searched for and then checked: the moved span stays on its run,
 * keeps the nib to every meeting wall, keeps a mullion to every other opening on the run and,
 * for a door, keeps `W_DOOR_NEAR_CORNER`'s nib at a corner. With grid snapping, the snapped
 * position is the one checked. A direction with no such position is said to have none.
 * No fix is machine-applicable: every remedy moves something the author placed, and there
 * are always at least two (either direction, or the other wall).
 *
 * The two leaves of a double door move as one opening (the pair `W_OPENING_OVERLAP` does not
 * report): the search keeps them together and the hint quotes a clause for each leaf.
 *
 * **Known limits**, each measured and left as it is:
 *  - `W_OPENING_OVERLAP` reports per PAIR, so N openings stacked on one run raise O(N²)
 *    warnings (300 windows at one point: 44,850 warnings, under a second; each opening's moves
 *    and name are worked out once, cards RM9.135 and RM9.521, and what is left is writing them).
 *  - A curved host is measured only at its two ends ({@link junctionsOn}).
 *  - A curved wall that only touches a straight host, without its centreline crossing the host's, is not read
 *    (`src/wall-bodies.ts`), and neither is a square end that reaches a run at under 5 degrees.
 *  - A wall that starts inside a straight host and leaves it at a slant past the host's end is read by where its
 *    faces leave the host's, which is past that end, so what stands in the last stretch is not reported.
 *  - A wall's own return too short to reach either face of its run, standing in an opening past the
 *    corner, is reported by no rule until the opening clears it.
 *  - `E_OPENING_NIB` reads `junctionSpans` alone, so a relational opening can compile onto a wall only this
 *    warning finds.
 *  - A move hint for an opening drawn by a placed component gives world coordinates and no
 *    clause; the edit is in the component's own frame.
 *  - The leaves of a double door move together only when both sit on one segment.
 *  - A move hint keeps the opening on its host segment, though the junctions and openings it
 *    clears are read over the whole run.
 *  - A wall of another thickness carrying the line on is no part of the run, and an opening
 *    running into it is reported by no rule (`W_OPENING_PAST_WALL_END` finds it standing past
 *    the end). The run stops at such a joint even when the wall carried on is THINNER, so a wall
 *    meeting the line past that joint is no junction of the opening's: a 2000 mm window on a 100 mm
 *    wall ending at x 3000, a 50 mm wall carrying the line on, and a tee at x 3500 inside the
 *    window's span raise no opening warning, where with a 100 mm wall carrying the line on they raise
 *    `W_OPENING_AT_JUNCTION`. And an opening that crosses the joint into a thinner wall is measured
 *    against the host's run alone, so it is `W_OPENING_LONGER_THAN_WALL` (a 4000 mm window on a
 *    3000 mm run, a 50 mm wall carrying it on: "longer than its 3000 mm host wall run"), a case
 *    RM9.95's first round had cleared (RM9.126 (6): left as it is).
 *  - `W_OPENING_PAST_WALL_END`'s probe ({@link wallEndKind}) is a point half the run's thickness
 *    and 2 mm past the end, so a wall whose body holds that point counts as standing past the end
 *    even across a real gap: on a 300 mm wall, a 100 mm partition carrying the line on from 2 mm up
 *    to 200 mm past its free end silences the warning for a window 200 mm past that end, and no
 *    other rule reports it (from a 210 mm gap the warning is back). Same thickness, a 2 mm gap
 *    (no joint: the run ends) silences it too (RM9.126 (6): left as it is).
 */

import { sizesToMatch } from "../../door-sizes.js";
import { an } from "../../article.js";
import { isDerivedWall, openingClauseOf, wallRef } from "../../wall-ref.js";
import {
  type AccessGraph,
  connectorConnection,
  connectorFaces,
  EXTERIOR_NODE,
  type FaceReading,
  JAMB_PROBE_INSET_MM,
} from "../../analyze.js";
import { withShallowRooms } from "../../analyze/connectors.js";
import { roomsAtPoint } from "../../analyze/rooms.js";
import { buildDoorAccessGraph } from "../../analyze/access-graph.js";
import { storeyGroundOf } from "../../analyze/ground-walk.js";
import { faceLengthInRoom } from "../../analyze/connector-checks.js";
import { edgeIds } from "../../analyze/edge-ids.js";
import type { Point } from "../../ast.js";
import type { Diagnostic } from "../../diagnostics.js";
import { inDecimals, isDecimal, onDecimals } from "../../decimal-reading.js";
import { DIAGNOSTIC_STEPS } from "../../expr.js";
import { fmt3, roundAway, snapToGrid } from "../../num-format.js";
import {
  distPointToWallSegment,
  doorSwing,
  segmentDirAt,
  segmentLength,
  segmentPointAlong,
  type WallSegment,
  onWallReach,
} from "../../geometry.js";
import { arcContainsRay, arcParamAt } from "../../geometry/arc.js";
import { openingOnLine } from "../../geometry/band.js";
import { arcOpeningVoid } from "../../geometry/arc-opening.js";
import { isDoubleDoorPair } from "../../geometry/swing-overlap.js";
import { carriedBy, carriedNames, carries, MAX_CARRIED, MAX_COUNTED, resizeShifts, staysOnRun } from "../carried.js";
import type { LintContext, LintRule } from "../context.js";
import { mm, pasted } from "../measure.js";
import { type Hosted, KIND_WORD, openBoundaryPhrase, openingName, wallPhrase } from "../element-phrases.js";
import { isCorner } from "../../corner-nib.js";
import { tightestCorner } from "../door-nib.js";
import {
  atFreeEnd,
  FLUSH_MM,
  type JunctionSpan,
  MEET_TOL_MM,
  openBoundaryIds,
  PARALLEL_SIN,
  requiredOpeningNib,
  sameSeg,
  unitOf,
} from "../../opening-junctions.js";
import { toMatrix } from "../../algebra/d4.js";
import { jambText } from "../../opening-measure.js";
import { relationalClause } from "../relational-clause.js";
import { cite } from "../rule-ref.js";
import { citeValues, OPEN_BOUNDARY, type Reading, wallOf } from "../values-ref.js";
import { FREE_PAIR_STEPS, pairAllowance, storeyAllowance, type StoreyAllowance } from "../storey-allowance.js";
import { pairReads } from "../pair-steps.js";
import {
  type InLineView,
  inLineRunOf,
  runJunctions,
  runJunctionsWithin,
  sameInLineRun,
  spansOn,
} from "../in-line-run.js";
import { junctionWallKey } from "../../wall-bodies.js";
import { maxOf, minOf } from "../../many.js";

/** Float dust on whole-millimetre geometry. */
const EPS = 1e-6;

/** One opening placed on its host run: its along-run span on `seg`, from the shape. */
export interface OnRun {
  el: Hosted;
  /** Source order among doors, windows and cased openings (the `ir.elements` index). */
  order: number;
  seg: WallSegment;
  /** Along-run jamb coordinates on `seg` (mm from `seg.a`; arc length on a curve). */
  lo: number;
  hi: number;
}

/** A meeting wall's footprint on a host run, in the host's along-run coordinates. */
interface Junction extends JunctionSpan {
  /** The host end this wall meets when that end is a CORNER (`isCorner`), else null. */
  corner: "a" | "b" | null;
}

const dot = (a: Point, b: Point): number => a.x * b.x + a.y * b.y;
const cross = (a: Point, b: Point): number => a.x * b.y - a.y * b.x;
const sub = (a: Point, b: Point): Point => ({ x: a.x - b.x, y: a.y - b.y });

/**
 * Where an opening sits on its host segment, or null when it is not on it (an `at (x,y)`
 * element off its wall is `W_*_OFF_WALL`'s report). The on-host tolerance is the access
 * graph's own (`connectorConnection`).
 */
export function onRun(el: Hosted, order: number, seg = el.host): OnRun | null {
  if (!seg) return null;
  if (seg.arc) {
    const span = arcOpeningVoid(seg.arc, el.at, el.width, seg.thickness, el.jambs, true);
    return span ? { el, order, seg, lo: span[0], hi: span[1] } : null;
  }
  const u = unitOf(sub(seg.b, seg.a));
  if (!u) return null;
  const rel = sub(el.at, seg.a);
  if (Math.abs(cross(u, rel)) > onWallReach(seg.thickness)) return null;
  const s = dot(rel, u);
  return { el, order, seg, lo: s - el.width / 2, hi: s + el.width / 2 };
}

/** Every door, window and cased opening that sits on its host, in source order. */
export function openingsOnRuns(ctx: LintContext): OnRun[] {
  const out: OnRun[] = [];
  ctx.ir.elements.forEach((e, i) => {
    if (e.kind !== "door" && e.kind !== "window" && e.kind !== "opening") return;
    const r = onRun(e, i);
    if (r) out.push(r);
  });
  return out;
}

/** The sizes a door writes of its own that have to come down with its `width`. */
const doorSizes = (el: OnRun["el"], width: number): string => (el.kind === "door" ? sizesToMatch(el, { width }) : "");

/** Widest writable width at the existing centre. E_OPENING_NIB permits a cased jamb
 * flush to a face. Start inside all faces, then visit the farthest first: narrowing
 * to keep one nib can put a nearer face's formerly flush jamb inside its nib. */
function widestAtCentre(o: OnRun, length: number, junctions: readonly JunctionSpan[], grid: number): number {
  const centre = (o.lo + o.hi) / 2;
  const arc = o.el.jambs === "parallel" ? o.seg.arc : undefined;
  const chord = (d: number, scale: number) =>
    arc ? 2 * arc.r * scale * Math.sin(Math.min(Math.PI / 2, Math.max(0, d) / arc.r)) : 2 * d;
  const faces = junctions
    .map((j) => {
      const { scale } = junctionMeasure(o, j);
      const distance = Math.max(0, j.lo - centre, centre - j.hi) - ((j.hi - j.lo) * (1 / scale - 1)) / 2;
      return { scale, distance, width: chord(distance, scale) };
    })
    .sort((a, b) => b.width - a.width);
  const need = requiredOpeningNib(o.seg.thickness);
  // The resolver retains a positive written width when snapping would round it to zero.
  const snapWidthDown = (w: number): number => {
    const step = grid > 0 ? grid : 0.001;
    const snapped = Math.floor((w + EPS) / step) * step;
    if (snapped > 0 || grid <= 0) return Math.max(0, snapped);
    return Math.max(0, Math.min(Math.floor((w + EPS) * 1000), Math.ceil(grid * 500) - 1)) / 1000;
  };
  let width = snapWidthDown(
    Math.min(chord(Math.min(centre, length - centre), narrowScale(o)), faces.at(-1)?.width ?? Infinity),
  );
  for (const { distance, scale } of faces) {
    const nib = (distance - (arc ? arc.r * Math.asin(Math.min(1, width / (2 * arc.r * scale))) : width / 2)) * scale;
    if (nib < need - EPS && !(o.el.kind === "opening" && nib <= FLUSH_MM))
      width = Math.min(width, snapWidthDown(chord(distance - need / scale, scale)));
  }
  return width;
}

export const openingLongerThanWall: LintRule = {
  name: "opening-longer-than-wall",
  family: "openings",
  layer: "validity",
  category: "suspicious",
  stage: "openings",
  codes: ["W_OPENING_LONGER_THAN_WALL"],
  check(ctx) {
    const out: Diagnostic[] = [];
    let work: StoreyAllowance | undefined;
    let all: OnRun[] | undefined;
    for (const [i, el] of ctx.ir.elements.entries()) {
      if ((el.kind !== "door" && el.kind !== "window" && el.kind !== "opening") || !el.host) continue;
      if (el.width <= segmentLength(el.host) + EPS) continue;
      const view = inLineRunOf(ctx, el.host);
      const { run } = view;
      const length = segmentLength(run);
      if (el.width <= length + EPS) continue;
      const o = onRun(el, i, run);
      if (!o) continue;
      // A nearest segment may have been assigned even beyond its end (W_*_OFF_WALL).
      const centre = (o.lo + o.hi) / 2;
      if (centre < -EPS || centre > length + EPS) continue;
      const max = widestAtCentre(o, length, runJunctions(ctx, view).list, ctx.ir.grid);
      if (el._jambAnchor) {
        work ??= moveWork(ctx);
        all ??= openingsOnRuns(ctx);
      }
      const fit =
        max > 0 && work && all && el._jambAnchor
          ? narrowed(ctx, work, onRun(el, i) ?? o, max, all)
          : { width: max, note: "" };
      const hostKind = run.arc ? "segment" : "run";
      const remedy =
        max > 0
          ? `At this centre the widest opening that fits is ${fmt3(max)} mm.`
          : "No positive width fits at this centre.";
      const [measured, limit] = [fmt3(o.el.width), fmt3(length)];
      const found: Diagnostic = {
        severity: "warning",
        code: "W_OPENING_LONGER_THAN_WALL",
        ...ctx.at(o.el),
        message: `The ${KIND_WORD[o.el.kind]} is ${measured} mm wide, longer than its ${limit} mm host wall ${hostKind}. ${remedy}`,
        hints: [
          fit.width > 0
            ? `Use width ${fmt3(fit.width)} here${doorSizes(o.el, fit.width)}, or choose a longer clear wall ${hostKind}.${fit.note}`
            : fit.note || "Move the opening to a clear stretch of wall.",
        ],
      };
      out.push(citeValues(found, { subject: o.el, measured, limit, other: wallOf(ctx.ir.walls, el.host) }));
    }
    return out;
  },
};

/** The host end a meeting wall touches, when that end is a corner of the host's run. */
function cornerEnd(host: WallSegment, { wall: s, meets }: JunctionSpan, all: readonly WallSegment[]): "a" | "b" | null {
  const tol = Math.max(1, host.thickness / 2);
  for (const end of ["a", "b"] as const) {
    const p = host[end];
    const touches = (meets ? [meets] : [s.a, s.b]).some((q) => Math.hypot(q.x - p.x, q.y - p.y) <= tol);
    if (touches && isCorner(host, end, all)) return end;
  }
  return null;
}

/**
 * Every other standing wall segment's footprint on `host`'s run ({@link spansOn}: the measure the
 * resolver's relational openings share, and what stands there besides), with the host end each one
 * meets when that end is a corner.
 */
function junctionsOn(ctx: LintContext, host: WallSegment, everyWall: boolean): Junction[] {
  return spansOn(ctx, host, everyWall).map((j) => ({ ...j, corner: cornerEnd(host, j, ctx.wallSegs) }));
}

/**
 * The junctions on an opening's host run, memoised per host segment for one rule run. An opening
 * an `open between` clause derived keeps every meeting wall, open boundaries too: its jambs were
 * set on the faces of all of them (`faceAt`, `src/room-tiling.ts`), and the thickest one's pier
 * excuses a thinner one beside it. Every other opening reads what stands.
 *
 * On a straight run of several segments ({@link inLineRunOf}) the walls meeting the rest of the
 * run follow, in the host segment's coordinates: those the opening's span, or a nib beyond it, can
 * reach past either end of the host. Each run's meeting walls are read once for the lint run, and
 * each opening's reach into them by a binary search, charged to `ctx.work.inLineRunTests`
 * (`src/lint/in-line-run.ts`). A wall the host segment meets itself keeps its own reading (a
 * curve that meets the run at both ends, each foot by itself), and one
 * meeting a corner of the run carries that corner.
 */
export function junctionLookup(ctx: LintContext): (o: OnRun) => Junction[] {
  const cache = new Map<string, { own: Junction[]; read: ReadonlySet<string> }>();
  return (o) => {
    const { el, seg } = o;
    const derived = el.kind === "opening" && el._derived !== undefined;
    const k = `${seg.wallId}#${seg.index}#${derived}`;
    let hit = cache.get(k);
    if (!hit) {
      const own = junctionsOn(ctx, seg, derived);
      hit = { own, read: new Set(own.map(junctionWallKey)) };
      cache.set(k, hit);
    }
    const view = inLineRunOf(ctx, seg);
    if (view.members.length < 2 || seg.arc) return hit.own;
    const len = segmentLength(seg);
    const reach = nibNeed(ctx, seg) + 1;
    const more = runJunctionsWithin(
      ctx,
      view,
      derived,
      Math.min(0, o.lo) - reach,
      Math.max(len, o.hi) + reach,
      hit.read,
    );
    return more.length === 0 ? hit.own : [...hit.own, ...more];
  };
}

/** Does `W_DOOR_NEAR_CORNER` report this door? Its own test ({@link tightestCorner}), over the
 *  door's straight run as that rule reads it. */
const cornerReported = (ctx: LintContext, o: OnRun): boolean => {
  if (o.el.kind !== "door") return false;
  const view: InLineView = inLineRunOf(ctx, o.seg);
  return (
    tightestCorner(o.el, view.run, ctx.wallSegs, o.seg.thickness * ctx.rules.minCornerNibRatio, view.owns) !== null
  );
};

/**
 * The junctions an opening is REPORTED against. A door that `W_DOOR_NEAR_CORNER` reports is
 * not measured at its host's corners here (one defect, one warning). A door that rule passes
 * is: its one thickness to the corner's CENTRELINE point can leave less than this rule's nib
 * at the FACE (a 100 mm partition asks 100 mm to the corner point, 50 mm at the face, against
 * this rule's 100), and that door would otherwise fall through both rules.
 */
const junctionsFor = (ctx: LintContext, o: OnRun, js: readonly Junction[]): Junction[] =>
  cornerReported(ctx, o) ? js.filter((j) => j.corner === null) : [...js];

/**
 * The nib an opening of this host needs, `max(minJunctionNibMm, host thickness × ratio)`, and the
 * ruleset key of the limb that set it (RM1.6b; a tie names the fixed nib). Each limb is read once.
 */
function nibOf(
  ctx: LintContext,
  seg: WallSegment,
): { need: number; key: "minJunctionNibMm" | "junctionNibThicknessRatio" } {
  const fixed = ctx.rules.minJunctionNibMm;
  const byThickness = seg.thickness * ctx.rules.junctionNibThicknessRatio;
  return {
    need: Math.max(fixed, byThickness),
    key: fixed >= byThickness ? "minJunctionNibMm" : "junctionNibThicknessRatio",
  };
}

/** The nib an opening of this host needs: {@link nibOf}'s `need`. */
const nibNeed = (ctx: LintContext, seg: WallSegment): number => nibOf(ctx, seg).need;

// ─── naming ────────────────────────────────────────────────────────────────────────────

/** A point on the host run, as the coordinate a reader looks up: `x 3050` on a horizontal
 *  run, `y 3650` on a vertical one, `(x, y)` otherwise. */
function runCoord(seg: WallSegment, s: number, coord = mm): string {
  const p = segmentPointAlong(seg, s);
  if (!seg.arc && seg.a.y === seg.b.y) return `x ${coord(p.x)}`;
  if (!seg.arc && seg.a.x === seg.b.x) return `y ${coord(p.y)}`;
  return `(${coord(p.x)}, ${coord(p.y)})`;
}

/** A span on the host run: `x 3100–4000`, or `(x, y)–(x, y)` off the axes. */
function runSpan(seg: WallSegment, lo: number, hi: number): string {
  const a = runCoord(seg, lo);
  const b = runCoord(seg, hi);
  if (seg.arc) return `${a}–${b} along the wall centreline`;
  if (a.startsWith("(")) return `${a}–${b}`;
  const axis = a.slice(0, 2);
  const [p, q] = [a.slice(2), b.slice(2)].map(Number).sort((m, k) => m - k);
  return `${axis}${mm(p!)}–${mm(q!)}`;
}

/** The rooms an access graph reaches from outside. */
const reached = (g: AccessGraph): Set<string> => new Set(g.rooms.filter((r) => r.reachable).map((r) => r.id));

const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

/** `half of` / `all of` / `0.75 ×` — the thickness limb's ratio, as prose. */
const ratioWords = (r: number): string => (r === 0.5 ? "half" : r === 1 ? "all of" : `${r} ×`);

// ─── the move search ───────────────────────────────────────────────────────────────────

/** An along-run interval the moved span must not enter (open intervals). */
export type Keepout = { lo: number; hi: number };

/** What a move carries: one opening, or both leaves of a double door, as one along-run span
 *  in `leaves[0]`'s coordinates (`leaves[0]` is the opening the hint is about). */
export interface MoveUnit {
  leaves: OnRun[];
  lo: number;
  hi: number;
}

/** `o`, with the other leaf of its double door when that leaf is on the same segment: the
 *  pair `W_OPENING_OVERLAP` treats as one opening, so a move never splits it. */
export function moveUnit(o: OnRun, all: readonly OnRun[]): MoveUnit {
  const leaves = [
    o,
    ...all.filter(
      (p) =>
        p !== o &&
        sameSeg(p.seg, o.seg) &&
        Math.min(o.hi, p.hi) - Math.max(o.lo, p.lo) <= EPS &&
        doubleDoor(o.el, p.el),
    ),
  ];
  return { leaves, lo: minOf(leaves.map((l) => l.lo)), hi: maxOf(leaves.map((l) => l.hi)) };
}

/**
 * Every along-run keep-out for moving `u` along its run: the run's ends; each meeting wall,
 * corners included, grown by the nib (`max(minJunctionNibMm, host thickness ×
 * junctionNibThicknessRatio)`), since a quoted position must pass this rule whatever
 * `W_DOOR_NEAR_CORNER` says; each other opening on the run grown by a mullion; and for a door
 * the corner nib `W_DOOR_NEAR_CORNER` asks for.
 */
export function keepouts(
  ctx: LintContext,
  o: OnRun,
  u: MoveUnit,
  all: readonly OnRun[],
  js: readonly Junction[],
): Keepout[] {
  const len = segmentLength(o.seg);
  const need = nibNeed(ctx, o.seg);
  const out: Keepout[] = [
    { lo: -Infinity, hi: 0 },
    { lo: len, hi: Infinity },
  ];
  for (const j of js) {
    const { scale, shift } = junctionMeasure(o, j);
    const margin = shift + need / scale;
    out.push({ lo: j.lo - margin, hi: j.hi + margin });
  }
  for (const p of all) {
    if (u.leaves.includes(p) || !onOneRun(ctx, o.seg, p.seg)) continue;
    const q = alongOf(o, p);
    const mullion = ctx.rules.minMullionMm / Math.min(narrowScale(o), narrowScale(p));
    out.push({ lo: q.lo - mullion, hi: q.hi + mullion });
  }
  if (o.el.kind === "door") {
    const corner = (o.seg.thickness * ctx.rules.minCornerNibRatio) / narrowScale(o);
    if (isCorner(o.seg, "a", ctx.wallSegs)) out.push({ lo: -Infinity, hi: corner });
    if (isCorner(o.seg, "b", ctx.wallSegs)) out.push({ lo: len - corner, hi: Infinity });
  }
  return out;
}

const hits = (k: Keepout, lo: number, hi: number): boolean => k.lo < hi - EPS && k.hi > lo + EPS;

/** A landing: the opening's point, its along-run centre, and the distance along the run that was asked for. */
interface Landing {
  at: Point;
  s: number;
  asked: number;
}

/** Where the along-run distance `c` puts `o`'s centre, after the resolver's grid snap. */
function landingAt(ctx: LintContext, o: OnRun, c: number): Landing {
  const g = ctx.ir.grid;
  const p = segmentPointAlong(o.seg, c);
  if (!(g > 0)) return { s: c, at: p, asked: c };
  const at = { x: snapToGrid(p.x, g), y: snapToGrid(p.y, g) };
  return { s: stationOf(o, at), at, asked: c };
}

/** The along-run centre of `o` standing at `at`, or NaN where that is off its run. */
function stationOf(o: OnRun, at: Point): number {
  if (o.seg.arc) {
    const span = arcOpeningVoid(o.seg.arc, at, 0, o.seg.thickness);
    return span ? span[0] : Number.NaN;
  }
  const u = unitOf(sub(o.seg.b, o.seg.a))!;
  // Off the run after snapping (an angled wall): no checked position here.
  if (Math.abs(cross(u, sub(at, o.seg.a))) > MEET_TOL_MM) return Number.NaN;
  return dot(sub(at, o.seg.a), u);
}

/** Where `o`'s segment starts along its wall, for an opening placed by a distance along it (`on <wall> at 2500`);
 *  null for one placed by a point. Reads every wall and segment once: the caller pays ({@link hostReads}). */
const hostStart = (ctx: LintContext, o: OnRun): number | null =>
  o.el._placement === "attached" && !isDerivedWall(ctx.ir.walls, o.seg) ? wallPosition(ctx, o.seg, 0) : null;

const hostReads = (ctx: LintContext, o: OnRun): number =>
  o.el._placement === "attached" ? ctx.ir.walls.length + ctx.wallSegs.length : 0;

/** `to` as a clause in whole millimetres puts it: off the axes, and wherever a coordinate has a fraction,
 *  the quoted number is not the checked one. A clause of another form quotes its own. `start`: {@link hostStart}. */
function quotedLanding(ctx: LintContext, o: OnRun, to: Landing, start: number | null): Landing {
  if (Number.isNaN(to.s) || o.el._relation || o.el._jamb || o.el._instance !== undefined) return to;
  if (start !== null) return landingAt(ctx, o, roundAway(start + to.s) - start);
  const g = ctx.ir.grid;
  const written = (v: number): number => (g > 0 ? snapToGrid(roundAway(v), g) : roundAway(v));
  const at = { x: written(to.at.x), y: written(to.at.y) };
  return { ...to, at, s: stationOf(o, at) };
}

/** Where one leaf of a moved unit lands: its grid-snapped point and along-run centre. */
export interface Placed extends Landing {
  leaf: OnRun;
}

/** One search allowance per rule and storey. A refusal is not evidence that no move exists. */
function moveWork(ctx: LintContext): StoreyAllowance {
  const steps = pairAllowance(ctx.building.planSteps);
  return {
    refused: steps.refused,
    get stop() {
      return steps.stop;
    },
    take(reads) {
      if (steps.stop) return false;
      if (steps.take(pairReads(reads))) return true;
      ctx.skip(steps.stop === "plan-budget" ? "plan-budget" : "hint-budget");
      return false;
    },
  };
}

const doorwayWork = new WeakMap<LintContext, StoreyAllowance>();
export function doorwayAllowance(ctx: LintContext): StoreyAllowance {
  const work = doorwayWork.get(ctx) ?? moveWork(ctx);
  doorwayWork.set(ctx, work);
  return work;
}

const sortReads = (n: number) => n * (1 + Math.ceil(Math.log2(n + 1)));

/**
 * The smallest move of `u` in direction `dir` (towards `seg.b` for +1) that clears every
 * keep-out, or null. Walks the keep-outs it collides with, at most once each, then checks the
 * grid-snapped position (every leaf moved by the same snapped amount); a count, never a time.
 * `land` says where a landing really puts a leaf, and a move of more than `within` is not looked for.
 */
export function clearMove(
  ctx: LintContext,
  u: MoveUnit,
  ks: readonly Keepout[],
  dir: 1 | -1,
  work = doorwayAllowance(ctx),
  land: (to: Landing, leaf: number) => Landing = (to) => to,
  within = Infinity,
): { shift: number; lo: number; hi: number; placed: Placed[] } | null {
  const g = ctx.ir.grid > 0 ? ctx.ir.grid : 1;
  const centre = (l: OnRun): number => (l.lo + l.hi) / 2;
  // The span moves monotonically. After jumping to the far edge of a blocking interval
  // it cannot meet that interval again. Pay for the sort, cursor and bounded walk together.
  if (!work.take(sortReads(ks.length) + 3 * ks.length + 5)) return null;
  const order = [...ks].sort(dir > 0 ? (a, b) => a.lo - b.lo : (a, b) => b.hi - a.hi);
  let cursor = 0;
  let shift = 0;
  for (let step = 0; step <= 2 * ks.length + 4; step++) {
    const lo = u.lo + shift;
    const hi = u.hi + shift;
    let edge: number | undefined;
    while (cursor < order.length) {
      const k = order[cursor]!;
      if (dir > 0 ? k.lo >= hi - EPS : k.hi <= lo + EPS) break;
      cursor++;
      if (!hits(k, lo, hi)) continue;
      edge = dir > 0 ? Math.max(edge ?? -Infinity, k.hi) : Math.min(edge ?? Infinity, k.lo);
    }
    if (edge === undefined) {
      if (shift === 0) return null; // nothing to clear
      const q = Math.ceil(Math.abs(shift) / g - EPS) * g * dir;
      if (Math.abs(q) > within) return null;
      if (!work.take(3 * u.leaves.length + ks.length)) return null;
      const placed: Placed[] = u.leaves.map((leaf, i) => ({
        leaf,
        ...land(landingAt(ctx, leaf, centre(leaf) + q), i),
      }));
      if (placed.some((p) => Number.isNaN(p.s))) return null;
      const d = placed[0]!.s - centre(u.leaves[0]!);
      const nlo = u.lo + d;
      const nhi = u.hi + d;
      // A leaf that snaps by a different amount would pull the pair apart.
      const apart = placed.some((p) => Math.abs(p.s - centre(p.leaf) - d) > EPS);
      if (apart || ks.some((k) => hits(k, nlo, nhi))) {
        shift = q + dir * g;
        continue;
      }
      return { shift: Math.abs(d), lo: nlo, hi: nhi, placed };
    }
    if (!Number.isFinite(edge)) return null; // ran off the end of the run
    shift = edge - (dir > 0 ? u.lo : u.hi);
    if (Math.abs(shift) > within) return null;
  }
  return null;
}

/** Project a junction onto the narrowest face shared by both walls. A partition
 * ending in the outer half of a drum does not reach its inner face. The returned
 * shift is in centreline stations so the move search and warning use the same gap. */
function junctionMeasure(o: OnRun, j: JunctionSpan): { scale: number; shift: number } {
  const arc = o.seg.arc;
  if (!arc || o.el.jambs !== "parallel") return { scale: 1, shift: 0 };
  const rho = Math.max(
    arc.r - o.seg.thickness / 2,
    Math.min(arc.r + o.seg.thickness / 2, distPointToWallSegment(arc.center, j.wall) - j.wall.thickness / 2),
  );
  const scale = rho / arc.r;
  const halfWall = (j.hi - j.lo) / 2;
  const halfDoor = arc.r * Math.asin(Math.min(1, o.el.width / (2 * rho)));
  return { scale, shift: halfWall * (1 / scale - 1) + halfDoor - (o.hi - o.lo) / 2 };
}

function nibAt(o: OnRun, j: Junction, gap: number): number {
  const { scale, shift } = junctionMeasure(o, j);
  return Math.max(0, (gap - shift) * scale);
}

/** The end rule defers to the junction rule for these same two defects. */
function cutsJunction(o: OnRun, j: Junction): boolean {
  const { shift } = junctionMeasure(o, j);
  return j.lo - shift < o.hi - EPS && j.hi + shift > o.lo + EPS;
}

function shortNib(o: OnRun, nib: number, need: number): boolean {
  return nib < need - EPS && !(o.el.kind === "opening" && nib <= FLUSH_MM);
}

/** The nearest meeting-wall face to a span, in mm, and whose it is (for "that leaves N mm"). */
function nearestNib(o: OnRun, lo: number, hi: number, js: readonly Junction[]): { nib: number; j: Junction } | null {
  let best: { nib: number; j: Junction } | null = null;
  for (const j of js) {
    const nib = nibAt(o, j, Math.max(lo - j.hi, j.lo - hi));
    if (best === null || nib < best.nib) best = { nib, j };
  }
  return best;
}

/** The cumulative run position of an along-run coordinate on `seg`, for `on <wall> at`. */
export function wallPosition(ctx: LintContext, seg: WallSegment, s: number): number {
  let acc = 0;
  for (const t of ctx.wallSegs) {
    if (t.wallId !== seg.wallId) continue;
    if (t.index === seg.index) break;
    acc += segmentLength(t);
  }
  return acc + s;
}

/** What a move of some leaves takes with it: see {@link carriedRuns}. */
export interface CarriedRuns {
  /** The leaves whose own position is to be rewritten. The other leaf can be measured from this one. */
  roots: ReadonlySet<Hosted>;
  els: Hosted[];
  /** Where each stands, or null when one cannot be moved along: no move is then quoted. */
  runs: OnRun[] | null;
}

/** The openings measured from `leaves`, directly or through another, on the same host segment.
 * Charge `all` before the call: nothing here is longer. */
export function carriedRuns(ctx: LintContext, leaves: readonly OnRun[], all: readonly OnRun[]): CarriedRuns {
  const mine = new Set(leaves.map((l) => l.el));
  const roots = new Set(mine);
  const els = new Set<Hosted>();
  for (const l of leaves)
    for (const el of carriedBy(ctx, l.el, MAX_COUNTED)) {
      roots.delete(el);
      if (!mine.has(el)) els.add(el);
    }
  if (els.size === 0) return { roots, els: [], runs: [] };
  if (els.size > MAX_CARRIED) return { roots, els: [...els], runs: null };
  const runs = all.filter((p) => els.has(p.el));
  const seg = leaves[0]!.seg;
  // A leaf of a double door whose other leaf stays behind would be pulled out of its pair.
  const together = (p: OnRun) =>
    sameSeg(p.seg, seg) &&
    !all.some((q) => !els.has(q.el) && !mine.has(q.el) && sameSeg(q.seg, seg) && doubleDoor(p.el, q.el));
  return { roots, els: [...els], runs: runs.length === els.size && runs.every(together) ? runs : null };
}

/** The keep-outs of each carried opening in the coordinates of `u`: the moved span of `u` enters one
 * exactly when the carried opening, moved as far, enters the one it came from. */
export function carriedKeepouts(
  ctx: LintContext,
  u: MoveUnit,
  runs: readonly OnRun[],
  all: readonly OnRun[],
  more: (p: OnRun) => readonly Keepout[] = () => [],
): Keepout[] {
  if (runs.length === 0) return [];
  const jsOf = junctionLookup(ctx);
  return runs.flatMap((p) =>
    [...keepouts(ctx, p, { leaves: [p], lo: p.lo, hi: p.hi }, all, jsOf(p)), ...more(p)].map((k) => ({
      lo: k.lo - p.hi + u.hi,
      hi: k.hi - p.lo + u.lo,
    })),
  );
}

/** Do the carried openings, moved by `shift` along `seg`, keep their own runs and rooms? */
export function carriedServe(
  ctx: LintContext,
  seg: WallSegment,
  runs: readonly OnRun[],
  shift: number,
  anchorWidth?: number,
): boolean {
  if (runs.length === 0) return true;
  const u = unitOf(sub(seg.b, seg.a))!;
  const same = servesSame(ctx, true);
  // Each keeps its own rooms, so each is asked alone. Left where it stands, it has none to change.
  return runs.every(
    ({ el }) =>
      staysOnRun(ctx, el, seg, shift, anchorWidth) &&
      (Math.abs(shift) <= EPS || same([{ el, at: { x: el.at.x + shift * u.x, y: el.at.y + shift * u.y } }]) !== null),
  );
}

/** How a hint quotes the opening's new width, or why it quotes none. Narrowing an opening that others are
 * measured from pulls them in, so each is checked where it lands, on the plan's grid. */
function narrowed(
  ctx: LintContext,
  work: StoreyAllowance,
  o: OnRun,
  width: number,
  all: readonly OnRun[],
): { width: number; note: string } {
  if (!o.el._jambAnchor) return { width, note: "" };
  const refused = (els: readonly Hosted[]) => ({
    width: 0,
    note: `Narrowing it also moves ${carriedNames(els)}, measured from its jamb, and no checked width leaves room there. Measure from \`start\` or \`end\` first to narrow it alone.`,
  });
  if (!work.take(3 * all.length)) return { width: 0, note: "" };
  const g = ctx.ir.grid;
  // Each side moves by half the change, and a measured opening must land on the grid.
  const to = g > 0 ? o.el.width - 2 * g * Math.ceil((o.el.width - width) / (2 * g) - EPS) : width;
  const shifts = resizeShifts(ctx, o.el, o.seg, to);
  const { els, runs } = carriedRuns(ctx, [o], all);
  if (els.length === 0) return { width, note: "" };
  if (!(to > 0) || !runs) return refused(els);
  if (!work.take(runs.length * (all.length + 2 * ctx.wallSegs.length + ctx.rooms.length)))
    return { width: 0, note: "" };
  const jsOf = junctionLookup(ctx);
  const still = all.filter((p) => p.el !== o.el && !runs.includes(p));
  const fits = runs.every((p) => {
    const shift = shifts.get(p.el) ?? 0;
    const from = p.el._jamb?.opening;
    const anchor = o.el.id === from || o.el.id === `${p.el._instance}.${from}` ? to : undefined;
    const ks = keepouts(ctx, p, { leaves: [p], lo: p.lo, hi: p.hi }, still, jsOf(p));
    return !ks.some((k) => hits(k, p.lo + shift, p.hi + shift)) && carriedServe(ctx, o.seg, [p], shift, anchor);
  });
  if (!fits) return refused(els);
  const moved = els.filter((el) => shifts.has(el));
  if (moved.length === 0) return { width: to, note: "" };
  return {
    width: to,
    note: ` This also moves ${carriedNames(moved)} ${fmt3(Math.abs(shifts.get(moved[0]!)!))} mm, measured from its jamb; checked clear there too.`,
  };
}

/** Invert only the movement. The hook, gap and run are in the component frame. */
export function movedJamb(ctx: LintContext, el: Hosted, at: Point): string | undefined {
  const r = el._jamb;
  const frame = ctx.frameOf(el);
  if (!r?.editable || !frame || ctx.at(el).file !== undefined) return;
  const [a, b, c, d] = toMatrix(frame);
  const dx = at.x - el.at.x,
    dy = at.y - el.at.y;
  const shift = r.run.vertical ? b * dx + d * dy : a * dx + c * dy;
  // Subtracting the translated points can leave a few ulps on a grid step.
  // Quote only the same local landing we checked, never a different tick.
  const local = r.hook + r.direction * (r.gap + el.width / 2) + shift;
  const grid = ctx.ir.grid;
  const snapped = snapToGrid(local, grid);
  const centre = grid && isDecimal(grid) ? (inDecimals(() => onDecimals(snapped)) ?? snapped) : snapped;
  if (Math.abs(centre - local) > EPS) return;
  if (centre - el.width / 2 < r.run.r0 || centre + el.width / 2 > r.run.r1) return;
  return jambText(r, centre, el.width);
}

/** The source clause that puts `el` at `at` — in the form it was written in. */
function placeClause(ctx: LintContext, o: OnRun, at: Point, along: string | null, coord: typeof mm): string {
  // A relational opening is quoted in its own form, measured from the start of its run
  // (ADR 0028 §5): never the internal name of its host.
  const rel = o.el._relation ? relationalClause(o.el._relation, ctx.rooms, at) : undefined;
  if (rel !== undefined) return rel;
  // A derived host has no id to write (ADR 0028 §3): the clause is then the point.
  return along !== null ? `on ${o.seg.wallId} at ${along}` : `at (${coord(at.x)}, ${coord(at.y)})`;
}

/** The direction word for a move along `seg`: towards the run's end it heads for. */
const towards = (seg: WallSegment, dir: 1 | -1): string => {
  const p = dir > 0 ? seg.b : seg.a;
  return `towards (${mm(p.x)}, ${mm(p.y)})`;
};

/**
 * A quoted move's precondition. Given where each moved leaf lands, it returns what was
 * measured there as a phrase (`still opens between "A" and "B"`), or null for a move not to
 * quote. The hint says exactly that phrase, so it never claims more than the check measured.
 */
type MoveCheck = (moved: ReadonlyArray<{ el: Hosted; at: Point }>) => string | null;

/** The spaces a connection joins, by label: `"A" and "B"`, `the outside and "B"`. */
function joined(ctx: LintContext, between: readonly string[]): string {
  const names = between
    .filter((x) => x !== "")
    .map((id) => {
      if (id === EXTERIOR_NODE) return "the outside";
      const r = ctx.rooms.find((x) => x.id === id);
      // A HINT names a room by its quoted label or, with none, its quoted id (the handle to edit by).
      return r ? `"${ctx.labelOf(r)}"` : "no room";
    });
  if (names.length <= 1) return names[0] ?? "no room";
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]!}`;
}

type Joined = ReturnType<typeof connectorConnection>;
/** What each opening joins where it stands and where a move would put it ({@link servesSame}), read off every
 *  room once per opening and place: an opening of a crowd is hinted at for every pair it is in, and most of
 *  those hints name one place (card RM9.521). */
const joins = new WeakMap<LintContext, Map<Hosted, Map<string, Joined>>>();

/**
 * Does each moved leaf still serve exactly the rooms it serves now, with each side of it in
 * one room? The adjacency precondition every quoted move is held to: a move that clears the
 * junction by carrying a door into a different room is a different plan, not a fix. `settled` also
 * refuses an opening that stands across two rooms now: the move would pick one of them for it.
 */
export function servesSame(ctx: LintContext, settled = false): MoveCheck {
  const key = (b: readonly string[]): string => [...b].sort().join("|");
  const read = joins.get(ctx) ?? new Map<Hosted, Map<string, Joined>>();
  joins.set(ctx, read);
  const joinsAt = (el: Hosted, at: Hosted["at"]): Joined => {
    const byPlace = read.get(el) ?? new Map<string, Joined>();
    read.set(el, byPlace);
    const place = `${at.x},${at.y}`;
    let r = byPlace.get(place);
    if (r === undefined) {
      r = connectorConnection({ ...el, at }, ctx.roomRects, ctx.rules.tolMm);
      byPlace.set(place, r);
    }
    return r;
  };
  return (moved) => {
    let first: readonly string[] | null = null;
    for (const { el, at } of moved) {
      const now = joinsAt(el, el.at);
      if (settled && (now.ambiguous || now.straddles !== undefined)) return null;
      const before = key(now.between);
      const r = joinsAt(el, at);
      if (r.ambiguous || r.straddles !== undefined || key(r.between) !== before) return null;
      first ??= r.between;
    }
    return first ? `still opens between ${joined(ctx, first)}` : null;
  };
}

/** The longest stretch of the run free of every keep-out, among those the span overlaps. */
function widestStretch(o: { lo: number; hi: number }, ks: readonly Keepout[]): number {
  const cuts = ks.map((k) => ({ lo: k.lo, hi: k.hi })).sort((a, b) => a.lo - b.lo || a.hi - b.hi);
  let best = 0;
  let from = -Infinity;
  for (const k of [...cuts, { lo: Infinity, hi: Infinity }]) {
    if (k.lo > from && Number.isFinite(from)) {
      const overlaps = Math.min(k.lo, o.hi) > Math.max(from, o.lo);
      if (overlaps) best = Math.max(best, k.lo - from);
    }
    from = Math.max(from, k.hi);
  }
  return best;
}

/**
 * The checked moves for `o`, as hints: one per direction that has a clearing position, each
 * with the span it lands on, the nib it leaves and the source clause; or, when neither
 * direction has one, the measured stretch of wall that is free and how wide an opening it
 * holds. `check` is the adjacency precondition ({@link servesSame} by default), and its
 * phrase is what the hint says the moved opening does. A double door moves as one: the hint
 * names both leaves and quotes a clause for each.
 */
function moveHints(
  ctx: LintContext,
  work: StoreyAllowance,
  o: OnRun,
  all: readonly OnRun[],
  js: readonly Junction[],
  what: string,
  checkMove?: MoveCheck,
  coord = mm,
): string[] {
  const check = checkMove ?? servesSame(ctx);
  if (!work.take(3 * all.length + js.length + 2 * ctx.wallSegs.length)) return [];
  const u = moveUnit(o, all);
  if (!work.take(all.length * (1 + u.leaves.length))) return [];
  // An opening that others are measured from takes them along: search for a place for all of them.
  const anchored = u.leaves.some((leaf) => leaf.el._jambAnchor);
  const carried = anchored ? carriedRuns(ctx, u.leaves, all) : undefined;
  const runs = carried?.runs ?? [];
  if (runs.length && !work.take(runs.length * (all.length + 2 * ctx.wallSegs.length))) return [];
  const pair = u.leaves.length > 1;
  const subject = pair ? `${what} with its other leaf (one double door)` : what;
  // The other leaf of a double door can be measured from this one: it follows, with no clause to edit.
  const follow = carried ? [...u.leaves.flatMap(({ el }) => (carried.roots.has(el) ? [] : [el])), ...carried.els] : [];
  const still = runs.length ? all.filter((p) => !runs.includes(p)) : all;
  const ks = [
    ...keepouts(ctx, o, u, still, js),
    ...carriedKeepouts(
      ctx,
      u,
      runs,
      still.filter((p) => !u.leaves.includes(p)),
    ),
  ];
  const out: string[] = [];
  let starts: Array<number | null> | undefined;
  /** What `check` says of the leaves at `to`, or null where they or the carried openings lose their rooms or runs. */
  const serve = (to: readonly Landing[], shift: number): string | null => {
    // Both positions read the rooms. The ambiguity check rebuilds the access graph as well.
    if (!work.take(ctx.rooms.length)) return null;
    const rings = ctx.rooms.reduce((n, room) => n + (room.poly?.length ?? 4), 0);
    const connections = (to.length + runs.length) * 2 + (checkMove ? ctx.connectors.length + ctx.openRuns.length : 0);
    if (!work.take(js.length + connections * (1 + rings) + to.length * ctx.wallSegs.length)) return null;
    const result = check(to.map(({ at }, i) => ({ el: u.leaves[i]!.el, at })));
    return result !== null && carriedServe(ctx, o.seg, runs, shift) ? result : null;
  };
  // A leaf measured from the other one has no position to round: it goes as far as that one does.
  const root = carried?.roots.size === 1 ? u.leaves.findIndex(({ el }) => carried.roots.has(el)) : -1;
  for (const dir of carried?.runs === null ? [] : ([-1, 1] as const)) {
    let m = clearMove(ctx, u, ks, dir, work);
    if (work.stop) return out;
    if (!m) continue;
    if (!starts) {
      if (!work.take(u.leaves.reduce((n, leaf) => n + hostReads(ctx, leaf), 0))) return out;
      starts = u.leaves.map((leaf) => hostStart(ctx, leaf));
    }
    const from = starts;
    // Quote whole millimetres only where the opening still clears, and keeps its rooms, once they are
    // written back: else the next whole position beside it that does, or the checked one in full.
    let point = coord;
    let along = mm;
    let asked = false;
    let result: string | null = null;
    if (coord === mm || from.some((start) => start !== null)) {
      const written = (to: Landing, i: number): Landing =>
        coord === mm || from[i] !== null ? quotedLanding(ctx, u.leaves[i]!, to, from[i]!) : to;
      const quoted = (to: Landing, i: number): Landing => {
        if (root < 0 || i === root) return written(to, i);
        const [leaf, r] = [u.leaves[i]!, u.leaves[root]!];
        const exact = landingAt(ctx, r, to.asked + (r.lo + r.hi - leaf.lo - leaf.hi) / 2);
        const q = written(exact, root);
        const at = { x: to.at.x + q.at.x - exact.at.x, y: to.at.y + q.at.y - exact.at.y };
        return { at, s: to.s + q.s - exact.s, asked: to.asked + q.asked - exact.asked };
      };
      const near = m.placed.map(quoted);
      const off = near.map((q, i) => q.s - m!.placed[i]!.s);
      if (off.some((d) => !(Math.abs(d) <= EPS))) {
        if (!work.take(ks.length * off.length)) return out;
        // Leaves rounded by different amounts, along the wall or across it, are no longer one double door.
        const [a, b] = [m.placed[0]!, near[0]!];
        const together = m.placed.every(
          ({ at }, i) =>
            Math.abs(near[i]!.at.x - at.x - b.at.x + a.at.x) <= EPS &&
            Math.abs(near[i]!.at.y - at.y - b.at.y + a.at.y) <= EPS,
        );
        const [lo, hi] = [m.lo + off[0]!, m.hi + off[0]!];
        // The keep-outs of a carried opening are in the coordinates of the whole span.
        const clears = together && !Number.isNaN(lo) && !ks.some((k) => hits(k, lo, hi));
        if (clears) result = serve(near, lo - u.lo);
        else if (together) {
          const moved = Math.abs(a.asked - (a.leaf.lo + a.leaf.hi) / 2);
          const whole = clearMove(ctx, u, ks, dir, work, quoted, moved + 2);
          if (whole) result = serve(whole.placed, whole.lo - u.lo);
          if (whole && result !== null) m = whole;
        }
        if (work.stop) return out;
        if (result === null) point = along = pasted;
        asked = !clears || result === null;
      }
    }
    result ??= serve(m.placed, m.lo - u.lo);
    if (work.stop) return out;
    if (result === null) continue;
    const near = nearestNib(o, m.lo, m.hi, js);
    const leaves =
      near === null
        ? ""
        : `, ${mm(near.nib)} mm from ${near.j.boundary ? "the edge of the nearest open boundary" : "the nearest meeting wall's face"}`;
    let printable = true;
    const clause = (p: Placed, i: number): string => {
      const start = from[i]!;
      const distance = start === null ? null : along(start + (asked ? p.asked : p.s));
      if (!p.leaf.el._jamb) return `\`${placeClause(ctx, p.leaf, p.at, distance, point)}\``;
      const text = movedJamb(ctx, p.leaf.el, p.at);
      if (!text) printable = false;
      return `\`at ${text}\``;
    };
    const edit =
      o.el._instance !== undefined && (!o.el._jamb || pair)
        ? ""
        : pair
          ? ` — ${m.placed.flatMap((p, i) => (!carried || carried.roots.has(p.leaf.el) ? [`${clause(p, i)} for "${p.leaf.el.id}"`] : [])).join(" and ")}`
          : ` — ${clause(m.placed[0]!, 0)}`;
    out.push(
      `Move ${subject} ${mm(m.shift)} mm along the wall ${towards(o.seg, dir)}, to ${runSpan(o.seg, m.lo, m.hi)}${leaves}; that position was checked clear of every junction and opening on the run, and ${pair ? "the pair" : "it"} ${result}${printable ? edit : ""}.${follow.length ? ` This also moves ${carriedNames(follow)} ${mm(m.shift)} mm, measured from its jamb; checked clear there too.` : ""}`,
    );
  }
  if (out.length === 0 && carried?.els.length) {
    out.push(
      `No checked position is quoted for it. Moving ${subject} also moves ${carriedNames(carried.els)}. Measure from \`start\` or \`end\` there first to move it alone.`,
    );
  } else if (out.length === 0) {
    if (!work.take(sortReads(ks.length) + 2 * ks.length)) return [];
    const free = widestStretch(u, ks);
    out.push(
      `No position along this run clears it and still serves the same rooms. ${
        free > 0
          ? `The longest clear stretch of wall it overlaps, after the nibs and mullions, is ${mm(free)} mm, against its ${mm(u.hi - u.lo)} mm span${o.seg.arc ? " along the wall centreline" : ""}.`
          : "No stretch of wall it overlaps is clear once the nibs and mullions are kept."
      } Move it to another wall the same rooms share, or move the wall that meets it.`,
    );
  }
  if (o.el._instance !== undefined)
    out.push("It is drawn by a placed component, so make the move in the component's own frame.");
  return out;
}

/** The id an agent edits by, for the hints. */
const idHint = (ctx: LintContext, el: Hosted): string => {
  const on = wallRef(ctx.ir.walls, el.host ?? { wallId: "" });
  const clause = openingClauseOf(el);
  return clause
    ? `The opening is derived by ${clause} of \`walls from rooms\` (its \`width\` is set there), on ${on}.`
    : `The ${KIND_WORD[el.kind]} is "${el.id}" on ${on}.`;
};

// ─── PS2.1 ─────────────────────────────────────────────────────────────────────────────

/**
 * `W_OPENING_AT_JUNCTION`: an opening — door, window or cased opening — runs into a wall that
 * meets its host, or leaves too short a nib of wall between a jamb and that wall's face.
 *
 * "Meets" covers a tee (a wall ending on the host), a crossing, a host that itself ends on
 * another wall, and a corner. The nib is measured along the run from the jamb to the meeting
 * wall's FACE, and must be at least `max(minJunctionNibMm, host thickness ×
 * junctionNibThicknessRatio)`, 100 mm and half the thickness by default
 * ({@link import("../ruleset.js").LintRuleset.minJunctionNibMm} and
 * {@link import("../ruleset.js").LintRuleset.junctionNibThicknessRatio} have the sources).
 *
 * **Relation to `W_DOOR_NEAR_CORNER`.** That rule already measures a DOOR at a corner (to
 * the corner's centreline point, against the wall's thickness). One defect gets one warning:
 * a door that rule reports is measured here only against tees and crossings. A door it passes
 * is measured at corners too, because on a thin wall one thickness to the corner point leaves
 * less than this rule's nib at the face (a 100 mm partition: 50 mm, against 100). Windows
 * and cased openings, which that rule does not cover, are always measured at corners. Every
 * plan's existing `W_DOOR_NEAR_CORNER` output is unchanged.
 */
export const openingAtJunction: LintRule = {
  name: "opening-at-junction",
  family: "openings",
  layer: "validity",
  category: "suspicious",
  stage: "openings",
  codes: ["W_OPENING_AT_JUNCTION"],
  check(ctx: LintContext): Diagnostic[] {
    const out: Diagnostic[] = [];
    const all = openingsOnRuns(ctx);
    const work = moveWork(ctx);
    const jsOf = junctionLookup(ctx);
    for (const o of all) {
      const js = jsOf(o);
      // A window run to a corner ends on that wall's outer face: the corner is what it says, and
      // only that one wall is excused.
      const corner = o.el.kind === "window" ? o.el._corner : undefined;
      const mine = junctionsFor(ctx, o, js).filter((j) => !corner || !sameSeg(j.wall, corner.other));
      if (mine.length === 0) continue;
      const { need, key: nibKey } = nibOf(ctx, o.seg);
      // A cased opening whose jamb lands FLUSH on a meeting wall's face uses that face as its
      // jamb: there is no sliver of wall to carry anything, because there is no wall there at
      // all (a hall that opens its full width into a room). A door's frame, or a window's,
      // still needs a nib, so only a leaf-less opening is excused, and only at 0 mm.
      const inside = mine.filter((j) => cutsJunction(o, j));
      let left: { j: Junction; nib: number } | null = null;
      let right: { j: Junction; nib: number } | null = null;
      // An opening `open between` DERIVED spans the clear span: each jamb sits on the face of the
      // thickest wall meeting that end of the run. A thinner wall meeting the same end leaves a
      // sliver of the run beside its face, inside the thickest wall's extent: that is the
      // thickest wall's pier, not a nib (ADR 0028 §3, PS3.0 part C).
      const derived = o.el.kind === "opening" && o.el._derived !== undefined;
      const pier = (j: Junction, leftSide: boolean): boolean =>
        derived &&
        mine.some(
          (k) =>
            k !== j &&
            !inside.includes(k) &&
            k.lo <= j.lo + EPS &&
            k.hi >= j.hi - EPS &&
            (leftSide ? Math.abs(k.hi - o.lo) <= FLUSH_MM : Math.abs(k.lo - o.hi) <= FLUSH_MM),
        );
      for (const j of mine) {
        if (inside.includes(j)) continue;
        if (j.hi + junctionMeasure(o, j).shift <= o.lo + EPS) {
          if (pier(j, true)) continue;
          const nib = nibAt(o, j, o.lo - j.hi);
          if (shortNib(o, nib, need) && (!left || nib < left.nib)) left = { j, nib };
        } else {
          if (pier(j, false)) continue;
          const nib = nibAt(o, j, j.lo - o.hi);
          if (shortNib(o, nib, need) && (!right || nib < right.nib)) right = { j, nib };
        }
      }
      if (inside.length === 0 && !left && !right) continue;

      const name = openingName(ctx, o.el);
      const span = runSpan(o.seg, o.lo, o.hi);
      // Every junction reported is an open boundary at a free end: no wall meets this one there,
      // so the whole message says so, and each fact need not.
      const reported = [...inside, ...(left ? [left.j] : []), ...(right ? [right.j] : [])];
      const allFree = reported.every((j) => j.boundary?.freeEnd);
      const freeEndOf = (j: Junction): string => (allFree ? "" : atFreeEnd(j));
      const facts: string[] = [];
      const needs = inside.length > 0 ? undefined : mm(need);
      const readings: Reading[] = [];
      const said = new Set<string>();
      /** Adds a fact with its figures. Two walls that meet this one on a line read alike, and are said once. */
      const say = (fact: string, reading: Reading): boolean => {
        if (said.has(fact)) return false;
        said.add(fact);
        facts.push(fact);
        readings.push(reading);
        return true;
      };
      const met = (j: Junction) => (j.boundary ? OPEN_BOUNDARY : wallOf(ctx.ir.walls, j.wall));
      let [worst, most] = [0, -Infinity];
      for (const j of inside) {
        const { scale, shift } = junctionMeasure(o, j);
        const halfWall = ((j.hi - j.lo) / 2) * (1 / scale - 1);
        const doorShift = shift - halfWall;
        const lo = Math.max(j.lo - halfWall, o.lo - doorShift);
        const hi = Math.min(j.hi + halfWall, o.hi + doorShift);
        const length = (hi - lo) * scale;
        const overlap = mm(length);
        const fact = j.boundary
          ? `${openBoundaryPhrase(j.wall)}${freeEndOf(j) && `${freeEndOf(j)},`} lies inside its span (${span}; it is measured over ${runSpan(o.seg, j.lo, j.hi)}, ${overlap} mm of the opening)`
          : `${wallPhrase(j.wall)} stands inside its span (${span}; that wall occupies ${runSpan(o.seg, j.lo, j.hi)}, ${overlap} mm of the opening)`;
        if (say(fact, { overlap, other: met(j) }) && length > most) [worst, most] = [readings.length - 1, length];
      }
      for (const [side, at] of [
        [left, o.lo],
        [right, o.hi],
      ] as const) {
        if (!side) continue;
        const { j } = side;
        const face = side === left ? j.hi : j.lo;
        const measured = mm(side.nib);
        // Nothing stands inside: the shorter nib decides.
        if (needs !== undefined && side === right && left && right.nib < left.nib) worst = readings.length;
        const from = j.boundary ? `edge of ${openBoundaryPhrase(j.wall)}` : `face of ${wallPhrase(j.wall)}`;
        say(
          `its jamb at ${runCoord(o.seg, at)} is ${measured} mm from the ${from} (at ${runCoord(o.seg, face)})${freeEndOf(j)}`,
          { measured, limit: needs, other: met(j) },
        );
      }
      const reason =
        inside.length > 0
          ? inside.every((j) => j.boundary)
            ? "The wall stops at that boundary, so the opening's frame has no wall to close on there."
            : "A wall standing inside an opening is a pier in it, and the opening's frame has no jamb to close on."
          : `A jamb needs at least ${needs} mm of wall beside it (the larger of ${mm(ctx.rules.minJunctionNibMm)} mm and ${ratioWords(ctx.rules.junctionNibThicknessRatio)} this wall's ${mm(o.seg.thickness)} mm thickness) to carry its frame or lining.`;
      const accept = allFree
        ? "Accept it if the end of the wall is detailed to carry the frame."
        : inside.length > 0
          ? o.el.kind === "window"
            ? "Accept it if the glazing is meant to run past the junction, with the meeting wall stopping on a mullion."
            : o.el.kind === "opening"
              ? "Accept it if the meeting wall is a screen that stops short of the opening's head."
              : null
          : "Accept it if the frame is meant to be fixed into the meeting wall itself (a flush corner detail).";
      const diag: Diagnostic = {
        severity: "warning",
        code: "W_OPENING_AT_JUNCTION",
        ...ctx.at(o.el),
        message: `${cap(name)} ${allFree ? "stands at a free end of its wall" : "meets a wall junction"} — ${facts.join("; ")}. ${reason}`,
        hints: [
          ...(corner
            ? ["A window run to a corner stays at it: make it narrower, or move the wall that meets it."]
            : moveHints(ctx, work, o, all, js, `the ${KIND_WORD[o.el.kind]}`)),
          ...(accept ? [accept] : []),
          idHint(ctx, o.el),
        ],
      };
      citeValues(diag, {
        subject: o.el,
        ...readings[worst],
        ...(readings.length > 1 ? { readings } : {}),
      });
      // RM1.6b: a jamb short of the nib is the ruleset's limb that set `need`; a wall standing
      // inside the span is a fact of the geometry, which no number drives. `nibKey` is the limb
      // `nibOf` took `need` from, read with it, so citing adds no ruleset read.
      out.push(inside.length === 0 ? cite(ctx.rules, nibKey, diag) : diag);
    }
    return out;
  },
};

/** Charge every scan to its storey. Both opening checks keep the same local
 * allowance before drawing on the total shared by all storeys. */
function openingScans(ctx: LintContext, storey: StoreyAllowance) {
  const plan = pairAllowance(ctx.building.planSteps, FREE_PAIR_STEPS * 4 * DIAGNOSTIC_STEPS);
  return {
    take: (n: number) => storey.take(n) && plan.take(n),
    report() {
      const stop = storey.stop ?? plan.stop;
      if (stop) ctx.skip(stop === "budget" ? "opening-budget" : stop);
    },
  };
}

// ─── W_OPENING_PAST_WALL_END ───────────────────────────────────────────────────────────

/** Only the end check follows an opening beyond an arc's sweep. Read its jambs on
 * the same circle and unwrap the station on the side of the nearer endpoint. */
function pastArc(el: Hosted, order: number, seg: WallSegment): OnRun | null {
  const { arc } = seg;
  if (!arc || arcContainsRay(arc, el.at)) return null;
  // Check radial reach separately. Projecting onto the circle keeps the actual
  // thickness for parallel jambs, which are measured at the inner face.
  const radius = Math.hypot(el.at.x - arc.center.x, el.at.y - arc.center.y);
  if (Math.abs(radius - arc.r) > onWallReach(seg.thickness)) return null;
  const turn = 2 * Math.PI;
  const circle = { ...arc, sweep: Math.sign(arc.sweep) * turn };
  const at = openingOnLine(el.at, seg) ?? el.at;
  const span = arcOpeningVoid(circle, at, el.width, seg.thickness, el.jambs, true);
  if (!span) return null;
  const offset = arcParamAt(arc, el.at) === 0 ? turn * arc.r : 0;
  return { el, order, seg, lo: span[0] - offset, hi: span[1] - offset };
}

/** What a reported end of a run is: `free`, where another wall (`joined`) or the wall itself (`turned`) meets
 *  it, or where it stops at an `open between` boundary nothing is built along (`open`). */
type WallEnd = "free" | "joined" | "turned" | "open";

/**
 * What the end is, or null for a continuation, or a turn of the wall that the opening,
 * whose near jamb is `past` beyond the end, does not clear. The probe is a point on
 * the run's line, half the run's thickness and a millimetre past the meeting tolerance out from the
 * end, inside a segment's body (its centreline plus half its thickness): a wall of another
 * thickness carrying on along the line, or one meeting at a slant `junctionSpans` reads as
 * parallel. That far out, a wall folding back on itself at the end (its own body stops there) is
 * not read as one standing past it. Known limit: nor is a gap seen, so a wall that does not meet
 * the end but reaches the probe across a gap reads as standing past it (the header's list). The
 * caller charges one test per wall segment before it runs.
 */
function wallEndKind(
  run: WallSegment,
  owns: (s: WallSegment) => boolean,
  end: "a" | "b",
  all: readonly WallSegment[],
  outside: boolean,
  meetings: ReadonlySet<WallSegment> | undefined,
  open: ReadonlySet<string>,
  past: number,
): WallEnd | null {
  const p = run[end];
  const d = segmentDirAt(run, p);
  const out = (end === "a" ? -1 : 1) * (run.thickness / 2 + MEET_TOL_MM + 1);
  const q = { x: p.x + d.x * out, y: p.y + d.y * out };
  const met = new Set<WallEnd>();
  const meets = (s: WallSegment): unknown =>
    met.add(open.has(s.wallId) ? "open" : s.wallId === run.wallId ? "turned" : "joined");
  meetings?.forEach(meets);
  for (const s of all) {
    if (s.thickness <= 0 || owns(s) || sameSeg(run, s) || meetings?.has(s)) continue;
    // A short return may reach neither host face. Where the opening clears it, the wall or another one
    // can meet the end without leaving a junction span.
    if (outside && distPointToWallSegment(p, s) <= EPS) {
      const turn = Math.abs(cross(d, segmentDirAt(s, p)));
      if (!meetings || turn < PARALLEL_SIN) return null;
      // The wall's own return still standing in the opening: it has not cleared the corner.
      if (s.wallId === run.wallId && !run.arc && past * turn < s.thickness / 2) return null;
      meets(s);
    } else if (distPointToWallSegment(q, s) <= s.thickness / 2 + EPS) return null;
  }
  for (const kind of ["joined", "turned", "open"] as const) if (met.has(kind)) return kind;
  return "free";
}

/** Why an end that is not free is no place for an opening: the first half of the sentence. */
const END_WORDS: Record<Exclude<WallEnd, "free">, string> = {
  joined: "The wall meets another wall there, but",
  turned: "The wall turns there, but",
  open: "The wall stops there at an open boundary, where nothing is built, and",
};

/** What extending the wall at `end` also asks of an opening placed by a distance along that wall (`on <wall>
 *  at 400`): counted from there, it would be carried off with the end. */
function countedFrom(ctx: LintContext, el: Hosted, end: Point, work: StoreyAllowance): string {
  if (el._placement !== "attached" || !el.host || !work.take(ctx.wallSegs.length)) return "";
  const own = ctx.wallSegs.filter((s) => s.wallId === el.host!.wallId);
  const is = (p: Point | undefined): boolean => p !== undefined && Math.hypot(p.x - end.x, p.y - end.y) <= EPS;
  const [first, last] = [is(own[0]?.a), is(own.at(-1)?.b)];
  if (!first && !last) return "";
  const lead = el.kind === "window" ? undefined : el._lead;
  if (!lead) return ", then check where its `on` position puts it";
  return (lead.from === "end" ? last : first)
    ? ", and add the same length to its `on` distance, which is measured from that end"
    : "";
}

/**
 * `W_OPENING_PAST_WALL_END`: a door, window or cased opening past a free end of its
 * straight run ({@link inLineRunOf}) or its host arc. A span wholly beyond an end another wall
 * meets, or the wall's own corner, can also miss the wall entirely. On an arc a centre past such an
 * end is enough: the junction rule has no place on the arc to measure it from. Leave a junction clash or a short nib to
 * `W_OPENING_AT_JUNCTION` (a door at a corner to `W_DOOR_NEAR_CORNER`).
 * A wall meeting the other half of its span is a second defect, reported beside this one;
 * an opening centred on its run but wider than it is `W_OPENING_LONGER_THAN_WALL`'s. A centre beyond an end
 * can still be within the resolver's reach, even with both jambs outside. A more distant centre
 * can have a host too, in which case standalone lint omits the compiler's placement warning.
 * An opening inside its own host segment reads nothing more.
 * **Known limit:** where a wall of another thickness carries the line on past the end (it is
 * no part of the run), the probe finds it standing there and the rule is silent, and no other rule
 * reports the opening running into it. The run and its meeting walls are read once for the lint run
 * (`src/lint/in-line-run.ts`); the free-end probe is charged to `ctx.work.inLineRunTests`, one test
 * per wall segment, before it scans.
 */
export const openingPastWallEnd = {
  name: "opening-past-wall-end",
  family: "openings",
  layer: "validity",
  category: "suspicious",
  stage: "openings",
  codes: ["W_OPENING_PAST_WALL_END"],
  check(ctx: LintContext, storey = storeyAllowance(undefined)): Diagnostic[] {
    const scans = openingScans(ctx, storey);
    const out: Diagnostic[] = [];
    const work = moveWork(ctx);
    let all: OnRun[] | undefined;
    let jsOf: ((o: OnRun) => Junction[]) | undefined;
    const open = openBoundaryIds(ctx.ir.walls);
    for (const [i, el] of ctx.ir.elements.entries()) {
      if ((el.kind !== "door" && el.kind !== "window" && el.kind !== "opening") || !el.host) continue;
      const own = onRun(el, i) ?? pastArc(el, i, el.host);
      if (!own || (own.lo >= -EPS && own.hi <= segmentLength(own.seg) + EPS)) continue;
      const view = inLineRunOf(ctx, el.host);
      const { run } = view;
      const length = segmentLength(run);
      const o = run.arc ? own : onRun(el, i, run);
      if (!o) continue;
      const centre = (o.lo + o.hi) / 2;
      const outside = centre < -EPS ? "a" : centre > length + EPS ? "b" : null;
      if (!outside && el.width > length + EPS) continue;
      const end = outside ?? (o.lo < -EPS ? "a" : o.hi > length + EPS ? "b" : null);
      if (!end) continue;
      const beyond = end === "a" ? o.hi <= EPS : o.lo >= length - EPS;
      // Pay before reading the run, its junctions and the other walls at its end.
      if (!scans.take(ctx.wallSegs.length)) break;
      const js = runJunctions(ctx, view).list;
      if (!scans.take(js.length)) break;
      if (outside) ctx.work.inLineRunTests = (ctx.work.inLineRunTests ?? 0) + js.length;
      const [lo, hi] = end === "a" ? [o.lo, Math.max(0, centre)] : [Math.min(length, centre), o.hi];
      const meetings = beyond || (outside && run.arc) ? new Set<WallSegment>() : undefined;
      const need = beyond && !run.arc && js.length ? nibNeed(ctx, run) : undefined;
      const blocked = js.some((j) => {
        // A junction just inside the end can still leave a short nib. The junction
        // rule has no span to measure beyond an arc's sweep.
        if (need !== undefined) {
          const gap = Math.max(o.lo - j.hi, j.lo - o.hi);
          if (cutsJunction(o, j) || shortNib(o, nibAt(o, j, gap), need)) return true;
        }
        if (j.lo >= hi + MEET_TOL_MM || j.hi <= lo - MEET_TOL_MM) return false;
        if (!meetings) return true;
        meetings.add(j.wall);
        return false;
      });
      if (blocked) continue;
      const at = end === "a" ? 0 : length;
      if (!scans.take(ctx.wallSegs.length)) break;
      ctx.work.inLineRunTests = (ctx.work.inLineRunTests ?? 0) + ctx.wallSegs.length;
      const endKind = wallEndKind(
        run,
        view.owns,
        end,
        ctx.wallSegs,
        !!outside,
        meetings,
        open,
        end === "a" ? -o.hi : o.lo - length,
      );
      if (!endKind) continue;
      if (endKind !== "free" && el.kind === "door" && !run.arc) {
        if (!scans.take(2 * ctx.wallSegs.length)) break;
        if (cornerReported(ctx, own)) continue;
      }
      if (!scans.take(DIAGNOSTIC_STEPS)) break;
      const over = end === "a" ? -o.lo : o.hi - length;
      const kind = KIND_WORD[o.el.kind];
      let moves: string[] = [];
      // A point beyond the sweep has no on-arc position for the move search.
      // Pay for the additional opening and junction lookups before building the lists.
      if (outside && el.width > length + EPS) {
        moves.push(`Move the ${kind} to a longer clear stretch of wall.`);
      } else if (outside && run.arc) {
        moves.push(`Move the ${kind} back onto a clear stretch of the arc.`);
      } else if (!outside || work.take(ctx.ir.elements.length + ctx.wallSegs.length)) {
        all ??= openingsOnRuns(ctx);
        jsOf ??= junctionLookup(ctx);
        const mine = all.find((r) => r.el === el);
        if (mine) {
          // Rounding a checked move to whole millimetres can put its jamb back outside.
          // A centre off the run has no reliable room connection, even with a jamb still on the wall.
          const check = outside ? () => "is back on its wall" : undefined;
          moves = moveHints(ctx, work, mine, all, jsOf(mine), `the ${kind}`, check, outside ? pasted : mm).filter(
            (h) => !h.startsWith("No position along"),
          );
        }
      }
      const max = outside ? 0 : widestAtCentre(o, length, js, ctx.ir.grid);
      if (el._jambAnchor) all ??= openingsOnRuns(ctx);
      const fit = max > 0 && all && el._jambAnchor ? narrowed(ctx, work, own, max, all) : { width: max, note: "" };
      if (outside && !moves.length) moves.push(`Move the ${kind} back along its wall.`);
      const extend = endKind === "free" && (!outside || (!run.arc && el.width <= length + EPS));
      // The new end snaps to the grid, off the axes by up to a step short of the line's own length.
      const step = ctx.ir.grid || 1;
      const slant = ctx.ir.grid > 0 && (!!run.arc || (run.a.x !== run.b.x && run.a.y !== run.b.y));
      const extension = (Math.ceil(over / step - EPS) + (slant ? 1 : 0)) * step;
      const counted = extend && countedFrom(ctx, o.el, run[end], work);
      // Beyond an end there is no doorway on the run from which to name a room.
      const name = outside ? `The ${kind}` : cap(openingName(ctx, o.el));
      const wallEnd = endKind === "free" ? "free end" : "end";
      const why =
        endKind !== "free"
          ? `${END_WORDS[endKind]} ${beyond ? "the opening lies entirely" : "the centre of the opening lies"} beyond the end.`
          : "No wall meets it there, so the opening's frame has nothing to close on past the end, and the drawing cuts no wall there.";
      const identify = !outside || work.take(ctx.ir.walls.length + el.id.length + el.host.wallId.length);
      const residual = over < 0.5 ? undefined : mm(over);
      const found: Diagnostic = {
        severity: "warning",
        code: "W_OPENING_PAST_WALL_END",
        ...ctx.at(o.el),
        // A curve's span past its end has no point on the curve to quote: name the end alone.
        message: `${name} runs ${residual ?? "less than 1"} mm past the ${wallEnd} of its wall at ${runCoord(run, at)}${run.arc ? "" : ` (its span is ${runSpan(run, o.lo, o.hi)})`}. ${why}`,
        hints: [
          ...moves,
          ...(fit.width > 0
            ? [
                `Or use width ${fmt3(fit.width)}${doorSizes(o.el, fit.width)}, the widest that fits at this centre.${fit.note}`,
              ]
            : []),
          ...(max > 0 && fit.width === 0 && fit.note ? [fit.note] : []),
          ...(extend
            ? [
                `Or extend the wall at least ${pasted(extension)} mm past ${runCoord(run, at, pasted)} to carry it${counted || ""}.`,
              ]
            : []),
          ...(identify ? [idHint(ctx, o.el)] : []),
        ],
      };
      out.push(citeValues(found, { subject: o.el, residual, other: wallOf(ctx.ir.walls, el.host) }));
    }
    scans.report();
    return out;
  },
} satisfies LintRule;

// ─── PS2.2 ─────────────────────────────────────────────────────────────────────────────

/** Do two openings sit on one run: one segment, or collinear straight segments of one wall? */
function sameRun(p: WallSegment, q: WallSegment): boolean {
  if (sameSeg(p, q)) return true;
  if (p.wallId !== q.wallId || p.arc || q.arc) return false;
  const u = unitOf(sub(p.b, p.a));
  const v = unitOf(sub(q.b, q.a));
  if (!u || !v || Math.abs(cross(u, v)) >= PARALLEL_SIN) return false;
  return Math.abs(cross(u, sub(q.a, p.a))) <= MEET_TOL_MM;
}

/** Do two openings share one run: {@link sameRun}, or one straight run across walls ({@link inLineRunOf})? */
function onOneRun(ctx: LintContext, p: WallSegment, q: WallSegment): boolean {
  return sameRun(p, q) || sameInLineRun(ctx, p, q);
}

/** How far two openings' spans may differ when read along a run's chord rather than a host's own
 *  line (a run's members may turn by a hair): a candidate pair is then measured exactly. */
const PAIR_SLACK_MM = 2;

/**
 * Bounded work for the opening-overlap check. Return candidates in diagnostic order
 * as `[later, earlier]` indices into `all`.
 */
function overlapCandidates(
  ctx: LintContext,
  all: readonly OnRun[],
  min: number,
  nameOf: (o: OnRun) => string,
  storey: StoreyAllowance,
): Array<[number, number]> {
  const { take, report } = openingScans(ctx, storey);
  const pairs: Array<[number, number]> = [];
  const ordered = () => {
    report();
    return pairs.sort((p, q) => p[0] - q[0] || p[1] - q[1]);
  };
  const words = (o: OnRun) => o.el.id.length + o.seg.wallId.length + nameOf(o).length;
  const add = (p: number, q: number) => {
    if (!take(2 * DIAGNOSTIC_STEPS) || !take(words(all[p]!) + words(all[q]!))) return false;
    pairs.push(p > q ? [p, q] : [q, p]);
    return true;
  };
  const charge = (n: number) => {
    ctx.work.inLineRunTests = (ctx.work.inLineRunTests ?? 0) + n;
  };
  if (!take(4 * all.length)) return ordered();
  charge(all.length);
  const groups = new Map<string, Array<{ i: number; lo: number; hi: number }>>();
  const groupOf: string[] = [];
  for (const [i, o] of all.entries()) {
    const view = inLineRunOf(ctx, o.seg);
    groupOf.push(view.group);
    let lo = o.lo;
    let hi = o.hi;
    if (view.frame) {
      const c = dot(sub(o.el.at, view.frame.origin), view.frame.dir);
      lo = c - o.el.width / 2;
      hi = c + o.el.width / 2;
    }
    // An arc group is a single segment. A radial window can meet a parallel
    // door on it, so allow for the inner radius on either side of a pair.
    const clearance = o.seg.arc ? min / (1 - o.seg.thickness / (2 * o.seg.arc.r)) : min;
    hi += clearance;
    const g = groups.get(view.group);
    if (g) g.push({ i, lo, hi });
    else groups.set(view.group, [{ i, lo, hi }]);
  }
  for (const g of groups.values()) {
    if (g.length < 2) continue;
    const sort = g.length * Math.ceil(Math.log2(g.length + 1));
    if (!take(sort)) return ordered();
    charge(sort);
    g.sort((p, q) => p.lo - q.lo || p.i - q.i);
    let active: typeof g = [];
    for (const x of g) {
      if (!take(active.length + 1)) return ordered();
      active = active.filter((y) => y.hi + PAIR_SLACK_MM > x.lo);
      charge(active.length + 1);
      for (const y of active) if (!add(x.i, y.i)) return ordered();
      active.push(x);
    }
  }
  // One wall's collinear stretches in different runs: the pairwise test `sameRun` always made.
  const byWall = new Map<string, number[]>();
  for (const [i, o] of all.entries()) {
    const w = byWall.get(o.seg.wallId);
    if (w) w.push(i);
    else byWall.set(o.seg.wallId, [i]);
  }
  for (const ids of byWall.values()) {
    if (new Set(ids.map((i) => groupOf[i])).size < 2) continue;
    for (let b = 1; b < ids.length; b++) {
      if (!take(b)) return ordered();
      charge(b);
      for (let a = 0; a < b; a++) {
        const p = ids[a]!;
        const q = ids[b]!;
        const later = all[q]!;
        if (groupOf[p] === groupOf[q] || !sameRun(all[p]!.seg, later.seg)) continue;
        if (!take(1)) return ordered();
        const earlier = alongOf(later, all[p]!);
        if (Math.max(later.lo, earlier.lo) - Math.min(later.hi, earlier.hi) > min + PAIR_SLACK_MM) continue;
        if (!add(p, q)) return ordered();
      }
    }
  }
  return ordered();
}

/** Convert a centreline angle expressed in mm to the narrow face. */
function narrowScale(o: OnRun): number {
  return o.el.jambs === "parallel" && o.seg.arc ? 1 - o.seg.thickness / (2 * o.seg.arc.r) : 1;
}

/** Project the second opening onto the first opening's run. */
function alongOf(p: OnRun, q: OnRun): { lo: number; hi: number } {
  if (sameSeg(p.seg, q.seg)) return { lo: q.lo, hi: q.hi };
  const u = unitOf(sub(p.seg.b, p.seg.a))!;
  const c = dot(sub(q.el.at, p.seg.a), u);
  return { lo: c - q.el.width / 2, hi: c + q.el.width / 2 };
}

/** Are two openings the two leaves of one double door? */
function doubleDoor(p: Hosted, q: Hosted): boolean {
  if (p.kind !== "door" || q.kind !== "door") return false;
  const a = doorSwing(p);
  const b = doorSwing(q);
  return a !== null && b !== null && isDoubleDoorPair(a, b);
}

/**
 * `W_OPENING_OVERLAP`: two openings on one run whose along-run spans intersect, or leave a
 * pier thinner than a mullion (`minMullionMm`) between them. One warning per pair, on the
 * later-declared opening, naming both by the rooms they serve.
 */
export const openingOverlap = {
  name: "opening-overlap",
  family: "openings",
  layer: "validity",
  category: "suspicious",
  stage: "openings",
  codes: ["W_OPENING_OVERLAP"],
  check(ctx: LintContext, storey = storeyAllowance(undefined)): Diagnostic[] {
    const out: Diagnostic[] = [];
    const all = openingsOnRuns(ctx);
    const work = moveWork(ctx);
    const jsOf = junctionLookup(ctx);
    const min = ctx.rules.minMullionMm;
    // An opening's moves are the same for every pair it is in, and openings stacked on one run are
    // in a pair with each of the others: searched once for each wording, then handed back for what
    // the search took, read by read in its order, so the allowance stands where a fresh search would
    // leave it and a refusal part-way gives what that search would have given (card RM9.135).
    const kept = new Map<OnRun, Map<string, { takes: number[]; hints: string[] }>>();
    const movesOf = (o: OnRun, what: string, other: OnRun): string[] => {
      // Moving an anchor keeps every distance to what is measured from it, so it never parts the two.
      if (o.el._jambAnchor) {
        if (carries(ctx, o.el, other.el))
          return [`Moving ${what} also moves ${carriedNames([other.el])}, so these two stay as far apart.`];
      }
      // The junctions are read for every pair, as they were: on a wall drawn as several runs in
      // line that read is counted too (`runJunctionsWithin`), and it comes before the search's own.
      const js = jsOf(o);
      const hit = kept.get(o)?.get(what);
      if (hit) {
        for (let k = 0; k < hit.takes.length; k++) {
          if (work.take(hit.takes[k]!)) continue;
          // Refused at the search's read `k`: the search again, over an allowance that grants what
          // was granted and refuses there, takes nothing more and stops where it would have.
          let asked = 0;
          let stopped = false;
          return moveHints(
            ctx,
            {
              refused: work.refused,
              get stop() {
                return stopped ? work.stop : undefined;
              },
              take() {
                if (stopped || asked++ === k) stopped = true;
                return !stopped;
              },
            },
            o,
            all,
            js,
            what,
          );
        }
        return hit.hints;
      }
      const takes: number[] = [];
      const hints = moveHints(
        ctx,
        {
          refused: work.refused,
          get stop() {
            return work.stop;
          },
          take(reads) {
            takes.push(reads);
            return work.take(reads);
          },
        },
        o,
        all,
        js,
        what,
      );
      if (!work.stop) {
        const mine = kept.get(o) ?? new Map<string, { takes: number[]; hints: string[] }>();
        kept.set(o, mine.set(what, { takes, hints }));
      }
      return hints;
    };
    // Naming an opening reads every room, and an opening of a crowd is in many pairs: once each (card RM9.521).
    const names = new Map<OnRun, string>();
    const nameOf = (o: OnRun): string => {
      let name = names.get(o);
      if (name === undefined) {
        name = openingName(ctx, o.el);
        names.set(o, name);
      }
      return name;
    };
    for (const [j, i] of overlapCandidates(ctx, all, min, nameOf, storey)) {
      const later = all[j]!;
      {
        const earlier = all[i]!;
        if (!onOneRun(ctx, later.seg, earlier.seg)) continue;
        const e = alongOf(later, earlier);
        const overlap =
          Math.min(narrowScale(later), narrowScale(earlier)) * (Math.min(later.hi, e.hi) - Math.max(later.lo, e.lo));
        if (overlap <= EPS && -overlap >= min - EPS) continue;
        // Two hinged leaves closing onto one shared latch jamb are ONE double door, which is how
        // the language draws a pair (`isDoubleDoorPair`, the rule `W_SWING_OBSTRUCTED` exempts).
        if (overlap <= EPS && doubleDoor(later.el, earlier.el)) continue;
        const nameL = nameOf(later);
        const nameE = nameOf(earlier);
        const kL = KIND_WORD[later.el.kind];
        const kE = KIND_WORD[earlier.el.kind];
        const spans = `this ${kL} spans ${runSpan(later.seg, later.lo, later.hi)} and the ${kE} ${runSpan(later.seg, e.lo, e.hi)}`;
        const shared = mm(overlap);
        const [pier, limit] = [mm(-overlap), mm(min)];
        const fact =
          overlap > EPS
            ? `${spans}, so ${shared} mm of wall is claimed by both`
            : `${spans}, leaving ${an(pier)} mm pier between them, under the ${limit} mm of a mullion`;
        const reason =
          overlap > EPS
            ? "Two openings cannot share a length of wall: one cuts through the other's frame."
            : "A pier thinner than a mullion has no room for the two frames that meet on it.";
        const hints = [
          ...(work.stop ? [] : movesOf(later, `this ${kL}`, earlier)),
          ...(work.stop ? [] : movesOf(earlier, `the ${kE}`, later))
            .filter((h) => h.startsWith("Mov"))
            .map((h) => (h.startsWith("Moving") ? h : `Or m${h.slice(1)}`)),
          ...(overlap > EPS
            ? []
            : [
                "Accept it if the two are one framed unit (a door with a sidelight, or windows meeting on a mullion thinner than 100 mm).",
              ]),
          later.seg.wallId === earlier.seg.wallId
            ? `This ${kL} is "${later.el.id}"; the ${kE} is "${earlier.el.id}"; both are on ${wallRef(ctx.ir.walls, later.seg)}.`
            : `This ${kL} is "${later.el.id}" on ${wallRef(ctx.ir.walls, later.seg)}; the ${kE} is "${earlier.el.id}" on ${wallRef(ctx.ir.walls, earlier.seg)}, which carries its line on.`,
        ];
        const diag: Diagnostic = {
          severity: "warning",
          code: "W_OPENING_OVERLAP",
          ...ctx.at(later.el, undefined, earlier.el.id),
          message: `${cap(nameL)} ${overlap > EPS ? "overlaps" : "almost meets"} ${nameE} on ${wallPhrase(later.seg)} — ${fact}. ${reason}`,
          hints,
          // The other opening, which the hints that begin "Or move" are for (RM9.952). Two a loop writes
          // stand at one statement.
          ...(earlier.el.span && (earlier.el.span.start !== later.el.span?.start || earlier.el._file !== later.el._file)
            ? { relatedSpans: [{ ...ctx.at(earlier.el), span: earlier.el.span, message: `the other ${kE}` }] }
            : {}),
        };
        const reading = overlap > EPS ? { overlap: shared } : { measured: pier, limit };
        citeValues(diag, { subject: later.el, ...reading, other: earlier.el });
        // A pier under a mullion is the ruleset's `minMullionMm`; an overlap is geometry alone.
        out.push(overlap > EPS ? diag : cite(ctx.rules, "minMullionMm", diag));
      }
    }
    return out;
  },
} satisfies LintRule;

// ─── PS2.3 ─────────────────────────────────────────────────────────────────────────────

/**
 * Does a straddling connector really open onto two rooms on one face? At least two rooms
 * must each cover `max(minStraddleCoverMm, host thickness × junctionNibThicknessRatio)` of
 * that face's clear span (the access graph's `cover`), net of the body of every wall meeting
 * the host there. Less than that is a jamb set against a meeting wall, which is
 * `W_OPENING_AT_JUNCTION`'s report ({@link import("../ruleset.js").LintRuleset.minStraddleCoverMm}).
 */
function straddlesRooms(
  ctx: LintContext,
  o: OnRun,
  faces: readonly [FaceReading, FaceReading],
  js: readonly Junction[],
): boolean {
  const need = Math.max(ctx.rules.minStraddleCoverMm, o.seg.thickness * ctx.rules.junctionNibThicknessRatio);
  const w = o.el.width;
  // The clear span's probe path, as `connectorFaces` lays it: inset from both jambs.
  const half = Math.max(0, w / 2 - Math.min(JAMB_PROBE_INSET_MM, w / 4));
  const mid = (o.lo + o.hi) / 2;
  const cuts = js
    .map((j) => ({ lo: Math.max(j.lo - mid, -half), hi: Math.min(j.hi - mid, half) }))
    .filter((b) => b.hi > b.lo + EPS)
    .sort((a, b) => a.lo - b.lo);
  const bodies: Keepout[] = [];
  for (const b of cuts) {
    const last = bodies[bodies.length - 1];
    if (last && b.lo <= last.hi) last.hi = Math.max(last.hi, b.hi);
    else bodies.push({ ...b });
  }
  return ([0, 1] as const).some((i) => {
    const side = i === 0 ? "minus" : "plus";
    const rooms = faces[i].cover.filter((x) => {
      const box = ctx.roomRects.get(x.id);
      const body = box
        ? bodies.reduce((a, b) => a + faceLengthInRoom(o.seg, o.el.at, b.lo, b.hi, side, box, ctx.rules.tolMm), 0)
        : 0;
      return x.mm - body >= need - EPS;
    });
    return rooms.length >= 2;
  });
}

/**
 * `W_CONNECTOR_AMBIGUOUS`: a door or cased opening whose access edge cannot name the two
 * spaces it joins — the edge is `ambiguous` (three or more rooms at its point, and the face
 * probe cannot decide), or a face of its host has more than one room along the connector's
 * clear span (`straddles`) by at least a jamb's nib, net of the meeting wall's body
 * ({@link straddlesRooms}). The message names the rooms on each side by label; ids are in
 * the hints.
 */
export const connectorAmbiguous: LintRule = {
  name: "connector-ambiguous",
  family: "openings",
  layer: "validity",
  category: "suspicious",
  stage: "openings",
  codes: ["W_CONNECTOR_AMBIGUOUS"],
  check(ctx: LintContext): Diagnostic[] {
    const out: Diagnostic[] = [];
    const edges = new Map(ctx.access().edges.flatMap((e) => edgeIds(e).map((id) => [id, e] as const)));
    const all = openingsOnRuns(ctx);
    const work = moveWork(ctx);
    const jsOf = junctionLookup(ctx);
    const label = (id: string): string => {
      const r = ctx.rooms.find((x) => x.id === id);
      return r ? ctx.nameOf(r) : "outside";
    };
    const listWith =
      (name: (id: string) => string) =>
      (ids: readonly string[]): string =>
        ids.length <= 1
          ? ids.map(name).join("")
          : `${ids.slice(0, -1).map(name).join(", ")} and ${name(ids[ids.length - 1]!)}`;
    const list = listWith(label);
    // The same for a hint, which names a room by its label or its id.
    const hlist = listWith((id) => {
      const r = ctx.rooms.find((x) => x.id === id);
      return r ? `"${ctx.labelOf(r)}"` : "outside";
    });
    ctx.connectors.forEach((c) => {
      const e = edges.get(c.id);
      if (!e) return;
      if (!e.ambiguous && !e.straddles) return;
      const probed = connectorFaces(c, ctx.roomRects, undefined, ctx.rules.tolMm);
      if (!probed || !c.host) return;
      const touching = roomsAtPoint(c.at, ctx.roomRects, ctx.rules.tolMm);
      const faces = withShallowRooms(c, probed, touching, ctx.roomRects, ctx.rules.tolMm);
      const o = all.find((x) => x.el === c);
      const js = o ? jsOf(o) : [];
      if (!e.ambiguous && o && !straddlesRooms(ctx, o, faces, js)) return;
      const word = KIND_WORD[c.kind];
      const exteriorHost = c.host.category === "exterior";
      // Which face is the outside one, when one face holds no room behind an exterior wall.
      const isOuter = (i: 0 | 1): boolean =>
        exteriorHost && faces[i].cover.length === 0 && faces[i].holders.length === 0;
      const sideName = (i: 0 | 1): string =>
        isOuter(i)
          ? "its outer side"
          : isOuter(i === 0 ? 1 : 0)
            ? "its inner side"
            : i === 0
              ? "one side"
              : "the other side";
      const sides: string[] = [];
      const readings: Reading[] = [];
      for (const i of [0, 1] as const) {
        const f = faces[i];
        const nm = sideName(i);
        // A room shallower than the wall holds the centre with no part of the probed span on it: it is what
        // the door opens into, whatever deeper rooms stand beside it.
        const unseen = f.holders.some((id) => f.cover.every((x) => x.id !== id));
        // An outer side holds no room, so it has no reading.
        const side = isOuter(i === 0 ? 1 : 0) ? "inner" : i === 0 ? "one" : "other";
        if (f.cover.length > 1 && !unseen) {
          const spans = f.cover.map((x) => {
            const measured = mm(x.mm);
            readings.push({ measured, side, other: { kind: "room", id: x.id, among: ctx.rooms } });
            return `${label(x.id)} (${measured} mm)`;
          });
          sides.push(`${nm} spans ${spans.join(" and ")}`);
        } else if (f.holders.length > 1) {
          sides.push(`${nm} is centred on the boundary between ${list(f.holders)}`);
        } else if (f.cover.length === 1 && !unseen) {
          sides.push(`${nm} opens into ${label(f.cover[0]!.id)}`);
        } else if (f.holders.length === 1) {
          sides.push(`${nm} opens into ${label(f.holders[0]!)}`);
        } else {
          sides.push(isOuter(i) ? `${nm} is outside` : `${nm} opens onto no room`);
        }
      }
      const reading = e.ambiguous
        ? "so the plan does not say which two spaces it joins and the access graph leaves it out of every route"
        : `so which room it opens into is a guess (the access graph reads it as between ${list(e.between.filter((x) => x !== ""))})`;
      // A move is quoted only when the moved connector reads one room per face, is not
      // ambiguous, joins only rooms it touches now, and leaves no room unreachable that the
      // access graph reaches today (moving a straddling door wholly onto one room can take
      // the only way into the other with it).
      const near = new Set<string>([
        EXTERIOR_NODE,
        ...faces.flatMap((f) => [...f.holders, ...f.cover.map((x) => x.id)]),
      ]);
      const reachedNow = reached(ctx.access());
      const checkMove: MoveCheck = (moved) => {
        let mineAfter: readonly string[] | null = null;
        for (const { el, at } of moved) {
          const r = connectorConnection({ ...el, at }, ctx.roomRects, ctx.rules.tolMm);
          if (r.ambiguous || r.straddles !== undefined || !r.between.every((x) => near.has(x))) return null;
          if (el === c) mineAfter = r.between;
        }
        const move = <T extends { id: string }>(xs: readonly T[]): T[] =>
          xs.map((x) => {
            const m = moved.find((y) => y.el.id === x.id);
            return m ? { ...x, at: m.at } : x;
          });
        const after = reached(
          buildDoorAccessGraph(
            ctx.rooms,
            move(ctx.doors),
            ctx.rules.tolMm,
            undefined,
            move(ctx.openings),
            ctx.openRuns,
            storeyGroundOf(ctx.ir),
          ),
        );
        if (![...reachedNow].every((id) => after.has(id))) return null;
        return mineAfter ? `then opens between ${joined(ctx, mineAfter)}` : null;
      };
      const moves = o ? moveHints(ctx, work, o, all, js, `the ${word}`, checkMove) : [];
      const wallInside = o !== undefined && junctionsFor(ctx, o, js).some((j) => j.lo < o.hi && j.hi > o.lo);
      const straddled = e.straddles ?? [];
      const hints = [
        ...moves.filter((h) => h.startsWith("Move")),
        ...(work.stop || moves.some((h) => h.startsWith("Move"))
          ? []
          : [
              `No checked position along this wall puts each side of the ${word} in one room. Move it to a wall two rooms share, or move the walls that meet it.`,
            ]),
        ...(!e.ambiguous && !wallInside && straddled.length > 1
          ? [
              `Accept it if ${hlist(straddled)} are one open space with no wall between them, so the ${word} serves both.`,
            ]
          : []),
        `The ${word} is "${c.id}" on ${wallRef(ctx.ir.walls, c.host)}${straddled.length ? `; its span covers rooms ${straddled.map((x) => `"${x}"`).join(", ")}` : ""}.`,
      ];
      // RM1.6b: no `rule`. The `ambiguous` reading is the access graph's, a fact of the geometry
      // that no ruleset number drives. On a straddle, `minStraddleCoverMm` (or the host's
      // thickness × `junctionNibThicknessRatio`) only says how much of a room's span counts as
      // being in it, a floor that keeps slivers out, like the tolerances, which carry no `rule`;
      // what the warning reports is that two rooms share one side, not a short measure.
      const found: Diagnostic = {
        severity: "warning",
        code: "W_CONNECTOR_AMBIGUOUS",
        ...ctx.at(c),
        message: `${cap(`the ${word} on ${wallPhrase(c.host)}`)} does not join two rooms cleanly — ${sides.join(", and ")}, ${reading}. A doorway joins exactly two spaces, and each side of it should lie in one of them.`,
        hints,
      };
      out.push(citeValues(found, { subject: c, ...(readings.length > 0 ? { readings } : {}) }));
    });
    return out;
  },
};
