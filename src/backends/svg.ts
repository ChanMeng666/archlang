/**
 * SVG backend — a pure serializer of the {@link Scene}.
 *
 * Each `ScenePrim` maps to one SVG element; attributes are emitted in a fixed
 * canonical order so the output is byte-identical to the original string-based
 * renderer (the golden-snapshot regression guard). Page chrome (background,
 * hatch `<pattern>` defs, north arrow, scale bar, title block) lives here — it is
 * SVG-specific framing, not element geometry. Deterministic: all numbers route
 * through {@link fmt}; all interpolated text is escaped via {@link xml}.
 */

import { difference, pointAt, translated } from "../algebra/coordinates.js";
import type { NorthDir, Point } from "../ast.js";
import type { CompileOptions } from "../types.js";
import type { LineType, Paint, PathLoop, RenderSizes, Scene, SceneNode } from "../scene.js";
import { AREA_BASIS_NOTE, RENDER_PASSES, layerOf, weightWidth } from "../scene.js";
import { boardsPattern, hatchPattern } from "../hatches.js";
import type { Theme } from "../theme.js";
import {
  areaNoteFooter,
  historicalNorth,
  layoutChrome,
  type ScaleBarBox,
  scaleBarLabel,
  type TitleBlockBox,
  titleRowLines,
} from "../chrome-layout.js";

/** Round to 2 decimals and strip trailing zeros — keeps output stable & compact. */
import { fmt2 as fmt, plainDigits } from "../num-format.js";
const pt = (p: Point): string => `${fmt(p.x)},${fmt(p.y)}`;

/** XML-escape a string for safe interpolation into SVG text/attributes — and drop
 *  the characters XML itself forbids (see `text-safe.ts`). Shared with the
 *  error-card backend and `sanitizeTheme` so every escaping site behaves alike. */
export { xmlText as xml } from "../text-safe.js";
import { xmlText as xml } from "../text-safe.js";
import { type Box, boxesMeet, emptyBox, grow, inkExtent, lineGaps, textBox, textLines } from "../text-layout.js";
import { type DrawRoom, MAX_DRAW_UNITS } from "../draw-budget.js";
import { OUTDOOR_LAYERS } from "../elements/outdoor.js";
import { segmentRectangle } from "../geometry.js";
import { CELL_WALK_READS, fillReads, GridIndex } from "../geometry/grid-index.js";
import { arcFromChord, arcPointAt, distPointToArc, fullCircleArc } from "../geometry/arc.js";
import { type EdgeLoop, loopBBox, loopWinding } from "../geometry/band.js";
import { arcParamSigned, lineCircleParams, lineLineParams } from "../geometry/intersect.js";
import {
  distPointToSegment,
  distToPolygonEdge,
  pointInPolygon,
  polygonsOverlap,
  VERTEX_EPS,
} from "../geometry/polygon.js";
import { fnv1aStream } from "../hash.js";
import { inkWidth } from "../text-metrics.js";
import { northBearingDeg } from "../algebra/d4.js";

/**
 * The most characters of a caller's `idPrefix` an id carries. The prefix is written into the
 * `<title>` and `<desc>` ids and twice per knock-out mask (its `id` and the `mask="url(#…)"` that
 * reads it), so an unbounded one multiplies the output by its own length. 64 is far past any
 * page's need. Layer groups and hatch patterns take no prefix: their ids are the same in every
 * drawing.
 */
const ACC_ID_PREFIX_MAX = 64;

/**
 * The `<title>`/`<desc>` id prefix for this compile: the caller's `idPrefix` reduced to
 * id-safe characters and to its first {@link ACC_ID_PREFIX_MAX} of them, else `"arch"`.
 * Whitespace is the reason this sanitises rather than
 * rejects — a prefix containing a space would split the `aria-labelledby` token list and
 * silently name the drawing nothing, and a rendering option must never fail a compile.
 */
function accIdPrefix(accessible: CompileOptions["accessible"]): string {
  if (typeof accessible !== "object" || accessible === null) return "arch";
  const cleaned = (accessible.idPrefix ?? "").replace(/[^A-Za-z0-9_-]/g, "").slice(0, ACC_ID_PREFIX_MAX);
  return cleaned === "" ? "arch" : cleaned;
}

/**
 * The accessible NAME of one plan element: the KIND first, then what the plan calls it,
 * then — for a fixture — the room it stands in. "Room Kitchen" · "Furniture bed, Kitchen"
 * · "Door".
 *
 * The kind leads because this string is read by someone who cannot see the drawing, where
 * a bare "Bed" among thirty controls says nothing about what sort of thing it is; and the
 * room trails a fixture because a family plan has four beds and the room is the half that
 * tells them apart. An element the language names nothing (every door, window and cased
 * opening) is announced by its kind alone — two doors on one plan legitimately share the
 * name "Door", which is what the drawing itself says about them.
 */
function a11yName(node: SceneNode): string {
  const word = cap(node.elementKind ?? "");
  // An AUTHORED label is repeated exactly as the author cased it — it is their words, and
  // "iMac corner" is not ours to retitle. A CATALOGUE word is the compiler's own, and this
  // string is a sentence someone hears, so it opens like one: "Furniture Bed, Bedroom".
  // `data-arch-label` still carries the raw `bed`, for a consumer that wants the token.
  const label =
    node.elementLabelDerived && node.elementLabel !== undefined ? cap(node.elementLabel) : node.elementLabel;
  // A room the plan never named answers to its position instead of to nothing, so a plan
  // with three unnamed rooms does not present three controls all called "Room".
  const named = label ?? (node.elementOrdinal !== undefined ? String(node.elementOrdinal) : undefined);
  const head = named === undefined ? word : word === "" ? named : `${word} ${named}`;
  return node.elementRoomLabel !== undefined ? `${head}, ${node.elementRoomLabel}` : head;
}

/** First letter upper-cased, the rest left exactly as it came. */
const cap = (s: string): string => (s === "" ? "" : s.charAt(0).toUpperCase() + s.slice(1));

/** Named line type → dash pattern in mm (undefined = solid). */
function dashPattern(t: LineType, sizes: RenderSizes): number[] | undefined {
  const u = sizes.thin;
  switch (t) {
    case "continuous":
      return undefined;
    case "dashed":
      return [u * 6, u * 4];
    case "center":
      return [u * 12, u * 3, u * 3, u * 3];
    case "hidden":
      return [u * 3, u * 3];
  }
}

