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

import { type DoorSizes, sizesToMatch } from "./door-sizes.js";
import { an } from "./article.js";
import { noteIdUse } from "./id-spans.js";
import type { AttachPos, OpeningAttach, OpeningBetween, Point, WallsPairRoom } from "./ast.js";
import { type Diagnostic, type FixSuggestion, plainOf, rootNote, type Span } from "./diagnostics.js";
import { exprChildren } from "./cursor.js";
import {
  exteriorEdgeFix,
  fixesFrom,
  openingDatumFix,
  openingMoveFix,
  ownStatement,
  type PosEdit,
} from "./fix-producers.js";
import type { PositionAdvice } from "./attach-pos-fix.js";
import { chargeSteps, currentStepSite, idHint, tryChargeAdvice } from "./expr.js";
import type { Expr } from "./expr.js";
import {
  add,
  sub,
  mul,
  distPointToWallSegment,
  segmentLength,
  segmentPointAlong,
  segmentsOfWall,
  type WallSegment,
} from "./geometry.js";
import {
  alongHost,
  clearAt,
  keepOuts,
  nearestClear,
  OUTSIDE_UNREAD,
  panelOf,
  type Standing,
  type Stretch,
} from "./host-spot.js";
import { DOORWAY_WIDTH_MM } from "./geometry/rect.js";
import type { ResolveCtx } from "./registry.js";
import type { OpeningRelation, RWall, WindowCorner } from "./ir.js";
import { fmt3 as numStr, fmtSource, plainDigits } from "./num-format.js";
import {
  activeLeafWidth,
  atFreeEnd,
  FLUSH_MM,
  JUNCTION_EPS,
  JUNCTION_NIB_DEFAULTS,
  MIN_DOOR_WIDTH_MM,
  requiredOpeningNib,
  type JunctionSpan,
  openBoundaryIds,
  sameSeg,
  standingJunctionSpans,
} from "./opening-junctions.js";
import type { DatumTable, RoomDatums } from "./room-datums.js";
import { axisRead, COMPASS_DATUM_ALIASES, edgeOfRoom, noLine, splitDatum } from "./room-datums.js";
import {
  type EdgeLine,
  pickAt,
  ringParts,
  type RunLine,
  type RunPick,
  runEndMet,
  runPicks,
  runText,
  sharedRuns,
  type SideWord,
  type TileRoom,
  sortSteps,
} from "./room-tiling.js";
import { attachPosStr } from "./statement-print-placed.js";
import { openBoundaryPhraseOf, wallPhraseOf } from "./wall-phrase.js";
import { maxOf, minOf } from "./many.js";

export type { EdgeLine } from "./room-tiling.js";

/** What the resolver lends a relational opening: the group's frozen datum table, and a read
 *  of a dotted datum name through the group's own reader (its refusals included). */
export interface DatumAccess {
  table: DatumTable;
  /** The value of `name` read as a datum: `undefined` when it is not one, `null` when the
   *  reader refused it (the diagnostic is already pushed, through `reword` when one is given).
   *  One step, charged by the caller. */
  read(name: string, span: Span | undefined, reword?: (d: Diagnostic) => Diagnostic): number | null | undefined;
  /** Whether a bare compass word may stand for a frame direction in this group (the root of a
   *  plan whose `north` is `up`, ADR 0028 §2), and why not when it may not: what `segment
   *  north` reads (`src/segment-select.ts`). Absent = refused. */
  compass?: { aliases: boolean; why: string };
}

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

/** Only the editor registers a throwaway position. The optional measurement
 * reader fills it during placement. Never attach editor state to a cached AST. */
export const jambProbes = new WeakMap<AttachPos, { choices?: Set<string> }>();

/** What the placement needs from `ResolveCtx`. */
export interface RelationCtx {
  jambs?: import("./ir/groups.js").ResolveGroup["jambs"];
  tape?: ReturnType<typeof import("./opening-measure.js").measureOpening>;
  /** The width clause of the opening being resolved, if recorded by the parser. */
  widthSpan?: Span;
  /** The plan's snap module (0: no snapping). */
  grid: number;
  walls: readonly RWall[];
  snapPt(p: Point): Point;
  diag(d: Diagnostic): void;
  /** {@link import("./registry.js").ResolveCtx.rootDiag}; absent: `diag`. */
  rootDiag?(d: Diagnostic): void;
  /** {@link import("./registry.js").ResolveCtx.sameFile}; absent: every span is taken as this source's. */
  sameFile?(file: string | undefined): boolean;
  /** {@link import("./registry.js").ResolveCtx.sharedStatement}; absent: one element. */
  sharedStatement?(): boolean;
  /** {@link import("./registry.js").ResolveCtx.refusedDerivation}; absent: no root is named. */
  refusedDerivation?(rooms: readonly string[], overlap?: boolean): Cause | undefined;
  evaluate(e: Expr): number;
  datums?: DatumAccess;
  /** {@link import("./registry.js").ResolveCtx.imperial}; absent: no imperial literal. */
  imperial?: number;
  /** {@link import("./registry.js").ResolveCtx.diagWithOpenings}; absent: no opening is known. */
  diagWithOpenings?: ResolveCtx["diagWithOpenings"];
  /** The opening's door kind and slide, as written; absent: hinged, or no door. */
  leaf?: Pick<Standing, "doorKind" | "slide">;
  /** The sizes a door writes of its own; absent: none. */
  doorSizes?: DoorSizes;
}

type Cause = NonNullable<Diagnostic["cause"]>;

/**
 * What a diagnostic that follows from `found` (RM9.4) carries: the `cause`, a related note on the root
 * when it is measured in this statement's source, and a hint to fix the root first (`why` says what it
 * did); with no cause, the diagnostic's own `hints`, which `plainOf` keeps for a root that does not
 * reach the final list. `wall`: what it lacks is a wall the refused statement would have derived.
 */
function followsFrom(
  ctx: RelationCtx,
  found: Cause | undefined,
  why: string,
  hints: string[],
  wall: boolean,
): Pick<Diagnostic, "hints" | "relatedSpans" | "cause"> {
  if (!found) return { hints };
  const cause = { ...found };
  plainOf.set(cause, { hints, wall });
  return {
    hints: [`Fix the \`${cause.code}\` this follows from first: ${why}.`],
    ...((ctx.sameFile?.(cause.file) ?? true)
      ? { relatedSpans: [{ span: cause.span, message: rootNote(cause.code) }] }
      : {}),
    cause,
  };
}

type Kind = "door" | "window" | "opening";

/** The position as written, for `describe()` and Plan JSON: `800 from end`, `center`;
 *  `undefined` when none is written. The one printer `arch fmt` uses. */
export function posText(pos: AttachPos): string | undefined {
  return pos.kind === "default" ? undefined : attachPosStr(pos);
}

/** A relational placement's written form, as {@link OpeningRelation}. */
function relationOf(lead: Clause): OpeningRelation {
  const relation: OpeningRelation = "wall" in lead ? { edge: lead.wall } : { between: [lead.a.id, lead.b.id] };
  const at = posText(lead.pos);
  if (at !== undefined) relation.at = at;
  return relation;
}

/** Per offset expression, whether its printed text stands alone (see {@link standsAlone}). */
const ALONE = new WeakMap<Expr, boolean>();

/**
 * Does the printed text of an offset give the same number in a document that carries the rooms but
 * no `let`, loop or component parameter (Plan JSON, RM9.563)? A room datum (`a.right`) does, as does
 * arithmetic on literals the original 3-decimal printer kept whole. Keep the resolved-value
 * fallback for finer operands for stable Plan JSON. A call does not stand alone: a plan may define the
 * function. Memoised by node, so a loop of openings walks each expression once, not once a pass.
 */
export function standsAlone(e: Expr): boolean {
  const known = ALONE.get(e);
  if (known !== undefined) return known;
  const alone =
    e.t === "num"
      ? Number(fmtSource(e.value)) === e.value
      : e.t === "ref"
        ? splitDatum(e.name) !== undefined
        : e.t !== "call" && e.t !== "fnlit" && exprChildren(e).every(standsAlone);
  ALONE.set(e, alone);
  return alone;
}

/** `relation` with the offset's value beside its text, when the text does not stand alone. */
function withValue(relation: OpeningRelation, pos: AttachPos, v: number | undefined): OpeningRelation {
  if (pos.kind !== "from" || v === undefined || standsAlone(pos.value)) return relation;
  return { ...relation, _atValue: `${plainDigits(v)} from ${"word" in pos.from ? pos.from.word : pos.from.datum}` };
}

const relationLead = (r: OpeningRelation) =>
  r.between ? `between ${r.between[0]} and ${r.between[1]}` : `on ${r.edge}`;

/** The relation as one phrase: `between a and b at 800 from end`, `on r.top`. */
export function relationText(r: OpeningRelation): string {
  const lead = relationLead(r);
  return r.at !== undefined ? `${lead} at ${r.at}` : lead;
}

/**
 * Read a dotted `<room>.<edge>` name as an edge line: `undefined` after a diagnostic (a
 * refused datum, a centre line, or no datum at all). Charged one step, as a datum read is.
 */
function readEdge(
  name: string,
  span: Span | undefined,
  ctx: RelationCtx,
  what: string,
  reword?: (d: Diagnostic) => Diagnostic,
): EdgeLine | undefined {
  chargeSteps(1);
  const d = splitDatum(name);
  const access = ctx.datums;
  const v = d && access?.read(name, span, ctx.tape?.reference ?? reword);
  if (v === null) return undefined;
  if (!d || v === undefined || !access) {
    ctx.diag(
      datumDiag(
        `${what} is measured from \`${name}\`, which is not a room edge: write \`<room>.top|bottom|left|right\`, \`start\` or \`end\``,
        span,
      ),
    );
    return undefined;
  }
  const word = (COMPASS_DATUM_ALIASES[d.word] ?? d.word) as SideWord | "cx" | "cy";
  if (word === "cx" || word === "cy") {
    ctx.diag(
      datumDiag(
        `${what} is measured from \`${name}\`, a room's centre line, not an edge: an offset runs from a room edge or an end of the run`,
        span,
      ),
    );
    return undefined;
  }
  return edgeOfRoom(access.table, d.room, word);
}

const datumDiag = (message: string, span: Span | undefined, hints?: string[]): Diagnostic => ({
  severity: "error",
  message,
  code: "E_OPENING_DATUM",
  ...(span ? { span } : {}),
  ...(hints ? { hints } : {}),
});

// ---- hosted datum positions (`on <wall> at …`) ------------------------------------------

/**
 * The run distance along a hosted wall where a datum position puts the opening's centre, or
 * `null` after a diagnostic. `from start|end` reads the run's own ends; `from <room>.<edge>`
 * and `axis <label>` need the datum line to cross the wall's run at exactly one point (a
 * curved run, a run lying along the line, or a line that crosses it twice or never is
 * `E_OPENING_DATUM`), and the offset runs from that crossing along the wall's own direction.
 * Only the `from`/`axis`/`default` kinds reach here.
 */
export function hostedDatumDistance(
  attach: OpeningAttach,
  segs: readonly WallSegment[],
  total: number,
  raw: number,
  ctx: RelationCtx,
  what: string,
): number | null {
  const pos = attach.pos;
  if (pos.kind === "default") {
    ctx.diag(
      datumDiag(
        `${what} is attached \`on ${attach.wall}\` with no position: write \`at <pos>\` (only an \`on <room>.<edge>\` window may leave it out)`,
        attach.span,
      ),
    );
    return null;
  }
  if (pos.kind === "from" && "word" in pos.from) return pos.from.word === "start" ? raw : total - raw;
  let line: { vertical: boolean; c: number } | undefined;
  let name: string;
  if (pos.kind === "axis") {
    line = axisLine(pos.label, pos.span, ctx, what);
    name = `axis ${pos.label}`;
  } else if (pos.kind === "from" && "datum" in pos.from) {
    line = readEdge(pos.from.datum, pos.from.span, ctx, what);
    name = pos.from.datum;
  } else {
    return null;
  }
  if (!line) return null;
  const distance = axisCrossingDistance(line, segs, { ctx, attach, what, name });
  return distance === undefined ? null : distance + raw;
}

/** The positioning axis labelled `label`, as a line: `x` axes are vertical (`x = pos`). */
function axisLine(
  label: string,
  span: Span,
  ctx: RelationCtx,
  what: string,
): { vertical: boolean; c: number } | undefined {
  const axes = ctx.datums?.table.axes ?? [];
  chargeSteps(1 + axes.length);
  const a = axes.find((x) => x.label === label);
  if (!a) {
    ctx.diag(
      datumDiag(
        `${what} stands on \`axis ${label}\`, but ${axes.length ? `no positioning axis is labelled "${label}"` : "this plan or component declares no positioning axes"}`,
        span,
      ),
    );
    return undefined;
  }
  return { vertical: a.axis === "x", c: a.pos };
}

