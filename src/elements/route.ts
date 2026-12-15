/**
 * `route [id=…] <ped|veh|fire|service> (x,y) (x,y) … [label "…"]` — a route across the plan
 * (DS16; RM9.79): a pedestrian, vehicle, fire-access or service route, as a polyline in plan
 * millimetres.
 *
 * ## Hidden unless its kind is shown
 *
 * A route draws nothing by default. The plan-level `show route <kind>` (`PlanNode.showRoutes`) draws
 * every route of that kind on the ordinary sheet; a DS17 `diagram` will reuse the same words. A
 * route that is not shown reports no {@link ElementDef.bounds} (so it stays out of `drawingBounds`,
 * the sheet fit and the drawing budget) and hands its points to {@link ElementDef.measures} instead,
 * so the resolver still holds every coordinate to the modelling range. `describe().routes[]` lists
 * every route, shown or not, and `show` is never read by `describe()` or `lint()`: switching it moves
 * the drawing and the sheet-fit verdicts only (SR-D10).
 *
 * ## What it draws
 *
 * Per kind ({@link ROUTE_STYLES}): `service` a thin dashed line with no arrows; `ped`, `veh` and
 * `fire` a solid line in a thin, medium and heavy pen, with an arrowhead at the middle of each
 * segment pointing the way the points are written (DS16: the arrow takes its direction from the
 * segment). The label runs along the longest segment (the first, on a tie), upright, beside the line;
 * where that is over a wall or a room's or `outdoor` surface's name, or within {@link LABEL_CLEAR} of
 * one, the drawing moves it to the first clear one of a fixed list of other places beside the route
 * (RM9.114, {@link routeLabelPlaces}, `placeRouteLabels`). Its ink, measured at the width it draws,
 * grows the page margin (`marginInk`, `dimReach`) where it is drawn, so a label longer than its
 * segment is never clipped off the page. The sheet fit (`sheetExtents`) measures it at its first
 * place, {@link routeLabelPrim}, as a dimension's number is measured: a moved label stays within the
 * drawing's extent grown by that place's ink, so the page it is drawn on never outgrows the fit, and
 * may be smaller. Each kind lands on its own CAD layer under the site prefix, named by
 * the four-letter minor groups every other layer uses (`L-SITE-PEDS`, `-VEHS`, `-FIRE`, `-SERV`);
 * a plan that writes `legend` gets one LEGEND row per kind shown, worded through `sheet text`
 * (`route_ped` …). It draws on the `annotations` pass, over the building, and the label placer reads
 * it as ground (`underLabels`): a shown route never moves a room's name.
 *
 * ## What it is not
 *
 * A line and nothing else. It hosts no opening, joins no graph, takes no part in any clearance rule
 * and implies no easement, right of way, capacity or other fact beyond its points. Its points are
 * taken as written, never grid-snapped (as a `dim`'s or a `section`'s), so `length_mm` is the length
 * of the polyline the author wrote. A point written twice in a row, or a route of one point, is kept
 * and warned (`W_ROUTE_ZERO_LENGTH`), shown or not.
 */

import type { ExprPoint, Point, RouteKind, RouteNode } from "../ast.js";
import { ROUTE_KINDS } from "../ast.js";
import type { ElementDef, ParseCtx, RenderCtx, ResolveCtx, TransformCtx } from "../registry.js";
import type { LineWeight, RenderSizes, SceneNode, ScenePrim } from "../scene.js";
import { weightWidth } from "../scene.js";
import type { RRoute } from "../ir.js";
import type { Theme } from "../theme.js";
import { add, length, mul, normal, sub } from "../geometry.js";
import { dashedPattern } from "./glyph-lib.js";
import { failExpected } from "../clause-order.js";
import type { Span } from "../diagnostics.js";
import { fmt3 } from "../num-format.js";
import { inkWidth } from "../text-metrics.js";

