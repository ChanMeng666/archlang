/**
 * Fix producers — the functions that attach {@link FixSuggestion}s to specific
 * diagnostics at their raise site (T2c).
 *
 * These are the *syntactic* half of the fix system: every suggestion here is a
 * pure text rewrite of the offending `.arch` source (per the ADR-0005/0006
 * boundary — geometric solver faults stay with `arch repair`). They run inside an
 * element's `resolve`, where the real span + resolved geometry are known, and the
 * spans they emit are ORIGINAL-source offsets (UTF-16 code units) so {@link
 * import("./fix-apply.js").applyFixes} can apply them deterministically.
 *
 * Dependency-light on purpose (geometry + expression re-emission only, plus
 * `statement-print-placed.js` — the shared printer, itself parser-free — for
 * {@link emitOpening}) so an element module can import it without pulling the
 * parser/registry in.
 */

import type { DoorNode, ExprPoint, OpeningNode, Point, WindowNode } from "./ast.js";
import type { Diagnostic, FixSuggestion, Span } from "./diagnostics.js";
import { type Expr, tryChargeAdvice, DIAGNOSTIC_STEPS } from "./expr.js";
import type { RDoor, RWindow, ROpening, ResolvedElement, RWall } from "./ir.js";
import { instanceOpenings } from "./ir/side-tables.js";
import type { ResolveCtx } from "./registry.js";
import type { DoorClauseName, DoorHinge } from "./grammar/tokens.js";
import type { WallLike } from "./geometry.js";
import {
  distPointToSegment,
  distPointToWallSegment,
  length,
  segmentLength,
  segmentPointAlong,
  segmentsOfWall,
  sub,
  type WallSegment,
} from "./geometry.js";
import { wallPhraseOf } from "./wall-phrase.js";
import { dot2, parallel } from "./geometry/intersect.js";
import { arcParamAt } from "./geometry/arc.js";
import { roomCorners } from "./geometry/room-ring.js";
import { openingOnLine, standingPoint } from "./geometry/band.js";
import { isCorner } from "./corner-nib.js";
import { openBoundaryIds } from "./opening-junctions.js";
import type { PositionAdvice } from "./attach-pos-fix.js";
import { alongHost, halfOn, keepOuts, clearAt, nearestClear, panelOf, type Standing } from "./host-spot.js";
import { sortSteps } from "./room-tiling.js";
import { fmt3 as numStr } from "./num-format.js";
import { openingSource, refSpanOf } from "./id-spans.js";
import { openingText } from "./statement-print-placed.js";

/** A wall we can reference by id and re-project a point onto (a resolved wall). */
/** `_derived` marks a wall `walls from rooms` derived: it has no id to write, so no fix
 *  attaches to it (ADR 0028 §3). */
export type AttachableWall = WallLike & { span?: Span; _derived?: unknown };

/** Spread a producer's result onto a `Diagnostic` — `{ fixes }` when non-empty,
 *  else `{}` (so a `null`/empty producer adds nothing). */
export function fixesFrom(fixes: FixSuggestion[] | null): { fixes?: FixSuggestion[] } {
  return fixes?.length ? { fixes } : {};
}

/** Is `e` a number as written, a sign included? Anything else is computed where it stands. */
const isLiteral = (e: Expr): boolean =>
  e.t === "num" || (e.t === "unary" && (e.op === "-" || e.op === "+") && e.e.t === "num");

/** Is a written point two literal numbers? */
export const isLiteralPoint = (p: ExprPoint): boolean => isLiteral(p.x) && isLiteral(p.y);

/**
 * May a fix write numbers worked out for the element being resolved into its statement (RM9.524)?
 * Yes when the statement draws that element alone. When it draws several (a loop, a component used
 * twice), one constant would overwrite every other element's, so only when all of `written`, the
 * expressions the fix's numbers were worked out from, are literals: each element then asks for the
 * same edit. Give no `written` when the numbers also depend on what stands around the element (the
 * wall it is in): the answer is then no whatever the statement says.
 */
export function ownStatement(
  ctx: { sharedStatement?(): boolean },
  written: readonly (Expr | undefined)[] = [],
): boolean {
  return !ctx.sharedStatement?.() || (written.length > 0 && written.every((e) => e === undefined || isLiteral(e)));
}

/** One of the three opening kinds that support the `on <wall> at <pos>` form. */
type OpeningKind = "door" | "window" | "opening";
type OpeningLikeNode = DoorNode | WindowNode | OpeningNode;

/**
 * Options for {@link emitOpening} — each field is an AST edit applied to a shallow
 * clone of the node before it is handed to the shared printer
 * ({@link openingText}), never a hand-assembled text fragment. This is what makes
 * `emitOpening` print `sill`/`head`/heights (and anything the grammar adds later)
 * for free: it never enumerates clauses itself.
 */
