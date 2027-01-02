/**
 * Opening attachment (`door|window|opening … on <wall> at <pos>`).
 *
 * Resolves a wall-relative position into an absolute point + the exact host wall
 * segment, by walking the named wall's polyline by cumulative RUN length — an `arc` edge
 * contributes its arc length, so a percentage means the same thing on a curve as on a
 * straight run. Unlike the
 * nearest-wall search openings normally use, this pins the opening to the wall
 * *by construction*, so an attached opening can never be reported "off wall".
 *
 * Pure and deterministic: the derived point is grid-snapped through the same
 * `snapPt` the rest of resolve uses, so output is byte-stable.
 *
 * Step meter (`MAX_EVAL_STEPS`, `src/expr.ts`): only when a named wall is `status demolish`, the
 * copy of the named walls is charged one step per wall before it is made (`wallsNamed`), and the
 * fix for a position off the run its reads of the group's walls and openings (`attachPosFix`).
 */

import { noteIdUse, pendRefSpan, refSpanOf } from "./id-spans.js";
import type { AttachFrom, AttachPos, ExprPoint, OpeningAttach, OpeningBetween, Point, WallsPairRoom } from "./ast.js";
import type { Diagnostic, Span } from "./diagnostics.js";
import type { Expr, ParseExprOpts } from "./expr.js";
import { standingWalls } from "./expr.js";
import { evaluateIn } from "./evaluator.js";
import type { ParseCtx, ResolveCtx } from "./registry.js";
import type { TailClause } from "./clause-order.js";
import { failExpected } from "./clause-order.js";
import type { WallLike, WallSegment } from "./geometry.js";
import { segmentLength, segmentPointAlong, segmentsOfWall } from "./geometry.js";
import type { Move, PositionAdvice } from "./attach-pos-fix.js";
import type { UnplacedOpening } from "./datum.js";
import type { OpeningOn, OpeningRelation, RWall, WindowCorner } from "./ir.js";
import { ownStatement } from "./fix-producers.js";
import { enumList } from "./grammar/tokens.js";
import { axisRead, EDGE_WORDS } from "./room-datums.js";
import { fmtMessage, fmt3 as numStr, plainDigits } from "./num-format.js";
import {
  refuseAxisArithmetic,
  cornerOnWall,
  hostedDatumDistance,
  placeBetween,
  placeOnEdge,
  snapOpeningAt,
  type RelationCtx,
} from "./opening-relation.js";

/** A refused arc draws as a straight chord. A radius fix must accommodate even
 * doors whose position failed, and doors the parent attaches to a placed wall.
 * Parallel jambs fit monotonically by width. Infinity marks a straight-only
 * dependency (a track, a roof overhang or a position read off a datum). */
export const refusedArcs = new WeakMap<Point[], { r: number; widest: number }>();

export function noteDoorway(points: Point[], width: number, kind?: string): void {
  const arc = refusedArcs.get(points);
  if (arc) arc.widest = Math.max(arc.widest, straightTrack(kind) ? Infinity : width);
}

export function straightTrack(kind?: string): boolean {
  return !!kind && kind !== "double" && kind !== "hinged";
}

/**
 * Read the next ident and check it against a closed value set from
 * {@link DOOR_ENUMS} / {@link DOOR_HINGE_NEAR}. The allowed values and the message
 * that lists them both come from the table, so the check can never allow one thing
 * and the diagnostic name another. `ctx.fail` returns `never`, which narrows the
 * result to the member type.
 */
export function eatEnumValue<T extends string>(
  ctx: ParseCtx,
  allowed: readonly T[],
  what: string,
  or?: { form: string; word: string },
): T {
  const t = ctx.eatIdent();
  const v = t.value;
  // Spanned on the word, where a did-you-mean rewrites it (AF2); `or`'s word is expected too (AF4).
  if (!(allowed as readonly string[]).includes(v))
    failExpected(
      ctx,
      `Expected ${what} ${enumList(allowed)}${or ? ` or ${or.form}` : ""} but found "${v}"`,
      or ? [...allowed, or.word] : allowed,
      { t, near: allowed },
    );
  return v as T;
}

