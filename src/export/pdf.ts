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
 * hard-requires it; a clear error is thrown if it is absent. Async + Node-oriented
 * — NOT part of `compile()`. Build a Scene with `toScene(ir)` or `compile().scene`. The latter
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
 * moves into the Scene in a later phase. Hatch patterns are SVG-specific, so
 * poché regions fill with the solid poché base colour in PDF: a `hatch` is the same
 * multi-loop nonzero path a `region` is, so both share one `case` in {@link drawNode}
 * and `fillColor` collapses the `url(#…)` pattern ref to {@link Theme.pocheBase}. A pattern
 * whose colour underneath shows instead (`tintUnderPattern`, `src/sheet-tables.ts`: a floor's
 * `rendered` wash, a `sand` or `soil` ground's tint) draws no fill, so that colour shows.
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
import type { Paint, PathLoop, Scene, SceneNode } from "../scene.js";
import { RENDER_PASSES } from "../scene.js";
import type { Theme } from "../theme.js";
import {
  historicalNorth,
  layoutChrome,
  northArrowBox,
  scaleBarLabel,
  type ChromeLayout,
  type TitleRow,
} from "../chrome-layout.js";
import { plainText } from "../text-safe.js";
import { textLines } from "../text-layout.js";
import { northBearingDeg } from "../algebra/d4.js";
import { BUNDLED_FONT_FAMILY, bundledFontPath, glyphDiagnostics, planFonts } from "../backends/font.js";
import type { Diagnostic } from "../diagnostics.js";
import { tintUnderPattern } from "../sheet-tables.js";

/* eslint-disable @typescript-eslint/no-explicit-any */

/** PostScript points per millimetre (72 dpi ÷ 25.4 mm/in) — the true-page-size factor. */
const PT_PER_MM = 72 / 25.4;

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

/** Resolve a Paint fill to a concrete PDF colour, or null for no fill. */
function fillColor(paint: Paint, theme: Theme): string | null {
  const f = paint.fill;
  if (!f || f === "none") return null;
  // SVG hatch pattern refs have no PDF equivalent → fill with the poché base.
  if (f.startsWith("url(")) return theme.pocheBase;
  return f;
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

/** Apply fill/stroke/width/dash to the path currently built on `doc`. */
function applyPaint(doc: any, paint: Paint, theme: Theme): void {
  const fill = fillColor(paint, theme);
  const stroke = paint.stroke && paint.stroke !== "none" ? paint.stroke : null;
  if (paint.width !== undefined) doc.lineWidth(paint.width);
  doc.lineJoin(paint.linejoin ?? "miter");
  // PDF's own default mitre limit is 10, SVG's is 4 — so without this an acute wall
  // joint grew a spike in the PDF that the SVG never had.
  if (paint.miterLimit !== undefined) doc.miterLimit(paint.miterLimit);
  doc.lineCap(paint.linecap === "square" ? "square" : "butt");
  if (paint.dash) doc.dash(paint.dash[0], { space: paint.dash[1] });
  else doc.undash();
  if (fill && stroke) doc.fillAndStroke(fill, stroke);
  else if (fill) doc.fill(fill);
  else if (stroke) doc.stroke(stroke);
  else doc.stroke();
}

/**
 * How {@link drawText} chooses a face. `pick` is `null` on every render whose text Roboto
 * fully covers — then no `doc.font` call is made at all, which is what keeps a plan with
 * no CJK byte-identical to the single-font exporter. `record`, when set, turns the whole
 * draw into a dry run that only collects the strings (see {@link collectTexts}).
 */
interface TextCtx {
  pick: ((text: string) => string) | null;
  record?: string[];
}

/** The ordinary context: everything in Roboto. */
const ROBOTO_ONLY: TextCtx = { pick: null };

/** Options for {@link toPdf}. */
export interface PdfOptions {
  /**
   * Receives the render-time warnings — `W_CJK_FONT_MISSING` when a label needs the
   * optional `@chanmeng666/archlang-font-cjk` package and it is absent, and
   * `W_GLYPH_UNSUPPORTED` for characters no embedded face can draw. Rendering still
   * succeeds either way; those characters come out as empty boxes.
   */
  onDiagnostic?: (d: Diagnostic) => void;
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
  color: string,
): void {
  // Same rule as the DXF backend: a control character or unpaired surrogate in a
  // label must never reach the container's encoder. Identity on well-formed text.
  const value = plainText(rawValue);
  if (ctx.record) {
    ctx.record.push(value);
    return;
  }
  if (ctx.pick) doc.font(ctx.pick(value));
  doc.undash();
  doc.fontSize(size).fillColor(color);
  const w = doc.widthOfString(value);
  let x = at.x;
  if (anchor === "middle") x -= w / 2;
  else if (anchor === "end") x -= w;
  // pdfkit places the text box top at y; nudge up to centre on the baseline point.
  const y = at.y - size * 0.5;
  if (rotate !== undefined) {
    doc.save();
    doc.rotate(rotate, { origin: [at.x, at.y] });
    doc.text(value, x, y, { lineBreak: false });
    doc.restore();
  } else {
    doc.text(value, x, y, { lineBreak: false });
  }
}

function drawNode(doc: any, node: SceneNode, theme: Theme, ctx: TextCtx): void {
  const { prim, paint } = node;
  switch (prim.t) {
    case "polygon":
      doc.polygon(...prim.pts.map((p) => [p.x, p.y]));
      applyPaint(doc, paint, theme);
      break;
    case "line":
      doc.moveTo(prim.a.x, prim.a.y).lineTo(prim.b.x, prim.b.y);
      applyPaint(doc, paint, theme);
      break;
    // A hatch IS a region — the same closed loops under the same nonzero fill rule.
    // The only difference is its `paint.fill`, an SVG `url(#pattern)` ref that PDF has
    // no equivalent of, and `fillColor` already collapses that to the solid poché base.
    // So they share one path rather than growing a second copy of `regionPath`.
    case "region":
    case "hatch": {
      // Except a pattern whose colour underneath a stand-in shows instead (`tintUnderPattern`,
      // card RM8.7b: a room's `rendered` wash, a `sand` or `soil` ground's tint): the poché-base
      // flat fill would cover it, so the pattern's fill is dropped, its stroke (if any) kept, and
      // with no stroke nothing is drawn. Every other pattern keeps its poché-base fill.
      const shows =
        prim.t === "hatch" &&
        paint.fill?.startsWith("url(") === true &&
        tintUnderPattern(prim.material, { room: theme, outdoor: theme }) !== undefined;
      if (shows && (!paint.stroke || paint.stroke === "none")) break;
      doc.path(regionPath(prim.t === "region" ? prim.loops : prim.region));
      applyPaint(doc, shows ? { ...paint, fill: "none" } : paint, theme);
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
    case "text":
      // One call per drawn line (`textLines`): a wrapped name's lines land where the SVG's
      // `<tspan>`s and the DXF's TEXT entities do.
      for (const line of textLines(prim)) {
        drawText(
          doc,
          ctx,
          line.at,
          line.value,
          prim.size,
          prim.anchor,
          prim.rotate,
          fillColor(paint, theme) ?? "#000000",
        );
      }
      break;
    default: {
      // Exhaustiveness guard. A `ScenePrim` with no case here used to be dropped in
      // silence — which is exactly how poché went missing from every PDF ever exported.
      // Adding a variant to the union now fails the typecheck at this line instead.
      const unhandled: never = prim;
      throw new Error(`PDF export: unhandled scene primitive ${JSON.stringify(unhandled)}`);
    }
  }
}

/**
 * The page chrome a Scene carries, or, for a hand-built Scene that carries none, the chrome
 * `toScene` lays out from the same inputs: the same `layoutChrome` call, then the same north
 * arrow placement (`northArrowBox`, recorded only when the arrow leaves `historicalNorth`, as
 * `toScene` records it). Without the second step a Scene whose dimension chains push the arrow
 * off its historical spot printed it there anyway, with the margins it had before the arrow
 * moved (RM9.37). The SVG backend's own fallback still skips it (`backends/svg.ts`).
 */
function sceneChrome(scene: Scene): ChromeLayout {
  if (scene.chrome) return scene.chrome;
  const { sizes, bounds: b, nodes } = scene;
  const chrome = layoutChrome({
    bounds: b,
    refDim: sizes.refDim,
    baseMargin: sizes.margin,
    nodes,
    title: scene.title,
    scale: scene.scale,
  });
  if (scene.northHidden) return chrome;
  const m = chrome.margin;
  const content = {
    x: b.minX - m.left,
    y: b.minY - m.top,
    w: b.maxX - b.minX + m.left + m.right,
    h: b.maxY - b.minY + m.top + m.bottom,
  };
  const placed = northArrowBox({
    bounds: b,
    refDim: sizes.refDim,
    baseMargin: sizes.margin,
    nodes,
    deg: northBearingDeg(scene.north),
    word: scene.northLabel ?? "N",
    page: scene.sheet ? scene.sheet.page : content,
    margin: m,
    sheet: scene.sheet !== undefined,
    chrome,
  });
  const was = historicalNorth(b, sizes.margin, sizes.refDim);
  return placed.north.cx !== was.cx || placed.north.cy !== was.cy
    ? { ...chrome, margin: placed.margin, north: placed.north }
    : chrome;
}

/** Convert a {@link Scene} to a vector PDF (Uint8Array). Requires optional `pdfkit`. */
export async function toPdf(scene: Scene, opts: PdfOptions = {}): Promise<Uint8Array> {
  let PDFDocument: any;
  try {
    PDFDocument = (await import(/* webpackIgnore: true */ /* @vite-ignore */ "pdfkit" as string)).default;
  } catch {
    throw new Error("PDF export needs the optional dependency 'pdfkit'. Install it: npm install pdfkit");
  }

  const { theme, sizes, bounds: b } = scene;
  // Per-side margins from the shared chrome layout (match scene.width/height).
  // `toScene` already computed the layout; fall back for hand-built Scenes.
  const m = sceneChrome(scene).margin;
  const page = scene.sheet?.page;
  const vbX = page ? page.x : b.minX - m.left;
  const vbY = page ? page.y : b.minY - m.top;
  const W = scene.width;
  const H = scene.height;

  // Page size + the plan→page mapping.
  //
  //  • No sheet (the historical path): 1 mm is treated as 1 pt, so the page is the
  //    drawing's own padded extent. Unchanged.
  //  • With a sheet: the page is the TRUE paper size in PostScript points and user
  //    space is scaled by (pt/mm ÷ denominator), so the drawing prints at exactly its
  //    declared scale — a 1:200 A1 sheet measures 841 × 594 mm in the PDF. Stroke
  //    widths and font sizes ride the CTM, so they land at their sheet-mm values.
  const k = page && scene.sheet ? PT_PER_MM / scene.sheet.denom : 1;
  // `info.CreationDate` is the ONLY variable input pdfkit has (see the header): it
  // defaults to `new Date()` and the trailer `/ID` is an MD5 over the info dict, so
  // pinning it to the sentinel epoch makes the whole file a pure function of the Scene.
  // A fresh Date per call, so the module never shares a mutable object across renders.
  const doc = new PDFDocument({
    size: [W * k, H * k],
    margin: 0,
    info: { CreationDate: new Date(PDF_EPOCH_MS) },
  });

  // Embed the bundled Unicode font and select it for the whole page, exactly as the
  // PNG backend does. Without this pdfkit draws with its standard-14 Helvetica face
  // (`/Encoding /WinAnsiEncoding`), which cannot represent a single glyph outside
  // Windows-1252 — Polish, Czech, Turkish, Greek and Cyrillic labels were silently
  // dropped or remapped. The face ships with the package (repo `assets/fonts`, copied
  // to `dist/assets`), so a missing file is a broken install: throw rather than fall
  // back to the lossy face that caused the bug.
  doc.registerFont(BUNDLED_FONT_FAMILY, await bundledFontPath());
  doc.font(BUNDLED_FONT_FAMILY);

  // Roboto has no CJK glyphs. Plan the faces from the exact strings this
  // render will draw: the optional CJK face is resolved, registered and embedded ONLY when
  // some string needs it, so every other PDF is byte-identical to the single-font one.
  // Whatever no face can draw is reported, never silently lost.
  const fonts = await planFonts(collectTexts(scene));
  for (const d of glyphDiagnostics(fonts.missing, "PDF")) opts.onDiagnostic?.(d);
  let ctx = ROBOTO_ONLY;
  if (fonts.cjk) {
    doc.registerFont(fonts.cjk.family, fonts.cjk.path);
    ctx = { pick: (text) => fonts.faceFor(text).family };
  }
  const chunks: Uint8Array[] = [];
  const done = new Promise<void>((resolve, reject) => {
    doc.on("data", (c: Uint8Array) => chunks.push(c));
    doc.on("end", () => resolve());
    doc.on("error", (e: Error) => reject(e));
  });

  // Map scene space → page space (top-left of the viewBox to the page origin).
  doc.save();
  if (k !== 1) doc.scale(k);
  doc.translate(-vbX, -vbY);

  // Background fills the whole padded page.
  doc.rect(vbX, vbY, W, H).fill(theme.bg);

  // Element/wall primitives, bucketed by layer (deterministic draw order).
  for (const pass of RENDER_PASSES) {
    for (const node of scene.nodes) if (node.layer === pass) drawNode(doc, node, theme, ctx);
  }

  drawChrome(doc, scene, ctx);

  doc.restore();
  doc.end();
  await done;
  return concat(chunks);
}

/**
 * Every string {@link toPdf} will draw, in draw order — found by running the SAME draw
 * code (nodes, then chrome) against a do-nothing document with a recording
 * {@link TextCtx}, so the list cannot drift from what is actually drawn when a new piece
 * of chrome or a new text source appears.
 */
function collectTexts(scene: Scene): string[] {
  const record: string[] = [];
  const ctx: TextCtx = { pick: null, record };
  // Every property is a method that returns the recorder itself, so chained pdfkit calls
  // (`doc.polygon(…).fill(…)`) are absorbed. `drawText` returns before touching it.
  const recorder: any = new Proxy(
    {},
    {
      get: () => () => recorder,
    },
  );
  for (const pass of RENDER_PASSES) {
    for (const node of scene.nodes) if (node.layer === pass) drawNode(recorder, node, scene.theme, ctx);
  }
  drawChrome(recorder, scene, ctx);
  return record;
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
  const chrome = sceneChrome(scene);

  // North arrow (triangle rotated by bearing; "N" stays upright), where `toScene` placed it
  // (`ChromeLayout.north`); a hand-built Scene draws it where it always stood.
  if (!scene.northHidden) {
    const { cx, cy, r, fs } = chrome.north ?? historicalNorth(b, margin, refDim);
    const deg = northBearingDeg(scene.north);
    doc.save();
    doc.rotate(deg, { origin: [cx, cy] });
    doc
      .polygon([cx, cy - r], [cx - r * 0.5, cy + r * 0.6], [cx, cy + r * 0.25], [cx + r * 0.5, cy + r * 0.6])
      .fill(theme.annotation);
    doc.restore();
    const rad = (deg * Math.PI) / 180;
    const lx = cx + Math.sin(rad) * (r + fs * 0.8);
    const ly = cy - Math.cos(rad) * (r + fs * 0.8);
    drawText(doc, ctx, { x: lx, y: ly }, scene.northLabel ?? "N", fs, "middle", undefined, theme.annotation);
  }

  // Scale bar (two-segment alternating bar + end labels).
  if (!chrome.scaleBar.hidden) {
    const { x0, y0, barLen, hgt, fs } = chrome.scaleBar;
    const label = scaleBarLabel(chrome.scaleBar);
    const half = barLen / 2;
    doc.rect(x0, y0, half, hgt).fill(theme.annotation);
    doc.lineWidth(thin).undash();
    doc.rect(x0 + half, y0, half, hgt).stroke(theme.annotation);
    drawText(doc, ctx, { x: x0, y: y0 + hgt + fs }, "0", fs, "start", undefined, theme.annotation);
    drawText(doc, ctx, { x: x0 + barLen, y: y0 + hgt + fs }, label, fs, "middle", undefined, theme.annotation);
  }

  // Title block (framed metadata rows).
  if (chrome.titleBlock) {
    const { x0, y0, w: boxW, h: boxH, rowH, fs, pad, rows } = chrome.titleBlock;
    doc.lineWidth(thin).undash();
    doc.rect(x0, y0, boxW, boxH).stroke(theme.annotation);
    rows.forEach((ln: TitleRow, i: number) => {
      const ly = y0 + rowH * (i + 0.5);
      drawText(doc, ctx, { x: x0 + pad, y: ly }, ln.k, fs * 0.8, "start", undefined, theme.annotationMuted);
      drawText(doc, ctx, { x: x0 + boxW - pad, y: ly }, ln.v, fs, "end", undefined, theme.annotation);
      if (i > 0) {
        doc
          .lineWidth(thin * 0.5)
          .moveTo(x0, y0 + rowH * i)
          .lineTo(x0 + boxW, y0 + rowH * i)
          .stroke(theme.annotation);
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