interface EmitOpts {
  /** Distance instead of percent when three decimal places would lose a jamb. */
  lead?: { wall: string; pct: number } | { wall: string; mm: number };
  /** Replacement width text (only `<positive-number>`, the has-placeholders form,
   *  at today's call sites); becomes a `ref` Expr, which prints its name verbatim —
   *  the same text `emitOpening` always produced for this placeholder. Defaults to
   *  the node's own width. */
  width?: string;
  /**
   * Replacement hinge side (doors only). Keeps the author's idiom: a node written
   * with `hinge near start|end` is re-emitted in that form (`start` ≡ `left`,
   * `end` ≡ `right` — the same mapping `door.resolve` applies), anything else as an
   * explicit `hinge left|right`, which is also how a door with no hinge clause at
   * all acquires one.
   */
  hinge?: DoorHinge;
  /** Door clauses to LEAVE OUT of the rebuild (`E_DOOR_KIND_CLAUSE`'s fix deletes
   *  exactly the clause its kind has no meaning for, and nothing else). */
  drop?: readonly DoorClauseName[];
  /** Replacement `open` text (doors only) — e.g. the clamped value `E_DOOR_OPEN_RANGE`
   *  quotes. Ignored when `open` is dropped or the node writes none. */
  open?: string;
}

/**
 * Reprint the complete opening through the same printer as `arch fmt`. Only
 * top-level fields are replaced. Nested expressions remain read-only and
 * unedited clauses (including sill and head) reach the printer unchanged.
 */
export function emitOpening(
  kind: OpeningKind,
  source: OpeningLikeNode,
  { lead, width, hinge, drop = [], open }: EmitOpts = {},
): string {
  if (source.kind !== kind) throw new Error("kind mismatch");
  const node = { ...source };
  if (lead) {
    node.attach = {
      wall: lead.wall,
      pos: { kind: "mm" in lead ? "mm" : "percent", value: { t: "num", value: "mm" in lead ? lead.mm : lead.pct } },
    };
    delete node.at;
    delete node.wall;
  }
  if (width !== undefined) node.width = { t: "ref", name: width };
  if (node.kind === "door") {
    if (hinge) {
      if (node.hingeNear) {
        node.hingeNear = hinge === "left" ? "start" : "end";
        delete node.hinge;
      } else node.hinge = hinge;
    }
    if (node.open && open !== undefined) node.open = { t: "num", value: +open };
    if (drop.includes("hinge")) delete node.hingeNear;
    if (drop.includes("swing")) {
      delete node.swingInto;
      delete node.swingBuilding;
    }
  }
  for (const clause of drop) Reflect.deleteProperty(node, clause === "clear opening" ? "clearOpening" : clause);
  return openingText(node);
}

/** Share the authored span and printer across placement, width and clause edits. */
function rewrite(
  node: OpeningLikeNode,
  opts: EmitOpts,
  suggestion: Omit<FixSuggestion, "edits">,
): FixSuggestion[] | null {
  if (!node.span) return null;
  const { span } = node;
  let newText: string;
  if (opts.lead) {
    // Keep the whole edit atomic with other fixes on this statement. Replace
    // just the placement and remove the now-redundant wall selector, wherever
    // it stood. The other clauses can contain arbitrary expressions and trivia.
    const src = openingSource(node);
    const at = refSpanOf(node, "atClause");
    const wall = refSpanOf(node, "wallClause");
    if (!src || !at || (node.wall && !wall)) return null;
    const lead = opts.lead;
    const pos = "mm" in lead ? numStr(lead.mm) : `${numStr(lead.pct)}%`;
    const end = wall ? wall.start - Number(src[wall.start - 1] === " ") : span.end;
    const tail = src.slice(at.end, end) + (wall ? src.slice(wall.end, span.end) : "");
    newText = src.slice(span.start, at.start) + `on ${lead.wall} at ${pos}` + (/^\w/.test(tail) ? " " : "") + tail;
  } else newText = emitOpening(node.kind, node, opts);
  return [{ ...suggestion, edits: [{ span, newText }] }];
}

// A whole-statement rewrite cannot safely replace a line break: the
// parser gives us the tokens on either side, but not an intervening comment.
// Keep the line information out of the public tree.
// Every placement form has its own written width, also on a shallow copy.
const wrapped = new WeakSet<Expr>();
export function noteOpeningLines<T extends OpeningLikeNode>(node: T, last: number): T {
  if (node.line !== last) wrapped.add(node.width);
  return node;
}

/** Project each segment in run coordinates. A redundant vertex has one
 * foot even when both of its adjoining segments attain the minimum. */
