/**
 * The drawing vocabulary every fixture glyph is built from.
 *
 * `fixtures-glyphs.ts` grew eight symbol families around two local closures (`poly`, `line`)
 * and two shape helpers (`ellipse`, `roundedRect`), re-declared inside one function. That is
 * fine for eight families and untenable for the domain modules that follow, which are edited
 * by different hands and must not each re-derive what a "thin line on the furniture pass"
 * is. So the closures become **factories** here, and the shape helpers move up beside them
 * unchanged.
 *
 * ## Why every factory sets BOTH `paint.width` and `lineWeight`
 *
 * A `SceneNode` can carry a raw `paint.width` (a number in mm) or a semantic
 * `lineWeight` (a name on the CAD pen ramp) — and the backends do not agree about which
 * they read. The SVG serializer prefers `lineWeight` and falls back to `paint.width`; the
 * **PDF backend reads `paint.width` and nothing else**. Setting only the name would silently
 * drop every glyph's stroke width from the PDF export; setting only the number throws away
 * the drawing's pen hierarchy in the CAD-facing output. So both are set, from the one
 * `weightWidth` ramp in `src/scene.ts`, and they cannot disagree by construction.
 *
 * That identity is also what makes this refactor safe: `weightWidth("thin", sizes)` **is**
 * `sizes.thin`, the literal every existing glyph already passed as `paint.width`. Tagging
 * the eight shipped families with `lineWeight: "thin"` therefore leaves their SVG bytes
 * untouched — pinned by `test/glyph-lib.test.ts` and by the full-SVG snapshots in
 * `test/fixture-byte-identity.test.ts`, not asserted in a comment.
 *
 * ## The dash convention
 *
 * A dashed factory sets `lineType: "dashed"` **and** a `paint.dash` equal to the pattern
 * that named type resolves to — {@link dashedPattern}, which `door-panels.ts` draws its hidden
 * and overhead lines with too. The SVG, the PDF and the DXF follow the name; naming a type and
 * handing a *different* raw pattern would make a reader of `paint` alone draw another dash from the
 * same node. One pattern, both fields.
 *
 * ## Tone follows weight (the symbol ink)
 *
 * A symbol is drawn in TWO tones, and which one a stroke takes is decided by its pen, never by
 * the caller: a `thin` stroke is the symbol's OUTLINE and is drawn in the derived symbol
 * {@link GlyphCtx.ink}; an `extraThin` stroke is DETAIL (a cushion joint, a burner, a pillow)
 * and stays in `theme.furnitureStroke`. Every factory below — and {@link dashedPoly} — routes
 * its stroke colour through {@link GlyphCtx.tone}, so the two can never disagree inside one
 * symbol. The ink is not a theme key: it is {@link symbolInk}, a fixed integer mix of
 * `furnitureStroke` toward `wallStroke`, so it follows every theme (a light wall ink lightens
 * it) and keeps a `style furniture { stroke … }` override in the author's own hue.
 *
 * ## Curves
 *
 * {@link GlyphCtx.path} draws a closed loop of straight and minor-arc edges — the Scene's
 * `path` primitive, which every backend already lowers (SVG `A`, PDF arc, native DXF `ARC`).
 * {@link roundedRectPath}, {@link ovalPath} and {@link bulgeArc} build the loops; every arc
 * edge they emit is at most 120°, the `path` contract (`arcPieces` in the wall layer holds
 * the same bound). A round thing drawn this way stays round at every zoom, where the
 * tessellated `ellipsePoly`/`roundedRectPoly` (`glyph-poly.ts`) facet.
 *
 * Pure and deterministic: no clock, no randomness; trig only in the fixed-step tessellation of
 * the legacy shape helpers. The curve builders are closed-form (`hypot` and arithmetic).
 *
 * A helper moves here verbatim on its second caller.
 */

import { determinant, distanceBetween, midpointOf, pointAt, rectangle, translated } from "../algebra/coordinates.js";
import type { Point } from "../ast.js";
import { rectRing } from "../geometry/polygon.js";
import {
  type Arc,
  type ArcOpeningSpan,
  arcOpeningSpan,
  arcPieces,
  type JambForm,
  jambHalf,
  jambsFit,
  spanArc,
} from "../geometry/arc.js";
import { normal, offCurve } from "../geometry.js";
import { MODEL_RANGE_MM } from "../num-format.js";
import type { LineWeight, PathEdge, PathLoop, RenderSizes, SceneNode, ScenePrim } from "../scene.js";
import { weightWidth } from "../scene.js";
import type { Theme } from "../theme.js";
import type { FamilyMaterials, FixtureMaterial } from "./fixtures-glyphs.js";
import { pushAll } from "../many.js";

/** An axis-aligned footprint in plan millimetres: top-left corner plus extents. */
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * The two pen weights a fixture symbol may use. The heavier half of the ramp
 * (`heavy`/`medium`) is the built fabric's — a chair drawn at wall weight would read as a
 * wall — so the glyph vocabulary is deliberately narrower than {@link LineWeight}.
 */
export type GlyphWeight = Extract<LineWeight, "thin" | "extraThin">;

/**
 * A glyph's drawing surface: the palette it paints from, the pen sizes, and the node list
 * it accumulates into. One is built per {@link import("./fixtures-glyphs.js").fixtureGlyph}
 * call, so `nodes` is never shared between two fixtures.
 */
export interface GlyphCtx {
  readonly theme: Theme;
  readonly sizes: RenderSizes;
  /** The accumulated primitives, in draw order. A domain function returns this. */
  readonly nodes: SceneNode[];

  /**
   * The DETAIL tone, `theme.furnitureStroke` — the colour every `extraThin` stroke is drawn in
   * (see {@link tone}). Also the fill of a detail-tone disc (`g.dot(c, r)` defaults to it).
   */
  readonly stroke: string;
  /**
   * The OUTLINE tone: the derived symbol ink ({@link symbolInk} of `furnitureStroke` toward
   * `wallStroke`) — the colour every `thin` stroke is drawn in.
   */
  readonly ink: string;
  /**
   * The solid body fill of a piece of furniture: `theme.furnitureFill`, or — on a theme with
   * `materialTints` (`rendered`) — the tint of the family's primary material.
   */
  readonly body: string;
  /**
   * The inner fill of a bowl, tray, cushion or pillow: `theme.opening` (white on the light
   * themes), or — on a theme with `materialTints`, for a family that names a secondary material —
   * that material's tint. A glyph whose inner part is NOT its secondary material fills it with
   * {@link blank} or {@link fillFor} instead.
   */
  readonly basin: string;
  /**
   * The theme's untinted interior, `theme.opening`, whatever the family is made of: a pillow, a
   * turned-down sheet, an appliance's control panel. Equal to {@link basin} on a theme without
   * tints, so a part moved from `basin` to `blank` keeps its bytes there.
   */
  readonly blank: string;
  /** The family's materials ({@link import("./fixtures-glyphs.js").familyMaterials}), if the
   *  symbol was drawn for a catalogued word. */
  readonly material: FamilyMaterials | undefined;