// ---- arithmetic on an axis (`at axis.2 + 500`, CR-D5) -----------------------------------

/**
 * The positioning-axis labels an opening's position expression reads (`axis.2 + 500` reads
 * `2`), in source order, each once. The bare `at axis.2` never reaches here: the parser turns
 * it into `at axis 2`. Uncharged on purpose: the walk visits the nodes the evaluation of the
 * same expression has just paid for, and charging it would move the step count of every plan
 * that writes an expression position.
 */
function axisLabelsRead(e: Expr): string[] {
  const out = new Set<string>();
  const go = (x: Expr): void => {
    if (x.t === "ref") {
      const label = axisRead(x.name);
      if (label !== undefined) out.add(label);
    }
    for (const c of exprChildren(x)) go(c);
  };
  go(e);
  return [...out];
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
  if (!labels.length) return false;
  // Name the first declared label. The evaluator already reports missing ones.
  const axes = ctx?.datums?.table.axes ?? [];
  const cost = 1 + labels.length * axes.length;
  chargeSteps(cost);
  const read = labels.map((label) => axes.find((a) => a.label === label));
  const first = read.find(Boolean);
  if (!first) return true;
  let d: number | undefined;
  const vertical = first.axis === "x";
  if (segs && pos.kind === "mm" && Number.isFinite(raw)) {
    // Keep the original family check's charge. A distance needs a single family.
    chargeSteps(cost);
    if (read.every((a) => a?.axis === first.axis)) d = axisCrossingDistance({ vertical, c: raw }, segs);
  }
  const reach =
    d !== undefined
      ? `; for the point on \`${wall}\` where ${vertical ? "x" : "y"} = ${numStr(raw)}, write \`at ${numStr(d)}\` (mm from the wall's start)`
      : "; for a point off the axis, measure it from an end of the run: `at <mm> from start|end`";
  // A mistake in the text stands beside an undeclared label's E_UNKNOWN_REF (AF3).
  (ctx?.rootDiag ?? diag)(
    datumDiag(
      `${what} is placed \`at ${attachPosStr(pos)}\`, arithmetic on \`axis.${first.label}\`: an axis is a plan coordinate, but a position along a wall is a distance along it, so the result lands on the axis only by chance`,
      span,
      [`To stand on the axis, write \`at axis ${first.label}\`${reach}.`],
    ),
  );
  return true;
}

/**
 * The run distance at which an axis line `line` crosses a hosted wall's straight run, when it
 * crosses it at exactly one point; `undefined` otherwise (a curved run, a run along the line,
 * none or several crossings). Used for both placement and hints. Only placement reports a refusal.
 */
function axisCrossingDistance(
  line: { vertical: boolean; c: number },
  segs: readonly WallSegment[],
  report?: { ctx: RelationCtx; attach: OpeningAttach; what: string; name: string },
): number | undefined {
  chargeSteps(segs.length + 1);
  const hits = new Set<string>();
  let distance: number | undefined;
  const name = report?.name;
  const wall = report?.attach.wall;
  const fail = (message: string) => {
    report?.ctx.diag(datumDiag(message, report.attach.span));
    return undefined;
  };
  const axis = line.vertical ? "x" : "y";
  let acc = 0;
  for (const s of segs) {
    const len = segmentLength(s);
    if (s.arc)
      return fail(
        `${report?.what} is placed by \`${name}\` on a wall with a curved run: a datum is read only along straight walls`,
      );
    const ka = s.a[axis];
    const kb = s.b[axis];
    if (ka === line.c && kb === line.c)
      return fail(`\`${name}\` runs along \`${wall}\` instead of crossing it, so it marks no point on it`);
    if (Math.min(ka, kb) <= line.c && line.c <= Math.max(ka, kb)) {
      const t = (line.c - ka) / (kb - ka);
      const p = t === 0 ? s.a : t === 1 ? s.b : add(s.a, mul(sub(s.b, s.a), t));
      // Exact shared endpoints count once. Preserve the first distance along the wall.
      hits.add(`${p.x},${p.y}`);
      distance ??= acc + t * len;
    }
    acc += len;
  }
  if (hits.size === 1) return distance;
  return fail(
    hits.size === 0
      ? `\`${name}\` does not cross \`${wall}\`, so it marks no point on it`
      : `\`${name}\` crosses \`${wall}\` at ${hits.size} points, so it does not say which one`,
  );
}

// ---- relational placement (`between`, `on <room>.<edge>`) ------------------------------

/** A run an opening is placed along: the line, and its ends `r0 < r1` (start, end). */
export type Run = RunLine;

/** A room a `between` names: a rectangle's lines, or a rectilinear polygon's ring. */
type PairRoom = RoomDatums | { ring: readonly Point[] };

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
  const unseen = `${what} names "${room.id}", which is not a room this plan or component can see`;
  if (table && !table.rooms.has(room.id) && !table.refused.has(room.id)) {
    // Never the other room the clause names, nor one that shares no edge with it or has none.
    const beside = table.rooms.get(other);
    const hint = idHint(
      room.id,
      [...table.rooms.keys(), ...table.refused.keys()],
      (word) => `did you mean "${word}"?`,
      (c) => c === other,
      (c) => {
        const lines = table.rooms.get(c);
        if (!lines) return table.rings.get(c) ? undefined : noLine(table, c);
        return beside && !sharedRun(lines, beside) ? `shares no edge with "${other}"` : undefined;
      },
    );
    ctx.diag({
      severity: "error",
      message: unseen,
      code: "E_UNKNOWN_REF",
      span: room.span,
      ...(hint !== undefined ? { hints: [hint] } : {}),
    });
    return undefined;
  }
  const reword = (d: Diagnostic): Diagnostic => {
    if (d.code === "E_DATUM_UNPLACED") {
      const why =
        table?.refused.get(room.id) === "degenerate"
          ? "a room with no positive size"
          : "a room that could not be placed (its own error says why)";
      return { ...d, message: `${what} names "${room.id}", ${why}` };
    }
    if (d.code !== "E_ROOM_NOT_RECTANGLE") return d;
    const circle = table?.refused.get(room.id) === "circle";
    const shape = circle ? "a circle room" : "a polygon room with an edge that is neither horizontal nor vertical";
    return {
      ...d,
      message: `${what} is placed \`between\` "${room.id}", ${shape}: only rectangular and rectilinear rooms share an edge run`,
      hints: ["Place it on the wall you mean instead: `on <wall> at …`, or `at (x,y)`."],
    };
  };
  const v = ctx.datums?.read(`${room.id}.top`, room.span, reword);
  if (v === null) return undefined;
  const lines = table?.rooms.get(room.id);
  if (lines === undefined) {
    ctx.diag({ severity: "error", message: unseen, code: "E_UNKNOWN_REF", span: room.span });
  }
  return lines;
}

/** The shared edge run of two rectangles, or none (facing edges on one line, positive overlap). */
export function sharedRun(a: RoomDatums, b: RoomDatums): Run | undefined {
  if (a.right === b.left || a.left === b.right) {
    const r0 = Math.max(a.top, b.top);
    const r1 = Math.min(a.bottom, b.bottom);
    if (r0 < r1) return { vertical: true, c: a.right === b.left ? a.right : a.left, r0, r1 };
  }
  if (a.bottom === b.top || a.top === b.bottom) {
    const r0 = Math.max(a.left, b.left);
    const r1 = Math.min(a.right, b.right);
    if (r0 < r1) return { vertical: false, c: a.bottom === b.top ? a.bottom : a.top, r0, r1 };
  }
  return undefined;
}

export const rectOf = (r: RoomDatums): NonNullable<TileRoom["rect"]> => ({
  x0: r.left,
  y0: r.top,
  x1: r.right,
  y1: r.bottom,
});

/** A room of a pair as the sweep reads it. Its ring is rectilinear, or it would not be one. */
const tileOf = (id: string, r: PairRoom): TileRoom =>
  "ring" in r ? { id, parts: ringParts(r.ring)! } : { id, rect: rectOf(r) };

/** A room of a pair as {@link runPicks} reads it: a rectangle's edges, or a polygon's sides. */
const edgesOf = (id: string, r: PairRoom): TileRoom =>
  "ring" in r ? { id, shape: "polygon", ring: r.ring } : { id, rect: rectOf(r) };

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
  ctx.diag({
    severity: "error",
    message: `${what} cannot stand between "${b.a.id}" and "${b.b.id}": the two rooms overlap, so the edge between them is not one line`,
    code: got.refusal.code,
    span: b.span,
    hints: ["Move or resize the rooms so they meet edge to edge."],
  });
  return null;
}

/** What to write for each run: the position that picks it, or the point it stands at. */
function pickHints(where: string, picks: readonly RunPick[], ctx: RelationCtx): string[] {
  return picks.map((pick) => {
    const { at } = pickAt(pick, ctx.snapPt);
    return pick.from
      ? `\`${where} at ${at}\` stands on the edge ${runText(pick.run)}.`
      : `No edge of these rooms picks the edge ${runText(pick.run)} alone: write the point, \`at ${at}\`.`;
  });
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
  const where = relationLead({ between: [b.a.id, b.b.id] });
  const said = runs.map(runText).join("; ");
  const hints = (): string[] => pickHints(where, runPicks([edgesOf(b.a.id, A), edgesOf(b.b.id, B)], runs), ctx);
  const pair = `"${b.a.id}" and "${b.b.id}"`;
  const pos = b.pos;
  const elide = pos.kind === "from" && pos.jamb?.opening && pos.jamb.span.end - pos.jamb.gapSpan.start > 80;
  let why =
    pos.kind === "default" ? "no position says which" : `\`at ${elide ? "…" : posText(pos)}\` does not say which`;
  if (pos.kind === "from" && !pos.jamb?.opening && "datum" in pos.from) {
    const name = pos.from.datum;
    const edge = readEdge(name, pos.from.span, ctx, what, (d) =>
      d.code === "E_ROOM_NOT_RECTANGLE" ? { ...d, hints: hints() } : d,
    );
    if (!edge) return undefined;
    chargeSteps(runs.length);
    const met = runs.filter((r) => runEndMet(edge, r) !== undefined);
    if (met.length === 1) return met[0];
    if (met.length === 0) {
      ctx.diag(
        datumDiag(
          `\`${name}\` meets none of the ${runs.length} edges ${pair} share (${said}) at an end, so it does not say which`,
          pos.from.span,
          hints(),
        ),
      );
      return undefined;
    }
    why = `\`${name}\` meets ${met.length} of them at an end, so it does not say which`;
  }
  ctx.diag({
    severity: "error",
    message: `${what} cannot tell which edge to stand on: ${pair} share ${runs.length} edges (${said}), and ${why}`,
    code: "E_OPENING_HOST_AMBIGUOUS",
    span: b.span,
    hints: hints(),
  });
  return undefined;
}

/** `x 4000` / `y 3000`: a run's line, as a reader looks it up. */
const lineText = (r: { vertical: boolean; c: number }, c = r.c): string => `${r.vertical ? "x" : "y"} ${numStr(c)}`;
/** A coordinate along a run: `y 1200` on a vertical run. */
const alongText = (r: Run, t: number): string => `${r.vertical ? "y" : "x"} ${numStr(t)}`;
const rangeText = (r: Run, lo: number, hi: number) => `${alongText(r, lo)}–${numStr(hi)}`;

/** A position on a run: its centre, the end it is measured from with the word written, and the
 *  offset a `from` position evaluated to (AF9's moves keep it). */
export interface OnRun {
  c: number;
  anchor: { end: "r0" | "r1"; word: string };
  v?: number;
}

/**
 * A local opening lead. Edits use the parser's original spans so the rest of the
 * statement stays as written, including spacing and expression parentheses.
 */
type Clause = OpeningBetween | OpeningAttach;

/** A missing end is a mistake in the text even when evaluating the offset also failed. */
function reportDatum(ctx: RelationCtx, pos: AttachPos, d: Diagnostic, edits: PosEdit[], placeholder: boolean) {
  const report = pos.kind === "mm" && ctx.rootDiag ? ctx.rootDiag : ctx.diag;
  report({ ...d, code: "E_OPENING_DATUM", ...fixesFrom(openingDatumFix(edits, placeholder)) });
}

/** The edit that writes `at <text>` as the clause's position: over the written one, or inserted. */
const atEdit = (clause: Clause, text: string): Pick<PosEdit, "span" | "text"> =>
  clause.posSpan
    ? { span: clause.posSpan, text: `at ${text}` }
    : { span: { start: clause.span!.end, end: clause.span!.end }, text: ` at ${text}` };