export function projectPointOntoWall(wall: AttachableWall, at: Point) {
  let host: WallSegment | undefined;
  // Traversal keeps the first of equivalent feet for printing. Wall ranking
  // still needs the true minimum, which may be on a later segment.
  let closest = Infinity;
  let dist = Infinity;
  let before = 0;
  let along = 0;
  let total = 0;
  let unique = true;
  const segs = segmentsOfWall(wall);
  for (const seg of segs) {
    const len = segmentLength(seg);
    const d = distPointToWallSegment(at, seg);
    if (d < closest) closest = d;
    if (len && d <= dist + 1e-6) {
      const v = sub(seg.b, seg.a);
      const s =
        len * (seg.arc ? arcParamAt(seg.arc, at) : Math.max(0, Math.min(1, dot2(sub(at, seg.a), v) / dot2(v, v))));
      if (!host || d < dist - 1e-6) {
        dist = d;
        host = seg;
        before = total;
        along = s;
        unique = true;
      } else if (length(sub(segmentPointAlong(seg, s), segmentPointAlong(host, along))) > 1e-6) unique = false;
    }
    total += len;
  }
  const pct = total && ((before + along) / total) * 100;
  return { host, pct, dist: closest, before, along, total, unique, segs };
}

type Projection = ReturnType<typeof projectPointOntoWall> & { wall: RWall };

/** Prefer writable walls, stable names, then category and id in code-unit order.
 * Positional ids can change on reorder, so compare the actual runs first. */
function wallOrder({ wall: a, segs: left }: Projection, { wall: b, segs: right }: Projection): number {
  if (!!a._derived !== !!b._derived) return a._derived ? 1 : -1;
  if (!!a._idAuthored !== !!b._idAuthored) return a._idAuthored ? -1 : 1;
  if (a.category !== b.category) return a.category < b.category ? -1 : 1;
  if (!a._idAuthored) {
    const diff = a.thickness - b.thickness || a.height - b.height || left.length - right.length;
    if (diff) return diff;
    for (let i = 0; i < left.length; i++) {
      const p = left[i]!;
      const q = right[i]!;
      const d =
        p.a.y - q.a.y || p.a.x - q.a.x || p.b.y - q.b.y || p.b.x - q.b.x || (p.arc?.sweep ?? 0) - (q.arc?.sweep ?? 0);
      if (d) return d;
    }
  }
  return a.id === b.id ? 0 : a.id < b.id ? -1 : 1;
}

// Like the host lookup, remember one repeated point per resolved wall group.
// Only shared/computed statements use this. Editable openings need fresh
// candidates and occupancy checks, even when the point happens to match.
const lastNote = new WeakMap<
  readonly RWall[],
  { key: string; nearest: RWall | undefined; best: RWall | undefined; choices?: never }
>();

/** For the related span, scan ordinary distances once. Keep the two
 * minima (any wall, matching wall) so a chain of near ties cannot drift.
 * Only collect projections and read tie-break keys after prepayment. */
function offWallTargets(walls: readonly RWall[], at: Point, ref?: string) {
  const matches = (w: RWall) => w.status !== "demolish" && (!ref || ref === w.id || ref === w.category);
  const axial = (a: Point, b: Point) => a.x === b.x || a.y === b.y;
  const minimum = () => ({ dist: Infinity, axis: Infinity, wall: undefined as RWall | undefined, tied: false });
  const all = minimum();
  const eligible = minimum();
  const visit = (m: typeof all, wall: RWall, d: number, axis: number) => {
    m.axis = Math.min(m.axis, axis);
    if (d < m.dist) {
      m.tied = m.dist - d <= 1e-6;
      m.dist = d;
      m.wall = wall;
    } else if (d - m.dist <= 1e-6) m.tied = true;
  };
  let cost = 0;
  for (const wall of walls) {
    const { points, arcs } = wall;
    cost += 1 + points.length + wall.id.length + wall.category.length;
    let dist = Infinity;
    let axis = Infinity;
    if (points.length === 2 && !arcs) {
      dist = distPointToSegment(at, points[0]!, points[1]!);
      if (axial(points[0]!, points[1]!)) axis = dist;
    } else {
      for (const s of segmentsOfWall(wall)) {
        const d = distPointToWallSegment(at, s);
        dist = Math.min(dist, d);
        if (!s.arc && axial(s.a, s.b)) axis = Math.min(axis, d);
      }
    }
    visit(all, wall, dist, axis);
    if (matches(wall)) visit(eligible, wall, dist, axis);
  }
  const choices: Projection[] = [];
  const tied = all.tied || eligible.tied;
  if (!tied || !afford(cost)) return { nearest: all.wall, best: eligible.wall, choices: tied ? undefined : choices };

  // Oblique and curved feet get a millionth of a mm. Between axial walls
  // keep distinct decimal offsets above the 1e-8 mm coordinate noise floor.
  const near = (p: Projection, m: typeof all) =>
    p.dist - m.dist <= (m.axis === m.dist && !p.host!.arc && axial(p.host!.a, p.host!.b) ? 1e-8 : 1e-6);
  let nearest: Projection | undefined;
  let best: Projection | undefined;
  for (const wall of walls) {
    const p = { ...projectPointOntoWall(wall, at), wall };
    if (!p.host) continue;
    if (matches(wall) && near(p, eligible)) {
      choices.push(p);
      if (!best || wallOrder(p, best) < 0) best = p;
    }
    if (near(p, all) && (!nearest || wallOrder(p, nearest) < 0)) nearest = p;
  }
  return { nearest: best && near(best, all) ? best.wall : nearest?.wall, best: best?.wall, choices };
}

