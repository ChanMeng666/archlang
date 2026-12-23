/**
 * `stair [id=] at (x,y) size WxH dir up|down [width <mm>]` — a straight flight of
 * stairs drawn as the conventional plan symbol. Or the block form (issue #362),
 * `stair [id=] dir up|down width <mm> { flight … landing … flight … }`: one stair of
 * authored rectangles, in climbing order on every storey. Either takes `rail <sides>` after its
 * `width`: a fact for the 3D preview, which this symbol does not draw.
 *
 * A stair is vertical circulation, so it is more than a drawing: the same `id` on two
 * `level` blocks declares one shaft, which is what lets `describe()` report a `vertical`
 * connection and lets an upper storey be reachable without its own front door. All of
 * that shared meaning lives in `src/vertical.ts`; this module owns only the grammar, the
 * resolve rules and the dispatch to the symbol in `vertical-glyphs.ts`.
 *
 * **What a block's flights mean.** Each is entered and left across the edges it shares with its
 * neighbours, so its direction is arithmetic on what the author wrote (ADR 0004), and neither
 * its long side nor an `entry` word decides it. Nothing here lays a stair out: a piece that does
 * not meet the next is refused (`E_STAIR_PIECES`), never moved. A stair may end on a winder landing
 * (card ST.4); no flight is left there to say which way it turns, so the author does (`turn left`,
 * `turn right`), and the side it is left across is the last winder's back edge.
 *
 * Step meter (`MAX_EVAL_STEPS`, `src/expr.ts`): a block's pairwise overlap test is charged one
 * step per pair of pieces before it runs.
 *
 * Readers reach a stair's pieces only through `piecesOf`, `flightsOf` and `isBlockStair`.
 * `vertical.ts` `boardedFlight` and `arrivalOn` say where a stop is boarded and stepped off, and
 * `describe` gives `steps_off` when those are two rooms; `sameBlock` is the shaft rule's test. Only
 * the id joins two stops, never geometry.
 */

import type { Point, RailEdge, RailSide, StairNode, StairPiece, StairTurnWord, VerticalDir } from "../ast.js";
import { RAIL_EDGES, RAIL_SIDES, VERTICAL_DIRS } from "../ast.js";
import { oppositeSide, type Side, SIDES_CW } from "../algebra/d4.js";
import type { Diagnostic, Span } from "../diagnostics.js";
import { chargeSteps } from "../expr.js";
import { VERTEX_EPS } from "../geometry/polygon.js";
import { type BBox, overlap1d } from "../geometry/rect.js";
import { evaluateIn } from "../evaluator.js";
import type { ElementDef, ParseCtx, RenderCtx, ResolveCtx, TransformCtx } from "../registry.js";
import type { SceneNode } from "../scene.js";
import type { RStair, RStairFlight, RStairPiece } from "../ir.js";
import { rectCorners } from "../geometry.js";
import { fmt3, fmtMessage } from "../num-format.js";
import { flightAxis, flightsOf, isBlockStair, MAX_WINDERS, piecesOf, tailEdge } from "../vertical.js";
import { breakLineEnds, runTooLong, runTreads, stairGlyph } from "./vertical-glyphs.js";
import { failExpected, failNear } from "../clause-order.js";
import { railSides } from "./outdoor.js";
import { TOKEN_TEXT } from "../grammar/tokens.js";

/** The words of the `turn` clause, for its one reader and the language spec's generator. */
export const STAIR_TURN_WORDS: readonly StairTurnWord[] = ["left", "right"];

/** The pieces a block `stair`'s `{ … }` holds, each read by its word. */
const STAIR_PIECES = ["flight", "landing"] as const;

/** Parse the mandatory `dir up|down` clause shared by `stair` and `escalator`. */
export function parseVerticalDir(ctx: ParseCtx, keyword: string): VerticalDir {
  ctx.eatKeyword("dir");
  const t = ctx.eatIdent();
  if (!(VERTICAL_DIRS as readonly string[]).includes(t.value))
    failNear(
      ctx,
      `Expected ${VERTICAL_DIRS.map((d) => `\`dir ${d}\``).join(" or ")} after \`${keyword}\` but found "${t.value}"`,
      VERTICAL_DIRS,
      t,
    );
  return t.value as VerticalDir;
}

