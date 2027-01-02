/**
 * `furniture <kind> back (x,y) (x,y)… depth <mm> [side left|right]`: a piece drawn from the line its back runs on
 * (design: `docs/plans/product-roadmap/design/worktop-back-line.md`).
 *
 * The outline starts with the points of the line, in the order written. Each edge opposite the line is a front, in the
 * same order. A line with a bend is an outline (`poly`) to everything that reads one; one straight segment is the
 * rectangle with the same floor, size and turn.
 *
 * Nothing worked out here is stored on the element but that outline: {@link frontsOfBack} reads the piece as it stands,
 * so a piece that a `place` turned or mirrored keeps its fronts.
 *
 * Step meter (`MAX_EVAL_STEPS`): the written points are charged before they are read. Every later loop runs over at most
 * {@link MAX_SEGMENTS} segments, and a run draws at most {@link MAX_JOINTS} joints.
 */

import type { ExprPoint, FurnitureBack, FurnitureClear, FurnitureNode, Point } from "../ast.js";
import { failNear, isClause, startsStatement, type TailClause } from "../clause-order.js";
import { DIM_LENGTH } from "../dimension.js";
import { evaluateIn } from "../evaluator.js";
import { chargeSteps } from "../expr.js";
import type { Axis } from "../furniture-facing.js";
import { rotateForBackEdge } from "../fixture-orientation.js";
import type { BBox } from "../geometry/rect.js";
import { polygonBounds, polygonSelfIntersects, RING_READS_PER_STEP, VERTEX_EPS } from "../geometry/polygon.js";
import type { RBackLine, ResolvedPlan, RFurniture } from "../ir.js";
import { METRE_FURNITURE_SIDE_MM, noteMetres, noteSnap, noteSquare } from "../ir/silent-accepts.js";
import { maxOf, minOf, pushAll } from "../many.js";
import { fmt3, fmtMessage } from "../num-format.js";
import type { ParseCtx, ResolveCtx, TransformCtx } from "../registry.js";
import type { RenderSizes, SceneNode } from "../scene.js";
import type { Theme } from "../theme.js";
import { FAMILY_OF, FIXTURE_CATEGORIES, fixtureGlyph } from "./fixtures-glyphs.js";
import { CABINET_PITCH_MM } from "./glyphs-kitchen.js";

/** The most segments a back line has. */
export const MAX_SEGMENTS = 5;
/** The most cabinet joints one run draws, as on a rectangle. */
const MAX_JOINTS = 64;
const ORDINAL = ["first", "second", "third", "fourth", "fifth"] as const;

/** The catalogued kinds drawn from a back line today. */
export const BACK_KINDS: readonly string[] = ["worktop", "counter"];
/** Whether a kind is drawn along a line, with its lines and joints. */
export const drawnAlong = (kind: string): boolean => BACK_KINDS.includes(kind);

/** One front: the edge opposite a segment, and the way it faces. */
export interface BackFront {
  from: Point;
  to: Point;
  /** A unit vector along x or y. */
  facing: Axis;
}

const sum = (p: Point, v: Point, by: number): Point => ({ x: p.x + v.x * by, y: p.y + v.y * by });

/** The unit vector from a segment of the line across the piece to its front. */
function facingOf(a: Point, b: Point, side: "left" | "right"): Axis {
  const s = side === "left" ? 1 : -1;
  // `|| 0`: a zero is never written as a negative one.
  return { x: -Math.sign(b.y - a.y) * s || 0, y: Math.sign(b.x - a.x) * s || 0 } as Axis;
}

const facings = ({ points, side }: Pick<RBackLine, "points" | "side">): Axis[] =>
  points.slice(1).map((p, i) => facingOf(points[i]!, p, side));

/** The line moved `by` across the piece: a corner for each point, where the moved segments meet. */
function shifted(points: readonly Point[], across: readonly Point[], by: number): Point[] {
  return points.map((p, i) => {
    const first = sum(p, across[Math.max(0, i - 1)]!, by);
    return i === 0 || i === points.length - 1 ? first : sum(first, across[i]!, by);
  });
}

