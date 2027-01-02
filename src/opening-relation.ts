/**
 * Openings by relation (ADR 0028 §5): where a `door|window|opening` stands when its position
 * is written against the rooms rather than against a wall.
 *
 * - `between <A> and <B> [at <pos>]` (door, cased opening): the one wall body on the shared
 *   edge run of two rooms, rectangular or rectilinear, derived or authored, at a position
 *   measured along that run. A polygon can share several runs with a room: the position then
 *   has to pick one, which only `<mm> from <room>.<edge>` can, and any other is refused.
 * - `on <room>.<edge> [at <pos>]` (door, window, cased opening): the one EXTERIOR wall body on
 *   that edge of the room, at a position measured along the edge. An edge can carry several
 *   bodies, say part exterior, part partition. The position is still measured along the whole
 *   edge, and names one point of it before any wall is read, so where the opening lands is
 *   arithmetic: its whole span on one exterior body and no other wall stands there, and any
 *   other landing refuses.
 * - The datum positions on the existing `on <wall> at …` form: `<mm> from start|end`,
 *   `<mm> from <room>.<edge>`, `axis <label>` ({@link datumAccess}, read by `attach.ts`).
 *
 * A position is `center`, `<mm> from start|end` (the run runs from its end with the smaller
 * coordinate, ADR 0028 §3), `<mm> from <room>.<edge>` (an edge perpendicular to the run
 * through one of its ends: the offset runs from that end into the run) or `axis <label>`
 * (a positioning axis crossing the run). Offsets measure to the centre unless they end
 * in `to jamb`. That form measures to the near edge from the mark or, with `face`,
 * the perpendicular wall face. A named jamb measures outwards from that cut. A door and a cased opening need a position. A window
 * defaults to `center`. Nothing is chosen: every case with no single answer refuses.
 *
 * **The nib is enforced, never slid.** A relational opening whose jamb comes nearer than
 * `max(100 mm, host thickness / 2)` to a meeting wall's face (the measure and the default
 * values of `W_OPENING_AT_JUNCTION`, `src/opening-junctions.ts`), runs into a meeting wall,
 * or runs past the end of its run or its host, is refused with `E_OPENING_NIB` naming the
 * nearest legal position. An `open between` boundary voided over its whole clear span is no
 * meeting wall ({@link standingJunctionSpans}). Step meter (`MAX_EVAL_STEPS`, `src/expr.ts`):
 * every scan is charged before it runs, one step per wall segment, wall point, run or axis it reads.
 *
 * `window on <room>.<edge> at corner <room>.<edge>` ({@link placeCorner}) runs a window out to a
 * corner of the two walls. Its span ends on the other wall's outer face, so `at ± width / 2` is
 * still the span, and with the window on that wall the two ordinary cuts cover the block the walls
 * make there. What is not a true corner of two walls refuses (`E_WINDOW_CORNER`).
 */

import {
  edgeChoices,
  refusePick,
  type DatumRefusal,
  placeCorner,
  refuseUnseen,
  pairReadRefusal,
  refuseOverlap,
  refuseApart,
  refuseAxisLabels,
  refusePosition,
  refuseOnRun,
} from "./opening-refusals.js";
import {
  type RelationCtx,
  type Kind,
  relationOf,
  standsAlone,
  readEdge,
  axisLine,
  axisLabelsRead,
  type Run,
  type PairRoom,
  sharedRun,
  rectOf,
  type OnRun,
  type Clause,
  bodiesOn,
  midpoint,
  fromEnd,
  along,
  type Placed,
  type Judged,
  judgeLanding,
  edgeRun,
  pointOn,
} from "./opening-run.js";
import { noteIdUse } from "./id-spans.js";
import type { AttachPos, OpeningAttach, OpeningBetween, Point, WallsPairRoom } from "./ast.js";
import type { Span } from "./diagnostics.js";
import { chargeSteps, type Expr } from "./expr.js";
import type { WallSegment } from "./geometry.js";
import type { OpeningRelation } from "./ir.js";
import { plainDigits } from "./num-format.js";
import { ringParts, runEndMet, sharedRuns, type TileRoom } from "./room-tiling.js";

export { relationText } from "./opening-run.js";

// The same statement in a loop can produce different offsets. Keep the evaluated
// point with its own snapped result, outside the serialised IR. A projected
// opening still holds that result as _written after settleOnLine.
const beforeSnap = new WeakMap<Point, Point>();

export function snapOpeningAt(pos: AttachPos, point: Point, snap: (p: Point) => Point): Point {
  const at = snap(point);
  if ("value" in pos && pos.value && (at.x !== point.x || at.y !== point.y)) beforeSnap.set(at, point);
  return at;
}

/** The point an explicit distance or percentage put off the grid, for transform --scale. */
export function unsnappedOpeningAt(at: Point): Point | undefined {
  return beforeSnap.get(at);
}