/**
 * The optional `rail <sides>` after a stair's `width`, on either form. The word, and each side after
 * it, is the clause only on the statement's own line, and `rail` never before `=` or `(`, so a
 * binding or a component of that name on the next line stays what it was. A repeated side is read
 * once, so the list never outgrows {@link RAIL_EDGES} and needs no charge on the step meter.
 */
function parseRail(ctx: ParseCtx, node: StairNode): void {
  const sameLine = (): boolean => ctx.peek().line === ctx.peek(-1).line;
  const after = ctx.peek(1).type;
  if (!sameLine() || !ctx.isKeyword("rail") || after === "equals" || after === "lparen") return;
  const kw = ctx.next();
  const words: RailEdge[] = [];
  while (sameLine() && ctx.isType("ident") && (RAIL_EDGES as readonly string[]).includes(ctx.peek().value)) {
    const word = ctx.next().value as RailEdge;
    if (!words.includes(word)) words.push(word);
    if (sameLine() && ctx.isType("comma")) ctx.next();
  }
  if (words.length === 0) {
    const msg = `A \`rail\` clause needs at least one side (${RAIL_EDGES.join("|")})`;
    // With nothing left on the line, `rail` itself is at fault, and no token stands where a side could:
    // `expected` would offer the sides at the next line's first word, where they are not read.
    if (!sameLine()) ctx.failAt(msg, { start: kw.start, end: kw.end });
    failExpected(ctx, msg, RAIL_EDGES);
  }
  node.rail = words;
  node.railSpan = { start: kw.start, end: ctx.peek(-1).end };
}

/** The block form, read from its `dir` on: `flight` and `landing` mean something only in here. */
function parseBlock(ctx: ParseCtx, id: string, line: number): StairNode {
  const dir = parseVerticalDir(ctx, "stair");
  const pieces: StairPiece[] = [];
  const node: StairNode = { kind: "stair", id, dir, pieces, line };
  if (ctx.isKeyword("width")) {
    ctx.next();
    node.width = ctx.parseExpr();
  }
  parseRail(ctx, node);
  if (!ctx.isType("lcurly")) {
    failExpected(
      ctx,
      `Expected "{" to open the stair's flights and landings; a straight stair takes \`at\` and \`size\` before \`dir\``,
      [TOKEN_TEXT.lcurly],
    );
  }
  ctx.next();
  while (!ctx.isType("rcurly") && !ctx.isType("eof")) {
    const t = ctx.peek();
    if (!ctx.isKeyword("flight") && !ctx.isKeyword("landing")) {
      failExpected(
        ctx,
        `Expected "flight" or "landing" in the \`stair\` block but found ${t.type === "eof" ? "end of input" : `"${t.value}"`}`,
        [...STAIR_PIECES, TOKEN_TEXT.rcurly],
        { t, near: STAIR_PIECES },
      );
    }
    ctx.next();
    ctx.eatKeyword("at");
    const at = ctx.parsePoint();
    ctx.eatKeyword("size");
    const size = ctx.parseDimensions();
    const piece: StairPiece = { kind: t.value as StairPiece["kind"], at, size, span: ctx.spanFrom(t.start) };
    if (ctx.isKeyword("winders")) {
      const w = ctx.peek();
      if (piece.kind !== "landing") ctx.fail("`winders` divides a landing into tapered steps: a flight has none", w);
      ctx.next();
      piece.winders = ctx.parseExpr();
      piece.span = ctx.spanFrom(t.start);
    }
    // Read on any landing, so that one it does not belong on is refused by name, but only on the
    // landing's own line and only before `left` or `right`: `turn` stays a name everywhere else.
    // (An error's list of words that fit gains it only there, and after `winders`.)
    const sameLine = piece.kind === "landing" && ctx.peek().line === ctx.peek(-1).line;
    if (sameLine && (piece.winders ? ctx.isKeyword("turn") : ctx.peek().value === "turn")) {
      const word = ctx.peek(1);
      if (word.line === ctx.peek().line && (STAIR_TURN_WORDS as readonly unknown[]).includes(word.value)) {
        ctx.next();
        piece.turn = ctx.next().value as StairTurnWord;
        piece.span = ctx.spanFrom(t.start);
      }
    }
    pieces.push(piece);
  }
  ctx.eat("rcurly");
  return node;
}

/** Where piece `b` touches piece `a`: `a`'s side and the stretch of that side they share. */
interface Contact {
  side: Side;
  lo: number;
  hi: number;
}