  /**
   * The fill for a part made of `material`: its tint when the theme has `materialTints` and names
   * one, otherwise `untinted` (default {@link body}) — exactly the fill the part had before tints
   * existed, so a theme without tints draws the same bytes. For a part a glyph fills with
   * something other than its body or basin (planting's `theme.lawn`; a bunk bed's mattress, drawn
   * in the body pen but made of the secondary material).
   */
  fillFor(material: FixtureMaterial | undefined, untinted?: string): string;

  /**
   * The colour a stroke of `weight` is drawn in: `thin` → {@link ink} (outline), `extraThin`
   * → {@link stroke} (detail). Every factory reads its stroke colour from here.
   */
  tone(weight: GlyphWeight): string;

  /** A closed, filled + stroked polygon. Prefer {@link path} for anything with a curve in it. */
  poly(pts: Point[], fill: string, weight?: GlyphWeight): void;
  /**
   * A closed region whose edges may be minor circular ARCS — the Scene `path` primitive. Build
   * the loop with {@link roundedRectPath}, {@link ovalPath} or {@link bulgeArc}; every arc edge
   * must be at most 120° (the `path` contract the backends rely on). One loop is one closed
   * shape; several loops draw as ONE node (holes by opposite winding, fill-rule nonzero).
   */
  path(loops: PathLoop | readonly PathLoop[], fill: string, weight?: GlyphWeight): void;
  /** Rounded outline, filled with the body material unless another fill is given. */
  rounded(rect: Rect, radius: number | CornerRadii, fill?: string): void;
  /** A rounded detail in the finer pen, unfilled by default. */
  roundedDetail(rect: Rect, radius: number | CornerRadii, fill?: string): void;
  /** Axis-aligned detail strokes, in the same point order as seg. */
  horizontal(y: number, x0: number, x1: number, dashed?: boolean): void;
  vertical(x: number, y0: number, y1: number, dashed?: boolean): void;
  /** A single straight segment. `dashed` names the line type AND its dash pattern. */
  seg(a: Point, b: Point, weight?: GlyphWeight, dashed?: boolean): void;
  /**
   * A small filled disc — a true `circle`, not a tessellated ring.
   *
   * **A bare `dot(c, r)` is DETAIL**: an `extraThin` edge and a fill in that edge's own tone, so
   * it is one solid disc in `furnitureStroke` — a drain, a knob, a tap, a flush button. A solid
   * disc carries far more ink than a line of the same colour, so at the outline ink it would
   * outshout the outline it sits inside. Pass `weight: "thin"` for a disc that IS outline (a
   * trunk, a post); the fill then defaults to the ink. Pass a fill (`g.body`) for a body with
   * an outline, e.g. a round seat.
   */
  dot(center: Point, r: number, fill?: string, weight?: GlyphWeight): void;
  /** An unfilled circle. */
  ring(center: Point, r: number, weight?: GlyphWeight): void;
  /**
   * A circular arc from `start` to `end` about `center`.
   *
   * **Minor arcs only (≤ 180°).** Every backend lowers a `ScenePrim` arc with the SVG
   * large-arc flag pinned to `0`, so a span over a half-turn would be drawn as its
   * complement — silently, and only in some exports. Draw a bigger sweep as two arcs.
   */
  arcSeg(center: Point, r: number, start: Point, end: Point, sweep: 0 | 1, weight?: GlyphWeight): void;
}

/** The `stroke-dasharray`, in mm, that `lineType: "dashed"` resolves to on the SVG ramp. */
export const dashedPattern = (sizes: RenderSizes): [number, number] => [sizes.thin * 6, sizes.thin * 4];

/** Count intervals at drawing precision (0.001 mm), so translating both endpoints
 * cannot lose a post to subtraction noise at half a pitch. Keep the raw length for placement. */
export function postIntervals(len: number, pitch: number, min: number, max: number): number {
  return clampCount(Math.round(len * 1000) / (pitch * 1000), min, max);
}

/** The most post divisions one railed edge is drawn with ({@link railRun} draws one more tick). */
export const MAX_RAIL_POSTS = 24;

/**
 * A railing along one edge `a`→`b`: two thin parallel lines (the balustrade) with post ticks across
 * them at a derived pitch. `n` is the edge's outward unit normal; the inner line runs `depth`
 * against it. `from`/`to` move the inner line's ends along the edge (positive shortens it, so two
 * railed edges meet in a clean corner instead of crossing; negative lengthens it, round a reflex
 * corner). Shared by a `balcony` and a railed `void` (moved verbatim from `outdoor.ts`).
 *
 * The pitch is a nominal 1200 mm clamped so a short edge still gets at least two posts and a long
 * one does not turn into a comb — derived from the edge's own length, never from the drawing's,
 * so two railings of the same size draw identically wherever they sit on the sheet.
 */
export function railRun(
  a: Point,
  b: Point,
  n: Readonly<Point>,
  depth: number,
  from: number,
  to: number,
  line: (p: [Point, Point]) => SceneNode,
): SceneNode[] {
  const len = distanceBetween(b, a);
  if (len <= 0) return [];
  const ux = (b.x - a.x) / len;
  const uy = (b.y - a.y) / len;
  const off = (d: number): [Point, Point] => [
    pointAt(a.x - n.x * d, a.y - n.y * d),
    pointAt(b.x - n.x * d, b.y - n.y * d),
  ];
  const [i0, i1] = off(depth);
  const inner: [Point, Point] = [pointAt(i0.x + ux * from, i0.y + uy * from), pointAt(i1.x - ux * to, i1.y - uy * to)];
  const nodes: SceneNode[] = [line(off(0)), line(from === 0 && to === 0 ? [i0, i1] : inner)];

  const posts = postIntervals(len, 1200, 2, MAX_RAIL_POSTS);
  for (let i = 0; i <= posts; i++) {
    const t = (len * i) / posts;
    const p0 = pointAt(a.x + ux * t, a.y + uy * t);
    const p1 = pointAt(p0.x - n.x * depth, p0.y - n.y * depth);
    nodes.push(line([p0, p1]));
  }
  return nodes;
}

/** An arrow head as a closed triangle: its `tip`, and the two corners `length` back along the unit
 *  `along` and `spread` either side of it. Built by exact reflection across `along`, so a symmetric
 *  arrow stays symmetric. */
export function arrowHead(tip: Point, along: Point, length: number, spread: number): Point[] {
  const bx = tip.x - along.x * length;
  const by = tip.y - along.y * length;
  const ax = -along.y * spread;
  const ay = along.x * spread;
  return [tip, pointAt(bx + ax, by + ay), pointAt(bx - ax, by - ay)];
}

