/**
 * PDF export backend — a **true vector** serializer of the {@link Scene}.
 *
 * Walks the Scene's positioned primitives into pdfkit drawing ops, so strokes
 * are real vector paths and text is selectable (no SVG rasterization round-trip).
 * Text is drawn with the SAME bundled Unicode font the PNG backend embeds
 * (Roboto) via `doc.registerFont`, so the two Node-only backends agree and labels
 * outside Windows-1252 survive; pdfkit's standard-14 Helvetica fallback
 * (`/Encoding /WinAnsiEncoding`) silently dropped or remapped them.
 * `pdfkit` is an OPTIONAL dependency, lazy-`import()`ed so the zero-dep core never
 * hard-requires it; a clear error is thrown if it is absent. Async, NOT part of `compile()`. In
 * Node it imports pdfkit and reads the font from disk; a browser passes both in (`PdfOptions.host`)
 * and this module then touches no Node API. Build a Scene with `toScene(ir)` or `compile().scene`. The latter
 * is the guarded route: `compile()` refuses a drawing past the drawing budget
 * (`E_DRAWING_LIMIT`) before building the Scene, and `toScene()` on a resolved IR does not.
 *
 * Coordinates: ArchLang is mm, top-left origin, +y down — pdfkit's user space is
 * the same orientation, so we map the viewBox by translating by its top-left and
 * treat 1mm as 1pt (as the previous SVG-based exporter did with `assumePt`).
 *
 * Page chrome (north arrow, scale bar, title block) is drawn with PDF-native
 * helpers to keep parity with the SVG output. This duplicates the chrome geometry
 * (also in `backends/svg.ts`) — a deliberate, bounded cost until chrome itself
 * moves into the Scene in a later phase. A `hatch` is the same multi-loop nonzero path a
 * `region` is, so both share one `case` in {@link drawNode}. Three kinds of hatch draw the very
 * pattern the SVG `<defs>` carries, as a PDF tiling pattern read back from the same builder
 * (`hatchPattern`, `src/hatches.ts`; {@link patternCell}): every hatch on the `floor` pass (an
 * `outdoor` surface's pattern over its tint, a room's `floor` over its fill or wash, card RM9.122
 * (1)), stopped short of the labels in it as the SVG's knock-out stops it ({@link knockoutMasks}),
 * and every legend swatch, re-framed as the SVG frames it (card RM9.114 (2): at 1:500 the flat
 * stand-in made the paving, poché and tarmac swatches one colour), and the walls' fills of a page
 * with a hatched wall whose material, scale or angle is not the default (card RM9.1070,
 * {@link wallPatterns}). Every other pattern (the walls of any other page) keeps a flat stand-in: `fillColor` collapses
 * the `url(#…)` ref to {@link Theme.pocheBase}, except where `tintUnderPattern` (`src/sheet-table-nodes.ts`) names a colour underneath, which then
 * shows with no fill over it.
 * The `wallFill` layer is exactly one `hatch` primitive, so a switch with no `hatch`
 * case draws every wall hollow; the `default` below is an exhaustiveness guard so a
 * new `ScenePrim` cannot be dropped that silent way.
 *
 * **Output is byte-reproducible.** pdfkit defaults `info.CreationDate` to
 * `new Date()` and derives the trailer `/ID` as an MD5 over the whole info dict, so
 * a stock document differs between two renders of the same Scene — which contradicts
 * this project's central determinism guarantee and made PDF the one shipped format
 * without it. A PDF derived entirely from source text carries no information in a
 * wall-clock stamp that the source does not already carry, so {@link toPdf} passes a
 * fixed {@link PDF_EPOCH_MS} instead and both fields become constant. `Producer` and
 * `Creator` are pdfkit's own literal `PDFKit` strings and there is no `ModDate`, so
 * `CreationDate` was the only variable input. Note this is a CONSTANT, not a clock
 * read: `src/` outside the CLI may not read the time (the `World` seam exists for
 * that), which is also why `SOURCE_DATE_EPOCH` is deliberately not honoured here.
 */

import type { Point } from "../ast.js";
import type { Bounds } from "../geometry.js";
import type { Paint, PathLoop, Scene, SceneNode } from "../scene.js";
import { AREA_BASIS_NOTE, RENDER_PASSES } from "../scene.js";
import { hslToHex, type Theme } from "../theme.js";
import {
  areaNoteFooter,
  historicalNorth,
  northWordAt,
  layoutChrome,
  scaleBarLabel,
  type TitleRow,
  type TitleBlockBox,
  titleRowStacks,
  titleRowLines,
  titleRows,
} from "../chrome-layout.js";
import { plainText } from "../text-safe.js";
import { clusterCut } from "../text-metrics.js";
import { placedLines } from "./text-lines.js";
import { northBearingDeg } from "../algebra/d4.js";
import { BUNDLED_FONT_FAMILY, type FontPlan, bundledFontPath, glyphDiagnostics, planFonts } from "../backends/font.js";
import { diag } from "../diag.js";
import { importPdfkit } from "../optional-import.js";
import type { Diagnostic } from "../diagnostics.js";
import { tintUnderPattern } from "../sheet-table-nodes.js";
import { isGroundSurfacePattern } from "./ground-pattern.js";
import {
  DEFAULT_MATERIAL,
  hatchId,
  hatchPattern,
  type HatchSpec,
  hatchTileSize,
  MAX_HATCH_SEGMENTS,
  META,
  patternId,
} from "../hatches.js";
import { fmt2, fmt4, fmtMessage, outOfRangeDiagnostic } from "../num-format.js";
import { effDash, knockoutMasks, renderSvg } from "../backends/svg.js";
import { SHEET_WORDS } from "../sheet-text.js";
import { HEADROOM_LAYER } from "../overlays/headroom.js";
import { WOFLV_TABLE_LAYER } from "../overlays/woflv-table.js";

/* eslint-disable @typescript-eslint/no-explicit-any */

/** PostScript points per millimetre (72 dpi ÷ 25.4 mm/in) — the true-page-size factor. */
const PT_PER_MM = 72 / 25.4;

/** The longest side of a PDF page, in points (200 inches): ISO 32000-1 Annex C, and Acrobat's own limit. */
const MAX_PAGE_PT = 14_400;

/**
 * The fixed `Info /CreationDate` every ArchLang PDF carries, in epoch milliseconds —
 * the Unix epoch, written as `(D:19700101000000Z)`.
 *
 * Deliberately a SENTINEL rather than a plausible-looking date. The output is a pure
 * function of the source, so there is no honest creation instant to report; a reader
 * who opens the document properties and sees 1970-01-01 — two decades before the PDF
 * format existed — reads it correctly as "this field is not a timestamp". A date that
 * merely looked real (a release date, say) would be worse than useless: it would be
 * believed. It is also the epoch the reproducible-builds convention converges on.
 */
const PDF_EPOCH_MS = 0;

/** A paint with the dash the node is drawn with (`effDash`: any even number of lengths, where a paint's own is a pair). */
type DashedPaint = Omit<Paint, "dash"> & { dash?: readonly number[] };

/** Degrees in one unit of a CSS angle; a bare number is degrees. */
const ANGLES: Record<string, number> = { "": 1, deg: 1, grad: 0.9, rad: 180 / Math.PI, turn: 360 };

const byteHex = (n: number): string =>
  Math.round(Math.min(255, Math.max(0, n)))
    .toString(16)
    .padStart(2, "0");

/** A number and its unit. It can be read in one way only, which keeps the work bounded. */
const COLOUR_ARG = String.raw`([-+]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[-+]?\d+)?)(%|deg|grad|rad|turn)?`;
/** The two ways CSS writes a colour function: commas throughout, or spaces with the alpha after a `/`. */
const COLOUR_CALLS = [
  [String.raw`\s*,\s*`, String.raw`\s*,\s*`],
  [String.raw`\s+`, String.raw`\s*/\s*`],
].map(
  ([gap, alpha]) =>
    new RegExp(
      String.raw`^(rgb|hsl)a?\(\s*${[COLOUR_ARG, COLOUR_ARG, COLOUR_ARG].join(gap)}(?:${alpha}${COLOUR_ARG})?\s*\)$`,
    ),
);