/**
 * Parse the attachment position after `at`: `<expr>%` | `<expr>` (mm) | `center`, and ADR
 * 0028 §5's `axis <label>` or `<expr> from start|end|<room>.<edge>`. A length
 * offset can instead measure `from [face] <mark> to jamb`.
 *
 * The value is a full expression — the same one every other numeric slot takes, parsed
 * by the same {@link ParseCtx.parseExpr} entry point — so `for i in 0..4 { door on w1 at
 * bay * i + 600 width 900 }` places a generated run along the wall. Reading a single
 * `number` token here would force a generated run back onto the absolute `at (x,y) …
 * wall <id>` form, hand-computing the coordinate the `on` form exists to avoid.
 *
 * `noModulo` is what makes the trailing `%` readable: see {@link ParseExprOpts}.
 * `center` is still matched first, as a keyword, so it can never be read as a
 * bare reference. `axis` is read as the datum word only when a label follows it (a number,
 * or a name other than `width`, the clause the old grammar required straight after a position;
 * since the clauses come in any order, any other word after `axis` is its label): `axis <label>` was never
 * a legal expression, so a plan that names a binding `axis` (`at axis width 900`) reads as
 * it always did. `from` after the value was never legal either. `corner` likewise, read as the
 * word only with a dotted name after it: a binding of that name followed by a dotted name was
 * never legal, so `at corner width 900` reads as it always did.
 */
const OFFSET_NOT_AXIS =
  "An offset is measured `from start`, `from end` or `from <room>.<edge>`; to stand on an axis write `at axis <label>`";

export function parseAttachPos(ctx: ParseCtx): { pos: AttachPos; end: number } {
  if (ctx.isKeyword("center")) {
    const c = ctx.next();
    return { pos: { kind: "center" }, end: c.end };
  }
  if (ctx.isKeyword("axis")) {
    const after = ctx.peek(1);
    if (after.type === "number" || (after.type === "ident" && after.value !== "width")) {
      ctx.next();
      const t = ctx.next();
      return { pos: { kind: "axis", label: t.value, span: { start: t.start, end: t.end } }, end: t.end };
    }
  }
  if (ctx.isKeyword("corner")) {
    const after = ctx.peek(1);
    if (after.type === "ident" && after.value.includes(".")) {
      ctx.next();
      const t = ctx.next();
      return { pos: { kind: "corner", edge: t.value, span: { start: t.start, end: t.end } }, end: t.end };
    }
  }
  const start = ctx.peek().start;
  const value = ctx.parseExpr({ noModulo: true });
  // `at axis.2` alone stands on the axis, as `at axis 2` does. Read as a number it would be that
  // many mm along the wall from its start, and land somewhere else without a word; `from` and `%`
  // can only mean that, so they are refused, as `from axis` is.
  const label = value.t === "ref" ? axisRead(value.name) : undefined;
  if (label !== undefined && (ctx.isType("percent") || ctx.isKeyword("from"))) ctx.fail(OFFSET_NOT_AXIS);
  if (ctx.isType("percent")) {
    const pct = ctx.next();
    return { pos: { kind: "percent", value }, end: pct.end };
  }
  if (ctx.isKeyword("from")) {
    const gapSpan = ctx.spanFrom(start);
    const origin = ctx.next().start;
    if (ctx.isKeyword("axis")) ctx.fail(OFFSET_NOT_AXIS);
    // Contextual only. In particular, face.top is one name and a bare face
    // still reaches the existing room-datum diagnostic.
    const face =
      ctx.peek().type === "ident" &&
      ctx.peek().value === "face" &&
      (ctx.isKeyword("start", 1) || ctx.isKeyword("end", 1) || isEdgeName(ctx.peek(1).value));
    if (face) ctx.next();
    const t = ctx.eatIdent();
    const from: AttachFrom =
      t.value === "start" || t.value === "end"
        ? { word: t.value }
        : { datum: t.value, span: { start: t.start, end: t.end } };
    // The dotted token stays intact for the position printer and source spans.
    const opening = !face && /^(.+)\.(?:start|end)$/.exec(t.value)?.[1];
    if (face || opening || (ctx.peek().type === "ident" && ctx.peek().value === "to")) {
      if (!opening && "datum" in from && !isEdgeName(t.value)) ctx.fail(OFFSET_NOT_AXIS, t);
      const jamb = { face, gapSpan, span: ctx.spanFrom(origin), ...(opening ? { opening } : {}) };
      ctx.eatKeyword("to");
      const { end } = ctx.eatKeyword("jamb");
      return { pos: { kind: "from", value, from, jamb }, end };
    }
    return { pos: { kind: "from", value, from }, end: t.end };
  }
  const end = ctx.peek(-1).end;
  if (value.t === "ref" && label !== undefined) {
    return { pos: { kind: "axis", label, span: value.span ?? { start: end, end } }, end };
  }
  return { pos: { kind: "mm", value }, end };
}