/** A missing or parallel datum, not yet reported: its fix judges the other edges of the room on
 *  the run's walls, which the caller reads. `alts`: the datum words to try, with the centre each gives. */
interface DatumRefusal {
  refused: Diagnostic;
  alts: Array<{ word: string; c: number }>;
  /** For a missing datum, quote the offset but insert only the suffix. */
  offset?: string;
  span: Span;
}

/**
 * Where on `run` the position puts the opening's centre (a coordinate along the run), or
 * `undefined` after a diagnostic, or a {@link DatumRefusal} to check on the host.
 */
function positionOnRun(
  pos: AttachPos,
  posSpan: Span,
  run: Run,
  kind: Kind,
  ctx: RelationCtx,
  what: string,
  runWord: string,
  clause: Clause | undefined,
  written: string | undefined,
): OnRun | DatumRefusal | undefined {
  const forms = `write \`at <mm> from start|end\`, \`at <mm> from <room>.<edge>\`, \`at axis <label>\` or \`at center\``;
  const start = { end: "r0", word: "start" } as const;
  const manual = (d: Diagnostic, text: string, title: string, span?: Span) => {
    const edits = clause ? [{ ...(span ? { span, text } : atEdit(clause, text)), title }] : [];
    reportDatum(ctx, pos, d, edits, true);
  };
  const ends = (v: number, alts: DatumRefusal["alts"] = []) => {
    alts.push({ word: "start", c: run.r0 + v }, { word: "end", c: run.r1 - v });
    return alts;
  };
  if (pos.kind === "center" || (pos.kind === "default" && kind === "window")) {
    return { c: midpoint(run), anchor: start };
  }
  switch (pos.kind) {
    case "default":
      manual(
        datumDiag(
          `${what} has no position: a ${kind === "door" ? "door" : "cased opening"} is held to an end of the ${runWord} or to a room edge, never centred by default; ${forms}`,
          posSpan,
        ),
        "<mm> from start",
        "give it a position",
      );
      return undefined;
    case "percent":
      manual(
        datumDiag(`${what} is placed \`at ${written}\`, which names no datum: along ${an(runWord)} ${forms}`, posSpan),
        "<mm> from <start or end>",
        "write it in mm from an end of the run",
      );
      return undefined;
    case "mm": {
      const refused = datumDiag(`${what}'s offset needs an end of the ${runWord}.`, posSpan);
      // Quote the source, never an instance's value, for a shared statement.
      // Even when there is no allowance for the search, keep the author's expression.
      let offset = written && written.length <= 80 ? written : "<mm>";
      const span = { start: posSpan.end, end: posSpan.end };
      let insert = offset !== "(axis)";
      const e = pos.value;
      if (e && ownStatement(ctx) && tryChargeAdvice(8)) {
        const v = ctx.evaluate(e);
        // A failed evaluation also reads as zero. Never suggest a landing from it.
        if (Number.isFinite(v) && (v || e.t === "num")) {
          if (e.t !== "ref" || offset === "<mm>") offset = plainDigits(v);
          if (!axisLabelsRead(e).length) return { refused, offset, alts: ends(v), span };
          // Arithmetic on an axis cannot take a "from" suffix. Quote the distance instead.
          insert = false;
        }
      }
      const title = offsetHint(offset);
      refused.hints = [title];
      manual(refused, (insert ? "" : offset) + " from <start or end>", title, insert ? span : undefined);
      return undefined;
    }
    case "axis": {
      const line = axisLine(pos.label, pos.span, ctx, what);
      if (!line) return undefined;
      if (line.vertical === run.vertical || line.c < run.r0 || line.c > run.r1) {
        ctx.diag(
          datumDiag(
            line.vertical === run.vertical
              ? `\`axis ${pos.label}\` runs parallel to the ${runWord} (on ${lineText(run)}), so it marks no point on it`
              : `\`axis ${pos.label}\` (${lineText(line)}) does not cross the ${runWord}, which runs ${rangeText(run, run.r0, run.r1)}`,
            pos.span,
          ),
        );
        return undefined;
      }
      return { c: line.c, anchor: start };
    }
    case "corner":
      ctx.diag(cornerDiag(`${what} is placed \`at corner\`, and only a window turns a corner`, posSpan));
      return undefined;
    case "from": {
      const v = ctx.evaluate(pos.value);
      if (refuseAxisArithmetic(pos.value, pos, what, posSpan, ctx, ctx.diag)) return undefined;
      if (!Number.isFinite(v)) {
        ctx.diag(datumDiag(`${what}'s offset is not a finite number (got ${v})`, posSpan));
        return undefined;
      }
      const offset = (end: "r0" | "r1", word: string) => ({ c: fromEnd(run, end, v), anchor: { end, word }, v });
      if ("word" in pos.from) return offset(pos.from.word === "start" ? "r0" : "r1", pos.from.word);
      const { datum, span } = pos.from;
      // A jamb chooses a direction on a run already selected by the host.
      if (pos.jamb?.opening) return offset(datum.endsWith(".end") ? "r0" : "r1", datum);
      const edge = readEdge(datum, span, ctx, what);
      if (!edge) return undefined;
      const end = runEndMet(edge, run);
      if (end) return offset(end, datum);
      if (edge.vertical === run.vertical) {
        // AF9: the edges of the same room that meet the run at an end, else the run's own ends.
        const room = splitDatum(datum)!.room;
        const alts: DatumRefusal["alts"] = [];
        chargeSteps(4);
        for (const side of ["top", "bottom", "left", "right"] as const) {
          const met = ctx.datums ? edgeOfRoom(ctx.datums.table, room, side) : undefined;
          const e = met && runEndMet(met, run);
          if (e) alts.push({ word: `${room}.${side}`, c: fromEnd(run, e, v) });
        }
        return {
          refused: datumDiag(
            `\`${datum}\` runs parallel to the ${runWord}, so an offset cannot be measured from it: name an edge that meets one of its ends, or write \`from start|end\``,
            span,
          ),
          alts: ends(v, alts),
          span,
        };
      }
      ctx.diag(
        datumDiag(
          `\`${datum}\` meets the ${runWord} (${runText(run)}) at neither of its ends, so an offset cannot be measured from it: name an edge through an end, or write \`from start|end\``,
          span,
        ),
      );
      return undefined;
    }
  }
}

export const wallPoints = (walls: readonly RWall[]) => walls.reduce((n, w) => n + w.points.length, 0);

/** Visit parallel wall segments overlapping a run, on its line or within the
 * imperial rounding tolerance. Charge every wall and point before the scan. */
function scanRun(
  run: Run,
  walls: readonly RWall[],
  tolerance: number,
  visit: (s: WallSegment, w: RWall, c: number) => void,
): void {
  chargeSteps(walls.length + 1);
  chargeSteps(wallPoints(walls));
  const axis = run.vertical ? "x" : "y";
  for (const w of walls) {
    for (const s of segmentsOfWall(w)) {
      const c = s.a[axis];
      if (s.arc || s.b[axis] !== c || Math.abs(c - run.c) > tolerance) continue;
      const [lo, hi] = extent(s, run);
      if (Math.min(hi, run.r1) > Math.max(lo, run.r0)) visit(s, w, c);
    }
  }
}

function bodiesOn(run: Run, walls: readonly RWall[]): WallSegment[] {
  const out: WallSegment[] = [];
  scanRun(run, walls, 0, (s) => out.push(s));
  return out;
}

/**
 * UF.13: the nearest wall that could host an empty run had its lengths not drifted: a straight
 * segment parallel to the run, overlapping it, off its line by at most half a millimetre per
 * imperial literal the plan holds (`count`) and never more than 5 mm (ten literals at their worst;
 * every wall is far thicker), with that segment's line. A demolished wall hosts nothing, and an edge
 * that needs an exterior wall (`exterior`) is not told of a partition. Charged as {@link bodiesOn}
 * is, before the scan; called only on the refusal path of a plan that writes an imperial literal.
 */
function nearMiss(
  run: Run,
  walls: readonly RWall[],
  count: number,
  exterior: boolean,
): { w: RWall; c: number } | undefined {
  let best: { w: RWall; c: number } | undefined;
  scanRun(run, walls, Math.min(5, count / 2), (_, w, c) => {
    if (w.status === "demolish" || (exterior && w.category !== "exterior")) return;
    if (!best || Math.abs(c - run.c) < Math.abs(best.c - run.c)) best = { w, c };
  });
  return best;
}

const offsetHint = (offset: string) => `Use \`at ${offset} from start|end\`.`;
const midpoint = (run: Run): number => (run.r0 + run.r1) / 2;
const fromEnd = (run: Run, end: "r0" | "r1", v: number): number => (end === "r0" ? run.r0 + v : run.r1 - v);
const along = (run: Run, p: Point): number => (run.vertical ? p.y : p.x);

const extent = (s: WallSegment, run: Run): [number, number] => {
  const a = along(run, s.a);
  const b = along(run, s.b);
  return [Math.min(a, b), Math.max(a, b)];
};

/** The bodies a span centred on `c` lies on by more than float dust. Charged before the scan. */
function bodiesUnder(bodies: readonly WallSegment[], c: number, width: number, run: Run): WallSegment[] {
  chargeSteps(bodies.length);
  const lo = c - width / 2;
  const hi = c + width / 2;
  return bodies.filter((s) => {
    const [bl, bh] = extent(s, run);
    return bl < hi - JUNCTION_EPS && bh > lo + JUNCTION_EPS;
  });
}

/** What the walls of the group leave an opening in one host, each read in run coordinates: the
 *  stretch of the run the host covers, where other walls meet it, and the nib a jamb needs. */
interface HostFit {
  R0: number;
  R1: number;
  js: readonly JunctionSpan[];
  need: number;
  /** The run is cut short: what stands past `R0` and `R1` was not read ({@link clearFit}). */
  partial?: boolean;
}

/** Host selection still sees demolished walls (ADR 0028 §5). Count every segment
 *  for the existing scan charges, but only standing walls can meet or carry on a host. */
export function meetingWalls(ctx: RelationCtx) {
  let count = 0;
  const segs = ctx.walls.flatMap((w) => {
    const parts = segmentsOfWall(w);
    count += parts.length;
    return w.status === "demolish" ? [] : parts;
  });
  return { segs, count, voided: openBoundaryIds(ctx.walls) };
}

/** A footprint on `host` in run coordinates, its ends reversed when the host runs backwards. */
function inRun(j: JunctionSpan, host: WallSegment, run: Run): JunctionSpan {
  const [bl, bh] = extent(host, run);
  return along(run, host.a) === bl ? { ...j, lo: bl + j.lo, hi: bl + j.hi } : { ...j, lo: bh - j.hi, hi: bh - j.lo };
}

function hostFit(host: WallSegment, run: Run, { segs, count, voided }: ReturnType<typeof meetingWalls>): HostFit {
  chargeSteps(count + 1);
  if (voided.size > 0) chargeSteps(2 * count); // a scan past each end of the host
  const [bl, bh] = extent(host, run);
  const js = standingJunctionSpans(host, segs, voided).map((j) => inRun(j, host, run));
  const need = requiredOpeningNib(host.thickness);
  return { R0: Math.max(run.r0, bl), R1: Math.min(run.r1, bh), js, need };
}

/** What takes the place of a position, once what stands beside the others could not be read. */
const UNREAD_HINT = "No other position is suggested: what stands beside them was not all read.";

/** A title's end, and a hint's, for a position with no better one (`front`, `./wall-advice.ts`). */
const COLUMN_NOTE = ", where a column stands in front of it";

/** The same for a position no column was looked for at. */
const COLUMNS_UNREAD = ", not checked for a column in front of it";
export const COLUMNS_UNREAD_HINT = " It was not checked for a column in front of it.";

/**
 * A span whose ends a position can be written from: one that is not a clean decimal, as a curve's, grown to whole
 * mm. That is no longer the wall's own face, so a cased opening's jamb does not stand flush with it.
 */
function toWrite(j: JunctionSpan, need: number): JunctionSpan {
  const clean = (v: number) => Math.abs(v - Number(v.toFixed(3))) < JUNCTION_EPS;
  if (clean(j.lo) && clean(j.hi)) return j;
  return { ...j, lo: Math.floor(j.lo), hi: Math.ceil(j.hi), nib: j.nib ?? need };
}

/** Is this a column's stretch, and no wall's ({@link JunctionSpan.nib})? */
const isColumn = (j: JunctionSpan): boolean => j.nib === 0;

/** How many walls and columns a search for a clear position reads: the nearest to the written one. */
const NEAREST = 32;