/** How one route kind draws: its pen, its dash, whether it carries arrows, and its CAD layer. */
export interface RouteStyle {
  weight: LineWeight;
  dashed: boolean;
  arrows: boolean;
  layer: string;
  /** The `sheet text` key that words the kind's LEGEND row; its English is in `SHEET_WORDS`. */
  legendKey: "route_ped" | "route_veh" | "route_fire" | "route_service";
}

/** The kinds' drawing conventions, in {@link ROUTE_KINDS} order. */
export const ROUTE_STYLES: Readonly<Record<RouteKind, RouteStyle>> = Object.freeze({
  ped: { weight: "thin", dashed: false, arrows: true, layer: "L-SITE-PEDS", legendKey: "route_ped" },
  veh: { weight: "medium", dashed: false, arrows: true, layer: "L-SITE-VEHS", legendKey: "route_veh" },
  fire: { weight: "heavy", dashed: false, arrows: true, layer: "L-SITE-FIRE", legendKey: "route_fire" },
  service: { weight: "thin", dashed: true, arrows: false, layer: "L-SITE-SERV", legendKey: "route_service" },
});

/** Every CAD layer a route can land on, in {@link ROUTE_KINDS} order: the label placer skips them. */
export const ROUTE_LAYERS: readonly string[] = ROUTE_KINDS.map((k) => ROUTE_STYLES[k].layer);

/** An arrowhead's length along its segment, in dimension-font heights; its half-width is half that. */
const ARROW = 1;
/** The label's centre off the line, in dimension-font heights: clear of an arrowhead's wing. */
const LABEL_GAP = 1.2;

/** A segment shorter than this many arrowhead lengths draws no arrowhead. */
const ARROW_MIN_RUN = 2;

/** The primitives one segment draws at most: its line and an arrowhead's two strokes. */
const SEGMENT_PRIMITIVES = 3;

/** The paint of a route stroke of `kind`: the pen, and the dash a dashed kind both names and carries. */
function strokeNode(kind: RouteKind, a: Point, b: Point, theme: Theme, sizes: RenderSizes, dashed: boolean): SceneNode {
  const st = ROUTE_STYLES[kind];
  return {
    layer: "annotations",
    prim: { t: "line", a, b },
    lineWeight: st.weight,
    // A dashed stroke names its line type AND carries the pattern it resolves to, so the SVG
    // (which follows the name) and the PDF (which follows the number) draw one dash.
    ...(dashed ? { lineType: "dashed" as const } : {}),
    paint: {
      fill: "none",
      stroke: theme.annotation,
      width: weightWidth(st.weight, sizes),
      ...(dashed ? { dash: dashedPattern(sizes) } : {}),
    },
  };
}

/**
 * One segment `a`→`b` of a `kind` route as drawn: its line and, for a kind with arrows on a segment
 * long enough to hold one, an arrowhead `arrow` long at its middle pointing from `a` to `b`. On the
 * annotations pass with no CAD layer; {@link route}'s `render` puts it on its kind's layer at the
 * drawing's arrowhead size, and the LEGEND swatch draws it with one small enough for the swatch.
 * Empty for a segment of zero length.
 */
export function routeSegmentNodes(
  kind: RouteKind,
  a: Point,
  b: Point,
  theme: Theme,
  sizes: RenderSizes,
  arrow: number = ARROW * sizes.dimFont,
): SceneNode[] {
  const run = length(sub(b, a));
  if (!(run > 0)) return [];
  const st = ROUTE_STYLES[kind];
  const nodes = [strokeNode(kind, a, b, theme, sizes, st.dashed)];
  if (st.arrows)
    for (const [p, q] of arrowWings(a, b, run, arrow)) nodes.push(strokeNode(kind, p, q, theme, sizes, false));
  return nodes;
}

/**
 * The two wings, tip to end, of the arrowhead `h` long at the middle of `a`→`b` (`run` long), pointing
 * from `a` to `b`; none on a segment shorter than {@link ARROW_MIN_RUN} arrowheads. Each wing ends
 * `h / 2` off the line.
 */
