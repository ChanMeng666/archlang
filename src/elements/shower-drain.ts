/**
 * `furniture shower … drain channel <edge> [offset <mm>] [length <mm>]`: a level shower floor that falls to a channel
 * along one edge (design: `docs/plans/product-roadmap/design/shower-channel.md`).
 *
 * The edge is the piece's own at `rotate 0`, read before `mirror` and `rotate`, as an island's `seating` reads one.
 * Nothing worked out here is stored on the element but the length: {@link channelOf} reads the piece as it stands, so a
 * shower that a `place` turned or mirrored, or `repair` moved, carries its channel with it.
 *
 * Nothing here repeats: a piece has one channel, and each function reads the four corners of one rectangle.
 */

import type { FurnitureDrain, FurnitureNode, Point } from "../ast.js";
import { SEATING_SIDES } from "../ast.js";
import { failNear, isClause } from "../clause-order.js";
import type { Diagnostic, Span } from "../diagnostics.js";
import { evaluateIn } from "../evaluator.js";
import { rectRing, VERTEX_EPS } from "../geometry/polygon.js";
import type { RFurniture } from "../ir.js";
import { fmt3, fmtMessage } from "../num-format.js";
import type { ParseCtx, ResolveCtx } from "../registry.js";
import type { RenderSizes, SceneNode } from "../scene.js";
import type { Theme } from "../theme.js";
import { FAMILY_OF, fixtureGlyph } from "./fixtures-glyphs.js";
import { glyphCtx, type Rect } from "./glyph-lib.js";

/** The width of the grate, mm. */
const CHANNEL_WIDTH_MM = 70;
/** How far short of each end of its edge a channel with no written `length` stops, mm. */
const END_MM = 100;

/** Where a channel lies, in the plan's coordinates. */
export interface DrainChannel {
  /** The middle of the grate. */
  centre: Point;
  /** The axis its length runs along. */
  along: "x" | "y";
  length: number;
  width: number;
  /** The corners of the grate, the two on the side of its edge first, each pair in the order of the edge. */
  ring: [Point, Point, Point, Point];
  /** The ends of the edge it runs along, in the order of {@link DrainChannel.ring}, then the two corners across. */
  corners: [Point, Point, Point, Point];
}

const sum = (p: Point, v: Point, by: number): Point => ({ x: p.x + v.x * by, y: p.y + v.y * by });
const lerp = (a: Point, b: Point, t: number): Point => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });

/** The edge the channel runs along, as the piece stands: mirrored first, then turned clockwise. */
function edgeOf(f: RFurniture) {
  const i = SEATING_SIDES.indexOf(f._drain!.edge);
  const edge = ((f._mirror ? 4 - i : i) + (f.rotate ?? 0) / 90) % 4;
  const ring = rectRing({ x: f.at.x, y: f.at.y, w: f.size.w, h: f.size.h });
  const at = (k: number): Point => ring[(edge + k) % 4]!;
  const level = edge % 2 === 0;
  return {
    corners: [at(0), at(1), at(2), at(3)] as DrainChannel["corners"],
    level,
    /** Unit vectors: along the edge, and into the shower across it. */
    along: [
      { x: 1, y: 0 },
      { x: 0, y: 1 },
      { x: -1, y: 0 },
      { x: 0, y: -1 },
    ][edge]!,
    long: level ? f.size.w : f.size.h,
    deep: level ? f.size.h : f.size.w,
  };
}

/** The channel of a shower with the clause, where the piece stands now. */
export function channelOf(f: RFurniture, width = CHANNEL_WIDTH_MM): DrainChannel {
  const { offset, length } = f._drain!;
  const { corners, along, level, long } = edgeOf(f);
  const into = { x: -along.y, y: along.x };
  const near = sum(corners[0], into, offset);
  const a = sum(near, along, (long - length) / 2);
  const b = sum(near, along, (long + length) / 2);
  const centre = sum(sum(near, along, long / 2), into, width / 2);
  return {
    centre,
    along: level ? "x" : "y",
    length,
    width,
    ring: [a, b, sum(b, into, width), sum(a, into, width)],
    corners,
  };
}

/** Read the clause, the cursor on `drain`. Each word after the edge is read only on the clause's own line. */
export function readDrain(ctx: ParseCtx): FurnitureDrain {
  const kw = ctx.next();
  ctx.eatKeyword("channel");
  const t = ctx.eatIdent();
  const edge = SEATING_SIDES.find((w) => w === t.value);
  if (!edge)
    return failNear(
      ctx,
      `Expected \`top\`, \`right\`, \`bottom\` or \`left\` after \`drain channel\` but found "${t.value}"`,
      SEATING_SIDES,
      t,
    );
  const node: FurnitureDrain = { edge, span: { start: kw.start, end: t.end } };
  for (;;) {
    const word = (["offset", "length"] as const).find((w) => isClause(ctx, w));
    if (!word) return node;
    const at = ctx.next();
    if (node[word]) ctx.fail(`\`${word}\` is written twice in this \`drain channel\` clause: write it once`, at);
    node[word] = ctx.parseExpr();
    node.span.end = ctx.peek(-1).end;
  }
}

const sayer =
  (diag: (d: Diagnostic) => void, span: Span) =>
  (message: string, hint?: string): undefined => {
    diag({ severity: "error", code: "E_FURN_DRAIN", message, span, ...(hint ? { hints: [hint] } : {}) });
  };