/** A redundant vertex is no free end. Keep the original segment for walking
 * printed positions and extend only the straight run used to test clearance. */
export function continuousHost(host: WallSegment, segs: readonly WallSegment[], closed: boolean): WallSegment {
  if (host.arc) return host;
  const d = sub(host.b, host.a);
  const end = (dir: 1 | -1) => {
    let i = host.index;
    for (let k = 1; k < segs.length; k++) {
      const j = closed ? (i + dir + segs.length) % segs.length : i + dir;
      const s = segs[j];
      if (!s || s.arc) break;
      const v = sub(s.b, s.a);
      if (!parallel(d, v) || dot2(d, v) <= 0) break;
      i = j;
    }
    return segs[i]!;
  };
  return { ...host, a: end(-1).a, b: end(1).b };
}

/** A straight-sided wall or room can have an extra vertex on a straight run. */
function turnsAt(points: readonly Point[], index: number): boolean {
  const n = points.length;
  const p = points[index % n]!;
  return !parallel(sub(points[(index + n - 1) % n]!, p), sub(points[(index + 1) % n]!, p));
}

type Opening = RDoor | RWindow | ROpening;
// Small scans fit the diagnostic allowance. Charge larger ones up front.
const afford = (n: number) => n <= DIAGNOSTIC_STEPS || tryChargeAdvice(n);
// The built-in settle pass already has the group's resolved elements, including
// later openings. Key by the resolved point, never by a shared source node.
const pending = new WeakMap<Point, (o: Opening, own: readonly ResolvedElement[]) => void>();
// A proposed edit also reserves its space for subsequent fixes in this group.
const proposed = new WeakMap<ResolvedElement, Standing>();
export function settleOffWall(el: ResolvedElement, own: readonly ResolvedElement[]): void {
  const o = el as Opening;
  const answer = pending.get(o.at);
  if (answer) {
    pending.delete(o.at);
    answer(o, own);
  }
}

/** Report in resolve order. Only the optional edit waits for occupancy.
 * The built-in diagnostic sink returns the stamped report. An external
 * context with a void sink gets the same warning without an edit. */