/** The fronts of a piece drawn from its back line, in the order of the line. */
export function frontsOfBack(back: RBackLine): BackFront[] {
  const across = facings(back);
  const front = shifted(back.points, across, back.depth);
  return across.map((facing, i) => ({ from: front[i]!, to: front[i + 1]!, facing }));
}

/** The line of a piece as its outline has it now, so that a copy moved for a check has its own. */
const standing = (f: Pick<RFurniture, "poly" | "_back">): RBackLine => ({
  ...f._back!,
  ...(f.poly ? { points: f.poly.slice(0, f.poly.length / 2) } : {}),
});

/** The fronts of a piece with an outline drawn from its back line, where the piece stands. */
export const standingFronts = (f: Pick<RFurniture, "poly" | "_back">): BackFront[] => frontsOfBack(standing(f));
/** {@link armsOfBack} of the same. */
export const standingArms = (f: Pick<RFurniture, "poly" | "_back">): BBox[] => armsOfBack(standing(f));

const FACES = new WeakMap<RFurniture, RFurniture[]>();

/** A rectangle behind each front of a back line with a bend: as wide as the front, with its back on the line. */
export function bentFaces(f: RFurniture): readonly RFurniture[] {
  let faces = FACES.get(f);
  if (!faces) {
    faces = standingFronts(f).map(({ from, to, facing }) => rectangle(f, from, to, facing, -f._back!.depth));
    FACES.set(f, faces);
  }
  return faces;
}

/** The same for the back: a rectangle on each segment of the line, as long as the segment. */
export function bentBacks(f: RFurniture): readonly RFurniture[] {
  const line = standing(f);
  return facings(line).map((u, i) => rectangle(f, line.points[i]!, line.points[i + 1]!, u, line.depth));
}

/** `f` as the rectangle between the edge `a`…`b` and the same edge `across` mm the way `u` faces. */
function rectangle(f: RFurniture, a: Point, b: Point, u: Axis, across: number): RFurniture {
  const box = polygonBounds([a, b, sum(a, u, across), sum(b, u, across)]);
  const { poly: _poly, _back, _mirror, ...rest } = f;
  return { ...rest, at: { x: box.x, y: box.y }, size: { w: box.w, h: box.h }, rotate: turnOf(u) };
}

/** Which front a finding is of, for a hint: nothing where the piece has one. */
export function frontPhrase(f: RFurniture, i: number): string | undefined {
  const fronts = f.poly && f._back ? standingFronts(f) : [];
  const u = fronts[i]?.facing;
  if (!u) return undefined;
  return `its ${ORDINAL[i]} front (the one that faces ${u.x !== 0 ? (u.x > 0 ? "right" : "left") : u.y > 0 ? "down the page" : "up the page"})`;
}

/** The same floor written from its other side: `back`, `depth` and `side` with the fronts and the back exchanged. */
export function turnedLine(f: RFurniture): string {
  const line = f.poly ? standing(f) : f._back!;
  const fronts = frontsOfBack(line);
  const points = [fronts[0]!.from, ...fronts.map((x) => x.to)];
  return `back ${points.map(at).join(" ")} depth ${fmt3(line.depth)} side ${line.side === "left" ? "right" : "left"}`;
}

/** The floor each segment covers, its corner squares with it: a rectangle each, in the order of the line. */
function armsOfBack(back: RBackLine): BBox[] {
  const { points } = back;
  return frontsOfBack(back).map(({ from, to }, i) => polygonBounds([points[i]!, points[i + 1]!, from, to]));
}

/** What is set into a worktop: a kitchen sink and a cooking surface, by any of their names. */
const SET_IN: ReadonlySet<string> = new Set(["kitchen_sink", "stove"]);

/** The part of a piece {@link setInto} reads. */
export type SetIn = Pick<RFurniture, "category" | "at" | "size" | "rotate" | "poly" | "_back">;

/**
 * Where `piece` is set into the worktop `top`, drawn from its back line: its box carried forward to the edge of the
 * worktop, which is where a person stands. `undefined` when it is not set in: another kind of piece, one that reaches
 * past the segment it stands on (the corner squares are part of both their segments), or one that faces another way.
 */
