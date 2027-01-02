/**
 * Warnings for what the resolver used to accept without a word (product-roadmap RM1.4): a
 * length that reads as metres (`W_LENGTH_IN_METRES`) and a written size, vertex or door or window position that
 * `grid` moved (`W_GRID_SNAPPED`); and a length that is a binding times itself (`W_AREA_AS_LENGTH`,
 * AF10 step 2, first slice). They leave the geometry alone. Each report costs evaluation steps.
 *
 * Each helper compares numbers the element has already computed and, only when it reports,
 * pushes one diagnostic through `ctx.diag`, which charges the step meter before the push
 * (`DIAGNOSTIC_STEPS`, `src/ir.ts`). A value that is not finite, or lies outside
 * {@link MODEL_RANGE_MM}, is never quoted: other checks own it, and a message never prints
 * `NaN`, `Infinity` or an exponent.
 */

import type { ExprPoint, Point } from "../ast.js";
import type { Span } from "../diagnostics.js";
import { ownedSpan, type DiagnosticOwner } from "../diagnostic-owner.js";
import { atLeastArea, DIM_LENGTH, type Dim, dimName, mayBe } from "../dimension.js";
import { echoName } from "../element-name.js";
import { chargeSteps, type Expr, exprSpan } from "../expr.js";
import { recordWordSpan, wordSpanOf } from "../id-spans.js";
import type { ParseCtx, ResolveCtx } from "../registry.js";
import { fmt3, fmtWritten, MODEL_RANGE_MM } from "../num-format.js";

/** A value a message may quote: finite and inside the modelling range. */
const quotable = (v: number): boolean => Number.isFinite(v) && Math.abs(v) <= MODEL_RANGE_MM;

/**
 * A room side below this (mm) reads as metres when BOTH sides are below it: no room is under
 * 100 mm across, while a room written in metres (`size 4x3`) has both sides under 100.
 */
export const METRE_ROOM_SIDE_MM = 100;
/** A wall thinner than this (mm) reads as metres: a wall in metres (`thickness 0.2`) is under 10. */
export const METRE_WALL_THICKNESS_MM = 10;
/**
 * Furniture reads as metres when BOTH sides are below this (mm): `size 1.8x0.9`. Measured (RM9.927)
 * on the 5,525 written sizes of every tracked plan and docs example: the smallest positive side is
 * 50 mm (a mirror's depth) and the smallest larger side 200 mm (a bollard), so the limit warns on
 * none of them. It still holds a 9 m counter written in metres. ONE side below it is enough when it
 * has a fraction (`size 1800x0.9`, `1.8x900`), as most depths in metres have. No size measured has
 * one; a real one is reported when it is written without its unit (`900x6.38`, laminated glass), and
 * quiet with it (`900x6.38mm`). A whole number beside a long side is quiet, since it may be a real
 * pane (`1200x5`); so is a slip of whole metres there (`1600x2`).
 */
export const METRE_FURNITURE_SIDE_MM = 10;

/** An element's own test: these values, as written, read as metres. */
type LooksMetric = (values: readonly number[]) => boolean;

/**
 * The hint of `W_LENGTH_IN_METRES` in a plan whose `units ft` or `units in` was refused (RM9.33): the
 * clause as written, that suffix on each number. A thickness of 1 or more after `units ft` is read as
 * inches: no wall is a foot thick for each of them. None where the clause is not bare numbers
 * (`0.25in` has its unit, a name may), or where the literal would be reported again (`again`).
 */
function imperialHint(
  m: { unit: "ft" | "in"; src: string },
  what: string,
  values: readonly number[],
  again: LooksMetric,
  span?: Span,
) {
  const text = span ? m.src.slice(span.start, span.end) : "";
  // A side already in millimetres (`1800x0.9`) is no count of feet either.
  if (!/^[\d.]+(\s*x\s*[\d.]+)?$/.test(text) || values.some((v) => v >= METRE_ROOM_SIDE_MM)) return [];
  // A room's `size` or `clear`, a door's `width` or size of its own, and the `depth` of a back line are in feet after
  // `units ft` whatever the number.
  const size = ["size", "clear", "width", "leaf", "clear opening", "depth"].includes(what);
  const feet = m.unit === "ft" && (size || values[0]! < 1);
  const mm = values.map((v) => v * (feet ? 304.8 : 25.4));
  if (again(mm)) return [];
  const meant = text.replace(/[\d.]+/g, feet ? "$&ft" : "$&in");
  return [`If you meant ${feet ? "feet" : "inches"}, write \`${what} ${meant}\`.`];
}