/**
 * `fit` with what else stands in `host`'s way (RM9.951): the walls `lint` reports there and the refusal does
 * not read, or, with `columns`, the columns before it, so a caller adds the one and then the other. The refusal itself never reads them, so a plan that
 * compiled still does. Only the positions offered keep off them. `fit` itself when there are none, or when
 * nothing looks for them (an embed compiles without that code). On a long host only the {@link NEAREST} to
 * `c`, the written centre, are kept, and the run is cut (`partial`) before the first left out. Null past the
 * advice allowance, which also pays for the longer searches: at most 20 steps for each pair of those kept.
 */
function clearFit(
  c: number,
  fit: HostFit,
  host: WallSegment,
  run: Run,
  kind: Kind,
  width: number,
  { segs, count }: ReturnType<typeof meetingWalls>,
  ctx: RelationCtx,
  columns?: boolean,
): HostFit | null {
  const advice = ctx as PositionAdvice;
  const look = advice.attachPosFix?.obstacles;
  if (!look || (columns && !advice.columns)) return fit;
  const o = { ...ctx.leaf, kind, width };
  const more = columns ? look.columns(o, host, advice.columns!) : look.walls(host, segs, ctx.walls);
  if (!more) return null;
  if (more.length === 0) return fit;
  let js = [...fit.js, ...more.map((j) => toWrite(inRun(j, host, run), fit.need))];
  let { R0, R1 } = fit;
  let partial = fit.partial ?? false;
  const away = (j: JunctionSpan) => Math.max(j.lo - c, c - j.hi, 0);
  if (js.length > NEAREST) {
    if (!tryChargeAdvice(sortSteps(js.length))) return null;
    js = js.sort((p, q) => away(p) - away(q));
    const room = away(js[NEAREST]!) - fit.need;
    js.length = NEAREST;
    [R0, R1, partial] = [Math.max(R0, c - room), Math.min(R1, c + room), true];
  }
  return tryChargeAdvice(20 * (js.length + 1) ** 2 + 8 * count) ? { ...fit, R0, R1, js, partial } : null;
}

/** Does a span centred on `c` of `host` come too near a wall only {@link clearFit} reads? `unread`: that could not
 *  be told within the allowance, and the place is not offered either. */
function wallInTheWay(
  c: number,
  host: WallSegment,
  run: Run,
  kind: Kind,
  width: number,
  ctx: RelationCtx,
): boolean | "unread" {
  if (!(ctx as PositionAdvice).attachPosFix?.obstacles) return false;
  const met = meetingWalls(ctx);
  const fit: HostFit = { R0: -Infinity, R1: Infinity, js: [], need: requiredOpeningNib(host.thickness) };
  const clear = clearFit(c, fit, host, run, kind, width, met, ctx);
  if (!clear) return "unread";
  // The run cut short is no wall: past the cut nothing was read.
  const fault = nibFault(c, width, clear, kind === "opening", run);
  return fault !== null && (!fault.junction && clear.partial ? "unread" : true);
}

/** Ends a hint that offers a position with no better one. */
export const COLUMN_HINT = " A column stands in front of it there.";

/**
 * Report a refusal whose moves keep off the walls, and give it what `again` makes of it once every column of the
 * group has resolved. Until then, and past the allowance (`again` answers nothing), it says that no column was
 * looked for: `make` adds that to what it offers. Not asked for a window, which no column blocks.
 */
function reportThenColumns(
  make: (unread: boolean) => Diagnostic,
  kind: Kind,
  ctx: RelationCtx,
  again: () => { code: string; hints: string[]; fixes: FixSuggestion[] } | undefined,
): void {
  const advice = ctx as PositionAdvice;
  if (kind === "window" || !ctx.diagWithOpenings || !advice.attachPosFix?.obstacles || !advice.hasColumns?.())
    ctx.diag(make(false));
  else ctx.diagWithOpenings(make(true), again);
}

/**
 * The stretches of `o.host` an opening keeps out of besides what `keepOuts` reads: the walls of {@link clearFit}
 * and, unless `columns` is false, the columns before it, or null past the allowance. For an answer, once the
 * group has resolved.
 */
export function standsBeside(
  o: Standing & { host: WallSegment },
  kind: Kind,
  segs: readonly WallSegment[],
  ctx: RelationCtx,
  columns = true,
): Stretch[] | null {
  const advice = ctx as PositionAdvice;
  const look = advice.attachPosFix?.obstacles;
  if (!look) return [];
  const walls = look.walls(o.host, segs, ctx.walls);
  const before = columns && advice.columns ? look.columns({ ...o, kind }, o.host, advice.columns) : [];
  if (!walls || !before) return null;
  const need = requiredOpeningNib(o.host.thickness);
  return [...walls, ...before].map(({ lo, hi, nib = need }): Stretch => ({ lo: lo - nib, hi: hi + nib }));
}

const samePoint = (a: Point, b: Point): boolean => a.x === b.x && a.y === b.y;

/** The wall a segment belongs to (by identity: its id and that exact segment). */
function wallOfSeg(walls: readonly RWall[], s: WallSegment): RWall | undefined {
  return walls.find(
    (w) =>
      w.id === s.wallId &&
      segmentsOfWall(w).some((t) => t.index === s.index && samePoint(t.a, s.a) && samePoint(t.b, s.b)),
  );
}

