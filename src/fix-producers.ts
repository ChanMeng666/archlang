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
import { type Expr, tryChargeAdvice } from "./expr.js";
import type { ResolveCtx } from "./registry.js";
import { arcParamAt } from "./geometry/arc.js";
import { dot2, parallel, sub2 } from "./geometry/intersect.js";
import { settledPoint } from "./geometry/band.js";
import { alongHost, clearAt, halfOn, keepOuts, panelOf, type Standing } from "./host-spot.js";
import { JUNCTION_EPS, openBoundaryIds } from "./opening-junctions.js";
import type { DoorClauseName, DoorHinge } from "./grammar/tokens.js";
import {
  distPointToWallSegment,
  segmentLength,
  segmentPointAlong,
  segmentsOfWall,
  type WallLike,
  type WallSegment,
} from "./geometry.js";
import { fmt3 as numStr } from "./num-format.js";
import { openingText } from "./statement-print-placed.js";

/** A wall we can reference by id and re-project a point onto (a resolved wall). */
/** `_derived` marks a wall `walls from rooms` derived: it has no id to write, so no fix
 *  attaches to it (ADR 0028 §3). */
export type AttachableWall = WallLike & { span?: Span; _derived?: unknown; status?: string };

/** Spread a producer's result onto a `Diagnostic` — `{ fixes }` when non-empty,
 *  else `{}` (so a `null`/empty producer adds nothing). */
