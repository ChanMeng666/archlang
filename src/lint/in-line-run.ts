/**
 * The straight run a wall segment belongs to: the opening rules (`src/lint/rules/openings.ts`) and
 * `W_DOOR_NEAR_CORNER` (`src/lint/rules/doors.ts`) read an opening against the whole of it, so a
 * wall meeting the line past an in-line vertex, or past the joint where another wall carries the
 * line on, is seen from either side. A leaf of `src/lint/`, so both rule modules share it without
 * importing each other.
 *
 * ## A run
 *
 * Two straight segments JOIN when an end of one lies within {@link MEET_TOL_MM} of an end of the
 * other, the second leaves that joint within 5 degrees of straight on (`PARALLEL_SIN`, the angle
 * `isCorner` and `W_DOOR_NEAR_CORNER` read a carried-on wall by), and the two have one thickness.
 * The test is the same from either segment, so every member of a run reads the same run. A run is
 * a connected set of joined segments whose every end lies within {@link MEET_TOL_MM} of the chord
 * between its two extreme ends; a set that bends further than that is no straight run, and each
 * of its segments stands alone. A curve, a segment with no body or length, and an `open between`
 * boundary voided over its whole span (nothing built) join nothing.
 *
 * A wall of another thickness carrying the line on is not part of the run: an opening's cut is a
 * rectangle of its host's thickness, so it takes a thinner wall's body through only on the thicker
 * side, and it would take only a groove out of a thicker one. Neither is one wall. Known limit: the
 * rules then read the run as ending at that joint, so a wall meeting the line past it is not seen
 * from the host, and an opening crossing into a thinner wall is measured against the host's run
 * alone (`src/lint/rules/openings.ts`' header lists both, measured).
 *
 * ## Bounded
 *
 * Every scan is charged to `ctx.work.inLineRunTests` before it runs (`src/lint/work.ts`), and its
 * result memoised per storey for the whole lint run: the end index once (one test per wall
 * segment), each run once (one test per index entry it reads), each run's meeting walls once per
 * direction (one test per wall segment, and the sort), and each opening's reach into them by a
 * binary search (one test per probe and per junction it reads). Pure and deterministic: segments
 * in storey order.
 */

import type { Point } from "../ast.js";
import { segmentLength, type WallSegment } from "../geometry.js";
import {
  type JunctionSpan,
  MEET_TOL_MM,
  openBoundaryIds,
  PARALLEL_SIN,
  standingJunctionSpans,
  unitOf,
} from "../opening-junctions.js";
import type { LintContext } from "./context.js";
import { isCorner } from "../corner-nib.js";
import { wallEndsOf } from "../ir/side-tables.js";
import { arcExtremes } from "../geometry/arc.js";
import { boxesMeet, type GridBox } from "../geometry/grid-index.js";
import { bodyReads, TANGENT_SLACK_MM, type WallBody, wallBodies, wallBodySpans } from "../wall-bodies.js";
import { maxOf, minOf } from "../many.js";
import { pairReads } from "./pair-steps.js";
import { pairAllowance, type StoreyAllowance } from "./storey-allowance.js";

/** Float dust on whole-millimetre geometry. */
const EPS = 1e-6;

const dot = (a: Point, b: Point): number => a.x * b.x + a.y * b.y;
const cross = (a: Point, b: Point): number => a.x * b.y - a.y * b.x;
const sub = (a: Point, b: Point): Point => ({ x: a.x - b.x, y: a.y - b.y });
const segKey = (s: WallSegment): string => `${s.wallId}#${s.index}`;
const log2Ceil = (n: number): number => Math.ceil(Math.log2(n + 1));

/** A meeting wall's footprint on a run, with the run end it meets when that end is a corner. */
export interface RunJunction extends JunctionSpan {
  corner: "a" | "b" | null;
}

/** One straight run, shared by its members. */
interface Run {
  /** The run's two extreme ends, in storey order of discovery: `ends[0]` lies first along `dir`. */
  ends: readonly [Point, Point];
  dir: Point;
  members: readonly WallSegment[];
  keys: ReadonlySet<string>;
}

/** A host segment's view of its run: the run as a segment in the HOST's own direction, keeping
 *  the host's wall id and index, and where the host starts along it. */
