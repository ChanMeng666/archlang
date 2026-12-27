/**
 * PNG backend — a **deterministic raster** serializer of the {@link Scene}.
 *
 * Rasterizes the SVG produced by {@link renderSvg} with resvg
 * (`@resvg/resvg-js`), a pure-Rust renderer, so geometry is defined exactly once
 * (the SVG path) and PNG can never drift from SVG. `@resvg/resvg-js` is an
 * OPTIONAL dependency, lazy-`import()`ed so the zero-dep core never hard-requires
 * it and the default bundle pulls nothing; a clear error is thrown if absent.
 *
 * Determinism: system fonts are DISABLED and the same set of bundled fonts is
 * supplied, so text rasterizes identically on any machine/runner regardless of
 * which fonts happen to be installed — the precondition for the visual-regression
 * goldens (T6.4). Node-only (resvg is a native binding) and async — NOT part of
 * `compile()`. Build a Scene with `toScene(ir)` or `compile().scene`. The latter is the
 * guarded route: `compile()` refuses a drawing past the drawing budget (`E_DRAWING_LIMIT`)
 * before building the Scene, and `toScene()` on a resolved IR does not.
 */

import type { CompileOptions } from "../types.js";
import type { Diagnostic } from "../diagnostics.js";
import type { Scene } from "../scene.js";
import { BUNDLED_FONT_FAMILY, bundledFontPath, glyphDiagnostics, planFonts } from "./font.js";
import { renderSvg } from "./svg.js";

/** Options for {@link renderPng}: the SVG options plus an optional pixel scale. */
export interface PngOptions extends CompileOptions {
  /** Uniform raster scale (default 1). 2 ⇒ double-resolution PNG. */
  scale?: number;
  /**
   * Receives the render-time warnings — `W_CJK_FONT_MISSING` when a label needs the
   * optional `@chanmeng666/archlang-font-cjk` package and it is absent, and
   * `W_GLYPH_UNSUPPORTED` for characters no embedded face can draw. Rendering still
   * succeeds either way; those characters come out as empty boxes.
   */
  onDiagnostic?: (d: Diagnostic) => void;
}

export { PNG_PREVIEW_WIDTH } from "./png-defaults.js";

/**
 * Does this error mean a lazy optional render dependency (`@resvg/resvg-js`, or `pdfkit` for
 * PDF) is absent? The one test the CLI and the MCP shim share, so the two cannot disagree.
 */
export function isOptionalDepError(e: unknown): boolean {
  return /resvg|pdfkit|optional dependency/i.test((e as Error).message ?? "");
}

/**
 * The most pixels a PNG may hold. The renderer keeps the picture and a copy of it, 4 bytes a pixel
 * each, so this is about 8 GB; a larger one used to end the process with no message (card RM9.590).
 * A drawing with no `paper` is one pixel per millimetre until a width or a scale says otherwise.
 */
const PNG_MAX_PIXELS = 1_000_000_000;

/** What {@link renderPngFromSvg} throws, before drawing, for an empty or oversized raster. */
class PngTooLargeError extends Error {
  override readonly name = "PngTooLargeError";
}

/** Check the target before allocating its pixel buffer. With zoom, read the
 * renderer's resolved viewport in CSS pixels (including mm and viewBox sizing).
 * Its integer getters round too early. resvg scales in f32, then rounds once. */
export function checkPngSize(resvg: import("@resvg/resvg-js").Resvg, scale: number): [number, number] {
  let { width: w, height: h } = resvg;
  if (scale !== 1) {
    const root = /^<svg width="([^"]+)" height="([^"]+)"/.exec(resvg.toString());
    if (!root) throw new Error("Cannot read the resolved SVG viewport");
    w = Math.fround(Number(root[1]));
    h = Math.fround(Number(root[2]));
  }
  const pixels = (n: number) => Math.round(Math.fround(n * Math.fround(scale)));
  const pw = pixels(w);
  const ph = pixels(h);
  if (pw === 0 || ph === 0) {
    throw new PngTooLargeError(
      "this PNG would round to zero pixels in at least one direction: increase the width or scale",
    );
  }
  if (pw * ph <= PNG_MAX_PIXELS) return [pw, ph];
  // A width whose height fits as well, however tall the page.
  const fits = Math.max(1, Math.min(4000, Math.floor(Math.sqrt((PNG_MAX_PIXELS / 2) * (w / h)))));
  const n = (v: number): string => String(v).replace(/\B(?=(\d{3})+$)/g, " ");
  throw new PngTooLargeError(
    `this PNG would be ${n(pw)} × ${n(ph)} pixels, and a PNG may hold ${n(PNG_MAX_PIXELS)}: set a smaller width or scale, for example \`--width ${fits}${scale === 1 ? "" : " --scale 1"}\``,
  );
}

