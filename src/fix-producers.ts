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
import type { FixSuggestion, Span } from "./diagnostics.js";
import type { Expr } from "./expr.js";
import type { ResolveCtx } from "./registry.js";
import type { DoorClauseName, DoorHinge } from "./grammar/tokens.js";
import type { WallLike } from "./geometry.js";
import {
  distPointToWallSegment,
  segmentLength,
  segmentPointAlong,
  segmentsOfWall,
  sub,
  type WallSegment,
} from "./geometry.js";
import { dot2 } from "./geometry/intersect.js";
import { arcParamAt } from "./geometry/arc.js";
import { alongHost, halfOn } from "./host-spot.js";
import { fmt3 as numStr } from "./num-format.js";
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
  /** Replacement placement: `on <wall> at <pct>%`, built directly into an
   *  {@link OpeningAttach} (never text to re-parse) and replacing the node's own
   *  `at`/`wall`/`attach`. Defaults to the node's own lead. `pct` is a plain
   *  number so it prints through the same `numStr` (`t: "num"` → {@link
   *  import("./expr-source.js").exprToSource}) path a legal `on w at p%` always
   *  printed through, byte-for-byte. */
  lead?: { wall: string; pct: number };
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
    node.attach = { wall: lead.wall, pos: { kind: "percent", value: { t: "num", value: lead.pct } } };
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
  for (const clause of drop) Reflect.deleteProperty(node, clause);
  return openingText(node);
}

/** Share the authored span and printer across placement, width and clause edits. */
function rewrite(
  node: OpeningLikeNode,
  opts: EmitOpts,
  suggestion: Omit<FixSuggestion, "edits">,
): FixSuggestion[] | null {
  if (!node.span) return null;
  return [{ ...suggestion, edits: [{ span: node.span, newText: emitOpening(node.kind, node, opts) }] }];
}

/** Walk a wall once in `on … at` coordinates. Count a curve's full length
 * before the next segment, even when the nearest foot is on the straight. */
export function projectPointOntoWall(wall: AttachableWall, at: Point) {
  let host: WallSegment | undefined;
  let dist = Infinity;
  let before = 0;
  let along = 0;
  let total = 0;
  for (const seg of segmentsOfWall(wall)) {
    const len = segmentLength(seg);
    const d = distPointToWallSegment(at, seg);
    if (d < dist || !host) {
      dist = d;
      if (!len) continue;
      host = seg;
      before = total;
      const v = sub(seg.b, seg.a);
      along =
        len * (seg.arc ? arcParamAt(seg.arc, at) : Math.max(0, Math.min(1, dot2(sub(at, seg.a), v) / dot2(v, v))));
    }
    total += len;
  }
  const pct = total && ((before + along) / total) * 100;
  return { wall, host, pct, dist, before, along, total, unique: true };
}

/** A derived wall has no name to write, even when it wins. Keep the winning
 * projection, and remember if a second wall is equally near. */
export function attachableWall(walls: readonly AttachableWall[], at: Point) {
  let best: ReturnType<typeof projectPointOntoWall> | undefined;
  for (const wall of walls) {
    const p = projectPointOntoWall(wall, at);
    if (!best || p.dist < best.dist - 1e-6) best = p;
    else if (Math.abs(p.dist - best.dist) <= 1e-6) best.unique = false;
  }
  return best?.wall.id && best.wall._derived === undefined ? best : null;
}

/**
 * The fix for a `W_{DOOR,WINDOW,OPENING}_OFF_WALL` warning: rewrite the opening's
 * placement to the attachment form `on <nearestWallId> at <p>%`, where `p` is the
 * declared point projected onto that wall (so it lands *on* the wall by
 * construction). Rebuilds the whole element statement (the `at (x,y)` and trailing
 * `wall <ref>` clauses are not contiguous) over the node's own span, preserving id
 * / width / hinge / swing.
 *
 * `machine-applicable` when there is a single unambiguous nearest wall (a golden
 * test proves the applied edit compiles to a hosted opening); `maybe-incorrect`
 * when several walls tie for nearest (the guess may pick the wrong one). Returns
 * no fix when there is no wall to attach to or the node has no span.
 *
 * The caller checks `canAttach` first. Never write one percentage over a computed
 * position or a statement shared by several placements (RM9.524).
 */
export function offWallFix(
  node: OpeningLikeNode,
  at: Point,
  width: number,
  ctx: ResolveCtx,
  percentOf: typeof import("./attach.js").percentOf,
  reprint: typeof import("./elements/reprint.js").reprint,
): FixSuggestion[] | null {
  return reprint(
    ctx,
    node,
    "off",
    `${at.x},${at.y}`,
    () => {
      const kind = node.kind;
      const near = attachableWall(ctx.walls, at);
      if (!near?.host) return null;
      const { host, pct, along } = near;
      const text = numStr(pct);
      if (host.arc) {
        // A rigid sliding panel cannot follow a curve. Check both the
        // projected centre and the rounded, grid-snapped one as read back.
        const door = kind === "door" && node.doorKind;
        if (door && door !== "hinged" && door !== "double") return null;
        if (!(width > 0)) return null;
        const half = halfOn(host, width, kind !== "window");
        if (half === undefined) return null;
        const len = segmentLength(host);
        const printed = percentOf(near.total, +text) - near.before;
        if (printed <= 0 || printed >= len) return null;
        const landed = alongHost(host, ctx.snapPt(segmentPointAlong(host, printed))) ?? -1;
        if (Math.min(along, landed) < half || Math.max(along, landed) + half > len) return null;
      }
      const wall = near.wall.id;
      return rewrite(
        node,
        { lead: { wall, pct } },
        {
          title: `attach the ${kind} to wall "${wall}" at ${text}%`,
          applicability: near.unique ? "machine-applicable" : "maybe-incorrect",
          fixId: `${kind}-off-wall`,
        },
      );
    },
    ctx.walls,
  );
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
  return rewrite(
    node,
    { drop: [clause] },
    {
      title: `delete the \`${clause}\` clause — a "${node.doorKind ?? "hinged"}" door has none`,
      applicability: "machine-applicable",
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
      applicability: "machine-applicable",
      fixId: "window-kind-clause",
    },
  );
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
  if (!node.span || !node.open) return null;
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