/** What a placed relational opening resolves to. */
export interface Placed {
  at: Point;
  host: WallSegment;
  relation: OpeningRelation;
  corner?: WindowCorner;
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
    ctx.diag({
      severity: "error",
      message: `${what} cannot stand between "${b.a.id}" and "${b.b.id}": ${b.a.id === b.b.id ? "a room shares no edge with itself" : "the two rooms share no edge"}`,
      code: "E_WALL_BETWEEN_NOT_ADJACENT",
      span: b.span,
      // Two rooms that overlap share no edge: the overlap `walls from rooms` refused is the root (RM9.4).
      ...followsFrom(
        ctx,
        ctx.refusedDerivation?.([b.a.id, b.b.id], true),
        "the rooms overlap, so they share no edge",
        ["Name two rooms that meet along an edge, or place the opening `on <wall> at …` or `at (x,y)`."],
        false,
      ),
    });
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

/**
 * Where a span centred on `c` lands on a run's bodies, and the first check of {@link placeOnRun}'s
 * that it fails there (card AF9): one judge for the written position and every position a fix
 * quotes. Its checks, their order and their charges are the placement's own: the body under the
 * span (a room's edge only, where the run carries several), an exterior body on a room's edge, no
 * `open between` boundary, then the nibs ({@link hostFit}, {@link nibFault}). With no single body
 * `host` is absent, and `under` is what a room's edge has under the span.
 */
interface Judged {
  host?: WallSegment;
  under?: WallSegment[];
  wall?: RWall;
  why?: "partition" | "open" | "nib";
  fault?: NonNullable<ReturnType<typeof nibFault>>;
}

export function judgeLanding(
  c: number,
  width: number,
  bodies: readonly WallSegment[],
  run: Run,
  exterior: boolean,
  flushOk: boolean,
  ctx: RelationCtx,
): Judged {
  let host = bodies[0]!;
  if (bodies.length > 1) {
    // On a room's edge the position has already named a point of it, so where the span lands can
    // settle the wall. A shared run keeps its one-wall rule: two bodies there are never told apart.
    const under = exterior ? bodiesUnder(bodies, c, width, run) : undefined;
    if (under?.length !== 1 || under[0]!.category !== "exterior") return { under };
    host = under[0]!;
  }
  const wall = wallOfSeg(ctx.walls, host);
  if (exterior && host.category !== "exterior") return { host, wall, why: "partition" };
  if (wall?._derived?.open) return { host, wall, why: "open" };
  const fit = hostFit(host, run, meetingWalls(ctx));
  const fault = nibFault(c, width, fit, flushOk, run);
  return fault ? { host, wall, fault, why: "nib" } : { host, wall };
}

const edgeRun = ({ vertical, c, lo, hi }: EdgeLine): Run => ({ vertical, c, r0: lo, r1: hi });

/** A plan point on a run, at `t` along it. */
const pointOn = (run: Run, t: number): Point => (run.vertical ? { x: run.c, y: t } : { x: t, y: run.c });

/** The words a move's title adds when the position it replaces was a relation, not an offset. */
const replaces = (pos: AttachPos): string =>
  pos.kind === "from" && pos.value.t === "num"
    ? ""
    : pos.kind === "default"
      ? "; this writes a fixed offset where none was written, so it no longer follows the edge's centre"
      : `; this replaces \`at ${posText(pos)}\` with a fixed offset, which no longer follows it`;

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
  const { pos, span = { start: 0, end: 0 } } = lead;
  const relation = relationOf(lead);
  const runWord = exterior ? "edge" : "shared edge";
  // An imported statement has offsets in a different file.
  const clause = lead.span && (!exterior || lead.wallSpan) && ctx.sameFile?.(undefined) !== false ? lead : undefined;
  const wall = clause && exterior ? lead.wallSpan : undefined;
  const where = relationLead(relation);
  const placed = positionOnRun(pos, span, run, kind, ctx, what, runWord, clause, relation.at);
  if (placed === undefined) return null;
  const flushOk = kind === "opening";
  const bodies = bodiesOn(run, ctx.walls);
  const snap = (t: number) => along(run, ctx.snapPt(pointOn(run, t)));
  // A bad host cannot be repaired by changing the offset. Remember that
  // reason even if the other end fails only its nib check.
  let blocked = bodies.length ? "" : "No wall here.";
  let landed: WallSegment | undefined;
  const lands = (s: number, host?: WallSegment) => {
    const j = judgeLanding(s, width, bodies, run, exterior, flushOk, ctx);
    landed = j.host;
    if (j.wall?.status === "demolish") blocked = DEMOLISHED_HINT;
    else if (j.wall?._derived?.open) blocked = "Already `open between` the rooms.";
    else if (j.why === "partition" || j.under?.length === 1) blocked = "Use an exterior wall. This is a partition.";
    else if (!j.host) blocked = j.under?.length === 0 ? "No wall here." : "Several walls here.";
    else return !j.why && (!host || sameSeg(j.host, host));
    return false;
  };
  /** Does a wall the refusal does not read stand in a span on `s`? The offset is the author's own, so a column
   *  before it is left to `lint`, as on a position written in full. */
  let barred = "";
  const inTheWay = (s: number): boolean => {
    const found = landed !== undefined && wallInTheWay(s, landed, run, kind, width, ctx);
    if (found === true) barred = "Another wall stands at this offset, so choose another one.";
    else if (found) barred ||= "Neither end is suggested: what stands beside them was not all read.";
    return found !== false;
  };
  if ("refused" in placed) {
    if (ctx.tape) {
      ctx.diag(placed.refused);
      return null;
    }
    // AF9: the datum words that put the same offset on a run's walls legally (the room's own edges
    // first), each its own alternative. On a refusal path only, so its charges move nothing else.
    const { offset, alts, refused } = placed;
    const editable = clause && ownStatement(ctx);
    const edits: PosEdit[] = [];
    let first: number | undefined;
    // The last two alternatives are always start and end. Prefer actual room
    // edges for a parallel datum. Judge distinct snapped centres for a bare offset.
    for (const { word, c } of alts) {
      if ((!offset && !editable) || !bodies.length || (word === "start" && edits.length)) break;
      const s = snap(c);
      if ((offset && first === s) || !lands(s) || inTheWay(s)) continue;
      first = s;
      let title = `measure it from \`${word}\``;
      let text = word;
      if (offset) {
        const side = word === "start" ? (run.vertical ? "top" : "left") : run.vertical ? "bottom" : "right";
        text = ` from ${word}`;
        title = `Measure from the ${side}${currentStepSite()?.frame ? " in this component" : ""} with \`at ${offset}${text}\`.`;
      }
      // A binding called axis followed by "from" would parse as an axis label.
      const edit = offset === "(axis)" && clause ? atEdit(clause, offset + text) : { span: placed.span, text };
      edits.push({ ...edit, title });
    }
    if (offset) {
      if (alts[0]!.c < run.r0 || alts[0]!.c > run.r1) blocked = "The offset is outside the edge.";
      refused.hints = edits.length
        ? edits.map((e) => e.title)
        : [barred || (blocked ? `${blocked} ${offsetHint(offset)}` : "Neither end fits this offset and width.")];
    }
    reportDatum(ctx, pos, refused, editable ? edits : [], false);
    return null;
  }
  if (bodies.length === 0) {
    // The wall `walls from rooms` would have derived here, had it not refused (RM9.4): that
    // refusal is the root, listed first; this one names it and keeps its own report.
    const named = relation.between ?? [splitDatum(relation.edge ?? "")?.room ?? ""];
    // UF.13: a wall just off the line in a plan written in feet may be the per-literal rounding.
    const near = ctx.imperial ? nearMiss(run, ctx.walls, ctx.imperial, exterior) : undefined;
    const add =
      "Add the wall (`walls from rooms` derives it, or write it by hand on that line), or place the opening on a wall that exists.";
    ctx.diag({
      severity: "error",
      message: `${what} has no wall to stand in: no wall lies on the ${runWord} \`${where}\` names (${runText(run)})`,
      code: "E_OPENING_NO_SHARED_WALL",
      span,
      ...followsFrom(
        ctx,
        ctx.refusedDerivation?.(named),
        "`walls from rooms` refused, so it derived no wall here",
        near
          ? [
              `The ${runWord} is on ${lineText(run)} and ${wallPhraseOf(near.w)} on ${lineText(run, near.c)}, ${numStr(Math.abs(near.c - run.c))} mm off. If these lengths are sums or multiples of imperial literals, they round to a whole millimetre one by one, so they can miss the same length written once (\`12ft + 12ft\` is 7316, \`24ft\` is 7315): write each length once and build on it (\`let H = 12ft\`, then \`2 * H\`), or draw the wall to the datum \`${relation.edge ?? datum ?? `${named[0]}.<edge>`}\`.`,
              add,
            ]
          : [add],
        true,
      ),
    });
    return null;
  }
  if (ctx.tape) return ctx.tape.run(run, bodies, placed, relation);
  // The position, snapped as every coordinate is (ADR 0004), then judged where it lands.
  const at = snapOpeningAt(pos, pointOn(run, placed.c), ctx.snapPt);
  const c = along(run, at);
  const j = judgeLanding(c, width, bodies, run, exterior, flushOk, ctx);
  // A quoted offset must round-trip back to the same snapped centre.
  const quote = (t: number, host?: WallSegment) => {
    const s = snap(t);
    const text = legalText(placed.anchor, s, run);
    const read = fromEnd(run, placed.anchor.end, Number.parseFloat(text));
    return snap(read) === s && lands(s, host) ? { s, text } : undefined;
  };
  // Asked once, here: some moves are worked out after the group's passes, past this statement.
  const editable = (j.host === undefined || j.fault) && clause && ownStatement(ctx);
  const edit = ({ s, text }: { s: number; text: string }, note = ""): PosEdit | undefined =>
    clause && editable
      ? {
          ...atEdit(clause, text),
          title: `move it to \`${where} at ${text}\` (centre at ${alongText(run, s)})${note}${replaces(pos)}`,
        }
      : undefined;
  const move = (t: number, host?: WallSegment, note?: string) => {
    const q = clause && quote(t, host);
    return q && edit(q, note);
  };
  const host = j.host;
  if (host === undefined) {
    refuseHost(
      bodies,
      j.under,
      { c, width, flushOk, kind, anchor: placed.anchor, where, runWord, run, move },
      what,
      span,
      ctx,
    );
    return null;
  }
  const hostWall = j.wall;
  if (j.why === "partition") {
    const window = kind === "window";
    const alt = wall ? otherEdge(hostWall, pos, placed, relation, width, flushOk, kind, ctx) : undefined;
    ctx.diag({
      severity: "error",
      message: `${what} needs an exterior wall on \`${where}\`, but the wall there is ${hostWall ? wallPhraseOf(hostWall) : `wall "${host.wallId}"`}, ${an(host.category)}: the edge is shared with another room`,
      code: "E_OPENING_NO_SHARED_WALL",
      span,
      hints: [
        window
          ? "Place it on an edge of the room that faces outside."
          : "Place it `between <room> and <room>` for an opening into the neighbouring room, or on an edge of the room that faces outside.",
      ],
      ...fixesFrom(
        exteriorEdgeFix(
          // Another opening of the same statement may stand on another edge (RM9.524); the
          // placeholder form names none.
          alt && wall && (alt.placeholder || ownStatement(ctx))
            ? [{ span: alt.between ? { start: span.start, end: wall.end } : wall, text: alt.text, title: alt.title }]
            : [],
          alt?.placeholder === true,
        ),
      ),
    });
    return null;
  }
  if (j.why === "open") {
    const { between, open } = hostWall!._derived!;
    const [a, b] = between!;
    ctx.diag({
      severity: "error",
      message: `${what} cannot stand between "${a}" and "${b}": \`walls from rooms\` declares that pair open, so the edge they share is already voided`,
      code: "E_WALL_BETWEEN_OPEN",
      span,
      // The clause is in the deriving statement's file; offered only where this opening's is (AF1).
      ...(open!.span && (ctx.sameFile?.(hostWall!._file) ?? true)
        ? { relatedSpans: [{ span: open!.span, message: "the `open between` clause" }] }
        : {}),
      hints: [
        `Remove the ${kind} (the edge is already open), or remove the \`open between\` clause and keep the wall with the ${kind} in it.`,
      ],
    });
    return null;
  }
  if (j.fault) {
    const { fault } = j;
    // Nor is a position in a demolished wall legal: it hosts nothing, wherever the span stands.
    const gone = hostWall?.status === "demolish";
    const met = meetingWalls(ctx);
    const fit = gone ? fault.fit : clearFit(c, fault.fit, host, run, kind, width, met, ctx);
    if (!fit) {
      ctx.diag(nibRefusal(fault, host, what, span, ctx, [UNREAD_HINT]));
      return null;
    }
    const legal = nearestLegal(c, width, fit, flushOk, ctx.grid, run);
    // A wall lying on part of this host can take the nearest legal span too, and then it would refuse.
    const alone = legal === undefined || bodies.length === 1 || bodiesUnder(bodies, legal, width, run).length === 1;
    if (gone || !alone) {
      ctx.diag(nibRefusal(fault, host, what, span, ctx, [gone ? DEMOLISHED_HINT : ONE_WALL_HINT]));
      return null;
    }
    if (legal !== undefined) {
      const offer = (fit: HostFit, legal: number, note = "") => {
        const positions = nibMoves(c, width, fit, flushOk, ctx, run).flatMap((t) => quote(t, host) ?? []);
        const hint = movesHint(positions.length ? positions : [{ s: legal }], c, where, run, placed.anchor);
        return { hint, moves: positions.flatMap((q) => edit(q, note) ?? []) };
      };
      const make = (unread: boolean) => {
        const { hint, moves } = offer(fit, legal, unread ? COLUMNS_UNREAD : "");
        const hints = [unread ? `${hint}${COLUMNS_UNREAD_HINT}` : hint];
        return nibRefusal(fault, host, what, span, ctx, hints, moves);
      };
      reportThenColumns(make, kind, ctx, () => {
        const clear = clearFit(c, fit, host, run, kind, width, met, ctx, true);
        if (!clear) return undefined;
        const say = (hint: string, moves: readonly PosEdit[]) => ({
          code: "E_OPENING_NIB",
          hints: [hint],
          fixes: openingMoveFix(moves) ?? [],
        });
        const at = nearestLegal(c, width, clear, flushOk, ctx.grid, run);
        const alone = at !== undefined && (bodies.length === 1 || bodiesUnder(bodies, at, width, run).length === 1);
        if (!alone && clear.partial) return say(UNREAD_HINT, []);
        const { hint, moves } = alone ? offer(clear, at) : offer(fit, legal, COLUMN_NOTE);
        return say(alone ? hint : `${hint}${COLUMN_HINT}`, moves);
      });
    } else if (fit.partial) ctx.diag(nibRefusal(fault, host, what, span, ctx, [UNREAD_HINT]));
    else {
      const moves: PosEdit[] = [];
      // The same judgement with every wall met, so the width advice keeps off them too.
      const wide = fit === fault.fit ? fault : checkNibs(c, width, fit, flushOk, run);
      // Width advice waits for openings written later on the same wall.
      // Until we can check them, publish neither an edit nor a width.
      const single = !multipleRuns && bodies.length === 1;
      const noFit = `No position${single ? "" : " on this wall"} fits this width${fit === fault.fit ? "" : " clear of the walls that meet it"}.`;
      const d = nibRefusal(fault, host, what, span, ctx, [noFit]);
      const mid = snap(midpoint(run));
      // The 300 mm window minimum applies only to suggestions.
      const here = fittingWidth(wide, ctx.grid);
      // On a pair with several runs, `at center` would not pick this one.
      const centered = !single || c === mid ? 0 : fittingWidth(checkNibs(mid, width, fit, flushOk, run), ctx.grid);
      const target = editable && ctx.widthSpan;
      /** What else has to come down in a doorway that wide. One edit cannot say it, so none is offered then. */
      const sized = (w: number): string => (ctx.doorSizes ? sizesToMatch(ctx.doorSizes, { width: w }) : "");
      if (!ctx.diagWithOpenings) ctx.diag(d);
      else
        ctx.diagWithOpenings(d, (others, inInstance) => {
          // Each candidate needs its own panel length. Prepay both the
          // keep-out scan and the clearance check before allocating stretches. `note` is set where a column stands
          // in front of it, or may.
          const candidate = (at: Point, width: number) => {
            const opening = { ...ctx.leaf, at, host, width };
            if (kind === "window" ? width < 300 : activeLeafWidth(opening) < MIN_DOOR_WIDTH_MM) return;
            if (!tryChargeAdvice(2 * (others.length + 2))) return;
            const outs = keepOuts(host, [], new Set(), false, others, panelOf(opening));
            if (!clearAt(alongHost(host, at)!, width / 2, outs)) return;
            // Every wall is read by `fittingWidth` already. What is left is the columns.
            const s = along(run, at);
            const more = clearFit(s, { ...fit, js: [], partial: false }, host, run, kind, width, met, ctx, true);
            const column = more?.js.some(
              (j) => j.lo < s + width / 2 - JUNCTION_EPS && j.hi > s - width / 2 + JUNCTION_EPS,
            );
            return { opening, note: !more ? COLUMNS_UNREAD_HINT : column ? COLUMN_HINT : "" };
          };
          /** A width that keeps off the columns too, where one does, else `wide` with its note. The columns are read as
           *  they stand in the way of `wide`: a narrower leaf swings less far, so a wider clear one may exist. Of a
           *  cased opening that `wide` leaves no doorway's width of, only a doorway's width or less can be clear. */
          const widest = (s: number, wide: number) => {
            const first = candidate(pointOn(run, s), wide);
            if (!first?.note) return first && { ...first, width: wide };
            const read = kind === "opening" ? Math.min(wide, DOORWAY_WIDTH_MM) : wide;
            const clear = clearFit(s, fit, host, run, kind, read, met, ctx, true);
            const less = clear ? fittingWidth(checkNibs(s, width, clear, flushOk, run), ctx.grid) : 0;
            const second = less > 0 && less < wide ? candidate(pointOn(run, s), less) : undefined;
            return second && !second.note ? { ...second, width: less } : { ...first, width: wide };
          };
          const stands = widest(c, here);
          const text = `width ${plainDigits(stands?.width ?? 0)}`;
          const outside = inInstance ? OUTSIDE_UNREAD : "";
          const title = stands
            ? `The widest fit here is \`${text}\`${sized(stands.width)}.${stands.note}${outside}`
            : noFit;
          if (stands && target && !sized(stands.width)) moves.push({ span: target, text, title });
          const hints = [title];
          const middle = centered > here ? widest(mid, centered) : undefined;
          if (middle && middle.width > (stands?.width ?? 0) && (!middle.note || !stands || stands.note))
            hints.push(
              `For more width, use \`at center width ${plainDigits(middle.width)}\`${sized(middle.width)}.${middle.note}${outside}`,
            );
          return { code: "E_OPENING_NIB", hints, ...fixesFrom(openingMoveFix(moves)), stands: stands?.opening };
        });
    }
    return null;
  }
  return { at, host, relation: withValue(relation, pos, placed.v) };
}

/**
 * AF9's alternative for an opening on one partition of a room's edge (`E_OPENING_NO_SHARED_WALL`),
 * as the clause that replaces `on <room>.<edge> …`, or `undefined`. A door or cased opening on a
 * partition `walls from rooms` derived between two rectangles: `between` them, which stands in the
 * same wall. A window: the room's one exterior edge, when the same position words land it legally
 * there; with several exterior edges, or when they do not, the placeholder skeleton. Each position
 * is judged by {@link judgeLanding}; every scan is charged before it runs, on this refusal path only.
 */