/** Was the picture refused for its size (zero or over {@link PNG_MAX_PIXELS})? */
export const isPngTooLarge = (e: unknown): boolean => (e as Error | null)?.name === "PngTooLargeError";

/** The four entities {@link import("../text-safe.js").xmlText} writes, plus numeric ones. */
function unescapeXml(s: string): string {
  return s.replace(/&(amp|lt|gt|quot|apos|#x[0-9a-fA-F]+|#[0-9]+);/g, (_, e: string) => {
    if (e === "amp") return "&";
    if (e === "lt") return "<";
    if (e === "gt") return ">";
    if (e === "quot") return '"';
    if (e === "apos") return "'";
    return String.fromCodePoint(e[1] === "x" ? Number.parseInt(e.slice(2), 16) : Number.parseInt(e.slice(1), 10));
  });
}

/** Every string an SVG draws: the content of each `<text>` / `<tspan>` element. */
export function svgTexts(svg: string): string[] {
  const out: string[] = [];
  for (const m of svg.matchAll(/<(text|tspan)\b[^>]*>([^<]*)(?=<)/g)) {
    if (m[2]) out.push(unescapeXml(m[2]));
  }
  return out;
}

/**
 * Rasterize an already-rendered SVG string to a deterministic PNG
 * (`Uint8Array`) — the shared raster core. Requires the optional
 * `@resvg/resvg-js`; throws a clear, actionable error when it is absent, and one
 * that names a width that fits for a picture of more than a billion pixels. Used
 * both by {@link renderPng} (the Scene path) and to rasterize the opt-in error
 * card for `arch preview`/`md --error-svg`.
 */
export async function renderPngFromSvg(svg: string, opts: PngOptions = {}): Promise<Uint8Array> {
  let Resvg: typeof import("@resvg/resvg-js").Resvg;
  try {
    ({ Resvg } = await import(/* webpackIgnore: true */ /* @vite-ignore */ "@resvg/resvg-js" as string));
  } catch {
    throw new Error(
      "PNG export needs the optional dependency '@resvg/resvg-js'. Install it: npm install @resvg/resvg-js",
    );
  }

  // Roboto has no CJK glyphs. resvg falls back glyph by glyph across the
  // font files it is given, so the optional CJK face is simply appended — but ONLY when
  // some drawn string needs it, so every other PNG is byte-identical and an 11 MB face is
  // never parsed for nothing. Whatever no face can draw is reported, never silently lost.
  const fonts = await planFonts(svgTexts(svg));
  for (const d of glyphDiagnostics(fonts.missing, "PNG")) opts.onDiagnostic?.(d);
  const fontFiles = [await bundledFontPath()];
  if (fonts.cjk) fontFiles.push(fonts.cjk.path);

  const scale = opts.scale && opts.scale > 0 ? opts.scale : 1;
  const resvg = new Resvg(svg, {
    font: {
      fontFiles,
      loadSystemFonts: false,
      defaultFontFamily: BUNDLED_FONT_FAMILY,
    },
    // resvg reads its options as JSON, where an infinite scale is `null`: it would drop them all and read
    // the system's fonts, only for the size check below to refuse the picture.
    ...(scale !== 1 && Number.isFinite(scale) ? { fitTo: { mode: "zoom" as const, value: scale } } : {}),
  });
  checkPngSize(resvg, scale);
  return resvg.render().asPng();
}

/**
 * Rasterize a {@link Scene} to a deterministic PNG (`Uint8Array`). Requires the
 * optional `@resvg/resvg-js`; throws a clear, actionable error when it is absent.
 */
export async function renderPng(scene: Scene, opts: PngOptions = {}): Promise<Uint8Array> {
  return renderPngFromSvg(renderSvg(scene, opts), opts);
}