export function setInto(top: SetIn, piece: SetIn): BBox | undefined {
  if (!top._back || !drawnAlong(top.category) || piece.poly || piece._back) return undefined;
  if (!SET_IN.has(FAMILY_OF.get(piece.category) ?? "")) return undefined;
  const { x, y } = piece.at;
  const { w, h } = piece.size;
  // Most stand elsewhere: the box round the worktop says so before its segments are worked out.
  const { at: from, size: box } = top;
  if (x + w <= from.x || y + h <= from.y || x >= from.x + box.w || y >= from.y + box.h) return undefined;
  const turn = (((piece.rotate ?? 0) % 360) + 360) % 360;
  const line = top.poly && standing(top);
  const arms = line ? armsOfBack(line) : [{ ...top.at, ...top.size }];
  const turns = line ? facings(line).map(turnOf) : [(((top.rotate ?? 0) % 360) + 360) % 360];
  const i = arms.findIndex(
    (a, k) =>
      turns[k] === turn &&
      x >= a.x - VERTEX_EPS &&
      y >= a.y - VERTEX_EPS &&
      x + w <= a.x + a.w + VERTEX_EPS &&
      y + h <= a.y + a.h + VERTEX_EPS,
  );
  const a = arms[i];
  if (!a) return undefined;
  if (turn === 0) return { x, y, w, h: a.y + a.h - y };
  if (turn === 90) return { x: a.x, y, w: x + w - a.x, h };
  return turn === 180 ? { x, y: a.y, w, h: y + h - a.y } : { x, y, w: a.x + a.w - x, h };
}

/**
 * `elements` with each worktop a later-drawn one of these would cover moved to just before the first piece set into it,
 * so that it is drawn under them whichever line comes first. The same array when none has to move.
 */
export function worktopsFirst(elements: ResolvedPlan["elements"]): ResolvedPlan["elements"] {
  const set = elements.flatMap((el, i) =>
    el.kind === "furniture" && SET_IN.has(FAMILY_OF.get(el.category) ?? "") ? [[el, i] as const] : [],
  );
  if (set.length === 0) return elements;
  const under = new Map<number, ResolvedPlan["elements"]>();
  const moved = new Set<ResolvedPlan["elements"][number]>();
  elements.forEach((top, j) => {
    if (top.kind !== "furniture" || !top._back) return;
    chargeSteps(Math.ceil(set.length / RING_READS_PER_STEP));
    const first = set.find(([piece, i]) => i < j && setInto(top, piece));
    if (!first) return;
    moved.add(top);
    const before = under.get(first[1]);
    if (before) before.push(top);
    else under.set(first[1], [top]);
  });
  if (moved.size === 0) return elements;
  return elements.flatMap((el, i) => (moved.has(el) ? [] : [...(under.get(i) ?? []), el]));
}

/** The quarter-turn of a piece that faces `u`. */
const turnOf = (u: Axis): 0 | 90 | 180 | 270 =>
  rotateForBackEdge(u.y > 0 ? "top" : u.y < 0 ? "bottom" : u.x > 0 ? "left" : "right");

/** The floor of a back line: an outline, or for one segment its rectangle and turn. */
function floorOf(back: RBackLine): Pick<RFurniture, "at" | "size" | "poly" | "rotate"> {
  const across = facings(back);
  const ring = [...back.points, ...shifted(back.points, across, back.depth).reverse()];
  const b = polygonBounds(ring);
  const box = { at: { x: b.x, y: b.y }, size: { w: b.w, h: b.h } };
  if (across.length > 1) return { ...box, poly: ring };
  const rotate = turnOf(across[0]!);
  return { ...box, ...(rotate ? { rotate } : {}) };
}