/** The side of `a` that `b` stands against, or null when they share no length of edge. A corner
 *  is not a contact. Two rectangles that do not overlap touch along one side at most. */
function contact(a: BBox, b: BBox): Contact | null {
  const side: Side | null =
    Math.abs(a.x + a.w - b.x) <= VERTEX_EPS
      ? "right"
      : Math.abs(b.x + b.w - a.x) <= VERTEX_EPS
        ? "left"
        : Math.abs(a.y + a.h - b.y) <= VERTEX_EPS
          ? "bottom"
          : Math.abs(b.y + b.h - a.y) <= VERTEX_EPS
            ? "top"
            : null;
  if (side === null) return null;
  const upright = side === "left" || side === "right";
  const lo = upright ? Math.max(a.y, b.y) : Math.max(a.x, b.x);
  const hi = upright ? Math.min(a.y + a.h, b.y + b.h) : Math.min(a.x + a.w, b.x + b.w);
  return hi - lo > VERTEX_EPS ? { side, lo, hi } : null;
}

/** Do `a` and `b` share area? A touch is not an overlap. */
const overlapsArea = (a: BBox, b: BBox): boolean =>
  overlap1d(a.x, a.x + a.w, b.x, b.x + b.w) > VERTEX_EPS && overlap1d(a.y, a.y + a.h, b.y, b.y + b.h) > VERTEX_EPS;

/** A flight's extent across its travel, and the centre of that extent. */
function across(r: BBox, tail: Side): { extent: number; centre: number } {
  return tail === "top" || tail === "bottom"
    ? { extent: r.w, centre: r.x + r.w / 2 }
    : { extent: r.h, centre: r.y + r.h / 2 };
}

/** The bounding box of the pieces: what `at` and `size` hold on a block stair. */
function unionOf(rects: readonly BBox[]): { at: Point; size: { w: number; h: number } } {
  let x0 = Number.POSITIVE_INFINITY;
  let y0 = Number.POSITIVE_INFINITY;
  let x1 = Number.NEGATIVE_INFINITY;
  let y1 = Number.NEGATIVE_INFINITY;
  for (const r of rects) {
    x0 = Math.min(x0, r.x);
    y0 = Math.min(y0, r.y);
    x1 = Math.max(x1, r.x + r.w);
    y1 = Math.max(y1, r.y + r.h);
  }
  return rects.length > 0
    ? { at: { x: x0, y: y0 }, size: { w: x1 - x0, h: y1 - y0 } }
    : { at: { x: 0, y: 0 }, size: { w: 0, h: 0 } };
}

/**
 * Why these pieces are not one stair, or null. In climbing order, `rects` matching `pieces`, the
 * cheapest refusal first. Every pair is compared, charged before the loop: a flight may not stand
 * on a piece it does not touch either.
 */
function refusal(
  id: string,
  pieces: readonly StairPiece[],
  rects: readonly BBox[],
  hasWidth: boolean,
): { why: string; span?: Span } | null {
  if (!hasWidth) return { why: `Stair "${id}" needs \`width\`, the width of its flights` };
  if (pieces.length === 0) return { why: `Stair "${id}" has no flights` };
  for (let i = 0; i < pieces.length; i++) {
    if (pieces[i]!.kind !== (i % 2 === 0 ? "flight" : "landing")) {
      return {
        why: `Stair "${id}" must alternate flights and landings: piece ${i + 1} is a ${pieces[i]!.kind}`,
        span: pieces[i]!.span,
      };
    }
  }
  const last = pieces[pieces.length - 1]!;
  for (const [i, p] of pieces.entries()) {
    if (p.turn === undefined) continue;
    const n = (i + 1) / 2;
    if (p.winders === undefined)
      return {
        why: `Stair "${id}": landing ${n} has no \`winders\`, so it takes no \`turn\`; write \`winders <n> turn ${p.turn}\` on the winder landing a stair ends on`,
        span: p.span,
      };
    if (p !== last)
      return {
        why: `Stair "${id}": landing ${n} takes no \`turn\`: the flight after it says which way it turns. Write \`winders <n>\` alone`,
        span: p.span,
      };
  }
  if (last.kind !== "flight" && last.winders === undefined)
    return { why: `Stair "${id}" must end on a flight, not a landing`, span: last.span };
  if (last.kind !== "flight" && last.turn === undefined)
    return {
      why: `Stair "${id}" ends on a winder landing, so it must say which way it turns, as a person climbing: write \`winders <n> turn left\` or \`winders <n> turn right\``,
      span: last.span,
    };
  if (last.kind === "flight" && pieces.length < 3)
    return { why: `Stair "${id}" needs at least two flights; a single flight is the straight form` };
  chargeSteps((pieces.length * (pieces.length - 1)) / 2);
  for (let i = 0; i < rects.length; i++) {
    for (let j = i + 1; j < rects.length; j++) {
      if (overlapsArea(rects[i]!, rects[j]!)) {
        return { why: `Stair "${id}": pieces ${i + 1} and ${j + 1} overlap`, span: pieces[j]!.span };
      }
    }
  }
  return null;
}

