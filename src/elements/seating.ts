/**
 * `furniture island … seating <edge> stools <n> overhang <mm> [clear behind <mm>]`: stools along one side of an
 * island (design: `docs/plans/product-roadmap/design/island-edge-seating.md`).
 *
 * The size or the outline written is the worktop's. The cabinets under it stop `overhang` short of the seated side,
 * and each stool stands on the floor outside the worktop, touching it in plan.
 *
 * Nothing worked out here is stored on the element: {@link seatingOf} reads the piece as it stands, so a piece a
 * `place` turned or mirrored, or `repair` moved, carries its stools with it.
 *
 * Step meter (`MAX_EVAL_STEPS`): the outline's corners are charged before they are read, and the stools, at most
 * `MAX_STOOLS`, before they are placed.
 */

import { translated } from "../algebra/coordinates.js";
import { type FurnitureNode, type FurnitureSeating, type Point, SEATING_SIDES, type SeatingSide } from "../ast.js";
import { failNear } from "../clause-order.js";
import type { Diagnostic, Span } from "../diagnostics.js";
import { evaluateIn } from "../evaluator.js";
import { chargeSteps } from "../expr.js";
import { cross3, polygonSelfIntersects, polygonSignedArea2, rectRing, VERTEX_EPS } from "../geometry/polygon.js";
import type { RFurniture } from "../ir.js";
import { fmt3, MODEL_RANGE_MM } from "../num-format.js";
import type { ParseCtx, ResolveCtx } from "../registry.js";
import { minOf, pushAll } from "../many.js";
import { MAX_STOOLS, STOOL_MM } from "../stool-limits.js";
import type { RenderSizes, SceneNode } from "../scene.js";
import type { Theme } from "../theme.js";
import { FAMILY_OF, fixtureGlyph } from "./fixtures-glyphs.js";
import { glyphCtx, type Rect } from "./glyph-lib.js";

/** Where a seated side is and what follows from it, in the plan's coordinates. */
export interface SeatedEdge {
  /** The ends of the worktop's side, in the order of its outline. */
  from: Point;
  to: Point;
  /** Unit vectors: along the side, and out of the island across it. */
  along: Point;
  out: Point;
  length: number;
  /** The middle of each stool, from `from` to `to`, and the four corners of the floor it takes. */
  centres: Point[];
  stools: Point[][];
  /** The outline of the cabinets under the worktop, corner for corner; its edge `edge` is the recessed face. */
  cabinet: Point[];
  edge: number;
}

/** The worktop's outline. */
const topOf = (f: RFurniture): Point[] => f.poly ?? rectRing({ x: f.at.x, y: f.at.y, w: f.size.w, h: f.size.h });

/** The edge of {@link topOf} that is the piece's own `side`: mirrored first, then turned clockwise. */
function edgeIndex(f: RFurniture, side: SeatingSide | number): number {
  if (typeof side === "number") return side;
  const i = SEATING_SIDES.indexOf(side);
  return ((f._mirror ? 4 - i : i) + (f.rotate ?? 0) / 90) % 4;
}

const KEPT = new WeakMap<RFurniture, SeatedEdge>();

/** The seated side of a piece with a `seating` clause, as it stands now. */
export function seatingOf(f: RFurniture): SeatedEdge | undefined {
  const s = f._seating;
  if (!s) return undefined;
  let row = KEPT.get(f);
  if (!row) {
    chargeSteps(topOf(f).length + 4 * s.stools);
    row = measure(f, s);
    KEPT.set(f, row);
  }
  return row;
}

function measure(f: RFurniture, s: NonNullable<RFurniture["_seating"]>): SeatedEdge {
  const ring = topOf(f);
  const n = ring.length;
  const edge = edgeIndex(f, s.edge);
  const from = ring[edge]!;
  const to = ring[(edge + 1) % n]!;
  const length = Math.hypot(to.x - from.x, to.y - from.y);
  const along = { x: (to.x - from.x) / length, y: (to.y - from.y) / length };
  const turn = Math.sign(polygonSignedArea2(ring));
  const out = { x: along.y * turn, y: -along.x * turn };
  const half = STOOL_MM / 2;
  const centres: Point[] = [];
  const stools: Point[][] = [];
  for (let i = 0; i < s.stools; i++) {
    const on = translated(from, along, (length * (2 * i + 1)) / (2 * s.stools));
    centres.push(translated(on, out, half));
    const [a, b] = [translated(on, along, -half), translated(on, along, half)];
    stools.push([a, b, translated(b, out, STOOL_MM), translated(a, out, STOOL_MM)]);
  }
  const cabinet = ring.slice();
  for (const [at, beside] of [
    [edge, (edge + n - 1) % n],
    [(edge + 1) % n, (edge + 2) % n],
  ] as const) {
    const [p, q] = [ring[at]!, ring[beside]!];
    const t = s.overhang / depthAt(from, out, q);
    cabinet[at] = { x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t };
  }
  return { from, to, along, out, length, centres, stools, cabinet, edge };
}