/** Read the form, the cursor on `back`. */
export function readBackLine(ctx: ParseCtx): FurnitureBack {
  const kw = ctx.next();
  const points: ExprPoint[] = [];
  do points.push(ctx.parsePoint());
  while (ctx.isType("lparen"));
  if (!ctx.isKeyword("depth"))
    failNear(ctx, "A back line needs its depth after the points: `back (x,y) (x,y) depth <mm>`", ["depth"]);
  ctx.next();
  const start = ctx.peek().start;
  const depth = ctx.parseExpr();
  const depthSpan = ctx.spanFrom(start);
  let side: FurnitureBack["side"];
  if (ctx.isKeyword("side") && !startsStatement(ctx, "side")) {
    ctx.next();
    const t = ctx.eatIdent();
    if (t.value !== "left" && t.value !== "right")
      return failNear(
        ctx,
        `Expected \`left\` or \`right\` after \`side\` but found "${t.value}"`,
        ["left", "right"],
        t,
      );
    side = t.value;
  }
  return { points, depth, depthSpan, ...(side ? { side } : {}), span: ctx.spanFrom(kw.start) };
}

const PLACES = "the points of `back` already place the piece";
const TURNS = "the points and `side` already say which way the piece faces";
/** The clauses a back line takes the place of, and why. */
const REFUSED: Readonly<Record<string, string>> = {
  at: PLACES,
  polygon: PLACES,
  against: PLACES,
  centered: PLACES,
  anchor: PLACES,
  size: "the points and `depth` already give the size",
  rotate: TURNS,
  facing: TURNS,
  mirror: TURNS,
  seating: "it is for an `island`, and a back line draws none",
  drain: "it is for a `shower`, and a back line draws none",
  sections: "it is what a tall cabinet holds, and a back line draws none",
};

/**
 * The clauses after a back line: `label`, `clear` and `in <room>` as on any piece. Each other one is read, refused at its
 * word and left out, so that the rest of the plan is still read.
 */
export function backClauses(ctx: ParseCtx, clauses: readonly TailClause[]): TailClause[] {
  const refuse = (word: string, start: number): void =>
    ctx.diag({
      severity: "error",
      code: "E_FURN_BACK",
      message: `\`${word}\` cannot be written with \`back\`: ${REFUSED[word]}`,
      span: ctx.spanFrom(start),
      hints: [`Delete the \`${word}\` clause.`],
    });
  const refused = (c: TailClause, read = c.read): TailClause => ({
    ...c,
    repeats: true,
    read() {
      const { start } = ctx.peek();
      read(false);
      refuse(c.word, start);
    },
  });
  /** A second placement, on the piece's own line: on the next one the word may be a statement's. */
  const placing = (word: string, read: () => void): TailClause =>
    refused({
      word,
      rank: 1,
      at: () => ctx.peek().line === ctx.peek(-1).line && ctx.isKeyword(word) && ctx.peek(1).type !== "equals",
      startsStatement: () => false,
      read,
    });
  return [
    ...clauses.map((c) => (REFUSED[c.word] ? refused(c) : c)),
    placing("at", () => {
      ctx.next();
      ctx.parsePoint();
    }),
    placing("polygon", () => {
      ctx.next();
      do ctx.parsePoint();
      while (ctx.isType("lparen"));
    }),
    placing("against", () => {
      ctx.next();
      if (ctx.isKeyword("wall")) ctx.next();
      ctx.eatIdent();
      for (let more = true; more; ) {
        more = isClause(ctx, "segment") || isClause(ctx, "offset") || isClause(ctx, "side");
        if (!more) break;
        const word = ctx.next().value;
        if (word === "side") ctx.eatIdent();
        else ctx.parseExpr();
      }
    }),
    placing("centered", () => void ctx.next()),
    placing("anchor", () => {
      ctx.next();
      ctx.eatIdent();
      if (isClause(ctx, "flush")) ctx.next();
      if (isClause(ctx, "inset")) {
        ctx.next();
        ctx.parseExpr();
      }
    }),
  ];
}

/** What is wrong with a back line, and what to do about it. */
interface Fault {
  message: string;
  hints?: string[];
}

/** The line without the points that turn no corner: one written twice, or in the middle of a straight run. A segment off
 *  the page's axes by a rounding error is put on them. */