/** Effective stroke width: from the named weight if set, else the raw paint width. */
function effWidth(node: SceneNode, sizes: RenderSizes): number {
  return node.lineWeight ? weightWidth(node.lineWeight, sizes) : (node.paint.width ?? 0);
}

/** Effective dash array: from the named line type if set, else the raw paint dash. The PDF dashes by it too. */
export function effDash(node: SceneNode, sizes: RenderSizes): number[] | undefined {
  if (node.lineType && node.lineType !== "continuous") return dashPattern(node.lineType, sizes);
  return node.paint.dash;
}

const dashAttr = (dash: number[] | undefined): string => (dash ? ` stroke-dasharray="${dash.map(fmt).join(" ")}"` : "");

/** Stroke attributes shared by `polygon`/`line` (omitted entirely when no stroke). */
function strokeAttrs(paint: Paint, width: number, dash: number[] | undefined): string {
  if (!paint.stroke) return "";
  let s = ` stroke="${paint.stroke}" stroke-width="${fmt(width)}"`;
  if (paint.linecap) s += ` stroke-linecap="${paint.linecap}"`;
  s += dashAttr(dash);
  return s;
}

/** Paint attributes for a `<path>` (region/arc), in the canonical attribute order. */
function pathPaint(paint: Paint, width: number, dash: number[] | undefined): string {
  let s = ` fill="${paint.fill ?? "none"}"`;
  if (paint.fillRule) s += ` fill-rule="${paint.fillRule}"`;
  if (paint.stroke) s += ` stroke="${paint.stroke}" stroke-width="${fmt(width)}"`;
  if (paint.linejoin) s += ` stroke-linejoin="${paint.linejoin}"`;
  if (paint.miterLimit !== undefined) s += ` stroke-miterlimit="${fmt(paint.miterLimit)}"`;
  s += dashAttr(dash);
  return s;
}

function regionPath(loops: Point[][]): string {
  return loops.map((loop) => "M " + loop.map(pt).join(" L ") + " Z").join(" ");
}

/**
 * The `d` of a `path` primitive — the curved generalisation of {@link regionPath}. Every
 * arc edge is a MINOR arc by the primitive's contract, so the large-arc flag is `0` here
 * exactly as it is for the `arc` primitive; `sweep` carries the direction.
 */
function loopsPath(loops: PathLoop[]): string {
  return loops
    .map(
      (l) =>
        `M ${pt(l.start)}` +
        l.edges
          .map((e) => (e.t === "line" ? ` L ${pt(e.to)}` : ` A ${fmt(e.r)} ${fmt(e.r)} 0 0 ${e.sweep} ${pt(e.to)}`))
          .join("") +
        " Z",
    )
    .join(" ");
}

/** Serialize one scene node to a single SVG element string. */
function serialize(node: SceneNode, sizes: RenderSizes): string {
  const { prim, paint } = node;
  const width = effWidth(node, sizes);
  const dash = effDash(node, sizes);
  switch (prim.t) {
    case "polygon":
      return `<polygon points="${prim.pts.map(pt).join(" ")}" fill="${paint.fill ?? "none"}"${strokeAttrs(paint, width, dash)}/>`;
    case "line":
      return `<line x1="${fmt(prim.a.x)}" y1="${fmt(prim.a.y)}" x2="${fmt(prim.b.x)}" y2="${fmt(prim.b.y)}" stroke="${paint.stroke ?? "none"}" stroke-width="${fmt(width)}"${paint.linecap ? ` stroke-linecap="${paint.linecap}"` : ""}${dashAttr(dash)}/>`;
    case "region":
      return `<path d="${regionPath(prim.loops)}"${pathPaint(paint, width, dash)}/>`;
    case "path":
      return `<path d="${loopsPath(prim.loops)}"${pathPaint(paint, width, dash)}/>`;
    case "hatch": {
      // Filled with the material `<pattern>` (its id encodes scale/angle); `paint`
      // already carries the `url(#…)` fill + nonzero rule, so this matches a region fill.
      if (prim.origin === undefined && (prim.zoom === undefined || prim.zoom === 1)) {
        return `<path d="${regionPath(prim.region)}"${pathPaint(paint, width, dash)}/>`;
      }
      // Re-framed (a legend swatch): a `userSpaceOnUse` pattern tiles from the origin of the
      // user space of the element that references it, so the region is carried INTO the
      // frame whose origin is `origin` and whose unit is `zoom`, and a transform carries it
      // back — the same ink on the page, the tile anchored and scaled for this region alone.
      const o = prim.origin ?? pointAt(0, 0);
      const z = prim.zoom ?? 1;
      const local = prim.region.map((loop) => loop.map((p) => pointAt((p.x - o.x) / z, (p.y - o.y) / z)));
      return `<path d="${regionPath(local)}" transform="translate(${fmt(o.x)} ${fmt(o.y)}) scale(${fmt(z)})"${pathPaint(paint, width, dash)}/>`;
    }
    case "arc":
      return `<path d="M ${pt(prim.start)} A ${fmt(prim.r)} ${fmt(prim.r)} 0 0 ${prim.sweep} ${pt(prim.end)}"${pathPaint(paint, width, dash)}/>`;
    case "circle":
      return `<circle cx="${fmt(prim.center.x)}" cy="${fmt(prim.center.y)}" r="${fmt(prim.r)}"${pathPaint(paint, width, dash)}/>`;
    case "text": {
      const weight = prim.weight !== undefined ? ` font-weight="${prim.weight}"` : "";
      const transform =
        prim.rotate !== undefined ? ` transform="rotate(${fmt(prim.rotate)} ${fmt(prim.at.x)} ${fmt(prim.at.y)})"` : "";
      // A wrapped name stays ONE `<text>` (one node an embedder can find, hide or restyle),
      // its lines as `<tspan>`s at absolute positions from `textLines` — the positions the
      // PDF and DXF backends draw at too. The spaces a break removed ride between the lines in
      // a `font-size="0"` tspan (card SR.15), so the element's text is the name ("Entrance Hall",
      // never "EntranceHall") while every glyph stands where it did: a visible space would
      // widen its line's text chunk and shift the anchored line by half a space.
      let body = xml(prim.value);
      if (prim.block) {
        const gaps = lineGaps(prim.value, prim.block.lines);
        const gap = (i: number) =>
          gaps?.[i] ? `<tspan font-size="0" xml:space="preserve">${xml(gaps[i]!)}</tspan>` : "";
        body = textLines(prim)
          .map((l, i) => `${gap(i)}<tspan x="${fmt(l.at.x)}" y="${fmt(l.at.y)}">${xml(l.value)}</tspan>`)
          .join("");
        body += gap(prim.block.lines.length);
      }
      return `<text x="${fmt(prim.at.x)}" y="${fmt(prim.at.y)}" font-size="${fmt(prim.size)}" fill="${paint.fill ?? "none"}" text-anchor="${prim.anchor}" dominant-baseline="${prim.baseline}"${weight}${transform}>${body}</text>`;
    }
  }
}

