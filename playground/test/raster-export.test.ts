import { readFileSync } from "node:fs";
import * as raster from "../src/raster-export.js";
import { describe, expect, it, vi } from "vitest";
import { compile } from "archlang";
import { planPdf } from "../src/pdf-export.js";
import { PDF_PICTURE_NOTE, paperSizeMm, picturePageSize } from "../src/picture-pdf.js";
import { MAX_RASTER_EDGE, rasterSize } from "../src/raster-export.js";

const svgWith = (vb: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb}"><g/></svg>`;

// Both PDF cases share the download module's cached font, in either test order.
const fontResponse = async () =>
  new Response(new Uint8Array(readFileSync(new URL("../../assets/fonts/Roboto-Regular.ttf", import.meta.url))));

it("changes just the scale stamp before drawing a reduced PDF as a picture", async () => {
  const source = (scale: number) => `plan "Picture" {
    paper A0 scale 1:${scale}
    sheet text { not_to_scale "SIN ESCALA" }
    title { project "1:50" }
    wall exterior thickness 200 { (0,0) (260000,0) }
    room at (0,0) size 3000x3000 label "厨房"
  }`;
  const stop = new Error("reached the canvas");
  const canvas = vi.spyOn(raster, "svgToCanvas").mockRejectedValue(stop);
  vi.stubGlobal("fetch", fontResponse);
  try {
    const large = compile(source(50));
    expect(large.errors).toEqual([]);
    expect(large.svg.match(/>1:50<\/text>/g)).toHaveLength(2);
    await expect(planPdf(structuredClone(large.scene!), large.svg)).rejects.toBe(stop);
    const picture = canvas.mock.calls[0]![0];
    expect(picture).toContain(">SIN ESCALA</text>");
    expect(picture.match(/>1:50<\/text>/g)).toHaveLength(1);
    expect(picture).toContain("厨房");
    const fits = compile(source(100));
    expect(fits.errors).toEqual([]);
    await expect(planPdf(structuredClone(fits.scene!), fits.svg)).rejects.toBe(stop);
    expect(canvas.mock.calls[1]![0]).toBe(fits.svg);
  } finally {
    canvas.mockRestore();
    vi.unstubAllGlobals();
  }
});

it("says a colour is grey only of the vector file, not of the picture that shows it", async () => {
  const plan = (label: string) =>
    compile(`plan "P" {
      theme { room: "oklch(0.9 0.1 30)" }
      room at (0,0) size 3000x3000 label "${label}"
      wall exterior thickness 200 material brick scale 0.005 { (0,0) (3000,0) }
    }`);
  const dot =
    "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
  const canvas = vi
    .spyOn(raster, "svgToCanvas")
    .mockResolvedValue({ width: 100, height: 80, toDataURL: () => dot } as unknown as HTMLCanvasElement);
  vi.stubGlobal("fetch", fontResponse);
  try {
    const vector = plan("Hall");
    // Both warnings, one after the other, and no glyph counted as missing for the second.
    expect((await planPdf(vector.scene!, vector.svg)).note).toMatch(
      /oklch\(0\.9 0\.1 30\).* brick scale 0\.005 are drawn plain/,
    );
    expect(canvas).not.toHaveBeenCalled();
    const picture = plan("厨房");
    expect((await planPdf(picture.scene!, picture.svg)).note).toBe(PDF_PICTURE_NOTE);
    expect(canvas).toHaveBeenCalledOnce();
  } finally {
    canvas.mockRestore();
    vi.unstubAllGlobals();
  }
});

it("shows an out-of-range PDF error without trying the missing-glyph picture fallback", async () => {
  const { scene, svg } = compile(`plan "T" { paper A4 scale 1${"0".repeat(308)}:1 column at (0,0) size 1x1 }`);
  // The page is refused before pdfkit reads the font.
  vi.stubGlobal("fetch", fontResponse);
  try {
    await expect(planPdf(scene!, svg)).rejects.toThrow("E_OUT_OF_RANGE");
  } finally {
    vi.unstubAllGlobals();
  }
});

