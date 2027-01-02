/**
 * What both an opening and a roof read of a wall: whether `wall <id>` may start at the cursor, the
 * `status` clause, and the arc a wall could not draw. In a file of its own, which imports neither
 * `src/attach.ts` nor `src/elements/wall.ts`: the playground loads what only a roof runs late, and a module
 * it shares with the compiler may not lead back to one that loads late (`src/roof-dormer-tools.ts`).
 */
import type { Point } from "./ast.js";
import { failNear } from "./clause-order.js";
import { enumList, WALL_STATUSES, type WallStatus } from "./grammar/tokens.js";
import { describeToken } from "./lexer.js";
import type { ParseCtx } from "./registry.js";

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
 * A `wall` statement's shape follows the word `wall` at the cursor (see `wallClause`, `src/attach.ts`). A
 * category written with `id=<name>` twice or more after it is that shape too, where its `thickness`
 * has neither `=` nor `(` after it: the clause could only have gone on into an assignment to `id`,
 * then a statement `thickness` cannot begin, so the wall's own `E_DUP_CLAUSE` is the one to report.
 */
export function wallShapeAt(ctx: ParseCtx): boolean {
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
 * `status existing|demolish|new` when the next word is `status`, else undefined: shared by `wall`,
 * `walls from rooms`, `roof` and `roof_window`, whose statuses are one vocabulary ({@link WALL_STATUSES}).
 */
export function parseWallStatus(ctx: ParseCtx): WallStatus | undefined {
  if (!ctx.isKeyword("status")) return undefined;
  ctx.next();
  const t = ctx.peek();
  if (t.type !== "ident" || !(WALL_STATUSES as readonly string[]).includes(t.value)) {
    failNear(
      ctx,
      `Expected ${enumList(WALL_STATUSES)} after \`status\` but found ${describeToken(t)}`,
      WALL_STATUSES,
      t,
    );
  }
  return ctx.next().value as WallStatus;
}