/** The word in a knock-out `<mask>`'s id ({@link knockoutMasks}): `arch-knockout-<hash>-0`, … */
export const KNOCKOUT_ID = "knockout";

/** The clear margin a knock-out keeps round each line of text, as a fraction of its font size. */
export const KNOCKOUT_MARGIN_EM = 0.2;

/**
 * The box one drawn line of a text takes on the sheet, grown by {@link KNOCKOUT_MARGIN_EM}: its drawn
 * width (`inkWidth`, the wider of the two faces the drawing is set in, glyph by glyph) by one em,
 * turned with the text about `prim.at`. A wrapped name's lines stand `pitch` apart ACROSS the text
 * (`textLines` lays them out unturned), so each line's offset from `at` is turned with it too; an
 * unturned text takes the line's own point exactly. Exported for the tests, which hold each hole to
 * the ink it clears.
 */
export function knockoutBox(
  prim: Extract<SceneNode["prim"], { t: "text" }>,
  line: { value: string; at: Point },
): Point[] {
  const m = prim.size * KNOCKOUT_MARGIN_EM;
  const w = inkWidth(line.value, prim.size);
  // The anchor's offset along the text, as `textBox` takes it.
  const shift = prim.anchor === "start" ? w / 2 : prim.anchor === "end" ? -w / 2 : 0;
  const hw = w / 2 + m;
  const hh = prim.size / 2 + m;
  if (prim.rotate === undefined || prim.rotate === 0) {
    const c = pointAt(line.at.x + shift, line.at.y);
    return [
      pointAt(c.x - hw, c.y - hh),
      pointAt(c.x + hw, c.y - hh),
      pointAt(c.x + hw, c.y + hh),
      pointAt(c.x - hw, c.y + hh),
    ];
  }
  const th = (prim.rotate * Math.PI) / 180;
  const u = pointAt(Math.cos(th), Math.sin(th));
  const v = pointAt(-u.y, u.x);
  const across = line.at.y - prim.at.y;
  const c = pointAt(prim.at.x + u.x * shift + v.x * across, prim.at.y + u.y * shift + v.y * across);
  const at = (a: number, b: number): Point => pointAt(c.x + u.x * a + v.x * b, c.y + u.y * a + v.y * b);
  return [at(-hw, -hh), at(hw, -hh), at(hw, hh), at(-hw, hh)];
}

/**
 * The most holes one knock-out mask holds. The corpus's largest is 14 (a ground surface under a
 * whole building holds every room's name and area); past this many lines of text standing in one
 * hatch the hatch is drawn whole, unmasked, as it was before the knock-out existed.
 */
export const KNOCKOUT_MAX_HOLES_PER_MASK = 256;

/**
 * The most holes one drawing's masks hold together (the corpus's largest is 44). A hole is one
 * `M … Z` of four points, under 130 bytes with every coordinate inside `MODEL_RANGE_MM` (at most
 * twelve characters each, sign and two decimals included), and a mask holds at least one hole and
 * adds under 300 bytes of its own besides the caller's id prefix (its frame, twice, and the rest of
 * its id), so this caps all the masks of a drawing under 1.8 MB plus 4096 prefixes whatever the
 * plan: a drawing whose texts stand in many hatches at once (rooms stacked on one another, each
 * hatch holding every label) cannot square its output. A hatch whose holes would pass the cap is
 * drawn whole; the masks already made stay.
 */
export const KNOCKOUT_MAX_HOLES = 4096;

/**
 * The most grid reads the knock-out may spend on one drawing (a count, never a time): one per cell a
 * hatch's box meets and one per anchor read from it. Once spent, the hatches not yet read are drawn
 * whole, so a hostile plan's mask build stays bounded whatever its shape.
 */
export const KNOCKOUT_MAX_WORK = 4_000_000;

/**
 * The knock-out of the floor and ground hatches (card SR7.37): for each floor-pass `hatch` node (a
 * room's `floor` pattern, a ground surface's hatch) that a text on the `labels` pass stands in (its
 * anchor inside the hatch's ring: a room's name and area figure, a ground surface's label, area and `DN`),
 * a `<mask>` that is white over the hatch and black over {@link knockoutBox} round every line of
 * those texts. The serializer draws that hatch through its mask, so the pattern stops short of the
 * text and the tint under it shows through.
 *
 * A mask acts on its own hatch alone, and a hatch is its ring filled with the pattern, so a
 * knock-out can only take pattern away, inside that ring: walls, fixtures, door swings and axes are
 * drawn on later passes, never through a mask, and a label set against a wall leaves the wall
 * whole. A drawing with no text in a hatch has no mask and is byte-identical to one without the
 * feature. The masks are `defs`, not Scene nodes (a `rect` and a `path` each), so the drawing
 * budget, which counts nodes, is unchanged.
 *
 * **Ids are the drawing's own.** Several drawings inlined in one HTML page share one id space, and
 * a `url(#…)` resolves to the first element of that id in the page, so two drawings that both said
 * `knockout-0` drew the second's hatch through the first's mask. Each id is `<prefix>-knockout-
 * <hash>-<n>`: the prefix is the one the `<title>`/`<desc>` ids take (`accIdPrefix`, `arch` unless
 * the caller names one), and the hash is FNV-1a over every mask's content in order, fed mask by mask
 * ({@link fnv1aStream}, so no string of all of them is ever built); two drawings share an id only
 * when they share every mask too. Pure and deterministic.
 *
 * **Bounded.** The text anchors are bucketed in a uniform grid over their own extent (about one
 * anchor a cell), and each hatch reads only the cells its ring's box meets (grown by `VERTEX_EPS`,
 * the tolerance `pointInPolygon` counts a point on the edge inside with), then tests those anchors
 * against the ring, in node order. Three counts bound the work and the output, each degrading to a
 * hatch drawn whole, never to an error: {@link KNOCKOUT_MAX_HOLES_PER_MASK},
 * {@link KNOCKOUT_MAX_HOLES} and {@link KNOCKOUT_MAX_WORK}.
 */