export function fixesFrom(fixes: FixSuggestion[] | null): { fixes?: FixSuggestion[] } {
  return fixes && fixes.length > 0 ? { fixes } : {};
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
 * Options for {@link emitOpening} — each field is an AST edit applied to a deep
 * clone of the node before it is handed to the shared printer
 * ({@link openingText}), never a hand-assembled text fragment. This is what makes
 * `emitOpening` print `sill`/`head`/heights (and anything the grammar adds later)
 * for free: it never enumerates clauses itself.
 */
interface EmitOpts {
  /** A printed percentage, or a distance when rounding the percentage loses a jamb. */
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
 * Apply an {@link EmitOpts} to `node` (already a deep clone — see {@link emitOpening})
 * as AST edits, so the shared printer ({@link openingText}) re-emits everything the
 * old hand-written `emitOpening` had to enumerate by hand, including clauses it never
 * knew about (`sill`/`head`/wall `height`).
 */
function applyEmitOpts(node: OpeningLikeNode, opts: EmitOpts): OpeningLikeNode {
  if (opts.lead !== undefined) {
    const lead = opts.lead;
    const pos = "pct" in lead ? { kind: "percent" as const, value: lead.pct } : { kind: "mm" as const, value: lead.mm };
    node.attach = { wall: lead.wall, pos: { kind: pos.kind, value: { t: "num", value: pos.value } } };
    delete node.at;
    delete node.wall;
  }
  if (opts.width !== undefined) {
    node.width = { t: "ref", name: opts.width };
  }
  if (node.kind === "window" && opts.drop?.includes("hinge")) delete node.hinge;
  if (node.kind === "door") {
    const d = node;
    if (opts.hinge !== undefined) {
      if (d.hingeNear) {
        d.hingeNear = opts.hinge === "left" ? "start" : "end";
        delete d.hinge;
      } else {
        d.hinge = opts.hinge;
        delete d.hingeNear;
      }
    }
    if (opts.drop?.includes("hinge")) {
      delete d.hinge;
      delete d.hingeNear;
    }
    if (opts.drop?.includes("swing")) {
      delete d.swing;
      delete d.swingInto;
      delete d.swingBuilding;
      delete d.swingBuildingSpan;
    }
    if (opts.drop?.includes("slide")) delete d.slide;
    if (opts.drop?.includes("lift")) {
      delete d.lift;
      delete d.liftHigh;
      delete d.liftSpan;
    }
    if (opts.drop?.includes("open")) {
      delete d.open;
    } else if (opts.open !== undefined && d.open !== undefined) {
      // Matches the old printer's own guard: `open` is a REPLACEMENT for an
      // authored value, never an insertion — a door with no `open` clause at all
      // keeps having none. Every real call site (`doorOpenRangeFix`) already only
      // fires when `node.open !== undefined`, so this is a no-op there.
      d.open = { t: "num", value: Number(opts.open) };
    }
  }
  return node;
}

/**
 * Re-emit a whole door/window/opening statement from its AST node, canonically —
 * through the shared printer ({@link openingText}), the same one `arch fmt` and
 * Plan JSON's decompiler use. A deep clone absorbs `opts` as AST edits
 * ({@link applyEmitOpts}); the clone is then printed flat, exactly as `statementText`
 * already prints every leaf kind except `wall`/`strip`.
 *
 * Going through the shared printer — rather than a second, hand-written
 * enumeration of clauses — is what keeps a rebuild from silently dropping one:
 * `sill`/`head` (and any future clause) are printed because `statementText` prints
 * them, not because this function remembered to.
 */
export function emitOpening(kind: OpeningKind, node: OpeningLikeNode, opts: EmitOpts = {}): string {
  // Unreachable at every current call site: each one either passes a literal kind
  // alongside a node already cast to that same element's node type (`door.ts`'s
  // `n = node as DoorNode` paired with `"door"`, and likewise for window/opening),
  // so `node.kind` and `kind` can never disagree in practice. Kept as a guard
  // against a future call site that forwards a caller-supplied `kind` without the
  // matching cast — cheap insurance, not dead code to trust blindly.
  if (node.kind !== kind) throw new Error(`emitOpening: node.kind "${node.kind}" does not match "${kind}"`);
  const clone = structuredClone(node);
  const edited = applyEmitOpts(clone, opts);
  return openingText(edited);
}

interface Projection {
  host: WallSegment;
  before: number;
  along: number;
  dist: number;
  foot: Point;
  unique: boolean;
}

/** Keep ties between distinct feet, even on one polyline. Both sides of a
 * shared vertex project to the same point, including at the closing seam. */
function projectSegments(segs: readonly WallSegment[], at: Point) {
  let best: Projection | undefined;
  let total = 0;
  for (const host of segs) {
    const len = segmentLength(host);
    const dist = distPointToWallSegment(at, host);
    if (len > 0 && (!best || dist <= best.dist + JUNCTION_EPS)) {
      const d = sub2(host.b, host.a);
      const along = host.arc
        ? len * arcParamAt(host.arc, at)
        : Math.min(len, Math.max(0, dot2(sub2(at, host.a), d) / len));
      const foot = segmentPointAlong(host, along);
      if (!best || dist < best.dist - JUNCTION_EPS) {
        // At a circle's centre the entire arc is equally near.
        const unique = !host.arc || Math.hypot(at.x - host.arc.center.x, at.y - host.arc.center.y) > JUNCTION_EPS;
        best = { host, dist, before: total, along, foot, unique };
      } else if (Math.hypot(best.foot.x - foot.x, best.foot.y - foot.y) > JUNCTION_EPS) best.unique = false;
    }
    total += len;
  }
  return best && { ...best, total };
}

/** The same run coordinate for suggest's hand-picked spots. */
export function projectPointOntoWall(wall: AttachableWall, at: Point): { pct: number; dist: number } {
  const p = projectSegments(segmentsOfWall(wall), at);
  return p ? { pct: ((p.before + p.along) / p.total) * 100, dist: p.dist } : { pct: 0, dist: Infinity };
}

/** Match the point form's id-or-category pin before comparing distances. */
export function attachableWall<W extends AttachableWall>(walls: readonly W[], at: Point, ref?: string) {
  if (!tryChargeAdvice(walls.length)) return null;
  let best: (Projection & { wall: W; segs: WallSegment[]; total: number }) | undefined;
  for (const wall of walls) {
    if (wall.status === "demolish" || (ref && wall.id !== ref && wall.category !== ref)) continue;
    if (!tryChargeAdvice(2 * wall.points.length)) return null;
    const segs = segmentsOfWall(wall);
    const p = projectSegments(segs, at);
    if (!p) continue;
    if (!best || p.dist < best.dist - JUNCTION_EPS) best = { ...p, wall, segs };
    else if (Math.abs(p.dist - best.dist) <= JUNCTION_EPS) best.unique = false;
  }
  return best?.wall.id && best.wall._derived === undefined ? best : null;
}

/** A redundant vertex is no free end. Keep the original segment for walking
 * printed positions and extend only the straight run used to test clearance. */
function continuousHost(host: WallSegment, segs: readonly WallSegment[], closed: boolean): WallSegment {
  if (host.arc) return host;
  const d = sub2(host.b, host.a);
  const end = (dir: 1 | -1) => {
    let i = host.index;
    for (let k = 1; k < segs.length; k++) {
      const j = closed ? (i + dir + segs.length) % segs.length : i + dir;
      const s = segs[j];
      if (!s || s.arc) break;
      const v = sub2(s.b, s.a);
      if (!parallel(d, v) || dot2(d, v) <= 0) break;
      i = j;
    }
    return segs[i]!;
  };
  return { ...host, a: end(-1).a, b: end(1).b };
}

// The attachment parser and reprint memo both depend on this module.
interface OffWallTools {
  percentOf: typeof import("./attach.js").percentOf;
  reprint: typeof import("./elements/reprint.js").reprint;
  canAttach: typeof import("./elements/reprint.js").canAttach;
  defaultHead?: number;
}

/** Report now, but only propose a placement once later openings and earlier
 * proposals are known. A shared statement or computed point keeps its hint. */
export function offWallFix(
  ctx: ResolveCtx,
  node: OpeningLikeNode,
  at: Point,
  width: number,
  diagnostic: Diagnostic,
  tools: OffWallTools,
): void {
  if (!ctx.diagWithOpenings || !node.span || !tools.canAttach(ctx, node) || !(width > 0)) {
    ctx.diag(diagnostic);
    return;
  }
  const { walls, snapPt } = ctx;
  const span = node.span;
  ctx.diagWithOpenings(diagnostic, (openings) => {
    const near = attachableWall(walls, at, node.wall);
    if (!near) return;
    const { wall, segs, host, before, along, total, unique } = near;
    const { id } = wall;
    const door = node.kind === "door";
    const chord = node.kind !== "window";
    const leaf = door ? { doorKind: node.doorKind, slide: node.slide } : {};
    if (host.arc && leaf.doorKind && leaf.doorKind !== "hinged" && leaf.doorKind !== "double") return;
    const half = halfOn(host, width, chord);
    if (half === undefined || !tryChargeAdvice(3 * walls.length + 3 * openings.length + 2 * segs.length)) return;
    // The printed `on id` must itself select just this wall.
    if (walls.some((w) => w !== wall && w.status !== "demolish" && (w.id === id || w.category === id))) return;
    const own = openings.find((o) => o.at === at);
    const head = own && "_head" in own && typeof own._head === "number" ? own._head : tools.defaultHead;
    if (head !== undefined && head > wall.height) return;
    let points = 0;
    for (const w of walls) points += w.points.length;
    if (!tryChargeAdvice(10 * points + 2 * openings.length + 2 * id.length)) return;
    const run = continuousHost(host, segs, wall.closed);
    const others = openings.filter((o) => o !== own);
    // A tied choice is review-only (including two walls meeting at the foot).
    // The unattended edit must also keep the nib at every meeting wall.
    const all = unique ? walls.flatMap((w) => segmentsOfWall(w)) : [];
    const outs = keepOuts(run, all, openBoundaryIds(walls), door, others, panelOf({ ...leaf, width }), chord);
    const fits = (p: Point) => {
      const s = alongHost(run, p);
      return s !== undefined && clearAt(s, half, outs);
    };
    if (!fits(near.foot)) return;
    const distance = before + along;
    const pct = Number(numStr((distance / total) * 100));
    const mm = Number(numStr(distance));
    // Walk the actual printed value as resolveAttachment will, then snap and
    // settle it on the line. Never let rounding switch to another wall segment.
    for (const lead of [
      { wall: id, pct },
      { wall: id, mm },
    ]) {
      const percent = lead.pct !== undefined;
      const pos = percent ? tools.percentOf(total, pct) : mm;
      if (pos < before || (before > 0 && pos === before) || pos > before + segmentLength(host)) continue;
      const snapped = snapPt(segmentPointAlong(host, pos - before));
      const landed = settledPoint(snapped, host, true) ?? snapped;
      if (!fits(landed)) continue;
      const fixes = tools.reprint<FixSuggestion[]>(
        ctx,
        node,
        "off",
        `${at.x},${at.y}`,
        () => [
          {
            title: `attach the ${node.kind} to wall "${id}" at ${percent ? `${numStr(pct)}%` : numStr(mm)}`,
            applicability: near.unique ? "machine-applicable" : "maybe-incorrect",
            fixId: `${node.kind}-off-wall`,
            edits: [{ span, newText: emitOpening(node.kind, node, { lead }) }],
          },
        ],
        walls,
      );
      const stands: Standing = {
        ...leaf,
        host,
        at: landed,
        width,
        ...(host.arc && chord ? { jambs: "parallel" } : {}),
      };
      return {
        code: door ? "W_DOOR_OFF_WALL" : chord ? "W_OPENING_OFF_WALL" : "W_WINDOW_OFF_WALL",
        fixes,
        stands,
      };
    }
    return undefined;
  });
}

/**
 * The fix for `E_DOOR_KIND_CLAUSE`: delete the one clause this door's kind has no
 * meaning for, and change nothing else.
 *
 * The whole statement is re-emitted over the node's own span (the clauses are not
 * contiguous — `wall <ref>` can sit between them), with exactly the offending clause
 * omitted. `machine-applicable`: deletion is the unique answer that keeps the author's
 * stated kind, and it is what the diagnostic already says to do. The OTHER remedy —
 * change the kind — is a hint, because which kind was meant is a design decision the
 * compiler has no basis to guess (ADR 0005).
 *
 * Returns `null` without a span to write into.
 */
export function doorKindClauseFix(node: DoorNode, clause: DoorClauseName): FixSuggestion[] | null {
  if (!node.span) return null;
  return [
    {
      title: `delete the \`${clause}\` clause — a "${node.doorKind ?? "hinged"}" door has none`,
      applicability: "machine-applicable",
      fixId: "door-kind-clause",
      edits: [{ span: node.span, newText: emitOpening("door", node, { drop: [clause] }) }],
    },
  ];
}

/**
 * The fix for `E_WINDOW_KIND_CLAUSE`: delete the `hinge` clause and nothing else, as
 * {@link doorKindClauseFix} does and for the same reason: deletion keeps the stated kind, and
 * which other kind was meant is a design decision. `null` without a span to write into.
 */
export function windowKindClauseFix(node: WindowNode): FixSuggestion[] | null {
  if (!node.span) return null;
  const what = node.windowKind ? `a "${node.windowKind}" window` : "a window with no kind";
  return [
    {
      title: `delete the \`hinge\` clause — ${what} has none`,
      applicability: "machine-applicable",
      fixId: "window-kind-clause",
      edits: [{ span: node.span, newText: emitOpening("window", node, { drop: ["hinge"] }) }],
    },
  ];
}

/**
 * The fix for `E_DOOR_OPEN_RANGE`: rewrite `open` to the nearest legal fraction.
 *
 * The same shape as `E_ARC_RADIUS`'s minimum-radius fix — an impossible number
 * replaced by the closest possible one, quoted in the diagnostic. `machine-applicable`
 * because the clamp is arithmetic with one answer, and because `open` is a DRAWING
 * fact: nothing measured reads it, so no check can be satisfied by applying this.
 */
export function doorOpenRangeFix(node: DoorNode, clamped: number): FixSuggestion[] | null {
  if (!node.span || node.open === undefined) return null;
  return [
    {
      title: `clamp it to \`open ${numStr(clamped)}\``,
      applicability: "machine-applicable",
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
export function openingWidthFix(kind: OpeningKind, node: OpeningLikeNode): FixSuggestion[] | null {
  if (!node.span) return null;
  const replacement = emitOpening(kind, node, { width: "<positive-number>" });
  return [
    {
      title: `set a positive width on the ${kind}`,
      applicability: "has-placeholders",
      fixId: `${kind}-width`,
      edits: [{ span: node.span, newText: replacement }],
    },
  ];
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
 * misspelt word at `span`, and nothing else. `machine-applicable` only when the caller vouches for
 * the position (`closed`: the misspelt word is no word of the language and stands nowhere else in
 * the source, and the candidates are a closed list of words for that position, never the one word
 * it expected) and no other candidate was as near (`unique`); the source is an error, so nothing
 * downstream measures it yet. A list is not a grammar: its candidate can still be a word that
 * statement does not take (`room … widt` reads `width`), and recompiling says so. Otherwise
 * `maybe-incorrect`.
 */
export function spellingFix(
  span: Span | undefined,
  s: { word: string; unique: boolean } | null,
  closed: boolean,
): FixSuggestion[] | null {
  if (!span || !s) return null;
  return [
    {
      title: `write \`${s.word}\``,
      applicability: closed && s.unique ? "machine-applicable" : "maybe-incorrect",
      fixId: "spelling",
      edits: [{ span, newText: s.word }],
    },
  ];
}

/** One alternative an AF9 producer turns into a fix: the edit and its title. */
export interface PosEdit {
  span: Span;
  text: string;
  title: string;
}

const editsOf = (e: PosEdit) => [{ span: e.span, newText: e.text }];

/**
 * AF9: the moves for a relational opening refused at its position (`E_OPENING_NIB`,
 * `E_OPENING_HOST_AMBIGUOUS` on a room's edge), each a position the compiler's own check passes,
 * nearer first. Always `maybe-incorrect`: the catalogue's other remedies (narrow it, move the wall)
 * stay open, and the nib is enforced, never slid (ADR 0028 §5). `null` with no position to offer.
 */
export function openingMoveFix(moves: readonly PosEdit[]): FixSuggestion[] | null {
  return moves.length === 0
    ? null
    : moves.map(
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
 * AF9: `E_OPENING_DATUM`. A parallel datum edge is swapped for an edge of the same room that meets
 * the run at an end (`maybe-incorrect`: which end the author measured from is not in the source); a
 * position with no datum, or none at all, gets the placeholder skeleton.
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