/** Is `name` written as a room edge (`r.top`, `west.main.left`)? Only such an `on` target may
 *  leave its position out. */
export function isEdgeName(name: string): boolean {
  return !!edgeRoomName(name);
}

/** The room part of an edge reference, or the empty string for a non-edge. */
export function edgeRoomName(name: string): string {
  const dot = name.lastIndexOf(".");
  return dot > 0 && EDGE_WORDS.includes(name.slice(dot + 1)) ? name.slice(0, dot) : "";
}

/**
 * Parse an opening's leading position — shared by door/window/opening. Either the
 * existing absolute `at (x,y)` (with the `wall <ref>` clause left to the caller,
 * since it follows `width`), the wall-attached `on <wall> at <pos>` (which may also name
 * a room edge, `on <room>.<edge> [at <pos>]`, ADR 0028 §5), or — for a door or a cased
 * opening, `between` true — the relational `between <A> and <B> [at <pos>]`.
 */
export function parseAttachTarget(
  ctx: ParseCtx,
  between = false,
): { at?: ExprPoint; atSpan?: Span; attach?: OpeningAttach; between?: OpeningBetween } {
  // Both relational leads end in the same optional position. A named wall
  // requires it, even when the next word is another clause.
  const position = (start: number, optional: boolean, wallSpan?: Span) => {
    const wall = wallSpan ? { wallSpan } : {};
    if (!ctx.isKeyword("at") && optional) {
      return { pos: { kind: "default" } as const, span: { start, end: ctx.peek(-1).end }, ...wall };
    }
    const at = ctx.peek().start;
    ctx.eatKeyword("at");
    const { pos, end } = parseAttachPos(ctx);
    return { pos, span: { start, end }, ...wall, posSpan: { start: at, end } };
  };
  const name = (): WallsPairRoom => {
    const t = ctx.eatIdent();
    return { id: t.value, span: { start: t.start, end: t.end } };
  };
  if (ctx.isKeyword("on")) {
    const { start } = ctx.next();
    const { id: wall, span } = name();
    return { attach: { wall, ...position(start, isEdgeName(wall), span) } };
  }
  if (ctx.isKeyword("between")) {
    if (!between) {
      ctx.fail(
        "A window is placed on one room's exterior edge (`window on <room>.<edge> [at …]`), not `between` two rooms",
      );
    }
    const { start } = ctx.next();
    const a = name();
    ctx.eatKeyword("and");
    return { between: { a, b: name(), ...position(start, true) } };
  }
  const lead = ctx.eatKeyword("at");
  const start = ctx.peek().start;
  const at = ctx.parsePoint();
  pendRefSpan("atClause", ctx.spanFrom(lead.start));
  return { at, atSpan: ctx.spanFrom(start) };
}

/**
 * The `wall <id|category>` clause of an opening placed `at (x,y)`, as an order-free clause
 * (`src/clause-order.ts`). `wall` is also a statement keyword, and a `wall` statement reads
 * `wall [id=<name>] <category> [id=<name>] thickness <expr>`, so out of the old order the word
 * begins one exactly where that shape can be read: `id=<name>` right after it, or a category
 * then (past any `id=<name>`) a `thickness` that no `=` follows. Anything else is the clause, and
 * the words after it stay what they were (`wall w1` then `id = 2` or `thickness = 3` on the next
 * line: an assignment, which a `wall` statement could never have read). Out of the old order, no
 * name after the word reads as a statement too, since the clause would need one. In the old order
 * that shape is a statement too (RM9.142): `window … width 1200` then `wall id=stub …`, on that
 * line or the next, is a window and a wall, while `wall <id>` wrapped onto a line of its own is
 * still the clause, and a `wall` with no name after it reads as it did.
 */