export function knockoutMasks(
  nodes: readonly SceneNode[],
  prefix: string,
): { defs: string; maskOf: Map<SceneNode, string> } {
  // The `DN` of a ground surface's steps is on another pass, with a stair's, but on the CAD layer of its ground hatch.
  const hatched = new Set(nodes.flatMap((n) => (n.layer === "floor" && n.prim.t === "hatch" ? [n.layerName] : [])));
  const texts = nodes.flatMap((n) =>
    n.prim.t === "text" && (n.layer === "labels" || (n.layerName !== undefined && hatched.has(n.layerName)))
      ? [n.prim]
      : [],
  );
  const maskOf = new Map<SceneNode, string>();
  if (texts.length === 0) return { defs: "", maskOf };
  // The anchors' grid: about one anchor per cell over the anchors' own extent.
  const span = emptyBox();
  for (const t of texts) grow(span, t.at);
  const cols = Math.max(1, Math.ceil(Math.sqrt(texts.length)));
  const cell = Math.max((span.maxX - span.minX) / cols, (span.maxY - span.minY) / cols, 1);
  const key = (i: number, j: number): string => `${i},${j}`;
  const cellOf = (v: number, lo: number): number => Math.floor((v - lo) / cell);
  const grid = new Map<string, number[]>();
  texts.forEach((t, i) => {
    const k = key(cellOf(t.at.x, span.minX), cellOf(t.at.y, span.minY));
    const bucket = grid.get(k);
    if (bucket) bucket.push(i);
    else grid.set(k, [i]);
  });
  const found: { node: SceneNode; frame: string; holes: string }[] = [];
  let holesUsed = 0;
  let work = 0;
  for (const n of nodes) {
    const hatch = n.prim;
    if (n.layer !== "floor" || hatch.t !== "hatch" || hatch.origin !== undefined || hatch.zoom !== undefined) continue;
    if (holesUsed >= KNOCKOUT_MAX_HOLES || work >= KNOCKOUT_MAX_WORK) break;
    const ring = emptyBox();
    for (const loop of hatch.region) for (const p of loop) grow(ring, p);
    // The ring's box grown by the edge tolerance: an anchor `pointInPolygon` counts as on the edge
    // may stand that far outside the box.
    const box = {
      minX: ring.minX - VERTEX_EPS,
      minY: ring.minY - VERTEX_EPS,
      maxX: ring.maxX + VERTEX_EPS,
      maxY: ring.maxY + VERTEX_EPS,
    };
    if (box.maxX < span.minX || box.minX > span.maxX || box.maxY < span.minY || box.minY > span.maxY) continue;
    // Inside the region as it is filled: every floor and ground hatch is one ring; an odd count
    // of containing loops reads a region with a hole the same way.
    const inside = (p: Point): boolean =>
      hatch.region.reduce((k, loop) => (pointInPolygon(p.x, p.y, loop) ? k + 1 : k), 0) % 2 === 1;
    const [i0, i1] = [
      cellOf(Math.max(box.minX, span.minX), span.minX),
      cellOf(Math.min(box.maxX, span.maxX), span.minX),
    ];
    const [j0, j1] = [
      cellOf(Math.max(box.minY, span.minY), span.minY),
      cellOf(Math.min(box.maxY, span.maxY), span.minY),
    ];
    // The anchors standing in this hatch, in node order; past the per-mask or the drawing's cap
    // (counted in drawn lines), or past the work budget, the hatch is drawn whole.
    const room = Math.min(KNOCKOUT_MAX_HOLES_PER_MASK, KNOCKOUT_MAX_HOLES - holesUsed);
    const hits: number[] = [];
    let lines = 0;
    let whole = false;
    scan: for (let i = i0; i <= i1; i++) {
      for (let j = j0; j <= j1; j++) {
        work += 1;
        for (const ti of grid.get(key(i, j)) ?? []) {
          work += 1;
          if (work > KNOCKOUT_MAX_WORK) {
            whole = true;
            break scan;
          }
          const at = texts[ti]!.at;
          if (at.x < box.minX || at.x > box.maxX || at.y < box.minY || at.y > box.maxY || !inside(at)) continue;
          hits.push(ti);
          lines += texts[ti]!.block?.lines.length ?? 1;
          if (lines > room) {
            whole = true;
            break scan;
          }
        }
      }
    }
    if (whole || hits.length === 0) continue;
    hits.sort((a, b) => a - b);
    const holes: string[] = [];
    for (const ti of hits) {
      const prim = texts[ti]!;
      for (const line of textLines(prim)) holes.push(`M ${knockoutBox(prim, line).map(pt).join(" L ")} Z`);
    }
    holesUsed += holes.length;
    const frame = `x="${fmt(ring.minX)}" y="${fmt(ring.minY)}" width="${fmt(ring.maxX - ring.minX)}" height="${fmt(ring.maxY - ring.minY)}"`;
    found.push({ node: n, frame, holes: holes.join(" ") });
  }
  if (found.length === 0) return { defs: "", maskOf };
  // The id's hash: FNV-1a over `frame|holes` of every mask, a newline between two, fed piece by piece.
  const h = fnv1aStream();
  found.forEach((f, i) => {
    if (i > 0) h.feed("\n");
    h.feed(f.frame);
    h.feed("|");
    h.feed(f.holes);
  });
  const hash = h.digest().replace(":", "-");
  const defs = found.map((f, i) => {
    const id = `${prefix}-${KNOCKOUT_ID}-${hash}-${i}`;
    maskOf.set(f.node, id);
    return `<mask id="${id}" maskUnits="userSpaceOnUse" ${f.frame}><rect ${f.frame} fill="#ffffff"/><path d="${f.holes}" fill="#000000"/></mask>`;
  });
  return { defs: defs.join(""), maskOf };
}

/** Plan mm → sheet mm at a scale denominator (the page's physical size). */
const sheetMm = (planMm: number, denom: number): number => planMm / denom;

interface LayerGroup {
  layer: string;
  elements: string[];
}

type GroundFill = {
  box: Box;
  at?: number;
  tested?: Box;
} & ({ ring: Point[] } | { curve: EdgeLoop });

/** Compare with the actual circle or arc path. Its hatch chords can miss a thin overlap.
 * Cut each ground edge at the floor boundary. Winding is constant between cuts.
 * If no ground edge enters the room, only a room enclosed by the ground can overlap.
 * A point on an arc before its first contact distinguishes that case from tangency.
 */