function arrowWings(a: Point, b: Point, run: number, h: number): [Point, Point][] {
  if (!(run >= ARROW_MIN_RUN * h)) return [];
  const u = mul(sub(b, a), 1 / run);
  const n = normal(u);
  const tip = add(add(a, mul(sub(b, a), 0.5)), mul(u, h / 2));
  const back = add(tip, mul(u, -h));
  return [
    [tip, add(back, mul(n, h / 2))],
    [tip, add(back, mul(n, -h / 2))],
  ];
}

/** Every arrowhead wing a shown route draws, tip to end, as {@link routeSegmentNodes} draws them. */
export function routeWings(r: RRoute, sizes: RenderSizes): Point[][] {
  const p = r.points;
  if (!r._shown || !ROUTE_STYLES[r.routeKind].arrows) return [];
  return p.slice(1).flatMap((b, i) => arrowWings(p[i]!, b, length(sub(b, p[i]!)), ARROW * sizes.dimFont));
}

/**
 * The arrowhead that fits a LEGEND swatch `w` × `h`: the drawing's, unless the swatch is too short
 * to hold one ({@link ARROW_MIN_RUN} of them along its width) or too low for its wings.
 */
export const swatchArrow = (sizes: RenderSizes, w: number, h: number): number =>
  Math.min(ARROW * sizes.dimFont, w / ARROW_MIN_RUN, h);

/**
 * The label `r` draws when shown, or `undefined` for none: upright, centred beside the middle of
 * its longest segment, the first of {@link routeLabelPlaces}. `render` draws it here and the sheet
 * fit measures it here; the drawing may then move it to a later place (`placeRouteLabels`) that
 * stays within what this one's ink and the drawing already reach, so the page margin, which reads
 * the label where it is drawn, never needs more than the fit measured.
 */
export function routeLabelPrim(r: RRoute, sizes: RenderSizes): Extract<ScenePrim, { t: "text" }> | undefined {
  return routeLabelPlaces(r, sizes).next().value;
}

/** The segments a label is tried along, longest first (RM9.114): a fixed count, so the search is bounded. */
const LABEL_SEGMENTS = 4;
/** What a moved label keeps clear of a wall or a name, and of a slid label's end, in dimension-font heights. */
export const LABEL_CLEAR = 0.25;

/**
 * Every place the label of `r` may stand, in the fixed order the drawing tries them (RM9.114): on
 * the side above the text as it reads, then below; on each side along the {@link LABEL_SEGMENTS}
 * longest segments (the first on a tie), longest first; on each segment centred, then starting at
 * the segment's first point, then ending at its last ({@link LABEL_CLEAR} short of either). The
 * first is {@link routeLabelPrim}'s. None when nothing is drawn. Lazy: a place is built only when
 * the caller asks for it, so the first costs one place and the ordering of the segments.
 */
export function* routeLabelPlaces(r: RRoute, sizes: RenderSizes): Generator<Extract<ScenePrim, { t: "text" }>> {
  const p = r.points;
  if (!r._shown || !r.label) return;
  const run = (i: number) => length(sub(p[i + 1]!, p[i]!));
  // Longest first, the first on a tie.
  const segs = [...p.slice(1).keys()]
    .filter((i) => run(i) > 0)
    .sort((i, j) => run(j) - run(i) || i - j)
    .slice(0, LABEL_SEGMENTS);
  for (const side of [1, -1])
    for (const i of segs) for (const end of [0, -1, 1]) yield labelPrim(r.label, p[i]!, p[i + 1]!, sizes, side, end);
}

/**
 * The label of a route drawn along segment `a`→`b`: upright, beside the line, above it as the text
 * reads (`side` 1) or below (-1); centred on the line's middle (`end` 0), or with its ink starting
 * {@link LABEL_CLEAR} past `a` (-1) or ending as far short of `b` (1).
 */