export function wallClause(ctx: ParseCtx, rank: number, set: (ref: string) => void): TailClause {
  return {
    word: "wall",
    rank,
    at: () => wallClauseAt(ctx),
    // `at` has already left the statement's shape to the statement.
    startsStatement: () => ctx.peek(1).type !== "ident",
    read(keep) {
      const keyword = ctx.next();
      const ref = ctx.eatIdent();
      if (!keep) return;
      pendRefSpan("wallClause", ctx.spanFrom(keyword.start));
      pendRefSpan("wall", ref);
      set(ref.value);
    },
  };
}

/** The clause words an opening may go on with after a misplaced `wall <name>`. */
const OPENING_CLAUSES: ReadonlySet<string> = new Set([
  "width",
  "hinge",
  "swing",
  "slide",
  "open",
  "lift",
  "head",
  "sill",
]);

/**
 * `wall <name>` written on the line of an opening whose placement already says which wall it stands
 * in (`door on w1 at 10% width 800 wall w1`; RM9.470): reported and read past. Read as a `wall`
 * statement, it was an `Expected "thickness"` on the token after it. Only where nothing on the line
 * could belong to a `wall` statement: the name ends the line or the block, or an opening's clause
 * or one of its `kinds`
 * follows. It peeks and never probes, so no other error's alternatives change.
 */
export function strayWallClause(
  ctx: ParseCtx,
  what: "door" | "window" | "opening",
  by: string,
  kinds: readonly string[] = [],
): TailClause {
  return {
    word: "wall",
    // Below every other clause, so reading it puts none of them out of order.
    rank: 0,
    repeats: true,
    startsStatement: () => false,
    at() {
      const kw = ctx.peek();
      const name = ctx.peek(1);
      if (kw.type !== "ident" || kw.value !== "wall" || kw.line !== ctx.peek(-1).line) return false;
      if (name.type !== "ident" || name.line !== kw.line || wallShapeAt(ctx)) return false;
      const after = ctx.peek(2);
      if (after.line !== name.line || after.type === "rcurly" || after.type === "eof") return true;
      return after.type === "ident" && (OPENING_CLAUSES.has(after.value) || kinds.includes(after.value));
    },
    read() {
      const { start } = ctx.next();
      const name = ctx.next();
      // `door on <stair>.landing at …`: the landing stands where the wall goes (RM9.478).
      const onLanding = what === "door" && by.endsWith(".landing");
      ctx.diag({
        severity: "error",
        code: "E_PARSE",
        message: onLanding
          ? `\`${by}\` names no wall: write \`on ${name.value}\` in its place, \`${by}\` after \`width\`, and delete \`wall ${name.value}\``
          : `\`${by}\` already says which wall this ${what} stands in, so it takes no \`wall\` clause: delete \`wall ${name.value}\` (\`wall <id>\` goes with \`at (x,y)\`)`,
        span: { start, end: name.end },
      });
    },
  };
}

/** How an opening's placement names its wall, as the author wrote it. */
export const placedBy = (attach?: OpeningAttach, between?: OpeningBetween): string =>
  between ? `between ${between.a.id} and ${between.b.id}` : `on ${attach?.wall}`;

/**
 * A `wall` statement's shape follows the word `wall` at the cursor (see {@link wallClause}). A
 * category written with `id=<name>` twice or more after it is that shape too, where its `thickness`
 * has neither `=` nor `(` after it: the clause could only have gone on into an assignment to `id`,
 * then a statement `thickness` cannot begin, so the wall's own `E_DUP_CLAUSE` is the one to report.
 */
function wallShapeAt(ctx: ParseCtx): boolean {
  const idAt = (o: number): boolean =>
    ctx.isKeyword("id", o) && ctx.peek(o + 1).type === "equals" && ctx.peek(o + 2).type === "ident";
  if (idAt(1)) return true;
  if (ctx.peek(1).type !== "ident") return false;
  let t = 2;
  let ids = 0;
  while (idAt(t)) {
    t += 3;
    ids++;
  }
  if (!ctx.isKeyword("thickness", t)) return false;
  const after = ctx.peek(t + 1).type;
  return after !== "equals" && (ids < 2 || after !== "lparen");
}