function meetsCurve(ring: Point[], curve: EdgeLoop, pay: (reads: number) => void): boolean {
  pay(ring.length + curve.length);
  const witness = curve.find((e) => e.t === "arc");
  let first = 1;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]!;
    const d = difference(ring[(i + 1) % ring.length]!, a);
    // At most two intersections per edge, plus the two ends.
    pay(2 + 8 * curve.length);
    const cuts = [0, 1];
    for (const e of curve) {
      if (e.t === "line") {
        const cut = lineLineParams(a, d, e.a, difference(e.b, e.a));
        if (cut && cut.u >= 0 && cut.u <= 1 && cut.s > 0 && cut.s < 1) cuts.push(cut.s);
      } else {
        for (const t of lineCircleParams(a, d, e.arc.center, e.arc.r)) {
          if (t < 0 || t > 1) continue;
          const u = arcParamSigned(e.arc, translated(a, d, t));
          if (u < 0 || u > 1) continue;
          if (e === witness && u > 0) first = Math.min(first, u);
          cuts.push(t);
        }
      }
    }
    pay(cuts.length * (1 + Math.ceil(Math.log2(cuts.length))));
    cuts.sort((a, b) => a - b);
    for (let j = 1; j < cuts.length; j++) {
      const lo = cuts[j - 1]!;
      const hi = cuts[j]!;
      if (lo === hi) continue;
      pay(8 * curve.length);
      const p = translated(a, d, (lo + hi) / 2);
      if (
        loopWinding(curve, p) &&
        curve.every((e) => (e.t === "line" ? distPointToSegment(p, e.a, e.b) : distPointToArc(p, e.arc)) > VERTEX_EPS)
      )
        return true;
    }
  }
  if (!witness) return false;
  pay(4 * ring.length);
  const p = arcPointAt(witness.arc, first / 2);
  return pointInPolygon(p.x, p.y, ring) && distToPolygonEdge(p, ring) > VERTEX_EPS;
}

/**
 * Plan only the exceptions to one group per layer, before emitting any SVG.
 * A blocker must be earlier in paint order but later in group order. Only the
 * opaque ground tints block. A new part follows the last outdoor floor, even when
 * a rail or a label from a later pass is what first needs it.
 */
function groundOrder({ nodes, sizes }: Scene, room: DrawRoom) {
  const moved = new Map<SceneNode, LayerGroup>();
  const extra: LayerGroup[] = [];
  const base = new Map<string, number>();
  const index = () => ({ bounds: emptyBox(), grid: new GridIndex<GroundFill>(4000, true) });
  // Reserve the original slots first. A new ground layer can appear after a split.
  const groups = OUTDOOR_LAYERS.map(index);
  const exhausted = Symbol();
  function pay(reads: number) {
    if (room.units < reads / 64) {
      room.units = 0;
      throw exhausted;
    }
    room.units -= reads / 64;
  }

  function extent(ring: Point[]) {
    pay(ring.length);
    const box = emptyBox();
    for (const p of ring) grow(box, p);
    return box;
  }

  function insert({ bounds, grid }: ReturnType<typeof index>, fill: GroundFill) {
    const { box } = fill;
    pay(2 + fillReads(box, grid.cellSize));
    grow(bounds, pointAt(box.minX, box.minY));
    grow(bounds, pointAt(box.maxX, box.maxY));
    grid.insert(box, fill);
  }

  function overlaps({ bounds, grid }: ReturnType<typeof index>, ring: Point[], box: Box, after = -1): boolean {
    if (!boxesMeet(bounds, box)) return false;
    if (!grid.takesFallback(box)) pay(grid.rangeCells(box) * CELL_WALK_READS);
    let hit = false;
    grid.forEachBucket(
      box,
      (bucket) => {
        if (hit) return;
        pay(bucket.length);
        hit = bucket.some((fill) => {
          if ((fill.at ?? 0) <= after || fill.tested === box || !boxesMeet(fill.box, box)) return false;
          fill.tested = box;
          if ("curve" in fill) return meetsCurve(ring, fill.curve, pay);
          // Ring scans, edge pairs and containment in both directions.
          const a = ring.length;
          const b = fill.ring.length;
          pay(4 * (a + b) + 5 * a * b);
          return polygonsOverlap(ring, fill.ring, VERTEX_EPS);
        });
      },
      pay,
    );
    return hit;
  }

  // Only the first proposed move needs to locate the insertion point.
  // If A-FLOR opens after the last outdoor group, no move can cross it.
  let lastOutdoor: string | undefined;
  let rooms: ReturnType<typeof index> | undefined;
  function locateFloors() {
    pay(nodes.length);
    const seen = new Set<string>();
    let firstRoom = nodes.length;
    let last = -1;
    for (let i = 0; i < nodes.length; i++) {
      const node = nodes[i]!;
      if (node.layer !== "floor") continue;
      const name = layerOf(node);
      if (name === "A-FLOR") firstRoom = Math.min(firstRoom, i);
      if (OUTDOOR_LAYERS.includes(name) && !seen.has(name)) {
        seen.add(name);
        lastOutdoor = name;
        last = i;
      }
    }
    if (firstRoom > last) return;
    pay(nodes.length - firstRoom);
    rooms = index();
    for (let at = firstRoom; at < nodes.length; at++) {
      const node = nodes[at]!;
      if (node.layer !== "floor" || layerOf(node) !== "A-FLOR") continue;
      const { prim } = node;
      if (prim.t === "polygon") {
        insert(rooms, { at, box: extent(prim.pts), ring: prim.pts });
      } else if (prim.t === "circle" || prim.t === "path") {
        // A room has one closed boundary. Its hatch duplicates the floor.
        pay(8 * (prim.t === "circle" ? 1 : prim.loops[0]!.edges.length));
        const curve: EdgeLoop = [];
        if (prim.t === "circle") curve.push({ t: "arc", arc: fullCircleArc(prim.center, prim.r) });
        else {
          let start = prim.loops[0]!.start;
          for (const e of prim.loops[0]!.edges) {
            // Scene paths split all sweeps into minor arcs.
            const arc = e.t === "arc" && arcFromChord(start, e.to, e.r, e.sweep ? "cw" : "ccw", false);
            curve.push(arc ? { t: "arc", arc } : { t: "line", a: start, b: e.to });
            start = e.to;
          }
        }
        insert(rooms, { at, box: loopBBox(curve), curve });
      }
    }
  }

  function covered(first: number, ring: Point[], box: Box): boolean {
    for (let i = groups.length - 1; i > first; i--) {
      pay(1);
      if (overlaps(groups[i]!, ring, box)) return true;
    }
    return false;
  }

  try {
    for (const pass of ["floor", "furniture", "labels"] as const) {
      pay(nodes.length);
      for (let i = 0; i < nodes.length; i++) {
        const node = nodes[i]!;
        if (node.layer !== pass) continue;
        const layer = layerOf(node);
        if (!OUTDOOR_LAYERS.includes(layer)) continue;
        pay(8);
        if (pass === "floor" && !base.has(layer)) base.set(layer, base.size);
        const first = base.get(layer);
        if (first === undefined) continue; // This layer already opens above every floor.
        const { prim, paint } = node;
        let ring: Point[];
        if (prim.t === "line") {
          // Butt caps. Half the pen can be inside a lawn even with the centre on its edge.
          ring = segmentRectangle(prim.a, prim.b, effWidth(node, sizes), [0, 0]);
        } else if (prim.t === "text") {
          pay(prim.value.length);
          ring = textBox(prim, inkExtent(prim).w).rect;
        } else if (prim.t === "polygon" && paint.fill !== "none") {
          ring = prim.pts;
        } else if (prim.t === "path") {
          // The soil hatch carries the tessellated contour of a curved band.
          const hatch = nodes[i + 1]?.prim;
          if (hatch?.t !== "hatch") continue;
          ring = hatch.region[0]!;
        } else if (prim.t === "hatch" || prim.t === "polygon") {
          // An outdoor tint, its pattern and its matching outline paint one
          // surface. Keep those together, including along a shared boundary.
          const part = moved.get(nodes[i - 1]!);
          if (part?.layer === layer) moved.set(node, part);
          continue;
        } else continue;

        const box = extent(ring);
        let target = first;
        // A retaining band also has a stroke on the tint itself.
        function touches(test: (r: Point[], b: Box) => boolean) {
          if (test(ring, box)) return true;
          if (!paint.stroke || prim.t === "line") return false;
          pay(8 * ring.length);
          return ring.some((p, j) => {
            const edge = segmentRectangle(p, ring[(j + 1) % ring.length]!, effWidth(node, sizes), [0, 0]);
            return test(edge, extent(edge));
          });
        }
        const hidden = touches((r, b) => covered(first, r, b));
        if (hidden && !lastOutdoor) locateFloors();
        // Leave a blocked patch in its original group and index it there.
        if (hidden && !(rooms && touches((r, b) => overlaps(rooms!, r, b, i)))) {
          let part = extra.at(-1);
          if (part?.layer !== layer) {
            pay(64);
            part = { layer, elements: [] };
            extra.push(part);
            groups.push(index());
          }
          moved.set(node, part);
          target = groups.length - 1;
        }
        // A retaining band is an annotation. It can move over paving, but
        // adding one must not regroup other marks such as balcony rails.
        if (pass === "floor" && prim.t === "polygon" && !paint.stroke) {
          insert(groups[target]!, { box, ring });
        }
      }
    }
    return { moved, extra, lastOutdoor };
  } catch (error) {
    // As for knockout masks, losing a refinement must not lose the drawing.
    // Discard the whole page's plan, including any parts already reserved.
    if (error !== exhausted) throw error;
    return undefined;
  }
}