describe("rasterSize", () => {
  it("upscales a small plan by at most 2x", () => {
    // 400x300 could fit MAX_RASTER_EDGE at 10x, but a vector blown up 10x is just
    // a blurry raster — the 2x cap is the rule being asserted.
    const s = rasterSize(svgWith("0 0 400 300"));
    expect(s.scale).toBe(2);
    expect(s.width).toBe(800);
    expect(s.height).toBe(600);
  });

  it("caps the longest edge at MAX_RASTER_EDGE exactly", () => {
    const s = rasterSize(svgWith(`0 0 ${MAX_RASTER_EDGE * 3} ${MAX_RASTER_EDGE}`));
    expect(s.width).toBe(MAX_RASTER_EDGE);
    expect(Math.max(s.width, s.height)).toBeLessThanOrEqual(MAX_RASTER_EDGE);
  });

  it("is exactly 2x at the changeover edge and downscales just past it", () => {
    // The two rules cross where MAX_RASTER_EDGE / longest === 2.
    const atEdge = rasterSize(svgWith(`0 0 ${MAX_RASTER_EDGE / 2} 100`));
    expect(atEdge.scale).toBe(2);
    expect(atEdge.width).toBe(MAX_RASTER_EDGE);

    const pastEdge = rasterSize(svgWith(`0 0 ${MAX_RASTER_EDGE} 100`));
    expect(pastEdge.scale).toBe(1);
    expect(pastEdge.width).toBe(MAX_RASTER_EDGE);
  });

  it("preserves aspect ratio on a non-square plan", () => {
    const s = rasterSize(svgWith("0 0 12000 3000"));
    expect(s.width / s.height).toBeCloseTo(4, 6);
    expect(s.width).toBe(MAX_RASTER_EDGE);
    expect(s.height).toBe(MAX_RASTER_EDGE / 4);
  });

  it("clamps on the LONGEST edge, whichever axis that is", () => {
    const wide = rasterSize(svgWith("0 0 20000 500"));
    const tall = rasterSize(svgWith("0 0 500 20000"));
    expect(wide.width).toBe(MAX_RASTER_EDGE);
    expect(tall.height).toBe(MAX_RASTER_EDGE);
    expect(wide.width).toBe(tall.height);
    expect(wide.height).toBe(tall.width);
  });

  it("falls back to 800x600 when there is no parsable viewBox", () => {
    const s = rasterSize(`<svg xmlns="http://www.w3.org/2000/svg"><g/></svg>`);
    expect(s.vbW).toBe(800);
    expect(s.vbH).toBe(600);
    expect(s.width).toBe(1600); // the 2x rule still applies to the fallback
    expect(s.height).toBe(1200);
  });

  it("floors a degenerate 0-size viewBox at a 1x1 canvas without NaN", () => {
    // `MAX_RASTER_EDGE / 0` is Infinity, so `scale` is the 2x cap and the rounded
    // dimensions are 0 — the `Math.max(1, …)` floor is what keeps <canvas> legal.
    const s = rasterSize(svgWith("0 0 0 0"));
    expect(Number.isFinite(s.width) && Number.isFinite(s.height)).toBe(true);
    expect(s.width).toBe(1);
    expect(s.height).toBe(1);
  });

  it("floors a degenerate single axis at 1px while keeping the other honest", () => {
    const s = rasterSize(svgWith("0 0 1000 0"));
    expect(s.width).toBe(2000);
    expect(s.height).toBe(1);
  });

  it("rounds to whole pixels", () => {
    const s = rasterSize(svgWith("0 0 3333 1111"));
    expect(Number.isInteger(s.width)).toBe(true);
    expect(Number.isInteger(s.height)).toBe(true);
  });

  it("reads the viewBox even when other attributes precede it", () => {
    const s = rasterSize(`<svg width="10" height="10" viewBox="0 0 2000 1000" xmlns="x"></svg>`);
    expect(s.vbW).toBe(2000);
    expect(s.vbH).toBe(1000);
  });
});

describe("paperSizeMm", () => {
  it("reads the sheet from the root element only", () => {
    const svg = `<svg width="420mm" height="297mm" viewBox="0 0 42000 29700"><rect width="9mm" height="9mm"/></svg>`;
    expect(paperSizeMm(svg)).toEqual({ width: 420, height: 297 });
  });

  it("gives a plan with no paper no physical size", () => {
    expect(paperSizeMm(svgWith("0 0 400 300"))).toBeNull();
    expect(paperSizeMm(`<svg width="800" height="600"><rect width="9mm" height="9mm"/></svg>`)).toBeNull();
  });
});

describe("a PDF that is a picture", () => {
  it("fits oversized sheets without stretching the picture", () => {
    const page = picturePageSize({ width: 5230, height: 841 }, { width: 1000, height: 161 });
    expect(page.width).toBe(14400);
    expect(page.height).toBeCloseTo((14400 * 841) / 5230, 4);
  });

  it("is the sheet's size in points when the plan has a sheet, so its scale holds", () => {
    const page = picturePageSize({ width: 420, height: 297 }, { width: 4000, height: 2829 });
    // A3: 420 × 297 mm is 1190.55 × 841.89 pt.
    expect([page.width, page.height].map((n) => n.toFixed(2))).toEqual(["1190.55", "841.89"]);
  });

  it("is the picture's own size when the plan has none", () => {
    expect(picturePageSize(null, { width: 1600, height: 1200 })).toEqual({ width: 1600, height: 1200 });
  });

  it("says in the status what was saved and where vector text is, and names no install command", () => {
    expect(PDF_PICTURE_NOTE).toMatch(/^PDF saved as a picture/);
    expect(PDF_PICTURE_NOTE).toMatch(/SVG/);
    expect(PDF_PICTURE_NOTE).toMatch(/command line/);
    expect(PDF_PICTURE_NOTE).not.toMatch(/npm/);
  });
});