/** `relation` with the offset's value beside its text, when the text does not stand alone. */
function withValue(relation: OpeningRelation, pos: AttachPos, v: number | undefined): OpeningRelation {
  if (pos.kind !== "from" || v === undefined || standsAlone(pos.value)) return relation;
  return { ...relation, _atValue: `${plainDigits(v)} from ${"word" in pos.from ? pos.from.word : pos.from.datum}` };
}

/**
 * The refusal of arithmetic on an axis in an opening's position (decision CR-D5). An axis is a
 * plan coordinate and a position along a wall is a distance along it, so `at axis.2 + 500` used
 * to land 3500 mm from the wall's start: on the axis only on a wall that starts at 0, and
 * somewhere else without a word on any other. A hosted position may quote the distance along
 * that wall to reach the written coordinate. Return true for every axis read, declared or not.
 */
export function refuseAxisArithmetic(
  value: Expr,
  pos: AttachPos,
  what: string,
  span: Span | undefined,
  ctx: RelationCtx | undefined,
  diag: RelationCtx["diag"],
  wall?: string,
  segs?: readonly WallSegment[],
  raw = 0,
): boolean {
  const labels = axisLabelsRead(value);
  if (labels.length) refuseAxisLabels(labels, pos, what, span, ctx, diag, wall, segs, raw);
  return labels.length > 0;
}

/**
 * A room of the group's table by id, or `undefined` after a diagnostic. A ring the room itself
 * refused adds none: the plan already says why, as it does in `walls from rooms`.
 */
function pairRoom(room: WallsPairRoom, ctx: RelationCtx, what: string, other: string): PairRoom | undefined {
  noteIdUse("room", room.id, room.span);
  const table = ctx.datums?.table;
  const ring = table?.rings.get(room.id);
  if (ring === null) return undefined;
  if (ring !== undefined) return { ring };
  // The refusals a datum read gives (`E_UNKNOWN_REF`, `E_ROOM_NOT_RECTANGLE`, `E_DATUM_UNPLACED`),
  // through the group's own reader, on the room's name. Each is said in this line's words: the
  // `.top` it reads to get there is no word the author wrote.
  if (table && !table.rooms.has(room.id) && !table.refused.has(room.id)) return refuseUnseen(room, ctx, what, other);
  const v = ctx.datums?.read(`${room.id}.top`, room.span, (d) => pairReadRefusal(d, room, ctx, what));
  if (v === null) return undefined;
  return table?.rooms.get(room.id) ?? refuseUnseen(room, ctx, what);
}

/** A room of a pair as the sweep reads it. Its ring is rectilinear, or it would not be one. */
const tileOf = (id: string, r: PairRoom): TileRoom =>
  "ring" in r ? { id, parts: ringParts(r.ring)! } : { id, rect: rectOf(r) };

/**
 * Every run two rooms share, or `null` after a diagnostic. Two rectangles keep their line
 * arithmetic, and share at most one; a polygon is read through the sweep that derives its walls,
 * so a door and the wall it stands in cannot disagree about where an edge is.
 */
function runsBetween(b: OpeningBetween, A: PairRoom, B: PairRoom, ctx: RelationCtx, what: string): Run[] | null {
  if (!("ring" in A) && !("ring" in B)) {
    const run = sharedRun(A, B);
    return run ? [run] : [];
  }
  const got = sharedRuns(tileOf(b.a.id, A), tileOf(b.b.id, B));
  if (got.ok) return got.runs;
  refuseOverlap(b, got.refusal.code, ctx, what);
  return null;
}

/**
 * The one run of several that the position picks, or `undefined` after a diagnostic. Only
 * `<mm> from <room>.<edge>` can: a run has one end there, and the rule of ADR 0028 §5 is what
 * tells the runs apart. `center`, `from start|end`, an axis or no position would all be a choice
 * of run the author did not write (ADR 0005), so each refuses and says what to write instead.
 */
function pickRun(
  b: OpeningBetween,
  A: PairRoom,
  B: PairRoom,
  runs: readonly Run[],
  ctx: RelationCtx,
  what: string,
): Run | undefined {
  const { pos } = b;
  if (pos.kind !== "from" || pos.jamb?.opening || !("datum" in pos.from)) return refusePick(b, A, B, runs, ctx, what);
  const edge = readEdge(pos.from.datum, pos.from.span, ctx, what, (d) =>
    d.code === "E_ROOM_NOT_RECTANGLE" ? { ...d, hints: edgeChoices(b, A, B, runs, ctx) } : d,
  );
  if (!edge) return undefined;
  chargeSteps(runs.length);
  const met = runs.filter((r) => runEndMet(edge, r) !== undefined);
  return met.length === 1 ? met[0] : refusePick(b, A, B, runs, ctx, what, met.length);
}

/**
 * Where on `run` the position puts the opening's centre (a coordinate along the run), or
 * `undefined` after a diagnostic, or a {@link DatumRefusal} to check on the host.
 */