// PNG serializes the compiled Scene again without a DrawRoom. Preserve a
// budget fallback without adding a field to public Scenes or keeping them alive.
const originalGroundOrder = new WeakSet<Scene>();

/** Serialize a {@link Scene}. */
export function renderSvg(scene: Scene, opts: CompileOptions = {}, room?: DrawRoom): string {
  const THEME = scene.theme;
  const sizes = scene.sizes;
  const b = scene.bounds;
  const refDim = sizes.refDim;
  const { thin, margin, hatchGap } = sizes;

  const drawW = b.maxX - b.minX;
  const drawH = b.maxY - b.minY;
  // Page chrome (scale bar + title block) is placed below the dimension band; the
  // per-side margins grow to fit chrome + dims (shared with scene-build + PDF).
  // `toScene` already computed this layout; fall back for hand-built Scenes.
  const chrome =
    scene.chrome ??
    layoutChrome({
      bounds: b,
      refDim,
      baseMargin: margin,
      nodes: scene.nodes,
      title: scene.title,
      scale: scene.scale,
      hasPaper: !!scene.sheet,
      areaNote: scene[AREA_BASIS_NOTE] !== undefined,
    });
  const m = chrome.margin;
  // The viewBox is always the PAGE in plan mm. Without a sheet that is the drawing plus
  // its grown margins (unchanged); with one it is the sheet's page rectangle, which the
  // drawing is centred on (`src/sheet.ts`).
  const page = scene.sheet?.page;
  const vbX = page ? page.x : b.minX - m.left;
  const vbY = page ? page.y : b.minY - m.top;
  const vbW = page ? page.w : drawW + m.left + m.right;
  const vbH = page ? page.h : drawH + m.top + m.bottom;

  const out: string[] = [];
  // Root size. An explicit `opts.width` always wins (a pixel box for an embedder). Else,
  // on a sheet, the root carries the TRUE paper size in millimetres — so the file prints
  // at its declared scale and a viewer opens it at sheet size. A plan with no `paper`
  // emits no width/height at all, exactly as before (byte-identical).
  const svgAttrs = opts.width
    ? `width="${fmt(opts.width)}" height="${fmt((opts.width * vbH) / vbW)}"`
    : scene.sheet
      ? `width="${fmt(sheetMm(scene.sheet.page.w, scene.sheet.denom))}mm" height="${fmt(sheetMm(scene.sheet.page.h, scene.sheet.denom))}mm"`
      : "";
  // Opt-in accessibility metadata (ADR 0007 pattern): a self-describing drawing for
  // assistive tech AND machine consumers. `role="img"` + `aria-labelledby` wire the
  // <title>/<desc> emitted just below to fixed, deterministic ids. Off by default →
  // no attributes, output byte-identical. (Inlining several accessible SVGs in one
  // HTML page would duplicate these ids; an embedder that does so should rewrite them.)
  //
  // The ids default to the historical `arch-title`/`arch-desc`; `accessible: { idPrefix }`
  // makes them per-drawing so a page showing several plans does not point every
  // `aria-labelledby` at the first one's title.
  const titleId = `${accIdPrefix(opts.accessible)}-title`;
  const descId = `${accIdPrefix(opts.accessible)}-desc`;
  const a11yAttrs = opts.accessible ? ` role="img" aria-labelledby="${titleId} ${descId}"` : "";
  out.push(
    `<svg xmlns="http://www.w3.org/2000/svg" xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape" ${svgAttrs} viewBox="${fmt(vbX)} ${fmt(vbY)} ${fmt(vbW)} ${fmt(vbH)}" font-family="${THEME.font}"${a11yAttrs}>`,
  );
  if (opts.accessible) {
    out.push(`<title id="${titleId}">${xml(scene.name)}</title>`);
    out.push(`<desc id="${descId}">${xml(scene.caption ?? "")}</desc>`);
  }

  // Defs: a hatch <pattern> for each distinct hatch spec in use (material + scale
  // + angle). The default spec (poché, scale 1, angle 0) keeps the bare "poche" id.
  const hatchCtx = { fmt, gap: hatchGap, thin, base: THEME.pocheBase, line: THEME.pocheHatch };
  const patterns =
    scene.hatches.map((h) => hatchPattern(h, hatchCtx)).join("") +
    (scene.boards ?? []).map((b) => boardsPattern(b, hatchCtx)).join("");
  // The knock-out (card SR7.37): a `<mask>` the floor and ground hatches under a label are drawn
  // through, so their pattern stops short of the text while every wall, fixture and swing drawn
  // above them stays whole. An axonometric draws no plan label, so it takes none.
  const knockout = scene.view ? null : knockoutMasks(scene.nodes, accIdPrefix(opts.accessible));
  out.push(`<defs>${patterns}${knockout?.defs ?? ""}</defs>`);

  // Background
  out.push(`<rect x="${fmt(vbX)}" y="${fmt(vbY)}" width="${fmt(vbW)}" height="${fmt(vbH)}" fill="${THEME.bg}"/>`);

  const groups: LayerGroup[] = [];
  const original = new Map<string, LayerGroup>();
  const order =
    scene.view || (!room && originalGroundOrder.has(scene))
      ? undefined
      : groundOrder(scene, room ?? { units: MAX_DRAW_UNITS });
  if (room && !order && !scene.view) originalGroundOrder.add(scene);
  // An axonometric's node order IS a painter's algorithm, far to near, so it goes into
  // ONE flat bucket instead — see the guard below.
  const flat: string[] = [];
  for (const pass of RENDER_PASSES) {
    for (const node of scene.nodes) {
      if (node.layer !== pass) continue;
      const lyr = layerOf(node);
      let bucket = flat;
      if (!scene.view) {
        let group = original.get(lyr);
        if (!group) {
          group = { layer: lyr, elements: [] };
          groups.push(group);
          original.set(lyr, group);
          if (lyr === order?.lastOutdoor) for (const part of order.extra) groups.push(part);
        }
        bucket = (order?.moved.get(node) ?? group).elements;
      }
      let el = serialize(node, sizes);
      const mask = knockout?.maskOf.get(node);
      if (mask !== undefined) el = el.replace(/\/>$/, ` mask="url(#${mask})"/>`);
      // Opt-in editor affordance: stamp the source byte-span onto the element so a
      // tool can map a clicked primitive back to its source (ADR 0007). Off by
      // default → shipped SVGs are byte-identical to the un-annotated output.
      if (opts.annotate) {
        const attrs: string[] = [];
        if (node.span) attrs.push(`data-span="${node.span.start}:${node.span.end}"`);
        if (node.elementId !== undefined) {
          attrs.push(`data-arch-id="${xml(node.elementId)}" data-arch-kind="${xml(node.elementKind ?? "")}"`);
          // The element's human name, and the ONE shape that stands for it. Both are
          // plain data an embedder can key off without a second model of the drawing
          // (which is how a consumer's "the polygon, else the first non-text node"
          // guess drifts from what the compiler actually drew).
          if (node.elementLabel !== undefined) attrs.push(`data-arch-label="${xml(node.elementLabel)}"`);
          if (node.elementPrimary) attrs.push(`data-arch-primary=""`);
          // …and, with `accessible` as well, the attributes that make that shape a
          // CONTROL. `tabindex="-1"` is deliberate: the drawing is a roving tabstop
          // group, so the embedder promotes exactly one node to `0` — emitting `0` on
          // every element here would put a hundred tab stops in one page.
          if (opts.accessible) {
            if (node.elementPrimary) {
              attrs.push(`role="button" tabindex="-1" aria-label="${xml(a11yName(node))}"`);
            } else if (node.prim.t === "text") {
              // A drawn label repeats a name its primary node already carries; hidden,
              // it is announced once instead of twice. Never the primary node itself.
              attrs.push(`aria-hidden="true"`);
            }
          }
        }
        // The figure of a `dims auto` dimension belongs to no element, so nothing above named it:
        // a reader met a bare `3400`. It is read as a length with its unit instead
        // (`SceneNode.spoken`, `Dimension 3400 millimetres`; not which span it measures), as one
        // image whose text alternative that is, so the digits are not read a second time.
        if (opts.accessible && node.spoken) attrs.push(`role="img" aria-label="${xml(node.spoken)}"`);
        // A FUNCTION replacement, never a replacement STRING. `String.replace` reads `$&`,
        // `$'`, `` $` `` and `$1` inside a replacement string as substitution patterns, and
        // these attribute values carry author text: a room labelled `$&` spliced the literal
        // `<polygon` back into its own `data-arch-label`, and `$'` would have spliced in the
        // rest of the element — raw quotes and all — which is an attribute breakout. The
        // hazard was unreachable while the only stamped values were digits and identifiers;
        // `data-arch-label` is the first one that can be any string the author wrote.
        // `test/escape-fuzz.test.ts` found it and now pins it.
        if (attrs.length > 0) el = el.replace(/^<[a-z]+/, (tag) => `${tag} ${attrs.join(" ")}`);
      }
      bucket.push(el);
    }
  }
  if (scene.view) {
    // **The layer grouping RE-ORDERS nodes within a pass**, and an axonometric cannot
    // survive that: its node order IS a painter's algorithm, far to near, and bucketing
    // it into one `<g>` per CAD layer draws every floor plate, then every wall, then all
    // the glazing — so a floor is painted over the near wall standing on it. (That is not
    // hypothetical: it is what this view drew before the guard, and the picture read as
    // an open box.) So a view emits one group, in collection order. The per-node
    // `layerName` still reaches the DXF export, which has no order to lose.
    out.push(`<g id="V-3D" inkscape:groupmode="layer" inkscape:label="V-3D">`);
    for (const el of flat) out.push(el); // a loop: spreading a whole layer overflows the stack
    out.push("</g>");
  } else {
    const parts = new Map<string, number>();
    for (const { layer, elements } of groups) {
      let part = (parts.get(layer) ?? 0) + 1;
      // A plugin may already own a numbered name. Each skipped name belongs
      // to a distinct group, and this layer never tests the same number twice.
      while (part > 1 && original.has(`${layer}-${part}`)) part++;
      parts.set(layer, part);
      const id = part === 1 ? layer : `${layer}-${part}`;
      out.push(`<g id="${id}" inkscape:groupmode="layer" inkscape:label="${layer}">`);
      for (const el of elements) out.push(el);
      out.push("</g>");
    }
  }

  // Plan-level annotations (after element passes): north, scale bar, title block.
  //
  // All three are PLAN chrome, and all three would be false on an axonometric: an arrow
  // points at a compass direction on a drawing whose plan has been turned, a scale bar
  // measures an axis the projection foreshortens, and a title block makes a drawing look
  // issuable — which an illustrative view must never do. `Scene.view` is set only by
  // `toIso`, so every plan drawing takes the branch it always has.
  if (!scene.view) {
    if (!scene.northHidden) {
      // Where `toScene` placed it (`ChromeLayout.north`); a hand-built Scene draws it where it always stood.
      const at = chrome.north ?? historicalNorth(b, margin, refDim);
      out.push(northArrow(scene.north, at, THEME, scene.northLabel ?? "N"));
    }
    if (!chrome.scaleBar.hidden) out.push(scaleBar(chrome.scaleBar, thin, THEME));
    const tb = titleBlock(chrome.titleBlock, thin, THEME);
    if (tb) out.push(tb);
    const note = areaNoteFooter(scene, m);
    if (note) {
      out.push(
        `<text x="${fmt(note.x)}" y="${fmt(note.y)}" font-size="${fmt(note.size)}" fill="${THEME.annotation}" dominant-baseline="central">${xml(note.value)}</text>`,
      );
    }
  }

  out.push("</svg>");
  return out.join("\n");
}

