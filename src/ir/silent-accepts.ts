/**
 * Warnings for what the resolver used to accept without a word (product-roadmap RM1.4): a
 * length that reads as metres (`W_LENGTH_IN_METRES`) and a written size or door position that
 * `grid` moved (`W_GRID_SNAPPED`); and a length that is a binding times itself (`W_AREA_AS_LENGTH`,
 * AF10 step 2, first slice). All are warnings only: the plan compiles and draws exactly as before, and a plan that
 * triggers none gets no new byte anywhere.
 *
 * Each helper compares numbers the element has already computed and, only when it reports,
 * pushes one diagnostic through `ctx.diag`, which charges the step meter before the push
 * (`DIAGNOSTIC_STEPS`, `src/ir.ts`). A value that is not finite, or lies outside
 * {@link MODEL_RANGE_MM}, is never quoted: other checks own it, and a message never prints
 * `NaN`, `Infinity` or an exponent.
 */

import type { Span } from "../diagnostics.js";
import { atLeastArea, type Dim, DIM_AREA, dimName, isMixed, mayBe } from "../dimension.js";
import { type Expr, exprSpan } from "../expr.js";
import type { ResolveCtx } from "../registry.js";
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
 * The hint of `W_LENGTH_IN_METRES` in a plan whose `units ft` or `units in` was refused (RM9.33): the
 * clause as written, that suffix on each number. A thickness of 1 or more after `units ft` is read as
 * inches: no wall is a foot thick for each of them. None where the clause is not bare numbers
 * (`0.25in` has its unit, a name may), or where the literal would still be under the threshold.
 */
function imperialHint(m: { unit: "ft" | "in"; src: string }, what: string, values: readonly number[], span?: Span) {
  const text = span ? m.src.slice(span.start, span.end) : "";
  if (!/^[\d.]+(\s*x\s*[\d.]+)?$/.test(text)) return [];
  const size = what === "size";
  const feet = m.unit === "ft" && (size || values[0]! < 1);
  const mm = values.map((v) => v * (feet ? 304.8 : 25.4));
  if (size ? roomSizeLooksMetric(mm[0]!, mm[1]!) : thicknessLooksMetric(mm[0]!)) return [];
  const meant = text.replace(/[\d.]+/g, feet ? "$&ft" : "$&in");
  return [`If you meant ${feet ? "feet" : "inches"}, write \`${what} ${meant}\`.`];
}

/**
 * `W_LENGTH_IN_METRES`: `values`, as written, read as millimetres although they look like metres.
 * `what` is the clause (`size`, `thickness`), `subject` the element; the hint quotes the clause
 * written in millimetres, or, in a plan that wrote `units ft` or `units in`, in that unit
 * ({@link imperialHint}). Returns whether it reported.
 */