/**
 * `W_LENGTH_IN_METRES`: `values`, as written, read as millimetres although they look like metres.
 * `what` is the clause (`size`, `thickness`), `subject` the element; the hint quotes the clause
 * written in millimetres, or, in a plan that wrote `units ft` or `units in`, in that unit
 * ({@link imperialHint}). `again` is the element's own test: no hint gives a clause that would be
 * reported again. `furniture` says which sides were taken for metres (in `size 1800x0.9` the hint
 * leaves 1800 alone) and whether the clause is written numbers: one clause that reads a name can
 * draw several sizes (a parameter, a loop), so no one clause is right for all of them. Returns
 * whether it reported.
 */
export function noteMetres(
  ctx: Pick<ResolveCtx, "diag" | "unitMeant" | "sameFile">,
  subject: string,
  what: string,
  values: readonly number[],
  span: Span | undefined,
  again: LooksMetric,
  furniture?: { metres: (v: number, i: number) => boolean; literal: boolean },
): boolean {
  const inMm = values.map((v, i) => (!furniture || furniture.metres(v, i) ? v * 1000 : v));
  if (!values.every((v, i) => quotable(inMm[i]!) && v > 0)) return false;
  const written = values.map(fmt3).join(" x ");
  const asMm = values.map((v) => `${fmt3(v)} mm`).join(" x ");
  const meant = inMm.map(fmt3).join("x");
  // An imported component's lengths are its own module's, which this plan's `units` says nothing of.
  const hints =
    ctx.unitMeant && ctx.sameFile(undefined)
      ? imperialHint(ctx.unitMeant, what, values, again, span)
      : furniture?.literal === false
        ? ["If you meant metres, write millimetres where this value is set."]
        : again(inMm)
          ? []
          : [`If you meant metres, write \`${what} ${meant}\`.`];
  ctx.diag({
    severity: "warning",
    code: "W_LENGTH_IN_METRES",
    message: `${subject} ${what} ${written} is read as ${asMm}: lengths are millimetres`,
    ...(hints.length ? { hints } : {}),
    ...(span ? { span } : {}),
  });
  return true;
}

/**
 * `W_AREA_AS_LENGTH` (AF10 step 2; ruling RM-D81): the length `e`, drawn as `value`, is a binding
 * times itself (`W*W`, `W*W*W`, or a name bound to one), which is an area or a volume when the
 * binding is a length. Reads no threshold: the product is the whole signal, whatever its size, but
 * one drawn as 0 is not reported (a zero size, thickness or width is its element's own error;
 * a wall point at 0 has no size to mislead). `what` names the clause without an id (`a room's size`); `subject` names the element in
 * the hint (`Room "r"`, as the sibling helpers do). `room`: the length is a room side, so the hint
 * also offers the square room of that area. Reports only.
 *
 * A length that is no such product is handed to {@link noteDimension}: a value PROVEN to have
 * another dimension (`W*D` of two lengths written with units, a ratio) is reported there.
 */
export function noteSquare(
  ctx: Pick<ResolveCtx, "diag" | "squaredName" | "dimOf">,
  subject: string,
  what: string,
  e: Expr,
  value: number,
  span: Span | undefined,
  room = false,
): void {
  if (value === 0) return;
  const name = ctx.squaredName?.(e);
  if (name === undefined) {
    noteDimension(ctx, subject, what, e, value, span);
    return;
  }
  // The name as written, cut before anything is built from it: a message never grows with a name.
  const n = cutName(name);
  const drawn = quotable(value) ? ` of ${fmt3(value)} mm` : "";
  const at = exprSpan(e) ?? span;
  const shown = e.t === "ref" ? cutName(e.name) : `${n}*${n}`;
  const square = room ? `, or, for a room of that area, \`size ${n} x ${n}\`` : "";
  ctx.diag({
    severity: "warning",
    code: "W_AREA_AS_LENGTH",
    message: `\`${shown}\` is \`${n}\` times itself, an area if \`${n}\` is a length, but ${what} reads it as a length${drawn}${cutNote(shown + n)}`,
    hints: [
      `${subject}: write the length itself (\`${n}\`)${square}. Lengths are millimetres and are never converted.`,
    ],
    ...(at ? { span: at } : {}),
  });
}

