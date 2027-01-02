/**
 * What an opening's placement on a run is read with: the run, the datum lines, the walls lying on it and the
 * nibs they leave (`src/opening-relation.ts` states the rules). Both the placement and its refusals
 * (`src/opening-refusals.ts`) use it, and so do the jamb measures and the editor.
 *
 * This file imports neither of those two: the playground loads the refusals late, and a module that leads
 * back to them would load late with them (`src/roof-dormer-tools.ts`).
 *
 * Step meter: each scan of the walls or of a room's corners is charged before it runs.
 */

import type { AttachPos, OpeningAttach, OpeningBetween, Point } from "./ast.js";
import type { Diagnostic, Span } from "./diagnostics.js";
import type { DoorSizes } from "./door-sizes.js";
import { exprChildren } from "./cursor.js";
import { chargeSteps } from "./expr.js";
import type { Expr } from "./expr.js";
import { add, sub, mul, segmentLength, segmentsOfWall, type WallSegment } from "./geometry.js";
import type { Standing } from "./host-spot.js";
import type { ResolveCtx } from "./registry.js";
import type { OpeningRelation, RWall, WindowCorner } from "./ir.js";
import { fmt3 as numStr, fmtSource } from "./num-format.js";
import {
  FLUSH_MM,
  JUNCTION_EPS,
  requiredOpeningNib,
  type JunctionSpan,
  openBoundaryIds,
  standingJunctionSpans,
} from "./opening-junctions.js";
import type { DatumTable, RoomDatums } from "./room-datums.js";
import { axisRead, COMPASS_DATUM_ALIASES, edgeOfRoom, splitDatum } from "./room-datums.js";
import { type EdgeLine, type RunLine, runPicks, type SideWord, type TileRoom } from "./room-tiling.js";
import { attachPosStr } from "./statement-print-placed.js";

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

export type Cause = NonNullable<Diagnostic["cause"]>;

export type Kind = "door" | "window" | "opening";

/** The position as written, for `describe()` and Plan JSON: `800 from end`, `center`;
 *  `undefined` when none is written. The one printer `arch fmt` uses. */
export function posText(pos: AttachPos): string | undefined {
  return pos.kind === "default" ? undefined : attachPosStr(pos);
}

/** A relational placement's written form, as {@link OpeningRelation}. */
export function relationOf(lead: Clause): OpeningRelation {
  const relation: OpeningRelation = "wall" in lead ? { edge: lead.wall } : { between: [lead.a.id, lead.b.id] };
  const at = posText(lead.pos);
  if (at !== undefined) relation.at = at;
  return relation;
}

/** Per offset expression, whether its printed text stands alone (see {@link standsAlone}). */
export const ALONE = new WeakMap<Expr, boolean>();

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