export function noteMetres(
  ctx: Pick<ResolveCtx, "diag" | "unitMeant" | "sameFile">,
  subject: string,
  what: string,
  values: readonly number[],
  span: Span | undefined,
): boolean {
  if (!values.every((v) => quotable(v) && quotable(v * 1000) && v > 0)) return false;
  const written = values.map(fmt3).join(" x ");
  const asMm = values.map((v) => `${fmt3(v)} mm`).join(" x ");
  const meant = values.map((v) => fmt3(v * 1000)).join("x");
  // An imported component's lengths are its own module's, which this plan's `units` says nothing of.
  const hints =
    ctx.unitMeant && ctx.sameFile(undefined)
      ? imperialHint(ctx.unitMeant, what, values, span)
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
  ctx: Pick<ResolveCtx, "diag" | "squaredName" | "squaredTimes" | "dimOf">,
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
  const times = ctx.squaredTimes?.(e) ?? 2;
  // The name as written, cut before anything is built from it: a message never grows with a name.
  const long = cutNote(name, e.t === "ref" ? e.name : "");
  const n = cutName(name);
  const drawn = quotable(value) ? ` of ${fmt3(value)} mm` : "";
  const at = exprSpan(e) ?? span;
  if (times > 2) {
    // `times` is at most MAX_SELF_FACTORS (`src/expr.ts`), so the product written out is short.
    const product = Array.from({ length: times }, () => n).join("*");
    const written = shownExpr(e);
    const shown =
      written === "this value"
        ? `\`${product}\` is \`${n}\` multiplied ${times} times`
        : `${written} is \`${product}\``;
    ctx.diag({
      severity: "warning",
      code: "W_AREA_AS_LENGTH",
      message: `${shown}, ${times === 3 ? "a volume" : "no length"} if \`${n}\` is a length, but ${what} reads it as a length${drawn}${long}`,
      hints: [`${subject}: write the length itself (\`${n}\`). Lengths are millimetres and are never converted.`],
      ...(at ? { span: at } : {}),
    });
    return;
  }
  const shown = e.t === "ref" ? cutName(e.name) : `${n}*${n}`;
  const square = room ? `, or, for a room of that area, \`size ${n} x ${n}\`` : "";
  ctx.diag({
    severity: "warning",
    code: "W_AREA_AS_LENGTH",
    message: `\`${shown}\` is \`${n}\` times itself, an area if \`${n}\` is a length, but ${what} reads it as a length${drawn}${long}`,
    hints: [
      `${subject}: write the length itself (\`${n}\`)${square}. Lengths are millimetres and are never converted.`,
    ],
    ...(at ? { span: at } : {}),
  });
}

/** The most characters of a name a dimension message or hint quotes. */
const NAME_QUOTE_MAX = 40;
/** A name as these messages quote it: whole, or its first {@link NAME_QUOTE_MAX} characters and `…`. */
const cutName = (name: string): string => (name.length <= NAME_QUOTE_MAX ? name : `${name.slice(0, NAME_QUOTE_MAX)}…`);
/** Says so, once, when a quoted name was cut: the message is otherwise misread as naming it whole. */
const cutNote = (...names: string[]): string =>
  names.some((n) => n.length > NAME_QUOTE_MAX) ? ` (a name over ${NAME_QUOTE_MAX} characters is cut at \`…\`)` : "";

/** `e` as a message quotes it: a name, a two-name operation, else `this value` (never long:
 *  each name is cut to {@link NAME_QUOTE_MAX} characters before it is quoted). */
function shownExpr(e: Expr): string {
  if (e.t === "ref") return `\`${cutName(e.name)}\``;
  if (e.t === "bin" && e.l.t === "ref" && e.r.t === "ref")
    return `\`${cutName(e.l.name)} ${e.op} ${cutName(e.r.name)}\``;
  return "this value";
}
/** The {@link cutNote} of what {@link shownExpr} quoted. */
const shownNote = (e: Expr): string =>
  e.t === "ref"
    ? cutNote(e.name)
    : e.t === "bin" && e.l.t === "ref" && e.r.t === "ref"
      ? cutNote(e.l.name, e.r.name)
      : "";