/**
 * The block's flights: each one's tail on this storey (`dir up` boards the first flight's foot,
 * `dir down` the last flight's head), from the edges it shares with its neighbours. Refused, as
 * a message and a span, when a neighbour does not touch, or a flight would have to turn.
 */
function climbFlights(
  id: string,
  dir: VerticalDir,
  pieces: readonly StairPiece[],
  rects: readonly BBox[],
): RStairFlight[] | { why: string; span: Span } {
  const out: RStairFlight[] = [];
  for (let i = 0; i < pieces.length; i += 2) {
    const r = rects[i]!;
    const prev = i > 0 ? contact(r, rects[i - 1]!) : undefined;
    const next = i + 1 < pieces.length ? contact(r, rects[i + 1]!) : undefined;
    const broken = prev === null ? i - 1 : next === null ? i + 1 : -1;
    if (broken >= 0) {
      return {
        why: `Stair "${id}": pieces ${Math.min(i, broken) + 1} and ${Math.max(i, broken) + 1} are consecutive, so they must share a length of edge`,
        span: pieces[Math.max(i, broken)]!.span,
      };
    }
    const foot = prev?.side ?? oppositeSide(next!.side);
    const head = next?.side ?? oppositeSide(prev!.side);
    if (head !== oppositeSide(foot)) {
      return {
        why: `Stair "${id}": flight ${i / 2 + 1} is entered on its ${foot} edge and left on its ${head} edge, but a flight runs straight: use a landing to turn`,
        span: pieces[i]!.span,
      };
    }
    out.push({ at: { x: r.x, y: r.y }, size: { w: r.w, h: r.h }, tail: dir === "up" ? foot : head });
  }
  return out;
}

/** Does the stretch `c` hold the flight band centred on `centre`? A flight lands whole. */
function bandHeld(c: Contact, centre: number, width: number): boolean {
  return c.lo - VERTEX_EPS <= centre - width / 2 && centre + width / 2 <= c.hi + VERTEX_EPS;
}

/** The side a person climbing across `from`, then turning `turn`, steps out of a square landing by.
 *  Going up the page is entering by the bottom, and a right turn there leaves by the right: the
 *  sides run clockwise, so a right turn is one side back from the one entered by, a left turn one on. */
function sideAfterTurn(from: Side, turn: StairTurnWord): Side {
  return SIDES_CW[(SIDES_CW.indexOf(from) + (turn === "right" ? 3 : 1)) % 4]!;
}

/**
 * Why landing `n` (1-based among the landings) cannot be divided into `count` winders, or null. A
 * winder landing is a quarter turn, `width` × `width`, entered across one side and left across an
 * adjacent one (`after` is absent on the last one, whose `turn` is a quarter by its words), so its treads fan from the corner those two sides share ({@link winderCorner}).
 */
function winderRefusal(
  id: string,
  n: number,
  count: number,
  landing: BBox,
  before: BBox,
  after: BBox | undefined,
  width: number,
): string | null {
  if (!Number.isInteger(count))
    return `Stair "${id}": landing ${n} takes \`winders\` 2 to ${MAX_WINDERS}, a whole number of tapered steps, and its \`winders\` is not a whole number`;
  if (count < 2 || count > MAX_WINDERS)
    return `Stair "${id}": landing ${n} takes \`winders\` 2 to ${MAX_WINDERS}, a whole number of tapered steps (found ${fmt3(count)})`;
  if (Math.abs(landing.w - width) > VERTEX_EPS || Math.abs(landing.h - width) > VERTEX_EPS)
    return `Stair "${id}": landing ${n} with \`winders\` must be the flight \`width\` square (${fmt3(width)} × ${fmt3(width)} mm), not ${fmt3(landing.w)} × ${fmt3(landing.h)} mm`;
  if (after === undefined) return null;
  const a = contact(landing, before)!.side;
  const b = contact(landing, after)!.side;
  if (a === b || a === oppositeSide(b))
    return `Stair "${id}": landing ${n} with \`winders\` must turn a quarter, entered and left across two adjacent sides; a half-turn or a straight landing takes no winders here`;
  return null;
}