/**
 * The `wall` at the cursor begins its line, and what follows `wall <name>` on that line is
 * something the clause's reading cannot go on with: a number, a size, a `{`, or a word that is no
 * word of the language or of the registry ({@link ParseCtx.isLanguageWord}: so no clause word,
 * kind word or statement start, a plugin's contextual element keyword included) and that no `=`
 * or `(` follows. Read as the clause, such a line was always a parse error past the clause
 * (`Unknown statement`), with the clause's name taken as the opening's or the roof's wall; it is a
 * `wall` statement with a slip in it (`thicknes`, `wall id stub`), so it is left to parse as one
 * and its own diagnostic falls on its own span. A `ParseCtx` without `isLanguageWord` knows every
 * word, so there only a number, a size or a `{` does this.
 */
function wrappedWallStatementAt(ctx: ParseCtx): boolean {
  const kw = ctx.peek();
  if (ctx.peek(-1).line === kw.line || ctx.peek(1).type !== "ident") return false;
  const next = ctx.peek(2);
  if (next.line !== kw.line) return false;
  if (next.type === "number" || next.type === "dimension" || next.type === "lcurly") return true;
  if (next.type !== "ident") return false;
  if (ctx.isLanguageWord?.(next.value) ?? true) return false;
  const after = ctx.peek(3).type;
  return after !== "equals" && after !== "lparen";
}

/**
 * An optional `wall <name>` clause may start at the cursor (an opening's, a `roof`'s): the word,
 * where no `wall` statement's shape follows it, on the statement's line or wrapped onto the next.
 * Wrapped, it is the clause only where the clause's reading can go on past `wall <name>` on that
 * line ({@link wrappedWallStatementAt}). The word is looked for first, as it always was, so a
 * parse error's `expected` keeps it.
 */
export function wallClauseAt(ctx: ParseCtx): boolean {
  return ctx.isKeyword("wall") && !wallShapeAt(ctx) && !wrappedWallStatementAt(ctx);
}

/**
 * `pct` % of `len`, exact wherever the true product is a double. `(pct / 100) * len` rounds
 * twice — 0.55 is not a double, so 55 % of 6000 came out 3300.0000000000005, an ulp off a
 * room corner that a translated copy of the same plan then landed on exactly. Here the
 * percentage is read as the decimal it was written as, `n / 10^k` with the fewest digits
 * that reads back as `pct` (k ≤ 6), and the length is multiplied by the integer `n` before
 * the one division: an integer run within `MODEL_RANGE_MM` times `n ≤ 10^8` stays below
 * 2^53, so the only rounding is the division's, and a representable result is exact.
 * A percentage that needs more than 6 decimals (k > 6) falls back to the plain
 * `(len · pct) / 100`: two roundings, as before this fix.
 */
export function percentOf(len: number, pct: number): number {
  for (let k = 0, s = 1; k <= 6; k++, s *= 10) {
    const n = Math.round(pct * s);
    if (n / s === pct) return (len * n) / (100 * s);
  }
  return (len * pct) / 100;
}

/**
 * The walls a reference `on <ref>` names (B3a). Where any of them stands, the standing ones, as if
 * the demolished one were deleted. Where none does, the demolished ones stay, so the door reaches
 * `E_OPENING_ON_DEMOLISHED_WALL`, which is truer than "no wall has that id": the wall is on the
 * sheet. The copy is charged to the step meter before it is allocated, and only when a wall is
 * demolished.
 */
export function wallsNamed<W extends WallLike & { status?: string }>(walls: readonly W[], ref: string): readonly W[] {
  const named = walls.filter((w) => w.id === ref || w.category === ref);
  const standing = standingWalls(named);
  return standing.length ? standing : named;
}