export interface InLineView {
  run: WallSegment;
  /** `host.a`'s distance along `run` from `run.a`: a run coordinate minus this is a host one. */
  offset: number;
  members: readonly WallSegment[];
  /** Whether a segment is one of this run's members (the host alone for a lone segment). */
  owns: (s: WallSegment) => boolean;
  /** One id per run and direction, shared by every member drawn that way; null for a lone segment. */
  key: string | null;
  /** One id per run whatever the direction (a lone segment's own id), and the run's own frame to
   *  read a point along it by (null for a lone segment, which reads its own). */
  group: string;
  frame: { origin: Point; dir: Point } | null;
}

interface Memo {
  open: ReadonlySet<string>;
  index: Map<string, Array<{ s: WallSegment; end: "a" | "b" }>> | null;
  /** Each segment's place in storey order, built with the index. */
  order: Map<string, number> | null;
  runOf: Map<string, Run | null>;
  views: Map<string, InLineView>;
  junctions: Map<string, { list: RunJunction[]; maxSpan: number }>;
  /** The walls {@link spansOn} reads besides, listed once, and what the reads may take. */
  bodies: BodyIndex | null;
  steps: StoreyAllowance;
  /** The plain comparisons paid for so far ({@link payReads}). */
  reads: number;
}

const MEMOS = new WeakMap<readonly WallSegment[], Memo>();

function memoOf(ctx: LintContext): Memo {
  let m = MEMOS.get(ctx.wallSegs);
  if (!m) {
    m = {
      open: openBoundaryIds(ctx.ir.walls),
      index: null,
      order: null,
      runOf: new Map(),
      views: new Map(),
      junctions: new Map(),
      bodies: null,
      steps: pairAllowance(ctx.building.planSteps),
      reads: 0,
    };
    MEMOS.set(ctx.wallSegs, m);
  }
  return m;
}

const charge = (ctx: LintContext, n: number): void => {
  ctx.work.inLineRunTests = (ctx.work.inLineRunTests ?? 0) + n;
};

/** Can this segment join another at all? */
const joinable = (s: WallSegment, open: ReadonlySet<string>): boolean =>
  !s.arc && s.thickness > 0 && !open.has(s.wallId) && segmentLength(s) > 0;

const cellKey = (x: number, y: number): string => `${x},${y}`;

/** Every joinable segment end, by the whole-millimetre cell it lies in, and every segment's place
 *  in storey order: one pass over the storey's segments, charged once. */
function endIndex(ctx: LintContext, m: Memo): NonNullable<Memo["index"]> {
  if (m.index) return m.index;
  charge(ctx, ctx.wallSegs.length);
  const index: NonNullable<Memo["index"]> = new Map();
  const order = new Map<string, number>();
  for (const [i, s] of ctx.wallSegs.entries()) {
    order.set(segKey(s), i);
    if (!joinable(s, m.open)) continue;
    for (const end of ["a", "b"] as const) {
      const k = cellKey(Math.floor(s[end].x), Math.floor(s[end].y));
      const bucket = index.get(k);
      if (bucket) bucket.push({ s, end });
      else index.set(k, [{ s, end }]);
    }
  }
  m.index = index;
  m.order = order;
  return index;
}

/** The direction from `end` into the segment. */
const into = (s: WallSegment, end: "a" | "b"): Point =>
  unitOf(end === "a" ? sub(s.b, s.a) : sub(s.a, s.b)) ?? { x: 0, y: 0 };