/**
 * A CSS colour in a form pdfkit reads, or null where it paints nothing. pdfkit takes hex digits and
 * names, and skips any other string without a word, leaving the last colour on (or black). So
 * `rgb()` and `hsl()`, in the comma and the space form, become hex digits, with alpha digits where
 * they carry an alpha ({@link alphaHex}). What is not one of these, a call CSS would refuse among
 * them, comes back as written: `reads` ({@link colourReader}) then says whether pdfkit knows it.
 */
function ink(colour: string): string | null {
  colour = colour.trim();
  const c = colour.toLowerCase();
  if (c === "none" || c === "transparent") return null;
  if (c === "currentcolor") return "#000000"; // No element of the SVG sets `color`.
  if (c === "rebeccapurple") return "#663399"; // The one CSS name pdfkit's table lacks.
  const call = COLOUR_CALLS[0]!.exec(c) ?? COLOUR_CALLS[1]!.exec(c);
  if (!call) return colour;
  const arg = (i: number) => ({ n: Number(call[i]), unit: call[i + 1] ?? "" });
  const [x, y, z] = [arg(2), arg(4), arg(6)];
  const a = call[8] === undefined ? undefined : arg(8);
  // Only a hue is an angle, and a hue is never a percentage. Between commas CSS also wants both of `hsl()`'s
  // shares in percent, and `rgb()`'s three all percent or none.
  const turns = call[1] === "hsl" ? ANGLES[x.unit] : undefined;
  if ((call[1] === "hsl" ? [y, z, a] : [x, y, z, a]).some((v) => v && v.unit !== "" && v.unit !== "%")) return colour;
  if (c.includes(",") && (y.unit !== z.unit || (call[1] === "hsl" ? y.unit !== "%" : x.unit !== y.unit))) return colour;
  const share = (v: { n: number; unit: string }, whole: number): number => (v.unit === "%" ? (v.n / 100) * whole : v.n);
  const unit = (n: number): number => Math.min(1, Math.max(0, n));
  let hex: string;
  if (call[1] === "rgb") hex = `#${[x, y, z].map((v) => byteHex(share(v, 255))).join("")}`;
  else {
    if (turns === undefined) return colour;
    const turn = (x.n * turns) / 360;
    hex = hslToHex(turn - Math.floor(turn), unit(y.n / 100), unit(z.n / 100));
  }
  const alpha = a ? unit(share(a, 1)) : 1;
  return alpha < 1 ? hex + byteHex(alpha * 255) : hex;
}

/** Resolve a Paint fill to a concrete PDF colour, or null for no fill. */
function fillColor(paint: DashedPaint, theme: Theme): string | null {
  const f = paint.fill;
  // SVG hatch pattern refs have no PDF equivalent → fill with the poché base.
  return f ? ink(f.startsWith("url(") ? theme.pocheBase : f) : null;
}

function regionPath(loops: Point[][]): string {
  return loops.map((loop) => "M " + loop.map((p) => `${p.x} ${p.y}`).join(" L ") + " Z").join(" ");
}

/** The curved generalisation of {@link regionPath}, for the `path` primitive. Every arc
 *  edge is minor by contract, so the large-arc flag is `0` — the same value this file's
 *  `arc` case hardcodes. */
function loopsPath(loops: PathLoop[]): string {
  return loops
    .map(
      (l) =>
        `M ${l.start.x} ${l.start.y}` +
        l.edges
          .map((e) =>
            e.t === "line" ? ` L ${e.to.x} ${e.to.y}` : ` A ${e.r} ${e.r} 0 0 ${e.sweep} ${e.to.x} ${e.to.y}`,
          )
          .join("") +
        " Z",
    )
    .join(" ");
}

// PDF's zero-width pen is a visible device hairline. SVG omits that stroke.
const strokeColor = (paint: DashedPaint): string | null =>
  paint.width !== 0 && paint.stroke ? ink(paint.stroke) : null;

/** PDFKit treats the last byte as blue. Split CSS alpha off before it reads the RGB channels. */
function alphaHex(colour: string | null | undefined): { rgb: string; opacity: number } | undefined {
  const hex = colour?.trim();
  if (!hex || !/^#(?:[0-9a-f]{4}|[0-9a-f]{8})$/i.test(hex)) return;
  const full = hex.length === 5 ? hex.replaceAll(/[0-9a-f]/gi, "$&$&") : hex;
  return { rgb: full.slice(0, 7), opacity: Number.parseInt(full.slice(7), 16) / 255 };
}

/** Opacity persists in the PDF graphics state. Keep it local to this path, separately for each paint. */
function paintPath(doc: any, fill: string | null, stroke: string | null): void {
  fill &&= ink(fill);
  stroke &&= ink(stroke);
  const f = alphaHex(fill);
  const s = alphaHex(stroke);
  if (f || s) doc.save();
  if (f) {
    doc.fillOpacity(f.opacity);
    fill = f.rgb;
  }
  if (s) {
    doc.strokeOpacity(s.opacity);
    stroke = s.rgb;
  }
  if (fill !== null && stroke !== null) doc.fillAndStroke(fill, stroke);
  else if (fill !== null) doc.fill(fill);
  else if (stroke !== null) doc.stroke(stroke);
  else doc.addContent("n"); // End the path unpainted. stroke() would draw it in the last pen.
  if (f || s) doc.restore();
}

/**
 * Write each path straight before the operator that paints or clips it, after the state set in
 * between. PDF allows no other operator there (ISO 32000-1, 8.2), but pdfkit writes a colour when
 * it paints, and the callers here set pens and opacity on a path already begun. State never moves
 * a path, since no caller changes the matrix between the two.
 */
function holdPaths(doc: any): void {
  const add = doc.addContent;
  let path: string[] = [];
  doc.addContent = (op: string): unknown => {
    if (/ (?:[mlcv]|re)$|^h$/.test(op)) {
      path.push(op);
      return doc;
    }
    if (/^(?:[fBW]\*?|S|n)(?: n)?$/.test(op)) {
      for (const p of path) add.call(doc, p);
      path = [];
    }
    return add.call(doc, op);
  };
}

/** Apply fill/stroke/width/dash to the path currently built on `doc`. */
function applyPaint(doc: any, paint: DashedPaint, theme: Theme): void {
  const fill = fillColor(paint, theme);
  const stroke = strokeColor(paint);
  const dash = paint.dash;
  if (paint.width !== undefined && paint.width !== 0) doc.lineWidth(paint.width);
  doc.lineJoin(paint.linejoin ?? "miter");
  // PDF's own default mitre limit is 10, SVG's is 4 — so without this an acute wall
  // joint grew a spike in the PDF that the SVG never had.
  if (paint.miterLimit !== undefined) doc.miterLimit(paint.miterLimit);
  doc.lineCap(paint.linecap === "square" ? "square" : "butt");
  // Solid where a length prints as 0, as the SVG's `0 0` is (`theme { lineWeight 0 }`): pdfkit refuses one.
  if (dash?.every((d) => d >= 0.005)) doc.dash(dash.length > 2 ? [...dash] : dash[0], { space: dash[1] });
  else doc.undash();
  paintPath(doc, fill || null, stroke);
}

// ---------------------------------------------------------------------------
// Pattern fills (card RM9.114 (2)): the SVG's `<pattern>` markup, read back as PDF tiling patterns.

/**
 * One `hatchPattern` tile read back as a PDF tiling-pattern cell. Every builder in `src/hatches.ts`
 * paints a wall material's tile with its base first and draws every mark in the one line colour
 * (`HatchCtx.line`), so the cell is an UNCOLOURED tiling pattern (pdfkit's `PaintType 2`) of the
 * marks, painted in `ink`, over a flat fill of `base`. `rotate` is the `<pattern>`'s
 * `patternTransform`. Coordinates are the tile's, +y down as the SVG's are, scaled to page points.
 */
interface PatternCell {
  /** The tile's size, in the cell's units. */
  w: number;
  h: number;
  rotate: number;
  /** The colour of the full-tile base rectangle, or null when the tile paints none. */
  base: string | null;
  /** The one colour every mark is drawn in, or null when the tile draws no mark. */
  ink: string | null;
  /** The marks as PDF path operators, each stroked or filled. */
  ops: string;
}

/** The `name="value"` attributes in one tag's text. */
function attrsOf(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of text.matchAll(/([\w-]+)="([^"]*)"/g)) out[m[1]!] = m[2]!;
  return out;
}