/**
 * Resolve an attachment against the (already-resolved) walls. Returns the
 * absolute (snapped) point and the host segment, or `null` after pushing a
 * catalogued diagnostic:
 *   - unknown / ambiguous wall ref → `E_ATTACH_WALL_REF`
 *   - percent outside 0–100, or mm outside `[0, wall length]` → `E_ATTACH_POS_RANGE`
 *   - a position that is not a finite number → `E_ATTACH_POS_RANGE`
 *
 * That third case is what an EXPRESSION position costs: `0/0` and `1/0` are values a
 * literal could never be, and `NaN < 0 || NaN > total` is false on both sides — so
 * without the finiteness check a non-finite position would walk straight past the range
 * test and into `segmentPointAlong`, putting `NaN` in the drawing. It is refused with the
 * same code as any other out-of-range position, but carries no fix: there is no nearest
 * legal value to clamp `NaN` to. (`E_DIV_ZERO` already covers the common cause; this is
 * the backstop for every other route to a non-finite number.)
 *
 * `evalNum` evaluates the position expression against the caller's binding environment
 * (`ResolveCtx.evaluate`), so `let`/`for` bindings are in scope exactly as they are for a
 * `width` or an `at (x,y)`. Its diagnostics (`E_UNKNOWN_REF`, `E_TYPE`, `E_DIV_ZERO`, …)
 * are catalogued by the evaluator itself.
 *
 * The host segment is taken from `segmentsOfWall(wall)` so `registerOpenings`
 * (which matches by endpoint coordinates) attributes the opening to this wall.
 */
export function resolveAttachment(
  attach: OpeningAttach,
  walls: readonly RWall[],
  snapPt: (p: Point) => Point,
  diag: (d: Diagnostic) => void,
  what: string,
  evalNum: (e: Expr) => number,
  /** The datum positions (`from start|end|<room>.<edge>`, `axis <label>`, ADR 0028 §5); a
   *  plan that writes none never reads it. */
  rel?: RelationCtx & PositionAdvice,
  /** Is the name a pairwise wall the rooms refused (`ResolveCtx.unplacedWall`)? */
  unplacedWall?: (ref: string) => boolean,
  /** Can the statement stand on a stair landing (a `door`)? The hint then says where that goes. */
  onLanding = false,
  /** The opening's width and the report whose fix waits for the group's openings (RM9.564);
   *  without it an out-of-range position carries no fix. */
  opening?: { parallel: boolean; width: number; report: NonNullable<ResolveCtx["diagWithOpenings"]> },
  unplaced: UnplacedOpening = {},
): { at: Point; host: WallSegment; attached?: { _on: OpeningOn } } | null {
  const { wall: ref, span, pos: p } = attach;
  const matches = wallsNamed(walls, ref);
  if (matches.length !== 1) {
    const reason = matches.length
      ? `, which matches ${matches.length} walls — reference a unique wall id`
      : unplacedWall?.(ref)
        ? `, but wall "${ref}" could not be placed (see its own error)`
        : ` but no wall has that id or category`;
    diag({
      severity: "error",
      message: `${what} is attached \`on ${ref}\`${reason}`,
      code: "E_ATTACH_WALL_REF",
      span,
      ...(!matches.length && onLanding && ref.endsWith(".landing")
        ? { hints: [`Write \`on ${ref}\` after \`width\`: before it, \`on\` names the wall.`] }
        : {}),
    });
    return null;
  }
  const wall = matches[0]!;
  unplaced.wall = wall;
  if (opening?.parallel) noteDoorway(wall.points, opening.width, rel?.leaf?.doorKind);
  const segs = segmentsOfWall(wall);
  /** Only a literal position off the run has a unit for a clamp fix. */
  const outOfRange = (message: string, past = false, unit?: "percent" | "mm"): null => {
    const d: Diagnostic = {
      severity: "error",
      message: `${what} attachment position ${message}`,
      code: "E_ATTACH_POS_RANGE",
      span,
    };
    // Where it fits depends on this wall: never one position for a statement that draws several.
    if (!unit || !opening || !rel || !ownStatement(rel)) diag(d);
    // What a placed component is written into, a wall of the plan round it, is not known inside it.
    // A context that wraps the report may hand on the two declared arguments alone: what it kept of the
    // compiler's own context then answers. `false` is an answer: no edit.
    else
      opening.report(d, (others, inInstance, search: Move[0] = rel.attachPosFix, columns: Move[1] = rel.columns) =>
        inInstance || !unplaced.fits || !search
          ? undefined
          : search({ attach, wall, segs, total, past, unit, door: onLanding, ...opening, rel }, others, columns),
      );
    return null;
  };
  // RUN LENGTH, not chord length: an arc edge contributes its arc length `r·theta`, so
  // `on <wall> at 50%` lands halfway along the wall as WALKED — mid-curve on a curved
  // run — rather than halfway along a chord shorter than the wall it stands for.
  const total = segs.reduce((s, seg) => s + segmentLength(seg), 0);

  // Distance from the wall's start to the attachment point, along the polyline.
  let dist: number;
  // A crossing is defined only on straight runs. Distances from an end
  // are still meaningful on curves.
  if (p.kind === "axis" || (p.kind === "from" && "datum" in p.from)) noteDoorway(wall.points, Infinity);
  // One evaluation, shared by both value kinds. `center` carries no expression.
  const value = "value" in p ? p.value : undefined;
  const raw = value ? evalNum(value) : 0;
  // Arithmetic on an axis (`at axis.2 + 500`) adds a plan coordinate to a distance along the
  // wall: refused, with the distance that reaches the coordinate it meant (decision CR-D5).
  if (value && refuseAxisArithmetic(value, p, what, span, rel, diag, ref, segs, raw)) return null;
  if (p.kind !== "center" && !Number.isFinite(raw)) return outOfRange(`is not a finite number (got ${raw})`);
  if (rel?.tape) return rel.tape.wall(attach, segs, total, raw);
  if (p.kind === "from" || p.kind === "axis" || p.kind === "default") {
    // A datum position: measured from an end of the run or from where a datum line crosses
    // it, then held to the run exactly as a millimetre position is (no clamp to offer: the
    // written form is not a distance from the start).
    const d = rel ? hostedDatumDistance(attach, segs, total, raw, rel, what) : null;
    if (d === null) return null;
    if (!(d >= 0 && d <= total))
      return outOfRange(`is ${numStr(d)} mm along the wall run, outside it (0…${fmtMessage(total)})`);
    dist = d;
  } else if (p.kind === "center") {
    dist = total / 2;
  } else {
    const percent = p.kind === "percent";
    const limit = percent ? 100 : total;
    if (raw < 0 || raw > limit) {
      const value = fmtMessage(raw);
      return outOfRange(
        percent ? `${value}% is outside 0–100%` : `${value} mm is outside the wall run (0…${fmtMessage(total)})`,
        raw > limit,
        percent ? "percent" : "mm",
      );
    }
    dist = percent ? percentOf(total, raw) : raw;
  }

  // Walk segments until the running length reaches `dist`; the last segment
  // absorbs the endpoint (so `100%` / full length lands on the final vertex).
  let acc = 0;
  for (let k = 0; k < segs.length; k++) {
    const seg = segs[k]!;
    const segLen = segmentLength(seg);
    if (dist <= acc + segLen || k === segs.length - 1) {
      const along = dist - acc;
      const at = onText(p, raw);
      return {
        at: snapOpeningAt(p, segmentPointAlong(seg, along), snapPt),
        host: seg,
        ...(at !== undefined ? { attached: { _on: { wall: ref, at } } } : {}),
      };
    }
    acc += segLen;
  }
  return null; // unreachable: a non-empty wall always has a final segment
}