function otherEdge(
  hostWall: RWall | undefined,
  pos: AttachPos,
  placed: OnRun,
  relation: OpeningRelation,
  width: number,
  flushOk: boolean,
  kind: Kind,
  ctx: RelationCtx,
): { text: string; title: string; placeholder?: true; between?: true } | undefined {
  const room = splitDatum(relation.edge ?? "")?.room;
  const table = ctx.datums?.table;
  if (room === undefined || table === undefined) return undefined;
  const tail = relation.at === undefined ? "" : ` at ${relation.at}`;
  /** Is a span the same words put on `r` legal there? Only words that name no other datum are read. */
  const lands = (r: Run, ext: boolean): boolean => {
    const v = placed.v;
    const t =
      pos.kind === "default" || pos.kind === "center"
        ? midpoint(r)
        : pos.kind === "from" && "word" in pos.from && v !== undefined
          ? fromEnd(r, placed.anchor.end, v)
          : undefined;
    if (t === undefined) return false;
    const bodies = bodiesOn(r, ctx.walls);
    if (!bodies.length) return false;
    const p = ctx.snapPt(pointOn(r, t));
    const j = judgeLanding(along(r, p), width, bodies, r, ext, flushOk, ctx);
    if (j.host === undefined || j.why || j.wall?.status === "demolish") return false;
    // `between` names the wall the opening already stands in. Another edge is a place the author did not write.
    return !ext || !wallInTheWay(along(r, p), j.host, r, kind, width, ctx);
  };
  if (kind !== "window") {
    const pair = hostWall?._derived?.between;
    const other = pair?.[0] === room ? pair[1] : pair?.[1] === room ? pair[0] : undefined;
    const A = table.rooms.get(room);
    const B = other && table.rooms.get(other);
    const run = A && B && sharedRun(A, B);
    if (!run || !lands(run, false)) return undefined;
    const to = `between ${room} and ${other}`;
    return {
      text: to,
      title: `make it an opening into "${other}": \`${to}${tail}\` stands in the same wall`,
      between: true,
    };
  }
  chargeSteps(4);
  const edges = (["top", "bottom", "left", "right"] as const).flatMap((side) => {
    const e = edgeOfRoom(table, room, side);
    if (!e) return [];
    const r = edgeRun(e);
    const bodies = bodiesOn(r, ctx.walls);
    chargeSteps(bodies.length * ctx.walls.length);
    const ext = bodies.some((s) => s.category === "exterior" && wallOfSeg(ctx.walls, s)?.status !== "demolish");
    return ext ? [{ side, r }] : [];
  });
  if (edges.length === 0) return undefined;
  const [one] = edges;
  if (edges.length === 1 && lands(one!.r, true)) {
    const to = `${room}.${one!.side}`;
    return { text: to, title: `move the window to \`on ${to}${tail}\`, the room's one exterior edge` };
  }
  return {
    text: `<exterior edge of "${room}">`,
    title: `put the window on an exterior edge of "${room}" (${edges.map((e) => `${room}.${e.side}`).join(", ")})`,
    placeholder: true,
  };
}

/**
 * The nib refusal's hint (finding F1): one position, or each of two with its distance from the
 * written centre, nearer first, saying so when they are equally near.
 */
function movesHint(
  moves: ReadonlyArray<{ s: number }>,
  c: number,
  where: string,
  run: Run,
  anchor: OnRun["anchor"],
): string {
  const q = ({ s }: { s: number }): string =>
    `\`${where} at ${legalText(anchor, s, run)}\` (centre at ${alongText(run, s)}`;
  const [m, n] = moves;
  if (n === undefined) return `The nearest legal position is ${q(m!)}).`;
  const a = numStr(Math.abs(m!.s - c));
  const b = numStr(Math.abs(n.s - c));
  return a === b
    ? `Two positions are equally near, ${a} mm either way: ${q(m!)}) and ${q(n)}).`
    : `The nearest legal positions are ${q(m!)}, ${a} mm away) and ${q(n)}, ${b} mm away).`;
}

/**
 * The centres a nib refusal's fix may offer (card AF9, design §3), before the round trip and the
 * judge: the walls meeting the host within its extent `[R0, R1]` cut it into bays, a move stays in
 * its bay, and a bay's legal centres are one interval, each end rounded inward to the grid, and, for
 * a cased opening, the centre whose jamb is exactly flush with each meeting wall's face (finding F2),
 * when its whole span passes there. An interval's low end is the bay's start plus half the width,
 * and the nib past every meeting wall's face at or before that start (a wall lying wholly before
 * `R0` included, which leaves the host's own end free: red team round 2, S-A); its high end
 * mirrors that. The written centre inside a bay gets the nearest legal centre on each side of it
 * there; on a meeting wall's body, the nearest in each bay beside it; with none in its bay, the
 * nearest in the next bay with one, either way. Nearer first, then the smaller coordinate. Every
 * scan is charged before it runs: one step per meeting wall to sort them, one per wall a bay's ends
 * read, and each flush check's own scan.
 */
function nibMoves(c: number, width: number, fit: HostFit, flushOk: boolean, ctx: RelationCtx, run: Run): number[] {
  const { R0, R1, need } = fit;
  chargeSteps(fit.js.length + 1);
  // A column cuts no bay, since the wall goes on behind it: it only takes centres out of one.
  const sorted = [...fit.js].sort((p, q) => p.lo - q.lo);
  const js = sorted.filter((j) => !isColumn(j));
  const columns = sorted.filter(isColumn);
  const w2 = width / 2;
  const g = ctx.grid;
  // The nearest valid centre on each side. A bay containing the refused
  // centre takes precedence over every other bay as soon as it has a fit.
  let left = -Infinity;
  let right = Infinity;
  let local = false;
  let a = R0;
  for (const j of [...js, undefined]) {
    if (j && (j.hi <= R0 || j.lo >= R1)) continue;
    const b = j ? j.lo : R1;
    if (b > a) {
      chargeSteps(js.length + 1);
      let lo = a + w2;
      let hi = b - w2;
      for (const x of js) {
        const nib = x.nib ?? need;
        if (x.hi <= a + JUNCTION_EPS) lo = Math.max(lo, x.hi + nib + w2);
        if (x.lo >= b - JUNCTION_EPS) hi = Math.min(hi, x.lo - nib - w2);
      }
      const offer = (p: number, q: number) => {
        if (p > q) return;
        if (a <= c && c <= b) {
          if (!local) {
            left = -Infinity;
            right = Infinity;
            local = true;
          }
        } else if (local) return;
        if (q <= c) left = Math.max(left, q);
        if (p >= c) right = Math.min(right, p);
      };
      const between = (p: number, q: number) =>
        g > 0 ? offer(Math.ceil(p / g) * g, Math.floor(q / g) * g) : offer(p, q);
      for (const k of columns) {
        between(lo, Math.min(hi, k.lo - w2));
        lo = Math.max(lo, k.hi + w2);
      }
      between(lo, hi);
      // A flush point must be exactly writable, and clear the opposite jamb too.
      const flush = (face: number, t: number) => {
        if (!flushOk || (g > 0 && Math.round(t / g) * g !== t)) return;
        if (!js.some((x) => Math.abs(x.hi - face) <= JUNCTION_EPS || Math.abs(x.lo - face) <= JUNCTION_EPS)) return;
        if (!checkNibs(t, width, fit, true, run)) offer(t, t);
      };
      flush(a, a + w2);
      flush(b, b - w2);
    }
    if (j) a = Math.max(a, Math.min(j.hi, R1));
  }
  return [left, right].filter(Number.isFinite).sort((p, q) => Math.abs(p - c) - Math.abs(q - c));
}

/** `E_OPENING_NIB` for a span {@link nibFault} found wanting. */
function nibRefusal(
  fault: NonNullable<ReturnType<typeof nibFault>>,
  host: WallSegment,
  what: string,
  span: Span,
  ctx: RelationCtx,
  hints: string[],
  moves: readonly PosEdit[] = [],
): Diagnostic {
  const {
    junction,
    nib,
    run,
    c,
    width,
    fit: { R0, R1, need },
  } = fault;
  const boundary = junction?.boundary;
  const extent = spanText(c, width, run);
  let why: string;
  if (junction) {
    const w = wallOfSeg(ctx.walls, junction.wall);
    const name = w ? (boundary ? openBoundaryPhraseOf(w) : wallPhraseOf(w)) : `wall "${junction.wall.wallId}"`;
    const end = atFreeEnd(junction);
    why =
      nib === undefined
        ? `${name}${end && `${end},`} ${boundary ? "lies" : "stands"} inside its span ${extent}`
        : `its span ${extent} leaves a jamb ${numStr(nib)} mm from the ${boundary ? "edge" : "face"} of ${name}${end}`;
  } else {
    why = `its span ${extent} runs past the end of the wall it can stand in there (${rangeText(run, R0, R1)})`;
  }
  const measure = boundary ? "that edge" : "a meeting wall's face";
  return {
    severity: "error",
    message: `${what} is refused, not moved: ${why}. A jamb needs at least ${numStr(need)} mm of wall to ${measure} (the larger of ${numStr(JUNCTION_NIB_DEFAULTS.minJunctionNibMm)} mm and half the ${numStr(host.thickness)} mm wall)`,
    code: "E_OPENING_NIB",
    span,
    hints,
    ...fixesFrom(openingMoveFix(moves)),
  };
}

const cornerDiag = (message: string, span: Span | undefined, hints?: string[]): Diagnostic => ({
  severity: "error",
  message,
  code: "E_WINDOW_CORNER",
  ...(span ? { span } : {}),
  ...(hints ? { hints } : {}),
});

/** `on <wall> at corner …` was written: a corner is named by rooms' edges. */
export function cornerOnWall(wall: string, what: string, span: Span | undefined): Diagnostic {
  return cornerDiag(`${what} is placed \`on ${wall} at corner\`, but a corner is read from a room's edges`, span, [
    "Write `window on <room>.<edge> at corner <room>.<edge>`, naming the two edges of the room that meet there.",
  ]);
}

/** The plan-axis box the two walls make at their corner: each wall's thickness across it. */
export function cornerBlock(
  at: Point,
  host: WallSegment,
  other: WallSegment,
): { x0: number; y0: number; x1: number; y1: number } {
  const [hx, hy] =
    host.a.y === host.b.y ? [other.thickness / 2, host.thickness / 2] : [host.thickness / 2, other.thickness / 2];
  return { x0: at.x - hx, y0: at.y - hy, x1: at.x + hx, y1: at.y + hy };
}

/** Does a wall's band reach into `box`, by more than touching it? An axis-aligned wall exactly,
 *  its square caps included; any other by the disc round the box, which errs towards refusing. */
function standsInBlock(s: WallSegment, box: ReturnType<typeof cornerBlock>): boolean {
  const h = s.thickness / 2;
  if (!s.arc && (s.a.x === s.b.x || s.a.y === s.b.y)) {
    return (
      Math.min(s.a.x, s.b.x) - h < box.x1 &&
      box.x0 < Math.max(s.a.x, s.b.x) + h &&
      Math.min(s.a.y, s.b.y) - h < box.y1 &&
      box.y0 < Math.max(s.a.y, s.b.y) + h
    );
  }
  const middle = { x: (box.x0 + box.x1) / 2, y: (box.y0 + box.y1) / 2 };
  return distPointToWallSegment(middle, s) < h + Math.hypot(box.x1 - box.x0, box.y1 - box.y0) / 2;
}

/**
 * Place `window … on <room>.<edge> at corner <room>.<edge>`: `null` after a diagnostic.
 *
 * The two edges name a corner of the room, and it must be a true corner of two walls: on each edge
 * one exterior wall that stays, ENDING exactly there, with no third wall in the block the two make.
 * `width` runs from the free jamb to the other wall's outer face, so the centre comes from that
 * face and is not snapped: snapping it would open the corner again. The free jamb keeps the rule of
 * every relational opening. Whether the window on the other wall is written is settled when the
 * group has resolved (`windowEl.settle`).
 */