/** The most characters of a name a dimension message or hint quotes. */
const NAME_QUOTE_MAX = 40;
/** A name as these messages quote it: whole, or its first {@link NAME_QUOTE_MAX} characters and `…`. */
export const cutName = (name: string): string => echoName(name, NAME_QUOTE_MAX);
/** Says so when the text quoted holds a cut name: it is otherwise misread as naming it whole. */
const cutNote = (quoted: string): string => (quoted.includes("…") ? " (a name over 40 characters is cut at `…`)" : "");

/** `e` as a message quotes it: a name, a two-name operation, else `this value` (never long:
 *  each name is cut to {@link NAME_QUOTE_MAX} characters before it is quoted). */
function shownExpr(e: Expr): string {
  if (e.t === "ref") return `\`${cutName(e.name)}\``;
  if (e.t === "bin" && e.l.t === "ref" && e.r.t === "ref")
    return `\`${cutName(e.l.name)} ${e.op} ${cutName(e.r.name)}\``;
  return "This value";
}

/**
 * The dimension check (AF10 step 2): `e`, just evaluated to `value` for a slot that reads a
 * length (or, with `angle`, an angle in degrees), is PROVEN to have another dimension
 * (`ctx.dimOf`, `src/dimension.ts`). An area or a higher power read as a length is
 * `W_AREA_AS_LENGTH`; everything else (a ratio read as a length, a sum of a length
 * and an area, a length read as an angle) is `W_DIMENSION_MISMATCH`. A value nothing is proven
 * of, a bare number above all, is never reported, and nothing is ever converted. Reports only.
 * The hint is short on purpose: what to write instead is the catalogue's `fix`, which is not
 * on the compile path (`archlang explain <code>`).
 */
export function noteDimension(
  ctx: Pick<ResolveCtx, "diag" | "dimOf">,
  subject: string,
  what: string,
  e: Expr,
  value: number,
  span: Span | undefined,
  angle = false,
): void {
  if (value === 0) return;
  const d: Dim | undefined = ctx.dimOf?.(e);
  // Reported only when what the slot reads lies outside everything the value may be: a count may
  // be millimetres (`for i in 0..500 { column at (i, 0) }`), so it is no proof against a length.
  if (d === undefined || mayBe(d, angle ? 0 : 1)) return;
  const shown = shownExpr(e);
  const at = exprSpan(e) ?? span;
  const drawn = quotable(value) ? ` of ${fmt3(value)} ${angle ? "degrees" : "mm"}` : "";
  const report = {
    severity: "warning" as const,
    message: `${shown} is ${dimName(d)}, but ${what} reads it as ${angle ? "an angle" : "a length"}${drawn}${cutNote(shown)}`,
    hints: [
      angle
        ? `${subject}: write the angle as a plain number of degrees.`
        : `${subject}: write a length. Lengths are millimetres and are never converted.`,
    ],
    ...(at ? { span: at } : {}),
  };
  if (!angle && atLeastArea(d)) ctx.diag({ ...report, code: "W_AREA_AS_LENGTH" });
  else ctx.diag({ ...report, code: "W_DIMENSION_MISMATCH" });
}

/** The written room `size` reads as metres: both sides positive and under {@link METRE_ROOM_SIDE_MM}. */
export const roomSizeLooksMetric: LooksMetric = (sides) => sides.every((v) => v > 0 && v < METRE_ROOM_SIDE_MM);

/** The furniture sides read as metres ({@link METRE_FURNITURE_SIDE_MM}). Float noise is no fraction. */
const furnitureLooksMetric: LooksMetric = (sides) => {
  const small = sides.filter((v) => v < METRE_FURNITURE_SIDE_MM);
  return small.length > 1 || small.some((v) => Number(fmt3(v)) % 1 !== 0);
};

/**
 * A written furniture `size` `written`, drawn as `drawn`, said out loud: metres (`size 1.8x0.9`,
 * `W_LENGTH_IN_METRES`), else a side `grid` moved (`W_GRID_SNAPPED`). A side proven to be a length
 * (`6.4mm`, or a name bound to it) says its unit, so it is never read as metres.
 */
export function noteFurnitureSize(
  ctx: Pick<ResolveCtx, "diag" | "grid" | "unitMeant" | "sameFile" | "dimOf">,
  subject: string,
  exprs: readonly [Expr, Expr],
  written: readonly [number, number],
  drawn: readonly [number, number],
  span: Span | undefined,
): void {
  const bare = (_: number, i: number) => ctx.dimOf?.(exprs[i]!) !== DIM_LENGTH;
  if (
    furnitureLooksMetric(written.filter(bare)) &&
    noteMetres(ctx, subject, "size", written, span, furnitureLooksMetric, {
      metres: (v, i) => v < METRE_FURNITURE_SIDE_MM && bare(v, i),
      literal: exprs.every((e) => e.t === "num"),
    })
  )
    return;
  noteSnap(ctx, subject, "size", written, drawn, span);
}