function corners(points: readonly Point[]): Point[] {
  const out: Point[] = [];
  for (const q of points) {
    const [a, b] = [out.at(-2), out.at(-1)];
    const level = (u: number, v: number | undefined): number =>
      v !== undefined && Math.abs(u - v) < VERTEX_EPS ? v : u;
    const p = { x: level(q.x, b?.x), y: level(q.y, b?.y) };
    if (b && p.x === b.x && p.y === b.y) continue;
    if (a && b) {
      const [ux, uy, vx, vy] = [b.x - a.x, b.y - a.y, p.x - b.x, p.y - b.y];
      // Straight on, and not back: the same direction to the width of a rounding error.
      if (Math.abs(ux * vy - uy * vx) < VERTEX_EPS * Math.hypot(ux, uy) && ux * vx + uy * vy > 0) out.pop();
    }
    out.push(p);
  }
  return out;
}

const at = (p: Point): string => `(${fmt3(p.x)},${fmt3(p.y)})`;

/** The line with each segment made to run straight across or down, each point after it moved along with it. */
function squared(line: readonly Point[]): Point[] {
  const out = [line[0]!];
  for (let i = 1; i < line.length; i++) {
    const [dx, dy] = [line[i]!.x - line[i - 1]!.x, line[i]!.y - line[i - 1]!.y];
    const p = out[i - 1]!;
    out.push(Math.abs(dx) > Math.abs(dy) ? { x: p.x + dx, y: p.y } : { x: p.x, y: p.y + dy });
  }
  return out;
}

/** Why a line whose segments all run straight across or straight down the page draws no piece. */
function squareFault(line: readonly Point[], depth: number, side: "left" | "right"): Fault | undefined {
  const n = line.length - 1;
  if (n < 1) return { message: "A back line needs two points that stand apart." };
  if (n > MAX_SEGMENTS)
    return {
      message: `This back line has ${n} segments. It can have ${MAX_SEGMENTS} at most.`,
      hints: ["Draw it as two pieces that meet, or draw the piece with `polygon`."],
    };
  const across = facings({ points: [...line], side });
  for (let i = 1; i < n; i++)
    if (across[i]!.x === -across[i - 1]!.x && across[i]!.y === -across[i - 1]!.y)
      return {
        message: `The ${ORDINAL[i]} segment of this back line turns straight back along the one before it.`,
        hints: ["Leave out the point it turns at, or move it so that the line bends at a right angle."],
      };
  /** Does the line bend towards the piece at point `i`? */
  const inner = (i: number): boolean => {
    const [a, b] = [line[i - 1]!, line[i]!];
    const f = across[i]!;
    return f.x * (b.x - a.x) + f.y * (b.y - a.y) < 0;
  };
  for (let i = 0; i < n; i++) {
    const bends = [i, i + 1].filter((k) => k > 0 && k < n);
    const inward = bends.filter(inner).length;
    const need = Math.max(0, 2 * inward - bends.length) * depth;
    const long = Math.abs(line[i + 1]!.x - line[i]!.x) + Math.abs(line[i + 1]!.y - line[i]!.y);
    if (need > 0 && long - need <= VERTEX_EPS)
      return {
        message: `The ${ORDINAL[i]} segment is ${fmtMessage(long)} mm long. With a depth of ${fmtMessage(depth)} mm and a bend inward at ${inward === 2 ? "both ends" : "one end"}, it has to be longer than ${fmtMessage(need)} mm.`,
        hints: [`Make it longer, or write a \`depth\` under ${fmtMessage(long / inward)} mm.`],
      };
  }
  const fronts = shifted(line, across, depth);
  const ring = [...line, ...[...fronts].reverse()];
  let met: [number, number] | undefined;
  if (!polygonSelfIntersects(ring, (i, j) => (met = [i, j]))) return undefined;
  /** The segment an edge of the outline belongs to: the line, its far end, the fronts backwards, its near end. */
  const segment = (e: number): number => (e < n ? e : e === n ? n - 1 : e === 2 * n + 1 ? 0 : 2 * n - e);
  let [a, b] = met!.map(segment).sort((p, q) => p - q) as [number, number];
  let need = depth;
  // Two segments with their fronts to each other each reach one depth into the gap between them. Such a pair asks for
  // the most, so it is the one named, from whichever end the line is written.
  for (let i = 0; i < n; i++)
    for (let j = i + 2; j < n; j++) {
      const u = across[i]!;
      if (u.x !== -across[j]!.x || u.y !== -across[j]!.y) continue;
      const gap = (line[j]!.x - line[i]!.x) * u.x + (line[j]!.y - line[i]!.y) * u.y;
      if (gap <= 0 || gap - 2 * depth > VERTEX_EPS) continue;
      /** The stretch a segment's floor takes, along the two. */
      const reach = (k: number): [number, number] => {
        const ends = [line[k]!, line[k + 1]!, fronts[k]!, fronts[k + 1]!].map((p) => (u.x === 0 ? p.x : p.y));
        return [minOf(ends), maxOf(ends)];
      };
      const [p, q] = [reach(i), reach(j)];
      if (Math.min(p[1], q[1]) - Math.max(p[0], q[0]) < -VERTEX_EPS) continue;
      if (need === depth) [a, b, need] = [i, j, 2 * depth];
    }
  return {
    message: `The ${ORDINAL[a]} and the ${ORDINAL[b]} segment of this back line meet away from a shared corner, so the piece would lie over itself.`,
    hints: [`Leave more than ${fmtMessage(need)} mm between them, or draw two pieces.`],
  };
}