/** How a pattern cell prints a tile coordinate: scaled into the cell's units, to 4 decimals. */
type CellNum = (n: number) => string;

/** A Bézier quarter circle's control distance, as a fraction of the radius. */
const KAPPA = (4 / 3) * (Math.SQRT2 - 1);

/** A closed circle as four cubic Béziers (PDF has no circle operator). */
function circleOps(num: CellNum, cx: number, cy: number, r: number): string {
  const k = r * KAPPA;
  return [
    `${num(cx + r)} ${num(cy)} m`,
    `${num(cx + r)} ${num(cy + k)} ${num(cx + k)} ${num(cy + r)} ${num(cx)} ${num(cy + r)} c`,
    `${num(cx - k)} ${num(cy + r)} ${num(cx - r)} ${num(cy + k)} ${num(cx - r)} ${num(cy)} c`,
    `${num(cx - r)} ${num(cy - k)} ${num(cx - k)} ${num(cy - r)} ${num(cx)} ${num(cy - r)} c`,
    `${num(cx + k)} ${num(cy - r)} ${num(cx + r)} ${num(cy - k)} ${num(cx + r)} ${num(cy)} c`,
    "h",
  ].join("\n");
}

const isCommand = (t: string): boolean => /^[A-Za-z]$/.test(t);

/**
 * SVG path data as PDF path operators: the commands the pattern builders write (`M`, `L`, `h`,
 * `v`, `Z`, `q`) and their other-case forms. A quadratic becomes the cubic of the same curve.
 */
function pathDataOps(num: CellNum, d: string): string {
  const tokens = d.match(/[A-Za-z]|-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/g) ?? [];
  const out: string[] = [];
  let i = 0;
  let cmd = "";
  let x = 0;
  let y = 0;
  let sx = 0;
  let sy = 0;
  const next = (): number => {
    const t = tokens[i++];
    if (t === undefined || isCommand(t)) throw new Error(`PDF export: malformed pattern path "${d}"`);
    return Number(t);
  };
  while (i < tokens.length) {
    if (isCommand(tokens[i]!)) cmd = tokens[i++]!;
    if (cmd === "Z" || cmd === "z") {
      out.push("h");
      x = sx;
      y = sy;
      cmd = "";
      continue;
    }
    const rel = cmd === cmd.toLowerCase();
    const ox = rel ? x : 0;
    const oy = rel ? y : 0;
    switch (cmd.toUpperCase()) {
      case "M":
        x = ox + next();
        y = oy + next();
        sx = x;
        sy = y;
        out.push(`${num(x)} ${num(y)} m`);
        // Further pairs after a moveto are linetos (SVG 1.1, 8.3.2).
        cmd = rel ? "l" : "L";
        break;
      case "L":
        x = ox + next();
        y = oy + next();
        out.push(`${num(x)} ${num(y)} l`);
        break;
      case "H":
        x = ox + next();
        out.push(`${num(x)} ${num(y)} l`);
        break;
      case "V":
        y = oy + next();
        out.push(`${num(x)} ${num(y)} l`);
        break;
      case "Q": {
        const qx = ox + next();
        const qy = oy + next();
        const ex = ox + next();
        const ey = oy + next();
        const c1x = x + ((qx - x) * 2) / 3;
        const c1y = y + ((qy - y) * 2) / 3;
        const c2x = ex + ((qx - ex) * 2) / 3;
        const c2y = ey + ((qy - ey) * 2) / 3;
        out.push(`${num(c1x)} ${num(c1y)} ${num(c2x)} ${num(c2y)} ${num(ex)} ${num(ey)} c`);
        x = ex;
        y = ey;
        break;
      }
      default:
        throw new Error(`PDF export: pattern path command "${cmd}" has no PDF form`);
    }
  }
  return out.join("\n");
}

/**
 * Read one `<pattern>` from `hatchPattern` back as a {@link PatternCell}. The markup is the
 * builders' own small vocabulary (`rect`, `line`, `circle`, `path`); anything outside it, a second
 * mark colour or a base that is not the whole tile throws. {@link drawPatterned} catches that and
 * keeps the flat stand-in (a hand-built Scene's theme string can break the markup), and the PDF
 * suite's sweep over every material counts the pattern paints, so a new builder that outgrows this
 * reader fails there instead of quietly printing flat.
 * Every length is multiplied by `unit`, the page points one tile unit spans, so the cell is in
 * page points (see {@link drawPatterned}).
 */
function patternCell(markup: string, unit: number): PatternCell {
  const num: CellNum = (n) => fmt4(n * unit);
  const open = markup.indexOf(">");
  const head = attrsOf(markup.slice(0, open));
  const w = Number(head.width);
  const h = Number(head.height);
  const turn = head.patternTransform;
  const rotate = turn === undefined ? 0 : Number(turn.slice("rotate(".length, -1));
  if (!(w > 0 && h > 0 && Number.isFinite(rotate)) || (turn !== undefined && !turn.startsWith("rotate(")))
    throw new Error(`PDF export: unreadable pattern ${markup.slice(0, open + 1)}`);
  let base: string | null = null;
  let ink: string | null = null;
  const ops: string[] = ["4 M"]; // SVG's default mitre limit, as `applyPaint` sets for the page
  const inkOf = (colour: string): void => {
    if (ink !== null && ink !== colour)
      throw new Error(`PDF export: a pattern drawn in two colours (${ink}, ${colour})`);
    ink = colour;
  };
  for (const m of markup.slice(open + 1).matchAll(/<(\w+) ([^>]*)>/g)) {
    const tag = m[1]!;
    const a = attrsOf(m[2]!);
    const filled = a.fill !== undefined && a.fill !== "none";
    const stroked = a.stroke !== undefined && a.stroke !== "none" && Number(a["stroke-width"] ?? 1) !== 0;
    let shape: string;
    switch (tag) {
      case "rect": {
        const x = Number(a.x ?? 0);
        const y = Number(a.y ?? 0);
        const rw = Number(a.width);
        const rh = Number(a.height);
        if (filled && !stroked) {
          if (base !== null || x !== 0 || y !== 0 || rw !== w || rh !== h)
            throw new Error(`PDF export: a filled pattern rect that is not the tile's base (${m[0]})`);
          base = a.fill!;
          continue;
        }
        shape = `${num(x)} ${num(y)} ${num(rw)} ${num(rh)} re`;
        break;
      }
      case "line":
        shape = `${num(Number(a.x1))} ${num(Number(a.y1))} m\n${num(Number(a.x2))} ${num(Number(a.y2))} l`;
        break;
      case "circle":
        shape = circleOps(num, Number(a.cx), Number(a.cy), Number(a.r));
        break;
      case "path":
        shape = pathDataOps(num, a.d ?? "");
        break;
      default:
        throw new Error(`PDF export: pattern element <${tag}> has no PDF form`);
    }
    if (filled && stroked) throw new Error(`PDF export: a pattern mark both filled and stroked (${m[0]})`);
    if (filled) {
      inkOf(a.fill!);
      ops.push(shape, "f");
    } else if (stroked) {
      inkOf(a.stroke!);
      ops.push(`${num(Number(a["stroke-width"] ?? 1))} w`, shape, "S");
    }
  }
  return { w: w * unit, h: h * unit, rotate, base, ink, ops: ops.join("\n") };
}