export const relationLead = (r: OpeningRelation) =>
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
export function readEdge(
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

export const datumDiag = (message: string, span: Span | undefined, hints?: string[]): Diagnostic => ({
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
export function axisLine(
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
export function axisLabelsRead(e: Expr): string[] {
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
 * The run distance at which an axis line `line` crosses a hosted wall's straight run, when it
 * crosses it at exactly one point; `undefined` otherwise (a curved run, a run along the line,
 * none or several crossings). Used for both placement and hints. Only placement reports a refusal.
 */
export function axisCrossingDistance(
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
export type PairRoom = RoomDatums | { ring: readonly Point[] };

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

/** A room of a pair as {@link runPicks} reads it: a rectangle's edges, or a polygon's sides. */
export const edgesOf = (id: string, r: PairRoom): TileRoom =>
  "ring" in r ? { id, shape: "polygon", ring: r.ring } : { id, rect: rectOf(r) };

/** `x 4000` / `y 3000`: a run's line, as a reader looks it up. */
export const lineText = (r: { vertical: boolean; c: number }, c = r.c): string =>
  `${r.vertical ? "x" : "y"} ${numStr(c)}`;
/** A coordinate along a run: `y 1200` on a vertical run. */
export const alongText = (r: Run, t: number): string => `${r.vertical ? "y" : "x"} ${numStr(t)}`;
export const rangeText = (r: Run, lo: number, hi: number) => `${alongText(r, lo)}–${numStr(hi)}`;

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
export type Clause = OpeningBetween | OpeningAttach;

export const wallPoints = (walls: readonly RWall[]) => walls.reduce((n, w) => n + w.points.length, 0);

/** Visit parallel wall segments overlapping a run, on its line or within the
 * imperial rounding tolerance. Charge every wall and point before the scan. */
export function scanRun(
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

export function bodiesOn(run: Run, walls: readonly RWall[]): WallSegment[] {
  const out: WallSegment[] = [];
  scanRun(run, walls, 0, (s) => out.push(s));
  return out;
}
export const midpoint = (run: Run): number => (run.r0 + run.r1) / 2;
export const fromEnd = (run: Run, end: "r0" | "r1", v: number): number => (end === "r0" ? run.r0 + v : run.r1 - v);
export const along = (run: Run, p: Point): number => (run.vertical ? p.y : p.x);

export const extent = (s: WallSegment, run: Run): [number, number] => {
  const a = along(run, s.a);
  const b = along(run, s.b);
  return [Math.min(a, b), Math.max(a, b)];
};

/** The bodies a span centred on `c` lies on by more than float dust. Charged before the scan. */
export function bodiesUnder(bodies: readonly WallSegment[], c: number, width: number, run: Run): WallSegment[] {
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
export interface HostFit {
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
export function inRun(j: JunctionSpan, host: WallSegment, run: Run): JunctionSpan {
  const [bl, bh] = extent(host, run);
  return along(run, host.a) === bl ? { ...j, lo: bl + j.lo, hi: bl + j.hi } : { ...j, lo: bh - j.hi, hi: bh - j.lo };
}

export function hostFit(
  host: WallSegment,
  run: Run,
  { segs, count, voided }: ReturnType<typeof meetingWalls>,
): HostFit {
  chargeSteps(count + 1);
  if (voided.size > 0) chargeSteps(2 * count); // a scan past each end of the host
  const [bl, bh] = extent(host, run);
  const js = standingJunctionSpans(host, segs, voided).map((j) => inRun(j, host, run));
  const need = requiredOpeningNib(host.thickness);
  return { R0: Math.max(run.r0, bl), R1: Math.min(run.r1, bh), js, need };
}

export const samePoint = (a: Point, b: Point): boolean => a.x === b.x && a.y === b.y;

/** The wall a segment belongs to (by identity: its id and that exact segment). */
export function wallOfSeg(walls: readonly RWall[], s: WallSegment): RWall | undefined {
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
 * Where a span centred on `c` lands on a run's bodies, and the first check of {@link placeOnRun}'s
 * that it fails there (card AF9): one judge for the written position and every position a fix
 * quotes. Its checks, their order and their charges are the placement's own: the body under the
 * span (a room's edge only, where the run carries several), an exterior body on a room's edge, no
 * `open between` boundary, then the nibs ({@link hostFit}, {@link nibFault}). With no single body
 * `host` is absent, and `under` is what a room's edge has under the span.
 */
export interface Judged {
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

export const edgeRun = ({ vertical, c, lo, hi }: EdgeLine): Run => ({ vertical, c, r0: lo, r1: hi });

/** A plan point on a run, at `t` along it. */
export const pointOn = (run: Run, t: number): Point => (run.vertical ? { x: run.c, y: t } : { x: t, y: run.c });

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

/** A legal centre, as an offset from the end the author measured from (`start` when the
 *  position named no end: `center`, an axis). */
export function legalText(anchor: OnRun["anchor"], t: number, run: Run): string {
  return `${numStr(anchor.end === "r0" ? t - run.r0 : run.r1 - t)} from ${anchor.word}`;
}