export function offWallFix(
  ctx: ResolveCtx,
  node: OpeningLikeNode,
  at: Point,
  percentOf: typeof import("./attach.js").percentOf,
  reprint: typeof import("./elements/reprint.js").reprint,
  canAttach: typeof import("./elements/reprint.js").canAttach,
  offWallHint: typeof import("./elements/reprint.js").offWallHint,
  defaultHead = 0,
): void {
  if (!ctx.walls.length || ctx.isOnWall(at, node.wall)) return;
  const { kind } = node;
  const door = kind === "door";
  const chord = kind !== "window";
  const { walls, rooms, id } = ctx;
  const editable = canAttach(ctx, node);
  const previous = editable ? undefined : lastNote.get(walls);
  const key = `${at.x},${at.y},${node.wall ?? ""}`;
  const { nearest, best, choices } = previous?.key === key ? previous : offWallTargets(walls, at, node.wall);
  if (!editable && previous?.key !== key) lastNote.set(walls, { key, nearest, best });
  // A related span is read in the diagnostic's source. Separate instances may share it.
  const note =
    nearest?.span && ctx.sameFile(nearest._file)
      ? { span: nearest.span, message: `nearest ${wallPhraseOf(nearest)} is here` }
      : null;

  const detail = (fixes: FixSuggestion[] | null = null) =>
    door
      ? { code: "W_DOOR_OFF_WALL", ...fixesFrom(fixes) }
      : chord
        ? { code: "W_OPENING_OFF_WALL", ...fixesFrom(fixes) }
        : { code: "W_WINDOW_OFF_WALL", ...fixesFrom(fixes) };
  const report: unknown = ctx.diag({
    severity: "warning",
    message: `${door ? "Door" : chord ? "Opening" : "Window"} "${id}" does not lie on any wall`,
    ...detail(),
    span: node.span,
    relatedSpans: note ? [note] : undefined,
    ...offWallHint(kind, ctx, node, !!best?.id && !best._derived),
  });
  if (!report || !node.span || !best || !choices || !editable) return;
  const diagnostic = report as Diagnostic;
  const { file } = diagnostic;
  pending.set(at, (o, own) => {
    // A small bounded read is covered by the diagnostic's fixed charge.
    // Pay for larger groups and long walls before expanding any lists.
    if (!afford(walls.length)) return;
    let cost = 2 * own.length;
    for (const w of walls) cost += 7 * w.points.length;
    if (!afford(cost)) return;
    if (!choices.length) choices.push({ ...projectPointOntoWall(best, at), wall: best });
    const tied = choices.length > 1;
    if (tied) {
      let keys = 0;
      for (const { wall } of choices) keys += wall.points.length + wall.id.length + wall.category.length;
      if (!afford(sortSteps(choices.length) + keys * Math.ceil(Math.log2(choices.length)))) return;
      choices.sort(wallOrder);
    }
    const { width } = o;
    if (!(width > 0)) return;
    // Occupancy is read before settleOnLine moves point openings onto their hosts.
    const others: Standing[] = [];
    for (const e of own) {
      if (e !== o && (e.kind === "door" || e.kind === "window" || e.kind === "opening"))
        others.push(proposed.get(e) ?? { ...e, at: standingPoint(e) });
    }
    let why: string | undefined;
    let corner = false;
    candidate: for (const near of choices) {
      // The first candidate was paid for above. Bound every retry independently.
      const retry = near !== choices[0];
      if (retry && !tryChargeAdvice(cost + rooms.length)) return;
      const { wall, host, before, along, pct, total, segs }: Projection = near;
      if (!host || !wall.id || wall._derived) continue;
      if (!afford(2 * wall.id.length)) return;
      if (walls.some((w) => w !== wall && (w.id === wall.id || w.category === wall.id))) {
        why = "The wall name is ambiguous.";
        continue;
      }
      if ((o._head ?? defaultHead) > wall.height) {
        why = "The wall is too low for this opening.";
        continue;
      }
      if (host.arc && length(sub(at, host.arc.center)) <= 1e-6) {
        why = "The whole arc is equally near its centre.";
        continue;
      }
      if (host.arc && o.kind === "door" && o.doorKind && o.doorKind !== "double") {
        why = "This door kind needs a straight wall.";
        continue;
      }
      why = host.arc
        ? "Too little clear arc. Reduce the width or move it."
        : "Too little clear wall. Reduce the width or move it.";
      const half = halfOn(host, width, chord);
      if (half === undefined) continue;
      let standing = others;
      if (wall._instance) {
        const children = instanceOpenings.get(own)?.(proposed);
        if (!children || !afford(2 * (children.length + others.length))) return;
        standing = others.concat(children);
      }
      const closed = wall.closed || length(sub(segs[0]!.a, segs.at(-1)!.b)) === 0;
      const run = continuousHost(host, segs, closed);
      // Even the first of two tied exterior walls can have a junction at the proposed jamb.
      const all = walls.flatMap((w) => (w.status === "demolish" ? [] : w === wall ? segs : segmentsOfWall(w)));
      const outs = keepOuts(run, all, openBoundaryIds(walls), door, standing, panelOf(o), chord, o);
      const fits = (p: Point) => clearAt(alongHost(run, p) ?? -1, half, outs);
      const foot = segmentPointAlong(host, along);
      // Only explain the nearest wall. Different instances can share the same source span.
      const singleWall = !tied && nearest === wall;
      if (!fits(foot)) {
        const end = along <= 1e-6 ? "a" : segmentLength(host) - along <= 1e-6 ? "b" : undefined;
        const movable =
          !host.arc &&
          (end || tied || !near.unique) &&
          afford(2 * outs.length + sortSteps(outs.length)) &&
          nearestClear(0, half, outs, 1, 1, 0) !== undefined;
        if (movable && (tied || !near.unique))
          why = "Too little clear wall at the projected position. Try another position along the wall.";
        // A turn needs two straight legs meeting at the actual endpoint. An arc elsewhere
        // on the wall is irrelevant, a tangent or a gap at this end is not a corner.
        if (!host.arc && end && (host[end] === run.a || host[end] === run.b)) {
          if (!afford(2 * all.length + choices.length)) return;
          const vertex: Point = host[end];
          const joined = all.some(
            (s) =>
              !s.arc &&
              (length(sub(s.a, vertex)) === 0 || length(sub(s.b, vertex)) === 0) &&
              !parallel(sub(host.b, host.a), sub(s.b, s.a)),
          );
          if (joined || closed || (end === "a" ? host.index > 0 : host.index < segs.length - 1)) {
            why = undefined;
            // Separate walls can form the same corner. Never describe distinct feet as one,
            // and keep a clear leg even if the other has no room.
            corner ||=
              movable &&
              joined &&
              isCorner(host, end, all) &&
              choices[0]!.wall === nearest &&
              choices.every((p) => p.unique && length(sub(segmentPointAlong(p.host!, p.along), vertex)) <= 1e-6);
          }
        }
        continue;
      }
      // Check the text after rounding, grid snap and settlement on the host.
      // Falling back to a distance cannot rescue an impossible original foot.
      for (const mm of [false, true]) {
        const text = numStr(mm ? before + along : pct);
        const pos = (mm ? +text : percentOf(total, +text)) - before;
        if (pos < 0 || (!pos && before) || pos > segmentLength(host)) continue;
        const snapped = ctx.snapPt(segmentPointAlong(host, pos));
        const landed = openingOnLine(snapped, host) ?? snapped;
        if (!fits(landed)) continue;
        // New or relocated proposals, and ties between distinct feet on
        // one wall, need review. Decline a room corner between the jambs.
        if (tied || !near.unique || mm || (node.wall && (!note || nearest !== wall))) {
          if (!afford(rooms.length)) return;
          for (const r of rooms) {
            if (!afford(r.edges?.length ?? r.poly?.length ?? 4)) return;
            const corners = roomCorners(r);
            const i = corners.findIndex((c) => length(sub(c, landed)) < half);
            if (i >= 0) {
              // The refusal also covers nearby vertices off the wall. Only explain a proven turn on it.
              why =
                singleWall &&
                !host.arc &&
                !r.edges &&
                alongHost(run, corners[i]!, 1e-6) !== undefined &&
                turnsAt(corners, i)
                  ? "A room corner would fall between the jambs."
                  : undefined;
              continue candidate;
            }
          }
          near.unique = false;
        }
        if (tied || wrapped.has(node.width)) near.unique = false;
        const { attachPosFix, columns, entries } = ctx as PositionAdvice;
        const meant = near.unique
          ? { ref: node.wall ?? "", rooms: ctx.rooms, placed: !!entries?.[0]?.frame }
          : undefined;
        const front = attachPosFix?.stands(o, landed, half, run, all, walls, columns, meant);
        if (front === null) continue;
        // Nearest is not proof. Without the service nobody asked, so a person confirms.
        if (front !== "") near.unique = false;
        const fixes = reprint(
          ctx,
          node,
          "off",
          `${at.x},${at.y}`,
          () =>
            rewrite(
              node,
              { lead: mm ? { wall: wall.id, mm: +text } : { wall: wall.id, pct: +text } },
              {
                title: `attach the ${kind} to wall "${wall.id}" at ${text}${mm ? "" : "%"}${front ?? ""}`,
                applicability: near.unique ? "machine-applicable" : "maybe-incorrect",
                fixId: `${kind}-off-wall`,
                ...(file !== undefined && { file }),
              },
            ),
          walls,
        );
        Object.assign(diagnostic, detail(fixes));
        proposed.set(o, { ...o, host, at: landed });
        return;
      }
    }
    if (corner) why = "The nearest point is a wall corner. Move along one wall segment.";
    if (why) diagnostic.hints = [why];
  });
}