/** Whether pdfkit knows a colour: `#rgb`, `#rrggbb`, or a name in its own table, asked of the class itself. */
function colourReader(PDFDocument: any): (colour: string) => boolean {
  return (c) =>
    /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(c) ||
    (/^[a-z]+$/i.test(c) && PDFDocument.prototype._normalizeColor.call({ spotColors: {} }, c) !== null);
}

/** What a colour pdfkit does not know is drawn in: a grey that hides neither lines nor words. */
const UNREAD_COLOUR = "#808080";
/** How many such colours the warning lists, and how much of each. */
const UNREAD_LISTED = 8;
const UNREAD_CHARS = 40;

/** Draw each colour pdfkit does not know in {@link UNREAD_COLOUR} and note it, where pdfkit would keep the last one. */
function catchUnread(doc: any, reads: PatternCtx["reads"], unread: Set<string>): void {
  const set = doc._setColor;
  doc._setColor = (colour: unknown, stroke: boolean): unknown => {
    if (typeof colour === "string" && !reads(colour)) {
      unread.add(colour);
      colour = UNREAD_COLOUR;
    }
    return set.call(doc, colour, stroke);
  };
}

/** How many wall materials the density warning lists. */
const DENSE_LISTED = 8;

/** About how many times a tile of `w` by `h` repeats over a nonzero region: its area over the tile's. */
function tilesOver(region: readonly Point[][], w: number, h: number): number {
  // A hole runs against its outer loop, so the signed areas leave the solid. Taken from the loop's
  // first point, which keeps the figure right far from the origin.
  let twice = 0;
  for (const loop of region) {
    const o = loop[0];
    for (let i = 1; i + 1 < loop.length; i++) {
      const [a, b] = [loop[i]!, loop[i + 1]!];
      twice += (a.x - o!.x) * (b.y - o!.y) - (b.x - o!.x) * (a.y - o!.y);
    }
  }
  return Math.abs(twice) / 2 / w / h;
}