/** Check the clause of `n` and put it on `f`, the piece as resolved. What the size and the turn decide waits for
 *  {@link settleDrain}. */
export function resolveDrain(n: FurnitureNode, f: RFurniture, ctx: ResolveCtx): undefined {
  const d = n.drain!;
  const say = sayer((x) => ctx.diag(x), d.span);
  if (FAMILY_OF.get(n.category) !== "shower")
    return say(`Only a \`shower\` takes \`drain channel\`, not ${JSON.stringify(n.category)}`);
  if (n.polygon)
    return say(
      "`drain channel` needs a rectangle: an outline has no `top`, `right`, `bottom` or `left` side",
      "Write the shower `at (x,y) size <W>x<H>`, or delete the clause.",
    );
  const offset = d.offset ? evaluateIn(ctx, d.offset) : 0;
  if (!(offset >= 0))
    return say("The `offset` of a channel cannot be negative: it is how far inside the edge the grate starts");
  const length = d.length && evaluateIn(ctx, d.length);
  if (length !== undefined && !(length > 0)) return say("The `length` of a channel has to be more than 0 mm");
  f._drain = {
    edge: d.edge,
    offset,
    length: length ?? 0,
    ...(length === undefined ? { unsized: true as const } : {}),
    span: d.span,
  };
}

/** What only the settled size and turn decide (a `facing` turns the piece last): the length not written, and whether
 *  the channel fits. A clause refused here is taken off the piece. */
export function settleDrain(f: RFurniture, diag: (d: Diagnostic) => void): void {
  const d = f._drain;
  if (!d) return;
  // A size that is no size is reported for itself.
  if (!(f.size.w > 0 && f.size.h > 0)) {
    delete f._drain;
    return;
  }
  const say = sayer(diag, d.span);
  const { long, deep } = edgeOf(f);
  const room = deep - CHANNEL_WIDTH_MM;
  if (d.unsized) {
    delete d.unsized;
    d.length = long - 2 * END_MM;
  }
  if (!(d.length > 0))
    say(
      `This edge is ${fmtMessage(long)} mm long. With no \`length\` written, a channel stops ${END_MM} mm short of each end, which leaves nothing here`,
      `Write its length, e.g. \`length ${fmt3(Math.max(1, Math.floor(long * 0.75)))}\`.`,
    );
  else if (d.length > long + VERTEX_EPS)
    say(
      `A channel with \`length ${fmt3(d.length)}\` does not fit this edge, which is ${fmtMessage(long)} mm long`,
      long > 2 * END_MM
        ? `Delete \`length\` for a channel of ${fmtMessage(long - 2 * END_MM)} mm, or write ${fmtMessage(long)} or less.`
        : `Write a \`length\` of ${fmtMessage(long)} or less.`,
    );
  else if (d.offset > room + VERTEX_EPS)
    say(
      `A channel ${CHANNEL_WIDTH_MM} mm wide with \`offset ${fmt3(d.offset)}\` does not fit: the shower is ${fmtMessage(deep)} mm deep from this edge`,
      room >= 0
        ? `Write an \`offset\` of ${fmtMessage(room)} or less.`
        : `Make the shower at least ${CHANNEL_WIDTH_MM} mm deep from this edge.`,
    );
  else return;
  delete f._drain;
}

/** A shower with a channel: its floor with no rim, the channel and the line along its middle, the falls from the two
 *  far corners to the channel's ends, and with an `offset` the same two short strokes across the strip behind it. */
export function drawDrain(f: RFurniture, theme: Theme, sizes: RenderSizes, width?: number): SceneNode[] {
  const { ring, corners } = channelOf(f, width);
  const g = glyphCtx(theme, sizes);
  const box = { x: f.at.x, y: f.at.y, w: f.size.w, h: f.size.h };
  // The fill of the tray's own floor, whatever the theme makes it.
  const fill = fixtureGlyph("shower", box, theme, sizes)![1]!.paint.fill!;
  g.poly(rectRing(box), fill);
  g.poly(ring, fill, "extraThin");
  const [a, b, c, d] = ring;
  const line = (from: Point, to: Point, start: number, end: number): void =>
    g.seg(lerp(from, to, start), lerp(from, to, end), "extraThin");
  line(lerp(a, d, 0.5), lerp(b, c, 0.5), 0.03, 0.97);
  const fall = (from: Point, to: Point): void => line(from, to, 0.06, 0.96);
  fall(corners[2], c);
  fall(corners[3], d);
  if (f._drain!.offset > 0) {
    fall(corners[0], a);
    fall(corners[1], b);
  }
  return g.nodes;
}

/** The symbol of such a shower in a legend's swatch: one 1000 mm wide with its channel at the top, to the scale of `r`. */
export function drainSwatch(r: Rect, theme: Theme, sizes: RenderSizes): SceneNode[] {
  const { x, y, w, h } = r;
  const span = { start: 0, end: 0 };
  const f: RFurniture = { kind: "furniture", id: "", category: "shower", at: { x, y }, size: { w, h } };
  f._drain = { edge: "top", offset: w / 10, length: w * 0.8, span };
  return drawDrain(f, theme, sizes, (w * CHANNEL_WIDTH_MM) / 1000);
}