/** The written wall thickness reads as metres: positive and under {@link METRE_WALL_THICKNESS_MM}. */
export const thicknessLooksMetric: LooksMetric = ([t]) => t! > 0 && t! < METRE_WALL_THICKNESS_MM;

/**
 * The written `width` of a door, window or opening, drawn as `drawn`, said out loud: metres
 * (`width 0.9`, `W_LENGTH_IN_METRES`), else a width `grid` moved (`W_GRID_SNAPPED`; `snap` is its
 * caller's, an `opening` has none). One number, so the limit is a wall thickness's: every width in metres is under
 * 10 but one of 10 m or more, and no gap a plan draws is (an arrow slit is 50 mm). So a 12 m opening written
 * `width 12` is missed: it is as likely a real 12 mm. A width that says its unit is never metres. A door's `leaf` and
 * `clear opening` (`clause`) are judged by the same rule, and never go to the grid.
 */
export function noteWidth(
  ctx: ResolveCtx,
  kind: "Door" | "Window" | "Opening",
  e: Expr,
  written: number,
  drawn: number,
  span: Span | undefined,
  clause: "width" | "leaf" | "clear opening" = "width",
): void {
  if (
    thicknessLooksMetric([written]) &&
    ctx.dimOf?.(e) !== DIM_LENGTH &&
    noteMetres(ctx, `${kind} "${cutName(ctx.id)}"`, clause, [written], wordSpanOf(e) ?? span, thicknessLooksMetric, {
      metres: () => true,
      literal: e.t === "num",
    })
  )
    return;
  if (kind !== "Opening" && clause === "width") noteSnapLength(ctx, kind, e, written, drawn, span);
}

/**
 * A window's `reveal` distance or `frame` depth under this (mm) may be metres: none is drawn so thin, and written in
 * metres each is a part of a wall's thickness, so well under 2. From 2 on it is a real reveal (`reveal outside 5`).
 */
const METRE_REVEAL_MM = 2;
const revealLooksMetric: LooksMetric = ([v]) => v! > 0 && v! < METRE_REVEAL_MM;

/**
 * The written `reveal <face> <mm>` and `frame <mm>` of a window, each said out loud where it reads as metres
 * (`W_LENGTH_IN_METRES`), as {@link noteWidth} does for a width: a length that says its unit is never metres, and a
 * name or a sum gets no clause to paste. `thickness` is the wall's, where it is known (one that itself reads as
 * metres is not): a length that as metres is deeper than the wall was not meant as metres, and is quiet. Where the
 * two together would not fit as metres, `unwritten` mm of a frame left to its default among them, the hint gives no
 * clause either, nor where the clause names a room too long to print (`cut`).
 */
export function noteRevealMetres(
  ctx: ResolveCtx,
  clauses: readonly { what: string; cut?: boolean; e: Expr; written: number }[],
  unwritten: number,
  thickness: number | undefined,
  span: Span | undefined,
): void {
  const known = thickness !== undefined && !ctx.unitMeant && !thicknessLooksMetric([thickness]);
  const room = known ? thickness : Infinity;
  const metric = clauses.map(
    (c) => revealLooksMetric([c.written]) && c.written * 1000 <= room && ctx.dimOf?.(c.e) !== DIM_LENGTH,
  );
  const meant = clauses.reduce((sum, c, i) => sum + (metric[i] ? c.written * 1000 : c.written), unwritten);
  for (const [i, { what, cut, e, written }] of clauses.entries())
    if (metric[i])
      noteMetres(
        ctx,
        `Window "${cutName(ctx.id)}"`,
        what,
        [written],
        wordSpanOf(e) ?? span,
        revealLooksMetric,
        // Half a micrometre of float noise (`0.1` and `0.38` of a 480 wall) is no excess.
        { metres: () => true, literal: e.t === "num" && !cut && meant <= room + 0.0005 },
      );
}

/** The most corners a hint writes out in millimetres: a longer ring is told what to do to each. */
const RING_HINT_POINTS = 12;