export function labelPrim(
  value: string,
  a: Point,
  b: Point,
  sizes: RenderSizes,
  side: number,
  end: number,
): Extract<ScenePrim, { t: "text" }> {
  const run = length(sub(b, a));
  let dir = mul(sub(b, a), 1 / run);
  // Upright: a run that reads right-to-left (or bottom-to-top past the vertical) is read from its
  // other end, as a dimension's number is.
  let angle = (Math.atan2(dir.y, dir.x) * 180) / Math.PI;
  if (angle > 90) {
    angle -= 180;
    dir = mul(dir, -1);
  } else if (angle < -90) {
    angle += 180;
    dir = mul(dir, -1);
  }
  // Above the line as the text reads: the reading direction turned a quarter anticlockwise on the page.
  const above = { x: dir.y, y: -dir.x };
  const mid = add(a, mul(sub(b, a), 0.5));
  // Slid along `a`→`b`; centred, `mid` exactly as before.
  const slid = end
    ? add(
        mid,
        mul(sub(b, a), (end * (run - inkWidth(value, sizes.dimFont) - 2 * LABEL_CLEAR * sizes.dimFont)) / (2 * run)),
      )
    : mid;
  return {
    t: "text",
    at: add(slid, mul(above, side * LABEL_GAP * sizes.dimFont)),
    value,
    size: sizes.dimFont,
    anchor: "middle",
    baseline: "central",
    ...(angle !== 0 ? { rotate: angle } : {}),
  };
}

/**
 * `W_ROUTE_ZERO_LENGTH` (RM9.103): a route whose consecutive points are the same point has a segment
 * of zero length, which draws nothing; one on the repeat for each such segment, or, when every point
 * is the same, one on the whole statement. Read off the points alone, never off `show`, so switching
 * a kind on or off moves no diagnostic.
 */
function zeroLengthDiagnostics(ctx: ResolveCtx, n: RouteNode, points: readonly Point[]): void {
  const pt = (p: Point) => `(${fmt3(p.x)}, ${fmt3(p.y)})`;
  const same = (a: Point, b: Point) => a.x === b.x && a.y === b.y;
  if (points.every((p) => same(p, points[0]!))) {
    ctx.diag({
      severity: "warning",
      code: "W_ROUTE_ZERO_LENGTH",
      message: `Route "${ctx.id}" has zero length: every one of its points is ${pt(points[0]!)}, so it has no line to draw`,
      ...(n.span ? { span: n.span } : {}),
    });
    return;
  }
  for (let i = 1; i < points.length; i++) {
    if (!same(points[i - 1]!, points[i]!)) continue;
    const span = n.pointsSpan?.[i] ?? n.span;
    ctx.diag({
      severity: "warning",
      code: "W_ROUTE_ZERO_LENGTH",
      message: `Route "${ctx.id}" repeats the point ${pt(points[i]!)}: its points ${i} and ${i + 1} coincide, a segment of zero length`,
      ...(span ? { span } : {}),
    });
  }
}