/**
 * The symbol-ink mix, as an exact fraction `[p, q]`: the ink is `furnitureStroke` moved
 * `p/q` of the way toward `wallStroke`, per channel.
 *
 * 3/7 is the simplest fraction for which EVERY shipped light-or-dark theme's ink clears WCAG
 * 4.5:1 on its own `roomFill` (default #6c6864 at 5.29:1; `presentation`, the palest, at 4.62:1;
 * 2/5 and 5/12 leave `presentation` under 4.5). `test/glyph-lib.test.ts` measures it rather than
 * trusting this sentence. An odd denominator also means `(c·(q−p) + w·p) / q` can never land on
 * an exact half, so the rounding below has no tie to break.
 */
export const SYMBOL_INK_MIX: readonly [number, number] = [3, 7];

/**
 * A CSS hex colour as `[r, g, b]` bytes: `#rgb` or `#rrggbb`, either case, surrounding
 * whitespace ignored. Anything else — a named colour, `url(#…)`, `rgb(…)`, `#rrggbbaa`, an empty
 * string — is `null`, and the caller keeps the colour it was handed.
 */
export function parseHexColor(c: string): [number, number, number] | null {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(c.trim());
  if (!m) return null;
  const h = m[1]!;
  const full = h.length === 3 ? h.replace(/./g, (ch) => ch + ch) : h;
  const n = Number.parseInt(full, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** A hex colour as its opaque part and its two alpha digits, lowercase; any other string, and no digits. */
export function splitAlpha(c: string): [rgb: string, alpha: string] {
  const m = /^\s*#(?:([0-9a-f]{3})([0-9a-f])|([0-9a-f]{6})([0-9a-f]{2}))\s*$/i.exec(c);
  if (!m) return [c, ""];
  return [`#${m[1] ?? m[3]}`, (m[2] ? m[2] + m[2] : m[4]!).toLowerCase()];
}

/**
 * The derived symbol ink: `furnitureStroke` mixed toward `wallStroke` by {@link SYMBOL_INK_MIX},
 * per channel, in integers, as lowercase `#rrggbb`.
 *
 * Not a theme key on purpose: it follows whatever wall ink a theme has (dark and blueprint walls
 * are LIGHT, so their ink lightens), and a `style furniture { stroke "#c33" }` override stays in
 * the author's hue — mixing toward a neutral wall changes lightness and saturation, never hue.
 * A colour with alpha digits (`#rgba`, `#rrggbbaa`) mixes by its red, green and blue, and the ink
 * keeps the alpha digits of `furnitureStroke`: see-through furniture stays as see-through as it was
 * written, and see-through walls leave opaque furniture opaque.
 * If EITHER colour is not hex digits, or the walls' is wholly transparent (`#ffffff00`, which shows no
 * more colour than `transparent` does), the ink is `furnitureStroke` itself, unchanged: there
 * is nothing to mix, and a guess would put a colour on the page the author never named.
 */
export function symbolInk(furnitureStroke: string, wallStroke: string): string {
  const [fRgb, alpha] = splitAlpha(furnitureStroke);
  const f = parseHexColor(fRgb);
  const [wRgb, wallAlpha] = splitAlpha(wallStroke);
  const w = parseHexColor(wRgb);
  if (!f || !w || wallAlpha === "00") return furnitureStroke;
  const [p, q] = SYMBOL_INK_MIX;
  const hex = (i: 0 | 1 | 2): string =>
    Math.round((f[i] * (q - p) + w[i] * p) / q)
      .toString(16)
      .padStart(2, "0");
  return `#${hex(0)}${hex(1)}${hex(2)}${alpha}`;
}

/**
 * Build the drawing surface for one fixture symbol. `material` is the family's
 * ({@link import("./fixtures-glyphs.js").familyMaterials}); it changes a fill only on a theme with
 * `materialTints`, so on every other theme the surface is the one it always was.
 */
export function glyphCtx(theme: Theme, sizes: RenderSizes, material?: FamilyMaterials): GlyphCtx {
  const nodes: SceneNode[] = [];
  const stroke = theme.furnitureStroke;
  const ink = symbolInk(theme.furnitureStroke, theme.wallStroke);
  const tone = (w: GlyphWeight): string => (w === "thin" ? ink : stroke);
  const width = (w: GlyphWeight): number => weightWidth(w, sizes);
  // A tint table is an object or nothing: `CompileOptions.theme` is typed but not checked at run
  // time, so a `null` (or a stray string) there must read as "no tints", never throw.
  const raw: unknown = theme.materialTints;
  const tints =
    typeof raw === "object" && raw !== null ? (raw as Partial<Record<FixtureMaterial, unknown>>) : undefined;
  const tint = (m: FixtureMaterial | undefined, untinted: string): string => {
    if (tints === undefined || m === undefined || !Object.hasOwn(tints, m)) return untinted;
    const c = tints[m];
    return typeof c === "string" ? c : untinted;
  };
  const body = tint(material?.primary, theme.furnitureFill);

  const mark = (prim: ScenePrim, fill: string, weight: GlyphWeight): void => {
    nodes.push({
      layer: "furniture",
      prim,
      paint: { fill, stroke: tone(weight), width: width(weight) },
      lineWeight: weight,
    });
  };

  return {
    theme,
    sizes,
    nodes,
    stroke,
    ink,
    body,
    basin: tint(material?.secondary, theme.opening),
    blank: theme.opening,
    material,
    fillFor: (m, untinted = body) => tint(m, untinted),
    tone,

    poly(pts, fill, weight = "thin") {
      mark({ t: "polygon", pts }, fill, weight);
    },

    path(loops, fill, weight = "thin") {
      mark({ t: "path", loops: isLoopList(loops) ? [...loops] : [loops] }, fill, weight);
    },

    rounded(rect, radius, fill = body) {
      this.path(roundedRectPath(rect, radius), fill);
    },

    roundedDetail(rect, radius, fill = "none") {
      this.path(roundedRectPath(rect, radius), fill, "extraThin");
    },

    horizontal(y, x0, x1, dashed) {
      this.seg(pointAt(x0, y), pointAt(x1, y), "extraThin", dashed);
    },

    vertical(x, y0, y1, dashed) {
      this.seg(pointAt(x, y0), pointAt(x, y1), "extraThin", dashed);
    },

    seg(a, b, weight = "thin", dashed = false) {
      nodes.push({
        layer: "furniture",
        prim: { t: "line", a, b },
        paint: { stroke: tone(weight), width: width(weight), ...(dashed ? { dash: dashedPattern(sizes) } : {}) },
        lineWeight: weight,
        ...(dashed ? { lineType: "dashed" as const } : {}),
      });
    },

    dot(center, r, fill, weight = "extraThin") {
      mark({ t: "circle", center, r }, fill ?? tone(weight), weight);
    },

    ring(center, r, weight = "thin") {
      mark({ t: "circle", center, r }, "none", weight);
    },

    arcSeg(center, r, start, end, sweep, weight = "thin") {
      mark({ t: "arc", center, r, start, end, sweep }, "none", weight);
    },
  };
}

const isLoopList = (l: PathLoop | readonly PathLoop[]): l is readonly PathLoop[] => Array.isArray(l);

/** @deprecated The same ring as `rectRing` (`src/geometry/polygon.ts`); kept so the glyph modules' imports stay. */
export const rectPoly: (r: Rect) => Point[] = rectRing;

// ---------------------------------------------------------------------------
// Curves: closed `path` loops of straight edges and MINOR arcs of at most 120° each, drawn
// clockwise on the page (every arc's SVG sweep flag is 1). Closed-form — no trig, no sampling.

/** Per-corner radii, clockwise from the top-left: `[top-left, top-right, bottom-right, bottom-left]`. */
export type CornerRadii = readonly [number, number, number, number];

/**
 * A rectangle with TRUE circular corners — the curved successor of {@link roundedRectPoly}.
 *
 * `radius` is one radius for all four corners or one per corner ({@link CornerRadii}); each is
 * held to `[0, min(w, h) / 2]`, so a radius of half the short side gives a stadium (a pill) and
 * a negative, `NaN` or degenerate footprint gives the plain rectangle. A straight run that a
 * radius has used up is omitted rather than emitted at zero length. Every corner is a quarter
 * turn, so every arc is 90°.
 */
export function roundedRectPath(r: Rect, radius: number | CornerRadii): PathLoop {
  const lim = Math.min(r.w, r.h) / 2;
  const held = (v: number): number => {
    const c = clamp(v, 0, lim);
    return c > 0 ? c : 0;
  };
  const [tl, tr, br, bl] = (typeof radius === "number" ? [radius, radius, radius, radius] : radius).map(held) as [
    number,
    number,
    number,
    number,
  ];
  const x0 = r.x;
  const y0 = r.y;
  const x1 = r.x + r.w;
  const y1 = r.y + r.h;
  // Which straight runs exist is decided from the RADII and the extents alone — a run is
  // absent exactly when its two corner radii use the whole side — with sums, because IEEE
  // addition commutes and a mirror or a half-turn only swaps the two radii of a side. It is
  // never decided by comparing derived coordinates: `x1 - tr` and `x0 + tl` can differ by an
  // ulp, which once gave a stadium a zero-length edge on one side and not on its mirror image,
  // and so made a symmetric symbol read as handed (`glyph-chirality.ts`).
  const top = tl + tr !== r.w;
  const right = tr + br !== r.h;
  const bottom = br + bl !== r.w;
  const left = bl + tl !== r.h;
  const start: Point = pointAt(x0 + tl, y0);
  const edges: PathEdge[] = [];
  if (top) edges.push({ t: "line", to: pointAt(x1 - tr, y0) });
  if (tr > 0) edges.push({ t: "arc", to: pointAt(x1, y0 + tr), center: pointAt(x1 - tr, y0 + tr), r: tr, sweep: 1 });
  if (right) edges.push({ t: "line", to: pointAt(x1, y1 - br) });
  if (br > 0) edges.push({ t: "arc", to: pointAt(x1 - br, y1), center: pointAt(x1 - br, y1 - br), r: br, sweep: 1 });
  if (bottom) edges.push({ t: "line", to: pointAt(x0 + bl, y1) });
  if (bl > 0) edges.push({ t: "arc", to: pointAt(x0, y1 - bl), center: pointAt(x0 + bl, y1 - bl), r: bl, sweep: 1 });
  // The loop closes on `start` itself: through the top-left arc, or — with a sharp top-left
  // corner — through the left run, whose end `(x0, y0 + 0)` is `start`'s `(x0 + 0, y0)`.
  if (tl > 0) {
    if (left) edges.push({ t: "line", to: pointAt(x0, y0 + tl) });
    edges.push({ t: "arc", to: start, center: pointAt(x0 + tl, y0 + tl), r: tl, sweep: 1 });
  } else if (left || edges.length === 0) edges.push({ t: "line", to: start });
  return { start, edges };
}

/**
 * The six corners of a sofa or counter with a left return. Both leave the
 * reflex seam square. The sofa path begins before the top-left fillet,
 * the counter just after it. Keep that order even when fillets touch.
 */
export function roundedL(r: Rect, seam: Point, radius: number, begin: "entry" | "exit"): PathLoop {
  const right = r.x + r.w;
  const bottom = r.y + r.h;
  const pts = [
    pointAt(r.x, r.y),
    pointAt(right, r.y),
    pointAt(right, seam.y),
    seam,
    pointAt(seam.x, bottom),
    pointAt(r.x, bottom),
  ];
  const edges: PathEdge[] = [];
  let first = pts[0]!;
  let cur: Point | undefined;
  let closing: PathEdge | undefined;

  for (let i = 0; i < pts.length; i++) {
    const p = pts[(i + pts.length - 1) % pts.length]!;
    const v = pts[i]!;
    const q = pts[(i + 1) % pts.length]!;
    const lp = distanceBetween(v, p);
    const lq = distanceBetween(q, v);
    const ui = lp > 0 ? pointAt((v.x - p.x) / lp, (v.y - p.y) / lp) : pointAt(0, 0);
    const uo = lq > 0 ? pointAt((q.x - v.x) / lq, (q.y - v.y) / lq) : pointAt(0, 0);
    const rr = clamp(v === seam ? 0 : radius, 0, Math.min(lp, lq) / 2);
    const entry = pointAt(v.x - ui.x * rr, v.y - ui.y * rr);
    if (i === 0) first = entry;
    if (cur && (cur.x !== entry.x || cur.y !== entry.y)) edges.push({ t: "line", to: entry });
    cur = entry;
    if (rr > 0) {
      cur = translated(v, uo, rr);
      // Retain each symbol's order of operations for its fillet centre.
      const center =
        begin === "entry" ? translated(entry, uo, rr) : pointAt(v.x + (-ui.x + uo.x) * rr, v.y + (-ui.y + uo.y) * rr);
      const arc: PathEdge = {
        t: "arc",
        to: cur,
        center,
        r: rr,
        sweep: begin === "exit" || determinant(ui, uo) > 0 ? 1 : 0,
      };
      if (i === 0 && begin === "exit") closing = arc;
      else edges.push(arc);
    }
  }
  if (cur?.x !== first.x || cur.y !== first.y || (begin === "entry" && edges.length === 0))
    edges.push({ t: "line", to: first });
  if (closing) edges.push(closing);
  return { start: closing?.to ?? first, edges };
}

/** The flattest {@link ovalPath} drawn as a pure four-centre oval: semi-major ≤ 4 × semi-minor. */
const OVAL_MAX_ASPECT = 4;

/**
 * An axis-aligned OVAL of semi-axes `rx`, `ry` about `(cx, cy)`: the draughtsman's FOUR-CENTRE
 * construction — two small END arcs on the major axis and two large SIDE arcs on the minor
 * axis, each pair tangent to the other where they meet. It is what a drafted WC bowl, a basin
 * and a tub well are, and unlike {@link ellipsePoly} it is a curve, not a 24-gon.
 *
 * Closed form (no trig): with `A`/`B` the semi-major/minor axes, `L = hypot(A, B)` and
 * `s = (A − B) / L`, the end radius is `(1 − s)·L² / 2A` and the side radius `(1 + s)·L² / 2B`
 * — the classic "mark `A − B` off the chord" construction, solved. The junctions lie on the line
 * through both centres, direction `(B, A) / L`, which is what makes the curve tangent-continuous.
 *
 * Every arc is at most 90°: each end arc is emitted as two halves split at its vertex (the loop
 * STARTS at the +major vertex), and a side arc spans `180° − 2·atan(A / B)` ≤ 90°. A circle
 * (`rx == ry`) comes out as six arcs (45°, 90°, 45°, 45°, 90°, 45°).
 *
 * Past {@link OVAL_MAX_ASPECT} the four-centre side arcs would grow without bound (their radius
 * is `~A² / B`), so a flatter oval is the aspect-4 oval with STRAIGHT runs let in across its two
 * minor vertices — continuous at the boundary, radii bounded, still tangent everywhere. A
 * non-positive or `NaN` semi-axis gives a degenerate, finite diamond through the extremes.
 */
export function ovalPath(cx: number, cy: number, rx: number, ry: number): PathLoop {
  if (!(rx > 0 && ry > 0)) {
    const ax = rx > 0 ? rx : 0;
    const ay = ry > 0 ? ry : 0;
    const e: Point = pointAt(cx + ax, cy);
    return {
      start: e,
      edges: [
        { t: "line", to: pointAt(cx, cy + ay) },
        { t: "line", to: pointAt(cx - ax, cy) },
        { t: "line", to: pointAt(cx, cy - ay) },
        { t: "line", to: e },
      ],
    };
  }
  const horizontal = rx >= ry;
  const A = horizontal ? rx : ry;
  const B = horizontal ? ry : rx;
  // Local (u along the major axis, v along the minor) → page. For a vertical major axis it is a
  // quarter-turn, which preserves orientation, so every sweep stays 1 (clockwise on the page).
  const P = (u: number, v: number): Point => (horizontal ? pointAt(cx + u, cy + v) : pointAt(cx - v, cy + u));
  const A0 = A > B * OVAL_MAX_ASPECT ? B * OVAL_MAX_ASPECT : A;
  const d = A - A0; // the straight run each side of a minor vertex (0 for a pure oval)
  const L = Math.hypot(A0, B);
  const s = (A0 - B) / L;
  const r1 = ((1 - s) * L * L) / (2 * A0);
  const r2 = ((1 + s) * L * L) / (2 * B);
  const cu = B / L;
  const cv = A0 / L;
  const eu = A - r1; // |u| of the two end-arc centres
  const ju = eu + r1 * cu; // |u| of the four junctions
  const jv = r1 * cv; // |v| of the four junctions
  const arc = (u: number, v: number, centerU: number, centerV: number, rad: number): PathEdge => ({
    t: "arc",
    to: P(u, v),
    center: P(centerU, centerV),
    r: rad,
    sweep: 1,
  });
  // The side arc on the `sgn` side of the major axis (local v > 0 for +1), from the junction it
  // is entered at to the one it leaves by: one arc, or — past the aspect cap — two halves about a
  // straight run across the minor vertex. Its centre is on the FAR side of the major axis.
  const side = (sgn: 1 | -1): PathEdge[] => {
    const cvS = sgn * (B - r2); // the side arc's centre, on the far side of the major axis
    const fromU = sgn === 1 ? ju : -ju;
    if (d === 0) return [arc(-fromU, sgn * jv, 0, cvS, r2)];
    const m = sgn === 1 ? d : -d;
    return [arc(m, sgn * B, m, cvS, r2), { t: "line", to: P(-m, sgn * B) }, arc(-fromU, sgn * jv, -m, cvS, r2)];
  };
  return {
    start: P(A, 0),
    edges: [
      arc(ju, jv, eu, 0, r1),
      ...side(1),
      arc(-A, 0, -eu, 0, r1),
      arc(-ju, -jv, -eu, 0, r1),
      ...side(-1),
      arc(A, 0, eu, 0, r1),
    ],
  };
}

/**
 * Rise of a horizontal band centred across the footprint, or zero (a straight edge in
 * {@link bulgeArc}). DXF rounds ARC angles to four decimal degrees. At radius R the resulting
 * endpoint error is at most R × half a tick in radians. Keep that below the bow's own rise.
 * With half-chord c and rise h, R = (c² + h²) / (2h), so this limits c/h at any scale.
 *
 * Also leave room for the centre, even after a quarter-turn. The apex is within half the
 * depth of the footprint centre and the arc centre is another R away along that same axis.
 */
export function bandSagitta(r: Rect, chord: number, rise: number): number {
  const halfTick = (0.00005 * Math.PI) / 180;
  const extent = Math.max(Math.abs(r.x + r.w / 2), Math.abs(r.y + r.h / 2));
  const maxRadius = Math.min(rise / halfTick, MODEL_RANGE_MM - extent - r.h / 2);
  const c = chord / 2;
  return c * c + rise * rise <= 2 * rise * maxRadius ? rise : 0;
}

/**
 * The edge(s) of a circular BULGE from `from` to `to`: a minor arc whose apex stands `sagitta`
 * off the chord's midpoint. A POSITIVE sagitta bulges to the LEFT of the direction of travel as
 * seen on the page — OUTWARD on a loop drawn clockwise, which is how every builder here draws —
 * and a negative one bulges inward.
 *
 * `|sagitta|` is held to half the chord, so the arc is at most a semicircle; an arc over 120°
 * (`3·sag² > c²`, `c` the half-chord) is emitted as TWO edges split at its apex, so every edge
 * honours the `path` contract. A zero chord or zero sagitta is a straight edge. This is the
 * scallop of a tree canopy, the belly of a bowl, the crown of a cushion.
 */
export function bulgeArc(from: Point, to: Point, sagitta: number): PathEdge[] {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const len = Math.hypot(dx, dy);
  if (!(len > 0) || !(sagitta !== 0) || !Number.isFinite(sagitta)) return [{ t: "line", to }];
  const c = len / 2;
  const sag = sagitta > 0 ? Math.min(sagitta, c) : Math.max(sagitta, -c);
  const nx = dy / len;
  const ny = -dx / len;
  const mid = midpointOf(from, to);
  const apex = pointAt(mid.x + nx * sag, mid.y + ny * sag);
  const rad = (c * c + sag * sag) / (2 * Math.abs(sag));
  const k = sag > 0 ? rad : -rad;
  const center = pointAt(apex.x - nx * k, apex.y - ny * k);
  // A bulge to the left of travel turns clockwise on the page (SVG sweep 1), one to the right
  // counter-clockwise — read off the sign, never off a cross product, which is 0 for a
  // semicircle and would flip the bulge.
  const sweep: 0 | 1 = sag > 0 ? 1 : 0;
  if (3 * sag * sag > c * c) {
    return [
      { t: "arc", to: apex, center, r: rad, sweep },
      { t: "arc", to, center, r: rad, sweep },
    ];
  }
  return [{ t: "arc", to, center, r: rad, sweep }];
}

/** `arc` as `path` edges from its start, each at most 120° ({@link arcPieces}); the last ends on `arc.b`. */
export function arcEdges(arc: Arc): PathEdge[] {
  return arcPieces(arc).map((p) => ({ t: "arc", to: p.end, center: p.center, r: p.r, sweep: p.sweep }));
}

/** `arc` as open `arc` primitives, each at most 120° ({@link arcPieces}): one node per piece. */
export function arcPrims(arc: Arc): Extract<ScenePrim, { t: "arc" }>[] {
  return arcPieces(arc).map((p) => ({
    t: "arc",
    center: p.center,
    r: p.r,
    start: p.start,
    end: p.end,
    sweep: p.sweep,
  }));
}

/**
 * The annular sector an opening on a curved wall spans ({@link arcOpeningSpan}), between radii
 * `r0` and `r1` about the wall's centre: along `r0` from jamb to jamb, across, back
 * along `r1`, then home. The jambs are the span's own (the cut's), so a cover drawn with it
 * fills a single-arc cut. Wall lowering supplies compound covers from the joined cut. The ASCII backend reads this shape (arc edges, one line, arc edges, one
 * line) to carve the opening along its centreline.
 */
export function spanSectorLoop(span: ArcOpeningSpan, r0: number, r1: number, span1 = span): PathLoop {
  const out = spanArc(span, r0);
  const back = spanArc(span1, r1, true);
  return {
    start: out.a,
    edges: [...arcEdges(out), { t: "line", to: back.a }, ...arcEdges(back), { t: "line", to: out.a }],
  };
}

/**
 * The cover a door or cased opening emits on a CURVED wall: the cut's own annular sector at the
 * wall's half-extent ({@link spanSectorLoop}), where a straight wall's is its rectangle. Null on a
 * straight host, and where the joinery makes no annular cut (`openingCut`, `src/geometry/band.ts`).
 */
export function openingCover(
  seg: { arc?: Arc; thickness: number },
  at: Point,
  width: number,
  jambs?: JambForm,
): ScenePrim | null {
  const arc = seg.arc;
  const h = seg.thickness / 2;
  if (!arc || !(arc.r > h) || offCurve(seg, at) || !jambsFit(arc, width, seg.thickness, jambs)) return null;
  const on = (rho: number) => arcOpeningSpan(arc, at, width, jambHalf(arc, width, jambs, rho));
  return { t: "path", loops: [spanSectorLoop(on(arc.r + h), arc.r + h, arc.r - h, on(arc.r - h))] };
}

/**
 * Unpainted cover for both doors and cased openings. Joinery cuts through the
 * full wall, so the tangent rectangle stops at its faces. The ASCII backend
 * locates a passage from this primitive even though it leaves no visible ink.
 * An annotation always reads the tangent rectangle, including on a curved host.
 */
export function passageCover(
  seg: { arc?: Arc; thickness: number },
  { at, width, jambs }: { at: Point; width: number; jambs?: JambForm },
  d: Point,
  curved: boolean,
): ScenePrim {
  const sector = curved && openingCover(seg, at, width, jambs);
  if (sector) return sector;
  const n = normal(d);
  const h = seg.thickness / 2;
  const left = translated(at, d, -width / 2);
  const right = translated(at, d, width / 2);
  return {
    t: "polygon",
    pts: [translated(left, n, h), translated(right, n, h), translated(right, n, -h), translated(left, n, -h)],
  };
}

/**
 * `r` shrunk on all four sides by `frac × min(w, h)`.
 *
 * The inset is keyed to the SHORT side, not to each axis independently, so the border of a
 * long thin piece stays an even band instead of a wedge — which is what the bathtub's
 * hand-written `Math.min(r.w, r.h) * 0.14` was already doing.
 */
export function insetRect(r: Rect, frac: number): Rect {
  const d = Math.min(r.w, r.h) * frac;
  return rectangle(r.x + d, r.y + d, r.w - 2 * d, r.h - 2 * d);
}

/** `r` shrunk by absolute millimetre margins: `dx` on the left and right, `dy` top and bottom. */
export function insetRectXY(r: Rect, dx: number, dy: number): Rect {
  return rectangle(r.x + dx, r.y + dy, r.w - 2 * dx, r.h - 2 * dy);
}

/**
 * `r` shrunk by an independent FRACTION on each of the four sides.
 *
 * {@link insetRect} takes one fraction of the short side, which is right for a rim of even width
 * and wrong for a fixture whose border is uneven — a tub whose head rim carries the taps and is
 * nearly twice the foot. The four fractions are of the axis they shrink (`left`/`right` of `r.w`,
 * `top`/`bottom` of `r.h`); each pair must sum to under 1 for the result to have non-negative
 * extents.
 *
 * Note the units: this is the FRACTIONAL sibling of {@link insetRectXY}, which takes millimetres.
 * The arithmetic is kept exactly as the bath module first wrote it — `r.w * (1 - left - right)`
 * rather than `r.w - r.w*left - r.w*right`, which is a different float and would move bytes.
 */
export function insetRectSides(r: Rect, left: number, right: number, top: number, bottom: number): Rect {
  return rectangle(r.x + r.w * left, r.y + r.h * top, r.w * (1 - left - right), r.h * (1 - top - bottom));
}

/**
 * The short side of a footprint.
 *
 * Every corner radius, band width and inset in the glyph modules is keyed to this rather than to
 * each axis independently, so a long thin piece gets an even band instead of a wedge — the same
 * rule {@link insetRect} follows. All five domain modules had derived it, three of them inline.
 */
export const shortSide = (r: Rect): number => Math.min(r.w, r.h);

/** The centre of a rect. */
export const centerOf = (r: Rect): Point => pointAt(r.x + r.w / 2, r.y + r.h / 2);

/**
 * `v` held inside `[lo, hi]`, with `NaN` resolving to `lo`.
 *
 * Written as two `>` comparisons rather than `Math.min`/`Math.max` so a `NaN` — which a
 * degenerate footprint can produce upstream — lands on `lo` instead of propagating into a loop
 * bound or a coordinate. For every non-`NaN` input the two spellings agree exactly, which is why
 * folding the domain modules' three private copies onto this one moves no bytes.
 */
export function clamp(v: number, lo: number, hi: number): number {
  return v > hi ? hi : v > lo ? v : lo;
}

/**
 * A repeat count derived from an aspect ratio, rounded and clamped to `[lo, hi]`.
 *
 * The NaN guard is the whole reason this is a function, and it comes from {@link clamp}: a
 * zero-area footprint makes the aspect `0/0`, `Math.round(NaN)` is `NaN`, and that clamp lands
 * `NaN` on `lo` instead of passing it through to a loop bound. `Infinity` (a zero-HEIGHT
 * footprint) needs no special case — `Math.round(Infinity)` is `Infinity` and the clamp pins it
 * to `hi`, which is the right answer: an infinitely wide sofa gets the maximum number of
 * cushions. Moved here verbatim from `glyphs-living.ts` and `glyphs-misc.ts`, which each had it.
 */
export function clampCount(v: number, lo: number, hi: number): number {
  return clamp(Math.round(v), lo, hi);
}

/**
 * The point at `deg` (screen degrees: 0 = +x, 90 = +y, i.e. DOWN) and radius `rad` about `c`.
 *
 * Fixed-step polar points for the symbols that are radial by nature (the planting, the plant, a
 * parasol's ribs, a trampoline's springs); moved here verbatim from `glyphs-misc.ts` and
 * `glyphs-outdoor.ts`, which each had it.
 */
export function polar(c: Point, rad: number, deg: number): Point {
  const a = (deg * Math.PI) / 180;
  return pointAt(c.x + rad * Math.cos(a), c.y + rad * Math.sin(a));
}

/**
 * A closed SCALLOPED ring: `lobes` circular lobes round `c`, lobe `j` centred on bearing
 * `phase + j × 360 / lobes` and bulging out to `apex(j)` from the centre, consecutive lobes
 * meeting at cusps on the circle of radius `cusp`. Each lobe is a {@link bulgeArc} (split at its
 * apex when it passes 120°), so the outline is a true curve — a `path`, not a star polygon.
 *
 * Drawn clockwise from the cusp before lobe 0. With `lobes` a multiple of four, `phase` a
 * multiple of half a lobe and `apex` a function of `j mod 2`, the ring maps onto itself under
 * every quarter-turn and every mirror of the square (D4), which is what the planting families'
 * and the plant's `symmetric: true` claims. `phase` defaults to 0, the tree's.
 *
 * Moved here verbatim from `glyphs-outdoor.ts` (the tree, the shrub); `glyphs-misc.ts`'s plant
 * had a copy without the `phase` parameter, which is this function at `phase = 0` byte for byte
 * (adding `0` to a nonzero double is exact).
 */
export function scallopPath(c: Point, lobes: number, cusp: number, apex: (j: number) => number, phase = 0): PathLoop {
  const step = 360 / lobes;
  const cuspAt = (j: number): Point => polar(c, cusp, (j - 0.5) * step + phase);
  const start = cuspAt(0);
  const edges: PathEdge[] = [];
  const mid = cusp * Math.cos((step / 2) * (Math.PI / 180)); // the chord's distance from c
  for (let j = 0; j < lobes; j++) {
    const to = j === lobes - 1 ? start : cuspAt(j + 1);
    pushAll(edges, bulgeArc(j === 0 ? start : cuspAt(j), to, apex(j) - mid));
  }
  return { start, edges };
}

/**
 * Draw a dining chair `w` wide whose VISIBLE part is `vis` deep, centred at `c + off`, with its
 * backrest along the `back` edge. `tuck` is the fraction of the chair's FULL depth hidden under a
 * table in front of it (0 for a free-standing chair): the seat runs to the visible part's front
 * edge with square corners there, and every proportion is taken off the full depth so a tucked
 * chair and a free one have the same backrest.
 *
 * The chair is built ONCE, back-on-top about the origin, its left and right edges at exactly
 * `∓` the same half-widths (so it is its own mirror image by construction), and then placed by
 * an EXACT quarter-turn — a swap and a negation of the local coordinates, no rotation arithmetic
 * — added to the offset before the centre. A table's four sides are one chair, not four copies
 * that each took their own rounding path.
 *
 * The pilot dining chair, shared so a `meeting_table`'s chairs are a `dining_table`'s byte for
 * byte; moved here verbatim from `glyphs-living.ts` and `glyphs-misc.ts`, which each had it.
 */
export function chairAt(
  g: GlyphCtx,
  c: Point,
  off: Point,
  back: "top" | "right" | "bottom" | "left",
  w: number,
  vis: number,
  tuck: number,
): void {
  const full = vis / (1 - tuck);
  const from = g.nodes.length;
  const s = Math.min(w, full);
  const y0 = -vis / 2;
  // The seat: a rounded square, white (it is upholstered), set in from the sides and tucked
  // under the backrest; its front corners are square when it runs on under a table.
  const sr = s * 0.12;
  const sw = w * 0.44;
  const seatTop = y0 + full * 0.08;
  const seat: Rect = rectangle(-sw, seatTop, 2 * sw, vis / 2 - seatTop);
  g.rounded(seat, tuck > 0 ? [sr, sr, 0, 0] : sr, g.basin);
  // The backrest: a bar 12% of the full depth along the back edge, full width, pill-ended.
  const bar: Rect = rectangle(-w / 2, y0, w, full * 0.12);
  g.rounded(bar, bar.h / 2);
  const place = (p: Point): Point => {
    const q =
      back === "top"
        ? p
        : back === "right"
          ? pointAt(-p.y, p.x)
          : back === "bottom"
            ? pointAt(-p.x, -p.y)
            : pointAt(p.y, -p.x);
    return pointAt(c.x + (off.x + q.x), c.y + (off.y + q.y));
  };
  for (let i = from; i < g.nodes.length; i++) g.nodes[i] = mapSceneNode(g.nodes[i]!, place, false);
}

/** The side of a seat its sitter's back is to: the side a second seat would be pulled up on. */
export type SeatBack = "top" | "right" | "bottom" | "left";

/**
 * One chair a symbol places, as {@link chairAt}'s arguments. A seated family's layout function
 * (`diningChairs`, `meetingChairs`, `workstationChairs`, `receptionChair`) returns these from the
 * footprint alone: its drawer draws them ({@link drawChairs}) and the lint reads them
 * ({@link chairSeat}), so the two read one layout and the lint never runs a drawer.
 */
export interface ChairSpot {
  readonly c: Point;
  readonly off: Point;
  readonly back: SeatBack;
  readonly w: number;
  readonly vis: number;
  readonly tuck: number;
}

/** The chair-zone band of a seated table, as a fraction of the footprint's short side. */
export const CHAIR_BAND = 0.22;

/** The top of a dining, meeting or patio table with the footprint `r`: `r` less the chair-zone band on every side. */
export const seatedTop = (r: Rect): Rect => insetRect(r, CHAIR_BAND);

/** The spacing of a seated table's chairs along a side, in chair-zone bands. */
export const CHAIR_PITCH = 2.2;

/**
 * The fraction of a dining chair's depth that is tucked under the table top. Only the part in
 * front of the table edge is drawn, so a seat meets the top instead of floating beside it.
 */
export const CHAIR_TUCK = 0.3;

/** The chairs along the two long sides of `top`, each a `band` deep. Only the cap differs between the callers. */
export function sideChairs(r: Rect, top: Rect, band: number, maxPerSide: number): ChairSpot[] {
  const horizontal = r.w >= r.h;
  const runLen = horizontal ? top.w : top.h;
  const perSide = clampCount(runLen / (CHAIR_PITCH * band), 1, maxPerSide);
  // Every chair is placed by its centre's OFFSET from the footprint centre, and counterpart
  // chairs get exactly negated or swapped offsets: `along(n−1−i)` is `−along(i)` exactly (an
  // integer numerator negates), and the two sides of the table share one `±(half + vis/2)`. So
  // a mirror, a half-turn and — on a square — a quarter-turn carry each chair onto a chair
  // built from the very same numbers, not onto one that took a different rounding path.
  const spots: ChairSpot[] = [];
  for (let i = 0; i < perSide; i++) {
    pushAll(spots, chairPair(r, top, band, (runLen * (2 * i + 1 - perSide)) / (2 * perSide), horizontal));
  }
  return spots;
}

/** Two chairs across `top` from each other, `along` from its middle: above and below it, or left and right. */
export function chairPair(r: Rect, top: Rect, band: number, along: number, vertical: boolean): [ChairSpot, ChairSpot] {
  const vis = band * (1 - CHAIR_TUCK); // a chair is a band deep; this much shows
  const out = (vertical ? top.h : top.w) / 2 + vis / 2;
  const at = (o: number, back: SeatBack): ChairSpot => ({
    c: centerOf(r),
    off: vertical ? pointAt(along, o) : pointAt(o, along),
    back,
    w: band * 0.9,
    vis,
    tuck: CHAIR_TUCK,
  });
  return [at(-out, vertical ? "top" : "left"), at(out, vertical ? "bottom" : "right")];
}

/** A table's chairs: its long sides first, then one chair at either end. */
export function tableChairs(r: Rect, maxPerSide: number): ChairSpot[] {
  const band = shortSide(r) * CHAIR_BAND;
  const top = seatedTop(r);
  return [...sideChairs(r, top, band, maxPerSide), ...chairPair(r, top, band, 0, r.w < r.h)];
}

/** Draw each chair of a layout, in its order, with {@link chairAt}. */
export function drawChairs(g: GlyphCtx, spots: readonly ChairSpot[]): void {
  for (const s of spots) chairAt(g, s.c, s.off, s.back, s.w, s.vis, s.tuck);
}

/** A seat a symbol draws as part of itself: the box of its drawn mark in the frame the symbol is
 *  drawn in, and the side its sitter's back is to. */
export interface SeatMark {
  readonly rect: Rect;
  readonly back: SeatBack;
}

/**
 * A closed polygon drawn with a DASHED outline.
 *
 * {@link GlyphCtx} has a dashed `seg` but no dashed `poly`, and an overhead piece — a wall
 * cabinet above the cut plane — is dashed all the way round by convention. Sets `lineType` AND
 * `paint.dash` to the same pattern for the reason this module's header gives. Its stroke colour
 * follows its weight like every factory's ({@link GlyphCtx.tone}).
 */
export function dashedPoly(g: GlyphCtx, pts: Point[], fill: string, weight: GlyphWeight = "thin"): void {
  g.nodes.push({
    layer: "furniture",
    prim: { t: "polygon", pts },
    paint: { fill, stroke: g.tone(weight), width: weightWidth(weight, g.sizes), dash: dashedPattern(g.sizes) },
    lineWeight: weight,
    lineType: "dashed",
  });
}

/**
 * Map a scene node's geometry point by point — the one traversal behind a glyph's
 * quarter-turn (`furniture.ts`'s `rotateNode`) and its reflection (`glyph-chirality.ts`'s
 * `mirrorNode`), which differ only in the point map and in whether it is a reflection.
 *
 * Every POINT a primitive carries goes through `pointMap`; a length (`r`) is invariant and
 * text stays upright. `reversesOrientation` says the map is a reflection: a reflection
 * REVERSES orientation, so every `sweep` flag flips — on an `arc` prim and on a `path`'s arc
 * edges — because a curve drawn clockwise from `start` to `end` is drawn counter-clockwise
 * once mirrored; a rotation preserves orientation and leaves them alone. Point ORDER within
 * a polygon is left alone, which flips the winding under a reflection (nothing downstream
 * reads a furniture polygon's winding).
 *
 * The switch is **exhaustive with no `default`** on purpose — the same guard `pdf.ts`'s
 * `drawNode` carries. A new `ScenePrim` variant fails the typecheck here instead of being
 * silently passed through unmapped. A `hatch` is a declared non-case: its `angle` is
 * measured in PATTERN space, so mapping its loops without the pattern would shear the fill
 * off its own boundary; no fixture glyph emits one, so give a glyph a hatch and the angle
 * rule has to be written first.
 */
export function mapSceneNode(n: SceneNode, pointMap: (p: Point) => Point, reversesOrientation: boolean): SceneNode {
  const pm = pointMap;
  const flip = (s: 0 | 1): 0 | 1 => (s === 0 ? 1 : 0);
  const prim = n.prim;
  switch (prim.t) {
    case "polygon":
      return { ...n, prim: { ...prim, pts: prim.pts.map(pm) } };
    case "line":
      return { ...n, prim: { ...prim, a: pm(prim.a), b: pm(prim.b) } };
    case "text":
      return { ...n, prim: { ...prim, at: pm(prim.at) } };
    case "circle":
      return { ...n, prim: { ...prim, center: pm(prim.center) } };
    case "arc":
      return {
        ...n,
        prim: {
          ...prim,
          center: pm(prim.center),
          start: pm(prim.start),
          end: pm(prim.end),
          ...(reversesOrientation ? { sweep: flip(prim.sweep) } : {}),
        },
      };
    case "region":
      return { ...n, prim: { ...prim, loops: prim.loops.map((lp) => lp.map(pm)) } };
    case "path":
      return {
        ...n,
        prim: {
          ...prim,
          loops: prim.loops.map((lp) => ({
            start: pm(lp.start),
            edges: lp.edges.map((e) =>
              e.t === "line"
                ? { ...e, to: pm(e.to) }
                : {
                    ...e,
                    to: pm(e.to),
                    center: pm(e.center),
                    ...(reversesOrientation ? { sweep: flip(e.sweep) } : {}),
                  },
            ),
          })),
        },
      };
    case "hatch":
      return n;
  }
}