function placeCorner(
  attach: OpeningAttach,
  pos: Extract<AttachPos, { kind: "corner" }>,
  run: Run,
  kind: Kind,
  width: number,
  ctx: RelationCtx,
  what: string,
): Placed | null {
  const span = attach.span ?? pos.span;
  const refuse = (message: string, hints?: string[]): null => {
    ctx.diag(cornerDiag(`${what} cannot run to a corner there: ${message}`, span, hints));
    return null;
  };
  if (kind !== "window") {
    ctx.diag(cornerDiag(`${what} is placed \`at corner\`, and only a window turns a corner`, span));
    return null;
  }
  if (!(width > 0)) return null; // Refused already, as a width.
  const edge = readEdge(pos.edge, pos.span, ctx, what);
  if (!edge) return null;
  const room = splitDatum(attach.wall)?.room;
  if (splitDatum(pos.edge)?.room !== room) {
    return refuse(`\`${pos.edge}\` is an edge of another room, and a corner is named by two edges of one room`, [
      `Name the edge of "${room}" that meets \`${attach.wall}\` at the corner: \`at corner ${room}.<edge>\`.`,
    ]);
  }
  const end = runEndMet(edge, run);
  if (end === undefined) {
    return refuse(`\`${pos.edge}\` does not meet \`${attach.wall}\` at an end of it, so the two make no corner`, [
      room !== undefined && ctx.datums?.table.rings.has(room)
        ? "A polygon's side words name its outermost runs, which meet only at convex corners, so a re-entrant corner has no word: stand the windows clear of it with `at <mm> from <room>.<edge>`."
        : `Name an edge of "${room}" that crosses \`${attach.wall}\` at one of its ends.`,
    ]);
  }
  const corner = pointOn(run, run[end]);
  const across = edgeRun(edge);
  const bodies = bodiesOn(run, ctx.walls);
  const facing = bodiesOn(across, ctx.walls);
  chargeSteps((bodies.length + facing.length) * ctx.walls.length);
  /** The one wall on `list` ending at the corner, or why there is none. */
  const wallOn = (list: readonly WallSegment[], name: string, line: Run): WallSegment | string => {
    const ending = list.filter((s) => samePoint(s.a, corner) || samePoint(s.b, corner));
    if (ending.length === 0) {
      const at = along(line, corner);
      const passes = list.some((s) => {
        const [lo, hi] = extent(s, line);
        return lo < at && at < hi;
      });
      return passes ? `the wall on \`${name}\` runs on past the corner` : `no wall on \`${name}\` reaches the corner`;
    }
    if (ending.length > 1) return `${ending.length} walls on \`${name}\` end at the corner`;
    const s = ending[0]!;
    const w = wallOfSeg(ctx.walls, s);
    if (s.category !== "exterior") return `the wall on \`${name}\` there is ${an(s.category)}`;
    return w?.status === "demolish" ? `the wall on \`${name}\` there is marked \`status demolish\`` : s;
  };
  const host = wallOn(bodies, attach.wall, run);
  if (typeof host === "string") return refuse(host, [CORNER_HINT]);
  const other = wallOn(facing, pos.edge, across);
  if (typeof other === "string") return refuse(other, [CORNER_HINT]);
  if (!(width > other.thickness)) {
    return refuse(
      `its ${numStr(width)} mm would end inside the ${numStr(other.thickness)} mm wall on \`${pos.edge}\`: \`width\` runs from the free jamb to that wall's outer face`,
      [`Make it wider than ${numStr(other.thickness)} mm.`],
    );
  }
  const walls = meetingWalls(ctx);
  chargeSteps(walls.count + 1);
  const box = cornerBlock(corner, host, other);
  const third = walls.segs.find(
    (s) => !sameSeg(s, host) && !sameSeg(s, other) && s.thickness > 0 && standsInBlock(s, box),
  );
  if (third) {
    const w = wallOfSeg(ctx.walls, third);
    return refuse(`${w ? wallPhraseOf(w) : `wall "${third.wallId}"`} stands at the corner too`, [CORNER_HINT]);
  }
  const fit = hostFit(host, run, walls);
  fit.js = fit.js.filter((j) => !sameSeg(j.wall, other));
  const sign = end === "r1" ? 1 : -1;
  const outer = run[end] + (sign * other.thickness) / 2;
  // The outer jamb stays on the far face for the refusal and its width hint.
  fit[end === "r1" ? "R1" : "R0"] = outer;
  const centre = (w: number) => outer - (sign * w) / 2;
  const c = centre(width);
  const under = bodiesUnder(bodies, c, width, run);
  if (under.length > 1) return refuse(`${under.length} walls lie on its span`, [ONE_WALL_HINT]);
  const fault = checkNibs(c, width, fit, false, run);
  if (fault) {
    const clear = clearFit(c, fit, host, run, kind, width, walls, ctx);
    if (!clear || clear.partial) {
      ctx.diag(nibRefusal(fault, host, what, span, ctx, [UNREAD_HINT]));
      return null;
    }
    const { need } = fit;
    const js = clear.js.filter((j) => !sameSeg(j.wall, other));
    chargeSteps(2 * js.length + 1);
    const free =
      end === "r1"
        ? Math.max(fit.R0, maxOf(js.map((j) => j.hi + need)))
        : Math.min(fit.R1, minOf(js.map((j) => j.lo - need)));
    const available = sign * (outer - free);
    const w = ctx.grid ? Math.floor(available / ctx.grid) * ctx.grid : available;
    const widest = w > other.thickness && !nibFault(centre(w), w, { ...fit, js }, false, run) ? w : undefined;
    ctx.diag(
      nibRefusal(fault, host, what, span, ctx, [
        widest === undefined
          ? `No width fits between that corner and the walls that meet \`${attach.wall}\`: move a wall, or take the window off the corner.`
          : `The widest window that fits is \`on ${attach.wall} at corner ${pos.edge} width ${numStr(widest)}\`.`,
      ]),
    );
    return null;
  }
  return {
    at: pointOn(run, c),
    host,
    relation: relationOf(attach),
    corner: { at: corner, other },
  };
}

/** The advice for a corner that is not one of two walls alone. */
const CORNER_HINT =
  "A window runs to a corner where two exterior walls end and nothing else stands: place it `at <mm> from <room>.<edge>` clear of the junction, or change the walls.";

/** The advice for a run that carries two walls where no position can tell them apart. */
const ONE_WALL_HINT =
  "Make it one wall on that line (remove the authored wall lying on the derived one, or join the pieces), or place the opening `on <wall> at …` on the wall you mean.";

/** A wall name `on <wall>` reads back: a dotted identifier, never a derived `exterior~2`. */
const WALL_NAME = /^[A-Za-z_][A-Za-z0-9_]*(\.[A-Za-z_][A-Za-z0-9_]*)*$/;

/** A piece of a run that stands, with the wall it is of. */
interface PartyWall {
  s: WallSegment;
  w: RWall;
}

/**
 * The walls of a run where a placed component and another, or the plan itself, each draw one on the line
 * (two units side by side, RM9.564), or `undefined` where one of them drew every wall there. `walls` are
 * the wall of each of `bodies`, which the refusal looks up to name them: no scan of its own.
 */
function partyWalls(
  bodies: readonly WallSegment[],
  walls: ReadonlyMap<WallSegment, RWall | undefined>,
): PartyWall[] | undefined {
  const standing = bodies.flatMap((s) => {
    const w = walls.get(s);
    return w && w.status !== "demolish" && !w._derived?.open ? [{ s, w }] : [];
  });
  return new Set(standing.map(({ w }) => w._instance)).size < 2 ? undefined : standing;
}

/** What is true of any {@link partyWalls} run, wherever the opening goes. */
function drawnTwice(standing: readonly PartyWall[], run: Run): string {
  const list = (xs: readonly string[]): string =>
    xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`;
  const names = [...new Set(standing.map(({ w }) => `"${w.id}"`))];
  const owners = [...new Set(standing.map(({ w }) => (w._instance === undefined ? "the plan" : `"${w._instance}"`)))];
  // Walls that only follow each other along the line share no opening.
  const ext = standing.map(({ s }) => extent(s, run));
  const lapped = maxOf(ext.map(([lo]) => lo)) < minOf(ext.map(([, hi]) => hi)) - JUNCTION_EPS;
  return `${list(names)} stand on one line, drawn by ${list(owners)}${lapped ? ": where they lie on each other an opening in one is cut through them all, so none has to go" : ", so none has to go"}.`;
}

/**
 * The advice for {@link partyWalls}: no wall is to be removed. The position quoted is the written one, or
 * the nearest that keeps its nibs and clears the openings `others`, on the first such wall one name picks,
 * and as a point. Read on the refusal path alone; past the advice allowance it quotes no position.
 */
function reportParty(
  d: Diagnostic,
  standing: readonly PartyWall[],
  { c, width, run, kind, where }: Landing,
  ctx: RelationCtx,
  rest: string[],
): void {
  const drawn = drawnTwice(standing, run);
  const plain = `${drawn} Place the opening \`on <wall> at …\` on the wall you mean, or \`at (x,y)\`.`;
  d.hints = [plain, ...rest];
  if (ctx.diagWithOpenings) ctx.diagWithOpenings(d, answer);
  else ctx.diag({ ...d, hints: answer([], false)?.hints ?? d.hints });

  function answer(others: readonly Standing[], inInstance: boolean) {
    const points = wallPoints(ctx.walls);
    if (!tryChargeAdvice(standing.length * (7 * (ctx.walls.length + points) + others.length))) return;
    const covers = ({ s }: PartyWall): boolean => {
      const [lo, hi] = extent(s, run);
      return lo <= c && c <= hi;
    };
    // One name must pick one wall: `on exterior` names every exterior wall.
    const named = ({ w }: PartyWall): boolean =>
      WALL_NAME.test(w.id) && ctx.walls.filter((x) => x.id === w.id || x.category === w.id).length === 1;
    const { segs, voided } = meetingWalls(ctx);
    const step = ctx.grid > 0 ? ctx.grid : 1;
    // Which wall a point reads as standing in decides which way a pocket door slides: clear both ways.
    const panel = panelOf({ ...ctx.leaf, width });
    const reach = Math.max(panel.a, panel.b);
    const none = `${drawn} No position on this edge fits ${an(numStr(width))} mm opening clear of the walls that meet it and the openings there: narrow it.`;
    const first = find(true);
    if (first) return first;
    // With a column in front of every place, or no column read, the nearest is given all the same, and says so.
    const note = first === null ? COLUMN_HINT : COLUMNS_UNREAD_HINT;
    const second = (ctx as PositionAdvice).hasColumns?.() ? find(false, note) : undefined;
    return second || (first === null ? { hints: [none, ...rest] } : undefined);

    /** The nearest place: null when there is none, undefined when it could not be looked for. */
    function find(columns: boolean, note = "") {
      const own: Stretch[][] = [];
      for (const { s } of standing) {
        const more = standsBeside({ ...ctx.leaf, at: s.a, width, host: s }, kind, segs, ctx, columns);
        if (!more) return;
        own.push([...keepOuts(s, segs, voided, kind === "door", others, { a: reach, b: reach }), ...more]);
      }
      let stretches = 0;
      for (const k of own) stretches += k.length;
      for (const p of [...standing].sort((x, y) => Number(covers(y)) - Number(covers(x)))) {
        const { s, w } = p;
        if (!tryChargeAdvice(8 * stretches)) return;
        const len = segmentLength(s);
        // What each of the other walls keeps clear on its own length counts too: a point may read as
        // standing in any of them, and they may differ in thickness.
        const outs = standing.flatMap((o, i) => {
          if (o.s === s) return own[i]!;
          const [a, b] = [alongHost(s, o.s.a)!, alongHost(s, o.s.b)!];
          const on = (t: number): number => a + (b > a ? 1 : -1) * Math.min(Math.max(t, 0), Math.abs(b - a));
          // A stretch whose ends are crossed bars less than its own length, so its ends are never put in order.
          return own[i]!.map((k) => (b > a ? { lo: on(k.lo), hi: on(k.hi) } : { lo: on(k.hi), hi: on(k.lo) }));
        });
        // The run may be shorter than the wall: stay on the edge the two rooms share.
        const ends = [run.r0, run.r1].map((t) => alongHost(s, pointOn(run, t))!).sort((x, y) => x - y);
        outs.push({ lo: -Infinity, hi: ends[0]! }, { lo: ends[1]!, hi: Infinity });
        const want = Math.min(Math.max(alongHost(s, pointOn(run, c))!, 0), len);
        let before = 0;
        for (const x of segmentsOfWall(w)) {
          if (x.index === s.index) break;
          before += segmentLength(x);
        }
        const spots = clearAt(want, width / 2, outs)
          ? [want]
          : ([-1, 1] as const)
              .flatMap((dir) => nearestClear(want, width / 2, outs, dir, step, -before) ?? [])
              .sort((x, y) => Math.abs(x - want) - Math.abs(y - want));
        for (const t of spots) {
          const at = ctx.snapPt(segmentPointAlong(s, t));
          const lands = alongHost(s, at);
          if (lands === undefined || !clearAt(lands, width / 2, outs)) continue;
          const point = `\`at (${numStr(at.x)},${numStr(at.y)})\``;
          const write = named(p) ? `\`on ${w.id} at ${numStr(before + lands)}\` or ${point}` : point;
          return {
            hints: [
              `${drawn} In place of \`${where} at …\` write ${write}.${note}${inInstance ? OUTSIDE_UNREAD : ""}`,
              ...rest,
            ],
            stands: { ...ctx.leaf, at, width, host: s },
          };
        }
      }
      return null;
    }
  }
}

/** The advice for an opening whose only wall is coming down: no position there would resolve. */
const DEMOLISHED_HINT =
  "That wall is marked `status demolish` and hosts nothing: host the opening on a wall that stays, or keep the wall.";