function positionOnRun(
  lead: Clause,
  run: Run,
  kind: Kind,
  ctx: RelationCtx,
  what: string,
  written: string | undefined,
): OnRun | DatumRefusal | undefined {
  const { pos, span = { start: 0, end: 0 } } = lead;
  const start = { end: "r0", word: "start" } as const;
  const refuse = (v?: number, line?: { vertical: boolean; c: number }) =>
    refusePosition({ lead, run, kind, ctx, what, written }, v, line);
  if (pos.kind === "center" || (pos.kind === "default" && kind === "window")) {
    return { c: midpoint(run), anchor: start };
  }
  if (pos.kind === "axis") {
    const line = axisLine(pos.label, pos.span, ctx, what);
    if (!line) return undefined;
    if (line.vertical === run.vertical || line.c < run.r0 || line.c > run.r1) return refuse(undefined, line);
    return { c: line.c, anchor: start };
  }
  if (pos.kind !== "from") return refuse();
  const v = ctx.evaluate(pos.value);
  if (refuseAxisArithmetic(pos.value, pos, what, span, ctx, ctx.diag)) return undefined;
  if (!Number.isFinite(v)) return refuse(v);
  const offset = (end: "r0" | "r1", word: string) => ({ c: fromEnd(run, end, v), anchor: { end, word }, v });
  if ("word" in pos.from) return offset(pos.from.word === "start" ? "r0" : "r1", pos.from.word);
  const { datum, span: datumSpan } = pos.from;
  // A jamb chooses a direction on a run already selected by the host.
  if (pos.jamb?.opening) return offset(datum.endsWith(".end") ? "r0" : "r1", datum);
  const edge = readEdge(datum, datumSpan, ctx, what);
  if (!edge) return undefined;
  const end = runEndMet(edge, run);
  return end ? offset(end, datum) : refuse(v, edge);
}

/**
 * Place `door|opening … between <A> and <B> [at …]`: `null` after a diagnostic (the caller
 * then draws nothing for it, as an unresolvable attachment does).
 */
export function placeBetween(
  b: OpeningBetween,
  kind: Kind,
  width: number,
  ctx: RelationCtx,
  what: string,
): Placed | null {
  const A = pairRoom(b.a, ctx, what, b.b.id);
  const B = A && pairRoom(b.b, ctx, what, b.a.id);
  if (!A || !B) return null;
  const runs = b.a.id === b.b.id ? [] : runsBetween(b, A, B, ctx, what);
  if (runs === null) return null;
  if (runs.length === 0) {
    refuseApart(b, ctx, what);
    return null;
  }
  const run = runs.length === 1 ? runs[0] : pickRun(b, A, B, runs, ctx, what);
  if (!run) return null;
  // UF.13: the edge of `a` on the run, for a near miss's hint to name (a ring room has none).
  const side =
    "top" in A && (run.vertical ? (A.left === run.c ? "left" : "right") : A.top === run.c ? "top" : "bottom");
  return placeOnRun(run, b, kind, width, ctx, what, side ? `${b.a.id}.${side}` : undefined, runs.length > 1);
}

/**
 * Place `door|window|opening … on <room>.<edge> [at …]`: the one exterior wall body on the
 * room's edge. `undefined` when `attach.wall` is not written as a room edge of the group (the
 * caller then reads it as a wall reference, as it always did); `null` after a diagnostic.
 */
export function placeOnEdge(
  attach: OpeningAttach,
  kind: Kind,
  width: number,
  ctx: RelationCtx,
  what: string,
): Placed | null {
  const span = attach.span;
  const edge = readEdge(attach.wall, span, ctx, what);
  if (!edge) return null;
  const run = edgeRun(edge);
  if (attach.pos.kind === "corner") return placeCorner(attach, attach.pos, run, kind, width, ctx, what);
  return placeOnRun(run, attach, kind, width, ctx, what);
}

function placeOnRun(
  run: Run,
  lead: Clause,
  kind: Kind,
  width: number,
  ctx: RelationCtx,
  what: string,
  /** UF.13: the datum of the first room's edge on a shared run, for a near miss's hint. */
  datum?: string,
  multipleRuns = false,
): Placed | null {
  const exterior = "wall" in lead;
  const { pos } = lead;
  const relation = relationOf(lead);
  const placed = positionOnRun(lead, run, kind, ctx, what, relation.at);
  if (placed === undefined) return null;
  const bodies = bodiesOn(run, ctx.walls);
  const refuse = (landed?: { c: number; judged: Judged }) =>
    refuseOnRun({ run, lead, kind, width, ctx, what, datum, multipleRuns, relation, placed, bodies }, landed);
  if ("refused" in placed || bodies.length === 0) return refuse();
  if (ctx.tape) return ctx.tape.run(run, bodies, placed, relation);
  // The position, snapped as every coordinate is (ADR 0004), then judged where it lands.
  const at = snapOpeningAt(pos, pointOn(run, placed.c), ctx.snapPt);
  const c = along(run, at);
  const judged = judgeLanding(c, width, bodies, run, exterior, kind === "opening", ctx);
  if (judged.host === undefined || judged.why) return refuse({ c, judged });
  return { at, host: judged.host, relation: withValue(relation, pos, placed.v) };
}