export const route: ElementDef = {
  kind: "route",
  keyword: "route",
  // `set` applies no bare word to this kind: its resolver reads nothing from `ctx.defaults`.
  setWords: {},
  doc: "A route across the plan (pedestrian, vehicle, fire access or service). Drawn only when the plan writes `show route <kind>`.",
  params: [
    {
      name: "kind",
      type: ROUTE_KINDS.join("|"),
      doc: "What the route is: it picks the line, the CAD layer and the legend row.",
    },
    { name: "points", type: "point…", doc: "The polyline's vertices (x, y) in mm, at least two, in travel order." },
    {
      name: "label",
      type: "string",
      optional: true,
      doc: "Printed along the longest segment when the route is shown.",
    },
  ],

  /**
   * `route` starts a statement only before a kind word, or before `id=`: `room id=route`,
   * `let route = 1`, a component named `route` and its call parse as they always did.
   */
  contextual(ctx: ParseCtx): boolean {
    const next = ctx.peek(1);
    if (next.type !== "ident") return false;
    if ((ROUTE_KINDS as readonly string[]).includes(next.value)) return true;
    return next.value === "id" && ctx.peek(2).type === "equals";
  },

  parse(ctx: ParseCtx): RouteNode {
    const kw = ctx.eatKeyword("route");
    const id = ctx.parseIdOpt();
    const word = ctx.peek();
    if (word.type !== "ident" || !(ROUTE_KINDS as readonly string[]).includes(word.value)) {
      failExpected(
        ctx,
        `Expected a route kind (${ROUTE_KINDS.join("|")}) but found ${word.value ? `"${word.value}"` : word.type}`,
        ROUTE_KINDS,
        { t: word, near: ROUTE_KINDS },
      );
    }
    ctx.next();
    const points: ExprPoint[] = [];
    const pointsSpan: Span[] = [];
    while (ctx.isType("lparen")) {
      const start = ctx.peek().start;
      points.push(ctx.parsePoint());
      pointsSpan.push(ctx.spanFrom(start));
    }
    if (points.length < 2) ctx.fail("A route needs at least two points", kw);
    const node: RouteNode = {
      kind: "route",
      id,
      routeKind: word.value as RouteKind,
      points,
      pointsSpan,
      line: kw.line,
    };
    if (ctx.isKeyword("label")) {
      ctx.next();
      node.label = ctx.parseStringExpr();
    }
    return node;
  },

  idPrefix: () => "route",

  resolve(node, ctx: ResolveCtx): RRoute {
    const n = node as RouteNode;
    // Taken as written, never snapped: the route's length is the polyline the author wrote.
    const points = n.points.map((p) => ctx.evalPt(p));
    const out: RRoute = {
      kind: "route",
      id: ctx.id,
      routeKind: n.routeKind,
      points,
      ...(n.label !== undefined ? { label: ctx.evalStr(n.label) } : {}),
      span: n.span,
    };
    // A non-finite point draws nothing, so it is never shown: the range check then reads every
    // point through `measures()` whether or not the kind is shown, and reports it in one wording.
    const finite = points.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y));
    if (finite) zeroLengthDiagnostics(ctx, n, points);
    if (finite && ctx.shownRoutes?.includes(n.routeKind)) out._shown = true;
    return out;
  },

  /** A shown route's points: they join the drawing's extent. A hidden route contributes none. */
  bounds(resolved): Point[] {
    const r = resolved as RRoute;
    return r._shown ? r.points.map((p) => ({ ...p })) : [];
  },

  /**
   * A hidden route's coordinates, held to the modelling range though nothing draws them. A shown
   * route lists them in {@link route}'s `bounds` instead; its arrowheads are a fixed paper size off
   * its points, and its label's ink is measured on the page ({@link routeLabelPrim}).
   */
  measures(resolved): number[] {
    const r = resolved as RRoute;
    return r._shown ? [] : r.points.flatMap((p) => [p.x, p.y]);
  },

  /** Nothing when hidden; shown, per segment its line and an arrowhead's two strokes, and the label. */
  drawCost(resolved): number {
    const r = resolved as RRoute;
    if (!r._shown) return 0;
    return SEGMENT_PRIMITIVES * Math.max(0, r.points.length - 1) + (r.label !== undefined ? 1 : 0);
  },

  render(resolved, ctx: RenderCtx): SceneNode[] {
    const r = resolved as RRoute;
    if (!r._shown) return [];
    const { theme, sizes } = ctx;
    const layerName = ROUTE_STYLES[r.routeKind].layer;
    const nodes: SceneNode[] = [];
    for (let i = 0; i + 1 < r.points.length; i++) {
      nodes.push(...routeSegmentNodes(r.routeKind, r.points[i]!, r.points[i + 1]!, theme, sizes));
    }
    const label = routeLabelPrim(r, sizes);
    // `marginInk`: the label can run past the points that bound the drawing, so the page grows to it.
    if (label) nodes.push({ layer: "annotations", prim: label, paint: { fill: theme.annotation }, marginInk: true });
    return nodes.map((n) => ({ ...n, layerName }));
  },

  /** The frame's action on a route: its points map; it has no handed fact. */
  transform(resolved, t: TransformCtx): RRoute {
    const el = resolved as RRoute;
    return { ...el, id: t.id, points: el.points.map((p) => t.point(p)) };
  },
};