/** The run `host` belongs to, or null when it stands alone; built once per run. */
function runOf(ctx: LintContext, host: WallSegment): Run | null {
  const m = memoOf(ctx);
  const k = segKey(host);
  if (m.runOf.has(k)) return m.runOf.get(k)!;
  if (!joinable(host, m.open)) {
    m.runOf.set(k, null);
    return null;
  }
  const index = endIndex(ctx, m);
  const members: WallSegment[] = [host];
  const keys = new Set([k]);
  for (let i = 0; i < members.length; i++) {
    const s = members[i]!;
    for (const end of ["a", "b"] as const) {
      const p = s[end];
      // Leaving `s` at this end, straight on.
      const out = into(s, end);
      const on = { x: -out.x, y: -out.y };
      const cx = Math.floor(p.x);
      const cy = Math.floor(p.y);
      for (let dx = -1; dx <= 1; dx++) {
        for (let dy = -1; dy <= 1; dy++) {
          const bucket = index.get(cellKey(cx + dx, cy + dy));
          if (!bucket) continue;
          charge(ctx, bucket.length);
          for (const { s: q, end: qe } of bucket) {
            if (keys.has(segKey(q)) || Math.abs(q.thickness - s.thickness) > EPS) continue;
            if (Math.hypot(q[qe].x - p.x, q[qe].y - p.y) > MEET_TOL_MM) continue;
            const d = into(q, qe);
            if (dot(on, d) <= 0 || Math.abs(cross(on, d)) > PARALLEL_SIN) continue;
            keys.add(segKey(q));
            members.push(q);
          }
        }
      }
    }
  }
  let run: Run | null = null;
  if (members.length > 1) {
    charge(ctx, 2 * members.length);
    // Storey order (built with the index), so the run is the same whichever member found it.
    const order = m.order!;
    members.sort((p, q) => order.get(segKey(p))! - order.get(segKey(q))!);
    const ref = members[0]!;
    const u = unitOf(sub(ref.b, ref.a))!;
    let lo: { t: number; p: Point } | null = null;
    let hi: { t: number; p: Point } | null = null;
    for (const s of members) {
      for (const p of [s.a, s.b]) {
        const t = dot(sub(p, ref.a), u);
        if (!lo || t < lo.t) lo = { t, p };
        if (!hi || t > hi.t) hi = { t, p };
      }
    }
    const dir = unitOf(sub(hi!.p, lo!.p));
    const straight =
      dir !== null && members.every((s) => [s.a, s.b].every((p) => Math.abs(cross(dir, sub(p, lo!.p))) <= MEET_TOL_MM));
    if (straight) run = { ends: [lo!.p, hi!.p], dir: dir!, members, keys };
  }
  for (const s of members) m.runOf.set(segKey(s), run);
  return run;
}

/**
 * `host`'s straight run ({@link Run}), as {@link InLineView}. A lone segment is its own run. Memoised
 * per storey for the lint run; a miss charges the scans it makes, a hit charges nothing.
 */
export function inLineRunOf(ctx: LintContext, host: WallSegment): InLineView {
  const m = memoOf(ctx);
  const k = segKey(host);
  const hit = m.views.get(k);
  if (hit) return hit;
  const run = runOf(ctx, host);
  let view: InLineView;
  if (!run) {
    view = {
      run: host,
      offset: 0,
      members: [host],
      owns: (s) => s === host || segKey(s) === k,
      key: null,
      group: k,
      frame: null,
    };
  } else {
    const forward = dot(sub(host.b, host.a), run.dir) > 0;
    const [a, b] = forward ? run.ends : [run.ends[1], run.ends[0]];
    const u = unitOf(sub(b, a))!;
    const keys = run.keys;
    view = {
      run: { ...host, a, b },
      offset: dot(sub(host.a, a), u),
      members: run.members,
      owns: (s) => keys.has(segKey(s)),
      key: `${a.x},${a.y}>${b.x},${b.y}`,
      group: `${run.ends[0].x},${run.ends[0].y}>${run.ends[1].x},${run.ends[1].y}`,
      frame: { origin: run.ends[0], dir: run.dir },
    };
  }
  m.views.set(k, view);
  return view;
}

/** Are two segments on one straight run (the same segment included)? */
export function sameInLineRun(ctx: LintContext, p: WallSegment, q: WallSegment): boolean {
  if (segKey(p) === segKey(q)) return true;
  return inLineRunOf(ctx, p).owns(q);
}

/** The run end a meeting wall touches, when that end is a corner of the run (`isCorner`, charged
 *  one test per wall segment when it runs). */
function runCornerEnd(ctx: LintContext, view: InLineView, { wall: w, meets }: JunctionSpan): "a" | "b" | null {
  const r = view.run;
  const tol = Math.max(1, r.thickness / 2);
  for (const end of ["a", "b"] as const) {
    const p = r[end];
    if (!(meets ? [meets] : [w.a, w.b]).some((q) => Math.hypot(q.x - p.x, q.y - p.y) <= tol)) continue;
    charge(ctx, ctx.wallSegs.length);
    if (isCorner(r, end, ctx.wallSegs, view.owns)) return end;
  }
  return null;
}

const NOTHING_OPEN: ReadonlySet<string> = new Set();

/** One of the listed bodies and the box it can stand in a run from: its capped ends, or a whole curve. */
interface BodyEntry {
  /** Its place in the list, which is the order the footprints are found in. */
  at: number;
  body: WallBody;
  box: GridBox;
}