/** Resolve the block form: the checks of `E_STAIR_PIECES`, then the record every reader takes. */
function resolveBlock(n: StairNode, ctx: ResolveCtx): RStair {
  const id = ctx.id;
  const pieces = n.pieces!;
  // Each piece is a footprint the walking grid, lint and the drawing read, as a whole element
  // is, so it counts as one past the one the statement was charged at expansion.
  if (pieces.length > 1 && ctx.elementBudget && !ctx.elementBudget(pieces.length - 1)) {
    ctx.diag({
      severity: "error",
      message: `Stair "${id}" has ${pieces.length} pieces: more than the plan's element budget`,
      code: "E_ELEMENT_LIMIT",
      span: n.span,
    });
    return { kind: "stair", id, at: { x: 0, y: 0 }, size: { w: 0, h: 0 }, dir: n.dir, width: 0, span: n.span };
  }
  const width = n.width === undefined ? 0 : ctx.snap(evaluateIn(ctx, n.width));
  const rects: BBox[] = pieces.map((p): BBox => {
    const at = ctx.snapPt(ctx.evalPt(p.at));
    return { x: at.x, y: at.y, w: ctx.snap(evaluateIn(ctx, p.size.w)), h: ctx.snap(evaluateIn(ctx, p.size.h)) };
  });
  const box = unionOf(rects);
  const stop = (d: Diagnostic): RStair => {
    ctx.diag(d);
    return { kind: "stair", id, ...box, dir: n.dir, width: 0, span: n.span };
  };
  const sized = rects.findIndex((r) => !(r.w > 0 && r.h > 0));
  if (sized >= 0) {
    return stop({
      severity: "error",
      message: `Stair "${id}": piece ${sized + 1} must have a positive size`,
      code: "E_VERT_SIZE",
      span: pieces[sized]!.span,
    });
  }
  const bad = refusal(id, pieces, rects, n.width !== undefined);
  if (bad) return stop({ severity: "error", message: bad.why, code: "E_STAIR_PIECES", span: bad.span ?? n.span });
  const flights = climbFlights(id, n.dir, pieces, rects);
  if ("why" in flights)
    return stop({ severity: "error", message: flights.why, code: "E_STAIR_PIECES", span: flights.span });
  for (let i = 0; i < flights.length; i++) {
    const f = flights[i]!;
    const r = rects[i * 2]!;
    const { extent, centre } = across(r, f.tail);
    if (width <= 0 || width > extent) {
      return stop({
        severity: "error",
        message: `Stair "${id}" flight \`width\` must be between 0 and flight ${i + 1}'s extent across its run (${fmt3(extent)} mm)`,
        code: "E_STAIR_WIDTH",
        span: pieces[i * 2]!.span,
      });
    }
    for (const j of [i * 2 - 1, i * 2 + 1]) {
      if (j < 0 || j >= rects.length) continue;
      if (!bandHeld(contact(r, rects[j]!)!, centre, width)) {
        return stop({
          severity: "error",
          message: `Stair "${id}": flight ${i + 1}, ${fmt3(width)} mm wide and centred in its footprint, does not meet piece ${j + 1} along its whole width`,
          code: "E_STAIR_PIECES",
          span: pieces[j]!.span,
        });
      }
    }
    const axial = f.tail === "top" || f.tail === "bottom" ? r.h : r.w;
    const long = runTooLong(`Stair "${id}" flight ${i + 1}`, { w: axial, h: 0 }, pieces[i * 2]!.span);
    if (long) return stop(long);
  }
  const landings: RStairPiece[] = [];
  for (let j = 1; j < rects.length; j += 2) {
    const r = rects[j]!;
    const landing: RStairPiece = { at: { x: r.x, y: r.y }, size: { w: r.w, h: r.h } };
    const w = pieces[j]!.winders;
    if (w !== undefined) {
      const count = evaluateIn(ctx, w);
      const why = winderRefusal(id, (j + 1) / 2, count, r, rects[j - 1]!, rects[j + 1], width);
      if (why) return stop({ severity: "error", message: why, code: "E_STAIR_PIECES", span: pieces[j]!.span });
      landing.winders = count;
      const { turn } = pieces[j]!;
      if (turn !== undefined) landing.exit = sideAfterTurn(contact(r, rects[j - 1]!)!.side, turn);
    }
    landings.push(landing);
  }
  const boarded = n.dir === "up" ? flights[0]!.tail : (landings.at(-1)?.exit ?? flights.at(-1)!.tail);
  return {
    kind: "stair",
    id,
    ...box,
    dir: n.dir,
    width,
    ...(n.rail ? { rail: railSides(n.rail) } : {}),
    flights,
    landings,
    _tail: boarded,
    span: n.span,
  };
}