/** The cabinets of a seated rectangle inside `r`, the frame its symbol is drawn in: the clause's side is read before
 *  `mirror` and `rotate`, as the symbol is. `undefined` for an outline, which draws no symbol. Asked only of a piece with the clause: the playground loads
 *  this file for a plan that has one. */
export function symbolCabinet(s: NonNullable<RFurniture["_seating"]>, r: Rect): Rect | undefined {
  const { overhang: cut, edge } = s;
  if (typeof edge === "number") return undefined;
  const across = edge === "left" || edge === "right";
  return {
    x: edge === "left" ? r.x + cut : r.x,
    y: edge === "top" ? r.y + cut : r.y,
    w: across ? r.w - cut : r.w,
    h: across ? r.h : r.h - cut,
  };
}

/** How far into the island `p` lies from the seated side. */
const depthAt = (from: Point, out: Point, p: Point): number => (from.x - p.x) * out.x + (from.y - p.y) * out.y;

/** Read the clause, the cursor on `seating`. */
export function readSeating(ctx: ParseCtx): FurnitureSeating {
  const kw = ctx.next();
  const at: Pick<FurnitureSeating, "side" | "from" | "to"> = {};
  if (ctx.isKeyword("edge")) {
    ctx.next();
    ctx.eatKeyword("from");
    at.from = ctx.parsePoint();
    ctx.eatKeyword("to");
    at.to = ctx.parsePoint();
  } else {
    const t = ctx.eatIdent();
    at.side = SEATING_SIDES.find((w) => w === t.value);
    if (!at.side)
      failNear(
        ctx,
        `Expected \`top\`, \`right\`, \`bottom\`, \`left\` or \`edge from (x,y) to (x,y)\` after \`seating\` but found "${t.value}"`,
        [...SEATING_SIDES, "edge"],
        t,
      );
  }
  const count = ctx.eatKeyword("stools");
  const stools = ctx.parseExpr();
  const stoolsSpan = { start: count.start, end: ctx.peek(-1).end };
  ctx.eatKeyword("overhang");
  const overhang = ctx.parseExpr();
  const node: FurnitureSeating = { ...at, stools, stoolsSpan, overhang, span: { start: kw.start, end: 0 } };
  if (ctx.isKeyword("clear") && ctx.isKeyword("behind", 1)) {
    ctx.next();
    ctx.next();
    node.behind = ctx.parseExpr();
  }
  node.span.end = ctx.peek(-1).end;
  return node;
}

type Say = (message: string, span: Span, hint?: string) => undefined;

const sayer =
  (diag: (d: Diagnostic) => void): Say =>
  (message, span, hint) => {
    diag({ severity: "error", code: "E_FURN_SEATING", message, span, ...(hint ? { hints: [hint] } : {}) });
  };

/** Check the clause of `n` and put it on `f`, the piece as resolved. What the sizes decide waits for
 *  {@link settleSeating}. */