/** One way through the bodies: in order of where their boxes start along an axis, and the longest box on it. */
interface BodyOrder {
  by: readonly BodyEntry[];
  longest: number;
}

interface BodyIndex {
  entries: readonly BodyEntry[];
  /** The curves, by their segment: one named in a run's spans is asked about wherever its box is. */
  curves: ReadonlyMap<string, BodyEntry>;
  /** Sorted when first asked for. */
  x: BodyOrder | null;
  y: BodyOrder | null;
}

/** Pay for `n` more plain comparisons before they are made, 14 to a step over the whole storey ({@link pairReads}). */
function payReads(m: Memo, n: number): boolean {
  const due = pairReads(m.reads + n) - pairReads(m.reads);
  if (due > 0 && !m.steps.take(due)) return false;
  m.reads += n;
  return true;
}

const boxOf = (points: readonly Point[], by: number): GridBox => ({
  minX: minOf(points.map((p) => p.x)) - by,
  minY: minOf(points.map((p) => p.y)) - by,
  maxX: maxOf(points.map((p) => p.x)) + by,
  maxY: maxOf(points.map((p) => p.y)) + by,
});

/** A cap's outline lies within a wall's thickness and a half of its end, whichever way the wall turns. */
function indexed(list: readonly WallBody[]): BodyIndex {
  const entries = list.map((body, at): BodyEntry => {
    const { s, cap } = body;
    const points = s.arc ? arcExtremes(s.arc) : [...(cap.a ? [s.a] : []), ...(cap.b ? [s.b] : [])];
    return { at, body, box: boxOf(points, 2 * s.thickness) };
  });
  const curves = new Map(entries.filter((e) => e.body.s.arc).map((e) => [segKey(e.body.s), e]));
  return { entries, curves, x: null, y: null };
}

/**
 * The bodies that can add a footprint to `host`'s run or take one of `spans` away, in the list's order, or null past
 * the allowance: those whose box meets the run's own, and every curve that `spans` names (a tangent reads a curve
 * that stands past the run's end). The order along the run's short side is bisected to where a box can first reach
 * the run, and read from there until one starts past it. Paid one read a probe and one a body read.
 */
function bodiesNear(
  m: Memo,
  index: BodyIndex,
  host: WallSegment,
  spans: readonly JunctionSpan[],
): readonly WallBody[] | null {
  const box = boxOf([host.a, host.b], host.thickness + 2 * (TANGENT_SLACK_MM + MEET_TOL_MM));
  const across = box.maxX - box.minX < box.maxY - box.minY ? "x" : "y";
  const [min, max] = across === "x" ? (["minX", "maxX"] as const) : (["minY", "maxY"] as const);
  const n = index.entries.length;
  if (!index[across]) {
    if (!payReads(m, n * (1 + log2Ceil(n)))) return null;
    const by = [...index.entries].sort((p, q) => p.box[min] - q.box[min] || p.at - q.at);
    index[across] = { by, longest: by.reduce((w, e) => Math.max(w, e.box[max] - e.box[min]), 0) };
  }
  const { by, longest } = index[across];
  if (!payReads(m, log2Ceil(n) + spans.length)) return null;
  const from = box[min] - longest;
  let a = 0;
  let b = n;
  while (a < b) {
    const mid = (a + b) >> 1;
    if (by[mid]!.box[min] < from) a = mid + 1;
    else b = mid;
  }
  const near = new Set<BodyEntry>();
  for (let i = a; i < n; i++) {
    if (!payReads(m, 1)) return null;
    const e = by[i]!;
    if (e.box[min] > box[max]) break;
    if (boxesMeet(e.box, box)) near.add(e);
  }
  for (const { wall } of spans) {
    const curve = wall.arc && index.curves.get(segKey(wall));
    if (curve) near.add(curve);
  }
  if (!payReads(m, near.size * log2Ceil(near.size))) return null;
  return [...near].sort((p, q) => p.at - q.at).map((e) => e.body);
}

/**
 * Every wall standing in `host`'s run: `standingJunctionSpans`, and the wall ends and curves it does not read
 * (`src/wall-bodies.ts`), of which it reads those near the run ({@link bodiesNear}). Past a storey's first steps
 * (`FREE_PAIR_STEPS`) those reads are charged to an allowance of its own and to the plan's total before they are
 * made. Past either the run keeps the first reading, and the rule files `opening-budget` or `plan-budget`.
 */