/**
 * `on <wall> at <pos>` as Plan JSON writes it back (RM9.995): the position with its number as
 * evaluated, so it reads the same in a document that carries no `let` or loop. `undefined` for a
 * position the document cannot say (an axis, which it does not carry) or does not read back (a
 * negative number, which the written form has no sign for).
 */
function onText(p: AttachPos, raw: number): string | undefined {
  if (p.kind === "center") return "center";
  if (p.kind === "axis" || p.kind === "corner" || p.kind === "default" || !(raw >= 0)) return undefined;
  const n = plainDigits(raw);
  if (p.kind === "percent") return `${n}%`;
  if (p.kind !== "from") return n;
  return p.jamb ? undefined : `${n} from ${"word" in p.from ? p.from.word : p.from.datum}`;
}

/**
 * The position clause a lint fix may rewrite to move a door or cased opening along its run (card
 * AF9), as the IR's `_lead`: the `at <pos>` span, present only when the position is a literal offset,
 * so a fix never bakes an expression, `center` or an axis into a number. A hosted wall is read only at
 * `<mm>` or `<mm> from start|end`; a relational lead at any literal `from` position.
 */
export function leadOf(
  n: { attach?: OpeningAttach; between?: OpeningBetween },
  relational: boolean,
): { _lead: { span: Span; from?: "start" | "end" } } | undefined {
  const lead = n.between ?? n.attach;
  if (!lead?.posSpan) return undefined;
  const { pos: p, posSpan: span } = lead;
  if ((p.kind !== "from" && p.kind !== "mm") || p.value?.t !== "num") return undefined;
  if (p.kind === "from") {
    if (p.jamb) return undefined;
    if (!relational) return n.attach && "word" in p.from ? { _lead: { span, from: p.from.word } } : undefined;
  } else if (relational || !n.attach) return undefined;
  return { _lead: { span } };
}