/**
 * The fix for `E_DOOR_KIND_CLAUSE`: delete the one clause this door's kind has no
 * meaning for, and change nothing else.
 *
 * The whole statement is re-emitted over the node's own span (the clauses are not
 * contiguous — `wall <ref>` can sit between them), with exactly the offending clause
 * omitted. On one line, `machine-applicable`: deletion is the unique answer that keeps the author's
 * stated kind, and it is what the diagnostic already says to do. The OTHER remedy —
 * change the kind — is a hint, because which kind was meant is a design decision the
 * compiler has no basis to guess (ADR 0005).
 *
 * Returns `null` without a span to write into.
 */
export function doorKindClauseFix(node: DoorNode, clause: DoorClauseName): FixSuggestion[] | null {
  return rewrite(
    node,
    { drop: [clause] },
    {
      title: `delete the \`${clause}\` clause — a "${node.doorKind ?? "hinged"}" door has none`,
      applicability: wrapped.has(node.width) ? "maybe-incorrect" : "machine-applicable",
      fixId: "door-kind-clause",
    },
  );
}

/**
 * The fix for `E_WINDOW_KIND_CLAUSE`: delete the `hinge` clause and nothing else, as
 * {@link doorKindClauseFix} does and for the same reason: deletion keeps the stated kind, and
 * which other kind was meant is a design decision. `null` without a span to write into.
 */
export function windowKindClauseFix(node: WindowNode): FixSuggestion[] | null {
  const kind = node.windowKind;
  const what = kind ? `a "${kind}" window` : "a window with no kind";
  return rewrite(
    node,
    { drop: ["hinge"] },
    {
      title: `delete the \`hinge\` clause — ${what} has none`,
      applicability: wrapped.has(node.width) ? "maybe-incorrect" : "machine-applicable",
      fixId: "window-kind-clause",
    },
  );
}

/**
 * The fix for `E_DOOR_OPEN_RANGE`: rewrite `open` to the nearest legal fraction.
 *
 * The same shape as `E_ARC_RADIUS`'s minimum-radius fix — an impossible number
 * replaced by the closest possible one, quoted in the diagnostic. On one line, `machine-applicable`
 * because the clamp is arithmetic with one answer, and because `open` is a DRAWING
 * fact: nothing measured reads it, so no check can be satisfied by applying this.
 */