export function spansOn(ctx: LintContext, host: WallSegment, everyWall: boolean): JunctionSpan[] {
  const m = memoOf(ctx);
  const spans = standingJunctionSpans(host, ctx.wallSegs, everyWall ? NOTHING_OPEN : m.open);
  if (host.arc) return spans;
  const stopped = (): JunctionSpan[] => {
    ctx.skip(m.steps.stop === "plan-budget" ? "plan-budget" : "opening-budget", undefined, undefined, undefined, true);
    return spans;
  };
  if (!m.bodies) {
    if (!payReads(m, 4 * ctx.wallSegs.length)) return stopped();
    const walls = new Map(ctx.ir.walls.map((w) => [w.id, w]));
    const list = wallBodies(ctx.wallSegs, m.open, (id, which) => {
      const w = walls.get(id)!;
      return !w.closed && !wallEndsOf(w)?.[which];
    });
    m.bodies = indexed(list);
  }
  if (m.bodies.entries.length === 0) return spans;
  const near = bodiesNear(m, m.bodies, host, spans);
  if (!near || !payReads(m, bodyReads(near))) return stopped();
  return wallBodySpans(host, near, spans);
}

/**
 * Every wall meeting `view`'s run ({@link spansOn}), in the run's coordinates from
 * `view.run.a`, sorted by where each starts, with the run corner each one meets. `everyWall` keeps
 * the `open between` boundaries too (an opening such a clause derived, `junctionLookup`). Read once
 * per run, direction and reading for the lint run; charged one test per wall segment for the scan
 * and per junction for the sort before the work.
 */
export function runJunctions(
  ctx: LintContext,
  view: InLineView,
  everyWall = false,
): { list: readonly RunJunction[]; maxSpan: number } {
  const m = memoOf(ctx);
  const k = `${view.key ?? segKey(view.run)}|${everyWall}`;
  const hit = m.junctions.get(k);
  if (hit) return hit;
  charge(ctx, ctx.wallSegs.length);
  const spans = spansOn(ctx, view.run, everyWall);
  charge(ctx, spans.length * (1 + log2Ceil(spans.length)));
  const list: RunJunction[] = spans
    .map((j) => ({ ...j, corner: runCornerEnd(ctx, view, j) }))
    .sort((p, q) => p.lo - q.lo || p.hi - q.hi);
  const out = { list, maxSpan: list.reduce((w, j) => Math.max(w, j.hi - j.lo), 0) };
  m.junctions.set(k, out);
  return out;
}

/**
 * The walls meeting `view`'s run anywhere in `[lo, hi]` of the HOST's coordinates, in those
 * coordinates, skipping the junctions `skip` names ({@link junctionWallKey}). A binary search, charged one test per probe and
 * one per junction it reads.
 */
export function runJunctionsWithin(
  ctx: LintContext,
  view: InLineView,
  everyWall: boolean,
  lo: number,
  hi: number,
  skip: ReadonlySet<string>,
): RunJunction[] {
  const { list, maxSpan } = runJunctions(ctx, view, everyWall);
  const from = lo + view.offset;
  const to = hi + view.offset;
  // The first junction starting at or past `to`; every one that can overlap lies before it.
  let a = 0;
  let b = list.length;
  while (a < b) {
    const mid = (a + b) >> 1;
    if (list[mid]!.lo < to) a = mid + 1;
    else b = mid;
  }
  charge(ctx, log2Ceil(list.length));
  const out: RunJunction[] = [];
  for (let i = a - 1; i >= 0; i--) {
    const j = list[i]!;
    charge(ctx, 1);
    if (j.lo < from - maxSpan) break;
    if (j.hi <= from || skip.has(junctionWallKey(j))) continue;
    out.push({ ...j, lo: j.lo - view.offset, hi: j.hi - view.offset });
  }
  return out.reverse();
}

/** The key a junction goes by, for {@link runJunctionsWithin}'s `skip`: its wall's segment, and on one of a
 *  curve's two feet the end it stands at. The feet can stand on two segments of the run. One `wallBodySpans` adds goes by its place. */
export const junctionWallKey = ({ wall, meets, foot }: JunctionSpan): string =>
  foot !== undefined ? `${segKey(wall)}~${foot}` : meets ? `${segKey(wall)}@${meets.x},${meets.y}` : segKey(wall);