/**
 * Resolve an opening's hosted lead — `between <A> and <B> …`, `on <room>.<edge> …` (both
 * relational, ADR 0028 §5) or `on <wall> at …` — to its point and host. `undefined` for the
 * `at (x,y)` form, which each element resolves itself (its off-wall warning is its own).
 * After a diagnostic the opening stands nowhere (`host: null`), as an unresolvable
 * attachment always has.
 *
 * `on <name>` is read as a wall reference whenever a wall has that id or category, exactly
 * as before; otherwise a name written as a room edge (`r.top`) is that edge. A name that is
 * both a wall and a room edge of the group is refused (`E_DATUM_NAME`), never read either way.
 */
export function resolveOpeningLead(
  n: { attach?: OpeningAttach; between?: OpeningBetween; doorKind?: string; slide?: string },
  kind: "door" | "window" | "opening",
  width: number,
  ctx: ResolveCtx & PositionAdvice,
  what: string,
  rawWidth: number,
):
  | {
      at: Point;
      host: WallSegment | null;
      relation?: OpeningRelation;
      attached?: { _on: OpeningOn };
      corner?: WindowCorner;
      measured?: { width: number; _jamb: import("./opening-measure.js").JambReading };
      unplaced?: UnplacedOpening;
    }
  | undefined {
  if (!n.between && !n.attach) return undefined;
  // Delegate reads to the resolve context, including members inherited by plugin
  // wrappers. Keep this group's walls for advice deferred past the next group.
  const rel: RelationCtx = Object.create(ctx, {
    walls: { value: ctx.walls },
    evaluate: { value: (e: Expr) => evaluateIn(ctx, e) },
    widthSpan: { value: refSpanOf(n, "width") },
    leaf: { value: n.doorKind ? { doorKind: n.doorKind, ...(n.slide ? { slide: n.slide } : {}) } : undefined },
  });
  const none = { at: { x: 0, y: 0 }, host: null, unplaced: {} };
  const pos = (n.between ?? n.attach!).pos;
  if (pos.kind === "from" && pos.jamb) {
    if (!ctx.measureOpening) {
      ctx.diag({
        severity: "error",
        code: "E_OPENING_DATUM",
        span: pos.jamb.span,
        message: `${what} needs the opening measures.`,
      });
      return none;
    }
    rel.tape = ctx.measureOpening(pos, kind, rawWidth, rel, what);
    rel.diag = rel.tape.diag;
  }
  if (n.between) return placeBetween(n.between, kind, width, rel, what) ?? none;
  const attach = n.attach!;
  const { wall, wallSpan, span } = attach;
  noteIdUse("wall", wall, wallSpan);
  const room = edgeRoomName(wall);
  if (room && ctx.datums) {
    const isWall = ctx.walls.some((w) => w.id === wall || w.category === wall);
    noteIdUse("room", room, wallSpan);
    if (!isWall) return placeOnEdge(attach, kind, width, rel, what) ?? none;
    const { rooms, refused } = ctx.datums.table;
    if (rooms.has(room) || refused.has(room)) {
      rel.diag({
        severity: "error",
        message: `\`on ${wall}\` could be the wall "${wall}" or an edge of the room "${room}"; rename the wall so the name reads one way`,
        code: "E_DATUM_NAME",
        ...(span ? { span } : {}),
      });
      return none;
    }
  }
  if (attach.pos.kind === "corner") {
    ctx.diag(cornerOnWall(wall, what, span));
    return none;
  }
  const a = resolveAttachment(
    attach,
    ctx.walls,
    ctx.snapPt,
    ctx.diag,
    what,
    rel.evaluate,
    rel,
    ctx.unplacedWall,
    kind === "door",
    ctx.diagWithOpenings ? { width, parallel: kind !== "window", report: ctx.diagWithOpenings } : undefined,
    none.unplaced,
  );
  return a ?? none;
}