function northArrow(
  north: NorthDir,
  at: { cx: number; cy: number; r: number; fs: number },
  THEME: Theme,
  word: string,
): string {
  const { cx, cy, r, fs } = at;
  const deg = northBearingDeg(north);
  // Triangle points "up" before rotation; only the arrow rotates — the "N"
  // label stays upright at the pointing end so it always reads correctly.
  const tri = `${fmt(cx)},${fmt(cy - r)} ${fmt(cx - r * 0.5)},${fmt(cy + r * 0.6)} ${fmt(cx)},${fmt(cy + r * 0.25)} ${fmt(cx + r * 0.5)},${fmt(cy + r * 0.6)}`;
  const rad = (deg * Math.PI) / 180;
  // North screen vector (rotate the "up" vector (0,-1) clockwise by deg).
  const nx = Math.sin(rad);
  const ny = -Math.cos(rad);
  const lx = cx + nx * (r + fs * 0.8);
  const ly = cy + ny * (r + fs * 0.8);
  return (
    `<g>` +
    `<polygon points="${tri}" fill="${THEME.annotation}" transform="rotate(${plainDigits(deg)} ${fmt(cx)} ${fmt(cy)})"/>` +
    `<text x="${fmt(lx)}" y="${fmt(ly)}" font-size="${fmt(fs)}" fill="${THEME.annotation}" text-anchor="middle" dominant-baseline="central">${xml(word)}</text>` +
    `</g>`
  );
}