/**
 * The dimension check (AF10 step 2): `e`, just evaluated to `value` for a slot that reads a
 * length (or, with `angle`, an angle in degrees), is PROVEN to have another dimension
 * (`ctx.dimOf`, `src/dimension.ts`). An area or a higher power read as a length is
 * `W_AREA_AS_LENGTH`; everything else (a ratio read as a length, a sum of a length
 * and an area, a length read as an angle) is `W_DIMENSION_MISMATCH`. A value nothing is proven
 * of, a bare number above all, is never reported, and nothing is ever converted. Reports only.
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
  if (d === undefined) return;
  // Reported only when what the slot reads lies outside everything the value may be: a count may
  // be millimetres (`for i in 0..500 { column at (i, 0) }`), so it is no proof against a length.
  if (mayBe(d, angle ? 0 : 1)) return;
  const quoted = shownExpr(e);
  const shown = `${quoted.charAt(0).toUpperCase()}${quoted.slice(1)}`;
  const at = exprSpan(e) ?? span;
  const as = angle ? "an angle" : "a length";
  const drawn = quotable(value) ? ` of ${fmt3(value)} ${angle ? "degrees" : "mm"}` : "";
  const never = "Lengths are millimetres and are never converted.";
  const area = !angle && atLeastArea(d);
  const hint = angle
    ? `${subject}: write the angle as a plain number of degrees.`
    : isMixed(d)
      ? `${subject}: add or subtract only values of one dimension. ${never}`
      : d === DIM_AREA
        ? `${subject}: write a length: divide the area by a length, or take \`sqrt(…)\` of it for the side of a square of that area. ${never}`
        : !isMixed(d) && !area
          ? `${subject}: write a length: multiply the number by the length it scales. ${never}`
          : `${subject}: write a length. ${never}`;
  const report = {
    severity: "warning" as const,
    message: `${shown} is ${dimName(d)}, but ${what} reads it as ${as}${drawn}${shownNote(e)}`,
    hints: [hint],
    ...(at ? { span: at } : {}),
  };
  if (area) ctx.diag({ ...report, code: "W_AREA_AS_LENGTH" });
  else ctx.diag({ ...report, code: "W_DIMENSION_MISMATCH" });
}

/** The written room `size` reads as metres: both sides positive and under {@link METRE_ROOM_SIDE_MM}. */
export const roomSizeLooksMetric = (w: number, h: number): boolean =>
  w > 0 && h > 0 && w < METRE_ROOM_SIDE_MM && h < METRE_ROOM_SIDE_MM;

/** The written wall thickness reads as metres: positive and under {@link METRE_WALL_THICKNESS_MM}. */
export const thicknessLooksMetric = (t: number): boolean => t > 0 && t < METRE_WALL_THICKNESS_MM;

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
  clause = "thickness",
): void {
  if (thicknessLooksMetric(written) && noteMetres(ctx, subject, clause, [written], span)) return;
  noteSnap(ctx, subject, clause, [written], [drawn], span);
}

/**
 * `W_GRID_SNAPPED`: `grid` moved the written values `written` to `drawn`. Reports only when a
 * value prints differently once snapped (a value already on the grid is never reported), and
 * names both. `point` prints the pair as a coordinate `(x, y)`, otherwise as `w x h`.
 */
export function noteSnap(
  ctx: Pick<ResolveCtx, "diag" | "grid">,
  subject: string,
  what: string,
  written: readonly number[],
  drawn: readonly number[],
  span: Span | undefined,
  point = false,
): void {
  // The common case, a value already on the grid, returns here having allocated nothing.
  if (!(ctx.grid > 0) || written.every((v, i) => v === drawn[i])) return;
  if (!written.every(quotable) || !drawn.every(quotable)) return;
  const b = drawn.map(fmt3);
  // Reported when the value prints differently once snapped, and then quoted as written: a
  // value `fmt3` would round (`2749.9999`) is printed in full, never as the `2750` it is not.
  if (written.every((v, i) => fmt3(v) === b[i])) return;
  // Quoted without float noise only where the shorter form snaps where the value does (RM9.4).
  const a = written.map((v) => fmtWritten(v, (x) => Math.round(x / ctx.grid) * ctx.grid));
  const show = (xs: string[]): string => (point ? `(${xs.join(", ")})` : xs.join(" x "));
  const g = fmt3(ctx.grid);
  ctx.diag({
    severity: "warning",
    code: "W_GRID_SNAPPED",
    message: `${subject} ${what} ${show(a)} was snapped to ${show(b)} by \`grid ${g}\``,
    hints: [
      `The drawing, \`describe()\` and \`lint()\` all use ${show(b)}. Write a multiple of ${g} mm, or set a finer \`grid\`, to keep the value as written.`,
    ],
    ...(span ? { span } : {}),
  });
}