export function resolveSeating(n: FurnitureNode, f: RFurniture, ctx: ResolveCtx): undefined {
  const s = n.seating!;
  const say = sayer((d) => ctx.diag(d));
  const ring = topOf(f);
  chargeSteps(4 * ring.length);
  if (s.dupSpan)
    say(
      "An island takes one seated side for now",
      s.dupSpan,
      "Keep one `seating` clause, and place the stools of the other side as `furniture stool`.",
    );
  if (FAMILY_OF.get(n.category) !== "island")
    return say(`Only an \`island\` takes \`seating\`, not ${JSON.stringify(n.category)}`, s.span);
  if (!n.at && !n.polygon)
    return say("`seating` needs an island placed `at (x,y) size WxH`, or drawn with `polygon`", s.span);
  const stools = evaluateIn(ctx, s.stools);
  if (!(Number.isInteger(stools) && stools >= 1 && stools <= MAX_STOOLS))
    return say(`\`stools\` takes a whole number from 1 to ${MAX_STOOLS}`, s.stoolsSpan);
  const overhang = evaluateIn(ctx, s.overhang);
  const behind = s.behind && evaluateIn(ctx, s.behind);
  if (!(overhang >= 0))
    return say("`overhang` cannot be negative: write how far the worktop passes the cabinets", s.span);
  if (behind !== undefined && !(behind > 0 && behind <= MODEL_RANGE_MM))
    return say(`\`clear behind\` needs a positive depth in mm, at most ${MODEL_RANGE_MM}`, s.span);
  let edge: SeatingSide | number | undefined = s.side;
  if (n.polygon) {
    if (!s.from || !s.to)
      return say(
        "An outline has no sides to name: write both ends of one edge, `seating edge from (x,y) to (x,y)`",
        s.span,
      );
    const turn = Math.sign(polygonSignedArea2(ring));
    const at = (i: number): Point => ring[i % ring.length]!;
    if (ring.some((p, i) => cross3(p, at(i + 1), at(i + 2)) * turn <= 0))
      // What is no outline is reported for itself.
      return turn === 0 || polygonSelfIntersects(ring)
        ? undefined
        : say("`seating` takes an outline with no corner turning inward", s.span);
    const same = (p: Point, q: Point): boolean => Math.abs(p.x - q.x) < VERTEX_EPS && Math.abs(p.y - q.y) < VERTEX_EPS;
    const [a, b] = [ctx.snapPt(ctx.evalPt(s.from)), ctx.snapPt(ctx.evalPt(s.to))];
    edge = ring.findIndex((p, i) => (same(p, a) && same(at(i + 1), b)) || (same(p, b) && same(at(i + 1), a)));
    if (edge < 0) return say("Those corners no longer share a straight edge. Choose the two ends of one edge.", s.span);
  } else if (!edge)
    return say("A rectangle's seated side is `top`, `right`, `bottom` or `left`, not an `edge from … to …`", s.span);
  f._seating = {
    edge,
    stools,
    overhang,
    ...(behind !== undefined ? { behind } : {}),
    span: s.span,
    stoolsSpan: s.stoolsSpan,
  };
}

/** What only the settled size and turn decide (a `facing` turns the piece last): the room under the worktop and for
 *  the stools. A clause refused here is taken off the piece. */
export function settleSeating(f: RFurniture, diag: (d: Diagnostic) => void): void {
  const s = f._seating;
  if (!s) return;
  // A size that is no size is reported for itself.
  if (!(f.size.w > 0 && f.size.h > 0)) {
    delete f._seating;
    return;
  }
  const say = sayer(diag);
  const ring = topOf(f);
  const { from, out, length, edge } = seatingOf(f)!;
  const room = minOf([2, ring.length - 1].map((i) => depthAt(from, out, ring[(edge + i) % ring.length]!)));
  const fits = Math.floor((length + VERTEX_EPS) / STOOL_MM);
  const need = STOOL_MM * s.stools;
  if (s.overhang >= room - VERTEX_EPS)
    say(
      `An \`overhang\` of ${fmt3(s.overhang)} mm cuts a whole side off the cabinets: here it must be less than ${fmt3(room)} mm`,
      s.span,
    );
  else if (fits < s.stools)
    say(
      `${s.stools} ${s.stools === 1 ? "stool needs" : "stools need"} ${need} mm and this edge is ${Math.min(Math.round(length), need - 1)} mm long`,
      s.stoolsSpan,
      fits
        ? `Try \`stools ${Math.max(1, Math.floor((length + VERTEX_EPS) / 600))}\`, or choose a longer edge.`
        : "Choose a longer edge.",
    );
  else return;
  delete f._seating;
}

/** The nodes a piece draws with its seated side: a dashed line at the recessed face of the cabinets, and the stools.
 *  A rectangle's own symbol marks an overhang on its front, its second node, which this line replaces. */
export function drawSeating(f: RFurniture, nodes: SceneNode[], theme: Theme, sizes: RenderSizes): SceneNode[] {
  const row = seatingOf(f)!;
  if (!f.poly) nodes.splice(1, 1);
  if (f._seating!.overhang > 0) {
    const g = glyphCtx(theme, sizes);
    g.seg(row.cabinet[row.edge]!, row.cabinet[(row.edge + 1) % row.cabinet.length]!, "extraThin", true);
    pushAll(nodes, g.nodes);
  }
  const half = STOOL_MM / 2;
  for (const c of row.centres)
    pushAll(nodes, fixtureGlyph("stool", { x: c.x - half, y: c.y - half, w: STOOL_MM, h: STOOL_MM }, theme, sizes)!);
  return nodes;
}