function scaleBar(s: ScaleBarBox, thin: number, THEME: Theme): string {
  const { x0, y0, barLen, hgt, fs } = s;
  const parts: string[] = [];
  const half = barLen / 2;
  // two-segment alternating bar
  parts.push(
    `<rect x="${fmt(x0)}" y="${fmt(y0)}" width="${fmt(half)}" height="${fmt(hgt)}" fill="${THEME.annotation}"/>`,
  );
  parts.push(
    `<rect x="${fmt(x0 + half)}" y="${fmt(y0)}" width="${fmt(half)}" height="${fmt(hgt)}" fill="none" stroke="${THEME.annotation}" stroke-width="${fmt(thin)}"/>`,
  );
  parts.push(
    `<text x="${fmt(x0)}" y="${fmt(y0 + hgt + fs)}" font-size="${fmt(fs)}" fill="${THEME.annotation}" text-anchor="start" dominant-baseline="central">0</text>`,
  );
  parts.push(
    `<text x="${fmt(x0 + barLen)}" y="${fmt(y0 + hgt + fs)}" font-size="${fmt(fs)}" fill="${THEME.annotation}" text-anchor="middle" dominant-baseline="central">${scaleBarLabel(s)}</text>`,
  );
  return `<g>${parts.join("")}</g>`;
}

function titleBlock(tb: TitleBlockBox | null, thin: number, THEME: Theme): string | null {
  if (!tb) return null;
  const { x0, y0, w: boxW, h: boxH, rowH, fs, pad, rows } = tb;
  const parts: string[] = [];
  parts.push(
    `<rect x="${fmt(x0)}" y="${fmt(y0)}" width="${fmt(boxW)}" height="${fmt(boxH)}" fill="none" stroke="${THEME.annotation}" stroke-width="${fmt(thin)}"/>`,
  );
  rows.forEach((ln, i) => {
    const ly = titleRowLines(tb, i);
    parts.push(
      `<text x="${fmt(x0 + pad)}" y="${fmt(ly.caption)}" font-size="${fmt(fs * 0.8)}" fill="${THEME.annotationMuted}" dominant-baseline="central">${xml(ln.k)}</text>`,
    );
    parts.push(
      `<text x="${fmt(x0 + boxW - pad)}" y="${fmt(ly.value)}" font-size="${fmt(fs)}" fill="${THEME.annotation}" text-anchor="end" dominant-baseline="central">${xml(ln.v)}</text>`,
    );
    if (i > 0)
      parts.push(
        `<line x1="${fmt(x0)}" y1="${fmt(y0 + rowH * i)}" x2="${fmt(x0 + boxW)}" y2="${fmt(y0 + rowH * i)}" stroke="${THEME.annotation}" stroke-width="${fmt(thin * 0.5)}"/>`,
      );
  });
  return `<g>${parts.join("")}</g>`;
}