export function doorOpenRangeFix(node: DoorNode, clamped: number): FixSuggestion[] | null {
  if (!node.span || !node.open) return null;
  return [
    {
      title: `clamp it to \`open ${numStr(clamped)}\``,
      applicability: wrapped.has(node.width) ? "maybe-incorrect" : "machine-applicable",
      fixId: "door-open-range",
      edits: [{ span: node.span, newText: emitOpening("door", node, { open: numStr(clamped) }) }],
    },
  ];
}

/**
 * The fix for `E_{DOOR,WINDOW,OPENING}_WIDTH` (width ≤ 0): rewrite the element with
 * a `width <positive-number>` placeholder. `has-placeholders`, so it is surfaced
 * in the editor but never auto-applied (the placeholder is not valid source). The
 * placement clause is preserved verbatim.
 */
export function openingWidthFix(node: OpeningLikeNode): FixSuggestion[] | null {
  return rewrite(
    node,
    { width: "<positive-number>" },
    {
      title: `set a positive width on the ${node.kind}`,
      applicability: "has-placeholders",
      fixId: `${node.kind}-width`,
    },
  );
}

/**
 * The fix for `E_ROOM_ALIGN`: replace an out-of-set alignment word with the nearest
 * legal one.
 *
 * The edit is the **offending word alone** — `bad.span`, not the whole `room`
 * statement — so every expression, label and `gap` on that line survives verbatim, and
 * two bad rooms on adjacent lines are fixed in one pass without their edits overlapping.
 *
 * `machine-applicable` needs an argument, because unlike the clamp fixes above this one
 * replaces a value with a GUESS, and a wrong guess moves a room. Three things make it
 * safe here. The alternative is not the author's intent but the silent leading-edge
 * fallback this diagnostic exists to abolish, so applying it cannot be worse than
 * leaving it. The source is an ERROR, so nothing downstream is measuring the plan yet.
 * And {@link import("./expr.js").closest} answers only within a small edit distance —
 * the caller passes `null` when there is no near miss, and this returns `null` with it,
 * leaving a diagnostic that carries hints and no fix. So a fix is offered only for a
 * near-miss of a real word, which is a typo, not a design decision.
 */
export function roomAlignFix(bad: { word: string; span: Span }, suggestion: string | null): FixSuggestion[] | null {
  if (suggestion === null) return null;
  return [
    {
      title: `use \`align ${suggestion}\``,
      applicability: "machine-applicable",
      fixId: "room-align",
      edits: [{ span: bad.span, newText: suggestion }],
    },
  ];
}

/**
 * The fix for `E_ROOM_ALIGN_AXIS`: replace an in-set alignment word that belongs to the
 * OTHER axis with its counterpart on this one.
 *
 * Shaped exactly like {@link roomAlignFix} — the edit is the alignment word alone, so
 * labels, `gap` and expressions on that line survive verbatim and two bad rooms fix in
 * one pass without overlapping edits — but it is a strictly stronger claim, and takes
 * no `null` branch.
 *
 * {@link roomAlignFix} guesses: `closest()` answers within an edit distance and declines
 * outside it, because the author's misspelling could have meant more than one thing.
 * Here nothing is guessed. The word is spelled correctly, so `closest()` is the wrong
 * tool entirely — it would rank `left` nearest to `left`, the very word being refused.
 * What is wrong is the AXIS, and
 * {@link import("./ast.js").relAlignCounterpart} translates across it positionally:
 * leading stays leading, trailing stays trailing. So the caller always has an answer,
 * and `machine-applicable` needs no hedge.
 *
 * Worth knowing when reading a diff: for a LEADING mismatch (`right-of … align left`)
 * the rewrite is output-neutral, because the silent fallback this diagnostic abolishes
 * happened to land on the leading edge anyway. It is the TRAILING mismatches
 * (`right-of … align right`) that were being drawn wrong.
 */
export function roomAlignAxisFix(span: Span, counterpart: string): FixSuggestion[] {
  return [
    {
      title: `use \`align ${counterpart}\``,
      applicability: "machine-applicable",
      fixId: "room-align-axis",
      edits: [{ span, newText: counterpart }],
    },
  ];
}

/**
 * The fix for `W_UNKNOWN_FURNITURE` (U.3): write the nearest catalogued kind over the kind word
 * alone (AF2), so the rest of the statement keeps its bytes. Always `maybe-incorrect`, so a plain
 * `arch fix` never applies it: the word may be a custom piece, the auto id follows the kind
 * (`Sofa_1` becomes `sofa_1`, breaking a `facing Sofa_1`), and the kind carries semantics (a
 * symmetric `table` refuses `facing`). Returns `null` without the word's span to write into.
 */
export function furnitureCategoryFix(word: Span | undefined, near: string): FixSuggestion[] | null {
  if (!word) return null;
  return [
    {
      title: `write the catalogued kind \`${near}\``,
      applicability: "maybe-incorrect",
      edits: [{ span: word, newText: near }],
    },
  ];
}