/** A region's box in the frame its pattern is painted in: moved by `o`, scaled by `1 / z`, turned back by `turn` degrees; times `m`. */
function turnedBox(region: readonly Point[][], o: Point, z: number, turn: number, m: number): Bounds {
  const rad = (turn * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const box = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
  for (const loop of region) {
    for (const p of loop) {
      const u = (p.x - o.x) / z;
      const v = (p.y - o.y) / z;
      const x = (u * cos + v * sin) * m;
      const y = (v * cos - u * sin) * m;
      box.minX = Math.min(box.minX, x);
      box.minY = Math.min(box.minY, y);
      box.maxX = Math.max(box.maxX, x);
      box.maxY = Math.max(box.maxY, y);
    }
  }
  return box;
}

/**
 * The most tiles the boxes {@link drawPatterned} fills for a page's wall materials may hold. The box
 * spans a material's whole outline, the floor between its walls included, so this is far above
 * {@link MAX_HATCH_SEGMENTS}, which counts the walls alone. Chosen so that a sheet keeps its patterns:
 * an A0 filled to its edges with all five at `scale 1` holds 2.6 million at any sheet scale.
 */
const MAX_BOX_TILES = 3_000_000;

/** How a wall material's fill is drawn: with its marks or without, and the base they stand on. */
interface WallPattern {
  marks: boolean;
  base: string;
}

/**
 * The wall fills drawn with their pattern (card RM9.1070), and their legend swatches with them, so
 * the legend shows what the walls show. None on a page whose hatched walls all keep the default
 * material, scale and angle: its walls stay flat, and its bytes are what they always were. Otherwise
 * every one, the plain poché beside a brick wall too.
 *
 * Counted before anything is drawn, by material, the swatches included, against the whole page's
 * {@link MAX_HATCH_SEGMENTS} (the bound a floor's boards and every DXF hatch are held to) and
 * {@link MAX_BOX_TILES}. The smallest is served first, so one fine material never takes the room of
 * the others. One that does not fit is drawn as its plain base and named in `dense`.
 */
function wallPatterns(scene: Scene, specs: PatternCtx["specs"]): Pick<PatternCtx, "walls" | "dense"> {
  const walls = new Map<SceneNode, WallPattern>();
  const of = new Map<string, { spec: HatchSpec; nodes: SceneNode[]; tiles: number; boxed: number; marks: boolean }>();
  for (const layer of ["wallFill", "annotations"] as const) {
    for (const n of scene.nodes) {
      const fill = n.paint.fill;
      if (n.layer !== layer || n.prim.t !== "hatch" || !fill?.startsWith("url(#")) continue;
      const id = fill.slice("url(#".length, -1);
      const spec = specs.get(id);
      const meta = spec && META[spec.material];
      if (!meta) continue;
      let m = of.get(id);
      // A swatch of no wall here is a floor's or the ground's.
      if (!m && layer === "annotations") continue;
      if (!m) {
        m = { spec, nodes: [], tiles: 0, boxed: 0, marks: true };
        of.set(id, m);
      }
      m.nodes.push(n);
      if (spec.material === "none") continue; // Solid: no marks to repeat.
      const { region } = n.prim;
      const { w, h } = hatchTileSize(spec, scene.sizes.hatchGap);
      const box = turnedBox(region, { x: 0, y: 0 }, 1, meta.natural + spec.angle, 1);
      const pad = 2 * Math.max(w, h);
      m.tiles += tilesOver(region, w, h);
      m.boxed += ((box.maxX - box.minX + pad) / w) * ((box.maxY - box.minY + pad) / h);
    }
  }
  if ([...of.keys()].every((id) => id === patternId(DEFAULT_MATERIAL))) return { walls, dense: [] };
  const share = (m: { tiles: number; boxed: number }): number =>
    Math.max(m.tiles / MAX_HATCH_SEGMENTS, m.boxed / MAX_BOX_TILES);
  let [tiles, boxed] = [0, 0];
  for (const m of [...of.values()].sort((a, b) => share(a) - share(b))) {
    m.marks = tiles + m.tiles <= MAX_HATCH_SEGMENTS && boxed + m.boxed <= MAX_BOX_TILES;
    if (m.marks) [tiles, boxed] = [tiles + m.tiles, boxed + m.boxed];
    const base = m.spec.ink?.base ?? scene.theme.pocheBase;
    for (const n of m.nodes) walls.set(n, { marks: m.marks, base });
  }
  const dense = [...of.values()]
    .filter((m) => !m.marks)
    .map(({ spec }) => spec.material + (spec.scale === 1 ? "" : ` scale ${fmtMessage(spec.scale)}`));
  return { walls, dense };
}

/** What {@link drawPatterned} reads, built once per {@link toPdf}. */
interface PatternCtx {
  /** The specs the SVG `<defs>` draws, by the id their `url(#…)` names (the first of an id wins). */
  specs: Map<string, HatchSpec>;
  /** The builders' context, as `backends/svg.ts` passes it. */
  hatchCtx: Parameters<typeof hatchPattern>[1];
  /** Page points per drawing unit: the scale {@link toPdf} maps the Scene to the page with. */
  unit: number;
  /** Cells and their pdfkit pattern objects, by id and frame: a pattern's matrix is the CTM at its
   *  first use. A null cell is markup the reader refused: that hatch keeps its stand-in. */
  cells: Map<string, { cell: PatternCell | null; pdf?: unknown }>;
  /** A ground surface's or a room floor's knock-out: one clip path per label box, each the mask's frame and that box. */
  holes: Map<SceneNode, string[]>;
  /** The wall fills and wall swatches drawn with their pattern: see {@link wallPatterns}. */
  walls: Map<SceneNode, WallPattern>;
  /** The wall materials drawn plain because they are past the limit. */
  dense: string[];
  /** See {@link colourReader}. */
  reads: (colour: string) => boolean;
  /** Colours pdfkit does not know, as met: a pattern's here, every other's in {@link catchUnread}. */
  unread: Set<string>;
}

function patternCtx(scene: Scene, unit: number, reads: PatternCtx["reads"]): PatternCtx {
  const specs = new Map<string, HatchSpec>();
  for (const h of scene.hatches) if (!specs.has(hatchId(h))) specs.set(hatchId(h), h);
  const { theme, sizes } = scene;
  return {
    specs,
    hatchCtx: {
      fmt: fmt2,
      gap: sizes.hatchGap,
      thin: sizes.thin,
      base: theme.pocheBase,
      line: theme.pocheHatch,
    },
    unit,
    cells: new Map(),
    holes: knockouts(scene),
    ...wallPatterns(scene, specs),
    reads,
    unread: new Set(),
  };
}

/**
 * The SVG's knock-out (`knockoutMasks`, card SR7.37), read back from its `<mask>`s: for each floor
 * hatch a label stands in, one path per black hole of the mask, the mask's white frame with that
 * hole in it. An even-odd clip of one such path is "the frame less that hole"; the clips applied one
 * after another intersect, so together they leave "the frame less the UNION of the holes", as the
 * mask does. (One even-odd path of the frame and every hole would count a point under two
 * overlapping holes as inside again, and the label boxes of a wrapped name or a name over its area
 * figure always overlap.) The SVG draws an axonometric without it.
 */
function knockouts(scene: Scene): Map<SceneNode, string[]> {
  const out = new Map<SceneNode, string[]>();
  if (scene.view) return out;
  const { defs, maskOf } = knockoutMasks(scene.nodes, "pdf");
  for (const [node, id] of maskOf) {
    const at = defs.indexOf(`<mask id="${id}"`);
    if (at < 0) continue;
    const body = defs.slice(at, defs.indexOf("</mask>", at));
    const rectAt = body.indexOf("<rect ");
    const r = attrsOf(body.slice(rectAt, body.indexOf(">", rectAt)));
    const pathAt = body.indexOf("<path ");
    const holes = attrsOf(body.slice(pathAt, body.indexOf(">", pathAt))).d;
    if (rectAt < 0 || pathAt < 0 || holes === undefined) continue;
    const frame = `M ${r.x} ${r.y} h ${r.width} v ${r.height} h ${-Number(r.width)} Z`;
    // Each hole is one closed `M … Z` run of the mask's path.
    const each = holes.split("M ").filter((h) => h.trim() !== "");
    out.set(
      node,
      each.map((h) => `${frame} M ${h.trim()}`),
    );
  }
  return out;
}

/**
 * Fill a hatch with its pattern, as `backends/svg.ts` draws it: the tile's base first (a wall
 * material's), then its marks, re-framed for a legend swatch (`origin`/`zoom`, the SVG's
 * `<path transform>`), turned by the pattern's `patternTransform` and stopped short of the labels
 * the SVG's knock-out spares. Returns false and draws nothing for a `url(#…)` the Scene's
 * `hatches` do not carry (a hand-built Scene), for markup the reader refuses and for an ink pdfkit
 * cannot write; that hatch then keeps its flat stand-in.
 */
function drawPatterned(doc: any, node: SceneNode, paint: DashedPaint, theme: Theme, pats: PatternCtx): boolean {
  const { prim } = node;
  if (prim.t !== "hatch") return false;
  const fill = paint.fill ?? "";
  const id = fill.startsWith("url(#") && fill.endsWith(")") ? fill.slice(5, -1) : "";
  const spec = pats.specs.get(id);
  if (spec === undefined) return false;
  const o = prim.origin ?? { x: 0, y: 0 };
  const z = prim.zoom ?? 1;
  // The cell is drawn in page points, `m` to a tile unit: a pattern's matrix is the CTM at its first
  // use, and pdfkit writes it to five decimals, which at a sheet's scale (1:500 is 0.00567 pt a
  // unit) would leave three significant figures and let the tiling drift across the page.
  const m = pats.unit * z;
  const key = `${id}|${o.x},${o.y},${z}`;
  let entry = pats.cells.get(key);
  if (entry === undefined) {
    let cell: PatternCell | null;
    try {
      cell = patternCell(hatchPattern(spec, pats.hatchCtx), m);
    } catch {
      // A theme string with a quote in it (a hand-built Scene's) can break the markup: `main`
      // drew this hatch flat, and so does this.
      cell = null;
    }
    entry = { cell };
    pats.cells.set(key, entry);
  }
  const { cell } = entry;
  if (cell === null) return false;
  // A pattern's colour must be one pdfkit can write, or `fill` throws: any other keeps the stand-in
  // and is reported.
  const marks = pats.walls.get(node)?.marks === false ? null : cell.ink && ink(cell.ink);
  const clear = alphaHex(marks);
  if (marks && !clear && !pats.reads(marks)) {
    pats.unread.add(marks);
    return false;
  }
  const ring = regionPath(prim.region);
  if (cell.base !== null) {
    doc.path(ring);
    applyPaint(doc, { ...paint, fill: cell.base, stroke: "none" }, theme);
  }
  if (marks) {
    doc.save();
    // The region is clipped in drawing space, less the label knock-out (one clip per hole, see
    // `knockouts`); then a box covering it is filled in the pattern's frame: the SVG's swatch frame
    // (`translate(origin) scale(zoom)`), the pattern's own turn, and the cell's points. The frame's
    // inverse carries the region's points into it.
    doc.path(ring).clip();
    for (const hole of pats.holes.get(node) ?? []) doc.path(hole).clip("even-odd");
    doc.transform(z, 0, 0, z, o.x, o.y);
    if (cell.rotate !== 0) doc.rotate(cell.rotate);
    doc.transform(1 / m, 0, 0, 1 / m, 0, 0);
    const box = turnedBox(prim.region, o, z, cell.rotate, m);
    // A tile of slack: the clip, not this box, is the edge.
    const pad = Math.max(cell.w, cell.h);
    doc.rect(box.minX - pad, box.minY - pad, box.maxX - box.minX + pad * 2, box.maxY - box.minY + pad * 2);
    entry.pdf ??= doc.pattern([0, 0, cell.w, cell.h], cell.w, cell.h, cell.ops);
    if (clear) doc.fillOpacity(clear.opacity);
    doc.fill([entry.pdf, clear?.rgb ?? marks]);
    doc.restore();
  }
  if (strokeColor(paint)) {
    doc.path(ring);
    applyPaint(doc, { ...paint, fill: "none" }, theme);
  }
  return true;
}

/**
 * How {@link drawText} chooses a face. `pick` is `null` on every render whose text Roboto
 * fully covers — then no `doc.font` call is made at all, which is what keeps a plan with
 * no CJK byte-identical to the single-font exporter. `record`, when set, turns the whole
 * draw into a dry run that only collects the strings (see {@link survey}).
 */
interface TextCtx {
  pick: FontPlan["faceFor"] | null;
  /**
   * How far under a text's own point its baseline lies, in ems: half of the bundled face's ascent less
   * its descent, which is what the SVG's `dominant-baseline="central"` means. One figure for every face:
   * the baseline is the first face's, so the PNG sets Chinese, Latin and mixed lines on the same one.
   */
  central: number;
  record?: string[];
}

/** Options for {@link toPdf}. */
export interface PdfOptions {
  /**
   * Receives the render-time warnings — `W_CJK_FONT_MISSING` when a label needs the
   * optional `@chanmeng666/archlang-font-cjk` package and it is absent, and
   * `W_GLYPH_UNSUPPORTED` for characters no embedded face can draw. Rendering still
   * succeeds either way; those characters come out as empty boxes.
   * W_PDF_SCALE_REDUCED reports a paper scale changed to fit the PDF page limit.
   * An unrepresentable page or scale reports E_OUT_OF_RANGE and returns zero bytes.
   */
  onDiagnostic?: (d: Diagnostic) => void;
  /**
   * What a host with no Node supplies in place of what {@link toPdf} loads for itself: pdfkit's
   * document class (its browser build) and the bytes of the bundled face
   * (`assets/fonts/Roboto-Regular.ttf`). The drawing is the same one. The optional CJK face is a
   * file on disk, so here a character Roboto lacks is reported and drawn as an empty box.
   */
  host?: PdfHost;
}

/** See {@link PdfOptions.host}. */
export interface PdfHost {
  /** `pdfkit`'s default export. */
  PDFDocument: unknown;
  /** The bundled face, whole. */
  font: Uint8Array;
}

/** Match SVG's default spacing on each drawn line, including the keys used for font lookup.
 * After plainText blanks unsafe characters, only ordinary spaces collapse. Keep non-breaking spaces. */
function pdfLine(raw: string): string {
  return plainText(raw).replace(/ {2,}/g, " ").replace(/^ | $/g, "");
}

/** Draw text honouring the primitive's anchor/baseline/rotation (selectable). */
function drawText(
  doc: any,
  ctx: TextCtx,
  at: Point,
  rawValue: string,
  size: number,
  anchor: string,
  rotate: number | undefined,
  rawColor: string,
): void {
  const color = ink(rawColor);
  if (color === null) return;
  const value = pdfLine(rawValue);
  if (ctx.record) {
    ctx.record.push(value);
    if (alphaHex(color)) doc.fillOpacity(); // Seen by the dry run ({@link survey}).
    return;
  }
  const face = ctx.pick?.(value);
  const runs = typeof face === "function" ? face : null;
  if (face && typeof face !== "function") doc.font(face.family);
  doc.undash();
  const fill = alphaHex(color);
  doc.fontSize(size).fillColor(fill?.rgb ?? color);
  let w = 0;
  if (runs) {
    for (const run of runs()) w += doc.font(run.family).widthOfString(run.text);
  } else {
    w = doc.widthOfString(value);
  }
  let x = at.x;
  if (anchor === "middle") x -= w / 2;
  else if (anchor === "end") x -= w;
  const baseline = at.y + size * ctx.central;
  if (rotate !== undefined || fill) doc.save();
  if (fill) doc.fillOpacity(fill.opacity);
  if (rotate !== undefined) doc.rotate(rotate, { origin: [at.x, at.y] });
  if (runs) {
    for (const run of runs()) {
      doc.font(run.family).text(run.text, x, baseline, { lineBreak: false, baseline: "alphabetic" });
      x = doc.x; // With wrapping off, pdfkit advances x by this run’s shaped width.
    }
  } else {
    doc.text(value, x, baseline, { lineBreak: false, baseline: "alphabetic" });
  }
  if (rotate !== undefined || fill) doc.restore();
}

/** Only floor hatches, legend swatches and {@link wallPatterns}' walls can use the pattern ink in PDF. */
function usesPattern(node: SceneNode, pats: PatternCtx): boolean {
  return (
    node.prim.t === "hatch" &&
    node.paint.fill?.startsWith("url(") === true &&
    (node.layer === "floor" || node.layer === "annotations" || pats.walls.has(node))
  );
}

function drawNode(doc: any, node: SceneNode, scene: Scene, ctx: TextCtx, pats: PatternCtx): void {
  const { theme } = scene;
  const { prim } = node;
  // An opening's cover is there to be read, not seen: neither filled nor stroked, it draws nothing. A
  // pattern's `url(#…)` reads here as the poché base, which may be `none` under marks that are drawn.
  if (
    prim.t !== "text" &&
    !usesPattern(node, pats) &&
    fillColor(node.paint, theme) === null &&
    strokeColor(node.paint) === null
  )
    return;
  // Dashed as the SVG is: by the named line type (a demolished wall, an axis), else the paint's own pair.
  const paint: DashedPaint = { ...node.paint, dash: effDash(node, scene.sizes) };
  switch (prim.t) {
    case "polygon":
      // pdfkit's own `polygon`, which takes every point as an argument, written out: a ring may have any length.
      for (const [i, p] of prim.pts.entries()) i === 0 ? doc.moveTo(p.x, p.y) : doc.lineTo(p.x, p.y);
      doc.closePath();
      applyPaint(doc, paint, theme);
      break;
    case "line":
      doc.moveTo(prim.a.x, prim.a.y).lineTo(prim.b.x, prim.b.y);
      applyPaint(doc, paint, theme);
      break;
    // A hatch IS a region — the same closed loops under the same nonzero fill rule. The
    // only difference is its `paint.fill`, an SVG `url(#pattern)` ref: a `floor`-pass one,
    // a legend swatch's and a named wall material's are drawn as that pattern (`drawPatterned`), and every other
    // one falls to the flat stand-in `fillColor` collapses it to (the solid poché base).
    // So they share one path rather than growing a second copy of `regionPath`.
    case "region":
    case "hatch": {
      // Every `floor`-pass pattern (an `outdoor` surface's, a room's `floor`, a soil band's) and a
      // legend swatch draw the SVG's own pattern (cards RM9.114 (2), RM9.122 (1)). One
      // `drawPatterned` declines (a Scene whose `hatches` lack the id, markup the reader refuses, an
      // ink pdfkit cannot write) falls through to the stand-ins below.
      if (usesPattern(node, pats) && drawPatterned(doc, node, paint, theme, pats)) break;
      // The stand-ins: the default walls' poché, and any pattern `drawPatterned` declined. A pattern
      // whose colour underneath shows instead: an `outdoor` surface's own
      // pattern, always drawn over its tint (`isGroundSurfacePattern`), and `tintUnderPattern`
      // (card RM8.7b: a room's `rendered` wash, a `sand` or `soil` ground's tint, the legend swatch
      // included). The poché-base flat fill would cover it, so the pattern's fill is dropped, its
      // stroke (if any) kept, and with no stroke nothing is drawn. Every other pattern keeps its
      // poché-base fill, or a wall material's the base `style wall` gives it, as in the SVG.
      const shows =
        prim.t === "hatch" &&
        paint.fill?.startsWith("url(") === true &&
        (isGroundSurfacePattern(node) ||
          tintUnderPattern(prim.material, { room: theme, outdoor: theme }) !== undefined);
      if (shows && !strokeColor(paint)) break;
      doc.path(regionPath(prim.t === "region" ? prim.loops : prim.region));
      const base = shows ? "none" : pats.walls.get(node)?.base;
      applyPaint(doc, base === undefined ? paint : { ...paint, fill: base }, theme);
      break;
    }
    case "path":
      doc.path(loopsPath(prim.loops));
      applyPaint(doc, paint, theme);
      break;
    case "arc":
      doc.path(`M ${prim.start.x} ${prim.start.y} A ${prim.r} ${prim.r} 0 0 ${prim.sweep} ${prim.end.x} ${prim.end.y}`);
      applyPaint(doc, paint, theme);
      break;
    case "circle":
      doc.circle(prim.center.x, prim.center.y, prim.r);
      applyPaint(doc, paint, theme);
      break;
    case "text": {
      // Text with no fill of its own, which only a hand-built Scene has, is black (the SVG writes it
      // `fill="none"`); one filled `none` is not drawn.
      const color = paint.fill || "#000000";
      // One call per drawn line (`placedLines`): a wrapped name's lines land where the SVG's
      // `<tspan>`s and the DXF's TEXT entities do.
      for (const line of placedLines(prim)) {
        drawText(doc, ctx, line.at, line.value, prim.size, prim.anchor, prim.rotate, color);
      }
      break;
    }
    default: {
      // Exhaustiveness guard. A `ScenePrim` with no case here used to be dropped in
      // silence — which is exactly how poché went missing from every PDF ever exported.
      // Adding a variant to the union now fails the typecheck at this line instead.
      const unhandled: never = prim;
      throw new Error(`PDF export: unhandled scene primitive ${JSON.stringify(unhandled)}`);
    }
  }
}

// Compare in model millimetres. At exactly 200 inches the product in points
// can be 14,400.000000000002, which would incorrectly drop a valid scale stamp.
function reducedSheet(scene: Scene): boolean {
  return !!scene.sheet?.page && Math.max(scene.width, scene.height) > ((MAX_PAGE_PT * 25.4) / 72) * scene.sheet.denom;
}

/** Update just the generated scale row, even if the project has the same
 * text. The original block is still used by the preview and SVG download. */
function pdfTitleBlock(scene: Scene, block: TitleBlockBox): TitleBlockBox {
  if (!scene.scale || !reducedSheet(scene)) return block;
  const index = titleRows(scene.title, undefined).length;
  const scale = block.rows[index];
  if (!scale) return block;
  const row: TitleRow = { k: scale.k, v: scale.notToScale ?? SHEET_WORDS.not_to_scale };
  if (titleRowStacks(row, SHEET_WORDS.scale, false)) row.stacked = true;
  const rows = block.rows.slice();
  rows[index] = row;
  return { ...block, rows };
}

/** Letter the raster fallback from the same title block as the vector file. */
export function pdfPictureSvg(scene: Scene, svg: string): string {
  const chrome = scene.chrome;
  if (!chrome?.titleBlock) return svg;
  const titleBlock = pdfTitleBlock(scene, chrome.titleBlock);
  return titleBlock === chrome.titleBlock ? svg : renderSvg({ ...scene, chrome: { ...chrome, titleBlock } });
}

/** Points per model mm, or zero for an unrepresentable page. Both paths shrink
 * the page and the drawing together, including pens, lettering and patterns. */
export function pdfPageScale(scene: Scene, report?: PdfOptions["onDiagnostic"]): number {
  const longest = Math.max(scene.width, scene.height);
  const fit = MAX_PAGE_PT / longest;
  if (!scene.sheet?.page) return Math.min(1, fit);
  const requested = PT_PER_MM / scene.sheet.denom;
  // Preserve the numeric range check on the requested transform before fitting.
  if (!(Math.max(1, longest) * requested < 1e21)) {
    report?.(
      outOfRangeDiagnostic(
        "The paper scale puts the PDF page or its scale outside the PDF number range. Use a coarser scale.",
        undefined,
      ),
    );
    return 0;
  }
  if (!reducedSheet(scene)) return requested;
  report?.(
    diag(
      "W_PDF_SCALE_REDUCED",
      `PDF scale changed from 1:${scene.sheet.denom} to fit the whole drawing within 14,400 pt. Do not measure at the declared scale.`,
      undefined,
      { hints: ["Choose a coarser paper scale and export again."] },
    ),
  );
  return fit;
}

/** Convert a {@link Scene} to a vector PDF. An out-of-range sheet returns an empty
 *  Uint8Array and reports the reason through {@link PdfOptions.onDiagnostic}. */
export async function toPdf(scene: Scene, opts: PdfOptions = {}): Promise<Uint8Array> {
  const { width: W, height: H } = scene;
  const k = pdfPageScale(scene, opts.onDiagnostic);
  if (!k) return new Uint8Array();

  const host = opts.host;
  let PDFDocument: any = host?.PDFDocument;
  if (!host) {
    try {
      PDFDocument = (await importPdfkit()).default;
    } catch {
      throw new Error("PDF export needs the optional dependency 'pdfkit'. Install it: npm install pdfkit");
    }
  }

  const { theme, sizes, bounds: b } = scene;
  // Per-side margins from the shared chrome layout (match scene.width/height).
  // `toScene` already computed the layout; fall back for hand-built Scenes.
  const chrome =
    scene.chrome ??
    layoutChrome({
      bounds: b,
      refDim: sizes.refDim,
      baseMargin: sizes.margin,
      nodes: scene.nodes,
      title: scene.title,
      scale: scene.scale,
      hasPaper: !!scene.sheet,
      areaNote: scene[AREA_BASIS_NOTE] !== undefined,
    });
  const m = chrome.margin;
  const page = scene.sheet?.page;
  const vbX = page ? page.x : b.minX - m.left;
  const vbY = page ? page.y : b.minY - m.top;

  const pats = patternCtx(scene, k, colourReader(PDFDocument));
  const { texts, translucent } = survey(scene, pats);

  // `info.CreationDate` is the ONLY variable input pdfkit has (see the header): it
  // defaults to `new Date()` and the trailer `/ID` is an MD5 over the info dict, so
  // pinning it to the sentinel epoch makes the whole file a pure function of the Scene.
  // A fresh Date per call, so the module never shares a mutable object across renders.
  const doc = new PDFDocument({
    // PDF transparency needs 1.4. A drawing that paints no colour with an alpha digit keeps the original header.
    pdfVersion: translucent ? "1.4" : "1.3",
    size: [W * k, H * k],
    margin: 0,
    info: { CreationDate: new Date(PDF_EPOCH_MS) },
    // pdfkit's browser build carries no standard face to start on; the bundled one is selected below.
    ...(host ? { font: null } : {}),
  });
  holdPaths(doc);
  catchUnread(doc, pats.reads, pats.unread);

  // Embed the bundled Unicode font and select it for the whole page, exactly as the
  // PNG backend does. Without this pdfkit draws with its standard-14 Helvetica face
  // (`/Encoding /WinAnsiEncoding`), which cannot represent a single glyph outside
  // Windows-1252 — Polish, Czech, Turkish, Greek and Cyrillic labels were silently
  // dropped or remapped. The face ships with the package (repo `assets/fonts`, copied
  // to `dist/assets`), so a missing file is a broken install: throw rather than fall
  // back to the lossy face that caused the bug.
  doc.registerFont(BUNDLED_FONT_FAMILY, host ? host.font : await bundledFontPath());
  doc.font(BUNDLED_FONT_FAMILY);

  // Roboto has no CJK glyphs. Plan the faces from the exact strings this
  // render will draw: the optional CJK face is resolved, registered and embedded ONLY when
  // some string needs it, so every other PDF is byte-identical to the single-font one.
  // Whatever no face can draw is reported, never silently lost.
  const fonts = await planFonts(texts, host?.font);
  for (const d of glyphDiagnostics(fonts.missing, "PDF")) opts.onDiagnostic?.(d);
  // pdfkit scales a face's metrics to 1000 units an em.
  const ctx: TextCtx = { pick: null, central: (doc._font.ascender + doc._font.descender) / 2000 };
  if (fonts.cjk) {
    doc.registerFont(fonts.cjk.family, fonts.cjk.path);
    ctx.pick = fonts.faceFor;
  }
  const chunks: Uint8Array[] = [];
  const done = new Promise<void>((resolve, reject) => {
    doc.on("data", (c: Uint8Array) => chunks.push(c));
    doc.on("end", () => resolve());
    doc.on("error", (e: Error) => reject(e));
  });

  // Map scene space → page space (top-left of the viewBox to the page origin).
  doc.save();
  // pdfkit writes six decimal places per operand. Keep ordinary sheets through
  // 1:500 byte-identical, but give smaller factors four more decimal places.
  // The pattern cell and its inverse still use the full product k.
  if (k < PT_PER_MM / 500) {
    doc.scale(0.0001);
    doc.scale(k * 10_000);
  } else if (k !== 1) doc.scale(k);
  doc.translate(-vbX, -vbY);

  // Background fills the whole padded page.
  doc.rect(vbX, vbY, W, H);
  paintPath(doc, theme.bg, null);

  // Element/wall primitives, bucketed by layer (deterministic draw order).
  for (const pass of RENDER_PASSES) {
    for (const node of scene.nodes) if (node.layer === pass && !isLast(node)) drawNode(doc, node, scene, ctx, pats);
  }

  drawChrome(doc, scene, ctx);
  drawLast(doc, scene, ctx, pats);

  doc.restore();
  doc.end();
  await done;
  if (pats.unread.size > 0) {
    const more = pats.unread.size - UNREAD_LISTED;
    const list =
      [...pats.unread]
        .slice(0, UNREAD_LISTED)
        .map((c) => `"${c.length > UNREAD_CHARS ? `${c.slice(0, clusterCut(c, UNREAD_CHARS))}…` : c}"`)
        .join(", ") + (more > 0 ? ` and ${more} more` : "");
    opts.onDiagnostic?.(
      diag(
        "W_PDF_COLOR_UNSUPPORTED",
        `PDF cannot draw ${pats.unread.size === 1 ? "the colour" : "the colours"} ${list}, so what uses ${pats.unread.size === 1 ? "it" : "them"} is grey, or a plain fill where it is a pattern's lines.`,
        undefined,
        { hints: ["Write it as hex digits, rgb(…), hsl(…) or a basic CSS name."] },
      ),
    );
  }
  if (pats.dense.length > 0) {
    const more = pats.dense.length - DENSE_LISTED;
    const list = pats.dense.slice(0, DENSE_LISTED).join(", ") + (more > 0 ? ` and ${more} more` : "");
    opts.onDiagnostic?.(
      diag(
        "W_PDF_PATTERN_DENSE",
        `The walls of ${list} are drawn plain: the patterns of this page's walls are past the limit for a PDF.`,
        undefined,
        { hints: ["Write a larger `scale` after the wall's `material`, or compile to SVG or PNG."] },
      ),
    );
  }
  return concat(chunks);
}

/**
 * Every string {@link toPdf} will draw, in draw order, and whether any colour it draws with is
 * written with alpha digits (`#000f` too, though it is opaque). Found by running the SAME draw code (page, nodes, then chrome) against a do-nothing
 * document with a recording {@link TextCtx}, so neither can drift from what is actually drawn when a
 * new piece of chrome, a new text source or a new source of colour appears.
 */
function survey(scene: Scene, pats: PatternCtx): { texts: string[]; translucent: boolean } {
  const texts: string[] = [];
  const ctx: TextCtx = { pick: null, central: 0, record: texts };
  let translucent = false;
  // Every property is a method that returns the recorder itself, so chained pdfkit calls
  // (`doc.polygon(…).fill(…)`) are absorbed. `pattern` returns nothing, so `pats` keeps its cells
  // without a pattern object and the real run makes its own. Opacity is only ever set for a
  // colour written with alpha digits.
  const recorder: any = new Proxy(
    {},
    {
      get: (_, name) => () => {
        if (name === "fillOpacity" || name === "strokeOpacity") translucent = true;
        return name === "pattern" ? undefined : recorder;
      },
    },
  );
  paintPath(recorder, scene.theme.bg, null);
  for (const pass of RENDER_PASSES) {
    for (const node of scene.nodes)
      if (node.layer === pass && !isLast(node)) drawNode(recorder, node, scene, ctx, pats);
  }
  drawChrome(recorder, scene, ctx);
  drawLast(recorder, scene, ctx, pats);
  return { texts, translucent };
}

/**
 * A node drawn after the chrome: a headroom line, its label or a ridge (`overlays: ["headroom"]`), or the WoFlV
 * table (`overlays: ["woflv"]`), so either changes no operator drawn before it.
 */
const isLast = (node: SceneNode): boolean =>
  node.overlay === true || node.layerName === HEADROOM_LAYER || node.layerName === WOFLV_TABLE_LAYER;

/**
 * The headroom lines and their labels, after everything else on the page (RM-D241), so turning them
 * on changes no operator drawn before them and their glyphs join the font subset after every other.
 */
function drawLast(doc: any, scene: Scene, ctx: TextCtx, pats: PatternCtx): void {
  for (const pass of RENDER_PASSES) {
    for (const node of scene.nodes) {
      if (node.layer === pass && isLast(node)) drawNode(doc, node, scene, ctx, pats);
    }
  }
}

/** North arrow + scale bar + title block — PDF parity with the SVG chrome. */
function drawChrome(doc: any, scene: Scene, ctx: TextCtx): void {
  // An axonometric carries no plan chrome — see the same guard in `backends/svg.ts`.
  // `Scene.view` is set only by `toIso`, so every plan drawing is untouched.
  if (scene.view) return;
  const { theme, sizes, bounds: b } = scene;
  const refDim = sizes.refDim;
  const margin = sizes.margin;
  const thin = sizes.thin;

  // Scale bar + title block come from the shared chrome layout (placed below the
  // dimension band; the bottom margin already grew to fit — see scene.height).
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

  // North arrow (triangle rotated by bearing; "N" stays upright), where `toScene` placed it
  // (`ChromeLayout.north`); a hand-built Scene draws it where it always stood.
  if (!scene.northHidden) {
    const { cx, cy, r, fs } = chrome.north ?? historicalNorth(b, margin, refDim);
    const deg = northBearingDeg(scene.north);
    doc.save();
    doc.rotate(deg, { origin: [cx, cy] });
    doc.polygon([cx, cy - r], [cx - r * 0.5, cy + r * 0.6], [cx, cy + r * 0.25], [cx + r * 0.5, cy + r * 0.6]);
    paintPath(doc, theme.annotation, null);
    doc.restore();
    const word = scene.northLabel ?? "N";
    drawText(doc, ctx, northWordAt(cx, cy, r, fs, deg, word), word, fs, "middle", undefined, theme.annotation);
  }

  // Scale bar (two-segment alternating bar + end labels).
  if (!chrome.scaleBar.hidden) {
    const { x0, y0, barLen, hgt, fs } = chrome.scaleBar;
    const label = scaleBarLabel(chrome.scaleBar);
    const half = barLen / 2;
    doc.rect(x0, y0, half, hgt);
    paintPath(doc, theme.annotation, null);
    if (thin !== 0) {
      doc.lineWidth(thin).undash();
      doc.rect(x0 + half, y0, half, hgt);
      paintPath(doc, null, theme.annotation);
    }
    drawText(doc, ctx, { x: x0, y: y0 + hgt + fs }, "0", fs, "start", undefined, theme.annotation);
    drawText(doc, ctx, { x: x0 + barLen, y: y0 + hgt + fs }, label, fs, "middle", undefined, theme.annotation);
  }

  const note = areaNoteFooter(scene, chrome.margin);
  if (note) drawText(doc, ctx, note, note.value, note.size, "start", undefined, theme.annotation);

  // Title block (framed metadata rows).
  if (chrome.titleBlock) {
    const tb = pdfTitleBlock(scene, chrome.titleBlock);
    const { x0, y0, w: boxW, h: boxH, rowH, fs, pad, rows } = tb;
    if (thin !== 0) {
      doc.lineWidth(thin).undash();
      doc.rect(x0, y0, boxW, boxH);
      paintPath(doc, null, theme.annotation);
    }
    rows.forEach((ln: TitleRow, i: number) => {
      const ly = titleRowLines(tb, i);
      drawText(doc, ctx, { x: x0 + pad, y: ly.caption }, ln.k, fs * 0.8, "start", undefined, theme.annotationMuted);
      drawText(doc, ctx, { x: x0 + boxW - pad, y: ly.value }, ln.v, fs, "end", undefined, theme.annotation);
      if (i > 0 && thin !== 0) {
        doc
          .lineWidth(thin * 0.5)
          .moveTo(x0, y0 + rowH * i)
          .lineTo(x0 + boxW, y0 + rowH * i);
        paintPath(doc, null, theme.annotation);
      }
    });
  }
}

function concat(chunks: Uint8Array[]): Uint8Array {
  let total = 0;
  for (const c of chunks) total += c.length;
  const out = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.length;
  }
  return out;
}