/** The first thing wrong with a line of corners, or nothing. `literal`: its points are written as numbers. */
function faultOf(line: readonly Point[], depth: number, side: "left" | "right", literal: boolean): Fault | undefined {
  const n = line.length - 1;
  if (n > MAX_SEGMENTS) return squareFault(line, depth, side);
  for (let i = 0; i < n; i++) {
    const [dx, dy] = [Math.abs(line[i + 1]!.x - line[i]!.x), Math.abs(line[i + 1]!.y - line[i]!.y)];
    const off = Math.min(dx, dy);
    if (off < VERTEX_EPS) continue;
    const lean = (Math.atan2(off, Math.max(dx, dy)) * 180) / Math.PI;
    const says = `The ${ORDINAL[i]} segment of this back line leans by ${lean < 1 ? "less than 1 degree" : `${Math.round(lean)} ${Math.round(lean) === 1 ? "degree" : "degrees"}`}. For now each segment runs straight across or straight down the page.`;
    const straight = squared(line);
    const works =
      straight.every((p) => Math.abs(p.x) + Math.abs(p.y) < 1e9) && !squareFault(corners(straight), depth, side);
    const write = !works
      ? undefined
      : !literal
        ? `Give its last point the same ${dx < dy ? "x" : "y"} as the point before it`
        : i === n - 1
          ? `Write its last point as ${at(straight[i + 1]!)}`
          : `Write the line as \`back ${straight.map(at).join(" ")}\``;
    return {
      message: `${says} ${write ? `${write}, or draw the piece with \`polygon\`.` : "Draw the piece with `polygon`."}`,
    };
  }
  return squareFault(line, depth, side);
}

/** Refuse a catalogued kind that has no drawing along a line yet. */
function refuseKind(n: FurnitureNode, ctx: ResolveCtx): boolean {
  if (!FIXTURE_CATEGORIES.includes(n.category) || drawnAlong(n.category)) return false;
  ctx.diag({
    severity: "error",
    code: "E_FURN_BACK",
    message: `Furniture "${ctx.id}" (\`${n.category}\`) cannot be drawn from its back line yet. \`back\` works for ${BACK_KINDS.map((k) => `\`${k}\``).join(" and ")}, and for a word that is not a catalogued kind.`,
    span: n.span,
    hints: [
      FAMILY_OF.get(n.category) === "sofa"
        ? "For an L-shaped sofa write `sofa_l at (x,y) size <w>x<h>`, and turn it with `rotate` or `mirror`."
        : FAMILY_OF.get(n.category) === "sofa_l"
          ? `\`${n.category}\` is an L already: place it with \`at (x,y) size <w>x<h>\`, and turn it with \`rotate\` or \`mirror\`.`
          : `Place the \`${n.category}\` with \`at (x,y) size <w>x<h>\`, or draw its outline with \`polygon\`.`,
    ],
  });
  return true;
}