export const stair: ElementDef = {
  kind: "stair",
  keyword: "stair",
  // `set` applies no bare word to this kind: its resolver reads nothing from `ctx.defaults`.
  setWords: {},
  doc: "A straight flight of stairs: treads, a break line and an UP/DN direction arrow. Or one turning stair, written `stair dir up width 1000 { flight … landing … flight … }`: each `flight` and `landing` takes its own `at` and `size`, in climbing order on every storey, and each touches the next. A quarter-turn landing `width` × `width` may take `winders <n>` (2–8): tapered steps fanning from its inner corner instead of a level landing. A stair may end on one, written `winders <n> turn left|right`, as a person climbing turns: the last winder's back edge is then where it meets the floor above.",
  params: [
    {
      name: "at",
      type: "point",
      optional: true,
      doc: "Top-left corner (x, y) of a straight stair's footprint, in mm. A turning stair has none: its pieces do.",
    },
    {
      name: "size",
      type: "WxH",
      optional: true,
      doc: "A straight stair's footprint, width × height in mm; the flight runs along the LONG axis. A turning stair has none: its pieces do.",
    },
    { name: "dir", type: "up|down", doc: "Which way this stair goes from THIS storey — draws UP or DN." },
    {
      name: "width",
      type: "number",
      optional: true,
      default: "on a straight stair, the footprint's cross-axis extent",
      doc: "Flight width across the run, in mm; may not exceed the footprint. A turning stair must state it.",
    },
    {
      name: "rail",
      type: RAIL_EDGES.join("|"),
      optional: true,
      default: "not stated: the 3D preview puts a balustrade on every open side",
      doc: "The sides of the page that may carry a balustrade in the 3D preview; a straight stair's two long sides, any side of a turning stair. The plan's symbol does not change. Every side written must be one of those; then a `none` among the words wins, then an `all`.",
    },
  ],

  parse(ctx: ParseCtx): StairNode {
    const kw = ctx.eatKeyword("stair");
    const id = ctx.parseIdOpt();
    if (ctx.isKeyword("dir")) return parseBlock(ctx, id, kw.line);
    ctx.eatKeyword("at");
    const at = ctx.parsePoint();
    ctx.eatKeyword("size");
    const size = ctx.parseDimensions();
    const dir = parseVerticalDir(ctx, "stair");
    const node: StairNode = { kind: "stair", id, at, size, dir, line: kw.line };
    if (ctx.isKeyword("width")) {
      ctx.next();
      node.width = ctx.parseExpr();
    }
    parseRail(ctx, node);
    return node;
  },

  idPrefix: () => "stair",

  resolve(node, ctx: ResolveCtx): RStair {
    const n = node as StairNode;
    if (n.pieces !== undefined) return resolveBlock(n, ctx);
    const id = ctx.id;
    const at = ctx.snapPt(ctx.evalPt(n.at!));
    const size = { w: ctx.snap(evaluateIn(ctx, n.size!.w)), h: ctx.snap(evaluateIn(ctx, n.size!.h)) };
    if (size.w <= 0 || size.h <= 0) {
      ctx.diag({
        severity: "error",
        message: `Stair "${id}" must have a positive size`,
        code: "E_VERT_SIZE",
        span: n.span,
      });
    }
    // The flight runs along the long axis, so its width is measured across the short one.
    const cross = flightAxis(size) === "y" ? size.w : size.h;
    let width = cross;
    if (n.width !== undefined) {
      width = ctx.snap(evaluateIn(ctx, n.width));
      if (width <= 0 || width > cross) {
        ctx.diag({
          severity: "error",
          message: `Stair "${id}" flight \`width\` must be between 0 and the footprint's cross extent (${fmtMessage(cross)} mm)`,
          code: "E_STAIR_WIDTH",
          span: n.span,
        });
        width = cross;
      }
    }
    // Only a long side can carry a balustrade: the flight is entered and left across the other two.
    const sides: readonly RailSide[] = flightAxis(size) === "y" ? ["left", "right"] : ["top", "bottom"];
    const end = n.rail?.find((w) => w !== "all" && w !== "none" && !sides.includes(w));
    if (end !== undefined) {
      ctx.diag({
        severity: "error",
        message: `Stair "${id}" is entered or left across its ${end} side, so \`rail\` can name only ${sides.map((w) => `\`${w}\``).join(" and ")}`,
        code: "E_STAIR_RAIL",
        span: n.railSpan ?? n.span,
      });
    }
    const long = runTooLong(`Stair "${id}"`, size, n.span);
    if (long) ctx.diag(long);
    // A written `width` is flagged so a hint can quote the clause to edit (RM1.3b); absent otherwise.
    return {
      kind: "stair",
      id,
      at,
      size,
      dir: n.dir,
      width,
      ...(n.rail ? { rail: railSides(n.rail).filter((s) => sides.includes(s)) } : {}),
      ...(n.width !== undefined ? { _widthAuthored: true } : {}),
      span: n.span,
    };
  },

  /** Every piece's corners, and where the break line ends, which is past its flight's edges. */
  bounds(resolved): Point[] {
    const s = resolved as RStair;
    return [...piecesOf(s).flatMap((r) => rectCorners(r.x, r.y, r.w, r.h)), ...breakLineEnds(s)];
  },

  /** A block's lengths: every coordinate is a corner in `bounds()`, and a length is not. */
  measures(resolved): number[] {
    const s = resolved as RStair;
    return isBlockStair(s) ? [s.width, ...piecesOf(s).flatMap((r) => [r.w, r.h])] : [];
  },

  render(resolved, ctx: RenderCtx): SceneNode[] {
    return stairGlyph(resolved as RStair, ctx.theme, ctx.sizes, ctx.text);
  },
  /** At most one tread line per division plus eight (`stairGlyph`: the footprint, the two
   *  break lines, the two band edges and the four-stroke arrow), for the drawing budget. A block
   *  stair is that per flight, an outline per landing and up to three more strokes of its
   *  walking line per landing, which is more than `blockStairGlyph` draws, its one break line,
   *  arrowhead and word being counted on every flight, and on a landing with `winders <n>` one
   *  more per winder, which covers its `n - 1` tread lines (`winderTreads`). */
  drawCost(resolved): number {
    const s = resolved as RStair;
    if (!isBlockStair(s)) return runTreads(s) + 8;
    return (
      flightsOf(s).reduce((n, f) => n + runTreads(f) + 8, 0) + s.landings.reduce((n, l) => n + 4 + (l.winders ?? 0), 0)
    );
  },
  /**
   * The frame's action on a stair (`frame.ts`'s `transformElement` calls this). The tail is
   * read in the LOCAL frame and acted on (`_tail`), so the arrow and the nav grid's entry
   * edge follow the turn; a reflection also mirrors the break line (`_mirror`, XORed so a
   * nested reflection composes back to the identity, as a fixture's does).
   */
  transform(resolved, t: TransformCtx): RStair {
    const el = resolved as RStair;
    const { id } = t;
    const r = t.rect(el.at, el.size);
    const out: RStair = { ...el, id, at: r.at, size: r.size, _tail: t.side(tailEdge(el)) };
    // A side is a handed word: the frame turns it as it does a void's `rail`, back in canonical order.
    if (el.rail) {
      const on = new Set(el.rail.map((s) => t.side(s)));
      out.rail = RAIL_SIDES.filter((s) => on.has(s));
    }
    if (el.flights !== undefined) {
      out.flights = el.flights.map((f) => ({ ...t.rect(f.at, f.size), tail: t.side(f.tail) }));
      out.landings = el.landings!.map((l) =>
        l.winders === undefined
          ? t.rect(l.at, l.size)
          : { ...t.rect(l.at, l.size), winders: l.winders, ...(l.exit ? { exit: t.side(l.exit) } : {}) },
      );
    }
    if (t.reflected !== (el._mirror === true)) out._mirror = true;
    else delete out._mirror;
    return out;
  },
};