/**
 * AF2's did-you-mean fix (TypeScript's spelling codefix) for a word of a closed list (a keyword,
 * a clause word, a room use): write the word {@link import("./expr.js").spelling} found over the
 * misspelt word at `span`, and nothing else. A list is not a grammar: its candidate can still be a word
 * that statement does not take (`column … widt` reads `width`), so the fix is `machine-applicable` only
 * once the edit was tried (`proven`, by `proveSpelling`, `src/publish-fixes.ts`). Until then it is
 * `maybe-incorrect`, and one worth trying is kept in {@link spellingCandidates}: the caller vouches for
 * the position (`closed`: the misspelt word is no word of the language and stands nowhere else in the
 * source, and the candidates are a closed list of words for that position, never the one word it
 * expected) and no other candidate was as near (`unique`).
 */
export function spellingFix(
  span: Span | undefined,
  s: { word: string; unique: boolean } | null,
  closed: boolean,
  proven = false,
): FixSuggestion[] | null {
  if (!span || !s) return null;
  const fix: FixSuggestion = {
    title: `write \`${s.word}\``,
    applicability: proven ? "machine-applicable" : "maybe-incorrect",
    fixId: "spelling",
    edits: [{ span, newText: s.word }],
  };
  if (closed && s.unique) spellingCandidates.add(fix);
  return [fix];
}

/** The {@link spellingFix}es to try, by identity: a report shares the parser's own objects. */
export const spellingCandidates = new WeakSet<FixSuggestion>();

/** One alternative an AF9 producer turns into a fix: the edit and its title. */
export interface PosEdit {
  span: Span;
  text: string;
  title: string;
  /** How far the edit moves the opening, mm, where it moves one. */
  by?: number;
}

const editsOf = (e: PosEdit) => [{ span: e.span, newText: e.text }];

/**
 * AF9: the moves for a relational opening refused at its position (`E_OPENING_NIB`,
 * `E_OPENING_HOST_AMBIGUOUS` on a room's edge), each a position the compiler's own check passes,
 * nearer first and, of two as near, the shorter edit: the order `rankFixes` keeps (RM9.1095).
 * Always `maybe-incorrect`: the catalogue's other remedies (narrow it, move the wall)
 * stay open, and the nib is enforced, never slid (ADR 0028 §5). `null` with no position to offer.
 */
export function openingMoveFix(moves: readonly PosEdit[]): FixSuggestion[] | null {
  return moves.length === 0
    ? null
    : [...moves]
        .sort((a, b) => Math.round(1e3 * ((a.by ?? 0) - (b.by ?? 0))) || a.text.length - b.text.length)
        .map(
          (m): FixSuggestion => ({
            title: m.title,
            applicability: "maybe-incorrect",
            fixId: "opening-move",
            edits: editsOf(m),
          }),
        );
}

/**
 * AF9: `E_OPENING_NO_SHARED_WALL` on one partition of a room's edge. A door or cased opening is
 * offered `between` the two rooms the partition parts, and a window the room's one exterior edge,
 * `maybe-incorrect`; with several exterior edges a window gets the placeholder skeleton.
 */
export function exteriorEdgeFix(edits: readonly PosEdit[], placeholder: boolean): FixSuggestion[] | null {
  return edits.length === 0
    ? null
    : edits.map(
        (e): FixSuggestion => ({
          title: e.title,
          applicability: placeholder ? "has-placeholders" : "maybe-incorrect",
          fixId: "opening-exterior-edge",
          edits: editsOf(e),
        }),
      );
}

/**
 * AF9: `E_OPENING_DATUM`. Offer the ends a bare offset can use or replace a parallel edge
 * with one meeting the run (`maybe-incorrect`: only the author knows the intended end).
 * When no instance can speak for all uses or the search cannot run, a placeholder keeps
 * the offset. Missing positions and percentages need a full position skeleton.
 */
export function openingDatumFix(edits: readonly PosEdit[], placeholder: boolean): FixSuggestion[] | null {
  return edits.length === 0
    ? null
    : edits.map(
        (e): FixSuggestion => ({
          title: e.title,
          applicability: placeholder ? "has-placeholders" : "maybe-incorrect",
          fixId: "opening-datum",
          edits: editsOf(e),
        }),
      );
}

/**
 * The did-you-mean fix for a misspelt user id (AF2): a room's ids are an open set, so the author's
 * word may name a room still to be written, and the fix is always `maybe-incorrect`.
 */
export function idSpellingFix(span: Span | undefined, s: { word: string } | null): FixSuggestion[] | null {
  if (!span || !s) return null;
  return [
    {
      title: `write \`${s.word}\``,
      applicability: "maybe-incorrect",
      fixId: "spelling",
      edits: [{ span, newText: s.word }],
    },
  ];
}