/** `3 wall runs (…)`: what a run carries, each wall named once. */
function wallRuns(bodies: readonly WallSegment[], phrase: (s: WallSegment) => string): string {
  const names = [...new Set(bodies.map(phrase))];
  return `${bodies.length} wall runs (${names.join(", ")}${names.length < bodies.length ? ", in pieces" : ""})`;
}

/** `x 2400–3600`: an opening's span along its run. */
const spanText = (c: number, width: number, run: Run): string => rangeText(run, c - width / 2, c + width / 2);

/** Where an opening landed on a run, and the words a refusal quotes it in. */
interface Landing {
  c: number;
  width: number;
  flushOk: boolean;
  kind: Kind;
  anchor: OnRun["anchor"];
  where: string;
  runWord: string;
  run: Run;
  /** AF9: the fix's move to `t` in `host` (see `placeOnRun`). */
  move(t: number, host?: WallSegment, note?: string): PosEdit | undefined;
}

/** Why a span on a room's edge has no wall of its own, given the bodies it lies on. */
function landingText(
  under: readonly WallSegment[],
  { c, width, run }: Landing,
  phrase: (s: WallSegment) => string,
): string {
  const span = `its span ${spanText(c, width, run)}`;
  if (under.length === 0) return `${span} stands on none of them`;
  return under.length === 1
    ? `${span} stands on ${phrase(under[0]!)}, not on an exterior wall`
    : `${span} lies on ${under.length} of them`;
}

/**
 * Several walls on one run. A shared edge is always ambiguous (no `under`). On a room's edge with
 * an exterior wall standing somewhere on the edge the position is what failed, so it is the
 * ambiguity and the hint quotes positions. With none, no position could help: it is the refusal one
 * partition gets. A wall is named for what it is: an `open between` boundary voided over its whole
 * span has nothing built along it, and a `status demolish` wall is on the sheet but hosts nothing.
 * Reading each wall's status is charged before the scan, and only on this path.
 */
function refuseHost(
  bodies: readonly WallSegment[],
  under: readonly WallSegment[] | undefined,
  landing: Landing,
  what: string,
  span: Span,
  ctx: RelationCtx,
): void {
  if (under) chargeSteps(bodies.length * ctx.walls.length);
  const { where, runWord, kind } = landing;
  const walls = under && meetingWalls(ctx);
  const hosts = new Map(bodies.map((s) => [s, wallOfSeg(ctx.walls, s)] as const));
  const phrase = (s: WallSegment): string => {
    const w = hosts.get(s);
    if (!w) return `wall "${s.wallId}"`;
    if (!walls) return wallPhraseOf(w);
    if (w.status === "demolish") return `${wallPhraseOf(w)} (\`status demolish\`)`;
    return walls.voided.has(w.id) ? openBoundaryPhraseOf(w) : wallPhraseOf(w);
  };
  const standing = under
    ? bodies.filter((s) => s.category === "exterior" && hosts.get(s)?.status !== "demolish")
    : bodies;
  const one = under?.length === 1 ? hosts.get(under[0]!) : undefined;
  const between =
    kind !== "window" && one !== undefined && one._derived?.open === undefined && one.status !== "demolish"
      ? ["Place it `between <room> and <room>` for an opening into the neighbouring room."]
      : [];
  if (!standing.length) {
    ctx.diag({
      severity: "error",
      message: `${what} needs an exterior wall on \`${where}\`, but none stands there: the ${runWord} carries ${wallRuns(bodies, phrase)}`,
      code: "E_OPENING_NO_SHARED_WALL",
      span,
      hints: [`Use an edge of the room that faces outside.`, ...between],
    });
    return;
  }
  const fit = walls
    ? edgeHints(bodies, standing, landing, walls, ctx)!
    : { hints: [ONE_WALL_HINT], moves: [], quoted: 0 };
  const party = fit.hints[0] === ONE_WALL_HINT ? partyWalls(standing, hosts) : undefined;
  const carries = wallRuns(bodies, party ? (s) => `wall "${s.wallId}"` : phrase);
  const d: Diagnostic = {
    severity: "error",
    message:
      `${what} cannot tell which wall to stand in: the ${runWord} \`${where}\` names carries ${carries}` +
      (under ? `, and ${landingText(under, landing, phrase)}` : ""),
    code: "E_OPENING_HOST_AMBIGUOUS",
    span,
  };
  if (party) reportParty(d, party, landing, ctx, between);
  else {
    const make = ({ hints, moves }: { hints: string[]; moves: readonly PosEdit[] }) => ({
      ...d,
      code: "E_OPENING_HOST_AMBIGUOUS",
      hints: [...hints, ...between],
      ...fixesFrom(openingMoveFix(moves)),
    });
    if (!walls || !fit.quoted) ctx.diag(make(fit));
    else
      reportThenColumns(
        (unread) => make(unread ? columnsUnread(fit) : fit),
        kind,
        ctx,
        () => {
          const got = edgeHints(bodies, standing, landing, walls, ctx, true);
          return (
            got && {
              code: "E_OPENING_HOST_AMBIGUOUS",
              hints: [...got.hints, ...between],
              fixes: openingMoveFix(got.moves) ?? [],
            }
          );
        },
      );
  }
}

/**
 * What to write for each exterior wall that stands on a room's edge: the nearest position in it alone.
 * The position is read through {@link hostFit} and the same check a placement gets, so a quoted one
 * resolves, and keeps off the walls of {@link clearFit}. Each body's scan is charged before it runs.
 * With `columns` it keeps off those too where it can: undefined when they could not be read. `quoted`: how many of
 * the hints, the first ones, quote a position.
 */
function edgeHints(
  bodies: readonly WallSegment[],
  standing: readonly WallSegment[],
  { c, width, flushOk, kind, where, runWord, anchor, run, move }: Landing,
  walls: ReturnType<typeof meetingWalls>,
  ctx: RelationCtx,
  columns = false,
): { hints: string[]; moves: PosEdit[]; quoted: number } | undefined {
  const exteriors = [...standing].sort((p, q) => extent(p, run)[0] - extent(q, run)[0]);
  const fits: string[] = [];
  const moves: PosEdit[] = [];
  let doubled = false;
  let unread = false;
  for (const s of exteriors) {
    const read = hostFit(s, run, walls);
    const fit = clearFit(c, read, s, run, kind, width, walls, ctx);
    const clear = fit && columns ? clearFit(c, fit, s, run, kind, width, walls, ctx, true) : fit;
    if (fit && !clear) return undefined;
    if (!fit || !clear || (clear.partial && nearestLegal(c, width, clear, flushOk, ctx.grid, run) === undefined)) {
      unread = true;
      continue;
    }
    const on = (at: number | undefined) => at !== undefined && bodiesUnder(bodies, at, width, run).length === 1;
    let legal = nearestLegal(c, width, clear, flushOk, ctx.grid, run);
    const blocked = clear !== fit && !on(legal);
    if (blocked) legal = nearestLegal(c, width, fit, flushOk, ctx.grid, run);
    if (legal === undefined) continue;
    if (on(legal)) {
      const reach = rangeText(run, read.R0, read.R1);
      const note = blocked ? COLUMN_NOTE : "";
      fits.push(`\`${where} at ${legalText(anchor, legal, run)}\` stands in the exterior wall on ${reach}${note}.`);
      const m = move(legal, s, note);
      if (m) moves.push(m);
    } else doubled = true;
  }
  const quoted = fits.length;
  if (!quoted) {
    fits.push(
      doubled
        ? ONE_WALL_HINT
        : unread
          ? UNREAD_HINT
          : `No position along the ${runWord} \`${where}\` names fits ${an(numStr(width))} mm opening with its nibs in an exterior wall: narrow it, or move a wall that meets the ${runWord}.`,
    );
  }
  return { hints: fits, moves, quoted };
}

/** What {@link edgeHints} quotes, saying that no column was looked for. */
const columnsUnread = ({ hints, moves, quoted }: { hints: string[]; moves: PosEdit[]; quoted: number }) => ({
  hints: hints.map((h, i) => (i < quoted ? h.replace(/\.$/, `${COLUMNS_UNREAD}.`) : h)),
  moves: moves.map((m) => ({ ...m, title: `${m.title}${COLUMNS_UNREAD}` })),
});

/**
 * Each fault bounds the half-width at this centre. Try its limit on the writable grid
 * and check both jambs again. An end can bind once and a face at most twice (flush,
 * then full nib). A binary search would miss an isolated flush fit.
 */
function fittingWidth(fault: ReturnType<typeof nibFault>, grid: number): number {
  while (fault) {
    const { fit, flushOk, run, c } = fault;
    const cap = 2 * fault.half + JUNCTION_EPS;
    // A positive width that snaps to zero keeps its original value.
    const w =
      grid && cap >= grid
        ? Math.floor(cap / grid) * grid
        : Math.min(Math.floor(cap * 1000), grid ? Math.ceil(grid * 500) - 1 : Infinity) / 1000;
    if (!(w > 0 && w < fault.width)) return 0;
    fault = checkNibs(c, w, fit, flushOk, run);
    if (!fault) return w;
  }
  return 0;
}

/** Check an additional placement, charging both jamb scans before reading either. */
function checkNibs(c: number, width: number, fit: HostFit, flushOk: boolean, run: Run) {
  chargeSteps(2 * fit.js.length + 1);
  return nibFault(c, width, fit, flushOk, run);
}

/** First failed check and the largest half-width that can clear that obstacle.
 * A cased opening may reach the face itself. Inside the nib it must step back. */
export function nibFault(c: number, width: number, fit: HostFit, flushOk: boolean, run: Run) {
  const { R0, R1, js, need } = fit;
  const lo = c - width / 2;
  const hi = c + width / 2;
  const fault = (junction?: JunctionSpan, nib?: number) => ({
    run,
    c,
    width,
    fit,
    flushOk,
    junction,
    nib,
    half: junction
      ? Math.max(junction.lo - c, c - junction.hi) -
        (flushOk && nib === undefined && junction.nib === undefined ? 0 : (junction.nib ?? need))
      : Math.min(c - R0, R1 - c),
  });
  if (lo < R0 - JUNCTION_EPS || hi > R1 + JUNCTION_EPS) return fault();
  for (const j of js) if (j.lo < hi - JUNCTION_EPS && j.hi > lo + JUNCTION_EPS) return fault(j);
  for (const j of js) {
    const nib = Math.max(0, j.hi <= lo + JUNCTION_EPS ? lo - j.hi : j.lo - hi);
    if (nib < (j.nib ?? need) - JUNCTION_EPS && !(flushOk && j.nib === undefined && nib <= FLUSH_MM))
      return fault(j, nib);
  }
  return null;
}

/**
 * The nearest centre (along the run) whose span clears every nib, on the grid the position
 * snaps to, or `undefined` when none does. Candidates: the span pushed just clear of each
 * keep-out (a run end, or a meeting wall grown by the nib), moved onto the grid away from the
 * written centre; each candidate is checked before it is quoted.
 */
function nearestLegal(
  c: number,
  width: number,
  fit: HostFit,
  flushOk: boolean,
  grid: number,
  run: Run,
): number | undefined {
  const { R0, R1, js, need } = fit;
  const w2 = width / 2;
  chargeSteps((2 + js.length * (flushOk ? 4 : 2)) * (2 * js.length + 1) + 1);
  // `exact`: it may not move onto the grid.
  const raw = [
    { t: R0 + w2, exact: false },
    { t: R1 - w2, exact: false },
  ];
  // A cased opening may stand exactly flush with a meeting wall's face (finding F2, AF9): never moved
  // onto the grid, which would leave a sliver of wall.
  for (const j of js) {
    const nib = j.nib ?? need;
    for (const t of [j.hi + nib + w2, j.lo - nib - w2]) raw.push({ t, exact: false });
    if (flushOk && j.nib === undefined) for (const t of [j.hi + w2, j.lo - w2]) raw.push({ t, exact: true });
  }
  let best: number | undefined;
  let distance = Infinity;
  for (const { t, exact } of raw) {
    const s = grid > 0 ? (t >= c ? Math.ceil(t / grid) : Math.floor(t / grid)) * grid : t;
    if ((exact && s !== t) || nibFault(s, width, fit, flushOk, run)) continue;
    const d = Math.abs(s - c);
    if (best === undefined || d < distance || (d === distance && s < best)) {
      best = s;
      distance = d;
    }
  }
  return best;
}

/** A legal centre, as an offset from the end the author measured from (`start` when the
 *  position named no end: `center`, an axis). */
export function legalText(anchor: OnRun["anchor"], t: number, run: Run): string {
  return `${numStr(anchor.end === "r0" ? t - run.r0 : run.r1 - t)} from ${anchor.word}`;
}