/**
 * A `polygon` room written in metres (`polygon (0,0) (4,0) (4,3) (0,3)`, `W_LENGTH_IN_METRES`): EVERY
 * coordinate is under {@link METRE_ROOM_SIDE_MM}, the limit of a rectangle's two sides, and none says
 * its unit. A small shaft drawn where it stands has coordinates past the limit, so it is quiet; so
 * a ring in metres that stands 100 m or more from the origin (`(120,3)`) is missed. Returns whether it reported.
 */
export function noteRingMetres(
  ctx: ResolveCtx,
  points: readonly ExprPoint[],
  written: readonly Point[],
  curved: boolean,
  span: Span | undefined,
): boolean {
  let [x0, x1, y0, y1] = [Infinity, -Infinity, Infinity, -Infinity];
  const small = (v: number) => Math.abs(v) < METRE_ROOM_SIDE_MM;
  for (const [i, { x, y }] of written.entries()) {
    const p = points[i]!;
    if (!small(x) || !small(y) || ctx.dimOf?.(p.x) === DIM_LENGTH || ctx.dimOf?.(p.y) === DIM_LENGTH) return false;
    [x0, x1, y0, y1] = [Math.min(x0, x), Math.max(x1, x), Math.min(y0, y), Math.max(y1, y)];
  }
  const sides = [x1 - x0, y1 - y0];
  if (!sides.every((v) => v > 0)) return false;
  const number = (e: Expr): boolean => e.t === "num" || (e.t === "unary" && e.op === "-" && e.e.t === "num");
  const unit = ctx.sameFile(undefined) ? ctx.unitMeant?.unit : undefined;
  const scale = unit === "ft" ? 304.8 : unit === "in" ? 25.4 : 1000;
  const at = (v: number) => (unit ? `${fmt3(v)}${v ? unit : ""}` : fmt3(v * 1000));
  const meant = unit === "ft" ? "feet" : unit ? "inches" : "metres";
  const plain = points.length <= RING_HINT_POINTS && !curved && points.every((p) => number(p.x) && number(p.y));
  const hint = plain
    ? `If you meant ${meant}, write \`polygon ${written.map((p) => `(${at(p.x)},${at(p.y)})`).join(" ")}\`.`
    : `If you meant ${meant}, write ${unit ? `\`${unit}\` after each number` : "millimetres where each value is set"}.`;
  ctx.diag({
    severity: "warning",
    code: "W_LENGTH_IN_METRES",
    message: `Room "${cutName(ctx.id)}" polygon, ${sides.map(fmt3).join(" x ")} across, is read as ${sides.map((v) => `${fmt3(v)} mm`).join(" x ")}: lengths are millimetres`,
    // No hint gives a ring that would be reported again.
    ...(written.some((p) => !small(p.x * scale) || !small(p.y * scale)) ? { hints: [hint] } : {}),
    ...(span ? { span } : {}),
  });
  return true;
}

/**
 * A written wall thickness `written` that the element draws as `drawn`, said out loud (RM1.4):
 * metres (`thickness 0.2`, `W_LENGTH_IN_METRES`), else a thickness `grid` moved (`W_GRID_SNAPPED`).
 * `clause` is the word written before the value (`thickness`; `exterior` or `partition` on
 * `walls from rooms`).
 */
export function noteThickness(
  ctx: Pick<ResolveCtx, "diag" | "grid" | "unitMeant" | "sameFile">,
  subject: string,
  written: number,
  drawn: number,
  span: Span | undefined,
  clause?: "exterior" | "partition",
): void {
  const what = clause ?? "thickness";
  if (thicknessLooksMetric([written]) && noteMetres(ctx, subject, what, [written], span, thicknessLooksMetric)) return;
  noteSnap(ctx, subject, what, [written], [drawn], span, clause ? { snapClause: clause } : undefined);
}

/** Keep the entire width or radius expression, including a bare literal, beside the parse. */
export function parseSnapLength(ctx: ParseCtx): Expr {
  const start = ctx.peek().start;
  const e = ctx.parseExpr();
  recordWordSpan(e, ctx.spanFrom(start));
  return e;
}

/** A width ({@link noteWidth}) or radius that snapped to zero keeps its written value. A refused length has its own error. */
export function noteSnapLength(
  ctx: ResolveCtx,
  kind: "Door" | "Window" | "Room",
  e: Expr,
  written: number,
  drawn: number,
  span: Span | undefined,
): void {
  if (drawn > 0 && written !== drawn) {
    const what = kind === "Room" ? "radius" : "width";
    noteSnap(ctx, `${kind} "${cutName(ctx.id)}"`, what, [written], [drawn], wordSpanOf(e) ?? span, {
      snapClause: what,
    });
  }
}

/** Leave room in the diagnostic list for later errors, even on very long rings. */
const VERTEX_REPORTS = 3;

/** One visible change in the written ring, in the room's own coordinate frame. */
export interface VertexSnap extends Point {
  index: number;
}

/** All the room's snaps share one list on the private span owner, including the ones
 *  beyond the display limit. Only impact reads it. */
export interface SnapOwner extends DiagnosticOwner {
  vertices?: readonly VertexSnap[];
}

/** Keep the coordinates as evaluated, before formatting or snapping. */
export function notePointSnap(
  ctx: ResolveCtx,
  kind: "Door" | "Window" | "Room",
  clause: "at" | number,
  p: Point,
  at: Point,
  span: Span | undefined,
  vertices?: VertexSnap[],
): void {
  if (p.x === at.x && p.y === at.y) return;
  const what = clause === "at" ? "at" : "vertex";
  const hidden = vertices && vertices.length >= VERTEX_REPORTS;
  const subject = hidden ? undefined : `${kind} "${cutName(ctx.id)}"`;
  const owner: SnapOwner | undefined = hidden ? undefined : { snapClause: clause, vertices };
  if (!noteSnap(ctx, subject, what, [p.x, p.y], [at.x, at.y], span, owner)) return;
  if (vertices && typeof clause === "number") {
    // The first few entries are already paid for by ctx.diag. Charge each hidden entry
    // before allocating it, even on an arbitrarily long collinear chain.
    if (hidden) chargeSteps(1);
    vertices.push({ index: clause, x: p.x, y: p.y });
  }
}

/** One total per overflowing room, with its own key distinct from any single vertex. */
export function noteSnapSummary(ctx: ResolveCtx, vertices: readonly VertexSnap[], span: Span | undefined): void {
  const moved = vertices.length;
  if (moved <= VERTEX_REPORTS) return;
  const owner: SnapOwner = { snapClause: "vertices", vertices };
  const id = cutName(ctx.id);
  ctx.diag({
    severity: "warning",
    code: "W_GRID_SNAPPED",
    message: `Room "${id}" had ${moved} vertices snapped by \`grid ${fmt3(ctx.grid)}\`. Only the first ${VERTEX_REPORTS} are listed.${cutNote(id)}`,
    ...(span ? { span: ownedSpan(span, owner) } : {}),
  });
}