/** Resolve a piece written with `back`. `clear` evaluates its `clear front`. */
export function resolveBackLine(
  n: FurnitureNode,
  ctx: ResolveCtx,
  clear: (c: FurnitureClear) => RFurniture["_clear"],
): RFurniture {
  const b = n.back!;
  const side = b.side ?? "left";
  refuseKind(n, ctx);
  chargeSteps(b.points.length * 4);
  const line = corners(b.points.map((p) => ctx.snapPt(ctx.evalPt(p))));
  const written = evaluateIn(ctx, b.depth);
  const depth = ctx.snap(written);
  const fault: Fault | undefined = !(written > 0)
    ? { message: "`depth` has to be more than 0 mm." }
    : depth <= 0
      ? {
          message: `\`depth\` ${fmtMessage(written)} is 0 on \`grid ${fmt3(ctx.grid)}\`.`,
          hints: ["Write a deeper piece, or set a finer `grid`."],
        }
      : faultOf(
          line,
          depth,
          side,
          b.points.every((p) => p.x.t === "num" && p.y.t === "num"),
        );
  if (fault)
    ctx.diag({
      severity: "error",
      code: "E_FURN_BACK",
      message: fault.message,
      span: written > 0 && depth > 0 ? b.span : b.depthSpan,
      ...(fault.hints ? { hints: fault.hints } : {}),
    });
  else {
    const name = `Furniture "${ctx.id}"`;
    // A depth that says its unit, or a name bound to one, is never metres, as a door's `width` is not (`noteWidth`).
    const metric = ([v]: readonly number[]): boolean => v! < METRE_FURNITURE_SIDE_MM;
    const inMetres =
      metric([written]) &&
      ctx.dimOf?.(b.depth) !== DIM_LENGTH &&
      noteMetres(ctx, name, "depth", [written], b.depthSpan, metric, {
        metres: () => true,
        literal: b.depth.t === "num",
      });
    if (!inMetres) noteSnap(ctx, name, "depth", [written], [depth], b.depthSpan);
    noteSquare(ctx, name, "a piece's `depth`", b.depth, written, b.depthSpan);
  }
  const back: RBackLine = { points: line, depth, side, span: b.span };
  const box = polygonBounds(line);
  refuseEnds(n, ctx);
  const { front, frontSpan, frontAllow, dupSpan } = n.clear ?? {};
  const zones = front || dupSpan ? clear({ front, frontSpan, frontAllow, dupSpan }) : undefined;
  return {
    kind: "furniture",
    id: ctx.id,
    category: n.category,
    ...(fault ? { at: { x: box.x, y: box.y }, size: { w: box.w, h: box.h } } : floorOf(back)),
    label: n.label !== undefined ? ctx.evalStr(n.label) : undefined,
    ...(n.room ? { room: n.room } : {}),
    ...(zones ? { _clear: zones } : {}),
    ...(fault ? {} : { _back: back }),
    span: n.span,
  };
}

/** Refuse a clear zone at an open end, and name the end: with the back at the top of the page, its left or its right. */
function refuseEnds(n: FurnitureNode, ctx: ResolveCtx): void {
  const c = n.clear;
  const swap = n.back!.side === "right";
  const ends = { left: swap ? "last" : "first", right: swap ? "first" : "last" };
  for (const zone of ["sides", "left", "right", "corners"] as const) {
    const span = zone === "corners" ? c?.corners?.span : c?.[zone] === undefined ? undefined : c[`${zone}Span`];
    if (!span) continue;
    const which =
      zone === "left" || zone === "right"
        ? `the open end at the ${ends[zone]} point`
        : zone === "sides"
          ? "the two open ends"
          : "the corners between a front and an open end";
    ctx.diag({
      severity: "error",
      code: "E_FURN_CLEAR",
      message: `Furniture "${ctx.id}" is drawn from its back line, where \`clear ${zone}\` is ${which}, and ${zone === "left" || zone === "right" ? "that end has" : "those have"} no clear zone yet`,
      span,
      hints: [`Delete \`clear ${zone}\`. \`clear front <mm>\` applies to every front.`],
    });
  }
}

/** The same piece in the plan of a `place`: its points move, and a reflection swaps the side they stand on. */
export function placeBackLine(out: RFurniture, t: TransformCtx): RFurniture {
  const own = out._back!;
  const back: RBackLine = {
    ...own,
    points: own.points.map((p) => t.point(p)),
    side: (own.side === "left") !== t.reflected ? "left" : "right",
  };
  delete out.rotate;
  delete out.poly;
  Object.assign(out, floorOf(back), { _back: back });
  // One segment draws a rectangle's symbol, whose joints are counted from one end: reflected, they still are.
  if (t.reflected && !out.poly) out._mirror = true;
  return out;
}

/** Where the joints of a segment stand, measured along it from its first corner at the front. Both ends count when both
 *  bend the same way, so that the same line written backwards, or reflected, draws the same joints. */
function joints(back: RBackLine, across: readonly Point[], i: number): number[] {
  const n = across.length;
  const [a, b] = [back.points[i]!, back.points[i + 1]!];
  const along = { x: Math.sign(b.x - a.x), y: Math.sign(b.y - a.y) };
  const long = Math.abs(b.x - a.x) + Math.abs(b.y - a.y);
  const dot = (p: Point, q: Point): number => p.x * q.x + p.y * q.y;
  // Inner where the neighbour faces along this segment, away from the corner.
  const start = i === 0 ? undefined : dot(across[i - 1]!, along) > 0;
  const end = i === n - 1 ? undefined : dot(across[i + 1]!, along) < 0;
  const lo = start ? back.depth : 0;
  const hi = end ? long - back.depth : long;
  const run = hi - lo;
  if (!(run / CABINET_PITCH_MM >= 2)) return [];
  const fromStart = start !== undefined && (start || !end);
  const fromEnd = end !== undefined && (end || !start);
  const both = fromStart && fromEnd;
  const reach = both ? run / 2 : run;
  const count = Math.min(Math.ceil(reach / CABINET_PITCH_MM) - 1, both ? MAX_JOINTS / 2 : MAX_JOINTS);
  const out: number[] = [];
  for (let k = 1; k <= count; k++) {
    if (fromStart) out.push(lo + k * CABINET_PITCH_MM);
    if (fromEnd) out.push(hi - k * CABINET_PITCH_MM);
  }
  // The middle of a run of an even number of cabinets, once.
  if (both && Number.isInteger(reach / CABINET_PITCH_MM) && count + 1 === reach / CABINET_PITCH_MM)
    out.push(lo + reach);
  return out;
}

/** An upper bound on what {@link drawBackLine} draws: the outline, two lines a segment and the joints. */
export function backLineCost(f: RFurniture): number {
  const back = f._back!;
  if (!drawnAlong(f.category)) return f.poly!.length + 2;
  const across = facings(back);
  return across.reduce((n, _, i) => n + 2 + joints(back, across, i).length, 1);
}

/** A line with a bend: the parts of the rectangle's symbol, laid along it. `null` for a word with no symbol, which
 *  draws its outline. */
export function drawBackLine(f: RFurniture, theme: Theme, sizes: RenderSizes): SceneNode[] | null {
  if (!drawnAlong(f.category)) return null;
  const back = f._back!;
  const across = facings(back);
  // The pens of the kind's own symbol: its body, then its lines. They do not depend on the size.
  const [body, pen] = fixtureGlyph(f.category, { x: 0, y: 0, w: 1, h: 1 }, theme, sizes)!;
  const seg = (a: Point, b: Point): SceneNode => ({ ...pen!, prim: { t: "line", a, b } });
  const nodes: SceneNode[] = [{ ...body!, prim: { t: "polygon", pts: f.poly! } }];
  const [near, far] = [back.depth * 0.045, back.depth * 0.94];
  for (const off of [near, far]) {
    const row = shifted(back.points, across, off);
    pushAll(
      nodes,
      across.map((_, i) => seg(row[i]!, row[i + 1]!)),
    );
  }
  across.forEach((face, i) => {
    const [a, b] = [back.points[i]!, back.points[i + 1]!];
    const along = { x: Math.sign(b.x - a.x), y: Math.sign(b.y - a.y) };
    for (const d of joints(back, across, i)) {
      const p = sum(a, along, d);
      nodes.push(seg(sum(p, face, near), sum(p, face, far)));
    }
  });
  return nodes;
}