/**
 * `W_GRID_SNAPPED`: `grid` moved the written values `written` to `drawn`. Reports only when a
 * value prints differently once snapped (a value already on the grid is never reported), and
 * names both. An omitted subject only counts the change for the polygon summary.
 */
export function noteSnap(
  ctx: Pick<ResolveCtx, "diag" | "grid">,
  subject: string | undefined,
  what: string,
  written: readonly number[],
  drawn: readonly number[],
  span: Span | undefined,
  owner?: SnapOwner,
): boolean {
  if (!(ctx.grid > 0) || written.every((v, i) => v === drawn[i])) return false;
  if (!written.every(quotable) || !drawn.every(quotable)) return false;
  const b = drawn.map(fmt3);
  // Reported when the value prints differently once snapped, and then quoted as written: a
  // value `fmt3` would round (`2749.9999`) is printed in full, never as the `2750` it is not.
  if (written.every((v, i) => fmt3(v) === b[i])) return false;
  if (subject === undefined) return true;
  const point = owner?.snapClause === "at" || typeof owner?.snapClause === "number";
  // Quoted without float noise only where the shorter form snaps where the value does (RM9.4).
  const a = written.map((v) => fmtWritten(v, ctx.grid));
  const show = (xs: string[]): string => (point ? `(${xs.join(", ")})` : xs.join(" x "));
  const g = fmt3(ctx.grid);
  ctx.diag({
    severity: "warning",
    code: "W_GRID_SNAPPED",
    message: `${subject} ${what} ${show(a)} was snapped to ${show(b)} by \`grid ${g}\`${owner ? cutNote(subject) : ""}`,
    hints: [
      `The drawing, \`describe()\` and \`lint()\` all use ${show(b)}. Write a multiple of ${g} mm, or set a finer \`grid\`, to keep the value as written.`,
    ],
    ...(span ? { span: owner ? ownedSpan(span, owner) : span } : {}),
  });
  return true;
}
